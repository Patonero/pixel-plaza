import { afterEach, describe, expect, it } from 'vitest';
import { CombatEngine } from '../server/combatEngine.js';
import { publicId } from '../server/publicIds.js';
import { COMBAT_TUNING } from '../shared/combatTuning.js';
import { GENERATOR_VERSION, createDungeonSeed, generateDungeon } from '../shared/dungeonGenerator.js';
import { RUN_BUFFS, RUN_BUFF_IDS, type RoomKind } from '../shared/dungeons.js';
import { mulberry32 } from '../shared/prng.js';
import { DUNGEON_ROOM_DEFINITIONS, clearDungeonArena, getDungeonArena } from '../shared/world.js';

const KEY = 'dungeon:sunken-crypt:map-test';
afterEach(() => clearDungeonArena(KEY));

const spec = (seed: string) => ({ seed, generatorVersion: GENERATOR_VERSION, dungeonId: 'sunken-crypt' as const, difficulty: 'normal' as const });
const SEEDS = Array.from({ length: 200 }, (_, i) => createDungeonSeed('sunken-crypt', mulberry32(i + 5)));

function seedWith(kind: RoomKind): { seed: string; nodeId: string } {
  for (const seed of SEEDS) {
    const node = generateDungeon(spec(seed)).nodes.find((n) => n.kind === kind);
    if (node) return { seed, nodeId: node.id };
  }
  throw new Error(`no seed has a ${kind} node`);
}

type Player = { hp: number; maxHp: number };

function setup(seed: string) {
  const vfx: { kind: string; value?: number; label?: string }[] = [];
  const pos = { connectionId: 'c1', userId: 'u1', username: 'Solo', x: 600, y: 160, facing: 'down' as const };
  const engine = new CombatEngine({
    roomId: KEY,
    dungeonConfig: { instanceId: KEY, dungeonId: 'sunken-crypt', difficulty: 'normal', seed },
    getHumanPositions: () => [pos],
    moveHuman: () => {},
    broadcast: (m: { type: string; events?: { kind: string; value?: number; label?: string }[] }) => {
      if (m.type === 'combat_vfx') vfx.push(...m.events!);
    },
    onEnemyDefeatedReward: () => {},
  });
  engine.addPlayer('c1', 'u1');
  const internals = engine as unknown as { pickups: unknown[]; players: Map<string, Player>; enemies: Map<string, { enemyId: string; x: number; y: number }> };
  return { engine, run: engine.dungeonRun!, internals, vfx, state: () => engine.getDungeonState()! };
}

describe('route-map nodes (#163)', () => {
  it('Chest: no fight; shards to the pool, hearts on the floor, exit open', () => {
    const { seed, nodeId } = seedWith('treasure');
    const { run, internals, state } = setup(seed);
    const t = COMBAT_TUNING.dungeonRun.map;
    run.jumpToNode(nodeId, 1_000);
    expect(state().roomState).toBe('CLEARED');
    expect(getDungeonArena(KEY)!.gateLocked).toBe(false);
    expect(state().emberShards).toBe(t.treasureShards);
    expect(internals.pickups).toHaveLength(t.treasureHearts);
    expect(internals.enemies.size).toBe(0);
  });

  it('Shrine (#201): no charge on entry; each player picks one offered buff for HP, once', () => {
    const { seed, nodeId } = seedWith('event');
    const { engine, run, internals, vfx, state } = setup(seed);
    const p = internals.players.get('c1')!;
    const before = p.hp;
    run.jumpToNode(nodeId, 1_000);
    expect(p.hp).toBe(before);
    expect(state().roomState).toBe('CLEARED');
    const offers = state().merchantOffers;
    expect(offers).toHaveLength(COMBAT_TUNING.dungeonRun.map.shrineOfferCount);
    expect(new Set(offers).size).toBe(offers.length);
    expect(offers[0]).toBe(run.room.merchantOfferIds![0]);

    const pick = offers[1]!;
    expect(engine.takeShrineBuff('c1', pick, 1_100)).toBe(true);
    expect(p.hp).toBe(Math.max(1, before - Math.round(p.maxHp * COMBAT_TUNING.dungeonRun.map.shrineHpCostPct)));
    expect(run.players.get('u1')!.buffs[pick]).toBe(1);
    expect(state().shrineTakenIds).toEqual([publicId('u1')]);
    // Once per player per shrine
    expect(engine.takeShrineBuff('c1', offers[0]!, 1_200)).toBe(false);
    expect(run.players.get('u1')!.buffs[offers[0]!]).toBeUndefined();
    // The cost and the buff float over the player
    engine.tick(33, 1_233);
    expect(vfx.some((v) => v.kind === 'damage' && v.value === before - p.hp)).toBe(true);
    expect(vfx.some((v) => v.label === `+${RUN_BUFFS[pick].label}`)).toBe(true);
  });

  it('Shrine: refuses a buff it does not offer, and works only in the shrine room', () => {
    const { seed, nodeId } = seedWith('event');
    const { engine, run, state } = setup(seed);
    const offered = generateDungeon(spec(seed)).nodes.find((n) => n.id === nodeId)!.merchantOfferIds![0]!;
    expect(engine.takeShrineBuff('c1', offered, 900)).toBe(false);
    run.jumpToNode(nodeId, 1_000);
    const other = RUN_BUFF_IDS.find((id) => !state().merchantOffers.includes(id));
    if (other) expect(engine.takeShrineBuff('c1', other, 1_100)).toBe(false);
  });

  it('Shop: merchant offers, doors open at once, the clock keeps running, the fire stays cold', () => {
    const { seed, nodeId } = seedWith('shop');
    const { engine, run, state } = setup(seed);
    run.jumpToNode(nodeId, 1_000);
    expect(state().roomState).toBe('CLEARED');
    expect(state().merchantOffers.length).toBeGreaterThan(0);
    run.emberShards = 999;
    expect(run.buyBuff('u1', state().merchantOffers[0]!)).toBe(true);
    const elapsed = state().activeElapsedMs;
    engine.tick(1_000, 2_000);
    expect(state().activeElapsedMs).toBeGreaterThan(elapsed);
    expect(engine.restAtCampfire('c1', 3_000)).toBe(false);
  });

  it('Campfire: heals beside a lit fire only; never mid-fight, from afar, or in a room without one', () => {
    const { engine, run, internals, state } = setup('CRYPT-7K4M9P');
    const p = internals.players.get('c1')!;
    const pos = (engine as unknown as { getHumanPositions: () => Array<{ x: number; y: number }> }).getHumanPositions()[0]!;
    let now = 1_000;
    const rest = (x: number, y: number): boolean => {
      Object.assign(pos, { x, y });
      p.hp = 1;
      now += 10_000;
      const ok = engine.restAtCampfire('c1', now);
      expect(p.hp).toBe(ok ? p.maxHp : 1);
      return ok;
    };
    const jump = (kind: RoomKind) => {
      run.jumpToNode(run.generated.nodes.find((n) => n.kind === kind)!.id, now);
      return DUNGEON_ROOM_DEFINITIONS[state().arenaId].props.find((d) => d.kind === 'dungeon_campfire');
    };

    for (const kind of ['intro', 'boss'] as const) {
      const fire = jump(kind)!;
      expect(state().roomState).toBe('LOCKED_COMBAT');
      expect(rest(fire.x, fire.y)).toBe(false);
    }
    expect(jump('elite')).toBeUndefined();
    expect(rest(600, 400)).toBe(false);

    const fire = jump('rest')!;
    expect(rest(fire.x + 400, fire.y)).toBe(false);
    expect(rest(fire.x, fire.y)).toBe(true);
  });

  it('the path walked never changes a later node: same waves through either column', () => {
    const waves = (via: string) => {
      const { engine, run, internals } = setup('CRYPT-7K4M9P');
      run.jumpToNode(via, 1_000);
      const target = run.generated.nodes.find((n) => n.row === 5 && n.kind === 'combat')!;
      run.jumpToNode(target.id, 2_000);
      engine.tick(0, 2_000 + COMBAT_TUNING.dungeonRun.waveDelayMs);
      const out = [...internals.enemies.values()].map((e) => `${e.enemyId}@${e.x},${e.y}`);
      clearDungeonArena(KEY);
      return out;
    };
    expect(waves('1.0')).toEqual(waves('1.1'));
  });
});
