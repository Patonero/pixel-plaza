import { afterEach, describe, expect, it } from 'vitest';
import { CombatEngine } from '../server/combatEngine.js';
import { COMBAT_ABILITIES, ENEMY_DEFS, minWindupMs, type AbilityDef, type ActiveTelegraphState } from '../shared/combat.js';
import { COMBAT_TUNING } from '../shared/combatTuning.js';
import { jumpToKind } from './runHelpers.js';
import { clearDungeonArena } from '../shared/world.js';

const KEY = 'dungeon:sunken-crypt:sequence-test';
afterEach(() => clearDungeonArena(KEY));

type Enemy = { alive: boolean; x: number; y: number; hp: number; maxHp: number; patternIndex: number; nextCastAt: number; phaseIndex: number; aiState: string };
interface Internals {
  enemies: Map<string, Enemy>;
  telegraphs: ActiveTelegraphState[];
  spawnEnemy(spawn: { spawnId: string; enemyId: string; x: number; y: number }, now: number): void;
}

const windup = (a: AbilityDef) =>
  Math.max(minWindupMs(a, COMBAT_TUNING.enemy.minTelegraphMs), Math.round(a.telegraphMs * COMBAT_TUNING.global.telegraphTimeMult));

/** Spawns one enemy beside the player, primed to cast `abilityId` on the next tick. */
function castOnce(enemyId: string, abilityId: string, now: number) {
  const pos = { connectionId: 'c1', userId: 'u1', username: 'Hero', x: 600, y: 450, facing: 'down' as const };
  const engine = new CombatEngine({
    roomId: KEY,
    dungeonConfig: { instanceId: KEY, dungeonId: 'sunken-crypt', difficulty: 'normal', seed: 'CRYPT-SEQ001' },
    getHumanPositions: () => [pos],
    moveHuman: () => {},
    broadcast: () => {},
    onEnemyDefeatedReward: () => {},
  });
  engine.addPlayer('c1', 'u1');
  jumpToKind(engine.dungeonRun!, 'combat', 1_000);
  const internals = engine as unknown as Internals;
  internals.enemies.clear();
  internals.telegraphs.length = 0;
  internals.spawnEnemy({ spawnId: 'probe', enemyId, x: 660, y: 450 }, 1_000);
  const enemy = internals.enemies.get('probe')!;
  const phase = ENEMY_DEFS[enemyId]!.phases.findIndex((p) => p.pattern.includes(abilityId));
  enemy.phaseIndex = phase;
  enemy.hp = Math.floor(enemy.maxHp * ENEMY_DEFS[enemyId]!.phases[phase]!.hpPercentThreshold);
  enemy.patternIndex = ENEMY_DEFS[enemyId]!.phases[phase]!.pattern.indexOf(abilityId);
  enemy.nextCastAt = 0;
  enemy.aiState = 'chase'; // already engaged: no alerted pause (#332)
  engine.tick(33, now);
  return { engine, internals, enemy, mine: () => internals.telegraphs.filter((t) => t.casterId === 'probe') };
}

describe('telegraph sequences (#218)', () => {
  it('one cast spawns every step at its delay, angle and wind-up', () => {
    const now = 2_000;
    const { mine } = castOnce('crypt-knight', 'knight-combo', now);
    const seq = COMBAT_ABILITIES['knight-combo']!.sequence!;
    const tgs = mine();
    expect(tgs).toHaveLength(seq.length);
    const aim = Math.PI; // enemy east of the player
    seq.forEach((step, i) => {
      const tg = tgs[i]!;
      expect(tg.step).toBe(i + 1);
      expect(tg.abilityId).toBe(step.abilityId);
      expect(tg.startedAt).toBe(now + step.delayMs);
      expect(tg.resolvesAt - tg.startedAt).toBe(windup(COMBAT_ABILITIES[step.abilityId]!));
      expect(tg.aimAngleRad).toBeCloseTo(aim + ((step.angleDeg ?? 0) * Math.PI) / 180);
    });
  });

  it('offset steps march out along the aim', () => {
    const { mine } = castOnce('eclipse-sentinel', 'sentinel-exaflare', 2_000);
    const seq = COMBAT_ABILITIES['sentinel-exaflare']!.sequence!;
    const tgs = mine();
    expect(tgs.map((t) => t.abilityId)).toEqual(seq.map((s) => s.abilityId));
    tgs.forEach((tg, i) => {
      // Cast from the spawn point (660, 450) toward the player in the west
      expect(tg.originX).toBeCloseTo(660 - (seq[i]!.offsetPx ?? 0));
      expect(tg.originY).toBeCloseTo(450);
    });
  });

  it('the caster does not recast until the last step resolves, and its death cancels the rest', () => {
    const now = 2_000;
    const { engine, internals, enemy, mine } = castOnce('crypt-knight', 'knight-combo', now);
    const last = Math.max(...mine().map((t) => t.resolvesAt));
    enemy.nextCastAt = 0;
    engine.tick(33, now + 100);
    expect(mine()).toHaveLength(COMBAT_ABILITIES['knight-combo']!.sequence!.length);
    const firstDone = Math.min(...mine().map((t) => t.resolvesAt));
    enemy.alive = false;
    engine.tick(33, firstDone + 1);
    expect(mine().every((t) => t.resolvesAt > firstDone)).toBe(true);
    expect(last).toBeGreaterThan(firstDone);
    expect(internals.telegraphs.some((t) => t.casterId === 'probe' && t.resolvesAt <= firstDone)).toBe(false);
  });

  it('every sequence stays within the per-beat load limits (§9)', () => {
    for (const ability of Object.values(COMBAT_ABILITIES)) {
      if (!ability.sequence) continue;
      const steps = ability.sequence.map((s) => {
        const a = COMBAT_ABILITIES[s.abilityId];
        expect(a, `${ability.id} -> ${s.abilityId}`).toBeDefined();
        expect(a!.sequence, 'steps do not nest').toBeUndefined();
        return { shape: a!.shape, start: s.delayMs, end: s.delayMs + windup(a!) };
      });
      // A group is the steps that start together (§9: ≤ 4 groups, ≤ 12 primitives per beat)
      expect(steps.length, ability.id).toBeLessThanOrEqual(12);
      expect(new Set(steps.map((s) => (s.shape === 'arc' ? 'cone' : s.shape))).size, ability.id).toBeLessThanOrEqual(2);
      for (const s of steps) {
        const liveGroups = new Set(steps.filter((o) => o.start <= s.start && o.end > s.start).map((o) => o.start)).size;
        expect(liveGroups, ability.id).toBeLessThanOrEqual(4);
      }
    }
  });
});
