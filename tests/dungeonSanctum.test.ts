import { afterEach, describe, expect, it } from 'vitest';
import { CombatEngine } from '../server/combatEngine.js';
import { ENEMY_ARCHETYPES, ENEMY_DEFS } from '../shared/combat.js';
import { COMBAT_TUNING } from '../shared/combatTuning.js';
import { createDungeonSeed } from '../shared/dungeonGenerator.js';
import { DUNGEON_ZONES, MAP_ROWS, PRIORITY_TARGET_ENEMY_ID, ROOM_KINDS, isMerchantKind } from '../shared/dungeons.js';
import { DUNGEON_ROOM_DEFINITIONS, clearDungeonArena, type ArenaRect } from '../shared/world.js';
import { standOnObjective } from './runHelpers.js';

const KEY = 'dungeon:eclipse-sanctum:sanctum-test';
const ZONE = DUNGEON_ZONES['eclipse-sanctum'];
afterEach(() => clearDungeonArena(KEY));

const center = (r: ArenaRect) => ({ x: r.x + r.width / 2, y: r.y + r.height / 2 });

describe('Eclipse Sanctum on the run system (#133)', () => {
  it('has its own arenas for every room kind and a roster of matching archetypes', () => {
    for (const kind of ROOM_KINDS) {
      for (const id of ZONE.templates[kind]) {
        expect(id === 'eclipse-sanctum' || id.startsWith('sanctum-'), id).toBe(true);
      }
    }
    for (const archetype of ENEMY_ARCHETYPES) {
      expect(ZONE.roster[archetype].length, archetype).toBeGreaterThan(0);
      for (const id of ZONE.roster[archetype]) expect(ENEMY_DEFS[id]?.archetype, id).toBe(archetype);
    }
    expect(ZONE.encounters.boss).toEqual(['eclipse-archon']);
    expect(COMBAT_TUNING.dungeonRun.parTimeMs['eclipse-sanctum']).toBeGreaterThan(0);
  });

  it('completes a full Sanctum run: Sanctum arenas on every node, Archon in the boss room, VICTORY with a rank', () => {
    const pos = { connectionId: 'c1', userId: 'u1', username: 'Hero', x: 600, y: 160, facing: 'down' as const };
    const ended: string[] = [];
    const engine = new CombatEngine({
      roomId: KEY,
      dungeonConfig: { instanceId: KEY, dungeonId: 'eclipse-sanctum', difficulty: 'starlit-hard', seed: createDungeonSeed('eclipse-sanctum') },
      getHumanPositions: () => [pos],
      moveHuman: (_c, x, y) => Object.assign(pos, { x, y }),
      broadcast: () => {},
      onEnemyDefeatedReward: () => {},
      onDungeonRunEnded: (r) => ended.push(r.record.outcome),
    });
    engine.addPlayer('c1', 'u1');
    const enemies = (engine as unknown as { enemies: Map<string, { alive: boolean; enemyId: string }> }).enemies;
    const state = () => engine.getDungeonState()!;
    const arena = () => DUNGEON_ROOM_DEFINITIONS[state().arenaId].arena!;
    let t = 1_000;
    const step = (ms: number) => engine.tick(ms, (t += ms));

    step(33);
    step(COMBAT_TUNING.dungeonRun.introSplashMs);
    const seenEnemies = new Set<string>();
    for (let room = 0; room < MAP_ROWS.length; room++) {
      expect(state().roomIndex).toBe(room);
      expect(ZONE.templates[state().roomKind]).toContain(state().arenaId);
      if (isMerchantKind(state().roomKind)) {
        Object.assign(pos, center(arena().readyPad!));
        step(33);
        step(COMBAT_TUNING.dungeonRun.readyPadHoldMs + 100);
        continue;
      }
      for (let guard = 0; guard < 200 && state().roomState === 'LOCKED_COMBAT'; guard++) {
        standOnObjective(state(), [pos]);
        step(COMBAT_TUNING.dungeonRun.waveDelayMs);
        for (const e of enemies.values()) {
          if (!e.alive) continue;
          seenEnemies.add(e.enemyId);
          e.alive = false;
        }
        step(33);
      }
      expect(state().roomState).toBe('CLEARED');
      if (room === MAP_ROWS.length - 1) break;
      Object.assign(pos, center(arena().exitGate));
      step(33);
    }

    expect(state().lifecycle).toBe('SUMMARY');
    expect(state().outcome).toBe('VICTORY');
    expect(state().summary?.rank).toBeTruthy();
    expect(ended).toEqual(['VICTORY']);
    expect(seenEnemies.has('eclipse-archon')).toBe(true);
    const roster = new Set([...Object.values(ZONE.roster).flat(), 'eclipse-archon', PRIORITY_TARGET_ENEMY_ID]);
    for (const id of seenEnemies) expect(roster.has(id), id).toBe(true);
  });
});
