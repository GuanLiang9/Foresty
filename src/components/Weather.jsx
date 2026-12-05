import { useEffect, useMemo, useState } from 'react';
import { Sun, Moon, Sunrise, Sunset, CloudRain, CloudFog } from 'lucide-react';
import { weatherAt, describe } from '../lib/weather';
import { mulberry } from '../lib/util';

// Weather for "now", refreshed every minute. `?weather=rain|fog|clear&time=dawn|day|dusk|night` previews any mix.
export function useWeather() {
  const [now, setNow] = useState(Date.now());
  useEffect(() => { const t = setInterval(() => setNow(Date.now()), 60000); return () => clearInterval(t); }, []);
  return useMemo(() => {
    const w = weatherAt(now), q = new URLSearchParams(location.search);
    const kind = q.get('weather'), phase = q.get('time');
    return { ...w, ...(['rain', 'fog', 'clear'].includes(kind) ? { kind } : {}), ...(['dawn', 'day', 'dusk', 'night'].includes(phase) ? { phase } : {}) };
  }, [Math.floor(now / 60000)]);
}

const GLOW = {
  dawn: 'radial-gradient(60% 45% at 18% 30%, rgba(253,186,116,.28), transparent 70%), radial-gradient(70% 50% at 70% 20%, rgba(249,168,212,.16), transparent 70%)',
  day: 'radial-gradient(55% 45% at 80% 18%, rgba(254,240,138,.16), transparent 70%), radial-gradient(80% 55% at 40% 30%, rgba(125,211,252,.10), transparent 70%)',
  dusk: 'radial-gradient(60% 45% at 82% 30%, rgba(251,146,60,.24), transparent 70%), radial-gradient(70% 55% at 30% 20%, rgba(167,139,250,.18), transparent 70%)',
  night: 'radial-gradient(70% 55% at 50% 25%, rgba(30,58,138,.35), transparent 72%), radial-gradient(40% 30% at 82% 14%, rgba(224,231,255,.10), transparent 70%)',
};
const MASK = 'radial-gradient(ellipse 50% 50% at 50% 45%, #000 55%, transparent)';
const ORB = { dawn: [16, 32, '#fed7aa', 18], day: [78, 24, '#fef9c3', 16], dusk: [80, 30, '#fdba74', 18], night: [78, 22, '#e0e7ff', 12] };

// Behind the island: a soft sky glow, sun or moon, stars at night, fog banks. Never drawn over a plant.
export function WeatherSky({ w }) {
  const stars = useMemo(() => { const r = mulberry(7); return Array.from({ length: 22 }, () => [r() * 100, r() * 42, 0.6 + r() * 1.2, r() * 4]); }, []);
  const [ox, oy, oc, os] = ORB[w.phase];
  return (
    <div aria-hidden className="pointer-events-none absolute -inset-x-5 -top-8 bottom-0 -z-10 overflow-hidden" style={{ background: GLOW[w.phase], maskImage: MASK, WebkitMaskImage: MASK }}>
      {w.phase === 'night' && stars.map(([x, y, s, d], i) => <span key={i} className="twinkle absolute rounded-full bg-white" style={{ left: `${x}%`, top: `${y}%`, width: s, height: s, animationDelay: `${d}s`, opacity: 0.6 }} />)}
      {w.kind !== 'rain' && (
        <span className="absolute rounded-full" style={{ left: `${ox}%`, top: `${oy}%`, width: os, height: os, background: oc, boxShadow: `0 0 ${os * 2}px ${os / 2}px ${oc}66`, opacity: w.kind === 'fog' ? 0.45 : 0.85 }}>
          {w.phase === 'night' && <span className="absolute rounded-full" style={{ left: '30%', top: '-8%', width: '80%', height: '80%', background: '#0b1220' }} />}
        </span>
      )}
      {w.kind === 'rain' && <div className="absolute inset-x-0 top-0 h-1/2" style={{ background: 'linear-gradient(to bottom, rgba(148,163,184,.16), transparent)' }} />}
      {w.kind === 'fog' && (
        <>
          <div className="wx-fog absolute -left-1/4 top-[28%] h-24 w-[150%] rounded-full" style={{ background: 'radial-gradient(closest-side, rgba(226,232,240,.18), transparent)', '--t': '38s' }} />
          <div className="wx-fog absolute -left-1/4 top-[55%] h-28 w-[150%] rounded-full" style={{ background: 'radial-gradient(closest-side, rgba(226,232,240,.14), transparent)', '--t': '52s', animationDirection: 'reverse' }} />
        </>
      )}
    </div>
  );
}

// In front: thin rain streaks, a mist line along the island's foot, fireflies at night. Kept faint so every
// plant keeps its own colours.
export function WeatherFx({ w }) {
  const drops = useMemo(() => { const r = mulberry(11); return Array.from({ length: 26 }, () => [r() * 100, 1.1 + r() * 0.7, -r() * 2, 10 + r() * 10]); }, []);
  const flies = useMemo(() => { const r = mulberry(5); return Array.from({ length: 6 }, () => [15 + r() * 70, 35 + r() * 45, 9 + r() * 6, (r() - 0.5) * 40, -10 - r() * 25]); }, []);
  return (
    <div aria-hidden className="pointer-events-none absolute inset-0 overflow-hidden" style={{ zIndex: 200 }}>
      {w.kind === 'rain' && drops.map(([x, t, d, h], i) => <span key={i} className="wx-rain absolute top-0 w-px rounded-full" style={{ left: `${x}%`, height: h, '--t': `${t}s`, animationDelay: `${d}s`, background: 'linear-gradient(to bottom, transparent, rgba(224,242,254,.45))' }} />)}
      {w.kind === 'fog' && <div className="wx-fog absolute -inset-x-[10%] bottom-[2%] h-[16%]" style={{ background: 'radial-gradient(closest-side, rgba(226,232,240,.2), transparent)', '--t': '46s' }} />}
      {w.phase === 'night' && w.kind !== 'rain' && flies.map(([x, y, t, dx, dy], i) => <span key={i} className="firefly absolute h-1 w-1 rounded-full bg-amber-200" style={{ left: `${x}%`, top: `${y}%`, '--t': `${t}s`, '--dx': `${dx}px`, '--dy': `${dy}px`, animationDelay: `${-i * 1.7}s`, boxShadow: '0 0 6px 2px rgba(253,230,138,.6)' }} />)}
    </div>
  );
}

const PHASE_ICON = { dawn: Sunrise, day: Sun, dusk: Sunset, night: Moon };
export function WeatherChip({ w, on, onToggle }) {
  const Icon = w.kind === 'rain' ? CloudRain : w.kind === 'fog' ? CloudFog : PHASE_ICON[w.phase];
  return (
    <button onClick={onToggle} aria-pressed={on} title={on ? 'Hide weather' : 'Show weather'} className={`press flex h-9 items-center gap-1.5 rounded-full bg-white/5 px-3 text-xs ${on ? 'text-white/70' : 'text-white/30 line-through'}`}>
      <Icon size={14} />{describe(w)}
    </button>
  );
}
