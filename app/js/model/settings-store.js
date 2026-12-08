// Settings: read and write settings.json through server.py (POST api/settings).
import { LANGUAGES, SETTINGS_FILE, SETTINGS_API, HID_MAX } from '../config.js';
import { normalizeChannels } from './channels.js';

export const DEFAULT_GESTURES = Object.freeze([
  { name: 'Telunjuk Atas', hid: 1 }, { name: 'Telunjuk Tengah', hid: 2 }, { name: 'Telunjuk Bawah', hid: 3 },
  { name: 'Middle Atas', hid: 4 }, { name: 'Middle Tengah', hid: 5 }, { name: 'Middle Bawah', hid: 6 },
  { name: 'Manis Atas', hid: 7 }, { name: 'Manis Tengah', hid: 8 }, { name: 'Manis Bawah', hid: 9 },
  { name: 'Kelingking Atas', hid: 10 }, { name: 'Kelingking Tengah', hid: 11 }, { name: 'Kelingking Bawah', hid: 12 },
]);

export const DEFAULT_SETTINGS = Object.freeze({
  language: 'en',
  defaultChannels: 'auto',
  defaultView: 'amp',
  defaultLabel: 'rest',
  gestures: DEFAULT_GESTURES,
});

const VIEWS = ['amp', 'raw'];
export const MAX_GESTURES = 40;

// Accepts only known keys and valid values; anything else falls back to the default.
export function sanitizeGestures(list) {
  if (!Array.isArray(list)) return null;
  const out = [];
  const seen = new Set();
  for (const g of list.slice(0, MAX_GESTURES)) {
    if (!g || typeof g !== 'object') continue;
    const name = typeof g.name === 'string' ? g.name.trim().slice(0, 60) : '';
    if (!name || seen.has(name.toLowerCase())) continue;
    seen.add(name.toLowerCase());
    let hid = null;
    if (Number.isInteger(g.hid) && g.hid >= 1 && g.hid <= HID_MAX) hid = g.hid;
    out.push({ name, hid });
  }
  return out;
}

export function sanitizeSettings(input) {
  const out = { ...DEFAULT_SETTINGS, gestures: DEFAULT_GESTURES.map(g => ({ ...g })) };
  if (!input || typeof input !== 'object') return out;
  if (LANGUAGES.includes(input.language)) out.language = input.language;
  const ch = normalizeChannels(input.defaultChannels);
  if (ch !== null) out.defaultChannels = ch;
  if (VIEWS.includes(input.defaultView)) out.defaultView = input.defaultView;
  if (typeof input.defaultLabel === 'string' && input.defaultLabel.trim()) out.defaultLabel = input.defaultLabel.trim().slice(0, 60);
  const g = sanitizeGestures(input.gestures);
  if (g !== null) out.gestures = g;
  return out;
}

// { settings, writable }. writable = false: the page was opened without server.py.
export async function loadSettings() {
  try {
    const res = await fetch(SETTINGS_FILE, { cache: 'no-store' });
    if (res.status === 404) return { settings: sanitizeSettings(null), writable: true };
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    return { settings: sanitizeSettings(await res.json()), writable: true };
  } catch (e) {
    return { settings: sanitizeSettings(null), writable: false };
  }
}

export async function saveSettings(settings) {
  const res = await fetch(SETTINGS_API, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(sanitizeSettings(settings)),
  });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return res.json();
}
