import { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Flame, Settings2, Volume2, ShieldCheck, Coffee, Share2, Trophy, CloudRain, Wind, Waves, MoonStar, AudioWaveform, Droplets, Bell, Plus, Minus, ChevronRight, ArrowUp, Pause, Play, Zap, Lock, X, Sun, Target, Timer, RotateCcw, SkipForward, Heart, HeartHandshake, Sprout } from 'lucide-react';
import Plant from '../components/Plant';
import { Sheet, Coin, Toggle, Stepper, toast } from '../components/ui';
import { useSmooth, useGrowIn, useCount } from '../lib/hooks';
import * as audio from '../lib/audio';
import { cl, mmss, dur, tier, notify } from '../lib/util';
import { SP, SOUNDS, PHRASES, FIRST_BLOOM } from '../data';
import { BOBO, JOBO, BLESSING_REWARD } from '../lib/blessing';
import { STAGES, stagesBySpecies } from '../lib/evolution';
import { glowOf, tint } from '../components/Plant';
import { SeedIcon } from '../components/SeedPouch';
import { TIER, seedId } from '../lib/seeds';
import { useStore, getState, setSetting, startSession, cancelSession, finishSession, stopFree, confirmHarvest, heartbeat, markAway, clearCheckin, select, addTag, removeTag, isCustomTag, buySound, togglePause, settlePause, isPaused, pausedTotal, pauseLeft, elapsedOf, streakOf, todayMinutes, haptic, sfx, SPEED, GRACE, MAX_SW, MIN_SW, isTimed, pomoSpecies, startBreak, toggleBreakPause, endBreak, resetPomo, breakLeft, breakMs } from '../store';

const SAVER_MS = 15000;
const R = 138, C = 2 * Math.PI * R, MAX_MIN = 180;
const SOUND_ICON = { rain: CloudRain, wind: Wind, waves: Waves, fire: Flame, night: MoonStar, deep: AudioWaveform, stream: Droplets, bowls: Bell };
const MODES = [['timer', 'Plant a tree'], ['pomo', 'Pomodoro'], ['stopwatch', 'Free focus']];
const an = (name) => `${/^[aeiou]/i.test(name) ? 'An' : 'A'} ${name}`;
// Overlays render at <body> so they cover the tab bar and are not trapped in a screen's stacking context.
const Overlay = ({ children }) => createPortal(children, document.body);
const STARS = [[18, 22], [72, 14], [84, 34], [30, 44], [58, 28], [12, 58], [90, 56], [44, 12]];

function Dial({ frac, live, children }) {
  return (
    <div className="relative aspect-square w-full">
      <div className="absolute inset-[9%] overflow-hidden rounded-full shadow-[inset_0_0_60px_rgba(0,0,0,.8),0_0_80px_-20px_rgba(52,211,153,.35)]">{children}</div>
      <svg viewBox="0 0 320 320" className="pointer-events-none absolute inset-0">
        <defs>
          <linearGradient id="ring" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stopColor="#a7f3d0" /><stop offset=".5" stopColor="#34d399" /><stop offset="1" stopColor="#22d3ee" /></linearGradient>
        </defs>
        <circle cx="160" cy="160" r={R} fill="none" stroke="rgba(255,255,255,.07)" strokeWidth="9" />
        {[...Array(36)].map((_, i) => <line key={i} x1="160" y1="5" x2="160" y2={i % 3 ? 9 : 12} stroke="rgba(255,255,255,.22)" strokeWidth="1.5" strokeLinecap="round" transform={`rotate(${i * 10} 160 160)`} />)}
        <circle cx="160" cy="160" r={R} fill="none" stroke="url(#ring)" strokeWidth="9" strokeLinecap="round" strokeDasharray={C} strokeDashoffset={C * (1 - cl(frac, 0.0001, 1))} transform="rotate(-90 160 160)" style={{ transition: live ? 'stroke-dashoffset .25s linear' : 'stroke-dashoffset .7s cubic-bezier(.2,.8,.2,1)', filter: 'drop-shadow(0 0 8px rgba(52,211,153,.6))' }} />
      </svg>
    </div>
  );
}

function Hold({ onDone, children, ms = 1300 }) {
  const [on, setOn] = useState(false), t = useRef();
  const stop = () => { setOn(false); clearTimeout(t.current); };
  const start = () => { setOn(true); t.current = setTimeout(() => { setOn(false); onDone(); }, ms); };
  useEffect(() => stop, []);
  return (
    <button onPointerDown={start} onPointerUp={stop} onPointerLeave={stop} onPointerCancel={stop} onContextMenu={(e) => e.preventDefault()} className="relative h-14 flex-1 overflow-hidden rounded-full border border-white/10 bg-white/5 font-medium text-white/70">
      <span className="absolute inset-0 origin-left bg-rose-500/45" style={{ transform: `scaleX(${on ? 1 : 0})`, transition: on ? `transform ${ms}ms linear` : 'transform .25s' }} />
      <span className="relative">{children}</span>
    </button>
  );
}

function Burst() {
  return [...Array(22)].map((_, i) => {
    const a = (i / 22) * Math.PI * 2, d = 110 + ((i * 53) % 90);
    return <span key={i} className="anim-burst absolute left-1/2 top-1/2 h-3 w-2 rounded-[60%_0_60%_0]" style={{ '--bx': `${Math.cos(a) * d}px`, '--by': `${Math.sin(a) * d - 40}px`, '--br': `${(i % 2 ? 1 : -1) * (180 + i * 20)}deg`, background: ['#6ee7b7', '#34d399', '#22d3ee', '#fde68a'][i % 4], animationDelay: `${0.5 + (i % 5) * 0.04}s` }} />;
  });
}

// Soulmate blessing: Bobo and Jobo side by side, joined by a beating heart, with hearts bursting and floating up.
const SOUL = ['#f9a8d4', '#f472b6', '#93c5fd', '#60a5fa', '#fde68a'];
function Blessing({ g }) {
  return (
    <div className="relative h-60 w-72 short:h-44 short:w-56">
      <div className="bless-halo absolute -inset-10 rounded-full" />
      <div className="absolute inset-0 flex items-center justify-center"><div className="pulse-ring h-56 w-56 rounded-full border border-pink-300/50 short:h-40 short:w-40" /></div>
      <div className="absolute inset-0 flex items-center justify-center"><div className="pulse-ring h-56 w-56 rounded-full border border-sky-300/50 short:h-40 short:w-40" style={{ animationDelay: '1.2s' }} /></div>
      {[...Array(26)].map((_, i) => {
        const a = (i / 26) * Math.PI * 2, d = 120 + ((i * 47) % 100);
        return <Heart key={i} size={10 + (i % 3) * 4} fill="currentColor" className="anim-burst absolute left-1/2 top-1/2" style={{ color: SOUL[i % SOUL.length], '--bx': `${Math.cos(a) * d}px`, '--by': `${Math.sin(a) * d - 40}px`, '--br': `${(i % 2 ? 1 : -1) * (90 + i * 10)}deg`, animationDelay: `${0.5 + (i % 6) * 0.05}s` }} />;
      })}
      {[...Array(12)].map((_, i) => <Heart key={`f${i}`} size={8 + (i % 4) * 3} fill="currentColor" className="bless-float absolute bottom-6" style={{ left: `${6 + ((i * 37) % 88)}%`, color: SOUL[i % 4], animationDelay: `${1 + i * 0.35}s`, animationDuration: `${3.4 + (i % 3) * 0.6}s` }} />)}
      <div className="relative flex h-full items-end justify-center">
        <Plant species={BOBO} g={g} className="bless-lean-l h-full w-1/2" />
        <Plant species={JOBO} g={g} className="bless-lean-r h-full w-1/2" />
      </div>
      <Heart size={30} fill="currentColor" className="bless-beat absolute left-1/2 top-[30%] -ml-[15px] text-pink-300" />
    </div>
  );
}

// Evolution: the same celebration as a blessing (halo, rings, burst, floating sparks), tinted with the
// plant's own colour and showing it at its new stage.
function Evolution({ g, e, golden }) {
  const sp = SP[e.species], c = glowOf(sp, golden), cols = [c, tint(c, 0.5), '#ffffff', tint(c, 0.25)];
  return (
    <div className="relative h-60 w-52 short:h-44 short:w-40">
      <div className="bless-halo absolute -inset-10 rounded-full" style={{ background: `radial-gradient(closest-side, ${c}66, ${c}22 55%, transparent)` }} />
      {[0, 1.2].map((d) => <div key={d} className="absolute inset-0 flex items-center justify-center"><div className="pulse-ring h-56 w-56 rounded-full border short:h-40 short:w-40" style={{ borderColor: `${c}88`, animationDelay: `${d}s` }} /></div>)}
      {[...Array(26)].map((_, i) => {
        const a = (i / 26) * Math.PI * 2, d = 120 + ((i * 47) % 100);
        return <Sparkle key={i} size={10 + (i % 3) * 4} className="anim-burst absolute left-1/2 top-1/2" style={{ color: cols[i % cols.length], '--bx': `${Math.cos(a) * d}px`, '--by': `${Math.sin(a) * d - 40}px`, '--br': `${(i % 2 ? 1 : -1) * (90 + i * 10)}deg`, animationDelay: `${0.5 + (i % 6) * 0.05}s` }} />;
      })}
      {[...Array(12)].map((_, i) => <Sparkle key={`f${i}`} size={8 + (i % 4) * 3} className="bless-float absolute bottom-6" style={{ left: `${6 + ((i * 37) % 88)}%`, color: cols[i % 4], animationDelay: `${1 + i * 0.35}s`, animationDuration: `${3.4 + (i % 3) * 0.6}s` }} />)}
      <Plant species={e.species} g={g} golden={golden} stage={e.stage} className="relative h-full w-full" />
    </div>
  );
}
const Sparkle = ({ size, className, style }) => (
  <svg viewBox="-8 -8 16 16" width={size} height={size} className={className} style={style}><path d="M0 -7L1.6 -1.6L7 0L1.6 1.6L0 7L-1.6 1.6L-7 0L-1.6 -1.6Z" fill="currentColor" /></svg>
);

const Line = ({ icon, children, delay }) => (
  <div className="glass anim-rise flex items-center gap-3 rounded-2xl px-4 py-3 text-left text-sm" style={{ animationDelay: `${delay}s` }}>{icon}<span className="flex-1">{children}</span></div>
);

function Done({ r, breakMin, onBreak, onClose }) {
  const p = r.pomo, longB = p?.phase === 'long';
  const x = r.session, n = r.sessions.length, sp = SP[x.species], g = useGrowIn(x.id, 1500);
  const total = r.coins + r.unlocked.reduce((s, a) => s + a.reward, 0), coins = useCount(total, 1400);
  const { wish: w, coins: coinsNow } = getState(), wish = w && SP[w];
  const pouch = useStore().seeds, seed = r.seed || pouch.find((y) => y.id === seedId(x.id)); // the roll can land a moment later
  const stages = useMemo(() => stagesBySpecies(getState().sessions), [x.id]), ev = !r.blessed && (r.evolved?.find((e) => e.species === x.species) || r.evolved?.[0]);
  const share = () => navigator.share?.({ text: `I just grew ${n > 1 ? `${n} plants` : an(sp.name).toLowerCase()} with ${dur(r.minutes)} of focus in Evergrove.` }).catch(() => {});
  return (
    <div className="anim-fade fixed inset-0 z-40 overflow-y-auto bg-ink/95 backdrop-blur-2xl">
      <div className="mx-auto flex min-h-full max-w-md flex-col items-center justify-center px-7 py-10 text-center">
        {r.blessed ? <Blessing g={g} /> : ev ? <Evolution g={g} e={ev} golden={x.golden} /> : <div className="relative h-60 w-52 short:h-44 short:w-40">
          <div className="absolute inset-0 flex items-center justify-center"><div className="pulse-ring h-48 w-48 rounded-full border border-emerald-300/40 short:h-36 short:w-36" /></div>
          <div className="absolute inset-0 rounded-full" style={{ background: `radial-gradient(closest-side, ${r.golden ? 'rgba(251,191,36,.35)' : 'rgba(52,211,153,.3)'}, transparent)` }} />
          <Burst />
          {r.sessions.slice(1, 3).map((y, i) => <Plant key={y.id} species={y.species} g={g} golden={y.golden} stage={stages[y.species]} className="absolute bottom-0 h-3/5 w-3/5 opacity-90" style={i ? { right: '-22%' } : { left: '-22%' }} />)}
          <Plant species={x.species} g={g} golden={x.golden} stage={stages[x.species]} className="relative h-full w-full" />
        </div>}
        {r.blessed
          ? <p className="anim-rise soulmate-text mt-2 text-[12px] font-semibold uppercase tracking-[.3em]">Soulmate blessing{r.golden ? ' · golden bloom' : ''}</p>
          : ev ? <p className="anim-rise mt-2 text-[12px] font-semibold uppercase tracking-[.3em]" style={{ color: tint(glowOf(SP[ev.species], x.golden), 0.35) }}>Evolved · {STAGES[ev.stage].name}</p>
          : <p className={`anim-rise mt-2 text-[11px] font-semibold uppercase tracking-[.3em] ${r.golden ? 'shimmer' : 'text-emerald-300'}`}>{r.golden ? 'Golden bloom · coins doubled' : 'Fully grown'}</p>}
        <h2 className="anim-rise mt-2 text-[40px] font-semibold leading-none tracking-tighter" style={{ animationDelay: '.08s' }}>{dur(r.minutes)} <span className="text-white/40">focused</span></h2>
        {r.preview && <p className="anim-rise mt-3 rounded-full border border-pink-300/30 px-3 py-1 text-[11px] text-pink-200/80">Preview only · nothing was added to your grove</p>}
        <p className="anim-rise mt-2 text-sm text-white/50" style={{ animationDelay: '.14s' }}>{r.blessed ? 'Bobo and Jobo grew together today. The grove is blessed.' : n > 1 ? `${n} plants joined your grove.` : `${an(sp.name)} joined your grove.`}</p>
        <div className="mt-6 w-full space-y-2">
          <Line delay={0.25} icon={<Coin size={20} />}><b className="tnum">+{coins}</b> coins{r.boosted && <span className="text-amber-300"> · 2× boost used</span>}</Line>
          {p && <Line delay={0.27} icon={<Timer size={20} className="text-cyan-300" />}>Round <b>{p.round}</b> done · {longB ? 'long break earned' : 'short break next'}</Line>}
          {r.blessed > 0 && <Line delay={0.26} icon={<HeartHandshake size={20} className="text-pink-300" />}><span className="soulmate-text font-semibold">Blessing {r.blessed > 1 ? `×${r.blessed}` : `#${r.blessings}`}</span> · <b>+{r.blessed * BLESSING_REWARD}</b> · {r.blessings} in all</Line>}
          {(r.evolved || []).map((e, i) => <Line key={e.species} delay={0.27 + i * 0.02} icon={<Sprout size={20} style={{ color: tint(glowOf(SP[e.species]), 0.3) }} />}><b>{SP[e.species].name}</b> evolved to <b>{STAGES[e.stage].name}</b></Line>)}
          {seed && <Line delay={0.2} icon={<SeedIcon tier={seed.tier} size={24} />}><span className="font-semibold" style={{ color: TIER[seed.tier].color }}>Surprise seed!</span> A {TIER[seed.tier].name.toLowerCase()} seed is in your pouch</Line>}
          {r.firstBloom && <Line delay={0.28} icon={<Sun size={20} className="text-amber-200" />}>First bloom of the day · <b>+{FIRST_BLOOM}</b> bonus</Line>}
          {wish && !r.preview && <Line delay={0.6} icon={<Target size={20} className="text-rose-300" />}>{coinsNow >= wish.price ? <><b>{wish.name}</b> is ready to unlock</> : <><b className="tnum">{wish.price - coinsNow}</b> coins to {wish.name}</>}</Line>}
          {r.boostEarned && <Line delay={0.3} icon={<Zap size={20} className="text-amber-300" fill="currentColor" />}>Daily goal reached · <b>2× boost</b> for your next session</Line>}
          {r.streakUp && <Line delay={0.35} icon={<Flame size={20} className="text-orange-400" />}><b>{r.streak}-day streak</b> — keep it alive tomorrow</Line>}
          {r.levelUp && <Line delay={0.45} icon={<ArrowUp size={20} className="text-cyan-300" />}>Level {r.level.level} · <b>{r.level.title}</b></Line>}
          {r.unlocked.map((a, i) => <Line key={a.id} delay={0.55 + i * 0.1} icon={<Trophy size={20} className="text-amber-300" />}><b>{a.name}</b> unlocked · +{a.reward}</Line>)}
        </div>
        <div className="mt-7 flex w-full gap-3">
          {p
            ? <button onClick={onClose} className="cta flex h-14 flex-1 items-center justify-center gap-2 rounded-full font-semibold"><Coffee size={18} /> {p.until ? 'To my break' : `${longB ? 'Long' : 'Short'} break · ${breakMin} min`}</button>
            : <>
              <button onClick={onBreak} className="press flex h-14 flex-1 items-center justify-center gap-2 rounded-full border border-white/10 bg-white/5 font-medium"><Coffee size={18} /> {breakMin} min break</button>
              <button onClick={onClose} className="cta h-14 flex-1 rounded-full font-semibold">Continue</button>
            </>}
        </div>
        {navigator.share && <button onClick={share} className="mt-4 flex items-center gap-2 text-sm text-white/45"><Share2 size={14} /> Share</button>}
      </div>
    </div>
  );
}

function Failed({ r, onClose }) {
  const x = r.session;
  return (
    <div className="anim-fade fixed inset-0 z-40 flex flex-col items-center justify-center bg-ink/95 px-8 text-center backdrop-blur-2xl">
      <div className="relative h-52 w-44">
        <div className="absolute inset-0 rounded-full" style={{ background: 'radial-gradient(closest-side, rgba(244,63,94,.16), transparent)' }} />
        <Plant species={x.species} g={Math.max(0.6, x.p)} dead className="relative h-full w-full" />
      </div>
      <p className="anim-rise mt-4 text-[11px] font-semibold uppercase tracking-[.3em] text-rose-300/80">Withered</p>
      <h2 className="anim-rise mt-2 text-3xl font-semibold tracking-tight">{r.reason === 'left' ? 'You wandered off.' : r.reason === 'short' ? 'Not quite rooted.' : 'Let go too soon.'}</h2>
      <p className="anim-rise mt-3 max-w-[18rem] text-sm leading-relaxed text-white/50" style={{ animationDelay: '.1s' }}>
        {r.reason === 'left' ? 'Time spent in other apps does not grow trees.' : r.reason === 'short' ? 'Free focus needs 10 minutes before anything can be planted.' : `${dur(x.secs / 60)} in. It stays in your grove as a reminder.`} One withered plant never ruined a forest.
      </p>
      <button onClick={onClose} className="cta mt-8 h-14 w-full max-w-xs rounded-full font-semibold">Plant again</button>
    </div>
  );
}

// Battery saver: near-black, no animation, coarse minutes only. The position drifts each minute against OLED burn-in.
function Saver({ label, sub, species, g, onWake }) {
  const [n, setN] = useState(0);
  useEffect(() => { const iv = setInterval(() => setN((x) => x + 1), 60000); return () => clearInterval(iv); }, []);
  // Wakes on click, not pointerdown: the overlay must still be there when the click lands, or the tap would hit the button underneath.
  return (
    <div onClick={onWake} className="fixed inset-0 z-[60] flex items-center justify-center bg-black">
      <div className="flex flex-col items-center text-center transition-transform duration-[3000ms]" style={{ transform: `translate(${((n * 37) % 60) - 30}px, ${((n * 53) % 80) - 40}px)` }}>
        <Plant species={species} g={g} sway={false} lite className="h-20 w-16 opacity-40" />
        <div className="tnum mt-3 text-3xl font-medium tracking-tight text-white/45">{label}</div>
        <div className="mt-1 text-xs text-white/25">{sub}</div>
      </div>
      <div className="absolute inset-x-0 bottom-[calc(var(--nav-b)+24px)] text-center text-[11px] text-white/20">Tap to wake</div>
    </div>
  );
}

function CheckIn({ ms, species, onLocked, onLeft }) {
  const sec = (ms * SPEED) / 1000;
  return (
    <div className="anim-fade fixed inset-0 z-50 flex flex-col items-center justify-center bg-ink/95 px-8 text-center backdrop-blur-2xl">
      <Plant species={species} g={0.75} sway={false} className="h-40 w-32" />
      <p className="anim-rise mt-4 text-[11px] font-semibold uppercase tracking-[.3em] text-emerald-300">Welcome back</p>
      <h2 className="anim-rise mt-2 text-3xl font-semibold tracking-tight">Away for {sec < 60 ? `${Math.round(sec)}s` : dur(sec / 60)}</h2>
      <p className="anim-rise mt-3 max-w-[18rem] text-sm leading-relaxed text-white/50" style={{ animationDelay: '.08s' }}>Be honest with your plant. A locked phone keeps it growing; another app does not.</p>
      <button onClick={onLocked} className="cta mt-8 h-14 w-full max-w-xs rounded-full font-semibold">My phone was locked</button>
      <button onClick={onLeft} className="press mt-3 h-12 w-full max-w-xs rounded-full border border-white/10 bg-white/5 text-sm font-medium text-white/60">I used another app</button>
    </div>
  );
}

function Break({ until, onEnd }) {
  const [now, setNow] = useState(Date.now());
  useEffect(() => {
    const iv = setInterval(() => { const t = Date.now(); setNow(t); if (t >= until) { sfx('start'); haptic([40, 60, 40]); onEnd(true); } }, 250);
    return () => clearInterval(iv);
  }, [until]);
  return (
    <div className="anim-fade fixed inset-0 z-40 flex flex-col items-center justify-center bg-ink/95 px-8 text-center backdrop-blur-2xl">
      <div className="relative flex h-64 w-64 items-center justify-center">
        <div className="calm absolute inset-0 rounded-full" style={{ background: 'radial-gradient(closest-side, rgba(34,211,238,.28), rgba(52,211,153,.1) 60%, transparent)' }} />
        <div className="calm absolute inset-10 rounded-full border border-cyan-200/20" />
        <span className="tnum relative text-6xl font-semibold tracking-tighter">{mmss(((until - now) / 1000) * SPEED)}</span>
      </div>
      <p className="mt-6 text-[11px] font-semibold uppercase tracking-[.3em] text-cyan-300">Break</p>
      <p className="mt-2 text-sm text-white/50">Breathe with the circle. Look at something far away.</p>
      <button onClick={() => onEnd(false)} className="press mt-8 h-12 rounded-full border border-white/10 bg-white/5 px-8 text-sm font-medium">Skip break</button>
    </div>
  );
}

// Filled dots for finished rounds in this cycle; the long break comes after the last dot.
function Rounds({ done, every, className = '' }) {
  return (
    <span className={`flex items-center gap-1 ${className}`} aria-label={`${done} of ${every} rounds done`}>
      {[...Array(every)].map((_, i) => <span key={i} className={`h-1.5 w-1.5 rounded-full ${i < done ? 'bg-emerald-300 shadow-[0_0_6px_rgba(110,231,183,.8)]' : 'bg-white/20'}`} />)}
    </span>
  );
}

function PomoBreak({ p, every, now, onPause, onSkip }) {
  const left = breakLeft(p, now), longB = p.phase === 'long';
  return (
    <div className="anim-fade fixed inset-0 z-40 flex flex-col items-center justify-center bg-ink/95 px-8 text-center backdrop-blur-2xl">
      <div className="relative flex h-64 w-64 items-center justify-center short:h-52 short:w-52">
        <div className={`${p.pausedAt ? '' : 'calm'} absolute inset-0 rounded-full`} style={{ background: 'radial-gradient(closest-side, rgba(34,211,238,.28), rgba(52,211,153,.1) 60%, transparent)' }} />
        <div className={`${p.pausedAt ? '' : 'calm'} absolute inset-10 rounded-full border border-cyan-200/20`} />
        <span className={`tnum relative text-6xl font-semibold tracking-tighter transition-opacity ${p.pausedAt ? 'opacity-40' : ''}`}>{mmss((left / 1000) * SPEED)}</span>
      </div>
      <p className="mt-6 text-[11px] font-semibold uppercase tracking-[.3em] text-cyan-300">{p.pausedAt ? 'Break paused' : longB ? 'Long break' : 'Short break'}</p>
      <Rounds done={longB ? every : p.round} every={every} className="mt-3 justify-center" />
      <p className="mt-3 max-w-[18rem] text-sm text-white/50">{longB ? 'Cycle complete. Stretch, drink some water, step outside.' : 'Breathe with the circle. Look at something far away.'}</p>
      <div className="mt-8 flex w-full max-w-xs gap-3">
        <button onClick={onPause} aria-label={p.pausedAt ? 'Resume break' : 'Pause break'} className={`glass press flex h-12 w-12 shrink-0 items-center justify-center rounded-full ${p.pausedAt ? 'text-amber-300' : ''}`}>{p.pausedAt ? <Play size={18} /> : <Pause size={18} />}</button>
        <button onClick={onSkip} className="press flex h-12 flex-1 items-center justify-center gap-2 rounded-full border border-white/10 bg-white/5 text-sm font-medium"><SkipForward size={16} /> Skip break</button>
      </div>
    </div>
  );
}

// Free focus ends here: the minutes become a budget to spend on any mix of owned species.
function Harvest({ h, owned, streak, onDone }) {
  const budget = Math.floor(h.secs / 60);
  const list = useMemo(() => owned.map((id) => SP[id]).filter((s) => s.min <= budget).sort((a, b) => a.min - b.min), [owned, budget]);
  // Start from the single biggest tree that fits; the user can trade it for several smaller ones.
  const [pick, setPick] = useState(() => (list.length ? { [list[list.length - 1].id]: 1 } : {}));
  const used = list.reduce((n, s) => n + (pick[s.id] || 0) * s.min, 0), left = budget - used;
  const count = Object.values(pick).reduce((n, v) => n + v, 0);
  const bump = (id, d) => { setPick((p) => ({ ...p, [id]: Math.max(0, (p[id] || 0) + d) })); haptic(5); };
  const coins = Math.max(1, Math.round(budget * 0.5 * (1 + Math.min(streak, 10) * 0.03)));
  const go = () => onDone(list.flatMap((s) => Array(pick[s.id] || 0).fill(s.id)).reverse());
  return (
    <div className="anim-fade fixed inset-0 z-40 flex flex-col bg-ink/95 backdrop-blur-2xl">
      <div className="mx-auto flex h-full w-full max-w-md flex-col px-5 pb-[calc(env(safe-area-inset-bottom)+20px)] pt-[calc(env(safe-area-inset-top)+28px)]">
        <p className="anim-rise text-[11px] font-semibold uppercase tracking-[.3em] text-emerald-300">Free focus complete</p>
        <h2 className="anim-rise mt-2 text-[40px] font-semibold leading-none tracking-tighter">{dur(budget)} <span className="text-white/40">to plant</span></h2>
        <p className="anim-rise mt-2 text-sm text-white/50" style={{ animationDelay: '.08s' }}>Spend it on one big tree or several small ones.</p>
        <div className="mt-4 h-2 shrink-0 overflow-hidden rounded-full bg-white/10"><div className="h-full rounded-full transition-all duration-500" style={{ width: `${(used / budget) * 100}%`, background: 'linear-gradient(90deg,#34d399,#22d3ee)' }} /></div>
        <div className="tnum mt-2 flex justify-between text-xs text-white/45"><span>{dur(used)} planted</span><span>{left > 0 ? `${dur(left)} left over → coins` : 'All spent'}</span></div>
        <div className="no-scrollbar -mx-1 mt-3 min-h-0 flex-1 overflow-y-auto px-1">
          {list.map((s) => {
            const n = pick[s.id] || 0;
            return (
              <div key={s.id} className={`mb-2 flex items-center gap-3 rounded-2xl border p-2 pr-3 transition-colors ${n ? 'border-emerald-300/50 bg-emerald-300/10' : 'border-white/[.07] bg-white/[.03]'}`}>
                <Plant species={s.id} sway={false} lite className="h-14 w-12 shrink-0" />
                <div className="min-w-0 flex-1"><div className="truncate text-sm font-medium">{s.name}</div><div className="tnum text-xs text-white/45">{s.min} min</div></div>
                <button aria-label={`Remove ${s.name}`} disabled={!n} onClick={() => bump(s.id, -1)} className="press flex h-9 w-9 items-center justify-center rounded-full bg-white/10 disabled:opacity-25"><Minus size={16} /></button>
                <span className="tnum w-5 text-center font-semibold">{n}</span>
                <button aria-label={`Add ${s.name}`} disabled={s.min > left} onClick={() => bump(s.id, 1)} className="press flex h-9 w-9 items-center justify-center rounded-full bg-white/10 disabled:opacity-25"><Plus size={16} /></button>
              </div>
            );
          })}
        </div>
        <div className="mt-2 flex items-center justify-center gap-1.5 text-xs text-white/45"><Coin size={12} /> about +{coins} coins for the full {dur(budget)}</div>
        <button disabled={!count} onClick={go} className="cta mt-3 h-[60px] shrink-0 rounded-full text-lg font-semibold disabled:opacity-40">{count ? `Plant ${count} ${count > 1 ? 'trees' : 'tree'}` : 'Choose a tree'}</button>
      </div>
    </div>
  );
}

export default function Focus({ onSettings, go }) {
  const s = useStore(), a = s.active, cfg = s.settings;
  const stages = useMemo(() => stagesBySpecies(s.sessions), [s.sessions]);
  const [now, setNow] = useState(Date.now());
  const [result, setResult] = useState(null);
  const [sheet, setSheet] = useState(null);
  const [note, setNote] = useState('');
  const [tagName, setTagName] = useState('');
  const [brk, setBrk] = useState(null);
  const [saver, setSaver] = useState(false);
  const saverRef = useRef(false), lastPaint = useRef(0);
  saverRef.current = saver;

  const show = (r) => {
    const ok = r.session.ok;
    const big = r.blessed || r.evolved?.length;
    sfx(big ? 'bless' : ok ? 'done' : 'fail');
    haptic(big ? [40, 50, 40, 50, 40, 120, 160] : ok ? [30, 60, 30, 60, 90] : 250);
    if (document.hidden) notify(r.blessed ? 'Bobo and Jobo are blessed' : ok ? 'Your plant is fully grown' : 'Your plant withered', ok ? `+${r.coins} coins. Come and see it.` : 'Come back and plant again.');
    setResult(r);
    setNote('');
  };
  // `?demo=blessing` opens the Soulmate blessing screen as a preview. Nothing is saved: no coins, trees or sessions.
  useEffect(() => {
    if (new URLSearchParams(location.search).get('demo') !== 'blessing') return;
    const t = Date.now(), x = { id: t, start: t - 72e5, end: t, secs: 7200, p: 1, species: JOBO, tag: 'work', note: '', ok: true, golden: false, coins: BLESSING_REWARD, deep: true, mode: 'timer' };
    const id = setTimeout(() => show({ session: x, sessions: [x], minutes: 120, coins: BLESSING_REWARD, unlocked: [], blessed: 1, blessings: 1, preview: true }), 400);
    return () => clearTimeout(id);
  }, []);
  // `?demo=evolve` previews the evolution screen (optional &plant=sakura&stage=1..3). Nothing is saved.
  useEffect(() => {
    const q = new URLSearchParams(location.search);
    if (q.get('demo') !== 'evolve') return;
    const t = Date.now(), species = SP[q.get('plant')] ? q.get('plant') : 'sakura', stage = Math.max(1, Math.min(3, +q.get('stage') || 2));
    const x = { id: t, start: t - 15e5, end: t, secs: 1500, p: 1, species, tag: 'work', note: '', ok: true, golden: false, coins: 13, deep: true, mode: 'timer' };
    const id = setTimeout(() => show({ session: x, sessions: [x], minutes: 25, coins: 13, unlocked: [], evolved: [{ species, stage }], preview: true }), 400);
    return () => clearTimeout(id);
  }, []);
  // `?demo=seed&tier=rare` previews a surprise seed drop. Nothing is saved.
  useEffect(() => {
    const q = new URLSearchParams(location.search);
    if (q.get('demo') !== 'seed') return;
    const t = Date.now(), tier = TIER[q.get('tier')] ? q.get('tier') : 'rare';
    const x = { id: t, start: t - 15e5, end: t, secs: 1500, p: 1, species: getState().selected, tag: 'work', note: '', ok: true, golden: false, coins: 13, deep: true, mode: 'pomo' };
    const id = setTimeout(() => show({ session: x, sessions: [x], minutes: 25, coins: 13, unlocked: [], seed: { id: 'demo', tier }, preview: true }), 400);
    return () => clearTimeout(id);
  }, []);
  const end = (ok, at, reason) => { const r = finishSession(ok, at, reason); if (r) show({ ...r, reason }); };
  const endFree = (at, reason) => {
    const r = stopFree(at, reason);
    if (r?.failed) show({ ...r.failed, reason: reason || 'short' });
    else if (r?.harvest) { sfx('start'); haptic([30, 60, 30]); if (document.hidden) notify('Free focus saved', 'Come back and choose your trees.'); }
  };

  // Session engine: wall-clock based so it survives throttled timers, backgrounding and reloads.
  useEffect(() => {
    if (!a) return;
    const timer = isTimed(a.mode), cap = timer ? a.planned : MAX_SW;
    const cur = () => getState().active;
    // Handles time spent away from the app between h and t. Returns true when the session ended because of it.
    const away = (h, t) => {
      const A = cur();
      if (!A) return true;
      const unpaused = t - h - (pausedTotal(A, t) - pausedTotal(A, h));
      if (!A.deep || unpaused <= GRACE) return false;
      markAway(t - (unpaused - GRACE), unpaused);
      setSaver(false);
      return true;
    };
    if (Date.now() - a.seen > GRACE + 6000) away(a.seen, Date.now());
    let lock, hiddenAt = null;
    const wake = () => cfg.awake && navigator.wakeLock?.request('screen').then((l) => { lock = l; }).catch(() => {});
    const tick = () => {
      settlePause();
      const A = cur(), t = Date.now();
      if (!A || A.checkin) return;
      // Under the screensaver the view only needs a coarse refresh; skipping renders is the battery win.
      if (!saverRef.current || t - lastPaint.current >= 15000) { lastPaint.current = t; setNow(t); }
      if (elapsedOf(A, t) >= cap) { if (timer) end(true, t); else endFree(t); }
    };
    const vis = () => {
      if (document.hidden) {
        hiddenAt = Date.now();
        heartbeat();
      } else {
        const h = hiddenAt;
        hiddenAt = null;
        wake();
        if (!(h && away(h, Date.now()))) tick();
      }
    };
    tick();
    wake();
    const iv = setInterval(tick, 200), hb = setInterval(() => !document.hidden && heartbeat(), 4000);
    document.addEventListener('visibilitychange', vis);
    return () => { clearInterval(iv); clearInterval(hb); document.removeEventListener('visibilitychange', vis); lock?.release().catch(() => {}); };
  }, [a?.start]);

  // Pomodoro break engine. Like the session engine it compares against an end timestamp instead of counting ticks,
  // so a throttled or sleeping tab catches up the moment it runs again.
  const pomo = s.pomo;
  useEffect(() => {
    if (!pomo.until || pomo.pausedAt) return;
    const check = () => {
      const p = getState().pomo, t = Date.now();
      if (!p.until || p.pausedAt) return;
      setNow(t);
      if (t < p.until) return;
      const late = t - p.until > 60000, round = p.phase === 'long' ? 1 : p.round + 1;
      endBreak();
      sfx('start'); haptic([40, 60, 40]);
      if (document.hidden) notify('Break is over', `Round ${round} is ready when you are.`);
      // Auto-start only when the user is actually here; a round started in an empty room would just wither.
      if (getState().settings.pomoAutoWork && !document.hidden && !late && !getState().active) { audio.unlock(); startSession(''); }
      else toast(`Break over · round ${round} is ready`);
    };
    check();
    const iv = setInterval(check, 250);
    document.addEventListener('visibilitychange', check);
    return () => { clearInterval(iv); document.removeEventListener('visibilitychange', check); };
  }, [pomo.until, pomo.pausedAt]);

  // Screensaver arms after a quiet spell during a session; any touch re-arms it.
  useEffect(() => {
    if (!a || !cfg.saver || a.checkin || sheet) { setSaver(false); return; }
    let t;
    const arm = () => { clearTimeout(t); t = setTimeout(() => setSaver(true), SAVER_MS); };
    const evs = ['pointerdown', 'keydown'];
    arm();
    evs.forEach((e) => addEventListener(e, arm, { passive: true }));
    return () => { clearTimeout(t); evs.forEach((e) => removeEventListener(e, arm)); };
  }, [!!a, cfg.saver, !!a?.checkin, sheet, saver]);
  useEffect(() => {
    document.documentElement.classList.toggle('saver', saver);
    return () => document.documentElement.classList.remove('saver');
  }, [saver]);
  const wake = () => { setSaver(false); setNow(Date.now()); haptic(5); };
  const fromLock = () => { clearCheckin(); setNow(Date.now()); haptic(8); };
  const fromApp = () => { const f = a.checkin.failAt; clearCheckin(); if (timer) end(false, f, 'left'); else endFree(f, 'left'); };

  const levels = useMemo(() => Object.fromEntries(s.ownedSounds.map((id) => [id, cfg.sounds[id] || 0])), [s.ownedSounds, cfg.sounds]);
  useEffect(() => {
    if (a || sheet === 'sound') audio.play(levels);
    else audio.stop();
  }, [!!a, sheet, levels]);
  useEffect(() => () => audio.stop(), []);

  const mode = a ? a.mode : cfg.mode, timer = isTimed(mode), isPomo = mode === 'pomo';
  const onBreak = isPomo && !a && pomo.phase !== 'work'; // a break is due (pending or running)
  const sp = SP[a ? a.species : isPomo ? pomoSpecies(s) : s.selected];
  const elapsed = a ? elapsedOf(a, now) : 0;
  const planned = a ? a.planned : isPomo ? (onBreak ? (breakMs(s, pomo.phase) * SPEED) / 1000 : cfg.pomoWork * 60) : sp.min * 60;
  const paused = !!a && isPaused(a, now);
  const progress = a ? cl(timer ? elapsed / planned : elapsed / 1800) : 0;
  const g = useSmooth(a ? 0.04 + 0.96 * Math.pow(progress, 1.3) : 1);
  const scale = timer ? tier(sp.min) : a ? tier(elapsed / 60) : 0.9;
  const frac = a ? (timer ? progress : (elapsed % 3600) / 3600) : timer ? planned / 60 / MAX_MIN : 0;
  const time = a ? (timer ? mmss(planned - elapsed) : mmss(elapsed, true)) : timer ? mmss(planned) : '00:00';
  const streak = streakOf(s), today = todayMinutes(s);
  const tag = s.tags.find((t) => t.id === (a ? a.tag : cfg.tag)) || s.tags[0];
  const earn = Math.max(1, Math.round((planned / 60) * 0.5 * (1 + Math.min(streak, 10) * 0.03))) * (s.boosts > 0 ? 2 : 1);
  const cancelLeft = a ? Math.ceil((10000 - (now - a.start)) / 1000) : 0;
  const anySound = Object.values(levels).some((v) => v > 0);
  const canPause = !!a && (paused || pauseLeft(a, now) > 1000);
  const phrase = PHRASES[Math.floor(elapsed / 45) % PHRASES.length];

  const plant = () => { audio.unlock(); sfx('start'); haptic(15); startSession(note); };
  const pickMode = (m) => { setSetting('mode', m); haptic(6); };
  const takeBreak = () => { audio.unlock(); sfx('start'); haptic(15); startBreak(); };
  const skipBreak = () => { endBreak(); haptic(8); };
  const doneMin = result?.pomo ? cfg[result.pomo.phase === 'long' ? 'pomoLong' : 'pomoShort'] : cfg.breakMin;
  const closeDone = () => { const p = result?.pomo; setResult(null); if (p && !p.until) startBreak(); };
  const harvest = (ids) => { const r = confirmHarvest(ids); if (r) show(r); };
  const unlockSound = (x) => {
    if (!buySound(x.id)) return toast(`${x.price - s.coins} more coins to go`);
    sfx('coin'); haptic(15); toast(`${x.name} unlocked`);
  };

  return (
    <div className={`flex h-full flex-col px-5 pt-[calc(env(safe-area-inset-top)+14px)] ${a ? 'pb-[calc(env(safe-area-inset-bottom)+20px)]' : 'pb-[calc(var(--nav-b)+80px)] short:pb-[calc(var(--nav-b)+72px)]'}`}>
      <header className={`flex items-center justify-between transition-all duration-700 ${a ? 'pointer-events-none -translate-y-3 opacity-0' : ''}`}>
        <div className="glass flex h-10 items-center gap-1.5 rounded-full px-3.5 text-sm font-semibold">
          <Flame size={16} className={streak ? 'text-orange-400' : 'text-white/30'} fill={streak ? 'currentColor' : 'none'} />
          <span className="tnum">{streak}</span>
          <span className="mx-1 h-3.5 w-px bg-white/15" />
          <span className="tnum font-medium text-white/60">{dur(today)}<span className="text-white/30"> / {dur(cfg.goal)}</span></span>
        </div>
        <div className="flex gap-2">
          <button onClick={() => go('shop')} className="glass press flex h-10 items-center gap-1.5 rounded-full px-3.5 text-sm font-semibold"><Coin /><span className="tnum">{s.coins}</span></button>
          <button onClick={onSettings} aria-label="Settings" className="glass press flex h-10 w-10 items-center justify-center rounded-full"><Settings2 size={18} /></button>
        </div>
      </header>

      <div className="flex min-h-0 flex-1 flex-col items-center justify-center gap-4 short:gap-2">
        <div className="flex h-9 items-center">
          {a ? (
            paused
              ? <p className="tnum text-center text-sm font-medium text-amber-300">Paused · resumes in {mmss((pauseLeft(a, now) / 1000) * SPEED)}</p>
              : <p key={phrase} className="anim-rise text-center text-sm text-white/55">{phrase}</p>
          ) : (
            <div className="glass relative grid grid-cols-3 rounded-full p-1 text-[13px] font-medium">
              <span className="absolute inset-y-1 left-1 w-[calc(33.333%-2.67px)] rounded-full bg-white/[.12] transition-transform duration-500" style={{ transform: `translateX(${Math.max(0, MODES.findIndex(([m]) => m === cfg.mode)) * 100}%)`, transitionTimingFunction: 'cubic-bezier(.3,1.4,.5,1)' }} />
              {MODES.map(([m, label]) => <button key={m} onClick={() => pickMode(m)} className={`relative z-10 whitespace-nowrap px-3 py-1.5 transition-colors ${cfg.mode === m ? 'text-white' : 'text-white/45'}`}>{label}</button>)}
            </div>
          )}
        </div>

        <div className="dial-size">
          <Dial frac={frac} live={!!a}>
            <div className="absolute inset-0" style={{ background: 'radial-gradient(120% 90% at 50% 0%, #12271f 0%, #0a1512 55%, #060c0a 100%)' }} />
            <div className="absolute inset-0 transition-opacity duration-1000" style={{ opacity: a ? 0.2 + 0.8 * progress : 0.55, background: 'radial-gradient(90% 75% at 50% 105%, rgba(52,211,153,.45), rgba(34,211,238,.14) 45%, transparent 75%)' }} />
            {STARS.map(([x, y], i) => <span key={i} className="twinkle absolute h-[3px] w-[3px] rounded-full bg-white" style={{ left: `${x}%`, top: `${y}%`, animationDelay: `${i * 0.37}s`, animationDuration: `${2.5 + (i % 3)}s` }} />)}
            <svg viewBox="0 0 200 60" preserveAspectRatio="none" className="absolute bottom-0 h-[22%] w-full">
              <defs><linearGradient id="soil" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#14533f" /><stop offset="1" stopColor="#061510" /></linearGradient></defs>
              <path d="M0 60V34Q100 -6 200 34V60Z" fill="url(#soil)" />
            </svg>
            <div className={`absolute bottom-[10.5%] left-1/2 h-[74%] origin-[50%_92%] transition-[transform,opacity] duration-1000 ${paused ? 'opacity-50' : ''}`} style={{ transform: `translateX(-50%) scale(${scale})`, aspectRatio: '200/240' }}>
              <Plant species={sp.id} g={g} stage={stages[sp.id]} sway={!paused} className="h-full w-full" />
            </div>
          </Dial>
        </div>

        <div className="text-center">
          <div className={`tnum text-[68px] font-semibold leading-none tracking-tighter transition-opacity short:text-[52px] ${paused ? 'opacity-40' : ''}`}>{time}</div>
          <div className="mt-2 flex h-5 items-center justify-center gap-2 text-xs text-white/45 short:mt-1">
            {a ? (
              <>
                <span className="h-2 w-2 rounded-full" style={{ background: tag.color }} />{tag.name}
                {a.note && <span className="max-w-[10rem] truncate">· {a.note}</span>}
                {a.deep && <span className="flex items-center gap-1 text-emerald-300/80">· <ShieldCheck size={12} /> Deep Focus</span>}
                {isPomo && <span className="tnum">· Round {pomo.round + 1}/{cfg.pomoEvery}</span>}
              </>
            ) : isPomo ? (
              <><Rounds done={onBreak && pomo.phase === 'long' ? cfg.pomoEvery : pomo.round} every={cfg.pomoEvery} />
                <span className="tnum flex items-center gap-1">{onBreak ? `${pomo.phase === 'long' ? 'Long' : 'Short'} break due` : <>Round {pomo.round + 1} of {cfg.pomoEvery} · <Coin size={12} /> about +{earn}{s.boosts > 0 && <span className="flex items-center gap-0.5 text-amber-300"><Zap size={11} fill="currentColor" />2×</span>}</>}</span></>
            ) : timer ? (
              <><Coin size={12} /> about +{earn} coins{s.boosts > 0 && <span className="flex items-center gap-0.5 text-amber-300"><Zap size={11} fill="currentColor" />2× boost</span>}</>
            ) : 'Stop any time after 10 min, then choose your trees'}
          </div>
        </div>

        {!a && (
          <div className="flex w-full max-w-sm flex-col gap-2.5 short:gap-2">
            <div className="flex gap-2.5">
              <button onClick={() => setSheet('tag')} className={`glass press flex h-12 min-w-0 flex-1 items-center gap-2.5 rounded-2xl text-sm short:h-11 ${isPomo ? 'px-3' : 'px-4'}`}>
                <span className="h-2.5 w-2.5 shrink-0 rounded-full" style={{ background: tag.color, boxShadow: `0 0 10px ${tag.color}` }} />
                <span className="flex-1 truncate text-left font-medium">{tag.name}</span>{!isPomo && <ChevronRight size={15} className="shrink-0 text-white/30" />}
              </button>
              {timer && (
                <button onClick={() => setSheet('species')} className="glass press flex h-12 min-w-0 flex-[1.35] items-center gap-2 rounded-2xl px-3 text-sm short:h-11">
                  <Plant species={sp.id} sway={false} lite className="h-8 w-7 shrink-0" />
                  <span className="flex-1 truncate text-left font-medium">{sp.name}</span>{!isPomo && <ChevronRight size={15} className="shrink-0 text-white/30" />}
                </button>
              )}
              {isPomo && <button onClick={() => setSheet('pomo')} aria-label="Pomodoro settings" className="glass press flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl text-white/70 short:h-11 short:w-11"><Timer size={18} /></button>}
            </div>
            <input value={note} onChange={(e) => setNote(e.target.value)} maxLength={60} placeholder="What are you growing toward?" enterKeyHint="done" onKeyDown={(e) => e.key === 'Enter' && e.target.blur()} className="glass h-12 w-full shrink-0 rounded-2xl px-4 text-sm outline-none placeholder:text-white/30 focus:border-emerald-300/40 short:h-11" />
          </div>
        )}
      </div>

      {a ? (
        <div className="flex items-center gap-3">
          <button onClick={() => { audio.unlock(); setSheet('sound'); }} aria-label="Sounds" className={`glass press flex h-14 w-14 shrink-0 items-center justify-center rounded-full ${anySound ? 'text-emerald-300' : ''}`}><Volume2 size={20} /></button>
          <button onClick={() => { togglePause(); haptic(8); }} disabled={!canPause} aria-label={paused ? 'Resume' : 'Pause'} className={`glass press flex h-14 w-14 shrink-0 items-center justify-center rounded-full disabled:opacity-30 ${paused ? 'text-amber-300' : ''}`}>{paused ? <Play size={20} /> : <Pause size={20} />}</button>
          {cancelLeft > 0
            ? <button onClick={() => { cancelSession(); haptic(8); }} className="press h-14 flex-1 rounded-full border border-white/10 bg-white/5 font-medium text-white/70">Cancel · {cancelLeft}s</button>
            : !timer && elapsed >= MIN_SW
              ? <button onClick={() => endFree()} className="cta h-14 flex-1 rounded-full font-semibold">Stop & plant</button>
              : <Hold onDone={() => (timer ? end(false, undefined, 'quit') : endFree(undefined, 'short'))}>Hold to give up</Hold>}
        </div>
      ) : (
        onBreak ? (
          <div className="mx-auto flex w-full max-w-sm shrink-0 gap-3">
            <button onClick={skipBreak} className="glass press flex h-[60px] items-center gap-1.5 rounded-full px-5 text-sm font-medium text-white/70 short:h-[52px]"><SkipForward size={16} /> Skip</button>
            <button onClick={takeBreak} className="cta flex h-[60px] flex-1 items-center justify-center gap-2 rounded-full text-lg font-semibold tracking-tight short:h-[52px]"><Coffee size={19} /> {pomo.phase === 'long' ? 'Long' : 'Short'} break · {planned / 60} min</button>
          </div>
        ) : (
          <button onClick={plant} className="cta mx-auto h-[60px] w-full max-w-sm shrink-0 rounded-full text-lg font-semibold tracking-tight short:h-[52px]">{isPomo ? `Focus · ${cfg.pomoWork} min` : timer ? `Plant · ${sp.min} min` : 'Start focusing'}</button>
        )
      )}

      <Sheet open={sheet === 'tag'} onClose={() => setSheet(null)} title="Focus on">
        <div className="flex flex-wrap gap-2">
          {s.tags.map((t) => (
            <span key={t.id} className={`flex h-11 items-center rounded-full border text-sm font-medium ${t.id === cfg.tag ? 'border-white/40 bg-white/10' : 'border-white/10 bg-white/5'}`}>
              <button onClick={() => { setSetting('tag', t.id); setSheet(null); }} className={`press flex h-full items-center gap-2 pl-4 ${isCustomTag(t.id) ? 'pr-1' : 'pr-4'}`}>
                <span className="h-2.5 w-2.5 rounded-full" style={{ background: t.color }} />{t.name}
              </button>
              {isCustomTag(t.id) && <button aria-label={`Remove ${t.name}`} onClick={() => removeTag(t.id)} className="press flex h-full items-center pl-1 pr-3 text-white/35"><X size={14} /></button>}
            </span>
          ))}
        </div>
        <form onSubmit={(e) => { e.preventDefault(); if (tagName.trim()) { addTag(tagName); setTagName(''); setSheet(null); } }} className="mt-5 flex gap-2">
          <input value={tagName} onChange={(e) => setTagName(e.target.value)} maxLength={16} placeholder="New tag" className="h-12 flex-1 rounded-2xl border border-white/10 bg-white/5 px-4 text-sm outline-none placeholder:text-white/30" />
          <button aria-label="Add tag" className="press flex h-12 w-12 items-center justify-center rounded-2xl bg-white/10"><Plus size={18} /></button>
        </form>
      </Sheet>

      <Sheet open={sheet === 'species'} onClose={() => setSheet(null)} title="Choose a tree">
        <p className="-mt-2 mb-4 text-sm text-white/45">{isPomo ? `Each ${cfg.pomoWork} min round grows one tree. Longer rounds unlock rarer trees.` : 'Each tree sets its own focus time. Rarer trees ask for longer.'}</p>
        <div className="grid grid-cols-3 gap-2.5">
          {[...s.owned].sort((x, y) => SP[x].min - SP[y].min).map((id) => {
            const locked = isPomo && SP[id].min > cfg.pomoWork;
            return (
            <button key={id} disabled={locked} onClick={() => { select(id); setSheet(null); haptic(6); }} className={`press flex flex-col items-center rounded-2xl border p-2 pb-3 disabled:opacity-35 ${id === sp.id ? 'border-emerald-300/60 bg-emerald-300/10' : 'border-white/10 bg-white/5'}`}>
              <Plant species={id} sway={false} lite className="h-20 w-full" />
              <span className="mt-1 w-full truncate text-xs font-medium">{SP[id].name}</span>
              <span className="tnum text-[11px] text-emerald-300">{locked ? `needs ${SP[id].min} min` : `${SP[id].min} min`}</span>
            </button>
            );
          })}
        </div>
        <button onClick={() => { setSheet(null); go('shop'); }} className="mt-5 flex w-full items-center justify-center gap-1 text-sm text-emerald-300">Unlock more in the Nursery <ChevronRight size={15} /></button>
      </Sheet>

      <Sheet open={sheet === 'pomo'} onClose={() => setSheet(null)} title="Pomodoro">
        <p className="-mt-2 mb-1 text-sm text-white/45">Focus in rounds with short breaks between them, and a longer break to finish each cycle. Every finished round grows a tree.</p>
        {[['pomoWork', 'Focus', 5, 90, 5], ['pomoShort', 'Short break', 1, 30, 1], ['pomoLong', 'Long break', 5, 45, 5]].map(([k, label, lo, hi, step]) => (
          <div key={k} className="flex items-center gap-4 border-b border-white/[.06] py-3"><span className="flex-1 text-sm font-medium">{label}</span><Stepper value={cfg[k]} min={lo} max={hi} step={step} unit="min" onChange={(v) => setSetting(k, v)} /></div>
        ))}
        <div className="flex items-center gap-4 border-b border-white/[.06] py-3"><span className="flex-1 text-sm font-medium">Long break after</span><Stepper value={cfg.pomoEvery} min={2} max={8} step={1} unit="rounds" onChange={(v) => setSetting('pomoEvery', v)} /></div>
        <div className="flex items-center gap-4 border-b border-white/[.06] py-3"><div className="flex-1"><div className="text-sm font-medium">Auto-start breaks</div><div className="mt-0.5 text-xs text-white/40">The break clock starts the moment a round ends.</div></div><Toggle on={cfg.pomoAutoBreak} onChange={(v) => setSetting('pomoAutoBreak', v)} /></div>
        <div className="flex items-center gap-4 border-b border-white/[.06] py-3"><div className="flex-1"><div className="text-sm font-medium">Auto-start next round</div><div className="mt-0.5 text-xs text-white/40">Only while the app is open, so a round never starts without you.</div></div><Toggle on={cfg.pomoAutoWork} onChange={(v) => setSetting('pomoAutoWork', v)} /></div>
        <button onClick={() => { resetPomo(); haptic(8); toast('Cycle reset · round 1'); setSheet(null); }} disabled={!pomo.round && pomo.phase === 'work'} className="press mt-5 flex w-full items-center justify-center gap-2 rounded-full border border-white/10 bg-white/5 py-3 text-sm font-medium disabled:opacity-35"><RotateCcw size={15} /> Reset cycle</button>
      </Sheet>

      <Sheet open={sheet === 'sound'} onClose={() => setSheet(null)} title="Soundscape">
        <p className="-mt-2 mb-3 text-sm text-white/45">Blend layers. They play while you focus.</p>
        {SOUNDS.map((x) => {
          const Icon = SOUND_ICON[x.id], has = s.ownedSounds.includes(x.id), v = has ? cfg.sounds[x.id] || 0 : 0;
          return (
            <label key={x.id} className="flex h-11 items-center gap-3">
              <Icon size={18} className={v ? 'text-emerald-300' : 'text-white/40'} />
              <span className={`w-32 text-sm ${has ? '' : 'text-white/45'}`}>{x.name}</span>
              {has
                ? <input type="range" min="0" max="1" step="0.05" value={v} onChange={(e) => { audio.unlock(); setSetting('sounds', { ...cfg.sounds, [x.id]: +e.target.value }); }} className="min-w-0 flex-1" />
                : <button onClick={() => unlockSound(x)} className="press ml-auto flex h-8 items-center gap-1.5 rounded-full bg-white/10 px-3 text-xs font-semibold"><Lock size={11} /><Coin size={12} />{x.price}</button>}
            </label>
          );
        })}
      </Sheet>

      <Overlay>
        {saver && a && !a.checkin && (
          <Saver species={sp.id} g={0.04 + 0.96 * Math.pow(progress, 1.3)} onWake={wake}
            label={timer ? `${Math.max(1, Math.ceil((planned - elapsed) / 60))} min left` : `${Math.floor(elapsed / 60)} min`}
            sub={paused ? 'Paused' : tag.name} />
        )}
        {a?.checkin && !result && <CheckIn ms={a.checkin.ms} species={sp.id} onLocked={fromLock} onLeft={fromApp} />}
        {s.harvest && !result && <Harvest h={s.harvest} owned={s.owned} streak={streak} onDone={harvest} />}
        {result && (result.session.ok
          ? <Done r={result} breakMin={doneMin} onClose={closeDone} onBreak={() => { setResult(null); setBrk(Date.now() + (cfg.breakMin * 60000) / SPEED); }} />
          : <Failed r={result} onClose={() => setResult(null)} />)}
        {pomo.until && !a && !result && <PomoBreak p={pomo} every={cfg.pomoEvery} now={now} onPause={() => { toggleBreakPause(); haptic(8); }} onSkip={skipBreak} />}
        {brk && <Break until={brk} onEnd={(natural) => { setBrk(null); if (natural && cfg.auto) { audio.unlock(); startSession(''); } }} />}
      </Overlay>
    </div>
  );
}
