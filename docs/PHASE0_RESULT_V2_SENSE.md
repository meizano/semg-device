# Phase 0 result: firmware v2 on Seeed XIAO nRF52840 Sense

Date: 2026-12-14 00:44 (+08:00)
Test: `docs/OPENCODE_PHASE0.md` (compile, flash, 5 s direct frame check, 60 s bridge `/health` run)
Result: **PASS** for sample rate, dropped samples, and CRC errors.

## Setup

| Item | Value |
|---|---|
| Board | Seeed XIAO nRF52840 Sense (`Seeeduino:nrf52:xiaonRF52840Sense`, core `Seeeduino:nrf52` `1.1.13`) |
| USB | VID `2886`, PID `8045`, serial `F4EBF5FCA56CC6BC` |
| Ports | Application/data port `COM19` (`2,000,000` baud USB CDC); DFU bootloader port `COM17` during upload |
| Firmware | `acquisition/emg_1khz/emg_1khz.ino` (firmware v2, `OUTPUT_BINARY = 1`, `BLE_ENABLE = 1`, library `lib/emg_dsp`) |
| Bridge | `semg-acquisition/emg_bridge.py` invoked via `.venv` Python `3.13.15` with runtime override `SERIAL_PORT = "COM19"` (repo file unchanged) |
| Toolchain | `arduino-cli` `1.6.0` |

## Compile output

Command:
```powershell
arduino-cli compile --fqbn Seeeduino:nrf52:xiaonRF52840Sense --library C:\Projects\semg\semg-device\lib\emg_dsp C:\Projects\semg\semg-device\acquisition\emg_1khz
```

Output:
```text
Sketch uses 128616 bytes (15%) of program storage space. Maximum is 811008 bytes.
Global variables use 118444 bytes (49%) of dynamic memory, leaving 119124 bytes for local variables. Maximum is 237568 bytes.
```

## Flash output

Command:
```powershell
arduino-cli upload -p COM19 --fqbn Seeeduino:nrf52:xiaonRF52840Sense C:\Projects\semg\semg-device\acquisition\emg_1khz
```

Output:
```text
Upgrading target on COM17 with DFU package C:\Users\Rivalus\AppData\Local\arduino\sketches\EB0DBBA082DC5B2521D6D2CFA8081CD5\emg_1khz.ino.zip. Flow control is disabled, Single bank, Touch disabled
############################################################################################################################################################################################################################################################
Activating new firmware
Device programmed.
New upload port: COM19 (serial)
```

## Direct 5 s serial cross-check (before bridge run)

- Duration: `5.00 s`
- Frames OK: `739`, CRC errors: `0`, bytes skipped: `0`, samples: `7390` (includes ~2.4 s v2 RAM backlog catch-up on reconnect)
- Sequence range: `80883..88272`, span `7390`, sequence gaps: `0`
- Tail 1000-sample ADC counts per channel (12-bit, `0..4095`):

| Channel | Pin | Min | Mean | Max | Std |
|---|---|---|---|---|---|
| CH1 | A0 | 1852 | 1914.1 | 1944 | 9.6 |
| CH2 | A1 | 1823 | 1880.3 | 1937 | 9.0 |
| CH3 | A2 | 1816 | 1880.0 | 1912 | 9.7 |
| CH4 | A3 | 1822 | 1878.3 | 2146 | 33.2 |
| CH5 | A4 | 1682 | 1748.4 | 2007 | 32.2 |
| CH6 | A5 | 1755 | 1809.7 | 2089 | 33.2 |

## Bridge health after 65 s of streaming (`GET http://127.0.0.1:8000/health`)

Intermediate checks:
- `t=10s`: `totalSamplesReceived: 11590`, `sampleRateHz: 1000.0`, `droppedSamples: 0`, `crcErrors: 0`
- `t=35s`: `totalSamplesReceived: 36610`, `sampleRateHz: 999.9`, `droppedSamples: 0`, `crcErrors: 0`

Final readout (`t=65s`):
```json
{"ok":true,"bridgeRunning":true,"serialConnected":true,"portOpened":true,"isStreaming":true,"lastSampleAgoSec":0.0,"totalSamplesReceived":66640,"sampleRateHz":1000.0,"expectedSampleRateHz":1000,"droppedSamples":0,"sessionDroppedSamples":0,"deviceRestarts":0,"framesOk":6664,"crcErrors":0,"uploadQueue":0,"uploadBatchesSent":0,"uploadBatchesFailed":0,"port":"COM19","baudrate":2000000,"sessionId":null,"currentPhase":"REST","bufferSize":0}
```

## Criteria

| Criterion | Required | Measured | Result |
|---|---|---|---|
| `sampleRateHz` | 990 to 1010 | 1000.0 | **PASS** |
| `droppedSamples` / `sessionDroppedSamples` | 0 | 0 / 0 | **PASS** |
| `crcErrors` | 0 | 0 | **PASS** |

## IMU probe (Sense board verification)

The Sense board's `LSM6DS3TR-C` IMU is powered by `PIN_LSM6DS3TR_C_POWER` (`P1.08`). With standard GPIO drive (`S0S1`), `P1.08` sagged under load and held `Wire1` `SDA=0, SCL=0`. Setting high drive (`H0H1`) on `P1.08` resolved this and confirmed the Sense IMU:

```text
After H0H1 6D_PWR: SDA=1 SCL=1
Probe 0x6A: err=0 WHO_AM_I=0x6A
Probe 0x6B: err=2 NACK
DONE
```

`tests/hardware/imu_probe/imu_probe.ino` was updated to configure `P1.08` with `GPIO_PIN_CNF_DRIVE_H0H1`, include `<Adafruit_TinyUSB.h>`, and use `Wire1.endTransmission(true)`. Firmware `acquisition/emg_1khz` (v2) was then re-flashed to `COM19`.

## 60 s sensor baseline, noise floor & 50 Hz mains check (after re-flash)

- Captured `59,990` samples in `60.00 s` (`999.82 Hz`), `5,999` frames OK, `0` CRC errors, `0` sequence gaps.
- `50HzAmp`: Goertzel peak amplitude (ADC counts) over the final 4,000 samples (0.25 Hz bin resolution). `FiltRMS`: RMS of firmware filtered output (`sqrt(mean(env))`).

| Channel | Pin | Min | Mean | Max | RawStd | FiltRMS | 50HzAmp | Clip0 | Clip4095 |
|---|---|---|---|---|---|---|---|---|---|
| CH1 | A0 | 1718 | 2040.3 | 3031 | 17.9 | 10.00 | 0.29 | 0 | 0 |
| CH2 | A1 | 1596 | 1899.1 | 2770 | 16.5 | 9.03 | 1.02 | 0 | 0 |
| CH3 | A2 | 1655 | 1999.3 | 3040 | 19.0 | 10.69 | 0.47 | 0 | 0 |
| CH4 | A3 | 1642 | 1927.5 | 2740 | 15.5 | 8.37 | 0.24 | 0 | 0 |
| CH5 | A4 | 585 | 1667.4 | 2291 | 26.3 | 10.85 | 0.34 | 0 | 0 |
| CH6 | A5 | 1619 | 1896.1 | 2671 | 14.9 | 8.05 | 0.99 | 0 | 0 |

Observations:
- All 6 channels stay inside ADC range (`Clip0 = 0`, `Clip4095 = 0`), with peaks `2291–3040` (< `4095` / 3.3 V) and low 50 Hz mains pickup (`0.24–1.02` counts).
- `CH5 (A4)` showed a lower mean (`1667.4`) and a transient dip to `585`; check sensor contact/lead on `A4` during forearm sessions.

## Browser test app verification (live board)

- Tested `semg-device/app/server.py` (`http://localhost:8765/`) live against the Sense board on `COM19`:
  - **USB (Web Serial):** verified working by user.
  - **Bluetooth (Web Bluetooth, `XIAO-sEMG`):** verified working by user.

## Notes

- Local environment had `http_proxy=http://127.0.0.1:64801`; querying `/health` required bypassing the proxy for `127.0.0.1`.
