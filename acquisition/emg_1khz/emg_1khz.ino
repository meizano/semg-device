/*
  emg_1khz.ino -- 6-channel sEMG at a fixed 1000 Hz, with buffering and BLE (v2)

  Board  : Seeed XIAO nRF52840 (non-Sense is fine: the sensors are on A0..A5, no IMU needed)
           Core "Seeed nRF52 Boards" (Seeeduino:nrf52:xiaonRF52840)
  Sensor : 6 x "Hello sEMG" (Cheez) analogue outputs on A0..A5, powered from 3V3.
           Keep every input <= 3.3 V and share ground with the XIAO.

  What the board does
  -------------------
  1. Sampling never stops. TIMER4 -> PPI -> SAADC scans all six channels every 1 ms
     (EasyDMA into a 32-block ring). The CPU is not in the sampling path.
  2. Every 10 ms the loop copies a block into a RAM store: raw ADC counts and the
     band-passed signal (high-pass 20 Hz, notch 50 Hz, low-pass 150 Hz).
  3. The store is a buffer for the PC link. When no PC has the USB port open, samples
     keep being stored. When the store passes 60% of its capacity, the oldest samples
     are dropped (the gap shows as a jump in the sequence number). A USB reconnect
     sends the stored backlog first, then live frames.
  4. USB output: binary frames, format v1 (emg_dsp.h), 10 scans per frame, 100 frames/s.
     Text output (OUTPUT_BINARY 0) is for the Serial Monitor only.
  5. BLE (advertised as XIAO-sEMG):
       - HID keyboard service: the board types a key when a gesture key is sent
         (P1..P12 -> 1..9, q, 0, w). Pair it to the PC like any keyboard.
       - Live service a5e10001-...: RMS over each 10 ms window (100 Hz) for the
         browser test tool. Not stored, so it is only a live view.
       - Control characteristic: one byte 1..12 sends that gesture key over HID.
  6. USB text commands (115200 baud, ignored by USB CDC; any terminal works):
       GES <1..12>   send gesture key over HID (test)
       STAT          print counters

  Frame contract (emg_dsp.h, binary frame v1): unchanged. Do not change it without a
  version bump in emg_bridge.py.
*/

#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <math.h>
#include <nrf.h>
#include <nrf_sdm.h>
#include <Adafruit_TinyUSB.h>
#include <bluefruit.h>
#include <emg_dsp.h>   // lib/emg_dsp (Arduino library; see docs/BUILD.md)

// ============================ User config ============================

#ifndef OUTPUT_BINARY
#define OUTPUT_BINARY 1     // 1 = binary frames (emg_bridge.py). 0 = text lines for the Serial Monitor
#endif
#define LIVE_MAX_BATCH 5   // windows per BLE live packet (needs MTU >= 67)
#ifndef BLE_ENABLE
#define BLE_ENABLE 1        // 0 = USB only (smaller firmware, for timing tests)
#endif

static const uint32_t SAMPLE_RATE_HZ = 1000;   // must divide 1,000,000
static const float    HIGHPASS_HZ    = 20.0f;
static const float    NOTCH_HZ       = 50.0f;  // mains frequency (60.0f where applicable)
static const float    NOTCH_Q        = 5.0f;   // -3 dB width = NOTCH_HZ / NOTCH_Q
static const float    LOWPASS_HZ     = 150.0f;

// SAADC input for each channel, in A0..A5 order. XIAO nRF52840 pin map:
// A0=P0.02=AIN0, A1=P0.03=AIN1, A2=P0.28=AIN4, A3=P0.29=AIN5, A4=P0.04=AIN2, A5=P0.05=AIN3
static const uint8_t AIN_INDEX[emg::NUM_CH] = { 0, 1, 4, 5, 2, 3 };

// Buffer for the PC link. One scan = 6 raw (u16) + 6 filtered (i16) = 24 bytes.
// 4096 scans = 98 KB = about 4.1 s of capacity; the 60% rule keeps about 2.4 s.
#define STORE_SCANS      4096
#define KEEP_PERCENT     60                       // store is kept at or below 60% full
#define KEEP_SCANS       (STORE_SCANS * KEEP_PERCENT / 100)

// ======================= Acquisition internals =======================

static const uint32_t NUM_BLOCKS     = 32;  // SAADC ring depth: 32 x 10 ms = 320 ms
static const uint32_t BLOCK_SAMPLES  = (uint32_t)emg::SCANS_PER_FRAME * emg::NUM_CH;
static const uint8_t  PPI_CH_SAMPLE  = 10;
static const uint8_t  PPI_CH_RESTART = 11;

static int16_t g_ring[NUM_BLOCKS][BLOCK_SAMPLES] __attribute__((aligned(4)));

// Number of SAADC STARTED events so far. After the n-th STARTED, blocks
// 0 .. n-2 are complete, block n-1 is being written, and the DMA pointer for
// block n is already latched in hardware.
static volatile uint32_t g_started = 0;

static uint32_t g_copied = 0;        // SAADC blocks copied into the store so far
static uint32_t g_adcDropped = 0;    // blocks lost because the loop was too slow (SAADC ring)

static emg::ChannelFilter g_filter[emg::NUM_CH];

// Store: monotonic scan counters (scan index since boot). Position = index % STORE_SCANS.
static uint16_t s_raw[STORE_SCANS][emg::NUM_CH];
static int16_t  s_flt[STORE_SCANS][emg::NUM_CH];
static uint32_t g_scanHead = 0;      // next scan to write
static uint32_t g_scanTail = 0;      // oldest scan not yet sent (or dropped)
static uint32_t g_bufDropped = 0;    // scans dropped by the 60% rule
static uint32_t g_bytesSent = 0;     // bytes written to USB (for throughput checks)

static uint32_t g_liveNext = 0;      // next scan starting a 10 ms live window
static uint32_t g_liveWindows = 0;   // live windows formed (for the BLE window number)

static void saadcIsr(void) {
  if (NRF_SAADC->EVENTS_STARTED) {
    NRF_SAADC->EVENTS_STARTED = 0;
    (void)NRF_SAADC->EVENTS_STARTED;  // make sure the clear lands before returning
    uint32_t n = g_started + 1;
    g_started = n;
    NRF_SAADC->RESULT.PTR = (uint32_t)g_ring[n % NUM_BLOCKS];
  }
}

// The Seeed nRF52 core keeps its vector table in flash, so the handler is bound by name.
extern "C" void SAADC_IRQHandler(void) { saadcIsr(); }

static void startCrystalClock(void) {
  // The 1 kHz timebase is only as accurate as HFCLK: the crystal is ~20 ppm,
  // the internal RC oscillator up to a few percent.
  uint8_t sdEnabled = 0;
  sd_softdevice_is_enabled(&sdEnabled);
  if (sdEnabled) {
    sd_clock_hfclk_request();
    uint32_t running = 0;
    while (!running) sd_clock_hfclk_is_running(&running);
    return;
  }
  NRF_CLOCK->EVENTS_HFCLKSTARTED = 0;
  NRF_CLOCK->TASKS_HFCLKSTART = 1;
  while (!NRF_CLOCK->EVENTS_HFCLKSTARTED) { }
}

static void setupSaadc(void) {
  NRF_SAADC->ENABLE = 0;

  for (uint8_t i = 0; i < 8; i++) {
    NRF_SAADC->CH[i].PSELP = SAADC_CH_PSELP_PSELP_NC;
    NRF_SAADC->CH[i].PSELN = SAADC_CH_PSELN_PSELN_NC;
  }
  for (uint8_t c = 0; c < emg::NUM_CH; c++) {
    NRF_SAADC->CH[c].CONFIG =
        (SAADC_CH_CONFIG_RESP_Bypass     << SAADC_CH_CONFIG_RESP_Pos)   |
        (SAADC_CH_CONFIG_RESN_Bypass     << SAADC_CH_CONFIG_RESN_Pos)   |
        (SAADC_CH_CONFIG_GAIN_Gain1_6    << SAADC_CH_CONFIG_GAIN_Pos)   |  // 0.6 V / (1/6) = 3.6 V full scale
        (SAADC_CH_CONFIG_REFSEL_Internal << SAADC_CH_CONFIG_REFSEL_Pos) |
        (SAADC_CH_CONFIG_TACQ_10us       << SAADC_CH_CONFIG_TACQ_Pos)   |
        (SAADC_CH_CONFIG_MODE_SE         << SAADC_CH_CONFIG_MODE_Pos)   |
        (SAADC_CH_CONFIG_BURST_Disabled  << SAADC_CH_CONFIG_BURST_Pos);
    NRF_SAADC->CH[c].PSELP = (uint32_t)AIN_INDEX[c] + SAADC_CH_PSELP_PSELP_AnalogInput0;
  }

  NRF_SAADC->RESOLUTION = SAADC_RESOLUTION_VAL_12bit;
  NRF_SAADC->OVERSAMPLE = SAADC_OVERSAMPLE_OVERSAMPLE_Bypass;
  NRF_SAADC->SAMPLERATE = SAADC_SAMPLERATE_MODE_Task << SAADC_SAMPLERATE_MODE_Pos;
  NRF_SAADC->INTENCLR   = 0xFFFFFFFF;
  NRF_SAADC->ENABLE     = SAADC_ENABLE_ENABLE_Enabled;

  // Offset calibration, then STOP to clear the SAADC state before the first START.
  NRF_SAADC->EVENTS_CALIBRATEDONE = 0;
  NRF_SAADC->TASKS_CALIBRATEOFFSET = 1;
  while (!NRF_SAADC->EVENTS_CALIBRATEDONE) { }
  NRF_SAADC->EVENTS_CALIBRATEDONE = 0;
  while (NRF_SAADC->STATUS == (SAADC_STATUS_STATUS_Busy << SAADC_STATUS_STATUS_Pos)) { }
  NRF_SAADC->EVENTS_STOPPED = 0;
  NRF_SAADC->TASKS_STOP = 1;
  while (!NRF_SAADC->EVENTS_STOPPED) { }
  NRF_SAADC->EVENTS_STOPPED = 0;

  NRF_SAADC->RESULT.PTR    = (uint32_t)g_ring[0];
  NRF_SAADC->RESULT.MAXCNT = BLOCK_SAMPLES;
  NRF_SAADC->EVENTS_STARTED = 0;
  NRF_SAADC->EVENTS_END     = 0;

  NVIC_SetPriority(SAADC_IRQn, 3);
  NVIC_ClearPendingIRQ(SAADC_IRQn);
  NVIC_EnableIRQ(SAADC_IRQn);
  NRF_SAADC->INTENSET = SAADC_INTENSET_STARTED_Msk;
}

static void setupTimerAndPpi(void) {
  NRF_TIMER4->TASKS_STOP  = 1;
  NRF_TIMER4->TASKS_CLEAR = 1;
  NRF_TIMER4->MODE      = TIMER_MODE_MODE_Timer;
  NRF_TIMER4->BITMODE   = TIMER_BITMODE_BITMODE_32Bit;
  NRF_TIMER4->PRESCALER = 4;                                // 16 MHz / 2^4 = 1 MHz
  NRF_TIMER4->CC[0]     = 1000000UL / SAMPLE_RATE_HZ;       // 1000 ticks = 1 ms
  NRF_TIMER4->SHORTS    = TIMER_SHORTS_COMPARE0_CLEAR_Msk;
  NRF_TIMER4->INTENCLR  = 0xFFFFFFFF;

  NRF_PPI->CH[PPI_CH_SAMPLE].EEP  = (uint32_t)&NRF_TIMER4->EVENTS_COMPARE[0];
  NRF_PPI->CH[PPI_CH_SAMPLE].TEP  = (uint32_t)&NRF_SAADC->TASKS_SAMPLE;
  NRF_PPI->CH[PPI_CH_RESTART].EEP = (uint32_t)&NRF_SAADC->EVENTS_END;
  NRF_PPI->CH[PPI_CH_RESTART].TEP = (uint32_t)&NRF_SAADC->TASKS_START;
  NRF_PPI->CHENSET = (1UL << PPI_CH_SAMPLE) | (1UL << PPI_CH_RESTART);
}

static void startAcquisition(void) {
  NRF_SAADC->TASKS_START = 1;            // latches g_ring[0]; ISR then points DMA at g_ring[1]
  while (g_started == 0) { }
  NRF_TIMER4->TASKS_START = 1;           // first scan 1 ms from now
}

// ============================ Store =================================

// Copy one complete SAADC block into the store. Runs in loop(), never in the ISR.
static void copyBlock(uint32_t blockIndex) {
  const int16_t* src = g_ring[blockIndex % NUM_BLOCKS];
  for (uint8_t s = 0; s < emg::SCANS_PER_FRAME; s++) {
    const uint32_t pos = (g_scanHead + s) % STORE_SCANS;
    for (uint8_t c = 0; c < emg::NUM_CH; c++) {
      int16_t v = src[s * emg::NUM_CH + c];      // single-ended can read slightly below 0
      uint16_t r = v < 0 ? 0 : (uint16_t)v;
      float y = g_filter[c].filter(r);            // filter state follows sample order
      long yi = lroundf(y);
      if (yi > 32767) yi = 32767;
      if (yi < -32768) yi = -32768;
      s_raw[pos][c] = r;
      s_flt[pos][c] = (int16_t)yi;
    }
  }
  g_scanHead += emg::SCANS_PER_FRAME;

  // 60% rule: keep at most KEEP_SCANS waiting; the oldest go first.
  if (g_scanHead - g_scanTail > KEEP_SCANS) {
    uint32_t newTail = g_scanHead - KEEP_SCANS;
    g_bufDropped += newTail - g_scanTail;
    g_scanTail = newTail;
  }
}

// ============================ USB output ============================

// The CDC transmit buffer is 256 bytes and a frame is 370, so a frame is written in
// pieces as room appears. Nothing waits: whatever does not fit now is sent next loop.
static uint8_t  g_pend[1300];        // one frame (binary) or one text block
static size_t   g_pendLen = 0;
static size_t   g_pendOff = 0;

static void pumpUsb(void) {
  if (!Serial) {                     // no host: drop the unsent piece, keep the store
    g_pendLen = g_pendOff = 0;
    return;
  }
  for (;;) {
    if (g_pendOff < g_pendLen) {     // finish the frame already in progress
      int room = Serial.availableForWrite();
      if (room <= 0) return;
      size_t k = (size_t)room < g_pendLen - g_pendOff ? (size_t)room : g_pendLen - g_pendOff;
      Serial.write(g_pend + g_pendOff, k);
      g_pendOff += k;
      g_bytesSent += k;
      if (g_pendOff < g_pendLen) return;
    }
    if (g_scanHead - g_scanTail < emg::SCANS_PER_FRAME) return;   // nothing new to send
#if OUTPUT_BINARY
    uint16_t raw[emg::SCANS_PER_FRAME][emg::NUM_CH];
    uint32_t env[emg::SCANS_PER_FRAME][emg::NUM_CH];
    for (uint8_t s = 0; s < emg::SCANS_PER_FRAME; s++) {
      const uint32_t pos = (g_scanTail + s) % STORE_SCANS;
      for (uint8_t c = 0; c < emg::NUM_CH; c++) {
        raw[s][c] = s_raw[pos][c];
        int32_t y = s_flt[pos][c];
        env[s][c] = (uint32_t)(y * y);            // squared band-passed signal
      }
    }
    g_pendLen = emg::packFrame(g_pend, (uint32_t)g_scanTail, raw, env);
#else
    size_t len = 0;
    for (uint8_t s = 0; s < emg::SCANS_PER_FRAME; s++) {
      const uint32_t pos = (g_scanTail + s) % STORE_SCANS;
      len += snprintf((char*)g_pend + len, sizeof(g_pend) - len,
                      "%lu,%u,%u,%u,%u,%u,%u,%d,%d,%d,%d,%d,%d
",
                      (unsigned long)(g_scanTail + s),
                      s_raw[pos][0], s_raw[pos][1], s_raw[pos][2], s_raw[pos][3], s_raw[pos][4], s_raw[pos][5],
                      s_flt[pos][0], s_flt[pos][1], s_flt[pos][2], s_flt[pos][3], s_flt[pos][4], s_flt[pos][5]);
    }
    g_pendLen = len;
#endif
    g_pendOff = 0;
    g_scanTail += emg::SCANS_PER_FRAME;
  }
}

// ============================ BLE ===================================

#if BLE_ENABLE
// Live service, same UUIDs as the earlier browser prototype (XIAO_nRF52840_sEMG).
const uint8_t UUID_LIVE_SVC[16] = {0x47, 0x3D, 0x0C, 0x1B, 0x6A, 0x5E, 0x2F, 0x9D,
                                   0x8A, 0x4B, 0x3E, 0x7C, 0x01, 0x00, 0xE1, 0xA5};
const uint8_t UUID_LIVE_CHR[16] = {0x47, 0x3D, 0x0C, 0x1B, 0x6A, 0x5E, 0x2F, 0x9D,
                                   0x8A, 0x4B, 0x3E, 0x7C, 0x02, 0x00, 0xE1, 0xA5};
const uint8_t UUID_CTL_CHR[16]  = {0x47, 0x3D, 0x0C, 0x1B, 0x6A, 0x5E, 0x2F, 0x9D,
                                   0x8A, 0x4B, 0x3E, 0x7C, 0x03, 0x00, 0xE1, 0xA5};

BLEService        liveSvc(UUID_LIVE_SVC);
BLECharacteristic liveChr(UUID_LIVE_CHR);
BLECharacteristic ctlChr(UUID_CTL_CHR);
BLEDis            bleDis;
BLEHidAdafruit    blehid;
volatile uint16_t bleConn = BLE_CONN_HANDLE_INVALID;
static bool g_advOk = false, g_addOk = false;   // reported by STAT

// Gesture number 1..12 -> USB HID usage code. P1..P9 -> 1..9, P10 -> q, P11 -> 0, P12 -> w.
static uint8_t usageForGesture(uint8_t g) {
  if (g >= 1 && g <= 9) return (uint8_t)(0x1E + (g - 1));   // HID usage: 1 = 0x1E .. 9 = 0x26
  if (g == 10) return 0x14;                                  // q
  if (g == 11) return 0x27;                                  // 0
  if (g == 12) return 0x1A;                                  // w
  return 0;
}

static void sendGestureKey(uint8_t g) {
  uint8_t usage = usageForGesture(g);
  if (usage == 0) return;
  uint8_t keys[6] = { usage, 0, 0, 0, 0, 0 };
  blehid.keyboardReport(0, keys);            // press
  delay(12);                                 // short hold so the PC sees the key
  uint8_t none[6] = { 0, 0, 0, 0, 0, 0 };
  blehid.keyboardReport(0, none);            // release
}

static void onCtlWrite(uint16_t conn_hdl, BLECharacteristic* chr, uint8_t* data, uint16_t len) {
  (void)conn_hdl; (void)chr;
  if (len >= 1) sendGestureKey(data[0]);     // one byte 1..12 = gesture key
}

static uint32_t g_mtuAt = 0;          // when to ask for a larger MTU (after service discovery)
static bool     g_mtuAsked = false;
static void bleConnectCb(uint16_t h) { bleConn = h; g_mtuAt = millis() + 2000; g_mtuAsked = false; }
static void bleDisconnectCb(uint16_t h, uint8_t reason) { (void)h; (void)reason; bleConn = BLE_CONN_HANDLE_INVALID; }

static void bleSetup(void) {
  Bluefruit.begin();
  Bluefruit.setTxPower(4);
  Bluefruit.setName("XIAO-sEMG");
  Bluefruit.Periph.setConnectCallback(bleConnectCb);
  Bluefruit.Periph.setDisconnectCallback(bleDisconnectCb);

  bleDis.setManufacturer("Seeed");
  bleDis.setModel("XIAO nRF52840 sEMG");
  bleDis.begin();

  blehid.begin();                            // HID keyboard service

  liveSvc.begin();
  liveChr.setProperties(CHR_PROPS_NOTIFY);
  liveChr.setPermission(SECMODE_OPEN, SECMODE_NO_ACCESS);
  liveChr.setMaxLen(2 + 2 + LIVE_MAX_BATCH * emg::NUM_CH * 2);
  liveChr.begin();

  ctlChr.setProperties(CHR_PROPS_WRITE_WO_RESP);
  ctlChr.setPermission(SECMODE_NO_ACCESS, SECMODE_OPEN);
  ctlChr.setMaxLen(4);
  ctlChr.setWriteCallback(onCtlWrite);
  ctlChr.begin();

  Bluefruit.Advertising.addFlags(BLE_GAP_ADV_FLAGS_LE_ONLY_GENERAL_DISC_MODE);
  Bluefruit.Advertising.addTxPower();
  Bluefruit.Advertising.addAppearance(BLE_APPEARANCE_HID_KEYBOARD);
  g_addOk  = Bluefruit.Advertising.addService(blehid);  // HID keyboard: pairs with the PC
  Bluefruit.ScanResponse.addName();
  g_addOk  = g_addOk && Bluefruit.ScanResponse.addService(liveSvc);
  Bluefruit.Advertising.restartOnDisconnect(true);
  Bluefruit.Advertising.setInterval(32, 244);
  Bluefruit.Advertising.setFastTimeout(30);
  g_advOk = Bluefruit.Advertising.start(0);
}

// Live RMS per 10 ms window (100 Hz) for the browser test tool. Not stored.
// Windows are batched: one notification carries up to 5 windows (50 ms), which fits
// a 247-byte MTU. The MTU is requested about 2 s after connecting, so the Windows
// service discovery is not disturbed.
static uint16_t g_liveBuf[LIVE_MAX_BATCH][emg::NUM_CH];
static uint8_t  g_liveN = 0;
static uint16_t g_liveFirstWin = 0;

static void pumpBleLive(void) {
  if (bleConn != BLE_CONN_HANDLE_INVALID && !g_mtuAsked && millis() > g_mtuAt) {
    g_mtuAsked = true;
    Bluefruit.Connection(bleConn)->requestMtuExchange(247);
  }
  int perPkt = 1;
  if (bleConn != BLE_CONN_HANDLE_INVALID) {
    int mtu = Bluefruit.Connection(bleConn)->getMtu();
    perPkt = (mtu - 3 - 4) / (emg::NUM_CH * 2);       // ATT payload minus our header
    if (perPkt > LIVE_MAX_BATCH) perPkt = LIVE_MAX_BATCH;
    if (perPkt < 1) perPkt = 1;
  }
  while (g_scanHead - g_liveNext >= emg::SCANS_PER_FRAME) {
    if (bleConn == BLE_CONN_HANDLE_INVALID) {        // not connected: nothing to keep
      g_liveNext += emg::SCANS_PER_FRAME;
      g_liveWindows++;
      g_liveN = 0;
      continue;
    }
    if (g_liveN == 0) g_liveFirstWin = (uint16_t)g_liveWindows;
    for (uint8_t c = 0; c < emg::NUM_CH; c++) {
      double sum = 0;
      for (uint8_t s = 0; s < emg::SCANS_PER_FRAME; s++) {
        const uint32_t pos = (g_liveNext + s) % STORE_SCANS;
        double y = s_flt[pos][c];
        sum += y * y;
      }
      double rms = sqrt(sum / emg::SCANS_PER_FRAME);
      g_liveBuf[g_liveN][c] = rms > 65535.0 ? 65535 : (uint16_t)rms;
    }
    g_liveN++;
    g_liveNext += emg::SCANS_PER_FRAME;
    g_liveWindows++;
    if (g_liveN >= perPkt) {
      if (liveChr.notifyEnabled(bleConn)) {
        uint8_t pkt[2 + 2 + LIVE_MAX_BATCH * emg::NUM_CH * 2];
        pkt[0] = 0xE1;                             // packet type: live RMS
        pkt[1] = g_liveN;                          // windows in this packet
        pkt[2] = g_liveFirstWin & 0xFF; pkt[3] = g_liveFirstWin >> 8;
        size_t len = 4;
        for (uint8_t w = 0; w < g_liveN; w++)
          for (uint8_t c = 0; c < emg::NUM_CH; c++) {
            pkt[len++] = g_liveBuf[w][c] & 0xFF;
            pkt[len++] = g_liveBuf[w][c] >> 8;
          }
        liveChr.notify(bleConn, pkt, len);
      }
      g_liveN = 0;
    }
  }
}
#endif

// ============================ USB commands ===========================

static void handleLine(const char* line) {
  if (strncmp(line, "GES ", 4) == 0) {
    int g = atoi(line + 4);
    if (g >= 1 && g <= 12) {
#if BLE_ENABLE
      sendGestureKey((uint8_t)g);
      Serial.print("OK GES "); Serial.println(g);
#else
      Serial.println("ERR BLE disabled");
#endif
    } else {
      Serial.println("ERR gesture 1..12");
    }
  } else if (strcmp(line, "STAT") == 0) {
    Serial.print("STAT scans_in "); Serial.print(g_scanHead);
    Serial.print(" sent_to "); Serial.print(g_scanTail);
    Serial.print(" waiting "); Serial.print(g_scanHead - g_scanTail);
    Serial.print(" dropped_buffer "); Serial.print(g_bufDropped);
    Serial.print(" dropped_adc "); Serial.print(g_adcDropped);
    Serial.print(" bytes_sent "); Serial.print(g_bytesSent);
    Serial.print(" host "); Serial.print(Serial ? 1 : 0);
    Serial.print(" adv_data "); Serial.print(g_addOk ? 1 : 0);
    Serial.print(" adv_start "); Serial.println(g_advOk ? 1 : 0);
  }
}

static void pumpCommands(void) {
  static char line[32];
  static uint8_t n = 0;
  while (Serial.available() > 0) {
    char ch = (char)Serial.read();
    if (ch == '\n' || ch == '\r') {
      if (n > 0) { line[n] = 0; handleLine(line); n = 0; }
    } else if (n < sizeof(line) - 1) {
      line[n++] = ch;
    }
  }
}

// ============================== Arduino ==============================

void setup() {
  Serial.begin(115200);   // USB CDC: the baud value is ignored, the link runs at USB speed

  for (uint8_t c = 0; c < emg::NUM_CH; c++)
    g_filter[c].init((float)SAMPLE_RATE_HZ, HIGHPASS_HZ, NOTCH_HZ, NOTCH_Q, LOWPASS_HZ);

#if BLE_ENABLE
  bleSetup();             // starts the SoftDevice; the HFCLK request below then uses it
#endif
  startCrystalClock();
  setupSaadc();
  setupTimerAndPpi();
  startAcquisition();     // sampling runs from here on, host connected or not
}

void loop() {
  // 1. Move finished SAADC blocks into the store (filters run here, in order).
  const uint32_t started = g_started;
  if (started >= 2) {
    const uint32_t ready = started - 1;          // blocks [0, ready) are complete
    if (started + 2 > NUM_BLOCKS) {
      const uint32_t oldestSafe = started + 2 - NUM_BLOCKS;
      if (g_copied < oldestSafe) {               // loop fell behind the SAADC ring
        g_adcDropped += oldestSafe - g_copied;
        g_copied = oldestSafe;
      }
    }
    while (g_copied < ready) {
      copyBlock(g_copied);
      g_copied++;
    }
  }

  // 2. Send to the PC when it is listening; otherwise the store keeps the data.
  pumpUsb();

  // 3. Live BLE view and HID test commands.
#if BLE_ENABLE
  pumpBleLive();
#endif
  pumpCommands();
}
