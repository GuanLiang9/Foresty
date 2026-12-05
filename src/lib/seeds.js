// Surprise seeds. Finishing a focus or Pomodoro session has a small chance to drop a seed, which waits in
// the Seed pouch (Nursery) until you plant it. Seeds are never sold and cannot be bought with coins.
//
// Fairness:
//  - All odds live here, and the Nursery shows them.
//  - Signed in, the roll happens on the server (api/seeds.js): it is a keyed hash of (account, session),
//    stored the first time, so asking again returns the same answer. Sessions may not overlap, so the only
//    way to get more rolls is to focus for longer.
//  - Signed out, the device rolls once when the session is saved; the result is saved with it.
//
// rollSeed is pure, so the server and the device use the very same rules.

export const SEED_MIN_MIN = 10; // sessions shorter than this never drop a seed
// Drop chance grows with the session: 25 min = 8%, 60 min = 15%, 2 h+ = 25%.
export const DROP = { base: 0.03, perMin: 0.002, max: 0.25 };
// Once a seed drops, its tier. Weights add up to 100.
export const TIERS = [
  { id: 'common', name: 'Common', weight: 75, color: '#86efac' },
  { id: 'rare', name: 'Rare', weight: 21, color: '#67e8f9' },
  { id: 'legendary', name: 'Legendary', weight: 4, color: '#fcd34d' },
];
// What each tier can grow into, picked evenly. Soulmate, event and seasonal plants are never in a seed.
export const POOLS = {
  common: ['sun', 'cactus', 'tulip', 'blossom', 'bamboo', 'cane'],
  rare: ['palm', 'maple', 'sakura', 'roses', 'poinsettia', 'willow', 'shroom', 'fairy', 'yule', 'aurora'],
  legendary: ['prism', 'quartz', 'spirit', 'stardust'],
};
// Planting a seed of a plant you already own pays these coins instead.
export const SEED_COINS = { common: 40, rare: 120, legendary: 400 };
export const MAX_SEEDS = 200; // pouch cap, so a synced doc stays small
export const MAX_USED = 2000;

export const TIER = Object.fromEntries(TIERS.map((t) => [t.id, t]));
export const dropChance = (minutes) => (minutes < SEED_MIN_MIN ? 0 : Math.min(DROP.max, DROP.base + DROP.perMin * minutes));
export const tierOdds = (id) => TIER[id].weight / TIERS.reduce((n, t) => n + t.weight, 0);

// u1, u2, u3: three independent uniform numbers in [0, 1). Returns null (no seed) or { tier, species }.
export function rollSeed(minutes, u1, u2, u3) {
  if (!(u1 < dropChance(minutes))) return null;
  const total = TIERS.reduce((n, t) => n + t.weight, 0);
  let x = u2 * total, tier = TIERS[TIERS.length - 1].id;
  for (const t of TIERS) { if (x < t.weight) { tier = t.id; break; } x -= t.weight; }
  const pool = POOLS[tier];
  return { tier, species: pool[Math.min(pool.length - 1, Math.floor(u3 * pool.length))] };
}

// A seed in the pouch: { id, tier, species, at }. id is the session it came from, so the same drop is never counted twice.
export const seedId = (sessionId) => `s${sessionId}`;
export const validSeed = (x, SP) => !!(x && typeof x.id === 'string' && TIER[x.tier] && SP[x.species] && POOLS[x.tier].includes(x.species));

// Device roll for signed-out players: crypto random, once per session.
export function rollOnDevice(minutes) {
  const u = new Uint32Array(3);
  globalThis.crypto.getRandomValues(u);
  return rollSeed(minutes, u[0] / 2 ** 32, u[1] / 2 ** 32, u[2] / 2 ** 32);
}
