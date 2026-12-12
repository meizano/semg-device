# Note: firmware v2 and the test app (2026-12-08)

Status: tested on the non-Sense XIAO nRF52840 (COM18, board 2). Sensor checks are not done yet. Commits in `semg-device`: `1a5aa7d`, `d24c70b`, `c9372b5`, `bd5faa1`, `8858c5d`, `9b6116f`. Pushed to `origin/main` at `98f4b91`.

## 1. Summary

Firmware v2 (`acquisition/emg_1khz/emg_1khz.ino`) changes the first version in three ways:

1. **Buffer for the PC link.** Samples are stored in RAM while no PC has the USB port open. The store holds 4096 scans (about 4.1 s). When it passes 60% (2457 scans, about 2.5 s), the oldest scans are dropped. A gap shows as a jump in the sequence number. When a PC reconnects, the backlog is sent first.
2. **Non-blocking USB.** The USB transmit buffer is 256 bytes and a frame is 370 bytes, so frames are written in pieces as room appears. The firmware never waits on the PC.
3. **Bluetooth.** The board advertises as `XIAO-sEMG` with a HID keyboard service (the PC types keys 1–9, q, 0, w for P1–P12) and a live service that sends the RMS of each 10 ms window. A control characteristic takes one byte (1–12) and sends that gesture key.

The sampling path is unchanged: TIMER4, PPI and SAADC with EasyDMA, 1000 Hz, with the CPU out of the sampling path.

## 2. Frame and packet formats

| Path | Format | Status |
|---|---|---|
| USB binary frame | v1, 370 bytes, 10 scans, CRC-16/CCITT-FALSE (`emg_dsp.h`) | unchanged |
| USB text (`OUTPUT_BINARY 0`) | `seq,raw1..6,flt1..6` | for the Serial Monitor only |
| USB command `GES n` | sends gesture key n over HID | tested |
| USB command `STAT` | one status line | tested |
| BLE live | `[E1][count][win u16 LE][count x 6 x RMS u8]`, RMS = counts / 16, count = 2 | tested |
| BLE control | one byte 1–12 (write without response) | tested |

## 3. Measurements

| Check | Result |
|---|---|
| USB steady rate, PC connected | 1002–1008 scans/s over 10 s, 0 CRC errors, 0 sequence gaps |
| USB steady rate, Bluetooth also connected | 1002 scans/s over 10 s, 0 CRC errors, 0 gaps |
| Backlog after reconnect | 2397 scans to 7 in 8 s (catches up) |
| Bluetooth live windows | 100.2 windows/s (50 packets/s, 2 windows each), MTU 23 |
| Bluetooth connection interval | about 7.5 ms, requested by the board after discovery |
| HID keys | `GES 5` sent; the digit 5 appeared in a text editor on the PC |
| Flash / RAM | 128616 bytes flash (15%), 118492 bytes RAM (49%) |

Earlier steps, for the record:

- Bluetooth at first gave about 14 packets/s (one window each, MTU 23). Two windows per packet gave 16 windows/s. The 7.5 ms connection interval raised the packet rate to 50/s.
- The first USB test sent nothing: the CDC transmit buffer (256 bytes) never has room for a whole 370-byte frame, so the old check always failed. The chunked writer fixed it.

## 4. Decisions and why

- **8-bit live RMS (counts / 16).** It lets two windows fit in the 20-byte payload that MTU 23 allows. The MTU is not raised: Windows did not accept an MTU request made during discovery, which the other project also found.
- **Connection interval requested after discovery.** Requesting it earlier can break Windows service discovery. The board asks 2 s after connecting.
- **60% rule.** This follows the requirement that data is kept until the store is 60% full. It means about 2.5 s of buffer. A larger buffer needs more RAM (the store uses 98 KB).
- **Envelope from the rounded filtered value.** The USB frame's envelope is the square of the rounded filtered value, not the float value. The bridge does not check that exact number.

## 5. Browser test app

`semg-device/app/index.html` (see `app/README.md`). Run with `python -m http.server 8765` in the `app` folder, and open `http://localhost:8765/` in Chrome or Edge.

- Bluetooth: connect, live RMS plot of six channels, packet and window counts.
- USB: connect, frame counts, bad frames, sequence gaps, and the status line (Status button).
- Twelve gesture buttons (P1–P12, names from `semg-dataset/data/gestures.csv`) set the label and send the key.
- Recording: Bluetooth records RMS (100 per second), USB records raw and envelope (1000 per second). Save as CSV with the label on each row.

Not yet tested in a browser: the JavaScript passes a syntax check only.

## 6. Open items

1. **Two firmwares for the same board.** The earlier project in `C:\Projects\semg\XIAO_nRF52840_sEMG` filters notch → low-pass → high-pass, with a different notch. The plan and the Python filter use high-pass → notch → low-pass. Data from the two firmwares will not match. Decide which one is used for the study.
2. **Frame size.** The earlier project sends 5 scans per frame (190 bytes). The bridge accepts it, but the contract says 10 scans. The contract text needs an update if that firmware is used.
3. **Sensor checks.** Not done: rest near 2048, contraction response, noise on battery. Sensors are not connected yet. The placement protocol is in `docs/ELECTRODE_PLACEMENT.md`.
4. **Sense board.** Not yet available. The IMU probe (`tests/hardware/imu_probe`) has not been checked on a board that has an IMU.
5. **Phase 0 result for the new firmware.** `docs/PHASE0_RESULT.md` and `docs/PHASE0_RESULT_BOARD2.md` cover firmware v1. Firmware v2 needs a new result file.
6. **Bridge.** `emg_bridge.py` still has `SERIAL_PORT` set in its working copy, and the bridge has not been run with firmware v2.
7. **Browser test.** The app has not been run in a browser with the board.
8. **Flash record.** The flash commands and outputs for firmware v2 are not written into a result file.
9. **Not pushed.** The commits above are local.
