// Seasonal plants: sold in the Nursery only while their season is open, then kept forever once owned.
// Seasons repeat every year. from/to are [month, day], inclusive, in the player's local time, and a
// season may run across New Year (winter). Changing a window here is all it takes; nothing is stored.
//
// Also here: species that only grow from surprise seeds (lib/seeds.js). They are never sold.
//
// Palette slots match data.js: a = light, b = mid, c = deep, t = trunk/stem, x = accent.

export const SEASONS = [
  { id: 'winter', name: 'Winter', from: [12, 1], to: [1, 31] },
  { id: 'spring', name: 'Spring', from: [3, 15], to: [4, 30] },
  { id: 'summer', name: 'Summer', from: [6, 1], to: [8, 31] },
  { id: 'autumn', name: 'Autumn', from: [9, 15], to: [11, 30] },
];

const P = (a, b, c, t, x) => ({ a, b, c, t, x });

export const SEASONAL_SPECIES = [
  { id: 'snowpine', season: 'winter', min: 30, name: 'Snowdrift Pine', kind: 'pine', snow: true, fall: '#ffffff', glow: '#bae6fd', price: 350, rarity: 'Seasonal', pal: P('#e0f2fe', '#7dd3fc', '#0369a1', '#5b4636', '#ffffff'), blurb: 'Only grows when the first snow comes.' },
  { id: 'hanami', season: 'spring', min: 35, name: 'Weeping Hanami', kind: 'willow', fall: '#fecdd3', price: 420, rarity: 'Seasonal', pal: P('#fff1f2', '#fecdd3', '#fb7185', '#4a3432', '#ffffff'), blurb: 'Cherry blossom season. Sit under it a while.' },
  { id: 'solstice', season: 'summer', min: 20, name: 'Solstice Sunflower', kind: 'flower', price: 300, rarity: 'Seasonal', pal: P('#fed7aa', '#fb923c', '#22c55e', '#15803d', '#451a03'), blurb: 'Tall, bright and only here for the summer.' },
  { id: 'ginkgo', season: 'autumn', min: 40, name: 'Golden Ginkgo', kind: 'round', dots: true, fall: '#fde047', glow: '#facc15', price: 380, rarity: 'Seasonal', pal: P('#fef08a', '#facc15', '#ca8a04', '#6b4f3d', '#fef9c3'), blurb: 'Turns gold all at once, then lets it go.' },
];

export const SEED_SPECIES = [
  { id: 'stardust', min: 60, name: 'Stardust Oak', kind: 'round', dots: true, seedOnly: true, exclusive: true, glow: '#a5b4fc', price: 0, rarity: 'Legendary', pal: P('#c7d2fe', '#818cf8', '#4338ca', '#3b2f4a', '#fde68a'), blurb: 'Grown from a seed that fell out of the sky.' },
];

const SEASON = Object.fromEntries(SEASONS.map((x) => [x.id, x]));
const MON = 'Jan Feb Mar Apr May Jun Jul Aug Sep Oct Nov Dec'.split(' ');
export const seasonDates = (id) => { const S = SEASON[id]; return `${S.from[1]} ${MON[S.from[0] - 1]} – ${S.to[1]} ${MON[S.to[0] - 1]}`; };

// The season's window that is open now, or else the next one: { open, a, b } (a inclusive, b exclusive, ms).
export function seasonWindow(id, now = Date.now()) {
  const S = SEASON[id], y = new Date(now).getFullYear();
  const wraps = S.to[0] < S.from[0];
  const at = (yr) => {
    const a = +new Date(yr, S.from[0] - 1, S.from[1]);
    const b = +new Date(yr + (wraps ? 1 : 0), S.to[0] - 1, S.to[1] + 1);
    return { a, b };
  };
  const w = [y - 1, y, y + 1].map(at).find((x) => x.b > now);
  return { ...w, open: now >= w.a };
}

export const inSeason = (sp, now = Date.now()) => !sp.season || seasonWindow(sp.season, now).open;

// "12 days", "5 hours", "1 day".
export function timeLeft(ms) {
  const h = Math.max(1, Math.ceil(ms / 36e5));
  if (h < 48) return `${h} hour${h === 1 ? '' : 's'}`;
  const d = Math.ceil(ms / 864e5);
  return `${d} day${d === 1 ? '' : 's'}`;
}
