import { useId } from 'react';
import { SP } from '../data';

// Every plant is drawn procedurally from a single growth value g (0 = seed, 1 = mature),
// so the same component animates a live session and renders a finished grove.
const cl = (x) => Math.max(0, Math.min(1, x));
const seg = (g, a, b) => 1 - Math.pow(1 - cl((g - a) / (b - a)), 3);
const Y = 222; // ground line in the 200×240 viewBox

const DEAD = { a: '#b3a48a', b: '#93846c', c: '#746753', t: '#5f5143', x: '#93846c' };
const GOLD = { a: '#fef3c7', b: '#fcd34d', c: '#f59e0b', x: '#fffbeb' };

const Sprout = ({ y, g, fill, o = 1, x = 100 }) => {
  const s = seg(g, 0, 0.16);
  return o > 0 && (
    <g transform={`translate(${x} ${y}) scale(${s})`} opacity={o}>
      <path d="M0 0C-4 -12 -18 -14 -22 -8C-16 0 -6 2 0 0Z" fill={fill} />
      <path d="M0 0C4 -14 20 -16 25 -9C18 0 7 3 0 0Z" fill={fill} opacity=".8" />
    </g>
  );
};

const Trunk = ({ g, h, pal, wMax = 9 }) => {
  const w = 2.5 + wMax * seg(g, 0.1, 1), t = Y - h;
  return <path d={`M${100 - w} ${Y}Q${100 - w * 0.45} ${Y - h * 0.5} ${100 - w * 0.35} ${t}L${100 + w * 0.35} ${t}Q${100 + w * 0.45} ${Y - h * 0.5} ${100 + w} ${Y}Z`} fill={pal.t} />;
};

const BLOBS = [[0, -4, 42, 'c'], [-32, 10, 27, 'c'], [32, 12, 27, 'c'], [-18, -22, 30, 'b'], [20, -20, 31, 'b'], [2, 2, 30, 'b'], [-8, -34, 22, 'a'], [16, -10, 15, 'a'], [-24, -4, 12, 'a']];
const DOTS = [[-20, -22], [10, -32], [28, -8], [-6, -4], [-36, 6], [36, 14], [4, -18], [-14, 12], [18, 8], [-30, -12]];

function Round({ g, pal, dead, dots, bloom }) {
  const h = 14 + 92 * seg(g, 0.03, 0.75), top = Y - h, k = dead ? 0.62 : 1;
  const l = 20 * seg(g, 0.42, 0.8), r = 18 * seg(g, 0.5, 0.85), d = seg(g, 0.75, 1);
  return (
    <>
      <Trunk g={g} h={h} pal={pal} />
      {g > 0.42 && <path d={`M100 ${top + h * 0.42}q-10 -4 -${l} -${l * 1.1}M100 ${top + h * 0.34}q10 -4 ${r} -${r * 1.1}`} stroke={pal.t} strokeWidth={2 + 3 * g} fill="none" strokeLinecap="round" />}
      <Sprout y={top + 2} g={g} fill={pal.a} o={1 - seg(g, 0.28, 0.48)} />
      <g transform={`translate(100 ${top - 14 * seg(g, 0.3, 1)})`}>
        <g className="leaf-breathe">
          {BLOBS.map(([x, y, rad, c], i) => {
            const s = seg(g, 0.2 + i * 0.045, 0.62 + i * 0.04) * k;
            return s > 0 && <circle key={i} cx={x * s} cy={y * s} r={rad * s} fill={pal[c]} />;
          })}
          {dots && !dead && d > 0 && DOTS.map(([x, y], i) => <circle key={i} cx={x} cy={y} r={3.4 * d} fill={pal.x} />)}
          {bloom && !dead && d > 0 && DOTS.slice(0, 8).map(([x, y], i) => (
            <g key={i} transform={`translate(${x} ${y}) scale(${d})`}>
              <circle r="6.5" fill={pal.x} />
              <path d="M-2.5 0a2.5 2.5 0 1 1 2.5 2.5M-5 1a5 5 0 0 0 9 -3" stroke="rgba(0,0,0,.28)" strokeWidth="1.4" fill="none" strokeLinecap="round" />
            </g>
          ))}
        </g>
      </g>
    </>
  );
}

const STAR = 'M0 -11L3 -3.5L11 -3.4L4.8 1.6L7 9.4L0 4.8L-7 9.4L-4.8 1.6L-11 -3.4L-3 -3.5Z';

function Pine({ g, pal, dead, snow, orn, lite }) {
  const h = 16 + 34 * seg(g, 0.03, 0.6), w = 2.5 + 4.5 * seg(g, 0.1, 1), k = dead ? 0.7 : 1;
  const tiers = [[50, 50, 'c'], [42, 46, 'b'], [33, 42, 'b'], [23, 38, 'a']], out = [];
  const deco = [], o = orn && !dead ? seg(g, 0.82, 1) : 0;
  let y = Y - h + 8, apex = y;
  tiers.forEach(([hw, th, c], i) => {
    const s = seg(g, 0.16 + i * 0.16, 0.5 + i * 0.16) * k;
    if (s <= 0) return;
    apex = y - th * s;
    if (o > 0) [-0.62, -0.08, 0.5].forEach((f, j) => {
      if (i === 3 && j !== 1) return;
      const cx = 100 + f * hw * s, cy = y - 4 - (j === 1 ? th * s * 0.22 : 0);
      deco.push(<circle key={`o${i}${j}`} cx={cx} cy={cy} r={4.6 * o} fill={(i + j) % 2 ? '#fcd34d' : pal.x} />);
      deco.push(<circle key={`h${i}${j}`} cx={cx - 1.4 * o} cy={cy - 1.4 * o} r={1.3 * o} fill="#fff" opacity=".7" />);
      if (!lite && i < 3) deco.push(<circle key={`l${i}${j}`} className="twinkle" style={{ animationDelay: `${(i * 3 + j) * 0.37}s` }} cx={100 + (f + 0.28) * hw * s * 0.9} cy={y - th * s * 0.34} r="2" fill="#fef9c3" />);
    });
    out.push(<path key={i} d={`M${100 - hw * s} ${y}L100 ${y - th * s}L${100 + hw * s} ${y}Z`} fill={pal[c]} stroke={pal[c]} strokeWidth={7 * s} strokeLinejoin="round" />);
    if (snow && !dead) {
      const sy = y - th * s * 0.56, sx = hw * s * 0.42;
      out.push(<path key={`s${i}`} d={`M${100 - sx} ${sy}L100 ${y - th * s}L${100 + sx} ${sy}Q100 ${sy + th * s * 0.14} ${100 - sx} ${sy}Z`} fill={pal.x} stroke={pal.x} strokeWidth={3 * s} strokeLinejoin="round" opacity=".92" />);
    }
    y -= th * s * 0.58;
  });
  return (
    <>
      <rect x={100 - w} y={Y - h} width={w * 2} height={h} rx={w * 0.4} fill={pal.t} />
      <Sprout y={Y - h + 2} g={g} fill={pal.a} o={1 - seg(g, 0.18, 0.36)} />
      <g className="leaf-breathe">{out}{deco}</g>
      {o > 0 && (
        <>
          {!lite && <circle cx="100" cy={apex - 2} r={16 * o} fill="#fde68a" opacity=".25" />}
          <path d={STAR} fill="#fde047" stroke="#f59e0b" strokeWidth="1.2" strokeLinejoin="round" transform={`translate(100 ${apex - 3}) scale(${o})`} />
          {[[56, 20, pal.x, '#fcd34d'], [132, 16, '#fcd34d', pal.x]].map(([x, sz, f, r], i) => (
            <g key={i} transform={`translate(${x} ${Y}) scale(${o})`}>
              <rect x="0" y={-sz} width={sz} height={sz} rx="2" fill={f} />
              <rect x={sz / 2 - 2} y={-sz} width="4" height={sz} fill={r} />
              <path d={`M${sz / 2} ${-sz}c-6 -6 -9 0 0 0c6 -6 9 0 0 0`} stroke={r} strokeWidth="2.4" fill="none" />
            </g>
          ))}
        </>
      )}
    </>
  );
}

function Flower({ g, pal, dead }) {
  const h = 14 + 110 * seg(g, 0.03, 0.8), top = Y - h, s = seg(g, 0.5, 1) * (dead ? 0.7 : 1), l = seg(g, 0.2, 0.6);
  return (
    <>
      <path d={`M100 ${Y}Q${100 - 12 * g} ${Y - h * 0.5} 100 ${top}`} stroke={pal.t} strokeWidth={3 + 2.5 * g} fill="none" strokeLinecap="round" />
      <path d="M0 0C-6 -14 -26 -16 -32 -8C-22 2 -8 4 0 0Z" fill={pal.c} transform={`translate(${100 - 5 * g} ${Y - h * 0.36}) scale(${l})`} />
      <path d="M0 0C6 -14 26 -16 32 -8C22 2 8 4 0 0Z" fill={pal.c} transform={`translate(${100 - 5 * g} ${Y - h * 0.56}) scale(${l * 0.85})`} />
      <Sprout y={top + 2} g={g} fill={pal.c} o={1 - seg(g, 0.4, 0.6)} />
      <g transform={`translate(100 ${top}) scale(${s}) rotate(${(1 - s) * -120})`}>
        <g className="leaf-breathe">
          {[...Array(14)].map((_, i) => <ellipse key={i} cy="-25" rx="8.5" ry="17" fill={i % 2 ? pal.a : pal.b} transform={`rotate(${(i * 360) / 14})`} />)}
          <circle r="15" fill={pal.x} />
          <circle r="9" fill="none" stroke="rgba(0,0,0,.28)" strokeWidth="8" strokeDasharray="1.5 3.5" />
        </g>
      </g>
    </>
  );
}

function Cactus({ g, pal }) {
  const h = 18 + 104 * seg(g, 0.03, 0.8), w = 9 + 11 * seg(g, 0.05, 0.8), top = Y - h, f = seg(g, 0.85, 1);
  const arm = (dir, y, s, up) => s > 0 && (
    <path d={`M${100 + dir * (w - 3)} ${y}h${dir * 20 * s}q${dir * 8 * s} 0 ${dir * 8 * s} -${8 * s}v-${up * s}`} stroke={pal.b} strokeWidth={13 * (0.45 + 0.55 * s)} fill="none" strokeLinecap="round" strokeLinejoin="round" />
  );
  return (
    <>
      {arm(-1, Y - h * 0.4, seg(g, 0.4, 0.75), 28)}
      {arm(1, Y - h * 0.56, seg(g, 0.55, 0.9), 22)}
      <path d={`M${100 - w} ${Y}V${top + w}A${w} ${w} 0 0 1 ${100 + w} ${top + w}V${Y}Z`} fill={pal.b} />
      <path d={`M${100 + w * 0.2} ${top + w * 0.25}A${w} ${w} 0 0 1 ${100 + w} ${top + w}V${Y}H${100 + w * 0.2}Z`} fill={pal.c} opacity=".45" />
      {[-0.5, 0, 0.5].map((k) => <line key={k} x1={100 + k * w} y1={top + w * 0.8} x2={100 + k * w} y2={Y - 4} stroke={pal.a} strokeWidth="1.6" strokeLinecap="round" strokeDasharray="1 7" opacity=".8" />)}
      {f > 0 && (
        <g transform={`translate(100 ${top + 1}) scale(${f})`}>
          {[0, 72, 144, 216, 288].map((r) => <ellipse key={r} cy="-7" rx="4.5" ry="7" fill={pal.x} transform={`rotate(${r})`} />)}
          <circle r="3.4" fill="#fde68a" />
        </g>
      )}
    </>
  );
}

function Bamboo({ g, pal, dead }) {
  const stalks = [[86, 150, 0], [102, 178, 0.08], [117, 120, 0.16]];
  return stalks.map(([x, H, d], i) => {
    const h = 10 + H * seg(g, 0.03 + d, 0.85 + d * 0.9), n = Math.floor(h / 26);
    return (
      <g key={i}>
        <rect x={x - 4.5} y={Y - h} width="9" height={h} rx="3.5" fill={i === 1 ? pal.b : pal.t} />
        {[...Array(n)].map((_, j) => <rect key={j} x={x - 5.5} y={Y - (j + 1) * 26} width="11" height="2.6" rx="1.3" fill={pal.c} />)}
        {[...Array(n)].map((_, j) => {
          const s = seg(g, 0.3 + j * 0.08, 0.6 + j * 0.08) * (dead ? 0.6 : 1), dir = (i + j) % 2 ? 1 : -1;
          return s > 0 && <path key={`l${j}`} d="M0 0C8 -10 24 -10 30 -4C22 2 8 3 0 0Z" fill={pal.a} transform={`translate(${x + dir * 4} ${Y - (j + 1) * 26}) scale(${dir * s} ${s}) rotate(-18)`} />;
        })}
      </g>
    );
  });
}

function Palm({ g, pal, dead }) {
  const h = 16 + 112 * seg(g, 0.03, 0.8), tx = 100 + 12 * seg(g, 0.2, 1), ty = Y - h, s = seg(g, 0.3, 1) * (dead ? 0.7 : 1);
  const fronds = [[14, 'c'], [-18, 'b'], [-50, 'a'], [-82, 'b']];
  return (
    <>
      <path d={`M97 ${Y}Q88 ${Y - h * 0.55} ${tx} ${ty}`} stroke={pal.t} strokeWidth={5 + 5 * g} fill="none" strokeLinecap="round" />
      <Sprout x={tx} y={ty} g={g} fill={pal.a} o={1 - seg(g, 0.3, 0.5)} />
      {s > 0 && (
        <g className="leaf-breathe">
          {[1, -1].map((d) => fronds.map(([r, c], i) => (
            <path key={`${d}${i}`} d="M0 0Q30 -26 68 8Q30 -8 0 0Z" fill={pal[c]} stroke={pal[c]} strokeWidth="5" strokeLinejoin="round" transform={`translate(${tx} ${ty}) scale(${d * s} ${s}) rotate(${r})`} />
          )))}
          <circle cx={tx - 5} cy={ty + 5} r={5 * s} fill={pal.x} />
          <circle cx={tx + 6} cy={ty + 6} r={5 * s} fill={pal.x} />
        </g>
      )}
    </>
  );
}

function Willow({ g, pal, dead }) {
  const h = 14 + 100 * seg(g, 0.03, 0.75), top = Y - h, s = seg(g, 0.25, 0.9) * (dead ? 0.65 : 1), L = seg(g, 0.45, 1);
  const xs = [-46, -34, -22, -10, 2, 14, 26, 38, 48];
  return (
    <>
      <Trunk g={g} h={h} pal={pal} wMax={8} />
      <Sprout y={top + 2} g={g} fill={pal.a} o={1 - seg(g, 0.25, 0.45)} />
      {s > 0 && (
        <g transform={`translate(100 ${top - 6})`}>
          <g className="leaf-breathe">
            {xs.map((x, i) => {
              const len = (44 + ((i * 37) % 30)) * L * s;
              return len > 0 && <path key={i} d={`M${x * s} ${-4 * s}q${i % 2 ? 3 : -3} ${len * 0.5} 0 ${len}`} stroke={i % 2 ? pal.a : pal.c} strokeWidth={5.5 * s} fill="none" strokeLinecap="round" />;
            })}
            <ellipse cy={-12 * s} rx={54 * s} ry={30 * s} fill={pal.b} />
            <ellipse cx={-10 * s} cy={-22 * s} rx={30 * s} ry={15 * s} fill={pal.a} opacity=".7" />
          </g>
        </g>
      )}
    </>
  );
}

const cap = (x, s, pal, glow) => s > 0 && (
  <g transform={`translate(${x} ${Y}) scale(${s})`}>
    {glow && <circle cy="-52" r="62" fill={`url(#${glow})`} />}
    <path d="M-7 0Q-9 -30 -6 -50L6 -50Q9 -30 8 0Z" fill={pal.t} />
    <path d="M-40 -46Q-40 -86 0 -86Q40 -86 40 -46Q0 -36 -40 -46Z" fill={pal.b} />
    <path d="M-40 -46Q0 -36 40 -46Q0 -53 -40 -46Z" fill={pal.c} />
    <circle cx="-16" cy="-64" r="6" fill={pal.a} />
    <circle cx="10" cy="-72" r="4.5" fill={pal.a} />
    <circle cx="20" cy="-56" r="3.5" fill={pal.a} />
  </g>
);

function Shroom({ g, pal, dead, uid, lite }) {
  const glow = !lite && !dead && uid;
  return (
    <>
      <defs>
        <radialGradient id={uid}><stop offset="0" stopColor={pal.x} stopOpacity=".5" /><stop offset="1" stopColor={pal.x} stopOpacity="0" /></radialGradient>
      </defs>
      {cap(66, 0.5 * seg(g, 0.45, 0.8), pal, glow)}
      {cap(138, 0.62 * seg(g, 0.6, 0.95), pal, glow)}
      {cap(100, 0.3 + 1.3 * seg(g, 0.03, 0.85), pal, glow)}
    </>
  );
}

const shard = (k, x, rot, s, h, w, pal) => s > 0 && (
  <g key={k} transform={`translate(${x} ${Y}) rotate(${rot}) scale(${s})`}>
    <path d={`M0 0L${-w} ${-h * 0.28}L0 ${-h}Z`} fill={pal.b} />
    <path d={`M0 0L${w} ${-h * 0.28}L0 ${-h}Z`} fill={pal.a} />
    <path d={`M0 0L${-w} ${-h * 0.28}L0 ${-h * 0.5}Z`} fill={pal.c} opacity=".6" />
  </g>
);

function Crystal({ g, pal, dead, uid, lite }) {
  return (
    <>
      <defs>
        <radialGradient id={uid}><stop offset="0" stopColor={pal.x} stopOpacity=".45" /><stop offset="1" stopColor={pal.x} stopOpacity="0" /></radialGradient>
      </defs>
      {!lite && !dead && <circle cx="100" cy="140" r={95 * seg(g, 0.3, 1)} fill={`url(#${uid})`} />}
      {shard(1, 84, -24, seg(g, 0.4, 0.8), 80, 14, pal)}
      {shard(2, 118, 22, seg(g, 0.5, 0.9), 96, 15, pal)}
      {shard(3, 72, -48, seg(g, 0.65, 1), 46, 10, pal)}
      {shard(4, 130, 46, seg(g, 0.7, 1), 50, 10, pal)}
      {shard(0, 100, 0, 0.12 + 0.88 * seg(g, 0.03, 0.8), 160, 22, pal)}
      <path d="M68 222l8 -9 12 3 10 -6 12 5 12 -3 10 10Z" fill={pal.t} />
    </>
  );
}

const HEART = 'M0 36C-30 14 -56 -4 -50 -28C-44 -52 -12 -54 0 -32C12 -54 44 -52 50 -28C56 -4 30 14 0 36Z';

const SPARK = 'M0 -7L1.6 -1.6L7 0L1.6 1.6L0 7L-1.6 1.6L-7 0L-1.6 -1.6Z';

function Heart({ g, pal, dead, orn, lite, uid }) {
  const h = 14 + 78 * seg(g, 0.03, 0.75), top = Y - h, s = seg(g, 0.25, 0.9) * (dead ? 0.65 : 1), d = seg(g, 0.75, 1), o = orn && !dead ? d : 0;
  return (
    <>
      {o > 0 && !lite && (
        <>
          <defs><radialGradient id={uid}><stop offset="0" stopColor={pal.b} stopOpacity=".6" /><stop offset="1" stopColor={pal.b} stopOpacity="0" /></radialGradient></defs>
          <circle className="halo-pulse" cx="100" cy={top - 26} r={92 * o} fill={`url(#${uid})`} />
          <g transform={`translate(100 ${top - 26})`}><g className="orbit">{[0, 72, 144, 216, 288].map((r, i) => <circle key={r} cx={Math.cos((r * Math.PI) / 180) * 70} cy={Math.sin((r * Math.PI) / 180) * 70} r={i % 2 ? 1.8 : 2.6} fill="#fef9c3" />)}</g></g>
        </>
      )}
      <Trunk g={g} h={h} pal={pal} wMax={7} />
      <Sprout y={top + 2} g={g} fill={pal.a} o={1 - seg(g, 0.25, 0.45)} />
      {s > 0 && (
        <g transform={`translate(100 ${top - 22 * s}) scale(${s})`}>
          <g className={o > 0 && !lite ? 'heartbeat' : 'leaf-breathe'}>
            {o > 0 && <path d={HEART} fill="none" stroke="#fcd34d" strokeWidth={5 * o} transform="scale(1.08)" />}
            <path d={HEART} fill={pal.c} />
            <path d={HEART} fill={pal.b} transform="translate(0 -4) scale(.8)" />
            <path d={HEART} fill={pal.a} transform="translate(-17 -24) scale(.3)" opacity=".85" />
            {!dead && d > 0 && [[-30, -14], [24, -26], [10, 6], [-8, -36], [34, -4]].map(([x, y], i) => <path key={i} d={HEART} fill={pal.x} transform={`translate(${x} ${y}) scale(${0.1 * d})`} />)}
            {o > 0 && [[-20, 4], [0, 14], [20, 2], [-36, -20], [38, -18]].map(([x, y], i) => <circle key={`p${i}`} cx={x} cy={y} r={2.6 * o} fill="#fffbeb" />)}
          </g>
          {o > 0 && <path d="M-16 -46L-10 -60L-3 -50L0 -64L3 -50L10 -60L16 -46Z" fill="#fcd34d" stroke="#f59e0b" strokeWidth="1.2" strokeLinejoin="round" transform={`scale(${o})`} />}
        </g>
      )}
      {o > 0 && !lite && [[46, 70, 0], [158, 84, 0.7], [62, 126, 1.3], [146, 40, 1.9], [100, 22, 2.4], [30, 110, 0.4], [172, 128, 1.6], [128, 16, 1]].map(([x, y, dl], i) => (
        <path key={`s${i}`} className="twinkle" style={{ animationDelay: `${dl}s` }} d={SPARK} transform={`translate(${x} ${y})`} fill="#fde68a" />
      ))}
    </>
  );
}

const CUP = 'M-11 0C-14 -10 -13 -20 -9 -25L-4.5 -16L0 -27L4.5 -16L9 -25C13 -20 14 -10 11 0C6 6 -6 6 -11 0Z';

function Tulip({ g, pal, dead }) {
  const k = dead ? 0.7 : 1;
  return (
    <>
      {[[-1, 76], [1, 66]].map(([dir, H], i) => {
        const s = seg(g, 0.1 + i * 0.1, 0.6 + i * 0.1);
        return s > 0 && <path key={i} d="M0 0C-6 -20 -4 -50 6 -70C4 -40 9 -20 11 0Z" fill={pal.c} transform={`translate(${100 + dir * 6} ${Y}) scale(${dir * s} ${(s * H) / 70})`} />;
      })}
      {[[82, 92, 0.1, pal.a], [118, 104, 0.18, pal.a], [100, 130, 0, pal.b]].map(([x, H, d, f], i) => {
        const h = 10 + H * seg(g, 0.03 + d, 0.75 + d), top = Y - h, fl = seg(g, 0.55 + d * 0.8, 1) * k;
        return (
          <g key={i}>
            <path d={`M100 ${Y}Q${(100 + x) / 2} ${Y - h * 0.5} ${x} ${top}`} stroke={pal.t} strokeWidth={3 + 1.5 * g} fill="none" strokeLinecap="round" />
            {fl > 0 && (
              <g transform={`translate(${x} ${top + 2}) scale(${fl})`}>
                <g className="leaf-breathe">
                  <path d={CUP} fill={f} />
                  <path d="M0 -27L4.5 -16L9 -25C12 -18 12 -8 9 0C4 4 -2 4 -4 2Z" fill={pal.x} opacity=".55" />
                </g>
              </g>
            )}
          </g>
        );
      })}
      <Sprout y={Y - 12} g={g} fill={pal.c} o={1 - seg(g, 0.2, 0.4)} />
    </>
  );
}

const BRACT = 'M0 0C-9 -10 -8 -30 0 -42C8 -30 9 -10 0 0Z';

function Poinsettia({ g, pal, dead }) {
  const p = seg(g, 0, 0.12), h = 34 + 46 * seg(g, 0.05, 0.7), cy = Y - h, s = seg(g, 0.35, 1) * (dead ? 0.7 : 1), l = seg(g, 0.15, 0.6);
  return (
    <>
      <path d={`M100 ${Y - 30}V${cy}`} stroke={pal.c} strokeWidth="4" strokeLinecap="round" />
      {l > 0 && [-150, -30, 150, 30, 90, -90].map((r) => <path key={r} d={BRACT} fill={pal.c} transform={`translate(100 ${cy}) rotate(${r}) scale(${l * 0.9})`} />)}
      <Sprout y={cy} g={g} fill={pal.c} o={1 - seg(g, 0.2, 0.4)} />
      {s > 0 && (
        <g transform={`translate(100 ${cy}) scale(${s})`}>
          <g className="leaf-breathe">
            {[...Array(8)].map((_, i) => <path key={i} d={BRACT} fill={pal.b} transform={`rotate(${i * 45 + 22})`} />)}
            {[...Array(6)].map((_, i) => <path key={`i${i}`} d={BRACT} fill={pal.a} transform={`rotate(${i * 60}) scale(.62)`} />)}
            {[[0, 0], [-4, -3], [4, -3], [-3, 4], [4, 3]].map(([x, y], i) => <circle key={i} cx={x} cy={y} r="2.6" fill={pal.x} />)}
          </g>
        </g>
      )}
      <g transform={`translate(100 ${Y}) scale(${p})`}>
        <path d="M-26 0L-30 -30H30L26 0Z" fill={pal.t} />
        <rect x="-33" y="-36" width="66" height="9" rx="3" fill={pal.t} />
        <rect x="-33" y="-36" width="66" height="3" rx="1.5" fill="#fff" opacity=".18" />
        <path d="M-29 -18H29" stroke="#fcd34d" strokeWidth="3" />
      </g>
    </>
  );
}

function Cane({ g, pal, dead }) {
  const h = 20 + 118 * seg(g, 0.03, 0.75), top = Y - h, r = 20 * seg(g, 0.55, 0.95), b = seg(g, 0.8, 1) * (dead ? 0.6 : 1);
  const d = `M100 ${Y}V${top}${r > 0 ? `a${r} ${r} 0 0 0 ${-2 * r} 0v${r * 0.5}` : ''}`;
  return (
    <>
      {[[-1, 0.2], [1, 0.3]].map(([dir, a]) => {
        const s = seg(g, a, a + 0.4);
        return s > 0 && <path key={dir} d="M0 0C6 -6 4 -18 10 -24C14 -16 20 -14 24 -10C16 -6 14 0 0 0Z" fill={pal.c} transform={`translate(${100 + dir * 6} ${Y}) scale(${dir * s} ${s})`} />;
      })}
      <path d={d} stroke={pal.a} strokeWidth="13" fill="none" strokeLinecap="round" />
      <path d={d} stroke={pal.b} strokeWidth="13" fill="none" strokeDasharray="7 9" opacity={dead ? 0.4 : 1} />
      <path d={d} stroke="#fff" strokeWidth="3" fill="none" strokeLinecap="round" opacity=".35" transform="translate(-3 0)" />
      {b > 0 && (
        <g transform={`translate(100 ${top + 18}) scale(${b})`}>
          <path d="M0 0C-8 -4 -20 2 -24 -6C-16 -12 -6 -8 0 0Z" fill={pal.c} />
          <path d="M0 0C8 -4 20 2 24 -6C16 -12 6 -8 0 0Z" fill={pal.c} />
          <circle cx="-3" cy="2" r="4" fill={pal.x} />
          <circle cx="4" cy="1" r="4" fill={pal.x} />
          <circle cx="0" cy="-4" r="4" fill={pal.x} />
        </g>
      )}
    </>
  );
}

const KIND = { round: Round, pine: Pine, flower: Flower, cactus: Cactus, bamboo: Bamboo, palm: Palm, willow: Willow, shroom: Shroom, crystal: Crystal, heart: Heart, tulip: Tulip, poinsettia: Poinsettia, cane: Cane };
const FALL = [[56, 0], [138, 1.4], [92, 2.6], [120, 3.7], [70, 4.6], [150, 5.6]];
const STARS = [[48, 72, 0], [154, 62, 0.6], [100, 26, 1.2], [36, 132, 1.7], [166, 124, 0.9]];

// Evolution stages (see lib/evolution.js). Stage 0 is the plant exactly as it always looked. Each later stage
// changes the plant itself (fuller canopy, more blooms, extra stems, tiers, caps or shards) in the species' own
// palette, plus a light touch of effects: a soft glow, then a few sparkles, then (Ancient, big view only) rays.
// A pink plant stays pink at every stage.
const hex = (c) => { const h = c.replace('#', ''); const f = h.length === 3 ? h.split('').map((x) => x + x).join('') : h; return [0, 2, 4].map((i) => parseInt(f.slice(i, i + 2), 16)); };
export const tint = (c, w) => `#${hex(c).map((v) => Math.round(v + (255 - v) * w).toString(16).padStart(2, '0')).join('')}`;
export const glowOf = (sp, golden) => (golden ? GOLD.b : sp.glow || sp.pal.b);

const Bud = ({ x, y, k = 1, fill, mid = '#fef3c7' }) => (
  <g transform={`translate(${x} ${y}) scale(${k})`}>
    {[0, 72, 144, 216, 288].map((r) => <ellipse key={r} cy="-3.6" rx="2.8" ry="3.8" fill={fill} transform={`rotate(${r})`} />)}
    <circle r="1.9" fill={mid} />
  </g>
);
const tri = (x, y, hw, h, fill, sw = 6) => <path d={`M${x - hw} ${y}L${x} ${y - h}L${x + hw} ${y}Z`} fill={fill} stroke={fill} strokeWidth={sw} strokeLinejoin="round" />;
const stem = (x0, x1, top, c, w = 3.5) => <path d={`M${x0} ${Y}Q${(x0 + x1) / 2} ${(Y + top) / 2} ${x1} ${top}`} stroke={c} strokeWidth={w} fill="none" strokeLinecap="round" />;

// Shape changes per plant kind. back = drawn behind the plant, front = in front. e = stage (1..3).
const EVO = {
  round: (e, pal, bl) => ({
    back: <g transform="translate(100 102)">
      {e > 0 && [[-48, 16, 21], [48, 18, 21]].map(([x, y, r], i) => <circle key={i} cx={x} cy={y} r={r} fill={pal.c} />)}
      {e > 2 && [[0, -48, 26, 'b'], [-30, -38, 18, 'a'], [32, -36, 17, 'a']].map(([x, y, r, c], i) => <circle key={`t${i}`} cx={x} cy={y} r={r} fill={pal[c]} />)}
    </g>,
    front: <g transform="translate(100 102)">
      {e > 0 && [[-46, 8, 9, 'b'], [46, 10, 9, 'b']].map(([x, y, r, c], i) => <circle key={i} cx={x} cy={y} r={r} fill={pal[c]} opacity=".9" />)}
      {e > 1 && [[-38, 20], [-14, -30], [20, -38], [40, 0], [-2, 22], [28, 26], [-28, -10]].slice(0, e > 2 ? 7 : 4).map(([x, y], i) => <Bud key={`b${i}`} x={x} y={y} k={1.1} fill={i % 2 ? bl : tint(bl, 0.45)} />)}
      {e > 2 && [[-34, 30], [36, 34], [-6, 40]].map(([x, y], i) => <g key={`h${i}`}><path d={`M${x} ${y - 10}v12`} stroke={pal.t} strokeWidth="1.4" /><Bud x={x} y={y + 4} k={0.9} fill={tint(bl, 0.3)} /></g>)}
    </g>,
  }),
  pine: (e, pal, bl) => ({
    back: <>
      {e > 0 && <>{tri(66, 196, 16, 30, pal.c)}{tri(134, 196, 16, 30, pal.c)}</>}
      {e > 2 && tri(100, 66, 15, 26, pal.a, 5)}
    </>,
    front: <>
      {e > 1 && [[78, 146], [122, 140], [88, 118], [112, 112], [96, 92], [106, 162], [84, 170]].slice(0, e > 2 ? 7 : 4).map(([x, y], i) => <circle key={i} cx={x} cy={y} r="4" fill={i % 2 ? tint(bl, 0.35) : pal.x} />)}
      {e > 2 && <path d={STAR} fill={tint(bl, 0.55)} stroke={bl} strokeWidth="1.2" strokeLinejoin="round" transform="translate(100 38) scale(.8)" />}
    </>,
  }),
  flower: (e, pal) => ({
    back: <>
      {e > 0 && <g transform="translate(100 98)">{[...Array(16)].map((_, i) => <ellipse key={i} cy="-33" rx="7" ry="15" fill={pal.b} opacity=".85" transform={`rotate(${(i * 360) / 16 + 11})`} />)}</g>}
      {e > 1 && stem(100, 70, 150, pal.t, 3)}
      {e > 2 && stem(100, 134, 166, pal.t, 3)}
    </>,
    front: <>
      {e > 1 && <g transform="translate(70 150) scale(.36)">{[...Array(12)].map((_, i) => <ellipse key={i} cy="-25" rx="8.5" ry="17" fill={i % 2 ? pal.a : pal.b} transform={`rotate(${i * 30})`} />)}<circle r="15" fill={pal.x} /></g>}
      {e > 2 && <g transform="translate(134 166) scale(.3)">{[...Array(12)].map((_, i) => <ellipse key={i} cy="-25" rx="8.5" ry="17" fill={i % 2 ? pal.a : pal.b} transform={`rotate(${i * 30})`} />)}<circle r="15" fill={pal.x} /></g>}
    </>,
  }),
  tulip: (e, pal) => {
    const cups = [[66, 152, pal.b, 0.8], [134, 146, pal.a, 0.85], [50, 176, pal.a, 0.65], [150, 172, pal.b, 0.7]].slice(0, e > 2 ? 4 : e > 0 ? 2 : 0);
    return {
      back: <>{cups.map(([x, y], i) => <g key={i}>{stem(100 + (x < 100 ? -6 : 6), x, y, pal.t, 3)}</g>)}
        {e > 1 && [[-1, 54, 84], [1, 52, 116]].map(([dir, H, x], i) => <path key={`l${i}`} d="M0 0C-6 -20 -4 -50 6 -70C4 -40 9 -20 11 0Z" fill={pal.c} opacity=".9" transform={`translate(${x} ${Y}) scale(${dir} ${H / 70})`} />)}</>,
      front: <>{cups.map(([x, y, f, k], i) => <g key={i} transform={`translate(${x} ${y + 2}) scale(${k})`}><path d={CUP} fill={f} /><path d="M0 -27L4.5 -16L9 -25C12 -18 12 -8 9 0C4 4 -2 4 -4 2Z" fill={pal.x} opacity=".55" /></g>)}
        {e > 1 && [[72, 218], [128, 219], [92, 221]].map(([x, y], i) => <Bud key={`b${i}`} x={x} y={y} k={0.8} fill={i % 2 ? pal.a : pal.b} />)}</>,
    };
  },
  cactus: (e, pal) => ({
    back: <>
      {e > 0 && <path d={`M${100 - 17} ${Y - 92}h-16q-7 0 -7 -7v-18`} stroke={pal.b} strokeWidth="11" fill="none" strokeLinecap="round" strokeLinejoin="round" />}
      {e > 2 && <g><path d={`M${150 - 11} ${Y}V${Y - 38}A11 11 0 0 1 ${150 + 11} ${Y - 38}V${Y}Z`} fill={pal.b} /><path d={`M${150 + 2} ${Y - 46}A11 11 0 0 1 ${150 + 11} ${Y - 38}V${Y}H${150 + 2}Z`} fill={pal.c} opacity=".45" /><path d={`M139 ${Y - 22}h-6q-4 0 -4 -4v-8`} stroke={pal.b} strokeWidth="7" fill="none" strokeLinecap="round" /></g>}
    </>,
    front: <>
      {e > 1 && [[60, 127], [140, 116], [60, 98]].slice(0, e > 2 ? 3 : 2).map(([x, y], i) => <g key={i} transform={`translate(${x} ${y}) scale(.7)`}>{[0, 72, 144, 216, 288].map((r) => <ellipse key={r} cy="-7" rx="4.5" ry="7" fill={pal.x} transform={`rotate(${r})`} />)}<circle r="3.4" fill="#fde68a" /></g>)}
      {e > 2 && [[86, 106], [114, 104]].map(([x, y], i) => <g key={`c${i}`} transform={`translate(${x} ${y}) scale(.6)`}>{[0, 72, 144, 216, 288].map((r) => <ellipse key={r} cy="-7" rx="4.5" ry="7" fill={pal.x} transform={`rotate(${r})`} />)}<circle r="3.4" fill="#fde68a" /></g>)}
      {e > 2 && <g transform={`translate(150 ${Y - 49}) scale(.55)`}>{[0, 72, 144, 216, 288].map((r) => <ellipse key={r} cy="-7" rx="4.5" ry="7" fill={pal.x} transform={`rotate(${r})`} />)}</g>}
    </>,
  }),
  bamboo: (e, pal) => {
    const extra = [[70, 104], [132, 140], [56, 70]].slice(0, e);
    return {
      back: <>{extra.map(([x, H], i) => <g key={i}><rect x={x - 4} y={Y - H} width="8" height={H} rx="3" fill={i % 2 ? pal.t : pal.b} opacity=".95" />{[...Array(Math.floor(H / 26))].map((_, j) => <rect key={j} x={x - 5} y={Y - (j + 1) * 26} width="10" height="2.4" rx="1.2" fill={pal.c} />)}</g>)}</>,
      front: <>{extra.map(([x, H], i) => [0, 1].map((j) => <path key={`${i}${j}`} d="M0 0C8 -10 24 -10 30 -4C22 2 8 3 0 0Z" fill={pal.a} transform={`translate(${x} ${Y - H + 6 + j * 20}) scale(${j ? -0.8 : 0.8} .8) rotate(-18)`} />))}
        {e > 2 && [[102, 40], [86, 70]].map(([x, y], i) => <path key={`t${i}`} d="M0 0C8 -10 24 -10 30 -4C22 2 8 3 0 0Z" fill={pal.a} transform={`translate(${x} ${y}) scale(${i ? -1 : 1} 1) rotate(-30)`} />)}</>,
    };
  },
  palm: (e, pal) => ({
    back: <>
      {e > 0 && [1, -1].map((d) => <path key={d} d="M0 0Q30 -26 68 8Q30 -8 0 0Z" fill={pal.c} stroke={pal.c} strokeWidth="5" strokeLinejoin="round" transform={`translate(112 94) scale(${d * 0.95} .95) rotate(-108)`} />)}
      {e > 2 && <><path d={`M60 ${Y}Q56 ${Y - 30} 62 ${Y - 52}`} stroke={pal.t} strokeWidth="5" fill="none" strokeLinecap="round" />{[1, -1].map((d) => [-10, -50].map((r) => <path key={`${d}${r}`} d="M0 0Q30 -26 68 8Q30 -8 0 0Z" fill={pal.b} transform={`translate(62 ${Y - 52}) scale(${d * 0.42} .42) rotate(${r})`} />))}</>}
    </>,
    front: <>{e > 1 && [[104, 104], [120, 104], [112, 108]].map(([x, y], i) => <circle key={i} cx={x} cy={y} r="5" fill={pal.x} />)}</>,
  }),
  willow: (e, pal, bl) => ({
    back: <g transform="translate(100 102)">
      {e > 0 && [-62, -56, 56, 62].map((x, i) => <path key={i} d={`M${x} -2q${i % 2 ? 3 : -3} 26 0 ${54 + (i % 2) * 10}`} stroke={i % 2 ? pal.a : pal.c} strokeWidth="5" fill="none" strokeLinecap="round" />)}
      {e > 2 && <ellipse cy="-34" rx="36" ry="18" fill={pal.a} />}
    </g>,
    front: <g transform="translate(100 102)">
      {e > 1 && [[-46, 34], [-22, 44], [2, 38], [26, 46], [48, 30], [-34, 56], [14, 58]].slice(0, e > 2 ? 7 : 4).map(([x, y], i) => <Bud key={i} x={x} y={y} k={0.95} fill={i % 2 ? tint(bl, 0.4) : bl} />)}
    </g>,
  }),
  shroom: (e, pal) => ({
    back: <>{e > 0 && cap(42, 0.32, pal)}{e > 1 && cap(162, 0.36, pal)}</>,
    front: <>{e > 2 && cap(80, 0.26, pal)}{e > 2 && cap(122, 0.22, pal)}</>,
  }),
  crystal: (e, pal) => ({
    back: <>{e > 0 && shard('e1', 58, -64, 0.7, 50, 10, pal)}{e > 1 && shard('e2', 144, 62, 0.75, 54, 10, pal)}</>,
    front: <>{e > 1 && shard('e4', 90, -8, 0.4, 60, 9, pal)}{e > 2 && shard('e3', 126, 20, 0.55, 140, 16, pal)}</>,
  }),
  heart: (e, pal, bl) => ({
    back: <>{e > 0 && [[56, 120, 0.36], [144, 116, 0.36]].map(([x, y, k], i) => <path key={i} d={HEART} fill={pal.b} transform={`translate(${x} ${y}) scale(${k})`} />)}</>,
    front: <>
      {e > 1 && [[70, 140], [100, 150], [130, 138]].map(([x, y], i) => <g key={i}><path d={`M${x} ${y - 14}v10`} stroke={pal.t} strokeWidth="1.2" /><path d={HEART} fill={i % 2 ? pal.x : tint(bl, 0.3)} transform={`translate(${x} ${y}) scale(.12)`} /></g>)}
      {e > 2 && [[84, 52, 0.16], [100, 44, 0.2], [116, 52, 0.16]].map(([x, y, k], i) => <path key={`c${i}`} d={HEART} fill={i === 1 ? pal.c : pal.b} transform={`translate(${x} ${y}) scale(${k})`} />)}
    </>,
  }),
  poinsettia: (e, pal) => ({
    back: <>{e > 0 && <g transform="translate(100 142)">{[...Array(8)].map((_, i) => <path key={i} d={BRACT} fill={pal.c} transform={`rotate(${i * 45}) scale(1.25)`} />)}</g>}</>,
    front: <>{[[62, 186, 0.42], [140, 182, 0.38]].slice(0, e > 2 ? 2 : e > 1 ? 1 : 0).map(([x, y, k], i) => <g key={i} transform={`translate(${x} ${y}) scale(${k})`}>{[...Array(8)].map((_, j) => <path key={j} d={BRACT} fill={pal.b} transform={`rotate(${j * 45 + 22})`} />)}<circle r="4" fill={pal.x} /></g>)}</>,
  }),
  cane: (e, pal) => {
    const c = (x, h, r, k) => { const d = `M${x} ${Y}V${Y - h}a${r} ${r} 0 0 1 ${2 * r} 0v${r * 0.5}`; return <g key={k}><path d={d} stroke={pal.a} strokeWidth="9" fill="none" strokeLinecap="round" /><path d={d} stroke={pal.b} strokeWidth="9" fill="none" strokeDasharray="5 7" /></g>; };
    return {
      back: <>{e > 0 && c(118, 84, 13, 1)}{e > 2 && c(70, 64, 11, 2)}</>,
      front: <>{e > 1 && [[112, 196], [88, 204]].map(([x, y], i) => <g key={i} transform={`translate(${x} ${y})`}><path d="M0 0C-8 -4 -20 2 -24 -6C-16 -12 -6 -8 0 0Z" fill={pal.c} /><path d="M0 0C8 -4 20 2 24 -6C16 -12 6 -8 0 0Z" fill={pal.c} /><circle r="3.5" fill={pal.x} /></g>)}</>,
    };
  },
};

const SPARKS = [[52, 96, 0], [150, 82, 0.7], [100, 30, 1.3], [38, 150, 0.4], [164, 142, 1.1], [70, 54, 1.8]];
const BUDS = [[64, 223, 1], [138, 225, 0.9], [80, 230, 0.75], [124, 230, 0.8], [48, 228, 0.65], [154, 229, 0.7]];

// Light effects, kept small: glow (Flourishing), + 3 sparkles and ground blossoms (Radiant),
// + more of both, pulse and rays on the big single-plant view only (Ancient).
function Aura({ stage, glow, uid, lite }) {
  const r = [0, 70, 82, 96][stage], o = [0, 0.28, 0.36, 0.46][stage], light = tint(glow, 0.35);
  return (
    <>
      <defs>
        <radialGradient id={`${uid}a`}><stop offset="0" stopColor={light} stopOpacity={o} /><stop offset=".55" stopColor={glow} stopOpacity={o * 0.35} /><stop offset="1" stopColor={glow} stopOpacity="0" /></radialGradient>
        {stage > 2 && !lite && <linearGradient id={`${uid}r`} x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor={light} stopOpacity="0" /><stop offset="1" stopColor={light} stopOpacity=".32" /></linearGradient>}
      </defs>
      {stage > 2 && !lite && (
        <g transform="translate(100 118)"><g className="rays-spin">
          {[...Array(8)].map((_, i) => <path key={i} d="M-4 -110L4 -110L0 0Z" fill={`url(#${uid}r)`} transform={`rotate(${i * 45})`} />)}
        </g></g>
      )}
      <circle className={stage > 2 && !lite ? 'halo-pulse' : undefined} cx="100" cy="124" r={r} fill={`url(#${uid}a)`} />
    </>
  );
}

function Flourish({ stage, glow, lite }) {
  if (stage < 2) return null;
  const light = tint(glow, 0.55), bud = tint(glow, 0.2);
  return (
    <>
      {BUDS.slice(0, stage > 2 ? 6 : 3).map(([x, y, k], i) => <Bud key={`b${i}`} x={x} y={y} k={k * 0.9} fill={i % 2 ? bud : light} />)}
      {SPARKS.slice(0, stage > 2 ? 6 : 3).map(([x, y, d], i) => (
        <path key={`s${i}`} className={!lite || i < 2 ? 'twinkle' : undefined} style={{ animationDelay: `${d}s` }} d={SPARK} fill={i % 3 ? light : '#ffffff'} transform={`translate(${x} ${y}) scale(${0.8 + (i % 2) * 0.25})`} />
      ))}
    </>
  );
}

export default function Plant({ species, g = 1, dead = false, golden = false, sway = true, lite = false, stage = 0, ...rest }) {
  const sp = SP[species] || SP.oak, K = KIND[sp.kind], uid = `p${useId().replace(/[^a-z0-9]/gi, '')}`;
  const pal = dead ? DEAD : golden ? { ...sp.pal, ...GOLD } : sp.pal;
  const lvl = dead ? 0 : Math.max(0, Math.min(3, stage | 0)), fade = lvl ? cl((g - 0.85) / 0.15) : 0, st = lvl * fade, glow = glowOf(sp, golden);
  const evo = fade > 0 && EVO[sp.kind] ? EVO[sp.kind](lvl, pal, glow) : null;
  return (
    <svg viewBox="0 0 200 240" overflow="visible" data-stage={fade > 0 ? lvl : undefined} {...rest}>
      {fade > 0 && <g opacity={fade}><Aura stage={lvl} glow={glow} uid={uid} lite={lite} /></g>}
      {lvl > 2 && !lite && <defs><filter id={`${uid}f`} x="-30%" y="-30%" width="160%" height="160%"><feDropShadow dx="0" dy="0" stdDeviation="3" floodColor={tint(glow, 0.2)} floodOpacity=".7" /></filter></defs>}
      <g className={sway && !dead ? 'plant-sway' : undefined} style={{ transformOrigin: '100px 222px' }} transform={dead ? 'rotate(6 100 222)' : undefined}>
        <g transform={st ? `translate(100 ${Y}) scale(${1 + 0.03 * st}) translate(-100 -${Y})` : undefined} filter={lvl > 2 && !lite ? `url(#${uid}f)` : undefined}>
          {evo && <g opacity={fade}>{evo.back}</g>}
          <K g={dead ? Math.max(g, 0.3) : g} pal={pal} dead={dead} uid={uid} lite={lite} dots={sp.dots} snow={sp.snow} orn={sp.orn} bloom={sp.bloom} />
          {evo && <g opacity={fade}>{evo.front}</g>}
        </g>
      </g>
      {fade > 0 && <g opacity={fade}><Flourish stage={lvl} glow={glow} lite={lite} /></g>}
      {sp.fall && !lite && !dead && g > 0.9 && FALL.map(([x, d], i) => (
        <g key={`f${i}`} transform={`translate(${x} ${sp.kind === 'heart' ? 170 : 60})`}>
          {sp.kind === 'heart'
            ? <path className="rise-up" style={{ animationDelay: `${d}s` }} d={HEART} transform="scale(.1)" opacity="0" fill={sp.fall} />
            : <ellipse className="petal-fall" style={{ animationDelay: `${d}s` }} rx="3.2" ry="2" opacity="0" fill={sp.fall} />}
        </g>
      ))}
      {golden && !dead && g > 0.9 && STARS.map(([x, y, d], i) => (
        <path key={i} className="twinkle" style={{ animationDelay: `${d}s` }} d="M0 -7L1.6 -1.6L7 0L1.6 1.6L0 7L-1.6 1.6L-7 0L-1.6 -1.6Z" transform={`translate(${x} ${y})`} fill="#fffbeb" />
      ))}
    </svg>
  );
}
