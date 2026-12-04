# User manual: semg-device

Bahasa Indonesia: [MANUAL_PENGGUNA.md](MANUAL_PENGGUNA.md)

This manual is for building the firmware and flashing it onto the Seeed XIAO nRF52840 Sense, and for checking that the board samples correctly.

## 1. What you need

- Seeed XIAO nRF52840 Sense (or XIAO nRF52840) and a USB-C data cable (not charge-only)
- Six analogue EMG sensor modules ("Hello sEMG") connected to A0 to A5 and powered from **3.3 V** (never 5 V)
- A PC running Windows 10 or 11 (other systems work with the same tools)
- Arduino IDE 2 **or** arduino-cli 1.x

## 2. Install the board support

1. Install Arduino IDE 2 or arduino-cli.
2. Add the Seeed nRF52 board package and install **Seeed nRF52 Boards** (`Seeeduino:nrf52`). The version used for the build check is 1.1.13.
3. Check the board name with `arduino-cli board listall | findstr xiao`. The board used in this project is `Seeeduino:nrf52:xiaonRF52840Sense`.

## 3. Get the code

```bash
git clone https://github.com/meizano/semg-device.git
cd semg-device
```

## 4. Compile

From the `semg-device` folder:

```bash
arduino-cli compile --fqbn Seeeduino:nrf52:xiaonRF52840Sense --library lib/emg_dsp acquisition/emg_1khz
```

Expected end of output:

```
Sketch uses 44332 bytes (5%) of program storage space.
Global variables use 12376 bytes (5%) of dynamic memory.
```

Arduino IDE 2 users: copy or link `lib/emg_dsp` into the Arduino `libraries` folder, open `acquisition/emg_1khz/emg_1khz.ino`, and press Verify.

## 5. Flash the board

Connect the board by USB. Use arduino-cli (or the Upload button in the IDE). Find the port first:

```bash
arduino-cli board list
arduino-cli upload -p COM5 --fqbn Seeeduino:nrf52:xiaonRF52840Sense acquisition/emg_1khz
```

Replace `COM5` with the port shown. If the upload fails, double-tap the reset button on the board to enter the bootloader, then upload again.

## 6. Check the output

The sketch sends binary frames by default. For a quick human check, set `OUTPUT_BINARY` to `0` in `acquisition/emg_1khz/emg_1khz.ino`, flash again, and open the Serial Monitor at any baud rate. You should see one line per sample:

```
seq,r1,r2,r3,r4,r5,r6,p1,p2,p3,p4,p5,p6
```

- `r1`–`r6`: raw 12-bit values (0 to 4095 = 0 to 3.6 V). Rest should be near 2048.
- `p1`–`p6`: squared, filtered envelope. Should be near zero at rest.
- Set `OUTPUT_BINARY` back to `1` before recording with the bridge.

## 7. Check the sampling rate (Phase 0 acceptance)

The rate test needs the bridge from `semg-acquisition`:

1. Start the bridge (see the `semg-acquisition` manual) with the board connected.
2. Record for 60 seconds.
3. Check `http://127.0.0.1:8000/health`. The field `sampleRateHz` should be between **990 and 1010**, `droppedSamples` should be **0**, and `crcErrors` should be **0**.

If the rate is far below 1000 Hz, the board is running an old sketch (before the timer-based firmware) or `OUTPUT_BINARY` is 0. Re-flash.

Record the result in the project log with the date and the command you used. This is required before recordings are used for the thesis.

## 8. Run the PC golden tests

These tests check that the C++ filter matches the Python filter used for training. They need g++ and the `semg-pp-ml` Python package.

```bash
g++ -std=c++11 -O2 -Wall -Wextra -I lib/emg_dsp/src tests/golden/golden_harness.cpp -o golden_harness
cd ../semg-pp-ml
pytest tests/test_deployable.py -q
```

Expected: all tests pass. The tests are skipped (not failed) if g++ is missing.

## 9. Troubleshooting

| Problem | What to do |
|---|---|
| Upload fails with "no device" | Use a data cable. Double-tap reset to enter the bootloader. Close any program that holds the COM port. |
| Board is not listed | Check the cable and the board package installation. Try a different USB port. |
| `sampleRateHz` far below 1000 | Re-flash with the current sketch. Use a direct USB port, not a hub. |
| `crcErrors` rise | Loose or long USB cable; connect straight to the PC. |
| Envelope saturates or is always high | Check the electrode contact and that the sensor supply is 3.3 V, not 5 V. |
| Raw values stuck at 0 or 4095 | A sensor output is shorted to a rail or not connected. |

## 10. Safety

- Power the sensors from 3.3 V only. Do not connect any input above 3.3 V.
- Share ground between the board and the sensors.
- Use the EMG sensors only on the skin as described in the project's ethics protocol.
