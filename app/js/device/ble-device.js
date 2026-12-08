// Bluetooth (Web Bluetooth): live RMS windows (100 per second) and gesture keys.
// Connection retries are needed because GATT in Windows often fails on the first try.
import {
  SVC_UUID, CHR_UUID, CTL_UUID, BLE_NAME, BLE_CONNECT_ATTEMPTS, BLE_SETTLE_MS, BLE_RETRY_DELAY_MS,
} from '../config.js';
import { parseBle } from './protocol.js';
import { log, errInfo } from '../services/diagnostics.js';

const S = 'ble';
const delay = ms => new Promise(r => setTimeout(r, ms));

export class BleDevice {
  static supported() { return 'bluetooth' in navigator; }

  constructor({ onWindow, onDisconnect, onAttempt } = {}) {
    this.onWindow = onWindow;           // (win, rms: Float64Array(6))
    this.onDisconnect = onDisconnect;
    this.onAttempt = onAttempt;
    this.dev = null;
    this.live = null;
    this.ctl = null;
    this.connected = false;
    this.win32 = null;
    this.stats = { notifs: 0, windows: 0 };
    this._onGattGone = () => {
      if (!this.connected) return;
      this.connected = false;
      log.warn(S, 'gattserverdisconnected');
      setTimeout(() => this.onDisconnect?.(), 0);
    };
    this._onValue = ev => this._handleValue(ev.target.value);
  }

  async connect() {
    let dev;
    try {
      dev = await navigator.bluetooth.requestDevice({
        filters: [{ services: [SVC_UUID] }, { namePrefix: BLE_NAME }],
        optionalServices: [SVC_UUID],
      });
    } catch (e) {
      log.error(S, 'requestDevice cancelled or failed', errInfo(e));
      throw e;
    }
    this.dev = dev;
    dev.addEventListener('gattserverdisconnected', this._onGattGone);
    const { live, ctl } = await this._connectWithRetry(dev);
    this.live = live; this.ctl = ctl;
    this.win32 = null;
    this.connected = true;
    this.stats = { notifs: 0, windows: 0 };
    live.addEventListener('characteristicvaluechanged', this._onValue);
    await live.startNotifications();
    log.info(S, 'notifications on', { name: dev.name });
    return dev.name || BLE_NAME;
  }

  async _connectWithRetry(dev) {
    let lastErr = null;
    for (let attempt = 1; attempt <= BLE_CONNECT_ATTEMPTS; attempt++) {
      if (attempt > 1) this.onAttempt?.(attempt, BLE_CONNECT_ATTEMPTS);
      try {
        const server = dev.gatt.connected ? dev.gatt : await dev.gatt.connect();
        await delay(BLE_SETTLE_MS);
        const svc = await server.getPrimaryService(SVC_UUID);
        const live = await svc.getCharacteristic(CHR_UUID);
        const ctl = await svc.getCharacteristic(CTL_UUID).catch(() => null);
        log.info(S, `connected on attempt ${attempt}`);
        return { live, ctl };
      } catch (e) {
        lastErr = e;
        log.error(S, `attempt ${attempt} failed`, errInfo(e));
        try { dev.gatt.disconnect(); } catch (_) { /* already gone */ }
        if (attempt < BLE_CONNECT_ATTEMPTS) await delay(BLE_RETRY_DELAY_MS * attempt);
      }
    }
    throw lastErr;
  }

  _handleValue(dv) {
    this.stats.notifs++;
    const wins = parseBle(dv);
    if (!wins) {
      if (this.stats.notifs <= 3) log.warn(S, 'unknown packet', { bytes: dv.byteLength });
      return;
    }
    this.stats.windows += wins.length;
    for (const w of wins) {
      if (this.win32 === null) this.win32 = w.win;
      else this.win32 += ((w.win - (this.win32 & 0xFFFF)) & 0xFFFF);
      this.onWindow?.(this.win32, w.rms);
    }
  }

  // Sends a gesture key number (1..12) to the PC as a HID keyboard key.
  async sendKey(n) {
    if (!this.ctl) throw new Error('control characteristic not found');
    await this.ctl.writeValueWithoutResponse(new Uint8Array([n]));
  }

  async disconnect() {
    this.connected = false;
    const live = this.live, dev = this.dev;
    this.live = null; this.ctl = null; this.dev = null;
    if (live) live.removeEventListener('characteristicvaluechanged', this._onValue);
    if (dev) {
      dev.removeEventListener('gattserverdisconnected', this._onGattGone);
      try { dev.gatt?.disconnect(); } catch (e) { log.warn(S, 'disconnect failed', errInfo(e)); }
    }
    log.info(S, 'disconnected');
  }
}
