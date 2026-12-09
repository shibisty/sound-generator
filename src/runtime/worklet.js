// AudioWorklet processor of a sound program. Not imported as a module: its text is put after the text of dsp.js
// (with `export` removed, so `H` is in scope) and loaded from a Blob URL — the same in the editor (dev and build)
// and in the exported standalone module.
//
// Messages in: {type: 'program', source, seed, values: [[index, value]…]} · {type: 'set', index, value} ·
// {type: 'trigger', index} · {type: 'impacts', channel, data, span}.
// Messages out (every ~50 ms): {type: 'meters', laeq, lzeq, peak, M, viz, load} · {type: 'error', message}.
/* global H, AudioWorkletProcessor, registerProcessor, sampleRate */
class SoundBlueprintsProcessor extends AudioWorkletProcessor {
  constructor() {
    super();
    this.prog = null;
    this.old = null;
    this.fade = 1;
    this.tl = new Float32Array(128);
    this.tr = new Float32Array(128);
    this.vizRead = 0;
    this.samples = 0;
    this.lastPost = 0;
    this.busy = 0;
    this.wall = 0;
    this.port.onmessage = (e) => this.onMessage(e.data);
  }

  onMessage(m) {
    if (!m || typeof m !== 'object') return;
    if (m.type === 'program') {
      try {
        const make = new Function('H', 'sr', 'seed', m.source);
        const p = make(H, sampleRate, m.seed || 1);
        for (const [i, v] of m.values || []) if (i >= 0 && i < p.P.length) p.P[i] = v;
        // the new program fades in over the old one (no click when the graph changes)
        this.old = this.prog;
        this.prog = p;
        this.fade = this.old ? 0 : 1;
        this.vizRead = 0;
      } catch (e) {
        this.port.postMessage({ type: 'error', message: String((e && e.message) || e) });
      }
    } else if (m.type === 'set') {
      if (this.prog && m.index >= 0 && m.index < this.prog.P.length) this.prog.P[m.index] = m.value;
    } else if (m.type === 'trigger') {
      if (this.prog && m.index >= 0 && m.index < this.prog.T.length) this.prog.T[m.index] = 1;
    } else if (m.type === 'impacts') {
      const e = this.prog && this.prog.EXT[m.channel];
      if (e) e.push(m.data, m.span || 1 / 60);
    } else if (m.type === 'stop') {
      this.prog = null;
      this.old = null;
    }
  }

  process(inputs, outputs) {
    const out = outputs[0];
    const L = out[0];
    const R = out[1] || out[0];
    const n = L.length;
    if (!this.prog) {
      L.fill(0);
      if (R !== L) R.fill(0);
      return true;
    }
    const t0 = Date.now();
    try {
      this.prog.process(L, R, n);
      if (this.old) {
        if (this.tl.length < n) {
          this.tl = new Float32Array(n);
          this.tr = new Float32Array(n);
        }
        this.old.process(this.tl, this.tr, n);
        for (let i = 0; i < n; i++) {
          this.fade = Math.min(1, this.fade + 1 / 2048);
          const a = Math.sin((this.fade * Math.PI) / 2);
          const b = Math.cos((this.fade * Math.PI) / 2);
          L[i] = L[i] * a + this.tl[i] * b;
          R[i] = R[i] * a + this.tr[i] * b;
        }
        if (this.fade >= 1) this.old = null;
      }
    } catch (e) {
      this.port.postMessage({ type: 'error', message: String((e && e.message) || e) });
      this.prog = null;
      this.old = null;
      L.fill(0);
      if (R !== L) R.fill(0);
      return true;
    }
    this.busy += Date.now() - t0;
    this.samples += n;
    if (this.samples - this.lastPost >= sampleRate * 0.05) {
      const dt = (this.samples - this.lastPost) / sampleRate;
      this.lastPost = this.samples;
      const p = this.prog;
      const m = p.meter;
      // new events of the map since the last post
      const v = p.viz;
      const from = Math.max(this.vizRead, v.w - v.n);
      const cnt = v.w - from;
      const viz = new Float32Array(cnt * 4);
      for (let k = 0; k < cnt; k++) {
        const o = ((from + k) % v.n) * 4;
        viz.set(v.buf.subarray(o, o + 4), k * 4);
      }
      this.vizRead = v.w;
      // keep the map at a few hundred events per second
      v.every = Math.max(1, Math.round(cnt / (dt * 400)));
      this.port.postMessage({ type: 'meters', laeq: m.db(m.a), lzeq: m.db(m.z), peak: m.peak, M: Array.from(p.M), viz, load: this.busy / 1000 / dt }, [viz.buffer]);
      m.peak = 0;
      this.busy = 0;
    }
    return true;
  }
}

// one registration per AudioContext even when several modules (exported sounds) are loaded into it
if (!globalThis.__soundBlueprints) {
  globalThis.__soundBlueprints = true;
  registerProcessor('sound-blueprints', SoundBlueprintsProcessor);
}
