// A seeded random source (mulberry32). Same seed, same match: this is what makes
// the screenshot scenes and the dossier replay identical every run. The world
// holds its own generator, so nothing in the simulation touches Math.random.

export function createRandom(seed) {
  let state = (seed | 0) >>> 0;
  const next = () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  next.range = (min, max) => min + next() * (max - min);
  next.int = (limit) => Math.floor(next() * limit);
  next.chance = (probability) => next() < probability;
  return next;
}

/** A stable 32-bit hash of any string, so ?seed=abc is a reproducible seed. */
export function hashSeed(text) {
  let hash = 2166136261;
  for (let index = 0; index < text.length; index += 1) {
    hash ^= text.charCodeAt(index);
    hash = Math.imul(hash, 16777619);
  }
  return hash >>> 0;
}
