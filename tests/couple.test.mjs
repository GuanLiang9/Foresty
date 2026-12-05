// Shared couple grove: API on an in-memory Postgres, plus the pure garden rules. Run: npm test
import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { PGlite } from '@electric-sql/pglite';
import { fakeSql } from './fake-sql.mjs';
import { togetherDays, recentFocus, validTree, localDay } from '../server/couple.js';

const auth = http.createServer((req, res) => {
  const id = /uid=([^;]+)/.exec(req.headers.cookie || '')?.[1];
  res.setHeader('Content-Type', 'application/json');
  res.end(JSON.stringify(id ? { user: { id, name: id, email: `${id}@x.dev` } } : null));
});
await new Promise((r) => auth.listen(0, r));
process.env.NEON_AUTH_URL = `http://localhost:${auth.address().port}`;

const sql = fakeSql(new PGlite());
(await import('../server/db.js')).setSqlForTests(sql);
const { packJar } = await import('../server/auth.js');
const h = {};
for (const n of ['state', 'friends', 'couple']) h[n] = (await import(`../api/${n}.js`)).default;
test.after(() => auth.close());

async function call(name, { method = 'GET', query = {}, body, user = 'me' } = {}) {
  const headers = user ? { authorization: `Bearer ${packJar({ uid: user })}` } : {};
  let out = null, status = 200;
  const res = { setHeader() {}, status(c) { status = c; return res; }, json(o) { out = o; return res; }, end() {} };
  await h[name]({ method, query, body, headers }, res);
  return { status, body: out };
}
const C = (user, op, body) => call('couple', { user, query: { op, tz: '0' }, method: body ? 'POST' : 'GET', body });
const doc = (owned) => ({ v: 1, coins: 0, boosts: 0, freezes: 0, owned, ownedSounds: [], tags: [], deleted: [], ach: {}, claims: {}, frozen: {}, quests: {}, prefs: {}, sessions: [] });
const H = 3600e3, D = 24 * H;

test('pure: together days need both partners on the same local day', () => {
  const t0 = Date.UTC(2026, 11, 1, 12);
  const rows = [
    { user_id: 'a', ended_at: t0, seconds: 1500, species: 'oak' },
    { user_id: 'b', ended_at: t0 + H, seconds: 3000, species: 'sakura' },
    { user_id: 'a', ended_at: t0 + D, seconds: 1500, species: 'oak' }, // only a: no tree
    { user_id: 'b', ended_at: t0 - 3 * D, seconds: 1500, species: 'oak' }, // before pairing
    { user_id: 'a', ended_at: t0 - 3 * D, seconds: 1500, species: 'oak' },
    { user_id: 'x', ended_at: t0 + 2 * D, seconds: 1500, species: 'oak' }, // a stranger never counts
    { user_id: 'b', ended_at: t0 + 2 * D, seconds: 1500, species: 'oak' },
  ];
  const g = togetherDays(rows, 'a', 'b', t0 - D, 0);
  assert.deepEqual(g, [{ key: 'day:2026-12-01', day: '2026-12-01', species: 'sakura', me: 25, partner: 50 }]);
  // 23:30 UTC on Dec 1 is already Dec 2 in Singapore (tz -480).
  assert.equal(localDay(Date.UTC(2026, 11, 1, 23, 30), -480), '2026-12-02');
  const f = recentFocus(rows, 'a', 'b', 0, t0 + 2 * D + H, 3);
  assert.deepEqual(f.days.map((d) => [d.me, d.partner]), [[25, 50], [25, 0], [0, 25]]);
  assert.equal(f.lastPartner, t0 + 2 * D);
  assert.ok(validTree('day:2026-12-01') && validTree('gift:12') && validTree('us'));
  assert.ok(!validTree('day:2026') && !validTree('gift:x') && !validTree("us'; drop"));
});

test('pair with a code, strict privacy, gifts, notes, unpair', async () => {
  assert.equal((await call('couple', { user: null, query: { op: 'get' } })).status, 401);
  assert.equal((await C('ann', 'get')).body.status, 'none');
  const { body: { code } } = await C('ann', 'create', {});
  assert.match(code, /^[A-Z0-9]{6}$/);
  assert.equal((await C('ann', 'create', {})).body.code, code, 'same invite while waiting');
  assert.deepEqual((await C('ann', 'get')).body, { status: 'waiting', code });
  assert.equal((await C('ann', 'join', { code })).status, 400, 'own code');
  assert.equal((await C('ben', 'join', { code: 'ZZZZZZ' })).status, 404);

  // Ben had his own invite open; joining Ann's drops it.
  const benCode = (await C('ben', 'create', {})).body.code;
  const j = await C('ben', 'join', { code: code.toLowerCase() });
  assert.equal(j.status, 200); assert.equal(j.body.partner.name, 'ann');
  assert.equal((await C('cat', 'join', { code: benCode })).status, 404, 'old invite is gone');
  assert.equal((await C('cat', 'join', { code })).status, 400, 'a used invite cannot pair a third person');

  // Focus: both on one day grows a tree; Cat's sessions never show up.
  await C('cat', 'create', {});
  const now = Date.now();
  await sql`update couples set paired_at = ${new Date(now - 5 * D).toISOString()} where code = ${code}`;
  const add = (u, ago, secs, sp) => sql`insert into focus_sessions (user_id, client_id, species, started_at, ended_at, seconds)
    values (${u}, ${`${u}${ago}`}, ${sp}, ${new Date(now - ago - secs * 1000).toISOString()}, ${new Date(now - ago).toISOString()}, ${secs})`;
  await add('ann', 2 * D, 1800, 'oak'); await add('ben', 2 * D + 60e3, 2400, 'pine'); await add('cat', 2 * D, 9000, 'sun');
  await add('ben', H, 1500, 'oak');
  const a = (await C('ann', 'get')).body;
  assert.equal(a.status, 'paired'); assert.equal(a.partner.name, 'ben');
  assert.equal(a.garden.length, 1); assert.equal(a.garden[0].species, 'pine'); assert.equal(a.garden[0].partner, 40);
  assert.equal(a.focus.at(-1).partner, 25, 'partner focused today');
  assert.ok(a.lastPartner);
  assert.equal((await C('ben', 'get')).body.garden[0].me, 40, 'each sees themselves as "me"');

  // Partner can view the other's own grove; Cat cannot.
  const grove = (user) => call('friends', { user, query: { op: 'grove', uid: 'ann', a: String(now - D), b: String(now + H) } });
  assert.equal((await grove('ben')).status, 200);
  assert.equal((await grove('cat')).status, 404);

  // Gifts: only owned, non-exclusive plants, one a day; a surprise until opened; only the receiver opens it once.
  assert.equal((await C('ann', 'gift', { species: 'sakura' })).status, 400, 'no synced grove yet');
  await call('state', { user: 'ann', method: 'PUT', body: { data: doc(['oak', 'pine', 'sakura', 'lantern']), baseVersion: 0 } });
  assert.equal((await C('ann', 'gift', { species: 'lantern' })).status, 400, 'exclusive');
  assert.equal((await C('ann', 'gift', { species: 'maple' })).status, 400, 'not owned');
  const g = await C('ann', 'gift', { species: 'sakura', message: 'for you' });
  assert.equal(g.status, 200);
  assert.equal((await C('ann', 'gift', { species: 'oak' })).status, 429, 'one a day');
  const inbox = (await C('ben', 'get')).body.gifts[0];
  assert.equal(inbox.species, null, 'still a surprise'); assert.equal(inbox.mine, false);
  assert.equal((await C('ann', 'get')).body.gifts[0].species, 'sakura', 'sender sees what they sent');
  assert.equal((await C('ann', 'open', { id: g.body.id })).status, 404, 'sender cannot open it');
  assert.equal((await C('cat', 'open', { id: g.body.id })).status, 404, 'stranger cannot open it');
  const o = await C('ben', 'open', { id: g.body.id });
  assert.deepEqual(o.body, { species: 'sakura', message: 'for you' });
  assert.equal((await C('ben', 'open', { id: g.body.id })).status, 404, 'only once');

  // Notes: on a tree, only the pair reads them, only the author deletes them.
  assert.equal((await C('ann', 'note', { tree: 'nope', text: 'hi' })).status, 400);
  assert.equal((await C('ann', 'note', { tree: 'us', text: '   ' })).status, 400);
  const n = (await C('ann', 'note', { tree: a.garden[0].key, text: 'proud of us  ' + 'x'.repeat(300) })).body.note;
  assert.equal(n.body.length, 140);
  await C('ben', 'note', { tree: 'us', text: 'go go go' });
  assert.equal((await C('cat', 'note', { tree: 'us', text: 'hi' })).status, 404, 'not paired');
  const bn = (await C('ben', 'get')).body.notes;
  assert.deepEqual(bn.map((x) => [x.tree, x.mine]), [[a.garden[0].key, false], ['us', true]]);
  assert.equal((await C('cat', 'get')).body.status, 'waiting', 'Cat sees nothing of theirs');
  await C('ben', 'unnote', { id: n.id }); // not his: ignored
  assert.equal((await C('ann', 'get')).body.notes.length, 2);
  await C('ann', 'unnote', { id: n.id });
  assert.equal((await C('ann', 'get')).body.notes.length, 1);

  // Unpair: either side; everything shared is gone, own groves stay.
  assert.equal((await C('ben', 'leave', {})).status, 200);
  assert.equal((await C('ann', 'get')).body.status, 'none');
  assert.equal((await C('ben', 'get')).body.status, 'none');
  assert.equal((await grove('ben')).status, 404, 'no longer allowed to view');
  const [{ n: left }] = await sql`select (select count(*) from couple_notes) + (select count(*) from couple_gifts) as n`;
  assert.equal(Number(left), 0);
  assert.equal((await call('state', { user: 'ann' })).body.data.owned.includes('sakura'), true);
  // And they can pair again later.
  const again = (await C('ben', 'create', {})).body.code;
  assert.equal((await C('ann', 'join', { code: again })).status, 200);
});

test('pulse: a cheap version that changes on every shared event, private to the pair', async () => {
  const P = async (u) => (await C(u, 'pulse')).body;
  assert.equal((await call('couple', { user: null, query: { op: 'pulse' } })).status, 401);
  assert.deepEqual(await P('pia'), { status: 'none', v: 'none' });
  const { body: { code } } = await C('pia', 'create', {});
  const w = await P('pia');
  assert.equal(w.status, 'waiting');
  await C('quin', 'join', { code });
  const v0 = await P('pia');
  assert.equal(v0.status, 'paired'); assert.notEqual(v0.v, w.v, 'partner joining changes it');
  assert.equal(v0.v, (await P('quin')).v, 'both sides see the same version');
  assert.equal(v0.from, 'quin'); assert.equal(v0.note, '0');

  // Quin writes: Pia's version moves and her pulse names Quin's newest note (for the dot and toast).
  const n = (await C('quin', 'note', { tree: 'us', text: 'miss you' })).body.note;
  const v1 = await P('pia');
  assert.notEqual(v1.v, v0.v); assert.equal(v1.note, n.id); assert.equal(v1.text, 'miss you');
  assert.equal((await P('quin')).note, '0', 'my own notes are never "new" for me');
  assert.equal((await P('pia')).v, v1.v, 'stable when nothing happens');

  // A deleted note, a gift, an opened gift, a finished session: each changes it.
  await C('quin', 'unnote', { id: n.id });
  const v2 = await P('pia'); assert.notEqual(v2.v, v1.v);
  await call('state', { user: 'quin', method: 'PUT', body: { data: doc(['oak', 'sakura']), baseVersion: 0 } });
  const g = (await C('quin', 'gift', { species: 'sakura' })).body;
  const v3 = await P('pia'); assert.notEqual(v3.v, v2.v); assert.equal(v3.gift, g.id);
  await C('pia', 'open', { id: g.id });
  const v4 = await P('pia'); assert.notEqual(v4.v, v3.v);
  await sql`insert into focus_sessions (user_id, client_id, species, started_at, ended_at, seconds)
    values ('quin', 'q1', 'oak', ${new Date(Date.now() - 1600e3).toISOString()}, ${new Date().toISOString()}, 1500)`;
  assert.notEqual((await P('pia')).v, v4.v, 'partner finishing a session updates their week live');

  // Someone else's activity never touches this pair's version, and they learn nothing about it.
  const before = (await P('pia')).v;
  const other = (await C('ray', 'create', {})).body.code; await C('sol', 'join', { code: other });
  await C('sol', 'note', { tree: 'us', text: 'hey' });
  assert.equal((await P('pia')).v, before);
  const r = await P('ray');
  assert.equal(r.from, 'sol'); assert.equal(r.text, 'hey');
  assert.equal(JSON.stringify(r).includes('quin'), false);
});
