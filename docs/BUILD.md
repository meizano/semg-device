# Building the firmware and the golden tests

## Library: `lib/emg_dsp`

`lib/emg_dsp` is the one copy of the shared C++ code:

- `src/emg_dsp.h`: filters (`emg::ChannelFilter`), frame packing (`emg::packFrame`, binary frame v1).
- `src/emg_features.h`: streaming features (`emg::FeatureStream`: MAV, RMS, WL, ZC with dead zone, SSC).
- `library.properties`: makes it an Arduino library.

## Acquisition sketch (Arduino core for XIAO nRF52840 Sense)

Sketch: `acquisition/emg_1khz/emg_1khz.ino`, which includes `<emg_dsp.h>`.

Arduino IDE 2: copy or link `lib/emg_dsp` into your Arduino `libraries` folder, then compile as usual.

arduino-cli, from the `semg-device` folder:

```bash
arduino-cli compile --fqbn Seeeduino:nrf52:xiaonRF52840Sense --library lib/emg_dsp acquisition/emg_1khz
```

## Golden harness (PC)

`tests/golden/golden_harness.cpp` runs the same header code on a recording and writes the filtered signal and window features. `semg-pp-ml/tests/test_deployable.py` builds and runs it automatically, and compares it with the Python filter (tolerance 1e-4, normalised units).

Manual build:

```bash
g++ -std=c++11 -O2 -Wall -Wextra -I lib/emg_dsp/src tests/golden/golden_harness.cpp -o golden_harness
```
