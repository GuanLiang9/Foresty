// Grove decorating + weather in a real browser (phone viewport). Run: npm run test:e2e:garden   (SHOTS=dir saves screenshots)
import { createRequire } from 'node:module';
const { chromium } = createRequire(import.meta.url)('playwright');
import { spawn } from 'node:child_process';
import assert from 'node:assert/strict';
import path from 'node:path';

const ROOT = path.resolve(import.meta.dirname, '..'), PORT = 5197, SHOTS = process.env.SHOTS;
const srv = spawn(process.execPath, [path.join(ROOT, 'node_modules/vite/bin/vite.js'), '--port', String(PORT), '--strictPort'], { cwd: ROOT, stdio: 'ignore' });
const until = async (fn, what, ms = 20000) => { const t = Date.now(); for (;;) { try { const v = await fn(); if (v) return v; } catch {} if (Date.now() - t > ms) throw new Error(`timed out: ${what}`); await new Promise((r) => setTimeout(r, 200)); } };
await until(() => fetch(`http://localhost:${PORT}/`).then((r) => r.ok), 'vite');

const NOW = Date.now(), H = 3600e3;
const sess = (h, species) => { const end = Math.round(NOW - h * H); return { id: end, start: end - 1500e3, end, secs: 1500, p: 1, species, tag: 'work', note: '', ok: true, golden: false, coins: 0, deep: true, mode: 'timer' }; };
const species = ['sakura', 'sakura', 'sakura', 'sakura', 'oak', 'oak', 'tulip', 'bobo', 'pine', 'roses', 'willow', 'blossom', 'fairy'];
const seed = { onboarded: true, coins: 1200, owned: ['oak', 'pine', 'sakura', 'tulip', 'bobo', 'roses', 'willow', 'blossom', 'fairy', 'maple'], sessions: species.map((sp, i) => sess(2 + i * 20, sp)) };

const browser = await chromium.launch();
const open = async (q = '') => {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: SHOTS ? 2 : 1, hasTouch: true, serviceWorkers: 'block' });
  const page = await ctx.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.goto(`http://localhost:${PORT}/${q}`);
  await page.evaluate((s) => localStorage.setItem('evergrove:v1', JSON.stringify(s)), seed);
  await page.goto(`http://localhost:${PORT}/${q}`);
  await page.getByRole('button', { name: 'Grove', exact: true }).click();
  await page.getByRole('button', { name: 'garden', exact: true }).click();
  await page.waitForTimeout(900);
  return { ctx, page, errors };
};
const shot = (page, name) => SHOTS && page.screenshot({ path: path.join(SHOTS, `${name}.png`) });
// A point on an item that nothing else covers, so a drag grabs that item and not a neighbour.
const pointOn = async (page, id) => {
  const b = await page.locator(`[data-item="${id}"]`).boundingBox();
  const [x, y] = await page.evaluate(([bx, by, bw, bh, pid]) => {
    const fxs = [0.5, 0.4, 0.6, 0.3, 0.7, 0.2, 0.8, 0.12, 0.88], fys = [0.6, 0.5, 0.7, 0.4, 0.8, 0.3, 0.9];
    for (const fy of fys) for (const fx of fxs) { const x = bx + bw * fx, y = by + bh * fy; if (document.elementFromPoint(x, y)?.closest('[data-item]')?.dataset.item === pid) return [x, y]; }
    for (let fx = 0.04; fx < 1; fx += 0.04) for (let fy = 0.05; fy < 1; fy += 0.05) { const x = bx + bw * fx, y = by + bh * fy; if (document.elementFromPoint(x, y)?.closest('[data-item]')?.dataset.item === pid) return [x, y]; }
    return [bx + bw / 2, by + bh / 2];
  }, [b.x, b.y, b.width, b.height, id]);
  return { x, y };
};
const state = (page) => page.evaluate(() => JSON.parse(localStorage.getItem('evergrove:v1')));

try {
  // 1. Existing plants get a default layout with no saved positions.
  const { page, errors, ctx } = await open('?weather=clear&time=day');
  assert.equal(await page.locator('[data-item^="p:"]').count(), 9); // 9 grown species owned
  assert.deepEqual((await state(page)).garden || {}, {});
  await shot(page, 'garden-day');

  // 2. Edit mode: buy and place decorations, add an unplaced plant, drag, remove.
  await page.getByRole('button', { name: 'Decorate' }).click();
  for (const d of ['pond', 'path', 'path', 'path', 'bench', 'lantern', 'lantern', 'fence', 'flowerbed', 'arch', 'stones']) await page.locator(`[data-decor="${d}"]`).click();
  let s = await state(page);
  assert.deepEqual(s.ownedDecor.sort(), ['bench', 'fence', 'lantern', 'pond']);
  assert.equal(s.coins, 1200 - 450 - 160 - 220 - 120);
  assert.equal(Object.values(s.garden).filter((x) => x.k === 'd').length, 11);
  await page.getByRole('button', { name: /Your plants/ }).click();
  await page.locator('[data-plant="maple"]').click();
  assert.ok((await state(page)).garden['p:maple']);

  // drag the pond with touch-like pointer events
  const pond = page.locator('[data-item^="d:pond"]');
  await shot(page, 'garden-before-drag');
  const id = Object.keys((await state(page)).garden).find((k) => k.startsWith('d:pond'));
  const before = (await state(page)).garden[id];
  // the pond sits under trees: tap a bit of it that shows to select it, then it comes to the top and drags from anywhere
  const tap = await pointOn(page, id);
  await page.mouse.click(tap.x, tap.y); await page.waitForTimeout(150);
  assert.ok(await page.getByText('Lily pond').first().isVisible());
  const from = await pointOn(page, id);
  await page.mouse.move(from.x, from.y); await page.mouse.down();
  for (let i = 1; i <= 8; i++) await page.mouse.move(from.x + i * 9, from.y + i * 6);
  await page.mouse.up(); await page.waitForTimeout(300);
  const moved = (await state(page)).garden[id];
  assert.ok(moved.at > before.at && moved.u > before.u + 0.15, 'pond moved ' + JSON.stringify([before, moved, from, errors, await page.evaluate(([x, y]) => document.elementFromPoint(x, y)?.outerHTML.slice(0, 200), [from.x, from.y])]));
  // dragged far off the island, the pond stops with its whole rim on the grass
  const { x: px, y: py } = await pointOn(page, id);
  await page.mouse.move(px, py); await page.mouse.down();
  for (let i = 1; i <= 10; i++) await page.mouse.move(px - i * 30, py - i * 20);
  await page.mouse.up(); await page.waitForTimeout(300);
  const edge = (await state(page)).garden[id];
  assert.ok(edge.u >= 0.14 && edge.v >= 0.14 && edge.u <= 0.86 && edge.v <= 0.86, JSON.stringify(edge));
  await shot(page, 'pond-at-edge');

  // move a default plant, remove another
  const { x: ox, y: oy } = await pointOn(page, 'p:oak');
  await page.mouse.move(ox, oy); await page.mouse.down();
  for (let i = 1; i <= 6; i++) await page.mouse.move(ox + i * 8, oy + i * 4);
  await page.mouse.up(); await page.waitForTimeout(300);
  assert.ok((await state(page)).garden['p:oak'].u > 0);
  { const t = await pointOn(page, 'p:pine'); await page.mouse.click(t.x, t.y); }
  await page.getByRole('button', { name: 'Remove' }).click();
  assert.equal((await state(page)).garden['p:pine'].gone, true);
  assert.equal(await page.locator('[data-item="p:pine"]').count(), 0);
  await shot(page, 'garden-edit');

  await page.getByRole('button', { name: 'Done' }).click();
  await page.waitForTimeout(400);
  await shot(page, 'garden-decorated');
  const saved = (await state(page)).garden;
  assert.deepEqual(errors, []);

  // 2b. Regression: moving or removing one thing leaves everything else exactly where it was. Undo, reset, tips.
  {
    const { page: q, errors: qe, ctx: qc } = await open('?weather=clear&time=day');
    const boxes = () => q.evaluate(() => Object.fromEntries([...document.querySelectorAll('[data-item]')].map((el) => { const r = el.getBoundingClientRect(); return [el.dataset.item, [Math.round(r.x), Math.round(r.y)]]; })));
    const same = (a, b, skip) => { for (const [k, v] of Object.entries(a)) if (k !== skip && b[k]) assert.deepEqual(b[k], v, `${k} moved`); };
    const start = await boxes();
    await q.getByRole('button', { name: 'Decorate' }).click(); await q.waitForTimeout(400);
    assert.ok(await q.getByText('Only that one moves').isVisible()); // first-time tips
    assert.deepEqual(await boxes(), start); // entering edit mode moves nothing
    assert.equal(Object.keys((await state(q)).garden).length, 9); // every default plant now has a saved spot
    await shot(q, 'tips');
    await q.getByRole('button', { name: 'Got it' }).click();
    const t = await pointOn(q, 'p:sakura');
    await q.mouse.move(t.x, t.y); await q.mouse.down();
    for (let i = 1; i <= 8; i++) await q.mouse.move(t.x + i * 10, t.y + i * 7);
    await q.mouse.up(); await q.waitForTimeout(400);
    const afterMove = await boxes();
    assert.notDeepEqual(afterMove['p:sakura'], start['p:sakura']);
    same(start, afterMove, 'p:sakura');
    await shot(q, 'selected');
    // remove the tulip: only it goes, and the toast's Undo brings it back to the same spot
    { const r = await pointOn(q, 'p:tulip'); await q.mouse.click(r.x, r.y); }
    await q.getByRole('button', { name: 'Remove' }).click(); await q.waitForTimeout(400);
    const afterRemove = await boxes();
    assert.equal(afterRemove['p:tulip'], undefined);
    same(afterMove, afterRemove, 'p:tulip');
    assert.ok(await q.getByRole('status').getByText(/removed/).isVisible());
    await shot(q, 'removed-undo');
    await q.getByRole('status').getByRole('button', { name: 'Undo' }).click(); await q.waitForTimeout(400);
    assert.deepEqual(await boxes(), afterMove);
    // Undo in the header takes back the move too
    await q.getByRole('button', { name: 'Undo' }).click(); await q.waitForTimeout(400);
    assert.deepEqual(await boxes(), start);
    // a decoration dropped right on a tree steps aside
    await q.locator('[data-decor="bench"]').click(); // coins 1200, bench 160
    const bench = Object.keys((await state(q)).garden).find((k) => k.startsWith('d:bench'));
    const g0 = (await state(q)).garden, oak = g0['p:oak'];
    const bp = await pointOn(q, bench), ob = await q.locator('[data-item="p:oak"]').boundingBox(), bb = await q.locator(`[data-item="${bench}"]`).boundingBox();
    // drag so the bench's ground point lands on the oak's ground point
    const dx = (ob.x + ob.width / 2) - (bb.x + bb.width / 2), dy = (ob.y + ob.height * (222 / 240)) - (bb.y + bb.height * (64 / 70));
    await q.mouse.move(bp.x, bp.y); await q.mouse.down();
    for (let i = 1; i <= 10; i++) await q.mouse.move(bp.x + (dx * i) / 10, bp.y + (dy * i) / 10);
    await q.mouse.up(); await q.waitForTimeout(400);
    const bn = (await state(q)).garden[bench];
    assert.ok(Math.hypot(bn.u - oak.u, bn.v - oak.v) >= 0.07, JSON.stringify([bn, oak]));
    assert.ok(Math.hypot(bn.u - oak.u, bn.v - oak.v) < 0.2, 'stays close to where it was dropped');
    // reset asks first, then puts plants back tidily, and can be undone
    const beforeReset = await boxes();
    await q.getByRole('button', { name: 'Reset' }).click();
    await shot(q, 'reset-ask');
    await q.getByRole('dialog').getByRole('button', { name: 'Cancel' }).click();
    assert.deepEqual(await boxes(), beforeReset);
    await q.getByRole('button', { name: 'Reset' }).click();
    await q.getByRole('dialog').getByRole('button', { name: 'Reset' }).click(); await q.waitForTimeout(400);
    assert.deepEqual((await boxes())[bench], beforeReset[bench]); // decorations stay
    await q.getByRole('button', { name: 'Undo' }).first().click(); await q.waitForTimeout(400);
    assert.deepEqual(await boxes(), beforeReset);
    // tips do not come back
    await q.getByRole('button', { name: 'Done' }).click();
    await q.getByRole('button', { name: 'Decorate' }).click();
    assert.equal(await q.getByText('Only that one moves').count(), 0);
    assert.deepEqual(qe, []);
    await qc.close();
  }

  // 3. Weather variants on the decorated grove.
  for (const [q, name] of [['?weather=clear&time=night', 'night'], ['?weather=rain&time=day', 'rain'], ['?weather=fog&time=dawn', 'fog-dawn'], ['?weather=clear&time=dusk', 'dusk']]) {
    const v = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: SHOTS ? 2 : 1, serviceWorkers: 'block' });
    const p = await v.newPage();
    await p.goto(`http://localhost:${PORT}/${q}`);
    await p.evaluate((s) => localStorage.setItem('evergrove:v1', JSON.stringify(s)), { ...seed, ...(await state(page)) });
    await p.goto(`http://localhost:${PORT}/${q}`);
    await p.getByRole('button', { name: 'Grove', exact: true }).click();
    await p.getByRole('button', { name: 'garden', exact: true }).click();
    await p.waitForTimeout(1200);
    assert.deepEqual(Object.keys((await state(p)).garden).sort(), Object.keys(saved).sort());
    await shot(p, `weather-${name}`);
    await v.close();
  }

  // 4. Period islands still work.
  await page.getByRole('button', { name: 'week', exact: true }).click();
  await page.waitForTimeout(500);
  assert.ok(await page.getByText('Tap a plant for its story').isVisible());

  // 5. The Collection book lists decorations: bought and earned ones as owned.
  await page.getByRole('button', { name: 'Journey', exact: true }).click();
  await page.getByText('Collection', { exact: true }).first().click();
  await page.locator('[data-decor="pond"]').scrollIntoViewIfNeeded();
  assert.equal(await page.locator('[data-decor][data-owned="1"]').count(), 9); // the seeded history is a 10-day streak, so the fairy ring is earned too
  await page.waitForTimeout(400);
  await shot(page, 'collection-decor');
  assert.deepEqual(errors, []);
  await ctx.close();
  console.log('garden e2e: ok');
} finally {
  await browser.close();
  srv.kill();
}
