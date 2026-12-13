// Test tool, not part of the acquisition firmware. Used for board-compatibility checks
// (Sense or non-Sense) and kept for the mouse-mode work (Phase 8, needs an IMU).
// IMU probe: tells a Seeed XIAO nRF52840 Sense (LSM6DS3TR-C IMU on Wire1, pins 16/17)
// from the non-Sense board. Read the output on the serial port at any baud rate.
// Expected: Sense -> ack at 0x6A and WHO_AM_I = 0x6A; non-Sense -> no ack.
#include <Adafruit_TinyUSB.h>
#include <Wire.h>
#include <nrf.h>

static void readWhoAmI(uint8_t addr) {
  Wire1.beginTransmission(addr);
  Wire1.write(0x0F);                 // WHO_AM_I register
  uint8_t err = Wire1.endTransmission(true);
  if (err != 0) {
    Serial.print("no ack at 0x"); Serial.println(addr, HEX);
    return;
  }
  Wire1.requestFrom(addr, (uint8_t)1);
  if (Wire1.available()) {
    uint8_t id = Wire1.read();
    Serial.print("WHO_AM_I at 0x"); Serial.print(addr, HEX);
    Serial.print(" = 0x"); Serial.println(id, HEX);
  } else {
    Serial.print("no read at 0x"); Serial.println(addr, HEX);
  }
}

static void runProbe() {
  Serial.println("IMU probe start");
  int found = 0;
  for (uint8_t a = 1; a < 127; a++) {
    Wire1.beginTransmission(a);
    if (Wire1.endTransmission() == 0) {
      Serial.print("ack at 0x"); Serial.println(a, HEX);
      found++;
    }
  }
  Serial.print("devices acknowledged: "); Serial.println(found);
  readWhoAmI(0x6A);
  readWhoAmI(0x6B);
  Serial.println("IMU probe done");
}

void setup() {
  Serial.begin(115200);
  // Power 6D_PWR (P1.08) with high drive (H0H1); standard drive sags under the
  // LSM6DS3TR-C load and pulls Wire1 SDA/SCL low on XIAO nRF52840 Sense.
  NRF_P1->PIN_CNF[8] = (GPIO_PIN_CNF_DIR_Output << GPIO_PIN_CNF_DIR_Pos)
                     | (GPIO_PIN_CNF_INPUT_Disconnect << GPIO_PIN_CNF_INPUT_Pos)
                     | (GPIO_PIN_CNF_PULL_Disabled << GPIO_PIN_CNF_PULL_Pos)
                     | (GPIO_PIN_CNF_DRIVE_H0H1 << GPIO_PIN_CNF_DRIVE_Pos)
                     | (GPIO_PIN_CNF_SENSE_Disabled << GPIO_PIN_CNF_SENSE_Pos);
  NRF_P1->OUTSET = (1UL << 8);
  delay(100);
  Wire1.begin();
}

void loop() {
  runProbe();
  delay(3000);   // repeat so a late USB connection still sees the result
}
