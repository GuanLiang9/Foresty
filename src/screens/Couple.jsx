// "Us": a shared grove for two. Pair with an invite code or link, then a tree grows in the joint grove every day
// you both focus. Send each other gift plants, pin love notes on trees, and see how your partner's week is going.
// All shared data lives on the server (api/couple.js); each person's own grove and cloud sync are untouched.
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Heart, Gift, Copy, Share2, Send, X, ChevronRight, Sparkles } from 'lucide-react';
import Plant from '../components/Plant';
import { Island } from '../components/Island';
import FriendGrove from '../components/FriendGrove';
import { Sheet, toast, input } from '../components/ui';
import { useGrowIn } from '../lib/hooks';
import { pushIfChanged, syncSessions } from '../lib/sync';
import { recall, remember } from '../lib/cache';
import { api } from '../lib/api';
import { usePulse, watchPulse, markSeen, lastSeen } from '../lib/couplePulse';
import { dur } from '../lib/util';
import { SP } from '../data';
import { useStore, getState, set, haptic, sfx } from '../store';

const PAIR_KEY = 'evergrove:pair';
// An invite link is the app's own address with ?pair=CODE. Opening it lands here with the code filled in.
export const pendingPair = () => { try { return sessionStorage.getItem(PAIR_KEY) || ''; } catch { return ''; } };
const clearPending = () => { try { sessionStorage.removeItem(PAIR_KEY); } catch {} };
const linkFor = (code) => `${location.origin}${location.pathname}?pair=${code}`;
const giftable = (id) => SP[id] && !SP[id].exclusive;
const ago = (iso) => {
  if (!iso) return 'not yet';
  const m = Math.floor((Date.now() - new Date(iso)) / 60000);
  return m < 2 ? 'just now' : m < 60 ? `${m}m ago` : m < 1440 ? `${Math.floor(m / 60)}h ago` : `${Math.floor(m / 1440)}d ago`;
};
const fmtDay = (key) => new Date(`${key}T12:00:00`).toLocaleDateString('en-SG', { weekday: 'short', day: 'numeric', month: 'short' });
const CHEERS = ['Proud of you 💚', 'You got this!', 'Focus buddy reporting in 🌱', 'Can’t wait to see you ♡'];

const Label = ({ children }) => <div className="mb-3 text-[11px] font-semibold uppercase tracking-[.2em] text-white/45">{children}</div>;

// Your trees and theirs: two bars per day, you in green and them in pink.
function TwinBars({ days, names }) {
  const max = Math.max(30, ...days.flatMap((d) => [d.me, d.partner]));
  return (
    <div>
      <div className="flex h-24 items-end gap-2">
        {days.map((d, i) => (
          <div key={d.day} className="flex h-full flex-1 flex-col items-center justify-end gap-1">
            <div className="flex h-full w-full items-end justify-center gap-[3px]">
              {[['me', 'linear-gradient(180deg,#34d399,#0f766e)'], ['partner', 'linear-gradient(180deg,#f9a8d4,#db2777)']].map(([k, bg]) => (
                <div key={k} className="w-1/2 max-w-[10px] rounded-t-md" style={{ height: d[k] ? `${Math.max(6, (d[k] / max) * 100)}%` : '3px', background: d[k] ? bg : 'rgba(255,255,255,.08)', animation: `rise .7s cubic-bezier(.2,.8,.2,1) ${i * 30}ms both` }} />
              ))}
            </div>
            <span className={`text-[9px] leading-none ${i === days.length - 1 ? 'text-white/70' : 'text-white/35'}`}>{i === days.length - 1 ? 'Today' : 'SMTWTFS'[new Date(`${d.day}T12:00:00`).getDay()]}</span>
          </div>
        ))}
      </div>
      <div className="mt-3 flex justify-center gap-4 text-[11px] text-white/50">
        <span className="flex items-center gap-1.5"><span className="h-2 w-2 rounded-full bg-emerald-400" />You</span>
        <span className="flex items-center gap-1.5"><span className="h-2 w-2 rounded-full bg-pink-400" />{names.partner}</span>
      </div>
    </div>
  );
}

// New notes from your partner (arrived live, or unread when you opened Us) glow for a few seconds.
function NoteList({ notes, partner, onDelete, fresh }) {
  if (!notes.length) return null;
  return (
    <ul className="space-y-2">
      {notes.map((n) => (
        <li key={n.id} data-fresh={fresh?.has(n.id) || undefined} className={`flex items-start gap-2 rounded-2xl px-3.5 py-2.5 text-sm transition-opacity ${n.mine ? 'ml-8 bg-emerald-400/10' : 'mr-8 bg-pink-400/10'} ${n.pending ? 'opacity-60' : ''} ${fresh?.has(n.id) ? 'note-fresh' : ''}`}>
          <span className="min-w-0 flex-1 break-words">{n.body}<span className="mt-0.5 block text-[10px] text-white/40">{n.mine ? 'You' : partner} · {n.pending ? 'sending…' : ago(n.at)}</span></span>
          {n.mine && !n.pending && <button aria-label="Delete note" onClick={() => onDelete(n.id)} className="press -mr-1 p-1 text-white/30"><X size={13} /></button>}
        </li>
      ))}
    </ul>
  );
}

function NoteBox({ onSend, placeholder = 'Leave a love note…' }) {
  const [text, setText] = useState('');
  // The note shows up straight away (see `note` in Together); if sending fails, the text comes back to the box.
  const send = async (e) => { e.preventDefault(); const t = text; if (!t.trim()) return; setText(''); if (!(await onSend(t))) setText((x) => x || t); };
  return (
    <form onSubmit={send} className="flex gap-2">
      <input className={input} placeholder={placeholder} maxLength={140} value={text} onChange={(e) => setText(e.target.value)} />
      <button aria-label="Send note" disabled={!text.trim()} className="press flex h-12 w-12 shrink-0 items-center justify-center rounded-full bg-pink-400/80 text-black disabled:opacity-30"><Send size={17} /></button>
    </form>
  );
}

function GiftSheet({ open, onClose, partner, nextAt, onSent }) {
  const s = useStore(), [pick, setPick] = useState(null), [msg, setMsg] = useState(''), [busy, setBusy] = useState(false);
  const list = s.owned.filter(giftable);
  const wait = nextAt && new Date(nextAt) > Date.now() ? new Date(nextAt) : null;
  const send = async () => {
    setBusy(true);
    try {
      await pushIfChanged(); // the server checks you own the plant against your synced grove
      await api('couple?op=gift', { method: 'POST', body: { species: pick, message: msg } });
      haptic(20); sfx('done'); toast(`Gift sent to ${partner} 🎁`);
      setPick(null); setMsg(''); onSent(); onClose();
    } catch (x) { toast(x.message); }
    setBusy(false);
  };
  return (
    <Sheet open={open} onClose={onClose} title={`A gift for ${partner}`}>
      <p className="-mt-2 mb-4 text-sm text-white/55">Pick a plant you own. It's planted in your shared grove, and if {partner} doesn't have it yet, it's theirs to grow too. One gift a day.</p>
      {wait ? <p className="rounded-2xl bg-white/[.05] p-4 text-center text-sm text-white/60">Your next gift is ready {wait.toLocaleTimeString('en-SG', { hour: '2-digit', minute: '2-digit' })}{wait.toDateString() !== new Date().toDateString() ? ' tomorrow' : ''}.</p> : (
        <>
          <div className="grid grid-cols-4 gap-2">
            {list.map((id) => (
              <button key={id} onClick={() => setPick(id)} className={`press flex flex-col items-center rounded-2xl p-1.5 pb-2 ${pick === id ? 'bg-pink-400/20 ring-1 ring-pink-300/60' : 'bg-white/[.04]'}`}>
                <Plant species={id} g={1} sway={false} lite className="h-14 w-12" />
                <span className="mt-1 w-full truncate text-center text-[10px] text-white/70">{SP[id].name}</span>
              </button>
            ))}
          </div>
          <input className={`${input} mt-4`} placeholder="Add a message (optional)" maxLength={80} value={msg} onChange={(e) => setMsg(e.target.value)} />
          <button disabled={!pick || busy} onClick={send} className="cta mt-4 flex h-12 w-full items-center justify-center gap-2 rounded-full font-semibold disabled:opacity-40"><Gift size={17} />{busy ? 'Wrapping…' : pick ? `Send ${SP[pick].name}` : 'Pick a plant'}</button>
        </>
      )}
    </Sheet>
  );
}

function OpenedGift({ gift, from, onClose }) {
  const g = useGrowIn(gift?.id || 'none', 1800);
  return (
    <Sheet open={!!gift} onClose={onClose} title={`A gift from ${from}`}>
      {gift && (
        <div className="flex flex-col items-center pb-2 text-center">
          <Plant species={gift.species} g={g} className="h-48 w-40" />
          <div className="mt-2 text-lg font-semibold">{SP[gift.species]?.name}</div>
          {gift.message && <p className="mt-2 rounded-2xl bg-pink-400/10 px-4 py-2.5 text-sm">“{gift.message}”</p>}
          <p className="mt-3 text-sm text-white/55">{gift.isNew ? 'It’s yours now: find it in the Nursery and grow your own. ' : ''}It’s planted in your shared grove.</p>
          <button onClick={onClose} className="cta mt-5 h-12 w-full rounded-full font-semibold">Lovely</button>
        </div>
      )}
    </Sheet>
  );
}

function Pairing({ d, reload }) {
  const [code, setCode] = useState(pendingPair), [busy, setBusy] = useState(false);
  const act = async (fn) => { setBusy(true); try { await fn(); } catch (x) { toast(x.message); } setBusy(false); reload(); };
  const create = () => act(() => api('couple?op=create', { method: 'POST' }));
  const join = (e) => { e.preventDefault(); act(async () => { const r = await api('couple?op=join', { method: 'POST', body: { code } }); clearPending(); haptic(30); sfx('done'); toast(`You and ${r.partner.name} share a grove now ♡`); }); };
  const cancel = () => act(() => api('couple?op=leave', { method: 'POST' }));
  const share = async () => {
    const url = linkFor(d.code);
    try { if (navigator.share) await navigator.share({ title: 'Grow a grove with me', text: `Join my Evergrove grove with code ${d.code}`, url }); else { await navigator.clipboard.writeText(url); toast('Invite link copied'); } } catch {}
  };
  return (
    <div className="mt-4 space-y-3">
      <div className="glass anim-rise rounded-3xl p-5 text-center">
        <div className="mx-auto flex w-fit -space-x-3"><Plant species="heart" g={1} sway={false} lite className="h-24 w-20" /><Plant species="bobo" g={1} sway={false} lite className="h-24 w-20" /></div>
        <h2 className="mt-2 text-xl font-semibold tracking-tight">Grow a grove together</h2>
        <p className="mt-1.5 text-sm leading-relaxed text-white/55">Pair with your person. Every day you both focus, a tree grows in your shared grove. Send gift plants, leave love notes, cheer each other on.</p>
      </div>
      {d.status === 'waiting' ? (
        <div className="glass anim-rise rounded-3xl p-4">
          <Label>Your invite</Label>
          <div className="tnum text-center text-4xl font-semibold tracking-[.3em]">{d.code}</div>
          <div className="mt-4 grid grid-cols-2 gap-2">
            <button onClick={share} className="cta flex h-11 items-center justify-center gap-2 rounded-full text-sm font-semibold"><Share2 size={16} />Send link</button>
            <button onClick={async () => { try { await navigator.clipboard.writeText(d.code); toast('Code copied'); } catch { toast(`Code: ${d.code}`); } }} className="press flex h-11 items-center justify-center gap-2 rounded-full bg-white/10 text-sm font-semibold"><Copy size={15} />Copy code</button>
          </div>
          <p className="mt-3 text-center text-xs text-white/40">Waiting for your partner to join…</p>
          <button disabled={busy} onClick={cancel} className="mt-1 w-full py-2 text-xs text-white/40">Cancel invite</button>
        </div>
      ) : (
        <button disabled={busy} onClick={create} className="cta flex h-12 w-full items-center justify-center gap-2 rounded-full font-semibold"><Heart size={17} />Create an invite</button>
      )}
      <form onSubmit={join} className="glass rounded-3xl p-4">
        <Label>Have their code?</Label>
        <div className="flex gap-2">
          <input className={`${input} tracking-[.25em] uppercase`} placeholder="Invite code" maxLength={8} value={code} onChange={(e) => setCode(e.target.value)} />
          <button disabled={busy || code.trim().length < 4} className="press h-12 shrink-0 rounded-full bg-pink-400/80 px-5 text-sm font-semibold text-black disabled:opacity-40">Join</button>
        </div>
      </form>
    </div>
  );
}

function Together({ d, reload, setD, fresh }) {
  const [sel, setSel] = useState(null), [giftOpen, setGiftOpen] = useState(false), [opened, setOpened] = useState(null), [grove, setGrove] = useState(false), [rm, setRm] = useState(false);
  const P = d.partner.name;
  const trees = useMemo(() => {
    const t = d.garden.map((x) => ({ id: x.key, species: SP[x.species] ? x.species : 'oak', ok: true, secs: (x.me + x.partner) * 30, end: +new Date(`${x.day}T12:00:00`), day: x }));
    for (const g of d.gifts) if (g.opened && g.species) t.push({ id: `gift:${g.id}`, species: SP[g.species] ? g.species : 'oak', ok: true, secs: 3000, end: +new Date(g.at), gift: g });
    return t.sort((a, b) => a.end - b.end);
  }, [d]);
  const picked = trees.find((t) => t.id === sel);
  const inbox = d.gifts.filter((g) => !g.mine && !g.opened);
  const notesFor = (tree) => d.notes.filter((n) => n.tree === tree);
  const today = d.focus.at(-1) || { me: 0, partner: 0 };

  // Optimistic: the note appears at once (marked "sending…"), then is swapped for the saved one.
  const note = async (tree, text) => {
    const tmp = { id: `tmp-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`, tree, body: text.replace(/\s+/g, ' ').trim().slice(0, 140), mine: true, at: new Date().toISOString(), pending: true };
    setD((p) => ({ ...p, notes: [...p.notes, tmp] })); haptic(15);
    try {
      const { note: n } = await api('couple?op=note', { method: 'POST', body: { tree, text } });
      setD((p) => ({ ...p, notes: p.notes.some((x) => x.id === n.id) ? p.notes.filter((x) => x.id !== tmp.id) : p.notes.map((x) => (x.id === tmp.id ? n : x)) }));
      return true;
    } catch (x) { setD((p) => ({ ...p, notes: p.notes.filter((y) => y.id !== tmp.id) })); toast(x.message); return false; }
  };
  const unnote = async (id) => { setD((p) => ({ ...p, notes: p.notes.filter((n) => n.id !== id) })); try { await api('couple?op=unnote', { method: 'POST', body: { id } }); } catch (x) { toast(x.message); reload(); } };
  const open = async (g) => {
    try {
      const r = await api('couple?op=open', { method: 'POST', body: { id: g.id } });
      const s = getState(), isNew = giftable(r.species) && !s.owned.includes(r.species);
      if (isNew) set({ owned: [...s.owned, r.species] }); // owned is a union in cloud sync, so it sticks on every device
      haptic([20, 40, 20]); sfx('done');
      setOpened({ id: g.id, species: r.species, message: r.message, isNew });
      reload();
    } catch (x) { toast(x.message); reload(); }
  };
  const unpair = async () => {
    if (!rm) return setRm(true);
    setRm(false);
    try { await api('couple?op=leave', { method: 'POST' }); toast('Unpaired. Your own grove is untouched.'); } catch (x) { toast(x.message); }
    reload();
  };

  return (
    <div className="mt-4 space-y-3">
      <div className="glass anim-rise flex items-center gap-3 rounded-3xl p-4">
        <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-pink-400/15 text-pink-300"><Heart size={19} fill="currentColor" /></span>
        <span className="min-w-0 flex-1">
          <span className="block truncate font-semibold">You &amp; {P}</span>
          <span className="block text-xs text-white/45">Together since {new Date(d.since).toLocaleDateString('en-SG', { day: 'numeric', month: 'short', year: 'numeric' })}</span>
        </span>
        <span className="text-right"><span className="tnum block text-xl font-semibold text-pink-200">{d.garden.length}</span><span className="text-[11px] text-white/40">together day{d.garden.length === 1 ? '' : 's'}</span></span>
      </div>

      {inbox.map((g) => (
        <button key={g.id} onClick={() => open(g)} className="glass press anim-rise flex w-full items-center gap-3 rounded-3xl bg-pink-400/10 p-4 text-left ring-1 ring-pink-300/30">
          <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-pink-400/25 text-pink-200"><Gift size={20} /></span>
          <span className="min-w-0 flex-1"><span className="block text-sm font-semibold">{P} sent you a gift</span><span className="block text-xs text-white/50">{ago(g.at)} · tap to open</span></span>
          <Sparkles size={18} className="text-pink-200" />
        </button>
      ))}

      <div className="glass anim-rise rounded-3xl p-4">
        <Label>Our grove</Label>
        {trees.length ? (
          <div className="-mx-2 -mt-4"><Island list={trees} seed={+new Date(d.since) / 1000} sel={sel} onPick={(x) => setSel(x.id === sel ? null : x.id)} /></div>
        ) : (
          <p className="py-6 text-center text-sm text-white/50">Bare soil for now. Focus on the same day as {P} and your first shared tree grows here.</p>
        )}
        {picked ? (
          <div className="anim-fade space-y-3">
            <div className="flex items-center gap-3 rounded-2xl bg-white/[.05] p-3">
              <Plant species={picked.species} g={1} sway={false} lite className="h-14 w-12 shrink-0" />
              <div className="min-w-0 flex-1 text-sm">
                {picked.day ? <><div className="font-semibold">{fmtDay(picked.day.day)}</div><div className="text-xs text-white/55">You {dur(picked.day.me)} · {P} {dur(picked.day.partner)}</div></>
                  : <><div className="font-semibold">{SP[picked.species]?.name} · a gift</div><div className="text-xs text-white/55">From {picked.gift.mine ? 'you' : P}{picked.gift.message ? ` · “${picked.gift.message}”` : ''}</div></>}
              </div>
            </div>
            <NoteList notes={notesFor(picked.id)} partner={P} onDelete={unnote} fresh={fresh} />
            <NoteBox onSend={(t) => note(picked.id, t)} placeholder="Pin a note on this tree…" />
          </div>
        ) : trees.length > 0 && <p className="text-center text-xs text-white/35">A tree grows each day you both focus. Tap one to leave a note.</p>}
      </div>

      <div className="glass anim-rise rounded-3xl p-4">
        <Label>{P}'s week</Label>
        <div className="mb-4 flex items-end justify-between">
          <div><div className="tnum text-3xl font-semibold tracking-tight">{dur(today.partner)}</div><div className="text-xs text-white/45">today · last focus {ago(d.lastPartner)}</div></div>
          <div className="text-right text-xs text-white/45">You today<div className="tnum text-base font-semibold text-white">{dur(today.me)}</div></div>
        </div>
        <TwinBars days={d.focus} names={{ partner: P }} />
        <div className="no-scrollbar -mx-4 mt-4 flex gap-2 overflow-x-auto px-4">
          {CHEERS.map((c) => <button key={c} onClick={() => { toast(`Cheer sent to ${P}`); note('us', c); }} className="press h-9 shrink-0 rounded-full bg-pink-400/15 px-3.5 text-xs font-medium text-pink-100">{c}</button>)}
        </div>
        <button onClick={() => setGrove(true)} className="press mt-3 flex w-full items-center justify-between rounded-2xl bg-white/[.05] px-4 py-3 text-sm">See {P}'s own grove<ChevronRight size={16} className="text-white/35" /></button>
      </div>

      <button onClick={() => setGiftOpen(true)} className="cta flex h-12 w-full items-center justify-center gap-2 rounded-full font-semibold"><Gift size={17} />Send {P} a gift plant</button>

      <div className="glass anim-rise space-y-3 rounded-3xl p-4">
        <Label>Love notes</Label>
        <NoteList notes={notesFor('us')} partner={P} onDelete={unnote} fresh={fresh} />
        {!notesFor('us').length && <p className="text-sm text-white/45">Nothing yet. Say something sweet.</p>}
        <NoteBox onSend={(t) => note('us', t)} />
      </div>

      <button onClick={unpair} onBlur={() => setRm(false)} className={`w-full rounded-full py-3 text-sm font-medium ${rm ? 'bg-rose-500/30 text-rose-100' : 'text-white/35'}`}>{rm ? 'Tap again: deletes the shared grove, gifts and notes' : 'Unpair'}</button>

      <GiftSheet open={giftOpen} onClose={() => setGiftOpen(false)} partner={P} nextAt={d.nextGiftAt} onSent={reload} />
      <OpenedGift gift={opened} from={P} onClose={() => setOpened(null)} />
      <FriendGrove who={grove ? { uid: d.partner.uid, name: P } : null} onClose={() => setGrove(false)} />
    </div>
  );
}

// Keep my notes that are still on their way when a fresh copy arrives from the server (dropped once the saved one is in it).
const keepPending = (r, prev) => {
  if (r?.status !== 'paired' || !prev?.notes) return r;
  const pending = prev.notes.filter((p) => p.pending && !r.notes.some((n) => n.mine && n.tree === p.tree && n.body === p.body && +new Date(n.at) >= +new Date(p.at) - 60e3));
  return pending.length ? { ...r, notes: [...r.notes, ...pending] } : r;
};
const newest = (list) => list.reduce((m, x) => Math.max(m, Number(x.id) || 0), 0);

export default function Couple() {
  const [d, setRaw] = useState(() => recall('couple')), [err, setErr] = useState(''), [fresh, setFresh] = useState(() => new Set());
  const setD = useCallback((x) => setRaw((p) => remember('couple', typeof x === 'function' ? x(p) : x)), []);
  // full: also upload my own new sessions first (on open). Live refreshes skip that and just read.
  const load = useCallback((full = true) => (full ? Promise.all([syncSessions(), pushIfChanged()].map((p) => Promise.resolve(p).catch(() => {}))) : Promise.resolve())
    .then(() => api(`couple?op=get&tz=${new Date().getTimezoneOffset()}`))
    .then((r) => { setD((p) => keepPending(r, p)); setErr(''); })
    .catch((x) => !recall('couple') && setErr(x.message)), [setD]);

  // Live: poll the tiny pulse every few seconds while this screen is open; re-read the grove only when it changed.
  const pulse = usePulse(), lastV = useRef(pulse.v);
  useEffect(() => { load(); return watchPulse(); }, [load]);
  useEffect(() => {
    if (!pulse.v || pulse.v === lastV.current) return;
    const first = lastV.current == null;
    lastV.current = pulse.v;
    if (!first) load(false);
  }, [pulse.v, load]);

  // What's new from my partner since the last look: unread on open, or arriving while open. Light it up, then mark seen.
  const known = useRef(null);
  useEffect(() => {
    if (d?.status !== 'paired') { known.current = null; return; }
    const theirs = d.notes.filter((n) => !n.mine && !n.pending), inbox = d.gifts.filter((g) => !g.mine);
    const seen = lastSeen(), live = known.current != null;
    const notes = theirs.filter((n) => (live ? !known.current.has(n.id) : Number(n.id) > seen.note)), gifts = inbox.filter((g) => !g.opened && (live ? !known.current.has(`g${g.id}`) : Number(g.id) > seen.gift));
    known.current = new Set([...theirs.map((n) => n.id), ...inbox.map((g) => `g${g.id}`)]);
    if (live && notes.length) toast(`💌 ${d.partner.name}: ${notes.at(-1).body}`);
    if (live && gifts.length) toast(`🎁 ${d.partner.name} sent you a gift`);
    if (notes.length) {
      if (live) haptic([15, 60, 15]);
      setFresh((f) => new Set([...f, ...notes.map((n) => n.id)]));
      setTimeout(() => setFresh((f) => { const n = new Set(f); notes.forEach((x) => n.delete(x.id)); return n; }), 6000);
    }
    if (!document.hidden) markSeen(newest(theirs), newest(inbox));
  }, [d]);

  if (err) return <p className="py-10 text-center text-sm text-rose-300">{err}</p>;
  if (!d) return <p className="py-10 text-center text-sm text-white/40">Loading…</p>;
  if (d.status === 'paired') return <Together d={d} reload={load} setD={setD} fresh={fresh} />;
  return <Pairing d={d} reload={load} />;
}
