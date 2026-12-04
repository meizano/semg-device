# Software description: semg-device

## 1. Identification

| Item | Value |
|---|---|
| Name | semg-device |
| Type | Embedded firmware and shared C++ library (open source) |
| Purpose | Sampling and streaming of six surface EMG (sEMG) channels at a fixed 1000 Hz on a Seeed XIAO nRF52840 Sense board |
| Part of | Thesis project "Machine Learning-Based sEMG Finger-Palm Gesture Classification for One-Handed Mixed Reality Text Input" (Universiti Teknikal Malaysia Melaka) |
| Language | C++ (Arduino framework, C++11 for the PC test code) |
| Target hardware | Seeed XIAO nRF52840 / XIAO nRF52840 Sense; six analog EMG sensor modules powered from 3.3 V |
| Repository | https://github.com/meizano/semg-device |
| Version | Use the commit hash of the release being registered (`git rev-parse HEAD`) |
| Copyright holder | [Name of copyright holder, to be filled in] |
| License | [To be decided. No LICENSE file is in the repository yet.] |

## 2. Functions

1. **Fixed-rate sampling.** A hardware timer triggers the nRF52840 analogue-to-digital converter (SAADC) every 1 ms and reads six channels in one scan. The CPU is not in the sampling path, so the rate does not depend on USB traffic.
2. **Signal conditioning.** Each channel passes through a causal filter chain: high-pass 20 Hz, notch 50 Hz (Q 5), low-pass 150 Hz, all second-order IIR (biquad) sections. The output is squared to give an envelope. An optional scalar Kalman step can be enabled in the library (off in the sketch).
3. **Binary streaming.** Every 10 ms the firmware sends one binary frame over USB serial: a two-byte sync word, a version byte, a 32-bit sequence number, 10 raw scans of six 12-bit values, 10 envelope scans, and a CRC-16. The frame is 370 bytes. The sequence number counts samples since power-on, so any dropped sample appears as a gap.
4. **Text mode for checks.** A compile-time switch sends comma-separated text instead of binary frames, for use with a serial monitor.
5. **Shared library (`lib/emg_dsp`).** Filters, frame packing and streaming features (MAV, RMS, WL, ZC with dead zone, SSC). The same code is used by the sketch and by a PC test harness.
6. **PC golden tests.** A C++ harness runs the library on a recorded signal. The test in the Python package `semg-pp-ml` compares its output with the Python implementation (tolerance 1e-4).

The firmware is one-way. It never reads from the serial port and it knows nothing about sessions, phases or labels.

## 3. Components

| Path | Content |
|---|---|
| `acquisition/emg_1khz/emg_1khz.ino` | Sketch: timer, SAADC, ring buffer, frame output |
| `lib/emg_dsp/src/emg_dsp.h` | Filters, optional Kalman step, frame packing (library) |
| `lib/emg_dsp/src/emg_features.h` | Streaming time-domain features (library) |
| `lib/emg_dsp/library.properties` | Arduino library metadata |
| `tests/golden/golden_harness.cpp` | PC harness for the golden tests |
| `docs/BUILD.md` | Build instructions |
| `docs/ESP32_TEST_RIG.md` | Instructions for a two-channel test rig |
| `inference/`, `model/` | Reserved for the on-device classifier and BLE keyboard; not implemented yet |

## 4. Inputs and outputs

- **Input:** six analogue voltages on pins A0 to A5, 0 to 3.3 V, from EMG sensor modules powered at 3.3 V. Input must not exceed 3.3 V.
- **Output (binary mode):** one 370-byte frame every 10 ms over USB serial, format version 1. Format definition: `lib/emg_dsp/src/emg_dsp.h`. Parser: `emg_bridge.py` in `semg-acquisition`.
- **Output (text mode):** one line per sample, `seq,r1..r6,p1..p6`.

## 5. Technology and dependencies

- Arduino framework on the Seeed nRF52 Boards core (`Seeeduino:nrf52`, version 1.1.13 used for the build check).
- nRF52840 SDK registers (TIMER4, PPI, SAADC with EasyDMA).
- No third-party libraries in the sketch.
- PC tests: a C++11 compiler (g++) and Python 3 with pytest in `semg-pp-ml`.

## 6. Build and verification status

| Check | Result |
|---|---|
| Sketch compiles with `arduino-cli` for `Seeeduino:nrf52:xiaonRF52840Sense` | Passed. Flash 44,332 bytes (5 %), RAM 12,376 bytes (5 %). |
| Golden tests (filter, features, Kalman on and off) | Passed (in the Python test suite of `semg-pp-ml`) |
| Hardware sampling rate 990 to 1010 Hz, no dropped samples, no CRC errors | **Not yet measured.** This is the Phase 0 acceptance test. |

The firmware has not been verified on the physical board for timing. Do not treat recordings from it as valid until that test passes.

## 7. Limitations

- Timing and frame integrity are unverified on hardware (see section 6).
- No on-device classifier or Bluetooth keyboard yet (planned, Phase 6).
- Recordings made before the 1000 Hz firmware (about 150 Hz, 10-bit, interleaved columns) are not compatible with this firmware.

## 8. Authorship and development

- Written by the project author and developed with AI assistance (Claude, by Anthropic). Code was reviewed and compiled by the author. The authoritative history is the git log.
- Copyright holder: [Name, to be filled in].
- Date of first release: [to be filled in].

## 9. Related software

- `semg-acquisition`: the bridge and the web app that record sessions and label the data.
- `semg-pp-ml`: preprocessing, training and export of the classifier (uses the same filter definitions and tests this firmware library).
