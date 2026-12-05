// Run: npm test   (rules in src/lib/garden.js, src/lib/weather.js, sync in src/lib/merge.js)
import test from 'node:test';
import assert from 'node:assert/strict';
import { mergeGarden, clampItem, marginOf, layout, hasDecor, toXY, toUV, clampUV, freeSpot, SLOTS, DEFAULT_PLANTS, MAX_GONE, pinned, settle, tidy } from '../src/lib/garden.js';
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
  assert.deepEqual(items.map((x) => x.ref), ['oak', 'sakura']); // owned order, pine removed, maple not owned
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

// The bug: with default (unsaved) plants, moving or removing one item shifted the others.
test('regression: moving or removing one item leaves every other item exactly where it was', () => {
  const owned = ['oak', 'pine', 'sakura', 'tulip', 'roses', 'willow', 'maple'];
  const growth = Object.fromEntries(owned.map((sp, i) => [sp, i + 1]));
  const at = (items) => Object.fromEntries(items.map((x) => [x.id, [x.u, x.v]]));
  let g = { 'd:bench:a': D('bench', 0.3, 0.7, 1) };
  const before = at(layout(g, growth, owned));
  // what the Garden screen does on any edit: pin the default plants, then change one item
  const edit = (garden, items, id, it) => ({ ...garden, ...Object.fromEntries(Object.entries(pinned(items)).map(([k, x]) => [k, { ...x, at: 5 }])), [id]: { ...it, at: 6 } });
  const moved = layout(edit(g, layout(g, growth, owned), 'p:oak', P('oak', 0.5, 0.5)), growth, owned);
  for (const [id, uv] of Object.entries(before)) if (id !== 'p:oak') assert.deepEqual(at(moved)[id], uv, `${id} moved`);
  g = edit(g, layout(g, growth, owned), 'p:pine', { gone: true });
  const removed = at(layout(g, growth, owned));
  assert.equal(removed['p:pine'], undefined);
  for (const [id, uv] of Object.entries(before)) if (id !== 'p:pine') assert.deepEqual(removed[id], uv, `${id} moved`);
  // the bench moves away: still nobody else moves
  const benched = at(layout({ ...g, 'd:bench:a': D('bench', 0.8, 0.2, 9) }, growth, owned));
  for (const [id, uv] of Object.entries(removed)) if (id !== 'd:bench:a') assert.deepEqual(benched[id], uv);
});

test('regression: growing more never reshuffles default plants, a new plant just joins', () => {
  const owned = ['oak', 'pine', 'sakura'];
  const a = layout({}, { oak: 1, pine: 5, sakura: 2 }, owned), b = layout({}, { oak: 9, pine: 5, sakura: 2 }, owned);
  assert.deepEqual(a, b);
  const c = layout({}, { oak: 9, pine: 5, sakura: 2, tulip: 1 }, [...owned, 'tulip']);
  assert.deepEqual(c.slice(0, 3), a);
  assert.equal(c[3].ref, 'tulip');
});

test('pinned: only default plants get written, at the spot they are drawn', () => {
  const items = layout({ 'p:oak': P('oak', 0.2, 0.2, 3) }, { oak: 1, pine: 1 }, ['oak', 'pine']);
  const pins = pinned(items), pine = items.find((x) => x.id === 'p:pine');
  assert.deepEqual(pins, { 'p:pine': { k: 'p', ref: 'pine', u: pine.u, v: pine.v } });
});

test('settle: a drop on top of a plant steps aside to the nearest clear spot, a clear drop stays put', () => {
  const items = [{ id: 'p:oak', k: 'p', ref: 'oak', u: 0.5, v: 0.5 }, { id: 'p:pine', k: 'p', ref: 'pine', u: 0.3, v: 0.3 }];
  assert.deepEqual(settle(items, 'p:pine', 'p', 'pine', 0.7, 0.3), { u: 0.7, v: 0.3 });
  const s = settle(items, 'p:pine', 'p', 'pine', 0.51, 0.5);
  assert.ok(Math.hypot(s.u - 0.5, s.v - 0.5) >= 0.075 - 1e-9 && Math.hypot(s.u - 0.5, s.v - 0.5) < 0.12, JSON.stringify(s));
  // a plant may stand on a pond or path, and the pond stays inside the edge
  const pond = [{ id: 'd:pond:a', k: 'd', ref: 'pond', u: 0.5, v: 0.5 }];
  assert.deepEqual(settle(pond, 'p:oak', 'p', 'oak', 0.5, 0.5), { u: 0.5, v: 0.5 });
  const p = settle([], 'd:pond:b', 'd', 'pond', 0.01, 0.99);
  assert.ok(p.u >= marginOf('d', 'pond') - 1e-9 && p.v <= 1 - marginOf('d', 'pond') + 1e-9);
  // path tiles snap to half a ground tile so trails line up
  const t = settle([], 'd:path:a', 'd', 'path', 0.33, 0.47);
  assert.deepEqual(t, { u: 0.3125, v: 0.5 });
});

test('tidy: plants go back to the spiral in owned order, decorations are not touched', () => {
  const items = [{ id: 'p:pine', k: 'p', ref: 'pine', u: 0.1, v: 0.9 }, { id: 'p:oak', k: 'p', ref: 'oak', u: 0.9, v: 0.1 }, { id: 'd:bench:a', k: 'd', ref: 'bench', u: 0.2, v: 0.2 }];
  const out = tidy(items, ['oak', 'pine']);
  assert.deepEqual(Object.keys(out).sort(), ['p:oak', 'p:pine']);
  assert.deepEqual([out['p:oak'].u, out['p:oak'].v], [SLOTS[0].u, SLOTS[0].v]);
  assert.notDeepEqual([out['p:pine'].u, out['p:pine'].v], [out['p:oak'].u, out['p:oak'].v]);
});
