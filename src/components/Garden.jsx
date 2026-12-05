import { useEffect, useMemo, useRef, useState } from 'react';
import { Pencil, Check, Trash2, Lock, Plus, Undo2, Copy, RotateCcw, X } from 'lucide-react';
import Plant from './Plant';
import Decor, { DecorIcon, decorBox } from './Decor';
import { Coin } from './ui';
import { SP } from '../data';
import { DECOR, DC, GEO, toXY, toUV, clampItem, layout, freeSpot, countOf, hasDecor, pinned, settle, tidy, newDecorId } from '../lib/garden';
import { editGarden, buyDecor, haptic } from '../store';

const TIPS = 'evergrove:gardenTips';
const seenTips = () => { try { return !!localStorage.getItem(TIPS); } catch { return true; } };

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
  const [undo, setUndo] = useState([]), [snack, setSnack] = useState(null), [ask, setAsk] = useState(false), [tips, setTips] = useState(false);
  const box = useRef(), drag0 = useRef(null);
  const items = useMemo(() => layout(s.garden, growth, s.owned), [s.garden, growth, s.owned]);
  const shown = items.map((it) => (drag && drag.id === it.id ? { ...it, u: drag.u, v: drag.v } : it));
  const flat = (it) => it.k === 'd' && DC[it.ref].flat;
  // Depth goes in z-index while the DOM order stays fixed: moving a node in the DOM mid-drag would drop the pointer capture.
  const depth = new Map([...shown].sort((p, q) => (flat(q) - flat(p)) || (p.u + p.v - q.u - q.v)).map((x, i) => [x.id, i]));
  const order = [...shown].sort((p, q) => (p.id < q.id ? -1 : 1));
  const picked = items.find((x) => x.id === sel);
  const nameOf = (it) => (it.k === 'p' ? SP[it.ref]?.name : DC[it.ref]?.name) || 'Item';
  useEffect(() => { if (!snack) return; const t = setTimeout(() => setSnack(null), 5000); return () => clearTimeout(t); }, [snack]);

  // Every edit goes through here: default plants are pinned where they stand first (so nothing else can shift),
  // and what the touched items looked like before is kept for Undo.
  const act = (label, changes) => {
    const prev = {};
    for (const id of Object.keys(changes)) { const it = items.find((x) => x.id === id); prev[id] = it ? { k: it.k, ref: it.ref, u: it.u, v: it.v } : { gone: true }; }
    const pins = pinned(items);
    for (const id of Object.keys(changes)) delete pins[id];
    editGarden({ ...pins, ...changes });
    setUndo((u) => [...u.slice(-29), { label, prev }]);
  };
  const back = () => {
    const last = undo[undo.length - 1];
    if (!last) return;
    editGarden(last.prev);
    setUndo((u) => u.slice(0, -1)); setSnack(null); setSel(null); haptic(8);
  };
  const start = () => {
    const pins = pinned(items);
    if (Object.keys(pins).length) editGarden(pins); // from now on every plant has a saved spot
    setEdit(true); setSel(null); setTips(!seenTips());
  };
  const finish = () => { setEdit(false); setSel(null); setUndo([]); setSnack(null); setAsk(false); };
  const hideTips = () => { setTips(false); try { localStorage.setItem(TIPS, '1'); } catch {} };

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
    if (d.moved && d.uv) {
      const { k, ref, id } = d.it, at = settle(items, id, k, ref, d.uv.u, d.uv.v);
      act(`Move ${nameOf(d.it)}`, { [id]: { k, ref, ...at } }); haptic(8); setSel(id); hideTips();
    } else setSel(sel === d.it.id ? null : d.it.id);
    setDrag(null);
  };

  const add = (k, ref) => {
    const id = k === 'p' ? `p:${ref}` : newDecorId(ref);
    const near = (ref === 'path' && nextPath(items)) || freeSpot(items, items.length), at = settle(items, id, k, ref, near.u, near.v);
    act(`Add ${k === 'p' ? SP[ref].name : DC[ref].name}`, { [id]: { k, ref, ...at } });
    setSel(id); haptic(10);
  };
  const remove = (it) => {
    act(`Remove ${nameOf(it)}`, { [it.id]: { gone: true } });
    setSel(null); setSnack(`${nameOf(it)} removed`); haptic(12);
  };
  const copy = (it) => {
    const id = newDecorId(it.ref), at = settle(items, id, it.k, it.ref, it.u + 0.07, it.v + 0.07);
    act(`Copy ${nameOf(it)}`, { [id]: { k: 'd', ref: it.ref, ...at } });
    setSel(id); haptic(10);
  };
  const reset = () => { act('Reset layout', tidy(items, s.owned)); setAsk(false); setSel(null); haptic(15); };
  const canCopy = picked && picked.k === 'd' && countOf(items, picked.ref) < DC[picked.ref].max;
  const unplaced = s.owned.filter((id) => SP[id] && !items.some((x) => x.id === `p:${id}`));

  return (
    <div className={edit ? 'garden-edit' : ''}>
      <div className="relative mt-1 flex items-center justify-between">
        {edit ? (
          <div className="flex items-center gap-2">
            <button onClick={back} disabled={!undo.length} aria-label="Undo" className="press flex h-9 items-center gap-1.5 rounded-full bg-white/10 px-3 text-xs font-medium text-white/85 disabled:opacity-35"><Undo2 size={14} />Undo</button>
            <button onClick={() => setAsk(true)} disabled={!items.some((x) => x.k === 'p')} className="press flex h-9 items-center gap-1.5 rounded-full bg-white/10 px-3 text-xs font-medium text-white/70 disabled:opacity-35"><RotateCcw size={13} />Reset</button>
          </div>
        ) : chip || <span />}
        <button onClick={edit ? finish : start} className={`press flex h-9 items-center gap-1.5 rounded-full px-3.5 text-xs font-semibold ${edit ? 'bg-emerald-300 text-emerald-950' : 'bg-white/10 text-white/80'}`}>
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
              style={{ left: `${(b.left / VW) * 100}%`, top: `${(b.top / VH) * 100}%`, width: `${(b.w / VW) * 100}%`, height: `${(b.h / VH) * 100}%`, zIndex: lifting ? 150 : on ? 140 : flat(it) ? 1 : 10 + idx, // the selected item comes to the top so it can be dragged even under a tree
                filter: on || lifting ? 'drop-shadow(0 0 6px rgba(167,243,208,.95))' : undefined, transform: lifting ? 'translateY(-4%) scale(1.06)' : undefined }}>
              {isP
                ? <Plant species={it.ref} stage={stages[it.ref] || 0} lite sway={!edit} className="h-full w-full" />
                : <Decor id={it.ref} night={night} className="h-full w-full overflow-visible" />}
              {/* touch target: the trunk and crown of a plant, the whole picture of a decoration */}
              {/* a little bigger than the picture so small things are easy to grab with a thumb */}
              <span onPointerDown={down(it)} className={`garden-item absolute touch-none ${edit ? 'pointer-events-auto' : ''} ${isP ? 'inset-x-[12%] -bottom-[4%] top-[18%]' : 'min-h-[30px] min-w-[30px] -inset-1.5'}`} />
              {on && <span className="absolute left-1/2 top-full -ml-1 mt-0.5 block h-2 w-2 rounded-full bg-emerald-300" />}
            </div>
          );
        })}
        {fx?.front}
        {edit && items.length === 0 && <p className="absolute inset-x-0 top-[44%] text-center text-xs text-white/50">Add a plant or a decoration below</p>}
        {edit && snack && (
          <div role="status" className="glass anim-rise absolute inset-x-6 bottom-2 z-[200] flex h-11 items-center justify-between rounded-full pl-4 pr-1.5 text-xs">
            <span className="truncate text-white/80">{snack}</span>
            <button onClick={back} className="press h-8 rounded-full bg-emerald-300 px-3.5 font-semibold text-emerald-950">Undo</button>
          </div>
        )}
        {edit && ask && (
          <div role="dialog" aria-label="Reset layout" className="anim-rise absolute inset-x-4 top-[28%] z-[210] rounded-3xl border border-white/10 bg-[#0c1d18]/95 p-4 text-center shadow-2xl backdrop-blur">
            <p className="text-sm font-semibold">Reset your layout?</p>
            <p className="mt-1 text-xs text-white/55">Plants go back to tidy spots in the middle. Decorations stay where they are. You can undo this.</p>
            <div className="mt-3 grid grid-cols-2 gap-2">
              <button onClick={() => setAsk(false)} className="press h-10 rounded-full bg-white/10 text-sm">Cancel</button>
              <button onClick={reset} className="press h-10 rounded-full bg-emerald-300 text-sm font-semibold text-emerald-950">Reset</button>
            </div>
          </div>
        )}
      </div>

      {edit ? (
        <div className="anim-rise -mt-1">
          {tips && (
            <div className="mb-2 rounded-2xl border border-emerald-300/20 bg-emerald-300/[.07] p-3 text-xs text-white/75">
              <div className="flex items-start justify-between gap-2">
                <ul className="space-y-1">
                  <li><b className="text-white">Drag</b> anything to move it. Only that one moves.</li>
                  <li><b className="text-white">Tap</b> it to select, then remove or copy it.</li>
                  <li>Dropped on top of something? It steps aside. <b className="text-white">Undo</b> takes back any change.</li>
                </ul>
                <button onClick={hideTips} aria-label="Hide tips" className="press -m-1 grid h-8 w-8 shrink-0 place-items-center rounded-full text-white/50"><X size={15} /></button>
              </div>
              <button onClick={hideTips} className="press mt-2 h-8 w-full rounded-full bg-white/10 font-medium">Got it</button>
            </div>
          )}
          <div className="flex min-h-12 items-center justify-between gap-2 rounded-2xl bg-white/5 py-1.5 pl-3 pr-1.5 text-xs">
            {picked ? (
              <>
                <span className="min-w-0 truncate text-white/75"><b className="font-semibold text-white">{nameOf(picked)}</b> · drag to move</span>
                <div className="flex shrink-0 gap-1.5">
                  {picked.k === 'd' && <button onClick={() => copy(picked)} disabled={!canCopy} className="press flex h-9 items-center gap-1 rounded-full bg-white/10 px-3 font-medium disabled:opacity-35"><Copy size={13} />Copy</button>}
                  <button onClick={() => remove(picked)} className="press flex h-9 items-center gap-1 rounded-full bg-rose-500/25 px-3 font-medium text-rose-200"><Trash2 size={13} />Remove</button>
                  <button onClick={() => setSel(null)} aria-label="Deselect" className="press grid h-9 w-9 place-items-center rounded-full bg-white/10 text-white/60"><X size={14} /></button>
                </div>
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

