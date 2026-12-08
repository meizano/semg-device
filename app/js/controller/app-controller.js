// Page logic: connects the devices, the recorder, the settings and the view.
import { $ } from '../view/dom.js';
import { MainView } from '../view/main-view.js';
import { PlotView } from '../view/plot-view.js';
import { t, setLanguage, loadLanguageNames, applyStatic, fmtInt } from '../services/i18n.js';
import { log, logText, onLogLine, clearLog } from '../services/diagnostics.js';
import { loadSettings, saveSettings, sanitizeSettings, DEFAULT_SETTINGS } from '../model/settings-store.js';
import { normalizeChannels, recordedNumbers, shownNumbers, listed } from '../model/channels.js';
import { freeHid, validHid } from '../model/gestures.js';
import { LiveSignal } from '../model/live-signal.js';
import { Recorder } from '../model/recorder.js';
import { SessionDb } from '../model/session-db.js';
import { sessionToCsv } from '../export/csv.js';
import { writeSession } from '../export/wfdb.js';
import { BleDevice } from '../device/ble-device.js';
import { UsbDevice } from '../device/usb-device.js';
import { SimDevice } from '../device/sim-device.js';
import { NUM_CH, REST_LABEL, STATS_MS, BLE_RATE, USB_RATE } from '../config.js';

export class AppController {
  constructor() {
    this.view = new MainView();
    this.plot = new PlotView();
    this.signal = new LiveSignal();
    this.device = null;
    this.db = new SessionDb();
    this.recorder = null;
    this.writable = true;
    this.saveTimer = null;
    this.state = {
      mode: null, rec: null, recSec: 0, label: REST_LABEL, gestures: [], channelSel: 'auto', viewMode: 'amp',
      activeCh: 0, rate: 0, dropped: 0, crcErrors: 0, leadText: '-', sessions: [], storage: null,
    };
  }

  async init() {
    const { settings, writable } = await loadSettings();
    this.writable = writable;
    this.settings = settings;
    const names = await loadLanguageNames();
    await setLanguage(settings.language);
    this.view.fillLanguages(names, settings.language);
    Object.assign(this.state, {
      gestures: settings.gestures.map(g => ({ ...g })),
      channelSel: settings.defaultChannels,
      viewMode: settings.defaultView,
      label: settings.defaultLabel === REST_LABEL || settings.gestures.some(g => g.name === settings.defaultLabel)
        ? settings.defaultLabel : REST_LABEL,
    });
    this.recorder = new Recorder(this.db, { onError: e => this.toast(String(e && e.message ? e.message : e)) });
    await this.db.open();
    this.bindEvents();
    this.view.buildChannelOptions(this.state);
    this.view.renderLabels(this.state);
    this.view.renderGestureEditor(this.state);
    this.view.renderConnection(this.state);
    this.view.renderChannelControls(this.state);
    $('viewSel').value = this.state.viewMode;
    if (!writable) this.view.setWarning(t('msg.apiWarn'));
    onLogLine(() => this.view.renderLogs(logText()));
    this.plot.start(() => this.state, this.signal);
    setInterval(() => this.tick(), STATS_MS);
    this.refreshSessions();
    this.refreshStats();
    log.info('app', 'ready', { writable });
  }

  bindEvents() {
    $('langSel').addEventListener('change', e => this.changeLanguage(e.target.value));
    $('btnUsb').onclick = () => this.connectUsb();
    $('btnBle').onclick = () => this.connectBle();
    $('btnSim').onclick = () => this.connectSim();
    $('btnOff').onclick = () => this.disconnect();
    $('btnRec').onclick = () => (this.state.rec ? this.stopRecording() : this.startRecording());
    $('btnStat').onclick = () => this.sendStatus();
    $('chSel').onchange = e => this.setChannelMode(e.target.value);
    $('btnAll').onclick = () => this.setChannelMode('all');
    $('chBoxes').addEventListener('change', e => this.toggleChannel(+e.target.dataset.ch, e.target.checked));
    $('viewSel').onchange = e => { this.state.viewMode = e.target.value; this.persist(); };
    $('lblRow').addEventListener('click', e => { const b = e.target.closest('button[data-l]'); if (b) this.setLabel(b.dataset.l); });
    $('gestRows').addEventListener('change', e => this.gestureEdited(e));
    $('gestRows').addEventListener('click', e => { const b = e.target.closest('.g-del'); if (b) this.removeGesture(+b.dataset.i); });
    $('btnAddGest').onclick = () => this.addGesture();
    $('btnLblCustom').onclick = () => this.useCustomLabel();
    $('sesBody').addEventListener('click', e => this.tableClick(e));
    $('btnLogCopy').onclick = () => navigator.clipboard?.writeText(logText()).then(() => this.toast(t('msg.copied')));
    $('btnLogClear').onclick = () => { clearLog(); };
    $('btnLogDownload').onclick = () => this.view.download(new Blob([logText()], { type: 'text/plain' }), `semg_log_${Date.now()}.txt`);
  }

  toast(msg, ms) { this.view.toast(msg, ms); }

  // ---------- language ----------
  async changeLanguage(code) {
    await setLanguage(code);
    this.settings.language = code;
    this.view.buildChannelOptions(this.state);
    this.view.renderLabels(this.state);
    this.view.renderGestureEditor(this.state);
    this.view.renderConnection(this.state);
    this.refreshSessions();
    this.persist();
  }

  // ---------- connections ----------
  async connectUsb() {
    if (!UsbDevice.supported()) { this.toast(t('msg.noWebSerial')); return; }
    this.device = new UsbDevice({
      onScans: (seq, raw, env) => this.onScans(seq, raw, env),
      onError: e => this.toast(t('msg.err', { m: e.message })),
      onDisconnect: () => this.onLost(),
      onText: line => log.info('usb', line),
    });
    try {
      await this.device.connect();
      this.state.mode = 'usb';
      this.toast(t('msg.connected'));
    } catch (e) {
      this.device = null;
      this.toast(t('msg.err', { m: e.message }));
    }
    this.renderAll();
  }

  async connectBle() {
    if (!BleDevice.supported()) { this.toast(t('msg.noWebBle')); return; }
    this.device = new BleDevice({
      onWindow: (win, rms) => this.onWindow(win, rms),
      onDisconnect: () => this.onLost(),
      onAttempt: (n, total) => this.toast(t('msg.attempt', { n, total })),
    });
    try {
      await this.device.connect();
      this.state.mode = 'ble';
      this.toast(t('msg.connected'));
    } catch (e) {
      this.device = null;
      this.toast(t('msg.err', { m: e.message }));
    }
    this.renderAll();
  }

  async connectSim() {
    this.device = new SimDevice({
      onScans: (seq, raw, env) => this.onScans(seq, raw, env),
      onWindow: (win, rms) => this.onWindow(win, rms),
    });
    await this.device.connect();
    this.state.mode = 'sim';
    this.renderAll();
  }

  async disconnect() {
    if (this.state.rec) await this.stopRecording();
    const dev = this.device;
    this.device = null;
    this.state.mode = null;
    if (dev) await dev.disconnect();
    this.signal.reset();
    this.renderAll();
  }

  onLost() {
    if (!this.device) return;
    this.toast(t('msg.lost'));
    this.disconnect();
  }

  // ---------- data ----------
  onScans(seq, raw, env) {
    const amp = new Float64Array(NUM_CH);
    for (let c = 0; c < NUM_CH; c++) amp[c] = Math.sqrt(env[c]);
    this.signal.ingest(seq, raw, amp, USB_RATE);
    if (this.state.rec) this.recorder.push(seq, raw, env, null);
  }

  onWindow(win, rms) {
    if (this.state.mode !== 'ble') return;     // the simulator also sends windows: use its scans only
    this.signal.ingest(win, null, rms, BLE_RATE);
    if (this.state.rec) this.recorder.push(win, null, null, rms);
  }

  // Once per second: rate, drops, active channels, and the status line
  tick() {
    const s = this.signal.tick();
    this.state.rate = s.rate;
    this.state.dropped = s.dropped;
    this.state.activeCh = s.activeCh;
    this.state.crcErrors = this.device && this.device.crcErrors ? this.device.crcErrors : 0;
    this.state.leadText = this.state.mode === 'usb' ? t('stat.leadUsb') : this.state.mode === 'ble' ? t('stat.leadBle') : '-';
    this.refreshStats();
    if (this.state.rec) this.state.recSec = this.recorder.elapsedMs() / 1000;
    this.view.renderRecTime(this.state.recSec);
    this.view.renderLogs(logText());
    this.db.storageEstimate().then(est => { this.state.storage = est; });
  }

  // ---------- recording ----------
  async startRecording() {
    const name = $('sesName').value.trim() || `${t('rec.defaultName')} ${new Date().toLocaleTimeString()}`;
    const participantId = $('partId').value.trim();
    const sessionCode = $('sessId').value.trim();
    if (!participantId || !sessionCode) { this.toast(t('msg.needCodes')); return; }
    const mode = this.state.mode;
    const channels = recordedNumbers(this.state.channelSel, this.state.activeCh);
    if (channels.length === 0) { this.toast(t('msg.noChannel')); return; }
    const id = await this.recorder.start({ name, mode, channels, label: this.state.label, participantId, sessionCode });
    this.state.rec = { id, name };
    this.state.recSec = 0;
    this.toast(t('msg.recStarted'));
    this.renderAll();
  }

  async stopRecording() {
    const m = await this.recorder.stop();
    this.state.rec = null;
    this.state.recSec = 0;
    if (m) this.toast(t('msg.recStopped', { n: fmtInt(m.nSamples) }));
    await this.refreshSessions();
    this.renderAll();
  }

  setLabel(label) {
    this.state.label = label;
    if (this.state.rec) this.recorder.setLabel(label);
    this.persist();
    this.view.renderLabels(this.state);
  }

  // Custom label: type a gesture name, add it to the list, and select it
  useCustomLabel() {
    const name = $('lblCustom').value.trim();
    if (!name) return;
    if (!this.state.gestures.some(g => g.name === name)) {
      this.state.gestures.push({ name, hid: null });
      this.view.renderGestureEditor(this.state);
      this.persist();
    }
    $('lblCustom').value = '';
    this.setLabel(name);
  }

  async pressGesture(name) {
    this.setLabel(name);
    const g = this.state.gestures.find(x => x.name === name);
    if (!g || !g.hid) return;
    if (!this.device) { this.toast(t('msg.keyNoConn')); return; }
    try {
      await this.device.sendKey(g.hid);
      log.info('app', 'gesture key sent', { name, hid: g.hid });
    } catch (e) {
      this.toast(t('msg.err', { m: e.message }));
    }
  }

  // ---------- gesture editor ----------
  addGesture() {
    if (this.state.gestures.length >= 40) return;
    let n = 1;
    while (this.state.gestures.some(g => g.name === `${t('gesture.new')} ${n}`)) n++;
    this.state.gestures.push({ name: `${t('gesture.new')} ${n}`, hid: null });
    this.view.renderGestureEditor(this.state);
    this.view.renderLabels(this.state);
    this.persist();
  }

  removeGesture(i) {
    const [g] = this.state.gestures.splice(i, 1);
    if (g && this.state.label === g.name) this.setLabel(REST_LABEL);
    this.view.renderGestureEditor(this.state);
    this.view.renderLabels(this.state);
    this.persist();
  }

  gestureEdited(e) {
    const row = e.target.closest('.gest-row');
    if (!row) return;
    const i = +row.dataset.i;
    const g = this.state.gestures[i];
    if (!g) return;
    if (e.target.classList.contains('g-name')) {
      const name = e.target.value.trim();
      if (!name || this.state.gestures.some((x, k) => k !== i && x.name === name)) {
        this.toast(t('msg.nameDup'));
        this.view.renderGestureEditor(this.state);
        return;
      }
      const old = g.name;
      g.name = name;
      if (this.state.label === old) this.state.label = name;
    } else if (e.target.classList.contains('g-hid')) {
      const hid = e.target.value === '' ? null : +e.target.value;
      if (hid !== null && !validHid(hid)) return;
      // A key can belong to one gesture only: take it from the other gesture
      if (hid !== null) {
        const other = this.state.gestures.find((x, k) => k !== i && x.hid === hid);
        if (other) other.hid = null;
      }
      g.hid = hid;
      if (hid === null && freeHid(this.state.gestures) === null) { /* all keys used elsewhere */ }
    }
    this.view.renderGestureEditor(this.state);
    this.view.renderLabels(this.state);
    this.persist();
  }

  // ---------- channels ----------
  setChannelMode(mode) {
    if (mode === 'custom') {
      const list = listed(this.state.channelSel);
      this.state.channelSel = list.length ? list.join(',') : '1';
    } else {
      this.state.channelSel = mode;
    }
    this.view.renderChannelControls(this.state);
    this.persist();
  }

  toggleChannel(n, on) {
    let list = listed(this.state.channelSel);
    list = on ? [...new Set([...list, n])] : list.filter(x => x !== n);
    if (list.length === 0) {
      this.toast(t('msg.noChannel'));
      this.view.renderChannelControls(this.state);
      return;
    }
    this.state.channelSel = normalizeChannels(list.sort((a, b) => a - b).join(','));
    this.view.renderChannelControls(this.state);
    this.persist();
  }

  // ---------- sessions ----------
  async refreshSessions() {
    this.state.sessions = await this.db.listSessions();
    this.view.renderSessions(this.state);
  }

  refreshStats() {
    this.view.renderStats(this.state);
    this.view.renderConnection(this.state);
  }

  renderAll() {
    this.view.renderConnection(this.state);
    this.view.renderStats(this.state);
    this.view.renderLabels(this.state);
    this.view.renderSessions(this.state);
  }

  async tableClick(e) {
    const c = e.target.closest('button[data-c]');
    const d = e.target.closest('button[data-d]');
    const w = e.target.closest('button[data-w]');
    if (w) { await this.exportWfdb(+w.dataset.w); return; }
    if (c) {
      const id = +c.dataset.c;
      const meta = (await this.db.listSessions()).find(s => s.id === id);
      const chunks = await this.db.chunksOf(id);
      const csv = sessionToCsv(meta, chunks);
      this.view.download(new Blob([csv], { type: 'text/csv' }), `${meta.name.replace(/[^\w.-]+/g, '_')}.csv`);
    } else if (d) {
      const id = +d.dataset.d;
      if (!confirm(t('msg.confirmDelete'))) return;
      await this.db.deleteSession(id);
      await this.refreshSessions();
      this.toast(t('msg.deleted'));
    }
  }

  // WFDB export of one session into a folder the user picks (Chrome or Edge)
  async exportWfdb(id) {
    if (!window.showDirectoryPicker) { this.toast(t('msg.noFolderApi')); return; }
    const meta = (await this.db.listSessions()).find(s => s.id === id);
    if (!meta) return;
    let root;
    try { root = await window.showDirectoryPicker({ mode: 'readwrite' }); }
    catch (e) { return; }                       // cancelled
    try {
      const chunks = await this.db.chunksOf(id);
      const res = await writeSession(root, meta, chunks, this.state.gestures, msg => log.warn('wfdb', msg));
      this.toast(t('msg.wfdbDone', { n: res.written, s: res.skipped }), 6000);
      log.info('wfdb', 'session exported', { id, trials: res.written, skipped: res.skipped });
    } catch (e) {
      log.error('wfdb', 'export failed', { message: e.message });
      this.toast(t('msg.err', { m: e.message }), 6000);
    }
  }

  async sendStatus() {
    if (this.device && this.device.sendText) await this.device.sendText('STAT\n');
  }

  // ---------- settings ----------
  // Writes the current settings to settings.json (debounced). Without server.py the change
  // stays in this page only.
  persist() {
    this.settings = sanitizeSettings({
      language: this.settings.language,
      defaultChannels: this.state.channelSel,
      defaultView: this.state.viewMode,
      defaultLabel: this.state.label,
      gestures: this.state.gestures,
    });
    clearTimeout(this.saveTimer);
    this.saveTimer = setTimeout(async () => {
      if (!this.writable) { this.toast(t('msg.notSaved')); return; }
      try { await saveSettings(this.settings); }
      catch (e) { this.toast(t('msg.err', { m: e.message })); }
    }, 400);
  }
}
