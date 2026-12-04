# semg-device

Firmware and shared C++ library for a six-channel surface EMG (sEMG) acquisition board at a fixed 1000 Hz. Target: Seeed XIAO nRF52840 Sense.

Part of the thesis "Machine Learning-Based sEMG Finger-Palm Gesture Classification for One-Handed Mixed Reality Text Input".

- [Software description](docs/SOFTWARE_DESCRIPTION.md): what the software does, components, inputs and outputs, status and limitations
- [User manual](docs/USER_MANUAL.md): build, flash, check the output and the sampling rate, troubleshooting
- [Build notes](docs/BUILD.md) and [ESP32 test rig](docs/ESP32_TEST_RIG.md)

Quick start:

```bash
arduino-cli compile --fqbn Seeeduino:nrf52:xiaonRF52840Sense --library lib/emg_dsp acquisition/emg_1khz
```

Status: the sketch compiles. The 1000 Hz timing check on hardware is not done yet.

License: To be provided later.
