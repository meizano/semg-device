// Live signal model: a 5 s plot buffer at 200 Hz per channel, and stream statistics.
import { NUM_CH, PLOT_HZ, PLOT_N } from '../config.js';

export class LiveSignal {
  constructor() {
    this.plotAmp = Array.from({ length: NUM_CH }, () => new Float32Array(PLOT_N));
    this.plotRaw = Array.from({ length: NUM_CH }, () => new Float32Array(PLOT_N));
    this.reset();
  }

  reset() {
    for (let c = 0; c < NUM_CH; c++) { this.plotAmp[c].fill(0); this.plotRaw[c].fill(NaN); }
    this.pos = 0;
    this.decim = 0;
    this.decimMax = new Float64Array(NUM_CH);
    this.lastIdx = null;
    this.dropped = 0;
    this.count = 0;
    this.rate = 0;
    this.chMax = new Float64Array(NUM_CH);
    this.activeCh = 0;
  }

  // amp: |signal| (USB: sqrt of env) or RMS (BLE). raw: Uint16Array or null.
  // idx: sample index; rateHz: samples per second of this source.
  ingest(idx, raw, amp, rateHz) {
    this.count++;
    if (this.lastIdx !== null) {
      const gap = idx - this.lastIdx - 1;
      if (gap > 0 && gap < 1e7) this.dropped += gap;
    }
    this.lastIdx = idx;
    for (let c = 0; c < NUM_CH; c++) {
      const a = amp[c];
      if (a > this.decimMax[c]) this.decimMax[c] = a;
      const lvl = raw ? raw[c] : a;
      if (lvl > this.chMax[c]) this.chMax[c] = lvl;
    }
    // Reduce to PLOT_HZ; keep the peak of each step so spikes are not lost
    const step = rateHz / PLOT_HZ;
    const pushes = step >= 1 ? (++this.decim >= step ? 1 : 0) : Math.round(1 / step);
    if (pushes) {
      this.decim = 0;
      for (let k = 0; k < pushes; k++) {
        for (let c = 0; c < NUM_CH; c++) {
          this.plotAmp[c][this.pos] = this.decimMax[c];
          this.plotRaw[c][this.pos] = raw ? raw[c] : NaN;
        }
        this.pos = (this.pos + 1) % PLOT_N;
      }
      this.decimMax.fill(0);
    }
  }

  // Called once per second: samples per second and the highest active channel
  tick() {
    this.rate = this.count;
    this.count = 0;
    let a = 0;
    for (let c = 0; c < NUM_CH; c++) if (this.chMax[c] > 0) a = c + 1;
    this.activeCh = a;
    this.chMax.fill(0);
    return { rate: this.rate, dropped: this.dropped, activeCh: a };
  }
}
