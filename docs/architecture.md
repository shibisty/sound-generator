# Architecture and development

[← Documentation](README.md)

## Packages

The editor is an application around three packages of the blueprintsjs monorepo (`C:\OSPanel6\home\npm\blueprintsjs`):

| Package | What the app takes from it |
|---|---|
| `@blueprintsjs/core` | Graphs (`Blueprint`), `normalizeBlueprint` for imported and saved projects. |
| `@blueprintsjs/editor` | `GraphEditor` (palette, wires, undo, clipboard, theme), `createText` and the editor's own dictionaries. |
| `@blueprintsjs/sound` | The plugin (`createSoundRegistry`: 33 nodes, the `sound` graph type, pin types, categories), `compile`, the runtime `H`, `workletModuleText`, `render` / `loopify` / `encodeWav`, `soundModule`, `WEATHER` / `WEATHER_PRESETS` / `weatherTarget`; `/editor` — the Program tab (`soundEditor()`); `/locales` — ru / uk node texts and diagnostics. |

The package is described in the monorepo: `docs/sound.md` (API), `docs/sound-nodes.md`, `docs/sound-physics.md`.

## Files

```
src/
  main.ts                language, theme, starts the App
  registry.ts            the node registry: createSoundRegistry()
  examples.ts            examples (createSoundGraph) with their weather and states
  states.ts              state channels (as in the material editor) + targets from the weather
  app/
    app.ts               application state, projects, compilation, listening, exports
    audio.ts             AudioContext, worklet from a Blob, spectrum analysis (FFT)
    panel.ts             panel: weather, states, parameters, particle feed, levels
    stage.ts             hit map and spectrum
    feed.ts              test particle feed
    toolbar.ts, tabs.ts, wav-dialog.ts, dialog.ts, log.ts, splitter.ts, projects.ts, settings.ts, bundle.ts, dom.ts
  i18n/                  en / ru / uk of the app: app.*, title.*; node texts and diagnostics come from the package
  theme/                 dark, light, system — shared with the material editor
test/unit/               examples
```

## Pipeline

```
blueprint (JSON) ──compile()──► text: function (H, sr, seed) { …; return { process, P, M, T, EXT, viz, meter } }
                                   │
            ┌──────────────────────┼────────────────────────┐
     AudioWorklet (editor)   render() (WAV, tests)     *.sound.js (particles, web)
            └──── H = runtime of @blueprintsjs/sound — the same text in all three ────┘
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
* **The offline renderer** (`render()`) builds the same program with `new Function` and runs it in blocks of 128
  samples. The WAV export does it in slices of 0.5 s so the page stays responsive.

## Writing a node

Nodes live in `@blueprintsjs/sound`: a node is a `defineNode` definition with a `js(c)` handler (`JsContext`). A new
node either goes into the package (`packages/sound/src/nodes.ts`, plus `node.*`, `desc.*`, `label.*` in its ru / uk
locales and, for new physics, a class in `src/runtime/dsp.ts` followed by `npm run runtime -w packages/sound`) or is
registered by the app next to the plugin:

```ts
// src/registry.ts
import { SOUND, createSoundRegistry } from '@blueprintsjs/sound';
import type { SoundNodeDef } from '@blueprintsjs/sound';

const tremolo: SoundNodeDef = { type: 'sig.tremolo', graph: SOUND, category: 'signal', title: 'Tremolo', /* ports, js(c) */ };
export const registry = createSoundRegistry([tremolo]);   // the sound plugin + extra nodes
```

The full example, the `JsContext` table and the rules for the runtime (no imports, no allocation in `tick`, expensive
settings cached by key or recomputed every N samples) are in the monorepo's `docs/sound.md`.

## Checks

```bash
npm run typecheck    # tsc --noEmit (strict)
npm run lint         # ESLint; in src/app interface text as a literal is an error — only through tr()
npm test             # vitest (Node): every example compiles and renders faster than real time
npm run build        # tsc + vite build → dist/
```

The physics, the compiler, the exports and the Program tab are tested in the monorepo: `npm test -w packages/sound`.
