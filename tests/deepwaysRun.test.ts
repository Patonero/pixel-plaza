import { afterEach, describe, expect, it } from 'vitest';
import { CombatEngine, DEEPWAYS_RECORD_KEY, type DungeonRunResult } from '../server/combatEngine.js';
import { COMBAT_TUNING } from '../shared/combatTuning.js';
import { doorInsidePoint, oppositeDoor } from '../shared/deepwaysDoors.js';
import type { DeepwaysRoomNode } from '../shared/deepwaysGenerator.js';
import type { KeywordTriple } from '../shared/keywords.js';
import type { ServerMessage } from '../shared/protocol.js';
import { clearDungeonArena, getArenaDefinition, type ArenaRect } from '../shared/world.js';

// #382: Deepways crawl mode inside DungeonRun
const KEY = 'dungeon:deepways:run-test';
const TRIPLE: KeywordTriple = ['ember', 'hollow', 'shallow'];
const SIDE_DX = [0, 1, 0, -1];
const SIDE_DY = [-1, 0, 1, 0];
afterEach(() => clearDungeonArena(KEY));

const centre = (r: ArenaRect) => ({ x: r.x + r.width / 2, y: r.y + r.height / 2 });
type Pos = { connectionId: string; userId: string; username: string; x: number; y: number; facing: 'down' };

function setup(players = 1) {
  const positions: Pos[] = Array.from({ length: players }, (_, i) => ({ connectionId: `c${i + 1}`, userId: `u${i + 1}`, username: `P${i + 1}`, x: 600, y: 500, facing: 'down' }));
  const sent: ServerMessage[] = [];
  const results: DungeonRunResult[] = [];
  const engine = new CombatEngine({
    roomId: KEY,
    dungeonConfig: { instanceId: KEY, dungeonId: 'sunken-crypt', difficulty: 'normal', mode: 'deepways', keywords: TRIPLE, unranked: true },
    getHumanPositions: () => positions,
    moveHuman: (id, x, y) => Object.assign(positions.find((p) => p.connectionId === id)!, { x, y }),
    broadcast: (m) => sent.push(m),
    onEnemyDefeatedReward: () => {},
    onDungeonRunEnded: (r) => results.push(r),
  });
  for (const p of positions) engine.addPlayer(p.connectionId, p.userId);
  const run = engine.dungeonRun!;
  const dw = run.deepway!;
  let t = 1_000;
  const step = (ms = 33) => engine.tick(ms, (t += ms));
  run.jumpToNode(dw.entryId, t);
  const node = () => run.room as DeepwaysRoomNode;
  const state = () => engine.getDungeonState()!;
  /** Kills every wave until the room opens */
  const clear = () => {
    for (let i = 0; i < 20 && state().roomState !== 'CLEARED'; i++) {
      step(COMBAT_TUNING.dungeonRun.waveDelayMs + 33);
      engine.adminCommand('c1', 'clear_room', undefined, t);
      step();
    }
    expect(state().roomState).toBe('CLEARED');
  };
  const standAll = (r: ArenaRect, who = positions) => who.forEach((p) => Object.assign(p, centre(r)));
  /** Walks the party through door `side` of the current room */
  const walk = (side: number) => {
    standAll(getArenaDefinition(node().templateId).arena!.doorSlots![side]!);
    step();
  };
  /** Door side of the first step from the current room towards `targetId` (BFS over the floor) */
  const sideTowards = (targetId: string): number => {
    const rooms = dw.floors[node().floor]!.rooms;
    const at = (x: number, y: number) => rooms.find((r) => r.x === x && r.y === y);
    const prev = new Map<string, { from: string; side: number }>();
    const queue = [node()];
    for (let i = 0; i < queue.length; i++) {
      const cur = queue[i]!;
      for (let side = 0; side < 4; side++) {
        const next = cur.doors & (1 << side) ? at(cur.x + SIDE_DX[side]!, cur.y + SIDE_DY[side]!) : undefined;
        if (!next || next.id === node().id || prev.has(next.id)) continue;
        prev.set(next.id, { from: cur.id, side });
        queue.push(next);
      }
    }
    let id = targetId;
    while (prev.get(id)!.from !== node().id) id = prev.get(id)!.from;
    return prev.get(id)!.side;
  };
  const goTo = (targetId: string) => {
    for (let i = 0; i < 20 && node().id !== targetId; i++) {
      clear();
      walk(sideTowards(targetId));
    }
    expect(node().id).toBe(targetId);
  };
  return { engine, run, dw, positions, sent, results, step, node, state, clear, walk, goTo, standAll, now: () => t };
}

describe('Deepways crawl (#382)', () => {
  it('a full run clears floor by floor to the Idol', () => {
    const { dw, node, state, clear, goTo, standAll, step, run, results } = setup();
    expect(state().roomCount).toBe(dw.floors.length);
    for (const floor of dw.floors) {
      expect(node().id).toBe(floor.startId);
      expect(state().roomIndex).toBe(floor.index);
      expect(state().stageLabel).toBe(`B${floor.index + 1}`);
      goTo(floor.exitId);
      clear();
      if (node().role === 'idol') break;
      expect(state().doors).toHaveLength(1);
      standAll(getArenaDefinition(node().templateId).arena!.exitGates[0]!);
      step();
    }
    expect(node().id).toBe(dw.bossId);
    // #386: the Idol chest ends the run after its beat
    standAll({ ...state().chests![0]!, width: 0, height: 0 });
    step();
    step(COMBAT_TUNING.deepways.idolBeatMs);
    expect(run.lifecycle).toBe('SUMMARY');
    expect(run.outcome).toBe('VICTORY');
    expect(results).toHaveLength(1);
    expect(results[0]!.record.dungeonId).toBe(DEEPWAYS_RECORD_KEY);
    expect(results[0]!.record.isUnranked).toBe(true);
  });

  it('backtracking: a cleared room opens at once and lands the party inside the door it came through', () => {
    const { engine, dw, node, state, clear, walk, positions, step } = setup();
    const start = dw.floors[0]!.rooms[0]!;
    clear();
    const side = [0, 1, 2, 3].find((s) => start.doors & (1 << s))!;
    walk(side);
    const first = node();
    expect(first.id).not.toBe(start.id);
    expect(positions[0]).toMatchObject(doorInsidePoint(getArenaDefinition(first.templateId), oppositeDoor(side))!);
    // A room with circles has no wave clock, so it opens at once
    expect(state().roomState).toBe('CLEARED');
    const clears = state().pathNodeIds.length;
    walk(oppositeDoor(side));
    expect(node().id).toBe(start.id);
    expect(state().roomState).toBe('CLEARED');
    step(COMBAT_TUNING.dungeonRun.waveDelayMs + 33);
    expect(engine.getSnapshot().enemies.filter((e) => e.alive)).toHaveLength(0);
    expect(state().pathNodeIds).toHaveLength(clears + 1);
    walk(side);
    expect(node().id).toBe(first.id);
    expect(state().roomState).toBe('CLEARED');
  });

  it('walking back and forth adds no par time', () => {
    const { run, dw, clear, walk, node } = setup();
    const start = dw.floors[0]!.rooms[0]!;
    clear();
    const side = [0, 1, 2, 3].find((s) => start.doors & (1 << s))!;
    walk(side);
    const par = run.parMs();
    for (let i = 0; i < 4; i++) {
      clear();
      walk(oppositeDoor(side));
      clear();
      walk(side);
    }
    expect(node().id).not.toBe(start.id);
    expect(run.pathNodeIds.length).toBeGreaterThan(4);
    expect(run.parMs()).toBe(par);
  });

  it('stairs wait for every living member', () => {
    const { dw, node, state, clear, goTo, standAll, step, positions } = setup(2);
    goTo(dw.floors[0]!.exitId);
    clear();
    const stairs = getArenaDefinition(node().templateId).arena!.exitGates[0]!;
    standAll(stairs, [positions[0]!]);
    Object.assign(positions[1]!, { x: 600, y: 600 });
    step();
    expect(state().doors[0]!.count).toBe(1);
    expect(state().doorNeed).toBe(2);
    expect(node().id).toBe(dw.floors[0]!.exitId);
    standAll(stairs);
    step();
    expect(node().id).toBe(dw.floors[1]!.startId);
    expect(state().stageLabel).toBe('B2');
  });

  it('a downed member stands up free in a room not entered before or on a new floor, never on a revisit', () => {
    const { engine, dw, node, clear, walk, goTo, standAll, step, positions } = setup(2);
    const down = (engine as unknown as { players: Map<string, { fainted: boolean; hp: number }> }).players.get('c2')!;
    Object.assign(down, { fainted: true, hp: 0 });
    const start = dw.floors[0]!.rooms[0]!;
    clear();
    const side = [0, 1, 2, 3].find((s) => start.doors & (1 << s))!;
    walk(side);
    expect(node().id).not.toBe(start.id);
    expect(down.fainted).toBe(false);
    // Walking back is no free revive
    Object.assign(down, { fainted: true, hp: 0 });
    clear();
    walk(oppositeDoor(side));
    expect(node().id).toBe(start.id);
    expect(down.fainted).toBe(true);
    goTo(dw.floors[0]!.exitId);
    clear();
    Object.assign(down, { fainted: true, hp: 0 });
    standAll(getArenaDefinition(node().templateId).arena!.exitGates[0]!, [positions[0]!]);
    step();
    expect(node().id).toBe(dw.floors[1]!.startId);
    expect(down.fainted).toBe(false);
  });

  it('sends the run-time map before the dungeon_state that plays it', () => {
    const { dw, sent, clear, walk, node, engine } = setup();
    const start = dw.floors[0]!.rooms[0]!;
    clear();
    sent.length = 0;
    walk([0, 1, 2, 3].find((s) => start.doors & (1 << s))!);
    const tpl = node().templateId;
    const mapAt = sent.findIndex((m) => m.type === 'map_update' && m.map.id === tpl);
    const stateAt = sent.findIndex((m) => m.type === 'dungeon_state' && m.dungeon.arenaId === tpl);
    expect(mapAt).toBeGreaterThanOrEqual(0);
    expect(mapAt).toBeLessThan(stateAt);
    expect(engine.runtimeMap()?.id).toBe(tpl);
  });
});

describe('Deepways floor map (#390)', () => {
  it('shows visited rooms and the rooms behind their doors, on grid cells', () => {
    const { dw, node, state, clear, walk } = setup();
    const start = dw.floors[0]!.rooms.find((r) => r.id === dw.floors[0]!.startId)!;
    const neighbours = dw.floors[0]!.rooms.filter((r) => [0, 1, 2, 3].some((s) => start.doors & (1 << s) && r.x === start.x + SIDE_DX[s]! && r.y === start.y + SIDE_DY[s]!));
    const map = () => new Map(state().map.map((n) => [n.id, n]));
    expect(map().get(start.id)).toMatchObject({ row: start.x, col: start.y, kind: start.kind });
    expect([...map().get(start.id)!.next].sort()).toEqual(neighbours.map((r) => r.id).sort());
    // A room not yet visited hides its role and doors
    for (const r of neighbours) expect(map().get(r.id)).toMatchObject({ row: r.x, col: r.y, kind: 'combat', next: [] });
    expect(map().size).toBe(1 + neighbours.length);
    clear();
    const side = [0, 1, 2, 3].find((s) => start.doors & (1 << s))!;
    walk(side);
    const first = node();
    expect(map().get(first.id)!.kind).toBe(first.kind);
    clear();
    walk(oppositeDoor(side));
    // Revisit: the path repeats ids, the map keeps one node per room
    expect(state().pathNodeIds.filter((id) => id === start.id)).toHaveLength(2);
    expect(state().map.filter((n) => n.id === start.id)).toHaveLength(1);
  });

  it('holds only the current floor once the party takes the stairs', () => {
    const { dw, node, state, clear, goTo, standAll, step } = setup();
    goTo(dw.floors[0]!.exitId);
    clear();
    expect(state().map.find((n) => n.id === node().id)!.kind).toBe('stairs');
    standAll(getArenaDefinition(node().templateId).arena!.exitGates[0]!);
    step();
    const floor2 = new Set(dw.floors[1]!.rooms.map((r) => r.id));
    expect(state().map.length).toBeGreaterThan(0);
    expect(state().map.every((n) => floor2.has(n.id))).toBe(true);
  });
});
