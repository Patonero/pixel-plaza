import { createStream, pickOne } from './prng.js';

/** Elite affixes v1 (#222). One rule each; HP never changes. */
export const AFFIX_IDS = ['hasted', 'berserk', 'molten', 'mortar', 'volatile', 'splitter', 'jailer', 'overcharged'] as const;
export type AffixId = (typeof AFFIX_IDS)[number];

/** Badge beside the elite's nameplate */
export const AFFIX_ICONS: Record<AffixId, string> = {
  hasted: '⚡',
  berserk: '💢',
  molten: '🔥',
  mortar: '🎯',
  volatile: '💥',
  splitter: '➗',
  jailer: '⛓️',
  overcharged: '🔋',
};

/** No elite carries two affixes from one group (speed, zone denial, death effect, lock + burst pairs). */
export const AFFIX_BANNED_GROUPS: readonly (readonly AffixId[])[] = [
  ['hasted', 'berserk'],
  ['molten', 'mortar'],
  ['volatile', 'splitter'],
  ['jailer', 'berserk'],
  ['jailer', 'mortar'],
  ['jailer', 'molten'],
];

export const AFFIX_CAP = 2;

export function affixesClash(a: AffixId, b: AffixId): boolean {
  return a === b || AFFIX_BANNED_GROUPS.some((g) => g.includes(a) && g.includes(b));
}

/**
 * Seeded per run, room and elite slot: the same seed gives the same affixes.
 * Each pick draws only from affixes that clash with none already rolled, so the count is
 * met whenever the whitelist allows it.
 */
export function rollAffixes(
  seed: string,
  roomKey: string | number,
  slot: number,
  whitelist: readonly AffixId[],
  count: number
): AffixId[] {
  const out: AffixId[] = [];
  const rng = createStream(seed, `affix|${roomKey}|${slot}`);
  const want = Math.min(AFFIX_CAP, Math.max(0, Math.floor(count)));
  while (out.length < want) {
    const open = whitelist.filter((c) => !out.some((o) => affixesClash(o, c)));
    if (open.length === 0) break;
    out.push(pickOne(rng, open));
  }
  return out;
}
