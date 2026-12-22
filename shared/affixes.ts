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

/** Weighted pick; weight 0 never rolls. Null when no item has weight. */
function pickWeighted(rng: () => number, items: readonly AffixId[], weights: Readonly<Record<AffixId, number>>): AffixId | null {
  let total = 0;
  for (const a of items) total += Math.max(0, weights[a] ?? 0);
  if (total <= 0) return null;
  let r = rng() * total;
  for (const a of items) {
    r -= Math.max(0, weights[a] ?? 0);
    if (r < 0) return a;
  }
  return items[items.length - 1]!;
}

/**
 * One elite's affixes (#241). Each pick is weighted and clashes with none already rolled.
 * `used` is the run-wide bag: affixes rolled on earlier elites are skipped until every
 * compatible affix has been used, then the bag refills.
 */
export function rollAffixes(
  rng: () => number,
  whitelist: readonly AffixId[],
  count: number,
  used: Set<AffixId>,
  weights: Readonly<Record<AffixId, number>>
): AffixId[] {
  const out: AffixId[] = [];
  const want = Math.min(AFFIX_CAP, Math.max(0, Math.floor(count)));
  while (out.length < want) {
    const open = whitelist.filter((c) => (weights[c] ?? 0) > 0 && !out.some((o) => affixesClash(o, c)));
    if (open.length === 0) break;
    let fresh = open.filter((c) => !used.has(c));
    if (fresh.length === 0) {
      used.clear();
      fresh = open;
    }
    const pick = pickWeighted(rng, fresh, weights)!;
    used.add(pick);
    out.push(pick);
  }
  return out;
}
