import { afterEach, describe, expect, it } from 'vitest';
import { CombatEngine } from '../server/combatEngine.js';
import { DEFAULT_COMBAT_LOADOUT, WEAPON_ABILITIES, computeCombatStats, getLoadoutStance } from '../shared/combat.js';
import { COMBAT_TUNING, getHasteFactor, getWeaponAbilityTimings } from '../shared/combatTuning.js';
import { RUN_BUFF_IDS } from '../shared/dungeons.js';
import { jumpToKind, rowOf } from './runHelpers.js';
import { clearDungeonArena } from '../shared/world.js';

const KEY = 'dungeon:sunken-crypt:merchant-test';
const T = COMBAT_TUNING.dungeonRun;
const REST = rowOf('rest');
afterEach(() => clearDungeonArena(KEY));

interface Internals {
  enemies: Map<string, { hp: number; poise: number; staggerImmuneUntil: number }>;
  players: Map<string, { abilityCooldownEndsAt: Record<string, number[]> }>;
  spawnEnemy(spawn: { spawnId: string; enemyId: string; x: number; y: number }, now: number): void;
  applyEnemyHit(e: unknown, uid: string, cid: string, stance: string, dmg: number, ox: number, oy: number, a: number, kb: number, st: number, crit: boolean, now: number): void;
}

function setup() {
  const pos = { connectionId: 'c1', userId: 'u1', username: 'Hero', x: 600, y: 450, facing: 'down' as const };
  const engine = new CombatEngine({
    roomId: KEY,
    dungeonConfig: { instanceId: KEY, dungeonId: 'sunken-crypt', difficulty: 'normal', seed: 'CRYPT-MERCH1' },
    getHumanPositions: () => [pos],
    moveHuman: () => {},
    broadcast: () => {},
    onEnemyDefeatedReward: () => {},
  });
  engine.addPlayer('c1', 'u1');
  const run = engine.dungeonRun!;
  return { engine, run, internals: engine as unknown as Internals };
}

describe('Ember Shards & merchant (#128)', () => {
  it('a kill drops the tuned shards into the party pool', () => {
    const { engine, run, internals } = setup();
    jumpToKind(run, 'combat', 1_000);
    internals.enemies.clear();
    internals.spawnEnemy({ spawnId: 'probe', enemyId: 'crypt-skitter', x: 640, y: 450 }, 1_000);
    internals.applyEnemyHit(internals.enemies.get('probe'), 'u1', 'c1', 'lantern-blade', 1e6, 600, 450, 0, 0, 0, false, 1_100);
    expect(run.emberShards).toBe(T.emberShards.critter);
    expect(engine.getDungeonState()!.emberShards).toBe(T.emberShards.critter);
  });

  it('buys only offered buffs in the rest room, from the pool, up to the stack cap', () => {
    const { engine, run } = setup();
    jumpToKind(run, 'combat', 1_000);
    run.emberShards = 10_000;
    const offered = run.generated.nodes.find((n) => n.row === REST)!.merchantOfferIds!;
    expect(offered).toHaveLength(T.merchantOfferCount);
    expect(engine.buyRunBuff('c1', offered[0]!)).toBe(false); // not in the rest room

    run.jumpToRoom(REST, 2_000);
    expect(engine.getDungeonState()!.merchantOffers).toEqual(offered);
    const notOffered = RUN_BUFF_IDS.find((id) => !offered.includes(id));
    if (notOffered) expect(engine.buyRunBuff('c1', notOffered)).toBe(false);

    const id = offered[0]!;
    const { costShards, maxStacks } = T.runBuffs[id];
    run.emberShards = costShards * maxStacks;
    for (let i = 0; i < maxStacks; i++) expect(engine.buyRunBuff('c1', id)).toBe(true);
    expect(run.emberShards).toBe(0);
    expect(run.players.get('u1')!.buffs[id]).toBe(maxStacks);
    run.emberShards = costShards;
    expect(engine.buyRunBuff('c1', id)).toBe(false); // capped
    expect(run.emberShards).toBe(costShards);

    const other = offered[1]!;
    run.emberShards = T.runBuffs[other].costShards - 1;
    expect(engine.buyRunBuff('c1', other)).toBe(false); // too poor
  });

  it('Keen Edge and Heavy Impact scale hit damage and poise by the tuned ratio', () => {
    const { run, internals } = setup();
    jumpToKind(run, 'combat', 1_000);
    const hit = () => {
      internals.enemies.clear();
      internals.spawnEnemy({ spawnId: 'probe', enemyId: 'crypt-knight', x: 640, y: 450 }, 1_000);
      const e = internals.enemies.get('probe')!;
      const hp = e.hp;
      internals.applyEnemyHit(e, 'u1', 'c1', 'lantern-blade', 100, 600, 450, 0, 0, 10, false, 1_100);
      return { dmg: hp - e.hp, poise: e.poise };
    };
    const base = hit();
    run.players.get('u1')!.buffs = { 'keen-edge': 1, 'heavy-impact': 2 };
    const buffed = hit();
    expect(buffed.dmg).toBe(Math.round(base.dmg * (1 + T.runBuffs['keen-edge'].delta)));
    expect(buffed.poise).toBeCloseTo(base.poise * (1 + 2 * T.runBuffs['heavy-impact'].delta));
  });

  it('Arcane Cadence shortens ability cooldowns by the tuned ratio, and buffs end with the run', () => {
    const { engine, run, internals } = setup();
    jumpToKind(run, 'combat', 1_000);
    internals.enemies.clear();
    run.players.get('u1')!.buffs = { 'arcane-cadence': 1 };
    const stance = getLoadoutStance(DEFAULT_COMBAT_LOADOUT);
    const ability = WEAPON_ABILITIES[DEFAULT_COMBAT_LOADOUT.build.abilities[stance][0]!]!;
    const hf = getHasteFactor(computeCombatStats(DEFAULT_COMBAT_LOADOUT).haste, false);
    const castAt = 5_000;
    expect(engine.castWeaponAbility('c1', 0, 700, 450, castAt)).toBe(true);
    const expected = Math.max(
      COMBAT_TUNING.abilities.lockFloorMs,
      Math.round(getWeaponAbilityTimings(ability, hf).cooldownMs * (1 - T.runBuffs['arcane-cadence'].delta))
    );
    expect(internals.players.get('c1')!.abilityCooldownEndsAt[stance]![0]).toBe(castAt + expected);

    run.wipe();
    expect(engine.restartRun(false)).toBe(true);
    expect(engine.dungeonRun!.players.get('u1')!.buffs).toEqual({});
    expect(engine.dungeonRun!.emberShards).toBe(0);
  });
});
