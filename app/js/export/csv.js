// CSV export of a saved session. Columns follow the recording mode.
import { NUM_CH } from '../config.js';

// Label active at each sample index (labels are marks: { i, label })
function labelAt(labels, i) {
  let cur = labels[0]?.label ?? '';
  for (const m of labels) { if (m.i <= i) cur = m.label; else break; }
  return cur;
}

export function sessionToCsv(meta, chunks) {
  const ch = meta.channels.length ? meta.channels : Array.from({ length: NUM_CH }, (_, i) => i + 1);
  const usb = meta.mode !== 'ble';          // simulator data has the USB layout
  const head = usb
    ? ['sample_index', 'label', ...ch.map(c => `raw_ch${c}`), ...ch.map(c => `env_ch${c}`)]
    : ['t_ms', 'label', ...ch.map(c => `rms_ch${c}`)];
  const lines = [head.join(',')];
  for (const k of chunks) {
    for (let i = 0; i < k.n; i++) {
      const idx = k.idx[i];
      const label = labelAt(meta.labels, idx).replace(/[",\n]/g, ' ');
      const cols = [];
      if (usb) {
        cols.push(idx, label);
        for (const c of ch) cols.push(k.raw[i * NUM_CH + c - 1]);
        for (const c of ch) cols.push(Math.round(Math.sqrt(k.env[i * NUM_CH + c - 1])));
      } else {
        cols.push(Math.round(idx * 1000 / meta.rateHz), label);
        for (const c of ch) cols.push(Math.round(k.rms[i * NUM_CH + c - 1]));
      }
      lines.push(cols.join(','));
    }
  }
  return lines.join('\n') + '\n';
}
