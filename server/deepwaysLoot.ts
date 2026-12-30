/** Deepways loot (#385): rolls from a server-only stream and pays each player in their own transaction. */
import type { DeepwaysLoot } from '../shared/combat.js';
import { COMBAT_TUNING } from '../shared/combatTuning.js';
import type { PocketItemId, PlayerEconomyState } from '../shared/economy.js';
import { KEYWORDS, getKeyword, type DeepwaysTraits, type ElementId, type KeywordSource, type KeywordTriple } from '../shared/keywords.js';
import { createStream, pickOne } from '../shared/prng.js';
import type { ProfileStore } from './db.js';

/** What paid out: a chest, a trapped chest, the Idol chest, or the rank grant at the end (#386) */
export type LootSource = 'chest' | 'trapped' | 'idol' | 'rank';

/** The run element's bound keepsake */
export const DEEPWAYS_ELEMENT_ITEMS: Record<ElementId, PocketItemId> = {
  fire: 'cinder-mote',
  water: 'tide-pearl',
  nature: 'moss-sigil',
  wind: 'gale-feather',
  shadow: 'gloam-lens',
};

export interface LootRoll {
  sunbeams: number;
  itemId: PocketItemId | null;
  keywordId: string | null;
}

/** A payout request from a run: `key` holds the run's random salt, so the keyword seed alone never predicts it */
export interface DeepwaysLootRequest {
  accountIds: readonly string[];
  source: LootSource;
  key: string;
  triple: KeywordTriple;
  traits: DeepwaysTraits;
}

export interface DeepwaysLootGain {
  economy: PlayerEconomyState;
  granted: number;
  itemId: PocketItemId | null;
  pocketFull: boolean;
  keywordId: string | null;
}

/** An unowned keyword no higher than the run's highest tier + reach; null when none is left */
function pickKeyword(rng: () => number, triple: KeywordTriple, owned: readonly string[]): string | null {
  const top = Math.max(...triple.map((id) => getKeyword(id)?.tier ?? 0)) + COMBAT_TUNING.deepways.keywordTierReach;
  const open = KEYWORDS.filter((k) => k.tier <= top && !owned.includes(k.id));
  return open.length > 0 ? pickOne(rng, open).id : null;
}

export function rollLoot(rng: () => number, source: LootSource, traits: DeepwaysTraits, triple: KeywordTriple, owned: readonly string[]): LootRoll {
  const t = COMBAT_TUNING.deepways;
  const mult = source === 'chest' ? 1 : source === 'trapped' ? t.lootTrappedMult : source === 'idol' ? t.lootIdolMult : 0;
  const tier = traits.lootTier + (source === 'idol' ? t.lootIdolTierBonus : 0);
  const itemChance = source === 'chest' ? t.lootItemChance : source === 'trapped' ? t.lootItemChanceTrapped : source === 'idol' ? t.lootItemChanceIdol : 0;
  const keywordChance = source === 'chest' ? t.keywordChance : source === 'trapped' ? t.keywordChanceTrapped : source === 'idol' ? t.keywordChanceIdol : 1;
  return {
    sunbeams: Math.round((t.lootSunbeamsBase + tier * t.lootSunbeamsPerTier) * mult),
    itemId: rng() < itemChance ? DEEPWAYS_ELEMENT_ITEMS[traits.element] : null,
    keywordId: rng() < keywordChance ? pickKeyword(rng, triple, owned) : null,
  };
}

/** Rolls and pays every account; one stream per account from the request key. */
export function payDeepwaysLoot(store: Pick<ProfileStore, 'listKeywords' | 'payDeepwaysLoot'>, req: DeepwaysLootRequest, now = new Date()): Map<string, DeepwaysLootGain> {
  const out = new Map<string, DeepwaysLootGain>();
  const source: KeywordSource = req.source === 'trapped' ? 'chest' : req.source;
  for (const id of req.accountIds) {
    const roll = rollLoot(createStream(req.key, id), req.source, req.traits, req.triple, store.listKeywords(id));
    out.set(id, store.payDeepwaysLoot(id, roll, source, now));
  }
  return out;
}

/** Adds one payout to a player's run loot */
export function addLoot(loot: DeepwaysLoot, gain: Pick<DeepwaysLootGain, 'granted' | 'itemId' | 'pocketFull' | 'keywordId'>): void {
  loot.sunbeams += gain.granted;
  if (gain.itemId) loot.items.push(gain.itemId);
  if (gain.pocketFull) loot.pocketFull++;
  if (gain.keywordId) loot.keywords.push(gain.keywordId);
}

/** Toast text for one payout: "📦 Chest · +9 ☀ · Cinder Mote · Keyword: Tidal · Pocket full" */
export function lootToast(source: LootSource, gain: DeepwaysLootGain, itemName: (id: PocketItemId) => string): string {
  const parts = [source === 'idol' ? '🏮 Lantern Idol' : source === 'rank' ? '🏅 Rank Reward' : '📦 Chest'];
  if (gain.granted > 0) parts.push(`+${gain.granted} ☀`);
  if (gain.itemId) parts.push(itemName(gain.itemId));
  if (gain.keywordId) parts.push(`Keyword: ${getKeyword(gain.keywordId)?.label ?? gain.keywordId}`);
  if (gain.pocketFull) parts.push('Pocket full');
  return parts.join(' · ');
}
