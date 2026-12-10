# Weather, states, parameters, particles

[← Documentation](README.md)

The panel under the toolbar sets everything the graph gets from outside. In the game the same values come from
`TerraWeather`, from the terrain and from the particle system. The values are saved with the project and go into the
`*.sound.json` export.

![The listening panel](images/06-panel-states.png)

## Weather

The keys are those of `TerraWeather.state` (`addons/terra_weather`), so a game can pass them as they are.

| Key | Panel | Units | Note |
|---|---|---|---|
| `precip` | Precipitation | mm/h | water equivalent |
| `precip_kind` | Kind | 0 / 1 / 2 | rain / snow / hail. `TerraWeather` gives a string `"rain"`, `"snow"`, `"hail"`; the module converts it |
| `wind` | Wind at 10 m | m/s | |
| `gust` | Gusts | m/s | the Wind node takes the turbulence intensity from it |
| `wind_dir` | Wind from | ° | |
| `temp` | Temperature | °C | air: absorption, speed of sound; "From weather" rules |
| `rh` | Humidity | % | 0…1 in `TerraWeather`; the module turns values ≤ 1 into per cent |
| `pressure` | Pressure | hPa | air, bubble frequency |
| `lightning` | Lightning | strikes per minute | rate of the Lightning node |

The **Weather** node hands these values out on its outputs and splits precipitation by kind: "Rain, mm/h" is non-zero
only when the kind is rain. Temperature, humidity and pressure **always** set the program's air, even without a Weather
node.

**Scenarios**: calm, drizzle, rain, downpour, thunderstorm, hail, snow, gale, frost. A scenario sets the values; moving a
slider afterwards turns it into "Custom". The line "Air: …" shows the speed of sound and the absorption at 4 and 8 kHz
for the current weather: in cold dry air high frequencies die out noticeably faster.

## Surface states

The **State Channel** node reads a named channel 0…1 and its trend. These are the same channels as in the material editor
(`uState_<name>` / `uTrend_<name>`): in the game one wetness value drives both the material and the sound.

In the panel every channel has:

* **Target** — where the value goes;
* **In / Out, s** — time of a full rise and fall (wetting is quick, drying slow);
* a bar of the current value with ▲ or ▼, and ⇥ to jump to the target;
* **Auto** — the channel wanders by itself (a small weather loop);
* **From weather** — the target follows simple rules by the channel's name (`weatherTarget` of `@blueprintsjs/sound`):

| The name contains | Target |
|---|---|
| `puddle`, `water` | while it rains, `precip / 15` (full puddles at 15 mm/h), otherwise 0 |
| `wet` | 1 while it rains (not snows) |
| `dry` | the opposite of "wet" |
| `frozen`, `ice` | 1 below 0 °C |
| `snow` | 1 while it snows below +1 °C; 0 above +2 °C; in between it stays as it was |

The rules also recognize the Russian and Ukrainian words for the same states, so channels named in those languages work
too.

The default names are `Wet`, `Puddles`, `Frozen` and `Snow`, with these times:

| Channel | In, s | Out, s |
|---|---|---|
| Wet | 40 | 900 |
| Puddles | 300 | 1800 |
| Frozen | 600 | 600 |
| Snow | 900 | 1800 |

These rules are for listening in the editor, not a model of the ground. In the game pass the terrain's values
(`TerraTerrain.wetness`, `puddle`, `snow`) with `sound.state(name, amount, trend)`.

The example "Street in the rain" shows how states sound: lower the temperature below zero and, after Frozen's "In" time,
the puddles start sounding like ice. Switch on snow and the hits turn dull.

## Parameters and triggers

* **Parameter** — a named number with a slider (minimum, maximum, unit). In the game: `sound.param(name, value)`.
  Example: `Flow` in the Brook.
* **Trigger** — a pulse one sample long: a button in the panel or `sound.trigger(name)`. If the "Rate, /s" input is
  above 0, pulses also arrive as a Poisson stream. Example: `Strike` in the Thunderstorm.

## Particle feed

If the graph has a Particle Impacts node, the **Particle feed** section appears: a small simulation that sends impacts
the way the particle system or a game would. Bodies are released at a height above random points around the listener
and fall under gravity. Drops do not exceed their terminal velocity. The size comes from the mass (a sphere of water or
stone).

| Setting | Default |
|---|---|
| Particles per second | 60 |
| Drop height | 6 m |
| Radius | 5 m |
| Mass | 0.05 g (a drop of about 4.6 mm) |
| Liquid | yes |

The impacts of a frame are packed 8 numbers each and sent to every channel of the Particle Impacts nodes; the format is
in [export](export-and-integration.md#impact-format).

## Levels

The **Levels** section shows the nodes' meters: drop flux on the surface, the real number of drops in the near disc,
wind at the listener, the number of leaf knocks, the distance to the last strike. If a node has its own title, it is
added after "·". Click a line to jump to its node.
