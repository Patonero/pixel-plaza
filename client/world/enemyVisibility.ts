import type { CombatSnapshotState } from '@shared/combat';
import { COMBAT_TUNING } from '@shared/combatTuning';
import type { CombatJuiceController } from './combatJuice';
import { isFogActive, isPointVisible } from './drawLighting';

/**
 * Fog of war, entity side (#316): what the party cannot see this frame. Filled once per frame before the combat
 * draws; empty when fog is off. Draws, hover and aim assist all read these sets, so nothing leaks a hidden enemy.
 */
export const hiddenEnemies = new Set<string>();
export const hiddenPickups = new Set<string>();

/** Last-seen silhouettes: enemy id -> x, y, radius, time it left vision. Entries are reused. */
const ghosts = new Map<string, { x: number; y: number; r: number; at: number }>();

/** A new room under the same room key: old silhouettes must not show in it */
export function clearEnemyGhosts(): void {
  ghosts.clear();
}

export function updateHiddenEntities(
  roomId: string,
  combat: CombatSnapshotState | null,
  viewers: readonly number[],
  wallNow: number,
  juice?: CombatJuiceController,
  viewerBonuses?: readonly number[]
): void {
  hiddenEnemies.clear();
  hiddenPickups.clear();
  if (!combat || !isFogActive(roomId)) {
    ghosts.clear();
    return;
  }
  const enemies = combat.enemies;
  for (let i = 0; i < enemies.length; i++) {
    const e = enemies[i]!;
    if (!e.alive) {
      ghosts.delete(e.id);
      continue;
    }
    const p = juice ? juice.getEnemyRenderPos(e) : e;
    const seen =
      (e.revealUntil !== undefined && e.revealUntil > wallNow) ||
      isPointVisible(roomId, p.x, p.y, viewers, viewerBonuses);
    if (seen) {
      const g = ghosts.get(e.id);
      if (g) {
        g.x = p.x;
        g.y = p.y;
        g.r = e.radius;
        g.at = 0;
      } else ghosts.set(e.id, { x: p.x, y: p.y, r: e.radius, at: 0 });
      continue;
    }
    hiddenEnemies.add(e.id);
    const g = ghosts.get(e.id);
    if (g && g.at === 0) g.at = wallNow; // just left vision: the ghost starts fading from its last seen spot
  }
  if (COMBAT_TUNING.dungeonRun.visibility.pickupsVisible < 1) {
    const pickups = combat.pickups ?? [];
    for (let i = 0; i < pickups.length; i++) {
      const pk = pickups[i]!;
      if (!isPointVisible(roomId, pk.x, pk.y, viewers, viewerBonuses)) hiddenPickups.add(pk.id);
    }
  }
}

// Per-call state for the ghost pass, so forEach takes a module function, not a new closure each frame
let gCtx: CanvasRenderingContext2D | null = null;
let gNow = 0;
let gMs = 0;
function drawGhost(g: { x: number; y: number; r: number; at: number }, id: string): void {
  if (g.at === 0 || !gCtx) return;
  const t = (gNow - g.at) / gMs;
  if (t >= 1 || gMs <= 0) {
    ghosts.delete(id);
    return;
  }
  gCtx.globalAlpha = 0.5 * (1 - t);
  gCtx.beginPath();
  gCtx.arc(g.x, g.y, g.r, 0, Math.PI * 2);
  gCtx.stroke();
}

/** Faint fading rings where hidden enemies were last seen. */
export function drawEnemyGhosts(ctx: CanvasRenderingContext2D, wallNow: number): void {
  if (ghosts.size === 0) return;
  gCtx = ctx;
  gNow = wallNow;
  gMs = COMBAT_TUNING.dungeonRun.visibility.ghostMs;
  ctx.save();
  ctx.strokeStyle = '#94a3b8';
  ctx.lineWidth = 2;
  ctx.setLineDash(GHOST_DASH);
  ghosts.forEach(drawGhost);
  ctx.restore();
  gCtx = null;
}
const GHOST_DASH = [4, 4];
