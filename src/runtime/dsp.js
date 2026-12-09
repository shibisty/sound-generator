// Physical sound runtime: everything a compiled sound graph calls at audio rate.
//
// Plain JavaScript without imports, so the same file runs in the editor's AudioWorklet, in the offline
// renderer (WAV export, tests) and in the standalone module the editor exports (the text of this file is
// put into it as it is). Units: pressure in pascals at the listener, distances in metres, time in seconds.
//
// What is physics and what is an assumption is said at each model; the README has the sources.
export const H = (() => {
  'use strict';
  const TAU = Math.PI * 2;
  const P_REF = 2e-5;
  const G = 9.81;
  const RHO_W = 1000;
  const RHO_ICE = 900;
  const NU_AIR = 1.5e-5; // kinematic viscosity of air, m²/s
  const clamp = (x, a, b) => (x < a ? a : x > b ? b : x);
  const smooth = (a, b, x) => {
    const t = clamp((x - a) / (b - a), 0, 1);
    return t * t * (3 - 2 * t);
  };

  /* ------------------------------------------------------------------ random */
  /** Seeded generator (mulberry32): a render with the same seed is the same render. */
  class Rng {
    constructor(seed = 1) {
      this.s = seed >>> 0 || 0x9e3779b9;
      this.spare = NaN;
    }
    /** [0, 1) */
    next() {
      let t = (this.s = (this.s + 0x6d2b79f5) | 0);
      t = Math.imul(t ^ (t >>> 15), t | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    }
    range(a, b) {
      return a + (b - a) * this.next();
    }
    /** Standard normal. */
    gauss() {
      if (this.spare === this.spare) {
        const g = this.spare;
        this.spare = NaN;
        return g;
      }
      let u = this.next();
      while (u < 1e-12) u = this.next();
      const v = this.next();
      const m = Math.sqrt(-2 * Math.log(u));
      this.spare = m * Math.sin(TAU * v);
      return m * Math.cos(TAU * v);
    }
    /** Exponential with mean 1 (Poisson inter-arrival times). */
    exp() {
      return -Math.log(1 - this.next());
    }
    /** Uniform in ±1 (white noise, the cheap way). */
    white() {
      return this.next() * 2 - 1;
    }
  }

  /* ------------------------------------------------------------------ air (ISO 9613-1) */
  /**
   * Attenuation coefficient of the atmosphere, dB/m (ISO 9613-1:1993, eq. 3–5 and annex B for the
   * humidity). tc — °C, rh — %, kPa — static pressure.
   */
  function airAlpha(f, tc, rh, kPa) {
    const T = tc + 273.15;
    const T0 = 293.15;
    const pr = 101.325;
    const pa = kPa;
    const C = -6.8346 * Math.pow(273.16 / T, 1.261) + 4.6151;
    const h = rh * Math.pow(10, C) * (pr / pa);
    const frO = (pa / pr) * (24 + (4.04e4 * h * (0.02 + h)) / (0.391 + h));
    const frN = (pa / pr) * Math.pow(T / T0, -0.5) * (9 + 280 * h * Math.exp(-4.17 * (Math.pow(T / T0, -1 / 3) - 1)));
    const f2 = f * f;
    return (
      8.686 *
      f2 *
      (1.84e-11 * (pr / pa) * Math.sqrt(T / T0) +
        Math.pow(T / T0, -2.5) * ((0.01275 * Math.exp(-2239.1 / T)) / (frO + f2 / frO) + (0.1068 * Math.exp(-3352 / T)) / (frN + f2 / frN)))
    );
  }

  /** Speed of sound in air, m/s (dry air, ideal gas). */
  const soundSpeed = (tc) => 331.3 * Math.sqrt(1 + tc / 273.15);

  /**
   * Air of the scene: speed of sound, density and, for a distance, the cut-off of a one-pole low-pass that
   * stands for the air on that path (the frequency where the loss is 3 dB — the same approximation as
   * TerraSoundThunder). The table is rebuilt only when the conditions change (0.25 °C, 1 %, 0.25 kPa —
   * the steps of the engine patch AU1).
   */
  class Air {
    constructor(sr) {
      this.sr = sr;
      this.N = 72;
      this.dMin = 0.25;
      this.dMax = 40000;
      this.k = new Float64Array(this.N);
      this.fc = new Float64Array(this.N);
      this.key = '';
      this.tc = 20;
      this.rh = 50;
      this.kPa = 101.325;
      this.c = soundSpeed(20);
      this.rho = 1.204;
      this.set(20, 50, 101.325);
    }
    set(tc, rh, kPa) {
      tc = clamp(+tc || 0, -40, 50);
      rh = clamp(+rh || 0, 1, 100);
      kPa = clamp(+kPa || 101.325, 50, 110);
      const key = `${Math.round(tc * 4)}|${Math.round(rh)}|${Math.round(kPa * 4)}`;
      if (key === this.key) return;
      this.key = key;
      this.tc = tc;
      this.rh = rh;
      this.kPa = kPa;
      this.c = soundSpeed(tc);
      this.rho = (kPa * 1000) / (287.05 * (tc + 273.15));
      const fMax = Math.min(20000, this.sr * 0.45);
      const lr = Math.log(this.dMax / this.dMin);
      for (let i = 0; i < this.N; i++) {
        const d = this.dMin * Math.exp((lr * i) / (this.N - 1));
        let fc = Infinity;
        if (airAlpha(fMax, tc, rh, kPa) * d >= 3) {
          let lo = Math.log(10);
          let hi = Math.log(fMax);
          for (let it = 0; it < 40; it++) {
            const mid = 0.5 * (lo + hi);
            if (airAlpha(Math.exp(mid), tc, rh, kPa) * d >= 3) hi = mid;
            else lo = mid;
          }
          fc = Math.exp(0.5 * (lo + hi));
        }
        this.fc[i] = fc;
        this.k[i] = fc === Infinity ? 1 : 1 - Math.exp((-TAU * fc) / this.sr);
      }
    }
    /** dB/m at f. */
    alpha(f) {
      return airAlpha(f, this.tc, this.rh, this.kPa);
    }
    _idx(d) {
      const x = (Math.log(clamp(d, this.dMin, this.dMax) / this.dMin) / Math.log(this.dMax / this.dMin)) * (this.N - 1);
      return x;
    }
    /** Cut-off, Hz (Infinity: no filter needed). */
    cutoff(d) {
      const x = this._idx(d);
      const i = Math.min(this.N - 2, Math.floor(x));
      const a = this.fc[i];
      const b = this.fc[i + 1];
      if (a === Infinity || b === Infinity) return a === Infinity && b === Infinity ? Infinity : Math.min(a, b);
      return a + (b - a) * (x - i);
    }
    /** One-pole coefficient for a path of d metres (1 = no filter). */
    coef(d) {
      const x = this._idx(d);
      const i = Math.min(this.N - 2, Math.floor(x));
      return this.k[i] + (this.k[i + 1] - this.k[i]) * (x - i);
    }
  }

  /* ------------------------------------------------------------------ filters */
  const BQ_TYPES = { lowpass: 1, highpass: 2, bandpass: 3, notch: 4, peak: 5, lowshelf: 6, highshelf: 7, allpass: 8 };
  /** RBJ biquad (Audio EQ Cookbook), transposed direct form II. */
  class Biquad {
    constructor() {
      this.b0 = 1;
      this.b1 = 0;
      this.b2 = 0;
      this.a1 = 0;
      this.a2 = 0;
      this.z1 = 0;
      this.z2 = 0;
      this.key = NaN;
    }
    /** type: lowpass | highpass | bandpass | notch | peak | lowshelf | highshelf | allpass */
    set(type, sr, f, q, db = 0) {
      const key = f * 1e3 + q * 7.31 + db * 0.17 + (BQ_TYPES[type] || 0) * 1e9;
      if (key === this.key) return this;
      this.key = key;
      const w = (TAU * clamp(f, 1, sr * 0.49)) / sr;
      const cw = Math.cos(w);
      const sw = Math.sin(w);
      const al = sw / (2 * Math.max(q, 1e-3));
      const A = Math.pow(10, db / 40);
      let b0, b1, b2, a0, a1, a2;
      switch (type) {
        case 'highpass':
          b0 = (1 + cw) / 2;
          b1 = -(1 + cw);
          b2 = b0;
          a0 = 1 + al;
          a1 = -2 * cw;
          a2 = 1 - al;
          break;
        case 'bandpass': // 0 dB peak gain
          b0 = al;
          b1 = 0;
          b2 = -al;
          a0 = 1 + al;
          a1 = -2 * cw;
          a2 = 1 - al;
          break;
        case 'notch':
          b0 = 1;
          b1 = -2 * cw;
          b2 = 1;
          a0 = 1 + al;
          a1 = -2 * cw;
          a2 = 1 - al;
          break;
        case 'allpass':
          b0 = 1 - al;
          b1 = -2 * cw;
          b2 = 1 + al;
          a0 = 1 + al;
          a1 = -2 * cw;
          a2 = 1 - al;
          break;
        case 'peak':
          b0 = 1 + al * A;
          b1 = -2 * cw;
          b2 = 1 - al * A;
          a0 = 1 + al / A;
          a1 = -2 * cw;
          a2 = 1 - al / A;
          break;
        case 'lowshelf': {
          const s = 2 * Math.sqrt(A) * al;
          b0 = A * (A + 1 - (A - 1) * cw + s);
          b1 = 2 * A * (A - 1 - (A + 1) * cw);
          b2 = A * (A + 1 - (A - 1) * cw - s);
          a0 = A + 1 + (A - 1) * cw + s;
          a1 = -2 * (A - 1 + (A + 1) * cw);
          a2 = A + 1 + (A - 1) * cw - s;
          break;
        }
        case 'highshelf': {
          const s = 2 * Math.sqrt(A) * al;
          b0 = A * (A + 1 + (A - 1) * cw + s);
          b1 = -2 * A * (A - 1 + (A + 1) * cw);
          b2 = A * (A + 1 + (A - 1) * cw - s);
          a0 = A + 1 - (A - 1) * cw + s;
          a1 = 2 * (A - 1 - (A + 1) * cw);
          a2 = A + 1 - (A - 1) * cw - s;
          break;
        }
        default: // lowpass
          b0 = (1 - cw) / 2;
          b1 = 1 - cw;
          b2 = b0;
          a0 = 1 + al;
          a1 = -2 * cw;
          a2 = 1 - al;
      }
      this.b0 = b0 / a0;
      this.b1 = b1 / a0;
      this.b2 = b2 / a0;
      this.a1 = a1 / a0;
      this.a2 = a2 / a0;
      return this;
    }
    tick(x) {
      const y = this.b0 * x + this.z1;
      this.z1 = this.b1 * x - this.a1 * y + this.z2;
      this.z2 = this.b2 * x - this.a2 * y;
      return y;
    }
    reset() {
      this.z1 = this.z2 = 0;
    }
  }

  /** One-pole low-pass by cut-off (Hz). */
  class OnePole {
    constructor() {
      this.y = 0;
      this.k = 1;
      this.f = -1;
    }
    set(sr, f) {
      if (f !== this.f) {
        this.f = f;
        this.k = f >= sr * 0.5 ? 1 : 1 - Math.exp((-TAU * Math.max(f, 0.01)) / sr);
      }
      return this;
    }
    tick(x) {
      this.y += this.k * (x - this.y);
      return this.y;
    }
  }

  /** Coloured noise. white: ±1 uniform (variance 1/3 → scaled to 1); pink: Kellet's filter; brown: leaky integral. */
  class Noise {
    constructor(rng) {
      this.rng = rng;
      this.b = new Float64Array(7);
      this.br = 0;
    }
    white() {
      return this.rng.white() * 1.7320508;
    }
    pink() {
      const w = this.rng.white();
      const b = this.b;
      b[0] = 0.99886 * b[0] + w * 0.0555179;
      b[1] = 0.99332 * b[1] + w * 0.0750759;
      b[2] = 0.969 * b[2] + w * 0.153852;
      b[3] = 0.8665 * b[3] + w * 0.3104856;
      b[4] = 0.55 * b[4] + w * 0.5329522;
      b[5] = -0.7616 * b[5] - w * 0.016898;
      const y = b[0] + b[1] + b[2] + b[3] + b[4] + b[5] + b[6] + w * 0.5362;
      b[6] = w * 0.115926;
      return y * 0.19;
    }
    brown() {
      this.br = 0.995 * this.br + this.rng.white() * 0.1;
      return this.br * 3.2;
    }
  }

  /** Smoothly follows a target: one pole with a time constant in seconds (Smooth node). */
  class Lag {
    constructor(sr) {
      this.sr = sr;
      this.y = NaN;
    }
    tick(x, t) {
      if (this.y !== this.y) this.y = x;
      const k = t <= 0 ? 1 : 1 - Math.exp(-1 / (t * this.sr));
      this.y += k * (x - this.y);
      return this.y;
    }
  }

  class Osc {
    constructor(sr) {
      this.sr = sr;
      this.ph = 0;
    }
    tick(shape, f) {
      this.ph += f / this.sr;
      this.ph -= Math.floor(this.ph);
      const p = this.ph;
      switch (shape) {
        case 1:
          return 2 * p - 1;
        case 2:
          return p < 0.5 ? 1 : -1;
        case 3:
          return 1 - 4 * Math.abs(p - 0.5);
        default:
          return Math.sin(TAU * p);
      }
    }
  }

  class Delay {
    constructor(sr, maxSec) {
      this.sr = sr;
      this.n = 1 << Math.ceil(Math.log2(Math.max(16, maxSec * sr + 4)));
      this.buf = new Float32Array(this.n);
      this.w = 0;
    }
    tick(x, sec, fb) {
      const d = clamp(sec * this.sr, 1, this.n - 3);
      const i = Math.floor(d);
      const fr = d - i;
      const m = this.n - 1;
      const a = this.buf[(this.w - i) & m];
      const b = this.buf[(this.w - i - 1) & m];
      const y = a + (b - a) * fr;
      this.buf[this.w] = x + y * fb;
      this.w = (this.w + 1) & m;
      return y;
    }
  }

  /** Random value held for 1/rate seconds, then a new one (Random node). */
  class Hold {
    constructor(sr, rng) {
      this.sr = sr;
      this.rng = rng;
      this.t = 0;
      this.v = rng.next();
      this.prev = this.v;
    }
    tick(rate, glide) {
      this.t += rate / this.sr;
      if (this.t >= 1) {
        this.t -= Math.floor(this.t);
        this.prev = this.v;
        this.v = this.rng.next();
      }
      return glide ? this.prev + (this.v - this.prev) * smooth(0, 1, this.t) : this.v;
    }
  }

  /** Poisson trigger: 1 for one sample at random times, `rate` per second on average. */
  class Poisson {
    constructor(sr, rng) {
      this.sr = sr;
      this.rng = rng;
      this.left = -1;
    }
    tick(rate) {
      if (!(rate > 0)) {
        this.left = -1;
        return 0;
      }
      if (this.left < 0) this.left = (this.rng.exp() * this.sr) / rate;
      this.left -= 1;
      if (this.left <= 0) {
        this.left = (this.rng.exp() * this.sr) / rate;
        return 1;
      }
      return 0;
    }
  }

  /* ------------------------------------------------------------------ stereo */
  /** Equal-power pan gains for a source at azimuth az (rad, 0 = ahead, + = right); L² + R² = 2 (centre: 1, 1). */
  function panGains(az, out) {
    const p = Math.sin(az);
    const a = ((p + 1) * Math.PI) / 4;
    out[0] = Math.SQRT2 * Math.cos(a);
    out[1] = Math.SQRT2 * Math.sin(a);
    return out;
  }

  /** Stereo buffer the events are written into ahead of time ("splats"), read one sample at a time. */
  class Ring {
    constructor(n = 1 << 16) {
      const size = 1 << Math.ceil(Math.log2(n));
      this.L = new Float32Array(size);
      this.R = new Float32Array(size);
      this.mask = size - 1;
      this.size = size;
      this.pos = 0;
      this.l = 0;
      this.r = 0;
    }
    add(off, l, r) {
      const i = (this.pos + off) & this.mask;
      this.L[i] += l;
      this.R[i] += r;
    }
    /** Reads the current sample into l / r, clears it and moves on. */
    take() {
      const i = this.pos;
      this.l = this.L[i];
      this.r = this.R[i];
      this.L[i] = 0;
      this.R[i] = 0;
      this.pos = (i + 1) & this.mask;
    }
  }

  /* ------------------------------------------------------------------ impacts */
  /**
   * Impacts of one audio sample: what hit, where and how hard. Emitters (rain, hail, drips, leaves in the
   * wind, particles of the particle system) fill it, surfaces turn it into sound.
   * Per event: m — mass (kg), v — normal speed (m/s), D — size of the body (m), x / z — position on the
   * ground relative to the listener (m; x to the right, −z ahead), dh — height of the impact above the
   * ear (m), e — restitution (0 for a liquid drop), liq — 1 for a liquid, tau — contact time (s, 0 = from
   * the body), w — amplitude weight (thinning, see Precip), kind — what the emitter is (for the map).
   */
  class Impacts {
    constructor(cap = 16) {
      this.cap = cap;
      this.n = 0;
      for (const k of Impacts.FIELDS) this[k] = new Float64Array(cap);
    }
    push(m, v, D, x, z, dh, e, liq, tau, w, kind) {
      const i = this.n;
      if (i >= this.cap) return -1;
      this.m[i] = m;
      this.v[i] = v;
      this.D[i] = D;
      this.x[i] = x;
      this.z[i] = z;
      this.dh[i] = dh;
      this.e[i] = e;
      this.liq[i] = liq;
      this.tau[i] = tau;
      this.w[i] = w;
      this.kind[i] = kind;
      this.n = i + 1;
      return i;
    }
    copy(src, i) {
      const j = this.n;
      if (j >= this.cap) return -1;
      for (const k of Impacts.FIELDS) this[k][j] = src[k][i];
      this.n = j + 1;
      return j;
    }
  }
  Impacts.FIELDS = ['m', 'v', 'D', 'x', 'z', 'dh', 'e', 'liq', 'tau', 'w', 'kind'];
  /** An empty stream (an unconnected impacts input). */
  const NONE = new Impacts(1);

  /** Events for the editor's map: x, z, level (dB at the listener), kind; a ring the host reads. */
  class Viz {
    constructor(n = 512) {
      this.n = n;
      this.buf = new Float32Array(n * 4);
      this.w = 0;
      this.count = 0;
      this.every = 1;
      this.skip = 0;
    }
    add(x, z, db, kind) {
      // keep a few hundred per second at most: dense rain still draws, without flooding the message port
      if (++this.skip < this.every) return;
      this.skip = 0;
      const o = (this.w % this.n) * 4;
      this.buf[o] = x;
      this.buf[o + 1] = z;
      this.buf[o + 2] = db;
      this.buf[o + 3] = kind;
      this.w++;
      this.count++;
    }
  }

  /** Merges streams (Merge Impacts). */
  class Merge {
    constructor() {
      this.out = new Impacts(32);
    }
    tick(a, b, c, d) {
      const o = this.out;
      o.n = 0;
      for (const s of [a, b, c, d]) for (let i = 0; i < s.n; i++) o.copy(s, i);
      return o;
    }
  }

  /** Sends every event to one of four outputs with the given weights (coverage of the ground by surfaces). */
  class Split {
    constructor(rng) {
      this.rng = rng;
      this.outs = [new Impacts(16), new Impacts(16), new Impacts(16), new Impacts(16)];
    }
    tick(src, a, b, c, d) {
      const o = this.outs;
      o[0].n = o[1].n = o[2].n = o[3].n = 0;
      a = Math.max(0, a);
      b = Math.max(0, b);
      c = Math.max(0, c);
      d = Math.max(0, d);
      const s = a + b + c + d;
      if (s <= 0) return;
      for (let i = 0; i < src.n; i++) {
        const u = this.rng.next() * s;
        o[u < a ? 0 : u < a + b ? 1 : u < a + b + c ? 2 : 3].copy(src, i);
      }
    }
  }

  /* ------------------------------------------------------------------ precipitation */
  /** Terminal velocity of a raindrop, m/s, D in mm (Atlas, Srivastava & Sekhon 1973). */
  const rainVt = (Dmm) => Math.max(0.1, 9.65 - 10.3 * Math.exp(-0.6 * Dmm));
  /** Terminal velocity of a hailstone, m/s, D in mm (Knight & Heymsfield 1983: 8.445·D_cm^0.553). */
  const hailVt = (Dmm) => 8.445 * Math.pow(Dmm / 10, 0.553);

  /**
   * Drops (or hailstones) hitting a surface around the listener — a Poisson process in time and space.
   *
   * Size distribution:
   *  * rain — Marshall & Palmer (1948): N(D) = N₀·e^(−ΛD), Λ = 4.1·R^−0.21 mm⁻¹, D 0.1…6 mm (larger drops break
   *    up); N₀ (8000 m⁻³mm⁻¹ in the paper) is set so that the drops carry exactly the rate R (mm/h);
   *  * hail — exponential too (Cheng & English 1983), Λ given (≈0.3–0.6 mm⁻¹), D 5…50 mm, ice 900 kg/m³, N₀ from
   *    the water-equivalent rate.
   * Number flux of size D through a horizontal surface: N(D)·v_t(D). The ground is split into a near disc (r <
   * near radius: events at their real positions) and a far ring (up to the far radius). The listener's ear is
   * `dh` below the surface: distance √(r² + dh²).
   *
   * Thinning: a real downpour puts 10⁴–10⁶ drops per second on a 40 m disc. Each zone emits at most `cap` events
   * per second; when the true rate is higher, each event stands for rate/cap drops and its amplitude is
   * multiplied by √(rate/cap). For independent events the power spectrum is rate × E[|H(f)|²] (Campbell's
   * theorem), so the thinned stream has the same spectrum and level; only the far field sounds a little
   * less dense than it is. The sizes are drawn with importance sampling (pdf ∝ flux × √(kinetic energy)):
   * loud big drops are drawn more often than their share, small ones less, and the weight corrects it
   * (amplitude × √(p_true / p_drawn)).
   */
  class Precip {
    constructor(sr, rng, kind = 'rain') {
      this.sr = sr;
      this.rng = rng;
      this.kind = kind; // rain | hail
      this.out = new Impacts(16);
      this.key = '';
      this.nb = 0;
      this.D = new Float64Array(240);
      this.cdf = new Float64Array(240);
      this.wt = new Float64Array(240);
      this.dD = 0;
      this.flux = 0; // drops per m² per second
      this.rateN = 0;
      this.rateF = 0;
      this.leftN = -1;
      this.leftF = -1;
      this.wN = 1;
      this.wF = 1;
      this.cfg = { near: 6, far: 40, dh: -1.7, cover: 1, lam: 0.5 };
      this.ke = 0; // kinetic energy flux, J/(m²·s)
      this.meanD = 0;
    }
    /** Rate in mm/h (water equivalent). */
    config(rate, near, far, dh, cover, capN, capF, lam) {
      const key = `${rate}|${near}|${far}|${dh}|${cover}|${capN}|${capF}|${lam}`;
      if (key === this.key) return;
      this.key = key;
      near = Math.max(0.05, near);
      far = Math.max(near, far);
      this.cfg = { near, far, dh, cover: clamp(cover, 0, 1), lam };
      const hail = this.kind === 'hail';
      const d0 = hail ? 5 : 0.1;
      const d1 = hail ? 50 : 6;
      const nb = hail ? 225 : 118;
      const dD = (d1 - d0) / nb;
      this.nb = nb;
      this.dD = dD;
      const R = Math.max(0, rate);
      const lamb = hail ? Math.max(0.05, lam) : 4.1 * Math.pow(Math.max(R, 1e-3), -0.21);
      const rho = hail ? RHO_ICE : RHO_W;
      // unnormalized flux per bin, then N₀ from the water-equivalent rate
      let water = 0;
      const F = new Float64Array(nb);
      for (let i = 0; i < nb; i++) {
        const D = d0 + (i + 0.5) * dD;
        const v = hail ? hailVt(D) : rainVt(D);
        F[i] = Math.exp(-lamb * D) * v * dD; // × N₀ [m⁻³mm⁻¹]
        water += F[i] * ((Math.PI / 6) * Math.pow(D * 1e-3, 3)) * (rho / RHO_W); // m³ water / (m²·s) per N₀
        this.D[i] = D;
      }
      const N0 = R > 0 ? R / 3.6e6 / water : 0;
      let flux = 0;
      let ke = 0;
      let q = 0;
      let dSum = 0;
      const Q = new Float64Array(nb);
      for (let i = 0; i < nb; i++) {
        const D = this.D[i];
        const v = hail ? hailVt(D) : rainVt(D);
        const m = rho * (Math.PI / 6) * Math.pow(D * 1e-3, 3);
        const f = F[i] * N0;
        flux += f;
        dSum += f * D;
        ke += f * 0.5 * m * v * v;
        Q[i] = f * Math.sqrt(0.5 * m * v * v);
        q += Q[i];
      }
      this.flux = flux;
      this.ke = ke;
      this.meanD = flux > 0 ? dSum / flux : 0;
      let acc = 0;
      for (let i = 0; i < nb; i++) {
        acc += q > 0 ? Q[i] / q : 1 / nb;
        this.cdf[i] = acc;
        const pTrue = flux > 0 ? (F[i] * N0) / flux : 0;
        const pDraw = q > 0 ? Q[i] / q : 1 / nb;
        this.wt[i] = pDraw > 0 ? Math.sqrt(pTrue / pDraw) : 0;
      }
      const c = this.cfg;
      const aN = Math.PI * near * near * c.cover;
      const aF = Math.PI * (far * far - near * near) * c.cover;
      const trueN = flux * aN;
      const trueF = flux * aF;
      this.rateN = Math.min(trueN, Math.max(1, capN));
      this.rateF = Math.min(trueF, Math.max(1, capF));
      this.wN = this.rateN > 0 ? Math.sqrt(trueN / this.rateN) : 0;
      this.wF = this.rateF > 0 ? Math.sqrt(trueF / this.rateF) : 0;
      this.trueN = trueN;
      this.trueF = trueF;
      this.leftN = -1;
      this.leftF = -1;
    }
    _bin() {
      const u = this.rng.next();
      let lo = 0;
      let hi = this.nb - 1;
      while (lo < hi) {
        const mid = (lo + hi) >> 1;
        if (this.cdf[mid] < u) lo = mid + 1;
        else hi = mid;
      }
      return lo;
    }
    _emit(r0, r1, w) {
      const b = this._bin();
      const D = this.D[b] + (this.rng.next() - 0.5) * this.dD;
      const hail = this.kind === 'hail';
      const v = hail ? hailVt(D) : rainVt(D);
      const rho = hail ? RHO_ICE : RHO_W;
      const m = rho * (Math.PI / 6) * Math.pow(D * 1e-3, 3);
      // uniform over the ring: r = √(r0² + u·(r1² − r0²))
      const r = Math.sqrt(r0 * r0 + this.rng.next() * (r1 * r1 - r0 * r0));
      const a = this.rng.next() * TAU;
      this.out.push(m, v, D * 1e-3, r * Math.sin(a), -r * Math.cos(a), this.cfg.dh, hail ? 0.5 : 0, hail ? 0 : 1, 0, w * this.wt[b], hail ? 2 : 1);
    }
    tick() {
      const o = this.out;
      o.n = 0;
      const sr = this.sr;
      if (this.rateN > 0) {
        if (this.leftN < 0) this.leftN = (this.rng.exp() * sr) / this.rateN;
        this.leftN -= 1;
        while (this.leftN <= 0 && o.n < o.cap) {
          this._emit(0, this.cfg.near, this.wN);
          this.leftN += (this.rng.exp() * sr) / this.rateN;
        }
      }
      if (this.rateF > 0 && this.cfg.far > this.cfg.near) {
        if (this.leftF < 0) this.leftF = (this.rng.exp() * sr) / this.rateF;
        this.leftF -= 1;
        while (this.leftF <= 0 && o.n < o.cap) {
          this._emit(this.cfg.near, this.cfg.far, this.wF);
          this.leftF += (this.rng.exp() * sr) / this.rateF;
        }
      }
      return o;
    }
  }

  /**
   * Drips from leaves, eaves, a roof edge: drops of one size (Tate's law: a drop leaves a tip at a size set
   * by surface tension and the tip, 3–6 mm for leaves), falling `fall` metres (v = √(2gh), not above the
   * terminal velocity), `rate` per second over a disc of radius `radius`.
   */
  class Drips {
    constructor(sr, rng) {
      this.sr = sr;
      this.rng = rng;
      this.out = new Impacts(8);
      this.left = -1;
    }
    tick(rate, Dmm, fall, radius, dh) {
      const o = this.out;
      o.n = 0;
      if (!(rate > 0)) return o;
      if (this.left < 0) this.left = (this.rng.exp() * this.sr) / rate;
      this.left -= 1;
      while (this.left <= 0 && o.n < o.cap) {
        this.left += (this.rng.exp() * this.sr) / rate;
        const D = Math.max(0.5, Dmm * (1 + 0.12 * this.rng.gauss())) * 1e-3;
        const v = Math.min(rainVt(D * 1e3), Math.sqrt(2 * G * Math.max(0.01, fall)));
        const r = radius * Math.sqrt(this.rng.next());
        const a = this.rng.next() * TAU;
        o.push(RHO_W * (Math.PI / 6) * D * D * D, v, D, r * Math.sin(a), -r * Math.cos(a), dh, 0, 1, 0, 1, 3);
      }
      return o;
    }
  }

  /**
   * Impacts from outside: the particle system (collisions), the game (footsteps, debris). The host sends them
   * in batches per frame; each batch is spread over the next frame interval (collisions happen during the
   * frame, not at its start) with its own order kept.
   * Packed event: [x, y, z, speed, mass, size, liquid, restitution] relative to the listener (y up).
   */
  class External {
    constructor(sr) {
      this.sr = sr;
      this.out = new Impacts(16);
      this.q = new Float64Array(8 * 8192);
      this.t = new Float64Array(8192);
      this.head = 0;
      this.tail = 0;
      this.now = 0;
    }
    /** data: Float32Array/Array of packed events; span — seconds to spread them over. */
    push(data, span = 1 / 60) {
      const n = Math.floor(data.length / 8);
      const cap = this.t.length;
      for (let k = 0; k < n; k++) {
        if (this.tail - this.head >= cap) this.head++; // drop the oldest
        const j = this.tail % cap;
        for (let f = 0; f < 8; f++) this.q[j * 8 + f] = data[k * 8 + f];
        this.t[j] = this.now + Math.floor(((k + Math.random()) / Math.max(1, n)) * span * this.sr);
        this.tail++;
      }
    }
    tick() {
      const o = this.out;
      o.n = 0;
      const cap = this.t.length;
      while (this.head < this.tail && o.n < o.cap) {
        const j = this.head % cap;
        if (this.t[j] > this.now) break;
        const q = this.q;
        const b = j * 8;
        o.push(q[b + 4], Math.abs(q[b + 3]), q[b + 5], q[b], q[b + 2], q[b + 1], q[b + 7], q[b + 6], 0, 1, 4);
        this.head++;
      }
      this.now++;
      return o;
    }
  }

  /* ------------------------------------------------------------------ surfaces */
  /**
   * Acoustic materials. kind: rigid (massive: only the contact sound), soft (compliant ground: longer contact,
   * absorbing), plate (thin structure: plate radiation and resonant modes), water.
   *  * tauS — compliance time of the surface added to the contact time (s; assumption by the softness);
   *  * eta — part of the kinetic energy of the hit radiated as contact noise (assumption, set so that 10 mm/h of
   *    rain on asphalt gives ≈ 55 dB at 1.7 m, see README);
   *  * lp — porous surface: low-pass of the contact sound (Hz; grass, snow; 0 = none);
   *  * grains — extra knocks (gravel, dry litter): number, energy share;
   *  * plate: E (Pa), rho (kg/m³), nu, h (m), lx / ly (m), etaI — internal loss factor; baffled — a large plate
   *    (roof, window) or a small free one (leaf); couple — share of the SEA energy of the modes that a hit really
   *    gives a light, compliant structure (calibration: leaves and litter 0.005, tent 0.01, README).
   * Plate constants: Cremer, Heckl & Petersson, «Structure-Borne Sound» (tables of E, ρ, η).
   */
  const MATERIALS = {
    asphalt: { kind: 'rigid', tauS: 0, eta: 2.40e-06, lp: 0 },
    stone: { kind: 'rigid', tauS: 0, eta: 2.60e-06, lp: 0 },
    concrete: { kind: 'rigid', tauS: 0, eta: 2.40e-06, lp: 0 },
    soil: { kind: 'soft', tauS: 4e-4, eta: 1.20e-06, lp: 6000 },
    mud: { kind: 'soft', tauS: 8e-4, eta: 1.00e-06, lp: 4000, splash: 0.6 },
    grass: { kind: 'soft', tauS: 6e-4, eta: 1.50e-06, lp: 4500, grains: [3, 0.25], grainTau: 1.5e-4 },
    sand: { kind: 'soft', tauS: 1e-3, eta: 8.00e-07, lp: 3000 },
    gravel: { kind: 'rigid', tauS: 0, eta: 2.20e-06, lp: 0, grains: [2, 0.35], grainTau: 6e-5 },
    litter: { kind: 'plate', baffled: false, tauS: 2e-4, eta: 1.00e-06, lp: 0, grains: [4, 0.4], grainTau: 8e-5, E: 8e8, rho: 500, nu: 0.3, h: 2e-4, lx: 0.06, ly: 0.04, etaI: 0.12, couple: 0.005 },
    snow: { kind: 'soft', tauS: 5e-3, eta: 2.00e-07, lp: 700 },
    ice: { kind: 'rigid', tauS: 0, eta: 3.00e-06, lp: 0 },
    leaves: { kind: 'plate', baffled: false, tauS: 1e-4, eta: 1.00e-06, lp: 0, E: 3e7, rho: 800, nu: 0.3, h: 2.5e-4, lx: 0.08, ly: 0.05, etaI: 0.3, couple: 0.005 },
    metal: { kind: 'plate', baffled: true, tauS: 0, eta: 1.00e-06, lp: 0, E: 2.05e11, rho: 7850, nu: 0.29, h: 5e-4, lx: 1.0, ly: 2.0, etaI: 0.004 },
    car: { kind: 'plate', baffled: true, tauS: 0, eta: 1.00e-06, lp: 0, E: 2.05e11, rho: 7850, nu: 0.29, h: 8e-4, lx: 1.2, ly: 1.6, etaI: 0.01 },
    wood: { kind: 'plate', baffled: true, tauS: 5e-5, eta: 1.50e-06, lp: 0, E: 1.1e10, rho: 550, nu: 0.3, h: 0.02, lx: 0.15, ly: 2.0, etaI: 0.015 },
    glass: { kind: 'plate', baffled: true, tauS: 0, eta: 1.00e-06, lp: 0, E: 6.9e10, rho: 2500, nu: 0.23, h: 0.004, lx: 0.8, ly: 1.2, etaI: 0.002 },
    tent: { kind: 'plate', baffled: true, tauS: 2e-4, eta: 1.00e-06, lp: 0, E: 2e9, rho: 1100, nu: 0.35, h: 2e-4, lx: 1.5, ly: 2.0, etaI: 0.06, couple: 0.01 },
    water: { kind: 'water', tauS: 0, eta: 6.00e-07, lp: 0 },
  };

  /**
   * Bubble of a drop on water (the "plink" of rain on a puddle or a lake).
   *  * Entrainment (Pumphrey & Crum 1990; Prosperetti & Oguz 1993): drops of 0.8–1.1 mm at terminal speed entrain a
   *    bubble every time (regular entrainment) of radius ≈ 0.22 mm — the 14–16 kHz peak of rain noise; drops above
   *    ~2.2 mm entrain larger bubbles irregularly (Medwin et al. 1992), here with probability 0.5, radius log-uniform
   *    0.4–2 mm.
   *  * Frequency — Minnaert: f₀ = √(3γP₀/ρ) / (2πa) ≈ 3.26 / a (γ 1.4, P₀ — the air pressure).
   *  * Damping and the rising pitch (bubble going up to the surface) — van den Doel 2005 («Physically-based models
   *    for liquid sounds», ACM TAP): d = 0.13/a + 0.0072·a^−3/2 s⁻¹, f(t) = f₀·(1 + ξ·d·t), ξ = 0.1.
   *  * Amplitude: monopole of an oscillating bubble, p = ρ_w·a³·ω₀²·ε / r in water; ε (initial relative excursion)
   *    and the transfer into air across the surface (`kappa`) are assumptions (in-air level set by ear and against
   *    the overall level of rain on water, README).
   */
  const BUBBLE = { eps: 0.03, kappa: 1.5e-3, xi: 0.1 };

  /**
   * Radiation efficiency of a bending mode at f (rough): below coincidence √(f/f_c) for a large baffled plate (upper
   * bound of the Maidanik curve without the edge and corner terms), 1 above. A plate smaller than the wavelength
   * without a baffle (a leaf) is a dipole: × (ka)²/(1 + (ka)²) on top of the baffled piston's (ka)²/2, a — half
   * of the smaller side (assumption of form).
   */
  function radiationEfficiency(f, fc, mat, c) {
    let s = f < fc ? Math.sqrt(f / fc) : 1;
    if (!mat.baffled) {
      const ka = ((TAU * f) / c) * 0.5 * Math.min(mat.lx, mat.ly);
      const k2 = ka * ka;
      s = Math.min(s, Math.min(1, k2 / 2) * (k2 / (1 + k2)));
    }
    return s;
  }

  /**
   * A surface hit by impacts, with its state: wetness (water film), water (share of the area under puddles),
   * ice (share frozen), snow depth (m). Every event goes to one model by the shares — water, snow, ice or the
   * base material (a puddle that is frozen is ice) — and is written ahead into a stereo ring at its delay
   * d / c, with 1/d spreading and the air low-pass of its path.
   *
   * Parts of one hit (each optional by the material):
   *  * contact noise — the drop or stone stopping on the surface. Energy η·½mv² (η of the material), radiated
   *    into the half-space above the ground (sphere for surfaces above the ear); waveform — derivative of a
   *    Gaussian with the contact time τ = D/v (liquid: the drop spreads in about D/v) or the Hertz contact time
   *    (solid: τ = 2.87·(m² / (R·E*²·v))^1/5, Johnson «Contact Mechanics»), plus the compliance of the surface;
   *  * plate radiation (thin structures) — a point force F(t) on an infinite plate below coincidence radiates
   *    W = ρ₀F² / (2π·c·m″²) (Cremer & Heckl; Heckl 1959): p(t) = ρ₀·F(t) / (2π·d·m″), F — half-sine with the
   *    impulse J = m·v·(1 + e). A plate smaller than the wavelength radiates less (its edges short-circuit the
   *    air): high-pass at c / (2π·a), a — half the size (assumption of form);
   *  * resonant modes (SEA): the energy the force puts into the plate, E = Re(Y)·∫F²dt, Y = 1/(8√(D·m″)) (point
   *    mobility of an infinite plate), split over modes by the force spectrum; a mode radiates the share
   *    η_rad / (η_rad + η_int), η_rad = ρ₀cσ / (ωm″), σ = √(f/f_c) below coincidence (rough); it rings with
   *    d = π·f·(η_rad + η_int). Modes: f_mn = (π/2)·√(D/m″)·((m/lx)² + (n/ly)²) (simply supported), a random set
   *    of 20 per sheet over the audible band (the modal density of a plate is uniform in f);
   *  * splash of the water film (wet surface) and secondary knocks (gravel, litter, grass blades): noise burst /
   *    small clicks, shares of the contact energy (assumptions);
   *  * water: the bubble above.
   */
  class Surface {
    constructor(sr, rng, air, viz) {
      this.sr = sr;
      this.rng = rng;
      this.air = air;
      this.viz = viz;
      this.ring = new Ring(1 << 17);
      this.tmp = new Float32Array(8192);
      this.dirty = this.tmp.length;
      this.pan = new Float64Array(2);
      this.mat = MATERIALS.asphalt;
      this.key = '';
      this.L = 0;
      this.R = 0;
      this.gain = 1;
      // modal banks: B sheets × M modes
      this.B = 4;
      this.M = 20;
      const n = this.B * this.M;
      this.mf = new Float64Array(n);
      this.a1 = new Float64Array(n);
      this.a2 = new Float64Array(n);
      this.y1 = new Float64Array(n);
      this.y2 = new Float64Array(n);
      this.sw = new Float64Array(n);
      this.s2w = new Float64Array(n);
      this.rr = new Float64Array(n);
      this.dk = new Float64Array(n);
      this.share = new Float64Array(n); // radiated share η_rad / η_tot
      this.eIn = new Float64Array(this.M);
      this.dfRep = 1;
      this.modal = false;
      this.wet = 0;
      this.water = 0;
      this.ice = 0;
      this.snow = 0;
      this.hp = new Float64Array(2);
      this.energy = 0; // ∫p²dt written in the last block (meters)
    }
    /** Material and state. */
    set(name, wet, water, ice, snow, gainDb) {
      this.wet = clamp(wet, 0, 1);
      this.water = clamp(water, 0, 1);
      this.ice = clamp(ice, 0, 1);
      this.snow = Math.max(0, snow);
      this.gain = Math.pow(10, gainDb / 20);
      const key = `${name}|${Math.round(this.wet * 50)}`;
      if (key === this.key) return;
      this.key = key;
      const mat = MATERIALS[name] || MATERIALS.asphalt;
      this.mat = mat;
      this.modal = mat.kind === 'plate';
      if (this.modal) this._modes(mat);
    }
    _modes(mat) {
      const sr = this.sr;
      const c = this.air.c;
      const rho0 = this.air.rho;
      const Db = (mat.E * mat.h ** 3) / (12 * (1 - mat.nu * mat.nu));
      const ms = mat.rho * mat.h;
      this.Db = Db;
      this.ms = ms;
      this.fc = ((c * c) / TAU) * Math.sqrt(ms / Db);
      const fLo = 60;
      const fHi = Math.min(16000, sr * 0.45);
      const k0 = (Math.PI / 2) * Math.sqrt(Db / ms);
      // water film damping (assumption): +0.03 loss factor on a fully wet plate
      const etaI = mat.etaI + 0.03 * this.wet;
      for (let b = 0; b < this.B; b++) {
        const sx = mat.lx * (1 + 0.06 * this.rng.gauss());
        const sy = mat.ly * (1 + 0.06 * this.rng.gauss());
        const list = [];
        const mMax = Math.min(400, Math.ceil(sx * Math.sqrt(fHi / k0)));
        const nMax = Math.min(400, Math.ceil(sy * Math.sqrt(fHi / k0)));
        for (let m = 1; m <= mMax; m++)
          for (let q = 1; q <= nMax; q++) {
            const f = k0 * ((m / sx) ** 2 + (q / sy) ** 2);
            if (f >= fLo && f <= fHi) list.push(f);
          }
        list.sort((x, y) => x - y);
        // a random subset of M modes spread over the band (stratified, so that every part of the band has modes)
        for (let k = 0; k < this.M; k++) {
          const i = b * this.M + k;
          let f;
          if (list.length >= this.M) {
            const lo = Math.floor((k * list.length) / this.M);
            const hi = Math.max(lo + 1, Math.floor(((k + 1) * list.length) / this.M));
            f = list[lo + Math.floor(this.rng.next() * (hi - lo))];
          } else f = list.length ? list[k % list.length] * (1 + 0.01 * k) : 0;
          if (!(f > 0)) f = 0;
          const sigma = radiationEfficiency(f, this.fc, mat, c);
          const etaR = (rho0 * c * sigma) / (TAU * Math.max(f, 1) * ms);
          const etaT = etaI + etaR;
          const d = Math.PI * f * etaT;
          const r = Math.exp(-d / sr);
          const w = (TAU * f) / sr;
          this.mf[i] = f;
          this.dk[i] = d;
          this.rr[i] = r;
          this.a1[i] = 2 * r * Math.cos(w);
          this.a2[i] = r * r;
          this.sw[i] = Math.sin(w) / r;
          this.s2w[i] = Math.sin(2 * w) / (r * r);
          this.share[i] = etaR / etaT;
          this.y1[i] = this.y2[i] = 0;
        }
      }
      // every mode of the subset stands for an equal part of the band
      this.dfRep = (fHi - fLo) / this.M;
    }
    /** Writes tmp[0..len) scaled so that ∫p²dt = e2 (Pa²·s), through the air of distance d, at a delay. */
    _commit(len, e2, d, az, delay, abs = false) {
      const tmp = this.tmp;
      if (len > this.dirty) this.dirty = len;
      const dt = 1 / this.sr;
      let s = 1;
      if (!abs) {
        let e = 0;
        for (let j = 0; j < len; j++) e += tmp[j] * tmp[j];
        e *= dt;
        if (!(e > 0) || !(e2 > 0)) return;
        s = Math.sqrt(e2 / e);
      }
      s *= this.gain;
      const pan = panGains(az, this.pan);
      const gl = pan[0] * s;
      const gr = pan[1] * s;
      const k = this.air.coef(d);
      const tail = k >= 1 ? 0 : Math.min(4000, Math.ceil(5 / k));
      const ring = this.ring;
      const n = Math.min(len + tail, ring.size - delay - 1);
      let y = 0;
      for (let j = 0; j < n; j++) {
        const x = j < len ? tmp[j] : 0;
        y += k * (x - y);
        ring.add(delay + j, y * gl, y * gr);
      }
      this.energy += e2 * this.gain * this.gain;
    }
    /** Derivative of a Gaussian of width σ into tmp, starting at sample o; returns the end. */
    _dgauss(o, sigma) {
      const sr = this.sr;
      const half = Math.max(2, Math.ceil(3.5 * sigma * sr));
      const n = Math.min(this.tmp.length - o, 2 * half + 1);
      for (let j = 0; j < n; j++) {
        const t = (j - half) / sr / sigma;
        this.tmp[o + j] += -t * Math.exp(-0.5 * t * t);
      }
      return o + n;
    }
    tick(ev) {
      for (let i = 0; i < ev.n; i++) this._hit(ev, i);
      if (this.modal) this._ring();
      else {
        this.ring.take();
        this.L = this.ring.l;
        this.R = this.ring.r;
      }
    }
    _ring() {
      this.ring.take();
      let s = 0;
      const n = this.B * this.M;
      const a1 = this.a1;
      const a2 = this.a2;
      const y1 = this.y1;
      const y2 = this.y2;
      for (let i = 0; i < n; i++) {
        const y = a1[i] * y1[i] - a2[i] * y2[i];
        y2[i] = y1[i];
        y1[i] = y;
        s += y;
      }
      this.L = this.ring.l + s * this.gain;
      this.R = this.ring.r + s * this.gain;
    }
    _hit(ev, i) {
      const rng = this.rng;
      const air = this.air;
      const m = ev.m[i];
      const v = ev.v[i];
      const D = Math.max(ev.D[i], 1e-5);
      const x = ev.x[i];
      const z = ev.z[i];
      const dh = ev.dh[i];
      const w = ev.w[i];
      if (!(m > 0) || !(v > 0) || !(w > 0)) return;
      const d = Math.max(0.3, Math.sqrt(x * x + z * z + dh * dh));
      const az = Math.atan2(x, -z);
      const delay = Math.min(this.ring.size - 9000, Math.round((d / air.c) * this.sr));
      const solid = ev.liq[i] < 0.5;
      // which part of the surface: water, snow, ice or the material
      let mat = this.mat;
      let u = rng.next();
      const snowCover = smooth(0, 0.03, this.snow);
      let onWater = false;
      if (u < this.water) {
        if (rng.next() < this.ice) mat = MATERIALS.ice;
        else {
          mat = MATERIALS.water;
          onWater = true;
        }
      } else {
        u = rng.next();
        if (u < snowCover) mat = MATERIALS.snow;
        else if (rng.next() < this.ice) mat = MATERIALS.ice;
      }
      // half-space above the ground, a full sphere for surfaces above the ear (canopy, roof over the listener)
      const omega = dh > 0.5 ? 4 * Math.PI : TAU;
      const e = ev.e[i];
      const J = m * v * (1 + e);
      const ke = 0.5 * m * v * v * w * w;
      // contact time: liquid — D/v; solid — Hertz (E* ≈ 5 GPa: ice on a hard surface; assumption) — plus the surface
      let tau = ev.tau[i];
      if (!(tau > 0)) {
        if (solid) {
          const Es = 5e9;
          tau = 2.87 * Math.pow((m * m) / ((D / 2) * Es * Es * v), 0.2);
        } else tau = D / v;
      }
      tau += mat.tauS * (solid ? 0.5 : 1);
      if (mat === MATERIALS.snow) tau += 2e-3;
      const tmp = this.tmp;
      const sr = this.sr;
      // ---- contact noise
      tmp.fill(0, 0, this.dirty);
      this.dirty = 0;
      let len = this._dgauss(0, Math.max(tau / 2, 0.6 / sr));
      // secondary knocks
      const gr = mat.grains;
      let gShare = 0;
      if (gr) {
        const nk = Math.max(1, Math.round(gr[0] * (0.5 + rng.next())));
        for (let k = 0; k < nk; k++) {
          const o = Math.min(tmp.length - 64, Math.floor(rng.range(0.2e-3, 4e-3) * sr));
          const a = rng.range(0.2, 1) * (rng.next() < 0.5 ? -1 : 1);
          const half = Math.max(2, Math.ceil(3.5 * mat.grainTau * sr));
          for (let j = 0; j <= 2 * half && o + j < tmp.length; j++) {
            const t = (j - half) / sr / mat.grainTau;
            tmp[o + j] += a * -t * Math.exp(-0.5 * t * t) * 0.6;
          }
          len = Math.max(len, Math.min(tmp.length, o + 2 * half + 1));
        }
        gShare = gr[1];
      }
      // porous surface: low-pass of the contact sound (two poles)
      if (mat.lp > 0) {
        const k = 1 - Math.exp((-TAU * mat.lp) / sr);
        let y1 = 0;
        let y2 = 0;
        const n = Math.min(tmp.length, len + Math.ceil(3 / k));
        for (let j = 0; j < n; j++) {
          y1 += k * (tmp[j] - y1);
          y2 += k * (y1 - y2);
          tmp[j] = y2;
        }
        len = n;
      }
      const eC = mat.eta * ke * (1 + gShare);
      this._commit(len, (eC * air.rho * air.c) / (omega * d * d), d, az, delay);
      let total = (eC * air.rho * air.c) / (omega * d * d);
      // ---- splash of the water film (wet surface) / of the puddle
      const film = onWater ? 1 : (mat.splash || 0) + this.wet * 0.8;
      if (film > 0.01 && !solid) {
        const ts = 1.2e-3 * Math.max(0.3, (D * 1e3) / 2);
        const n = Math.min(tmp.length, Math.ceil(5 * ts * sr));
        let prev = 0;
        for (let j = 0; j < n; j++) {
          const wv = rng.white();
          tmp[j] = (wv - prev) * Math.exp(-j / (ts * sr)); // first difference: no low end
          prev = wv;
        }
        const eS = 0.35 * film * mat.eta * ke;
        this._commit(n, (eS * air.rho * air.c) / (omega * d * d), d, az, delay);
        total += (eS * air.rho * air.c) / (omega * d * d);
      }
      // ---- bubble
      if (onWater && !solid) total += this._bubble(D * 1e3, w, d, az, delay);
      // ---- thin plate: radiation of the force and the resonant modes
      if (mat.kind === 'plate' && mat === this.mat) total += this._plate(J, m, v, tau, w, d, az, delay);
      if (this.viz) this.viz.add(x, z, 10 * Math.log10(Math.max(total, 1e-30) / (P_REF * P_REF * 0.01)), ev.kind[i]);
    }
    _bubble(Dmm, w, d, az, delay) {
      const rng = this.rng;
      let a = 0;
      const reg = Math.exp(-0.5 * ((Dmm - 0.95) / 0.1) ** 2);
      if (rng.next() < reg) a = 0.22e-3 * (1 + 0.08 * rng.gauss());
      else if (Dmm > 2.2 && rng.next() < 0.5 * smooth(2.2, 2.8, Dmm)) a = 0.4e-3 * Math.pow(5, rng.next());
      if (!(a > 0)) return 0;
      const sr = this.sr;
      const P0 = this.air.kPa * 1000;
      const f0 = Math.sqrt((3 * 1.4 * P0) / RHO_W) / (TAU * a);
      if (f0 > sr * 0.45) return 0;
      const dmp = 0.13 / a + 0.0072 * Math.pow(a, -1.5);
      const amp = (BUBBLE.kappa * RHO_W * a * a * a * (TAU * f0) ** 2 * BUBBLE.eps * (0.7 + 0.6 * rng.next()) * w) / d;
      const n = Math.min(this.tmp.length, Math.ceil((6.9 / dmp) * sr));
      let ph = 0;
      let e = 0;
      for (let j = 0; j < n; j++) {
        const t = j / sr;
        const f = f0 * (1 + BUBBLE.xi * dmp * t);
        ph += (TAU * f) / sr;
        const s = amp * Math.exp(-dmp * t) * Math.sin(ph);
        this.tmp[j] = s;
        e += s * s;
      }
      this._commit(n, 0, d, az, delay, true);
      return e / sr;
    }
    _plate(J, m, v, tau, w, d, az, delay) {
      const mat = this.mat;
      const air = this.air;
      const sr = this.sr;
      const tmp = this.tmp;
      const ms = this.ms;
      // force radiation: p = ρ₀F / (2π·d·m″), F half-sine of impulse J and duration τ
      const n = Math.max(2, Math.round(tau * sr));
      const F0 = (J * Math.PI) / (2 * tau);
      const len = Math.min(tmp.length, n + 8);
      for (let j = 0; j < len; j++) tmp[j] = j < n ? F0 * Math.sin((Math.PI * (j + 0.5)) / n) : 0;
      // small plate: its edges short-circuit the air below c / (2π·a)
      const aHalf = 0.5 * Math.min(mat.lx, mat.ly);
      const fEdge = air.c / (TAU * aHalf);
      const kE = Math.exp((-TAU * fEdge) / sr);
      let xp = 0;
      let yp = 0;
      let e = 0;
      const k = (air.rho * w) / (TAU * d * ms);
      for (let j = 0; j < len; j++) {
        const xv = tmp[j] * k;
        yp = kE * (yp + xv - xp);
        xp = xv;
        tmp[j] = yp;
        e += yp * yp;
      }
      this._commit(len, 0, d, az, delay, true);
      let total = e / sr;
      // resonant modes (SEA). The force of a rigid stop over-states the energy into a very compliant plate (a leaf
      // gives way): the injected energy is limited by the impedance match of the body (m/τ) and the plate's point
      // impedance Z = 8√(D·m″) — a share 4r/(1 + r)² of the kinetic energy, r = Z·τ/m (assumption of form).
      const Z = 8 * Math.sqrt(this.Db * ms);
      const Y = 1 / Z;
      const r = (Z * tau) / Math.max(m, 1e-12);
      const eCap = 0.5 * m * v * v * w * w * ((4 * r) / ((1 + r) * (1 + r)));
      const b = Math.floor(this.rng.next() * this.B);
      let eSum = 0;
      const eIn = this.eIn;
      for (let q = 0; q < this.M; q++) {
        const i = b * this.M + q;
        const f = this.mf[i];
        if (!(f > 0)) {
          eIn[q] = 0;
          continue;
        }
        const x = Math.PI * f * tau;
        const den = 1 - 4 * f * f * tau * tau;
        const spec = Math.abs(den) < 1e-6 ? Math.PI / 4 : Math.cos(x) / den; // |F̂(f)| / J of a half-sine
        eIn[q] = Y * 2 * (J * spec) ** 2 * this.dfRep * w * w;
        eSum += eIn[q];
      }
      const lim = (eSum > eCap ? eCap / eSum : 1) * (mat.couple ?? 1);
      for (let q = 0; q < this.M; q++) {
        const i = b * this.M + q;
        if (!(eIn[q] > 0)) continue;
        const eRad = eIn[q] * lim * this.share[i];
        const A = Math.sqrt((4 * this.dk[i] * eRad * air.rho * air.c) / (TAU * d * d)) * this.rng.gauss();
        this.y1[i] -= A * this.sw[i];
        this.y2[i] -= A * this.s2w[i];
        total += (eRad * air.rho * air.c) / (TAU * d * d);
      }
      return total;
    }
  }

  /* ------------------------------------------------------------------ bubbles of running water */
  /**
   * Bubbles of a brook, a waterfall, surf (van den Doel 2005, the same bubble as above): `rate` bubbles per
   * second, radii with the power law p(a) ∝ a^−γ between aMin and aMax (bubble populations in breaking water,
   * Deane & Stokes 2002: γ ≈ 3/2 for small bubbles; the exponent is an input), ε per bubble log-uniform around
   * `eps`, at a distance spread over ±50 %.
   */
  class Bubbles {
    constructor(sr, rng, air) {
      this.sr = sr;
      this.rng = rng;
      this.air = air;
      this.ring = new Ring(1 << 15);
      this.left = -1;
      this.L = 0;
      this.R = 0;
      this.pan = new Float64Array(2);
    }
    tick(rate, aMin, aMax, gamma, eps, dist, width) {
      if (rate > 0) {
        if (this.left < 0) this.left = (this.rng.exp() * this.sr) / rate;
        this.left -= 1;
        let guard = 0;
        while (this.left <= 0 && guard++ < 8) {
          this.left += (this.rng.exp() * this.sr) / rate;
          this._one(aMin * 1e-3, aMax * 1e-3, gamma, eps, dist, width);
        }
      }
      this.ring.take();
      this.L = this.ring.l;
      this.R = this.ring.r;
    }
    _one(a0, a1, g, eps, dist, width) {
      const rng = this.rng;
      a0 = Math.max(2e-5, Math.min(a0, a1));
      a1 = Math.max(a0 * 1.0001, a1);
      // inverse CDF of a^−γ
      const u = rng.next();
      let a;
      if (Math.abs(g - 1) < 1e-3) a = a0 * Math.pow(a1 / a0, u);
      else {
        const p = 1 - g;
        a = Math.pow(Math.pow(a0, p) + u * (Math.pow(a1, p) - Math.pow(a0, p)), 1 / p);
      }
      const sr = this.sr;
      const P0 = this.air.kPa * 1000;
      const f0 = Math.sqrt((3 * 1.4 * P0) / RHO_W) / (TAU * a);
      if (f0 > sr * 0.45) return;
      const dmp = 0.13 / a + 0.0072 * Math.pow(a, -1.5);
      const d = Math.max(0.3, dist * (1 + 0.5 * (rng.next() * 2 - 1)));
      const e = eps * Math.exp(0.7 * rng.gauss());
      const amp = (BUBBLE.kappa * RHO_W * a * a * a * (TAU * f0) ** 2 * e) / d;
      const n = Math.min(this.ring.size - 16, Math.ceil((6.9 / dmp) * sr));
      const k = this.air.coef(d);
      const pan = panGains(width * (rng.next() * 2 - 1) * (Math.PI / 2), this.pan);
      let ph = 0;
      let y = 0;
      for (let j = 0; j < n; j++) {
        const t = j / sr;
        ph += (TAU * f0 * (1 + BUBBLE.xi * dmp * t)) / sr;
        y += k * (amp * Math.exp(-dmp * t) * Math.sin(ph) - y);
        this.ring.add(j, y * pan[0], y * pan[1]);
      }
    }
  }

  /* ------------------------------------------------------------------ wind */
  /**
   * Wind at the listener: mean speed at height z from the 10 m wind by the log profile U(z) = U₁₀·ln(z/z₀)/ln(10/z₀)
   * (z₀ — roughness: 0.03 m grass, 0.5–1 m forest), turbulence as an Ornstein–Uhlenbeck process (exponential
   * autocorrelation — the first-order fit of the Kaimal spectrum) with σ = I·U and time scale T = L/U.
   * Intensity I: from the gust when the weather gives one — gust factor G = 1 + g·I with peak factor g = 3.5
   * (Wieringa 1973) — otherwise the standard estimate I = 1 / ln(z/z₀).
   */
  class Gusts {
    constructor(sr, rng) {
      this.sr = sr;
      this.rng = rng;
      this.u = 0;
      this.cnt = 0;
      this.a = 0;
      this.b = 0;
      this.U = 0;
      this.I = 0;
      this.mean = 0;
    }
    tick(u10, gust, z, z0, L) {
      const step = 32;
      if (this.cnt <= 0) {
        this.cnt = step;
        z0 = clamp(z0, 1e-4, 2);
        z = Math.max(z, z0 * 1.5);
        const mean = Math.max(0, u10) * (Math.log(z / z0) / Math.log(10 / z0));
        let I = 1 / Math.log(z / z0);
        if (gust > u10 && u10 > 0.1) I = (gust / u10 - 1) / 3.5;
        I = clamp(I, 0, 0.8);
        const T = Math.max(0.5, L) / Math.max(mean, 0.5);
        const dt = step / this.sr;
        const s = I * mean;
        this.u += (-this.u / T) * dt + s * Math.sqrt((2 * dt) / T) * this.rng.gauss();
        this.a = this.b;
        this.b = Math.max(0, mean + this.u);
        this.mean = mean;
        this.I = I;
      }
      this.cnt--;
      this.U = this.b + (this.a - this.b) * (this.cnt / step);
      return this.U;
    }
  }

  /**
   * Aeolian tones of twigs, branches and wires: a cylinder of diameter d sheds vortices at f = St·U/d (St ≈ 0.2 for
   * 300 < Re < 2·10⁵, Re = U·d/ν; no shedding below Re ≈ 47). The fluctuating lift is a dipole (Curle 1955):
   * p = cos θ/(4πcr)·dF/dt; with F = ½ρU²·C_L′·d·l_c on one correlation length l_c ≈ 5d (C_L′ ≈ 0.4 — rms lift
   * coefficient; Phillips 1956, Etkin et al. 1957) p_rms = St·ρ·U³·C_L′·l_c / (4·c·r)·cosθ_rms; segments and
   * elements are incoherent: × √(l / l_c) × √N. Elements lie between rMin and rMax around the listener: 1/r²
   * averaged over the ring. The tone of an element is a narrow band (Q ≈ 10): the local wind wanders around the
   * mean (own Ornstein–Uhlenbeck, 15 %, 0.4 s; assumption).
   */
  class Aeolian {
    constructor(sr, rng, air) {
      this.sr = sr;
      this.rng = rng;
      this.air = air;
      this.K = 12;
      this.bq = [];
      this.loc = new Float64Array(this.K);
      this.pl = new Float64Array(this.K);
      this.pr = new Float64Array(this.K);
      this.g = new Float64Array(this.K);
      this.cnt = 0;
      this.lp = new OnePole();
      this.lp2 = new OnePole();
      this.L = 0;
      this.R = 0;
      const pan = new Float64Array(2);
      for (let k = 0; k < this.K; k++) {
        this.bq.push(new Biquad());
        panGains((rng.next() * 2 - 1) * 1.3, pan);
        this.pl[k] = pan[0];
        this.pr[k] = pan[1];
      }
    }
    tick(U, N, dMin, dMax, len, rMin, rMax, St, CL) {
      const sr = this.sr;
      const K = this.K;
      if (this.cnt <= 0) {
        this.cnt = 64;
        const c = this.air.c;
        const rho = this.air.rho;
        rMin = Math.max(0.5, rMin);
        rMax = Math.max(rMin * 1.01, rMax);
        const inv2 = (2 * Math.log(rMax / rMin)) / (rMax * rMax - rMin * rMin);
        const rEff = 1 / Math.sqrt(inv2);
        this.lp.set(sr, this.air.cutoff(rEff));
        this.lp2.set(sr, this.air.cutoff(rEff));
        const dt = 64 / sr;
        dMin = Math.max(1e-4, dMin * 1e-3);
        dMax = Math.max(dMin, dMax * 1e-3);
        for (let k = 0; k < K; k++) {
          this.loc[k] += (-this.loc[k] / 0.4) * dt + 0.15 * Math.sqrt((2 * dt) / 0.4) * this.rng.gauss();
          const d = dMin * Math.pow(dMax / dMin, (k + 0.5) / K);
          const u = Math.max(0, U * (1 + this.loc[k]));
          const Re = (u * d) / NU_AIR;
          const f = (St * u) / d;
          const lc = 5 * d;
          const nSeg = Math.max(1, len / lc);
          const p = ((St * rho * u * u * u * CL * lc) / (4 * c)) * (1 / Math.sqrt(3)) * Math.sqrt(nSeg * Math.max(0, N) / K) * Math.sqrt(inv2);
          const q = 10;
          const ok = f > 20 && f < sr * 0.45 ? smooth(40, 120, Re) : 0;
          this.bq[k].set('bandpass', sr, clamp(f, 20, sr * 0.45), q);
          // white noise (variance 1) through a 0 dB-peak band-pass: variance ≈ (π/2)·(f/Q) / (sr/2)
          const nv = (Math.PI / 2) * (f / q) / (sr / 2);
          this.g[k] = ok * p / Math.sqrt(Math.max(nv, 1e-9));
        }
      }
      this.cnt--;
      let l = 0;
      let r = 0;
      for (let k = 0; k < K; k++) {
        if (this.g[k] <= 0) continue;
        const y = this.bq[k].tick(this.rng.white() * 1.7320508) * this.g[k];
        l += y * this.pl[k];
        r += y * this.pr[k];
      }
      this.L = this.lp.tick(l);
      this.R = this.lp2.tick(r);
    }
  }

  /**
   * Leaves knocking together in the wind — impacts for a Surface (leaves). A leaf flutters at f = St_l·U/chord
   * (St_l ≈ 0.05; assumption), each flutter knocks a neighbour with probability p (0.3); flutter starts above
   * U₀. Knock speed ≈ 0.12·U, effective mass ≈ 0.2 of the leaf, soft contact 0.6 ms (assumptions).
   */
  class Foliage {
    constructor(sr, rng) {
      this.sr = sr;
      this.rng = rng;
      this.out = new Impacts(8);
      this.left = -1;
      this.rate = 0;
    }
    tick(U, N, radius, dh, U0, leafG, chord) {
      const o = this.out;
      o.n = 0;
      const ch = Math.max(0.01, chord);
      const rate = Math.max(0, N) * ((0.05 * Math.max(0, U - U0)) / ch) * 0.3;
      this.rate = rate;
      if (!(rate > 0)) {
        this.left = -1;
        return o;
      }
      if (this.left < 0) this.left = (this.rng.exp() * this.sr) / rate;
      this.left -= 1;
      while (this.left <= 0 && o.n < o.cap) {
        this.left += (this.rng.exp() * this.sr) / rate;
        const r = Math.max(0.5, radius * Math.sqrt(this.rng.next()));
        const a = this.rng.next() * TAU;
        const v = 0.12 * U * (0.5 + this.rng.next());
        o.push(leafG * 1e-3 * 0.2, v, ch * 0.3, r * Math.sin(a), -r * Math.cos(a), dh + this.rng.range(-1, 1), 0.3, 0, 6e-4, 1, 5);
      }
      return o;
    }
  }

  /**
   * Wind noise at the ear: turbulent pressure on the head (pseudo-sound, not radiated): p′ ≈ C·ρ·U·u′ = C·ρ·I·U²,
   * eddies larger than the head (U / (π·0.18 m)) and the −5/3 slope above (Kolmogorov). C = 0.02 (assumption:
   * between a bare microphone and an ear with a pinna); shelter 0…1 (hood, wall, cabin).
   */
  class EarWind {
    constructor(sr, rng) {
      this.sr = sr;
      this.rng = rng;
      this.a = new Biquad();
      this.b = new Biquad();
      this.s1 = new OnePole();
      this.s2 = new OnePole();
      this.n1 = new Noise(rng);
      this.n2 = new Noise(rng);
      this.L = 0;
      this.R = 0;
      this.g = 0;
      this.cnt = 0;
    }
    tick(U, I, C, shelter, rho) {
      if (this.cnt <= 0) {
        this.cnt = 64;
        const fc = clamp(U / (Math.PI * 0.18), 5, 400);
        this.a.set('lowpass', this.sr, fc, 0.6);
        this.b.set('lowpass', this.sr, fc, 0.6);
        this.g = C * rho * Math.max(0.02, I) * U * U * (1 - clamp(shelter, 0, 1));
      }
      this.cnt--;
      const c = this.n1.pink();
      const l = this.a.tick(0.6 * c + 0.8 * this.n2.pink());
      const r = this.b.tick(0.6 * c + 0.8 * this.n1.pink());
      this.L = l * this.g * 2.2;
      this.R = r * this.g * 2.2;
    }
  }

  /**
   * Whistle of a cavity (a bottle, a gap in a window frame, a hollow branch) excited by the wind: Helmholtz resonance
   * f_r = c/(2π)·√(S / (V·L′)), L′ = L + 1.7·√(S/π) (end corrections); the shear layer over the opening of width w
   * sheds at f_s = St·U/w (St ≈ 0.3), and the cavity sings when the two lock in (gain exp(−((f_s/f_r − 1)/0.2)²)).
   * Level: an empirical share of the dynamic pressure ½ρU² (assumption: `level` at 1 m).
   */
  class Whistle {
    constructor(sr, rng) {
      this.sr = sr;
      this.rng = rng;
      this.bq = new Biquad();
      this.out = 0;
      this.g = 0;
      this.cnt = 0;
      this.env = 0;
    }
    tick(U, w, S, V, L, level, dist, c, rho) {
      if (this.cnt <= 0) {
        this.cnt = 64;
        S = Math.max(1e-6, S * 1e-4);
        V = Math.max(1e-6, V * 1e-3);
        const Le = Math.max(1e-3, L * 1e-2) + 1.7 * Math.sqrt(S / Math.PI);
        const fr = (c / TAU) * Math.sqrt(S / (V * Le));
        const fs = (0.3 * U) / Math.max(1e-3, w * 1e-2);
        const lock = Math.exp(-((((fs / Math.max(fr, 1)) - 1) / 0.2) ** 2));
        this.bq.set('bandpass', this.sr, clamp(fr, 20, this.sr * 0.45), 40);
        const target = lock * level * 0.5 * rho * U * U / Math.max(0.3, dist);
        const nv = (Math.PI / 2) * (fr / 40) / (this.sr / 2);
        this.g = target / Math.sqrt(Math.max(nv, 1e-9));
        this.f = fr;
      }
      this.cnt--;
      this.env += 0.0005 * (1 - this.env);
      this.out = this.bq.tick(this.rng.white() * 1.7320508) * this.g;
      return this.out;
    }
  }

  /* ------------------------------------------------------------------ thunder */
  /**
   * Thunder — the model of TerraSoundThunder (A6, 22–23.11) as a node: the sum of N-waves from the segments of a
   * tortuous channel (Ribner & Roy 1982), pulse lengths by Few (1986, eq. 4.2, 4.4), 0.18 % of the channel energy
   * into sound (Holmes et al. 1971), directivity 80 % within ±30° of the plane normal to the segment (Few 1974a),
   * air absorption ISO 9613-1 (one pole at the 3 dB frequency), refraction shadow (Few eq. 4.8, first mode of the
   * residue series), return strokes (Rakov & Uman 2003). The texture step of the original (octave envelopes on
   * noise, 23.11) and the clap of each stroke are kept: the physical sum alone gives only the "ripping" of separate
   * fronts. The job runs inside the audio thread in slices (a few hundred segments per block) while the sound
   * travels to the listener: at 1 km there are 3 s to compose it.
   */
  const THUNDER = {
    SIGMA: 0.4557632,
    PEAK: 1.9420966,
    RATE: 8000,
    XO: [22.4, 44.7, 89.4, 178.9, 357.8, 715.5, 1431, 2862],
  };

  class Thunder {
    constructor(sr, rng, air, viz) {
      this.sr = sr;
      this.rng = rng;
      this.air = air;
      this.viz = viz;
      this.jobs = [];
      this.plays = [];
      this.L = 0;
      this.R = 0;
      this.t = 0; // samples since start
      this.pan = new Float64Array(2);
      this.last = null;
      this.left = -1;
    }
    /** Strike at horizontal distance dist (m), bearing (rad), channel top (m), E_l (J/m). */
    strike(dist, bearing, top, el, tort, seg, clapDb, texture) {
      const rng = this.rng;
      const lx = 0;
      const lz = 0;
      const px = dist * Math.sin(bearing);
      const pz = -dist * Math.cos(bearing);
      // channel from the top down to the ground (y up, listener at y = 0, ear 1.7 m above ground)
      const pts = [[px, top - 1.7, pz]];
      let d = [0, -1, 0];
      const sig = ((tort * Math.PI) / 180) * Math.sqrt(Math.PI / 2);
      let q = [px, top - 1.7, pz];
      for (let n = 0; q[1] > -1.7 && n < 20000; n++) {
        // rotate d about a random axis perpendicular to it by a normal angle
        let ax = [rng.white(), rng.white(), rng.white()];
        ax = cross(d, ax);
        let al = Math.hypot(ax[0], ax[1], ax[2]);
        if (al < 1e-6) {
          ax = cross(d, [1, 0, 0]);
          al = Math.hypot(ax[0], ax[1], ax[2]);
        }
        ax = [ax[0] / al, ax[1] / al, ax[2] / al];
        d = rotate(d, ax, rng.gauss() * sig);
        if (d[1] > -0.3) d = norm([d[0], -0.3, d[2]]);
        q = [q[0] + d[0] * seg, q[1] + d[1] * seg, q[2] + d[2] * seg];
        pts.push(q);
      }
      // return strokes
      const ts = [0];
      if (rng.next() >= 1 / 3) {
        let n = 2;
        while (n < 8 && rng.next() > 1 / 2.67) n++;
        for (let k = 0; k < n - 1; k++) ts.push(ts[ts.length - 1] + Math.exp(Math.log(0.06) + rng.gauss() * 0.5));
      }
      const job = {
        pts,
        i: 0,
        lst: [lx, 0, lz],
        el: el * Math.pow(3, rng.next() * 2 - 1),
        c: this.air.c,
        t0: this.air.tc + 273.15,
        rMin: Infinity,
        rMax: 0,
        segs: [],
        pcm: null,
        ts,
        clapDb,
        texture,
        gen: null,
        start: this.t,
        bearing,
        dist,
      };
      for (let i = 0; i < pts.length - 1; i++) {
        const a = pts[i];
        const b = pts[i + 1];
        const m = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2];
        const r = Math.hypot(m[0], m[1], m[2]);
        job.rMin = Math.min(job.rMin, r);
        job.rMax = Math.max(job.rMax, r);
        job.segs.push([m, [b[0] - a[0], b[1] - a[1], b[2] - a[2]], r]);
      }
      const R = THUNDER.RATE;
      job.n = Math.ceil(((job.rMax - job.rMin) / job.c) * R) + Math.ceil(0.3 * R);
      job.pcm = new Float32Array(job.n);
      job.pan = new Float32Array(job.n); // energy-weighted azimuth sum (stereo spread of the roll)
      job.pw = new Float32Array(job.n);
      this.jobs.push(job);
      if (this.viz) this.viz.add(px, pz, 120, 6);
      return job;
    }
    /** The whole composition as a generator: each next() does a bounded slice of work. */
    *_compose(job) {
      while (!this._render(job, 40000)) yield;
      yield* this._texture(job);
      yield* this._clap(job);
    }
    _render(job, budget) {
      const R = THUNDER.RATE;
      const c = job.c;
      const gam = 0.0098;
      const rCurv = (2 * job.t0) / gam;
      const P_GROUND = 101325;
      const TAU2 = TAU;
      let used = 0;
      while (job.i < job.segs.length && used < budget) {
        const [m, ax, r] = job.segs[job.i++];
        const l = Math.hypot(ax[0], ax[1], ax[2]);
        if (r < 1 || l < 1e-3) continue;
        const v = [m[0] / r, m[1] / r, m[2] / r];
        const psi = Math.asin(clamp(Math.abs((v[0] * ax[0] + v[1] * ax[1] + v[2] * ax[2]) / l), 0, 1));
        const dir = THUNDER.PEAK * Math.exp(-(psi * psi) / (2 * THUNDER.SIGMA * THUNDER.SIGMA));
        const h = m[1];
        const p0 = P_GROUND * Math.exp(-Math.max(h, 0) / 8000);
        const rc = Math.sqrt(job.el / (Math.PI * p0));
        const lpos = pulseLen(rc, r, h);
        const l0 = 0.53 * rc;
        const tt = lpos / c;
        const W = 0.0018 * job.el * l;
        let fEn = ((W * dir) / (4 * Math.PI * r * r)) * (l0 / lpos);
        const xh = Math.hypot(m[0], m[2]);
        const lsh = Math.sqrt((4 * job.t0 * Math.max(h, 0)) / gam);
        if (xh > lsh) {
          const fp = 1 / (2 * tt);
          const k = (TAU2 * fp) / c;
          const db = Math.min(25, 8.686 * 0.882 * Math.pow(k / (2 * rCurv * rCurv), 1 / 3) * (xh - lsh));
          fEn *= Math.pow(10, -db / 10);
        }
        const fc = this.air.cutoff(r);
        const kf = fc === Infinity ? 1 : 1 - Math.exp((-TAU2 * Math.min(fc, R * 0.45)) / R);
        const i0 = Math.floor(((r - job.rMin) / c) * R);
        const nw = Math.max(Math.floor(2 * tt * R), 2);
        const mb = Math.max(Math.floor(((l * Math.sin(psi)) / c) * R), 1);
        const tot = nw + mb;
        const shp = new Float32Array(tot);
        const cum = new Float32Array(tot + 1);
        let acc = 0;
        for (let j = 0; j < tot; j++) {
          acc += j < nw ? 1 - (2 * j) / (nw - 1) : 0;
          cum[j + 1] = acc;
        }
        let se = 0;
        for (let j = 0; j < tot; j++) {
          const v2 = (cum[j + 1] - cum[Math.max(j + 1 - mb, 0)]) / mb;
          shp[j] = v2;
          se += v2 * v2;
        }
        const amp = Math.sqrt((this.air.rho * c * fEn * R) / Math.max(se, 1e-12));
        const tail = Math.floor((5 * R) / (TAU2 * Math.min(fc, R))) + 2;
        const az = Math.atan2(m[0], -m[2]);
        let y = 0;
        for (let j = 0; j < tot + tail; j++) {
          const x = j < tot ? amp * shp[j] : 0;
          y += kf * (x - y);
          const idx = i0 + j;
          if (idx >= job.n) break;
          job.pcm[idx] += y;
          const e = y * y;
          job.pan[idx] += e * Math.sin(az);
          job.pw[idx] += e;
        }
        used += tot + tail;
      }
      return job.i >= job.segs.length;
    }
    *_texture(job) {
      // repeated strokes: copies of the physical sum (−3 dB)
      const R = THUNDER.RATE;
      const ts = job.ts;
      const x1 = job.pcm;
      const n = x1.length + Math.ceil(ts[ts.length - 1] * R) + 1;
      const xs = new Float32Array(n);
      const pan = new Float32Array(n);
      for (let k = 0; k < ts.length; k++) {
        const a = k === 0 ? 1 : Math.SQRT1_2;
        const o = Math.floor(ts[k] * R);
        for (let j = 0; j < x1.length; j++) {
          xs[o + j] += a * x1[j];
          const s = job.pw[j] > 0 ? job.pan[j] / job.pw[j] : 0;
          pan[o + j] = s;
        }
      }
      let out = xs;
      if (job.texture) {
        // octave bands → energy envelope smoothed both ways (τ 0.3 s) → white noise of the same band with it
        out = new Float32Array(n);
        const k = 1 - Math.exp(-1 / (0.3 * R));
        const edges = [11.2, ...THUNDER.XO, 3900];
        for (let b = 0; b < edges.length - 1; b++) {
          const fcen = Math.sqrt(edges[b] * edges[b + 1]);
          const q = fcen / (edges[b + 1] - edges[b]);
          const bp1 = new Biquad().set('bandpass', R, fcen, q);
          const bp2 = new Biquad().set('bandpass', R, fcen, q);
          const env = new Float32Array(n);
          let acc = 0;
          for (let i = 0; i < n; i++) {
            const y = bp2.tick(bp1.tick(xs[i]));
            acc += k * (y * y - acc);
            env[i] = acc;
            if ((i & 16383) === 16383) yield;
          }
          acc = 0;
          for (let i = n - 1; i >= 0; i--) {
            acc += k * (env[i] - acc);
            env[i] = acc;
            if ((i & 16383) === 0) yield;
          }
          const nb1 = new Biquad().set('bandpass', R, fcen, q);
          const nb2 = new Biquad().set('bandpass', R, fcen, q);
          // the noise through the same filter pair has variance g; bring it to the envelope's
          const tmp = new Float32Array(n);
          let pw = 0;
          for (let i = 0; i < n; i++) {
            const y = nb2.tick(nb1.tick(this.rng.gauss()));
            tmp[i] = y;
            pw += y * y;
            if ((i & 16383) === 16383) yield;
          }
          pw = Math.max(pw / n, 1e-30);
          for (let i = 0; i < n; i++) out[i] += tmp[i] * Math.sqrt(Math.max(env[i], 0) / pw);
          yield;
        }
      }
      // level of the roll 1–3 s after the first wave, for the clap
      let a0 = R;
      let a1 = Math.min(3 * R, n);
      if (a1 - a0 < R / 2) {
        a0 = 0;
        a1 = n;
      }
      let lr = 0;
      for (let i = a0; i < a1; i++) lr += out[i] * out[i];
      lr = Math.sqrt(lr / Math.max(1, a1 - a0));
      job.out = out;
      job.outPan = pan;
      job.roll = lr;
    }
    *_clap(job) {
      // broadband burst per stroke: octaves 31 Hz … 4 kHz of equal power, rise 40 ms, decay 8 → 34 dB/s by octave,
      // 2 s; level clap_db over the roll (TerraSoundThunder 23.11, by one recording — assumption)
      const sr = this.sr;
      const len = Math.floor(2 * sr);
      const cl = new Float32Array(len);
      const fcs = [31.5, 63, 125, 250, 500, 1000, 2000, 4000];
      const fcMin = this.air.cutoff(job.rMin);
      for (let b = 0; b < fcs.length; b++) {
        const f = fcs[b];
        if (f > sr * 0.4) continue;
        const bp1 = new Biquad().set('bandpass', sr, f, 1.41);
        const bp2 = new Biquad().set('bandpass', sr, f, 1.41);
        const decay = 8 + ((34 - 8) * b) / (fcs.length - 1);
        const airDb = f > fcMin ? 6 * Math.log2(f / fcMin) : 0;
        const g = Math.pow(10, -airDb / 20);
        for (let i = 0; i < len; i++) {
          const t = i / sr;
          const env = (1 - Math.exp(-t / 0.04)) * Math.pow(10, (-decay * t) / 20);
          cl[i] += bp2.tick(bp1.tick(this.rng.gauss())) * env * g;
          if ((i & 16383) === 16383) yield;
        }
      }
      let e3 = 0;
      const n3 = Math.min(len, Math.floor(0.3 * sr));
      for (let i = 0; i < n3; i++) e3 += cl[i] * cl[i];
      const gain = (job.roll * Math.pow(10, job.clapDb / 20)) / Math.max(Math.sqrt(e3 / n3), 1e-12);
      for (let i = 0; i < len; i++) cl[i] *= gain;
      job.clap = cl;
    }
    tick(trigger, rate, dist, spread, bearing, top, el, tort, seg, clapDb, texture) {
      if (trigger > 0.5 || (rate > 0 && this._poisson(rate / 60))) {
        const dd = Math.max(50, dist * (spread > 0 ? Math.exp(spread * this.rng.gauss() * 0.5) : 1));
        const br = spread > 0 ? (bearing * Math.PI) / 180 + this.rng.gauss() * spread : (bearing * Math.PI) / 180;
        this.strike(dd, br, top, el, tort, seg, clapDb, texture);
      }
      // compose the jobs in slices
      if ((this.t & 127) === 0 && this.jobs.length) {
        const job = this.jobs[0];
        if (!job.gen) job.gen = this._compose(job);
        if (job.gen.next().done) {
          this.jobs.shift();
          const arrive = job.start + Math.round((job.rMin / job.c) * this.sr);
          this.plays.push({ job, at: Math.max(arrive, this.t + 1) });
          this.last = { rMin: job.rMin, rMax: job.rMax, segs: job.segs.length, strokes: job.ts.length, dur: job.out.length / THUNDER.RATE };
        }
      }
      let l = 0;
      let r = 0;
      const pan = this.pan;
      for (let k = this.plays.length - 1; k >= 0; k--) {
        const p = this.plays[k];
        const i = this.t - p.at;
        if (i < 0) continue;
        const job = p.job;
        const pos = (i * THUNDER.RATE) / this.sr;
        const j = Math.floor(pos);
        let y = 0;
        if (j < job.out.length - 1) {
          const fr = pos - j;
          y = job.out[j] + (job.out[j + 1] - job.out[j]) * fr;
          panGains(Math.asin(clamp(job.outPan[j], -1, 1)), pan);
        } else panGains(Math.asin(clamp(Math.sin(job.bearing), -1, 1)), pan);
        let cy = 0;
        for (let s = 0; s < job.ts.length; s++) {
          const ci = i - Math.floor(job.ts[s] * this.sr);
          if (ci >= 0 && ci < job.clap.length) cy += job.clap[ci] * (s === 0 ? 1 : Math.SQRT1_2);
        }
        const cpan = Math.sin(job.bearing);
        const cl = Math.SQRT2 * Math.cos(((cpan + 1) * Math.PI) / 4);
        const cr = Math.SQRT2 * Math.sin(((cpan + 1) * Math.PI) / 4);
        l += y * pan[0] + cy * cl;
        r += y * pan[1] + cy * cr;
        if (j >= job.out.length && i >= job.clap.length + Math.floor(job.ts[job.ts.length - 1] * this.sr)) this.plays.splice(k, 1);
      }
      this.L = l;
      this.R = r;
      this.t++;
    }
    _poisson(perSec) {
      if (this.left < 0) this.left = (this.rng.exp() * this.sr) / perSec;
      this.left -= 1;
      if (this.left <= 0) {
        this.left = (this.rng.exp() * this.sr) / perSec;
        return true;
      }
      return false;
    }
  }

  /** Length of the positive phase, m (Few, eq. 4.4; r — path, h0 — height of the segment above the listener). */
  function pulseLen(rc, r, h0) {
    const x = r / (10.46 * rc);
    if (x <= 1) return 0.53 * rc;
    const b = 0.386 + 0.147 * (Math.log(x) - Math.max(h0, 0) / 16000);
    return Math.max(rc * Math.pow(Math.max(b, 1e-6), 2 / 3), 0.53 * rc);
  }
  const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
  const norm = (a) => {
    const l = Math.hypot(a[0], a[1], a[2]) || 1;
    return [a[0] / l, a[1] / l, a[2] / l];
  };
  /** Rodrigues' rotation of v about the unit axis k by angle t. */
  function rotate(v, k, t) {
    const c = Math.cos(t);
    const s = Math.sin(t);
    const kv = cross(k, v);
    const kd = k[0] * v[0] + k[1] * v[1] + k[2] * v[2];
    return norm([v[0] * c + kv[0] * s + k[0] * kd * (1 - c), v[1] * c + kv[1] * s + k[1] * kd * (1 - c), v[2] * c + kv[2] * s + k[2] * kd * (1 - c)]);
  }

  /* ------------------------------------------------------------------ distance */
  /** A mono source at a distance: 1/r spreading (from 1 m), the air of the path, the travel delay, a pan. */
  class Distance {
    constructor(sr, air) {
      this.sr = sr;
      this.air = air;
      this.delay = new Delay(sr, 3);
      this.lp = new OnePole();
      this.pan = new Float64Array(2);
      this.L = 0;
      this.R = 0;
      this.cnt = 0;
      this.k = 1;
    }
    tick(x, d, az, useDelay) {
      d = Math.max(0.1, d);
      if (this.cnt <= 0) {
        this.cnt = 64;
        this.k = this.air.coef(d);
        panGains((az * Math.PI) / 180, this.pan);
      }
      this.cnt--;
      let y = useDelay ? this.delay.tick(x, d / this.air.c, 0) : x;
      this.lp.y += this.k * (y - this.lp.y);
      y = this.lp.y / d;
      this.L = y * this.pan[0];
      this.R = y * this.pan[1];
    }
  }

  /* ------------------------------------------------------------------ meters */
  /**
   * A-weighting (IEC 61672-1): analog poles 20.6, 107.7, 737.9, 12194 Hz, bilinear transform per section,
   * normalized to 0 dB at 1 kHz.
   */
  function aWeighting(sr) {
    const w1 = TAU * 20.598997;
    const w2 = TAU * 107.65265;
    const w3 = TAU * 737.86223;
    const w4 = TAU * 12194.217;
    const K = 2 * sr;
    // analog sections (b2 s² + b1 s + b0) / (a2 s² + a1 s + a0)
    const secs = [
      [1, 0, 0, 1, 2 * w1, w1 * w1],
      [1, 0, 0, 1, w2 + w3, w2 * w3],
      [0, 0, 1, 1, 2 * w4, w4 * w4],
    ];
    const out = secs.map(([b2, b1, b0, a2, a1, a0]) => {
      const B0 = b2 * K * K + b1 * K + b0;
      const B1 = 2 * b0 - 2 * b2 * K * K;
      const B2 = b2 * K * K - b1 * K + b0;
      const A0 = a2 * K * K + a1 * K + a0;
      const A1 = 2 * a0 - 2 * a2 * K * K;
      const A2 = a2 * K * K - a1 * K + a0;
      const q = new Biquad();
      q.b0 = B0 / A0;
      q.b1 = B1 / A0;
      q.b2 = B2 / A0;
      q.a1 = A1 / A0;
      q.a2 = A2 / A0;
      return q;
    });
    // gain at 1 kHz
    const w = (TAU * 1000) / sr;
    let mag = 1;
    for (const q of out) {
      const re = (cr, ci, a, b, c) => [a + b * cr + c * (cr * cr - ci * ci), b * ci + c * 2 * cr * ci];
      const cr = Math.cos(-w);
      const ci = Math.sin(-w);
      const [nr, ni] = re(cr, ci, q.b0, q.b1, q.b2);
      const [dr, di] = re(cr, ci, 1, q.a1, q.a2);
      mag *= Math.hypot(nr, ni) / Math.hypot(dr, di);
    }
    out[2].b0 /= mag;
    out[2].b1 /= mag;
    out[2].b2 /= mag;
    return out;
  }

  /** Sound level of the output: LZeq and LAeq over the last second (exponential, τ = 1 s), peak. */
  class Meter {
    constructor(sr) {
      this.sr = sr;
      this.aL = aWeighting(sr);
      this.aR = aWeighting(sr);
      this.z = 0;
      this.a = 0;
      this.peak = 0;
      this.k = 1 - Math.exp(-1 / sr);
      this.n = 0;
    }
    tick(l, r) {
      let al = l;
      let ar = r;
      for (const q of this.aL) al = q.tick(al);
      for (const q of this.aR) ar = q.tick(ar);
      this.z += this.k * (0.5 * (l * l + r * r) - this.z);
      this.a += this.k * (0.5 * (al * al + ar * ar) - this.a);
      const p = Math.max(Math.abs(l), Math.abs(r));
      if (p > this.peak) this.peak = p;
      this.n++;
    }
    db(ms) {
      return 10 * Math.log10(Math.max(ms, 1e-20) / (P_REF * P_REF));
    }
  }

  return {
    TAU,
    P_REF,
    clamp,
    smooth,
    Rng,
    airAlpha,
    soundSpeed,
    Air,
    Biquad,
    OnePole,
    Noise,
    Lag,
    Osc,
    Delay,
    Hold,
    Poisson,
    panGains,
    Ring,
    Impacts,
    NONE,
    Viz,
    Merge,
    Split,
    rainVt,
    hailVt,
    Precip,
    Drips,
    External,
    MATERIALS,
    BUBBLE,
    Surface,
    Bubbles,
    Gusts,
    Aeolian,
    Foliage,
    EarWind,
    Whistle,
    Thunder,
    pulseLen,
    Distance,
    aWeighting,
    Meter,
  };
})();
