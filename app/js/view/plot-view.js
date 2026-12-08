// Live plot on a canvas: one lane per shown channel, scale labels, and a legend.
// Only draws; the data comes from LiveSignal.
import { $ } from './dom.js';
import { t } from '../services/i18n.js';
import { COLORS, PLOT_N } from '../config.js';
import { shownNumbers } from '../model/channels.js';

export class PlotView {
  constructor() {
    this.cv = $('plot');
    this.ctx = this.cv.getContext('2d');
    this.legendEl = $('legend');
    this.lastLegend = '';
  }

  start(getState, signal) {
    const frame = () => {
      this.draw(getState(), signal);
      requestAnimationFrame(frame);
    };
    requestAnimationFrame(frame);
  }

  draw(state, signal) {
    const cv = this.cv, ctx = this.ctx;
    const dpr = window.devicePixelRatio || 1;
    const W = cv.clientWidth, H = cv.clientHeight;
    if (cv.width !== Math.round(W * dpr) || cv.height !== Math.round(H * dpr)) {
      cv.width = Math.round(W * dpr); cv.height = Math.round(H * dpr);
    }
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, W, H);

    const shown = shownNumbers(state.channelSel, state.activeCh);
    const nShow = shown.length;
    const useRaw = state.viewMode === 'raw' && state.mode !== 'ble';
    const lane = nShow ? H / nShow : H, padL = 52;
    ctx.font = '11px Segoe UI, system-ui, sans-serif';

    for (let k = 0; k < nShow; k++) {
      const c = shown[k] - 1;
      const y0 = k * lane;
      const data = useRaw ? signal.plotRaw[c] : signal.plotAmp[c];
      let lo = Infinity, hi = -Infinity;
      for (let i = 0; i < PLOT_N; i++) {
        const v = data[i];
        if (Number.isFinite(v)) { if (v < lo) lo = v; if (v > hi) hi = v; }
      }
      if (!Number.isFinite(lo)) { lo = 0; hi = 1; }
      if (!useRaw) lo = 0;
      if (hi - lo < 1) hi = lo + 1;

      ctx.strokeStyle = '#eef0f3';
      ctx.beginPath();
      ctx.moveTo(padL, y0 + lane - 0.5);
      ctx.lineTo(W, y0 + lane - 0.5);
      ctx.stroke();

      ctx.fillStyle = COLORS[c];
      ctx.fillText(`CH${c + 1}`, 6, y0 + 14);
      ctx.fillStyle = '#98a2b3';
      ctx.fillText(String(Math.round(hi)), 6, y0 + 28);
      ctx.fillText(String(Math.round(lo)), 6, y0 + lane - 6);

      ctx.strokeStyle = COLORS[c];
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      let started = false;
      for (let i = 0; i < PLOT_N; i++) {
        const v = data[(signal.pos + i) % PLOT_N];
        if (!Number.isFinite(v)) { started = false; continue; }
        const x = padL + (W - padL) * i / (PLOT_N - 1);
        const y = y0 + 6 + (lane - 12) * (1 - (v - lo) / (hi - lo));
        if (!started) { ctx.moveTo(x, y); started = true; } else ctx.lineTo(x, y);
      }
      ctx.stroke();
    }

    if (!state.mode || !nShow) {
      ctx.fillStyle = '#98a2b3';
      ctx.font = '14px Segoe UI, system-ui, sans-serif';
      ctx.fillText(t(state.mode ? 'plot.noChannel' : 'plot.connectHint'), padL + 16, H / 2);
    }

    const lg = shown.map(n =>
      `<span><i style="background:${COLORS[n - 1]}"></i>${t('legend.ch', { n, a: n - 1 })}</span>`).join('');
    if (lg !== this.lastLegend) {
      this.legendEl.innerHTML = lg;
      this.lastLegend = lg;
    }
  }
}
