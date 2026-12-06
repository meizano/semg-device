# OpenCode instructions: Phase 0 hardware check (semg-device)

Read this file completely before you run anything. Follow the order. Stop and ask the user where a step says **STOP**.

## Goal

Check that the XIAO nRF52840 (non-Sense) samples six sEMG channels at 1000 Hz with no dropped samples and no CRC errors. This is the Phase 0 acceptance test from `AGENTS.md`:

- sampling rate 990 to 1010 Hz,
- 0 dropped samples,
- 0 CRC errors,
- flash and RAM use reported after compiling.

Show the command and its output for every step you report as done.

## Safety (read first)

- Power the sensors from **3V3 only**. Never 5 V on any analogue input (A0 to A5). Keep every input at or below 3.3 V.
- Share ground between the board and the sensors.
- Do not connect or disconnect sensors while the board is powered, unless the user asks.

## Context

- Firmware: `acquisition/emg_1khz/emg_1khz.ino`, library `lib/emg_dsp` (both in this repo).
- Board: Seeed XIAO nRF52840 (**not the Sense**: no 6-axis IMU). Connected by USB (Type-A to Type-C). Reference: https://wiki.seeedstudio.com/XIAO_BLE/
- The non-Sense board has no IMU. Phase 8 (mouse mode, IMU) needs a Sense board or an external IMU.
- Frame format: binary frame v1, 370 bytes, sent every 10 ms. Defined in `lib/emg_dsp/src/emg_dsp.h`.
- Arduino core to use: `Seeeduino:nrf52` (core "Seeed nRF52 Boards", version 1.1.13). Board FQBN for this board: `Seeeduino:nrf52:xiaonRF52840`. Do not use the mbed core for this test.
- `arduino-cli` is at `C:\Program Files\Arduino CLI\arduino-cli.exe`. It is not on PATH in Git Bash, so use the full path or add it to PATH for the session.

## Step 1: Find the board port

```bash
"/c/Program Files/Arduino CLI/arduino-cli.exe" board list
```

- On this PC the board is USB VID `2886`, PID `8045`, COM13 (checked with PowerShell `Get-PnpDevice`). COM3, COM4, COM7, COM8, COM9 and COM10 are Bluetooth ports, not the board. Confirm COM13 is still the board before use.
- The list may also show ports with "Unknown" board. Those are not the XIAO unless the name matches.
- If COM13 is absent, list ports with PowerShell `Get-PnpDevice -PresentOnly | Where-Object { $_.InstanceId -match 'VID_2886' }`. If no XIAO port appears, ask the user to check the cable (it must carry data, not only charge) and try again. Do not guess a port.

Record the port in your report.

## Step 2: Compile (no hardware change)

```bash
cd /c/Projects/semg/semg-device
"/c/Program Files/Arduino CLI/arduino-cli.exe" compile --fqbn Seeeduino:nrf52:xiaonRF52840 --library lib/emg_dsp acquisition/emg_1khz
```

Expected end of output (checked for the non-Sense board on this PC):

```
Sketch uses 44332 bytes (5%) of program storage space.
Global variables use 12376 bytes (5%) of dynamic memory.
```

Report the actual numbers. If compile fails, stop and report the error. Do not change the sketch to make it compile without asking.

## Step 3: STOP. Ask the user before flashing

Flashing changes the board. Ask the user for permission in the chat, state the port and the file, and wait for a clear yes.

## Step 4: Flash (only after the user says yes)

```bash
"/c/Program Files/Arduino CLI/arduino-cli.exe" upload -p <PORT> --fqbn Seeeduino:nrf52:xiaonRF52840 acquisition/emg_1khz
```

Replace `<PORT>` with the port from step 1. If the upload fails with "no device", ask the user to double-tap the reset button on the board (bootloader mode), then retry once.

## Step 5: Check the text output (optional, quick sanity check)

The sketch sends binary frames by default. To check the raw values as text, the user may set `OUTPUT_BINARY` to `0` in the sketch, flash again, and open the Serial Monitor. Expected text: `seq,r1..r6,p1..p6`, about 1000 lines per second, `seq` rising by 1 per line, raw values near 2048 at rest.

Do not change `OUTPUT_BINARY` without asking. Set it back to `1` before the rate test.

## Step 6: Rate test with the bridge

The bridge is `semg-acquisition/emg_bridge.py`. It reads the board and serves a health endpoint on port 8000.

1. Ask the user to confirm the port. In `emg_bridge.py`, set `SERIAL_PORT = "COM13"` (the default `"COM3"` is a Bluetooth port, not the board).
2. Start the bridge from a terminal in `semg-acquisition`:
   ```bash
   python emg_bridge.py
   ```
   Only one bridge may run at a time. Upload errors to the web app (port 3000) are expected if the web app is not running; they do not affect the health check.
3. Let it run for **60 seconds**.
4. Read the health endpoint:
   ```bash
   curl -s http://127.0.0.1:8000/health
   ```
5. Record the fields `sampleRateHz`, `sessionDroppedSamples` (or `droppedSamples` if that is the name in the response), and `crcErrors`.
6. Stop the bridge.

Pass criteria:

| Field | Required |
|---|---|
| `sampleRateHz` | 990 to 1010 |
| dropped samples | 0 |
| `crcErrors` | 0 |

If the rate is far below 1000 Hz, check that the board runs the current sketch and that `OUTPUT_BINARY` is `1`. Do not change the firmware timing code to pass the test.

## Step 7: Report

Write a short result file `semg-device/docs/PHASE0_RESULT.md` with:

- date and time,
- the port used,
- the compile output (flash and RAM numbers),
- the health output (the full JSON from step 6),
- pass or fail for each criterion,
- anything unusual (USB hub, cable type, warnings).

Then tell the user the result in the chat. Show the commands and their output. Do not claim a pass that the numbers do not show.

## What not to do

- Do not flash without the user's yes (step 3).
- Do not change `lib/emg_dsp` or the frame format. The frame format is a contract (version 1). Changes need the user's approval and a version bump.
- Do not commit or push. Ask the user first.
- Do not record participants or real sessions in this test.
- Do not use `analogRead` or new polling loops in the sketch.
