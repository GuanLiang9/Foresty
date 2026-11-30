// Soulmate blessings: every time Bobo's Heart and Jobo's Heart grow on the same day, the pair is blessed.
// Each matched pair on a day is one blessing (2 Bobo + 1 Jobo = 1, 2 + 2 = 2). Derived only from grown
// sessions, so it follows the account across devices with no extra synced state.
import { dayKey } from './util.js';

export const BOBO = 'bobo', JOBO = 'heart'; // Jobo's Heart keeps its original id, 'heart'.
export const BLESSING_REWARD = 150; // coins per blessing

// { 'YYYY-MM-DD': blessings that day } for days with at least one blessing.
export function blessingsByDay(sessions) {
  const n = {};
  for (const x of sessions) {
    if (!x?.ok || (x.species !== BOBO && x.species !== JOBO)) continue;
    const d = (n[dayKey(x.end)] ??= { b: 0, j: 0 });
    if (x.species === BOBO) d.b++; else d.j++;
  }
  const out = {};
  for (const [k, d] of Object.entries(n)) if (Math.min(d.b, d.j)) out[k] = Math.min(d.b, d.j);
  return out;
}

export const blessingsOn = (sessions, key) => blessingsByDay(sessions)[key] || 0;
export const totalBlessings = (sessions) => Object.values(blessingsByDay(sessions)).reduce((a, b) => a + b, 0);
