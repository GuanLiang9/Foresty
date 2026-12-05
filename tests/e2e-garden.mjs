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
  const b = await pond.boundingBox(), from = { x: b.x + b.width * 0.12, y: b.y + b.height / 2 }; // the rim, clear of anything standing in the pond
  await page.mouse.move(from.x, from.y); await page.mouse.down();
  for (let i = 1; i <= 8; i++) await page.mouse.move(from.x + i * 9, from.y + i * 6);
  await page.mouse.up(); await page.waitForTimeout(300);
  const id = Object.keys((await state(page)).garden).find((k) => k.startsWith('d:pond'));
  const moved = (await state(page)).garden[id];
  assert.ok(moved.at > 0);
  const b2 = await pond.boundingBox();
  assert.ok(b2.x > b.x + 40, 'pond moved right');
  // dragged far off the island, the pond stops with its whole rim on the grass
  const pb = await pond.boundingBox();
  const [px, py] = await page.evaluate(([bx, by, bw, bh, pid]) => { // a point on the pond that nothing else covers
    for (let fx = 0.1; fx < 0.95; fx += 0.05) for (let fy = 0.3; fy < 0.8; fy += 0.1) { const x = bx + bw * fx, y = by + bh * fy; if (document.elementFromPoint(x, y)?.closest('[data-item]')?.dataset.item === pid) return [x, y]; }
    return [bx + bw / 2, by + bh / 2];
  }, [pb.x, pb.y, pb.width, pb.height, id]);
  await page.mouse.move(px, py); await page.mouse.down();
  for (let i = 1; i <= 10; i++) await page.mouse.move(px - i * 30, py - i * 20);
  await page.mouse.up(); await page.waitForTimeout(300);
  const edge = (await state(page)).garden[id];
  assert.ok(edge.u >= 0.14 && edge.v >= 0.14 && edge.u <= 0.86 && edge.v <= 0.86, JSON.stringify(edge));
  await shot(page, 'pond-at-edge');

  // move a default plant, remove another
  const ob = await page.locator('[data-item="p:oak"] .garden-item').boundingBox(), ox = ob.x + ob.width / 2, oy = ob.y + ob.height * 0.6;
  await page.mouse.move(ox, oy); await page.mouse.down();
  for (let i = 1; i <= 6; i++) await page.mouse.move(ox + i * 8, oy + i * 4);
  await page.mouse.up(); await page.waitForTimeout(300);
  assert.ok((await state(page)).garden['p:oak'].u > 0);
  await page.locator('[data-item="p:pine"] .garden-item').click();
  await page.getByRole('button', { name: 'Remove' }).click();
  assert.equal((await state(page)).garden['p:pine'].gone, true);
  assert.equal(await page.locator('[data-item="p:pine"]').count(), 0);
  await shot(page, 'garden-edit');

  await page.getByRole('button', { name: 'Done' }).click();
  await page.waitForTimeout(400);
  await shot(page, 'garden-decorated');
  const saved = (await state(page)).garden;
  assert.deepEqual(errors, []);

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
