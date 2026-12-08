// USB (Web Serial): binary frames at 1000 Hz, and text commands (GES n, STAT).
import { USB_BAUD, USB_VID } from '../config.js';
import { FrameParser } from './protocol.js';
import { log, errInfo } from '../services/diagnostics.js';

const S = 'usb';

export class UsbDevice {
  static supported() { return 'serial' in navigator; }

  constructor({ onScans, onError, onDisconnect, onText } = {}) {
    this.onScans = onScans;          // (seq, raw, env) per scan
    this.onError = onError;
    this.onDisconnect = onDisconnect;
    this.onText = onText;            // text lines from the board (STAT reply)
    this.port = null; this.reader = null; this.writer = null;
    this.parser = null; this.running = false; this.loopPromise = null;
    this.stats = { bytes: 0, frames: 0 };
  }

  get crcErrors() { return this.parser ? this.parser.crcErrors : 0; }

  async connect() {
    let port;
    try {
      port = await navigator.serial.requestPort({ filters: [{ usbVendorId: USB_VID }] });
    } catch (e) {
      log.error(S, 'requestPort cancelled or failed', errInfo(e));
      throw e;
    }
    await port.open({ baudRate: USB_BAUD, bufferSize: 1 << 16 });
    try { await port.setSignals({ dataTerminalReady: true, requestToSend: true }); } catch (e) { /* optional */ }
    this.port = port;
    this.writer = port.writable ? port.writable.getWriter() : null;
    this.parser = new FrameParser();
    this.stats = { bytes: 0, frames: 0 };
    this.running = true;
    this.loopPromise = this._readLoop();
    log.info(S, 'port open');
  }

  async _readLoop() {
    let reason = 'done';
    try {
      while (this.running && this.port && this.port.readable) {
        const reader = this.port.readable.getReader();
        this.reader = reader;
        try {
          while (true) {
            const { value, done } = await reader.read();
            if (done) { reason = 'stream closed'; break; }
            this.stats.bytes += value.length;
            this._checkText(value);
            const frames = this.parser.feed(value);
            this.stats.frames += frames.length / 10;
            for (const f of frames) this.onScans?.(f.seq, f.raw, f.env);
          }
        } catch (e) {
          if (this.running) { log.error(S, 'read error', errInfo(e)); this.onError?.(e); }
          reason = 'read error';
          break;
        } finally {
          try { reader.releaseLock(); } catch (e) { /* already released */ }
        }
      }
    } finally {
      if (this.running) {
        this.running = false;
        log.warn(S, `read loop ended (${reason})`);
        setTimeout(() => this.onDisconnect?.(), 0);
      }
    }
  }

  // The text reply to STAT is mixed into the binary stream; pass the line on.
  _checkText(chunk) {
    if (!this.onText) return;
    const txt = new TextDecoder('latin1').decode(chunk);
    const i = txt.indexOf('STAT scans');
    if (i >= 0) {
      const e = txt.indexOf('\n', i);
      if (e > i) this.onText(txt.slice(i, e).trim());
    }
  }

  async sendText(text) {
    if (!this.writer) throw new Error('USB not writable');
    await this.writer.write(new TextEncoder().encode(text));
  }

  async sendKey(n) { await this.sendText(`GES ${n}\n`); }

  async disconnect() {
    this.running = false;
    try { await this.reader?.cancel(); } catch (e) { /* already done */ }
    try { await this.loopPromise; } catch (e) { /* never rejects */ }
    try { this.writer?.releaseLock(); } catch (e) { /* already released */ }
    this.writer = null;
    try { await this.port?.close(); } catch (e) { log.warn(S, 'close failed', errInfo(e)); }
    this.port = null; this.reader = null; this.loopPromise = null;
    log.info(S, 'disconnected');
  }
}
