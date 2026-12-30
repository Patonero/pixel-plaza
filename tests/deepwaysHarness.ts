// Deepways engine harness for the #384-#386 tests: one CombatEngine in Deepways mode with fake players
import { CombatEngine, type CombatEngineOptions, type DungeonRunResult } from '../server/combatEngine.js';
import { COMBAT_TUNING } from '../shared/combatTuning.js';
import { deepwaysDungeon } from '../shared/deepwaysTemplates.js';
import type { DeepwaysDungeon, DeepwaysRole, DeepwaysRoomNode } from '../shared/deepwaysGenerator.js';
import { KEYWORDS, type KeywordTriple } from '../shared/keywords.js';
import { getArenaDefinition } from '../shared/world.js';

export const DW_KEY = 'dungeon:deepways:loot-test';

type Pos = { connectionId: string; userId: string; username: string; x: number; y: number; facing: 'down' };

const slot = (s: string) => KEYWORDS.filter((k) => k.slot === s).map((k) => k.id);
/** Every valid triple, slot order */
export const ALL_TRIPLES: KeywordTriple[] = slot('A').flatMap((a) => slot('B').flatMap((b) => slot('C').map((c): KeywordTriple => [a, b, c])));

/** First triple and room with this role that `pick` accepts */
export function findRoom(role: DeepwaysRole, pick: (dw: DeepwaysDungeon, n: DeepwaysRoomNode) => boolean = () => true): { triple: KeywordTriple; room: DeepwaysRoomNode } {
  for (const triple of ALL_TRIPLES) {
    const dw = deepwaysDungeon(triple)!;
    const room = dw.nodes.find((n) => n.role === role && pick(dw, n));
    if (room) return { triple, room };
  }
  throw new Error(`no ${role} room`);
}

export function setupDeepway(triple: KeywordTriple, players = 1, extra: Partial<CombatEngineOptions> = {}) {
  const positions: Pos[] = Array.from({ length: players }, (_, i) => ({ connectionId: `c${i + 1}`, userId: `u${i + 1}`, username: `P${i + 1}`, x: 600, y: 500, facing: 'down' }));
  const results: DungeonRunResult[] = [];
  const engine = new CombatEngine({
    roomId: DW_KEY,
    dungeonConfig: { instanceId: DW_KEY, dungeonId: 'sunken-crypt', difficulty: 'normal', mode: 'deepways', keywords: triple, unranked: true },
    getHumanPositions: () => positions,
    moveHuman: (id, x, y) => Object.assign(positions.find((p) => p.connectionId === id)!, { x, y }),
    broadcast: () => {},
    onEnemyDefeatedReward: () => {},
    onDungeonRunEnded: (r) => results.push(r),
    ...extra,
  });
  for (const p of positions) engine.addPlayer(p.connectionId, p.userId);
  const run = engine.dungeonRun!;
  let t = 1_000;
  const step = (ms = 33) => engine.tick(ms, (t += ms));
  const state = () => engine.getDungeonState()!;
  const node = () => run.room as DeepwaysRoomNode;
  const jump = (id: string) => {
    run.jumpToNode(id, t);
    positions.forEach((p) => Object.assign(p, { x: 600, y: 500 }));
    step();
  };
  const alive = () => engine.getSnapshot().enemies.filter((e) => e.alive).length;
  const killAll = () => {
    engine.adminCommand('c1', 'clear_room', undefined, t);
    step();
  };
  /** Kills waves until the room opens */
  const clear = () => {
    for (let i = 0; i < 20 && state().roomState !== 'CLEARED'; i++) {
      step(COMBAT_TUNING.dungeonRun.waveDelayMs + 33);
      killAll();
    }
  };
  const standAt = (x: number, y: number, who = positions) => who.forEach((p) => Object.assign(p, { x, y }));
  const walkDoor = (side: number) => {
    const d = getArenaDefinition(node().templateId).arena!.doorSlots![side]!;
    standAt(d.x + d.width / 2, d.y + d.height / 2);
    step();
  };
  return { engine, run, positions, results, step, state, node, jump, alive, killAll, clear, standAt, walkDoor, now: () => t };
}
