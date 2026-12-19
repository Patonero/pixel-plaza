import { afterEach, describe, expect, it } from 'vitest';
import { CombatEngine } from '../server/combatEngine.js';
import { COMBAT_TUNING } from '../shared/combatTuning.js';
import { clearDungeonArena, DUNGEON_ROOM_DEFINITIONS, type ArenaRect } from '../shared/world.js';
import { rowOf } from './runHelpers.js';

const KEY = 'dungeon:sunken-crypt:door-test';
afterEach(() => clearDungeonArena(KEY));

const center = (r: ArenaRect) => ({ x: r.x + r.width / 2, y: r.y + r.height / 2 });
type Pos = { connectionId: string; userId: string; username: string; x: number; y: number; facing: 'down' };

/** A party in the rest room: free, so its doors open on entry; the next row has two columns. */
function setup(players: number) {
  const positions: Pos[] = Array.from({ length: players }, (_, i) => ({ connectionId: `c${i + 1}`, userId: `u${i + 1}`, username: `P${i + 1}`, x: 600, y: 160, facing: 'down' }));
  const engine = new CombatEngine({
    roomId: KEY,
    dungeonConfig: { instanceId: KEY, dungeonId: 'sunken-crypt', difficulty: 'normal', seed: 'CRYPT-7K4M9P' },
    getHumanPositions: () => positions,
    moveHuman: () => {},
    broadcast: () => {},
    onEnemyDefeatedReward: () => {},
  });
  for (const p of positions) engine.addPlayer(p.connectionId, p.userId);
  const run = engine.dungeonRun!;
  let t = 1_000;
  run.jumpToRoom(rowOf('rest'), t);
  const rest = run.room;
  const gates = DUNGEON_ROOM_DEFINITIONS[rest.templateId].arena!.exitGates;
  const step = (ms: number) => engine.tick(ms, (t += ms));
  const stand = (i: number, gate: number | null) => Object.assign(positions[i]!, gate === null ? { x: 600, y: 160 } : center(gates[gate]!));
  return { engine, run, rest, positions, step, stand, state: () => engine.getDungeonState()!, now: () => t };
}

describe('door vote (#164)', () => {
  it('shows one door per next node once the room is open', () => {
    const { state, rest } = setup(1);
    expect(state().roomState).toBe('CLEARED');
    expect(state().doors.map((d) => d.kind)).toEqual(rest.next.map((id) => state().map.find((n) => n.id === id)!.kind));
    expect(state().map.length).toBeGreaterThan(rest.next.length);
    expect(state().pathNodeIds.at(-1)).toBe(rest.id);
  });

  it('solo: walking into a door takes it at once', () => {
    const { run, rest, stand, step } = setup(1);
    stand(0, 1);
    step(33);
    expect(run.room.id).toBe(rest.next[1]);
  });

  it('party: everyone in one door for the hold time takes it', () => {
    const { run, rest, stand, step, state } = setup(2);
    stand(0, 1);
    stand(1, 1);
    step(33);
    expect(state().doors[1]!.count).toBe(2);
    expect(run.room.id).toBe(rest.id);
    step(COMBAT_TUNING.dungeonRun.readyPadHoldMs + 33);
    expect(run.room.id).toBe(rest.next[1]);
  });

  it('split party: the plurality wins after the vote timeout', () => {
    const { run, rest, stand, step, state, now } = setup(3);
    stand(0, 1);
    stand(1, 1);
    stand(2, 0);
    step(33);
    expect(state().doorVoteEndsAt).toBe(now() + COMBAT_TUNING.dungeonRun.doorVoteTimeoutMs);
    step(COMBAT_TUNING.dungeonRun.doorVoteTimeoutMs - 100);
    expect(run.room.id).toBe(rest.id);
    step(200);
    expect(run.room.id).toBe(rest.next[1]);
  });

  it('tie: the lower column wins', () => {
    const { run, rest, stand, step } = setup(2);
    stand(0, 1);
    stand(1, 0);
    step(33);
    step(COMBAT_TUNING.dungeonRun.doorVoteTimeoutMs + 33);
    expect(run.room.id).toBe(rest.next[0]);
  });

  it('a late joiner counts in the vote', () => {
    const { engine, run, rest, positions, stand, step, state } = setup(1);
    positions.push({ connectionId: 'c2', userId: 'u2', username: 'Late', x: 600, y: 160, facing: 'down' });
    engine.addPlayer('c2', 'u2');
    stand(0, 1);
    step(33);
    // Solo rules no longer apply: the newcomer must join or the vote runs out
    expect(run.room.id).toBe(rest.id);
    expect(state().doorNeed).toBe(2);
    stand(1, 1);
    step(33);
    step(COMBAT_TUNING.dungeonRun.readyPadHoldMs + 33);
    expect(run.room.id).toBe(rest.next[1]);
  });

  it('a grace pause mid-vote keeps the time left on the vote', () => {
    const { run, rest, stand, step, state, now } = setup(2);
    stand(0, 1);
    stand(1, 0);
    step(33);
    const left = state().doorVoteEndsAt! - now();
    run.pause(now());
    const pausedFor = 30_000;
    run.resume(now() + pausedFor);
    expect(state().doorVoteEndsAt! - (now() + pausedFor)).toBe(left);
    expect(run.room.id).toBe(rest.id);
  });
});
