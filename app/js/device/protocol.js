// Device protocol (no browser access): CRC-16, USB frame parser, BLE packet parser.
// Formats must match the firmware (emg_dsp.h, acquisition/emg_1khz).
import { NUM_CH } from '../config.js';

const CRC_TABLE = (() => {
  const t = new Uint16Array(256);
  for (let i = 0; i < 256; i++) {
    let c = i << 8;
    for (let b = 0; b < 8; b++) c = (c & 0x8000) ? ((c << 1) ^ 0x1021) & 0xFFFF : (c << 1) & 0xFFFF;
    t[i] = c;
  }
  return t;
})();

// CRC-16/CCITT-FALSE
export function crc16(bytes, start, end) {
  let crc = 0xFFFF;
  for (let i = start; i < end; i++) crc = ((crc << 8) & 0xFFFF) ^ CRC_TABLE[((crc >> 8) ^ bytes[i]) & 0xFF];
  return crc;
}

// Frame v1: [A5 5A][ver u8][scans u8][seq u32][raw u16 x s x 6][env u32 x s x 6][crc u16]
export class FrameParser {
  constructor() { this.buf = new Uint8Array(0); this.crcErrors = 0; this.framesOk = 0; }
  static size(scans) { return 8 + scans * NUM_CH * 2 + scans * NUM_CH * 4 + 2; }

  // Returns [{seq, raw: Uint16Array(6), env: Float64Array(6)}] for every scan.
  feed(chunk) {
    const nb = new Uint8Array(this.buf.length + chunk.length);
    nb.set(this.buf);
    nb.set(chunk, this.buf.length);
    const b = nb;
    let p = 0;
    const out = [];
    while (true) {
      let i = p;
      while (i + 1 < b.length && !(b[i] === 0xA5 && b[i + 1] === 0x5A)) i++;
      if (i + 1 >= b.length) { p = (b.length && b[b.length - 1] === 0xA5) ? b.length - 1 : b.length; break; }
      p = i;
      if (b.length - p < 8) break;
      const ver = b[p + 2], scans = b[p + 3];
      if (ver !== 1 || scans < 1 || scans > 50) { p += 1; continue; }
      const n = FrameParser.size(scans);
      if (b.length - p < n) break;
      const dv = new DataView(b.buffer, b.byteOffset + p, n);
      const crc = dv.getUint16(n - 2, true);
      if (crc16(b, p + 2, p + n - 2) !== crc) { this.crcErrors++; p += 1; continue; }
      const seq = dv.getUint32(4, true);
      const rawOff = 8, envOff = 8 + scans * NUM_CH * 2;
      for (let s = 0; s < scans; s++) {
        const raw = new Uint16Array(NUM_CH), env = new Float64Array(NUM_CH);
        for (let c = 0; c < NUM_CH; c++) {
          raw[c] = dv.getUint16(rawOff + (s * NUM_CH + c) * 2, true);
          env[c] = dv.getUint32(envOff + (s * NUM_CH + c) * 4, true);
        }
        out.push({ seq: (seq + s) >>> 0, raw, env });
      }
      this.framesOk++;
      p += n;
    }
    this.buf = b.slice(p);
    return out;
  }
}

// Live packet (firmware v2): [E1][count u8][first window u16 LE] + count x 6 x RMS u8 (RMS = counts / 16)
export function parseBle(dv) {
  if (dv.byteLength < 4 || dv.getUint8(0) !== 0xE1) return null;
  const count = dv.getUint8(1), win = dv.getUint16(2, true);
  if (dv.byteLength < 4 + count * NUM_CH) return null;
  const wins = [];
  for (let w = 0; w < count; w++) {
    const rms = new Float64Array(NUM_CH);
    for (let c = 0; c < NUM_CH; c++) rms[c] = dv.getUint8(4 + w * NUM_CH + c) * 16;
    wins.push({ win: (win + w) & 0xFFFF, rms });
  }
  return wins;
}
