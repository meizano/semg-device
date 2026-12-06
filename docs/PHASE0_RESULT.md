# Phase 0 result: hardware timing and frame integrity

Date: 2026-12-06
Test: `docs/OPENCODE_PHASE0.md`, step 6 (bridge `/health`, 60 s run)
Result: **PASS** for sample rate, dropped samples and CRC errors.

## Setup

| Item | Value |
|---|---|
| Board | Seeed XIAO nRF52840 (non-Sense, no IMU) |
| USB | VID 2886, PID 8045 |
| Data port | COM15, 2,000,000 baud (USB CDC) |
| Bridge | `semg-acquisition/emg_bridge.py`, `SERIAL_PORT = "COM15"` (uncommitted change in the working copy at the time of the test) |
| Sensors | **None connected.** Analogue inputs were floating, so raw and envelope values were not checked. |
| Firmware flash | Not recorded. The frames received match frame version 1 (370 bytes, sync `A5 5A`, CRC-16/CCITT-FALSE), so the board runs firmware in this format. The flash command output is not in this file. |

## Compile (no hardware change)

```
Sketch uses 44332 bytes (5%) of program storage space. Maximum is 811008 bytes.
Global variables use 12376 bytes (5%) of dynamic memory, leaving 225192 bytes for local variables. Maximum is 237568 bytes.
```

Command: `arduino-cli compile --fqbn Seeeduino:nrf52:xiaonRF52840 --library lib/emg_dsp acquisition/emg_1khz`

## Bridge health after 60 s of streaming (`GET http://127.0.0.1:8000/health`)

```json
{"ok":true,"bridgeRunning":true,"serialConnected":true,"portOpened":true,"isStreaming":true,"lastSampleAgoSec":0.0,"totalSamplesReceived":76120,"sampleRateHz":999.9,"expectedSampleRateHz":1000,"droppedSamples":0,"sessionDroppedSamples":0,"deviceRestarts":0,"framesOk":7612,"crcErrors":0,"uploadQueue":0,"uploadBatchesSent":0,"uploadBatchesFailed":0,"port":"COM15","baudrate":2000000,"sessionId":null,"currentPhase":"REST","bufferSize":0}
```

## Criteria

| Criterion | Required | Measured | Result |
|---|---|---|---|
| `sampleRateHz` | 990 to 1010 | 999.9 | pass |
| `droppedSamples` | 0 | 0 | pass |
| `crcErrors` | 0 | 0 | pass |

Other fields: `framesOk` 7612, `totalSamplesReceived` 76120, `uploadBatchesFailed` 0 (expected: the web app was not running, so uploads were not sent).

## Cross-check

Before the bridge test, a separate reader (pyserial, COM15, no change to the board) read 60 s directly: 6,000 frames, 0 CRC errors, 0 header errors, 999.8 Hz, 0 missing scans in the sequence numbers.

## Not done in Phase 0

- Sensor checks (rest near 2048, signal swing on contraction, peaks below 3.3 V). Need sensors connected.
- Noise floor and 50 Hz level on battery (60 s rest).
- Flash record (the `arduino-cli upload` output for this board).
- Reports from OpenCode earlier that claimed Phase 0 complete were not accepted: they named a Sense board, used 10-second runs, and did not run the bridge test.
