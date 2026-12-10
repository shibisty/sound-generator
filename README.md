# Sound Blueprints — physical sounds of nature from node graphs

A node-based sound editor modelled on the material editor (`../material-editor`): the same graph editor
([`@blueprintsjs/editor`](https://www.npmjs.com/package/@blueprintsjs/editor)), projects as tabs, themes, languages
(en / ru / uk). The nodes, the compiler and the physics are the
[`@blueprintsjs/sound`](https://github.com/shibisty/blueprintsjs/tree/main/packages/sound) package of the blueprintsjs
monorepo; this repository is the application around it. The
graph compiles not to GLSL but to a JavaScript program that **synthesizes sound from physics**: rain, hail, drips, wind,
thunder and a brook are not played back from recordings. The sound comes from events (a drop of such a size landed
there at such a speed), from the material of the surface and its state (wet, puddles, ice, snow), and from the weather:
temperature, humidity and pressure set the air.

![Rain in the forest: graph, hit map, spectrum, weather and states](docs/images/01-overview.png)

| | |
|---|---|
| ![Thunderstorm: a lightning strike](docs/images/03-storm.png) | ![Street: puddles, ice and snow as surface states](docs/images/05-street-states.png) |
| Thunderstorm over a meadow: rain on grass and a path, wind at the ear, a lightning strike 3 km away | Street in the rain: wetness, puddles, ice and snow are state channels, as in the material editor |
| ![Particle impacts](docs/images/07-particles.png) | ![Winter wind](docs/images/08-winter.png) |
| Particle impacts: collisions of falling bodies, as the particle system sends them | Winter wind: aeolian tones of wires and branches, a whistling bottle |
| ![The Surface node](docs/images/12-node-surface.png) | ![The generated program](docs/images/09-javascript.png) |
| The Surface node: a material and its state | The graph compiles to JavaScript that is evaluated every sample |

**Documentation** is in [docs/](docs/README.md): [getting started](docs/getting-started.md) ·
[node reference](docs/nodes.md) · [physical models](docs/physics.md) ·
[weather and states](docs/weather-and-states.md) · [export and game integration](docs/export-and-integration.md) ·
[architecture and development](docs/architecture.md).

```bash
# the blueprintsjs monorepo next to this folder (C:\OSPanel6\home\npm\blueprintsjs), built once:
(cd ../../../npm/blueprintsjs && npm install && npm run build -w packages/core -w packages/editor -w packages/sound)

npm install
npm run dev        # http://localhost:5190  (?lang=en | ru | uk)
npm test           # every example compiles and renders faster than real time
npm run build      # type check + build into dist/
```

`@blueprintsjs/core`, `@blueprintsjs/editor` and `@blueprintsjs/sound` are linked from the local monorepo
(`file:../../../npm/blueprintsjs/packages/…`) so the app and the package use one copy of the core and the editor. After
`@blueprintsjs/sound` is published they become ordinary `^1.0.x` dependencies. A change in the package needs
`npm run build -w packages/sound` in the monorepo (or `vite build --watch` there).

The first start opens the example "Rain in the forest". **▶ Listen** starts the sound. The other scenes are in the
**Examples…** menu.

## How it works

| Layer | Where | What it does |
|---|---|---|
| Physics | `@blueprintsjs/sound`: `src/runtime/dsp.ts` | All models (plain JS without dependencies), run by the editor's AudioWorklet, the offline renderer (WAV, tests) and the exported module. |
| Nodes | `@blueprintsjs/sound`: `src/nodes.ts`, `src/plugin.ts` | `defineNode` nodes + `js(c)`: the handler returns JS expressions per sample and creates objects of the runtime `H`. The plugin adds the `sound` graph type, pin types and categories. |
| Compiler | `@blueprintsjs/sound`: `src/compiler.ts` | Graph → the body of `(H, sr, seed) → { process(L, R, n), P, M, T, EXT }`. Every node is emitted once, in dependency order. |
| Sound | `@blueprintsjs/sound`: `src/runtime/worklet.js`; `src/app/audio.ts` | AudioWorklet. A new program fades in over the old one after a graph edit (no click). The spectrum is computed in third octaves. |
| Editor | `@blueprintsjs/editor` + `soundEditor()` | The graph editor; the Program tab comes from `@blueprintsjs/sound/editor`. |
| Panel | `src/app/panel.ts`, `src/states.ts` | Weather (`TerraWeather.state` keys), state channels (like `uState_*` of the material editor), parameters, triggers, particle feed. |

Units: sound is the pressure at the listener **in pascals**, distances are in metres. The **Sound Output** node turns
pascals into digital samples by its "full scale" (100 dB SPL = 0 dBFS by default, like
`TerraSoundHearing.full_scale_spl`), so LAeq / LZeq on screen are real dB SPL.

![The map of hits around the listener and the third-octave spectrum](docs/images/02-stage-forest.png)

## Nodes

**Impacts** (pin type `impacts`) are a stream of events "what hit what": mass, normal speed, size, position relative to
the listener (x to the right, −z ahead), height above the ear, liquid or solid, restitution.

| Node | Model |
|---|---|
| *Rain* | Marshall–Palmer size distribution (Λ = 4.1·R^−0.21), N₀ normalized so the drops carry exactly the given mm/h. Terminal velocity — Atlas 1973. Drops fall as a Poisson process in time and space. In the near disc every drop lands at its own place; the far ring is thinned with the weight √(rate/cap), which by Campbell's theorem keeps the spectrum and level. Sizes are drawn by importance (∝ flux × √energy) and weighted back to stay unbiased. |
| *Hail* | Exponential distribution 5–50 mm (Cheng & English), speed 8.445·D^0.553 (Knight & Heymsfield), ice, e = 0.5. Contact time by Hertz. |
| *Drips* | Drops of one size from leaves and eaves, speed √(2gh), but not above the terminal velocity. |
| *Particle Impacts* | Impacts from outside: collisions of the particle system, a game. In the editor the Particle feed panel provides them. |
| *Leaves in the Wind* | Flutter at St·U/chord above an onset speed; the leaves knock into each other. |
| *Merge / Split Impacts* | Split — by the shares of the area (grass / road / puddles…). |

**Surface** turns impacts into sound. The material is one of: asphalt, stone, concrete, soil, mud, grass, sand, gravel,
forest litter, snow, ice, leaves, metal roof, car, wood, glass, tent, water. The state inputs *Wetness*,
*Water (puddles)*, *Ice* and *Snow cover* are shares of the area: a hit in a puddle sounds like water, in a frozen puddle
like ice, in snow like snow. The sound of one hit is made of:

* **contact noise**: the energy η·½mv² is radiated into the half-space (into the full sphere if the surface is above the
  ear). The waveform is the derivative of a Gaussian with the contact time D/v for a drop or by Hertz for a solid, plus
  the compliance of the surface. Porous surfaces add a low-pass;
* **thin structures**: a point force on an infinite plate below coincidence gives p(t) = ρ₀F(t)/(2π·d·m″) (Cremer &
  Heckl, Heckl 1959). A small plate short-circuits the air at its edges, modelled by a high-pass at c/(2πa). Resonant
  modes follow SEA: the energy E = Re(Y)·∫F²dt, Y = 1/(8√(D·m″)), limited by the impedance match; radiated share
  η_rad/(η_rad + η_int); f_mn from the simply supported plate formula, 20 modes per sheet over the whole band;
* **water**: the Minnaert bubble (f ≈ 3.26/a). Regular entrainment for 0.8–1.1 mm drops (Pumphrey & Crum, Prosperetti &
  Oguz) gives the 14–16 kHz peak; large drops entrain bubbles irregularly. Damping and rising pitch by van den Doel 2005;
* **a wet film** gives a splash burst; gravel, litter and grass give secondary knocks.

Every hit is written ahead into a stereo buffer, delayed by d/c, with 1/d spreading and the air low-pass of its own path.

**Air** follows ISO 9613-1 for the weather's temperature, humidity and pressure (`Air`). The cut-off of the one-pole
low-pass is where the loss on the path is 3 dB, as in `TerraSoundThunder`.

**Wind**:

* *Wind* — log profile from the 10 m wind, Ornstein–Uhlenbeck turbulence. The intensity comes from the gusts
  (G = 1 + 3.5·I, Wieringa) or equals 1/ln(z/z₀);
* *Aeolian Tones* — vortex shedding at St·U/d, dipole level by Curle, incoherent elements. No tone below Re ≈ 47;
* *Wind at the Ear* — pseudo-sound C·ρ·I·U²;
* *Cavity Whistle* — a Helmholtz resonator locked in by the shedding.

**Lightning** is the `TerraSoundThunder` model as a node: N-waves of a tortuous channel (Ribner & Roy, Few),
directivity, refraction shadow, return strokes, roll texture and clap. It is composed in slices inside the audio thread
while the sound travels to the listener.

**Bubbles** — a brook, a waterfall, surf: Minnaert bubbles with a power-law radius distribution (Deane & Stokes).

**Signal**: math, map range, smooth, noise, oscillator, random, filter (RBJ), delay, mix, pan, *Distance* (1/r + air +
delay). **Input**: *Weather*, *State Channel*, *Parameter*, *Trigger*, *Time*.

### What is physics and what is tuned

Tuned numbers are marked *assumption* in the runtime (`packages/sound/src/runtime/dsp.ts`). The main ones:

* η (the share of the kinetic energy of a hit that goes into contact noise) is tuned to levels: 10 mm/h of rain on
  asphalt gives ≈ 55 dB(A) at 1.7 m, 1 mm/h ≈ 43, 50 mm/h ≈ 63. This is pinned by the tests of `@blueprintsjs/sound`;
* `couple` of light compliant structures (leaves, litter, tent) is the share of the modes' SEA energy that the structure
  really gets from a drop: the drop spreads instead of pushing the leaf like a solid. With full transfer a canopy came
  out at 89 dB(A), which is too loud;
* ε and the transfer through the water surface of a bubble — `BUBBLE` in the runtime;
* the radiation efficiency below coincidence (√(f/f_c)) and the dipole correction for small plates are rough forms, not
  the Maidanik curve;
* in the models of leaf flutter, wind at the ear and the cavity whistle the coefficients set the levels, not the form.

## The panel: weather, states, particles

* **Weather** — a scenario (calm, drizzle, rain, downpour, thunderstorm, hail, snow, gale, frost) and the values. The
  keys are those of `TerraWeather.state`: `precip`, `precip_kind`, `wind`, `gust`, `wind_dir`, `temp`, `rh`, `pressure`,
  `lightning`. Under the sliders: the speed of sound and the absorption at 4 and 8 kHz.
* **Surface states** — the channels the graph reads (Wet, Puddles, Frozen, Snow…), with the same target, rise and fall
  as in the material editor. **From weather** switches on simple rules: wet while it rains, puddles by the rate, ice
  below 0 °C, snow while it snows. In the game the values come from the terrain: `wetness`, `puddle`, `snow`.
* **Parameters and triggers** — the *Parameter* and *Trigger* nodes (for example a lightning strike on a button).
* **Particle feed** — a small simulation for the *Particle Impacts* node: bodies fall on the ground around the listener.

The map shows the hits around the listener over the last seconds: blue — rain, white — hail, cyan — drips, orange —
particles, green — leaves, yellow — lightning. On the right is the third-octave spectrum in dB SPL.

## Export

* **Export / Import** — the project (`*.sound.json`): the graph and its listening settings.
* **WAV…** — offline render with the current weather and states (16-bit, 48 kHz). With "loop" the end crossfades into
  the start (equal power), giving a ready layer for `TerraSoundBank` (a rule → layers by the event's strength), for
  example rain at 2, 8, 25 and 60 mm/h.
* **JS module** (`*.sound.js`) — standalone: the runtime, the program and an AudioWorklet host.

```js
import { createSound } from './rain.sound.js';
const sound = await createSound(audioContext);
sound.node.connect(audioContext.destination);
sound.weather(terraWeatherState);          // TerraWeather.state keys (rh 0…1 and precip_kind as a string are fine)
sound.state('Wet', 0.8);                   // a state channel of the material
sound.trigger('Strike');
sound.impacts('particles', packed, 1 / 60); // impacts of a frame: [x, y, z, speed, mass, size, liquid, e]…
```

The particle system (`particles-sytem`) loads such a module with the **🔊 Звук…** (Sound…) button. The **Звук удара**
(Impact sound) block in the «При столкновении» (On collision) event sends the hit with its position relative to the
camera, the speed into the surface (the `vimp` attribute, written by the collision), the mass and the size. The presets
«Дождь» (Rain) and «Дождь над водой» (Rain over water) already have the block: export the example "Particle impacts on a
surface" as a JS module and load it there.

## What's next

* **Godot.** For now the engine gets WAV loops (`TerraSoundBank`). Live synthesis in the game needs the runtime and the
  compiler's output ported to C++ — for example into `terracore`, as an `AudioStreamGenerator` or a custom
  `AudioStream`. The compiler emits simple code (objects, `tick`, arrays), so it can generate C++ as well.
* The editor does not reproduce reverberation and space (AU3/AU4, `TerraSoundEnv`): in the game the engine does it.

## Checks

| Command | What |
|---|---|
| `npm run typecheck`, `npm run lint` | TypeScript (strict), ESLint. |
| `npm test` | Every example compiles without errors and renders faster than real time. |
| `npm test -w packages/sound` (in the monorepo) | ISO 9613-1 against the standard's table; the kinetic energy of the drops against the empirical rain KE; calibration of rain levels; absorption by snow; the Minnaert frequency; delay and level of thunder at 1.5 km; output calibration (a 0.2 Pa sine → 77 dB SPL); module and WAV export; the Program tab. |
