// Run: npm test   (rules in src/lib/garden.js, src/lib/weather.js, sync in src/lib/merge.js)
import test from 'node:test';
import assert from 'node:assert/strict';
import { mergeGarden, clampItem, marginOf, layout, hasDecor, toXY, toUV, clampUV, freeSpot, SLOTS, DEFAULT_PLANTS, MAX_GONE } from '../src/lib/garden.js';
import { weatherAt, phaseAt, seasonOf } from '../src/lib/weather.js';
import { mergeDocs, toDoc, applyDoc } from '../src/lib/merge.js';
import { SP } from '../src/data.js';

const P = (ref, u, v, at) => ({ k: 'p', ref, u, v, at });
const D = (ref, u, v, at) => ({ k: 'd', ref, u, v, at });

test('garden merge: the later move wins, per item', () => {
  const phone = { 'p:oak': P('oak', 0.2, 0.2, 10), 'd:bench:a': D('bench', 0.5, 0.5, 5) };
  const web = { 'p:oak': P('oak', 0.8, 0.8, 20), 'd:bench:a': D('bench', 0.3, 0.3, 4) };
  const m = mergeGarden(phone, web, SP);
  assert.equal(m['p:oak'].u, 0.8);
  assert.equal(m['d:bench:a'].u, 0.5);
  assert.deepEqual(mergeGarden(web, phone, SP), m); // order does not matter
});

test('garden merge: a removal sticks and a tie goes to the removal', () => {
  const m = mergeGarden({ 'd:pond:x': { gone: true, at: 30 } }, { 'd:pond:x': D('pond', 0.5, 0.5, 20) }, SP);
  assert.equal(m['d:pond:x'].gone, true);
  const tie = mergeGarden({ 'd:pond:x': D('pond', 0.5, 0.5, 30) }, { 'd:pond:x': { gone: true, at: 30 } }, SP);
  assert.equal(tie['d:pond:x'].gone, true);
  // moved again after removal on another device: it comes back
  assert.ok(!mergeGarden({ 'd:pond:x': { gone: true, at: 30 } }, { 'd:pond:x': D('pond', 0.4, 0.4, 31) }, SP)['d:pond:x'].gone);
});

test('garden merge: unknown or broken items are dropped, positions clamped onto the island', () => {
  const m = mergeGarden({ 'p:nope': P('nope', 0.5, 0.5, 1), 'd:ufo:1': D('ufo', 0.5, 0.5, 1), 'p:oak': P('oak', 3, -1, 1), bad: { k: 'p', ref: 'pine', u: 'x', v: 0, at: 1 } }, null, SP);
  assert.deepEqual(Object.keys(m), ['p:oak']);
  assert.equal(m['p:oak'].u, 1 - marginOf('p', 'oak')); assert.equal(m['p:oak'].v, marginOf('p', 'oak'));
});

test('garden merge: removals are capped, newest kept', () => {
  const g = {};
  for (let i = 0; i < MAX_GONE + 50; i++) g[`d:stones:${i}`] = { gone: true, at: i };
  const m = mergeGarden(g, {}, SP);
  assert.equal(Object.keys(m).length, MAX_GONE);
  assert.ok(m[`d:stones:${MAX_GONE + 49}`] && !m['d:stones:0']);
});

test('sync: garden and bought decorations follow the account, empty device keeps the cloud layout', () => {
  const base = { owned: ['oak', 'pine'], sessions: [], tags: [], ach: {}, claims: {}, frozen: {}, quests: {}, prefs: {}, ownedSounds: [] };
  const cloud = { ...base, garden: { 'p:oak': P('oak', 0.3, 0.6, 50) }, ownedDecor: ['pond'] };
  const m = mergeDocs({ ...base }, cloud, {});
  assert.equal(m.garden['p:oak'].u, 0.3); assert.deepEqual(m.ownedDecor, ['pond']);
  const both = mergeDocs({ ...base, ownedDecor: ['bench', 'ufo'] }, cloud, {});
  assert.deepEqual(both.ownedDecor.sort(), ['bench', 'pond']);
  const s = applyDoc({ settings: {}, active: { start: 1 } }, m);
  assert.equal(toDoc(s).garden['p:oak'].v, 0.6); assert.deepEqual(s.active, { start: 1 });
});

test('default layout: grown plants without a saved spot get one, removed or unowned ones do not', () => {
  const growth = { oak: 5, pine: 2, sakura: 9, maple: 1 };
  const items = layout({ 'p:pine': { gone: true, at: 3 } }, growth, ['oak', 'pine', 'sakura']);
  assert.deepEqual(items.map((x) => x.ref), ['sakura', 'oak']); // most grown first, pine removed, maple not owned
  assert.ok(items.every((x) => x.auto && x.u > 0 && x.u < 1));
  assert.notDeepEqual([items[0].u, items[0].v], [items[1].u, items[1].v]);
  // a saved spot wins over the default
  const saved = layout({ 'p:oak': P('oak', 0.15, 0.85, 9) }, growth, ['oak']);
  assert.deepEqual(saved, [{ id: 'p:oak', ...P('oak', 0.15, 0.85, 9) }]);
  // a big grove shows at most DEFAULT_PLANTS automatically
  const many = Object.fromEntries(Object.keys(SP).map((id, i) => [id, i + 1]));
  assert.equal(layout({}, many, Object.keys(SP)).length, DEFAULT_PLANTS);
});

test('placement maths: picture <-> island coordinates round-trip, and free spots avoid items', () => {
  for (const [u, v] of [[0.2, 0.7], [0.5, 0.5], [0.9, 0.1]]) {
    const { x, y } = toXY(u, v), back = toUV(x, y);
    assert.ok(Math.abs(back.u - u) < 1e-9 && Math.abs(back.v - v) < 1e-9);
  }
  const off = toUV(-500, 900); // far off the island: pulled back onto its edge
  assert.ok(off.u >= clampUV(-9) && off.u <= clampUV(9) && off.v >= clampUV(-9) && off.v <= clampUV(9));
  const spot = freeSpot([{ u: SLOTS[0].u, v: SLOTS[0].v }]);
  assert.notDeepEqual(spot, SLOTS[0]);
});

test('decorations: free ones always, bought ones once owned, earned ones by milestone', () => {
  assert.ok(hasDecor('stones', [], {}));
  assert.ok(!hasDecor('pond', [], {})); assert.ok(hasDecor('pond', ['pond'], {}));
  assert.ok(!hasDecor('flowerbed', [], { grown: 9 })); assert.ok(hasDecor('flowerbed', [], { grown: 10 }));
  assert.ok(hasDecor('arch', [], { stage: 1 })); assert.ok(hasDecor('fairyring', [], { streak: 7 }));
  assert.ok(!hasDecor('ufo', ['ufo'], {}));
});

test('weather: phase by hour, season by month, same hour gives the same weather', () => {
  assert.equal(phaseAt(6), 'dawn'); assert.equal(phaseAt(12), 'day'); assert.equal(phaseAt(18), 'dusk'); assert.equal(phaseAt(23), 'night'); assert.equal(phaseAt(3), 'night');
  assert.equal(seasonOf(11), 'winter'); assert.equal(seasonOf(3), 'spring'); assert.equal(seasonOf(6), 'summer'); assert.equal(seasonOf(9), 'autumn');
  const t = new Date(2026, 11, 5, 14, 10).getTime();
  assert.deepEqual(weatherAt(t), weatherAt(t + 30 * 60000));
  // over a year it is mostly clear, with some rain and some fog
  const n = { clear: 0, rain: 0, fog: 0 };
  for (let d = 0; d < 365; d++) for (let h = 0; h < 24; h += 3) n[weatherAt(new Date(2026, 0, 1 + d, h).getTime()).kind]++;
  assert.ok(n.clear > n.rain + n.fog && n.rain > 100 && n.fog > 50, JSON.stringify(n));
});

test('big decorations stay on the grass: the pond is kept back from the edge, a lantern may go close', () => {
  const pond = clampItem('d', 'pond', 0.02, 0.98), lantern = clampItem('d', 'lantern', 0.02, 0.98);
  assert.ok(pond.u >= marginOf('d', 'pond') - 1e-9 && pond.v <= 1 - marginOf('d', 'pond') + 1e-9);
  assert.ok(marginOf('d', 'pond') > 0.14 && lantern.u < pond.u);
  // a pond saved too close to the edge (earlier build) is pulled in on merge and when drawn
  assert.equal(mergeGarden({ 'd:pond:x': D('pond', 0.05, 0.5, 1) }, {}, SP)['d:pond:x'].u, marginOf('d', 'pond'));
  assert.equal(layout({ 'd:pond:x': D('pond', 0.05, 0.5, 1) }, {}, [])[0].u, marginOf('d', 'pond'));
});
