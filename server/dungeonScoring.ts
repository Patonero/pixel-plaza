/**
 * Dungeon run scoring (#130, TDD 4.4/4.5): pure functions over run stats. Every number comes from
 * COMBAT_TUNING.dungeonRun, so tuning changes never break the rules here.
 */
import type { DungeonId } from '../shared/combat.js';
import { COMBAT_TUNING } from '../shared/combatTuning.js';
import { AWARD_CARDS, type AwardCardId, type RunRank } from '../shared/dungeons.js';
import type { PlayerRunStats } from './dungeonRun.js';

export function scoreRun(dungeonId: DungeonId, activeElapsedMs: number, totalDeaths: number): number {
  const s = COMBAT_TUNING.dungeonRun.scoring;
  const underParSec = Math.max(0, (COMBAT_TUNING.dungeonRun.parTimeMs[dungeonId] - activeElapsedMs) / 1000);
  return Math.max(0, Math.round(s.baseClearPoints + underParSec * s.timeBonusPerSecUnderPar - totalDeaths * s.deathPenalty));
}

export function rankForScore(score: number): RunRank {
  const s = COMBAT_TUNING.dungeonRun.scoring;
  if (score >= s.rankS) return 'S';
  if (score >= s.rankA) return 'A';
  if (score >= s.rankB) return 'B';
  return 'C';
}

/** Sunbeam multiplier on a clear: a small S/A bonus, never required. */
export function rankPayoutMult(rank: RunRank | null): number {
  const s = COMBAT_TUNING.dungeonRun.scoring;
  return 1 + (rank === 'S' ? s.rankBonusS : rank === 'A' ? s.rankBonusA : 0);
}

const AWARD_RULES: Record<AwardCardId, { eligible: (s: PlayerRunStats) => boolean; metric: (s: PlayerRunStats) => number }> = {
  'heavy-hitter': { eligible: () => true, metric: (s) => s.damageDealt },
  'poise-breaker': { eligible: () => true, metric: (s) => s.poiseBreaks },
  // Most revives; fewer hits taken breaks ties
  'clutch-medic': { eligible: () => true, metric: (s) => s.revives * 1e9 - s.damageTaken },
  'untouchable': { eligible: (s) => s.deaths === 0, metric: (s) => s.damageDealt },
  'crowd-sweeper': { eligible: () => true, metric: (s) => s.kills },
  'floor-inspector': { eligible: (s) => s.deaths >= 2, metric: (s) => s.deaths },
};

/**
 * One distinct card per player, deterministic: cards in priority order each go to the best
 * still-unawarded eligible player; ties go to the lower id.
 */
export function allocateAwards(players: ReadonlyArray<{ id: string; stats: PlayerRunStats }>): Map<string, AwardCardId> {
  const out = new Map<string, AwardCardId>();
  for (const card of AWARD_CARDS) {
    const rule = AWARD_RULES[card.id];
    let best: { id: string; metric: number } | null = null;
    for (const p of players) {
      if (out.has(p.id) || !rule.eligible(p.stats)) continue;
      const metric = rule.metric(p.stats);
      if (!best || metric > best.metric || (metric === best.metric && p.id < best.id)) best = { id: p.id, metric };
    }
    if (best) out.set(best.id, card.id);
  }
  return out;
}

export function anomalyFlags(
  roomClearTimesMs: readonly number[],
  activeElapsedMs: number,
  players: ReadonlyArray<{ stats: PlayerRunStats }>
): string[] | null {
  const a = COMBAT_TUNING.dungeonRun.anomaly;
  const flags: string[] = [];
  // Rest rooms record 0: they have no fight to time
  if (roomClearTimesMs.some((ms) => ms > 0 && ms < a.minPlausibleRoomMs)) flags.push('fast-room');
  const seconds = Math.max(1, activeElapsedMs / 1000);
  if (players.some((p) => p.stats.damageDealt / seconds > a.maxPlausibleDps)) flags.push('dps-ceiling');
  return flags.length > 0 ? flags : null;
}
