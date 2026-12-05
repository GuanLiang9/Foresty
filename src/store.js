import { useSyncExternalStore } from 'react';
import { SP, BUYABLE, TAGS, TAG_COLORS, ACHIEVEMENTS, QUESTS, LEVELS, SOUNDS, FREE_SOUNDS, MONTHLY, EVENTS, DUPLICATE_REWARD, WEEKLY_PLANT, FIRST_BLOOM, SHIELD_PRICE, MAX_SHIELDS } from './data';
import { dayKey, mulberry } from './lib/util';
import * as audio from './lib/audio';
import { skey, MAX_TOMBS } from './lib/merge';
import { blessingsOn, totalBlessings, BLESSING_REWARD } from './lib/blessing';
import { evolvedBy } from './lib/evolution';
import { weeklyOf } from './lib/weekly';
import { inSeason } from './seasonal';
import { SEED_MIN_MIN, SEED_COINS, seedId, validSeed } from './lib/seeds';
import { DC, hasDecor, clampItem, newDecorId, mergeGarden } from './lib/garden';

// `?demo` makes one minute pass per second so a full session can be tried in under a minute.
export const SPEED = new URLSearchParams(location.search).has('demo') ? 60 : 1;
export const GRACE = 10000; // ms away from the app before a Deep Focus plant withers
export const MAX_SW = 180 * 60; // Free focus cap (s)
export const MIN_SW = 10 * 60; // Free focus minimum before anything can be planted (s)
export const PAUSE_MAX = (5 * 60 * 1000) / SPEED; // total pause allowance per session (ms)
const KEY = 'evergrove:v1';

// Pomodoro: focus rounds separated by short breaks, with a long break after every few rounds.
export const POMO_DEFAULTS = { pomoWork: 25, pomoShort: 5, pomoLong: 15, pomoEvery: 4, pomoAutoBreak: true, pomoAutoWork: false };
// round: focus rounds finished in this cycle. phase: what comes next. until: when the running break ends (null = not started).
const POMO_IDLE = { round: 0, phase: 'work', until: null, pausedAt: null };
// "Plant a tree" and Pomodoro both count down to a fixed length; only Free focus counts up.
export const isTimed = (mode) => mode !== 'stopwatch';

const defaults = () => ({
  coins: 0,
  owned: ['oak', 'pine'],
  ownedSounds: FREE_SOUNDS,
  selected: 'oak',
  wish: 'bobo',
  sessions: [],
  tags: TAGS,
  settings: { mode: 'timer', deep: true, tag: 'work', haptics: true, sfx: true, awake: true, saver: true, auto: false, goal: 60, breakMin: 5, sounds: {}, ...POMO_DEFAULTS },
  pomo: POMO_IDLE,
  active: null,
  harvest: null,
  ach: {},
  quests: { date: dayKey(), claimed: {} },
  claims: {},
  boosts: 0,
  boostDay: '',
  freezes: 0,
  frozen: {},
  onboarded: false,
  deleted: [], // keys of sessions the player removed, so cloud sync does not bring them back
  prefsAt: 0, // when settings / selected plant / wish last changed (last writer wins across devices)
  seeds: [], // surprise seeds waiting to be planted (lib/seeds.js)
  seedsUsed: [], // ids of seeds already planted, so cloud sync does not bring them back
  seedQueue: [], // finished sessions still waiting for their seed roll (this device only)
  garden: {}, // decorated grove: positions of plants and decorations (lib/garden.js)
  ownedDecor: [], // decorations bought with coins
});

function load() {
  try {
    const raw = JSON.parse(localStorage.getItem(KEY));
    if (raw) {
      const d = defaults(), s = { ...d, ...raw, settings: { ...d.settings, ...raw.settings } };
      // Drop anything that refers to a species or sound this build does not know, so a stale save cannot crash a screen.
      s.sessions = s.sessions.filter((x) => x && SP[x.species]);
      s.owned = [...new Set(['oak', 'pine', ...s.owned.filter((id) => SP[id])])];
      s.ownedSounds = [...new Set([...FREE_SOUNDS, ...s.ownedSounds.filter((id) => SOUNDS.some((x) => x.id === id))])];
      if (!s.owned.includes(s.selected)) s.selected = 'oak';
      if (s.wish && (!SP[s.wish] || SP[s.wish].exclusive || s.owned.includes(s.wish))) s.wish = null;
      if (s.active && !SP[s.active.species]) s.active = null;
      if (!s.tags.length) s.tags = d.tags;
      if (!Array.isArray(s.deleted)) s.deleted = [];
      if (!s.pomo || !['work', 'short', 'long'].includes(s.pomo.phase)) s.pomo = POMO_IDLE;
      for (const k of ['seeds', 'seedsUsed', 'seedQueue']) if (!Array.isArray(s[k])) s[k] = [];
      s.seeds = s.seeds.filter((x) => validSeed(x, SP));
      s.garden = mergeGarden(s.garden, {}, SP);
      s.ownedDecor = Array.isArray(s.ownedDecor) ? s.ownedDecor.filter((id) => DC[id]) : [];
      return s;
    }
  } catch {}
  return defaults();
}

let state = load();
const subs = new Set();
const persist = () => { try { localStorage.setItem(KEY, JSON.stringify(state)); } catch {} };
const commit = (next) => { state = next; persist(); subs.forEach((f) => f()); };
const subscribe = (f) => { subs.add(f); return () => subs.delete(f); };

export const getState = () => state;
export const useStore = () => useSyncExternalStore(subscribe, getState);
export const set = (patch) => commit({ ...state, ...patch });
export const setSetting = (k, v) => commit({ ...state, prefsAt: Date.now(), settings: { ...state.settings, [k]: v } });
// Cloud sync swaps in merged data through this (see lib/sync.js). Returns the state it replaced.
export const applySynced = (fn) => { const before = state; commit(fn(before)); return before; };
const wipeHooks = new Set();
export const onWipe = (f) => { wipeHooks.add(f); return () => wipeHooks.delete(f); };
export const haptic = (p) => { if (state.settings.haptics) try { navigator.vibrate?.(p); } catch {} };
export const sfx = (k) => state.settings.sfx && audio.chime(k);

/* ---------- derived ---------- */

const dayNum = (k) => Math.round(new Date(`${k}T12:00:00`).getTime() / 864e5);
const minutesIn = (s, a, b) => s.sessions.reduce((n, x) => n + (x.ok && x.end >= a && x.end < b ? x.secs : 0), 0) / 60;

export function okDays(s) {
  return new Set(s.sessions.filter((x) => x.ok).map((x) => dayKey(x.end)));
}

// Shielded days keep a streak alive but do not add to it.
export function streakOf(s) {
  const days = okDays(s), d = new Date();
  d.setHours(12, 0, 0, 0);
  if (!days.has(dayKey(d))) d.setDate(d.getDate() - 1);
  let n = 0;
  while (days.has(dayKey(d)) || s.frozen[dayKey(d)]) {
    if (days.has(dayKey(d))) n++;
    d.setDate(d.getDate() - 1);
  }
  return n;
}

export function bestStreak(s) {
  const nums = [...new Set([...okDays(s), ...Object.keys(s.frozen)])].map(dayNum).sort((a, b) => a - b);
  let best = 0, run = 0;
  nums.forEach((n, i) => { run = i && n - nums[i - 1] === 1 ? run + 1 : 1; best = Math.max(best, run); });
  return Math.max(best, streakOf(s));
}

export const xpOf = (s) => Math.floor(s.sessions.reduce((n, x) => n + (x.ok ? x.secs : 0), 0) / 60);

export function levelInfo(xp) {
  const need = (n) => 15 * n * (n + 1); // cumulative minutes to finish level n
  let level = 1;
  while (xp >= need(level)) level++;
  const lo = need(level - 1), hi = need(level);
  return { level, title: LEVELS[Math.min(LEVELS.length - 1, Math.floor((level - 1) / 2))], into: xp - lo, span: hi - lo };
}

export function lifetime(s) {
  const ok = s.sessions.filter((x) => x.ok), byDay = {};
  ok.forEach((x) => { const k = dayKey(x.end); byDay[k] = (byDay[k] || 0) + 1; });
  return {
    trees: ok.length,
    dead: s.sessions.length - ok.length,
    minutes: ok.reduce((n, x) => n + x.secs, 0) / 60,
    longest: ok.reduce((n, x) => Math.max(n, x.secs), 0) / 60,
    best: bestStreak(s),
    species: s.owned.length,
    owned: s.owned,
    grown: [...new Set(ok.map((x) => x.species))],
    buyable: BUYABLE.filter((x) => s.owned.includes(x.id)).length,
    golden: ok.filter((x) => x.golden).length,
    blessings: totalBlessings(ok),
    maxDay: Math.max(0, ...Object.values(byDay)),
    early: ok.some((x) => { const h = new Date(x.start).getHours(); return h >= 4 && h < 7; }),
    night: ok.some((x) => { const h = new Date(x.end).getHours(); return h >= 22 || h < 4; }),
  };
}

export function todayMinutes(s) {
  const k = dayKey();
  return s.sessions.reduce((n, x) => n + (x.ok && dayKey(x.end) === k ? x.secs : 0), 0) / 60;
}

export function questsOf(s) {
  const k = dayKey(), r = mulberry(+k.replace(/-/g, ''));
  const t = s.sessions.filter((x) => dayKey(x.end) === k), ok = t.filter((x) => x.ok);
  const T = {
    min: ok.reduce((n, x) => n + x.secs, 0) / 60,
    count: ok.length,
    clean: t.length === ok.length ? ok.length : 0,
    long: ok.some((x) => x.secs >= 2700) ? 1 : 0,
    tags: new Set(ok.map((x) => x.tag)).size,
    deep: ok.some((x) => x.deep) ? 1 : 0,
    noon: ok.some((x) => new Date(x.end).getHours() < 12) ? 1 : 0,
  };
  return QUESTS.map((slot) => {
    const q = slot[Math.floor(r() * slot.length)], v = Math.min(q.goal, Math.floor(T[q.k]));
    return { ...q, v, done: v >= q.goal, claimed: s.quests.date === k && !!s.quests.claimed[q.id] };
  });
}

// The monthly challenge plus the seasonal event that is running now (or, failing that, the next one).
export function challengesOf(s) {
  const now = new Date(), y = now.getFullYear(), m = now.getMonth(), t = +now;
  const a = +new Date(y, m, 1), b = +new Date(y, m + 1, 1), mk = `m-${y}-${m + 1}`;
  const mv = Math.min(MONTHLY.goal, Math.floor(minutesIn(s, a, b)));
  const monthly = { key: mk, name: `${now.toLocaleDateString('en-SG', { month: 'long' })} challenge`, text: 'Focus for 15 hours this month', v: mv, goal: MONTHLY.goal, shown: `${Math.floor(mv / 60)}h ${mv % 60}m / 15h`, reward: MONTHLY.rewards[(y * 12 + m) % MONTHLY.rewards.length], a, b, active: true, claimed: !!s.claims[mk] };
  const windows = [y, y + 1].flatMap((yr) => EVENTS.map((E) => ({ ...E, key: `e-${E.id}-${yr}`, a: +new Date(yr, E.from[0] - 1, E.from[1]), b: +new Date(yr, E.to[0] - 1, E.to[1] + 1) })));
  const E = windows.filter((w) => w.b > t).sort((p, q) => p.a - q.a)[0];
  const active = t >= E.a;
  const ev = active ? Math.min(E.goal, s.sessions.filter((x) => x.ok && x.end >= E.a && x.end < E.b).length) : 0;
  return { monthly, event: { ...E, text: `Grow ${E.goal} plants during ${E.name}`, v: ev, shown: `${ev} / ${E.goal}`, active, claimed: !!s.claims[E.key] } };
}

// Every seasonal event, ordered by its next (or current) window.
export function eventCalendar(s) {
  const t = Date.now(), y = new Date().getFullYear();
  return EVENTS.map((E) => {
    const w = [y, y + 1].map((yr) => ({ a: +new Date(yr, E.from[0] - 1, E.from[1]), b: +new Date(yr, E.to[0] - 1, E.to[1] + 1), yr })).find((x) => x.b > t);
    return { ...E, ...w, active: t >= w.a, days: Math.ceil((w.a - t) / 864e5), owned: s.owned.includes(E.reward) };
  }).sort((p, q) => p.a - q.a);
}

export const setWish = (id) => commit({ ...state, prefsAt: Date.now(), wish: state.wish === id ? null : id });

export function periodRange(kind, off) {
  const d = new Date();
  d.setHours(0, 0, 0, 0);
  const f = (x, o) => x.toLocaleDateString('en-SG', o);
  let a, b, label;
  if (kind === 'day') {
    d.setDate(d.getDate() + off);
    a = new Date(d); b = new Date(d); b.setDate(b.getDate() + 1);
    label = off === 0 ? 'Today' : off === -1 ? 'Yesterday' : f(a, { weekday: 'short', day: 'numeric', month: 'short' });
  } else if (kind === 'week') {
    d.setDate(d.getDate() - ((d.getDay() + 6) % 7) + off * 7);
    a = new Date(d); b = new Date(d); b.setDate(b.getDate() + 7);
    label = off === 0 ? 'This week' : `${f(a, { day: 'numeric', month: 'short' })} – ${f(new Date(b - 1), { day: 'numeric', month: 'short' })}`;
  } else if (kind === 'month') {
    a = new Date(d.getFullYear(), d.getMonth() + off, 1); b = new Date(a.getFullYear(), a.getMonth() + 1, 1);
    label = f(a, { month: 'long', year: 'numeric' });
  } else {
    a = new Date(d.getFullYear() + off, 0, 1); b = new Date(a.getFullYear() + 1, 0, 1);
    label = String(a.getFullYear());
  }
  return { a: +a, b: +b, label };
}

/* ---------- session clock ---------- */

// Paused time never counts as focus. The allowance is capped, so a pause left running resumes by itself.
// `|| 0`: sessions started by an older build have no pause fields.
export const pausedTotal = (a, now) => (a.pausedMs || 0) + (a.pausedAt ? Math.max(0, Math.min(now - a.pausedAt, PAUSE_MAX - (a.pausedMs || 0))) : 0);
export const isPaused = (a, now) => !!a.pausedAt && now - a.pausedAt < PAUSE_MAX - (a.pausedMs || 0);
export const pauseLeft = (a, now) => PAUSE_MAX - pausedTotal(a, now);
export const elapsedOf = (a, now) => Math.max(0, ((now - a.start - pausedTotal(a, now)) / 1000) * SPEED);

export function togglePause() {
  const a = state.active, now = Date.now();
  if (!a) return;
  if (a.pausedAt) commit({ ...state, active: { ...a, pausedMs: pausedTotal(a, now), pausedAt: null } });
  else if ((a.pausedMs || 0) < PAUSE_MAX) commit({ ...state, active: { ...a, pausedAt: now } });
}

// Folds an expired pause back into the session so the UI shows it as running again.
export function settlePause() {
  const a = state.active, now = Date.now();
  if (a?.pausedAt && !isPaused(a, now)) commit({ ...state, active: { ...a, pausedMs: PAUSE_MAX, pausedAt: null } });
}

/* ---------- actions ---------- */

function award(next, at) {
  const L = lifetime(next), unlocked = [];
  for (const A of ACHIEVEMENTS) {
    if (next.ach[A.id] || !A.test(L)) continue;
    unlocked.push(A);
    next = { ...next, ach: { ...next.ach, [A.id]: at }, coins: next.coins + A.reward };
  }
  return [next, unlocked];
}

// Pays out one or more grown plants: coins, golden blooms, boost, daily-goal boost, milestones.
function reward(s, drafts, totalMin, at) {
  const before = { streak: streakOf(s), level: levelInfo(xpOf(s)).level, today: todayMinutes(s) };
  const boosted = s.boosts > 0;
  const sessions = drafts.map((d) => ({ ...d, golden: Math.random() < 0.06 + Math.min(d.secs / 60, 120) / 1200, coins: 0 }));
  const golden = sessions.some((x) => x.golden);
  let coins = Math.max(1, Math.round(totalMin * 0.5 * (1 + Math.min(before.streak, 10) * 0.03)));
  if (golden) coins *= 2;
  if (boosted) coins *= 2;
  const firstBloom = !s.sessions.some((x) => x.ok && dayKey(x.end) === dayKey(at));
  if (firstBloom) coins += FIRST_BLOOM;
  // Bobo + Jobo grown on the same day: one blessing for each new matched pair, every time it happens.
  const bk = dayKey(at), blessed = blessingsOn([...s.sessions, ...sessions], bk) - blessingsOn(s.sessions, bk);
  if (blessed > 0) coins += blessed * BLESSING_REWARD;
  sessions[0].coins = coins;
  let next = { ...s, sessions: [...s.sessions, ...sessions], coins: s.coins + coins, boosts: s.boosts - (boosted ? 1 : 0) }, unlocked;
  const today = dayKey(), boostEarned = before.today < s.settings.goal && todayMinutes(next) >= s.settings.goal && s.boostDay !== today;
  if (boostEarned) next = { ...next, boosts: next.boosts + 1, boostDay: today };
  [next, unlocked] = award(next, at);
  const streak = streakOf(next), level = levelInfo(xpOf(next));
  // Grown plants of a species keep evolving as more of them are grown (lib/evolution.js).
  const evolved = evolvedBy(s.sessions, sessions.filter((x) => x.ok));
  return [next, { evolved, sessions, session: sessions[0], minutes: totalMin, coins, golden, boosted, firstBloom, boostEarned, unlocked, streak, streakUp: streak > before.streak, level, levelUp: level.level > before.level, blessed: Math.max(0, blessed), blessings: totalBlessings(next.sessions) }];
}

export function startSession(note = '') {
  const { settings: c } = state, now = Date.now(), pomo = c.mode === 'pomo';
  const planned = pomo ? c.pomoWork * 60 : c.mode === 'timer' ? SP[state.selected].min * 60 : MAX_SW;
  // Starting a focus round always ends any break that was still pending.
  const extra = pomo ? { pomo: { ...state.pomo, phase: 'work', until: null, pausedAt: null } } : {};
  commit({ ...state, ...extra, active: { start: now, seen: now, pausedAt: null, pausedMs: 0, planned, mode: c.mode, species: pomo ? pomoSpecies(state) : state.selected, tag: c.tag, note: note.trim(), deep: c.deep } });
}

/* ---------- pomodoro ---------- */

// A round grows the chosen tree only if the round is long enough for it; otherwise the biggest owned tree that fits.
export function pomoSpecies(s) {
  const work = s.settings.pomoWork, sel = SP[s.selected];
  if (sel.min <= work) return sel.id;
  const fits = s.owned.map((id) => SP[id]).filter((x) => x.min <= work).sort((a, b) => b.min - a.min);
  return fits[0]?.id || 'pine';
}

export const breakMs = (s, phase) => (s.settings[phase === 'long' ? 'pomoLong' : 'pomoShort'] * 60000) / SPEED;
// Remaining break time is derived from the end timestamp, so it stays right while the tab sleeps.
export const breakLeft = (p, now) => (p.until ? Math.max(0, p.until - (p.pausedAt || now)) : 0);

export function startBreak(at = Date.now()) {
  const p = state.pomo;
  if (p.phase === 'work' || p.until) return;
  commit({ ...state, pomo: { ...p, until: at + breakMs(state, p.phase), pausedAt: null } });
}

// Pausing a break freezes it; resuming pushes the end time back by however long it sat paused.
export function toggleBreakPause() {
  const p = state.pomo, now = Date.now();
  if (!p.until) return;
  commit({ ...state, pomo: p.pausedAt ? { ...p, until: p.until + (now - p.pausedAt), pausedAt: null } : { ...p, pausedAt: now } });
}

// Ends the break (finished or skipped). A long break closes the cycle, so the round count starts over.
export function endBreak() {
  const p = state.pomo;
  if (p.phase === 'work') return;
  commit({ ...state, pomo: { ...POMO_IDLE, round: p.phase === 'long' ? 0 : p.round } });
}

export const resetPomo = () => commit({ ...state, pomo: POMO_IDLE });

export const cancelSession = () => commit({ ...state, active: null });

// A web app cannot tell a locked phone from another app, so time away is held for an honest check-in.
// Stored on the session so a reload cannot skip the question.
export function markAway(failAt, ms) {
  const a = state.active;
  if (a && !a.checkin) commit({ ...state, active: { ...a, checkin: { failAt, ms } } });
}
export function clearCheckin() {
  const a = state.active;
  if (a?.checkin) commit({ ...state, active: { ...a, checkin: null } });
}

// Liveness marker: lets a relaunch tell "app was killed mid-session" from "still running".
export function heartbeat() {
  if (!state.active) return;
  state = { ...state, active: { ...state.active, seen: Date.now() } };
  persist();
}

// Ends a "Plant a tree" session, or records a withered plant for either mode.
export function finishSession(ok, at = Date.now(), reason) {
  const s = state, a = s.active;
  if (!a) return null;
  const el = elapsedOf(a, at), timer = isTimed(a.mode);
  const secs = Math.round(timer ? (ok ? a.planned : Math.min(el, a.planned)) : Math.min(el, MAX_SW));
  const draft = { id: at, start: a.start, end: at, secs, p: timer ? secs / a.planned : Math.min(1, secs / MIN_SW), species: a.species, tag: a.tag, note: a.note, ok, golden: false, coins: 0, deep: a.deep, mode: a.mode };
  if (!ok) {
    commit({ ...s, active: null, sessions: [...s.sessions, draft] });
    return { sessions: [draft], session: draft, minutes: secs / 60, coins: 0, unlocked: [], reason };
  }
  let [next, r] = reward({ ...s, active: null }, [draft], secs / 60, at);
  if (a.mode === 'pomo') {
    // A finished round moves the cycle on. The break starts at the moment the round ended, even if the app was asleep.
    const round = s.pomo.round + 1, phase = round >= s.settings.pomoEvery ? 'long' : 'short';
    next = { ...next, pomo: { round, phase, until: s.settings.pomoAutoBreak ? at + breakMs(s, phase) : null, pausedAt: null } };
    r = { ...r, pomo: next.pomo };
  }
  commit(queueSeed(next, { id: draft.id, start: draft.start, end: draft.end, secs }));
  return r;
}

// Ends Free focus. Under the minimum the plant withers; otherwise the minutes wait to be spent on trees.
export function stopFree(at = Date.now(), reason = 'short') {
  const a = state.active;
  if (!a) return null;
  const el = elapsedOf(a, at);
  if (el < MIN_SW) return { failed: finishSession(false, at, reason) };
  commit({ ...state, active: null, harvest: { start: a.start, end: at, secs: Math.round(Math.min(el, MAX_SW)), tag: a.tag, note: a.note, deep: a.deep } });
  return { harvest: true };
}

// Spends harvested minutes on a chosen set of owned species. Unspent minutes still earn coins.
export function confirmHarvest(ids) {
  const s = state, h = s.harvest;
  if (!h || !ids.length || ids.some((id) => !s.owned.includes(id))) return null;
  const used = ids.reduce((n, id) => n + SP[id].min * 60, 0);
  if (used > h.secs) return null;
  const drafts = ids.map((id, i) => ({ id: h.end + i, start: h.start, end: h.end, secs: SP[id].min * 60 + (i === 0 ? h.secs - used : 0), p: 1, species: id, tag: h.tag, note: h.note, ok: true, deep: h.deep, mode: 'stopwatch' }));
  const [next, r] = reward({ ...s, harvest: null }, drafts, h.secs / 60, h.end);
  commit(queueSeed(next, { id: h.end, start: h.start, end: h.end, secs: h.secs })); // one roll per Free focus session
  return r;
}

export function buy(id) {
  const sp = SP[id];
  if (!sp || sp.exclusive || !inSeason(sp) || state.owned.includes(id) || state.coins < sp.price) return false;
  const [next, unlocked] = award({ ...state, coins: state.coins - sp.price, owned: [...state.owned, id], selected: id, wish: state.wish === id ? null : state.wish }, Date.now());
  commit(next);
  return unlocked;
}

/* ---------- surprise seeds (lib/seeds.js, rolled by lib/seedRoll.js) ---------- */

// A grown session of 10+ minutes waits here for its roll. Only finished sessions get in, so a roll can never be retried
// by cancelling, and each session is queued once.
function queueSeed(s, x) {
  if (x.secs < SEED_MIN_MIN * 60 || s.seedQueue.some((q) => q.id === String(x.id))) return s;
  return { ...s, seedQueue: [...s.seedQueue, { ...x, id: String(x.id) }].slice(-50) };
}

// Settles one queued roll: removes it and, if a seed dropped, puts it in the pouch. Both in one commit.
export function settleSeedRoll(qid, seed) {
  const s = state;
  if (!s.seedQueue.some((q) => q.id === qid)) return;
  const add = seed && validSeed(seed, SP) && !s.seedsUsed.includes(seed.id) && !s.seeds.some((x) => x.id === seed.id);
  commit({ ...s, seedQueue: s.seedQueue.filter((q) => q.id !== qid), seeds: add ? [...s.seeds, seed] : s.seeds });
}

// Plants a seed from the pouch: a new plant joins the Nursery for good; a plant you already own pays coins instead.
export function plantSeed(id) {
  const s = state, seed = s.seeds.find((x) => x.id === id);
  if (!seed) return null;
  const base = { ...s, seeds: s.seeds.filter((x) => x.id !== id), seedsUsed: [...s.seedsUsed, id] };
  if (s.owned.includes(seed.species)) {
    commit({ ...base, coins: s.coins + SEED_COINS[seed.tier] });
    return { ...seed, coins: SEED_COINS[seed.tier], unlocked: [] };
  }
  const [next, unlocked] = award({ ...base, owned: [...s.owned, seed.species], wish: s.wish === seed.species ? null : s.wish }, Date.now());
  commit(next);
  return { ...seed, coins: 0, unlocked };
}

export const select = (id) => state.owned.includes(id) && commit({ ...state, selected: id, prefsAt: Date.now() });

export function buySound(id) {
  const snd = SOUNDS.find((x) => x.id === id);
  if (!snd || state.ownedSounds.includes(id) || state.coins < snd.price) return false;
  commit({ ...state, coins: state.coins - snd.price, ownedSounds: [...state.ownedSounds, id] });
  return true;
}

export function buyShield() {
  if (state.coins < SHIELD_PRICE || state.freezes >= MAX_SHIELDS) return false;
  commit({ ...state, coins: state.coins - SHIELD_PRICE, freezes: state.freezes + 1 });
  return true;
}

// Claiming the day's third quest also grants a 2× coin boost for the next session.
// Coins from outside the grove, e.g. a competition prize.
export const addCoins = (n) => commit({ ...state, coins: state.coins + Math.max(0, Math.round(n)) });

export function claimQuest(id) {
  const all = questsOf(state), q = all.find((x) => x.id === id);
  if (!q || !q.done || q.claimed) return null;
  const boost = all.every((x) => x.id === id || x.claimed);
  commit({ ...state, coins: state.coins + q.reward, boosts: state.boosts + (boost ? 1 : 0), quests: { date: dayKey(), claimed: { ...state.quests.claimed, [id]: 1 } } });
  return { reward: q.reward, boost };
}

export function claimChallenge(key) {
  const { monthly, event } = challengesOf(state), c = [monthly, event].find((x) => x.key === key);
  if (!c || !c.active || c.claimed || c.v < c.goal) return null;
  const dupe = state.owned.includes(c.reward);
  const [next] = award({ ...state, claims: { ...state.claims, [key]: 1 }, coins: state.coins + (dupe ? DUPLICATE_REWARD : 0), owned: dupe ? state.owned : [...state.owned, c.reward] }, Date.now());
  commit(next);
  return dupe ? { coins: DUPLICATE_REWARD } : { species: c.reward };
}

export const weeklyNow = (s) => weeklyOf(s.sessions, s.claims);

// Claims one weekly challenge (coins + its badge). The third one claimed in a week also unlocks WEEKLY_PLANT
// (or pays DUPLICATE_REWARD if it is already owned).
export function claimWeekly(id) {
  const w = weeklyNow(state), c = w.list.find((x) => x.id === id);
  if (!c || !c.done || c.claimed) return null;
  let claims = { ...state.claims, [c.key]: 1 }, coins = state.coins + c.reward, owned = state.owned, plant = null, dupe = 0;
  if (w.list.every((x) => x.id === id || x.claimed) && !claims[w.key]) {
    claims = { ...claims, [w.key]: 1 };
    if (owned.includes(WEEKLY_PLANT)) { dupe = DUPLICATE_REWARD; coins += dupe; } else { owned = [...owned, WEEKLY_PLANT]; plant = WEEKLY_PLANT; }
  }
  const [next] = award({ ...state, claims, coins, owned }, Date.now());
  commit(next);
  return { reward: c.reward, badge: c.badge, plant, dupe };
}

export function deleteSession(id) {
  const gone = state.sessions.filter((x) => x.id === id);
  commit({ ...state, sessions: state.sessions.filter((x) => x.id !== id), deleted: [...state.deleted, ...gone.map(skey)].slice(-MAX_TOMBS) });
}

export function addTag(name) {
  name = name.trim().slice(0, 16);
  if (!name) return;
  const id = `t${Date.now()}`;
  commit({ ...state, tags: [...state.tags, { id, name, color: TAG_COLORS[state.tags.length % TAG_COLORS.length] }], settings: { ...state.settings, tag: id } });
}

export const isCustomTag = (id) => !TAGS.some((t) => t.id === id);

export function removeTag(id) {
  if (!isCustomTag(id)) return;
  const tags = state.tags.filter((t) => t.id !== id);
  commit({ ...state, tags, settings: { ...state.settings, tag: state.settings.tag === id ? tags[0].id : state.settings.tag } });
}

// Runs on launch/resume: resets daily quests and spends shields on missed days.
export function rollover() {
  const s = state, today = dayKey(), patch = {};
  if (s.quests.date !== today) patch.quests = { date: today, claimed: {} };
  const days = okDays(s), d = new Date(), missed = [];
  d.setHours(12, 0, 0, 0);
  d.setDate(d.getDate() - 1);
  const live = () => days.has(dayKey(d)) || s.frozen[dayKey(d)];
  while (missed.length <= s.freezes && !live()) { missed.push(dayKey(d)); d.setDate(d.getDate() - 1); }
  let used = 0;
  if (missed.length && missed.length <= s.freezes && live()) {
    used = missed.length;
    patch.freezes = s.freezes - used;
    patch.frozen = { ...s.frozen, ...Object.fromEntries(missed.map((k) => [k, 1])) };
  }
  if (Object.keys(patch).length) commit({ ...s, ...patch });
  return used;
}

export const exportData = () => JSON.stringify({ ...state, active: null, harvest: null }, null, 2);

export function importData(text) {
  const raw = JSON.parse(text);
  if (!raw || !Array.isArray(raw.sessions) || !Array.isArray(raw.owned)) throw new Error('bad file');
  const d = defaults(), obj = (x) => (x && typeof x === 'object' && !Array.isArray(x) ? x : {});
  commit({
    ...d,
    coins: Math.max(0, +raw.coins || 0),
    owned: [...new Set(['oak', 'pine', ...raw.owned.filter((id) => SP[id])])],
    ownedSounds: [...new Set([...FREE_SOUNDS, ...(Array.isArray(raw.ownedSounds) ? raw.ownedSounds.filter((id) => SOUNDS.some((x) => x.id === id)) : [])])],
    selected: SP[raw.selected] && raw.owned.includes(raw.selected) ? raw.selected : 'oak',
    sessions: raw.sessions.filter((x) => x && Number.isFinite(x.start) && Number.isFinite(x.end) && Number.isFinite(x.secs) && SP[x.species]),
    tags: Array.isArray(raw.tags) && raw.tags.length ? raw.tags.map((t) => ({ id: String(t.id), name: String(t.name).slice(0, 16), color: /^#[0-9a-f]{6}$/i.test(t.color) ? t.color : '#34d399' })) : d.tags,
    settings: { ...d.settings, ...obj(raw.settings) },
    ach: obj(raw.ach),
    claims: obj(raw.claims),
    boosts: Math.max(0, Math.min(9, +raw.boosts || 0)),
    boostDay: typeof raw.boostDay === 'string' ? raw.boostDay : '',
    freezes: Math.max(0, Math.min(MAX_SHIELDS, +raw.freezes || 0)),
    frozen: obj(raw.frozen),
    onboarded: true,
    prefsAt: Date.now(),
    garden: mergeGarden(raw.garden, {}, SP),
    ownedDecor: Array.isArray(raw.ownedDecor) ? raw.ownedDecor.filter((id) => DC[id]) : [],
  });
}

// Another account's data must never leak into this one: used when a different person signs in here.
export const startFresh = () => commit({ ...defaults(), onboarded: true });

// Erases this device only. Signed in, the next sync brings your cloud copy back (see README).
export function resetAll() {
  commit({ ...defaults(), onboarded: true });
  wipeHooks.forEach((f) => f());
}

/* ---------- grove decorating (lib/garden.js) ---------- */

// Every change stamps the item with a time later than its last one, so the newest edit wins across devices.
const stamp = (id) => Math.max(Date.now(), (state.garden[id]?.at || 0) + 1);
const putItem = (id, it) => commit({ ...state, garden: { ...state.garden, [id]: { ...it, at: stamp(id) } } });

// Places one of your plants (once per species) or a decoration you have. Returns the new item's id.
export function placeItem(k, ref, u, v, metrics) {
  if (k === 'p' && !state.owned.includes(ref)) return null;
  if (k === 'd' && !hasDecor(ref, state.ownedDecor, metrics)) return null;
  const id = k === 'p' ? `p:${ref}` : newDecorId(ref);
  putItem(id, { k, ref, ...clampItem(k, ref, u, v) });
  return id;
}
export const moveItem = (id, k, ref, u, v) => putItem(id, { k, ref, ...clampItem(k, ref, u, v) });
export const removeItem = (id) => putItem(id, { gone: true });

// Several garden changes in one save: { id: { k, ref, u, v } | { gone: true } }. Returns what each item was
// before (undefined = it had no saved entry), which is exactly what undoGarden() needs to put things back.
export function editGarden(changes) {
  const prev = {}, next = { ...state.garden };
  for (const [id, it] of Object.entries(changes)) {
    const was = state.garden[id];
    prev[id] = was && !was.gone ? { k: was.k, ref: was.ref, u: was.u, v: was.v } : was ? { gone: true } : undefined;
    next[id] = it.gone ? { gone: true, at: stamp(id) } : { k: it.k, ref: it.ref, ...clampItem(it.k, it.ref, it.u, it.v), at: stamp(id) };
  }
  if (Object.keys(changes).length) commit({ ...state, garden: next });
  return prev;
}
// Puts items back as they were. An item that had no entry is removed (a placed decoration), unless it is a plant
// that had a default spot: the caller passes its old spot instead so it comes back exactly there.
export const undoGarden = (prev) => editGarden(Object.fromEntries(Object.entries(prev).map(([id, it]) => [id, it || { gone: true }])));

export function buyDecor(id) {
  const d = DC[id];
  if (!d || d.earn || !d.price || state.ownedDecor.includes(id) || state.coins < d.price) return false;
  commit({ ...state, coins: state.coins - d.price, ownedDecor: [...state.ownedDecor, id] });
  return true;
}
