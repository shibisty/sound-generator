import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { NodeRegistry } from 'blueprintsjs';
import { NODES } from '../../src/nodes';
import { compile } from '../../src/compiler';
import { forestRain } from '../../src/examples';
import { soundModule } from '../../src/export-module';
import { encodeWav, loopify } from '../../src/runtime/program';

const worklet = () =>
  readFileSync('src/runtime/dsp.js', 'utf8').replace(/^export const H =/m, 'const H =') + '\n' + readFileSync('src/runtime/worklet.js', 'utf8');

describe('exports', () => {
  it('the worklet module text parses', () => {
    expect(() => new Function(worklet())).not.toThrow();
  });
  it('the standalone module is valid and lists the inputs', async () => {
    const r = compile(forestRain(), new NodeRegistry(NODES));
    const text = soundModule('Forest', r, worklet());
    const m = await import(`data:text/javascript;base64,${Buffer.from(text).toString('base64')}`);
    expect(m.STATE_CHANNELS).toEqual(['Wet', 'Puddles']);
    expect(m.PARAMS.some((p: { kind: string; name: string }) => p.kind === 'weather' && p.name === 'precip')).toBe(true);
    expect(typeof m.createSound).toBe('function');
  });
  it('WAV: header and a seamless loop', () => {
    const n = 4800;
    const L = new Float32Array(n).map((_, i) => Math.sin(i / 10));
    const R = L.slice();
    const lp = loopify(L, R, 48000, 0.01);
    expect(lp.L.length).toBe(n - 480);
    const buf = encodeWav(lp.L, lp.R, 48000);
    const v = new DataView(buf);
    expect(String.fromCharCode(v.getUint8(0), v.getUint8(1), v.getUint8(2), v.getUint8(3))).toBe('RIFF');
    expect(v.getUint32(24, true)).toBe(48000);
    expect(buf.byteLength).toBe(44 + lp.L.length * 4);
  });
});
