import type { DungeonRun } from '../server/dungeonRun.js';
import type { DungeonRunState } from '../shared/combat.js';
import type { GeneratedDungeon, GeneratedRoomNode } from '../shared/dungeonGenerator.js';
import { MAP_ROWS, type RoomKind } from '../shared/dungeons.js';

/**
 * Test-only: moves players onto the room event's objective (#159), so kill-everything loops still finish
 * Plates and Braziers rooms. Plates: one player per plate. Braziers: the first player steps onto the next one.
 */
export function standOnObjective(state: DungeonRunState, positions: Array<{ x: number; y: number }>): void {
  const markers = state.eventMarkers;
  if (state.roomState !== 'LOCKED_COMBAT' || markers.length === 0) return;
  if (state.roomEvent === 'hold-plates') {
    positions.forEach((p, i) => Object.assign(p, { x: markers[i % markers.length]!.x, y: markers[i % markers.length]!.y }));
    return;
  }
  const next = markers.find((m) => !m.lit && m.order === (state.eventProgress?.done ?? 0));
  if (next) Object.assign(positions[0]!, { x: next.x, y: next.y });
}

/** Map row of a fixed-kind row (intro, rest, elite, boss) (#163). */
export const rowOf = (kind: 'intro' | 'rest' | 'elite' | 'boss'): number => MAP_ROWS.findIndex((r) => 'kind' in r && r.kind === kind);

/** First node of a kind; throws when the seed rolled none (pick another seed). */
export function nodeOfKind(g: GeneratedDungeon, kind: RoomKind): GeneratedRoomNode {
  const node = g.nodes.find((n) => n.kind === kind);
  if (!node) throw new Error(`seed ${g.spec.seed} has no ${kind} node`);
  return node;
}

/** Enters the first node of a kind directly. */
export function jumpToKind(run: DungeonRun, kind: RoomKind, now: number): GeneratedRoomNode {
  const node = nodeOfKind(run.generated, kind);
  run.jumpToNode(node.id, now);
  return node;
}
