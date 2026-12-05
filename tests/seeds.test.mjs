// Surprise seeds (src/lib/seeds.js, api/seeds.js) and seasonal plants (src/seasonal.js). Run: npm test
import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { PGlite } from '@electric-sql/pglite';
import { fakeSql } from './fake-sql.mjs';
import { rollSeed, dropChance, tierOdds, POOLS, TIERS, DROP, SEED_MIN_MIN, seedId, validSeed } from '../src/lib/seeds.js';
import { SEASONS, SEASONAL_SPECIES, seasonWindow, inSeason, timeLeft } from '../src/seasonal.js';
import { SP, BUYABLE, sourceOf } from '../src/data.js';
import { mergeDocs, toDoc, applyDoc } from '../src/lib/merge.js';

/* ---------- odds ---------- */

test('drop chance: none under the minimum, grows with length, capped', () => {
  assert.equal(dropChance(SEED_MIN_MIN - 1), 0);
  assert.ok(Math.abs(dropChance(25) - 0.08) < 1e-9);
  assert.ok(Math.abs(dropChance(60) - 0.15) < 1e-9);
  assert.equal(dropChance(600), DROP.max);
  assert.equal(TIERS.reduce((n, t) => n + tierOdds(t.id), 0), 1);
});

test('every seed pool holds real, non-event, non-seasonal, non-soulmate plants', () => {
  for (const [tier, ids] of Object.entries(POOLS)) for (const id of ids) {
    assert.ok(SP[id], `${tier}: ${id} exists`);
    assert.ok(!SP[id].season && !SP[id].pair, `${tier}: ${id} is not seasonal or soulmate`);
    assert.ok(!SP[id].exclusive || SP[id].seedOnly, `${tier}: ${id} is not an event reward`);
  }
  assert.ok(POOLS.legendary.includes('stardust') && SP.stardust.seedOnly && SP.stardust.price === 0);
});

test('rollSeed: same numbers give the same answer; tiers land on their weights', () => {
  assert.equal(rollSeed(25, 0.5, 0, 0), null, 'above the drop chance: no seed');
  assert.deepEqual(rollSeed(25, 0.01, 0.2, 0.3), rollSeed(25, 0.01, 0.2, 0.3));
  assert.equal(rollSeed(25, 0, 0.0, 0).tier, 'common');
  assert.equal(rollSeed(25, 0, 0.80, 0).tier, 'rare');
  assert.equal(rollSeed(25, 0, 0.97, 0).tier, 'legendary');
  assert.equal(rollSeed(25, 0, 0.9999999, 0.9999999).species, POOLS.legendary.at(-1));
  // a large simulated run matches the stated odds
  let n = 0, drops = 0, legend = 0;
  const r = Math.random;
  for (; n < 200000; n++) { const x = rollSeed(25, r(), r(), r()); if (x) { drops++; if (x.tier === 'legendary') legend++; } }
  assert.ok(Math.abs(drops / n - 0.08) < 0.005, `drop rate ${drops / n}`);
  assert.ok(Math.abs(legend / drops - 0.04) < 0.01, `legendary share ${legend / drops}`);
});

/* ---------- seasonal plants ---------- */

test('seasonal windows: open inside, closed outside, winter wraps over New Year', () => {
  const d = (y, m, day, h = 12) => +new Date(y, m - 1, day, h);
  assert.equal(seasonWindow('winter', d(2026, 12, 5)).open, true);
  assert.equal(seasonWindow('winter', d(2027, 1, 20)).open, true, 'still open in January');
  assert.equal(seasonWindow('winter', d(2027, 2, 2)).open, false);
  assert.equal(new Date(seasonWindow('winter', d(2027, 2, 2)).a).getMonth(), 11, 'next opens in December');
  assert.equal(seasonWindow('spring', d(2026, 12, 5)).open, false);
  assert.equal(seasonWindow('spring', d(2027, 4, 30, 23)).open, true, 'last day is inclusive');
  assert.equal(seasonWindow('spring', d(2027, 5, 1, 0)).open, false);
  const w = seasonWindow('winter', d(2026, 12, 5));
  assert.equal(new Date(w.b).getMonth(), 1); assert.equal(new Date(w.b).getDate(), 1); // closes at 1 Feb 00:00
  assert.equal(inSeason(SP.oak), true, 'ordinary plants are always in season');
  assert.equal(timeLeft(5 * 36e5), '5 hours'); assert.equal(timeLeft(57 * 864e5), '57 days');
});

test('seasonal plants: one per season, sold for coins, not in the always-on Nursery list, kept in owned', () => {
  assert.deepEqual(SEASONAL_SPECIES.map((x) => x.season).sort(), SEASONS.map((x) => x.id).sort());
  for (const x of SEASONAL_SPECIES) {
    assert.ok(x.price > 0 && !x.exclusive);
    assert.ok(!BUYABLE.includes(x), 'Botanist must stay reachable out of season');
    assert.ok(sourceOf(x.id).when.includes('–'));
  }
  // owned seasonal plants survive merges in and out of season
  const m = mergeDocs({ ...toDoc(base()), owned: ['oak', 'pine', 'snowpine'] }, { ...toDoc(base()), owned: ['oak', 'pine'] }, {});
  assert.ok(m.owned.includes('snowpine'));
});

/* ---------- merge rules for the pouch ---------- */

function base(o = {}) {
  return { coins: 0, boosts: 0, freezes: 0, boostDay: '', owned: ['oak', 'pine'], ownedSounds: [], tags: [], sessions: [], deleted: [], ach: {}, claims: {}, frozen: {}, quests: { date: '2026-12-05', claimed: {} }, settings: {}, selected: 'oak', wish: null, prefsAt: 0, onboarded: true, seeds: [], seedsUsed: [], ...o };
}
const seed = (n, tier = 'rare', species = 'sakura') => ({ id: seedId(n), tier, species, at: n });

test('pouch: union by id, planted seeds never come back, junk is dropped', () => {
  const phone = toDoc(base({ seeds: [seed(1), seed(2, 'common', 'tulip')] }));
  const cloud = toDoc(base({ seeds: [seed(1), seed(3, 'legendary', 'stardust')] }));
  const m = mergeDocs(phone, cloud, {});
  assert.deepEqual(m.seeds.map((x) => x.id), ['s1', 's2', 's3']);
  // the browser planted s1 since; the phone still has it in its pouch
  const after = mergeDocs(phone, { ...m, seeds: m.seeds.filter((x) => x.id !== 's1'), seedsUsed: ['s1'] }, {});
  assert.deepEqual(after.seeds.map((x) => x.id), ['s2', 's3']);
  assert.deepEqual(after.seedsUsed, ['s1']);
  const junk = mergeDocs(toDoc(base({ seeds: [{ id: 's9', tier: 'mythic', species: 'oak' }, { id: 's8', tier: 'common', species: 'bobo' }, null] })), null, {});
  assert.deepEqual(junk.seeds, [], 'unknown tier, or a plant that is not in that tier, is ignored');
  assert.ok(!validSeed({ id: 's1', tier: 'common', species: 'stardust' }, SP));
});

test('pouch fields go through toDoc / applyDoc; an old doc without them is fine', () => {
  const s = base({ seeds: [seed(5)], seedsUsed: ['s4'], seedQueue: [{ id: '6' }] });
  const d = toDoc(s);
  assert.equal(d.seedQueue, undefined, 'the roll queue stays on the device');
  const back = applyDoc(base({ seedQueue: [{ id: '6' }] }), mergeDocs(d, null, {}));
  assert.deepEqual(back.seeds, [seed(5)]); assert.deepEqual(back.seedsUsed, ['s4']); assert.deepEqual(back.seedQueue, [{ id: '6' }]);
  const old = { ...d }; delete old.seeds; delete old.seedsUsed;
  const m = mergeDocs(old, d, {});
  assert.deepEqual(m.seeds, [seed(5)]);
});

/* ---------- server roll ---------- */

const auth = http.createServer((req, res) => {
  const id = /uid=([^;]+)/.exec(req.headers.cookie || '')?.[1];
  res.setHeader('Content-Type', 'application/json');
  res.end(JSON.stringify(id ? { user: { id, name: id, email: `${id}@x.dev` } } : null));
});
await new Promise((r) => auth.listen(0, r));
process.env.NEON_AUTH_URL = `http://localhost:${auth.address().port}`;
process.env.SEED_SECRET = 'test-secret';
const sql = fakeSql(new PGlite());
(await import('../server/db.js')).setSqlForTests(sql);
const { packJar } = await import('../server/auth.js');
const { default: seeds, serverRoll } = await import('../api/seeds.js');
test.after(() => auth.close());

async function roll(session, user = 'me') {
  const headers = user ? { authorization: `Bearer ${packJar({ uid: user })}` } : {};
  let out = null, status = 200;
  const res = { setHeader() {}, status(c) { status = c; return res; }, json(o) { out = o; return res; }, end() {} };
  await seeds({ method: 'POST', query: {}, body: { session }, headers }, res);
  return { status, body: out };
}
const now = Date.now();
const ses = (id, minsAgo, mins) => ({ id: String(id), start: now - (minsAgo + mins) * 60e3, end: now - minsAgo * 60e3, secs: mins * 60 });

test('server roll: needs sign-in and a real session', async () => {
  assert.equal((await roll(ses(1, 0, 25), null)).status, 401);
  assert.equal((await roll(ses(2, 0, 5))).status, 400, 'too short');
  assert.equal((await roll({ ...ses(3, 0, 25), secs: 3600 })).status, 400, 'longer than the time that passed');
  assert.equal((await roll(ses(4, -10, 25))).status, 400, 'in the future');
  assert.equal((await roll(ses(5, 5 * 24 * 60, 25))).status, 400, 'too old');
});

test('server roll: keyed, stored, and the same answer when asked again', async () => {
  const s = ses(100, 30, 60);
  const a = await roll(s);
  assert.equal(a.status, 200);
  const expect = serverRoll('me', '100', 60, 'test-secret');
  assert.deepEqual(a.body.seed && { tier: a.body.seed.tier, species: a.body.seed.species }, expect && { tier: expect.tier, species: expect.species });
  const again = await roll({ ...s, secs: 60 * 60 });
  assert.deepEqual(again.body, a.body);
  assert.notDeepEqual(serverRoll('me', '100', 120, 'other-key'), undefined); // a different key is a different, unpredictable roll
});

test('server roll: overlapping sessions cannot be rolled again under a new id', async () => {
  const s = ses(200, 200, 30);
  assert.equal((await roll(s)).status, 200);
  const sneaky = { ...s, id: '201' };
  const r = await roll(sneaky);
  assert.equal(r.status, 409);
  assert.equal(r.body.seed, null);
  assert.equal((await roll(ses(202, 150, 30))).status, 200, 'the next real session is fine');
  assert.equal((await roll(sneaky, 'someone-else')).status, 200, 'overlap is per player');
});

test('server roll: over many sessions the server keeps to the stated odds', () => {
  let drops = 0;
  for (let i = 0; i < 20000; i++) if (serverRoll('u', String(i), 25, 'k')) drops++;
  assert.ok(Math.abs(drops / 20000 - 0.08) < 0.01, `drop rate ${drops / 20000}`);
});
