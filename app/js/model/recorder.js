// Recording: collects samples in chunks and writes them to IndexedDB in order.
// Labels are kept as (sample index -> label) marks, so each row can show its label.
import { CHUNK, USB_RATE, BLE_RATE, NUM_CH } from '../config.js';

function newBuf(mode) {
  return mode === 'ble'
    ? { n: 0, idx: new Uint32Array(CHUNK), rms: new Uint16Array(CHUNK * NUM_CH) }
    : { n: 0, idx: new Uint32Array(CHUNK), raw: new Uint16Array(CHUNK * NUM_CH), env: new Float64Array(CHUNK * NUM_CH) };
}

export class Recorder {
  constructor(db, { onError } = {}) {
    this.db = db;
    this.onError = onError || (() => {});
    this.cur = null;
  }

  get active() { return this.cur !== null; }
  get id() { return this.cur ? this.cur.meta.id : null; }
  elapsedMs() { return this.cur ? performance.now() - this.cur.t0 : 0; }

  async start({ name, mode, channels, label, participantId, sessionCode }) {
    const meta = {
      name, mode, channels, participantId, sessionCode,                       // channels: 1-based numbers saved
      rateHz: mode === 'ble' ? BLE_RATE : USB_RATE,
      startedAt: new Date().toISOString(), endedAt: null,
      nSamples: 0, nChunks: 0, firstIdx: null, lastIdx: null, dropped: 0,
      labels: [{ i: 0, label }],
    };
    meta.id = await this.db.addSession(meta);
    this.cur = { meta, buf: newBuf(mode), t0: performance.now(), saving: Promise.resolve(), label };
    return meta.id;
  }

  setLabel(label) {
    if (!this.cur || label === this.cur.label) return;
    this.cur.label = label;
    const m = this.cur.meta;
    const i = m.lastIdx === null ? 0 : m.lastIdx - m.firstIdx + 1;
    m.labels.push({ i, label });
  }

  push(idx, raw, env, rms) {
    const R = this.cur, m = R.meta, b = R.buf;
    if (m.firstIdx === null) m.firstIdx = idx;
    else if (m.lastIdx !== null && idx > m.lastIdx + 1) m.dropped += idx - m.lastIdx - 1;
    m.lastIdx = idx;
    b.idx[b.n] = idx - m.firstIdx;
    for (let c = 0; c < NUM_CH; c++) {
      if (rms) b.rms[b.n * NUM_CH + c] = rms[c];
      else { b.raw[b.n * NUM_CH + c] = raw[c]; b.env[b.n * NUM_CH + c] = env[c]; }
    }
    b.n++;
    m.nSamples++;
    if (b.n >= CHUNK) this.flush();
  }

  flush() {
    const R = this.cur;
    if (!R) return null;
    const b = R.buf, m = R.meta;
    if (b.n === 0) return R.saving;
    const no = m.nChunks++;
    const chunk = { sid: m.id, no, n: b.n, idx: b.idx.slice(0, b.n) };
    if (b.rms) chunk.rms = b.rms.slice(0, b.n * NUM_CH);
    else { chunk.raw = b.raw.slice(0, b.n * NUM_CH); chunk.env = b.env.slice(0, b.n * NUM_CH); }
    R.buf = newBuf(m.mode);
    const metaCopy = { ...m, labels: m.labels.slice() };
    R.saving = R.saving
      .then(() => this.db.putChunk(chunk))
      .then(() => this.db.putSession(metaCopy))
      .catch(e => this.onError(e));
    return R.saving;
  }

  async stop() {
    const R = this.cur;
    if (!R) return null;
    this.flush();
    R.meta.endedAt = new Date().toISOString();
    const m = { ...R.meta, labels: R.meta.labels.slice() };
    this.cur = null;
    await R.saving;
    await this.db.putSession(m);
    return m;
  }
}
