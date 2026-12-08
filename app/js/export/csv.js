// CSV export of a saved session. One schema for USB and Bluetooth, matching the
// semg-acquisition export column names where they apply:
//   sample_index, elapsed_ms  : 1 unit = 1 ms (Bluetooth windows step by 10)
//   source                    : usb | ble | sim
//   phase                     : REST for the rest label, ACTION for a gesture label
//   is_transition             : 0 (not marked by this app)
//   gesture                   : gesture name, empty for rest
//   raw_ch1..6                : ADC counts (USB only; empty for channels not recorded)
//   proc_ch1..6               : squared envelope from the board (USB only)
//   rms_ch1..6                : RMS in counts (Bluetooth only)
//   participant_id, session_id: codes entered before recording (no names)
import { NUM_CH, REST_LABEL } from '../config.js';

const CH = Array.from({ length: NUM_CH }, (_, i) => i + 1);

// Label active at each sample index (labels are marks: { i, label })
function labelAt(labels, i) {
  let cur = labels[0]?.label ?? REST_LABEL;
  for (const m of labels) { if (m.i <= i) cur = m.label; else break; }
  return cur;
}

const HEAD = [
  'sample_index', 'elapsed_ms', 'source', 'phase', 'is_transition', 'gesture',
  ...CH.map(c => `raw_ch${c}`), ...CH.map(c => `proc_ch${c}`), ...CH.map(c => `rms_ch${c}`),
  'participant_id', 'session_id',
];

export function sessionToCsv(meta, chunks) {
  const rec = new Set(meta.channels && meta.channels.length ? meta.channels : CH);
  const isBle = meta.mode === 'ble';
  const source = meta.mode === 'sim' ? 'sim' : meta.mode === 'ble' ? 'ble' : 'usb';
  const lines = [HEAD.join(',')];
  for (const k of chunks) {
    for (let i = 0; i < k.n; i++) {
      const idx = k.idx[i];
      const ms = isBle ? idx * 10 : idx;                 // windows are 10 ms apart
      const label = labelAt(meta.labels, idx);
      const isRest = label === REST_LABEL;
      const cols = [ms, ms, source, isRest ? 'REST' : 'ACTION', 0, isRest ? '' : label.replace(/[",\n]/g, ' ')];
      for (const c of CH) cols.push(!isBle && rec.has(c) ? k.raw[i * NUM_CH + c - 1] : '');
      for (const c of CH) cols.push(!isBle && rec.has(c) ? k.env[i * NUM_CH + c - 1] : '');
      for (const c of CH) cols.push(isBle && rec.has(c) ? Math.round(k.rms[i * NUM_CH + c - 1]) : '');
      cols.push(meta.participantId || '', meta.sessionCode || '');
      lines.push(cols.join(','));
    }
  }
  return lines.join('\n') + '\n';
}
