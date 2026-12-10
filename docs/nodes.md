# Node reference

[← Documentation](README.md)

This reference is generated from the node definitions (`src/nodes.ts` of `@blueprintsjs/sound`), so the names, inputs and defaults match the
code. The physics of each model is described in [physics.md](physics.md). The interface is also available in Russian and
Ukrainian (`?lang=ru`, `?lang=uk`): the node names below are the English originals.

## Pin types and units

* **number** (grey pin) — a value or a signal, evaluated every sample. Sound signals are the pressure at the listener in
  **pascals**. Stereo is a pair of pins, Left and Right. If only Left of a pair is connected, the signal is mono and goes
  to both sides.
* **impacts** (blue pin) — the events of one sample: mass, normal speed, size of the body, position relative to the
  listener (x to the right, −z ahead), height above the ear, liquid or solid, restitution, thinning weight. Impacts come
  from the sources (Rain, Hail, Drips, Leaves in the Wind, Particle Impacts); a Surface and its material turn them into
  sound.
* Units are in the labels: m, m/s, mm/h, Hz, dB, Pa. Distances in metres, time in seconds.
* An input without a wire is typed directly on the node. Settings (drop-downs, names) are in the node's properties on the
  right.
* Nodes with memory (filters, sources, surfaces) create their object once when the program starts and update their
  settings at a control rate, every 32–256 samples. Driving their inputs every sample costs nothing.

## Building a graph

A typical chain:

```
Weather ─► impact source (Rain / Hail / Drips / …) ─► [Split Impacts] ─► Surface (material) ─► Mix ─► Sound Output
           State Channel (Wet / Puddles / Frozen / Snow) ───────────────► state inputs of the Surface
```

* One rain on several surfaces: Split Impacts with the shares of the area (grass 0.75 / path 0.25). Each hit goes to
  exactly one surface, so the total level is kept.
* Hits from different heights are different sources. A canopy overhead is a Rain with Surface height 8–10 m and Cover
  0.8; the gaps are a second Rain with height 0 and cover 0.2.
* Merge Impacts joins streams into one surface: rain and leaves in the wind on the canopy, drops through the gaps and
  drips on the forest floor.
* A sound given at 1 m (an oscillator, noise) becomes a sound at the listener with the Distance node.

## Input

### Weather `in.weather`

The weather at the listener (TerraWeather.state in a game, the Weather panel here). Precipitation is split by its kind.

Outputs: Rain, mm/h · Snow, mm/h · Hail, mm/h · Wind, m/s · Gust, m/s · Wind from, ° · Temperature, °C · Humidity, % · Pressure, hPa · Lightning, /min.

### State Channel `in.state`

A state of the material (Wet, Puddles, Frozen, Snow…), 0..1, by name — the same channels as in the material editor (`uState_<name>`). Set in the States panel, or by the weather.

| Setting | Default | Options |
|---|---|---|
| Channel | Wet |  |

Outputs: Amount · Trend.

### Parameter `in.param`

A named value with a slider in the panel; a game sets it by name.

| Setting | Default | Options |
|---|---|---|
| Name | Amount |  |
| Default | 1 |  |
| Min | 0 |  |
| Max | 1 |  |
| Unit | — |  |

Outputs: Value.

### Value `in.value`

| Input | Type | Default |
|---|---|---|
| Value | number | 1 |

Outputs: Value.

### Trigger `in.trigger`

A pulse: the button in the panel (and `trigger(name)` in a game), or random ones at Rate per second (Poisson).

| Setting | Default | Options |
|---|---|---|
| Name | Strike |  |

| Input | Type | Default |
|---|---|---|
| Rate, /s | number | 0 |

Outputs: Trigger.

### Time `in.time`

Outputs: Seconds.

## Impacts

### Rain `src.rain`

Raindrops on a surface around the listener: Marshall–Palmer sizes for the rate, terminal speed (Atlas 1973), Poisson in time and space. Near disc — every drop at its place; far ring — thinned, the same spectrum and level (Campbell). Surface height: 0 for the ground, the canopy or a roof above.

| Input | Type | Default |
|---|---|---|
| Rate, mm/h | number | 8 |
| Near radius, m | number | 6 |
| Far radius, m | number | 40 |
| Surface height, m | number | 0 |
| Ear height, m | number | 1.7 |
| Cover | number | 1 |
| Events per zone, /s | number | 2500 |

Outputs: Impacts (impacts) · Drops, /(m²·s).

### Hail `src.hail`

Hailstones: exponential sizes (Cheng & English 1983) 5–50 mm, Λ per mm; terminal speed 8.445·D^0.553 (D in cm; Knight & Heymsfield 1983); rate as water equivalent.

| Input | Type | Default |
|---|---|---|
| Rate, mm/h | number | 10 |
| Λ, 1/mm | number | 0.45 |
| Near radius, m | number | 6 |
| Far radius, m | number | 30 |
| Surface height, m | number | 0 |
| Ear height, m | number | 1.7 |
| Cover | number | 1 |
| Events per zone, /s | number | 1500 |

Outputs: Impacts (impacts).

### Drips `src.drips`

Drops falling from leaves, eaves, a roof edge after the rain: one size (3–6 mm from leaf tips), speed √(2gh) up to terminal.

| Input | Type | Default |
|---|---|---|
| Rate, /s | number | 6 |
| Drop, mm | number | 4.5 |
| Fall height, m | number | 4 |
| Radius, m | number | 6 |
| Surface height, m | number | 0 |
| Ear height, m | number | 1.7 |

Outputs: Impacts (impacts).

### Particle Impacts `src.particles`

Impacts sent from outside on a channel: collisions of the particle system, debris, footsteps of a game — position relative to the listener, speed, mass, size, liquid or solid. In the editor: the Particles panel feeds it.

| Setting | Default | Options |
|---|---|---|
| Channel | particles |  |

Outputs: Impacts (impacts).

### Leaves in the Wind `src.foliage`

Leaves knocking together as they flutter (f = St·U/chord) above an onset speed: impacts for a Surface of leaves.

| Input | Type | Default |
|---|---|---|
| Wind, m/s | number | 5 |
| Leaves | number | 3000 |
| Radius, m | number | 12 |
| Canopy height, m | number | 7 |
| Ear height, m | number | 1.7 |
| Onset, m/s | number | 1.5 |
| Leaf mass, g | number | 0.6 |
| Leaf size, m | number | 0.07 |

Outputs: Impacts (impacts).

### Merge Impacts `src.merge`

| Input | Type | Default |
|---|---|---|
| A | impacts | — |
| B | impacts | — |
| C | impacts | — |
| D | impacts | — |

Outputs: Impacts (impacts).

### Split Impacts `src.split`

Sends every hit to one output by the weights — what share of the ground each surface covers (grass, a road, puddles…).

| Input | Type | Default |
|---|---|---|
| Impacts | impacts | — |
| Share A | number | 1 |
| Share B | number | 1 |
| Share C | number | 0 |
| Share D | number | 0 |

Outputs: A (impacts) · B (impacts) · C (impacts) · D (impacts).

## Surface

### Surface `srf.surface`

Turns impacts into sound by the material and its state: contact noise, plate radiation and resonant modes (thin structures), bubbles (water), film splash (wet), knocks (gravel, litter). Water, Ice and Snow are shares of the area: a hit there sounds as a puddle, ice, snow.

| Setting | Default | Options |
|---|---|---|
| Material | Asphalt | Asphalt, Stone, Concrete, Soil, Mud, Grass, Sand, Gravel, Litter, Snow, Ice, Leaves, Metal, Car, Wood, Glass, Tent, Water |

| Input | Type | Default |
|---|---|---|
| Impacts | impacts | — |
| Wetness | number | 0 |
| Water (puddles) | number | 0 |
| Ice | number | 0 |
| Snow cover | number | 0 |
| Gain, dB | number | 0 |

Outputs: Left · Right.

### Bubbles `srf.bubbles`

Running water — a brook, a waterfall, surf: Minnaert bubbles (van den Doel 2005) with a power-law radius distribution (Deane & Stokes 2002).

| Input | Type | Default |
|---|---|---|
| Rate, /s | number | 400 |
| Min radius, mm | number | 0.3 |
| Max radius, mm | number | 6 |
| Exponent | number | 1.5 |
| Excursion | number | 0.02 |
| Distance, m | number | 4 |
| Width | number | 0.6 |

Outputs: Left · Right.

## Wind

### Wind `wind.gusts`

Wind at a height from the 10 m wind: log profile with the roughness, turbulence (Ornstein–Uhlenbeck, time scale L/U) whose intensity comes from the gust factor (G = 1 + 3.5·I) or 1/ln(z/z₀).

| Input | Type | Default |
|---|---|---|
| Wind at 10 m, m/s | number | 5 |
| Gust, m/s | number | 0 |
| Height, m | number | 2 |
| Roughness z₀, m | number | 0.05 |
| Length scale, m | number | 100 |

Outputs: Speed, m/s · Mean, m/s · Turbulence.

### Aeolian Tones `wind.aeolian`

Twigs, branches, wires singing in the wind: vortex shedding at St·U/d, dipole level by Curle (St·ρ·U³·C_L′·l_c / 4cr), many incoherent elements.

| Input | Type | Default |
|---|---|---|
| Wind, m/s | number | 6 |
| Elements | number | 2000 |
| Diameter min, mm | number | 2 |
| Diameter max, mm | number | 25 |
| Element length, m | number | 0.4 |
| Distance min, m | number | 3 |
| Distance max, m | number | 30 |
| Strouhal | number | 0.2 |
| Lift coefficient | number | 0.4 |

Outputs: Left · Right.

### Wind at the Ear `wind.ear`

Turbulent pressure on the head (not radiated sound): C·ρ·I·U², eddies larger than the head and the −5/3 slope above.

| Input | Type | Default |
|---|---|---|
| Wind, m/s | number | 5 |
| Turbulence | number | 0.2 |
| Coefficient | number | 0.02 |
| Shelter | number | 0 |

Outputs: Left · Right.

### Cavity Whistle `wind.whistle`

A bottle, a gap in a frame, a hollow branch: Helmholtz resonance excited when the shedding over the opening (St·U/w) locks in.

| Input | Type | Default |
|---|---|---|
| Wind, m/s | number | 8 |
| Opening width, cm | number | 2 |
| Neck area, cm² | number | 3 |
| Volume, L | number | 0.7 |
| Neck length, cm | number | 3 |
| Level | number | 0.002 |
| Distance, m | number | 2 |

Outputs: Signal.

## Thunder

### Lightning `thd.lightning`

Thunder of a strike: N-waves of a tortuous channel (Ribner & Roy 1982; Few 1986), air absorption, refraction shadow, return strokes; roll texture and clap as in TerraSoundThunder. Rate: strikes per minute (the weather), Trigger: one now.

| Setting | Default | Options |
|---|---|---|
| Roll texture | true |  |

| Input | Type | Default |
|---|---|---|
| Trigger | number | 0 |
| Rate, /min | number | 0 |
| Distance, m | number | 2500 |
| Spread | number | 0.8 |
| Bearing, ° | number | 30 |
| Channel top, m | number | 3000 |
| Energy, J/m | number | 1000000 |
| Tortuosity, ° | number | 16 |
| Segment, m | number | 3 |
| Clap, dB | number | 11 |

Outputs: Left · Right.

## Signal

### Math `sig.math`

| Setting | Default | Options |
|---|---|---|
| Operation | Multiply | Add, Subtract, Multiply, Divide, Power, Minimum, Maximum, Less Than, Greater Than, Absolute, Square Root, Exponent, Log10, Sine, Clamp 0..1, dB → Gain |

| Input | Type | Default |
|---|---|---|
| A | number | 0 |
| B | number | 1 |

Outputs: Value.

### Map Range `sig.maprange`

| Setting | Default | Options |
|---|---|---|
| Clamp | true |  |

| Input | Type | Default |
|---|---|---|
| Value | number | 0 |
| From Min | number | 0 |
| From Max | number | 1 |
| To Min | number | 0 |
| To Max | number | 1 |

Outputs: Value.

### Smooth `sig.smooth`

Follows the input with a time constant (one pole): no clicks when a value jumps.

| Input | Type | Default |
|---|---|---|
| Value | number | 0 |
| Time, s | number | 0.5 |

Outputs: Value.

### Noise `sig.noise`

| Setting | Default | Options |
|---|---|---|
| Colour | White | White, Pink, Brown |

| Input | Type | Default |
|---|---|---|
| Amplitude, Pa | number | 0.02 |

Outputs: Signal.

### Oscillator `sig.osc`

| Setting | Default | Options |
|---|---|---|
| Shape | Sine | Sine, Saw, Square, Triangle |

| Input | Type | Default |
|---|---|---|
| Frequency, Hz | number | 440 |
| Amplitude, Pa | number | 0.02 |

Outputs: Signal.

### Random `sig.random`

A random value between Min and Max, new one Rate times a second (Glide: smooth steps).

| Setting | Default | Options |
|---|---|---|
| Glide | true |  |

| Input | Type | Default |
|---|---|---|
| Rate, /s | number | 0.5 |
| Min | number | 0 |
| Max | number | 1 |

Outputs: Value.

### Filter `sig.filter`

| Setting | Default | Options |
|---|---|---|
| Type | Lowpass | Lowpass, Highpass, Bandpass, Notch, Peak, Lowshelf, Highshelf |

| Input | Type | Default |
|---|---|---|
| Signal | number | 0 |
| Frequency, Hz | number | 1000 |
| Q | number | 0.707 |
| Gain, dB | number | 0 |

Outputs: Signal.

### Delay `sig.delay`

| Input | Type | Default |
|---|---|---|
| Signal | number | 0 |
| Time, s | number | 0.25 |
| Feedback | number | 0 |

Outputs: Signal.

### Stereo Gain `sig.gain`

| Input | Type | Default |
|---|---|---|
| Left | number | 0 |
| Right | number | 0 |
| Gain, dB | number | 0 |

Outputs: Left · Right.

### Mix `sig.mix`

Sum of up to four stereo pairs (a pair with only Left connected is mono: both sides).

| Input | Type | Default |
|---|---|---|
| A Left | number | 0 |
| A Right | number | 0 |
| B Left | number | 0 |
| B Right | number | 0 |
| C Left | number | 0 |
| C Right | number | 0 |
| D Left | number | 0 |
| D Right | number | 0 |

Outputs: Left · Right.

### Pan `sig.pan`

| Input | Type | Default |
|---|---|---|
| Signal | number | 0 |
| Azimuth, ° | number | 0 |

Outputs: Left · Right.

### Distance `sig.distance`

A source given at 1 m heard at a distance: 1/r, the air on the path (ISO 9613-1 for the weather), the travel delay, the direction.

| Setting | Default | Options |
|---|---|---|
| Travel delay | false |  |

| Input | Type | Default |
|---|---|---|
| Signal at 1 m, Pa | number | 0 |
| Distance, m | number | 10 |
| Azimuth, ° | number | 0 |

Outputs: Left · Right.

## Output

### Sound Output `out.sound`

Pressure at the listener, Pa. Full scale: the level that is 0 dBFS (TerraSoundHearing.full_scale_spl, 100 dB SPL by default).

| Setting | Default | Options |
|---|---|---|
| Full scale, dB SPL | 100 |  |

| Input | Type | Default |
|---|---|---|
| Left | number | 0 |
| Right | number | 0 |

