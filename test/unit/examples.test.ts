import { describe, expect, it } from 'vitest';
import { NodeRegistry } from 'blueprintsjs';
import { NODES } from '../../src/nodes';
import { compile } from '../../src/compiler';
import { EXAMPLES, newSound } from '../../src/examples';
import { render } from '../../src/runtime/program';
import { WEATHER_PRESETS } from '../../src/weather';

const registry = new NodeRegistry(NODES);

describe('examples', () => {
  for (const [k, ex] of Object.entries({ new: { make: newSound, preview: { weatherPreset: 'rain' } }, ...EXAMPLES })) {
    it(`${k} compiles and renders`, () => {
      const r = compile(ex.make(), registry);
      expect(r.diagnostics.filter((d) => d.severity === 'error')).toEqual([]);
      const w = WEATHER_PRESETS[ex.preview.weatherPreset ?? 'rain']!;
      const t0 = performance.now();
      const out = render(r.source, {
        seconds: 3,
        preroll: 0.5,
        set: (p) => {
          for (const q of r.params) {
            if (q.kind === 'weather' && w[q.name] != null) p.P[q.index] = w[q.name]!;
            if (q.kind === 'state') p.P[q.index] = (ex.preview as { states?: Record<string, { target: number }> }).states?.[q.name]?.target ?? 0;
          }
        },
      });
      const ms = performance.now() - t0;
      let e = 0;
      for (let i = 0; i < out.L.length; i++) e += out.L[i]! ** 2;
      const m = out.program.meter;
      console.log(k.padEnd(10), 'LAeq', m.db(m.a).toFixed(1), 'LZeq', m.db(m.z).toFixed(1), 'peak', (20 * Math.log10(m.peak / 2e-5)).toFixed(1), `rt ${(ms / 3500).toFixed(3)}×`, r.diagnostics.length ? r.diagnostics : '');
      expect(Number.isFinite(e)).toBe(true);
    });
  }
});
