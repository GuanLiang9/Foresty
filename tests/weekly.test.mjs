// Run: npm test   (rules in src/lib/weekly.js)
import test from 'node:test';
import assert from 'node:assert/strict';
import { weekStart, weeklyPick, weeklyCounts, weeklyOf, badgesOf, perfectWeeks } from '../src/lib/weekly.js';
import { WEEKLY, WEEKLY_PICK, SP, WEEKLY_PLANT, sourceOf } from '../src/data.js';
import { mergeDocs } from '../src/lib/merge.js';
import { dayKey } from '../src/lib/util.js';

// Wed 2 Dec 2026; that week starts Mon 30 Nov.
const WED = +new Date(2026, 11, 2, 15);
let n = 0;
const S = (end, o = {}) => ({ id: ++n, start: end - 15e5, end, secs: 1500, species: 'oak', ok: true, mode: 'timer', ...o });

test('weeks start on Monday at midnight, local time', () => {
  assert.equal(dayKey(weekStart(WED)), '2026-11-30');
  assert.equal(new Date(weekStart(WED)).getHours(), 0);
  assert.equal(dayKey(weekStart(+new Date(2026, 11, 6, 23))), '2026-11-30'); // Sunday night
  assert.equal(dayKey(weekStart(+new Date(2026, 11, 7, 0, 5))), '2026-12-07'); // reset on Monday
});

test('three distinct challenges per week, stable within a week and rotating between weeks', () => {
  const a = weeklyPick(weekStart(WED));
  assert.equal(a.length, WEEKLY_PICK);
  assert.equal(new Set(a.map((c) => c.id)).size, WEEKLY_PICK);
  assert.deepEqual(weeklyPick(weekStart(WED + 864e5)).map((c) => c.id), a.map((c) => c.id));
  const seen = new Set();
  for (let w = 0; w < 12; w++) weeklyPick(weekStart(WED + w * 7 * 864e5)).forEach((c) => seen.add(c.id));
  assert.ok(seen.size >= 6, `rotation covers the pool (${seen.size})`);
});

test('counters: before noon, minutes, days, long, species, pomodoro, clean', () => {
  const a = weekStart(WED), d = (day, h) => +new Date(2026, 10, 30 + day, h);
  const s = [
    S(d(0, 9)), S(d(0, 10), { species: 'sakura' }), S(d(1, 11), { secs: 3000 }), S(d(2, 14), { mode: 'pomo' }), S(d(2, 16), { mode: 'pomo', species: 'tulip' }),
    S(d(-1, 9)), // last week: ignored
  ];
  const T = weeklyCounts(s, a, a + 7 * 864e5);
  assert.deepEqual(T, { noon: 3, min: 25 * 4 + 50, days: 3, long: 1, species: 3, pomo: 2, count: 5, clean: 5 });
  const withered = weeklyCounts([...s, S(d(3, 9), { ok: false })], a, a + 7 * 864e5);
  assert.equal(withered.clean, 0);
  assert.equal(withered.noon, 3);
});

test('4 sessions before noon completes Early Bird when it is drawn', () => {
  const E = WEEKLY.find((c) => c.id === 'early');
  assert.equal(E.goal, 4);
  // Find a week where early is drawn, then fill it.
  let t = WED;
  while (!weeklyPick(weekStart(t)).some((c) => c.id === 'early')) t += 7 * 864e5;
  const a = weekStart(t), s = [0, 1, 2, 3].map((i) => S(a + i * 864e5 + 9 * 36e5));
  const w = weeklyOf(s, {}, t), c = w.list.find((x) => x.id === 'early');
  assert.equal(c.v, 4);
  assert.ok(c.done);
  assert.equal(c.claimed, false);
  assert.equal(weeklyOf(s, { [c.key]: 1 }, t).list.find((x) => x.id === 'early').claimed, true);
  // Next week it resets.
  const next = weeklyOf(s, { [c.key]: 1 }, a + 7 * 864e5 + 36e5);
  assert.ok(next.list.every((x) => !x.claimed && x.v === 0));
});

test('badges stack across weeks and perfect weeks are counted', () => {
  const claims = { 'w-2026-11-30-early': 1, 'w-2026-12-07-early': 1, 'w-2026-12-07-hours': 1, 'w-2026-12-07-all': 1, 'm-2026-12': 1, 'e-xmas-2026': 1 };
  assert.deepEqual(badgesOf(claims), { early: 2, hours: 1 });
  assert.equal(perfectWeeks(claims), 1);
});

test('the weekly plant is a real exclusive species with a source for the Nursery', () => {
  assert.ok(SP[WEEKLY_PLANT]?.exclusive);
  assert.equal(sourceOf(WEEKLY_PLANT).name, 'Weekly challenges');
});

test('cloud sync: weekly claims union across devices, so a badge or plant is never lost or claimed twice', () => {
  const doc = (claims, owned) => ({ coins: 0, boosts: 0, freezes: 0, owned, ownedSounds: [], tags: [], sessions: [], deleted: [], ach: {}, claims, frozen: {}, quests: {}, prefs: { at: 0, settings: {}, selected: 'oak', wish: null } });
  const phone = doc({ 'w-2026-11-30-early': 1, 'w-2026-11-30-all': 1 }, ['oak', 'pine', WEEKLY_PLANT]);
  const laptop = doc({ 'w-2026-11-30-hours': 1 }, ['oak', 'pine']);
  const m = mergeDocs(phone, laptop, {});
  assert.deepEqual(badgesOf(m.claims), { early: 1, hours: 1 });
  assert.ok(m.owned.includes(WEEKLY_PLANT));
  const w = weeklyOf([], m.claims, WED);
  assert.equal(w.plantClaimed, true);
});
