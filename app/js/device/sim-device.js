// Simulator: makes realistic-looking samples without hardware, for testing the page.
import { NUM_CH, SIM_RATE_MS } from '../config.js';

export class SimDevice {
  constructor({ onScans, onWindow, onDisconnect } = {}) {
    this.onScans = onScans;           // (seq, raw, env) per scan, 1000 per second
    this.onWindow = onWindow;         // (win, rms) per 10 ms, 100 per second
    this.onDisconnect = onDisconnect;
    this.timer = null;
    this.seq = 0;
    this.t = 0;
  }

  async connect() {
    this.timer = setInterval(() => this._batch(), SIM_RATE_MS);
  }

  _batch() {
    const per = SIM_RATE_MS;                     // scans per batch at 1000 Hz
    for (let i = 0; i < per; i++) {
      const raw = new Uint16Array(NUM_CH), env = new Float64Array(NUM_CH);
      for (let c = 0; c < NUM_CH; c++) {
        const burst = Math.sin(this.t / 300 + c) > 0.6 ? 900 : 0;   // bursts on some channels
        const v = 2048 + burst * Math.sin(this.t / 3 + c) + 30 * (Math.random() - 0.5);
        raw[c] = Math.max(0, Math.min(4095, Math.round(v)));
        const y = raw[c] - 2048;
        env[c] = y * y;
      }
      this.onScans?.(this.seq, raw, env);
      if (this.seq % 10 === 0) {
        const rms = new Float64Array(NUM_CH);
        for (let c = 0; c < NUM_CH; c++) rms[c] = Math.abs(Math.sin(this.t / 300 + c)) * 400;
        this.onWindow?.(this.seq / 10, rms);
      }
      this.seq++; this.t++;
    }
  }

  async sendKey() { /* no PC key output in simulation */ }

  async disconnect() {
    clearInterval(this.timer);
    this.timer = null;
  }
}
