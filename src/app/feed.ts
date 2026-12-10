// Test feed of the Particle Impacts nodes: a small particle "simulation" — bodies released at a height above random
// points around the listener fall under gravity (drops at most at their terminal speed) and hit the ground; each
// collision is packed as the particle system or a game would send it: [x, y, z, speed, mass, size, liquid, e],
// y — height of the hit above the ear (the ground is 1.7 m below it).
import { H } from '@blueprintsjs/sound';

export interface FeedSettings {
  on: boolean;
  /** Particles per second. */
  rate: number;
  /** Release height, m. */
  height: number;
  /** Radius around the listener, m. */
  radius: number;
  /** Mass of a particle, g. */
  mass: number;
  liquid: boolean;
}

export const DEFAULT_FEED: FeedSettings = { on: false, rate: 60, height: 6, radius: 5, mass: 0.05, liquid: true };

export function reviveFeed(raw: unknown): FeedSettings {
  const r = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>;
  const n = (k: keyof FeedSettings, lo: number, hi: number) => {
    const v = r[k];
    return typeof v === 'number' && Number.isFinite(v) ? Math.min(hi, Math.max(lo, v)) : (DEFAULT_FEED[k] as number);
  };
  return {
    on: r.on === true,
    rate: n('rate', 0, 5000),
    height: n('height', 0.05, 50),
    radius: n('radius', 0.3, 50),
    mass: n('mass', 0.001, 2000),
    liquid: typeof r.liquid === 'boolean' ? r.liquid : DEFAULT_FEED.liquid,
  };
}

const G = 9.81;
const EAR = 1.7;

/** Collisions of one frame (dt seconds). */
export function feedFrame(s: FeedSettings, dt: number, rnd: () => number = Math.random): Float32Array {
  const mean = s.rate * dt;
  // Poisson count (Knuth; the means here are small)
  let k = 0;
  if (mean > 30) k = Math.max(0, Math.round(mean + Math.sqrt(mean) * gauss(rnd)));
  else {
    const L = Math.exp(-mean);
    let p = 1;
    while ((p *= rnd()) > L) k++;
  }
  const out = new Float32Array(k * 8);
  const m = s.mass / 1000;
  const rho = s.liquid ? 1000 : 2500;
  const D = Math.cbrt((6 * m) / (Math.PI * rho));
  let v = Math.sqrt(2 * G * s.height);
  if (s.liquid) v = Math.min(v, H.rainVt(D * 1000));
  for (let i = 0; i < k; i++) {
    const r = s.radius * Math.sqrt(rnd());
    const a = rnd() * Math.PI * 2;
    out.set([r * Math.sin(a), -EAR, -r * Math.cos(a), v * (0.9 + 0.2 * rnd()), m, D, s.liquid ? 1 : 0, s.liquid ? 0 : 0.4], i * 8);
  }
  return out;
}

function gauss(rnd: () => number): number {
  return Math.sqrt(-2 * Math.log(Math.max(rnd(), 1e-12))) * Math.cos(2 * Math.PI * rnd());
}
