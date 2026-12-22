import { COMBAT_TUNING } from '@shared/combatTuning';
import { LIGHTING_TINTS, SANCTUM_LIGHTING_TINTS } from '@shared/dungeons';
import { DUNGEON_ROOM_DEFINITIONS, getDungeonArena } from '@shared/world';

/**
 * Dungeon darkness overlay (#125). Drawn after the floor and before telegraphs and avatars,
 * so combat reads stay crisp. Lights cut holes in an offscreen darkness layer.
 */
let layer: HTMLCanvasElement | null = null;
let lctx: CanvasRenderingContext2D | null = null;
// Unit-radius falloff; scaled per light with setTransform, so one gradient serves every radius
let falloff: CanvasGradient | null = null;

function ensureLayer(width: number, height: number): CanvasRenderingContext2D | null {
  if (!layer) {
    layer = document.createElement('canvas');
    lctx = layer.getContext('2d');
    if (!lctx) return null;
    falloff = lctx.createRadialGradient(0, 0, 0, 0, 0, 1);
    falloff.addColorStop(0, 'rgba(0,0,0,1)');
    falloff.addColorStop(0.55, 'rgba(0,0,0,0.75)');
    falloff.addColorStop(1, 'rgba(0,0,0,0)');
  }
  // Grow only: the visible rect jitters by 1 px at zoom != 1, and each resize reallocates (#311)
  if (layer.width < width || layer.height < height) {
    layer.width = Math.max(layer.width, width);
    layer.height = Math.max(layer.height, height);
  }
  return lctx;
}

// World-to-layer shift for the current frame
let ox = 0;
let oy = 0;

function cutLight(c: CanvasRenderingContext2D, x: number, y: number, r: number): void {
  c.setTransform(r, 0, 0, r, x - ox, y - oy);
  c.fillRect(-1, -1, 2, 2);
}

/**
 * Lights come from `lights` as flat [x0, y0, x1, y1, ...] player positions.
 * The layer covers only the visible world rect (vx, vy, width, height), not the whole room (#167).
 */
export function drawDungeonLighting(
  ctx: CanvasRenderingContext2D,
  roomId: string,
  vx: number,
  vy: number,
  width: number,
  height: number,
  lights: readonly number[]
): void {
  const slot = getDungeonArena(roomId);
  if (!slot) return;
  const preset = slot.lighting;
  const tune = COMBAT_TUNING.dungeonRun.lighting[preset];
  const mut = COMBAT_TUNING.dungeonRun.mutators;
  // Blackout mutator (#161): darker, smaller player lights; capped so telegraphs stay readable
  const alpha = slot.blackout ? Math.min(0.95, Math.max(tune.alpha, mut.blackoutAlpha)) : tune.alpha;
  const playerRadius = slot.blackout ? tune.playerRadiusPx * mut.blackoutLightMult : tune.playerRadiusPx;
  if (alpha <= 0) return;
  if (width <= 0 || height <= 0) return;
  const c = ensureLayer(width, height);
  if (!c || !falloff) return;

  c.setTransform(1, 0, 0, 1, 0, 0);
  c.globalCompositeOperation = 'source-over';
  c.clearRect(0, 0, width, height);
  c.globalAlpha = alpha;
  c.fillStyle = (roomId.startsWith('dungeon:eclipse-sanctum:') ? SANCTUM_LIGHTING_TINTS : LIGHTING_TINTS)[preset];
  c.fillRect(0, 0, width, height);

  c.globalAlpha = 1;
  c.globalCompositeOperation = 'destination-out';
  ox = vx;
  oy = vy;
  c.fillStyle = falloff;
  for (let i = 0; i + 1 < lights.length; i += 2) cutLight(c, lights[i]!, lights[i + 1]!, playerRadius);
  const def = DUNGEON_ROOM_DEFINITIONS[slot.arenaId];
  for (let i = 0; i < def.props.length; i++) cutLight(c, def.props[i]!.x, def.props[i]!.y, tune.propRadiusPx);
  // Event plates and braziers glow, so the objective never hides in the dark (#159)
  for (let i = 0; i < slot.markers.length; i++) {
    const m = slot.markers[i]!;
    cutLight(c, m.x, m.y, m.lit ? tune.propRadiusPx * 0.8 : m.r * 2);
  }
  // Lit landmarks (#168) keep big rooms navigable in the dark
  const fixed = def.arena?.lights;
  for (let i = 0; fixed && i < fixed.length; i++) {
    const l = fixed[i]!;
    if (l.revealsFog !== false) cutLight(c, l.x, l.y, l.radiusPx ?? tune.propRadiusPx);
  }
  const gates = def.arena?.exitGates;
  for (let i = 0; i < slot.doors.length && gates && i < gates.length; i++) {
    cutLight(c, gates[i]!.x + gates[i]!.width / 2, gates[i]!.y + gates[i]!.height / 2, tune.gateRadiusPx);
  }

  ctx.drawImage(layer!, 0, 0, width, height, vx, vy, width, height);
}
