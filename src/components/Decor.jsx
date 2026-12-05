// Garden decorations, drawn as small SVGs. Each has a width in island units (the island is 400 wide),
// a viewBox, and an anchor: the point of the picture that sits on the ground (flat items sit on their centre).
const STONE = '#8a9691', STONE_D = '#5f6b66', WOOD = '#8b5e3c', WOOD_D = '#5e3d27';

const ART = {
  stones: {
    w: 46, vb: [100, 50], ax: [50, 25],
    el: () => (
      <g>
        <ellipse cx="26" cy="20" rx="16" ry="8" fill={STONE_D} /><ellipse cx="26" cy="18" rx="16" ry="8" fill={STONE} />
        <ellipse cx="62" cy="30" rx="14" ry="7" fill={STONE_D} /><ellipse cx="62" cy="28" rx="14" ry="7" fill="#9aa6a1" />
        <ellipse cx="82" cy="14" rx="10" ry="5" fill={STONE_D} /><ellipse cx="82" cy="12.5" rx="10" ry="5" fill={STONE} />
      </g>
    ),
  },
  path: {
    w: 50, vb: [100, 50], ax: [50, 25],
    el: () => (
      <g>
        <path d="M50 3L97 25L50 47L3 25Z" fill="#b89f78" /><path d="M50 7L89 25L50 43L11 25Z" fill="#cdb68e" />
        <ellipse cx="38" cy="22" rx="6" ry="3" fill="#a48c66" /><ellipse cx="60" cy="30" rx="5" ry="2.5" fill="#a48c66" /><ellipse cx="57" cy="17" rx="3.5" ry="1.8" fill="#e2d2b0" />
      </g>
    ),
  },
  pond: {
    w: 118, vb: [120, 64], ax: [60, 32],
    el: (night) => (
      <g>
        <ellipse cx="60" cy="33" rx="57" ry="28" fill={STONE_D} />
        <ellipse cx="60" cy="31" rx="55" ry="26" fill="#8a9691" />
        <ellipse cx="60" cy="32" rx="48" ry="21" fill={night ? '#1e3a5f' : '#2b7a9b'} />
        <ellipse cx="60" cy="31" rx="44" ry="18" fill={night ? '#274b74' : '#4fb3cf'} opacity=".9" />
        <path d="M30 26q10 -4 20 0M66 38q10 -3 18 0" stroke="#e0f7ff" strokeWidth="1.4" fill="none" opacity=".55" strokeLinecap="round" />
        <g><ellipse cx="42" cy="36" rx="9" ry="4.2" fill="#22a06b" /><path d="M42 36l9 -1.5l-2 3z" fill={night ? '#274b74' : '#4fb3cf'} /><circle cx="41" cy="34" r="3.2" fill="#f9a8d4" /><circle cx="41" cy="33.2" r="1.6" fill="#fde68a" /></g>
        <g><ellipse cx="78" cy="26" rx="7.5" ry="3.5" fill="#16a34a" /><circle cx="79" cy="24.5" r="2.6" fill="#fbcfe8" /><circle cx="79" cy="24" r="1.2" fill="#fde68a" /></g>
      </g>
    ),
  },
  fairyring: {
    w: 70, vb: [100, 60], ax: [50, 32],
    el: (night) => (
      <g>
        {night && <ellipse cx="50" cy="32" rx="42" ry="20" fill="#c4b5fd" opacity=".22" />}
        {[0, 1, 2, 3, 4, 5, 6, 7].map((i) => {
          const t = (i / 8) * Math.PI * 2, x = 50 + Math.cos(t) * 38, y = 32 + Math.sin(t) * 17;
          return (
            <g key={i} transform={`translate(${x} ${y})`}>
              <rect x="-1.5" y="-6" width="3" height="6" rx="1.2" fill="#f5f0e6" />
              <path d="M-6 -5a6 5 0 0 1 12 0z" fill={i % 2 ? '#c4b5fd' : '#f9a8d4'} />
              <circle cx="-2" cy="-7" r=".9" fill="#fff" />
              {night && <circle cx="0" cy="-6" r="6" fill={i % 2 ? '#c4b5fd' : '#f9a8d4'} opacity=".35" />}
            </g>
          );
        })}
      </g>
    ),
  },
  fence: {
    w: 56, vb: [100, 70], ax: [50, 64],
    el: () => (
      <g>
        <rect x="4" y="34" width="92" height="5" rx="1.5" fill={WOOD_D} /><rect x="4" y="50" width="92" height="5" rx="1.5" fill={WOOD_D} />
        {[12, 31, 50, 69, 88].map((x) => <path key={x} d={`M${x - 6} 26L${x} 18L${x + 6} 26V64H${x - 6}Z`} fill="#f1e6d2" stroke="#c9b48a" strokeWidth="1" />)}
      </g>
    ),
  },
  bench: {
    w: 56, vb: [100, 70], ax: [50, 64],
    el: () => (
      <g>
        <rect x="16" y="44" width="5" height="20" rx="1.5" fill={WOOD_D} /><rect x="79" y="44" width="5" height="20" rx="1.5" fill={WOOD_D} />
        <rect x="10" y="40" width="80" height="7" rx="2" fill={WOOD} /><rect x="10" y="44" width="80" height="3" fill={WOOD_D} opacity=".5" />
        <rect x="14" y="20" width="72" height="6" rx="2" fill={WOOD} /><rect x="14" y="30" width="72" height="5" rx="2" fill={WOOD} />
        <rect x="18" y="20" width="4" height="22" fill={WOOD_D} /><rect x="78" y="20" width="4" height="22" fill={WOOD_D} />
      </g>
    ),
  },
  lantern: {
    w: 30, vb: [60, 120], ax: [30, 114],
    el: (night) => (
      <g>
        {night && <circle cx="30" cy="40" r="28" fill="#fde68a" opacity=".28" />}
        {night && <circle cx="30" cy="40" r="16" fill="#fef3c7" opacity=".35" />}
        <rect x="27.5" y="44" width="5" height="70" rx="2" fill="#3f3a36" />
        <ellipse cx="30" cy="114" rx="10" ry="3" fill="#3f3a36" />
        <path d="M30 18v6" stroke="#3f3a36" strokeWidth="2" />
        <ellipse cx="30" cy="40" rx="13" ry="16" fill={night ? '#fde68a' : '#fca5a5'} />
        <ellipse cx="30" cy="40" rx="13" ry="16" fill="none" stroke={night ? '#f59e0b' : '#ef4444'} strokeWidth="1" opacity=".6" />
        <path d="M18 34h24M17.5 40h25M18 46h24" stroke={night ? '#f59e0b' : '#ef4444'} strokeWidth=".8" opacity=".5" />
        <rect x="23" y="22" width="14" height="4" rx="1.5" fill="#3f3a36" /><rect x="23" y="54" width="14" height="4" rx="1.5" fill="#3f3a36" />
      </g>
    ),
  },
  flowerbed: {
    w: 52, vb: [100, 56], ax: [50, 44],
    el: () => (
      <g>
        <ellipse cx="50" cy="42" rx="46" ry="12" fill="#5b4033" /><ellipse cx="50" cy="38" rx="42" ry="10" fill="#6d4c3d" />
        {[[18, 34, '#f9a8d4'], [30, 28, '#fde68a'], [42, 33, '#f472b6'], [55, 27, '#c4b5fd'], [66, 34, '#fbcfe8'], [78, 29, '#fde68a'], [36, 40, '#c4b5fd'], [60, 41, '#f9a8d4'], [84, 37, '#f472b6']].map(([x, y, c], i) => (
          <g key={i}><path d={`M${x} ${y + 8}v-6`} stroke="#22a06b" strokeWidth="1.6" /><circle cx={x} cy={y} r="4.2" fill={c} /><circle cx={x} cy={y} r="1.5" fill="#fff7ed" /></g>
        ))}
      </g>
    ),
  },
  arch: {
    w: 66, vb: [100, 110], ax: [50, 104],
    el: () => (
      <g>
        <rect x="12" y="40" width="6" height="64" rx="2" fill="#e8dcc6" /><rect x="82" y="40" width="6" height="64" rx="2" fill="#e8dcc6" />
        <path d="M15 44C15 6 85 6 85 44" stroke="#e8dcc6" strokeWidth="6" fill="none" />
        <path d="M15 96C10 80 20 66 14 52C10 36 26 18 50 15C74 18 90 36 86 52C80 66 90 80 85 96" stroke="#22a06b" strokeWidth="5" fill="none" strokeLinecap="round" opacity=".9" />
        {[[14, 84], [17, 64], [14, 46], [26, 24], [42, 15], [58, 15], [74, 24], [86, 46], [83, 64], [86, 84]].map(([x, y], i) => (
          <g key={i}><circle cx={x} cy={y} r="5" fill={i % 3 === 1 ? '#fbcfe8' : '#f472b6'} /><circle cx={x} cy={y} r="2" fill={i % 3 === 1 ? '#f9a8d4' : '#db2777'} /></g>
        ))}
      </g>
    ),
  },
};

// Icon-size preview for trays and the Collection book.
export function DecorIcon({ id, night = false, className = 'h-12 w-12' }) {
  const a = ART[id];
  if (!a) return null;
  return <svg viewBox={`0 0 ${a.vb[0]} ${a.vb[1]}`} className={className} preserveAspectRatio="xMidYMid meet">{a.el(night)}</svg>;
}

// Placement box in island units for an item whose ground point is (x, y).
export function decorBox(id, x, y) {
  const a = ART[id], w = a.w, h = (w * a.vb[1]) / a.vb[0];
  return { left: x - (a.ax[0] / a.vb[0]) * w, top: y - (a.ax[1] / a.vb[1]) * h, w, h };
}

export default function Decor({ id, night = false, ...rest }) {
  const a = ART[id];
  if (!a) return null;
  return <svg viewBox={`0 0 ${a.vb[0]} ${a.vb[1]}`} {...rest}>{a.el(night)}</svg>;
}
