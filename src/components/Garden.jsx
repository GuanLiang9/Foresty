import { useMemo, useRef, useState } from 'react';
import { Pencil, Check, Trash2, Lock, Plus } from 'lucide-react';
import Plant from './Plant';
import Decor, { DecorIcon, decorBox } from './Decor';
import { Coin } from './ui';
import { SP } from '../data';
import { DECOR, DC, GEO, toXY, toUV, clampItem, layout, freeSpot, countOf, hasDecor } from '../lib/garden';
import { placeItem, moveItem, removeItem, buyDecor, haptic } from '../store';

const { VW, VH, TOP, A, B } = GEO;
const N = 8; // ground tiles per side, drawn like the period islands
const PLANT_W = 60;

function plantBox(x, y, stage) {
  const w = PLANT_W * (1 + 0.06 * (stage || 0)), h = w * 1.2;
  return { left: x - w / 2, top: y - h * (222 / 240), w, h };
}

// A new path tile goes right after the last one, so a trail is a few taps.
function nextPath(items) {
  const last = items.filter((x) => x.ref === 'path').sort((p, q) => q.at - p.at)[0];
  if (!last) return null;
  for (const [du, dv] of [[0.125, 0], [0, 0.125], [-0.125, 0], [0, -0.125]]) {
    const u = last.u + du, v = last.v + dv;
    if (u > 0.05 && u < 0.95 && v > 0.05 && v < 0.95 && !items.some((x) => x.ref === 'path' && Math.hypot(x.u - u, x.v - v) < 0.05)) return { u, v };
  }
  return null;
}

// The decorated grove: plants and decorations at free positions. In Edit mode they can be dragged, added and removed.
export default function Garden({ s, growth, stages, metrics, night, fx, chip }) {
  const [edit, setEdit] = useState(false), [sel, setSel] = useState(null), [tray, setTray] = useState('decor'), [drag, setDrag] = useState(null);
  const box = useRef(), drag0 = useRef(null);
  const items = useMemo(() => layout(s.garden, growth, s.owned), [s.garden, growth, s.owned]);
  const shown = items.map((it) => (drag && drag.id === it.id ? { ...it, u: drag.u, v: drag.v } : it));
  const flat = (it) => it.k === 'd' && DC[it.ref].flat;
  // Depth goes in z-index while the DOM order stays fixed: moving a node in the DOM mid-drag would drop the pointer capture.
  const depth = new Map([...shown].sort((p, q) => (flat(q) - flat(p)) || (p.u + p.v - q.u - q.v)).map((x, i) => [x.id, i]));
  const order = [...shown].sort((p, q) => (p.id < q.id ? -1 : 1));
  const picked = items.find((x) => x.id === sel);

  const toPoint = (e) => { const r = box.current.getBoundingClientRect(); return { x: ((e.clientX - r.left) / r.width) * VW, y: ((e.clientY - r.top) / r.height) * VH }; };
  const down = (it) => (e) => {
    if (!edit) return;
    e.preventDefault();
    const el = e.currentTarget, pid = e.pointerId;
    try { el.setPointerCapture(pid); } catch {}
    const p = toPoint(e), g = toXY(it.u, it.v);
    drag0.current = { el, pid, it, dx: g.x - p.x, dy: g.y - p.y, sx: e.clientX, sy: e.clientY, moved: false };
  };
  const move = (e) => {
    const d = drag0.current;
    if (!d) return;
    if (!d.moved && Math.hypot(e.clientX - d.sx, e.clientY - d.sy) < 6) return;
    d.moved = true;
    const p = toPoint(e);
    d.uv = clampItem(d.it.k, d.it.ref, ...Object.values(toUV(p.x + d.dx, p.y + d.dy)));
    setDrag({ id: d.it.id, ...d.uv });
  };
  const up = () => {
    const d = drag0.current;
    drag0.current = null;
    if (!d) return;
    try { d.el.releasePointerCapture(d.pid); } catch {}
    if (d.moved && d.uv) { moveItem(d.it.id, d.it.k, d.it.ref, d.uv.u, d.uv.v); haptic(8); setSel(d.it.id); }
    else setSel(sel === d.it.id ? null : d.it.id);
    setDrag(null);
  };

  const add = (k, ref) => {
    const at = (ref === 'path' && nextPath(items)) || freeSpot(items, items.length), id = placeItem(k, ref, at.u, at.v, metrics);
    if (id) { setSel(id); haptic(10); }
  };
  const unplaced = s.owned.filter((id) => SP[id] && !items.some((x) => x.id === `p:${id}`));

  return (
    <div className={edit ? 'garden-edit' : ''}>
      <div className="relative mt-1 flex items-center justify-between">
        {chip || <span />}
        <button onClick={() => { setEdit(!edit); setSel(null); }} className={`press flex h-9 items-center gap-1.5 rounded-full px-3.5 text-xs font-semibold ${edit ? 'bg-emerald-300 text-emerald-950' : 'bg-white/10 text-white/80'}`}>
          {edit ? <><Check size={14} />Done</> : <><Pencil size={13} />Decorate</>}
        </button>
      </div>

      <div ref={box} className="relative isolate mx-auto -mt-2 w-full max-w-sm" style={{ aspectRatio: `${VW}/${VH}` }} onPointerMove={move} onPointerUp={up} onPointerCancel={up} onClick={(e) => edit && e.target === e.currentTarget && setSel(null)}>
        {fx?.back}
        <svg viewBox={`0 0 ${VW} ${VH}`} className="pointer-events-none absolute inset-0 h-full w-full">
          <defs>
            <linearGradient id="gdirtL" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#4a3527" /><stop offset="1" stopColor="#120c09" /></linearGradient>
            <linearGradient id="gdirtR" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#33241b" /><stop offset="1" stopColor="#0c0806" /></linearGradient>
            <radialGradient id="ghalo"><stop offset="0" stopColor="#34d399" stopOpacity=".3" /><stop offset="1" stopColor="#34d399" stopOpacity="0" /></radialGradient>
          </defs>
          <ellipse cx="200" cy={TOP + B + 30} rx="230" ry="130" fill="url(#ghalo)" />
          <path d={`M10 ${TOP + B}L200 ${TOP + 2 * B}V${TOP + 2 * B + 44}L10 ${TOP + B + 30}Z`} fill="url(#gdirtL)" />
          <path d={`M390 ${TOP + B}L200 ${TOP + 2 * B}V${TOP + 2 * B + 44}L390 ${TOP + B + 30}Z`} fill="url(#gdirtR)" />
          {[...Array(N * N).keys()].map((k) => {
            const i = k % N, j = Math.floor(k / N), a = A / N, b = B / N, x = 200 + (i - j) * a, y = TOP + (i + j + 1) * b;
            return <path key={k} d={`M${x} ${y - b}L${x + a} ${y}L${x} ${y + b}L${x - a} ${y}Z`} fill={(i + j) % 2 ? '#127a55' : '#0f6e4c'} stroke={edit ? '#2fbf8a' : '#17946a'} strokeWidth=".6" />;
          })}
        </svg>

        {order.map((it) => {
          const idx = depth.get(it.id);
          const { x, y } = toXY(it.u, it.v), isP = it.k === 'p';
          const b = isP ? plantBox(x, y, stages[it.ref]) : decorBox(it.ref, x, y);
          const on = edit && sel === it.id, lifting = drag?.id === it.id;
          return (
            <div key={it.id} data-item={it.id}
              className={`absolute pointer-events-none ${lifting ? '' : 'transition-[left,top] duration-150'}`}
              style={{ left: `${(b.left / VW) * 100}%`, top: `${(b.top / VH) * 100}%`, width: `${(b.w / VW) * 100}%`, height: `${(b.h / VH) * 100}%`, zIndex: lifting ? 150 : flat(it) ? 1 : 10 + idx,
                filter: on || lifting ? 'drop-shadow(0 0 6px rgba(167,243,208,.95))' : undefined, transform: lifting ? 'translateY(-4%) scale(1.06)' : undefined }}>
              {isP
                ? <Plant species={it.ref} stage={stages[it.ref] || 0} lite sway={!edit} className="h-full w-full" />
                : <Decor id={it.ref} night={night} className="h-full w-full overflow-visible" />}
              {/* touch target: the trunk and crown of a plant, the whole picture of a decoration */}
              <span onPointerDown={down(it)} className={`garden-item absolute ${edit ? 'pointer-events-auto' : ''} ${isP ? 'inset-x-[22%] bottom-0 top-[28%]' : 'inset-0'}`} />
              {on && <span className="absolute left-1/2 top-full -ml-1 mt-0.5 block h-2 w-2 rounded-full bg-emerald-300" />}
            </div>
          );
        })}
        {fx?.front}
        {edit && items.length === 0 && <p className="absolute inset-x-0 top-[44%] text-center text-xs text-white/50">Add a plant or a decoration below</p>}
      </div>

      {edit ? (
        <div className="anim-rise -mt-1">
          <div className="flex h-10 items-center justify-between gap-2 rounded-2xl bg-white/5 px-3 text-xs">
            {picked ? (
              <>
                <span className="truncate text-white/70">{picked.k === 'p' ? SP[picked.ref].name : DC[picked.ref].name} · drag to move</span>
                <button onClick={() => { removeItem(picked.id); setSel(null); haptic(12); }} className="press flex h-7 items-center gap-1 rounded-full bg-rose-500/25 px-2.5 font-medium text-rose-200"><Trash2 size={13} />Remove</button>
              </>
            ) : <span className="text-white/45">Tap something to select it, or drag it anywhere on the island.</span>}
          </div>

          <div className="glass relative mt-3 grid grid-cols-2 rounded-full p-1 text-sm font-medium">
            {[['decor', 'Decorations'], ['plants', `Your plants${unplaced.length ? ` (${unplaced.length})` : ''}`]].map(([k, l]) => (
              <button key={k} onClick={() => setTray(k)} className={`rounded-full py-1.5 transition-colors ${tray === k ? 'bg-white/[.12] text-white' : 'text-white/45'}`}>{l}</button>
            ))}
          </div>

          {tray === 'decor' ? (
            <div className="mt-3 grid grid-cols-3 gap-2">
              {DECOR.map((d) => {
                const own = hasDecor(d.id, s.ownedDecor, metrics), n = countOf(items, d.id), full = n >= d.max;
                return (
                  <button key={d.id} data-decor={d.id} disabled={own ? full : !!d.earn || s.coins < d.price}
                    onClick={() => (own ? add('d', d.id) : buyDecor(d.id) && (haptic(15), add('d', d.id)))}
                    className={`press relative flex flex-col items-center rounded-2xl border px-1.5 pb-2 pt-2 text-center disabled:opacity-60 ${own ? 'border-white/10 bg-white/[.04]' : 'border-white/5 bg-black/20'}`}>
                    <DecorIcon id={d.id} night={night} className={`h-12 w-14 ${own ? '' : 'opacity-40'}`} />
                    {!own && <Lock size={11} className="absolute right-2 top-2 text-white/30" />}
                    <span className="mt-1 w-full truncate text-[11px] font-medium">{d.name}</span>
                    <span className="text-[10px] text-white/45">
                      {own ? (full ? 'all placed' : <span className="inline-flex items-center gap-0.5"><Plus size={10} />{n ? `${n} placed` : 'place'}</span>)
                        : d.earn ? d.blurb.replace(' to earn it', '') : <span className="inline-flex items-center gap-0.5 text-amber-200"><Coin size={9} />{d.price}</span>}
                    </span>
                  </button>
                );
              })}
            </div>
          ) : unplaced.length ? (
            <div className="mt-3 grid grid-cols-4 gap-2">
              {unplaced.map((id) => (
                <button key={id} data-plant={id} onClick={() => add('p', id)} className="press flex flex-col items-center rounded-2xl border border-white/10 bg-white/[.04] px-1 pb-2 pt-1.5">
                  <Plant species={id} stage={stages[id] || 0} sway={false} lite className="h-14 w-11" />
                  <span className="mt-0.5 w-full truncate text-center text-[10px] text-white/60">{SP[id].name}</span>
                </button>
              ))}
            </div>
          ) : <p className="mt-4 text-center text-xs text-white/45">Every plant you own is already in your grove.</p>}
          <p className="mt-3 text-center text-[11px] text-white/30">Your coins: <span className="tnum">{s.coins}</span> · changes save and sync on their own</p>
        </div>
      ) : (
        <p className="-mt-1 text-center text-xs text-white/35">{items.length ? 'Your grove, just how you like it' : 'Grow a plant, then tap Decorate to arrange your grove'}</p>
      )}
    </div>
  );
}

