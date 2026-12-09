// The view above the toolbar: a map of the hits around the listener (seen from above, the listener faces up) and
// the third-octave spectrum with the levels, all in dB SPL (calibrated by the Sound Output's full scale).
import { tr } from '../i18n';
import { BANDS } from './audio';

interface Dot {
  x: number;
  z: number;
  db: number;
  kind: number;
  t: number;
}

const KIND_COLORS = ['#888', '#5aa9e6', '#e8eef5', '#5fd0d0', '#f0a040', '#7fcf6a', '#ffe066'];
const MAP_R = 50;

export class Stage {
  private readonly ctx: CanvasRenderingContext2D | null;
  private dots: Dot[] = [];
  bands: Float64Array | null = null;
  laeq = NaN;
  lzeq = NaN;
  peak = NaN;
  load = 0;
  fullScale = 100;
  private colors = { text: '#ccc', dim: '#888', line: '#333', accent: '#d278c9', bg: '#111' };

  constructor(private readonly canvas: HTMLCanvasElement) {
    this.ctx = canvas.getContext('2d');
    this.readColors();
  }

  readColors(): void {
    const cs = getComputedStyle(document.documentElement);
    const v = (n: string, d: string) => cs.getPropertyValue(n).trim() || d;
    this.colors = { text: v('--text', '#ccc'), dim: v('--text-faint', '#888'), line: v('--border', '#333'), accent: v('--accent', '#d278c9'), bg: v('--panel-2', '#111') };
  }

  /** New hits from the worklet (x, z, dB, kind per 4 floats). */
  addViz(v: Float32Array, now: number): void {
    for (let i = 0; i + 3 < v.length; i += 4) this.dots.push({ x: v[i]!, z: v[i + 1]!, db: v[i + 2]!, kind: v[i + 3]!, t: now });
    if (this.dots.length > 4000) this.dots.splice(0, this.dots.length - 4000);
  }

  clear(): void {
    this.dots = [];
    this.bands = null;
    this.laeq = this.lzeq = this.peak = NaN;
  }

  draw(now: number): void {
    const ctx = this.ctx;
    const cv = this.canvas;
    if (!ctx) return;
    const dpr = window.devicePixelRatio || 1;
    const w = Math.max(1, Math.round(cv.clientWidth * dpr));
    const h = Math.max(1, Math.round(cv.clientHeight * dpr));
    if (cv.width !== w || cv.height !== h) {
      cv.width = w;
      cv.height = h;
    }
    const c = this.colors;
    ctx.clearRect(0, 0, w, h);
    ctx.fillStyle = c.bg;
    ctx.fillRect(0, 0, w, h);
    const ms = Math.min(h, w * 0.45);
    this.drawMap(ctx, 0, 0, ms, ms, now, dpr);
    this.drawSpectrum(ctx, ms + 8 * dpr, 0, w - ms - 8 * dpr, h, dpr);
  }

  private drawMap(ctx: CanvasRenderingContext2D, x0: number, y0: number, w: number, h: number, now: number, dpr: number): void {
    const c = this.colors;
    const cx = x0 + w / 2;
    const cy = y0 + h / 2;
    const R = Math.min(w, h) / 2 - 4 * dpr;
    const rad = (r: number) => (R * Math.log1p(r)) / Math.log1p(MAP_R);
    ctx.strokeStyle = c.line;
    ctx.fillStyle = c.dim;
    ctx.lineWidth = dpr;
    ctx.font = `${10 * dpr}px system-ui, sans-serif`;
    for (const r of [1, 5, 10, 25, 50]) {
      ctx.beginPath();
      ctx.arc(cx, cy, rad(r), 0, Math.PI * 2);
      ctx.stroke();
      if (r === 5 || r === 25) ctx.fillText(`${r} m`, cx + rad(r) * 0.71 + 2 * dpr, cy - rad(r) * 0.71);
    }
    const keep: Dot[] = [];
    for (const d of this.dots) {
      const age = now - d.t;
      if (age > 3) continue;
      keep.push(d);
      const r = Math.hypot(d.x, d.z);
      const k = r > 0 ? rad(Math.min(r, MAP_R * 4)) / r : 0;
      const px = cx + d.x * k;
      const py = cy + d.z * k;
      const a = Math.max(0, 1 - age / 3);
      const size = Math.max(0.6, Math.min(4, (d.db - 30) / 10)) * dpr;
      ctx.globalAlpha = a * (d.kind === 6 ? 1 : 0.55);
      ctx.fillStyle = KIND_COLORS[Math.round(d.kind)] ?? c.text;
      ctx.beginPath();
      ctx.arc(px, py, d.kind === 6 ? 7 * dpr : size, 0, Math.PI * 2);
      ctx.fill();
    }
    this.dots = keep;
    ctx.globalAlpha = 1;
    // the listener, facing up (−z)
    ctx.fillStyle = c.accent;
    ctx.beginPath();
    ctx.moveTo(cx, cy - 7 * dpr);
    ctx.lineTo(cx - 5 * dpr, cy + 5 * dpr);
    ctx.lineTo(cx + 5 * dpr, cy + 5 * dpr);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = c.dim;
    ctx.fillText(tr('app.mapNear'), x0 + 4 * dpr, y0 + h - 4 * dpr);
  }

  private drawSpectrum(ctx: CanvasRenderingContext2D, x0: number, y0: number, w: number, h: number, dpr: number): void {
    const c = this.colors;
    const top = y0 + 62 * dpr;
    const bottom = y0 + h - 18 * dpr;
    const lo = 0;
    const hi = 110;
    const yOf = (db: number) => bottom - ((Math.min(hi, Math.max(lo, db)) - lo) / (hi - lo)) * (bottom - top);
    ctx.font = `${10 * dpr}px system-ui, sans-serif`;
    ctx.strokeStyle = c.line;
    ctx.fillStyle = c.dim;
    ctx.lineWidth = dpr;
    for (const db of [20, 40, 60, 80, 100]) {
      const y = yOf(db);
      ctx.beginPath();
      ctx.moveTo(x0 + 26 * dpr, y);
      ctx.lineTo(x0 + w, y);
      ctx.stroke();
      ctx.fillText(String(db), x0, y + 3 * dpr);
    }
    const n = BANDS.length;
    const bw = (w - 28 * dpr) / n;
    if (this.bands) {
      ctx.fillStyle = c.accent;
      for (let b = 0; b < n; b++) {
        const db = this.bands[b]! + this.fullScale;
        const y = yOf(db);
        ctx.fillRect(x0 + 28 * dpr + b * bw + 1, y, Math.max(1, bw - 2), bottom - y);
      }
    }
    ctx.fillStyle = c.dim;
    for (const [b, label] of [
      [2, '31'],
      [8, '125'],
      [14, '500'],
      [20, '2k'],
      [26, '8k'],
    ] as const)
      ctx.fillText(label, x0 + 28 * dpr + b * bw, bottom + 12 * dpr);
    ctx.fillText(tr('app.spectrum'), x0 + 28 * dpr, top - 8 * dpr);
    // levels
    const fmt = (v: number) => (Number.isFinite(v) && v > -50 ? v.toFixed(1) : '—');
    const pk = Number.isFinite(this.peak) && this.peak > 0 ? 20 * Math.log10(this.peak / 2e-5) : NaN;
    ctx.fillStyle = c.text;
    ctx.font = `${12 * dpr}px system-ui, sans-serif`;
    ctx.fillText(`${tr('app.lAeq')} ${fmt(this.laeq)}  ${tr('app.lZeq')} ${fmt(this.lzeq)}  ${tr('app.peak')} ${fmt(pk)}`, x0, y0 + 18 * dpr);
    ctx.fillStyle = c.dim;
    ctx.font = `${11 * dpr}px system-ui, sans-serif`;
    ctx.fillText(`dB SPL · ${tr('app.load')} ${(this.load * 100).toFixed(0)} %`, x0, y0 + 36 * dpr);
  }
}
