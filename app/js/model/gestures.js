// Gesture list: names and the HID key number (1..12) each one sends to the PC.
// Stored in settings.json. Entries without a key are recorded but send nothing.
import { HID_MAX } from '../config.js';

// The key shown next to a number, as the firmware types it (P1-P9 = 1-9, P10 = q, P11 = 0, P12 = w)
const KEY_CHAR = { 10: 'q', 11: '0', 12: 'w' };
export function keyChar(hid) {
  if (hid === null || hid === undefined) return '';
  return KEY_CHAR[hid] ?? String(hid);
}

export function validHid(n) { return Number.isInteger(n) && n >= 1 && n <= HID_MAX; }

// Next free key number (keys are unique) or null if all are taken
export function freeHid(list) {
  const used = new Set(list.map(g => g.hid).filter(v => v !== null));
  for (let n = 1; n <= HID_MAX; n++) if (!used.has(n)) return n;
  return null;
}
