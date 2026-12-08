# XIAO sEMG test app

Single-page test tool for the firmware in `../acquisition/emg_1khz`. No install, no build.

## Run

```bash
cd semg-device/app
python -m http.server 8765
```

Open `http://localhost:8765/` in Chrome or Edge (Web Bluetooth and Web Serial need Chrome or Edge, and localhost or HTTPS).

## What it does

- **Connect Bluetooth:** finds `XIAO-sEMG`, shows the live RMS of the six channels (100 windows per second), and counts packets.
- **Connect USB:** reads the binary frames (format v1, CRC checked) and counts frames, bad frames and sequence gaps. Status (buffer) with the `Status (USB)` button.
- **Gesture buttons:** P1 to P12 (names from `data/gestures.csv` in semg-dataset). Each button sets the recording label and sends its key to the PC (over Bluetooth if connected, else USB).
- **Recording:** start and stop. Bluetooth records the live RMS, USB records every raw and envelope sample. Save CSV. Each row carries the label.

## Limits

- Bluetooth shows and records RMS only; the raw samples come over USB.
- The board sends the gesture key only if the PC has paired it as a keyboard.
- The status reply from USB is written to the log by the firmware in the binary stream; check the board's counters with the Status button, and read the status line in the log.
- English only. No channel selection, no Excel export yet.
