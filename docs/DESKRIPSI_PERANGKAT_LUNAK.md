# Deskripsi perangkat lunak: semg-device

Versi Bahasa Inggris: [SOFTWARE_DESCRIPTION.md](SOFTWARE_DESCRIPTION.md)

## 1. Identifikasi

| Item | Nilai |
|---|---|
| Nama | semg-device |
| Jenis | Firmware tertanam dan pustaka C++ bersama (perangkat lunak open source) |
| Tujuan | Mengambil sampel dan mengirim enam kanal electromyography permukaan (sEMG) pada 1000 Hz tetap dengan papan Seeed XIAO nRF52840 Sense |
| Bagian dari | Penelitian tesis "Machine Learning-Based sEMG Finger-Palm Gesture Classification for One-Handed Mixed Reality Text Input" (Universiti Teknikal Malaysia Melaka) |
| Bahasa | C++ (kerangka Arduino; C++11 untuk uji di PC) |
| Perangkat keras sasaran | Seeed XIAO nRF52840 / XIAO nRF52840 Sense; enam modul sensor EMG analog yang diberi daya 3,3 V |
| Repositori | https://github.com/meizano/semg-device |
| Versi | Gunakan hash commit rilis yang didaftarkan (`git rev-parse HEAD`) |
| Pemegang hak cipta | Meizano |
| Tahun | 2026 |
| Lisensi | Akan disediakan kemudian |

## 2. Fungsi

1. **Pengambilan sampel dengan laju tetap.** Timer perangkat keras memicu konverter analog-ke-digital nRF52840 (SAADC) setiap 1 ms dan membaca enam kanal dalam satu pemindaian. CPU tidak berada di jalur pengambilan sampel, sehingga laju tidak bergantung pada lalu lintas USB.
2. **Pengolahan sinyal.** Setiap kanal melewati rantai filter kausal: high-pass 20 Hz, notch 50 Hz (Q 5), low-pass 150 Hz, semuanya bagian IIR orde dua (biquad). Keluaran dikuadratkan untuk memperoleh envelope. Langkah Kalman skalar opsional dapat diaktifkan di pustaka (nonaktif di sketch).
3. **Streaming biner.** Setiap 10 ms firmware mengirim satu frame biner lewat USB serial: kata sinkronisasi dua byte, byte versi, nomor urut 32-bit, 10 pemindaian nilai mentah enam kanal 12-bit, 10 pemindaian envelope, dan CRC-16. Frame berukuran 370 byte. Nomor urut menghitung sampel sejak perangkat menyala, sehingga sampel yang hilang tampak sebagai celah.
4. **Mode teks untuk pengecekan.** Saklar saat kompilasi mengirim teks yang dipisahkan koma, untuk diperiksa dengan serial monitor.
5. **Pustaka bersama (`lib/emg_dsp`).** Filter, pembentukan frame, dan fitur streaming (MAV, RMS, WL, ZC dengan dead zone, SSC). Kode yang sama dipakai oleh sketch dan oleh harness uji di PC.
6. **Uji golden di PC.** Harness C++ menjalankan pustaka pada sinyal rekaman. Uji di paket Python `semg-pp-ml` membandingkan keluarannya dengan implementasi Python (toleransi 1e-4).

Firmware hanya satu arah. Ia tidak pernah membaca dari port serial dan tidak mengetahui sesi, fase, atau label.

## 3. Komponen

| Path | Isi |
|---|---|
| `acquisition/emg_1khz/emg_1khz.ino` | Sketch: timer, SAADC, ring buffer, keluaran frame |
| `lib/emg_dsp/src/emg_dsp.h` | Filter, Kalman opsional, pembentukan frame (pustaka) |
| `lib/emg_dsp/src/emg_features.h` | Fitur streaming berbasis waktu (pustaka) |
| `lib/emg_dsp/library.properties` | Metadata pustaka Arduino |
| `tests/golden/golden_harness.cpp` | Harness PC untuk uji golden |
| `docs/BUILD.md` | Petunjuk kompilasi |
| `docs/ESP32_TEST_RIG.md` | Petunjuk rig uji dua kanal |
| `inference/`, `model/` | Disediakan untuk pengklasifikasi di perangkat dan keyboard BLE; belum diimplementasikan |

## 4. Masukan dan keluaran

- **Masukan:** enam tegangan analog pada pin A0 sampai A5, 0 sampai 3,3 V, dari modul sensor EMG yang diberi daya 3,3 V. Masukan tidak boleh melebihi 3,3 V.
- **Keluaran (mode biner):** satu frame 370 byte setiap 10 ms lewat USB serial, format versi 1. Definisi format: `lib/emg_dsp/src/emg_dsp.h`. Parser: `emg_bridge.py` di `semg-acquisition`.
- **Keluaran (mode teks):** satu baris per sampel, `seq,r1..r6,p1..p6`.

## 5. Teknologi dan dependensi

- Kerangka Arduino dengan paket papan Seeed nRF52 Boards (`Seeeduino:nrf52`, versi 1.1.13 untuk pemeriksaan kompilasi).
- Register SDK nRF52840 (TIMER4, PPI, SAADC dengan EasyDMA).
- Tidak ada pustaka pihak ketiga pada sketch.
- Uji PC: kompilator C++11 (g++) dan Python 3 dengan pytest di `semg-pp-ml`.

## 6. Status kompilasi dan verifikasi

| Pemeriksaan | Hasil |
|---|---|
| Sketch terkompilasi dengan `arduino-cli` untuk `Seeeduino:nrf52:xiaonRF52840Sense` | Lulus. Flash 44.332 byte (5 %), RAM 12.376 byte (5 %). |
| Uji golden (filter, fitur, Kalman aktif dan nonaktif) | Lulus (di suite uji Python `semg-pp-ml`) |
| Laju sampling pada perangkat keras 990 sampai 1010 Hz, tanpa sampel hilang, tanpa kesalahan CRC | **Belum diukur.** Ini uji penerimaan Fase 0. |

Firmware belum diverifikasi waktunya pada papan fisik. Jangan menganggap rekaman darinya valid sebelum uji tersebut lulus.

## 7. Batasan

- Waktu dan integritas frame belum diverifikasi pada perangkat keras (lihat bagian 6).
- Belum ada pengklasifikasi di perangkat atau keyboard Bluetooth (direncanakan, Fase 6).
- Rekaman sebelum firmware 1000 Hz (sekitar 150 Hz, 10-bit, kolom berselang-seling) tidak kompatibel dengan firmware ini.

## 8. Pengarang dan pengembangan

- Ditulis oleh penulis proyek dengan bantuan AI (Claude, oleh Anthropic). Kode ditinjau dan dikompilasi oleh penulis. Riwayat git adalah catatan resmi.
- Pemegang hak cipta: Meizano, 2026.
- Tanggal rilis pertama: 2026.

## 9. Perangkat lunak terkait

- `semg-acquisition`: bridge dan aplikasi web yang merekam sesi dan memberi label pada data.
- `semg-pp-ml`: pra-pemrosesan, pelatihan, dan ekspor pengklasifikasi. Memakai definisi filter dan uji firmware ini.
