// Live updates for the shared couple grove ("Us").
//
// Vercel functions can't hold a WebSocket open, and Server-Sent Events would keep a function (and the database)
// busy for every open phone, so this uses short polling of a tiny endpoint (GET /api/couple?op=pulse, one indexed
// query, ~150 bytes). It is the most reliable option on an installed iOS PWA, which freezes timers and drops
// long connections whenever it goes to the background.
//
//   - Us tab open and on screen: every 4 s, so a note, cheer or gift shows up within a few seconds.
//   - Anywhere else in the app: every 30 s, for the unread dot and a toast.
//   - App in the background: nothing at all. Coming back to the front checks straight away.
//   - Errors back off (8 s, 16 s, ... up to 2 min). Not paired and not looking at Us: no polling.
//
// The pulse returns a version string; screens re-fetch the full grove only when it changes.
import { useSyncExternalStore } from 'react';
import { api } from './api';
import { getAccount } from './auth';
import { toast } from '../components/ui';

export const FAST = 4000, SLOW = 30000, MAX_BACKOFF = 120000;
const EMPTY = { v: null, status: null, note: 0, gift: 0, unread: false };
let state = EMPTY, running = false, watching = 0, timer = null, inflight = null, fails = 0;
const subs = new Set();
const emit = () => subs.forEach((f) => f());
const uid = () => getAccount().user?.id || 'anon';
const seenKey = () => `evergrove:coupleSeen:${uid()}`;

function readSeen() { try { return JSON.parse(localStorage.getItem(seenKey())) || null; } catch { return null; } }
function writeSeen(x) { try { localStorage.setItem(seenKey(), JSON.stringify(x)); } catch {} }
export const lastSeen = () => readSeen() || { note: 0, gift: 0 };
const unreadOf = (s, seen) => s.status === 'paired' && (s.note > seen.note || s.gift > seen.gift);

// The Us screen calls this with the newest partner note / gift it has shown, which clears the dot.
export function markSeen(note = state.note, gift = state.gift) {
  const old = lastSeen(), seen = { note: Math.max(old.note, Number(note) || 0), gift: Math.max(old.gift, Number(gift) || 0) };
  writeSeen(seen);
  if (state.unread !== unreadOf(state, seen)) { state = { ...state, unread: unreadOf(state, seen) }; emit(); }
}

function apply(r) {
  const prev = state;
  const next = { v: r.v, status: r.status, note: Number(r.note) || 0, gift: Number(r.gift) || 0, from: r.from, text: r.text };
  let seen = readSeen();
  if (!seen) { seen = { note: next.note, gift: next.gift }; writeSeen(seen); } // first run on this device: old history isn't "new"
  next.unread = unreadOf(next, seen);
  // Not looking at Us: say so with a toast. (On the Us screen the new note itself lights up instead.)
  if (!watching && prev.v && next.status === 'paired') {
    if (next.note > prev.note && next.note > seen.note) toast(`💌 ${next.from || 'Your partner'}: ${next.text}`);
    else if (next.gift > prev.gift && next.gift > seen.gift) toast(`🎁 ${next.from || 'Your partner'} sent you a gift`);
  }
  if (next.v !== prev.v || next.unread !== prev.unread || next.status !== prev.status) { state = next; emit(); }
}

function schedule() {
  clearTimeout(timer);
  if (!running || document.hidden) return;
  if (!watching && state.status === 'none') return; // nobody to hear from
  const base = watching ? FAST : SLOW;
  timer = setTimeout(check, Math.min(MAX_BACKOFF, base * 2 ** fails));
}

// Ask the server now (deduplicated: concurrent callers share one request).
export function check() {
  if (!running) return Promise.resolve(state);
  inflight ??= api('couple?op=pulse')
    .then((r) => { fails = 0; apply(r); })
    .catch((x) => { fails = Math.min(fails + 1, 5); if (x.status === 401) state = EMPTY; })
    .finally(() => { inflight = null; schedule(); });
  return inflight;
}

const wake = () => { if (document.hidden) clearTimeout(timer); else check(); };

export function startPulse() {
  if (running) return;
  running = true; fails = 0;
  document.addEventListener('visibilitychange', wake);
  addEventListener('focus', wake);
  addEventListener('online', wake);
  check();
}

export function stopPulse() {
  running = false; clearTimeout(timer);
  document.removeEventListener('visibilitychange', wake);
  removeEventListener('focus', wake);
  removeEventListener('online', wake);
  state = EMPTY; emit();
}

// The Us screen holds this while it is open: fast polling, no toasts. Returns the release function.
export function watchPulse() {
  watching++;
  if (running) check();
  return () => { watching = Math.max(0, watching - 1); schedule(); };
}

export const getPulse = () => state;
export const usePulse = () => useSyncExternalStore((f) => { subs.add(f); return () => subs.delete(f); }, getPulse);
