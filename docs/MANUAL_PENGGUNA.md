# Manual pengguna: semg-device

Versi Bahasa Inggris: [USER_MANUAL.md](USER_MANUAL.md)

Manual ini untuk mengompilasi firmware, mengunggahnya ke Seeed XIAO nRF52840 Sense, dan memastikan papan mengambil sampel dengan benar.

## 1. Yang diperlukan

- Seeed XIAO nRF52840 Sense (atau XIAO nRF52840) dan kabel USB-C untuk data (bukan kabel hanya pengisian daya)
- Enam modul sensor EMG analog ("Hello sEMG") yang terhubung ke A0 sampai A5 dan diberi daya dari **3,3 V** (jangan pernah 5 V)
- PC dengan Windows 10 atau 11 (sistem lain dapat memakai alat yang sama)
- Arduino IDE 2 **atau** arduino-cli 1.x

## 2. Pasang dukungan papan

1. Pasang Arduino IDE 2 atau arduino-cli.
2. Tambahkan paket papan Seeed nRF52, lalu pasang **Seeed nRF52 Boards** (`Seeeduino:nrf52`). Versi yang dipakai untuk pemeriksaan kompilasi adalah 1.1.13.
3. Periksa nama papan dengan `arduino-cli board listall | findstr xiao`. Papan yang dipakai proyek ini adalah `Seeeduino:nrf52:xiaonRF52840Sense`.

## 3. Ambil kode

```bash
git clone https://github.com/meizano/semg-device.git
cd semg-device
```

## 4. Kompilasi

Dari folder `semg-device`:

```bash
arduino-cli compile --fqbn Seeeduino:nrf52:xiaonRF52840Sense --library lib/emg_dsp acquisition/emg_1khz
```

Akhir keluaran yang diharapkan:

```
Sketch uses 44332 bytes (5%) of program storage space.
Global variables use 12376 bytes (5%) of dynamic memory.
```

Pengguna Arduino IDE 2: salin atau tautkan `lib/emg_dsp` ke folder `libraries` Arduino, buka `acquisition/emg_1khz/emg_1khz.ino`, lalu tekan Verify.

## 5. Unggah ke papan

Hubungkan papan dengan USB. Gunakan arduino-cli (atau tombol Upload di IDE). Cari port terlebih dahulu:

```bash
arduino-cli board list
arduino-cli upload -p COM5 --fqbn Seeeduino:nrf52:xiaonRF52840Sense acquisition/emg_1khz
```

Ganti `COM5` dengan port yang tampil. Jika unggahan gagal, tekan dua kali tombol reset pada papan untuk masuk ke mode bootloader, lalu unggah lagi.

## 6. Periksa keluaran

Sketch secara default mengirim frame biner. Untuk pemeriksaan manual, ubah `OUTPUT_BINARY` menjadi `0` di `acquisition/emg_1khz/emg_1khz.ino`, unggah ulang, lalu buka Serial Monitor dengan baud rate berapa pun. Anda akan melihat satu baris per sampel:

```
seq,r1,r2,r3,r4,r5,r6,p1,p2,p3,p4,p5,p6
```

- `r1`–`r6`: nilai mentah 12-bit (0 sampai 4095 = 0 sampai 3,6 V). Saat istirahat sekitar 2048.
- `p1`–`p6`: envelope terfilter yang dikuadratkan. Mendekati nol saat istirahat.
- Kembalikan `OUTPUT_BINARY` ke `1` sebelum merekam dengan bridge.

## 7. Periksa laju sampling (uji penerimaan Fase 0)

Uji ini memerlukan bridge dari `semg-acquisition`:

1. Jalankan bridge (lihat manual `semg-acquisition`) dengan papan terhubung.
2. Rekam selama 60 detik.
3. Periksa `http://127.0.0.1:8000/health`. Kolom `sampleRateHz` harus antara **990 dan 1010**, `droppedSamples` harus **0**, dan `crcErrors` harus **0**.

Jika laju jauh di bawah 1000 Hz, papan menjalankan sketch lama atau `OUTPUT_BINARY` bernilai 0. Unggah ulang.

Catat hasilnya di log proyek beserta tanggal dan perintah yang dipakai. Ini wajib sebelum rekaman dipakai untuk tesis.

## 8. Jalankan uji golden di PC

Uji ini memastikan filter C++ sama dengan filter Python yang dipakai untuk pelatihan. Uji memerlukan g++ dan paket Python `semg-pp-ml`.

```bash
g++ -std=c++11 -O2 -Wall -Wextra -I lib/emg_dsp/src tests/golden/golden_harness.cpp -o golden_harness
cd ../semg-pp-ml
pytest tests/test_deployable.py -q
```

Yang diharapkan: semua uji lulus. Uji dilewati (bukan gagal) jika g++ tidak ada.

## 9. Pemecahan masalah

| Masalah | Yang harus dilakukan |
|---|---|
| Unggahan gagal dengan "no device" | Gunakan kabel data. Tekan dua kali reset untuk masuk ke bootloader. Tutup program yang memakai port COM. |
| Papan tidak tampil | Periksa kabel dan pemasangan paket papan. Coba port USB lain. |
| `sampleRateHz` jauh di bawah 1000 | Unggah ulang dengan sketch terbaru. Gunakan port USB langsung, bukan hub. |
| `crcErrors` naik | Kabel USB longgar atau panjang; hubungkan langsung ke PC. |
| Envelope selalu tinggi | Periksa kontak elektroda dan pastikan catu sensor 3,3 V, bukan 5 V. |
| Nilai mentah tetap 0 atau 4095 | Keluaran sensor terhubung singkat ke rel daya atau tidak terhubung. |

## 10. Keselamatan

- Beri daya sensor hanya dari 3,3 V. Jangan hubungkan masukan di atas 3,3 V.
- Gunakan ground bersama antara papan dan sensor.
- Gunakan sensor EMG hanya pada kulit sesuai protokol etik proyek.
