// golden_harness.cpp -- runs lib/emg_dsp on a recording and writes reference outputs.
//
// Build (PC, any C++11 compiler):
//   g++ -std=c++11 -O2 -I ../../lib/emg_dsp/src golden_harness.cpp -o golden_harness
// Run:
//   golden_harness <raw.bin> <filtered.txt> <features.txt> <window> <step> <zc_thr> <ssc_thr> [kq kr]
//
// kq kr (optional) enable the scalar Kalman step with those variances (normalised units).
//
// raw.bin      uint16 little-endian, interleaved [sample][6 channels], 12-bit ADC counts.
// filtered.txt one line per sample: 6 values, the band-passed signal divided by 2048
//              (normalised units). Each sample goes through emg::ChannelFilter::filter().
// features.txt one line per window: 30 values, channel-major (MAV RMS WL ZC SSC) for each
//              channel. Each window is pushed sample-by-sample into emg::FeatureStream.

#include <stdint.h>
#include <stdio.h>
#include <stdlib.h>
#include <vector>
#include "emg_dsp.h"
#include "emg_features.h"

int main(int argc, char** argv) {
  if (argc != 8 && argc != 10) {
    fprintf(stderr, "usage: %s raw.bin filtered.txt features.txt window step zc_thr ssc_thr [kq kr]\n", argv[0]);
    return 2;
  }
  const bool useKalman = (argc == 10);
  const size_t W = (size_t)atoi(argv[4]), S = (size_t)atoi(argv[5]);
  const float zc_thr = (float)atof(argv[6]), ssc_thr = (float)atof(argv[7]);
  const float FS = 1000.0f;

  FILE* fin = fopen(argv[1], "rb");
  if (!fin) { perror("open raw"); return 1; }
  std::vector<uint16_t> raw;
  uint16_t buf[6];
  while (fread(buf, sizeof(uint16_t), 6, fin) == 6) raw.insert(raw.end(), buf, buf + 6);
  fclose(fin);
  const size_t N = raw.size() / 6;

  // Same parameters as emg_1khz.ino: HP 20 Hz, notch 50 Hz (Q 5), LP 150 Hz.
  emg::ChannelFilter filt[emg::NUM_CH];
  for (int c = 0; c < emg::NUM_CH; c++) {
    filt[c].init(FS, 20.0f, 50.0f, 5.0f, 150.0f);
    if (useKalman) filt[c].setKalman((float)atof(argv[8]), (float)atof(argv[9]));
  }

  std::vector<float> y(N * 6);
  FILE* ff = fopen(argv[2], "w");
  if (!ff) { perror("open filtered"); return 1; }
  for (size_t n = 0; n < N; n++) {
    for (int c = 0; c < 6; c++) {
      float v = filt[c].filter(raw[n * 6 + c]) / 2048.0f;
      y[n * 6 + c] = v;
      fprintf(ff, c ? " %.9g" : "%.9g", v);
    }
    fprintf(ff, "\n");
  }
  fclose(ff);

  FILE* fe = fopen(argv[3], "w");
  if (!fe) { perror("open features"); return 1; }
  for (size_t s = 0; s + W <= N; s += S) {
    for (int c = 0; c < 6; c++) {
      emg::FeatureStream fs_(zc_thr, ssc_thr);
      fs_.reset();
      for (size_t i = s; i < s + W; i++) fs_.push(y[i * 6 + c]);
      emg::WindowFeatures f = fs_.features();
      fprintf(fe, c ? " %.9g %.9g %.9g %.9g %.9g" : "%.9g %.9g %.9g %.9g %.9g",
              f.mav, f.rms, f.wl, f.zc, f.ssc);
    }
    fprintf(fe, "\n");
  }
  fclose(fe);
  return 0;
}
