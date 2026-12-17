// Random deterministico con seed: stessa partita = stesso esito.
export function hashSeed(value) {
  const text = String(value ?? 'tank-bowl');
  let hash = 2166136261;
  for (let i = 0; i < text.length; i++) {
    hash ^= text.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return hash >>> 0;
}

export function createRandom(seed) {
  let state = hashSeed(seed) || 1;
  const next = () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  return {
    next,
    range: (min, max) => min + next() * (max - min),
    int: (min, max) => Math.floor(min + next() * (max - min + 1)),
    chance: (probability) => next() < probability,
    pick: (items) => items[Math.floor(next() * items.length)],
    // Approssimazione normale (media 0, deviazione ~1), limitata a +-2.5.
    normal: () => {
      const value = (next() + next() + next() + next() - 2) * 1.15;
      return Math.max(-2.5, Math.min(2.5, value));
    },
  };
}
