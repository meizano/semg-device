// Translations: lang/<code>.json. Missing keys fall back to English.
import { LANG_DIR, LANGUAGES, LOCALES } from '../config.js';

const dicts = {};
let current = 'en';
let dict = {};

async function fetchDict(code) {
  if (!dicts[code]) {
    const res = await fetch(`${LANG_DIR}/${code}.json`, { cache: 'no-cache' });
    if (!res.ok) throw new Error(`${code}.json: HTTP ${res.status}`);
    dicts[code] = await res.json();
  }
  return dicts[code];
}

export async function loadLanguageNames() {
  const names = {};
  for (const code of LANGUAGES) {
    try { names[code] = (await fetchDict(code))['lang.name'] || code; }
    catch (e) { names[code] = code; }
  }
  return names;
}

export async function setLanguage(code) {
  const lang = LANGUAGES.includes(code) ? code : 'en';
  dict = await fetchDict(lang);
  await fetchDict('en').catch(() => {});
  current = lang;
  document.documentElement.lang = lang;
  applyStatic();
  return lang;
}

export function currentLanguage() { return current; }

export function t(key, vars = {}) {
  let s = dict[key] ?? dicts.en?.[key] ?? key;
  for (const [k, v] of Object.entries(vars)) s = s.split(`{${k}}`).join(String(v));
  return s;
}

function locale() { return LOCALES[current] || 'en-GB'; }
export function fmtNum(n, digits = 0) {
  return Number(n).toLocaleString(locale(), { minimumFractionDigits: digits, maximumFractionDigits: digits });
}
export function fmtInt(n) { return fmtNum(n, 0); }
export function fmtDateTime(iso) { return new Date(iso).toLocaleString(locale()); }

export function applyStatic(root = document) {
  root.querySelectorAll('[data-i18n]').forEach(el => { el.textContent = t(el.dataset.i18n); });
  root.querySelectorAll('[data-i18n-placeholder]').forEach(el => { el.placeholder = t(el.dataset.i18nPlaceholder); });
  root.querySelectorAll('[data-i18n-aria]').forEach(el => { el.setAttribute('aria-label', t(el.dataset.i18nAria)); });
  document.title = t('app.docTitle');
}
