/** Deterministic, dependency-free randomness for seeded dungeon runs (#120). */

/** FNV-1a 32-bit hash of a string. */
export function hashString(text: string): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return h >>> 0;
}

/** mulberry32: returns floats in [0, 1). */
export function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** An isolated sub-stream: changing what one stream draws never shifts another. */
export function createStream(seed: string, stream: string): () => number {
  return mulberry32(hashString(`${seed}|${stream}`));
}

export function pickOne<T>(rng: () => number, items: readonly T[]): T {
  if (items.length === 0) throw new Error('pickOne: empty list');
  return items[Math.floor(rng() * items.length)]!;
}

/** Up to `count` distinct items, order drawn from rng (partial Fisher-Yates). */
/**
 * Pick by weight. Equal weights defer to pickOne, so adding all-default weights never shifts a seeded stream.
 */
export function pickWeighted<T>(rng: () => number, items: readonly T[], weightOf: (item: T) => number): T {
  if (items.length === 0) throw new Error('pickWeighted: empty list');
  const first = weightOf(items[0]!);
  if (items.every((it) => weightOf(it) === first)) return pickOne(rng, items);
  let total = 0;
  for (const it of items) total += weightOf(it);
  let r = rng() * total;
  for (const it of items) {
    r -= weightOf(it);
    if (r < 0) return it;
  }
  return items[items.length - 1]!;
}

export function pickDistinct<T>(rng: () => number, items: readonly T[], count: number): T[] {
  const pool = items.slice();
  const n = Math.max(0, Math.min(Math.floor(count), pool.length));
  for (let i = 0; i < n; i++) {
    const j = i + Math.floor(rng() * (pool.length - i));
    [pool[i], pool[j]] = [pool[j]!, pool[i]!];
  }
  return pool.slice(0, n);
}
