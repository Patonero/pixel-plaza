import { afterEach, describe, expect, it } from 'vitest';
import { CombatEngine } from '../server/combatEngine.js';
import { GENERATOR_VERSION, generateDungeon } from '../shared/dungeonGenerator.js';
import { DUNGEON_ZONES } from '../shared/dungeons.js';
import { clearDungeonArena, DUNGEON_ROOM_DEFINITIONS, navReachable, type ArenaRect, type DungeonArenaId } from '../shared/world.js';
import { nodeOfKind } from './runHelpers.js';
import { ENEMY_DEFS } from '../shared/combat.js';
import { lintRoom } from '../shared/mapLint.js';
import { MapFile, toRoomDefinition } from '../shared/mapSchema.js';
import { ROOM_MAPS } from '../shared/maps/index.js';

const KEY = 'dungeon:sunken-crypt:pack-test';
afterEach(() => clearDungeonArena(KEY));

const center = (r: ArenaRect) => ({ x: r.x + r.width / 2, y: r.y + r.height / 2 });
const inRect = (p: { x: number; y: number }, r: ArenaRect) => p.x >= r.x && p.x <= r.x + r.width && p.y >= r.y && p.y <= r.y + r.height;
// Ambush arenas (#168): every pack waits on a trigger. Placed packs (#351) have their own tests below.
const PACK_ARENAS = (Object.keys(DUNGEON_ROOM_DEFINITIONS) as DungeonArenaId[]).filter((id) => DUNGEON_ROOM_DEFINITIONS[id].arena?.packs?.every((p) => p.trigger));

/** First seed whose map has a trigger-pack combat node. */
function packSeed(): string {
  for (let i = 0; i < 200; i++) {
    const seed = `CRYPT-PACK${i}`;
    const g = generateDungeon({ seed, generatorVersion: GENERATOR_VERSION, dungeonId: 'sunken-crypt', difficulty: 'normal' });
    if (g.nodes.some((n) => n.kind === 'combat' && DUNGEON_ROOM_DEFINITIONS[n.templateId].arena?.packs)) return seed;
  }
  throw new Error('no seed rolled a pack room');
}

function setup() {
  const pos = { connectionId: 'c1', userId: 'u1', username: 'P1', x: 0, y: 0, facing: 'down' as const };
  const engine = new CombatEngine({
    roomId: KEY,
    dungeonConfig: { instanceId: KEY, dungeonId: 'sunken-crypt', difficulty: 'normal', seed: packSeed() },
    getHumanPositions: () => [pos],
    moveHuman: (_id, x, y) => Object.assign(pos, { x, y }),
    broadcast: () => {},
    onEnemyDefeatedReward: () => {},
  });
  engine.addPlayer('c1', 'u1');
  const run = engine.dungeonRun!;
  let t = 1_000;
  const node = nodeOfKind(run.generated, 'combat', true);
  run.jumpToNode(node.id, t);
  const arena = DUNGEON_ROOM_DEFINITIONS[node.templateId].arena!;
  Object.assign(pos, arena.playerSpawns[0]);
  const step = (ms = 50) => engine.tick(ms, (t += ms));
  const enemies = () => engine.getSnapshot().enemies.filter((e) => e.alive);
  const killAll = () => {
    for (const e of (engine as unknown as { enemies: Map<string, { hp: number; alive: boolean }> }).enemies.values()) e.hp = 0;
    (engine as unknown as { enemies: Map<string, unknown> }).enemies.clear();
  };
  return { engine, run, arena, pos, step, enemies, killAll, state: () => engine.getDungeonState()! };
}

describe('trigger packs (#168)', () => {
  it.each(PACK_ARENAS)('%s: level rules (size, gates east of spawn, lit quadrants, packs close, triggers reachable)', (id) => {
    const def = DUNGEON_ROOM_DEFINITIONS[id];
    const arena = def.arena!;
    const W = def.width!;
    const H = def.height!;
    expect(W * H).toBeGreaterThan(1200 * 800);
    const spawn = arena.playerSpawns[0]!;
    for (const g of arena.exitGates) expect(Math.sign(g.x - W / 2)).toBe(-Math.sign(spawn.x - W / 2));
    // A lit landmark in each quadrant
    const quads = new Set(arena.lights!.map((l) => `${l.x < W / 2}|${l.y < H / 2}`));
    expect(quads.size).toBe(4);
    const packs = arena.packs!;
    expect(packs.length).toBeGreaterThanOrEqual(2);
    for (const [i, p] of packs.entries()) {
      const c = center(p.zone);
      const nearest = Math.min(...packs.filter((_, j) => j !== i).map((q) => Math.hypot(center(q.zone).x - c.x, center(q.zone).y - c.y)));
      expect(nearest, `pack ${i}`).toBeLessThanOrEqual(600);
      expect(inRect(c, p.trigger), `pack ${i} zone inside its trigger`).toBe(true);
      expect(navReachable(id, spawn, center(p.trigger))).toBe(true);
      expect(inRect(spawn, p.trigger), `pack ${i} must not wake at spawn`).toBe(false);
    }
  });

  it('pack combat templates are in every zone and carry no room event', () => {
    for (const zone of Object.values(DUNGEON_ZONES)) expect(zone.templates.combat.some((id) => DUNGEON_ROOM_DEFINITIONS[id].arena?.packs)).toBe(true);
    const g = generateDungeon({ seed: packSeed(), generatorVersion: GENERATOR_VERSION, dungeonId: 'sunken-crypt', difficulty: 'normal' });
    expect(nodeOfKind(g, 'combat', true).roomEventId).toBeNull();
  });

  it('a pack spawns in its zone only when a player enters its trigger; the room clears once every pack is out and dead', () => {
    const { arena, pos, step, enemies, killAll, state } = setup();
    const packs = arena.packs!;
    step(5_000);
    expect(enemies()).toHaveLength(0);
    expect(state().roomState).toBe('LOCKED_COMBAT');

    Object.assign(pos, center(packs[0]!.trigger));
    step();
    const first = enemies();
    expect(first.length).toBeGreaterThan(0);
    for (const e of first) expect(inRect(e, packs[0]!.zone)).toBe(true);

    // Pack 0 dead, others asleep: the room stays locked
    killAll();
    step();
    expect(state().roomState).toBe('LOCKED_COMBAT');

    for (let i = 1; i < packs.length; i++) {
      Object.assign(pos, center(packs[i]!.trigger));
      step();
      expect(enemies().length, `pack ${i}`).toBeGreaterThan(0);
      killAll();
      step();
    }
    expect(state().roomState).toBe('CLEARED');
  });

  it('bleedout respawn uses the nearest reached checkpoint, not the room entrance', () => {
    const { run, arena, pos, step } = setup();
    const packs = arena.packs!;
    const last = packs[packs.length - 1]!;
    const lastZone = center(last.zone);
    // Nothing reached yet: the entrance
    expect(run.respawnPoint(lastZone)).toEqual(arena.playerSpawns[0]);
    Object.assign(pos, center(last.trigger));
    step();
    expect(run.respawnPoint(lastZone)).toEqual(center(last.trigger));
    // A fall near the entrance still respawns there
    expect(run.respawnPoint(arena.playerSpawns[0]!)).toEqual(arena.playerSpawns[0]);
  });
});

describe('placed packs (#351)', () => {
  const PLACED = (Object.keys(DUNGEON_ROOM_DEFINITIONS) as DungeonArenaId[]).filter((id) => DUNGEON_ROOM_DEFINITIONS[id].arena?.packs?.some((p) => !p.trigger));

  function enterIntro() {
    const pos = { connectionId: 'c1', userId: 'u1', username: 'P1', x: 0, y: 0, facing: 'down' as const };
    const engine = new CombatEngine({
      roomId: KEY,
      dungeonConfig: { instanceId: KEY, dungeonId: 'sunken-crypt', difficulty: 'normal', seed: 'PLACED-1' },
      getHumanPositions: () => [pos],
      moveHuman: (_id, x, y) => Object.assign(pos, { x, y }),
      broadcast: () => {},
      onEnemyDefeatedReward: () => {},
    });
    engine.addPlayer('c1', 'u1');
    const run = engine.dungeonRun!;
    const node = run.generated.nodes.find((n) => DUNGEON_ROOM_DEFINITIONS[n.templateId].arena?.packs?.some((p) => !p.trigger))!;
    run.jumpToNode(node.id, 1_000);
    const arena = DUNGEON_ROOM_DEFINITIONS[node.templateId].arena!;
    Object.assign(pos, arena.playerSpawns[0]);
    const internals = engine as unknown as {
      enemies: Map<string, { id: string; enemyId: string; x: number; y: number; alive: boolean; aiState: string; packId: number; pendingAlertAt: number }>;
      alertPack: (src: unknown, now: number) => void;
    };
    return { engine, run, arena, internals };
  }

  it('the crypt has a placed-pack room', () => {
    expect(PLACED.length).toBeGreaterThan(0);
  });

  it('placed packs spawn at room entry, idle in their zones, with each roster resolved by archetype', () => {
    const { arena, internals } = enterIntro();
    const live = [...internals.enemies.values()].filter((e) => e.alive);
    arena.packs!.forEach((p, i) => {
      if (p.trigger) return;
      const mine = live.filter((e) => e.packId === i);
      for (const e of mine) {
        expect(e.aiState).toBe('idle');
        // Collision resolution may nudge a spawn a little out of its rect
        expect(inRect(e, { x: p.zone.x - 24, y: p.zone.y - 24, width: p.zone.width + 48, height: p.zone.height + 48 })).toBe(true);
      }
      if (!p.roster) return;
      for (const row of p.roster) {
        expect(mine.filter((e) => ENEMY_DEFS[e.enemyId]!.archetype === row.archetype), `pack ${i} ${row.archetype}`).toHaveLength(row.count);
      }
    });
  });

  it('a pack alerts as one at any range and never wakes another pack', () => {
    const { internals } = enterIntro();
    const live = [...internals.enemies.values()].filter((e) => e.alive);
    const src = live.find((e) => e.packId === 0)!;
    src.aiState = 'chase';
    internals.alertPack(src, 5_000);
    for (const e of live) {
      if (e === src) continue;
      expect(e.pendingAlertAt > 0, `${e.id} pack ${e.packId}`).toBe(e.packId === 0);
    }
  });

  it('map lint flags a placed pack over a player spawn; trigger and roster are optional', () => {
    const map = MapFile.parse(ROOM_MAPS.find((m) => (m as { id: string }).id === 'crypt-intro'));
    const sp = map.objects.find((o) => o.kind === 'player-spawn')!;
    const bad = { ...map, objects: [...map.objects, { id: 'pack-bad', kind: 'pack' as const, zone: { x: sp.x - 10, y: sp.y - 10, width: 20, height: 20 } }] };
    expect(MapFile.safeParse(bad).success).toBe(true);
    expect(lintRoom(toRoomDefinition(bad), () => undefined).some((i) => i.message.includes('placed pack covers player-spawn'))).toBe(true);
    expect(lintRoom(toRoomDefinition(map), () => undefined).filter((i) => i.message.includes('placed pack'))).toEqual([]);
  });
});
