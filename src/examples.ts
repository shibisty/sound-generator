// Example sound graphs (plain blueprintsjs JSON, built with createBlueprint) and their preview settings:
// the weather and the state channels they start with.
import { createBlueprint } from 'blueprintsjs';
import type { Blueprint, NodeInstance, PinRef } from 'blueprintsjs';
import type { MessageKey } from './i18n';
import type { ProjectPreview } from './app/projects';

/** [id, type, position, props?, extra fields?] */
export type NodeSpec = [string, string, [number, number], Record<string, unknown>?, Partial<NodeInstance>?];
/** ['node.Pin', 'node.Pin'] */
export type LinkSpec = [string, string];

const ref = (s: string): PinRef => {
  const [node = '', pin = ''] = s.split('.');
  return [node, pin];
};

export function build(nodes: NodeSpec[], links: LinkSpec[], name = 'Sound'): Blueprint {
  const bp = createBlueprint({ name });
  bp.nodes = nodes.map(([id, type, pos, props, extra]) => ({ id, type, pos, ...(props ? { props } : {}), ...(extra || {}) }));
  bp.links = links.map(([a, b]) => ({ from: ref(a), to: ref(b) }));
  return bp;
}

const st = (target: number, up: number, down: number, weather = true) => ({ target, up, down, auto: false, weather });

/** Weather → Rain → Surface → Output: the graph of a new project. */
export function newSound(): Blueprint {
  return build(
    [
      ['w', 'in.weather', [40, 80]],
      ['wet', 'in.state', [40, 420], { name: 'Wet' }],
      ['pud', 'in.state', [40, 540], { name: 'Puddles' }],
      ['rain', 'src.rain', [340, 60]],
      ['srf', 'srf.surface', [660, 120], { material: 'asphalt' }],
      ['out', 'out.sound', [960, 160]],
    ],
    [
      ['w.Rain', 'rain.Rate'],
      ['rain.Impacts', 'srf.Impacts'],
      ['wet.Amount', 'srf.Wet'],
      ['pud.Amount', 'srf.Water'],
      ['srf.L', 'out.L'],
      ['srf.R', 'out.R'],
    ],
  );
}

/** Rain in a deciduous forest: drops on the canopy, through the gaps onto the litter, drips, leaves and twigs in the wind. */
export function forestRain(): Blueprint {
  return build(
    [
      ['w', 'in.weather', [40, 40]],
      ['wet', 'in.state', [40, 560], { name: 'Wet' }],
      ['pud', 'in.state', [40, 680], { name: 'Puddles' }],
      ['rc', 'src.rain', [380, 0], { Height: 9, Near: 9, Far: 40, Cover: 0.85, Events: 2500 }, { title: 'Rain on the canopy' }],
      ['wind', 'wind.gusts', [380, 380], { Height: 6, Roughness: 1, Length: 60 }],
      ['fol', 'src.foliage', [700, 420], { Leaves: 4000, Height: 9 }],
      ['mc', 'src.merge', [700, 120]],
      ['leaf', 'srf.surface', [1000, 40], { material: 'leaves', Gain: 0 }, { title: 'Canopy' }],
      ['rg', 'src.rain', [380, 700], { Height: 0, Near: 6, Far: 30, Cover: 0.15, Events: 2000 }, { title: 'Rain through the gaps' }],
      ['dripK', 'sig.math', [380, 1060], { op: 'multiply', B: 25 }, { title: 'Drips per second' }],
      ['drips', 'src.drips', [700, 960], { Size: 5, Fall: 7, Radius: 10 }],
      ['mg', 'src.merge', [1000, 760]],
      ['ground', 'srf.surface', [1300, 720], { material: 'litter' }, { title: 'Forest floor' }],
      ['twigs', 'wind.aeolian', [1000, 400], { Count: 6000, DMin: 2, DMax: 12, Length: 0.3, RMin: 4, RMax: 30 }, { title: 'Twigs' }],
      ['mix', 'sig.mix', [1600, 300]],
      ['out', 'out.sound', [1900, 340]],
    ],
    [
      ['w.Rain', 'rc.Rate'],
      ['w.Rain', 'rg.Rate'],
      ['w.Wind', 'wind.Wind'],
      ['w.Gust', 'wind.Gust'],
      ['wind.Speed', 'fol.Wind'],
      ['wind.Speed', 'twigs.Wind'],
      ['rc.Impacts', 'mc.A'],
      ['fol.Impacts', 'mc.B'],
      ['mc.Impacts', 'leaf.Impacts'],
      ['wet.Amount', 'leaf.Wet'],
      ['wet.Amount', 'dripK.A'],
      ['dripK.Value', 'drips.Rate'],
      ['rg.Impacts', 'mg.A'],
      ['drips.Impacts', 'mg.B'],
      ['mg.Impacts', 'ground.Impacts'],
      ['wet.Amount', 'ground.Wet'],
      ['pud.Amount', 'ground.Water'],
      ['leaf.L', 'mix.AL'],
      ['leaf.R', 'mix.AR'],
      ['ground.L', 'mix.BL'],
      ['ground.R', 'mix.BR'],
      ['twigs.L', 'mix.CL'],
      ['twigs.R', 'mix.CR'],
      ['mix.L', 'out.L'],
      ['mix.R', 'out.R'],
    ],
  );
}

/** Under a metal roof (a shed, a porch): the sheets ring, drips from the eaves fall into a puddle by the door. */
export function metalRoof(): Blueprint {
  return build(
    [
      ['w', 'in.weather', [40, 60]],
      ['wet', 'in.state', [40, 500], { name: 'Wet' }],
      ['roofRain', 'src.rain', [360, 0], { Height: 3, Near: 4, Far: 9, Cover: 1, Events: 2500 }, { title: 'Rain on the roof' }],
      ['roof', 'srf.surface', [700, 40], { material: 'metal' }, { title: 'Steel sheet roof' }],
      ['dripK', 'sig.math', [360, 440], { op: 'multiply', B: 0.6 }, { title: 'Drips from the eaves' }],
      ['drips', 'src.drips', [700, 420], { Size: 5.5, Fall: 2.8, Radius: 2.5, Height: 0 }],
      ['puddle', 'srf.surface', [1000, 400], { material: 'water' }, { title: 'Puddle by the door' }],
      ['mix', 'sig.mix', [1300, 200]],
      ['out', 'out.sound', [1600, 220]],
    ],
    [
      ['w.Rain', 'roofRain.Rate'],
      ['w.Rain', 'dripK.A'],
      ['roofRain.Impacts', 'roof.Impacts'],
      ['wet.Amount', 'roof.Wet'],
      ['dripK.Value', 'drips.Rate'],
      ['drips.Impacts', 'puddle.Impacts'],
      ['roof.L', 'mix.AL'],
      ['roof.R', 'mix.AR'],
      ['puddle.L', 'mix.BL'],
      ['puddle.R', 'mix.BR'],
      ['mix.L', 'out.L'],
      ['mix.R', 'out.R'],
    ],
  );
}

/** A thunderstorm over a meadow: rain on grass and a path with puddles, gusts at the ear, thunder at the weather's rate. */
export function thunderstorm(): Blueprint {
  return build(
    [
      ['w', 'in.weather', [40, 60]],
      ['wet', 'in.state', [40, 560], { name: 'Wet' }],
      ['pud', 'in.state', [40, 680], { name: 'Puddles' }],
      ['strike', 'in.trigger', [40, 820], { name: 'Strike' }],
      ['rain', 'src.rain', [360, 0], { Near: 6, Far: 40, Events: 3000 }],
      ['split', 'src.split', [660, 0], { WA: 0.75, WB: 0.25 }, { title: 'Meadow and path' }],
      ['grass', 'srf.surface', [960, -40], { material: 'grass' }],
      ['path', 'srf.surface', [960, 240], { material: 'soil' }, { title: 'Path' }],
      ['wind', 'wind.gusts', [360, 420], { Height: 1.7, Roughness: 0.05 }],
      ['ear', 'wind.ear', [660, 480], { Shelter: 0.5 }],
      ['thunder', 'thd.lightning', [660, 760], { Distance: 3000, Spread: 0.9 }],
      ['mix', 'sig.mix', [1300, 280]],
      ['out', 'out.sound', [1600, 300]],
    ],
    [
      ['w.Rain', 'rain.Rate'],
      ['rain.Impacts', 'split.Impacts'],
      ['split.A', 'grass.Impacts'],
      ['split.B', 'path.Impacts'],
      ['wet.Amount', 'grass.Wet'],
      ['wet.Amount', 'path.Wet'],
      ['pud.Amount', 'path.Water'],
      ['w.Wind', 'wind.Wind'],
      ['w.Gust', 'wind.Gust'],
      ['wind.Speed', 'ear.Wind'],
      ['wind.Turbulence', 'ear.Turbulence'],
      ['w.Lightning', 'thunder.Rate'],
      ['strike.Trigger', 'thunder.Trigger'],
      ['grass.L', 'mix.AL'],
      ['grass.R', 'mix.AR'],
      ['path.L', 'mix.BL'],
      ['path.R', 'mix.BR'],
      ['ear.L', 'mix.CL'],
      ['ear.R', 'mix.CR'],
      ['thunder.L', 'mix.DL'],
      ['thunder.R', 'mix.DR'],
      ['mix.L', 'out.L'],
      ['mix.R', 'out.R'],
    ],
  );
}

/** A street in the rain: asphalt with puddles that freeze, a parked car next to the listener. */
export function street(): Blueprint {
  return build(
    [
      ['w', 'in.weather', [40, 60]],
      ['wet', 'in.state', [40, 480], { name: 'Wet' }],
      ['pud', 'in.state', [40, 600], { name: 'Puddles' }],
      ['ice', 'in.state', [40, 720], { name: 'Frozen' }],
      ['snow', 'in.state', [40, 840], { name: 'Snow' }],
      ['rain', 'src.rain', [360, 0], { Near: 6, Far: 50 }],
      ['carRain', 'src.rain', [360, 480], { Height: 1.4, Near: 2.2, Far: 2.6, Cover: 0.6, Events: 1500 }, { title: 'Rain on the car' }],
      ['road', 'srf.surface', [700, 40], { material: 'asphalt' }, { title: 'Road' }],
      ['car', 'srf.surface', [700, 480], { material: 'car' }, { title: 'Car roof' }],
      ['mix', 'sig.mix', [1000, 240]],
      ['out', 'out.sound', [1300, 260]],
    ],
    [
      ['w.Rain', 'rain.Rate'],
      ['w.Rain', 'carRain.Rate'],
      ['rain.Impacts', 'road.Impacts'],
      ['carRain.Impacts', 'car.Impacts'],
      ['wet.Amount', 'road.Wet'],
      ['pud.Amount', 'road.Water'],
      ['ice.Amount', 'road.Ice'],
      ['snow.Amount', 'road.Snow'],
      ['wet.Amount', 'car.Wet'],
      ['snow.Amount', 'car.Snow'],
      ['road.L', 'mix.AL'],
      ['road.R', 'mix.AR'],
      ['car.L', 'mix.BL'],
      ['car.R', 'mix.BR'],
      ['mix.L', 'out.L'],
      ['mix.R', 'out.R'],
    ],
  );
}

/** Hail on a car and the road around it. */
export function hailOnCar(): Blueprint {
  return build(
    [
      ['w', 'in.weather', [40, 60]],
      ['hail', 'src.hail', [360, 0], { Near: 6, Far: 30 }],
      ['carHail', 'src.hail', [360, 460], { Height: 1.4, Near: 2.2, Far: 2.6, Cover: 0.6 }, { title: 'Hail on the car' }],
      ['road', 'srf.surface', [700, 40], { material: 'asphalt' }],
      ['car', 'srf.surface', [700, 460], { material: 'car' }],
      ['wind', 'wind.gusts', [360, 860], { Height: 1.7 }],
      ['ear', 'wind.ear', [700, 860], { Shelter: 0.3 }],
      ['mix', 'sig.mix', [1000, 300]],
      ['out', 'out.sound', [1300, 320]],
    ],
    [
      ['w.Hail', 'hail.Rate'],
      ['w.Hail', 'carHail.Rate'],
      ['hail.Impacts', 'road.Impacts'],
      ['carHail.Impacts', 'car.Impacts'],
      ['w.Wind', 'wind.Wind'],
      ['w.Gust', 'wind.Gust'],
      ['wind.Speed', 'ear.Wind'],
      ['wind.Turbulence', 'ear.Turbulence'],
      ['road.L', 'mix.AL'],
      ['road.R', 'mix.AR'],
      ['car.L', 'mix.BL'],
      ['car.R', 'mix.BR'],
      ['ear.L', 'mix.CL'],
      ['ear.R', 'mix.CR'],
      ['mix.L', 'out.L'],
      ['mix.R', 'out.R'],
    ],
  );
}

/** Winter wind: power lines and bare branches sing, a bottle in the snow whistles, gusts at the ear. */
export function winterWind(): Blueprint {
  return build(
    [
      ['w', 'in.weather', [40, 60]],
      ['wind', 'wind.gusts', [360, 40], { Height: 8, Roughness: 0.1, Length: 120 }, { title: 'Wind at the branches' }],
      ['windLow', 'wind.gusts', [360, 380], { Height: 1.7, Roughness: 0.1 }, { title: 'Wind at the ear' }],
      ['wires', 'wind.aeolian', [700, -60], { Count: 6, DMin: 12, DMax: 22, Length: 40, RMin: 8, RMax: 20 }, { title: 'Power lines' }],
      ['branches', 'wind.aeolian', [700, 300], { Count: 3000, DMin: 4, DMax: 40, Length: 0.6, RMin: 5, RMax: 40 }, { title: 'Bare branches' }],
      ['bottle', 'wind.whistle', [700, 660], { Opening: 1.9, Area: 2.8, Volume: 0.5, Neck: 7, Distance: 3 }, { title: 'Bottle' }],
      ['bpan', 'sig.pan', [1000, 680], { Azimuth: -50 }],
      ['ear', 'wind.ear', [700, 980], { Shelter: 0.2 }],
      ['mix', 'sig.mix', [1300, 400]],
      ['out', 'out.sound', [1600, 420]],
    ],
    [
      ['w.Wind', 'wind.Wind'],
      ['w.Gust', 'wind.Gust'],
      ['w.Wind', 'windLow.Wind'],
      ['w.Gust', 'windLow.Gust'],
      ['wind.Speed', 'wires.Wind'],
      ['wind.Speed', 'branches.Wind'],
      ['windLow.Speed', 'bottle.Wind'],
      ['bottle.Signal', 'bpan.Signal'],
      ['windLow.Speed', 'ear.Wind'],
      ['windLow.Turbulence', 'ear.Turbulence'],
      ['wires.L', 'mix.AL'],
      ['wires.R', 'mix.AR'],
      ['branches.L', 'mix.BL'],
      ['branches.R', 'mix.BR'],
      ['bpan.L', 'mix.CL'],
      ['bpan.R', 'mix.CR'],
      ['ear.L', 'mix.DL'],
      ['ear.R', 'mix.DR'],
      ['mix.L', 'out.L'],
      ['mix.R', 'out.R'],
    ],
  );
}

/** A brook: bubbles of the riffle close by, a weir further off; rain on the water when it rains. */
export function brook(): Blueprint {
  return build(
    [
      ['w', 'in.weather', [40, 60]],
      ['flow', 'in.param', [40, 300], { name: 'Flow', value: 1, min: 0, max: 2 }],
      ['rateK', 'sig.math', [340, 300], { op: 'multiply', B: 900 }, { title: 'Bubbles per second' }],
      ['riffle', 'srf.bubbles', [640, 240], { Min: 0.25, Max: 5, Exponent: 1.6, Excursion: 0.015, Distance: 3, Width: 0.7 }, { title: 'Riffle' }],
      ['weirK', 'sig.math', [340, 520], { op: 'multiply', B: 2500 }, { title: 'Weir bubbles' }],
      ['weir', 'srf.bubbles', [640, 560], { Min: 0.5, Max: 12, Exponent: 1.3, Excursion: 0.02, Distance: 14, Width: 0.3 }, { title: 'Weir' }],
      ['rain', 'src.rain', [340, -60], { Near: 4, Far: 20, Cover: 0.5 }, { title: 'Rain on the water' }],
      ['water', 'srf.surface', [640, -60], { material: 'water' }],
      ['mix', 'sig.mix', [960, 240]],
      ['out', 'out.sound', [1260, 260]],
    ],
    [
      ['flow.Value', 'rateK.A'],
      ['rateK.Value', 'riffle.Rate'],
      ['flow.Value', 'weirK.A'],
      ['weirK.Value', 'weir.Rate'],
      ['w.Rain', 'rain.Rate'],
      ['rain.Impacts', 'water.Impacts'],
      ['water.L', 'mix.AL'],
      ['water.R', 'mix.AR'],
      ['riffle.L', 'mix.BL'],
      ['riffle.R', 'mix.BR'],
      ['weir.L', 'mix.CL'],
      ['weir.R', 'mix.CR'],
      ['mix.L', 'out.L'],
      ['mix.R', 'out.R'],
    ],
  );
}

/** Impacts of the particle system (collisions) on a surface whose state comes from the weather. */
export function particles(): Blueprint {
  return build(
    [
      ['p', 'in.state', [40, 260], { name: 'Wet' }],
      ['pud', 'in.state', [40, 380], { name: 'Puddles' }],
      ['ice', 'in.state', [40, 500], { name: 'Frozen' }],
      ['imp', 'src.particles', [40, 80], { channel: 'particles' }],
      ['srf', 'srf.surface', [380, 120], { material: 'stone' }],
      ['out', 'out.sound', [700, 160]],
    ],
    [
      ['imp.Impacts', 'srf.Impacts'],
      ['p.Amount', 'srf.Wet'],
      ['pud.Amount', 'srf.Water'],
      ['ice.Amount', 'srf.Ice'],
      ['srf.L', 'out.L'],
      ['srf.R', 'out.R'],
    ],
  );
}

export interface Example {
  label: MessageKey;
  make: () => Blueprint;
  preview: ProjectPreview;
}

const RAIN_STATES = { Wet: st(1, 40, 900), Puddles: st(0.5, 300, 1800) };

export const EXAMPLES: Record<string, Example> = {
  forest: { label: 'app.exForest', make: forestRain, preview: { weatherPreset: 'rain', states: RAIN_STATES } },
  roof: { label: 'app.exRoof', make: metalRoof, preview: { weatherPreset: 'downpour', states: { Wet: st(1, 30, 600) } } },
  storm: { label: 'app.exStorm', make: thunderstorm, preview: { weatherPreset: 'storm', states: RAIN_STATES } },
  street: {
    label: 'app.exStreet',
    make: street,
    preview: { weatherPreset: 'rain', states: { ...RAIN_STATES, Frozen: st(0, 600, 600), Snow: st(0, 900, 1800) } },
  },
  hail: { label: 'app.exHail', make: hailOnCar, preview: { weatherPreset: 'hail' } },
  winter: { label: 'app.exWinter', make: winterWind, preview: { weatherPreset: 'gale' } },
  brook: { label: 'app.exBrook', make: brook, preview: { weatherPreset: 'calm' } },
  particles: {
    label: 'app.exParticles',
    make: particles,
    preview: { weatherPreset: 'rain', states: { Wet: st(1, 40, 900), Puddles: st(0.3, 300, 1800), Frozen: st(0, 600, 600) }, feed: { on: true, rate: 120 } },
  },
};

export const EXAMPLE_KEYS = Object.keys(EXAMPLES);
