// Pure helpers for the shared couple grove (no database), so the rules are easy to test.

const DAY = 24 * 60 * 60 * 1000;

// Local calendar day of a moment, for a browser's getTimezoneOffset() (minutes, UTC minus local).
export const localDay = (ms, tz) => new Date(ms - tz * 60000).toISOString().slice(0, 10);

export const cleanTz = (x) => { const n = Math.round(Number(x)); return Number.isFinite(n) && Math.abs(n) <= 840 ? n : 0; };

// Tree keys a love note can hang on: a together-day tree, a gift tree, or the couple as a whole ("us").
export const validTree = (t) => typeof t === 'string' && (/^day:\d{4}-\d{2}-\d{2}$/.test(t) || /^gift:\d{1,18}$/.test(t) || t === 'us');

export const cleanText = (x, max) => String(x || '').replace(/\s+/g, ' ').trim().slice(0, max);

// rows: finished sessions of both partners { user_id, ended_at (ms), seconds, species }.
// A "together day" is a local day on or after pairing when BOTH finished at least one session: it grows one tree
// in the joint grove, of the species of that day's longest session. Returns oldest first.
export function togetherDays(rows, me, partner, since, tz) {
  const days = new Map();
  for (const r of rows) {
    if (r.ended_at < since || (r.user_id !== me && r.user_id !== partner)) continue;
    const key = localDay(r.ended_at, tz);
    const d = days.get(key) || { day: key, me: 0, partner: 0, best: null };
    d[r.user_id === me ? 'me' : 'partner'] += r.seconds;
    if (!d.best || r.seconds > d.best.seconds) d.best = r;
    days.set(key, d);
  }
  return [...days.values()]
    .filter((d) => d.me > 0 && d.partner > 0)
    .sort((a, b) => (a.day < b.day ? -1 : 1))
    .map((d) => ({ key: `day:${d.day}`, day: d.day, species: d.best.species || 'oak', me: Math.floor(d.me / 60), partner: Math.floor(d.partner / 60) }));
}

// Minutes per local day for the last `n` days (today last), for both partners, plus each one's last finish time.
export function recentFocus(rows, me, partner, tz, now = Date.now(), n = 7) {
  const keys = [...Array(n)].map((_, i) => localDay(now - (n - 1 - i) * DAY, tz));
  const out = keys.map((day) => ({ day, me: 0, partner: 0 }));
  const at = Object.fromEntries(keys.map((k, i) => [k, i]));
  let lastMe = null, lastPartner = null;
  for (const r of rows) {
    const who = r.user_id === me ? 'me' : r.user_id === partner ? 'partner' : null;
    if (!who) continue;
    if (who === 'me') lastMe = Math.max(lastMe || 0, r.ended_at); else lastPartner = Math.max(lastPartner || 0, r.ended_at);
    const i = at[localDay(r.ended_at, tz)];
    if (i != null) out[i][who] += r.seconds;
  }
  return { days: out.map((d) => ({ ...d, me: Math.floor(d.me / 60), partner: Math.floor(d.partner / 60) })), lastMe, lastPartner };
}
