# Phase 0 result: second board (non-Sense XIAO nRF52840), bridge test

Date: 2026-12-06
Port: COM18 (USB VID 2886, PID 8045 in application mode)
Sensors: none connected
Result: **PASS** (sample rate, dropped samples, CRC errors)

## Board identity

The IMU probe (`tests/hardware/imu_probe/imu_probe.ino`) scans `Wire1` (the Sense IMU bus, pins 16/17) and reads the LSM6DS3 ID register. No device answered, so this board has no IMU. It is a non-Sense XIAO nRF52840, as stated by the user.

## Firmware

`acquisition/emg_1khz` compiled with `Seeeduino:nrf52:xiaonRF52840`: 44,332 bytes flash (5 %), 12,376 bytes RAM (5 %). Uploaded to COM18.

## Bridge health after 60 s (copy of `emg_bridge.py` with `SERIAL_PORT = "COM18"`; the repo file was not changed)

```json
{
  "ok": true,
  "bridgeRunning": true,
  "serialConnected": true,
  "portOpened": true,
  "isStreaming": true,
  "lastSampleAgoSec": 0.0,
  "totalSamplesReceived": 68910,
  "sampleRateHz": 999.9,
  "expectedSampleRateHz": 1000,
  "droppedSamples": 0,
  "sessionDroppedSamples": 0,
  "deviceRestarts": 0,
  "framesOk": 6891,
  "crcErrors": 0,
  "uploadQueue": 0,
  "uploadBatchesSent": 0,
  "uploadBatchesFailed": 0,
  "port": "COM18",
  "baudrate": 2000000,
  "sessionId": null,
  "currentPhase": "REST",
  "bufferSize": 0
}
```

## Criteria

| Criterion | Required | Measured | Result |
|---|---|---|---|
| `sampleRateHz` | 990 to 1010 | 999.9 | pass |
| `droppedSamples` | 0 | 0 | pass |
| `crcErrors` | 0 | 0 | pass |

Not done: sensor checks (no sensors connected), flash record for this board (the upload output was not kept in this file).
