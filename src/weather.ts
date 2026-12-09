// Weather values the sound graph reads (Weather node) and the panel sets. The keys are those of TerraWeather.state
// (addons/terra_weather): a game passes `state[key]` as it is, except `rh` (TerraWeather: 0…1, here %) and
// `precip_kind` (TerraWeather: "rain" / "snow" / "hail", here 0 / 1 / 2).

export interface WeatherKey {
  key: string;
  default: number;
  min: number;
  max: number;
  step: number;
  unit: string;
}

export const WEATHER: WeatherKey[] = [
  { key: 'precip', default: 8, min: 0, max: 120, step: 0.5, unit: 'mm/h' },
  { key: 'precip_kind', default: 0, min: 0, max: 2, step: 1, unit: '' },
  { key: 'wind', default: 4, min: 0, max: 40, step: 0.1, unit: 'm/s' },
  { key: 'gust', default: 7, min: 0, max: 60, step: 0.1, unit: 'm/s' },
  { key: 'wind_dir', default: 240, min: 0, max: 360, step: 1, unit: '°' },
  { key: 'temp', default: 12, min: -30, max: 40, step: 0.5, unit: '°C' },
  { key: 'rh', default: 85, min: 5, max: 100, step: 1, unit: '%' },
  { key: 'pressure', default: 1008, min: 900, max: 1060, step: 1, unit: 'hPa' },
  { key: 'lightning', default: 0, min: 0, max: 30, step: 0.5, unit: '/min' },
];

export type WeatherValues = Record<string, number>;

export const defaultWeather = (): WeatherValues => Object.fromEntries(WEATHER.map((w) => [w.key, w.default]));

/** Weather scenarios of the panel (the shape of TerraWeather's events: values at the ground). */
export const WEATHER_PRESETS: Record<string, WeatherValues> = {
  calm: { precip: 0, precip_kind: 0, wind: 1, gust: 2, temp: 18, rh: 55, pressure: 1022, lightning: 0 },
  drizzle: { precip: 0.8, precip_kind: 0, wind: 2, gust: 3.5, temp: 11, rh: 96, pressure: 1012, lightning: 0 },
  rain: { precip: 8, precip_kind: 0, wind: 4, gust: 7, temp: 12, rh: 92, pressure: 1006, lightning: 0 },
  downpour: { precip: 40, precip_kind: 0, wind: 6, gust: 12, temp: 16, rh: 98, pressure: 1000, lightning: 0 },
  storm: { precip: 25, precip_kind: 0, wind: 9, gust: 20, temp: 19, rh: 95, pressure: 996, lightning: 6 },
  hail: { precip: 12, precip_kind: 2, wind: 10, gust: 22, temp: 14, rh: 90, pressure: 998, lightning: 3 },
  snow: { precip: 2, precip_kind: 1, wind: 3, gust: 6, temp: -4, rh: 90, pressure: 1010, lightning: 0 },
  gale: { precip: 1, precip_kind: 0, wind: 18, gust: 30, temp: 6, rh: 80, pressure: 975, lightning: 0 },
  frost: { precip: 0, precip_kind: 0, wind: 6, gust: 11, temp: -12, rh: 70, pressure: 1032, lightning: 0 },
};

/**
 * Where the weather drives a surface state by itself ("from weather" in the panel): a target for a channel name.
 * Simple rules, not a model of the ground (that is TerraTerrain's wetness / puddles / snow in a game):
 * wet — while it rains; puddles — with the rain rate (full at 15 mm/h); frozen / ice — below 0 °C;
 * snow — while it snows below +1 °C, melts above +2 °C; dry — the opposite of wet.
 * The patterns also match the Russian and Ukrainian words for these states, so channels named in those languages work.
 */
export function weatherTarget(name: string, w: WeatherValues, current: number): number | null {
  const n = name.toLowerCase();
  const p = w.precip ?? 0;
  const kind = Math.round(w.precip_kind ?? 0);
  const raining = p > 0.05 && kind !== 1;
  if (/puddle|water|лужи|калюж/.test(n)) return raining ? Math.min(1, p / 15) : 0;
  if (/wet|мокр|волог/.test(n)) return raining ? 1 : 0;
  if (/dry|сух/.test(n)) return raining ? 0 : 1;
  if (/frozen|ice|лёд|лед|мороз|крига/.test(n)) return (w.temp ?? 10) < 0 ? 1 : 0;
  if (/snow|снег|сніг/.test(n)) {
    if (kind === 1 && p > 0.05 && (w.temp ?? 0) < 1) return 1;
    if ((w.temp ?? 0) > 2) return 0;
    return current;
  }
  return null;
}
