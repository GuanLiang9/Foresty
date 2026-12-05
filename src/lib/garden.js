// Grove decorating. Pure functions (no browser) so the rules are easy to test.
//
// The decorated garden is one persistent island: your plants (one of each species you own) plus decorations,
// each at a free position. Positions are (u, v) in 0..1 across the diamond, so they never fall off the island
// and stay the same on every screen size.
//
// State (synced, see merge.js):
//   garden:     { [itemId]: { k: 'p' | 'd', ref, u, v, at, gone? } }   'p' = plant (ref = species), 'd' = decoration
//   ownedDecor: [decorId]                                           decorations bought with coins (union)
// Plant item ids are `p:<species>` so each species appears once. Decoration ids are `d:<decor>:<random>`.
// A removed item stays as `gone: true` so the removal is not undone by another device (last change wins by `at`).
// Grown plants that were never placed or removed get a default spot, so an existing grove looks full on day one.

export const DECOR = [
  { id: 'stones', name: 'Stepping stones', price: 0, max: 12, flat: true, blurb: 'A few flat stones to wander across.' },
  { id: 'path', name: 'Garden path', price: 0, max: 30, flat: true, blurb: 'Lay them end to end for a little trail.' },
  { id: 'fence', name: 'Picket fence', price: 120, max: 20, blurb: 'Keeps nothing out. Looks lovely.' },
  { id: 'bench', name: 'Bench', price: 160, max: 4, blurb: 'Somewhere to sit after a long session.' },
  { id: 'lantern', name: 'Paper lantern', price: 220, max: 8, glow: true, blurb: 'Glows softly once night falls.' },
  { id: 'pond', name: 'Lily pond', price: 450, max: 3, flat: true, blurb: 'Still water and two pink lilies.' },
  { id: 'flowerbed', name: 'Flower bed', price: 0, max: 8, earn: { grown: 10 }, blurb: 'Grow 10 plants to earn it.' },
  { id: 'arch', name: 'Rose arch', price: 0, max: 2, earn: { stage: 1 }, blurb: 'Evolve any plant to Flourishing.' },
  { id: 'fairyring', name: 'Fairy ring', price: 0, max: 3, flat: true, glow: true, earn: { streak: 7 }, blurb: 'Keep a 7-day focus streak.' },
];
export const DC = Object.fromEntries(DECOR.map((d) => [d.id, d]));

export const MAX_ITEMS = 300; // live items
export const MAX_GONE = 300; // remembered removals
export const DEFAULT_PLANTS = 16;
const E = 0.04; // keep items a little inside the edge
export const clampUV = (x, m = E) => Math.max(m, Math.min(1 - m, Number.isFinite(+x) ? +x : 0.5));

// Half the width of what an item covers on the ground, in island units (the island's half-width is 190).
// An item is kept so that this whole footprint stays on the grass: the margin is foot / 380 on both axes.
const FOOT = { pond: 56, fairyring: 32, arch: 26, fence: 25, flowerbed: 25, path: 24, stones: 22, bench: 22, lantern: 8 };
export const marginOf = (k, ref) => Math.max(E, k === 'd' ? (FOOT[ref] || 20) / 380 : 0.05);
export const clampItem = (k, ref, u, v) => { const m = marginOf(k, ref); return { u: clampUV(u, m), v: clampUV(v, m) }; };

const obj = (x) => (x && typeof x === 'object' && !Array.isArray(x) ? x : {});
const arr = (x) => (Array.isArray(x) ? x : []);

// metrics: { grown: number of grown sessions, stage: highest evolution stage, streak: best streak in days }
export function earned(d, m = {}) {
  const e = d.earn;
  if (!e) return false;
  return (e.grown != null && (m.grown || 0) >= e.grown) || (e.stage != null && (m.stage || 0) >= e.stage) || (e.streak != null && (m.streak || 0) >= e.streak);
}
export const hasDecor = (id, ownedDecor, m) => { const d = DC[id]; return !!d && ((!d.earn && d.price === 0) || arr(ownedDecor).includes(id) || earned(d, m)); };

export function validItem(it, SP) {
  if (!it || typeof it !== 'object' || !Number.isFinite(it.at)) return false;
  if (it.gone) return true;
  if (!Number.isFinite(it.u) || !Number.isFinite(it.v)) return false;
  return it.k === 'p' ? !!SP[it.ref] : it.k === 'd' && !!DC[it.ref];
}

// Same id on both sides: the later change wins; on a tie a removal wins (so "remove" is never undone).
export function mergeGarden(a, b, SP) {
  const out = {};
  for (const side of [obj(a), obj(b)]) {
    for (const [id, it] of Object.entries(side)) {
      if (!validItem(it, SP)) continue;
      const cur = out[id];
      if (!cur || it.at > cur.at || (it.at === cur.at && it.gone && !cur.gone)) out[id] = it;
    }
  }
  return trim(out);
}

function trim(g) {
  const live = Object.entries(g).filter(([, x]) => !x.gone).sort((p, q) => q[1].at - p[1].at).slice(0, MAX_ITEMS);
  const gone = Object.entries(g).filter(([, x]) => x.gone).sort((p, q) => q[1].at - p[1].at).slice(0, MAX_GONE);
  return Object.fromEntries([...live, ...gone].sort((p, q) => (p[0] < q[0] ? -1 : 1)).map(([k, x]) => [k, x.gone ? { gone: true, at: x.at } : { k: x.k, ref: x.ref, ...clampItem(x.k, x.ref, x.u, x.v), at: x.at }]));
}

// Spots for default plants: a gentle spiral out from the middle of the island, front plants last.
export const SLOTS = (() => {
  const out = [];
  for (let i = 0; out.length < 40; i++) {
    const r = 0.11 + 0.04 * Math.sqrt(i) * 2.2, t = i * 2.39996;
    const u = 0.5 + r * Math.cos(t), v = 0.5 + r * Math.sin(t);
    if (u > 0.1 && u < 0.9 && v > 0.1 && v < 0.9) out.push({ u: +u.toFixed(3), v: +v.toFixed(3) });
    if (i > 400) break;
  }
  return out;
})();

// Everything to draw: saved items plus default spots for grown plants that were never placed or removed.
// growth: { species: points } (evolution.js). owned: species the player owns.
export function layout(garden, growth, owned) {
  const g = obj(garden), items = [];
  for (const [id, x] of Object.entries(g)) if (!x.gone && (x.k !== 'p' || arr(owned).includes(x.ref))) items.push({ id, ...x, ...clampItem(x.k, x.ref, x.u, x.v) });
  const fresh = Object.keys(obj(growth)).filter((sp) => arr(owned).includes(sp) && !g[`p:${sp}`]).sort((p, q) => growth[q] - growth[p] || (p < q ? -1 : 1)).slice(0, DEFAULT_PLANTS);
  const free = SLOTS.filter((s) => !items.some((x) => Math.hypot(x.u - s.u, x.v - s.v) < 0.09));
  fresh.forEach((sp, i) => { const s = free[i] || SLOTS[i % SLOTS.length]; items.push({ id: `p:${sp}`, k: 'p', ref: sp, u: s.u, v: s.v, at: 0, auto: true }); });
  return items;
}

// A free spot near the middle for something new.
export function freeSpot(items, seed = 0) {
  for (const s of SLOTS) if (!items.some((x) => Math.hypot(x.u - s.u, x.v - s.v) < 0.08)) return s;
  const r = ((seed * 9301 + 49297) % 233280) / 233280;
  return { u: clampUV(0.3 + r * 0.4), v: clampUV(0.7 - r * 0.4) };
}

export const countOf = (items, ref) => items.filter((x) => x.k === 'd' && x.ref === ref).length;
export const newDecorId = (ref, rand = Math.random) => `d:${ref}:${Date.now().toString(36)}${Math.floor(rand() * 1e6).toString(36)}`;

// Diamond <-> picture coordinates in the 400×380 island viewBox (same diamond as the period islands).
export const GEO = { VW: 400, VH: 380, CX: 200, TOP: 120, A: 190, B: 95 };
export const toXY = (u, v) => ({ x: GEO.CX + (u - v) * GEO.A, y: GEO.TOP + (u + v) * GEO.B });
export function toUV(x, y) {
  const dx = (x - GEO.CX) / GEO.A, dy = (y - GEO.TOP) / GEO.B;
  return { u: clampUV((dy + dx) / 2), v: clampUV((dy - dx) / 2) };
}
