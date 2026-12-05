// /api/couple?op=... — a shared grove for two players.
//
//   GET  op=get&tz=-480          → { status: 'none' } | { status: 'waiting', code } | { status: 'paired', ... } (see below)
//   GET  op=pulse                → { status, v, note, gift, from, text }: a cheap "has anything changed?" check, polled
//                                  every few seconds while the Us tab is open (see src/lib/couplePulse.js). One query.
//   POST op=create               → make (or return) my invite code
//   POST op=join   {code}        → pair with the owner of an invite code
//   POST op=leave                → unpair: deletes the couple and everything shared (garden notes, gifts). Own groves are untouched.
//   POST op=gift   {species, message} → send a plant I own to my partner (one a day)
//   POST op=open   {id}          → open a gift sent to me; returns its species (only the first open counts)
//   POST op=note   {tree, text}  → pin a short love note on a tree in our grove ('day:YYYY-MM-DD', 'gift:ID' or 'us')
//   POST op=unnote {id}          → delete one of my own notes
//
// Permissions: every query is scoped to the caller's own couple, found from couple_members by the signed-in user.
// A couple id never comes from the client, so nobody outside the pair can read or write it.
// The joint grove is derived from focus_sessions (both partners' finished sessions since pairing), so it needs no
// extra syncing and leaves each person's own grove and cloud copy alone.
import { getSql } from '../server/db.js';
import { cors } from '../server/cors.js';
import { getUser } from '../server/auth.js';
import { ensureSchema } from '../server/schema.js';
import { upsertProfile } from '../server/profiles.js';
import { newCode, cleanCode } from '../server/codes.js';
import { togetherDays, recentFocus, cleanTz, validTree, cleanText } from '../server/couple.js';
import { SP } from '../src/data.js';

const DAY = 24 * 60 * 60 * 1000;
const MAX_NOTE = 140, MAX_GIFT_MSG = 80;
const NOTES_PER_DAY = 40, MAX_NOTES = 300;
const GIFT_GAP_HOURS = 20; // "one gift a day" without being strict about midnight

export const giftable = (id) => Boolean(SP[id]) && !SP[id].exclusive;

// My couple and both members, or null. Members come back in join order.
async function myCouple(sql, uid) {
  const rows = await sql`
    select c.id::text as id, c.code, c.paired_at, c.created_at, m2.user_id, p.display_name, m2.joined_at
    from couple_members m join couples c on c.id = m.couple_id
    join couple_members m2 on m2.couple_id = c.id join profiles p on p.user_id = m2.user_id
    where m.user_id = ${uid} order by m2.joined_at, m2.user_id`;
  if (!rows.length) return null;
  const { id, code, paired_at, created_at } = rows[0];
  const me = rows.find((r) => r.user_id === uid), partner = rows.find((r) => r.user_id !== uid) || null;
  return { id, code, pairedAt: paired_at ? new Date(paired_at).getTime() : null, createdAt: new Date(created_at).getTime(), me, partner };
}

async function overview(sql, c, uid, tz) {
  const since = c.pairedAt;
  const from = new Date(Math.min(since, Date.now() - 8 * DAY)).toISOString();
  const [sessions, gifts, notes] = await sql.transaction([
    sql`select user_id, ended_at, seconds, species from focus_sessions
        where user_id in (${uid}, ${c.partner.user_id}) and ended_at >= ${from} order by ended_at limit 20000`,
    sql`select id::text as id, from_id, species, message, created_at, opened_at from couple_gifts where couple_id = ${c.id} order by created_at`,
    sql`select id::text as id, author_id, tree, body, created_at from couple_notes where couple_id = ${c.id} order by created_at desc limit ${MAX_NOTES}`,
  ], { readOnly: true });
  const rows = sessions.map((r) => ({ ...r, ended_at: new Date(r.ended_at).getTime() }));
  const focus = recentFocus(rows, uid, c.partner.user_id, tz);
  const giftLast = gifts.filter((g) => g.from_id === uid).map((g) => new Date(g.created_at).getTime()).pop() || 0;
  return {
    status: 'paired',
    since: new Date(since).toISOString(),
    me: { uid, name: c.me.display_name },
    partner: { uid: c.partner.user_id, name: c.partner.display_name },
    garden: togetherDays(rows, uid, c.partner.user_id, since, tz),
    focus: focus.days,
    lastMe: focus.lastMe && new Date(focus.lastMe).toISOString(),
    lastPartner: focus.lastPartner && new Date(focus.lastPartner).toISOString(),
    // Unopened gifts stay a surprise: the receiver sees that one is waiting, not what it is.
    gifts: gifts.map((g) => {
      const mine = g.from_id === uid, opened = Boolean(g.opened_at);
      return { id: g.id, mine, species: mine || opened ? g.species : null, message: mine || opened ? g.message : '', at: new Date(g.created_at).toISOString(), opened };
    }),
    nextGiftAt: giftLast ? new Date(giftLast + GIFT_GAP_HOURS * 3600e3).toISOString() : null,
    notes: notes.map((n) => ({ id: n.id, tree: n.tree, body: n.body, mine: n.author_id === uid, at: new Date(n.created_at).toISOString() })).reverse(),
  };
}

// Live updates. Vercel functions can't keep a WebSocket open, so the app polls this every few seconds while the Us
// tab is on screen (and slowly elsewhere, for the unread dot). It is one indexed query that returns a short version
// string; the app only fetches the full grove (op=get) when the version changes.
//   v     changes when anyone joins, writes or deletes a note, sends or opens a gift, or either partner finishes a session
//   note  id of the partner's newest note, gift id of the newest gift to me: the app compares them to what it has
//         shown, for the unread dot. from/text: partner name and newest note, for a toast on another tab.
async function pulse(sql, uid) {
  const [r] = await sql`
    select c.paired_at is not null as paired,
      (select count(*)::int from couple_members x where x.couple_id = c.id) as members,
      (select concat(count(*), '.', coalesce(max(n.id), 0)) from couple_notes n where n.couple_id = c.id) as notes,
      (select concat(count(*), '.', count(g.opened_at), '.', coalesce(max(g.id), 0)) from couple_gifts g where g.couple_id = c.id) as gifts,
      (select coalesce(max(g.id), 0)::text from couple_gifts g where g.couple_id = c.id and g.to_id = ${uid}) as gift,
      (select max(l.t) from couple_members x cross join lateral (
        select max(f.ended_at) as t from focus_sessions f where f.user_id = x.user_id) l where x.couple_id = c.id) as focus,
      pn.id::text as note, pn.body as text, pp.display_name as from
    from couple_members m join couples c on c.id = m.couple_id
    left join couple_members pm on pm.couple_id = c.id and pm.user_id <> ${uid}
    left join profiles pp on pp.user_id = pm.user_id
    left join lateral (select n.id, n.body from couple_notes n where n.couple_id = c.id and n.author_id = pm.user_id
      order by n.id desc limit 1) pn on true
    where m.user_id = ${uid}`;
  if (!r) return { status: 'none', v: 'none' };
  const status = r.paired && r.members > 1 ? 'paired' : 'waiting';
  const focus = r.focus ? new Date(r.focus).getTime() : 0;
  return { status, v: [status, r.members, r.notes, r.gifts, focus].join(':'), note: r.note || '0', gift: r.gift, from: r.from || '', text: r.text || '' };
}

export default async function handler(req, res) {
  if (cors(req, res)) return;
  res.setHeader('Cache-Control', 'no-store');

  const schema = ensureSchema();
  schema.catch(() => {});
  const user = await getUser(req);
  if (!user) return res.status(401).json({ error: 'Sign in first' });
  const op = req.query?.op;
  const body = req.body || {};

  try {
    await schema;
    const sql = getSql();

    if (req.method === 'GET' && op === 'pulse') return res.status(200).json(await pulse(sql, user.id));

    if (req.method === 'GET' && op === 'get') {
      const c = await myCouple(sql, user.id);
      if (!c) return res.status(200).json({ status: 'none' });
      if (!c.partner || !c.pairedAt) return res.status(200).json({ status: 'waiting', code: c.code });
      return res.status(200).json(await overview(sql, c, user.id, cleanTz(req.query.tz)));
    }

    if (req.method === 'POST' && op === 'create') {
      await upsertProfile(user);
      const c = await myCouple(sql, user.id);
      if (c?.partner) return res.status(400).json({ error: 'You are already paired' });
      if (c) return res.status(200).json({ status: 'waiting', code: c.code });
      for (let attempt = 0; attempt < 5; attempt++) {
        const [row] = await sql`insert into couples (code, created_by) values (${newCode(6)}, ${user.id}) on conflict (code) do nothing returning id::text as id, code`;
        if (!row) continue; // code taken: try another
        try {
          await sql`insert into couple_members (user_id, couple_id) values (${user.id}, ${row.id})`;
        } catch (err) {
          await sql`delete from couples where id = ${row.id}`; // two taps at once: keep the first
          if (err?.code === '23505') return res.status(200).json({ status: 'waiting', code: (await myCouple(sql, user.id))?.code });
          throw err;
        }
        return res.status(200).json({ status: 'waiting', code: row.code });
      }
      return res.status(500).json({ error: 'Could not create a code, please try again' });
    }

    if (req.method === 'POST' && op === 'join') {
      const code = cleanCode(body.code);
      const [target] = code ? await sql`select id::text as id, created_by, paired_at from couples where code = ${code}` : [];
      if (!target) return res.status(404).json({ error: 'No invite with that code' });
      if (target.created_by === user.id) return res.status(400).json({ error: 'That is your own invite. Send it to your partner.' });
      if (target.paired_at) return res.status(400).json({ error: 'That invite has already been used' });
      const mine = await myCouple(sql, user.id);
      if (mine?.partner) return res.status(400).json({ error: 'You are already paired. Unpair first.' });
      await upsertProfile(user);
      // Claim the invite first (only one person can), then drop my own unused invite and join.
      const [claimed] = await sql`update couples set paired_at = now() where id = ${target.id} and paired_at is null returning 1`;
      if (!claimed) return res.status(400).json({ error: 'That invite has already been used' });
      try {
        await sql.transaction([
          sql`delete from couples where created_by = ${user.id} and paired_at is null`,
          sql`insert into couple_members (user_id, couple_id) values (${user.id}, ${target.id})`,
        ]);
      } catch (err) {
        await sql`update couples set paired_at = null where id = ${target.id}`;
        throw err;
      }
      const c = await myCouple(sql, user.id);
      return res.status(200).json({ status: 'paired', partner: { uid: c.partner?.user_id, name: c.partner?.display_name } });
    }

    // Everything below needs a partner.
    const c = await myCouple(sql, user.id);

    if (req.method === 'POST' && op === 'leave') {
      if (c) await sql`delete from couples where id = ${c.id}`; // cascades to members, gifts and notes
      return res.status(200).json({ ok: true });
    }

    if (!c?.partner || !c.pairedAt) return res.status(404).json({ error: 'You are not paired yet' });

    if (req.method === 'POST' && op === 'gift') {
      const species = String(body.species || '');
      if (!giftable(species)) return res.status(400).json({ error: 'That plant cannot be gifted' });
      // You can only give what you have: checked against your synced grove.
      const [[owns], [recent]] = await sql.transaction([
        sql`select coalesce(data->'owned' ? ${species}, false) as ok from game_state where user_id = ${user.id}`,
        sql`select count(*)::int as n from couple_gifts where couple_id = ${c.id} and from_id = ${user.id} and created_at > now() - make_interval(hours => ${GIFT_GAP_HOURS})`,
      ], { readOnly: true });
      if (!owns?.ok) return res.status(400).json({ error: 'You can only gift plants you own' });
      if (recent.n > 0) return res.status(429).json({ error: 'One gift a day. Try again tomorrow.' });
      const [g] = await sql`insert into couple_gifts (couple_id, from_id, to_id, species, message)
        values (${c.id}, ${user.id}, ${c.partner.user_id}, ${species}, ${cleanText(body.message, MAX_GIFT_MSG)}) returning id::text as id`;
      return res.status(200).json({ id: g.id });
    }

    if (req.method === 'POST' && op === 'open') {
      const id = String(body.id || '');
      if (!/^\d{1,18}$/.test(id)) return res.status(404).json({ error: 'Gift not found' });
      const [g] = await sql`update couple_gifts set opened_at = now()
        where id = ${id} and couple_id = ${c.id} and to_id = ${user.id} and opened_at is null returning species, message`;
      if (!g) return res.status(404).json({ error: 'Gift not found' });
      return res.status(200).json({ species: g.species, message: g.message });
    }

    if (req.method === 'POST' && op === 'note') {
      const tree = String(body.tree || ''), text = cleanText(body.text, MAX_NOTE);
      if (!validTree(tree)) return res.status(400).json({ error: 'Pick a tree for the note' });
      if (!text) return res.status(400).json({ error: 'Write something first' });
      const [{ n }] = await sql`select count(*)::int as n from couple_notes where couple_id = ${c.id} and author_id = ${user.id} and created_at > now() - interval '1 day'`;
      if (n >= NOTES_PER_DAY) return res.status(429).json({ error: 'That is a lot of love for one day. Try again tomorrow.' });
      const [row] = await sql`insert into couple_notes (couple_id, author_id, tree, body) values (${c.id}, ${user.id}, ${tree}, ${text})
        returning id::text as id, created_at`;
      return res.status(200).json({ note: { id: row.id, tree, body: text, mine: true, at: new Date(row.created_at).toISOString() } });
    }

    if (req.method === 'POST' && op === 'unnote') {
      const id = String(body.id || '');
      if (!/^\d{1,18}$/.test(id)) return res.status(404).json({ error: 'Note not found' });
      await sql`delete from couple_notes where id = ${id} and couple_id = ${c.id} and author_id = ${user.id}`;
      return res.status(200).json({ ok: true });
    }

    return res.status(404).json({ error: 'Unknown action' });
  } catch (err) {
    console.error('couple failed:', err);
    return res.status(500).json({ error: 'Something went wrong with your shared grove' });
  }
}
