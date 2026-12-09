# Architecture and development

[← Documentation](README.md)

## Files

```
src/
  main.ts                language, theme, starts the App
  types.ts               JsContext, SoundNodeDef, CompileResult, ParamInfo, MeterInfo
  nodes.ts               all nodes: blueprintsjs definitions + js(c) handlers
  compiler.ts            graph → program text
  examples.ts            examples (createBlueprint) with their weather and states
  weather.ts             weather keys, scenarios, "From weather" rules
  states.ts              state channels (as in the material editor) + targets from the weather
  export-module.ts       standalone *.sound.js
  runtime/
    dsp.js               physics and DSP — one file without imports
    worklet.js           AudioWorkletProcessor (appended to the text of dsp.js)
    program.ts           the program on the main thread: offline render, loop, WAV
  app/
    app.ts               application state, projects, compilation, listening, exports
    audio.ts             AudioContext, worklet from a Blob, spectrum analysis (FFT)
    panel.ts             panel: weather, states, parameters, particle feed, levels
    stage.ts             hit map and spectrum
    feed.ts              test particle feed
    toolbar.ts, tabs.ts, wav-dialog.ts, dialog.ts, log.ts, splitter.ts, projects.ts, settings.ts, bundle.ts, dom.ts
  i18n/                  en / ru / uk: app.*, diag.*, warn.*, node.*, desc.*, label.*, cat.*, meter.*, title.*
  theme/                 dark, light, system — shared with the material editor
test/unit/               physics, compiler, examples, export, dictionaries
```

## Pipeline

```
blueprint (JSON) ──compile()──► text: function (H, sr, seed) { …; return { process, P, M, T, EXT, viz, meter } }
                                   │
            ┌──────────────────────┼────────────────────────┐
     AudioWorklet (editor)   program.ts (WAV, tests)   *.sound.js (particles, web)
            └────── H = dsp.js — the same file in all three ─┘
```

* **The compiler** walks the graph depth-first from the Sound Output. Every node is emitted once (a shared sub-graph is
  not computed twice); loops are broken with a warning. A node returns JS expressions for its outputs. When more than
  one wire reads an output, the expression is kept in a `const`. Objects (`c.obj`) are created when the program starts;
  lines (`c.line`) run every sample in dependency order.
* **Program inputs** are the array `P`: the weather (temperature, humidity and pressure always, since the air depends on
  them), state channels (amount and trend) and parameters. `T` holds the triggers, cleared by the first sample of a
  block. `M` holds the panel's meters, written on the last sample of a block. `EXT` holds the queues of outside impacts
  by channel.
* **The output** is the L/R pressure in pascals. It passes the sound level meter (`H.Meter`: LZeq, LAeq with A-weighting
  by IEC 61672, peak) and is divided by the full-scale pressure.
* **The worklet** takes the messages `program`, `set`, `trigger`, `impacts`, `stop`. A new program fades in over the old
  one (a crossfade of about 43 ms), so editing the graph does not click. Every 50 ms the worklet posts `meters`: levels,
  meters, new hits for the map (a sample of about 400 per second at most) and the load.
* **The offline renderer** (`program.ts`) builds the same program with `new Function` and runs it in blocks of 128
  samples. The WAV export does it in slices of 0.5 s so the page stays responsive.

## Writing a node

A node is a `defineNode` definition with a `js(c)` handler:

```ts
// src/nodes.ts
const tremoloNode = def({
  type: 'sig.tremolo',
  category: 'signal',
  title: 'Tremolo',
  description: 'Amplitude modulation by a sine.',
  ports: {
    inputs: [sig('Signal', 'Signal'), num('Rate', 'Rate, Hz', 5), num('Depth', 'Depth', 0.5)],
    outputs: [on('Signal', 'Signal')],
  },
  js(c) {
    const osc = c.obj('trem', 'new H.Osc(sr)');                       // made once
    const m = c.tmp('m');
    c.line(`const ${m} = 1 - (${c.in('Depth')}) * (0.5 + 0.5 * ${osc}.tick(0, ${c.in('Rate')}));`); // every sample
    return { Signal: `(${c.in('Signal')}) * ${m}` };
  },
});
// …and add it to NODES
```

Then:

1. add `node.sig.tremolo`, `desc.sig.tremolo` and `label.*` for the new labels to `ru.json` and `uk.json`. The dictionary
   test checks `node.*` for every node;
2. if new physics is needed, write a class in `dsp.js` and return it from `H`. Rules: no imports, no memory allocation in
   `tick`, and settings that are expensive to recompute are cached by key (like `Biquad.set`, `Surface.set`) or
   recomputed every N samples (`if ((i & 63) === 0) …`).

What `JsContext` offers (`src/types.ts`):

| Method | What it does |
|---|---|
| `in(pin)` | Expression of an input: the wire's source or the literal on the node (a number, `true`). For impacts — the stream object or `H.NONE`. |
| `linked(pin)`, `used(pin)` | Whether an input is connected; whether anything reads an output. |
| `prop(id)` | A node setting or its default. |
| `obj(hint, ctor)` | An object made when the program starts; `ctor` can use `sr`, `rng`, `air`, `viz`, `H`. |
| `state(hint, init)`, `tmp(hint)` | A variable kept between samples; a fresh local name. |
| `line(code)` | A statement run every sample before the node's outputs. |
| `param(name, def, min, max, unit)` | A parameter of the panel and the game. |
| `weather(key)` | A weather value by a `WEATHER` key. |
| `channel(name)` | A state channel: `{ amount, trend }`. |
| `trigger(name)` | A pulse: 1 for one sample. |
| `meter(label, expr, unit)` | A meter for the Levels section (the label is translated through `meter.<label>`). |
| `ext(channel)` | A queue of outside impacts (`H.External`). |
| `warn(code, params)` | A warning on the node (codes — `NodeWarningCode`, texts — `warn.*`). |

Impacts between nodes are an `H.Impacts` object: array fields `m, v, D, x, z, dh, e, liq, tau, w, kind` and the count `n`
for the current sample. A source resets `n` at the start of its `tick` and adds events with `push`. A consumer reads
`0…n−1` in the same sample.

## Checks

```bash
npm run typecheck    # tsc --noEmit (strict; dsp.js through allowJs)
npm run lint         # ESLint; in src/app interface text as a literal is an error — only through tr()
npm test             # vitest (Node)
npm run build        # tsc + vite build → dist/
```

| Test | What it checks |
|---|---|
| `physics.test.ts` | ISO 9613-1 against the standard's table; the kinetic energy of the drops against the empirical one; calibration of rain on asphalt (52–58 dB(A)); level growing with the rate; absorption by snow; the Minnaert frequency; thunder at 1.5 km: arrival time r/c and level. |
| `compiler.test.ts` | Diagnostics (no output, bad literal); output calibration (a 0.2 Pa sine → 77 dB SPL, digital peak 0.141); registration of weather, channels, triggers and outside impacts; complete dictionaries. |
| `examples.test.ts` | Every example compiles without errors and runs faster than real time; the levels are printed to the console. |
| `export.test.ts` | The worklet text parses; `*.sound.js` imports as a module and lists its inputs; WAV header and loop length. |
