import { afterEach, describe, expect, it } from 'vitest';
import { CombatEngine } from '../server/combatEngine.js';
import { ENV_CASTER_PREFIX } from '../shared/combat.js';
import { COMBAT_TUNING } from '../shared/combatTuning.js';
import { GENERATOR_VERSION, createDungeonSeed, generateDungeon } from '../shared/dungeonGenerator.js';
import { DUNGEON_ZONES, PRIORITY_TARGET_ENEMY_ID, ROOM_EVENT_IDS, type RoomEventId } from '../shared/dungeons.js';
import { mulberry32 } from '../shared/prng.js';
import { clearDungeonArena } from '../shared/world.js';

const KEY = 'dungeon:sunken-crypt:event-test';
afterEach(() => clearDungeonArena(KEY));

const spec = (seed: string) => ({ seed, generatorVersion: GENERATOR_VERSION, dungeonId: 'sunken-crypt' as const, difficulty: 'normal' as const });
const SEEDS = Array.from({ length: 200 }, (_, i) => createDungeonSeed('sunken-crypt', mulberry32(i + 1)));

/** A seed whose room 1 (combat) rolls the event. */
function seedWithCombatEvent(event: RoomEventId): string {
  const seed = SEEDS.find((s) => generateDungeon(spec(s)).rooms[1]!.roomEventId === event);
  if (!seed) throw new Error(`no seed rolls ${event}`);
  return seed;
}

type Enemy = { alive: boolean; enemyId: string };
type Telegraph = { casterId: string; originX: number; originY: number };

function setup(event: RoomEventId) {
  const pos = { connectionId: 'c1', userId: 'u1', username: 'Solo', x: 600, y: 160, facing: 'down' as const };
  const engine = new CombatEngine({
    roomId: KEY,
    dungeonConfig: { instanceId: KEY, dungeonId: 'sunken-crypt', difficulty: 'normal', seed: seedWithCombatEvent(event) },
    getHumanPositions: () => [pos],
    moveHuman: (_c, x, y) => Object.assign(pos, { x, y }),
    broadcast: () => {},
    onEnemyDefeatedReward: () => {},
  });
  engine.addPlayer('c1', 'u1');
  const internals = engine as unknown as { enemies: Map<string, Enemy>; telegraphs: Telegraph[] };
  engine.dungeonRun!.jumpToRoom(1, 1_000);
  let t = 1_000;
  const step = (ms: number) => engine.tick(ms, (t += ms));
  const alive = () => [...internals.enemies.values()].filter((e) => e.alive);
  return { engine, pos, internals, step, alive, state: () => engine.getDungeonState()!, now: () => t };
}

describe('room events (#158)', () => {
  it('rolls events from the seed: same seed → same events; only room kinds with a pool get one; every event appears', () => {
    const zone = DUNGEON_ZONES['sunken-crypt'];
    const seen = new Set<RoomEventId>();
    for (const seed of SEEDS.slice(0, 60)) {
      const a = generateDungeon(spec(seed)).rooms;
      expect(generateDungeon(spec(seed)).rooms.map((r) => r.roomEventId)).toEqual(a.map((r) => r.roomEventId));
      for (const room of a) {
        const pool = zone.roomEvents[room.kind];
        if (!pool?.length) expect(room.roomEventId).toBeNull();
        else expect(pool).toContain(room.roomEventId);
        if (room.roomEventId) seen.add(room.roomEventId);
      }
    }
    expect([...seen].sort()).toEqual([...ROOM_EVENT_IDS].sort());
  });

  it('Survive: waves come on a clock, the room opens when the timer ends even with enemies alive', () => {
    const { step, alive, state } = setup('survive');
    const t = COMBAT_TUNING.dungeonRun.roomEvents;
    expect(state().roomEvent).toBe('survive');
    expect(state().eventEndsAt).not.toBeNull();
    step(COMBAT_TUNING.dungeonRun.waveDelayMs);
    const first = alive().length;
    expect(first).toBeGreaterThan(0);
    step(t.surviveWaveIntervalMs);
    expect(alive().length).toBeGreaterThan(first);
    for (let i = 0; i < 400 && state().roomState === 'LOCKED_COMBAT'; i++) {
      step(250);
      expect(alive().length).toBeLessThanOrEqual(t.maxAlive + first);
    }
    expect(state().roomState).toBe('CLEARED');
    expect(alive()).toHaveLength(0);
    expect(state().eventEndsAt).toBeNull();
  });

  it('Priority Target: the thief spawns with the first wave; killing it clears the room', () => {
    const { step, alive, state, internals } = setup('priority-target');
    step(COMBAT_TUNING.dungeonRun.waveDelayMs);
    const thief = [...internals.enemies.values()].find((e) => e.enemyId === PRIORITY_TARGET_ENEMY_ID);
    expect(thief?.alive).toBe(true);
    // It summons adds while alive
    const before = alive().length;
    step(COMBAT_TUNING.dungeonRun.roomEvents.thiefSummonIntervalMs);
    expect(alive().length).toBe(before + 1);
    thief!.alive = false;
    step(33);
    expect(state().roomState).toBe('CLEARED');
    expect(alive()).toHaveLength(0);
  });

  it('Rune Pulse: each volley drops room telegraphs, the first under a living player', () => {
    const { step, pos, internals } = setup('rune-pulse');
    const t = COMBAT_TUNING.dungeonRun.roomEvents;
    step(COMBAT_TUNING.dungeonRun.waveDelayMs);
    expect(internals.telegraphs.filter((tg) => tg.casterId.startsWith(ENV_CASTER_PREFIX))).toHaveLength(0);
    step(t.pulseIntervalMs);
    const runes = internals.telegraphs.filter((tg) => tg.casterId.startsWith(ENV_CASTER_PREFIX));
    expect(runes).toHaveLength(t.pulsesPerVolley);
    expect(runes.some((tg) => tg.originX === pos.x && tg.originY === pos.y)).toBe(true);
  });
});
