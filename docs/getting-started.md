# Getting started

[← Documentation](README.md)

## Running

```bash
# once: build @blueprintsjs/core, editor and sound in the blueprintsjs monorepo next to this folder
(cd ../../../npm/blueprintsjs && npm install && npm run build -w packages/core -w packages/editor -w packages/sound)

npm install
npm run dev          # http://localhost:5190
```

The interface language comes from `?lang=en` (`ru`, `uk`), from the saved choice or from the browser's languages. The
first start opens the example "Rain in the forest". Projects are kept in the browser's IndexedDB. If the tab is closed
right after an edit, the unsaved copy goes to localStorage and is picked up on the next start.

Sound starts with **▶ Listen**: browsers allow audio only after a user action.

## The window

![Overview](images/01-overview.png)

| Area | What is there |
|---|---|
| Tabs at the top | Projects. Double-click or F2 renames, × deletes, + makes a new sound: Weather → Rain → Surface → Output. |
| Left | The block palette by category, with search at the top. Add a block by dragging it, right-clicking the canvas or pressing Tab. |
| Graph | The graph itself. The **Program** tab shows the generated program. |
| Right of the graph | Properties of the selected node: description, settings, inputs. With nothing selected, the controls help. |
| View (top right) | The map of hits around the listener and the third-octave spectrum. |
| Toolbar | Listen / Stop, monitor volume, examples, WAV, JS module, Copy JS, project export and import, theme, language. |
| Listening panel | Weather, surface states, parameters and triggers, particle feed, levels. |
| Log at the bottom | Compiler errors and warnings. Click a line to jump to its node. |

### The view: map and spectrum

![Hit map and spectrum](images/02-stage-forest.png)

* **Map**: hits of the last three seconds seen from above. The listener is the triangle and faces up (−z). The scale is
  logarithmic, with rings at 1, 5, 10, 25 and 50 m. Colours: blue — rain, white — hail, cyan — drips, orange — outside
  impacts (particles), green — leaves, yellow — lightning. A dot's size follows the hit's level at the listener. Dense
  rain is shown as a sample of a few hundred hits per second.
* **Spectrum**: third-octave levels from 25 Hz to 16 kHz in dB SPL. The digital signal is converted back to pascals with
  the full scale of the Sound Output node.
* **LAeq / LZeq**: equivalent level over the last second, A-weighted and unweighted. **Peak**: the maximum over 50 ms.
  **Load**: the share of real time the AudioWorklet spends computing (100 % is the limit).

### A node close up

![The Surface node and its properties](images/12-node-surface.png)

Inputs without a wire are edited on the node itself: a number, `1e-3`, `0,5`, `true` / `false`. A value that cannot be
read is reported in the log ("Cannot read …") and counts as zero. Impacts pins (blue) connect only to impacts, numbers
only to numbers.

## A first sound in five minutes

1. Press **+**. A graph Weather → Rain → Surface → Sound Output appears.
2. Press **▶ Listen**. This is rain on asphalt at 8 mm/h, about 55 dB(A) at the listener.
3. In the Weather panel pick the scenario "Downpour": the level rises and the spectrum shifts.
4. Set the Surface's material to "Metal" and the Rain's "Surface height" to 3 m. Now you are under a tin roof.
5. Under "Surface states", wait for Wet and Puddles to reach their targets, or press ⇥. Go back to asphalt: part of the
   hits now land in puddles and sound like bubbles.

Every node is described in the [node reference](nodes.md); why it sounds the way it does is in [physics](physics.md).

## Examples

**Examples…** opens an example as a new project with its own weather and states.

| Example | What it shows |
|---|---|
| Rain in the forest | Drops on the canopy (leaves) and through the gaps (forest floor), drips from the leaves by wetness, leaves and twigs in the wind. |
| Rain on a metal roof | The resonant modes of a steel sheet overhead, drips from the eaves into a puddle by the door. |
| Thunderstorm over a meadow | Rain on grass and on a path with puddles, wind at the ear, lightning at the weather's rate and a "Strike" button. |
| Street in the rain | Asphalt where puddles, ice and snow are switched on by states; a car roof next to the listener. |
| Hail on a car | Hailstones on the asphalt and on the car body, gusts of wind. |
| Winter wind | Power lines and bare branches (aeolian tones), a whistling bottle, wind at the ear. |
| Brook | Bubbles of a riffle and a weir, the Flow parameter; rain on the water when it rains. |
| Particle impacts on a surface | The Particle Impacts node fed with collisions of falling bodies by the Particle feed panel. |

![Thunderstorm over a meadow: a lightning strike](images/03-storm.png)

![Street: puddles, ice and snow as surface states](images/05-street-states.png)

![Winter wind](images/08-winter.png)

![Particle impacts](images/07-particles.png)

![Light theme, brook](images/11-light-brook.png)

## The generated code

The **Program** tab above the graph shows the program the AudioWorklet runs. Every node is marked with a comment
holding its id and title; a click on such a line selects the node in the graph. **Copy JS** puts this text on the
clipboard.

![The generated program](images/09-javascript.png)

## Graph controls

The controls are the same as in the material editor, they come with `@blueprintsjs/editor`:

| Action | How |
|---|---|
| Add a block | Right-click or double-click the canvas, Tab |
| Connect | Drag from a pin; drop on empty space to add a connected block |
| Break wires | Alt + click a pin |
| Move the view / zoom | Right button (or Space) + drag, mouse wheel |
| Select with a frame | Drag over empty space (Shift adds) |
| Copy / paste / cut / duplicate | Ctrl+C / V / X / D |
| Undo / redo | Ctrl+Z / Ctrl+Y |
| Comment around the selection / fit to screen | C / F |
