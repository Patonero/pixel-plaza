import { afterEach, describe, expect, it } from 'vitest';
import { CombatEngine } from '../server/combatEngine.js';
import { createStream } from '../shared/prng.js';
import { generateDungeon, GENERATOR_VERSION } from '../shared/dungeonGenerator.js';
import { planRunAffixes } from '../server/dungeonRun.js';
import { AFFIX_BANNED_GROUPS, AFFIX_CAP, AFFIX_IDS, affixesClash, rollAffixes, type AffixId } from '../shared/affixes.js';
import { ENEMY_DEFS, type DifficultyId } from '../shared/combat.js';
import { COMBAT_TUNING } from '../shared/combatTuning.js';
import { DUNGEON_ZONES } from '../shared/dungeons.js';
import { clearDungeonArena } from '../shared/world.js';
import { rowOf } from './runHelpers.js';

const KEY = 'dungeon:sunken-crypt:affix-test';
afterEach(() => clearDungeonArena(KEY));
const A = COMBAT_TUNING.dungeonRun.affixes;

type Enemy = {
  id: string; alive: boolean; enemyId: string; hp: number; maxHp: number; x: number; y: number;
  affixes: AffixId[]; speedMult: number; moltenAt: number; mortarAt: number; jailerAt: number; lastHitAt: number; aggroUntil: number;
};

function eliteRoom(difficulty: DifficultyId = 'normal', seed = 'CRYPT-7K4M9P') {
  const pos = { connectionId: 'c1', userId: 'u1', username: 'P1', x: 600, y: 160, facing: 'down' as const };
  const engine = new CombatEngine({
    roomId: KEY,
    dungeonConfig: { instanceId: KEY, dungeonId: 'sunken-crypt', difficulty, seed },
    getHumanPositions: () => [pos],
    moveHuman: () => {},
    broadcast: () => {},
    onEnemyDefeatedReward: () => {},
  });
  engine.addPlayer('c1', 'u1');
  const internals = engine as unknown as {
    enemies: Map<string, Enemy>;
    telegraphs: Array<{ abilityId: string; originX: number; originY: number; resolvesAt: number }>;
    players: Map<string, { rootUntil: number; shieldActive: boolean; hp: number }>;
    zones: unknown[];
    affixTellMult(e: Enemy): number;
    applyEnemyHit(e: Enemy, uid: string, cid: string, stance: string, dmg: number, ox: number, oy: number, a: number, kb: number, st: number, crit: boolean, now: number): void;
  };
  engine.dungeonRun!.jumpToRoom(rowOf('elite'), 1_000);
  let t = 1_000;
  for (; t < 60_000; t += 1_200) {
    engine.tick(1_200, t);
    for (const e of internals.enemies.values()) if (e.alive && ENEMY_DEFS[e.enemyId]!.kind !== 'miniboss') e.alive = false;
    if ([...internals.enemies.values()].some((e) => e.alive && ENEMY_DEFS[e.enemyId]!.kind === 'miniboss')) break;
  }
  const elite = [...internals.enemies.values()].find((e) => e.alive && ENEMY_DEFS[e.enemyId]!.kind === 'miniboss')!;
  // Isolate one affix per test: clear rolled timers
  const only = (affixes: AffixId[]) => {
    elite.affixes = affixes;
    elite.moltenAt = 0;
    elite.mortarAt = 0;
    elite.jailerAt = 0;
  };
  const kill = (now: number) => internals.applyEnemyHit(elite, 'u1', 'c1', 'lantern-blade', elite.hp, elite.x, elite.y, 0, 0, 0, false, now);
  return { engine, internals, elite, only, kill, now: t };
}

describe('affix rolls (#222)', () => {
  const pool = AFFIX_IDS;

  const W = A.weights;
  const roll = (seed: string, wl: readonly AffixId[], n: number, used = new Set<AffixId>(), w = W) => rollAffixes(createStream(seed, 'a'), wl, n, used, w);

  it('is seeded, capped and never pairs two of one banned group', () => {
    expect(roll('S1', pool, 2)).toEqual(roll('S1', pool, 2));
    for (let i = 0; i < 300; i++) {
      const got = roll(`S${i}`, pool, 5);
      // The full pool always has a compatible second affix, so the cap is always met
      expect(got).toHaveLength(AFFIX_CAP);
      expect(affixesClash(got[0]!, got[1]!)).toBe(false);
      for (const a of got) expect(pool).toContain(a);
    }
    for (const g of AFFIX_BANNED_GROUPS) expect(roll('S', g, 2)).toHaveLength(1);
  });

  it('a clash-heavy first pick still gets its second affix', () => {
    const wl = ENEMY_DEFS['eclipse-sentinel']!.affixes!;
    for (let i = 0; i < 200; i++) {
      const got = roll(`J${i}`, wl, 2, new Set(wl.filter((a) => a !== 'jailer')));
      expect(got[0]).toBe('jailer');
      expect(got).toHaveLength(2);
      expect(affixesClash(got[0]!, got[1]!)).toBe(false);
    }
  });

  it('weights bias picks; weight 0 never rolls (#241)', () => {
    const w = { ...W, hasted: 9, molten: 0 };
    const n: Record<string, number> = {};
    for (let i = 0; i < 2000; i++) for (const a of roll(`W${i}`, ['hasted', 'molten', 'volatile'], 1, new Set(), w)) n[a] = (n[a] ?? 0) + 1;
    expect(n.molten).toBeUndefined();
    expect(n.hasted! / n.volatile!).toBeGreaterThan(6);
    expect(roll('W', ['molten'], 1, new Set(), w)).toEqual([]);
  });

  it('the run bag skips used affixes until every compatible one is used, then refills (#241)', () => {
    const used = new Set<AffixId>();
    const seen = AFFIX_IDS.flatMap((_, i) => roll(`B${i}`, pool, 1, used));
    expect(new Set(seen).size).toBe(AFFIX_IDS.length);
    expect(roll('B9', pool, 1, used)).toHaveLength(1);
    expect(used.size).toBe(1);
  });

  it('the run plan covers every elite node, ignores the path and is seeded (#241)', () => {
    for (let i = 0; i < 20; i++) {
      const g = generateDungeon({ seed: `PLAN-${i}`, generatorVersion: GENERATOR_VERSION, dungeonId: 'eclipse-sanctum', difficulty: 'starlit-hard' });
      const plan = planRunAffixes(g);
      expect(plan).toEqual(planRunAffixes(g));
      const elites = g.nodes.filter((n) => n.kind === 'elite');
      expect([...plan.keys()].sort()).toEqual(elites.map((n) => n.id).sort());
      const rolls = [...plan.values()].flat(2).filter((r): r is AffixId[] => r !== null);
      expect(rolls.length).toBeGreaterThan(0);
      for (const r of rolls) expect(r).toHaveLength(Math.min(A.countHard, AFFIX_CAP));
      // Two elites in one run share no affix while fresh ones remain
      if (rolls.length === 2) expect(rolls[0]!.some((a) => rolls[1]!.includes(a))).toBe(false);
    }
  });

  it('elite rooms roll the difficulty count on the elite only', () => {
    for (const [d, n] of [['normal', A.countNormal], ['starlit-hard', A.countHard]] as const) {
      const { internals, elite } = eliteRoom(d);
      expect(elite.affixes).toHaveLength(Math.min(n, AFFIX_CAP));
      for (const a of elite.affixes) expect(ENEMY_DEFS[elite.enemyId]!.affixes).toContain(a);
      for (const e of internals.enemies.values()) if (e !== elite) expect(e.affixes).toEqual([]);
      clearDungeonArena(KEY);
    }
    expect(eliteRoom('starlit-hard').elite.affixes).toEqual((clearDungeonArena(KEY), eliteRoom('starlit-hard')).elite.affixes);
  });

  it('every elite archetype whitelist only holds known affixes', () => {
    for (const def of Object.values(ENEMY_DEFS)) for (const a of def.affixes ?? []) expect(pool).toContain(a);
  });
});

describe('affix effects (#222)', () => {
  it('Hasted and Berserk shorten tells; Berserk only below its HP share', () => {
    const { internals, elite, only } = eliteRoom();
    only(['hasted']);
    expect(internals.affixTellMult(elite)).toBeCloseTo(A.hastedTellMult);
    only(['berserk']);
    elite.hp = elite.maxHp;
    expect(internals.affixTellMult(elite)).toBe(1);
    elite.hp = Math.floor(elite.maxHp * A.berserkHpPct) - 1;
    expect(internals.affixTellMult(elite)).toBeCloseTo(A.berserkTellMult);
  });

  it('Molten drops a pool and Mortar shells a player on their timers', () => {
    const { engine, internals, only, now } = eliteRoom();
    only(['molten', 'mortar']);
    const e = [...internals.enemies.values()].find((x) => x.affixes.length > 0)!;
    e.moltenAt = now + 10;
    e.mortarAt = now + 10;
    const zones = internals.zones.length;
    internals.telegraphs.length = 0;
    engine.tick(33, now + 20);
    expect(internals.zones.length).toBe(zones + 1);
    expect(internals.telegraphs.filter((t) => t.abilityId === 'affix-mortar')).toHaveLength(A.mortarShells);
    expect(e.moltenAt).toBe(now + 20 + A.moltenEveryMs);
  });

  it('Volatile blasts and Splitter splits on death; each affix scores', () => {
    const { engine, internals, elite, only, kill, now } = eliteRoom();
    only(['volatile', 'splitter']);
    const points = engine.dungeonRun!.objectivePoints;
    const alive = () => [...internals.enemies.values()].filter((e) => e.alive).length;
    const before = alive();
    kill(now + 50);
    expect(elite.alive).toBe(false);
    expect(internals.telegraphs.some((t) => t.abilityId === 'affix-volatile' && t.originX === elite.x)).toBe(true);
    expect(alive()).toBe(before - 1 + A.splitCount);
    for (const e of internals.enemies.values()) if (e.alive) expect(DUNGEON_ZONES['sunken-crypt'].roster.bruiser).toContain(e.enemyId);
    expect(engine.dungeonRun!.objectivePoints).toBe(points + 2 * A.scorePoints);
  });

  it('Jailer roots the player it lands on, deals no damage, and a raised shield avoids it', () => {
    const { engine, internals, elite, only, now } = eliteRoom();
    only(['jailer']);
    const player = internals.players.get('c1')!;
    const hp = player.hp;
    const cast = (t: number) => {
      elite.jailerAt = t;
      internals.telegraphs.length = 0;
      engine.tick(33, t);
      const tg = internals.telegraphs.find((x) => x.abilityId === 'affix-jailer')!;
      expect(tg).toBeDefined();
      engine.tick(33, tg.resolvesAt);
      return tg.resolvesAt;
    };
    const t = cast(now + 10);
    expect(player.rootUntil).toBe(t + 1000);
    expect(player.hp).toBe(hp);
    player.rootUntil = 0;
    player.shieldActive = true;
    cast(t + 100);
    expect(player.rootUntil).toBe(0);
  });

  it('Overcharged refills HP above its share after a quiet spell, never below it', () => {
    const { engine, elite, only, now } = eliteRoom();
    only(['overcharged']);
    // In combat: out-of-combat regen would refill it anyway
    elite.aggroUntil = Number.MAX_SAFE_INTEGER;
    elite.hp = Math.round(elite.maxHp * (A.overchargeHpPct + 0.2));
    elite.lastHitAt = now;
    engine.tick(33, now + A.overchargeRegenMs - 100);
    expect(elite.hp).toBeLessThan(elite.maxHp);
    engine.tick(33, now + A.overchargeRegenMs + 50);
    expect(elite.hp).toBe(elite.maxHp);
    elite.hp = Math.floor(elite.maxHp * A.overchargeHpPct) - 1;
    const low = elite.hp;
    elite.lastHitAt = now + A.overchargeRegenMs + 50;
    engine.tick(33, now + 2 * A.overchargeRegenMs + 100);
    expect(elite.hp).toBe(low);
  });
});
