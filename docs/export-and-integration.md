# Export and game integration

[← Documentation](README.md)

| Button | File | Purpose |
|---|---|---|
| Export / Import | `*.sound.json` | The project: the graph and its listening settings (weather, states, parameters, particle feed). Format `sound-blueprints`, version 1; a bare blueprint imports too. |
| WAV… | `*.wav`, `*_loop.wav` | Offline render with the current weather and states: loops for `TerraSoundBank`. |
| JS module | `*.sound.js` | Standalone: the runtime, the program and an AudioWorklet host. For the particle system, a web game, any page with Web Audio. |
| Copy JS | clipboard | The program text (the same as the Program tab). |

## WAV

![Render to WAV](images/10-wav.png)

* 48 kHz, stereo, 16-bit PCM — Godot imports it without questions.
* The sound is warmed up for 1 s before recording, so reverberant parts and filters settle.
* **Seamless loop**: the render is the length + min(3 s, length/4), then the tail is crossfaded into the start with
  equal-power curves. Both ends are uncorrelated noise-like signals, so the level does not dip at the seam.
* After the render a line shows the name, the length, the LAeq of the whole file and the peak in dBFS. A peak above
  0 dBFS means clipping: raise the full scale of the Sound Output. For thunderstorms use 120–125 dB SPL.
* If the particle feed is on, it goes into the render too.

### A layer for TerraSoundBank

`TerraSoundBank` keeps rules of the form "event → layers by ranges of its strength". To build physical rain instead of
recordings:

1. Open the example "Street in the rain" or your own graph.
2. Render loops at several rates, for example 2, 8, 25 and 60 mm/h, 30 s each, with "loop" ticked.
3. In Terra's Sound dock add a `rain` rule and put the files into layers by the strength of the event. The rain strength
   in `TerraSoundscape` is `TerraRain.rain × 100 %`, not mm/h, so choose the layer boundaries (for example 0–20, 20–50,
   50–80, 80–100 %) to match your `TerraRain` scale.

The level in the WAV is calibrated: 0 dBFS = the full scale of the Sound Output (100 dB SPL by default, like
`TerraSoundHearing.full_scale_spl`). With the bank's volume at 0 dB, rain in the game plays at the same level as in the
editor.

## JS module

```js
import { createSound, PARAMS, TRIGGERS, STATE_CHANNELS, IMPACT_CHANNELS, FULL_SCALE_DB_SPL } from './street.sound.js';

const ctx = new AudioContext({ latencyHint: 'playback' });
const sound = await createSound(ctx, { seed: 1 });
sound.node.connect(ctx.destination);

sound.weather(terraWeather.state);   // TerraWeather.state keys; precip_kind as a string and rh 0…1 are fine
sound.state('Wet', 0.8, 0.2);        // a state channel: amount and trend
sound.param('Flow', 1.4);            // a Parameter node
sound.trigger('Strike');             // a Trigger node
sound.impacts('particles', packed, 1 / 60); // the impacts of a frame, spread over 1/60 s
sound.impact('particles', { x: 1, y: -1.7, z: -2, speed: 7, mass: 3e-5 }); // one impact
sound.onMeters((m) => console.log(m.laeq, m.lzeq, m.peak, m.load));
```

* The module carries the text of the runtime and of the processor (`workletModuleText()` of `@blueprintsjs/sound`). The AudioWorklet is loaded from a Blob URL once per
  `AudioContext`. Several sounds in one context work: the processor is registered once.
* `PARAMS` lists the program's inputs: `{kind: 'param' | 'weather' | 'state' | 'trend', name, index, default, min, max,
  unit}`. Unknown names are silently ignored.
* The output is stereo; the digital level is calibrated by `FULL_SCALE_DB_SPL`.

### Impact format

8 numbers per impact relative to the **listener**: y up, x to the right, −z ahead, metres.

| # | Field | Units |
|---|---|---|
| 0 | x | m |
| 1 | y — height of the hit above the ear (the ground is usually −1.7) | m |
| 2 | z | m |
| 3 | speed into the surface (normal) | m/s |
| 4 | mass | kg |
| 5 | size of the body | m |
| 6 | liquid (1) or solid (0) | |
| 7 | restitution | 0…1 |

A batch `impacts(channel, data, span)` is spread over `span` seconds, so 100 hits of one frame do not merge into a
click. The channel must match the "Channel" setting of the Particle Impacts node.

## Particle system

`particles-sytem` has everything needed for sound (its interface is in Russian; English names are in brackets):

* **🔊 Звук…** (Sound…) in the header loads a `*.sound.js`. The `AudioContext` is created on the button click; the listener is
  the camera.
* The **Звук удара** block (Impact sound; category «Обновление», Update; put it in «При столкновении», On collision) sends the hit: position, speed into the
  surface, mass (kg; 3·10⁻⁵ by default — a drop of about 3.9 mm), size (0 — a sphere of water or stone of that mass),
  liquid, restitution and a chance.
* The impact speed is taken from the particle attribute `vimp`. The collision writes it **before the bounce**, because
  after the bounce with `bounce = 0` the normal speed is already zero.
* `World.soundImpact` turns the position into the listener's frame (rotation by the camera's yaw) and collects the hits
  of a step. At the end of the step it sends the batch over the step interval.
* The presets «Дождь» (Rain) and «Дождь над водой» (Rain over water) already have the block.

Workflow: in the sound editor open the example "Particle impacts on a surface", choose the material and the states,
press **JS module**. In the particle editor open a rain preset and load the file with **🔊 Звук…**.

## Godot / Terra

For now sound reaches the engine **through WAV loops** (`TerraSoundBank` → `TerraSoundscape`). Live synthesis in the
game is the next step. What is ready for it:

* The compiler emits simple code: objects, `tick` calls, the arrays `P` / `M` / `T`. The same output can be generated
  for C++.
* Inside the sample loop the runtime allocates no memory (except when composing a thunder strike): it is classes with
  fields and `Float64Array`. It can be rewritten in C++ one to one, for example in `terracore` as a custom
  `AudioStream` / `AudioStreamPlayback`.
* Channels and keys match `TerraWeather.state` and the states of the terrain and materials. The link is the same calls:
  `weather`, `state`, `impacts`.
* The editor does not reproduce the space (AU3 reverb and AU4 convolution in `TerraSoundEnv`, paths and terrain in
  `TerraSoundPaths`): in the game that is the engine's job. Sound from the editor is the "dry" sound at the listener,
  with air and delays.
