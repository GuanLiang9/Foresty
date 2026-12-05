// POST /api/seeds — rolls the surprise seed for one finished session of the signed-in player.
// Body: { session: { id, start, end, secs } }  (start/end in ms since 1970)
// → { seed: null | { id, tier, species, at } }
//
// The roll is an HMAC of (account, session id) with a server-only key, so the app cannot predict it,
// and it is stored the first time: asking again for the same session returns the stored answer.
// Sessions may not overlap an earlier rolled session, so more rolls only come from more real focus time.
// Odds and pools: src/lib/seeds.js (the same rules the app shows in the Nursery).
import { createHmac } from 'node:crypto';
import { getSql } from '../server/db.js';
import { cors } from '../server/cors.js';
import { getUser } from '../server/auth.js';
import { ensureSchema } from '../server/schema.js';
import { upsertProfile } from '../server/profiles.js';
import { rollSeed, seedId, SEED_MIN_MIN } from '../src/lib/seeds.js';

const MAX_SECS = 180 * 60;
const WINDOW_MS = 3 * 24 * 60 * 60 * 1000; // an offline phone can still roll a few days later

// Key for the roll. SEED_SECRET if set on Vercel; otherwise the database URL, which is already a server-only secret.
const secret = () => process.env.SEED_SECRET || process.env.DATABASE_URL || process.env.POSTGRES_URL || 'evergrove-dev';

export function serverRoll(userId, clientId, minutes, key = secret()) {
  const h = createHmac('sha256', key).update(`${userId}|${clientId}`).digest();
  return rollSeed(minutes, h.readUInt32BE(0) / 2 ** 32, h.readUInt32BE(4) / 2 ** 32, h.readUInt32BE(8) / 2 ** 32);
}

function clean(x, now) {
  const start = Number(x?.start), end = Number(x?.end), secs = Math.round(Number(x?.secs));
  const id = String(x?.id ?? '').slice(0, 64);
  if (!id || !Number.isFinite(start) || !Number.isFinite(end) || !Number.isFinite(secs)) return null;
  if (secs < SEED_MIN_MIN * 60 || secs > MAX_SECS) return null;
  if (end > now + 60_000 || end < now - WINDOW_MS || start > end) return null;
  if (secs > (end - start) / 1000 + 5) return null; // can't focus longer than the time that passed
  return { id, start: new Date(start).toISOString(), end: new Date(end).toISOString(), secs };
}

const out = (row) => ({ seed: row.tier ? { id: seedId(row.client_id), tier: row.tier, species: row.species, at: new Date(row.ended_at).getTime() } : null });

export default async function handler(req, res) {
  if (cors(req, res)) return;
  res.setHeader('Cache-Control', 'no-store');
  if (req.method !== 'POST') return res.status(405).json({ error: 'Method not allowed' });

  const schema = ensureSchema();
  schema.catch(() => {});
  const user = await getUser(req);
  if (!user) return res.status(401).json({ error: 'Sign in first' });

  const s = clean(req.body?.session, Date.now());
  if (!s) return res.status(400).json({ error: 'Not a session that can drop a seed' });

  try {
    await schema;
    const sql = getSql();
    // One round trip: make sure the profile exists, look for an earlier roll of this session, and for an overlapping one.
    const [, [had], [clash]] = await sql.transaction([
      upsertProfile(user),
      sql`select client_id, tier, species, ended_at from seed_rolls where user_id = ${user.id} and client_id = ${s.id}`,
      sql`select 1 as x from seed_rolls where user_id = ${user.id} and client_id <> ${s.id} and started_at < ${s.end}::timestamptz and ended_at > ${s.start}::timestamptz limit 1`,
    ]);
    if (had) return res.status(200).json(out(had));
    if (clash) return res.status(409).json({ error: 'Overlaps a session that already rolled', seed: null });

    const r = serverRoll(user.id, s.id, s.secs / 60);
    await sql`insert into seed_rolls (user_id, client_id, started_at, ended_at, seconds, tier, species)
      values (${user.id}, ${s.id}, ${s.start}::timestamptz, ${s.end}::timestamptz, ${s.secs}, ${r?.tier ?? null}, ${r?.species ?? null})
      on conflict (user_id, client_id) do nothing`;
    // Re-read so two racing requests for one session always agree.
    const [row] = await sql`select client_id, tier, species, ended_at from seed_rolls where user_id = ${user.id} and client_id = ${s.id}`;
    return res.status(200).json(out(row));
  } catch (err) {
    console.error('seed roll failed:', err);
    return res.status(500).json({ error: 'Could not roll the seed' });
  }
}
