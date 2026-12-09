// Live sound: an AudioContext with the program's AudioWorklet, a monitor gain and two analysers for the spectrum.
import dspSource from '../runtime/dsp.js?raw';
import workletSource from '../runtime/worklet.js?raw';

/** Text of the AudioWorklet module: the runtime (dsp.js, `export` removed) followed by the processor. */
export function workletModuleText(): string {
  return dspSource.replace(/^export const H =/m, 'const H =') + '\n' + workletSource;
}

export interface MeterMessage {
  laeq: number;
  lzeq: number;
  peak: number;
  M: number[];
  viz: Float32Array;
  load: number;
}

export class NoAudioError extends Error {}

/** Third-octave band centres, Hz (25 Hz … 16 kHz). */
export const BANDS = Array.from({ length: 29 }, (_, i) => 1000 * Math.pow(2, (i - 16) / 3));

export class AudioEngine {
  ctx: AudioContext | null = null;
  private node: AudioWorkletNode | null = null;
  private gain: GainNode | null = null;
  private an: AnalyserNode[] = [];
  private buf = new Float32Array(8192);
  private re = new Float64Array(8192);
  private im = new Float64Array(8192);
  private win = new Float64Array(8192);
  onMeters: (m: MeterMessage) => void = () => {};
  onError: (message: string) => void = () => {};
  private monitorDb = 0;

  get running(): boolean {
    return !!this.ctx && this.ctx.state === 'running' && !!this.node;
  }

  get sampleRate(): number {
    return this.ctx?.sampleRate ?? 48000;
  }

  async start(): Promise<void> {
    if (typeof AudioContext === 'undefined' || typeof AudioWorkletNode === 'undefined') throw new NoAudioError();
    if (!this.ctx) {
      const ctx = new AudioContext({ latencyHint: 'playback' });
      const url = URL.createObjectURL(new Blob([workletModuleText()], { type: 'text/javascript' }));
      try {
        await ctx.audioWorklet.addModule(url);
      } finally {
        URL.revokeObjectURL(url);
      }
      const node = new AudioWorkletNode(ctx, 'sound-blueprints', { numberOfInputs: 0, numberOfOutputs: 1, outputChannelCount: [2] });
      node.port.onmessage = (e: MessageEvent) => {
        const m = e.data as { type: string } & MeterMessage & { message: string };
        if (m.type === 'meters') this.onMeters(m);
        else if (m.type === 'error') this.onError(m.message);
      };
      const gain = ctx.createGain();
      gain.gain.value = Math.pow(10, this.monitorDb / 20);
      node.connect(gain).connect(ctx.destination);
      const split = ctx.createChannelSplitter(2);
      node.connect(split);
      for (let c = 0; c < 2; c++) {
        const a = ctx.createAnalyser();
        a.fftSize = 8192;
        a.smoothingTimeConstant = 0;
        split.connect(a, c);
        this.an.push(a);
      }
      for (let i = 0; i < 8192; i++) this.win[i] = 0.5 - 0.5 * Math.cos((2 * Math.PI * i) / 8192);
      this.ctx = ctx;
      this.node = node;
      this.gain = gain;
    }
    await this.ctx.resume();
  }

  async stop(): Promise<void> {
    this.post({ type: 'stop' });
    await this.ctx?.suspend();
  }

  private post(m: unknown, transfer: Transferable[] = []): void {
    this.node?.port.postMessage(m, transfer);
  }

  load(source: string, values: [number, number][], seed = 1): void {
    this.post({ type: 'program', source, values, seed });
  }

  set(index: number, value: number): void {
    this.post({ type: 'set', index, value });
  }

  trigger(index: number): void {
    this.post({ type: 'trigger', index });
  }

  impacts(channel: string, data: Float32Array, span: number): void {
    this.post({ type: 'impacts', channel, data, span });
  }

  setMonitor(db: number): void {
    this.monitorDb = db;
    if (this.gain && this.ctx) this.gain.gain.setTargetAtTime(Math.pow(10, db / 20), this.ctx.currentTime, 0.05);
  }

  /** Third-octave levels, dB re full scale (mean square of L and R), or null when not running. */
  bands(): Float64Array | null {
    if (!this.running || this.an.length < 2) return null;
    const N = 8192;
    const out = new Float64Array(BANDS.length);
    const sr = this.sampleRate;
    let sw = 0;
    for (let i = 0; i < N; i++) sw += this.win[i]! * this.win[i]!;
    for (const a of this.an) {
      a.getFloatTimeDomainData(this.buf);
      for (let i = 0; i < N; i++) {
        this.re[i] = this.buf[i]! * this.win[i]!;
        this.im[i] = 0;
      }
      fft(this.re, this.im);
      for (let b = 0; b < BANDS.length; b++) {
        const lo = (BANDS[b]! / Math.pow(2, 1 / 6) / sr) * N;
        const hi = (BANDS[b]! * Math.pow(2, 1 / 6) / sr) * N;
        let s = 0;
        for (let k = Math.max(1, Math.round(lo)); k < Math.min(N / 2, Math.round(hi)); k++) s += this.re[k]! ** 2 + this.im[k]! ** 2;
        out[b]! += (2 * s) / (N * sw) / 2;
      }
    }
    for (let b = 0; b < out.length; b++) out[b] = 10 * Math.log10(Math.max(out[b]!, 1e-20));
    return out;
  }
}

/** In-place radix-2 FFT (length a power of two). */
export function fft(re: Float64Array, im: Float64Array): void {
  const n = re.length;
  for (let i = 1, j = 0; i < n; i++) {
    let bit = n >> 1;
    for (; j & bit; bit >>= 1) j ^= bit;
    j ^= bit;
    if (i < j) {
      [re[i], re[j]] = [re[j]!, re[i]!];
      [im[i], im[j]] = [im[j]!, im[i]!];
    }
  }
  for (let len = 2; len <= n; len <<= 1) {
    const ang = (-2 * Math.PI) / len;
    const wr = Math.cos(ang);
    const wi = Math.sin(ang);
    for (let i = 0; i < n; i += len) {
      let cr = 1;
      let ci = 0;
      for (let j = 0; j < len / 2; j++) {
        const a = i + j;
        const b = a + len / 2;
        const xr = re[b]! * cr - im[b]! * ci;
        const xi = re[b]! * ci + im[b]! * cr;
        re[b] = re[a]! - xr;
        im[b] = im[a]! - xi;
        re[a] = re[a]! + xr;
        im[a] = im[a]! + xi;
        const t = cr * wr - ci * wi;
        ci = cr * wi + ci * wr;
        cr = t;
      }
    }
  }
}
