// State channels at run time (the same as in the material editor): each channel (wet, puddles, frozen, snow…) has
// a target set by the user, by the weather of the panel ("from weather", weather.ts) or by the game, and a current
// value that moves towards it at its own speed — wetting is quick, drying slow. The value and the trend go to the
// sound program as uState / uTrend go to the shader.
import { weatherTarget } from '@blueprintsjs/sound';
import type { WeatherValues } from '@blueprintsjs/sound';

export interface ChannelSettings {
  target: number;
  /** Seconds for a full 0 → 1 change. */
  up: number;
  /** Seconds for a full 1 → 0 change. */
  down: number;
  /** Picks new targets by itself every few seconds (a small weather loop). */
  auto: boolean;
  /** The target follows the weather of the panel (known names: wet, puddles, frozen, snow, dry). */
  weather?: boolean;
}

export interface Channel extends ChannelSettings {
  name: string;
  /** Uniform suffix: uState_<id>, uTrend_<id>. */
  id: string;
  value: number;
  /** −1..1: < 0 after falling, > 0 after rising; keeps the sign of the last change. */
  trend: number;
}

/** Defaults per well-known channel name (any other name gets the generic one). */
const PRESETS: Record<string, Partial<ChannelSettings>> = {
  wet: { up: 40, down: 900 },
  puddle: { up: 300, down: 1800 },
  rain: { up: 2, down: 6 },
  frozen: { up: 600, down: 600 },
  snow: { up: 900, down: 1800 },
  dry: { up: 900, down: 40 },
};

export const defaultSettings = (name: string): ChannelSettings => {
  const n = name.toLowerCase();
  const key = Object.keys(PRESETS).find((k) => n.includes(k));
  return { target: 0, up: 6, down: 10, auto: false, weather: !!key, ...(key ? PRESETS[key] : {}) };
};

const clamp01 = (x: number): number => Math.min(1, Math.max(0, x));
const num = (v: unknown, d: number, lo: number, hi: number): number => (typeof v === 'number' && Number.isFinite(v) ? Math.min(hi, Math.max(lo, v)) : d);

/** Reads stored channel settings (by name), dropping anything malformed. */
export function reviveSettings(raw: unknown): Record<string, ChannelSettings> {
  const out: Record<string, ChannelSettings> = {};
  if (!raw || typeof raw !== 'object') return out;
  for (const [name, v] of Object.entries(raw as Record<string, unknown>)) {
    if (!v || typeof v !== 'object') continue;
    const r = v as Record<string, unknown>;
    const d = defaultSettings(name);
    out[name] = {
      target: num(r.target, d.target, 0, 1),
      up: num(r.up, d.up, 0, 7200),
      down: num(r.down, d.down, 0, 7200),
      auto: r.auto === true,
      weather: typeof r.weather === 'boolean' ? r.weather : d.weather,
    };
  }
  return out;
}

export class StateChannels {
  private readonly items = new Map<string, Channel>();
  private autoAt = new Map<string, number>();
  /** Random source (tests pass a fixed one). */
  random: () => number = Math.random;

  /** Channels in the order the shader declares them. */
  list(): Channel[] {
    return [...this.items.values()];
  }

  get(name: string): Channel | undefined {
    return this.items.get(name);
  }

  /**
   * Sets the channels a freshly compiled shader reads. Known channels keep their current value; new ones
   * start at their stored target (so a reopened project looks as it was left).
   */
  sync(channels: { name: string; id: string }[], stored: Record<string, ChannelSettings>): void {
    const next = new Map<string, Channel>();
    for (const { name, id } of channels) {
      const old = this.items.get(name);
      const st = stored[name] ?? old ?? defaultSettings(name);
      next.set(
        name,
        old
          ? { ...old, id }
          : { name, id, target: st.target, up: st.up, down: st.down, auto: st.auto, weather: st.weather, value: st.target, trend: st.target > 0 ? 0.3 : -0.3 },
      );
    }
    this.items.clear();
    for (const [k, v] of next) this.items.set(k, v);
  }

  /** Changes a setting of a channel. */
  set<K extends keyof ChannelSettings>(name: string, key: K, value: ChannelSettings[K]): void {
    const c = this.items.get(name);
    if (c) (c as ChannelSettings)[key] = value;
  }

  /** Jumps a channel to a value (no transition). */
  snap(name: string, value: number): void {
    const c = this.items.get(name);
    if (c) {
      c.value = c.target = clamp01(value);
    }
  }

  /** Settings to store with the project. */
  settings(): Record<string, ChannelSettings> {
    const out: Record<string, ChannelSettings> = {};
    for (const c of this.items.values()) out[c.name] = { target: c.target, up: c.up, down: c.down, auto: c.auto, weather: c.weather };
    return out;
  }

  /** Advances every channel by dt seconds (`now` in seconds, for the automatic targets; `w` — the weather). */
  update(dt: number, now: number, w?: WeatherValues): void {
    for (const c of this.items.values()) {
      if (c.weather && w) {
        const t = weatherTarget(c.name, w, c.target);
        if (t != null) c.target = t;
      } else if (c.auto) {
        const at = this.autoAt.get(c.name) ?? 0;
        if (now >= at && Math.abs(c.target - c.value) < 0.01) {
          // hold a while, then go somewhere else: often all the way, sometimes half
          const r = this.random();
          c.target = r < 0.4 ? (c.target > 0.5 ? 0 : 1) : Math.round(this.random() * 4) / 4;
          this.autoAt.set(c.name, now + 3 + this.random() * 6);
        }
      }
      const span = c.target > c.value ? c.up : c.down;
      const rate = span > 0 ? 1 / span : Infinity;
      const diff = c.target - c.value;
      const step = Math.abs(diff) <= rate * dt ? diff : Math.sign(diff) * rate * dt;
      c.value = clamp01(c.value + step);
      // trend: direction of the last change, eased; while still it keeps its sign (≥ 0.3 in size)
      const speed = dt > 0 && Number.isFinite(rate) ? Math.min(1, Math.abs(step) / (rate * dt)) : step !== 0 ? 1 : 0;
      const dir = step > 1e-6 ? 1 : step < -1e-6 ? -1 : Math.sign(c.trend) || 1;
      const goal = dir * (0.3 + 0.7 * speed);
      c.trend += (goal - c.trend) * Math.min(1, dt * 1.5);
    }
  }
}
