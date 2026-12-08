// Constants shared by the page and the device layers.
// Protocol values must match firmware/emg_1khz (lib/emg_dsp/src/emg_dsp.h).

export const NUM_CH = 6;
export const USB_RATE = 1000;            // samples per second over USB
export const BLE_RATE = 100;             // live RMS windows per second over Bluetooth
export const SVC_UUID = 'a5e10001-7c3e-4b8a-9d2f-5e6a1b0c3d47';
export const CHR_UUID = 'a5e10002-7c3e-4b8a-9d2f-5e6a1b0c3d47';
export const CTL_UUID = 'a5e10003-7c3e-4b8a-9d2f-5e6a1b0c3d47';
export const BLE_NAME = 'XIAO-sEMG';
export const USB_VID = 0x2886;
export const COLORS = ['#1f6feb', '#d9480f', '#2b8a3e', '#862e9c', '#c2255c', '#0b7285'];

export const USB_BAUD = 115200;          // ignored by USB CDC, kept for the API
export const BLE_CONNECT_ATTEMPTS = 3;   // Web Bluetooth often fails on the first try in Windows
export const BLE_SETTLE_MS = 500;
export const BLE_RETRY_DELAY_MS = 700;
export const SIM_RATE_MS = 20;           // simulator: one batch every 20 ms

export const PLOT_HZ = 200;
export const PLOT_SECONDS = 5;
export const PLOT_N = PLOT_HZ * PLOT_SECONDS;
export const CHUNK = 1000;               // samples per IndexedDB chunk
export const STATS_MS = 1000;
export const DB_NAME = 'semg_xiao_test';

export const SETTINGS_FILE = 'settings.json';
export const SETTINGS_API = 'api/settings';
export const LANG_DIR = 'lang';
export const LANGUAGES = ['en', 'id', 'ms'];
export const LOCALES = { en: 'en-GB', id: 'id-ID', ms: 'ms-MY' };
export const REST_LABEL = 'rest';
export const HID_MAX = 12;               // firmware gesture keys 1..12
