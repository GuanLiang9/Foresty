// End-to-end check of the shared couple grove with two people on two browsers.
// Run: npm run test:e2e:couple   (Chromium via Playwright, in-memory Postgres, stub Neon Auth; no real Neon or secrets)
// SHOTS=dir saves screenshots of each step.
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { execSync } from 'node:child_process';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { PGlite } from '@electric-sql/pglite';
import { fakeSql } from './fake-sql.mjs';

const require = createRequire(import.meta.url);
const { chromium } = require('playwright');
const ROOT = path.resolve(import.meta.dirname, '..'), DIST = path.join(ROOT, 'dist-e2e-couple');
const APP = 4010, AUTH = 4110;

/* --- stand-in for Neon Auth: email + password, cookie sessions --- */
const users = new Map();
const authServer = http.createServer(async (req, res) => {
  let body = ''; for await (const c of req) body += c;
  const j = (code, o, h = {}) => { res.writeHead(code, { 'Content-Type': 'application/json', ...h }); res.end(JSON.stringify(o)); };
  const url = req.url.split('?')[0], b = body ? JSON.parse(body) : {};
  const cookie = /sess=([^;]+)/.exec(req.headers.cookie || '')?.[1];
  if (url === '/sign-up/email') { const u = { id: `u_${users.size + 1}`, name: b.name, email: b.email, password: b.password }; users.set(b.email, u); return j(200, { user: { id: u.id, name: u.name, email: u.email } }, { 'Set-Cookie': `sess=${u.id}; Path=/` }); }
  if (url === '/sign-in/email') { const u = users.get(b.email); if (!u || u.password !== b.password) return j(401, { message: 'Invalid email or password' }); return j(200, { user: { id: u.id, name: u.name, email: u.email } }, { 'Set-Cookie': `sess=${u.id}; Path=/` }); }
  if (url === '/get-session') { const u = [...users.values()].find((x) => x.id === cookie); return u ? j(200, { user: { id: u.id, name: u.name, email: u.email } }) : j(200, null); }
  if (url === '/sign-out') return j(200, { ok: true }, { 'Set-Cookie': 'sess=; Max-Age=0; Path=/' });
  j(404, {});
});
await new Promise((r) => authServer.listen(AUTH, r));
process.env.NEON_AUTH_URL = `http://localhost:${AUTH}`;

/* --- real API handlers on an in-memory Postgres --- */
const pg = new PGlite();
const { setSqlForTests } = await import('../server/db.js');
setSqlForTests(fakeSql(pg));
const handlers = {};
for (const n of ['auth', 'state', 'sessions', 'leaderboard', 'friends', 'couple']) handlers[n] = (await import(`../api/${n}.js`)).default;
let offline = new Set(); // contexts whose API calls we cut
const MIME = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.webmanifest': 'application/json', '.svg': 'image/svg+xml', '.png': 'image/png', '.woff2': 'font/woff2' };
const appServer = http.createServer(async (req, res) => {
  const u = new URL(req.url, 'http://x');
  if (u.pathname.startsWith('/api/')) {
    let raw = ''; for await (const c of req) raw += c;
    req.body = raw ? JSON.parse(raw) : undefined;
    req.query = Object.fromEntries(u.searchParams);
    res.status = (c) => { res.statusCode = c; return res; };
    res.json = (o) => { res.setHeader('Content-Type', 'application/json'); res.end(JSON.stringify(o)); };
    const h = handlers[u.pathname.slice(5)];
    return h ? h(req, res) : res.status(404).json({ error: 'nope' });
  }
  const f = path.join(DIST, u.pathname === '/' ? 'index.html' : u.pathname);
  if (!f.startsWith(DIST) || !fs.existsSync(f)) { res.statusCode = 404; return res.end(); }
  res.setHeader('Content-Type', MIME[path.extname(f)] || 'application/octet-stream'); res.end(fs.readFileSync(f));
});
await new Promise((r) => appServer.listen(APP, r));

execSync(`npx vite build --outDir ${DIST} --emptyOutDir`, { cwd: ROOT, env: { ...process.env, NEON_AUTH_URL: process.env.NEON_AUTH_URL, API_URL: '' }, stdio: 'ignore' });

/* --- helpers --- */
const browser = await chromium.launch();
const HOUR = 3600e3, NOW = Date.now();
const sess = (hoursAgo, species = 'oak', secs = 1500) => { const end = Math.round(NOW - hoursAgo * HOUR); return { id: end, start: end - secs * 1000, end, secs, p: 1, species, tag: 'work', note: '', ok: true, golden: false, coins: 0, deep: true, mode: 'timer' }; };
const device = async (seed, url = '/') => {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, serviceWorkers: 'block' });
  const page = await ctx.newPage();
  await page.goto(`http://localhost:${APP}${url}`);
  if (seed) await page.evaluate((s) => localStorage.setItem('evergrove:v1', JSON.stringify(s)), { onboarded: true, ...seed });
  if (seed) await page.goto(`http://localhost:${APP}${url}`);
  return { ctx, page };
};
const local = (d) => d.page.evaluate(() => JSON.parse(localStorage.getItem('evergrove:v1')));
const cloud = async (uid) => (await pg.query('select data, version from game_state where user_id=$1', [uid])).rows[0];
const until = async (fn, what, ms = 15000) => { const t = Date.now(); for (;;) { try { const v = await fn(); if (v) return v; } catch {} if (Date.now() - t > ms) throw new Error(`timed out: ${what}`); await new Promise((r) => setTimeout(r, 150)); } };
const signIn = async (d, email, mode = 'in', name = 'Tester') => {
  await d.page.getByRole('button', { name: 'Ranks' }).click();
  if (mode === 'up') { await d.page.getByText('New here?').click(); await d.page.getByPlaceholder('Display name').fill(name); }
  await d.page.getByPlaceholder('Email').fill(email); await d.page.getByPlaceholder('Password').fill('password123');
  await d.page.getByRole('button', { name: mode === 'up' ? 'Create account' : 'Sign in', exact: true }).click();
};
const ok = (m) => console.log('  ✓', m);

const SHOTS = process.env.SHOTS;
if (SHOTS) fs.mkdirSync(SHOTS, { recursive: true });
const shot = async (d, name) => { if (SHOTS) { await d.page.waitForTimeout(900); await d.page.screenshot({ path: path.join(SHOTS, `${name}.png`) }); } };
const us = (d) => d.page.getByRole('button', { name: 'Us', exact: true }).click();
const reopen = async (d) => { await d.page.reload(); await d.page.getByRole('button', { name: 'Ranks' }).click(); await us(d); };

try {
  console.log('1. Bobo signs up and creates an invite');
  const bobo = await device({ coins: 300, owned: ['oak', 'pine', 'sakura', 'bobo', 'lantern'], sessions: [sess(2, 'sakura', 2700), sess(26, 'bobo', 3600), sess(50, 'oak')] });
  await signIn(bobo, 'bobo@example.com', 'up', 'Bobo');
  const bId = await until(() => users.get('bobo@example.com')?.id, 'bobo account');
  await us(bobo);
  await bobo.page.getByRole('button', { name: 'Create an invite' }).click();
  const code = (await until(async () => (await pg.query('select code from couples')).rows[0]?.code, 'invite created'));
  await bobo.page.getByText(code).waitFor();
  ok(`invite ${code} shown`); await shot(bobo, '1-invite');

  console.log('2. Jobo opens the invite link, signs up, and joins');
  const jobo = await device({ coins: 50, owned: ['oak', 'pine', 'heart'], sessions: [sess(3, 'heart', 3000), sess(27, 'pine', 1500)] }, `/?pair=${code}`);
  await signIn(jobo, 'jobo@example.com', 'up', 'Jobo');
  const jId = await until(() => users.get('jobo@example.com')?.id, 'jobo account');
  await until(async () => (await jobo.page.getByPlaceholder('Invite code').inputValue()) === code, 'code filled in from the link');
  ok('link opened Ranks > Us with the code filled in');
  await jobo.page.getByRole('button', { name: 'Join', exact: true }).click();
  await jobo.page.getByText('You & Bobo').waitFor();
  ok('paired');

  console.log('3. Both focused on the same days: the shared grove has trees');
  await pg.query("update couples set paired_at = now() - interval '4 days'");
  await until(async () => (await pg.query('select count(distinct user_id)::int n from focus_sessions')).rows[0].n === 2, 'both uploaded sessions');
  await reopen(bobo); await reopen(jobo);
  await bobo.page.getByText('You & Jobo').waitFor();
  const trees = await until(async () => { const n = await bobo.page.locator('.anim-pop').count(); return n >= 1 && n; }, 'trees in the shared grove');
  ok(`${trees} shared tree(s); Jobo's week shown on Bobo's side`); await shot(bobo, '2-grove');

  console.log('4. Bobo sends a gift; exclusive plants are not offered');
  await bobo.page.getByRole('button', { name: /Send Jobo a gift plant/ }).click();
  assert.equal(await bobo.page.getByText('Lantern Maple').count(), 0); ok('exclusive Lantern Maple not giftable');
  await bobo.page.getByRole('dialog').getByText('Sakura Cloud').click();
  await bobo.page.getByPlaceholder('Add a message (optional)').fill('For our first week ♡');
  await shot(bobo, '3-gift-pick');
  await bobo.page.getByRole('button', { name: 'Send Sakura Cloud' }).click();
  await until(async () => (await pg.query('select count(*)::int n from couple_gifts')).rows[0].n === 1, 'gift stored');
  ok('gift sent');

  console.log('5. Jobo opens it: Sakura becomes theirs and syncs to their account');
  await reopen(jobo);
  await jobo.page.getByText('Bobo sent you a gift').click();
  await jobo.page.getByText('For our first week ♡').waitFor();
  await shot(jobo, '4-gift-open');
  await until(async () => (await local(jobo)).owned.includes('sakura'), 'owned locally');
  await until(async () => (await pg.query('select data from game_state where user_id=$1', [jId])).rows[0]?.data.owned.includes('sakura'), 'owned in cloud');
  ok('Jobo owns Sakura on the device and in the cloud');
  await jobo.page.getByRole('button', { name: 'Lovely' }).click();

  console.log('6. Notes on a tree and a cheer');
  await jobo.page.locator('.anim-pop').first().click();
  await jobo.page.getByPlaceholder('Pin a note on this tree…').fill('Best study day with you');
  await jobo.page.getByLabel('Send note').first().click();
  await jobo.page.getByText('Proud of you 💚').click();
  await until(async () => (await pg.query('select count(*)::int n from couple_notes')).rows[0].n === 2, 'notes stored');
  await reopen(bobo);
  await bobo.page.getByText('Proud of you 💚').last().waitFor();
  await bobo.page.locator('.anim-pop').first().click();
  await bobo.page.getByText('Best study day with you').waitFor();
  ok('Bobo sees the tree note and the cheer'); await shot(bobo, '5-notes');
  await bobo.page.evaluate(() => scrollTo(0, 0));
  const scroller = bobo.page.locator('.overflow-y-auto').first();
  await scroller.evaluate((el) => { el.scrollTop = el.scrollHeight * 0.42; }); await shot(bobo, '6-partner-week');

  console.log('7. Live: notes and cheers show up on the other phone within seconds, no reload');
  // Both phones are on Ranks > Us. Bobo's note is slow to reach the server, but shows on Bobo's screen at once.
  await bobo.page.route('**/api/couple?op=note*', async (r) => { await new Promise((x) => setTimeout(x, 1500)); await r.continue(); });
  const t0 = Date.now();
  const boxB = bobo.page.getByPlaceholder('Leave a love note…');
  await boxB.fill('Dinner at 7? ♡'); await boxB.press('Enter');
  await bobo.page.locator('li', { hasText: 'Dinner at 7? ♡' }).waitFor({ timeout: 1000 });
  assert.equal(await boxB.inputValue(), '', 'box cleared straight away');
  ok(`sender sees the note instantly (${Date.now() - t0} ms, server took 1.5 s)`);
  await jobo.page.locator('li', { hasText: 'Dinner at 7? ♡' }).waitFor({ timeout: 12000 });
  await jobo.page.getByText('💌 Bobo: Dinner at 7? ♡').waitFor({ timeout: 3000 });
  const lag = Date.now() - t0;
  assert.ok(await jobo.page.locator('[data-fresh]').count() >= 1, 'new note glows');
  ok(`Jobo sees it ${(lag / 1000).toFixed(1)} s later without reloading, highlighted`); await shot(jobo, '7-live-note');
  await bobo.page.locator('li', { hasText: 'Dinner at 7? ♡' }).getByText(/ago|just now/).waitFor();
  await bobo.page.unroute('**/api/couple?op=note*');
  const t1 = Date.now();
  await jobo.page.getByText('Can’t wait to see you ♡').click();
  await bobo.page.locator('li', { hasText: 'Can’t wait to see you ♡' }).waitFor({ timeout: 12000 });
  ok(`and back: Jobo's cheer reached Bobo in ${((Date.now() - t1) / 1000).toFixed(1)} s`);

  console.log('8. Away from Us: unread dot + toast, cleared when opening Us');
  await jobo.page.getByRole('button', { name: 'Focus', exact: true }).click();
  await bobo.page.getByPlaceholder('Leave a love note…').fill('Look at the sunset 🌅');
  await bobo.page.getByLabel('Send note').last().click();
  await until(async () => (await pg.query("select count(*)::int n from couple_notes where body like 'Look at%'")).rows[0].n === 1, 'note stored');
  await jobo.page.evaluate(() => dispatchEvent(new Event('focus'))); // app coming back to the front checks at once
  await jobo.page.locator('nav [data-unread]').waitFor({ timeout: 8000 });
  await jobo.page.getByText('💌 Bobo: Look at the sunset 🌅').waitFor({ timeout: 3000 });
  ok('dot on Ranks and a toast with the note'); await shot(jobo, '8-unread');
  await jobo.page.getByRole('button', { name: 'Ranks' }).click();
  await jobo.page.locator('[data-unread]').first().waitFor();
  ok('dot on the Us tab too');
  await us(jobo);
  await jobo.page.locator('li', { hasText: 'Look at the sunset 🌅' }).waitFor();
  await until(async () => (await jobo.page.locator('[data-unread]').count()) === 0, 'dot cleared');
  await jobo.page.reload(); await jobo.page.getByRole('button', { name: 'Ranks' }).click();
  await jobo.page.waitForTimeout(1500);
  assert.equal(await jobo.page.locator('[data-unread]').count(), 0, 'stays read after reopening');
  ok('opening Us clears the dot, and it stays cleared');
  await us(jobo);

  console.log('9. Own groves untouched; unpair clears everything shared');
  const bCloud = (await pg.query('select data from game_state where user_id=$1', [bId])).rows[0].data;
  assert.equal(bCloud.sessions.length, 3); assert.ok(!bCloud.owned.includes('heart')); ok('Bobo\'s own grove still 3 plants, nothing of Jobo\'s mixed in');
  await jobo.page.getByRole('button', { name: 'Unpair' }).click();
  await jobo.page.getByRole('button', { name: /Tap again/ }).click();
  await jobo.page.getByRole('button', { name: 'Create an invite' }).waitFor();
  const left = (await pg.query('select (select count(*) from couples) + (select count(*) from couple_notes) + (select count(*) from couple_gifts) as n')).rows[0].n;
  assert.equal(Number(left), 0);
  await reopen(bobo); await bobo.page.getByRole('button', { name: 'Create an invite' }).waitFor();
  ok('both back to the pairing screen, nothing shared left on the server');
  assert.ok((await local(jobo)).owned.includes('sakura')); ok('the gifted Sakura stays with Jobo');

  console.log('\nAll couple scenarios passed.');
} catch (e) { console.error('\nFAILED:', e.message); process.exitCode = 1; }
await browser.close(); authServer.close(); appServer.close(); fs.rmSync(DIST, { recursive: true, force: true }); process.exit(process.exitCode || 0);
