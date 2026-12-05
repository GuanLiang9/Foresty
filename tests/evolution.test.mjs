// Run: npm test   (rules in src/lib/evolution.js)
import test from 'node:test';
import assert from 'node:assert/strict';
import { STAGES, STREAK_BONUS, growthBySpecies, stageFor, stagesBySpecies, evolvedBy, evolutionOf } from '../src/lib/evolution.js';
import { mergeDocs, toDoc } from '../src/lib/merge.js';

const day = (d, h = 10) => +new Date(2026, 10, d, h);
let n = 0;
const S = (species, end, ok = true) => ({ id: ++n, start: end - 15e5, end, secs: 1500, species, ok, tag: 'work' });
// k sessions of one species, each on its own day with a gap between, so no streak bonus applies.
const spaced = (species, k, from = 1) => [...Array(k)].map((_, i) => S(species, day(from + i * 2)));

test('stage thresholds: Grown, Flourishing at 3, Radiant at 8, Ancient at 20', () => {
  assert.deepEqual(STAGES.map((x) => x.at), [0, 3, 8, 20]);
  assert.deepEqual([0, 1, 2.5, 3, 7.5, 8, 19.5, 20, 400].map(stageFor), [0, 0, 0, 1, 1, 2, 2, 3, 3]);
});

test('a plant you already have starts at Grown (its current look), never lower', () => {
  assert.equal(stagesBySpecies(spaced('sakura', 1)).sakura, 0);
  assert.equal(evolutionOf(0).name, 'Grown');
});

test('history counts: existing groves get their stage straight from past sessions', () => {
  const st = stagesBySpecies([...spaced('sakura', 9), ...spaced('oak', 3, 1)]);
  assert.equal(st.sakura, 2);
  assert.equal(st.oak, 1);
});

test('withered sessions do not add growth', () => {
  const s = [...spaced('tulip', 2), S('tulip', day(20), false), S('tulip', day(22), false)];
  assert.equal(growthBySpecies(s).tulip, 2);
});

test('sessions on day 3+ of a streak earn the bonus', () => {
  const s = [S('roses', day(1)), S('roses', day(2)), S('roses', day(3)), S('roses', day(4))];
  assert.equal(growthBySpecies(s).roses, 4 + 2 * STREAK_BONUS);
});

test('evolvedBy reports only the species that crossed a threshold', () => {
  const before = [...spaced('sakura', 2), ...spaced('oak', 1)];
  assert.deepEqual(evolvedBy(before, [S('sakura', day(30))]), [{ species: 'sakura', stage: 1 }]);
  assert.deepEqual(evolvedBy(before, [S('oak', day(30))]), []);
});

test('evolution progress reports the next threshold', () => {
  const e = evolutionOf(5);
  assert.equal(e.stage, 1);
  assert.equal(e.next, 8);
  assert.equal(e.into, 0.4);
  assert.equal(evolutionOf(25).next, null);
});

test('cloud sync: stages follow the merged sessions, so two devices add up and nothing is lost', () => {
  const base = { coins: 0, boosts: 0, freezes: 0, owned: ['oak', 'pine', 'sakura'], ownedSounds: [], tags: [], ach: {}, claims: {}, frozen: {}, quests: {}, deleted: [], settings: {}, selected: 'sakura', wish: null, prefsAt: 0 };
  const phone = toDoc({ ...base, sessions: spaced('sakura', 5, 1) });
  const laptop = toDoc({ ...base, sessions: spaced('sakura', 4, 40) });
  const merged = mergeDocs(phone, laptop, {});
  assert.equal(stagesBySpecies(merged.sessions).sakura, 2); // 9 sessions: Radiant on both devices
  assert.ok(stagesBySpecies(merged.sessions).sakura >= stagesBySpecies(phone.sessions).sakura);
  // An empty fresh device never lowers a stage.
  const fresh = mergeDocs(toDoc({ ...base, sessions: [] }), merged, {});
  assert.equal(stagesBySpecies(fresh.sessions).sakura, 2);
});
