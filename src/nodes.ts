// Sound node set. Each definition is a regular blueprintsjs NodeDef (pins, settings, category) plus a `js(c)`
// handler used by compiler.ts; a no-op `compile` keeps the editor's own JavaScript diagnostics quiet.
//
// Pins: `number` — a value or a signal per sample (pressure in Pa for sound), `impacts` — a stream of hits
// (drops, hailstones, particles, leaves) that a Surface turns into sound. Units are in the labels.
// The physics is in src/runtime/dsp.js; the nodes only wire it up.
import { defineNode } from 'blueprintsjs';
import type { PinDef, PropDef } from 'blueprintsjs';
import { asPinType } from './types';
import type { JsContext, SoundNodeDef } from './types';

const num = (id: string, label: string, def: number, extra?: Partial<PinDef>): PinDef => ({ id, type: asPinType('number'), label, default: def, ...extra });
const sig = (id: string, label: string): PinDef => ({ id, type: asPinType('number'), label, default: 0 });
const imp = (id: string, label: string): PinDef => ({ id, type: asPinType('impacts'), label, noLiteral: true });
const on = (id: string, label: string): PinDef => ({ id, type: asPinType('number'), label });
const oi = (id: string, label: string): PinDef => ({ id, type: asPinType('impacts'), label });
const select = (id: string, label: string, def: string, values: string[]): PropDef => ({
  id,
  type: 'select',
  label,
  default: def,
  options: values.map((v) => ({ value: v, label: v[0]!.toUpperCase() + v.slice(1) })),
});
const text = (id: string, label: string, def: string): PropDef => ({ id, type: 'string', label, default: def });
const def = (d: SoundNodeDef): SoundNodeDef => defineNode({ compile: () => ({ outputs: {} }), ...d }) as SoundNodeDef;
const key = (v: unknown): string => String(v ?? '');
const stereo = (o: string) => ({ L: `${o}.L`, R: `${o}.R` });
/** Runs a statement every `n` samples (control rate: settings of an object). */
const every = (n: number, code: string): string => `if ((i & ${n - 1}) === 0) ${code}`;

/* ------------------------------------------------------------------ inputs */
const weatherNode = def({
  type: 'in.weather',
  category: 'input',
  title: 'Weather',
  description: 'The weather at the listener (TerraWeather.state in a game, the Weather panel here). Precipitation is split by its kind.',
  keywords: ['rain', 'wind', 'temperature', 'humidity', 'pressure', 'lightning', 'terra'],
  ports: {
    inputs: [],
    outputs: [
      on('Rain', 'Rain, mm/h'),
      on('Snow', 'Snow, mm/h'),
      on('Hail', 'Hail, mm/h'),
      on('Wind', 'Wind, m/s'),
      on('Gust', 'Gust, m/s'),
      on('Direction', 'Wind from, °'),
      on('Temperature', 'Temperature, °C'),
      on('Humidity', 'Humidity, %'),
      on('Pressure', 'Pressure, hPa'),
      on('Lightning', 'Lightning, /min'),
    ],
  },
  js(c) {
    const p = c.weather('precip');
    const k = c.weather('precip_kind');
    return {
      Rain: `(Math.round(${k}) === 0 ? ${p} : 0)`,
      Snow: `(Math.round(${k}) === 1 ? ${p} : 0)`,
      Hail: `(Math.round(${k}) === 2 ? ${p} : 0)`,
      Wind: c.weather('wind'),
      Gust: c.weather('gust'),
      Direction: c.weather('wind_dir'),
      Temperature: c.weather('temp'),
      Humidity: c.weather('rh'),
      Pressure: c.weather('pressure'),
      Lightning: c.weather('lightning'),
    };
  },
});

const stateNode = def({
  type: 'in.state',
  category: 'input',
  title: 'State Channel',
  description:
    'A state of the material (Wet, Puddles, Frozen, Snow…), 0..1, by name — the same channels as in the material editor (uState_<name>). Set in the States panel, or by the weather.',
  keywords: ['wet', 'frozen', 'snow', 'puddle', 'material', 'state'],
  props: [text('name', 'Channel', 'Wet')],
  ports: { inputs: [], outputs: [on('Amount', 'Amount'), on('Trend', 'Trend')] },
  js(c) {
    const ch = c.channel(key(c.prop('name')));
    return { Amount: ch.amount, Trend: ch.trend };
  },
});

const paramNode = def({
  type: 'in.param',
  category: 'input',
  title: 'Parameter',
  description: 'A named value with a slider in the panel; a game sets it by name.',
  props: [
    text('name', 'Name', 'Amount'),
    { id: 'value', type: 'number', label: 'Default', default: 1 },
    { id: 'min', type: 'number', label: 'Min', default: 0 },
    { id: 'max', type: 'number', label: 'Max', default: 1 },
    text('unit', 'Unit', ''),
  ],
  ports: { inputs: [], outputs: [on('Value', 'Value')] },
  js(c) {
    const n = (id: string, d: number) => {
      const x = Number(c.prop(id));
      return Number.isFinite(x) ? x : d;
    };
    return { Value: c.param(key(c.prop('name')), n('value', 1), n('min', 0), n('max', 1), key(c.prop('unit'))) };
  },
});

const valueNode = def({
  type: 'in.value',
  category: 'input',
  title: 'Value',
  ports: { inputs: [num('Value', 'Value', 1)], outputs: [on('Value', 'Value')] },
  js: (c) => ({ Value: c.in('Value') }),
});

const triggerNode = def({
  type: 'in.trigger',
  category: 'input',
  title: 'Trigger',
  description: 'A pulse: the button in the panel (and trigger(name) in a game), or random ones at Rate per second (Poisson).',
  props: [text('name', 'Name', 'Strike')],
  ports: { inputs: [num('Rate', 'Rate, /s', 0)], outputs: [on('Trigger', 'Trigger')] },
  js(c) {
    const t = c.trigger(key(c.prop('name')));
    if (!c.linked('Rate') && Number(c.prop('Rate')) === 0) return { Trigger: t };
    const o = c.obj('poisson', 'new H.Poisson(sr, rng)');
    return { Trigger: `Math.max(${t}, ${o}.tick(${c.in('Rate')}))` };
  },
});

const timeNode = def({
  type: 'in.time',
  category: 'input',
  title: 'Time',
  ports: { inputs: [], outputs: [on('Seconds', 'Seconds')] },
  js(c) {
    const s = c.state('time');
    c.line(`${s} += 1 / sr;`);
    return { Seconds: s };
  },
});

/* ------------------------------------------------------------------ signal */
type Op = (a: string, b: string) => string;
const MATH: Record<string, [string, Op]> = {
  add: ['Add', (a, b) => `${a} + ${b}`],
  subtract: ['Subtract', (a, b) => `${a} - ${b}`],
  multiply: ['Multiply', (a, b) => `${a} * ${b}`],
  divide: ['Divide', (a, b) => `(${b} !== 0 ? ${a} / ${b} : 0)`],
  power: ['Power', (a, b) => `Math.pow(Math.max(${a}, 0), ${b})`],
  minimum: ['Minimum', (a, b) => `Math.min(${a}, ${b})`],
  maximum: ['Maximum', (a, b) => `Math.max(${a}, ${b})`],
  less: ['Less Than', (a, b) => `(${a} < ${b} ? 1 : 0)`],
  greater: ['Greater Than', (a, b) => `(${a} > ${b} ? 1 : 0)`],
  abs: ['Absolute', (a) => `Math.abs(${a})`],
  sqrt: ['Square Root', (a) => `Math.sqrt(Math.max(${a}, 0))`],
  exp: ['Exponent', (a) => `Math.exp(${a})`],
  log10: ['Log10', (a) => `Math.log10(Math.max(${a}, 1e-30))`],
  sine: ['Sine', (a) => `Math.sin(${a})`],
  clamp01: ['Clamp 0..1', (a) => `H.clamp(${a}, 0, 1)`],
  dbToGain: ['dB → Gain', (a) => `Math.pow(10, ${a} / 20)`],
};

const mathNode = def({
  type: 'sig.math',
  category: 'signal',
  title: 'Math',
  props: [{ id: 'op', type: 'select', label: 'Operation', default: 'multiply', options: Object.entries(MATH).map(([value, v]) => ({ value, label: v[0] })) }],
  ports: { inputs: [num('A', 'A', 0), num('B', 'B', 1)], outputs: [on('Value', 'Value')] },
  js(c) {
    const op = MATH[key(c.prop('op'))] ?? MATH.multiply!;
    return { Value: `(${op[1](`(${c.in('A')})`, `(${c.in('B')})`)})` };
  },
});

const mapNode = def({
  type: 'sig.maprange',
  category: 'signal',
  title: 'Map Range',
  props: [{ id: 'clamp', type: 'boolean', label: 'Clamp', default: true }],
  ports: {
    inputs: [num('Value', 'Value', 0), num('FromMin', 'From Min', 0), num('FromMax', 'From Max', 1), num('ToMin', 'To Min', 0), num('ToMax', 'To Max', 1)],
    outputs: [on('Value', 'Value')],
  },
  js(c) {
    const t = `((${c.in('Value')}) - (${c.in('FromMin')})) / (((${c.in('FromMax')}) - (${c.in('FromMin')})) || 1e-9)`;
    const tt = c.prop('clamp') === false ? t : `H.clamp(${t}, 0, 1)`;
    return { Value: `((${c.in('ToMin')}) + ((${c.in('ToMax')}) - (${c.in('ToMin')})) * ${tt})` };
  },
});

const smoothNode = def({
  type: 'sig.smooth',
  category: 'signal',
  title: 'Smooth',
  description: 'Follows the input with a time constant (one pole): no clicks when a value jumps.',
  ports: { inputs: [num('Value', 'Value', 0), num('Time', 'Time, s', 0.5)], outputs: [on('Value', 'Value')] },
  js(c) {
    const o = c.obj('lag', 'new H.Lag(sr)');
    return { Value: `${o}.tick(${c.in('Value')}, ${c.in('Time')})` };
  },
});

const noiseNode = def({
  type: 'sig.noise',
  category: 'signal',
  title: 'Noise',
  props: [select('color', 'Colour', 'white', ['white', 'pink', 'brown'])],
  ports: { inputs: [num('Amplitude', 'Amplitude, Pa', 0.02)], outputs: [on('Signal', 'Signal')] },
  js(c) {
    const o = c.obj('noise', 'new H.Noise(rng)');
    const col = key(c.prop('color'));
    const m = col === 'pink' ? 'pink' : col === 'brown' ? 'brown' : 'white';
    return { Signal: `${o}.${m}() * (${c.in('Amplitude')})` };
  },
});

const OSC = ['sine', 'saw', 'square', 'triangle'];
const oscNode = def({
  type: 'sig.osc',
  category: 'signal',
  title: 'Oscillator',
  props: [select('shape', 'Shape', 'sine', OSC)],
  ports: { inputs: [num('Frequency', 'Frequency, Hz', 440), num('Amplitude', 'Amplitude, Pa', 0.02)], outputs: [on('Signal', 'Signal')] },
  js(c) {
    const o = c.obj('osc', 'new H.Osc(sr)');
    return { Signal: `${o}.tick(${Math.max(0, OSC.indexOf(key(c.prop('shape'))))}, ${c.in('Frequency')}) * (${c.in('Amplitude')})` };
  },
});

const randomNode = def({
  type: 'sig.random',
  category: 'signal',
  title: 'Random',
  description: 'A random value between Min and Max, new one Rate times a second (Glide: smooth steps).',
  props: [{ id: 'glide', type: 'boolean', label: 'Glide', default: true }],
  ports: { inputs: [num('Rate', 'Rate, /s', 0.5), num('Min', 'Min', 0), num('Max', 'Max', 1)], outputs: [on('Value', 'Value')] },
  js(c) {
    const o = c.obj('hold', 'new H.Hold(sr, rng)');
    return { Value: `((${c.in('Min')}) + ((${c.in('Max')}) - (${c.in('Min')})) * ${o}.tick(${c.in('Rate')}, ${c.prop('glide') === false ? 0 : 1}))` };
  },
});

const FILTERS = ['lowpass', 'highpass', 'bandpass', 'notch', 'peak', 'lowshelf', 'highshelf'];
const filterNode = def({
  type: 'sig.filter',
  category: 'signal',
  title: 'Filter',
  props: [select('type', 'Type', 'lowpass', FILTERS)],
  ports: {
    inputs: [sig('Signal', 'Signal'), num('Frequency', 'Frequency, Hz', 1000), num('Q', 'Q', 0.707), num('Gain', 'Gain, dB', 0)],
    outputs: [on('Signal', 'Signal')],
  },
  js(c) {
    const o = c.obj('bq', 'new H.Biquad()');
    const t = FILTERS.includes(key(c.prop('type'))) ? key(c.prop('type')) : 'lowpass';
    c.line(every(32, `${o}.set(${JSON.stringify(t)}, sr, ${c.in('Frequency')}, ${c.in('Q')}, ${c.in('Gain')});`));
    return { Signal: `${o}.tick(${c.in('Signal')})` };
  },
});

const delayNode = def({
  type: 'sig.delay',
  category: 'signal',
  title: 'Delay',
  ports: { inputs: [sig('Signal', 'Signal'), num('Time', 'Time, s', 0.25), num('Feedback', 'Feedback', 0)], outputs: [on('Signal', 'Signal')] },
  js(c) {
    const o = c.obj('delay', 'new H.Delay(sr, 4)');
    return { Signal: `${o}.tick(${c.in('Signal')}, ${c.in('Time')}, H.clamp(${c.in('Feedback')}, -0.98, 0.98))` };
  },
});

const gainNode = def({
  type: 'sig.gain',
  category: 'signal',
  title: 'Stereo Gain',
  ports: { inputs: [sig('L', 'Left'), sig('R', 'Right'), num('Gain', 'Gain, dB', 0)], outputs: [on('L', 'Left'), on('R', 'Right')] },
  js(c) {
    const g = c.tmp('g');
    c.line(`const ${g} = Math.pow(10, (${c.in('Gain')}) / 20);`);
    const l = c.in('L');
    return { L: `(${l}) * ${g}`, R: `(${c.linked('R') ? c.in('R') : l}) * ${g}` };
  },
});

const mixNode = def({
  type: 'sig.mix',
  category: 'signal',
  title: 'Mix',
  description: 'Sum of up to four stereo pairs (a pair with only Left connected is mono: both sides).',
  ports: {
    inputs: [sig('AL', 'A Left'), sig('AR', 'A Right'), sig('BL', 'B Left'), sig('BR', 'B Right'), sig('CL', 'C Left'), sig('CR', 'C Right'), sig('DL', 'D Left'), sig('DR', 'D Right')],
    outputs: [on('L', 'Left'), on('R', 'Right')],
  },
  js(c) {
    const l: string[] = [];
    const r: string[] = [];
    for (const k of ['A', 'B', 'C', 'D']) {
      if (!c.linked(`${k}L`) && !c.linked(`${k}R`)) continue;
      const lv = c.in(`${k}L`);
      l.push(lv);
      r.push(c.linked(`${k}R`) ? c.in(`${k}R`) : lv);
    }
    return { L: l.length ? l.map((x) => `(${x})`).join(' + ') : '0', R: r.length ? r.map((x) => `(${x})`).join(' + ') : '0' };
  },
});

const panNode = def({
  type: 'sig.pan',
  category: 'signal',
  title: 'Pan',
  ports: { inputs: [sig('Signal', 'Signal'), num('Azimuth', 'Azimuth, °', 0)], outputs: [on('L', 'Left'), on('R', 'Right')] },
  js(c) {
    const g = c.obj('pan', 'new Float64Array(2)');
    c.line(every(64, `H.panGains((${c.in('Azimuth')}) * Math.PI / 180, ${g});`));
    const s = c.tmp('s');
    c.line(`const ${s} = ${c.in('Signal')};`);
    return { L: `${s} * ${g}[0]`, R: `${s} * ${g}[1]` };
  },
});

const distanceNode = def({
  type: 'sig.distance',
  category: 'signal',
  title: 'Distance',
  description: 'A source given at 1 m heard at a distance: 1/r, the air on the path (ISO 9613-1 for the weather), the travel delay, the direction.',
  props: [{ id: 'delay', type: 'boolean', label: 'Travel delay', default: false }],
  ports: {
    inputs: [sig('Signal', 'Signal at 1 m, Pa'), num('Distance', 'Distance, m', 10), num('Azimuth', 'Azimuth, °', 0)],
    outputs: [on('L', 'Left'), on('R', 'Right')],
  },
  js(c) {
    const o = c.obj('dist', 'new H.Distance(sr, air)');
    c.line(`${o}.tick(${c.in('Signal')}, ${c.in('Distance')}, ${c.in('Azimuth')}, ${c.prop('delay') === true ? 1 : 0});`);
    return stereo(o);
  },
});

/* ------------------------------------------------------------------ impacts */
const rainNode = def({
  type: 'src.rain',
  category: 'impacts',
  title: 'Rain',
  description:
    'Raindrops on a surface around the listener: Marshall–Palmer sizes for the rate, terminal speed (Atlas 1973), Poisson in time and space. Near disc — every drop at its place; far ring — thinned, the same spectrum and level (Campbell). Surface height: 0 for the ground, the canopy or a roof above.',
  keywords: ['drops', 'precipitation', 'marshall', 'palmer'],
  ports: {
    inputs: [
      num('Rate', 'Rate, mm/h', 8),
      num('Near', 'Near radius, m', 6),
      num('Far', 'Far radius, m', 40),
      num('Height', 'Surface height, m', 0),
      num('Ear', 'Ear height, m', 1.7),
      num('Cover', 'Cover', 1),
      num('Events', 'Events per zone, /s', 2500),
    ],
    outputs: [oi('Impacts', 'Impacts'), on('Flux', 'Drops, /(m²·s)')],
  },
  js(c) {
    const o = c.obj('rain', 'new H.Precip(sr, rng, "rain")');
    c.line(
      every(
        256,
        `${o}.config(Math.max(0, ${c.in('Rate')}), ${c.in('Near')}, ${c.in('Far')}, (${c.in('Height')}) - (${c.in('Ear')}), ${c.in('Cover')}, ${c.in('Events')}, ${c.in('Events')}, 0);`,
      ),
    );
    c.line(`${o}.tick();`);
    c.meter('Drops on the surface', `${o}.flux`, '/(m²·s)');
    c.meter('Drops in the near disc', `${o}.trueN`, '/s');
    return { Impacts: `${o}.out`, Flux: `${o}.flux` };
  },
});

const hailNode = def({
  type: 'src.hail',
  category: 'impacts',
  title: 'Hail',
  description: 'Hailstones: exponential sizes (Cheng & English 1983) 5–50 mm, Λ per mm; terminal speed 8.445·D^0.553 (D in cm; Knight & Heymsfield 1983); rate as water equivalent.',
  ports: {
    inputs: [
      num('Rate', 'Rate, mm/h', 10),
      num('Lambda', 'Λ, 1/mm', 0.45),
      num('Near', 'Near radius, m', 6),
      num('Far', 'Far radius, m', 30),
      num('Height', 'Surface height, m', 0),
      num('Ear', 'Ear height, m', 1.7),
      num('Cover', 'Cover', 1),
      num('Events', 'Events per zone, /s', 1500),
    ],
    outputs: [oi('Impacts', 'Impacts')],
  },
  js(c) {
    const o = c.obj('hail', 'new H.Precip(sr, rng, "hail")');
    c.line(
      every(
        256,
        `${o}.config(Math.max(0, ${c.in('Rate')}), ${c.in('Near')}, ${c.in('Far')}, (${c.in('Height')}) - (${c.in('Ear')}), ${c.in('Cover')}, ${c.in('Events')}, ${c.in('Events')}, ${c.in('Lambda')});`,
      ),
    );
    c.line(`${o}.tick();`);
    c.meter('Hailstones on the surface', `${o}.flux`, '/(m²·s)');
    return { Impacts: `${o}.out` };
  },
});

const dripsNode = def({
  type: 'src.drips',
  category: 'impacts',
  title: 'Drips',
  description: 'Drops falling from leaves, eaves, a roof edge after the rain: one size (3–6 mm from leaf tips), speed √(2gh) up to terminal.',
  ports: {
    inputs: [
      num('Rate', 'Rate, /s', 6),
      num('Size', 'Drop, mm', 4.5),
      num('Fall', 'Fall height, m', 4),
      num('Radius', 'Radius, m', 6),
      num('Height', 'Surface height, m', 0),
      num('Ear', 'Ear height, m', 1.7),
    ],
    outputs: [oi('Impacts', 'Impacts')],
  },
  js(c) {
    const o = c.obj('drips', 'new H.Drips(sr, rng)');
    c.line(`${o}.tick(${c.in('Rate')}, ${c.in('Size')}, ${c.in('Fall')}, ${c.in('Radius')}, (${c.in('Height')}) - (${c.in('Ear')}));`);
    return { Impacts: `${o}.out` };
  },
});

const particlesNode = def({
  type: 'src.particles',
  category: 'impacts',
  title: 'Particle Impacts',
  description:
    'Impacts sent from outside on a channel: collisions of the particle system, debris, footsteps of a game — position relative to the listener, speed, mass, size, liquid or solid. In the editor: the Particles panel feeds it.',
  keywords: ['particles', 'collision', 'external', 'game'],
  props: [text('channel', 'Channel', 'particles')],
  ports: { inputs: [], outputs: [oi('Impacts', 'Impacts')] },
  js(c) {
    const e = c.ext(key(c.prop('channel')));
    c.line(`${e}.tick();`);
    return { Impacts: `${e}.out` };
  },
});

const foliageNode = def({
  type: 'src.foliage',
  category: 'impacts',
  title: 'Leaves in the Wind',
  description: 'Leaves knocking together as they flutter (f = St·U/chord) above an onset speed: impacts for a Surface of leaves.',
  ports: {
    inputs: [
      num('Wind', 'Wind, m/s', 5),
      num('Leaves', 'Leaves', 3000),
      num('Radius', 'Radius, m', 12),
      num('Height', 'Canopy height, m', 7),
      num('Ear', 'Ear height, m', 1.7),
      num('Onset', 'Onset, m/s', 1.5),
      num('Mass', 'Leaf mass, g', 0.6),
      num('Chord', 'Leaf size, m', 0.07),
    ],
    outputs: [oi('Impacts', 'Impacts')],
  },
  js(c) {
    const o = c.obj('foliage', 'new H.Foliage(sr, rng)');
    c.line(`${o}.tick(${c.in('Wind')}, ${c.in('Leaves')}, ${c.in('Radius')}, (${c.in('Height')}) - (${c.in('Ear')}), ${c.in('Onset')}, ${c.in('Mass')}, ${c.in('Chord')});`);
    c.meter('Leaf knocks', `${o}.rate`, '/s');
    return { Impacts: `${o}.out` };
  },
});

const mergeNode = def({
  type: 'src.merge',
  category: 'impacts',
  title: 'Merge Impacts',
  ports: { inputs: [imp('A', 'A'), imp('B', 'B'), imp('C', 'C'), imp('D', 'D')], outputs: [oi('Impacts', 'Impacts')] },
  js(c) {
    const o = c.obj('merge', 'new H.Merge()');
    return { Impacts: `${o}.tick(${c.in('A')}, ${c.in('B')}, ${c.in('C')}, ${c.in('D')})` };
  },
});

const splitNode = def({
  type: 'src.split',
  category: 'impacts',
  title: 'Split Impacts',
  description: 'Sends every hit to one output by the weights — what share of the ground each surface covers (grass, a road, puddles…).',
  ports: {
    inputs: [imp('Impacts', 'Impacts'), num('WA', 'Share A', 1), num('WB', 'Share B', 1), num('WC', 'Share C', 0), num('WD', 'Share D', 0)],
    outputs: [oi('A', 'A'), oi('B', 'B'), oi('C', 'C'), oi('D', 'D')],
  },
  js(c) {
    const o = c.obj('split', 'new H.Split(rng)');
    c.line(`${o}.tick(${c.in('Impacts')}, ${c.in('WA')}, ${c.in('WB')}, ${c.in('WC')}, ${c.in('WD')});`);
    return { A: `${o}.outs[0]`, B: `${o}.outs[1]`, C: `${o}.outs[2]`, D: `${o}.outs[3]` };
  },
});

/* ------------------------------------------------------------------ surfaces */
export const MATERIAL_KEYS = [
  'asphalt',
  'stone',
  'concrete',
  'soil',
  'mud',
  'grass',
  'sand',
  'gravel',
  'litter',
  'snow',
  'ice',
  'leaves',
  'metal',
  'car',
  'wood',
  'glass',
  'tent',
  'water',
] as const;

const surfaceNode = def({
  type: 'srf.surface',
  category: 'surface',
  title: 'Surface',
  description:
    'Turns impacts into sound by the material and its state: contact noise, plate radiation and resonant modes (thin structures), bubbles (water), film splash (wet), knocks (gravel, litter). Water, Ice and Snow are shares of the area: a hit there sounds as a puddle, ice, snow.',
  keywords: ['material', 'impact', 'roof', 'puddle', 'leaves', 'metal', 'water'],
  props: [{ id: 'material', type: 'select', label: 'Material', default: 'asphalt', options: MATERIAL_KEYS.map((v) => ({ value: v, label: v[0]!.toUpperCase() + v.slice(1) })) }],
  ports: {
    inputs: [imp('Impacts', 'Impacts'), num('Wet', 'Wetness', 0), num('Water', 'Water (puddles)', 0), num('Ice', 'Ice', 0), num('Snow', 'Snow cover', 0), num('Gain', 'Gain, dB', 0)],
    outputs: [on('L', 'Left'), on('R', 'Right')],
  },
  js(c) {
    const o = c.obj('surface', 'new H.Surface(sr, rng, air, viz)');
    const m = (MATERIAL_KEYS as readonly string[]).includes(key(c.prop('material'))) ? key(c.prop('material')) : 'asphalt';
    c.line(every(64, `${o}.set(${JSON.stringify(m)}, ${c.in('Wet')}, ${c.in('Water')}, ${c.in('Ice')}, ${c.in('Snow')}, ${c.in('Gain')});`));
    c.line(`${o}.tick(${c.in('Impacts')});`);
    return stereo(o);
  },
});

const bubblesNode = def({
  type: 'srf.bubbles',
  category: 'surface',
  title: 'Bubbles',
  description: 'Running water — a brook, a waterfall, surf: Minnaert bubbles (van den Doel 2005) with a power-law radius distribution (Deane & Stokes 2002).',
  keywords: ['brook', 'stream', 'water', 'river', 'waterfall'],
  ports: {
    inputs: [
      num('Rate', 'Rate, /s', 400),
      num('Min', 'Min radius, mm', 0.3),
      num('Max', 'Max radius, mm', 6),
      num('Exponent', 'Exponent', 1.5),
      num('Excursion', 'Excursion', 0.02),
      num('Distance', 'Distance, m', 4),
      num('Width', 'Width', 0.6),
    ],
    outputs: [on('L', 'Left'), on('R', 'Right')],
  },
  js(c) {
    const o = c.obj('bubbles', 'new H.Bubbles(sr, rng, air)');
    c.line(
      `${o}.tick(${c.in('Rate')}, ${c.in('Min')}, ${c.in('Max')}, ${c.in('Exponent')}, ${c.in('Excursion')}, ${c.in('Distance')}, ${c.in('Width')});`,
    );
    return stereo(o);
  },
});

/* ------------------------------------------------------------------ wind */
const gustsNode = def({
  type: 'wind.gusts',
  category: 'wind',
  title: 'Wind',
  description:
    'Wind at a height from the 10 m wind: log profile with the roughness, turbulence (Ornstein–Uhlenbeck, time scale L/U) whose intensity comes from the gust factor (G = 1 + 3.5·I) or 1/ln(z/z₀).',
  ports: {
    inputs: [num('Wind', 'Wind at 10 m, m/s', 5), num('Gust', 'Gust, m/s', 0), num('Height', 'Height, m', 2), num('Roughness', 'Roughness z₀, m', 0.05), num('Length', 'Length scale, m', 100)],
    outputs: [on('Speed', 'Speed, m/s'), on('Mean', 'Mean, m/s'), on('Turbulence', 'Turbulence')],
  },
  js(c) {
    const o = c.obj('gusts', 'new H.Gusts(sr, rng)');
    c.line(`${o}.tick(${c.in('Wind')}, ${c.in('Gust')}, ${c.in('Height')}, ${c.in('Roughness')}, ${c.in('Length')});`);
    c.meter('Wind at the listener', `${o}.U`, 'm/s');
    return { Speed: `${o}.U`, Mean: `${o}.mean`, Turbulence: `${o}.I` };
  },
});

const aeolianNode = def({
  type: 'wind.aeolian',
  category: 'wind',
  title: 'Aeolian Tones',
  description: 'Twigs, branches, wires singing in the wind: vortex shedding at St·U/d, dipole level by Curle (St·ρ·U³·C_L′·l_c / 4cr), many incoherent elements.',
  keywords: ['twigs', 'branches', 'wires', 'whistle', 'strouhal'],
  ports: {
    inputs: [
      num('Wind', 'Wind, m/s', 6),
      num('Count', 'Elements', 2000),
      num('DMin', 'Diameter min, mm', 2),
      num('DMax', 'Diameter max, mm', 25),
      num('Length', 'Element length, m', 0.4),
      num('RMin', 'Distance min, m', 3),
      num('RMax', 'Distance max, m', 30),
      num('St', 'Strouhal', 0.2),
      num('Lift', 'Lift coefficient', 0.4),
    ],
    outputs: [on('L', 'Left'), on('R', 'Right')],
  },
  js(c) {
    const o = c.obj('aeolian', 'new H.Aeolian(sr, rng, air)');
    c.line(
      `${o}.tick(${c.in('Wind')}, ${c.in('Count')}, ${c.in('DMin')}, ${c.in('DMax')}, ${c.in('Length')}, ${c.in('RMin')}, ${c.in('RMax')}, ${c.in('St')}, ${c.in('Lift')});`,
    );
    return stereo(o);
  },
});

const earNode = def({
  type: 'wind.ear',
  category: 'wind',
  title: 'Wind at the Ear',
  description: 'Turbulent pressure on the head (not radiated sound): C·ρ·I·U², eddies larger than the head and the −5/3 slope above.',
  ports: {
    inputs: [num('Wind', 'Wind, m/s', 5), num('Turbulence', 'Turbulence', 0.2), num('C', 'Coefficient', 0.02), num('Shelter', 'Shelter', 0)],
    outputs: [on('L', 'Left'), on('R', 'Right')],
  },
  js(c) {
    const o = c.obj('ear', 'new H.EarWind(sr, rng)');
    c.line(`${o}.tick(${c.in('Wind')}, ${c.in('Turbulence')}, ${c.in('C')}, ${c.in('Shelter')}, air.rho);`);
    return stereo(o);
  },
});

const whistleNode = def({
  type: 'wind.whistle',
  category: 'wind',
  title: 'Cavity Whistle',
  description: 'A bottle, a gap in a frame, a hollow branch: Helmholtz resonance excited when the shedding over the opening (St·U/w) locks in.',
  ports: {
    inputs: [
      num('Wind', 'Wind, m/s', 8),
      num('Opening', 'Opening width, cm', 2),
      num('Area', 'Neck area, cm²', 3),
      num('Volume', 'Volume, L', 0.7),
      num('Neck', 'Neck length, cm', 3),
      num('Level', 'Level', 0.002),
      num('Distance', 'Distance, m', 2),
    ],
    outputs: [on('Signal', 'Signal')],
  },
  js(c) {
    const o = c.obj('whistle', 'new H.Whistle(sr, rng)');
    return {
      Signal: `${o}.tick(${c.in('Wind')}, ${c.in('Opening')}, ${c.in('Area')}, ${c.in('Volume')}, ${c.in('Neck')}, ${c.in('Level')}, ${c.in('Distance')}, air.c, air.rho)`,
    };
  },
});

/* ------------------------------------------------------------------ thunder */
const lightningNode = def({
  type: 'thd.lightning',
  category: 'thunder',
  title: 'Lightning',
  description:
    'Thunder of a strike: N-waves of a tortuous channel (Ribner & Roy 1982; Few 1986), air absorption, refraction shadow, return strokes; roll texture and clap as in TerraSoundThunder. Rate: strikes per minute (the weather), Trigger: one now.',
  keywords: ['thunder', 'storm', 'strike'],
  props: [{ id: 'texture', type: 'boolean', label: 'Roll texture', default: true }],
  ports: {
    inputs: [
      num('Trigger', 'Trigger', 0),
      num('Rate', 'Rate, /min', 0),
      num('Distance', 'Distance, m', 2500),
      num('Spread', 'Spread', 0.8),
      num('Bearing', 'Bearing, °', 30),
      num('Top', 'Channel top, m', 3000),
      num('Energy', 'Energy, J/m', 1e6),
      num('Tortuosity', 'Tortuosity, °', 16),
      num('Segment', 'Segment, m', 3),
      num('Clap', 'Clap, dB', 11),
    ],
    outputs: [on('L', 'Left'), on('R', 'Right')],
  },
  js(c) {
    const o = c.obj('thunder', 'new H.Thunder(sr, rng, air, viz)');
    c.line(
      `${o}.tick(${c.in('Trigger')}, ${c.in('Rate')}, ${c.in('Distance')}, ${c.in('Spread')}, ${c.in('Bearing')}, ${c.in('Top')}, ${c.in('Energy')}, ${c.in('Tortuosity')}, Math.max(0.5, ${c.in('Segment')}), ${c.in('Clap')}, ${c.prop('texture') === false ? 0 : 1});`,
    );
    c.meter('Last strike, nearest point', `(${o}.last ? ${o}.last.rMin : 0)`, 'm');
    return stereo(o);
  },
});

/* ------------------------------------------------------------------ output */
const outputNode = def({
  type: 'out.sound',
  category: 'output',
  title: 'Sound Output',
  // the graph editor counts "event" nodes to know a blueprint runs: the output is where a sound graph starts
  event: true,
  description: 'Pressure at the listener, Pa. Full scale: the level that is 0 dBFS (TerraSoundHearing.full_scale_spl, 100 dB SPL by default).',
  props: [{ id: 'fullScale', type: 'number', label: 'Full scale, dB SPL', default: 100 }],
  ports: { inputs: [sig('L', 'Left'), sig('R', 'Right')], outputs: [] },
  js(c) {
    const l = c.in('L');
    return { L: l, R: c.linked('R') ? c.in('R') : l };
  },
});

export const NODES: SoundNodeDef[] = [
  weatherNode,
  stateNode,
  paramNode,
  valueNode,
  triggerNode,
  timeNode,
  mathNode,
  mapNode,
  smoothNode,
  noiseNode,
  oscNode,
  randomNode,
  filterNode,
  delayNode,
  gainNode,
  mixNode,
  panNode,
  distanceNode,
  rainNode,
  hailNode,
  dripsNode,
  particlesNode,
  foliageNode,
  mergeNode,
  splitNode,
  surfaceNode,
  bubblesNode,
  gustsNode,
  aeolianNode,
  earNode,
  whistleNode,
  lightningNode,
  outputNode,
];

export const CATEGORY_COLORS: Record<string, string> = {
  input: '#8a3b3b',
  signal: '#2f6f86',
  impacts: '#3a6f9a',
  surface: '#2f8a5f',
  wind: '#6a6fa8',
  thunder: '#8a6d24',
  output: '#9b2f2f',
};
export const SOCKET_COLORS: Record<string, string> = { number: '#a1a1a1', impacts: '#5aa9e6' };

/** For type checks of tests: a context type is exported with the definitions. */
export type { JsContext };
