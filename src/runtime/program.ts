// A compiled sound program, instantiated: the same code the AudioWorklet runs, here for offline rendering
// (WAV export, tests) on the main thread or in Node.
import { H } from './dsp.js';

export interface Program {
  process(L: Float32Array, R: Float32Array, n: number): void;
  /** Inputs: parameters, weather, state channels (ParamInfo.index). */
  P: Float64Array;
  /** Meters (MeterInfo.index). */
  M: Float64Array;
  /** Triggers: set to 1, read on the next sample. */
  T: Uint8Array;
  EXT: Record<string, { push(data: ArrayLike<number>, span?: number): void }>;
  viz: { buf: Float32Array; n: number; w: number; every: number };
  meter: { z: number; a: number; peak: number; db(ms: number): number };
  air: { c: number; rho: number };
  NP: number;
}

export type ProgramFactory = (h: typeof H, sr: number, seed: number) => Program;

/** Turns program source (compiler output) into a factory. Throws on a syntax error. */
export function programFactory(source: string): ProgramFactory {
  return new Function('H', 'sr', 'seed', source) as ProgramFactory;
}

export function createProgram(source: string, sr: number, seed = 1): Program {
  return programFactory(source)(H, sr, seed);
}

export interface RenderOptions {
  seconds: number;
  sr?: number;
  seed?: number;
  /** Values to set before rendering: ParamInfo.index → value. */
  set?: (p: Program) => void;
  /** Called every block (feeding impacts, moving states). */
  onBlock?: (p: Program, t: number) => void;
  /** Seconds rendered and dropped first (let reverberant parts and filters settle). */
  preroll?: number;
}

/** Renders a program to stereo float buffers (digital full scale as compiled). */
export function render(source: string, o: RenderOptions): { L: Float32Array; R: Float32Array; sr: number; program: Program } {
  const sr = o.sr ?? 48000;
  const p = createProgram(source, sr, o.seed ?? 1);
  o.set?.(p);
  const block = 128;
  const pre = Math.round((o.preroll ?? 0) * sr);
  const n = Math.round(o.seconds * sr);
  const L = new Float32Array(n);
  const R = new Float32Array(n);
  const bl = new Float32Array(block);
  const br = new Float32Array(block);
  let t = -pre;
  while (t < n) {
    o.onBlock?.(p, t / sr);
    p.process(bl, br, block);
    for (let i = 0; i < block; i++) {
      const k = t + i;
      if (k >= 0 && k < n) {
        L[k] = bl[i]!;
        R[k] = br[i]!;
      }
    }
    t += block;
  }
  return { L, R, sr, program: p };
}

/**
 * A seamless loop: renders `seconds + fade`, then crossfades the last `fade` seconds into the start with equal-power
 * curves (the two ends are uncorrelated noise-like signals, so equal power keeps the level through the seam).
 */
export function loopify(L: Float32Array, R: Float32Array, sr: number, fade: number): { L: Float32Array; R: Float32Array } {
  const nf = Math.min(Math.round(fade * sr), Math.floor(L.length / 2));
  const n = L.length - nf;
  const oL = L.slice(0, n);
  const oR = R.slice(0, n);
  for (let i = 0; i < nf; i++) {
    const t = (i + 0.5) / nf;
    const a = Math.sin((t * Math.PI) / 2);
    const b = Math.cos((t * Math.PI) / 2);
    oL[i] = L[i]! * a + L[n + i]! * b;
    oR[i] = R[i]! * a + R[n + i]! * b;
  }
  return { L: oL, R: oR };
}

/** 16-bit PCM WAV (what Godot imports without questions). Peak above full scale is clipped. */
export function encodeWav(L: Float32Array, R: Float32Array, sr: number): ArrayBuffer {
  const n = L.length;
  const buf = new ArrayBuffer(44 + n * 4);
  const v = new DataView(buf);
  const str = (o: number, s: string) => {
    for (let i = 0; i < s.length; i++) v.setUint8(o + i, s.charCodeAt(i));
  };
  str(0, 'RIFF');
  v.setUint32(4, 36 + n * 4, true);
  str(8, 'WAVE');
  str(12, 'fmt ');
  v.setUint32(16, 16, true);
  v.setUint16(20, 1, true);
  v.setUint16(22, 2, true);
  v.setUint32(24, sr, true);
  v.setUint32(28, sr * 4, true);
  v.setUint16(32, 4, true);
  v.setUint16(34, 16, true);
  str(36, 'data');
  v.setUint32(40, n * 4, true);
  let o = 44;
  for (let i = 0; i < n; i++) {
    const l = Math.max(-1, Math.min(1, L[i]!));
    const r = Math.max(-1, Math.min(1, R[i]!));
    v.setInt16(o, Math.round(l * 32767), true);
    v.setInt16(o + 2, Math.round(r * 32767), true);
    o += 4;
  }
  return buf;
}

export { H };
