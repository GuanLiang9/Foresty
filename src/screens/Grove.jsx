import { useMemo, useState } from 'react';
import { ChevronLeft, ChevronRight, Trash2, Sparkles, HeartHandshake } from 'lucide-react';
import Plant from '../components/Plant';
import { SP } from '../data';
import { dur } from '../lib/util';
import { Island, Bars, buckets, clock } from '../components/Island';
import { useStore, periodRange, deleteSession, bestStreak, setSetting } from '../store';
import { totalBlessings, BOBO, JOBO } from '../lib/blessing';
import { growthBySpecies, evolutionOf, stageFor, STAGES } from '../lib/evolution';
import Garden from '../components/Garden';
import { useWeather, WeatherSky, WeatherFx, WeatherChip } from '../components/Weather';

const KINDS = ['garden', 'day', 'week', 'month', 'year'];
function Donut({ parts, total }) {
  const C = 2 * Math.PI * 40;
  let acc = 0;
  return (
    <svg viewBox="0 0 100 100" className="h-28 w-28 shrink-0 -rotate-90">
      <circle cx="50" cy="50" r="40" fill="none" stroke="rgba(255,255,255,.06)" strokeWidth="11" />
      {parts.map((p) => {
        const len = (p.m / total) * C, off = acc;
        acc += len;
        return <circle key={p.id} cx="50" cy="50" r="40" fill="none" stroke={p.color} strokeWidth="11" strokeDasharray={`${Math.max(0, len - 1.5)} ${C}`} strokeDashoffset={-off} />;
      })}
    </svg>
  );
}

// Evolution stage of the picked plant's species, with progress to the next one.
function Stage({ e }) {
  return (
    <div className="mt-1.5 flex items-center gap-2 text-[11px]">
      <span className="font-semibold text-emerald-200">{e.name}</span>
      {e.next ? (
        <>
          <span className="h-1 flex-1 overflow-hidden rounded-full bg-white/10"><span className="block h-full rounded-full bg-gradient-to-r from-emerald-300 to-cyan-300" style={{ width: `${Math.round(e.into * 100)}%` }} /></span>
          <span className="tnum text-white/40">{STAGES[e.stage + 1].name} at {e.next}</span>
        </>
      ) : <span className="text-white/40">fully evolved</span>}
    </div>
  );
}

export default function Grove({ go }) {
  const s = useStore();
  const [kind, setKind] = useState('day'), [off, setOff] = useState(0), [sel, setSel] = useState(null), [confirm, setConfirm] = useState(false);
  const { a, b, label } = useMemo(() => periodRange(kind === 'garden' ? 'day' : kind, off), [kind, off]);
  const list = useMemo(() => s.sessions.filter((x) => x.end >= a && x.end < b), [s.sessions, a, b]);
  const ok = list.filter((x) => x.ok), minutes = ok.reduce((n, x) => n + x.secs, 0) / 60, dead = list.length - ok.length;
  const tagOf = (id) => s.tags.find((t) => t.id === id) || { id, name: 'Other', color: '#94a3b8' };
  const parts = Object.values(ok.reduce((m, x) => { const t = tagOf(x.tag); (m[t.id] ??= { ...t, m: 0 }).m += x.secs / 60; return m; }, {})).sort((p, q) => q.m - p.m);
  const blessed = useMemo(() => totalBlessings(list), [list]);
  // Evolution is all-time per species, so a plant looks the same in every period you browse.
  const growth = useMemo(() => growthBySpecies(s.sessions), [s.sessions]);
  const stages = useMemo(() => Object.fromEntries(Object.entries(growth).map(([id, p]) => [id, stageFor(p)])), [growth]);
  const picked = list.find((x) => x.id === sel);
  const pick = (x) => { setSel(x.id === sel ? null : x.id); setConfirm(false); };
  const shift = (d) => { setOff((o) => Math.min(0, o + d)); setSel(null); };
  const w = useWeather(), wx = s.settings.weather !== false;
  const fx = wx ? { back: <WeatherSky w={w} />, front: <WeatherFx w={w} /> } : null;
  const metrics = useMemo(() => ({ grown: s.sessions.filter((x) => x.ok).length, stage: Math.max(0, ...Object.values(stages)), streak: bestStreak(s) }), [s.sessions, s.frozen, stages]);
  const chip = <WeatherChip w={w} on={wx} onToggle={() => setSetting('weather', !wx)} />;

  return (
    <div className="no-scrollbar h-full overflow-y-auto px-5 pb-32 pt-[calc(env(safe-area-inset-top)+14px)]">
      <h1 className="anim-rise text-[34px] font-semibold leading-none tracking-tighter">Your grove</h1>

      <div className="glass anim-rise relative mt-5 grid grid-cols-5 rounded-full p-1 text-sm font-medium" style={{ animationDelay: '.05s' }}>
        <span className="absolute inset-y-1 left-1 w-[calc(20%-1.6px)] rounded-full bg-white/[.12] transition-transform duration-500" style={{ transform: `translateX(${KINDS.indexOf(kind) * 100}%)`, transitionTimingFunction: 'cubic-bezier(.3,1.4,.5,1)' }} />
        {KINDS.map((k) => <button key={k} onClick={() => { setKind(k); setOff(0); setSel(null); }} className={`relative z-10 py-1.5 capitalize transition-colors ${k === kind ? 'text-white' : 'text-white/45'}`}>{k}</button>)}
      </div>

      {kind === 'garden' ? (
        <div key="garden" className="anim-fade mt-4">
          <Garden s={s} growth={growth} stages={stages} metrics={metrics} night={wx && w.phase === 'night'} fx={fx} chip={chip} />
        </div>
      ) : <>
      <div className="relative z-10 mt-4 flex items-center justify-between">
        <button aria-label="Previous" onClick={() => shift(-1)} className="press flex h-9 w-9 items-center justify-center rounded-full bg-white/5"><ChevronLeft size={18} /></button>
        <span className="text-sm font-medium text-white/70">{label}</span>
        <button aria-label="Next" onClick={() => shift(1)} disabled={off === 0} className="press flex h-9 w-9 items-center justify-center rounded-full bg-white/5 disabled:opacity-25"><ChevronRight size={18} /></button>
      </div>

      <div key={`${kind}${off}`} className="anim-fade -mt-6">
        <div className="relative isolate">{fx?.back}<Island list={list} seed={a / 1000} sel={sel} onPick={pick} stages={stages} />{fx?.front}</div>
      </div>

      {picked ? (
        <div key={picked.id} className="glass anim-rise -mt-2 flex items-center gap-3 rounded-3xl p-3 pr-4">
          <Plant species={picked.species} dead={!picked.ok} golden={picked.golden} g={picked.ok ? 1 : Math.max(0.6, picked.p ?? 0.6)} stage={picked.ok ? stages[picked.species] : 0} sway={false} lite className="h-16 w-14 shrink-0" />
          <div className="min-w-0 flex-1">
            <div className="flex items-center gap-1.5 font-semibold">{SP[picked.species].name}{picked.golden && <Sparkles size={14} className="text-amber-300" />}{!picked.ok && <span className="text-xs font-medium text-rose-300/80">withered</span>}</div>
            <div className="mt-0.5 text-xs text-white/50">{dur(picked.secs / 60)} · {clock(picked.start)}–{clock(picked.end)} · <span style={{ color: tagOf(picked.tag).color }}>{tagOf(picked.tag).name}</span></div>
            {picked.note && <div className="mt-0.5 truncate text-xs text-white/40">“{picked.note}”</div>}
            {picked.ok && <Stage e={evolutionOf(growth[picked.species])} />}
          </div>
          <button onClick={() => (confirm ? (deleteSession(picked.id), setSel(null)) : setConfirm(true))} className={`press flex h-9 items-center justify-center rounded-full px-3 text-xs ${confirm ? 'bg-rose-500/30 text-rose-200' : 'bg-white/5 text-white/40'}`}>{confirm ? 'Remove?' : <Trash2 size={15} />}</button>
        </div>
      ) : list.length === 0 ? (
        <div className="anim-rise -mt-2 text-center">
          <p className="text-sm text-white/50">Bare soil. Nothing planted {kind === 'day' && off === 0 ? 'yet today' : 'in this period'}.</p>
          {off === 0 && <button onClick={() => go('focus')} className="cta mt-4 h-12 rounded-full px-7 text-sm font-semibold">Plant the first one</button>}
        </div>
      ) : (
        <p className="-mt-2 text-center text-xs text-white/35">{list.length > 81 ? `Showing the latest 81 of ${list.length} · ` : ''}Tap a plant for its story</p>
      )}

      {blessed > 0 && (
        <div className="glass soulmate-tile anim-rise mt-5 flex items-center gap-3 rounded-3xl p-3 pr-4" style={{ animationDelay: '.08s' }}>
          <div className="relative flex h-14 w-16 shrink-0 items-end justify-center">
            <Plant species={BOBO} sway={false} lite className="-mr-2 h-14 w-9" />
            <Plant species={JOBO} sway={false} lite className="-ml-2 h-14 w-9" />
            <HeartHandshake size={14} className="absolute left-1/2 top-0 -ml-[7px] text-pink-300" />
          </div>
          <div className="min-w-0 flex-1">
            <div className="soulmate-text text-sm font-semibold">{kind === 'day' ? 'A blessed day' : `${blessed} soulmate blessing${blessed > 1 ? 's' : ''}`}</div>
            <div className="mt-0.5 text-xs text-white/50">{kind === 'day' ? `Bobo and Jobo grew together${blessed > 1 ? ` ${blessed} times` : ''}.` : 'Days Bobo and Jobo grew together.'}</div>
          </div>
        </div>
      )}

      {list.length > 0 && (
        <>
          <div className="anim-rise mt-7 flex items-end justify-between" style={{ animationDelay: '.1s' }}>
            <div>
              <div className="text-[11px] font-semibold uppercase tracking-[.25em] text-white/40">Focused</div>
              <div className="tnum mt-1 text-[52px] font-semibold leading-none tracking-tighter">{dur(minutes)}</div>
            </div>
            <div className="flex gap-5 pb-1 text-right">
              <div><div className="tnum text-xl font-semibold text-emerald-300">{ok.length}</div><div className="text-[11px] text-white/40">grown</div></div>
              <div><div className="tnum text-xl font-semibold text-white/50">{dead}</div><div className="text-[11px] text-white/40">withered</div></div>
              <div><div className="tnum text-xl font-semibold">{Math.round((ok.length / list.length) * 100)}%</div><div className="text-[11px] text-white/40">kept</div></div>
            </div>
          </div>

          <div key={`b${kind}${off}`} className="glass anim-rise mt-5 rounded-3xl p-4" style={{ animationDelay: '.15s' }}>
            <div className="mb-3 text-xs font-medium text-white/50">When you focus</div>
            <Bars data={buckets(kind, a, b, ok)} />
          </div>

          {parts.length > 0 && (
            <div className="glass anim-rise mt-3 flex items-center gap-5 rounded-3xl p-4" style={{ animationDelay: '.2s' }}>
              <Donut parts={parts} total={minutes} />
              <div className="min-w-0 flex-1 space-y-2">
                {parts.slice(0, 5).map((p) => (
                  <div key={p.id} className="flex items-center gap-2 text-sm">
                    <span className="h-2 w-2 shrink-0 rounded-full" style={{ background: p.color }} />
                    <span className="flex-1 truncate">{p.name}</span>
                    <span className="tnum text-white/50">{dur(p.m)}</span>
                    <span className="tnum w-9 text-right text-xs text-white/30">{Math.round((p.m / minutes) * 100)}%</span>
                  </div>
                ))}
              </div>
            </div>
          )}

          <div className="mt-7 text-[11px] font-semibold uppercase tracking-[.25em] text-white/40">Timeline</div>
          <div className="mt-2">
            {[...list].reverse().slice(0, 60).map((x) => (
              <button key={x.id} onClick={() => pick(x)} className="flex w-full items-center gap-3 border-b border-white/5 py-2.5 text-left">
                <Plant species={x.species} dead={!x.ok} golden={x.golden} g={x.ok ? 1 : Math.max(0.6, x.p ?? 0.6)} stage={x.ok ? stages[x.species] : 0} sway={false} lite className="h-11 w-9 shrink-0" />
                <div className="min-w-0 flex-1">
                  <div className="truncate text-sm font-medium">{x.note || SP[x.species].name}</div>
                  <div className="text-xs text-white/40">{kind !== 'day' && `${new Date(x.end).toLocaleDateString('en-SG', { day: 'numeric', month: 'short' })} · `}{clock(x.start)} · {tagOf(x.tag).name}</div>
                </div>
                <span className={`tnum text-sm ${x.ok ? 'text-white/70' : 'text-rose-300/70 line-through'}`}>{dur(x.secs / 60)}</span>
              </button>
            ))}
          </div>
        </>
      )}
      </>}
    </div>
  );
}
