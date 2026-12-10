// Listening panel under the toolbar: the weather (scenario and values), the surface states (channels of the graph
// with their targets and speeds, optionally driven by the weather), parameters and triggers, the particle feed and
// the program's meters.
import { tr, trOr } from '../i18n';
import type { MessageKey } from '../i18n';
import { WEATHER, WEATHER_PRESETS } from '@blueprintsjs/sound';
import type { App } from './app';
import { byId, el } from './dom';

/** A labelled range input that calls `set` while dragging. */
function slider(label: string, min: number, max: number, step: number, value: number, set: (v: number) => void, fmt = (v: number) => String(v)): HTMLElement {
  const out = el('output', { textContent: fmt(value) });
  const input = el('input', { type: 'range', min: String(min), max: String(max), step: String(step), value: String(value) });
  input.oninput = () => {
    const v = Number(input.value);
    out.textContent = fmt(v);
    set(v);
  };
  return el('label', { className: 'mp-slider' }, el('span', { textContent: label }), input, out);
}

const fmtNum = (v: number, unit: string) => {
  const a = Math.abs(v);
  const s = a >= 1000 ? v.toFixed(0) : a >= 100 ? v.toFixed(0) : a >= 10 ? v.toFixed(1) : v.toFixed(2);
  return unit ? `${s} ${unit}` : s;
};

export class Panel {
  private readonly root = byId('panel');
  private bars = new Map<string, { fill: HTMLElement; trend: HTMLElement; target: HTMLInputElement }>();
  private meterEls: HTMLElement[] = [];
  private airEl: HTMLElement | null = null;
  private open = { weather: true, states: true, params: true, feed: true, meters: true };

  constructor(private readonly app: App) {}

  render(): void {
    const app = this.app;
    this.root.replaceChildren();
    this.bars.clear();
    this.meterEls = [];
    const r = app.result;

    const section = (k: keyof Panel['open'], title: MessageKey, ...kids: (Node | string)[]) => {
      const d = el('details', { className: 'mp-group', open: this.open[k] }, el('summary', { textContent: tr(title) }), ...kids);
      d.addEventListener('toggle', () => (this.open[k] = d.open));
      return d;
    };

    /* ---- weather */
    const preset = el('select', { title: tr('app.preset') });
    preset.append(new Option(tr('app.presetCustom'), ''));
    for (const k of Object.keys(WEATHER_PRESETS)) preset.append(new Option(tr(`app.preset_${k}` as MessageKey), k, false, k === app.weatherPreset));
    preset.onchange = () => {
      if (preset.value) app.setWeatherPreset(preset.value);
    };
    const w = app.weather;
    const rows: HTMLElement[] = [];
    for (const k of WEATHER) {
      if (k.key === 'precip_kind') {
        const kind = el('select');
        (['app.kindRain', 'app.kindSnow', 'app.kindHail'] as const).forEach((label, i) => kind.append(new Option(tr(label), String(i), false, Math.round(w.precip_kind ?? 0) === i)));
        kind.onchange = () => app.setWeather('precip_kind', Number(kind.value));
        rows.push(el('label', { className: 'mp-slider' }, el('span', { textContent: tr('app.w_precip_kind') }), kind, el('span')));
        continue;
      }
      rows.push(
        slider(tr(`app.w_${k.key}` as MessageKey), k.min, k.max, k.step, w[k.key] ?? k.default, (v) => app.setWeather(k.key, v, true), (v) => fmtNum(v, k.unit)),
      );
    }
    this.airEl = el('p', { className: 'mp-hint' });
    this.updateAir();
    const weather = section('weather', 'app.weather', el('div', { className: 'mp-row' }, el('label', { className: 'mp-field' }, tr('app.preset'), preset)), ...rows, this.airEl);

    /* ---- states */
    const list = el('div', { className: 'mp-states' });
    const channels = app.channels.list();
    if (!channels.length) list.append(el('p', { className: 'mp-hint', textContent: tr('app.statesEmpty') }));
    for (const c of channels) {
      const fill = el('span', { className: 'mp-fill' });
      const trend = el('span', { className: 'mp-trend' });
      const target = el('input', { type: 'range', min: '0', max: '1', step: '0.01', value: String(c.target), title: tr('app.stateTarget'), disabled: !!c.weather });
      target.oninput = () => app.setChannel(c.name, 'target', Number(target.value));
      this.bars.set(c.name, { fill, trend, target });
      const secs = (k: 'up' | 'down', label: MessageKey) => {
        const input = el('input', { type: 'number', min: '0', max: '7200', step: '1', value: String(c[k]), title: tr(label) });
        input.onchange = () => app.setChannel(c.name, k, Math.max(0, Number(input.value) || 0));
        return el('label', { className: 'mp-secs' }, tr(label), input);
      };
      const auto = el('input', { type: 'checkbox', checked: c.auto });
      auto.onchange = () => app.setChannel(c.name, 'auto', auto.checked);
      const fromW = el('input', { type: 'checkbox', checked: !!c.weather });
      fromW.onchange = () => {
        app.setChannel(c.name, 'weather', fromW.checked);
        target.disabled = fromW.checked;
      };
      const snap = el('button', { type: 'button', textContent: '⇥', title: tr('app.stateSnap') });
      snap.onclick = () => app.snapChannel(c.name);
      list.append(
        el(
          'div',
          { className: 'mp-state' },
          el('span', { className: 'mp-name', textContent: c.name, title: `uState_${c.id} · uTrend_${c.id}` }),
          target,
          el('span', { className: 'mp-meter', title: tr('app.stateValueTip') }, fill, trend),
          snap,
          el(
            'div',
            { className: 'mp-state-opts' },
            secs('up', 'app.stateUp'),
            secs('down', 'app.stateDown'),
            el('label', { className: 'mp-auto', title: tr('app.stateWeatherTip') }, fromW, tr('app.stateWeather')),
            el('label', { className: 'mp-auto' }, auto, tr('app.stateAuto')),
          ),
        ),
      );
    }
    const states = section('states', 'app.states', list);

    /* ---- parameters and triggers */
    const kids: HTMLElement[] = [];
    for (const p of r?.params ?? []) {
      if (p.kind !== 'param') continue;
      const step = (p.max - p.min) / 200 || 0.01;
      kids.push(slider(p.name, p.min, p.max, step, app.paramValue(p.name, p.default), (v) => app.setParam(p.name, v), (v) => fmtNum(v, p.unit)));
    }
    if (r?.triggers.length) {
      const row = el('div', { className: 'mp-tools' });
      for (const t of r.triggers) {
        const b = el('button', { type: 'button', textContent: t });
        b.onclick = () => app.fire(t);
        row.append(b);
      }
      kids.push(el('div', { className: 'mp-row' }, el('span', { className: 'mp-field', textContent: tr('app.triggers') }), row));
    }
    const params = kids.length ? section('params', 'app.params', ...kids) : null;

    /* ---- particle feed */
    let feed: HTMLElement | null = null;
    if (r?.ext.length) {
      const f = app.feed;
      const on = el('input', { type: 'checkbox', checked: f.on });
      on.onchange = () => app.setFeed('on', on.checked);
      const liq = el('input', { type: 'checkbox', checked: f.liquid });
      liq.onchange = () => app.setFeed('liquid', liq.checked);
      feed = section(
        'feed',
        'app.feed',
        el('div', { className: 'mp-row' }, el('label', { className: 'mp-auto' }, on, tr('app.feedOn')), el('label', { className: 'mp-auto' }, liq, tr('app.feedLiquid'))),
        slider(tr('app.feedRate'), 0, 2000, 1, f.rate, (v) => app.setFeed('rate', v), (v) => `${v} /s`),
        slider(tr('app.feedHeight'), 0.1, 30, 0.1, f.height, (v) => app.setFeed('height', v), (v) => `${v.toFixed(1)} m`),
        slider(tr('app.feedRadius'), 0.5, 30, 0.5, f.radius, (v) => app.setFeed('radius', v), (v) => `${v.toFixed(1)} m`),
        slider(tr('app.feedMass'), 0.005, 50, 0.005, f.mass, (v) => app.setFeed('mass', v), (v) => `${v} g`),
        el('p', { className: 'mp-hint', textContent: tr('app.feedHint') }),
      );
    }

    /* ---- meters */
    let meters: HTMLElement | null = null;
    if (r?.meters.length) {
      const rowsM = r.meters.map((m) => {
        const v = el('output', { textContent: '—' });
        this.meterEls.push(v);
        const row = el('div', { className: 'mp-meterrow' }, el('span', { textContent: trOr(`meter.${m.label}`, m.label) + (m.title ? ` · ${m.title}` : '') }), v);
        row.addEventListener('click', () => app.editor?.focusNode(m.nodeId));
        return row;
      });
      meters = section('meters', 'app.meters', ...rowsM);
    }

    this.root.append(...[weather, states, params, feed, meters].filter((x): x is HTMLElement => !!x));
    this.tick();
  }

  /** Air conditions line (speed of sound, absorption) for the current weather. */
  updateAir(): void {
    const a = this.app.airInfo();
    if (this.airEl) this.airEl.textContent = tr('app.air', { c: a.c.toFixed(1), a4: a.a4.toFixed(0), a8: a.a8.toFixed(0) });
  }

  /** Every frame: state meters and program meters. */
  tick(): void {
    for (const c of this.app.channels.list()) {
      const b = this.bars.get(c.name);
      if (!b) continue;
      b.fill.style.inlineSize = `${(c.value * 100).toFixed(1)}%`;
      b.trend.textContent = c.trend > 0.05 && Math.abs(c.target - c.value) > 0.001 ? '▲' : c.trend < -0.05 && Math.abs(c.target - c.value) > 0.001 ? '▼' : '';
      if (c.weather) b.target.value = String(c.target);
    }
    const r = this.app.result;
    const M = this.app.meterValues;
    if (r && M) r.meters.forEach((m, i) => this.meterEls[i] && (this.meterEls[i]!.textContent = fmtNum(M[m.index] ?? 0, m.unit)));
  }
}
