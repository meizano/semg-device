// Channel selection. The setting (defaultChannels) is one of:
//   'auto' : show the channels that carry signal; record up to the last active one
//   'none' : no channel shown or recorded
//   'all'  : all six
//   '1,3,5': a list of channel numbers (1-based)
// The firmware always samples all six; this only selects what the page shows and saves.
import { NUM_CH } from '../config.js';

export const CH_MODES = ['auto', 'none', 'all'];
const LIST_RE = /^[1-6](,[1-6])*$/;

export function normalizeChannels(v) {
  if (typeof v !== 'string') return null;
  const s = v.trim();
  if (s === '' || CH_MODES.includes(s)) return s;
  if (!LIST_RE.test(s)) return null;
  return [...new Set(s.split(',').map(Number))].sort((a, b) => a - b).join(',');
}

export function channelMode(sel) { return CH_MODES.includes(sel) ? sel : 'custom'; }

// Channel numbers (1-based) explicitly listed in the setting
export function listed(sel) {
  if (CH_MODES.includes(sel) || sel === '') return [];
  return sel.split(',').map(Number);
}

// Channels shown in the plot. 'auto' uses the active channels (signal seen recently).
export function shownNumbers(sel, activeCh = 0) {
  if (sel === 'all') return Array.from({ length: NUM_CH }, (_, i) => i + 1);
  if (sel === 'none' || sel === '') return [];
  if (sel === 'auto') return Array.from({ length: Math.max(1, activeCh || 1) }, (_, i) => i + 1);
  return listed(sel);
}

// Channels saved when recording starts: 'auto' keeps up to the last active channel
export function recordedNumbers(sel, activeCh = 0) {
  if (sel === 'all') return Array.from({ length: NUM_CH }, (_, i) => i + 1);
  if (sel === 'none' || sel === '') return [];
  if (sel === 'auto') return Array.from({ length: Math.max(1, activeCh || NUM_CH) }, (_, i) => i + 1);
  return listed(sel);
}
