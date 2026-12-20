import { afterEach, describe, expect, it } from 'vitest';
import { CombatEngine } from '../server/combatEngine.js';
import { ENV_CASTER_PREFIX } from '../shared/combat.js';
import { COMBAT_TUNING } from '../shared/combatTuning.js';
import { GENERATOR_VERSION, createDungeonSeed, generateDungeon } from '../shared/dungeonGenerator.js';
import { DUNGEON_ZONES, PRIORITY_TARGET_ENEMY_ID, ROOM_EVENT_IDS, type RoomEventId, type RoomKind } from '../shared/dungeons.js';
import { mulberry32 } from '../shared/prng.js';
import { clearDungeonArena } from '../shared/world.js';
import { isPackRoom } from './runHelpers.js';

const KEY = 'dungeon:sunken-crypt:event-test';
afterEach(() => clearDungeonArena(KEY));

const spec = (seed: string) => ({ seed, generatorVersion: GENERATOR_VERSION, dungeonId: 'sunken-crypt' as const, difficulty: 'normal' as const });
const SEEDS = Array.from({ length: 200 }, (_, i) => createDungeonSeed('sunken-crypt', mulberry32(i + 1)));

/** A seed and node of this kind that rolls the event. */
function seedWithEvent(event: RoomEventId, kind: RoomKind): { seed: string; nodeId: string } {
  for (const seed of SEEDS) {
    const node = generateDungeon(spec(seed)).nodes.find((n) => n.kind === kind && n.roomEventId === event);
    if (node) return { seed, nodeId: node.id };
  }
  throw new Error(`no seed rolls ${event}`);
}

type Enemy = { alive: boolean; enemyId: string };
type Telegraph = { casterId: string; originX: number; originY: number };

function setup(event: RoomEventId, kind: RoomKind = 'combat', players = 1) {
  const { seed, nodeId } = seedWithEvent(event, kind);
  const all = Array.from({ length: players }, (_, i) => ({ connectionId: `c${i + 1}`, userId: `u${i + 1}`, username: `P${i + 1}`, x: 600, y: 160, facing: 'down' as const }));
  const pos = all[0]!;
  const engine = new CombatEngine({
    roomId: KEY,
    dungeonConfig: { instanceId: KEY, dungeonId: 'sunken-crypt', difficulty: 'normal', seed },
    getHumanPositions: () => all,
    moveHuman: (c, x, y) => Object.assign(all.find((p) => p.connectionId === c)!, { x, y }),
    broadcast: () => {},
    onEnemyDefeatedReward: () => {},
  });
  for (const p of all) engine.addPlayer(p.connectionId, p.userId);
  const internals = engine as unknown as { enemies: Map<string, Enemy>; telegraphs: Telegraph[] };
  engine.dungeonRun!.jumpToNode(nodeId, 1_000);
  let t = 1_000;
  const step = (ms: number) => engine.tick(ms, (t += ms));
  const alive = () => [...internals.enemies.values()].filter((e) => e.alive);
  return { engine, pos, all, internals, step, alive, state: () => engine.getDungeonState()!, now: () => t };
}

describe('room events (#158)', () => {
  it('rolls events from the seed: same seed → same events; only room kinds with a pool get one; every event appears', () => {
    const zone = DUNGEON_ZONES['sunken-crypt'];
    const seen = new Set<RoomEventId>();
    for (const seed of SEEDS.slice(0, 60)) {
      const a = generateDungeon(spec(seed)).nodes;
      expect(generateDungeon(spec(seed)).nodes.map((r) => r.roomEventId)).toEqual(a.map((r) => r.roomEventId));
      for (const room of a) {
        const pool = zone.roomEvents[room.kind];
        // Trigger-pack rooms (#168) never carry an event
        if (!pool?.length || isPackRoom(room)) expect(room.roomEventId).toBeNull();
        else expect(pool).toContain(room.roomEventId);
        if (room.roomEventId) seen.add(room.roomEventId);
      }
    }
    expect([...seen].sort()).toEqual([...ROOM_EVENT_IDS].sort());
  });

  it('Survive: waves come on a clock, the room opens when the timer ends even with enemies alive', () => {
    const { engine, step, alive, state } = setup('survive');
    const t = COMBAT_TUNING.dungeonRun.roomEvents;
    // The test checks the clock, not survival: the solo player cannot die here
    (engine as unknown as { players: Map<string, { invulnUntil: number }> }).players.get('c1')!.invulnUntil = Number.POSITIVE_INFINITY;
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
    expect(state().lifecycle).toBe('ACTIVE');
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

  it('Hold the Plates: plates sit clear of each other; the countdown runs only while enough plates are held', () => {
    const { step, all, state, alive } = setup('hold-plates', 'combat', 2);
    const t = COMBAT_TUNING.dungeonRun.roomEvents;
    const plates = state().eventMarkers;
    expect(plates).toHaveLength(t.plateCount);
    for (const a of plates) for (const b of plates) if (a !== b) expect(Math.hypot(a.x - b.x, a.y - b.y)).toBeGreaterThan(2 * t.plateRadiusPx);
    expect(state().eventProgress).toEqual({ done: 0, need: 2 });
    // One of two players on a plate is not enough
    Object.assign(all[0]!, { x: plates[0]!.x, y: plates[0]!.y });
    step(1_000);
    expect(state().eventEndsAt).toBeNull();
    expect(state().eventProgress).toEqual({ done: 1, need: 2 });
    Object.assign(all[1]!, { x: plates[1]!.x, y: plates[1]!.y });
    step(33);
    expect(state().eventEndsAt).not.toBeNull();
    step(t.plateHoldMs / 2);
    // Stepping off pauses the clock with the time left
    Object.assign(all[1]!, { x: 600, y: 160 });
    step(33);
    expect(state().eventEndsAt).toBeNull();
    const left = state().eventRemainingMs!;
    expect(left).toBeGreaterThan(0);
    expect(left).toBeLessThan(t.plateHoldMs);
    step(5_000);
    expect(state().eventRemainingMs).toBe(left);
    Object.assign(all[1]!, { x: plates[2]!.x, y: plates[2]!.y });
    step(33);
    step(left + 50);
    expect(state().roomState).toBe('CLEARED');
    expect(alive()).toHaveLength(0);
  });

  it('Hold the Plates: kills take time off the hold, held or paused; fewer enemies stay alive than in Survive (#199)', () => {
    const { engine, step, pos, state, alive, internals, now } = setup('hold-plates');
    const t = COMBAT_TUNING.dungeonRun.roomEvents;
    (engine as unknown as { players: Map<string, { invulnUntil: number }> }).players.get('c1')!.invulnUntil = Number.POSITIVE_INFINITY;
    const kill = () => (engine as unknown as { handleEnemyDefeated(e: Enemy, now: number): void }).handleEnemyDefeated(alive()[0]!, now());
    step(COMBAT_TUNING.dungeonRun.waveDelayMs);
    const first = alive().length;
    expect(first).toBeGreaterThan(1);
    // Paused: the time left drops
    kill();
    expect(state().eventRemainingMs).toBe(t.plateHoldMs - t.plateKillCutMs);
    // Held: the end moves closer
    Object.assign(pos, { x: state().eventMarkers[0]!.x, y: state().eventMarkers[0]!.y });
    step(33);
    const endsAt = state().eventEndsAt!;
    kill();
    expect(state().eventEndsAt).toBe(endsAt - t.plateKillCutMs);
    // Off the plates, waves keep coming but stop at the Plates cap
    Object.assign(pos, { x: 600, y: 160 });
    step(33);
    for (let i = 0; i < 40; i++) {
      step(t.surviveWaveIntervalMs / 4);
      expect(alive().length).toBeLessThanOrEqual(t.plateMaxAlive + first);
    }
    expect(internals.enemies.size).toBeGreaterThan(0);
    expect(state().roomState).toBe('LOCKED_COMBAT');
  });

  it('Hold the Plates: a solo player needs one plate', () => {
    const { step, pos, state } = setup('hold-plates');
    expect(state().eventProgress?.need).toBe(1);
    Object.assign(pos, { x: state().eventMarkers[0]!.x, y: state().eventMarkers[0]!.y });
    step(33);
    step(COMBAT_TUNING.dungeonRun.roomEvents.plateHoldMs + 50);
    expect(state().roomState).toBe('CLEARED');
  });

  it('Brazier Order: the order is seeded; a wrong brazier resets, replays and spawns a swarmer; the right order opens the room', () => {
    const { step, pos, state, alive } = setup('brazier-order', 'twist');
    const t = COMBAT_TUNING.dungeonRun.roomEvents;
    const braziers = state().eventMarkers;
    expect(braziers).toHaveLength(t.brazierCount);
    expect(braziers.map((b) => b.order).sort()).toEqual(braziers.map((_, i) => i));
    const byOrder = (o: number) => state().eventMarkers.find((b) => b.order === o)!;
    const away = { x: 600, y: 160 };
    // First one right, then a wrong one
    Object.assign(pos, { x: byOrder(0).x, y: byOrder(0).y });
    step(33);
    expect(state().eventProgress).toEqual({ done: 1, need: t.brazierCount });
    Object.assign(pos, away);
    step(33);
    const cycleBefore = state().eventCycleAt;
    const before = alive().length;
    Object.assign(pos, { x: byOrder(2).x, y: byOrder(2).y });
    step(33);
    expect(state().eventProgress).toEqual({ done: 0, need: t.brazierCount });
    expect(state().eventMarkers.every((b) => !b.lit)).toBe(true);
    expect(state().eventCycleAt).toBeGreaterThan(cycleBefore!);
    expect(alive().length).toBe(before + 1);
    for (let o = 0; o < t.brazierCount; o++) {
      Object.assign(pos, away);
      step(33);
      Object.assign(pos, { x: byOrder(o).x, y: byOrder(o).y });
      step(33);
    }
    expect(state().roomState).toBe('CLEARED');
    expect(alive()).toHaveLength(0);
  });
});
