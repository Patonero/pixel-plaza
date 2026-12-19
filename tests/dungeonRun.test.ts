import { afterEach, describe, expect, it } from 'vitest';
import { CombatEngine } from '../server/combatEngine.js';
import { planRoomWaves } from '../server/dungeonRun.js';
import { ENEMY_DEFS, type DifficultyId } from '../shared/combat.js';
import { COMBAT_TUNING } from '../shared/combatTuning.js';
import { GENERATOR_VERSION, createDungeonSeed, generateDungeon } from '../shared/dungeonGenerator.js';
import { DUNGEON_ZONES, ENCOUNTERS, MAP_ROWS, PRIORITY_TARGET_ENEMY_ID, isMerchantKind } from '../shared/dungeons.js';
import { mulberry32 } from '../shared/prng.js';
import { jumpToKind, rowOf, standOnObjective } from './runHelpers.js';
import { DUNGEON_ROOM_DEFINITIONS, clearDungeonArena, getDungeonArena, type ArenaRect } from '../shared/world.js';

const KEY = 'dungeon:sunken-crypt:run-test';
const SEED = 'CRYPT-7K4M9P';

afterEach(() => clearDungeonArena(KEY));

type Pos = { connectionId: string; userId: string; username: string; x: number; y: number; facing: 'down' };

function setup(difficulty: DifficultyId = 'normal') {
  const positions: Pos[] = ['1', '2'].map((n) => ({
    connectionId: `c${n}`,
    userId: `u${n}`,
    username: `Hero${n}`,
    x: 600,
    y: 160,
    facing: 'down',
  }));
  const cleared: string[][] = [];
  const engine = new CombatEngine({
    roomId: KEY,
    dungeonConfig: { instanceId: KEY, dungeonId: 'sunken-crypt', difficulty, seed: SEED },
    getHumanPositions: () => positions,
    moveHuman: (connId, x, y) => Object.assign(positions.find((p) => p.connectionId === connId)!, { x, y }),
    broadcast: () => {},
    onEnemyDefeatedReward: () => {},
    onDungeonCleared: (ids) => cleared.push(ids),
  });
  for (const p of positions) engine.addPlayer(p.connectionId, p.userId);
  const enemies = () => (engine as unknown as { enemies: Map<string, { alive: boolean; enemyId: string; speedMult: number }> }).enemies;
  return { engine, positions, cleared, enemies, state: () => engine.getDungeonState()! };
}

const center = (r: ArenaRect) => ({ x: r.x + r.width / 2, y: r.y + r.height / 2 });

describe('dungeon run (#124, #163)', () => {
  it('runs a full map path: exits stay locked until clear, rest pauses the clock, a door needs everyone', () => {
    const { engine, positions, cleared, enemies, state } = setup();
    const arena = () => DUNGEON_ROOM_DEFINITIONS[state().arenaId].arena!;
    let t = 1_000;
    const step = (ms: number) => {
      t += ms;
      engine.tick(ms, t);
    };
    const gate0 = () => center(arena().exitGates[0]!);
    // The whole party walks into door 0 and holds it
    const exitParty = () => {
      for (const p of positions) Object.assign(p, gate0());
      step(33);
      step(COMBAT_TUNING.dungeonRun.readyPadHoldMs + 33);
      for (const p of positions) Object.assign(p, { x: 600, y: 160 });
    };

    step(33);
    expect(state().lifecycle).toBe('INTRO');
    step(COMBAT_TUNING.dungeonRun.introSplashMs);
    expect(state().lifecycle).toBe('ACTIVE');

    const kinds: string[] = [];
    for (let room = 0; room < MAP_ROWS.length; room++) {
      expect(state().roomIndex).toBe(room);
      kinds.push(state().roomKind);
      if (room === 2) {
        positions.push({ connectionId: 'c3', userId: 'u3', username: 'Late', x: 600, y: 160, facing: 'down' });
        engine.addPlayer('c3', 'u3');
        expect(engine.dungeonRun!.players.get('u3')!.joinedAtStep).toBe(2);
        expect(engine.dungeonRun!.partySizePeak).toBe(3);
      }
      if (state().roomKind === 'treasure' || state().roomKind === 'event' || isMerchantKind(state().roomKind)) {
        // No fight: the doors open on entry
        expect(state().roomState).toBe('CLEARED');
        expect(getDungeonArena(KEY)?.gateLocked).toBe(false);
        const elapsed = state().activeElapsedMs;
        step(5_000);
        // Rest pauses the clock; the other free rooms do not
        if (state().roomKind === 'rest') expect(state().activeElapsedMs).toBe(elapsed);
        else expect(state().activeElapsedMs).toBeGreaterThan(elapsed);
        // One player in a door is not enough for the party
        Object.assign(positions[0]!, gate0());
        step(33);
        step(COMBAT_TUNING.dungeonRun.readyPadHoldMs + 33);
        expect(state().roomIndex).toBe(room);
        expect(state().doors[0]!.count).toBe(1);
        exitParty();
        continue;
      }

      expect(state().roomState).toBe('LOCKED_COMBAT');
      expect(getDungeonArena(KEY)?.gateLocked).toBe(true);
      expect(state().doors).toHaveLength(0);
      // Standing in a locked exit does nothing
      for (const p of positions) Object.assign(p, gate0());
      step(33);
      step(COMBAT_TUNING.dungeonRun.readyPadHoldMs + 33);
      expect(state().roomIndex).toBe(room);
      // Step back out, so a room that clears mid-step (Survive timer) waits for the gate walk below
      for (const p of positions) Object.assign(p, { x: 600, y: 160 });

      let waves = 0;
      // Enough steps for a Survive room to time out (#158)
      for (let guard = 0; guard < 200 && state().roomState === 'LOCKED_COMBAT'; guard++) {
        standOnObjective(state(), positions);
        step(COMBAT_TUNING.dungeonRun.waveDelayMs);
        let killed = 0;
        for (const e of enemies().values()) {
          if (e.alive) {
            e.alive = false;
            killed++;
          }
        }
        if (killed > 0) waves++;
        step(33);
      }
      expect(waves).toBeGreaterThan(0);
      expect(state().roomState).toBe('CLEARED');
      if (room === MAP_ROWS.length - 1) break;

      for (const p of positions) Object.assign(p, { x: 600, y: 160 });
      step(33);
      expect(getDungeonArena(KEY)?.gateLocked).toBe(false);
      exitParty();
    }

    expect(state().lifecycle).toBe('SUMMARY');
    expect(state().clearedAt).not.toBeNull();
    expect(cleared).toEqual([['u1', 'u2', 'u3']]);
    expect(engine.isBossPulled()).toBe(true);
    expect(engine.dungeonRun!.roomClearTimesMs).toHaveLength(MAP_ROWS.length);
    expect(engine.dungeonRun!.pathNodeIds).toHaveLength(MAP_ROWS.length);
    expect(kinds[rowOf('rest')]).toBe('rest');
    expect(kinds.at(-1)).toBe('boss');
    expect(state().activeElapsedMs).toBeGreaterThan(0);
  });

  it('draws the same waves for the same seed, and spawns them in that order', () => {
    const spec = { seed: SEED, generatorVersion: GENERATOR_VERSION, dungeonId: 'sunken-crypt' as const, difficulty: 'normal' as const };
    const plan = (s: typeof spec) => {
      const g = generateDungeon(s);
      return g.nodes.map((r) => planRoomWaves(g, r));
    };
    expect(plan(spec)).toEqual(plan(spec));
    const seeds = Array.from({ length: 20 }, (_, i) => createDungeonSeed('sunken-crypt', mulberry32(i + 7)));
    expect(new Set(seeds.map((seed) => JSON.stringify(plan({ ...spec, seed })))).size).toBeGreaterThan(1);

    const { engine, enemies } = setup();
    const fight = jumpToKind(engine.dungeonRun!, 'combat', 1_000);
    engine.tick(0, 1_000 + COMBAT_TUNING.dungeonRun.waveDelayMs);
    // The priority-target event adds its thief after the planned wave
    const spawned = [...enemies().values()].map((e) => e.enemyId).filter((id) => id !== PRIORITY_TARGET_ENEMY_ID);
    expect(spawned).toEqual(planRoomWaves(generateDungeon(spec), fight)[0]!.map((s) => s.enemyId));
  });

  it('ends the intro early once every present player votes to skip', () => {
    const { engine, state } = setup();
    engine.tick(33, 1_000);
    expect(engine.skipIntro('c1', 1_100)).toBe(true);
    expect(state().lifecycle).toBe('INTRO');
    engine.skipIntro('c2', 1_200);
    expect(state().lifecycle).toBe('ACTIVE');
  });

  it('only references defined encounters with stocked archetypes', () => {
    for (const zone of Object.values(DUNGEON_ZONES)) {
      for (const ids of Object.values(zone.encounters)) {
        for (const id of ids ?? []) {
          const enc = ENCOUNTERS[id];
          expect(enc, id).toBeDefined();
          for (const slot of enc!.waves.flat()) expect(zone.roster[slot.archetype].length, `${id} ${slot.archetype}`).toBeGreaterThan(0);
        }
      }
      for (const ids of Object.values(zone.roster)) for (const id of ids) expect(ENEMY_DEFS[id], id).toBeDefined();
    }
  });
});
