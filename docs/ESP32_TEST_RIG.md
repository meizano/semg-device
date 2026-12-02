# ESP32 test rig (2 channels) for OpenCode

Purpose: test the acquisition pipeline (serial frames, parser, bridge, recording, phase labels) with a cheap board while only two sEMG sensors are connected. This rig is not the final device.

## Is an ESP32-DevKitV1 enough?

Yes for these tests:
- Frame format, CRC, parser and bridge behaviour in semg-acquisition.
- Session flow and CSV/DB export with two channels.
- Phase 1 loader and synthetic-data work in semg-pp-ml, using real two-channel files.

No for these (keep them on the XIAO nRF52840 Sense):
- The 1000 Hz timing claim. The ESP32 ADC is not as linear, and its timers and USB serial are not the same as the nRF52840 TIMER + PPI + SAADC + DMA path. Report the measured rate, do not assume 1000 Hz.
- BLE HID keyboard output and battery/current measurements (Phase 6).
- Anything in the thesis results. Data from this rig is for testing only and must not go into the training set.

## Hardware

- Board: ESP32-DevKitV1 (ESP-WROOM-32). Use the 3.3 V logic level only.
- Sensors: 2 sEMG channels, the same "Hello SEMG by Cheez" modules as the XIAO setup. Connect the output of each module to an ADC1 pin:
  - Channel 1: GPIO34 (input only, no internal pull-up; fine for an analog signal)
  - Channel 2: GPIO35 (input only)
  - Use ADC1 only. ADC2 cannot be read while Wi-Fi or Bluetooth is on.
- Power the sensor modules from 3V3, never 5V. Share GND with the board.
- The ESP32 ADC is 12-bit, reported as 0-4095. Keep the sensor output inside 0-3.3 V.

## Serial output (must match the contract)

Keep frame version 1 from semg-acquisition AGENTS.md section 5 so the existing parser works unchanged:

```
A5 5A | version=1 | scans=10 | seq u32 | raw u16[10][6] | env u32[10][6] | CRC-16/CCITT-FALSE
```

- Only channels 1 and 2 carry data. Slots 3 to 6 in `raw` and `env` are written as 0.
- Use 921600 baud. Little-endian, as in the XIAO firmware.
- `seq` counts samples since boot, as the XIAO firmware does.
- The `env` value is the same filter chain as the XIAO: high-pass 20 Hz, notch 50 Hz, low-pass 150 Hz, squared. Use `lib/emg_dsp/src/emg_dsp.h` unchanged; it is plain C++ and is the only copy.
- Do not add any command input. The firmware is one-way, like the XIAO one.

## Where the code goes

- Sketch folder: `semg-device/test-rigs/esp32_2ch/esp32_2ch.ino` (create it). Include `<emg_dsp.h>` and build with `--library lib/emg_dsp` (see `docs/BUILD.md`). Do not copy the header.
- Do not edit `acquisition/emg_1khz/` for this rig.

## Build and flash

- Board package: "esp32" by Espressif (Arduino core 2.x or 3.x). Board: "ESP32 Dev Module".
- Compile with arduino-cli, for example:
  ```
  arduino-cli compile --fqbn esp32:esp32:esp32 test-rigs/esp32_2ch
  arduino-cli upload -p <COM port> --fqbn esp32:esp32:esp32 test-rigs/esp32_2ch
  ```
- Replace `<COM port>` with the port the user gives you. Do not guess it.

## Checks (report the output of each)

1. Sample rate: run 60 s of capture and count samples from `seq`. Report the measured rate and any gaps in `seq`.
2. CRC: count frames with a bad CRC. Target 0.
3. Parser: run the semg-acquisition parser on the captured bytes and report how many frames parse.
4. Signal: rest on both channels should sit near mid-scale (about 2048). Report the noise floor per channel.

Pass criteria for this rig (not the thesis): 0 CRC errors, no `seq` gaps in 60 s, parser accepts every frame. Report the real sample rate even if it is not 1000 Hz.

## Rules for OpenCode

- Work only in `semg-device/test-rigs/esp32_2ch/` and `semg-device/docs/`.
- Do not touch `acquisition/`, `lib/` or any file in semg-acquisition or semg-pp-ml.
- Do not commit. Show the diff and wait for the user.
- Ask before flashing. Flashing overwrites the board's current sketch.
- Say which checks you could not run, for example if no board is connected.
