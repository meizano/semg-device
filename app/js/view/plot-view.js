// Live plot on a canvas: one lane per shown channel, a time axis under the lanes
// (the most recent PLOT_SECONDS), scale labels, and a legend.
// Only draws; the data comes from LiveSignal.
import { $ } from './dom.js';
import { t } from '../services/i18n.js';
import { COLORS, PLOT_N, PLOT_SECONDS } from '../config.js';
import { shownNumbers } from '../model/channels.js';

const PAD_L = 52;       // room for the lane labels
const AXIS_H = 26;      // room for the time axis at the bottom

export class PlotView {
  constructor() {
    this.cv = $('plot');
    this.ctx = this.cv.getContext('2d');
    this.legendEl = $('legend');
    this.legendInfo = $('legendInfo');
    this.lastLegend = '';
    this.lastInfo = '';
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
    const plotH = H - AXIS_H;
    const lane = nShow ? plotH / nShow : plotH;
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
      ctx.moveTo(PAD_L, y0 + lane - 0.5);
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
        const x = PAD_L + (W - PAD_L) * i / (PLOT_N - 1);
        const y = y0 + 6 + (lane - 12) * (1 - (v - lo) / (hi - lo));
        if (!started) { ctx.moveTo(x, y); started = true; } else ctx.lineTo(x, y);
      }
      ctx.stroke();
    }

    this.drawTimeAxis(ctx, W, plotH);

    if (!state.mode || !nShow) {
      ctx.fillStyle = '#98a2b3';
      ctx.font = '14px Segoe UI, system-ui, sans-serif';
      ctx.fillText(t(state.mode ? 'plot.noChannel' : 'plot.connectHint'), PAD_L + 16, plotH / 2);
    }

    // Legend: channel colours, then the unit of the current view
    const lg = shown.map(n =>
      `<span><i style="background:${COLORS[n - 1]}"></i>${t('legend.ch', { n, a: n - 1 })}</span>`).join('');
    if (lg !== this.lastLegend) {
      this.legendEl.innerHTML = lg;
      this.lastLegend = lg;
    }
    const unit = useRaw ? t('legend.raw') : state.mode === 'ble' ? t('legend.ble') : t('legend.amp');
    const info = `${t('axis.time', { s: PLOT_SECONDS })}. ${unit}`;
    if (info !== this.lastInfo) {
      this.legendInfo.textContent = info;
      this.lastInfo = info;
    }
  }

  // X axis: time in seconds, from -PLOT_SECONDS (oldest) to 0 s (now), one tick per second
  drawTimeAxis(ctx, W, plotH) {
    const y = plotH + 0.5;
    ctx.strokeStyle = '#98a2b3';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(PAD_L, y);
    ctx.lineTo(W, y);
    ctx.stroke();
    ctx.fillStyle = '#667085';
    ctx.textAlign = 'center';
    for (let s = -PLOT_SECONDS; s <= 0; s++) {
      const x = PAD_L + (W - PAD_L) * (s + PLOT_SECONDS) / PLOT_SECONDS;
      ctx.beginPath();
      ctx.moveTo(x, y);
      ctx.lineTo(x, y + 4);
      ctx.stroke();
      const label = s === 0 ? t('axis.now') : `${s} s`;
      ctx.fillText(label, Math.min(Math.max(x, PAD_L + 14), W - 14), y + 16);
    }
    ctx.textAlign = 'left';
  }
}
