// Weekly challenges. Pure functions of (sessions, claims, time) so they are easy to test.
// Claims go in the existing `claims` map (keys `w-<monday>-<id>` and `w-<monday>-all`), which cloud sync
// already merges by union: a claim made on one device shows as claimed on every device, and is never lost.
import { WEEKLY, WEEKLY_PICK } from '../data.js';
import { dayKey, mulberry } from './util.js';

// Monday 00:00 local time of the week containing t.
export function weekStart(t = Date.now()) {
  const d = new Date(t);
  d.setHours(0, 0, 0, 0);
  d.setDate(d.getDate() - ((d.getDay() + 6) % 7));
  return +d;
}

// The same three challenges for everyone in a given week, drawn from WEEKLY.
export function weeklyPick(a) {
  const r = mulberry(+dayKey(a).replace(/-/g, '')), pool = [...WEEKLY];
  for (let i = pool.length - 1; i > 0; i--) { const j = Math.floor(r() * (i + 1)); [pool[i], pool[j]] = [pool[j], pool[i]]; }
  return pool.slice(0, WEEKLY_PICK);
}

export function weeklyCounts(sessions, a, b) {
  const t = sessions.filter((x) => x && x.end >= a && x.end < b), ok = t.filter((x) => x.ok);
  return {
    noon: ok.filter((x) => new Date(x.end).getHours() < 12).length,
    min: Math.floor(ok.reduce((n, x) => n + x.secs, 0) / 60),
    days: new Set(ok.map((x) => dayKey(x.end))).size,
    long: ok.filter((x) => x.secs >= 2700).length,
    species: new Set(ok.map((x) => x.species)).size,
    pomo: ok.filter((x) => x.mode === 'pomo').length,
    count: ok.length,
    clean: t.length === ok.length ? ok.length : 0,
  };
}

export function weeklyOf(sessions, claims = {}, now = Date.now()) {
  const a = weekStart(now), end = new Date(a); end.setDate(end.getDate() + 7);
  const b = +end, wk = `w-${dayKey(a)}`, T = weeklyCounts(sessions, a, b);
  const list = weeklyPick(a).map((c) => {
    const v = Math.min(c.goal, T[c.k]), key = `${wk}-${c.id}`;
    return { ...c, key, v, done: v >= c.goal, claimed: !!claims[key] };
  });
  return { a, b, key: `${wk}-all`, list, perfect: list.every((c) => c.claimed), plantClaimed: !!claims[`${wk}-all`] };
}

// Badges earned so far, from claims: { badgeChallengeId: times }.
export function badgesOf(claims = {}) {
  const out = {};
  for (const k of Object.keys(claims)) {
    const m = /^w-\d{4}-\d\d-\d\d-([a-z]+)$/.exec(k);
    if (m && m[1] !== 'all' && WEEKLY.some((c) => c.id === m[1])) out[m[1]] = (out[m[1]] || 0) + 1;
  }
  return out;
}

export const perfectWeeks = (claims = {}) => Object.keys(claims).filter((k) => /^w-\d{4}-\d\d-\d\d-all$/.test(k)).length;
