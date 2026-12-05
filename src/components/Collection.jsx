import { useMemo } from 'react';
import { Lock, Sunrise, Hourglass, CalendarCheck, Mountain, Shapes, Timer, Sprout, ShieldCheck, Sparkles } from 'lucide-react';
import Plant from './Plant';
import { Sheet, Coin } from './ui';
import { SPECIES, WEEKLY, RARITY, sourceOf } from '../data';
import { growthBySpecies, evolutionOf } from '../lib/evolution';
import { DECOR, hasDecor } from '../lib/garden';
import { DecorIcon } from './Decor';
import { bestStreak } from '../store';
import { badgesOf, perfectWeeks } from '../lib/weekly';

export const BADGE_ICON = { early: Sunrise, hours: Hourglass, days: CalendarCheck, long: Mountain, variety: Shapes, pomo: Timer, plants: Sprout, clean: ShieldCheck };

// Plant collection book: every species, owned ones at their evolution stage, the rest as locked silhouettes.
export default function Collection({ open, onClose, s }) {
  const growth = useMemo(() => growthBySpecies(s.sessions), [s.sessions]);
  const badges = badgesOf(s.claims), perfect = perfectWeeks(s.claims), have = SPECIES.filter((x) => s.owned.includes(x.id)).length;
  return (
    <Sheet open={open} onClose={onClose} title="Collection">
      <div className="flex items-end justify-between">
        <div><span className="tnum text-3xl font-semibold tracking-tighter">{have}</span><span className="tnum text-white/40"> / {SPECIES.length} plants</span></div>
        <div className="text-right text-[11px] text-white/40">{Object.values(badges).reduce((a, b) => a + b, 0)} badges · {perfect} perfect week{perfect === 1 ? '' : 's'}</div>
      </div>
      <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-white/10"><div className="h-full rounded-full" style={{ width: `${(have / SPECIES.length) * 100}%`, background: 'linear-gradient(90deg,#34d399,#f9a8d4)' }} /></div>

      <div className="mt-5 grid grid-cols-3 gap-2">
        {SPECIES.map((sp) => {
          const own = s.owned.includes(sp.id), e = evolutionOf(growth[sp.id] || 0), src = !own && (sp.exclusive || sp.season) && sourceOf(sp.id);
          return (
            <div key={sp.id} data-species={sp.id} data-owned={own ? 1 : 0} className={`relative flex flex-col items-center rounded-2xl border px-1.5 pb-2.5 pt-2 text-center ${own ? 'border-white/10 bg-white/[.04]' : 'border-white/5 bg-black/20'}`}>
              {own
                ? <Plant species={sp.id} stage={e.stage} sway={false} lite className="h-20 w-16" />
                : <Plant species={sp.id} sway={false} lite className="h-20 w-16" style={{ filter: 'brightness(0) invert(1)', opacity: 0.1 }} />}
              {!own && <Lock size={12} className="absolute right-2 top-2 text-white/25" />}
              <div className={`mt-1 w-full truncate text-[12px] font-medium ${own ? '' : 'text-white/35'}`}>{own ? sp.name : sp.exclusive ? '???' : sp.name}</div>
              <div className={`text-[10px] ${own ? RARITY[sp.rarity] : 'text-white/25'}`}>
                {own ? (e.stage ? e.name : sp.rarity) : src ? src.name : sp.exclusive ? 'Exclusive' : <span className="inline-flex items-center gap-0.5"><Coin size={9} />{sp.price}</span>}
              </div>
            </div>
          );
        })}
      </div>

      <DecorShelf s={s} growth={growth} />

      <div className="mt-7 text-[11px] font-semibold uppercase tracking-[.25em] text-white/40">Weekly badges</div>
      <div className="mt-3 grid grid-cols-4 gap-x-2 gap-y-4 pb-4">
        {WEEKLY.map((c) => {
          const Icon = BADGE_ICON[c.id] || Sparkles, n = badges[c.id] || 0;
          return (
            <div key={c.id} className="flex flex-col items-center text-center">
              <div className={`relative flex h-12 w-12 items-center justify-center rounded-full border ${n ? 'border-violet-200/50 text-violet-200 shadow-[0_0_20px_-4px_rgba(196,181,253,.7)]' : 'border-white/10 text-white/20'}`} style={n ? { background: 'radial-gradient(circle at 30% 25%, rgba(233,213,255,.35), rgba(168,85,247,.12))' } : undefined}>
                <Icon size={19} />
                {n > 1 && <span className="tnum absolute -right-1 -top-1 rounded-full bg-violet-400 px-1.5 text-[10px] font-semibold text-black">×{n}</span>}
              </div>
              <div className={`mt-1.5 text-[11px] font-medium leading-tight ${n ? '' : 'text-white/40'}`}>{c.badge}</div>
            </div>
          );
        })}
      </div>
    </Sheet>
  );
}

// Garden decorations: owned ones in colour, the rest with their price or how to earn them.
function DecorShelf({ s, growth }) {
  const m = { grown: s.sessions.filter((x) => x.ok).length, stage: Math.max(0, ...Object.values(growth).map((p) => evolutionOf(p).stage)), streak: bestStreak(s) };
  const own = DECOR.filter((d) => hasDecor(d.id, s.ownedDecor, m)).length;
  return (
    <>
      <div className="mt-7 flex items-end justify-between">
        <div className="text-[11px] font-semibold uppercase tracking-[.25em] text-white/40">Decorations</div>
        <div className="tnum text-[11px] text-white/40">{own} / {DECOR.length}</div>
      </div>
      <div className="mt-3 grid grid-cols-3 gap-2">
        {DECOR.map((d) => {
          const have = hasDecor(d.id, s.ownedDecor, m);
          return (
            <div key={d.id} data-decor={d.id} data-owned={have ? 1 : 0} className={`relative flex flex-col items-center rounded-2xl border px-1.5 pb-2.5 pt-2 text-center ${have ? 'border-white/10 bg-white/[.04]' : 'border-white/5 bg-black/20'}`}>
              <DecorIcon id={d.id} className={`h-12 w-14 ${have ? '' : 'opacity-25 grayscale'}`} />
              {!have && <Lock size={12} className="absolute right-2 top-2 text-white/25" />}
              <div className={`mt-1 w-full truncate text-[12px] font-medium ${have ? '' : 'text-white/35'}`}>{d.name}</div>
              <div className="text-[10px] text-white/30">{have ? (d.earn ? 'Earned' : d.price ? 'Bought' : 'Free') : d.earn ? d.blurb.replace(' to earn it', '') : <span className="inline-flex items-center gap-0.5"><Coin size={9} />{d.price}</span>}</div>
            </div>
          );
        })}
      </div>
    </>
  );
}
