import type { DungeonRunState } from '../shared/combat.js';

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
