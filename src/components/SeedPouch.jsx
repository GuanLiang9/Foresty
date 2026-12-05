import { useState } from 'react';
import { Sparkles, Info } from 'lucide-react';
import Plant from './Plant';
import { Sheet, Coin, toast } from './ui';
import { useGrowIn } from '../lib/hooks';
import { SP, RARITY } from '../data';
import { TIER, TIERS, DROP, SEED_MIN_MIN, SEED_COINS, dropChance, tierOdds } from '../lib/seeds';
import { plantSeed, haptic, sfx } from '../store';

const pct = (x) => `${Math.round(x * 100)}%`;

// A seed, tinted by its tier. Legendary ones sparkle.
export function SeedIcon({ tier, size = 40, className = '' }) {
  const c = TIER[tier]?.color || '#86efac';
  return (
    <svg viewBox="0 0 40 40" width={size} height={size} className={className}>
      <defs><radialGradient id={`seed-${tier}`} cx=".35" cy=".3"><stop offset="0" stopColor="#ffffff" stopOpacity=".9" /><stop offset=".35" stopColor={c} /><stop offset="1" stopColor={c} stopOpacity=".55" /></radialGradient></defs>
      <circle cx="20" cy="22" r="16" fill={c} opacity=".14" />
      <path d="M20 6C29 12 31 24 26 31C23 35 17 35 14 31C9 24 11 12 20 6Z" fill={`url(#seed-${tier})`} />
      <path d="M20 10C22 17 22 25 20 32" stroke="rgba(0,0,0,.22)" strokeWidth="1.4" fill="none" strokeLinecap="round" />
      {tier === 'legendary' && <path className="twinkle" d="M33 7L34 10L37 11L34 12L33 15L32 12L29 11L32 10Z" fill="#fffbeb" />}
      {tier !== 'common' && <path className="twinkle" style={{ animationDelay: '.6s' }} d="M8 14L8.8 16L11 16.8L8.8 17.6L8 20L7.2 17.6L5 16.8L7.2 16Z" fill="#ffffff" />}
    </svg>
  );
}

function Reveal({ r, onClose }) {
  const g = useGrowIn(r?.id, 1500), sp = r && SP[r.species];
  return (
    <Sheet open={!!r} onClose={onClose} title="Seed planted">
      {r && (
        <div data-reveal={r.species} className="flex flex-col items-center pb-4 text-center">
          <div className="relative h-56 w-48">
            <div className="absolute inset-0 rounded-full" style={{ background: `radial-gradient(closest-side, ${TIER[r.tier].color}55, transparent)` }} />
            <Plant species={r.species} g={g} className="relative h-full w-full" />
          </div>
          <div className="mt-2 text-[11px] font-semibold uppercase tracking-[.25em]" style={{ color: TIER[r.tier].color }}>{TIER[r.tier].name} seed</div>
          <div className="mt-1 text-2xl font-semibold tracking-tight">{sp.name}</div>
          <div className={`text-xs ${RARITY[sp.rarity]}`}>{sp.rarity}</div>
          <p className="mt-3 text-sm text-white/55">{r.coins ? <>Already in your grove, so it paid <b className="text-amber-200">+{r.coins}</b> coins.</> : 'Joined your Nursery for good. Plant it any time.'}</p>
          <button onClick={onClose} className="cta mt-5 h-12 w-full rounded-full font-semibold">Lovely</button>
        </div>
      )}
    </Sheet>
  );
}

// Nursery section: seeds waiting to be planted, and the odds, in plain view.
export default function SeedPouch({ s, onView }) {
  const [shown, setShown] = useState(null), [odds, setOdds] = useState(false);
  const plant = (id) => {
    const r = plantSeed(id);
    if (!r) return;
    sfx('done'); haptic([20, 40, 60]);
    setShown(r);
    if (!r.coins) onView?.(r.species);
    r.unlocked.forEach((a) => toast(`${a.name} · +${a.reward} coins`));
  };
  return (
    <>
      <div className="mt-7 flex items-center justify-between">
        <div className="text-[11px] font-semibold uppercase tracking-[.25em] text-white/40">Seed pouch</div>
        <button onClick={() => setOdds((o) => !o)} className="press flex items-center gap-1 text-[11px] text-white/40"><Info size={12} /> Odds</button>
      </div>
      <div data-pouch={s.seeds.length} className="glass mt-2 rounded-3xl p-4">
        {s.seeds.length ? (
          <div className="grid grid-cols-3 gap-2">
            {s.seeds.map((x) => (
              <div key={x.id} data-seed={x.tier} className="flex flex-col items-center rounded-2xl border border-white/[.07] bg-white/[.03] p-2 pb-2.5">
                <SeedIcon tier={x.tier} size={44} />
                <div className="mt-0.5 text-[11px] font-medium" style={{ color: TIER[x.tier].color }}>{TIER[x.tier].name}</div>
                <button onClick={() => plant(x.id)} className="cta mt-1.5 h-8 w-full rounded-full text-xs font-semibold">Plant</button>
              </div>
            ))}
          </div>
        ) : (
          <div className="flex items-center gap-3">
            <SeedIcon tier="rare" size={44} className="shrink-0 opacity-60" />
            <div className="text-xs leading-snug text-white/50">Finish a focus or Pomodoro session of {SEED_MIN_MIN}+ minutes for a small chance at a surprise seed. Plant it here to see what grows.</div>
          </div>
        )}
        {odds && (
          <div className="mt-3 border-t border-white/[.06] pt-3 text-[11px] leading-relaxed text-white/50">
            <div className="flex items-center gap-1 font-semibold text-white/70"><Sparkles size={12} /> Fair odds, never for sale</div>
            <div className="mt-1">Chance per session: {[25, 60, 120].map((m) => `${m} min ${pct(dropChance(m))}`).join(' · ')} (up to {pct(DROP.max)}).</div>
            <div>Seed tier: {TIERS.map((t) => `${t.name} ${pct(tierOdds(t.id))}`).join(' · ')}.</div>
            <div>A seed of a plant you already own pays {TIERS.map((t) => `${SEED_COINS[t.id]}`).join(' / ')} coins instead. Signed in, every roll is made and kept by the server.</div>
          </div>
        )}
      </div>
      <Reveal r={shown} onClose={() => setShown(null)} />
    </>
  );
}
