// Page rendering: draws the state and reports user actions to the controller.
// Keeps no data of its own. All text goes through t() so it follows the language.
import { $, escapeHtml, fmtDur } from './dom.js';
import { t, fmtInt, fmtNum, fmtDateTime } from '../services/i18n.js';
import { NUM_CH, HID_MAX, REST_LABEL } from '../config.js';
import { channelMode, listed } from '../model/channels.js';
import { keyChar } from '../model/gestures.js';

export class MainView {
  constructor() { this._toastTimer = null; }

  toast(msg, ms = 3500) {
    const el = $('toast');
    el.textContent = msg;
    el.classList.add('show');
    clearTimeout(this._toastTimer);
    this._toastTimer = setTimeout(() => el.classList.remove('show'), ms);
  }

  download(blob, fileName) {
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = fileName;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 60000);
  }

  setWarning(msg) {
    const el = $('apiWarn');
    el.textContent = msg;
    el.hidden = !msg;
  }

  fillLanguages(names, active) {
    const sel = $('langSel');
    sel.innerHTML = Object.entries(names)
      .map(([code, name]) => `<option value="${code}">${escapeHtml(name)}</option>`).join('');
    sel.value = active;
  }

  // Connection state and buttons
  renderConnection(state) {
    const on = !!state.mode, rec = !!state.rec;
    $('connDot').className = 'dot' + (rec ? ' rec' : on ? ' on' : '');
    $('connText').textContent = on ? t('conn.' + state.mode) : t('conn.none');
    $('btnUsb').disabled = on;
    $('btnBle').disabled = on;
    $('btnSim').disabled = on;
    $('btnOff').disabled = !on;
    $('btnRec').disabled = !on;
    $('btnRec').textContent = t(rec ? 'btn.stop' : 'btn.rec');
    $('btnRec').className = rec ? 'primary' : 'rec';
    $('recInfo').textContent = !on ? t('rec.hintIdle') : rec ? t('rec.running') : t('rec.ready');
    $('sesName').disabled = rec;
    this.renderChannelControls(state);
  }

  renderStats(state) {
    const m = state.mode;
    const ch = state.activeCh;
    $('stMode').textContent = m ? t('mode.' + m) : '-';
    $('stRate').textContent = m ? `${fmtInt(state.rate)} ${t(m === 'ble' ? 'unit.windows' : 'unit.samples')}` : '-';
    $('stDrop').textContent = fmtInt(state.dropped);
    $('stCrc').textContent = fmtInt(state.crcErrors);
    $('stCh').textContent = !m ? '-' : ch ? `${ch} (A0${ch > 1 ? '-A' + (ch - 1) : ''})` : t('stat.noSignal');
    $('stLead').textContent = m ? state.leadText : '-';
    $('recTime').textContent = fmtDur(state.recSec || 0);
  }

  // Channel controls: mode dropdown and one checkbox per channel
  renderChannelControls(state) {
    const mode = channelMode(state.channelSel);
    $('chSel').value = mode;
    $('chSel').disabled = !!state.rec;
    const list = listed(state.channelSel);
    $('chBoxes').hidden = mode !== 'custom';
    document.querySelectorAll('#chBoxes input').forEach(b => {
      b.checked = list.includes(+b.dataset.ch);
      b.disabled = !!state.rec;
    });
  }

  buildChannelOptions(state) {
    const opts = [['auto', t('ch.auto')], ['none', t('ch.none')], ['all', t('ch.all')], ['custom', t('ch.custom')]];
    $('chSel').innerHTML = opts.map(([v, l]) => `<option value="${v}">${escapeHtml(l)}</option>`).join('');
    const boxes = [];
    for (let n = 1; n <= NUM_CH; n++) {
      boxes.push(`<label class="chk"><input type="checkbox" data-ch="${n}">${escapeHtml(t('legend.ch', { n, a: n - 1 }))}</label>`);
    }
    $('chBoxes').innerHTML = boxes.join('');
    this.renderChannelControls(state);
  }

  // Label buttons: rest plus one per gesture in settings.json
  renderLabels(state) {
    const box = $('lblRow');
    const items = [{ label: REST_LABEL, text: t('label.rest') }, ...state.gestures.map(g => ({ label: g.name, text: g.name }))];
    box.innerHTML = items.map(it =>
      `<button class="small lbl${state.label === it.label ? ' active' : ''}" data-l="${escapeHtml(it.label)}">${escapeHtml(it.text)}</button>`).join('');
    $('selLabel').textContent = state.label === REST_LABEL ? t('label.rest') : state.label;
  }

  // Gesture editor: one row per gesture (name, key number, remove)
  renderGestureEditor(state) {
    const box = $('gestRows');
    const keyOpts = (sel) => {
      let s = `<option value="">${escapeHtml(t('gesture.noKey'))}</option>`;
      for (let n = 1; n <= HID_MAX; n++) {
        s += `<option value="${n}"${sel === n ? ' selected' : ''}>${n} (${keyChar(n)})</option>`;
      }
      return s;
    };
    box.innerHTML = state.gestures.map((g, i) => `
      <div class="gest-row" data-i="${i}">
        <input type="text" class="g-name" value="${escapeHtml(g.name)}" maxlength="60" aria-label="${escapeHtml(t('gesture.name'))}">
        <select class="g-hid" aria-label="${escapeHtml(t('gesture.key'))}">${keyOpts(g.hid)}</select>
        <button class="small g-del" data-i="${i}">${escapeHtml(t('btn.remove'))}</button>
      </div>`).join('');
    $('btnAddGest').disabled = state.gestures.length >= 40;
  }

  renderRecTime(sec) { $('recTime').textContent = fmtDur(sec); }

  renderLogs(text) {
    $('logBox').textContent = text;
  }

  renderSessions(state) {
    const tb = $('sesBody');
    const list = state.sessions;
    if (!list.length) {
      tb.innerHTML = `<tr><td colspan="9" class="note">${t('table.empty')}</td></tr>`;
    } else {
      tb.innerHTML = list.map(m => {
        const live = !!state.rec && state.rec.id === m.id;
        const dis = live ? 'disabled' : '';
        const liveTag = live ? ` <span class="tag sim">${t('tag.live')}</span>` : '';
        const dur = m.nSamples / m.rateHz;
        return `<tr>
          <td>${escapeHtml(m.name)}${liveTag}</td>
          <td>${fmtDateTime(m.startedAt)}</td>
          <td><span class="tag ${m.mode}">${t('tag.' + m.mode)}</span></td>
          <td class="num">${escapeHtml(m.channels.join(' '))}</td>
          <td class="num">${fmtDur(dur)}</td>
          <td class="num">${fmtInt(m.nSamples)}</td>
          <td class="num">${fmtInt(m.dropped)}</td>
          <td class="actions"><button class="small" data-c="${m.id}" ${dis}>CSV</button> ${m.mode === 'ble' ? '' : `<button class="small" data-w="${m.id}" ${dis}>WFDB</button>`}</td>
          <td><button class="small" data-d="${m.id}" ${dis}>${t('btn.delete')}</button></td>
        </tr>`;
      }).join('');
    }
    $('storeInfo').textContent = state.storage
      ? t('storage.usage', { used: fmtNum(state.storage.usage / 1048576, 1), quota: fmtNum(state.storage.quota / 1073741824, 0) })
      : '';
  }
}
