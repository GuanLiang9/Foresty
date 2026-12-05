// Calm grove weather from the player's local clock and the time of year. Nothing is fetched or stored:
// the same hour on the same day always gives the same weather, on every device.
import { mulberry } from './util.js';

// Time of day by local hour.
export function phaseAt(h) {
  if (h >= 5 && h < 7) return 'dawn';
  if (h >= 7 && h < 17) return 'day';
  if (h >= 17 && h < 19) return 'dusk';
  return 'night';
}

// Meteorological seasons (northern hemisphere months).
export const seasonOf = (m) => (m === 11 || m <= 1 ? 'winter' : m <= 4 ? 'spring' : m <= 7 ? 'summer' : 'autumn');

// Chance of each kind of weather per season. Most of the time it is clear.
export const CHANCE = {
  winter: { rain: 0.22, fog: 0.18 },
  spring: { rain: 0.28, fog: 0.1 },
  summer: { rain: 0.18, fog: 0.05 },
  autumn: { rain: 0.24, fog: 0.16 },
};

// { phase, kind: 'clear' | 'rain' | 'fog', season }. Weather is rolled per 3-hour block of the local day.
// Fog is likelier around dawn and dusk.
export function weatherAt(t = Date.now()) {
  const d = new Date(t), h = d.getHours(), phase = phaseAt(h), season = seasonOf(d.getMonth());
  const block = d.getFullYear() * 10000 + (d.getMonth() + 1) * 100 + d.getDate();
  const r = mulberry(block * 8 + Math.floor(h / 3))();
  const c = CHANCE[season], fog = c.fog * (phase === 'dawn' || phase === 'dusk' ? 2 : 1);
  const kind = r < c.rain ? 'rain' : r < c.rain + fog ? 'fog' : 'clear';
  return { phase, kind, season };
}

export const LABEL = {
  phase: { dawn: 'Dawn', day: 'Daytime', dusk: 'Dusk', night: 'Night' },
  kind: { clear: 'Clear', rain: 'Gentle rain', fog: 'Morning mist' },
};
export const describe = (w) => `${LABEL.phase[w.phase]} · ${w.kind === 'fog' && w.phase !== 'dawn' ? 'Soft fog' : LABEL.kind[w.kind]}`;
