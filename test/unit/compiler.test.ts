import { describe, expect, it } from 'vitest';
import { NodeRegistry } from 'blueprintsjs';
import { NODES } from '../../src/nodes';
import { compile, parseLiteral } from '../../src/compiler';
import { build } from '../../src/examples';
import { render } from '../../src/runtime/program';
import { DICTIONARIES, LANGS } from '../../src/i18n';
import en from '../../src/i18n/en.json';

const registry = new NodeRegistry(NODES);

describe('compiler', () => {
  it('reports a missing output', () => {
    const r = compile(build([['n', 'sig.noise', [0, 0]]], []), registry);
    expect(r.diagnostics.map((d) => d.code)).toContain('no-output');
    expect(r.hasErrors).toBe(true);
  });
  it('reads literals and reports bad ones', () => {
    expect(parseLiteral('0,5')).toBe(0.5);
    expect(parseLiteral('1e-3')).toBe(0.001);
    const r = compile(
      build(
        [
          ['o', 'sig.osc', [0, 0], { Frequency: 'abc' }],
          ['out', 'out.sound', [300, 0]],
        ],
        [['o.Signal', 'out.L']],
      ),
      registry,
    );
    expect(r.diagnostics.map((d) => d.code)).toContain('bad-literal');
  });
  it('a 1 kHz sine of 0.2 Pa reads 77 dB SPL (calibration of the output)', () => {
    const r = compile(
      build(
        [
          ['o', 'sig.osc', [0, 0], { Frequency: 1000, Amplitude: 0.2 * Math.SQRT2 }],
          ['out', 'out.sound', [300, 0], { fullScale: 100 }],
        ],
        [['o.Signal', 'out.L']],
      ),
      registry,
    );
    const out = render(r.source, { seconds: 2, preroll: 1 });
    const m = out.program.meter;
    expect(m.db(m.z)).toBeCloseTo(20 * Math.log10(0.2 / 2e-5), 0);
    expect(m.db(m.a)).toBeCloseTo(m.db(m.z), 0); // A-weighting is 0 dB at 1 kHz
    // 0.2·√2 Pa peak at 100 dB SPL full scale (2 Pa): digital peak 0.141
    let pk = 0;
    for (const x of out.L) pk = Math.max(pk, Math.abs(x));
    expect(pk).toBeCloseTo(0.1414, 2);
  });
  it('registers weather, state channels, triggers and outside impacts', () => {
    const r = compile(
      build(
        [
          ['w', 'in.weather', [0, 0]],
          ['s', 'in.state', [0, 200], { name: 'Wet' }],
          ['t', 'in.trigger', [0, 300], { name: 'Strike' }],
          ['p', 'src.particles', [0, 400], { channel: 'rain' }],
          ['srf', 'srf.surface', [300, 300]],
          ['th', 'thd.lightning', [300, 0]],
          ['m', 'sig.mix', [600, 0]],
          ['out', 'out.sound', [900, 0]],
        ],
        [
          ['w.Lightning', 'th.Rate'],
          ['t.Trigger', 'th.Trigger'],
          ['p.Impacts', 'srf.Impacts'],
          ['s.Amount', 'srf.Wet'],
          ['th.L', 'm.AL'],
          ['srf.L', 'm.BL'],
          ['m.L', 'out.L'],
        ],
      ),
      registry,
    );
    expect(r.hasErrors).toBe(false);
    expect(r.params.some((p) => p.kind === 'weather' && p.name === 'lightning')).toBe(true);
    expect(r.channels.map((c) => c.name)).toEqual(['Wet']);
    expect(r.triggers).toEqual(['Strike']);
    expect(r.ext).toEqual(['rain']);
  });
});

describe('dictionaries', () => {
  it('have every app text in every language', () => {
    const keys = Object.keys(en);
    for (const l of LANGS) for (const k of keys) expect(DICTIONARIES[l][k], `${l}: ${k}`).toBeTruthy();
  });
  it('translate every node', () => {
    for (const l of LANGS.filter((x) => x !== 'en')) for (const d of NODES) expect(DICTIONARIES[l][`node.${d.type}`], `${l}: ${d.type}`).toBeTruthy();
  });
});
