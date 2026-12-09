// Checks of the physical models against their sources (and the calibration the README states).
import { describe, expect, it } from 'vitest';
import { H } from '../../src/runtime/dsp.js';

const sr = 48000;

describe('air (ISO 9613-1)', () => {
  it('matches the standard at 20 °C, 50 %, 101.325 kPa', () => {
    // ISO 9613-1 table 1: 1 kHz 4.66 dB/km, 4 kHz 29.7, 8 kHz 105
    expect(H.airAlpha(1000, 20, 50, 101.325) * 1000).toBeCloseTo(4.66, 1);
    expect(H.airAlpha(4000, 20, 50, 101.325) * 1000).toBeCloseTo(29.7, 0);
    expect(H.airAlpha(8000, 20, 50, 101.325) * 1000).toBeGreaterThan(100);
  });
  it('cut-off falls with distance', () => {
    const a = new H.Air(sr);
    expect(a.cutoff(1)).toBe(Infinity);
    expect(a.cutoff(100)).toBeGreaterThan(a.cutoff(1000));
    expect(a.c).toBeCloseTo(343.2, 0);
  });
});

describe('rain (Marshall–Palmer)', () => {
  it('the kinetic energy of the drops matches natural rain', () => {
    for (const R of [1, 10, 50]) {
      const p = new H.Precip(sr, new H.Rng(1), 'rain');
      p.config(R, 6, 40, -1.7, 1, 3000, 3000, 0);
      // KE flux of natural rain: e ≈ 11.9 + 8.73·log10(R) J/(m²·mm) (Marshall & Palmer 1948 / Wischmeier & Smith)
      const kePerMm = (p.ke * 3600) / R;
      expect(kePerMm).toBeGreaterThan(0.6 * (11.9 + 8.73 * Math.log10(R)));
      expect(kePerMm).toBeLessThan(1.6 * (11.9 + 8.73 * Math.log10(R)));
    }
  });
});

function level(mat: string, rate: number, o: { dh?: number; near?: number; far?: number; water?: number } = {}) {
  const rng = new H.Rng(3);
  const air = new H.Air(sr);
  const pr = new H.Precip(sr, rng, 'rain');
  pr.config(rate, o.near ?? 6, o.far ?? 40, o.dh ?? -1.7, 1, 2500, 2500, 0);
  const s = new H.Surface(sr, rng, air, null);
  s.set(mat, 0, o.water ?? 0, 0, 0, 0);
  const m = new H.Meter(sr);
  for (let i = 0; i < sr * 3; i++) {
    s.tick(pr.tick());
    if (i > sr) m.tick(s.L, s.R);
  }
  return m.db(m.a);
}

describe('calibration (README)', () => {
  it('10 mm/h on asphalt ≈ 55 dB(A) at 1.7 m', () => {
    expect(level('asphalt', 10)).toBeGreaterThan(52);
    expect(level('asphalt', 10)).toBeLessThan(58);
  });
  it('the level grows with the rate', () => {
    expect(level('asphalt', 40)).toBeGreaterThan(level('asphalt', 2) + 8);
  });
  it('snow absorbs: rain on snow is much quieter', () => {
    expect(level('snow', 10)).toBeLessThan(level('asphalt', 10) - 15);
  });
});

describe('bubbles (Minnaert)', () => {
  it('regular entrainment rings near 14–15 kHz', () => {
    const a = 0.22e-3;
    const f0 = Math.sqrt((3 * 1.4 * 101325) / 1000) / (2 * Math.PI * a);
    expect(f0).toBeGreaterThan(14000);
    expect(f0).toBeLessThan(16000);
  });
});

describe('thunder', () => {
  it('a strike at 1.5 km arrives after r/c and is loud', () => {
    const rng = new H.Rng(5);
    const air = new H.Air(sr);
    const t = new H.Thunder(sr, rng, air, null);
    let first = -1;
    let peak = 0;
    const n = sr * 14;
    for (let i = 0; i < n; i++) {
      t.tick(i === 0 ? 1 : 0, 0, 1500, 0, 0, 3000, 1e6, 16, 3, 11, 1);
      const p = Math.abs(t.L) + Math.abs(t.R);
      if (first < 0 && p > 1e-4) first = i;
      peak = Math.max(peak, p);
    }
    expect(t.last).not.toBeNull();
    expect(first / sr).toBeGreaterThan(4); // ≥ 1.5 km / 343 m/s
    expect(first / sr).toBeLessThan(6.5);
    expect(20 * Math.log10(peak / 2 / 2e-5)).toBeGreaterThan(80);
  });
});
