// emg_features.h -- streaming time-domain features for one sEMG channel.
//
// Plain C++ (no Arduino dependencies). Matches semg-pp-ml
// src/semg_pp_ml/preprocessing/deployable.py feature by feature. Inputs are the
// filtered signal in normalised units (ADC counts minus mid-scale, divided by 2048).
//
//   MAV  mean absolute value                 mean(|x|)
//   RMS  root mean square                    sqrt(mean(x^2))
//   WL   waveform length                     sum(|x[n] - x[n-1]|)
//   ZC   zero crossings with dead zone       count(x[n]*x[n-1] < 0 and |x[n]-x[n-1]| >= zc_thr)
//   SSC  slope sign changes with dead zone   count((d[n]*d[n-1] < 0) and (|d[n]| >= ssc_thr or |d[n-1]| >= ssc_thr)),
//        where d[n] = x[n] - x[n-1]
//
// Usage: reset(); push(x) for each sample; when count() == window, read features() and reset().

#pragma once
#include <math.h>

namespace emg {

struct WindowFeatures {
  float mav = 0, rms = 0, wl = 0, zc = 0, ssc = 0;
};

class FeatureStream {
 public:
  FeatureStream() {}
  FeatureStream(float zc_thr, float ssc_thr) : zc_thr_(zc_thr), ssc_thr_(ssc_thr) {}

  void reset() {
    n_ = 0;
    sum_abs_ = sum_sq_ = wl_ = 0;
    zc_ = ssc_ = 0;
    prev_ = prev_d_ = 0;
    prev_d_valid_ = false;
  }

  void push(float x) {
    sum_abs_ += fabsf(x);
    sum_sq_ += x * x;
    if (n_ >= 1) {
      float d = x - prev_;
      wl_ += fabsf(d);
      if (prev_ * x < 0 && fabsf(d) >= zc_thr_) zc_++;
      if (prev_d_valid_ && prev_d_ * d < 0 &&
          (fabsf(d) >= ssc_thr_ || fabsf(prev_d_) >= ssc_thr_)) ssc_++;
      prev_d_ = d;
      prev_d_valid_ = true;
    }
    prev_ = x;
    n_++;
  }

  uint32_t count() const { return n_; }

  WindowFeatures features() const {
    WindowFeatures f;
    if (n_ == 0) return f;
    f.mav = sum_abs_ / n_;
    f.rms = sqrtf(sum_sq_ / n_);
    f.wl = wl_;
    f.zc = (float)zc_;
    f.ssc = (float)ssc_;
    return f;
  }

 private:
  float zc_thr_ = 0, ssc_thr_ = 0;
  uint32_t n_ = 0;
  float sum_abs_ = 0, sum_sq_ = 0, wl_ = 0;
  uint32_t zc_ = 0, ssc_ = 0;
  float prev_ = 0, prev_d_ = 0;
  bool prev_d_valid_ = false;
};

}  // namespace emg
