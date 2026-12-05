// New Nursery plants (pink garden II + soft colours). Run: npm test
import test from 'node:test';
import assert from 'node:assert/strict';
import { SP, SPECIES, BUYABLE, PINK } from '../src/data.js';
import { SEASONAL_SPECIES, SEED_SPECIES } from '../src/seasonal.js';
import { POOLS } from '../src/lib/seeds.js';
import { mergeDocs } from '../src/lib/merge.js';
import { giftable } from '../api/couple.js';

const NEW_PINK = ['peony', 'dangle', 'magnolia', 'bonsai'], NEW_SOFT = ['hydrangea', 'wisteria'], NEW = [...NEW_PINK, ...NEW_SOFT];

test('new plants are regular Nursery plants with unique ids and their own shapes', () => {
  assert.equal(new Set(SPECIES.map((x) => x.id)).size, SPECIES.length);
  const special = new Set([...SEASONAL_SPECIES, ...SEED_SPECIES].map((x) => x.kind));
  for (const id of NEW) {
    const sp = SP[id];
    assert.ok(sp, id);
    assert.ok(BUYABLE.includes(sp), `${id} buyable`);
    assert.ok(sp.price > 0 && sp.min > 0 && !sp.exclusive && !sp.season && !sp.seedOnly, id);
    assert.equal(sp.kind, id === 'dangle' ? 'dangle' : id, 'own shape');
    assert.ok(!special.has(sp.kind));
    assert.ok(Object.values(POOLS).every((p) => !p.includes(id)), 'seed odds unchanged');
  }
  for (const id of NEW_PINK) assert.ok(PINK.includes(id), `${id} counts for Pretty in Pink`);
});

test('new plants can be gifted and survive a sync merge', () => {
  for (const id of NEW) assert.ok(giftable(id), id);
  const S = (id, species) => ({ id, start: id - 1500e3, end: id, secs: 1500, species, ok: true, tag: 'work', p: 1, golden: false, coins: 0 });
  const base = { v: 1, coins: 0, owned: ['oak', 'pine'], sessions: [], deleted: [], ach: {}, claims: {}, prefs: { at: 0, settings: {}, selected: 'oak', wish: null } };
  const m = mergeDocs({ ...base, owned: ['oak', 'pine', 'magnolia', 'peony'], sessions: [S(1_700_000_000_000, 'magnolia')] }, { ...base, owned: ['oak', 'pine', 'wisteria'], sessions: [S(1_700_000_900_000, 'wisteria')] }, {});
  for (const id of ['magnolia', 'peony', 'wisteria']) assert.ok(m.owned.includes(id), id);
  assert.deepEqual(m.sessions.map((x) => x.species).sort(), ['magnolia', 'wisteria']);
});
