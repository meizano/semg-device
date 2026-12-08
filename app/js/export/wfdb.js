// WFDB export in the GrabMyo layout (see semg-dataset/docs/DATASET_STRUCTURE.md).
// Writes into a folder chosen by the user (File System Access API, Chrome or Edge).
// The byte layout matches the wfdb Python package (checked by tools/csv_to_wfdb.py tests).
import { NUM_CH, REST_LABEL, USB_RATE } from '../config.js';

const N_REST = 13;                 // rest is gesture 13, as in GrabMyo (and csv_to_wfdb.py)
const HID_MAX = 12;

// Label active at each sample index (labels are marks: { i, label })
function labelAt(labels, i) {
  let cur = labels[0]?.label ?? REST_LABEL;
  for (const m of labels) { if (m.i <= i) cur = m.label; else break; }
  return cur;
}

// Codes are used in file names exactly as typed (P01, S1), so only letters and digits are allowed.
export function codeOf(code, what) {
  const c = (code || '').trim();
  if (!/^[A-Za-z0-9]{1,20}$/.test(c)) throw new Error(`${what} "${code || ''}": use letters and digits only (P01, S1), not a name`);
  return c;
}

// Gesture number used in file names: the key number (1..12) of the gesture, rest = 13
export function gestureNumber(label, gestures) {
  if (label === REST_LABEL) return N_REST;
  const g = gestures.find(x => x.name === label);
  return g && g.hid >= 1 && g.hid <= HID_MAX ? g.hid : null;
}

// Split a saved session into trials: a new trial starts when the label changes or a sample is missing.
// Returns { trials: [{ g, label, raw: Int16Array(n*6) }], skipped: n }
export function buildTrials(meta, chunks, gestures) {
  const trials = [];
  let skipped = 0;
  let cur = null;
  let lastIdx = null;
  const close = () => { if (cur) { trials.push(cur); cur = null; } };
  for (const k of chunks) {
    for (let i = 0; i < k.n; i++) {
      const idx = k.idx[i];
      const label = labelAt(meta.labels, idx);
      if (cur && (label !== cur.label || idx !== lastIdx + 1)) close();
      if (!cur) {
        const g = gestureNumber(label, gestures);
        cur = { g, label, rows: [] };
        if (g === null) skipped++;
      }
      if (cur.g !== null) cur.rows.push(k.raw.subarray(i * NUM_CH, i * NUM_CH + NUM_CH));
      lastIdx = idx;
    }
  }
  close();
  const out = [];
  for (const t of trials) {
    if (t.g === null) continue;
    const raw = new Int16Array(t.rows.length * NUM_CH);
    t.rows.forEach((r, n) => { for (let c = 0; c < NUM_CH; c++) raw[n * NUM_CH + c] = r[c]; });
    out.push({ g: t.g, label: t.label, raw });
  }
  return { trials: out, skipped: skipped + trials.filter(t => t.g === null).length };
}

// 16-bit checksum per channel, as wfdb writes it (sum of the samples modulo 65536)
export function channelChecksums(raw) {
  const n = raw.length / NUM_CH;
  const sums = new Array(NUM_CH).fill(0);
  for (let i = 0; i < n; i++) for (let c = 0; c < NUM_CH; c++) sums[c] += raw[i * NUM_CH + c];
  return sums.map(s => ((s % 65536) + 65536) % 65536);
}

// WFDB header text (.hea). Samples are integers in counts (gain 1, baseline 0).
export function headerText(name, raw, comments) {
  const n = raw.length / NUM_CH;
  const sums = channelChecksums(raw);
  const lines = [`${name} ${NUM_CH} ${USB_RATE} ${n}`];
  for (let c = 0; c < NUM_CH; c++) {
    const init = n ? raw[c] : 0;
    lines.push(`${name}.dat 16 1.0(0)/counts 16 0 ${init} ${sums[c]} 0 A${c}`);
  }
  for (const cmt of comments) lines.push(`# ${cmt}`);
  return lines.join('\n') + '\n';
}

// .dat bytes: 16-bit little-endian, channels interleaved per sample (WFDB format 16)
export function datBytes(raw) {
  const buf = new ArrayBuffer(raw.length * 2);
  const dv = new DataView(buf);
  for (let i = 0; i < raw.length; i++) dv.setInt16(i * 2, raw[i], true);
  return new Uint8Array(buf);
}

export function recordName(s, p, g, t) {
  return `session${s}_participant${p}_gesture${g}_trial${t}`;
}
export function recordPath(s, p, name) {
  return `Session${s}/session${s}_participant${p}/${name}`;
}

export async function sha256Hex(bytes) {
  const d = await crypto.subtle.digest('SHA-256', bytes);
  return [...new Uint8Array(d)].map(b => b.toString(16).padStart(2, '0')).join('');
}

// Gesture list file (same content as MotionSequence.txt in GrabMyo)
export function motionText(gestures) {
  const lines = ['Gesture order (gesture number -> name). Numbers are used in the file names.', ''];
  const used = gestures.filter(g => g.hid >= 1 && g.hid <= HID_MAX).sort((a, b) => a.hid - b.hid);
  for (const g of used) lines.push(`${g.hid} = ${g.name}`);
  lines.push(`${N_REST} = rest`);
  return lines.join('\n') + '\n';
}

// ---------- folder writer ----------

async function getDir(parent, name) { return parent.getDirectoryHandle(name, { create: true }); }

async function writeFile(dir, name, bytes) {
  const fh = await dir.getFileHandle(name, { create: true });
  const w = await fh.createWritable();
  await w.write(bytes);
  await w.close();
}

async function readText(dir, name) {
  try {
    const fh = await dir.getFileHandle(name);
    return await (await fh.getFile()).text();
  } catch (e) { return null; }
}

async function writeIfMissing(dir, name, text) {
  if ((await readText(dir, name)) === null) await writeFile(dir, name, new TextEncoder().encode(text));
}

// Lists every file under the root as a relative path ('a/b/c.hea'), skipping the index files
async function listFiles(dir, prefix = '') {
  const out = [];
  for await (const entry of dir.values()) {
    const path = prefix + entry.name;
    if (entry.kind === 'directory') out.push(...await listFiles(entry, path + '/'));
    else out.push(path);
  }
  return out;
}

async function handleAt(root, relPath) {
  let dir = root;
  const parts = relPath.split('/');
  for (const p of parts.slice(0, -1)) dir = await dir.getDirectoryHandle(p);
  return dir.getFileHandle(parts[parts.length - 1]);
}

// Write one saved USB/simulator session into the GrabMyo layout under `root`.
// Then rebuild RECORDS and SHA256SUMS for the whole folder.
export async function writeSession(root, meta, chunks, gestures, onLog = () => {}) {
  if (meta.mode === 'ble') throw new Error('Bluetooth sessions have no raw samples and cannot be published');
  const s = codeOf(meta.sessionCode, 'session code');
  const p = codeOf(meta.participantId, 'participant code');
  const { trials, skipped } = buildTrials(meta, chunks, gestures);
  if (skipped) onLog(`${skipped} trial(s) skipped: gesture has no key number (1..12) in settings`);

  const counter = new Map();
  let written = 0;
  for (const tr of trials) {
    const key = tr.g;
    const t = (counter.get(key) || 0) + 1;
    counter.set(key, t);
    const name = recordName(s, p, tr.g, t);
    const folder = await getDir(await getDir(root, `Session${s}`), `session${s}_participant${p}`);
    const comments = [`participant ${meta.participantId}`, `session ${meta.sessionCode}`, `gesture ${tr.g} ${tr.label}`, `trial ${t}`];
    await writeFile(folder, `${name}.hea`, new TextEncoder().encode(headerText(name, tr.raw, comments)));
    await writeFile(folder, `${name}.dat`, datBytes(tr.raw));
    written++;
  }

  // Participant row in subject-info.csv (values are filled in later, after consent)
  const pid = p;
  const old = await readText(root, 'subject-info.csv');
  const header = 'Sl,ID,Age,Sex,Forearm Length,Upper ring circumference,Wrist circumference';
  let rows = old ? old.trim().split('\n').slice(1) : [];
  if (!rows.some(r => r.split(',')[1] === pid)) rows.push(`${rows.length + 1},${pid},,,,,`);
  rows = rows.map((r, i) => { const c = r.split(','); c[0] = String(i + 1); return c.join(','); });
  await writeFile(root, 'subject-info.csv', new TextEncoder().encode([header, ...rows].join('\n') + '\n'));

  await writeFile(root, 'MotionSequence.txt', new TextEncoder().encode(motionText(gestures)));
  await writeIfMissing(root, 'LICENSE.txt', 'NO LICENSE SELECTED YET.\nA licence must be chosen and placed here before publication.\n');
  await writeIfMissing(root, 'readme.txt',
    'DRAFT README (complete before publication)\n\nTitle: sEMG finger-palm gesture dataset (working title)\n' +
    'Signal: 6 surface EMG channels (A0..A5), 1000 Hz, 12-bit ADC counts (WFDB 16-bit).\n' +
    'Gestures: see MotionSequence.txt. Rest is gesture 13.\nEthics: [approval number and date]\n' +
    'Consent: [consent for public release]\nLicense: to be provided\nContact: [corresponding author]\n');

  await rebuildIndex(root);
  return { written, skipped };
}

// RECORDS (every .hea, without extension) and SHA256SUMS (every other file)
export async function rebuildIndex(root) {
  const files = (await listFiles(root)).filter(f => f !== 'SHA256SUMS.txt' && f !== 'RECORDS');
  const records = files.filter(f => f.endsWith('.hea')).map(f => f.slice(0, -4)).sort();
  await writeFile(root, 'RECORDS', new TextEncoder().encode(records.join('\n') + '\n'));
  const all = [...files, 'RECORDS'].sort();
  const sums = [];
  for (const f of all) {
    const fh = await handleAt(root, f);
    const bytes = new Uint8Array(await (await fh.getFile()).arrayBuffer());
    sums.push(`${await sha256Hex(bytes)}  ${f}`);
  }
  await writeFile(root, 'SHA256SUMS.txt', new TextEncoder().encode(sums.join('\n') + '\n'));
  return { records: records.length };
}
