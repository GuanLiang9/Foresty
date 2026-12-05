// Plant evolution. Every species you grow keeps maturing as you finish more sessions with it.
// Stage 0 is the plant exactly as it has always looked, so nothing is ever drawn smaller or plainer
// than before; later stages only add glow, sparkle and detail in the plant's own colours.
//
// Growth is derived from the grown sessions alone (like blessings), so it follows the account between
// devices through the normal session union in merge.js with no extra synced state, and existing groves
// pick up their stage straight from their history.
import { dayKey } from './util.js';

// Tunable constants, all in one place.
export const STAGES = [
  { id: 'grown', name: 'Grown', at: 0 },
  { id: 'flourishing', name: 'Flourishing', at: 3 },
  { id: 'radiant', name: 'Radiant', at: 8 },
  { id: 'ancient', name: 'Ancient', at: 20 },
];
export const POINT_PER_SESSION = 1;
export const STREAK_DAYS = 3; // a session finished on day 3+ of a streak earns the bonus
export const STREAK_BONUS = 0.5;
export const MAX_STAGE = STAGES.length - 1;

const dayNum = (k) => Math.round(new Date(`${k}T12:00:00`).getTime() / 864e5);

// Length of the run of consecutive focus days ending on each day: { 'YYYY-MM-DD': n }.
function runs(ok) {
  const keys = [...new Set(ok.map((x) => dayKey(x.end)))].sort();
  const out = {};
  let prev = null, run = 0;
  for (const k of keys) {
    const n = dayNum(k);
    run = prev !== null && n - prev === 1 ? run + 1 : 1;
    out[k] = run;
    prev = n;
  }
  return out;
}

export const pointsOf = (x, run) => POINT_PER_SESSION + ((run[dayKey(x.end)] || 0) >= STREAK_DAYS ? STREAK_BONUS : 0);

// { speciesId: growth points } from every grown (not withered) session.
export function growthBySpecies(sessions) {
  const ok = sessions.filter((x) => x?.ok), run = runs(ok), out = {};
  for (const x of ok) out[x.species] = (out[x.species] || 0) + pointsOf(x, run);
  return out;
}

export function stageFor(points) {
  let i = 0;
  while (i < MAX_STAGE && points >= STAGES[i + 1].at) i++;
  return i;
}

// Everything a screen needs about one species: stage, points, progress to the next stage.
export function evolutionOf(points = 0) {
  const stage = stageFor(points), next = STAGES[stage + 1];
  return { stage, name: STAGES[stage].name, points, next: next ? next.at : null, into: next ? (points - STAGES[stage].at) / (next.at - STAGES[stage].at) : 1 };
}

// { speciesId: stage } for drawing a grove.
export function stagesBySpecies(sessions) {
  const g = growthBySpecies(sessions), out = {};
  for (const [id, p] of Object.entries(g)) out[id] = stageFor(p);
  return out;
}

// Species whose stage went up when `added` sessions joined `before`: [{ species, stage }].
export function evolvedBy(before, added) {
  const a = stagesBySpecies(before), b = stagesBySpecies([...before, ...added]);
  return Object.keys(b).filter((id) => b[id] > (a[id] || 0)).map((species) => ({ species, stage: b[species] }));
}
