import {
  getNameColorHex,
  resolveAvatarAppearance,
  type AvatarCustomization,
  type AvatarId,
  type AvatarPreset,
  type BackItem,
  type FaceAccessory,
  type HairStyle,
  type HeadAccessory,
  type NameColorId,
  type TopStyle,
} from '@shared/avatars';
import { getEmoteEmoji, type ChatScope, type Direction, type EmoteId } from '@shared/protocol';
import { getPocketItemDef, type HeldVisualId, type PocketItemId } from '@shared/economy';
import { getClubEmblemDef, type ClubBadge, type ClubEmblemId } from '@shared/clubs';
import type { WeaponArchetype } from '@shared/combat';
import { roundRectPath } from './canvasUtils';

const NPC_GROUND_RING_DASH = [4, 3];

export interface AvatarCombatAnim {
  weapon: WeaponArchetype;
  aimAngleRad: number;
  /** 0..1 progress through active swing/shot animation (0 = idle) */
  attackPhase: number;
  /** 0..1 progress through a melee windup before the strike (0 = none); the weapon cocks back past the swing start */
  windup: number;
  /** 1 = L->R, 2 = R->L (hammer: overhead slam), 3 = heavy cleave / glaive thrust, 4 = charge release, 5 = glaive lunge / hammer ram */
  comboStep: 0 | 1 | 2 | 3 | 4 | 5;
  /** Forward step offset in px during swing/charge lunge */
  lungePx: number;
  /** 0..1 charge buildup */
  chargeProgress: number;
  shieldActive: boolean;
  weaponTrailColor?: string | null;
  /** Cindermaw Furnace Maw Heat 0..3: the wolf head's eyes and jaws glow hotter */
  heat: number;
}

export interface DrawAvatarOptions {
  x: number;
  y: number;
  avatarId: AvatarId;
  avatarCustom?: AvatarCustomization | null;
  facing: Direction;
  walkPhase: number; // 0 when idle, advancing radians when walking
  isMoving: boolean;
  seated?: boolean;
  time: number; // ms
  username?: string;
  statusText?: string | null;
  nameColor?: NameColorId;
  provider?: 'discord' | 'guest' | 'npc';
  isSelf?: boolean;
  isHovered?: boolean;
  isTargeted?: boolean;
  scale?: number;
  heldItemId?: PocketItemId | null;
  errandBadge?: 'available' | 'active' | null;
  speech?: { text: string; ageMs: number; scope?: ChatScope } | null;
  emote?: { emote: EmoteId; ageMs: number } | null;
  cloakColor?: string | null;
  dodgeGlow?: boolean;
  weaponTrailColor?: string | null;
  clubBadge?: ClubBadge | null;
  combatAnim?: AvatarCombatAnim | null;
}

/**
 * Crisp, allocation-free procedural pixel/geometric club emblem renderer
 * supporting all 12 preset ClubEmblemIds at any radius (from 5.5px nameplates
 * to 18px lounge crest banners).
 */
export function drawClubEmblem(
  ctx: CanvasRenderingContext2D,
  emblemId: ClubEmblemId,
  cx: number,
  cy: number,
  radius: number
): void {
  const def = getClubEmblemDef(emblemId);
  const r = radius;
  const s = r / 8; // unit scale normalized to radius 8

  ctx.save();
  ctx.translate(cx, cy);

  // Rounded mini shield/badge silhouette
  ctx.fillStyle = def.bg;
  roundRectPath(ctx, -r, -r, r * 2, r * 2, r * 0.56);
  ctx.fill();

  ctx.strokeStyle = def.primary;
  ctx.lineWidth = Math.max(0.9, s * 0.95);
  ctx.stroke();

  switch (emblemId) {
    case 'sun': {
      ctx.strokeStyle = def.secondary;
      ctx.lineWidth = Math.max(0.85, s * 0.95);
      ctx.lineCap = 'round';
      ctx.beginPath();
      // 4 cardinal rays
      ctx.moveTo(0, -5.6 * s);
      ctx.lineTo(0, -3.7 * s);
      ctx.moveTo(0, 3.7 * s);
      ctx.lineTo(0, 5.6 * s);
      ctx.moveTo(-5.6 * s, 0);
      ctx.lineTo(-3.7 * s, 0);
      ctx.moveTo(3.7 * s, 0);
      ctx.lineTo(5.6 * s, 0);
      // 4 diagonal rays
      ctx.moveTo(-4.0 * s, -4.0 * s);
      ctx.lineTo(-2.7 * s, -2.7 * s);
      ctx.moveTo(4.0 * s, -4.0 * s);
      ctx.lineTo(2.7 * s, -2.7 * s);
      ctx.moveTo(-4.0 * s, 4.0 * s);
      ctx.lineTo(-2.7 * s, 2.7 * s);
      ctx.moveTo(4.0 * s, 4.0 * s);
      ctx.lineTo(2.7 * s, 2.7 * s);
      ctx.stroke();

      ctx.fillStyle = def.primary;
      ctx.beginPath();
      ctx.arc(0, 0, 2.7 * s, 0, Math.PI * 2);
      ctx.fill();

      ctx.fillStyle = def.secondary;
      ctx.beginPath();
      ctx.arc(-0.6 * s, -0.6 * s, 1.1 * s, 0, Math.PI * 2);
      ctx.fill();
      break;
    }
    case 'moon': {
      // Crisp crescent moon
      ctx.fillStyle = def.primary;
      ctx.beginPath();
      ctx.arc(-0.5 * s, 0, 4.6 * s, 0.45, Math.PI * 2 - 0.45, false);
      ctx.quadraticCurveTo(-1.8 * s, 0, -0.5 * s + Math.cos(0.45) * 4.6 * s, Math.sin(0.45) * 4.6 * s);
      ctx.closePath();
      ctx.fill();

      // Tiny companion star
      ctx.fillStyle = def.secondary;
      ctx.beginPath();
      ctx.moveTo(3.1 * s, -3.4 * s);
      ctx.lineTo(3.6 * s, -2.2 * s);
      ctx.lineTo(4.8 * s, -1.7 * s);
      ctx.lineTo(3.6 * s, -1.2 * s);
      ctx.lineTo(3.1 * s, 0);
      ctx.lineTo(2.6 * s, -1.2 * s);
      ctx.lineTo(1.4 * s, -1.7 * s);
      ctx.lineTo(2.6 * s, -2.2 * s);
      ctx.closePath();
      ctx.fill();
      break;
    }
    case 'leaf': {
      // Cozy tilted sprout leaf
      ctx.fillStyle = def.primary;
      ctx.beginPath();
      ctx.moveTo(-4.2 * s, 4.2 * s);
      ctx.quadraticCurveTo(-4.8 * s, -3.4 * s, 4.4 * s, -4.4 * s);
      ctx.quadraticCurveTo(3.4 * s, 4.8 * s, -4.2 * s, 4.2 * s);
      ctx.closePath();
      ctx.fill();

      ctx.strokeStyle = def.secondary;
      ctx.lineWidth = Math.max(0.85, s * 1.0);
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(-4.6 * s, 4.6 * s);
      ctx.lineTo(2.2 * s, -2.2 * s);
      ctx.stroke();
      break;
    }
    case 'paw': {
      // Main center paw pad
      ctx.fillStyle = def.primary;
      ctx.beginPath();
      ctx.ellipse(0, 2.0 * s, 3.2 * s, 2.3 * s, 0, 0, Math.PI * 2);
      ctx.fill();

      // 3 crisp toe beans
      ctx.fillStyle = def.secondary;
      ctx.beginPath();
      ctx.arc(-3.2 * s, -1.5 * s, 1.45 * s, 0, Math.PI * 2);
      ctx.arc(0, -3.0 * s, 1.55 * s, 0, Math.PI * 2);
      ctx.arc(3.2 * s, -1.5 * s, 1.45 * s, 0, Math.PI * 2);
      ctx.fill();
      break;
    }
    case 'cup': {
      // Rising steam wisp
      ctx.strokeStyle = def.secondary;
      ctx.lineWidth = Math.max(0.8, s * 0.9);
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(-1.4 * s, -2.8 * s);
      ctx.lineTo(-1.4 * s, -4.8 * s);
      ctx.moveTo(1.2 * s, -2.8 * s);
      ctx.lineTo(1.2 * s, -4.8 * s);
      ctx.stroke();

      // Cup handle
      ctx.strokeStyle = def.primary;
      ctx.lineWidth = Math.max(0.95, s * 1.15);
      ctx.beginPath();
      ctx.arc(2.6 * s, 1.2 * s, 1.9 * s, -Math.PI * 0.5, Math.PI * 0.5);
      ctx.stroke();

      // Ceramic mug body
      ctx.fillStyle = def.primary;
      roundRectPath(ctx, -4.0 * s, -1.4 * s, 6.8 * s, 5.4 * s, 1.6 * s);
      ctx.fill();

      // Saucer trim
      ctx.fillStyle = def.secondary;
      ctx.fillRect(-4.6 * s, 4.1 * s, 8.6 * s, 1.2 * s);
      break;
    }
    case 'star': {
      // Crisp 4-point starlight emblem
      ctx.fillStyle = def.primary;
      ctx.beginPath();
      ctx.moveTo(0, -5.6 * s);
      ctx.lineTo(1.7 * s, -1.7 * s);
      ctx.lineTo(5.6 * s, 0);
      ctx.lineTo(1.7 * s, 1.7 * s);
      ctx.lineTo(0, 5.6 * s);
      ctx.lineTo(-1.7 * s, 1.7 * s);
      ctx.lineTo(-5.6 * s, 0);
      ctx.lineTo(-1.7 * s, -1.7 * s);
      ctx.closePath();
      ctx.fill();

      ctx.fillStyle = def.secondary;
      ctx.beginPath();
      ctx.arc(0, 0, 1.7 * s, 0, Math.PI * 2);
      ctx.fill();
      break;
    }
    case 'lantern': {
      // Top hanging ring & caps
      ctx.fillStyle = def.secondary;
      ctx.fillRect(-2.0 * s, -4.8 * s, 4.0 * s, 1.2 * s);
      ctx.fillRect(-2.0 * s, 3.8 * s, 4.0 * s, 1.2 * s);

      // Glowing paper lantern oval
      ctx.fillStyle = def.primary;
      ctx.beginPath();
      ctx.ellipse(0, 0.1 * s, 3.8 * s, 4.0 * s, 0, 0, Math.PI * 2);
      ctx.fill();

      // Bright inner flame core
      ctx.fillStyle = def.secondary;
      ctx.beginPath();
      ctx.ellipse(0, 0.1 * s, 1.7 * s, 2.3 * s, 0, 0, Math.PI * 2);
      ctx.fill();
      break;
    }
    case 'music': {
      // Beamed eighth notes
      ctx.strokeStyle = def.primary;
      ctx.lineWidth = Math.max(0.95, s * 1.1);
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(-1.5 * s, 2.8 * s);
      ctx.lineTo(-1.5 * s, -3.4 * s);
      ctx.lineTo(3.4 * s, -4.5 * s);
      ctx.lineTo(3.4 * s, 1.6 * s);
      ctx.stroke();

      ctx.fillStyle = def.secondary;
      ctx.beginPath();
      ctx.ellipse(-2.9 * s, 3.2 * s, 1.9 * s, 1.45 * s, -0.35, 0, Math.PI * 2);
      ctx.ellipse(2.0 * s, 2.0 * s, 1.9 * s, 1.45 * s, -0.35, 0, Math.PI * 2);
      ctx.fill();
      break;
    }
    case 'fish': {
      // Forked tail fin
      ctx.fillStyle = def.primary;
      ctx.beginPath();
      ctx.moveTo(-1.8 * s, 0);
      ctx.lineTo(-5.2 * s, -2.8 * s);
      ctx.lineTo(-4.3 * s, 0);
      ctx.lineTo(-5.2 * s, 2.8 * s);
      ctx.closePath();
      ctx.fill();

      // Sleek body
      ctx.beginPath();
      ctx.ellipse(1.0 * s, 0, 3.8 * s, 2.6 * s, 0, 0, Math.PI * 2);
      ctx.fill();

      // Gleaming eye & dorsal highlight
      ctx.fillStyle = def.secondary;
      ctx.beginPath();
      ctx.arc(2.8 * s, -0.6 * s, 0.9 * s, 0, Math.PI * 2);
      ctx.fill();
      break;
    }
    case 'book': {
      // Open tome cover base
      ctx.fillStyle = def.primary;
      roundRectPath(ctx, -5.0 * s, -3.4 * s, 10.0 * s, 7.2 * s, 1.2 * s);
      ctx.fill();

      // Twin open pages
      ctx.fillStyle = def.secondary;
      ctx.fillRect(-4.0 * s, -2.4 * s, 3.4 * s, 5.2 * s);
      ctx.fillRect(0.6 * s, -2.4 * s, 3.4 * s, 5.2 * s);
      break;
    }
    case 'sword': {
      // Crossed twin blades
      ctx.strokeStyle = def.secondary;
      ctx.lineWidth = Math.max(1.0, s * 1.25);
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(-4.2 * s, -4.2 * s);
      ctx.lineTo(2.8 * s, 2.8 * s);
      ctx.moveTo(4.2 * s, -4.2 * s);
      ctx.lineTo(-2.8 * s, 2.8 * s);
      ctx.stroke();

      // Crossguards & hilts
      ctx.strokeStyle = def.primary;
      ctx.lineWidth = Math.max(1.0, s * 1.2);
      ctx.beginPath();
      ctx.moveTo(-4.5 * s, 1.4 * s);
      ctx.lineTo(-1.4 * s, 4.5 * s);
      ctx.moveTo(4.5 * s, 1.4 * s);
      ctx.lineTo(1.4 * s, 4.5 * s);
      ctx.stroke();
      break;
    }
    case 'crown': {
      // 3-peak royal crown
      ctx.fillStyle = def.primary;
      ctx.beginPath();
      ctx.moveTo(-4.6 * s, 3.4 * s);
      ctx.lineTo(-5.0 * s, -2.4 * s);
      ctx.lineTo(-2.2 * s, 0.4 * s);
      ctx.lineTo(0, -3.6 * s);
      ctx.lineTo(2.2 * s, 0.4 * s);
      ctx.lineTo(5.0 * s, -2.4 * s);
      ctx.lineTo(4.6 * s, 3.4 * s);
      ctx.closePath();
      ctx.fill();

      // Crown band & center jewel
      ctx.fillStyle = def.secondary;
      ctx.fillRect(-4.4 * s, 2.0 * s, 8.8 * s, 1.4 * s);
      ctx.beginPath();
      ctx.arc(0, -3.8 * s, 1.0 * s, 0, Math.PI * 2);
      ctx.fill();
      break;
    }
  }

  ctx.restore();
}

export function drawAvatarSprite(
  ctx: CanvasRenderingContext2D,
  opts: DrawAvatarOptions
): void {
  const preset = resolveAvatarAppearance(opts.avatarId, opts.avatarCustom);
  const scale = opts.scale ?? 1;
  const combatAnim = opts.combatAnim ?? null;
  const idleBob = Math.sin(opts.time * 0.004 + opts.x * 0.05) * (opts.seated ? 0.6 : 1.2);
  const walkBob = opts.isMoving && !opts.seated ? Math.abs(Math.sin(opts.walkPhase)) * 3.5 : 0;
  const bob = idleBob - walkBob + (opts.seated ? 4 : 0);
  const footSwing = opts.isMoving && !opts.seated ? Math.sin(opts.walkPhase) * 3.8 : 0;

  // Combat lunge, charge crouch/vibration & shield stance (0 / identity in peaceful rooms)
  let lungeX = 0;
  let lungeY = 0;
  let vibX = 0;
  let vibY = 0;
  let bodyScaleX = 1;
  let bodyScaleY = 1;
  let bodyLean = 0;

  if (combatAnim) {
    if (combatAnim.lungePx > 0) {
      lungeX = Math.cos(combatAnim.aimAngleRad) * combatAnim.lungePx;
      lungeY = Math.sin(combatAnim.aimAngleRad) * combatAnim.lungePx;
    }
    const charge = combatAnim.chargeProgress > 0 ? Math.min(1, combatAnim.chargeProgress) : 0;
    if (charge > 0.05) {
      bodyScaleX *= 1 + 0.05 * charge;
      bodyScaleY *= 1 - 0.06 * charge;
      if (charge >= 0.95) {
        vibX = Math.sin(opts.time * 0.095) * 1.2;
        vibY = Math.cos(opts.time * 0.125) * 0.85;
      }
    }
    if (combatAnim.shieldActive) {
      bodyScaleX *= 1.03;
      bodyScaleY *= 0.95;
    }
  }

  // Dodge-roll squash-and-stretch along movement direction
  if (opts.dodgeGlow) {
    const rollPulse = 0.94 + 0.06 * Math.sin(opts.time * 0.045);
    if (opts.facing === 'left' || opts.facing === 'right') {
      bodyScaleX *= 1.15 * rollPulse;
      bodyScaleY *= 0.87;
      bodyLean = opts.facing === 'right' ? 0.11 : -0.11;
    } else {
      bodyScaleX *= 0.9;
      bodyScaleY *= 1.12 * rollPulse;
    }
  }

  const isNpc = opts.provider === 'npc';

  ctx.save();
  ctx.translate(opts.x, opts.y);
  ctx.scale(scale, scale);

  // Self highlight ring under feet
  if (opts.isSelf) {
    ctx.save();
    ctx.strokeStyle = 'rgba(250, 204, 21, 0.78)';
    ctx.lineWidth = 2.2;
    ctx.beginPath();
    ctx.ellipse(0, 12, 18, 8.5, 0, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();
  } else {
    // Soft outer hover glow ring
    if (opts.isHovered) {
      ctx.save();
      ctx.strokeStyle = isNpc
        ? 'rgba(254, 240, 138, 0.55)'
        : 'rgba(186, 230, 253, 0.5)';
      ctx.lineWidth = 1.8;
      ctx.beginPath();
      ctx.ellipse(0, 12, 21.5, 10.2, 0, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }

    // Crisp MMO target selection ring
    if (opts.isTargeted) {
      ctx.save();
      ctx.strokeStyle = isNpc
        ? 'rgba(251, 191, 36, 0.88)'
        : 'rgba(56, 189, 248, 0.88)';
      ctx.lineWidth = 2.2;
      ctx.beginPath();
      ctx.ellipse(0, 12, 19, 9, 0, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }
  }

  // Subtle warm amber dashed ground ring for NPC residents
  if (isNpc) {
    ctx.save();
    ctx.strokeStyle = 'rgba(251, 191, 36, 0.34)';
    ctx.lineWidth = 1.4;
    ctx.setLineDash(NPC_GROUND_RING_DASH);
    ctx.beginPath();
    ctx.ellipse(0, 12, 16, 7.5, 0, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();
  }

  // Ground shadow (stays anchored slightly behind combat lunge for physical weight)
  ctx.fillStyle = 'rgba(15, 23, 42, 0.28)';
  ctx.beginPath();
  ctx.ellipse(
    lungeX * 0.25,
    12 + lungeY * 0.25,
    opts.dodgeGlow ? 15.2 : 14,
    6,
    0,
    0,
    Math.PI * 2
  );
  ctx.fill();

  // Shoes / feet (tucked gently forward when seated; follows lunge with slight trail)
  const footOffX = lungeX * 0.85 + vibX * 0.35;
  const footOffY = lungeY * 0.85;
  ctx.fillStyle = preset.shoeColor;
  if (opts.seated) {
    ctx.beginPath();
    ctx.ellipse(-6 + footOffX, 11.5 + footOffY, 4.8, 2.8, 0.2, 0, Math.PI * 2);
    ctx.ellipse(6 + footOffX, 11.5 + footOffY, 4.8, 2.8, -0.2, 0, Math.PI * 2);
    ctx.fill();
  } else {
    ctx.beginPath();
    ctx.ellipse(-5.5 + footOffX, 10 + footSwing * 0.5 + footOffY, 4.2, 3, 0, 0, Math.PI * 2);
    ctx.ellipse(5.5 + footOffX, 10 - footSwing * 0.5 + footOffY, 4.2, 3, 0, 0, Math.PI * 2);
    ctx.fill();
  }

  // Body / cozy outfit
  ctx.save();
  ctx.translate(lungeX + vibX, bob + lungeY + vibY);

  // Translucent cyan Dodge-Roll i-frame shimmer aura & directional speed streaks
  if (opts.dodgeGlow) {
    drawDodgeRollAura(ctx, opts.facing, opts.time);
  }

  // Ground-anchored squash/stretch/crouch/brace pivot near feet
  if (bodyScaleX !== 1 || bodyScaleY !== 1 || bodyLean !== 0) {
    ctx.translate(0, 10);
    if (bodyLean !== 0) ctx.rotate(bodyLean);
    if (bodyScaleX !== 1 || bodyScaleY !== 1) ctx.scale(bodyScaleX, bodyScaleY);
    ctx.translate(0, -10);
  }

  // Polearm and hammer are stowed while seated
  const weaponAnim =
    combatAnim && !(opts.seated && (combatAnim.weapon === 'glaive' || combatAnim.weapon === 'hammer')) ? combatAnim : null;
  const weaponBehind = weaponAnim !== null && shouldDrawWeaponBehind(weaponAnim);
  if (weaponAnim && weaponBehind) {
    drawCombatWeapon(ctx, weaponAnim, opts.weaponTrailColor ?? null, opts.time);
  }

  // Prestige Weapon / Mantle animated orbiting shimmer trail behind avatar
  if (opts.weaponTrailColor) {
    drawPrestigeShimmerTrail(
      ctx,
      opts.weaponTrailColor,
      opts.facing,
      opts.isMoving && !opts.seated,
      opts.time,
      opts.x
    );
  }

  // Fluttering Cloak cape behind torso (when not facing straight up)
  if (opts.cloakColor && opts.facing !== 'up') {
    drawCloakCape(ctx, opts.cloakColor, opts.facing, opts.isMoving && !opts.seated, opts.time, opts.x);
  }

  // Paper-doll back item: behind the torso unless facing away
  drawBackItem(ctx, preset, opts.facing, false, opts.isMoving && !opts.seated, opts.time, opts.x);

  const hairMoving = opts.isMoving && !opts.seated;
  // Back hair layer (behind torso & head when facing front/side)
  drawHairBack(ctx, preset.hairStyle, preset, opts.facing, hairMoving, opts.walkPhase, opts.time);

  // Outfit torso
  ctx.fillStyle = preset.bodyColor;
  roundRectPath(ctx, -11.5, -6, 23, 17, 7);
  ctx.fill();
  ctx.strokeStyle = 'rgba(15, 23, 42, 0.25)';
  ctx.lineWidth = 1.3;
  ctx.stroke();

  // Accent scarf / collar
  ctx.fillStyle = preset.accentColor;
  roundRectPath(ctx, -9.5, -5.5, 19, 5, 3);
  ctx.fill();

  drawTopStyle(ctx, preset.topStyle, preset, opts.facing);
  drawBackItem(ctx, preset, opts.facing, true, opts.isMoving && !opts.seated, opts.time, opts.x);

  // Fluttering Cloak cape over back when facing up
  if (opts.cloakColor && opts.facing === 'up') {
    drawCloakCape(ctx, opts.cloakColor, opts.facing, opts.isMoving && !opts.seated, opts.time, opts.x);
  }

  // Little hands
  ctx.fillStyle = preset.skinColor;
  ctx.beginPath();
  ctx.arc(-12, 2 - footSwing * 0.4, 3.2, 0, Math.PI * 2);
  ctx.arc(12, 2 + footSwing * 0.4, 3.2, 0, Math.PI * 2);
  ctx.fill();

  // Head
  ctx.fillStyle = preset.skinColor;
  ctx.beginPath();
  ctx.arc(0, -14, 12.2, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = 'rgba(15, 23, 42, 0.22)';
  ctx.lineWidth = 1.2;
  ctx.stroke();

  // Front hair layer (or full back-of-head hair when facing up)
  drawHairFront(ctx, preset.hairStyle, preset, opts.facing, hairMoving, opts.walkPhase, opts.time);

  // Face (only when not facing straight up)
  if (opts.facing !== 'up') {
    const eyeShiftX = opts.facing === 'left' ? -3 : opts.facing === 'right' ? 3 : 0;
    const eyeY = -12.5;

    // Rosy cheeks
    ctx.fillStyle = 'rgba(251, 113, 133, 0.35)';
    ctx.beginPath();
    ctx.ellipse(-6.5 + eyeShiftX * 0.7, eyeY + 3, 2.5, 1.4, 0, 0, Math.PI * 2);
    ctx.ellipse(6.5 + eyeShiftX * 0.7, eyeY + 3, 2.5, 1.4, 0, 0, Math.PI * 2);
    ctx.fill();

    // Eyes
    ctx.fillStyle = '#0f172a';
    ctx.beginPath();
    ctx.arc(-4 + eyeShiftX, eyeY, 1.85, 0, Math.PI * 2);
    ctx.arc(4 + eyeShiftX, eyeY, 1.85, 0, Math.PI * 2);
    ctx.fill();

    // Eye catchlights
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.arc(-4.5 + eyeShiftX, eyeY - 0.6, 0.65, 0, Math.PI * 2);
    ctx.arc(3.5 + eyeShiftX, eyeY - 0.6, 0.65, 0, Math.PI * 2);
    ctx.fill();

    // Warm little smile
    ctx.strokeStyle = '#7c2d12';
    ctx.lineWidth = 1.25;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.arc(eyeShiftX, eyeY + 2.2, 2.6, 0.15 * Math.PI, 0.85 * Math.PI);
    ctx.stroke();
  }

  // Face slot under head slot (beanie brim / headphones sit over goggles & visors)
  drawFaceAccessory(ctx, preset.faceAccessory, opts.facing, preset.hairColor, opts.time);
  drawAccessory(ctx, preset.headAccessory, opts.facing, opts.time);

  // Combat weapon-in-hand (suppresses social heldItemId in combat rooms)
  if (weaponAnim && !weaponBehind) {
    drawCombatWeapon(ctx, weaponAnim, opts.weaponTrailColor ?? null, opts.time);
  } else if (opts.heldItemId && !combatAnim) {
    const heldVisual = getPocketItemDef(opts.heldItemId).heldVisual;
    if (heldVisual) {
      drawHeldItem(ctx, heldVisual, 13.5, 1 + footSwing * 0.4, opts.time);
    }
  }

  ctx.restore(); // end bob

  // Nameplate
  if (opts.username) {
    ctx.save();
    const clubBadge = !isNpc ? opts.clubBadge ?? null : null;
    const badgePrefix =
      opts.provider === 'discord' ? '● ' : opts.provider === 'npc' ? '★ ' : '';
    const label = `${badgePrefix}${opts.username}`;
    ctx.font = '600 11.5px "Plus Jakarta Sans", system-ui, sans-serif';
    const textWidth = ctx.measureText(label).width;
    const pillH = 19;
    const pillY = 17;

    let tagText = '';
    let tagWidth = 0;
    let clubContentW = 0;
    const emblemR = 5.5;
    if (clubBadge) {
      tagText = `[${clubBadge.tag}]`;
      ctx.font = '700 10px "Plus Jakarta Sans", system-ui, sans-serif';
      tagWidth = ctx.measureText(tagText).width;
      clubContentW = emblemR * 2 + 3.5 + tagWidth + 4 + textWidth;
    }

    const pillW = clubBadge ? clubContentW + 13.5 : textWidth + 14;

    ctx.fillStyle = isNpc
      ? 'rgba(69, 26, 3, 0.88)'
      : opts.isSelf
        ? 'rgba(30, 41, 59, 0.92)'
        : 'rgba(15, 23, 42, 0.82)';
    roundRectPath(ctx, -pillW / 2, pillY, pillW, pillH, 9.5);
    ctx.fill();

    if (isNpc) {
      ctx.strokeStyle = 'rgba(251, 191, 36, 0.58)';
      ctx.lineWidth = 1.2;
      ctx.stroke();
    } else if (opts.isSelf) {
      ctx.strokeStyle = 'rgba(250, 204, 21, 0.65)';
      ctx.lineWidth = 1.2;
      ctx.stroke();
    }

    ctx.textBaseline = 'middle';
    const textCenterY = pillY + pillH / 2 + 0.5;

    if (clubBadge) {
      const emblemDef = getClubEmblemDef(clubBadge.emblemId);
      let cursorX = -clubContentW / 2;
      drawClubEmblem(ctx, clubBadge.emblemId, cursorX + emblemR, pillY + pillH / 2, emblemR);
      cursorX += emblemR * 2 + 3.5;

      ctx.textAlign = 'left';
      ctx.font = '700 10px "Plus Jakarta Sans", system-ui, sans-serif';
      ctx.fillStyle = emblemDef.primary;
      ctx.fillText(tagText, cursorX, textCenterY);
      cursorX += tagWidth + 4;

      ctx.font = '600 11.5px "Plus Jakarta Sans", system-ui, sans-serif';
      ctx.fillStyle = getNameColorHex(opts.nameColor, opts.provider);
      ctx.fillText(label, cursorX, textCenterY);
    } else {
      ctx.textAlign = 'center';
      ctx.font = '600 11.5px "Plus Jakarta Sans", system-ui, sans-serif';
      ctx.fillStyle = isNpc ? '#fde68a' : getNameColorHex(opts.nameColor, opts.provider);
      ctx.fillText(label, 0, textCenterY);
    }

    // Optional short status subtitle under nameplate
    if (opts.statusText) {
      ctx.textAlign = 'center';
      ctx.font = '500 10px "Plus Jakarta Sans", system-ui, sans-serif';
      const statusLabel = opts.statusText.slice(0, 40);
      const sw = ctx.measureText(statusLabel).width + 10;
      const sy = pillY + pillH + 3;
      ctx.fillStyle = isNpc ? 'rgba(69, 26, 3, 0.62)' : 'rgba(15, 23, 42, 0.58)';
      roundRectPath(ctx, -sw / 2, sy, sw, 15, 7.5);
      ctx.fill();
      ctx.fillStyle = isNpc
        ? 'rgba(253, 230, 138, 0.84)'
        : 'rgba(226, 232, 240, 0.92)';
      ctx.fillText(statusLabel, 0, sy + 7.8);
    }
    ctx.restore();
  }

  const hasSpeech = Boolean(opts.speech && opts.speech.ageMs < 7500);

  // NPC Errand Badge (hidden while a speech bubble is covering above head)
  if (opts.errandBadge && !hasSpeech) {
    drawErrandBadge(ctx, opts.errandBadge, opts.time);
  }

  // Floating Emote (nudge to side when a speech bubble is also visible so neither overlaps)
  if (opts.emote && opts.emote.ageMs < 3200) {
    const progress = opts.emote.ageMs / 3200;
    const alpha = progress < 0.75 ? 1 : 1 - (progress - 0.75) / 0.25;
    const rise = progress * 24;
    const popScale = progress < 0.12 ? 0.5 + (progress / 0.12) * 0.65 : 1.05;

    ctx.save();
    ctx.globalAlpha = Math.max(0, alpha);
    ctx.translate(hasSpeech ? 24 : 0, (hasSpeech ? -26 : -40) - rise);
    ctx.scale(popScale, popScale);

    ctx.fillStyle = 'rgba(255, 255, 255, 0.95)';
    ctx.beginPath();
    ctx.arc(0, 0, 15, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = 'rgba(15, 23, 42, 0.15)';
    ctx.lineWidth = 1.5;
    ctx.stroke();

    ctx.font = '18px "Segoe UI Emoji", "Apple Color Emoji", sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(getEmoteEmoji(opts.emote.emote), 0, 1);
    ctx.restore();
  }

  // Floating Speech Bubble
  if (opts.speech && opts.speech.ageMs < 7500) {
    const progress = opts.speech.ageMs / 7500;
    const alpha = progress < 0.85 ? 1 : 1 - (progress - 0.85) / 0.15;
    drawSpeechBubble(
      ctx,
      opts.speech.text,
      -40 + bob,
      Math.max(0, alpha),
      opts.speech.scope === 'nearby'
    );
  }

  ctx.restore();
}

function drawDodgeRollAura(
  ctx: CanvasRenderingContext2D,
  facing: Direction,
  time: number
): void {
  const shimmer = 0.78 + 0.22 * Math.sin(time * 0.032);
  const trailX = facing === 'left' ? 1 : facing === 'right' ? -1 : 0;
  const trailY = facing === 'up' ? 1 : facing === 'down' ? -1 : 0;

  ctx.save();

  // Translucent cyan motion afterimage trailing behind dodge direction
  ctx.fillStyle = '#38bdf8';
  ctx.globalAlpha = 0.16 * shimmer;
  ctx.beginPath();
  ctx.ellipse(trailX * 10, -4 + trailY * 8, 15, 18, 0, 0, Math.PI * 2);
  ctx.fill();

  // Primary i-frame cyan aura
  ctx.globalAlpha = 0.26 * shimmer;
  ctx.beginPath();
  ctx.ellipse(0, -4, 19.5, 22, 0, 0, Math.PI * 2);
  ctx.fill();

  ctx.strokeStyle = '#7dd3fc';
  ctx.globalAlpha = 0.9 * shimmer;
  ctx.lineWidth = 2.1;
  ctx.beginPath();
  ctx.ellipse(0, -4, 17.5, 20, 0, 0, Math.PI * 2);
  ctx.stroke();

  // Crisp directional speed streaks trailing opposite to movement
  ctx.lineCap = 'round';
  const streakShift = Math.sin(time * 0.05) * 2.5;
  if (trailX !== 0) {
    ctx.strokeStyle = '#e0f2fe';
    ctx.globalAlpha = 0.82;
    ctx.lineWidth = 1.8;
    ctx.beginPath();
    ctx.moveTo(trailX * 13, -13);
    ctx.lineTo(trailX * (27 + streakShift), -13);
    ctx.moveTo(trailX * 15, -2);
    ctx.lineTo(trailX * (32 - streakShift), -2);
    ctx.moveTo(trailX * 12, 8);
    ctx.lineTo(trailX * (25 + streakShift * 0.6), 8);
    ctx.stroke();

    ctx.strokeStyle = '#38bdf8';
    ctx.globalAlpha = 0.55;
    ctx.lineWidth = 2.4;
    ctx.beginPath();
    ctx.moveTo(trailX * 16, -7);
    ctx.lineTo(trailX * (34 + streakShift), -7);
    ctx.moveTo(trailX * 14, 3);
    ctx.lineTo(trailX * (29 - streakShift), 3);
    ctx.stroke();
  } else {
    ctx.strokeStyle = '#e0f2fe';
    ctx.globalAlpha = 0.82;
    ctx.lineWidth = 1.8;
    ctx.beginPath();
    ctx.moveTo(-14, -4 + trailY * 10);
    ctx.lineTo(-14, -4 + trailY * (24 + streakShift));
    ctx.moveTo(0, -4 + trailY * 14);
    ctx.lineTo(0, -4 + trailY * (30 - streakShift));
    ctx.moveTo(14, -4 + trailY * 10);
    ctx.lineTo(14, -4 + trailY * (24 + streakShift));
    ctx.stroke();

    ctx.strokeStyle = '#38bdf8';
    ctx.globalAlpha = 0.55;
    ctx.lineWidth = 2.4;
    ctx.beginPath();
    ctx.moveTo(-8, -4 + trailY * 12);
    ctx.lineTo(-8, -4 + trailY * (28 - streakShift));
    ctx.moveTo(8, -4 + trailY * 12);
    ctx.lineTo(8, -4 + trailY * (28 + streakShift));
    ctx.stroke();
  }

  ctx.restore();
}

function shouldDrawWeaponBehind(anim: AvatarCombatAnim): boolean {
  if (anim.attackPhase > 0 || anim.windup > 0 || anim.weapon === 'bomb') return false;
  // Glaive shoulder carry crosses the collar in front of the body in every facing
  if (anim.weapon === 'glaive') return false;
  // Hammer rests behind the shoulder: only the wolf head shows above it
  if (anim.weapon === 'hammer') return anim.chargeProgress === 0;
  return Math.sin(anim.aimAngleRad) < -0.55;
}

function drawCombatWeapon(
  ctx: CanvasRenderingContext2D,
  anim: AvatarCombatAnim,
  fallbackTrailColor: string | null,
  time: number
): void {
  switch (anim.weapon) {
    case 'glaive':
      drawCombatGlaive(ctx, anim, anim.weaponTrailColor ?? fallbackTrailColor ?? '#e2e8f0');
      break;
    case 'hammer':
      drawCombatHammer(ctx, anim, time);
      break;
    case 'sword':
      drawCombatSword(ctx, anim, anim.weaponTrailColor ?? fallbackTrailColor ?? '#fbbf24', time, false);
      break;
    case 'axe':
      drawCombatSword(ctx, anim, anim.weaponTrailColor ?? fallbackTrailColor ?? '#f97316', time, true);
      break;
    case 'blaster':
      drawCombatBlaster(ctx, anim, time, false);
      break;
    case 'staff':
      drawCombatBlaster(ctx, anim, time, true);
      break;
    case 'bomb':
      drawCombatBomb(ctx, anim, time);
      break;
  }
}

function drawCombatSword(
  ctx: CanvasRenderingContext2D,
  anim: AvatarCombatAnim,
  trailColor: string,
  time: number,
  axe: boolean
): void {
  const phase = anim.attackPhase > 0 ? Math.min(1, anim.attackPhase) : 0;
  const charge = anim.chargeProgress > 0 ? Math.min(1, anim.chargeProgress) : 0;
  const windup = phase === 0 && anim.comboStep !== 0 ? Math.min(1, anim.windup) : 0;
  const isSwinging = phase > 0 || windup > 0;
  // Axe swings always use the heavy (wider, thicker) arc
  const isHeavy = axe || anim.comboStep === 3 || anim.comboStep === 4;
  const aim = anim.aimAngleRad;

  let bladeAngle: number;
  if (isSwinging) {
    // Cubic ease-out for snappy Spiral Knights strike + follow-through
    const inv = 1 - phase;
    // Windup: negative ease cocks the blade back past the swing start
    const ease = windup > 0 ? -0.15 * windup : 1 - inv * inv * inv;
    if (anim.comboStep === 2) {
      bladeAngle = aim + (1.35 - 2.5 * ease);
    } else if (axe && anim.comboStep === 1) {
      bladeAngle = aim + (-1.6 + 3.0 * ease);
    } else if (isHeavy) {
      bladeAngle = aim - 1.35 + Math.PI * 2 * ease;
    } else {
      bladeAngle = aim + (-1.35 + 2.5 * ease);
    }
  } else {
    // Ready guard angled at side toward aimAngleRad, coiling back while charging
    const sideSign = Math.cos(aim) < -0.15 ? -1 : 1;
    bladeAngle = aim - sideSign * (0.48 + charge * 0.65);
  }

  ctx.save();

  // Dynamic motion smear arc during active swing
  if (phase > 0 && phase < 0.92) {
    const trailAlpha = (1 - phase / 0.92) * (isHeavy ? 0.5 : 0.36);
    const sweepSpan = (isHeavy ? 1.45 : 0.88) * (1 - phase * 0.42);
    const anticlockwise = anim.comboStep === 2;
    const trailStart = anticlockwise ? bladeAngle : bladeAngle - sweepSpan;
    const trailEnd = anticlockwise ? bladeAngle + sweepSpan : bladeAngle;
    const arcRadius = isHeavy ? 31 : 27;

    ctx.strokeStyle = trailColor;
    ctx.globalAlpha = trailAlpha;
    ctx.lineWidth = isHeavy ? 10.5 : 7.5;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.arc(0, 1, arcRadius, trailStart, trailEnd, false);
    ctx.stroke();

    ctx.strokeStyle = '#fffbeb';
    ctx.globalAlpha = trailAlpha * 0.85;
    ctx.lineWidth = isHeavy ? 3.2 : 2.1;
    ctx.beginPath();
    ctx.arc(0, 1, arcRadius + 3.5, trailStart, trailEnd, false);
    ctx.stroke();
    ctx.globalAlpha = 1;
  }

  // Orbit hand grip smoothly around torso
  const gripDist = isSwinging ? (isHeavy ? 13 : 12) : 11;
  const gripX = Math.cos(bladeAngle) * gripDist;
  const gripY = 1 + Math.sin(bladeAngle) * (gripDist * 0.85);

  ctx.translate(gripX, gripY);
  ctx.rotate(bladeAngle);

  if (axe) {
    drawAxeHead(ctx, trailColor, isSwinging, charge, time);
    ctx.restore();
    return;
  }

  const bladeLen = isHeavy ? 28.5 : 24.5;
  const glowBoost = isSwinging ? 0.42 : charge > 0.05 ? 0.18 + charge * 0.36 : 0.16;

  // Outer energy blade aura
  ctx.fillStyle = trailColor;
  ctx.globalAlpha = glowBoost;
  ctx.beginPath();
  ctx.moveTo(3, -4.6);
  ctx.lineTo(bladeLen - 3, -3.8);
  ctx.lineTo(bladeLen + 4.5, 0);
  ctx.lineTo(bladeLen - 3, 3.8);
  ctx.lineTo(3, 4.6);
  ctx.closePath();
  ctx.fill();
  ctx.globalAlpha = 1;

  // Handle & pommel
  ctx.fillStyle = '#334155';
  ctx.strokeStyle = 'rgba(15, 23, 42, 0.7)';
  ctx.lineWidth = 1;
  roundRectPath(ctx, -5.5, -1.5, 7.2, 3, 1.2);
  ctx.fill();
  ctx.stroke();

  ctx.fillStyle = '#fbbf24';
  ctx.beginPath();
  ctx.arc(-5.6, 0, 1.9, 0, Math.PI * 2);
  ctx.fill();

  // Steel blade body
  ctx.fillStyle = '#e2e8f0';
  ctx.strokeStyle = 'rgba(15, 23, 42, 0.55)';
  ctx.lineWidth = 1.05;
  ctx.beginPath();
  ctx.moveTo(3.5, -2.9);
  ctx.lineTo(bladeLen - 4, -2.3);
  ctx.lineTo(bladeLen + 2, 0);
  ctx.lineTo(bladeLen - 4, 2.3);
  ctx.lineTo(3.5, 2.9);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();

  // Glowing tinted cutting edge
  ctx.strokeStyle = trailColor;
  ctx.lineWidth = 1.65;
  ctx.beginPath();
  ctx.moveTo(4.5, -2.5);
  ctx.lineTo(bladeLen - 4, -2.0);
  ctx.lineTo(bladeLen + 2, 0);
  ctx.lineTo(bladeLen - 4, 2.0);
  ctx.lineTo(4.5, 2.5);
  ctx.stroke();

  // Luminous core ridge
  ctx.strokeStyle = '#fffbeb';
  ctx.globalAlpha = isSwinging || charge > 0.3 ? 0.95 : 0.72;
  ctx.lineWidth = 1.1;
  ctx.beginPath();
  ctx.moveTo(5.5, 0);
  ctx.lineTo(bladeLen - 1.5, 0);
  ctx.stroke();
  ctx.globalAlpha = 1;

  // Golden wing crossguard
  ctx.fillStyle = '#f59e0b';
  ctx.strokeStyle = '#78350f';
  ctx.lineWidth = 1.05;
  ctx.beginPath();
  ctx.moveTo(1.5, -6.2);
  ctx.lineTo(4.8, -4.6);
  ctx.lineTo(5.2, 0);
  ctx.lineTo(4.8, 4.6);
  ctx.lineTo(1.5, 6.2);
  ctx.lineTo(0.8, 2.2);
  ctx.lineTo(0.8, -2.2);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();

  // Hilt core gem
  ctx.fillStyle = trailColor;
  ctx.beginPath();
  ctx.arc(3.0, 0, 1.55, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#fffbeb';
  ctx.beginPath();
  ctx.arc(2.7, -0.35, 0.55, 0, Math.PI * 2);
  ctx.fill();

  // Charge buildup starlight glint at blade tip
  if (charge > 0.08) {
    const pulse = 0.82 + 0.25 * Math.sin(time * (charge >= 0.95 ? 0.032 : 0.015));
    const glintR = (2.8 + charge * 4.5) * pulse;
    ctx.fillStyle = trailColor;
    ctx.globalAlpha = 0.35 + charge * 0.45;
    ctx.beginPath();
    ctx.arc(bladeLen, 0, glintR * 1.15, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = '#fffbeb';
    ctx.globalAlpha = 0.7 + charge * 0.3;
    ctx.beginPath();
    ctx.moveTo(bladeLen, -glintR);
    ctx.lineTo(bladeLen + glintR * 0.28, -glintR * 0.28);
    ctx.lineTo(bladeLen + glintR, 0);
    ctx.lineTo(bladeLen + glintR * 0.28, glintR * 0.28);
    ctx.lineTo(bladeLen, glintR);
    ctx.lineTo(bladeLen - glintR * 0.28, glintR * 0.28);
    ctx.lineTo(bladeLen - glintR, 0);
    ctx.lineTo(bladeLen - glintR * 0.28, -glintR * 0.28);
    ctx.closePath();
    ctx.fill();
  }

  ctx.restore();
}

const GLAIVE_HAFT = 44;

/**
 * Raven Glaive along +x from the butt at buttX: black haft, iron butt cap, 2 brass wraps, raven plate,
 * single-edged steel blade (edge on +y) sweeping back to a hooked tip.
 */
function drawGlaiveBody(ctx: CanvasRenderingContext2D, buttX: number, glow: number, trailColor: string): void {
  const b = buttX + GLAIVE_HAFT; // blade base
  ctx.lineJoin = 'round';
  // Haft
  // Black haft with a pale rim so it reads on dark ground
  ctx.fillStyle = '#1c1917';
  ctx.strokeStyle = 'rgba(203, 213, 225, 0.6)';
  ctx.lineWidth = 0.9;
  roundRectPath(ctx, buttX, -1.5, GLAIVE_HAFT, 3, 1.2);
  ctx.fill();
  ctx.stroke();
  ctx.fillStyle = '#57534e';
  ctx.fillRect(buttX + 3, -1.1, GLAIVE_HAFT - 6, 0.8);
  // Iron butt cap
  ctx.fillStyle = '#64748b';
  roundRectPath(ctx, buttX - 1.5, -2.1, 4.5, 4.2, 1.4);
  ctx.fill();
  ctx.stroke();
  // Brass rope wraps
  ctx.fillStyle = '#d4a24c';
  ctx.fillRect(buttX + 13, -2, 3, 4);
  ctx.fillRect(b - 13, -2, 3, 4);
  ctx.fillStyle = '#92400e';
  ctx.fillRect(buttX + 14.4, -2, 0.7, 4);
  ctx.fillRect(b - 11.6, -2, 0.7, 4);

  // Edge glow (swing / charge)
  if (glow > 0.02) {
    ctx.globalAlpha = glow;
    ctx.fillStyle = trailColor;
    ctx.beginPath();
    ctx.moveTo(b + 1, -4);
    ctx.lineTo(b + 14, -5.5);
    ctx.lineTo(b + 22, -10);
    ctx.quadraticCurveTo(b + 21, 8, b + 1, 7.5);
    ctx.closePath();
    ctx.fill();
    ctx.globalAlpha = 1;
  }

  // Blade: straight-ish spine on -y, bellied edge on +y, tip hooks back toward the spine
  ctx.fillStyle = '#e2e8f0';
  ctx.strokeStyle = 'rgba(15, 23, 42, 0.75)';
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(b + 2, -2.4);
  ctx.lineTo(b + 13, -3);
  ctx.quadraticCurveTo(b + 17.5, -4.2, b + 20, -8.5);
  ctx.quadraticCurveTo(b + 19.5, 4.5, b + 2, 4.2);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();
  // Bright cutting edge
  ctx.strokeStyle = '#ffffff';
  ctx.lineWidth = 1.2;
  ctx.beginPath();
  ctx.moveTo(b + 19.6, -7);
  ctx.quadraticCurveTo(b + 18.6, 3.4, b + 4, 3.4);
  ctx.stroke();
  // Diamond lattice hint along the spine
  ctx.strokeStyle = '#64748b';
  ctx.lineWidth = 0.6;
  ctx.beginPath();
  for (let k = 0; k < 3; k++) {
    const x = b + 4.5 + k * 3;
    ctx.moveTo(x, -1.2);
    ctx.lineTo(x + 1.5, 0.2);
    ctx.lineTo(x, 1.6);
    ctx.lineTo(x - 1.5, 0.2);
    ctx.closePath();
  }
  ctx.stroke();

  // Square ricasso plate with a raven mark
  ctx.fillStyle = '#94a3b8';
  ctx.strokeStyle = 'rgba(15, 23, 42, 0.8)';
  ctx.lineWidth = 0.9;
  ctx.fillRect(b - 1, -3.2, 3.6, 6.4);
  ctx.strokeRect(b - 1, -3.2, 3.6, 6.4);
  ctx.fillStyle = '#0f172a';
  ctx.beginPath();
  ctx.moveTo(b - 0.2, 1.4);
  ctx.lineTo(b + 0.8, -1.6);
  ctx.lineTo(b + 1.9, -0.6);
  ctx.lineTo(b + 1.6, 1.8);
  ctx.closePath();
  ctx.fill();
}

/**
 * Raven Glaive poses. Idle: shoulder carry. 1/2: sweeps following sweepDir, 3: snap thrust,
 * 4: butt-end shove (butt forward, blade back), 5: low dash lunge. Charge: coiled shove windup.
 */
function drawCombatGlaive(ctx: CanvasRenderingContext2D, anim: AvatarCombatAnim, trailColor: string): void {
  const phase = anim.attackPhase > 0 ? Math.min(1, anim.attackPhase) : 0;
  const charge = anim.chargeProgress > 0 ? Math.min(1, anim.chargeProgress) : 0;
  const aim = anim.aimAngleRad;
  const cos = Math.cos(aim);
  const side = cos < -0.15 ? -1 : 1;
  let angle: number;
  let gripX: number;
  let gripY: number;
  let buttX: number;
  let flip = 1; // -1 puts the edge on the other side so it leads the swing
  let glow = 0;
  const windup = phase === 0 && anim.comboStep !== 0 ? Math.min(1, anim.windup) : 0;

  if ((phase > 0 || windup > 0) && anim.comboStep !== 0) {
    const inv = 1 - phase;
    // Windup: negative ease / reach cock the glaive back before the strike
    const ease = windup > 0 ? -0.12 * windup : 1 - inv * inv * inv;
    // Out fast, recover slowly
    const ext = windup > 0 ? -0.4 * windup : phase < 0.25 ? phase / 0.25 : 1 - (phase - 0.25) / 0.75;
    glow = windup > 0 ? windup * 0.2 : (1 - phase) * 0.45;
    switch (anim.comboStep) {
      case 1:
      case 2: {
        const dir = anim.comboStep === 1 ? 1 : -1;
        angle = aim + dir * (-1.45 + 2.9 * ease);
        gripX = Math.cos(angle) * 9;
        gripY = 2 + Math.sin(angle) * 7;
        buttX = -16;
        flip = dir;
        break;
      }
      case 3:
      case 5: {
        const low = anim.comboStep === 5;
        angle = aim;
        const reach = (low ? 6 : 4) + ext * (low ? 16 : 14);
        gripX = Math.cos(aim) * reach;
        gripY = (low ? 6 : 2) + Math.sin(aim) * reach * 0.85;
        buttX = -22;
        flip = side;
        break;
      }
      default: {
        // Butt-End Shove
        angle = aim + Math.PI;
        const reach = 2 + ext * 12;
        gripX = Math.cos(aim) * reach;
        gripY = 2 + Math.sin(aim) * reach * 0.85;
        buttX = -14;
        flip = -side;
        glow = 0;
      }
    }
  } else if (charge > 0) {
    // Shove windup: haft level, butt toward the aim, pulled back
    angle = aim + Math.PI;
    gripX = -Math.cos(aim) * (2 + charge * 5);
    gripY = 2 - Math.sin(aim) * (2 + charge * 5) * 0.85;
    buttX = -14;
    flip = -side;
    glow = charge * 0.3;
  } else {
    // Shoulder carry: butt low at the hand, haft across the collar, blade beside the head
    angle = side > 0 ? -2.62 : -0.52;
    gripX = side * 11;
    gripY = 4;
    buttX = -8;
    flip = side > 0 ? -1 : 1; // blade hooks away from the head (playtest feedback)
  }

  ctx.save();
  ctx.translate(gripX, gripY);
  ctx.rotate(angle);
  if (flip < 0) ctx.scale(1, -1);
  drawGlaiveBody(ctx, buttX, glow, trailColor);
  ctx.restore();
}

/** Ember Axe in the grip frame (+x along the haft): wooden haft, iron head, ember edge glow. */
function drawAxeHead(
  ctx: CanvasRenderingContext2D,
  trailColor: string,
  isSwinging: boolean,
  charge: number,
  time: number
): void {
  // Haft
  ctx.fillStyle = '#78350f';
  ctx.strokeStyle = 'rgba(15, 23, 42, 0.7)';
  ctx.lineWidth = 1;
  roundRectPath(ctx, -6, -1.6, 28, 3.2, 1.2);
  ctx.fill();
  ctx.stroke();
  ctx.fillStyle = '#a16207';
  ctx.fillRect(-4, -1.1, 24, 0.9);
  // Grip wrap + pommel
  ctx.fillStyle = '#334155';
  ctx.fillRect(-5, -1.8, 5, 3.6);
  ctx.fillStyle = '#f97316';
  ctx.beginPath();
  ctx.arc(-6.2, 0, 1.8, 0, Math.PI * 2);
  ctx.fill();

  // Ember glow around the bit (pulses with charge)
  const glow = isSwinging ? 0.5 : 0.2 + charge * 0.4 + 0.06 * Math.sin(time * 0.012);
  ctx.fillStyle = trailColor;
  ctx.globalAlpha = glow;
  ctx.beginPath();
  ctx.ellipse(18, 7, 6 + charge * 2.5, 10 + charge * 2.5, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.globalAlpha = 1;

  // Iron head: socket + crescent bit on the +y side
  ctx.fillStyle = '#475569';
  ctx.strokeStyle = 'rgba(15, 23, 42, 0.8)';
  ctx.lineWidth = 1.05;
  ctx.beginPath();
  ctx.moveTo(14, -3.2);
  ctx.lineTo(21, -3.2);
  ctx.lineTo(21, 2);
  ctx.quadraticCurveTo(25.5, 8, 23.5, 15);
  ctx.quadraticCurveTo(18, 12, 12.5, 15);
  ctx.quadraticCurveTo(12, 8, 14, 2);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();
  // Back spike
  ctx.beginPath();
  ctx.moveTo(15, -3.2);
  ctx.lineTo(17.5, -8);
  ctx.lineTo(20, -3.2);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();

  // Hot ember cutting edge
  ctx.strokeStyle = '#fdba74';
  ctx.lineWidth = 1.8;
  ctx.beginPath();
  ctx.moveTo(23.2, 14.4);
  ctx.quadraticCurveTo(18, 11.6, 13, 14.4);
  ctx.stroke();
  ctx.strokeStyle = '#fff7ed';
  ctx.globalAlpha = isSwinging || charge > 0.3 ? 0.95 : 0.6;
  ctx.lineWidth = 0.8;
  ctx.stroke();
  ctx.globalAlpha = 1;
}

const HAMMER_HAFT = 30;
// Furnace Maw eye/jaw colour per Heat 0..3: banked coal -> white-hot
const MAW_HEAT_COLORS = ['#b91c1c', '#ef4444', '#f97316', '#fde68a'] as const;

/**
 * Cindermaw along +x from the pommel at 0: dark haft with iron bands, iron head block, and a wolf head whose
 * snout points out along +x with eyes and an open maw that glow hotter with Heat.
 */
function drawHammerBody(ctx: CanvasRenderingContext2D, heat: number, glow: number, time: number): void {
  const hx = HAMMER_HAFT - 4; // head block start
  const hot = MAW_HEAT_COLORS[Math.max(0, Math.min(3, Math.round(heat)))]!;
  ctx.lineJoin = 'round';
  // Haft + pommel
  ctx.fillStyle = '#3f2a1d';
  ctx.strokeStyle = 'rgba(231, 229, 228, 0.55)';
  ctx.lineWidth = 0.9;
  roundRectPath(ctx, 0, -1.7, HAMMER_HAFT, 3.4, 1.2);
  ctx.fill();
  ctx.stroke();
  ctx.fillStyle = '#57534e';
  ctx.fillRect(6, -2.2, 2.4, 4.4);
  ctx.fillRect(HAMMER_HAFT - 12, -2.2, 2.4, 4.4);
  roundRectPath(ctx, -2.5, -2.6, 4, 5.2, 1.5);
  ctx.fill();

  // Ears: swept back off the head block
  ctx.fillStyle = '#292524';
  ctx.strokeStyle = 'rgba(15, 23, 42, 0.85)';
  ctx.beginPath();
  ctx.moveTo(hx + 1, -7.5);
  ctx.lineTo(hx - 5, -14);
  ctx.lineTo(hx + 7, -8);
  ctx.moveTo(hx + 1, 7.5);
  ctx.lineTo(hx - 5, 14);
  ctx.lineTo(hx + 7, 8);
  ctx.fill();
  ctx.stroke();

  // Head block
  ctx.fillStyle = '#57534e';
  ctx.strokeStyle = 'rgba(15, 23, 42, 0.85)';
  ctx.lineWidth = 1;
  roundRectPath(ctx, hx, -8.5, 12, 17, 3);
  ctx.fill();
  ctx.stroke();
  ctx.fillStyle = '#a8a29e';
  ctx.fillRect(hx + 1.5, -7, 1.6, 14);

  // Snout tapering out along +x, split by the glowing maw
  const sx = hx + 12;
  ctx.fillStyle = '#78716c';
  ctx.beginPath();
  ctx.moveTo(sx - 1, -6.5);
  ctx.quadraticCurveTo(sx + 6, -5.5, sx + 10, -2.4);
  ctx.lineTo(sx + 10, 2.4);
  ctx.quadraticCurveTo(sx + 6, 5.5, sx - 1, 6.5);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();

  // Heat glow behind the maw (flickers; brighter with Heat and during swings)
  const flicker = 0.85 + 0.15 * Math.sin(time * 0.02);
  const aura = Math.min(1, heat / 3) * 0.5 * flicker + glow * 0.4;
  if (aura > 0.02) {
    ctx.globalAlpha = aura;
    ctx.fillStyle = '#f97316';
    ctx.beginPath();
    ctx.arc(sx + 6, 0, 7 + heat * 1.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.globalAlpha = 1;
  }
  // Open maw + fangs
  ctx.fillStyle = hot;
  ctx.beginPath();
  ctx.moveTo(sx, 0);
  ctx.lineTo(sx + 10.5, -2.2);
  ctx.lineTo(sx + 10.5, 2.2);
  ctx.closePath();
  ctx.fill();
  ctx.fillStyle = '#f5f5f4';
  ctx.beginPath();
  ctx.moveTo(sx + 8.6, -2.4);
  ctx.lineTo(sx + 9.4, -0.8);
  ctx.lineTo(sx + 10, -2.4);
  ctx.moveTo(sx + 8.6, 2.4);
  ctx.lineTo(sx + 9.4, 0.8);
  ctx.lineTo(sx + 10, 2.4);
  ctx.fill();
  // Eyes
  ctx.fillStyle = hot;
  ctx.beginPath();
  ctx.moveTo(sx + 3.2, -4);
  ctx.arc(sx + 1.6, -4, 1.6, 0, Math.PI * 2);
  ctx.moveTo(sx + 3.2, 4);
  ctx.arc(sx + 1.6, 4, 1.6, 0, Math.PI * 2);
  ctx.fill();
}

/**
 * Cindermaw poses. Idle: rested over the shoulder, maw up and out. 1: Drag Cleave (low wide sweep),
 * 2: Overhead Slam (raised overhead, then down onto the aim line), 4: Fissure slam, 5: Siege Ram (maw first).
 * Charge: raised high behind the head.
 */
function drawCombatHammer(ctx: CanvasRenderingContext2D, anim: AvatarCombatAnim, time: number): void {
  const phase = anim.attackPhase > 0 ? Math.min(1, anim.attackPhase) : 0;
  const charge = anim.chargeProgress > 0 ? Math.min(1, anim.chargeProgress) : 0;
  const aim = anim.aimAngleRad;
  const side = Math.cos(aim) < -0.15 ? -1 : 1;
  const up = -Math.PI / 2 - side * 0.35; // raised, tilted back over the shoulder
  let angle: number;
  let gripX: number;
  let gripY: number;
  let len = 1; // x-scale: < 1 foreshortens the hammer while it is raised toward the viewer
  let glow = 0;
  const windup = phase === 0 && anim.comboStep !== 0 ? Math.min(1, anim.windup) : 0;

  if ((phase > 0 || windup > 0) && anim.comboStep !== 0) {
    const inv = 1 - phase;
    // Windup: negative ease drags the Cleave back past its start
    const ease = windup > 0 ? -0.15 * windup : 1 - inv * inv * inv;
    glow = windup > 0 ? windup * 0.4 : (1 - phase) * 0.6;
    switch (anim.comboStep) {
      case 1: {
        // Drag Cleave: low, heavy, wide
        angle = aim - side * (1.6 - 3.0 * ease);
        gripX = Math.cos(angle) * 6;
        gripY = 5 + Math.sin(angle) * 5;
        break;
      }
      case 5: {
        // Siege Ram: maw forward, low
        angle = aim;
        const ext = phase < 0.3 ? phase / 0.3 : 1;
        gripX = Math.cos(aim) * (4 + ext * 8);
        gripY = 6 + Math.sin(aim) * (4 + ext * 8) * 0.85;
        break;
      }
      default: {
        // Overhead Slam / Fissure: lifted during the windup (or charge), then down hard onto the aim line
        const lift = windup > 0 ? 1 - (1 - windup) * (1 - windup) : 1;
        const drop = windup > 0 ? 0 : Math.min(1, phase / 0.08);
        angle = up + (aim - up) * drop;
        len = 0.55 + 0.45 * Math.max(drop, 1 - lift);
        gripX = Math.cos(aim) * 6 * drop;
        gripY = 2 - 4 * lift * (1 - drop) + Math.sin(aim) * 6 * drop;
      }
    }
  } else if (charge > 0) {
    // Fissure windup: raised and pulled back, the maw heating up
    angle = up;
    len = 0.75 - charge * 0.2;
    gripX = -Math.cos(aim) * charge * 3;
    gripY = -1 - charge * 3;
    glow = charge * 0.7;
  } else {
    // Rest: haft up behind the leading shoulder, wolf head above it
    angle = side > 0 ? -1.2 : -Math.PI + 1.2;
    gripX = side * 9;
    gripY = 8;
  }

  ctx.save();
  ctx.translate(gripX, gripY);
  ctx.rotate(angle);
  if (len !== 1) ctx.scale(len, 1);
  drawHammerBody(ctx, anim.heat, glow, time);
  ctx.restore();
}

function drawCombatBlaster(
  ctx: CanvasRenderingContext2D,
  anim: AvatarCombatAnim,
  time: number,
  staff: boolean
): void {
  const phase = anim.attackPhase > 0 ? Math.min(1, anim.attackPhase) : 0;
  const charge = anim.chargeProgress > 0 ? Math.min(1, anim.chargeProgress) : 0;
  const aim = anim.aimAngleRad;
  const cosA = Math.cos(aim);
  const sinA = Math.sin(aim);
  const flipY = cosA < 0 ? -1 : 1;

  // Sharp -4px kickback recoil along barrel axis on shot
  const recoil = phase > 0 ? -4 * (1 - phase) * (1 - phase) : 0;
  // Smooth right-shoulder shift when aiming upward so barrel clears head cleanly
  const upBlend = sinA < -0.25 ? Math.min(1, (-sinA - 0.25) / 0.6) : 0;
  const handDist = 10.5 + recoil;
  const hx = cosA * handDist + upBlend * 9.5;
  const hy = 1 + sinA * (handDist * 0.85);

  ctx.save();
  ctx.translate(hx, hy);
  ctx.rotate(aim);
  if (flipY < 0) {
    ctx.scale(1, -1);
  }

  if (staff) {
    drawStaffBody(ctx, phase, charge, anim.comboStep === 4, time);
    ctx.restore();
    return;
  }

  // Angled blaster grip
  ctx.fillStyle = '#334155';
  ctx.strokeStyle = 'rgba(15, 23, 42, 0.72)';
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(-2.2, 1.2);
  ctx.lineTo(1.6, 1.2);
  ctx.lineTo(0.4, 5.8);
  ctx.lineTo(-3.2, 5.8);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();

  // Brushed steel arcane receiver
  ctx.fillStyle = '#94a3b8';
  roundRectPath(ctx, -3.5, -3.4, 11.5, 6.2, 1.8);
  ctx.fill();
  ctx.stroke();

  // Upper steel bevel highlight
  ctx.fillStyle = '#e2e8f0';
  ctx.fillRect(-2.2, -2.8, 9.2, 1.3);

  // Twin-rail arcane barrel
  ctx.fillStyle = '#475569';
  roundRectPath(ctx, 7.2, -2.4, 9.5, 4.4, 1.2);
  ctx.fill();
  ctx.stroke();

  // Glowing cyan energy core & barrel channel
  const coreBright = charge > 0.05 ? 0.78 + 0.22 * Math.sin(time * 0.025) : 0.85;
  ctx.fillStyle = '#38bdf8';
  ctx.globalAlpha = coreBright;
  roundRectPath(ctx, -0.5, -1.3, 5.8, 2.5, 1);
  ctx.fill();
  ctx.fillStyle = '#67e8f9';
  ctx.fillRect(6.2, -0.8, 10.2, 1.5);
  ctx.globalAlpha = 1;

  // Flared steel muzzle collar
  ctx.fillStyle = '#cbd5e1';
  ctx.strokeStyle = 'rgba(15, 23, 42, 0.65)';
  ctx.lineWidth = 0.95;
  roundRectPath(ctx, 15.2, -3.1, 2.5, 5.8, 0.9);
  ctx.fill();
  ctx.stroke();

  // Crisp cyan muzzle flash on early shot phase
  if (phase > 0 && phase < 0.36) {
    const flashT = 1 - phase / 0.36;
    const r = (4.5 + (anim.comboStep === 4 ? 3.5 : 0)) * flashT;
    ctx.fillStyle = '#38bdf8';
    ctx.globalAlpha = 0.65 * flashT;
    ctx.beginPath();
    ctx.arc(19.5, -0.2, r * 1.35, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = '#e0f2fe';
    ctx.globalAlpha = 0.95 * flashT;
    ctx.beginPath();
    ctx.moveTo(18.5, -0.2 - r * 0.9);
    ctx.lineTo(19.8, -0.2 - r * 0.25);
    ctx.lineTo(18.5 + r * 1.9, -0.2);
    ctx.lineTo(19.8, -0.2 + r * 0.25);
    ctx.lineTo(18.5, -0.2 + r * 0.9);
    ctx.lineTo(18.0, -0.2);
    ctx.closePath();
    ctx.fill();
    ctx.globalAlpha = 1;
  }

  // Bright cyan barrel charge glow orb
  if (charge > 0.05) {
    const pulse = 0.86 + 0.18 * Math.sin(time * (charge >= 0.95 ? 0.036 : 0.016));
    const orbR = (2.6 + charge * 4.4) * pulse;
    ctx.fillStyle = '#0ea5e9';
    ctx.globalAlpha = 0.28 + charge * 0.34;
    ctx.beginPath();
    ctx.arc(19, -0.2, orbR * 1.65, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = '#67e8f9';
    ctx.globalAlpha = 0.72 + charge * 0.28;
    ctx.beginPath();
    ctx.arc(19, -0.2, orbR * 0.95, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = '#ffffff';
    ctx.globalAlpha = 0.9;
    ctx.beginPath();
    ctx.arc(19, -0.2, orbR * 0.45, 0, Math.PI * 2);
    ctx.fill();
  }

  ctx.restore();
}

/** Frost Staff in the aim frame (+x toward aim): long haft, prong cradle, ice crystal tip. */
function drawStaffBody(
  ctx: CanvasRenderingContext2D,
  phase: number,
  charge: number,
  chargedShot: boolean,
  time: number
): void {
  // Haft (held mid-shaft, extends behind the hand)
  ctx.fillStyle = '#334155';
  ctx.strokeStyle = 'rgba(15, 23, 42, 0.72)';
  ctx.lineWidth = 1;
  roundRectPath(ctx, -10, -1.4, 26, 2.8, 1.2);
  ctx.fill();
  ctx.stroke();
  ctx.fillStyle = '#94a3b8';
  ctx.fillRect(-8, -1, 22, 0.8);
  ctx.fillStyle = '#e2e8f0';
  ctx.fillRect(-1.5, -1.8, 2.2, 3.6);

  // Silver prong cradle
  ctx.strokeStyle = '#cbd5e1';
  ctx.lineWidth = 1.3;
  ctx.beginPath();
  ctx.moveTo(15, -1);
  ctx.quadraticCurveTo(18, -5, 21.5, -3.6);
  ctx.moveTo(15, 1);
  ctx.quadraticCurveTo(18, 5, 21.5, 3.6);
  ctx.stroke();

  // Ice crystal glow (brightens on cast and charge)
  const flash = phase > 0 && phase < 0.4 ? 1 - phase / 0.4 : 0;
  const pulse = 0.86 + 0.14 * Math.sin(time * (charge >= 0.95 ? 0.036 : 0.012));
  const glowR = (5 + charge * 4.5 + flash * (chargedShot ? 6 : 3.5)) * pulse;
  ctx.fillStyle = '#22d3ee';
  ctx.globalAlpha = 0.22 + charge * 0.3 + flash * 0.35;
  ctx.beginPath();
  ctx.arc(20.5, 0, glowR * 1.5, 0, Math.PI * 2);
  ctx.fill();
  ctx.globalAlpha = 1;

  // Crystal: elongated diamond
  ctx.fillStyle = '#a5f3fc';
  ctx.strokeStyle = '#0e7490';
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(16.5, 0);
  ctx.lineTo(20.5, -3.4);
  ctx.lineTo(26, 0);
  ctx.lineTo(20.5, 3.4);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();
  ctx.fillStyle = '#ecfeff';
  ctx.beginPath();
  ctx.moveTo(18.5, -0.4);
  ctx.lineTo(20.5, -2.2);
  ctx.lineTo(23, -0.4);
  ctx.closePath();
  ctx.fill();

  if (charge > 0.05 || flash > 0) {
    ctx.fillStyle = '#ffffff';
    ctx.globalAlpha = Math.min(1, 0.5 + charge * 0.5 + flash);
    ctx.beginPath();
    ctx.arc(21, 0, 1.4 + charge * 1.6 + flash * 1.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.globalAlpha = 1;
  }
}

function drawCombatBomb(
  ctx: CanvasRenderingContext2D,
  anim: AvatarCombatAnim,
  time: number
): void {
  const phase = anim.attackPhase > 0 ? Math.min(1, anim.attackPhase) : 0;
  const charge = anim.chargeProgress > 0 ? Math.min(1, anim.chargeProgress) : 0;
  const aim = anim.aimAngleRad;
  const cosA = Math.cos(aim);
  const sinA = Math.sin(aim);

  // Smooth forward plant dip on attackPhase; held aloft & rising during charge
  const plantArc = phase > 0 ? Math.sin(phase * Math.PI) : 0;
  const hoverBob = phase > 0 ? 0 : Math.sin(time * 0.008) * 1.1;
  const upBlend = sinA < -0.25 ? Math.min(1, (-sinA - 0.25) / 0.6) : 0;

  const bx = cosA * (10 + plantArc * 11.5) + upBlend * 8.5 * (1 - plantArc * 0.5);
  const by = -7 + sinA * (6 + plantArc * 10) - charge * 8 + plantArc * 10 + hoverBob;

  // Pulses larger and brighter gold as chargeProgress rises
  const pulseSpeed = charge >= 0.95 ? 0.032 : 0.014;
  const pulse = 1 + Math.sin(time * pulseSpeed) * (0.04 + charge * 0.1);
  const bombScale = (1 + charge * 0.36) * pulse * (1 - plantArc * 0.08);

  ctx.save();
  ctx.translate(bx, by);
  ctx.scale(bombScale, bombScale);

  // Outer emerald-to-gold energy halo
  ctx.fillStyle = charge > 0.55 ? '#facc15' : '#34d399';
  ctx.globalAlpha = 0.22 + charge * 0.34;
  ctx.beginPath();
  ctx.arc(0, 0, 10.5 + charge * 3.5, 0, Math.PI * 2);
  ctx.fill();

  if (charge > 0.2) {
    ctx.fillStyle = '#fde047';
    ctx.globalAlpha = charge * 0.42;
    ctx.beginPath();
    ctx.arc(0, 0, 8.2 + charge * 1.8, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.globalAlpha = 1;

  // Alchemy Conduit sphere
  ctx.fillStyle = '#10b981';
  ctx.strokeStyle = '#064e3b';
  ctx.lineWidth = 1.1;
  ctx.beginPath();
  ctx.arc(0, 0, 5.8, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();

  // Inner luminous emerald/gold core
  ctx.fillStyle = charge > 0.45 ? '#fde047' : '#6ee7b7';
  ctx.globalAlpha = 0.65 + charge * 0.35;
  ctx.beginPath();
  ctx.arc(0, 0, 3.8 + charge * 0.9, 0, Math.PI * 2);
  ctx.fill();
  ctx.globalAlpha = 1;

  // Specular crystal gleam
  ctx.fillStyle = '#fffbeb';
  ctx.beginPath();
  ctx.arc(-1.8, -1.8, 1.35, 0, Math.PI * 2);
  ctx.fill();

  // Brass equatorial conduit band
  ctx.strokeStyle = '#d97706';
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.moveTo(-5.8, 0);
  ctx.lineTo(5.8, 0);
  ctx.stroke();

  ctx.strokeStyle = '#fbbf24';
  ctx.lineWidth = 0.8;
  ctx.beginPath();
  ctx.moveTo(-5.3, -0.35);
  ctx.lineTo(5.3, -0.35);
  ctx.stroke();

  // Brass top cap finial
  ctx.fillStyle = '#b45309';
  ctx.strokeStyle = '#451a03';
  ctx.lineWidth = 0.85;
  roundRectPath(ctx, -2.4, -7.4, 4.8, 2.3, 0.8);
  ctx.fill();
  ctx.stroke();

  // Alchemy conduit spark at finial top
  const sparkR = 1.5 + charge * 2.1;
  ctx.fillStyle = charge > 0.35 ? '#fef08a' : '#a7f3d0';
  ctx.beginPath();
  ctx.arc(0, -8.5, sparkR, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#ffffff';
  ctx.beginPath();
  ctx.arc(0, -8.5, sparkR * 0.48, 0, Math.PI * 2);
  ctx.fill();

  ctx.restore();
}

function drawCloakCape(
  ctx: CanvasRenderingContext2D,
  color: string,
  facing: Direction,
  isWalking: boolean,
  time: number,
  seedX: number
): void {
  const flutter =
    Math.sin(time * (isWalking ? 0.015 : 0.0055) + seedX * 0.05) * (isWalking ? 3.2 : 1.3);
  const sideTrail = facing === 'left' ? 4.2 : facing === 'right' ? -4.2 : 0;
  const hemLift = isWalking ? Math.abs(Math.sin(time * 0.012)) * 1.4 : 0;

  ctx.save();
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.moveTo(-9.5, -4.5);
  ctx.lineTo(9.5, -4.5);
  ctx.quadraticCurveTo(13 + sideTrail * 0.6, 3, 13.5 + sideTrail + flutter, 11.5 - hemLift);
  ctx.quadraticCurveTo(sideTrail * 0.8 + flutter * 0.7, 14 - hemLift, -13.5 + sideTrail + flutter, 11.5 - hemLift);
  ctx.quadraticCurveTo(-13 + sideTrail * 0.6, 3, -9.5, -4.5);
  ctx.closePath();
  ctx.fill();

  ctx.strokeStyle = 'rgba(15, 23, 42, 0.28)';
  ctx.lineWidth = 1.15;
  ctx.stroke();

  // Subtle golden collar clasp when cape drapes down the back
  if (facing === 'up') {
    ctx.fillStyle = '#fde047';
    ctx.beginPath();
    ctx.arc(0, -3.5, 1.8, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();
}

const DENIM = 'rgba(30, 64, 175, 0.9)';
const SHADE = 'rgba(15, 23, 42, 0.22)';

/** Torso overlay drawn over the base outfit and collar, clipped to the torso shape. */
function drawTopStyle(
  ctx: CanvasRenderingContext2D,
  style: TopStyle,
  preset: AvatarPreset,
  facing: Direction
): void {
  if (style === 'tee') return;
  const front = facing !== 'up';
  ctx.save();
  roundRectPath(ctx, -11.5, -6, 23, 17, 7);
  ctx.clip();
  switch (style) {
    case 'hoodie': {
      // Hood rim replaces the collar; bunched hood on the back
      ctx.fillStyle = preset.bodyColor;
      roundRectPath(ctx, -10, -6.5, 20, front ? 5 : 8, 3);
      ctx.fill();
      ctx.fillStyle = SHADE;
      ctx.fill();
      if (front) {
        ctx.strokeStyle = preset.accentColor;
        ctx.lineWidth = 1.1;
        ctx.beginPath();
        ctx.moveTo(-2.5, -2);
        ctx.lineTo(-2.5, 2.5);
        ctx.moveTo(2.5, -2);
        ctx.lineTo(2.5, 2.5);
        ctx.stroke();
        ctx.fillStyle = SHADE;
        roundRectPath(ctx, -6.5, 4, 13, 5, 2);
        ctx.fill();
      }
      break;
    }
    case 'stripes': {
      ctx.fillStyle = preset.accentColor;
      ctx.globalAlpha = 0.75;
      ctx.fillRect(-12, 1, 24, 2);
      ctx.fillRect(-12, 5.5, 24, 2);
      break;
    }
    case 'overalls': {
      ctx.fillStyle = DENIM;
      ctx.fillRect(-12, 5, 24, 7);
      if (front) {
        roundRectPath(ctx, -6, -2.5, 12, 9, 2);
        ctx.fill();
      }
      ctx.strokeStyle = DENIM;
      ctx.lineWidth = 2;
      ctx.beginPath();
      if (front) {
        ctx.moveTo(-5, -1);
        ctx.lineTo(-7, -6);
        ctx.moveTo(5, -1);
        ctx.lineTo(7, -6);
      } else {
        ctx.moveTo(-7, -6);
        ctx.lineTo(6, 6);
        ctx.moveTo(7, -6);
        ctx.lineTo(-6, 6);
      }
      ctx.stroke();
      if (front) {
        ctx.fillStyle = '#fde68a';
        ctx.beginPath();
        ctx.arc(-4.5, -0.5, 0.9, 0, Math.PI * 2);
        ctx.arc(4.5, -0.5, 0.9, 0, Math.PI * 2);
        ctx.fill();
      }
      break;
    }
    case 'vest': {
      ctx.fillStyle = SHADE;
      if (front) {
        ctx.fillRect(-12, -6, 7.5, 18);
        ctx.fillRect(4.5, -6, 7.5, 18);
        ctx.fillStyle = preset.accentColor;
        ctx.beginPath();
        ctx.arc(-5.8, 3, 0.9, 0, Math.PI * 2);
        ctx.arc(-5.8, 7, 0.9, 0, Math.PI * 2);
        ctx.fill();
      } else {
        ctx.fillRect(-12, -6, 24, 18);
      }
      break;
    }
  }
  ctx.restore();
}

/**
 * Back slot, called twice: `front=false` before the torso, `front=true` after it.
 * Back-mounted items go in the front pass only when facing away (up).
 */
function drawBackItem(
  ctx: CanvasRenderingContext2D,
  preset: AvatarPreset,
  facing: Direction,
  front: boolean,
  isWalking: boolean,
  time: number,
  seedX: number
): void {
  const item: BackItem = preset.backItem;
  if (item === 'none') return;
  const away = facing === 'up';
  // Profile views: the back is on the side opposite the facing
  const backX = facing === 'left' ? 7 : facing === 'right' ? -7 : 0;

  switch (item) {
    case 'cape': {
      if (front === away) drawCloakCape(ctx, preset.shoeColor, facing, isWalking, time, seedX);
      break;
    }
    case 'wings': {
      if (front !== away) break;
      const flap = Math.sin(time * (isWalking ? 0.018 : 0.005) + seedX * 0.05) * 0.16;
      const narrow = backX !== 0 ? 0.6 : 1;
      ctx.save();
      ctx.fillStyle = preset.accentColor;
      ctx.strokeStyle = 'rgba(15, 23, 42, 0.3)';
      ctx.lineWidth = 1.1;
      for (let side = -1; side <= 1; side += 2) {
        ctx.save();
        ctx.translate(side * 4 * narrow + backX, -2);
        ctx.rotate(side * (0.45 + flap));
        ctx.beginPath();
        ctx.ellipse(side * 8 * narrow, -5, 9 * narrow, 5, 0, 0, Math.PI * 2);
        ctx.ellipse(side * 6 * narrow, 1, 6 * narrow, 3.2, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
        ctx.restore();
      }
      ctx.restore();
      break;
    }
    case 'satchel': {
      // Cross-body bag: always over the torso
      if (!front) break;
      const mirror = away ? -1 : 1;
      const bagX = facing === 'left' ? -9 : facing === 'right' ? 9 : 8 * mirror;
      ctx.save();
      ctx.strokeStyle = '#78350f';
      ctx.lineWidth = 1.8;
      ctx.beginPath();
      ctx.moveTo(-7 * mirror, -5);
      ctx.lineTo(bagX, 5);
      ctx.stroke();
      ctx.fillStyle = '#92400e';
      roundRectPath(ctx, bagX - 4, 4, 8, 7, 2);
      ctx.fill();
      ctx.fillStyle = preset.accentColor;
      roundRectPath(ctx, bagX - 4, 4, 8, 3, 1.5);
      ctx.fill();
      ctx.restore();
      break;
    }
    case 'backpack': {
      ctx.save();
      ctx.fillStyle = preset.shoeColor;
      ctx.strokeStyle = 'rgba(15, 23, 42, 0.3)';
      ctx.lineWidth = 1.1;
      if (away) {
        if (front) {
          roundRectPath(ctx, -8, -4, 16, 14, 4);
          ctx.fill();
          ctx.stroke();
          ctx.fillStyle = preset.accentColor;
          roundRectPath(ctx, -5, 3, 10, 5, 2);
          ctx.fill();
        }
      } else if (!front) {
        if (backX !== 0) {
          roundRectPath(ctx, backX * 1.6 - 5, -5, 10, 14, 3.5);
        } else {
          roundRectPath(ctx, -9, -9, 18, 8, 3);
        }
        ctx.fill();
        ctx.stroke();
      } else {
        ctx.strokeStyle = preset.shoeColor;
        ctx.lineWidth = 2;
        ctx.beginPath();
        if (backX !== 0) {
          ctx.moveTo(backX * 0.4, -5);
          ctx.lineTo(backX * 0.4, 6);
        } else {
          ctx.moveTo(-6, -5);
          ctx.lineTo(-6, 6);
          ctx.moveTo(6, -5);
          ctx.lineTo(6, 6);
        }
        ctx.stroke();
      }
      ctx.restore();
      break;
    }
  }
}

function drawPrestigeShimmerTrail(
  ctx: CanvasRenderingContext2D,
  color: string,
  facing: Direction,
  isMoving: boolean,
  time: number,
  seedX: number
): void {
  const pulse = 0.72 + 0.28 * Math.sin(time * 0.0055 + seedX * 0.04);
  const trailDirX = facing === 'left' ? 1 : facing === 'right' ? -1 : 0;
  const trailDirY = facing === 'up' ? 1 : facing === 'down' ? -1 : 0;

  ctx.save();

  // Subtle trailing ribbon arcs when moving
  if (isMoving) {
    const sway = Math.sin(time * 0.013 + seedX * 0.05) * 3.2;
    ctx.strokeStyle = color;
    ctx.lineCap = 'round';
    ctx.globalAlpha = 0.34 * pulse;
    ctx.lineWidth = 3.2;
    ctx.beginPath();
    if (trailDirX !== 0) {
      ctx.moveTo(trailDirX * 8, -4);
      ctx.quadraticCurveTo(trailDirX * 18, -6 + sway, trailDirX * 28, -2 - sway * 0.6);
      ctx.moveTo(trailDirX * 7, 4);
      ctx.quadraticCurveTo(trailDirX * 16, 6 - sway * 0.7, trailDirX * 24, 3 + sway * 0.5);
    } else {
      ctx.moveTo(-8, trailDirY * 5);
      ctx.quadraticCurveTo(-11 + sway * 0.5, trailDirY * 14, -6 - sway * 0.4, trailDirY * 22);
      ctx.moveTo(8, trailDirY * 5);
      ctx.quadraticCurveTo(11 - sway * 0.5, trailDirY * 14, 6 + sway * 0.4, trailDirY * 22);
    }
    ctx.stroke();
  }

  // Soft tilted orbiting halo ring
  ctx.globalAlpha = (isMoving ? 0.24 : 0.16) * pulse;
  ctx.strokeStyle = color;
  ctx.lineWidth = 1.4;
  ctx.beginPath();
  ctx.ellipse(
    trailDirX * (isMoving ? 4 : 0),
    -4 + trailDirY * (isMoving ? 3 : 0),
    isMoving ? 19 : 16.5,
    isMoving ? 11.5 : 10,
    -0.22,
    0,
    Math.PI * 2
  );
  ctx.stroke();

  // 4 orbiting starlight shimmer motes
  const speed = isMoving ? 0.0042 : 0.0024;
  const rx = isMoving ? 19.5 : 16.5;
  const ry = isMoving ? 11.5 : 9.8;
  const cx = trailDirX * (isMoving ? 5 : 0);
  const cy = -4 + trailDirY * (isMoving ? 3 : 0);

  for (let i = 0; i < 4; i++) {
    const a = time * speed + seedX * 0.03 + (i * Math.PI) / 2;
    const ox = cx + Math.cos(a) * rx;
    const oy = cy + Math.sin(a) * ry;
    const twinkle = 0.45 + 0.55 * Math.abs(Math.sin(time * 0.006 + i * 1.7));

    // Soft color glow dot
    ctx.globalAlpha = 0.32 * twinkle;
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.arc(ox, oy, i % 2 === 0 ? 4.4 : 3.2, 0, Math.PI * 2);
    ctx.fill();

    // Crisp diamond starlight core
    const s = (i % 2 === 0 ? 3.2 : 2.2) * (0.75 + 0.3 * twinkle);
    ctx.globalAlpha = 0.88 * twinkle;
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.moveTo(ox, oy - s);
    ctx.lineTo(ox + s * 0.42, oy - s * 0.42);
    ctx.lineTo(ox + s, oy);
    ctx.lineTo(ox + s * 0.42, oy + s * 0.42);
    ctx.lineTo(ox, oy + s);
    ctx.lineTo(ox - s * 0.42, oy + s * 0.42);
    ctx.lineTo(ox - s, oy);
    ctx.lineTo(ox - s * 0.42, oy - s * 0.42);
    ctx.closePath();
    ctx.fill();

    ctx.globalAlpha = 0.9 * twinkle;
    ctx.fillStyle = '#fffbeb';
    ctx.beginPath();
    ctx.arc(ox, oy, 1.05, 0, Math.PI * 2);
    ctx.fill();
  }

  ctx.restore();
}

function heartPath(ctx: CanvasRenderingContext2D, cx: number, cy: number, s: number): void {
  ctx.beginPath();
  ctx.moveTo(cx, cy + s * 0.92);
  ctx.bezierCurveTo(
    cx - s * 1.18,
    cy + s * 0.24,
    cx - s * 1.18,
    cy - s * 0.74,
    cx - s * 0.5,
    cy - s * 0.82
  );
  ctx.bezierCurveTo(
    cx - s * 0.14,
    cy - s * 0.86,
    cx,
    cy - s * 0.56,
    cx,
    cy - s * 0.34
  );
  ctx.bezierCurveTo(
    cx,
    cy - s * 0.56,
    cx + s * 0.14,
    cy - s * 0.86,
    cx + s * 0.5,
    cy - s * 0.82
  );
  ctx.bezierCurveTo(
    cx + s * 1.18,
    cy - s * 0.74,
    cx + s * 1.18,
    cy + s * 0.24,
    cx,
    cy + s * 0.92
  );
  ctx.closePath();
}

function aviatorLensPath(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  side: -1 | 1
): void {
  ctx.beginPath();
  ctx.moveTo(cx - side * 3.1, cy - 2.2);
  ctx.quadraticCurveTo(cx + side * 0.4, cy - 2.6, cx + side * 3.7, cy - 1.9);
  ctx.bezierCurveTo(
    cx + side * 4.3,
    cy - 0.1,
    cx + side * 3.9,
    cy + 3.2,
    cx + side * 1.1,
    cy + 3.4
  );
  ctx.bezierCurveTo(
    cx - side * 1.7,
    cy + 3.5,
    cx - side * 3.4,
    cy + 1.1,
    cx - side * 3.1,
    cy - 2.2
  );
  ctx.closePath();
}

function drawHandlebarMustache(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  scale: number,
  hairColor: string
): void {
  ctx.save();
  ctx.translate(cx, cy);
  ctx.scale(scale, scale);
  ctx.strokeStyle = HAIR_OUTLINE;
  ctx.lineWidth = 1.1 / scale;
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';

  ctx.beginPath();
  ctx.moveTo(0, -1.0);
  ctx.bezierCurveTo(1.7, -2.5, 4.4, -1.8, 5.7, -0.5);
  ctx.quadraticCurveTo(7.0, 0.2, 7.6, -1.4);
  ctx.bezierCurveTo(8.5, -0.1, 7.8, 1.8, 5.4, 1.8);
  ctx.bezierCurveTo(3.2, 1.8, 1.3, 1.2, 0, 0.45);
  ctx.bezierCurveTo(-1.3, 1.2, -3.2, 1.8, -5.4, 1.8);
  ctx.bezierCurveTo(-7.8, 1.8, -8.5, -0.1, -7.6, -1.4);
  ctx.quadraticCurveTo(-7.0, 0.2, -5.7, -0.5);
  ctx.bezierCurveTo(-4.4, -1.8, -1.7, -2.5, 0, -1.0);
  ctx.closePath();
  fillOutlined(ctx, hairColor);

  ctx.strokeStyle = HAIR_SHADOW;
  ctx.lineWidth = 0.85 / scale;
  ctx.beginPath();
  ctx.moveTo(-5.4, 1.05);
  ctx.quadraticCurveTo(-2.6, 1.25, -0.55, 0.25);
  ctx.moveTo(5.4, 1.05);
  ctx.quadraticCurveTo(2.6, 1.25, 0.55, 0.25);
  ctx.stroke();

  ctx.strokeStyle = HAIR_HIGHLIGHT;
  ctx.lineWidth = 1.0 / scale;
  ctx.beginPath();
  ctx.moveTo(-4.4, -0.7);
  ctx.quadraticCurveTo(-2.3, -1.55, -0.85, -0.65);
  ctx.moveTo(0.85, -0.65);
  ctx.quadraticCurveTo(2.3, -1.55, 4.4, -0.7);
  ctx.stroke();

  ctx.restore();
}

function drawFaceAccessory(
  ctx: CanvasRenderingContext2D,
  accessory: FaceAccessory,
  facing: Direction,
  hairColor: string,
  time: number
): void {
  if (accessory === 'none') return;
  const shiftX = facing === 'left' ? -2.6 : facing === 'right' ? 2.6 : 0;
  const eyeShiftX = facing === 'left' ? -3 : facing === 'right' ? 3 : 0;
  const ey = -12.5;

  switch (accessory) {
    case 'star-visor': {
      if (facing === 'up') break;
      ctx.save();
      ctx.fillStyle = 'rgba(56, 189, 248, 0.72)';
      roundRectPath(ctx, -9 + shiftX, -16, 18, 6.2, 3);
      ctx.fill();
      ctx.strokeStyle = '#e0f2fe';
      ctx.lineWidth = 1;
      ctx.stroke();
      ctx.restore();
      break;
    }
    case 'goggles': {
      ctx.save();
      ctx.fillStyle = '#78350f';
      roundRectPath(ctx, -12, -22, 24, 3.2, 1.5);
      ctx.fill();
      if (facing !== 'up') {
        ctx.fillStyle = '#fde68a';
        ctx.strokeStyle = '#b45309';
        ctx.lineWidth = 1.6;
        ctx.beginPath();
        ctx.arc(-4.5 + shiftX * 0.6, -20.5, 3.6, 0, Math.PI * 2);
        ctx.arc(4.5 + shiftX * 0.6, -20.5, 3.6, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
      }
      ctx.restore();
      break;
    }
    case 'glasses': {
      // Upgraded Round Glasses (teal rim, cool translucent lenses, crisp specular highlight)
      if (facing === 'up') break;
      ctx.save();
      ctx.lineCap = 'round';
      const lx = -4.25 + shiftX;
      const rx = 4.25 + shiftX;
      const r = 3.45;

      // Short side temple stubs
      ctx.strokeStyle = '#142930';
      ctx.lineWidth = 1.9;
      ctx.beginPath();
      ctx.moveTo(Math.max(-11.8, lx - r - 1.5), ey - 0.1);
      ctx.lineTo(lx - r + 0.2, ey - 0.1);
      ctx.moveTo(rx + r - 0.2, ey - 0.1);
      ctx.lineTo(Math.min(11.8, rx + r + 1.5), ey - 0.1);
      ctx.stroke();
      ctx.strokeStyle = '#3c7a82';
      ctx.lineWidth = 1.05;
      ctx.stroke();

      // Cool translucent glass fill
      ctx.fillStyle = 'rgba(186, 230, 253, 0.30)';
      ctx.beginPath();
      ctx.arc(lx, ey, r, 0, Math.PI * 2);
      ctx.moveTo(rx + r, ey);
      ctx.arc(rx, ey, r, 0, Math.PI * 2);
      ctx.fill();

      // Dark outer rim + teal inner rim
      ctx.strokeStyle = '#142930';
      ctx.lineWidth = 2.25;
      ctx.beginPath();
      ctx.arc(lx, ey, r, 0, Math.PI * 2);
      ctx.moveTo(rx + r, ey);
      ctx.arc(rx, ey, r, 0, Math.PI * 2);
      ctx.moveTo(lx + r - 0.1, ey - 0.2);
      ctx.quadraticCurveTo(shiftX, ey - 1.1, rx - r + 0.1, ey - 0.2);
      ctx.stroke();

      ctx.strokeStyle = '#3c7a82';
      ctx.lineWidth = 1.25;
      ctx.stroke();

      // Crisp curved white specular highlights
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.78)';
      ctx.lineWidth = 0.85;
      ctx.beginPath();
      ctx.arc(lx, ey, r - 1.15, Math.PI * 1.1, Math.PI * 1.48);
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(rx, ey, r - 1.15, Math.PI * 1.1, Math.PI * 1.48);
      ctx.stroke();
      ctx.restore();
      break;
    }
    case 'shades': {
      if (facing === 'up') break;
      ctx.save();
      ctx.fillStyle = '#0f172a';
      roundRectPath(ctx, -8.2 + shiftX, -14.6, 7, 4.4, 1.6);
      ctx.fill();
      roundRectPath(ctx, 1.2 + shiftX, -14.6, 7, 4.4, 1.6);
      ctx.fill();
      ctx.fillRect(-1.4 + shiftX, -13.6, 2.8, 1.1);
      ctx.fillStyle = 'rgba(255, 255, 255, 0.45)';
      ctx.fillRect(-7 + shiftX, -13.8, 2.2, 1);
      ctx.fillRect(2.4 + shiftX, -13.8, 2.2, 1);
      ctx.restore();
      break;
    }
    case 'pixel-shades': {
      if (facing === 'up') break;
      ctx.save();
      const p = 1.05;
      const ox = shiftX;
      const oy = -14.8;
      // Stepped 8-bit black silhouette
      ctx.fillStyle = '#0b0f17';
      ctx.fillRect(ox - 9.5 * p, oy, 19 * p, 1.25 * p);
      // Left lens stepped rows
      ctx.fillRect(ox - 8.5 * p, oy + 1.1 * p, 7 * p, 1.15 * p);
      ctx.fillRect(ox - 7.5 * p, oy + 2.15 * p, 5 * p, 1.15 * p);
      ctx.fillRect(ox - 6.5 * p, oy + 3.2 * p, 3 * p, 1.1 * p);
      // Right lens stepped rows
      ctx.fillRect(ox + 1.5 * p, oy + 1.1 * p, 7 * p, 1.15 * p);
      ctx.fillRect(ox + 2.5 * p, oy + 2.15 * p, 5 * p, 1.15 * p);
      ctx.fillRect(ox + 3.5 * p, oy + 3.2 * p, 3 * p, 1.1 * p);

      // Iconic white 8-bit diagonal reflection blocks on both lenses
      ctx.fillStyle = '#ffffff';
      // Left lens glints
      ctx.fillRect(ox - 7.5 * p, oy + 1.15 * p, p, p);
      ctx.fillRect(ox - 6.5 * p, oy + 2.2 * p, p, p);
      ctx.fillRect(ox - 5.5 * p, oy + 3.25 * p, p, p);
      ctx.fillRect(ox - 5.5 * p, oy + 1.15 * p, p, p);
      ctx.fillRect(ox - 4.5 * p, oy + 2.2 * p, p, p);
      // Right lens glints
      ctx.fillRect(ox + 2.5 * p, oy + 1.15 * p, p, p);
      ctx.fillRect(ox + 3.5 * p, oy + 2.2 * p, p, p);
      ctx.fillRect(ox + 4.5 * p, oy + 3.25 * p, p, p);
      ctx.fillRect(ox + 4.5 * p, oy + 1.15 * p, p, p);
      ctx.fillRect(ox + 5.5 * p, oy + 2.2 * p, p, p);
      ctx.restore();
      break;
    }
    case 'star-shades': {
      if (facing === 'up') break;
      ctx.save();
      ctx.lineJoin = 'round';
      const lx = -4.5 + shiftX;
      const rx = 4.5 + shiftX;

      // Golden bridge
      ctx.strokeStyle = '#78350f';
      ctx.lineWidth = 2.2;
      ctx.beginPath();
      ctx.moveTo(lx + 2.4, ey - 0.2);
      ctx.lineTo(rx - 2.4, ey - 0.2);
      ctx.stroke();
      ctx.strokeStyle = '#facc15';
      ctx.lineWidth = 1.2;
      ctx.stroke();

      // Left & right golden 5-point star frames + dark charcoal star lenses
      for (let side = -1; side <= 1; side += 2) {
        const cx = side < 0 ? lx : rx;
        ctx.strokeStyle = '#78350f';
        ctx.lineWidth = 1.05;
        starPath(ctx, cx, ey, 4.95);
        fillOutlined(ctx, '#facc15');

        ctx.strokeStyle = '#a16207';
        ctx.lineWidth = 0.55;
        starPath(ctx, cx, ey, 3.3);
        fillOutlined(ctx, '#2b313e');

        // Upper-left star lens highlight
        ctx.strokeStyle = 'rgba(255, 255, 255, 0.55)';
        ctx.lineWidth = 0.75;
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.moveTo(cx - 1.35, ey - 0.7);
        ctx.lineTo(cx - 0.2, ey - 1.55);
        ctx.stroke();
      }
      ctx.restore();
      break;
    }
    case 'monocle': {
      if (facing === 'up') break;
      ctx.save();
      const cx = 4.2 + shiftX;
      const r = 3.6;

      // Delicate beaded gold chain draping down to right cheek/collar
      const attachX = cx + r + 0.45;
      const attachY = ey + 0.3;
      ctx.lineCap = 'round';
      ctx.strokeStyle = 'rgba(69, 26, 3, 0.55)';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.moveTo(attachX, attachY + 0.6);
      ctx.quadraticCurveTo(attachX + 0.35, attachY + 3.6, attachX - 0.2, attachY + 7.2);
      ctx.stroke();
      ctx.strokeStyle = '#eab308';
      ctx.lineWidth = 0.75;
      ctx.stroke();

      ctx.fillStyle = '#fef08a';
      ctx.strokeStyle = '#713f12';
      ctx.lineWidth = 0.45;
      for (let i = 0; i < 4; i++) {
        const by = attachY + 1.7 + i * 1.65;
        const bx = attachX + (i === 1 || i === 2 ? 0.15 : -0.05);
        ctx.beginPath();
        ctx.arc(bx, by, 0.65, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
      }

      // Outer attachment eyelet ring
      ctx.strokeStyle = '#713f12';
      ctx.lineWidth = 0.7;
      ctx.beginPath();
      ctx.arc(attachX, attachY, 0.9, 0, Math.PI * 2);
      fillOutlined(ctx, '#facc15');

      // Cool translucent glass lens
      ctx.fillStyle = 'rgba(224, 242, 254, 0.45)';
      ctx.beginPath();
      ctx.arc(cx, ey, r - 0.45, 0, Math.PI * 2);
      ctx.fill();

      // Diagonal glass sheen & upper-left white specular crescent
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.38)';
      ctx.lineWidth = 1.25;
      ctx.beginPath();
      ctx.moveTo(cx - 1.8, ey + 1.5);
      ctx.lineTo(cx + 1.5, ey - 1.8);
      ctx.stroke();

      ctx.strokeStyle = 'rgba(255, 255, 255, 0.88)';
      ctx.lineWidth = 0.95;
      ctx.beginPath();
      ctx.arc(cx, ey, r - 1.35, Math.PI * 1.1, Math.PI * 1.52);
      ctx.stroke();

      // Bold gold outer rim
      ctx.strokeStyle = '#713f12';
      ctx.lineWidth = 2.35;
      ctx.beginPath();
      ctx.arc(cx, ey, r, 0, Math.PI * 2);
      ctx.stroke();
      ctx.strokeStyle = '#facc15';
      ctx.lineWidth = 1.4;
      ctx.stroke();

      ctx.strokeStyle = '#fef9c3';
      ctx.lineWidth = 0.65;
      ctx.beginPath();
      ctx.arc(cx, ey, r, Math.PI * 1.15, Math.PI * 1.55);
      ctx.stroke();
      ctx.restore();
      break;
    }
    case 'eye-patch': {
      ctx.save();
      ctx.lineCap = 'round';

      // Clip diagonal strap cleanly to head circle silhouette
      ctx.save();
      ctx.beginPath();
      ctx.arc(0, -14, 12.25, 0, Math.PI * 2);
      ctx.clip();

      ctx.strokeStyle = '#0f172a';
      ctx.lineWidth = 2.3;
      ctx.beginPath();
      if (facing === 'up') {
        ctx.moveTo(12.2, -10.4);
        ctx.lineTo(-10.5, -21.2);
      } else {
        ctx.moveTo(-12.2, -10.4);
        ctx.lineTo(10.8, -21.2);
      }
      ctx.stroke();

      ctx.strokeStyle = '#2d333d';
      ctx.lineWidth = 1.2;
      ctx.stroke();
      ctx.restore();

      if (facing !== 'up') {
        const px = -4.1 + shiftX;
        const py = ey + 0.25;
        ctx.save();
        ctx.translate(px, py);
        ctx.rotate(-0.16);

        // Matte dark shield-shaped eye patch over left eye
        ctx.strokeStyle = '#0f172a';
        ctx.lineWidth = 1.15;
        ctx.beginPath();
        ctx.moveTo(-3.6, -1.7);
        ctx.quadraticCurveTo(0, -2.5, 3.6, -1.7);
        ctx.bezierCurveTo(4.4, 0.4, 3.2, 3.2, 0.2, 3.3);
        ctx.bezierCurveTo(-3.1, 3.3, -4.3, 0.6, -3.6, -1.7);
        ctx.closePath();
        fillOutlined(ctx, '#282d36');

        // Subtle matte top sheen & lower contour
        ctx.strokeStyle = 'rgba(255, 255, 255, 0.16)';
        ctx.lineWidth = 0.85;
        ctx.beginPath();
        ctx.moveTo(-2.3, -1.1);
        ctx.quadraticCurveTo(0, -1.65, 2.2, -1.1);
        ctx.stroke();

        ctx.restore();
      }
      ctx.restore();
      break;
    }
    case 'cyber-visor': {
      ctx.save();
      const pulse = 0.86 + 0.14 * Math.sin(time * 0.005);

      if (facing === 'up') {
        // Sleek wrap band across back of head
        ctx.save();
        ctx.beginPath();
        ctx.arc(0, -14, 12.4, 0, Math.PI * 2);
        ctx.clip();
        ctx.fillStyle = '#0369a1';
        ctx.fillRect(-13, -14.8, 26, 3.6);
        ctx.fillStyle = `rgba(103, 232, 249, ${0.55 * pulse})`;
        ctx.fillRect(-13, -13.4, 26, 0.9);
        ctx.restore();

        // Metallic side bracket caps
        ctx.strokeStyle = '#0c4a6e';
        ctx.lineWidth = 0.85;
        roundRectPath(ctx, -13.0, -15.3, 2.5, 4.6, 1.0);
        fillOutlined(ctx, '#38bdf8');
        roundRectPath(ctx, 10.5, -15.3, 2.5, 4.6, 1.0);
        fillOutlined(ctx, '#38bdf8');
        ctx.restore();
        break;
      }

      const vsx = facing === 'left' ? -1.8 : facing === 'right' ? 1.8 : 0;
      const lx = Math.max(-11.8, -10.2 + vsx);
      const rx = Math.min(11.8, 10.2 + vsx);
      const midX = (lx + rx) * 0.5;

      // Soft outer cyan halo (allocation-free layered stroke, no slow shadowBlur)
      ctx.beginPath();
      ctx.moveTo(lx, -15.3);
      ctx.quadraticCurveTo(midX, -13.9, rx, -15.3);
      ctx.lineTo(rx - 0.3, -10.1);
      ctx.quadraticCurveTo(midX, -8.5, lx + 0.3, -10.1);
      ctx.closePath();

      ctx.strokeStyle = `rgba(34, 211, 238, ${0.26 * pulse})`;
      ctx.lineWidth = 4.4;
      ctx.lineJoin = 'round';
      ctx.stroke();

      // Metallic cyan-blue side brackets
      ctx.strokeStyle = '#0c4a6e';
      ctx.lineWidth = 0.9;
      roundRectPath(ctx, lx - 1.5, -15.4, 2.5, 5.2, 1.1);
      fillOutlined(ctx, '#38bdf8');
      roundRectPath(ctx, rx - 1.0, -15.4, 2.5, 5.2, 1.1);
      fillOutlined(ctx, '#38bdf8');

      // Curved translucent cyan visor body
      ctx.beginPath();
      ctx.moveTo(lx, -15.3);
      ctx.quadraticCurveTo(midX, -13.9, rx, -15.3);
      ctx.lineTo(rx - 0.3, -10.1);
      ctx.quadraticCurveTo(midX, -8.5, lx + 0.3, -10.1);
      ctx.closePath();
      ctx.fillStyle = 'rgba(6, 182, 212, 0.80)';
      ctx.fill();
      ctx.strokeStyle = '#0369a1';
      ctx.lineWidth = 1.9;
      ctx.stroke();
      ctx.strokeStyle = '#67e8f9';
      ctx.lineWidth = 0.75;
      ctx.stroke();

      // Glowing pale-cyan center light bar
      ctx.lineCap = 'round';
      ctx.strokeStyle = `rgba(186, 230, 253, ${0.9 * pulse})`;
      ctx.lineWidth = 1.8;
      ctx.beginPath();
      ctx.moveTo(lx + 1.8, -12.7);
      ctx.quadraticCurveTo(midX, -11.3, rx - 1.8, -12.7);
      ctx.stroke();

      ctx.strokeStyle = `rgba(255, 255, 255, ${0.95 * pulse})`;
      ctx.lineWidth = 0.75;
      ctx.stroke();
      ctx.restore();
      break;
    }
    case 'heart-shades': {
      if (facing === 'up') break;
      ctx.save();
      const lx = -4.4 + shiftX;
      const rx = 4.4 + shiftX;

      // Red bridge & outer hinge nubs
      ctx.strokeStyle = '#7f1d1d';
      ctx.lineWidth = 2.0;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(lx + 3.0, ey - 0.6);
      ctx.lineTo(rx - 3.0, ey - 0.6);
      ctx.moveTo(Math.max(-11.8, lx - 4.7), ey - 0.7);
      ctx.lineTo(lx - 3.5, ey - 0.7);
      ctx.moveTo(rx + 3.5, ey - 0.7);
      ctx.lineTo(Math.min(11.8, rx + 4.7), ey - 0.7);
      ctx.stroke();
      ctx.strokeStyle = '#dc2626';
      ctx.lineWidth = 1.1;
      ctx.stroke();

      for (let side = -1; side <= 1; side += 2) {
        const cx = side < 0 ? lx : rx;
        ctx.strokeStyle = '#7f1d1d';
        ctx.lineWidth = 1.05;
        ctx.lineJoin = 'round';
        heartPath(ctx, cx, ey + 0.1, 4.1);
        fillOutlined(ctx, '#e03131');

        heartPath(ctx, cx, ey + 0.15, 2.85);
        ctx.fillStyle = '#5c1420';
        ctx.fill();

        // Crisp white heart lobe glint
        ctx.strokeStyle = 'rgba(255, 255, 255, 0.78)';
        ctx.lineWidth = 0.85;
        ctx.beginPath();
        ctx.arc(cx - 1.25, ey - 0.65, 0.95, Math.PI * 1.05, Math.PI * 1.6);
        ctx.stroke();
      }
      ctx.restore();
      break;
    }
    case 'aviators': {
      if (facing === 'up') break;
      ctx.save();
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      const lx = -4.5 + shiftX;
      const rx = 4.5 + shiftX;

      // Thin gold double bridge (top brow bar + lower nose bridge)
      ctx.strokeStyle = '#713f12';
      ctx.lineWidth = 1.7;
      ctx.beginPath();
      ctx.moveTo(lx + 0.6, ey - 2.6);
      ctx.lineTo(rx - 0.6, ey - 2.6);
      ctx.moveTo(lx + 3.0, ey - 1.2);
      ctx.quadraticCurveTo(shiftX, ey - 1.8, rx - 3.0, ey - 1.2);
      ctx.stroke();
      ctx.strokeStyle = '#facc15';
      ctx.lineWidth = 0.95;
      ctx.stroke();

      // Left & right teardrop lenses
      for (let side = -1; side <= 1; side += 2) {
        const s = side as -1 | 1;
        const cx = s < 0 ? lx : rx;

        aviatorLensPath(ctx, cx, ey, s);
        ctx.fillStyle = '#1e252a';
        ctx.fill();

        // Clipped darker upper tint + crisp diagonal reflection band
        ctx.save();
        ctx.clip();
        ctx.fillStyle = 'rgba(10, 15, 24, 0.42)';
        ctx.fillRect(cx - 5, ey - 3.5, 10, 2.8);

        ctx.fillStyle = 'rgba(255, 255, 255, 0.22)';
        ctx.beginPath();
        ctx.moveTo(cx - 3.4, ey + 3.2);
        ctx.lineTo(cx + 0.5, ey - 3.2);
        ctx.lineTo(cx + 1.65, ey - 3.2);
        ctx.lineTo(cx - 2.25, ey + 3.2);
        ctx.closePath();
        ctx.fill();

        ctx.strokeStyle = 'rgba(255, 255, 255, 0.46)';
        ctx.lineWidth = 0.6;
        ctx.beginPath();
        ctx.moveTo(cx - 1.1, ey + 2.8);
        ctx.lineTo(cx + 2.3, ey - 2.4);
        ctx.stroke();
        ctx.restore();

        // Gold wire rim
        aviatorLensPath(ctx, cx, ey, s);
        ctx.strokeStyle = '#713f12';
        ctx.lineWidth = 1.75;
        ctx.stroke();
        ctx.strokeStyle = '#facc15';
        ctx.lineWidth = 0.95;
        ctx.stroke();
      }
      ctx.restore();
      break;
    }
    case 'mustache': {
      if (facing === 'up') break;
      drawHandlebarMustache(ctx, eyeShiftX, -9.2, 0.94, hairColor);
      break;
    }
    case 'nose-bandaid': {
      if (facing === 'up') break;
      ctx.save();
      ctx.translate(eyeShiftX, -10.85);
      ctx.strokeStyle = '#6b4423';
      ctx.lineWidth = 0.78;

      // Two crossed tan adhesive strips at -45 deg and +45 deg (fits cleanly between eyes)
      for (let i = 0; i < 2; i++) {
        ctx.save();
        ctx.rotate(i === 0 ? -Math.PI / 4 : Math.PI / 4);
        roundRectPath(ctx, -2.95, -1.05, 5.9, 2.1, 0.95);
        fillOutlined(ctx, i === 0 ? '#e3b282' : '#ecc094');

        // Tiny breathable dot perforations on outer wings
        ctx.fillStyle = '#9a6738';
        ctx.beginPath();
        ctx.arc(-2.15, -0.35, 0.22, 0, Math.PI * 2);
        ctx.arc(-2.15, 0.35, 0.22, 0, Math.PI * 2);
        ctx.arc(-1.5, 0, 0.22, 0, Math.PI * 2);
        ctx.arc(2.15, -0.35, 0.22, 0, Math.PI * 2);
        ctx.arc(2.15, 0.35, 0.22, 0, Math.PI * 2);
        ctx.arc(1.5, 0, 0.22, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      }

      // Lighter center gauze pad
      ctx.rotate(Math.PI / 4);
      ctx.strokeStyle = '#c48f5c';
      ctx.lineWidth = 0.58;
      roundRectPath(ctx, -1.05, -1.05, 2.1, 2.1, 0.35);
      fillOutlined(ctx, '#f9e0c3');
      ctx.restore();
      break;
    }
    case '3d-glasses': {
      if (facing === 'up') break;
      ctx.save();
      const ox = shiftX;
      ctx.lineJoin = 'round';

      // Crisp white retro paper 3D frame with curved nose-bridge cutout
      ctx.strokeStyle = '#1e293b';
      ctx.lineWidth = 1.05;
      ctx.beginPath();
      ctx.moveTo(ox - 9.2, -15.3);
      ctx.lineTo(ox + 9.2, -15.3);
      ctx.lineTo(ox + 8.9, -10.1);
      ctx.quadraticCurveTo(ox + 8.8, -9.5, ox + 8.1, -9.5);
      ctx.lineTo(ox + 2.0, -9.5);
      ctx.quadraticCurveTo(ox + 1.1, -9.6, ox + 0.85, -10.8);
      ctx.quadraticCurveTo(ox, -11.4, ox - 0.85, -10.8);
      ctx.quadraticCurveTo(ox - 1.1, -9.6, ox - 2.0, -9.5);
      ctx.lineTo(ox - 8.1, -9.5);
      ctx.quadraticCurveTo(ox - 8.8, -9.5, ox - 8.9, -10.1);
      ctx.closePath();
      fillOutlined(ctx, '#f8fafc');

      // Left red lens
      ctx.strokeStyle = '#991b1b';
      ctx.lineWidth = 0.65;
      roundRectPath(ctx, ox - 8.0, -14.3, 6.6, 3.8, 0.85);
      fillOutlined(ctx, 'rgba(239, 68, 68, 0.84)');

      // Right cyan-blue lens
      ctx.strokeStyle = '#0369a1';
      ctx.lineWidth = 0.65;
      roundRectPath(ctx, ox + 1.4, -14.3, 6.6, 3.8, 0.85);
      fillOutlined(ctx, 'rgba(14, 165, 233, 0.84)');

      // Subtle glossy diagonal specular lines
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.55)';
      ctx.lineWidth = 0.9;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(ox - 6.8, -11.4);
      ctx.lineTo(ox - 4.7, -13.6);
      ctx.moveTo(ox + 2.6, -11.4);
      ctx.lineTo(ox + 4.7, -13.6);
      ctx.stroke();
      ctx.restore();
      break;
    }
    case 'hero-mask': {
      ctx.save();
      if (facing === 'up') {
        // Crimson tie band across back of head + neat knot & trailing tails
        ctx.save();
        ctx.beginPath();
        ctx.arc(0, -14, 12.3, 0, Math.PI * 2);
        ctx.clip();
        ctx.fillStyle = '#dc2626';
        ctx.fillRect(-13, -13.7, 26, 2.4);
        ctx.strokeStyle = '#7f1d1d';
        ctx.lineWidth = 0.8;
        ctx.beginPath();
        ctx.moveTo(-13, -13.7);
        ctx.lineTo(13, -13.7);
        ctx.moveTo(-13, -11.3);
        ctx.lineTo(13, -11.3);
        ctx.stroke();
        ctx.restore();

        // Center knot & short ribbon tails
        ctx.strokeStyle = '#7f1d1d';
        ctx.lineWidth = 0.85;
        ctx.lineJoin = 'round';
        ctx.beginPath();
        ctx.moveTo(-0.6, -12.0);
        ctx.lineTo(-4.2, -8.8);
        ctx.lineTo(-2.4, -8.0);
        ctx.lineTo(0, -11.2);
        ctx.lineTo(2.4, -8.0);
        ctx.lineTo(4.2, -8.8);
        ctx.lineTo(0.6, -12.0);
        ctx.closePath();
        fillOutlined(ctx, '#dc2626');

        ctx.beginPath();
        ctx.arc(0, -12.4, 1.55, 0, Math.PI * 2);
        fillOutlined(ctx, '#ef4444');
        ctx.restore();
        break;
      }

      // Align eye cutouts straight over the avatar's actual eyes (-4 + eyeShiftX, +4 + eyeShiftX)
      const ex = eyeShiftX;
      const wingL = Math.max(-12.2, ex - 10.6);
      const wingR = Math.min(12.2, ex + 10.6);
      const cheekL = Math.max(-11.6, ex - 9.4);
      const cheekR = Math.min(11.6, ex + 9.4);

      ctx.beginPath();
      // Outer winged domino silhouette
      ctx.moveTo(ex, -13.9);
      ctx.quadraticCurveTo(ex + 5.2, -15.4, wingR, -16.6);
      ctx.quadraticCurveTo(cheekR + 0.5, -13.0, cheekR, -10.8);
      ctx.quadraticCurveTo(ex + 6.4, -8.8, ex + 3.2, -9.6);
      ctx.quadraticCurveTo(ex + 1.2, -10.3, ex, -10.9);
      ctx.quadraticCurveTo(ex - 1.2, -10.3, ex - 3.2, -9.6);
      ctx.quadraticCurveTo(ex - 6.4, -8.8, cheekL, -10.8);
      ctx.quadraticCurveTo(cheekL - 0.5, -13.0, wingL, -16.6);
      ctx.quadraticCurveTo(ex - 5.2, -15.4, ex, -13.9);
      ctx.closePath();

      // Left almond eye cutout centered on (-4 + ex, -12.5)
      const lx = ex - 4.0;
      ctx.moveTo(lx - 2.5, ey - 0.35);
      ctx.quadraticCurveTo(lx - 0.2, ey - 2.25, lx + 2.35, ey + 0.1);
      ctx.quadraticCurveTo(lx - 0.1, ey + 2.15, lx - 2.5, ey - 0.35);
      ctx.closePath();

      // Right almond eye cutout centered on (+4 + ex, -12.5)
      const rx = ex + 4.0;
      ctx.moveTo(rx + 2.5, ey - 0.35);
      ctx.quadraticCurveTo(rx + 0.2, ey - 2.25, rx - 2.35, ey + 0.1);
      ctx.quadraticCurveTo(rx + 0.1, ey + 2.15, rx + 2.5, ey - 0.35);
      ctx.closePath();

      ctx.fillStyle = '#dc2626';
      ctx.fill('evenodd');

      // Crisp crimson-dark outline around outer mask and eye cutouts
      ctx.strokeStyle = '#7f1d1d';
      ctx.lineWidth = 0.95;
      ctx.lineJoin = 'round';
      ctx.stroke();

      // Subtle top brow specular sheen
      ctx.strokeStyle = 'rgba(254, 202, 202, 0.36)';
      ctx.lineWidth = 0.85;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(ex - 2.4, -14.7);
      ctx.quadraticCurveTo(ex - 6.0, -15.3, wingL + 1.4, -15.9);
      ctx.moveTo(ex + 2.4, -14.7);
      ctx.quadraticCurveTo(ex + 6.0, -15.3, wingR - 1.4, -15.9);
      ctx.stroke();
      ctx.restore();
      break;
    }
    case 'swim-goggles': {
      ctx.save();
      // Cobalt rubber strap clipped to head circle
      ctx.save();
      ctx.beginPath();
      ctx.arc(0, -14, 12.35, 0, Math.PI * 2);
      ctx.clip();
      ctx.fillStyle = '#2563eb';
      ctx.fillRect(-13, -13.9, 26, 2.8);
      ctx.strokeStyle = '#1e3a8a';
      ctx.lineWidth = 0.85;
      ctx.beginPath();
      ctx.moveTo(-13, -13.9);
      ctx.lineTo(13, -13.9);
      ctx.moveTo(-13, -11.1);
      ctx.lineTo(13, -11.1);
      ctx.stroke();
      ctx.restore();

      if (facing === 'up') {
        // Back strap adjuster clip
        ctx.strokeStyle = '#1e3a8a';
        ctx.lineWidth = 0.85;
        roundRectPath(ctx, -2.2, -14.3, 4.4, 3.6, 0.9);
        fillOutlined(ctx, '#60a5fa');
        ctx.restore();
        break;
      }

      const ox = shiftX;
      const lx = -4.2 + ox;
      const rx = 4.2 + ox;

      // Molded cobalt-blue rubber goggle frame with arched nose bridge
      ctx.strokeStyle = '#1e3a8a';
      ctx.lineWidth = 1.1;
      ctx.lineJoin = 'round';
      ctx.beginPath();
      ctx.moveTo(lx - 4.5, ey - 1.5);
      ctx.quadraticCurveTo(lx, ey - 4.0, ox, ey - 2.9);
      ctx.quadraticCurveTo(rx, ey - 4.0, rx + 4.5, ey - 1.5);
      ctx.bezierCurveTo(rx + 5.2, ey + 1.4, rx + 3.4, ey + 3.5, rx, ey + 3.4);
      ctx.quadraticCurveTo(ox + 1.5, ey + 3.2, ox + 1.0, ey + 1.7);
      ctx.quadraticCurveTo(ox, ey + 0.9, ox - 1.0, ey + 1.7);
      ctx.quadraticCurveTo(ox - 1.5, ey + 3.2, lx, ey + 3.4);
      ctx.bezierCurveTo(lx - 3.4, ey + 3.5, lx - 5.2, ey + 1.4, lx - 4.5, ey - 1.5);
      ctx.closePath();
      fillOutlined(ctx, '#2563eb');

      // Icy sky-blue translucent lenses + curved white glare
      for (let side = -1; side <= 1; side += 2) {
        const cx = side < 0 ? lx : rx;
        ctx.strokeStyle = '#1d4ed8';
        ctx.lineWidth = 0.8;
        ctx.beginPath();
        ctx.ellipse(cx, ey + 0.1, 3.15, 2.25, 0, 0, Math.PI * 2);
        fillOutlined(ctx, 'rgba(186, 230, 253, 0.78)');

        // Soft lower sky tint
        ctx.fillStyle = 'rgba(56, 189, 248, 0.32)';
        ctx.beginPath();
        ctx.ellipse(cx, ey + 0.8, 2.4, 1.0, 0, 0, Math.PI * 2);
        ctx.fill();

        // Crisp curved white specular glare
        ctx.strokeStyle = 'rgba(255, 255, 255, 0.88)';
        ctx.lineWidth = 0.9;
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.arc(cx - 0.3, ey + 0.1, 1.85, Math.PI * 1.08, Math.PI * 1.5);
        ctx.stroke();
      }
      ctx.restore();
      break;
    }
    case 'clown-nose': {
      if (facing === 'up') break;
      ctx.save();
      const nx = eyeShiftX;
      const ny = -10.8;
      const nr = 3.05;

      // Glossy bright red round nose
      ctx.beginPath();
      ctx.arc(nx, ny, nr, 0, Math.PI * 2);
      ctx.fillStyle = '#ef4444';
      ctx.fill();

      // Deeper crimson lower shading crescent clipped to nose sphere
      ctx.save();
      ctx.clip();
      ctx.fillStyle = '#b91c1c';
      ctx.beginPath();
      ctx.arc(nx + 0.9, ny + 1.1, nr, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#ef4444';
      ctx.beginPath();
      ctx.arc(nx - 0.45, ny - 0.55, nr * 0.92, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();

      // Crisp outline
      ctx.strokeStyle = '#7f1d1d';
      ctx.lineWidth = 0.95;
      ctx.beginPath();
      ctx.arc(nx, ny, nr, 0, Math.PI * 2);
      ctx.stroke();

      // Bright glossy white specular oval
      ctx.fillStyle = 'rgba(255, 255, 255, 0.88)';
      ctx.beginPath();
      ctx.ellipse(nx - 0.95, ny - 1.1, 1.05, 0.62, -0.45, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
      break;
    }
    case 'rosy-blush': {
      if (facing === 'up') break;
      ctx.save();
      const by = -9.4;
      for (let side = -1; side <= 1; side += 2) {
        const bx = side * 6.5 + eyeShiftX * 0.72;
        // Soft outer pink glow
        ctx.fillStyle = 'rgba(251, 113, 133, 0.28)';
        ctx.beginPath();
        ctx.ellipse(bx, by, 3.85, 2.35, 0, 0, Math.PI * 2);
        ctx.fill();

        // Prominent cute pink oval cheek blush
        ctx.fillStyle = 'rgba(251, 113, 133, 0.84)';
        ctx.beginPath();
        ctx.ellipse(bx, by, 3.15, 1.85, 0, 0, Math.PI * 2);
        ctx.fill();

        // 3 crisp light-pink slanted hatch strokes (///) inside each cheek
        ctx.strokeStyle = 'rgba(255, 241, 242, 0.86)';
        ctx.lineWidth = 0.78;
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.moveTo(bx - 1.45, by + 0.7);
        ctx.lineTo(bx - 0.65, by - 0.75);
        ctx.moveTo(bx - 0.3, by + 0.75);
        ctx.lineTo(bx + 0.5, by - 0.75);
        ctx.moveTo(bx + 0.85, by + 0.7);
        ctx.lineTo(bx + 1.65, by - 0.75);
        ctx.stroke();
      }
      ctx.restore();
      break;
    }
    case 'bushy-beard': {
      if (facing === 'up') break;
      const cx = facing === 'left' ? -2.0 : facing === 'right' ? 2.0 : 0;
      const sx = facing === 'down' ? 1 : 0.9;

      ctx.save();
      ctx.translate(cx, 0);
      ctx.scale(sx, 1);
      ctx.strokeStyle = HAIR_OUTLINE;
      ctx.lineWidth = 1.15 / sx;
      ctx.lineJoin = 'round';
      ctx.lineCap = 'round';

      // Lush scalloped full beard framing the lower cheeks and chin
      ctx.beginPath();
      ctx.moveTo(-10.8, -12.0);
      ctx.quadraticCurveTo(-11.4, -8.5, -10.5, -5.8);
      ctx.quadraticCurveTo(-10.4, -2.5, -7.2, -1.9);
      ctx.quadraticCurveTo(-6.1, 0.6, -3.1, 0.6);
      ctx.quadraticCurveTo(0, 3.1, 3.1, 0.6);
      ctx.quadraticCurveTo(6.1, 0.6, 7.2, -1.9);
      ctx.quadraticCurveTo(10.4, -2.5, 10.5, -5.8);
      ctx.quadraticCurveTo(11.4, -8.5, 10.8, -12.0);
      ctx.quadraticCurveTo(8.7, -8.6, 5.4, -9.2);
      ctx.quadraticCurveTo(2.4, -9.8, 0, -9.4);
      ctx.quadraticCurveTo(-2.4, -9.8, -5.4, -9.2);
      ctx.quadraticCurveTo(-8.7, -8.6, -10.8, -12.0);
      ctx.closePath();
      fillOutlined(ctx, hairColor);

      // Soft sculpted beard volume shadows & glossy tuft highlights
      ctx.strokeStyle = HAIR_SHADOW;
      ctx.lineWidth = 1.0 / sx;
      ctx.beginPath();
      ctx.moveTo(-6.6, -3.4);
      ctx.quadraticCurveTo(-4.8, -1.5, -3.4, -2.6);
      ctx.moveTo(6.6, -3.4);
      ctx.quadraticCurveTo(4.8, -1.5, 3.4, -2.6);
      ctx.moveTo(-1.8, -1.4);
      ctx.quadraticCurveTo(0, 0.8, 1.8, -1.4);
      ctx.stroke();

      ctx.strokeStyle = HAIR_HIGHLIGHT;
      ctx.lineWidth = 1.1 / sx;
      ctx.beginPath();
      ctx.moveTo(-8.4, -6.2);
      ctx.quadraticCurveTo(-7.2, -4.4, -5.5, -4.8);
      ctx.moveTo(8.4, -6.2);
      ctx.quadraticCurveTo(7.2, -4.4, 5.5, -4.8);
      ctx.stroke();
      ctx.restore();

      // Cozy mouth peek tucked beneath integrated handlebar mustache
      ctx.save();
      ctx.fillStyle = '#2d1610';
      ctx.beginPath();
      ctx.ellipse(cx, -7.2, 1.65, 0.75, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();

      drawHandlebarMustache(ctx, cx, -8.8, 0.84, hairColor);
      break;
    }
  }
}

function drawAccessory(
  ctx: CanvasRenderingContext2D,
  accessory: HeadAccessory,
  facing: Direction,
  time: number
): void {
  if (accessory === 'none') return;
  const shiftX = facing === 'left' ? -2.5 : facing === 'right' ? 2.5 : 0;

  switch (accessory) {
    case 'sprout-leaf': {
      const sway = Math.sin(time * 0.005) * 0.15;
      ctx.save();
      ctx.translate(0, -26);
      ctx.rotate(sway);
      ctx.strokeStyle = '#15803d';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(0, 2);
      ctx.lineTo(0, -6);
      ctx.stroke();

      ctx.fillStyle = '#4ade80';
      ctx.beginPath();
      ctx.ellipse(-4.5, -7, 4.5, 2.5, -0.45, 0, Math.PI * 2);
      ctx.ellipse(4.5, -7, 4.5, 2.5, 0.45, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
      break;
    }
    case 'cat-beanie': {
      ctx.save();
      ctx.fillStyle = '#fb7185';
      // Left & right cat ears
      ctx.beginPath();
      ctx.moveTo(-10, -20);
      ctx.lineTo(-11, -30);
      ctx.lineTo(-3, -24);
      ctx.closePath();
      ctx.fill();

      ctx.beginPath();
      ctx.moveTo(10, -20);
      ctx.lineTo(11, -30);
      ctx.lineTo(3, -24);
      ctx.closePath();
      ctx.fill();

      // Beanie brim
      ctx.fillStyle = '#fff1f2';
      roundRectPath(ctx, -12, -23, 24, 4.5, 2.2);
      ctx.fill();
      ctx.restore();
      break;
    }
    case 'headphones': {
      ctx.save();
      ctx.strokeStyle = '#22d3ee';
      ctx.lineWidth = 2.6;
      ctx.beginPath();
      ctx.arc(0, -15, 13.4, Math.PI * 1.05, Math.PI * 1.95);
      ctx.stroke();

      ctx.fillStyle = '#c084fc';
      roundRectPath(ctx, -15.2, -18, 4.2, 8.5, 2);
      ctx.fill();
      roundRectPath(ctx, 11, -18, 4.2, 8.5, 2);
      ctx.fill();
      ctx.restore();
      break;
    }
    default:
      drawHat(ctx, accessory, facing, shiftX, time);
  }
}

const HAIR_OUTLINE = 'rgba(15, 23, 42, 0.55)';
const HAIR_HIGHLIGHT = 'rgba(255, 255, 255, 0.24)';
const HAIR_SHADOW = 'rgba(15, 23, 42, 0.18)';

const AFRO_BACK_PUFFS: readonly (readonly [number, number, number])[] = [
  [0, -27.5, 6.0],
  [-7.5, -26.5, 5.6],
  [7.5, -26.5, 5.6],
  [-13.2, -22.2, 5.5],
  [13.2, -22.2, 5.5],
  [-14.6, -15.5, 5.3],
  [14.6, -15.5, 5.3],
  [-12.2, -9.2, 4.9],
  [12.2, -9.2, 4.9],
  [0, -18.5, 13.5],
];

const AFRO_FRONT_FRINGE: readonly (readonly [number, number, number])[] = [
  [-9.2, -19.8, 3.6],
  [-4.6, -21.8, 3.8],
  [0, -22.4, 3.9],
  [4.6, -21.8, 3.8],
  [9.2, -19.8, 3.6],
];

const AFRO_UP_PUFFS: readonly (readonly [number, number, number])[] = [
  [0, -27.5, 6.0],
  [-7.5, -26.5, 5.6],
  [7.5, -26.5, 5.6],
  [-13.2, -22.2, 5.5],
  [13.2, -22.2, 5.5],
  [-14.6, -15.5, 5.3],
  [14.6, -15.5, 5.3],
  [-12.2, -9.0, 5.0],
  [12.2, -9.0, 5.0],
  [-6.2, -5.2, 4.8],
  [6.2, -5.2, 4.8],
  [0, -4.5, 4.9],
  [0, -16.2, 13.8],
];

const CURLY_FRONT_PUFFS: readonly (readonly [number, number, number])[] = [
  [-11.6, -16.5, 3.8],
  [11.6, -16.5, 3.8],
  [-10.4, -22.0, 4.4],
  [10.4, -22.0, 4.4],
  [-5.2, -25.6, 4.7],
  [5.2, -25.6, 4.7],
  [0, -26.4, 4.8],
  [-7.6, -19.6, 3.7],
  [7.6, -19.6, 3.7],
  [-2.8, -20.6, 3.7],
  [2.8, -20.6, 3.7],
];

const CURLY_UP_PUFFS: readonly (readonly [number, number, number])[] = [
  [0, -26.4, 4.8],
  [-5.5, -25.5, 4.7],
  [5.5, -25.5, 4.7],
  [-10.6, -21.8, 4.5],
  [10.6, -21.8, 4.5],
  [-12.0, -15.5, 4.4],
  [12.0, -15.5, 4.4],
  [-10.2, -9.5, 4.3],
  [10.2, -9.5, 4.3],
  [-5.0, -6.0, 4.2],
  [5.0, -6.0, 4.2],
  [0, -5.2, 4.3],
  [0, -15.8, 12.2],
];

const CURLY_BACK_PUFFS: readonly (readonly [number, number, number])[] = [
  [-12.8, -13.0, 4.0],
  [12.8, -13.0, 4.0],
  [-11.4, -8.8, 3.5],
  [11.4, -8.8, 3.5],
];

function drawOutlinedPuffs(
  ctx: CanvasRenderingContext2D,
  puffs: readonly (readonly [number, number, number])[],
  ox: number,
  oy: number,
  fill: string
): void {
  ctx.strokeStyle = HAIR_OUTLINE;
  ctx.lineWidth = 2.2;
  for (let i = 0; i < puffs.length; i++) {
    const p = puffs[i]!;
    ctx.beginPath();
    ctx.arc(ox + p[0], oy + p[1], p[2], 0, Math.PI * 2);
    ctx.stroke();
  }
  ctx.fillStyle = fill;
  for (let i = 0; i < puffs.length; i++) {
    const p = puffs[i]!;
    ctx.beginPath();
    ctx.arc(ox + p[0], oy + p[1], p[2], 0, Math.PI * 2);
    ctx.fill();
  }
}

function drawBun(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  rx: number,
  ry: number,
  hairColor: string,
  accentColor: string,
  tieAngle: number,
  tieOffsetX: number,
  tieOffsetY: number
): void {
  ctx.strokeStyle = HAIR_OUTLINE;
  ctx.lineWidth = 1.1;
  ctx.beginPath();
  ctx.ellipse(cx, cy, rx, ry, 0, 0, Math.PI * 2);
  fillOutlined(ctx, hairColor);

  // Subtle bun swirl
  ctx.strokeStyle = HAIR_SHADOW;
  ctx.lineWidth = 0.95;
  ctx.beginPath();
  ctx.arc(cx, cy + 0.3, Math.min(rx, ry) * 0.56, 0.3, Math.PI * 1.45);
  ctx.stroke();

  // Top gloss arc
  ctx.strokeStyle = HAIR_HIGHLIGHT;
  ctx.lineWidth = 1.25;
  ctx.beginPath();
  ctx.arc(cx - 0.6, cy - 0.6, Math.min(rx, ry) * 0.6, Math.PI * 1.12, Math.PI * 1.72);
  ctx.stroke();

  // Hair-tie ring at base of bun
  ctx.save();
  ctx.translate(cx + tieOffsetX, cy + tieOffsetY);
  ctx.rotate(tieAngle);
  ctx.strokeStyle = HAIR_OUTLINE;
  ctx.lineWidth = 0.9;
  roundRectPath(ctx, -3.6, -1.35, 7.2, 2.7, 1.3);
  fillOutlined(ctx, accentColor);
  ctx.restore();
}

function drawPigtailBow(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  tilt: number,
  accentColor: string
): void {
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(tilt);
  ctx.strokeStyle = HAIR_OUTLINE;
  ctx.lineWidth = 0.9;
  ctx.beginPath();
  ctx.ellipse(-2.3, 0, 2.4, 1.5, -0.3, 0, Math.PI * 2);
  ctx.ellipse(2.3, 0, 2.4, 1.5, 0.3, 0, Math.PI * 2);
  fillOutlined(ctx, accentColor);
  ctx.beginPath();
  ctx.arc(0, 0, 1.25, 0, Math.PI * 2);
  fillOutlined(ctx, accentColor);
  ctx.restore();
}

function drawBraidStrand(
  ctx: CanvasRenderingContext2D,
  x: number,
  startY: number,
  swayX: number,
  hairColor: string,
  accentColor: string
): void {
  ctx.strokeStyle = HAIR_OUTLINE;
  ctx.lineWidth = 1.05;
  for (let i = 0; i < 4; i++) {
    const t = i / 3;
    const bx = x + swayX * t * 1.3;
    const by = startY + i * 3.7;
    const rx = 2.65 - i * 0.16;
    const ry = 2.45 - i * 0.1;
    ctx.beginPath();
    ctx.ellipse(bx, by, rx, ry, i % 2 === 0 ? 0.2 : -0.2, 0, Math.PI * 2);
    fillOutlined(ctx, hairColor);

    // Subtle braid weave cross-notch
    ctx.strokeStyle = HAIR_SHADOW;
    ctx.lineWidth = 0.8;
    ctx.beginPath();
    ctx.moveTo(bx - rx * 0.5, by - 0.5);
    ctx.lineTo(bx + rx * 0.5, by + 0.6);
    ctx.stroke();
    ctx.strokeStyle = HAIR_OUTLINE;
    ctx.lineWidth = 1.05;
  }

  const endX = x + swayX * 1.45;
  const endY = startY + 13.5;

  // Cute teardrop tassel tip
  ctx.beginPath();
  ctx.moveTo(endX - 1.5, endY + 0.5);
  ctx.quadraticCurveTo(endX - 2.2, endY + 3.6, endX, endY + 5.0);
  ctx.quadraticCurveTo(endX + 2.2, endY + 3.6, endX + 1.5, endY + 0.5);
  ctx.closePath();
  fillOutlined(ctx, hairColor);

  // Accent tie band
  ctx.lineWidth = 0.85;
  roundRectPath(ctx, endX - 2.3, endY - 1.0, 4.6, 2.2, 1.0);
  fillOutlined(ctx, accentColor);
}

/**
 * Behind-the-head hair volume drawn behind the torso and head when facing !== 'up'
 * (up-facing back hair is rendered in drawHairFront).
 */
function drawHairBack(
  ctx: CanvasRenderingContext2D,
  style: HairStyle,
  preset: AvatarPreset,
  facing: Direction,
  isMoving: boolean,
  walkPhase: number,
  time: number
): void {
  if (facing === 'up') return;
  const sx = facing === 'left' ? -2.2 : facing === 'right' ? 2.2 : 0;
  const bounce = isMoving ? Math.sin(walkPhase) * 1.15 : Math.sin(time * 0.0035) * 0.35;

  ctx.save();
  ctx.strokeStyle = HAIR_OUTLINE;
  ctx.lineWidth = 1.1;
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';

  switch (style) {
    case 'afro': {
      drawOutlinedPuffs(ctx, AFRO_BACK_PUFFS, -sx * 0.25, 0, preset.hairColor);
      // Soft texture curl accents on outer halo
      ctx.strokeStyle = HAIR_HIGHLIGHT;
      ctx.lineWidth = 1.3;
      ctx.beginPath();
      ctx.arc(-8 - sx * 0.25, -26.5, 3.2, Math.PI * 1.05, Math.PI * 1.65);
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(0 - sx * 0.25, -28.0, 3.4, Math.PI * 1.15, Math.PI * 1.75);
      ctx.stroke();
      break;
    }
    case 'bob': {
      ctx.beginPath();
      ctx.moveTo(-13.4, -17);
      ctx.quadraticCurveTo(-15.0, -7, -11.4, -1.8);
      ctx.quadraticCurveTo(0, -0.5, 11.4, -1.8);
      ctx.quadraticCurveTo(15.0, -7, 13.4, -17);
      ctx.closePath();
      fillOutlined(ctx, preset.hairColor);

      // Subtle inner depth shadow behind neck
      ctx.fillStyle = HAIR_SHADOW;
      ctx.beginPath();
      ctx.ellipse(0, -4.2, 10.2, 3.2, 0, 0, Math.PI * 2);
      ctx.fill();
      break;
    }
    case 'twin-buns': {
      const shift = -sx * 0.3;
      drawBun(ctx, -11.8 + shift, -24.2, 5.5, 5.2, preset.hairColor, preset.accentColor, -0.7, 2.8, 2.7);
      drawBun(ctx, 11.8 + shift, -24.2, 5.5, 5.2, preset.hairColor, preset.accentColor, 0.7, -2.8, 2.7);
      break;
    }
    case 'long-wavy': {
      const sw = bounce * 0.75;
      ctx.beginPath();
      ctx.moveTo(-13.0, -17);
      ctx.bezierCurveTo(-16.5, -11, -13.2, -5.5, -16.0 + sw * 0.4, 0.2);
      ctx.quadraticCurveTo(-15.5 + sw, 4.6, -10.0 + sw * 0.7, 5.6);
      ctx.quadraticCurveTo(-4.5 + sw * 0.4, 4.4, 0 + sw * 0.3, 6.0);
      ctx.quadraticCurveTo(4.5 + sw * 0.4, 4.4, 10.0 + sw * 0.7, 5.6);
      ctx.quadraticCurveTo(15.5 + sw, 4.6, 16.0 + sw * 0.4, 0.2);
      ctx.bezierCurveTo(13.2, -5.5, 16.5, -11, 13.0, -17);
      ctx.closePath();
      fillOutlined(ctx, preset.hairColor);

      // Soft neck shadow behind head
      ctx.fillStyle = HAIR_SHADOW;
      ctx.beginPath();
      ctx.ellipse(0, -1.5, 11.2, 5.8, 0, 0, Math.PI * 2);
      ctx.fill();
      break;
    }
    case 'ponytail': {
      // Back-right on down, opposite facing side on left/right
      const side = facing === 'right' ? -1 : 1;
      const tieX = side * 10.6;
      const tieY = facing === 'down' ? -22.2 : -20.5;
      ctx.beginPath();
      ctx.moveTo(tieX, tieY - 2.3);
      ctx.bezierCurveTo(
        side * 17.8,
        tieY - 4.8,
        side * 20.0,
        tieY + 4.5,
        side * 16.8,
        tieY + 15.0 + bounce
      );
      ctx.quadraticCurveTo(
        side * 14.4,
        tieY + 18.2 + bounce,
        side * 13.0,
        tieY + 15.2 + bounce
      );
      ctx.bezierCurveTo(
        side * 14.6,
        tieY + 9.0,
        side * 13.4,
        tieY + 3.0,
        tieX - side * 1.4,
        tieY + 2.2
      );
      ctx.closePath();
      fillOutlined(ctx, preset.hairColor);

      // Ponytail sheen curve
      ctx.strokeStyle = HAIR_HIGHLIGHT;
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      ctx.moveTo(side * 13.4, tieY - 1.4);
      ctx.quadraticCurveTo(side * 17.2, tieY + 3.0, side * 16.0, tieY + 10.2 + bounce * 0.6);
      ctx.stroke();

      // Elastic tie band
      ctx.save();
      ctx.translate(tieX + side * 0.7, tieY);
      ctx.rotate(side * 0.45);
      ctx.strokeStyle = HAIR_OUTLINE;
      ctx.lineWidth = 0.9;
      roundRectPath(ctx, -1.7, -3.1, 3.4, 6.2, 1.4);
      fillOutlined(ctx, preset.accentColor);
      ctx.restore();
      break;
    }
    case 'curly-top': {
      drawOutlinedPuffs(ctx, CURLY_BACK_PUFFS, -sx * 0.25, 0, preset.hairColor);
      break;
    }
    case 'pigtails': {
      const shift = -sx * 0.22;
      for (let side = -1; side <= 1; side += 2) {
        const ax = side * 10.8 + shift;
        const ay = -19.0;
        ctx.beginPath();
        ctx.moveTo(ax, ay - 2.0);
        ctx.bezierCurveTo(
          ax + side * 5.6,
          ay - 2.0,
          ax + side * 7.2,
          ay + 7.0,
          ax + side * 5.2,
          ay + 15.0 + bounce * side * 0.6
        );
        ctx.quadraticCurveTo(
          ax + side * 2.8,
          ay + 17.4 + bounce * side * 0.6,
          ax + side * 1.4,
          ay + 14.0 + bounce * side * 0.6
        );
        ctx.bezierCurveTo(
          ax + side * 2.8,
          ay + 8.4,
          ax + side * 1.8,
          ay + 3.2,
          ax - side * 0.8,
          ay + 2.2
        );
        ctx.closePath();
        fillOutlined(ctx, preset.hairColor);

        ctx.strokeStyle = HAIR_HIGHLIGHT;
        ctx.lineWidth = 1.2;
        ctx.beginPath();
        ctx.moveTo(ax + side * 2.4, ay - 0.4);
        ctx.quadraticCurveTo(ax + side * 5.2, ay + 5.0, ax + side * 4.0, ay + 11.2);
        ctx.stroke();
      }
      break;
    }
    case 'braids': {
      ctx.beginPath();
      ctx.arc(0, -14.2, 12.7, 0.15 * Math.PI, 0.85 * Math.PI);
      ctx.closePath();
      fillOutlined(ctx, preset.hairColor);
      break;
    }
    case 'top-knot': {
      drawBun(ctx, -sx * 0.22, -29.0, 5.4, 4.6, preset.hairColor, preset.accentColor, 0, 0, 3.6);
      break;
    }
    default:
      break;
  }

  ctx.restore();
}

/**
 * Main crown/bangs hair layer drawn after the head circle and before the face.
 * When facing === 'up', draws full back-of-head hair coverage + back silhouette.
 */
function drawHairFront(
  ctx: CanvasRenderingContext2D,
  style: HairStyle,
  preset: AvatarPreset,
  facing: Direction,
  isMoving: boolean,
  walkPhase: number,
  time: number
): void {
  // Preserve classic default cap verbatim
  if (style === 'classic') {
    ctx.fillStyle = preset.hairColor;
    ctx.beginPath();
    if (facing === 'up') {
      ctx.arc(0, -14.5, 12.3, 0, Math.PI * 2);
    } else {
      ctx.arc(0, -16, 12.3, Math.PI * 0.96, Math.PI * 2.04);
      ctx.quadraticCurveTo(6, -18, 0, -19);
      ctx.quadraticCurveTo(-6, -18, -12, -14);
    }
    ctx.fill();
    return;
  }

  const sx = facing === 'left' ? -2.2 : facing === 'right' ? 2.2 : 0;
  const dir = facing === 'left' ? -1 : 1;
  const bounce = isMoving ? Math.sin(walkPhase) * 1.15 : Math.sin(time * 0.0035) * 0.35;

  ctx.save();
  ctx.strokeStyle = HAIR_OUTLINE;
  ctx.lineWidth = 1.1;
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';

  if (facing === 'up') {
    switch (style) {
      case 'spiky': {
        ctx.beginPath();
        ctx.arc(0, -14.2, 12.4, 0.04 * Math.PI, 0.96 * Math.PI);
        ctx.lineTo(-14.8, -18.2);
        ctx.lineTo(-11.4, -20.8);
        ctx.lineTo(-13.4, -27.4);
        ctx.lineTo(-7.0, -25.4);
        ctx.lineTo(-4.8, -32.4);
        ctx.lineTo(0.2, -26.8);
        ctx.lineTo(4.8, -32.8);
        ctx.lineTo(6.8, -25.8);
        ctx.lineTo(13.2, -27.8);
        ctx.lineTo(11.4, -20.8);
        ctx.lineTo(14.8, -18.0);
        ctx.closePath();
        fillOutlined(ctx, preset.hairColor);

        ctx.strokeStyle = HAIR_HIGHLIGHT;
        ctx.lineWidth = 1.3;
        ctx.beginPath();
        ctx.moveTo(-6.8, -23.0);
        ctx.lineTo(-4.4, -28.6);
        ctx.moveTo(1.2, -23.6);
        ctx.lineTo(4.0, -29.0);
        ctx.stroke();
        break;
      }
      case 'afro': {
        drawOutlinedPuffs(ctx, AFRO_UP_PUFFS, 0, 0, preset.hairColor);
        ctx.strokeStyle = HAIR_HIGHLIGHT;
        ctx.lineWidth = 1.35;
        ctx.beginPath();
        ctx.arc(-6, -24, 4.2, Math.PI * 1.1, Math.PI * 1.7);
        ctx.stroke();
        ctx.beginPath();
        ctx.arc(5.5, -24.5, 3.4, Math.PI * 1.2, Math.PI * 1.75);
        ctx.stroke();
        ctx.strokeStyle = HAIR_SHADOW;
        ctx.lineWidth = 1.0;
        ctx.beginPath();
        ctx.arc(5, -13, 3.2, 0.2, Math.PI * 0.9);
        ctx.stroke();
        ctx.beginPath();
        ctx.arc(-5.5, -11, 2.8, 0.3, Math.PI * 0.95);
        ctx.stroke();
        break;
      }
      case 'bob': {
        ctx.beginPath();
        ctx.arc(0, -15.5, 13.0, Math.PI, Math.PI * 2);
        ctx.quadraticCurveTo(14.8, -7.0, 12.0, -1.6);
        ctx.quadraticCurveTo(0, 0.2, -12.0, -1.6);
        ctx.quadraticCurveTo(-14.8, -7.0, -13.0, -15.5);
        ctx.closePath();
        fillOutlined(ctx, preset.hairColor);

        // Glossy halo sheen band
        ctx.strokeStyle = HAIR_HIGHLIGHT;
        ctx.lineWidth = 2.0;
        ctx.beginPath();
        ctx.moveTo(-8.5, -19.5);
        ctx.quadraticCurveTo(0, -22.2, 8.5, -19.5);
        ctx.stroke();
        break;
      }
      case 'mohawk': {
        // Subtle shaved scalp back
        ctx.fillStyle = 'rgba(15, 23, 42, 0.22)';
        ctx.beginPath();
        ctx.arc(0, -14.2, 12.2, 0, Math.PI * 2);
        ctx.fill();

        // Central mohawk strip running down the back
        ctx.beginPath();
        ctx.moveTo(-3.4, -4.0);
        ctx.lineTo(-4.0, -23.0);
        ctx.lineTo(-6.2, -26.8);
        ctx.lineTo(-2.6, -27.2);
        ctx.lineTo(0, -33.5);
        ctx.lineTo(2.6, -27.2);
        ctx.lineTo(6.2, -26.8);
        ctx.lineTo(4.0, -23.0);
        ctx.lineTo(3.4, -4.0);
        ctx.quadraticCurveTo(0, -2.8, -3.4, -4.0);
        ctx.closePath();
        fillOutlined(ctx, preset.hairColor);

        ctx.strokeStyle = HAIR_HIGHLIGHT;
        ctx.lineWidth = 1.4;
        ctx.beginPath();
        ctx.moveTo(0, -30.5);
        ctx.lineTo(0, -8.5);
        ctx.stroke();
        break;
      }
      case 'twin-buns': {
        ctx.beginPath();
        ctx.arc(0, -14.5, 12.6, 0, Math.PI * 2);
        fillOutlined(ctx, preset.hairColor);
        // Center part seam at back
        ctx.strokeStyle = HAIR_SHADOW;
        ctx.lineWidth = 1.0;
        ctx.beginPath();
        ctx.moveTo(0, -24.5);
        ctx.lineTo(0, -5.5);
        ctx.stroke();
        drawBun(ctx, -11.8, -24.2, 5.5, 5.2, preset.hairColor, preset.accentColor, -0.7, 2.8, 2.7);
        drawBun(ctx, 11.8, -24.2, 5.5, 5.2, preset.hairColor, preset.accentColor, 0.7, -2.8, 2.7);
        break;
      }
      case 'pompadour': {
        // Unified combed-upward back-of-head silhouette + tall rounded pompadour crest
        ctx.beginPath();
        ctx.moveTo(-7.2, -3.0);
        ctx.quadraticCurveTo(-11.4, -5.2, -12.4, -14.2);
        ctx.bezierCurveTo(-13.2, -23.5, -9.8, -31.8, 0, -31.8);
        ctx.bezierCurveTo(9.8, -31.8, 13.2, -23.5, 12.4, -14.2);
        ctx.quadraticCurveTo(11.4, -5.2, 7.2, -3.0);
        ctx.quadraticCurveTo(0, -1.8, -7.2, -3.0);
        ctx.closePath();
        fillOutlined(ctx, preset.hairColor);

        ctx.strokeStyle = HAIR_HIGHLIGHT;
        ctx.lineWidth = 1.6;
        ctx.beginPath();
        ctx.arc(0, -24.6, 7.8, Math.PI * 1.15, Math.PI * 1.85);
        ctx.stroke();

        // Subtle combed-upward contour lines at nape
        ctx.strokeStyle = HAIR_SHADOW;
        ctx.lineWidth = 0.9;
        ctx.beginPath();
        ctx.moveTo(-4.8, -6.5);
        ctx.quadraticCurveTo(-4.2, -12.0, -3.2, -17.5);
        ctx.moveTo(4.8, -6.5);
        ctx.quadraticCurveTo(4.2, -12.0, 3.2, -17.5);
        ctx.stroke();
        break;
      }
      case 'long-wavy': {
        const sw = bounce * 0.75;
        ctx.beginPath();
        ctx.arc(0, -15.5, 13.0, Math.PI, Math.PI * 2);
        ctx.bezierCurveTo(15.6, -10.0, 13.0, -4.5, 15.6 + sw * 0.4, 1.0);
        ctx.quadraticCurveTo(14.8 + sw, 5.4, 9.2 + sw * 0.7, 6.2);
        ctx.quadraticCurveTo(4.5 + sw * 0.4, 4.8, 0 + sw * 0.3, 6.5);
        ctx.quadraticCurveTo(-4.5 + sw * 0.4, 4.8, -9.2 + sw * 0.7, 6.2);
        ctx.quadraticCurveTo(-14.8 + sw, 5.4, -15.6 + sw * 0.4, 1.0);
        ctx.bezierCurveTo(-13.0, -4.5, -15.6, -10.0, -13.0, -15.5);
        ctx.closePath();
        fillOutlined(ctx, preset.hairColor);

        // Soft horizontal wavy sheen ribbons
        ctx.strokeStyle = HAIR_HIGHLIGHT;
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.moveTo(-9.0, -18.5);
        ctx.quadraticCurveTo(-4.5, -20.8, 0, -18.5);
        ctx.quadraticCurveTo(4.5, -16.2, 9.0, -18.5);
        ctx.stroke();
        ctx.strokeStyle = HAIR_SHADOW;
        ctx.lineWidth = 1.1;
        ctx.beginPath();
        ctx.moveTo(-10.5, -6.5);
        ctx.quadraticCurveTo(-4.5, -4.0, 0, -6.5);
        ctx.quadraticCurveTo(4.5, -9.0, 10.5, -6.5);
        ctx.stroke();
        break;
      }
      case 'ponytail': {
        ctx.beginPath();
        ctx.arc(0, -14.5, 12.5, 0, Math.PI * 2);
        fillOutlined(ctx, preset.hairColor);
        // High centered ponytail cascading down back
        ctx.beginPath();
        ctx.moveTo(-3.2, -21.5);
        ctx.bezierCurveTo(-8.5, -18.0, -7.8, -7.0, -3.5 + bounce * 0.4, -1.5);
        ctx.quadraticCurveTo(0 + bounce * 0.6, 1.5, 3.5 + bounce * 0.4, -1.5);
        ctx.bezierCurveTo(7.8, -7.0, 8.5, -18.0, 3.2, -21.5);
        ctx.closePath();
        fillOutlined(ctx, preset.hairColor);

        ctx.strokeStyle = HAIR_HIGHLIGHT;
        ctx.lineWidth = 1.4;
        ctx.beginPath();
        ctx.moveTo(-1.8, -17.5);
        ctx.quadraticCurveTo(-3.6, -10.5, -1.2 + bounce * 0.3, -4.0);
        ctx.stroke();

        // Elastic tie
        ctx.strokeStyle = HAIR_OUTLINE;
        ctx.lineWidth = 0.9;
        roundRectPath(ctx, -3.8, -23.0, 7.6, 3.0, 1.3);
        fillOutlined(ctx, preset.accentColor);
        break;
      }
      case 'curly-top': {
        drawOutlinedPuffs(ctx, CURLY_UP_PUFFS, 0, 0, preset.hairColor);
        ctx.strokeStyle = HAIR_HIGHLIGHT;
        ctx.lineWidth = 1.1;
        ctx.beginPath();
        ctx.arc(-5, -24.5, 2.2, Math.PI * 0.9, Math.PI * 1.9);
        ctx.stroke();
        ctx.beginPath();
        ctx.arc(4.5, -22.5, 2.0, Math.PI * 1.0, Math.PI * 1.95);
        ctx.stroke();
        ctx.strokeStyle = HAIR_SHADOW;
        ctx.lineWidth = 1.0;
        ctx.beginPath();
        ctx.arc(-5.5, -13.5, 2.3, 0.2, Math.PI * 1.1);
        ctx.stroke();
        ctx.beginPath();
        ctx.arc(5.5, -12.0, 2.3, 0.1, Math.PI * 1.0);
        ctx.stroke();
        break;
      }
      case 'pigtails': {
        ctx.beginPath();
        ctx.arc(0, -14.5, 12.6, 0, Math.PI * 2);
        fillOutlined(ctx, preset.hairColor);
        ctx.strokeStyle = HAIR_SHADOW;
        ctx.lineWidth = 1.0;
        ctx.beginPath();
        ctx.moveTo(0, -25.0);
        ctx.lineTo(0, -5.0);
        ctx.stroke();
        for (let side = -1; side <= 1; side += 2) {
          const ax = side * 10.8;
          const ay = -19.0;
          ctx.strokeStyle = HAIR_OUTLINE;
          ctx.lineWidth = 1.1;
          ctx.beginPath();
          ctx.moveTo(ax, ay - 2.0);
          ctx.bezierCurveTo(
            ax + side * 5.6,
            ay - 2.0,
            ax + side * 7.2,
            ay + 7.0,
            ax + side * 5.2,
            ay + 15.0 + bounce * side * 0.6
          );
          ctx.quadraticCurveTo(
            ax + side * 2.8,
            ay + 17.4 + bounce * side * 0.6,
            ax + side * 1.4,
            ay + 14.0 + bounce * side * 0.6
          );
          ctx.bezierCurveTo(
            ax + side * 2.8,
            ay + 8.4,
            ax + side * 1.8,
            ay + 3.2,
            ax - side * 0.8,
            ay + 2.2
          );
          ctx.closePath();
          fillOutlined(ctx, preset.hairColor);
          drawPigtailBow(ctx, ax, ay, side * 0.35, preset.accentColor);
        }
        break;
      }
      case 'side-sweep': {
        ctx.beginPath();
        ctx.arc(0, -14.8, 12.8, Math.PI * 0.88, Math.PI * 2.12);
        ctx.lineTo(13.8, -8.2);
        ctx.lineTo(10.0, -6.5);
        ctx.lineTo(10.6, -2.8);
        ctx.lineTo(4.2, -4.2);
        ctx.lineTo(1.2, -1.8);
        ctx.lineTo(-3.2, -4.4);
        ctx.lineTo(-9.6, -2.8);
        ctx.lineTo(-9.2, -6.5);
        ctx.lineTo(-13.8, -8.5);
        ctx.closePath();
        fillOutlined(ctx, preset.hairColor);
        // Subtle teal streak along right sweep
        ctx.strokeStyle = '#2dd4bf';
        ctx.lineWidth = 2.0;
        ctx.beginPath();
        ctx.moveTo(3.5, -24.5);
        ctx.quadraticCurveTo(9.5, -18.5, 9.2, -8.5);
        ctx.stroke();
        break;
      }
      case 'bowl-cut': {
        // Subtle shadow cast by thick bowl trim onto lower nape
        ctx.fillStyle = 'rgba(15, 23, 42, 0.14)';
        ctx.beginPath();
        ctx.ellipse(0, -7.2, 11.4, 2.2, 0, 0, Math.PI * 2);
        ctx.fill();

        ctx.beginPath();
        ctx.arc(0, -14.6, 13.2, Math.PI, Math.PI * 2);
        ctx.lineTo(13.2, -7.8);
        ctx.quadraticCurveTo(0, -6.8, -13.2, -7.8);
        ctx.closePath();
        fillOutlined(ctx, preset.hairColor);
        // Vertical comb sheen bands
        ctx.strokeStyle = HAIR_HIGHLIGHT;
        ctx.lineWidth = 2.1;
        ctx.beginPath();
        ctx.moveTo(-6.0, -21.2);
        ctx.lineTo(-6.6, -15.2);
        ctx.moveTo(0, -22.2);
        ctx.lineTo(0, -15.8);
        ctx.moveTo(6.0, -21.2);
        ctx.lineTo(6.6, -15.2);
        ctx.stroke();
        break;
      }
      case 'braids': {
        ctx.beginPath();
        ctx.arc(0, -14.5, 12.6, 0, Math.PI * 2);
        fillOutlined(ctx, preset.hairColor);
        ctx.strokeStyle = HAIR_SHADOW;
        ctx.lineWidth = 1.0;
        ctx.beginPath();
        ctx.moveTo(0, -25.5);
        ctx.lineTo(0, -5.0);
        ctx.stroke();
        drawBraidStrand(ctx, -9.2, -10.5, -0.8 + bounce * 0.35, preset.hairColor, preset.accentColor);
        drawBraidStrand(ctx, 9.2, -10.5, 0.8 + bounce * 0.35, preset.hairColor, preset.accentColor);
        break;
      }
      case 'bedhead': {
        ctx.beginPath();
        ctx.arc(0, -14.2, 12.6, 0.16 * Math.PI, 0.84 * Math.PI);
        ctx.lineTo(-14.6, -9.8);
        ctx.lineTo(-12.2, -13.6);
        ctx.lineTo(-15.6, -18.5);
        ctx.lineTo(-11.4, -20.8);
        ctx.quadraticCurveTo(-13.8, -26.5, -9.8, -28.6);
        ctx.lineTo(-5.0, -25.4);
        // Signature curved sleepy ahoge cowlick
        ctx.quadraticCurveTo(-0.5, -33.0, 5.8, -31.8);
        ctx.quadraticCurveTo(2.6, -28.0, 5.4, -25.8);
        ctx.quadraticCurveTo(11.6, -29.2, 12.4, -25.8);
        ctx.lineTo(10.8, -21.0);
        ctx.lineTo(15.6, -17.5);
        ctx.lineTo(12.2, -13.8);
        ctx.lineTo(14.0, -9.2);
        ctx.closePath();
        fillOutlined(ctx, preset.hairColor);
        ctx.strokeStyle = HAIR_HIGHLIGHT;
        ctx.lineWidth = 1.25;
        ctx.beginPath();
        ctx.arc(-2, -21, 6.2, Math.PI * 1.15, Math.PI * 1.75);
        ctx.stroke();
        break;
      }
      case 'buzz-cut': {
        // Subtle fade shadow below tapered nape
        ctx.fillStyle = 'rgba(15, 23, 42, 0.12)';
        ctx.beginPath();
        ctx.ellipse(0, -5.2, 8.6, 1.8, 0, 0, Math.PI * 2);
        ctx.fill();

        ctx.beginPath();
        ctx.arc(0, -14.0, 12.25, Math.PI * 0.84, Math.PI * 2.16);
        ctx.quadraticCurveTo(9.8, -5.6, 6.4, -5.2);
        ctx.lineTo(-6.4, -5.2);
        ctx.quadraticCurveTo(-9.8, -5.6, -10.7, -8.1);
        ctx.closePath();
        fillOutlined(ctx, preset.hairColor);
        ctx.strokeStyle = HAIR_HIGHLIGHT;
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.arc(0, -14.5, 9.2, Math.PI * 1.22, Math.PI * 1.78);
        ctx.stroke();

        ctx.fillStyle = HAIR_HIGHLIGHT;
        ctx.beginPath();
        ctx.arc(-5.2, -17.5, 0.5, 0, Math.PI * 2);
        ctx.arc(0, -19.2, 0.5, 0, Math.PI * 2);
        ctx.arc(5.2, -17.5, 0.5, 0, Math.PI * 2);
        ctx.fill();
        break;
      }
      case 'top-knot': {
        ctx.beginPath();
        ctx.arc(0, -14.5, 12.5, 0, Math.PI * 2);
        fillOutlined(ctx, preset.hairColor);
        // Upward pulled-back sheen lines
        ctx.strokeStyle = HAIR_HIGHLIGHT;
        ctx.lineWidth = 0.95;
        ctx.beginPath();
        ctx.moveTo(-6.2, -14.0);
        ctx.quadraticCurveTo(-4.5, -20.5, -1.8, -24.5);
        ctx.moveTo(6.2, -14.0);
        ctx.quadraticCurveTo(4.5, -20.5, 1.8, -24.5);
        ctx.stroke();
        drawBun(ctx, 0, -29.0, 5.4, 4.6, preset.hairColor, preset.accentColor, 0, 0, 3.6);
        break;
      }
    }
    ctx.restore();
    return;
  }

  // Front & side views (facing === 'down' | 'left' | 'right')
  switch (style) {
    case 'spiky': {
      ctx.beginPath();
      // Left sideburn up around jagged crown spikes
      ctx.moveTo(-12.3, -12.5);
      ctx.lineTo(-14.6, -18.5);
      ctx.lineTo(-11.4, -20.6);
      ctx.lineTo(-13.4, -27.4);
      ctx.lineTo(-7.0, -25.4);
      ctx.lineTo(-5.4 + dir * 1.6, -32.6);
      ctx.lineTo(0.2, -27.0);
      ctx.lineTo(4.6 + dir * 1.8, -33.0);
      ctx.lineTo(6.8, -26.0);
      ctx.lineTo(13.2, -28.2);
      ctx.lineTo(11.4, -20.8);
      ctx.lineTo(14.8, -18.2);
      ctx.lineTo(12.3, -12.5);
      // Spiky forehead bangs (stays cleanly above eyes at y = -12.5)
      ctx.lineTo(9.8, -16.8);
      ctx.lineTo(6.8 + sx * 0.45, -15.4);
      ctx.lineTo(3.4 + sx * 0.5, -18.6);
      ctx.lineTo(0.2 + sx * 0.55, -15.4);
      ctx.lineTo(-3.4 + sx * 0.5, -18.8);
      ctx.lineTo(-6.8 + sx * 0.45, -15.5);
      ctx.lineTo(-9.8, -17.0);
      ctx.closePath();
      fillOutlined(ctx, preset.hairColor);

      // Glossy highlight streaks on spikes
      ctx.strokeStyle = HAIR_HIGHLIGHT;
      ctx.lineWidth = 1.3;
      ctx.beginPath();
      ctx.moveTo(-7.2, -23.0);
      ctx.lineTo(-4.8 + dir * 1.2, -28.8);
      ctx.moveTo(1.2, -24.0);
      ctx.lineTo(4.0 + dir * 1.4, -29.4);
      ctx.stroke();
      break;
    }
    case 'afro': {
      // Soft scalloped hairline blending seamlessly into the outer afro cloud (stroke bottom edge only)
      const ox = sx * 0.35;
      ctx.strokeStyle = HAIR_OUTLINE;
      ctx.lineWidth = 1.8;
      for (let i = 0; i < AFRO_FRONT_FRINGE.length; i++) {
        const p = AFRO_FRONT_FRINGE[i]!;
        ctx.beginPath();
        ctx.arc(ox + p[0], p[1], p[2], 0.1 * Math.PI, 0.9 * Math.PI);
        ctx.stroke();
      }
      ctx.fillStyle = preset.hairColor;
      for (let i = 0; i < AFRO_FRONT_FRINGE.length; i++) {
        const p = AFRO_FRONT_FRINGE[i]!;
        ctx.beginPath();
        ctx.arc(ox + p[0], p[1], p[2], 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.strokeStyle = HAIR_HIGHLIGHT;
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.arc(-4.6 + ox, -22.2, 2.2, Math.PI * 1.1, Math.PI * 1.75);
      ctx.stroke();
      break;
    }
    case 'bob': {
      const leftBack = facing === 'right' ? 1 : 0;
      const rightBack = facing === 'left' ? 1 : 0;
      const leftFront = facing === 'left' ? 1 : 0;
      const rightFront = facing === 'right' ? 1 : 0;
      ctx.beginPath();
      // Left curved cheek lock
      ctx.moveTo(-10.2 - leftBack * 0.8 + leftFront * 0.6, -3.4);
      ctx.quadraticCurveTo(-14.6, -8.0, -13.2, -16.5);
      // Smooth upper dome
      ctx.arc(0, -15.8, 13.2, Math.PI * 1.02, Math.PI * 1.98);
      // Right curved cheek lock
      ctx.quadraticCurveTo(14.6, -8.0, 10.2 + rightBack * 0.8 - rightFront * 0.6, -3.4);
      // Inner cheek curve right (stays wide of facing-side rosy cheek!)
      ctx.quadraticCurveTo(11.4 - rightBack * 2.4 + rightFront * 1.4, -8.8, 9.8 - rightBack * 1.6 + rightFront * 1.2, -16.6);
      // Crisp blunt straight bangs across forehead with two delicate sheen notches
      ctx.lineTo(3.8 + sx * 0.4, -16.6);
      ctx.lineTo(3.1 + sx * 0.4, -17.8);
      ctx.lineTo(2.4 + sx * 0.4, -16.6);
      ctx.lineTo(-2.6 + sx * 0.4, -16.6);
      ctx.lineTo(-3.3 + sx * 0.4, -17.8);
      ctx.lineTo(-4.0 + sx * 0.4, -16.6);
      ctx.lineTo(-9.8 + leftBack * 1.6 - leftFront * 1.2, -16.6);
      // Inner cheek curve left
      ctx.quadraticCurveTo(-11.4 + leftBack * 2.4 - leftFront * 1.4, -8.8, -10.2 - leftBack * 0.8 + leftFront * 0.6, -3.4);
      ctx.closePath();
      fillOutlined(ctx, preset.hairColor);

      // Glossy segmented bob sheen arc
      ctx.strokeStyle = HAIR_HIGHLIGHT;
      ctx.lineWidth = 1.9;
      ctx.beginPath();
      ctx.moveTo(-7.8, -21.0);
      ctx.quadraticCurveTo(-2.0, -23.0, 2.2, -22.2);
      ctx.moveTo(5.0, -21.6);
      ctx.quadraticCurveTo(7.4, -20.8, 8.8, -19.6);
      ctx.stroke();
      break;
    }
    case 'mohawk': {
      // Subtle shaved/stippled scalp sides
      ctx.fillStyle = 'rgba(15, 23, 42, 0.20)';
      ctx.beginPath();
      ctx.arc(0, -14.2, 12.15, Math.PI * 0.98, Math.PI * 2.02);
      ctx.quadraticCurveTo(5, -18.8, 0, -19.4);
      ctx.quadraticCurveTo(-5, -18.8, -12.1, -14.8);
      ctx.closePath();
      ctx.fill();

      if (facing === 'down') {
        // Bold centered multi-tuft spiky crest
        ctx.beginPath();
        ctx.moveTo(-4.2, -18.8);
        ctx.lineTo(-5.8, -26.2);
        ctx.lineTo(-2.8, -26.6);
        ctx.lineTo(-3.6, -31.8);
        ctx.lineTo(-0.5, -28.6);
        ctx.lineTo(0.2, -33.6);
        ctx.lineTo(1.8, -28.6);
        ctx.lineTo(4.2, -31.5);
        ctx.lineTo(3.2, -26.4);
        ctx.lineTo(5.8, -25.8);
        ctx.lineTo(4.2, -18.8);
        ctx.quadraticCurveTo(0, -17.6, -4.2, -18.8);
        ctx.closePath();
        fillOutlined(ctx, preset.hairColor);

        ctx.strokeStyle = HAIR_HIGHLIGHT;
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.moveTo(0, -30.5);
        ctx.lineTo(0, -20.5);
        ctx.stroke();
      } else {
        // Dramatic side-profile spiky mohawk fin!
        ctx.beginPath();
        ctx.moveTo(dir * 8.6, -19.2);
        ctx.lineTo(dir * 12.2, -26.8);
        ctx.lineTo(dir * 6.4, -26.2);
        ctx.lineTo(dir * 6.0, -32.8);
        ctx.lineTo(dir * 0.8, -28.2);
        ctx.lineTo(-dir * 2.6, -33.5);
        ctx.lineTo(-dir * 5.6, -27.8);
        ctx.lineTo(-dir * 11.4, -31.0);
        ctx.lineTo(-dir * 10.6, -24.2);
        ctx.lineTo(-dir * 15.6, -22.2);
        ctx.lineTo(-dir * 12.4, -15.8);
        ctx.lineTo(-dir * 14.2, -11.4);
        ctx.lineTo(-dir * 10.6, -9.8);
        ctx.quadraticCurveTo(-dir * 7.6, -22.5, dir * 8.6, -19.2);
        ctx.closePath();
        fillOutlined(ctx, preset.hairColor);

        ctx.strokeStyle = HAIR_HIGHLIGHT;
        ctx.lineWidth = 1.4;
        ctx.beginPath();
        ctx.moveTo(dir * 6.8, -23.0);
        ctx.quadraticCurveTo(-dir * 1.5, -28.6, -dir * 9.5, -21.5);
        ctx.stroke();
      }
      break;
    }
    case 'twin-buns': {
      const partX = sx * 0.45;
      ctx.beginPath();
      ctx.arc(0, -15.4, 12.6, Math.PI * 0.96, Math.PI * 2.04);
      ctx.lineTo(12.2, -12.6);
      ctx.quadraticCurveTo(9.2, -16.8, partX + 0.5, -20.2);
      ctx.quadraticCurveTo(-9.2, -16.8, -12.2, -12.6);
      ctx.closePath();
      fillOutlined(ctx, preset.hairColor);

      ctx.strokeStyle = HAIR_HIGHLIGHT;
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      ctx.arc(-2.5, -18.5, 6.8, Math.PI * 1.18, Math.PI * 1.78);
      ctx.stroke();
      break;
    }
    case 'pompadour': {
      // Tapered sides & sleek sideburns
      ctx.beginPath();
      ctx.moveTo(-12.2, -11.0);
      ctx.quadraticCurveTo(-13.0, -17.5, -10.8, -22.8);
      ctx.lineTo(10.8, -22.8);
      ctx.quadraticCurveTo(13.0, -17.5, 12.2, -11.0);
      ctx.lineTo(10.4, -14.2);
      ctx.quadraticCurveTo(9.6, -18.2, 0, -19.2);
      ctx.quadraticCurveTo(-9.6, -18.2, -10.4, -14.2);
      ctx.closePath();
      fillOutlined(ctx, preset.hairColor);

      if (facing === 'down') {
        // Sculpted tall forward-sweeping retro wave
        ctx.beginPath();
        ctx.moveTo(-11.0, -21.0);
        ctx.bezierCurveTo(-13.8, -28.2, -6.5, -33.2, 3.2, -31.8);
        ctx.bezierCurveTo(11.5, -30.5, 14.0, -24.2, 10.6, -19.8);
        ctx.quadraticCurveTo(5.8, -17.5, -1.8, -19.2);
        ctx.quadraticCurveTo(-7.8, -19.2, -11.0, -21.0);
        ctx.closePath();
        fillOutlined(ctx, preset.hairColor);

        // Soft shadow under front curl overhang
        ctx.strokeStyle = HAIR_SHADOW;
        ctx.lineWidth = 1.6;
        ctx.beginPath();
        ctx.moveTo(-8.2, -20.2);
        ctx.quadraticCurveTo(1.2, -19.0, 9.2, -20.8);
        ctx.stroke();

        // Glossy curved highlight ribbon
        ctx.strokeStyle = HAIR_HIGHLIGHT;
        ctx.lineWidth = 2.0;
        ctx.beginPath();
        ctx.moveTo(-7.5, -26.2);
        ctx.quadraticCurveTo(0.2, -29.8, 7.6, -26.2);
        ctx.stroke();
      } else {
        // Iconic side-profile pompadour jutting slightly over brow
        ctx.beginPath();
        ctx.moveTo(-dir * 12.2, -17.5);
        ctx.bezierCurveTo(-dir * 13.8, -26.5, -dir * 4.0, -32.2, dir * 5.8, -31.6);
        ctx.bezierCurveTo(dir * 14.5, -31.0, dir * 16.5, -24.2, dir * 11.4, -20.4);
        ctx.quadraticCurveTo(dir * 5.2, -18.6, -dir * 3.5, -19.5);
        ctx.quadraticCurveTo(-dir * 9.5, -19.5, -dir * 12.2, -17.5);
        ctx.closePath();
        fillOutlined(ctx, preset.hairColor);

        ctx.strokeStyle = HAIR_HIGHLIGHT;
        ctx.lineWidth = 2.0;
        ctx.beginPath();
        ctx.moveTo(-dir * 6.5, -26.2);
        ctx.quadraticCurveTo(dir * 2.5, -29.8, dir * 10.6, -26.0);
        ctx.stroke();
      }
      break;
    }
    case 'long-wavy': {
      const partX = sx * 0.45;
      const sw = bounce * 0.55;
      const leftTuck = facing === 'left' ? -1.4 : 0;
      const rightTuck = facing === 'right' ? 1.4 : 0;

      // Single seamless path: crown + center-parted bangs + twin flowing wavy side locks!
      ctx.beginPath();
      ctx.arc(0, -15.6, 12.9, Math.PI * 1.02, Math.PI * 1.98);
      // Right wavy front lock outer edge
      ctx.bezierCurveTo(15.2, -10.0, 11.8 + rightTuck, -4.5, 14.2 + sw + rightTuck * 0.5, 2.0);
      ctx.quadraticCurveTo(12.6 + sw + rightTuck * 0.5, 5.2, 10.6 + sw * 0.7 + rightTuck * 0.7, 3.6);
      // Right wavy front lock inner edge (frames outside cheek/eye cleanly!)
      ctx.bezierCurveTo(10.0 + rightTuck, -2.5, 11.4 + rightTuck * 0.6, -8.5, 10.2 + rightTuck * 0.5, -15.6);
      // Center-parted bangs across forehead
      ctx.quadraticCurveTo(6.8, -17.6, partX + 0.4, -20.6);
      ctx.quadraticCurveTo(-6.8, -17.6, -10.2 + leftTuck * 0.5, -15.6);
      // Left wavy front lock inner edge
      ctx.bezierCurveTo(-11.4 + leftTuck * 0.6, -8.5, -10.0 + leftTuck, -2.5, -10.6 + sw * 0.7 + leftTuck * 0.7, 3.6);
      ctx.quadraticCurveTo(-12.6 + sw + leftTuck * 0.5, 5.2, -14.2 + sw + leftTuck * 0.5, 2.0);
      // Left wavy front lock outer edge
      ctx.bezierCurveTo(-11.8 + leftTuck, -4.5, -15.2, -10.0, -12.9, -15.6);
      ctx.closePath();
      fillOutlined(ctx, preset.hairColor);

      // Crown & wave highlights
      ctx.strokeStyle = HAIR_HIGHLIGHT;
      ctx.lineWidth = 1.45;
      ctx.beginPath();
      ctx.arc(-3.5, -19.2, 6.2, Math.PI * 1.2, Math.PI * 1.65);
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(3.5, -19.2, 6.2, Math.PI * 1.35, Math.PI * 1.8);
      ctx.stroke();
      break;
    }
    case 'ponytail': {
      ctx.beginPath();
      ctx.arc(0, -15.4, 12.6, Math.PI * 0.95, Math.PI * 2.05);
      ctx.lineTo(12.0, -13.0);
      ctx.quadraticCurveTo(8.5, -17.5, 3.0 + sx * 0.45, -16.2);
      ctx.quadraticCurveTo(-3.5 + sx * 0.45, -18.5, -9.5, -16.2);
      ctx.lineTo(-12.0, -13.0);
      ctx.closePath();
      fillOutlined(ctx, preset.hairColor);

      ctx.strokeStyle = HAIR_HIGHLIGHT;
      ctx.lineWidth = 1.45;
      ctx.beginPath();
      ctx.arc(0, -18.0, 8.2, Math.PI * 1.18, Math.PI * 1.78);
      ctx.stroke();
      break;
    }
    case 'curly-top': {
      drawOutlinedPuffs(ctx, CURLY_FRONT_PUFFS, sx * 0.32, 0, preset.hairColor);
      // Cute spiral ringlet highlight & shadow C-curves
      ctx.strokeStyle = HAIR_HIGHLIGHT;
      ctx.lineWidth = 1.15;
      ctx.beginPath();
      ctx.arc(-5.2 + sx * 0.32, -25.8, 2.3, Math.PI * 1.0, Math.PI * 1.85);
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(4.8 + sx * 0.32, -25.6, 2.1, Math.PI * 1.05, Math.PI * 1.85);
      ctx.stroke();
      ctx.strokeStyle = HAIR_SHADOW;
      ctx.lineWidth = 0.95;
      ctx.beginPath();
      ctx.arc(0 + sx * 0.32, -24.5, 2.1, 0.1, Math.PI * 0.95);
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(-9.8 + sx * 0.32, -21.2, 2.0, 0.2, Math.PI * 1.0);
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(9.8 + sx * 0.32, -21.2, 2.0, 0.0, Math.PI * 0.85);
      ctx.stroke();
      break;
    }
    case 'pigtails': {
      const partX = sx * 0.4;
      const shift = -sx * 0.22;
      ctx.beginPath();
      ctx.arc(0, -15.4, 12.6, Math.PI * 0.96, Math.PI * 2.04);
      ctx.lineTo(12.2, -13.2);
      ctx.quadraticCurveTo(8.4, -17.2, 3.2 + partX, -16.4);
      ctx.lineTo(partX, -19.2);
      ctx.lineTo(-3.2 + partX, -16.4);
      ctx.quadraticCurveTo(-8.4, -17.2, -12.2, -13.2);
      ctx.closePath();
      fillOutlined(ctx, preset.hairColor);

      ctx.strokeStyle = HAIR_HIGHLIGHT;
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      ctx.arc(0, -18.2, 8.0, Math.PI * 1.18, Math.PI * 1.82);
      ctx.stroke();

      drawPigtailBow(ctx, -10.8 + shift, -19.0, -0.38, preset.accentColor);
      drawPigtailBow(ctx, 10.8 + shift, -19.0, 0.38, preset.accentColor);
      break;
    }
    case 'side-sweep': {
      // Sweep direction: sweeps left-to-right on down/right, right-to-left on left
      const sd = facing === 'left' ? -1 : 1;
      const sidePad = facing === 'down' ? 0 : 1.0;
      ctx.beginPath();
      // Back-side feathered spikes
      ctx.moveTo(-sd * 12.2, -12.2);
      ctx.lineTo(-sd * 14.6, -15.8);
      ctx.lineTo(-sd * 12.6, -19.0);
      ctx.lineTo(-sd * 14.0, -23.0);
      // Lush crown over top
      ctx.quadraticCurveTo(-sd * 7.5, -29.2, sd * 2.5, -28.6);
      ctx.quadraticCurveTo(sd * 12.8, -27.5, sd * (13.8 + sidePad * 0.5), -17.5);
      // Long sleek asymmetric cheek-framing sweep tip (outside eye zone!)
      ctx.quadraticCurveTo(sd * (14.4 + sidePad * 0.6), -11.2, sd * (12.2 + sidePad * 0.6), -6.8);
      ctx.quadraticCurveTo(sd * (10.6 + sidePad * 0.7), -10.8, sd * (10.2 + sidePad * 0.7), -15.4);
      // Diagonal sweep edge across forehead staying cleanly above eyes (y <= -15.4)
      ctx.quadraticCurveTo(sd * 2.2, -16.0, -sd * 6.8, -19.6);
      ctx.lineTo(-sd * 8.6, -17.2);
      ctx.quadraticCurveTo(-sd * 10.6, -16.8, -sd * 12.2, -12.2);
      ctx.closePath();
      fillOutlined(ctx, preset.hairColor);

      // Signature vivid teal highlight streak curving along the sweep!
      ctx.strokeStyle = '#2dd4bf';
      ctx.lineWidth = 2.3;
      ctx.beginPath();
      ctx.moveTo(-sd * 4.5, -22.2);
      ctx.quadraticCurveTo(sd * 5.2, -20.2, sd * (11.5 + sidePad * 0.5), -11.5);
      ctx.stroke();

      ctx.strokeStyle = 'rgba(204, 251, 241, 0.55)';
      ctx.lineWidth = 0.9;
      ctx.beginPath();
      ctx.moveTo(-sd * 3.0, -22.6);
      ctx.quadraticCurveTo(sd * 4.8, -20.8, sd * (10.0 + sidePad * 0.5), -14.2);
      ctx.stroke();
      break;
    }
    case 'bowl-cut': {
      ctx.beginPath();
      ctx.arc(0, -15.0, 13.2, Math.PI, Math.PI * 2);
      // Crisp notched right temple
      ctx.lineTo(13.2, -13.2);
      ctx.lineTo(10.8, -13.2);
      ctx.lineTo(10.2, -16.5);
      // Flat straight horizontal bangs across forehead
      ctx.lineTo(-10.2, -16.5);
      // Crisp notched left temple
      ctx.lineTo(-10.8, -13.2);
      ctx.lineTo(-13.2, -13.2);
      ctx.closePath();
      fillOutlined(ctx, preset.hairColor);

      // Classic stylized vertical comb highlight bands
      ctx.strokeStyle = HAIR_HIGHLIGHT;
      ctx.lineWidth = 2.0;
      ctx.beginPath();
      ctx.moveTo(-6.2, -22.0);
      ctx.lineTo(-6.8, -17.8);
      ctx.moveTo(-1.8, -23.0);
      ctx.lineTo(-2.0, -17.8);
      ctx.moveTo(3.2, -22.8);
      ctx.lineTo(3.5, -17.8);
      ctx.moveTo(7.4, -21.4);
      ctx.lineTo(7.8, -18.0);
      ctx.stroke();
      break;
    }
    case 'braids': {
      const partX = sx * 0.45;
      const leftX = facing === 'left' ? -12.4 : -11.6;
      const rightX = facing === 'right' ? 12.4 : 11.6;
      // Center-parted top crown & soft arched bangs
      ctx.beginPath();
      ctx.arc(0, -15.4, 12.6, Math.PI * 0.96, Math.PI * 2.04);
      ctx.lineTo(12.2, -12.6);
      ctx.quadraticCurveTo(8.8, -16.8, partX + 0.5, -20.6);
      ctx.quadraticCurveTo(-8.8, -16.8, -12.2, -12.6);
      ctx.closePath();
      fillOutlined(ctx, preset.hairColor);

      ctx.strokeStyle = HAIR_HIGHLIGHT;
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      ctx.arc(0, -18.4, 7.8, Math.PI * 1.18, Math.PI * 1.82);
      ctx.stroke();

      drawBraidStrand(ctx, leftX, -12.4, -0.4 + bounce * 0.35, preset.hairColor, preset.accentColor);
      drawBraidStrand(ctx, rightX, -12.4, 0.4 + bounce * 0.35, preset.hairColor, preset.accentColor);
      break;
    }
    case 'bedhead': {
      ctx.beginPath();
      ctx.moveTo(-12.2, -11.8);
      // Messy left side tufts
      ctx.lineTo(-15.4, -14.8);
      ctx.lineTo(-12.6, -18.2);
      ctx.lineTo(-15.0, -22.6);
      ctx.lineTo(-10.2, -23.4);
      ctx.lineTo(-10.8, -29.2);
      ctx.lineTo(-4.8, -26.4);
      // Curved signature bedhead cowlick (ahoge)
      ctx.quadraticCurveTo(-0.5, -33.2, 5.2, -32.2);
      ctx.quadraticCurveTo(2.4, -28.6, 5.4, -26.4);
      ctx.lineTo(11.8, -28.8);
      ctx.lineTo(10.8, -22.6);
      ctx.lineTo(15.6, -19.2);
      ctx.lineTo(12.6, -16.2);
      ctx.lineTo(14.6, -12.0);
      ctx.lineTo(11.8, -12.8);
      // Choppy uneven sleepy bangs (above y = -15.4)
      ctx.lineTo(9.4, -16.8);
      ctx.lineTo(6.4 + sx * 0.45, -15.4);
      ctx.lineTo(3.8 + sx * 0.45, -18.4);
      ctx.lineTo(0.8 + sx * 0.5, -15.6);
      ctx.lineTo(-2.2 + sx * 0.5, -18.2);
      ctx.lineTo(-5.8 + sx * 0.45, -15.5);
      ctx.lineTo(-8.8, -17.6);
      ctx.closePath();
      fillOutlined(ctx, preset.hairColor);

      ctx.strokeStyle = HAIR_HIGHLIGHT;
      ctx.lineWidth = 1.3;
      ctx.beginPath();
      ctx.arc(-1.5, -20.5, 6.2, Math.PI * 1.15, Math.PI * 1.75);
      ctx.stroke();
      break;
    }
    case 'buzz-cut': {
      const mShift = sx * 0.45;
      ctx.beginPath();
      ctx.arc(0, -14.0, 12.25, Math.PI * 0.96, Math.PI * 2.04);
      // Crisp short sideburn right & M-curved forehead hairline
      ctx.lineTo(11.4, -12.6);
      ctx.lineTo(10.0, -16.6);
      ctx.quadraticCurveTo(6.2 + mShift, -20.6, mShift, -19.0);
      ctx.quadraticCurveTo(-6.2 + mShift, -20.6, -10.0, -16.6);
      ctx.lineTo(-11.4, -12.6);
      ctx.closePath();
      fillOutlined(ctx, preset.hairColor);

      // Soft top sheen & faint stippled buzz texture dots
      ctx.strokeStyle = HAIR_HIGHLIGHT;
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.arc(0, -14.5, 9.4, Math.PI * 1.24, Math.PI * 1.76);
      ctx.stroke();

      ctx.fillStyle = HAIR_HIGHLIGHT;
      ctx.beginPath();
      ctx.arc(-5.5, -22.2, 0.55, 0, Math.PI * 2);
      ctx.arc(-1.8, -23.4, 0.55, 0, Math.PI * 2);
      ctx.arc(2.4, -23.2, 0.55, 0, Math.PI * 2);
      ctx.arc(6.0, -21.8, 0.55, 0, Math.PI * 2);
      ctx.fill();
      break;
    }
    case 'top-knot': {
      const pShift = sx * 0.45;
      ctx.beginPath();
      ctx.arc(0, -14.4, 12.4, Math.PI * 0.97, Math.PI * 2.03);
      ctx.lineTo(11.8, -13.0);
      ctx.quadraticCurveTo(8.5, -18.5, pShift, -19.2);
      ctx.quadraticCurveTo(-8.5, -18.5, -11.8, -13.0);
      ctx.closePath();
      fillOutlined(ctx, preset.hairColor);

      // Pulled-back sleek comb highlights sweeping up toward the top knot
      ctx.strokeStyle = HAIR_HIGHLIGHT;
      ctx.lineWidth = 1.1;
      ctx.beginPath();
      ctx.moveTo(-6.8, -19.8);
      ctx.quadraticCurveTo(-4.8, -23.5, -1.8, -25.4);
      ctx.moveTo(6.8, -19.8);
      ctx.quadraticCurveTo(4.8, -23.5, 1.8, -25.4);
      ctx.stroke();

      // Accent wrap band sits crisply right on top of the pulled-back crown!
      ctx.strokeStyle = HAIR_OUTLINE;
      ctx.lineWidth = 0.9;
      roundRectPath(ctx, -3.7 - sx * 0.22, -26.8, 7.4, 2.6, 1.3);
      fillOutlined(ctx, preset.accentColor);
      break;
    }
  }

  ctx.restore();
}

const HAT_OUTLINE = 'rgba(15, 23, 42, 0.6)';
const PROPELLER_WEDGES = ['#ef4444', '#facc15', '#3b82f6', '#22c55e'] as const;

function fillOutlined(ctx: CanvasRenderingContext2D, fill: string): void {
  ctx.fillStyle = fill;
  ctx.fill();
  ctx.stroke();
}

function starPath(ctx: CanvasRenderingContext2D, x: number, y: number, r: number): void {
  ctx.beginPath();
  for (let i = 0; i < 10; i++) {
    const a = -Math.PI / 2 + (i * Math.PI) / 5;
    const rr = i % 2 === 0 ? r : r * 0.45;
    ctx.lineTo(x + Math.cos(a) * rr, y + Math.sin(a) * rr);
  }
  ctx.closePath();
}

/** Head-slot hats (#117). Head circle is centered at (0, -14), radius 12.2. */
function drawHat(
  ctx: CanvasRenderingContext2D,
  hat: Exclude<HeadAccessory, 'none' | 'sprout-leaf' | 'cat-beanie' | 'headphones'>,
  facing: Direction,
  sx: number,
  time: number
): void {
  const front = facing !== 'up';
  ctx.save();
  ctx.strokeStyle = HAT_OUTLINE;
  ctx.lineWidth = 1;
  ctx.lineJoin = 'round';

  switch (hat) {
    case 'wizard-hat': {
      ctx.beginPath();
      ctx.ellipse(0, -22.5, 17, 4, 0, 0, Math.PI * 2);
      fillOutlined(ctx, '#6d28d9');
      ctx.beginPath();
      ctx.moveTo(-10, -23);
      ctx.quadraticCurveTo(-3, -38, 3, -45);
      ctx.quadraticCurveTo(7, -41, 11, -41);
      ctx.quadraticCurveTo(5, -36, 10, -23);
      ctx.closePath();
      fillOutlined(ctx, '#7c3aed');
      ctx.fillStyle = '#fbbf24';
      ctx.fillRect(-10.5, -26.5, 21, 3.5);
      if (front) {
        starPath(ctx, -3 + sx * 0.5, -33, 2.4);
        ctx.fill();
        starPath(ctx, 3 + sx * 0.5, -29.5, 1.7);
        ctx.fill();
      }
      break;
    }
    case 'cowboy-hat': {
      ctx.beginPath();
      ctx.moveTo(-9, -22);
      ctx.lineTo(-8.5, -32);
      ctx.quadraticCurveTo(-4, -35, 0, -32);
      ctx.quadraticCurveTo(4, -35, 8.5, -32);
      ctx.lineTo(9, -22);
      ctx.closePath();
      fillOutlined(ctx, '#a16207');
      ctx.fillStyle = '#5b3a12';
      ctx.fillRect(-9, -25.5, 18, 2.6);
      ctx.beginPath();
      ctx.moveTo(-20, -27);
      ctx.quadraticCurveTo(-16, -21, 0, -22);
      ctx.quadraticCurveTo(16, -21, 20, -27);
      ctx.quadraticCurveTo(18, -17, 0, -18);
      ctx.quadraticCurveTo(-18, -17, -20, -27);
      ctx.closePath();
      fillOutlined(ctx, '#92400e');
      break;
    }
    case 'tricorne': {
      ctx.beginPath();
      ctx.moveTo(-17, -21);
      ctx.quadraticCurveTo(-15, -34, -6, -31);
      ctx.quadraticCurveTo(0, -38, 6, -31);
      ctx.quadraticCurveTo(15, -34, 17, -21);
      ctx.quadraticCurveTo(0, -16, -17, -21);
      ctx.closePath();
      fillOutlined(ctx, '#1f2937');
      ctx.strokeStyle = '#fbbf24';
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      ctx.moveTo(-16, -21.5);
      ctx.quadraticCurveTo(0, -16.8, 16, -21.5);
      ctx.stroke();
      ctx.fillStyle = '#ef4444';
      ctx.beginPath();
      ctx.ellipse(13, -32, 2.2, 6.5, 0.6, 0, Math.PI * 2);
      ctx.fill();
      if (front) {
        ctx.strokeStyle = '#f8fafc';
        ctx.lineWidth = 1.1;
        ctx.beginPath();
        ctx.moveTo(sx - 3.5, -24);
        ctx.lineTo(sx + 3.5, -20.5);
        ctx.moveTo(sx + 3.5, -24);
        ctx.lineTo(sx - 3.5, -20.5);
        ctx.stroke();
        ctx.fillStyle = '#f8fafc';
        ctx.beginPath();
        ctx.arc(sx, -26, 2.5, 0, Math.PI * 2);
        ctx.fill();
      }
      break;
    }
    case 'viking-helmet': {
      for (let side = -1; side <= 1; side += 2) {
        ctx.beginPath();
        ctx.moveTo(side * 11, -24);
        ctx.quadraticCurveTo(side * 21, -26, side * 19, -38);
        ctx.quadraticCurveTo(side * 16, -30, side * 10, -28.5);
        ctx.closePath();
        fillOutlined(ctx, '#fef3c7');
      }
      ctx.beginPath();
      ctx.arc(0, -22, 12.8, Math.PI, Math.PI * 2);
      ctx.closePath();
      fillOutlined(ctx, '#94a3b8');
      ctx.fillStyle = '#64748b';
      ctx.fillRect(-1.6, -34.5, 3.2, 11);
      roundRectPath(ctx, -13.5, -24.5, 27, 4.5, 1.5);
      fillOutlined(ctx, '#64748b');
      ctx.fillStyle = '#e2e8f0';
      ctx.beginPath();
      for (let x = -10; x <= 10; x += 5) {
        ctx.moveTo(x + 0.9, -22.2);
        ctx.arc(x, -22.2, 0.9, 0, Math.PI * 2);
      }
      ctx.fill();
      break;
    }
    case 'royal-crown': {
      ctx.beginPath();
      ctx.moveTo(-10.5, -23);
      ctx.lineTo(-12, -35);
      ctx.lineTo(-5.5, -29.5);
      ctx.lineTo(0, -37);
      ctx.lineTo(5.5, -29.5);
      ctx.lineTo(12, -35);
      ctx.lineTo(10.5, -23);
      ctx.closePath();
      fillOutlined(ctx, '#facc15');
      ctx.fillStyle = '#ca8a04';
      ctx.fillRect(-10.5, -26.5, 21, 3.5);
      ctx.strokeStyle = '#facc15';
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      ctx.moveTo(0, -37);
      ctx.lineTo(0, -42);
      ctx.moveTo(-2.2, -40);
      ctx.lineTo(2.2, -40);
      ctx.stroke();
      ctx.fillStyle = '#fef9c3';
      ctx.beginPath();
      ctx.arc(-12, -35, 1.3, 0, Math.PI * 2);
      ctx.moveTo(13.3, -35);
      ctx.arc(12, -35, 1.3, 0, Math.PI * 2);
      ctx.fill();
      if (front) {
        ctx.fillStyle = '#ef4444';
        ctx.beginPath();
        ctx.arc(sx * 0.5, -24.8, 1.7, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#22c55e';
        ctx.beginPath();
        ctx.arc(-6 + sx * 0.5, -24.8, 1.3, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#3b82f6';
        ctx.beginPath();
        ctx.arc(6 + sx * 0.5, -24.8, 1.3, 0, Math.PI * 2);
        ctx.fill();
      }
      break;
    }
    case 'propeller-beanie': {
      for (let i = 0; i < 4; i++) {
        ctx.beginPath();
        ctx.moveTo(0, -21);
        ctx.arc(0, -21, 12.8, Math.PI + (i * Math.PI) / 4, Math.PI + ((i + 1) * Math.PI) / 4);
        ctx.closePath();
        ctx.fillStyle = PROPELLER_WEDGES[i];
        ctx.fill();
      }
      ctx.beginPath();
      ctx.arc(0, -21, 12.8, Math.PI, Math.PI * 2);
      ctx.closePath();
      ctx.stroke();
      roundRectPath(ctx, -13.5, -22.5, 27, 3, 1.5);
      fillOutlined(ctx, '#16a34a');
      ctx.strokeStyle = '#475569';
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.moveTo(0, -33.5);
      ctx.lineTo(0, -37);
      ctx.stroke();
      ctx.fillStyle = '#facc15';
      ctx.beginPath();
      ctx.ellipse(0, -37.5, 1 + 8 * Math.abs(Math.cos(time * 0.02)), 1.7, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#ef4444';
      ctx.beginPath();
      ctx.arc(0, -37.5, 1.4, 0, Math.PI * 2);
      ctx.fill();
      break;
    }
    case 'knight-helmet': {
      ctx.fillStyle = '#3b82f6';
      ctx.beginPath();
      ctx.moveTo(-1, -27);
      ctx.quadraticCurveTo(2, -38, 11, -36);
      ctx.quadraticCurveTo(6, -34, 5, -27);
      ctx.closePath();
      ctx.fill();
      ctx.beginPath();
      ctx.arc(0, -15, 13.4, 0, Math.PI * 2);
      fillOutlined(ctx, '#cbd5e1');
      ctx.fillStyle = '#94a3b8';
      ctx.fillRect(-1.4, -28, 2.8, 8);
      if (front) {
        roundRectPath(ctx, -8.5 + sx, -18, 17, 9, 2.5);
        fillOutlined(ctx, '#64748b');
        ctx.strokeStyle = '#1e293b';
        ctx.lineWidth = 1.3;
        ctx.beginPath();
        for (let x = -5; x <= 5; x += 2.5) {
          ctx.moveTo(x + sx, -16.5);
          ctx.lineTo(x + sx, -10.5);
        }
        ctx.stroke();
      }
      break;
    }
    case 'miner-helmet': {
      ctx.beginPath();
      ctx.ellipse(0, -21.5, 15.5, 3.2, 0, 0, Math.PI * 2);
      fillOutlined(ctx, '#eab308');
      ctx.beginPath();
      ctx.arc(0, -21.5, 12.8, Math.PI, Math.PI * 2);
      ctx.closePath();
      fillOutlined(ctx, '#facc15');
      ctx.fillStyle = '#1f2937';
      ctx.fillRect(-12.8, -25, 25.6, 2.6);
      if (front) {
        ctx.beginPath();
        ctx.arc(sx, -26, 3.4, 0, Math.PI * 2);
        fillOutlined(ctx, '#cbd5e1');
        ctx.fillStyle = '#fef08a';
        ctx.beginPath();
        ctx.arc(sx, -26, 2.2, 0, Math.PI * 2);
        ctx.fill();
      }
      break;
    }
    case 'chef-toque': {
      ctx.fillStyle = '#f8fafc';
      ctx.beginPath();
      ctx.arc(-7, -32, 6, 0, Math.PI * 2);
      ctx.moveTo(7, -36);
      ctx.arc(0, -36, 7, 0, Math.PI * 2);
      ctx.moveTo(13, -32);
      ctx.arc(7, -32, 6, 0, Math.PI * 2);
      ctx.stroke();
      ctx.fill();
      roundRectPath(ctx, -10, -29, 20, 7, 1.5);
      fillOutlined(ctx, '#f1f5f9');
      ctx.strokeStyle = '#cbd5e1';
      ctx.beginPath();
      for (let x = -5; x <= 5; x += 5) {
        ctx.moveTo(x, -28);
        ctx.lineTo(x, -23);
      }
      ctx.stroke();
      break;
    }
    case 'straw-hat': {
      ctx.beginPath();
      ctx.ellipse(0, -21, 19, 4.6, 0, 0, Math.PI * 2);
      fillOutlined(ctx, '#e9c46a');
      ctx.beginPath();
      ctx.moveTo(-9, -22);
      ctx.quadraticCurveTo(-9, -33, 0, -33);
      ctx.quadraticCurveTo(9, -33, 9, -22);
      ctx.closePath();
      fillOutlined(ctx, '#f4d58d');
      ctx.fillStyle = '#dc2626';
      ctx.fillRect(-9.2, -25.8, 18.4, 3);
      ctx.strokeStyle = '#c99a3b';
      ctx.lineWidth = 0.8;
      ctx.beginPath();
      for (let x = -15; x <= 15; x += 5) {
        ctx.moveTo(x, -22.5);
        ctx.lineTo(x * 1.12, -19);
      }
      ctx.stroke();
      break;
    }
    case 'ninja-bandana': {
      const sway = Math.sin(time * 0.006) * 1.5;
      ctx.strokeStyle = '#7f1d1d';
      ctx.lineWidth = 2.4;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(11, -21);
      ctx.quadraticCurveTo(16, -20, 19, -16 + sway);
      ctx.moveTo(11, -20);
      ctx.quadraticCurveTo(15, -16, 16, -11 - sway);
      ctx.stroke();
      ctx.strokeStyle = HAT_OUTLINE;
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.arc(0, -17, 12.8, Math.PI, Math.PI * 2);
      ctx.closePath();
      fillOutlined(ctx, '#991b1b');
      roundRectPath(ctx, -13, -22.5, 26, 5.5, 2.5);
      fillOutlined(ctx, '#7f1d1d');
      if (front) {
        roundRectPath(ctx, -6 + sx, -22, 12, 4.6, 1.2);
        fillOutlined(ctx, '#cbd5e1');
        ctx.fillStyle = '#475569';
        ctx.beginPath();
        ctx.arc(-4.2 + sx, -19.7, 0.7, 0, Math.PI * 2);
        ctx.moveTo(4.9 + sx, -19.7);
        ctx.arc(4.2 + sx, -19.7, 0.7, 0, Math.PI * 2);
        ctx.fill();
      }
      break;
    }
    case 'top-hat': {
      ctx.beginPath();
      ctx.ellipse(0, -22.5, 15, 3.2, 0, 0, Math.PI * 2);
      fillOutlined(ctx, '#111827');
      roundRectPath(ctx, -9, -41, 18, 19, 1.5);
      fillOutlined(ctx, '#1f2937');
      ctx.fillStyle = '#dc2626';
      ctx.fillRect(-9, -27.5, 18, 3.2);
      ctx.fillStyle = 'rgba(255, 255, 255, 0.12)';
      ctx.fillRect(-6.5, -39.5, 2.5, 11);
      break;
    }
    case 'detective-cap': {
      ctx.beginPath();
      ctx.ellipse(0, -20.5, 15, 2.6, 0, 0, Math.PI * 2);
      fillOutlined(ctx, '#78350f');
      ctx.beginPath();
      ctx.arc(0, -20.5, 12.8, Math.PI, Math.PI * 2);
      ctx.closePath();
      fillOutlined(ctx, '#a16207');
      ctx.save();
      ctx.clip();
      ctx.strokeStyle = 'rgba(69, 26, 3, 0.45)';
      ctx.beginPath();
      for (let x = -9; x <= 9; x += 4.5) {
        ctx.moveTo(x, -34);
        ctx.lineTo(x, -20);
      }
      for (let y = -30; y <= -22; y += 4) {
        ctx.moveTo(-13, y);
        ctx.lineTo(13, y);
      }
      ctx.stroke();
      ctx.restore();
      ctx.beginPath();
      ctx.ellipse(-3, -34, 2.6, 1.4, -0.4, 0, Math.PI * 2);
      ctx.ellipse(3, -34, 2.6, 1.4, 0.4, 0, Math.PI * 2);
      fillOutlined(ctx, '#78350f');
      break;
    }
    case 'astronaut-helmet': {
      ctx.strokeStyle = '#94a3b8';
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.moveTo(9, -27);
      ctx.lineTo(11, -34);
      ctx.stroke();
      ctx.fillStyle = '#ef4444';
      ctx.beginPath();
      ctx.arc(11, -34.5, 1.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = HAT_OUTLINE;
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.arc(0, -14, 15.5, 0, Math.PI * 2);
      fillOutlined(ctx, '#f8fafc');
      if (front) {
        ctx.beginPath();
        ctx.ellipse(sx, -13.5, 10.5, 8.5, 0, 0, Math.PI * 2);
        fillOutlined(ctx, 'rgba(20, 184, 166, 0.88)');
        ctx.fillStyle = 'rgba(255, 255, 255, 0.55)';
        ctx.beginPath();
        ctx.ellipse(sx - 4.5, -17, 3, 1.6, -0.5, 0, Math.PI * 2);
        ctx.fill();
      }
      break;
    }
    case 'santa-hat': {
      ctx.beginPath();
      ctx.moveTo(-11, -23);
      ctx.quadraticCurveTo(-6, -38, 6, -36);
      ctx.quadraticCurveTo(13, -34, 15, -28);
      ctx.quadraticCurveTo(8, -31, 11, -23);
      ctx.closePath();
      fillOutlined(ctx, '#dc2626');
      roundRectPath(ctx, -12.5, -26, 25, 5, 2.5);
      fillOutlined(ctx, '#f8fafc');
      ctx.beginPath();
      ctx.arc(15, -27, 3.2, 0, Math.PI * 2);
      fillOutlined(ctx, '#f8fafc');
      break;
    }
    case 'police-cap': {
      ctx.beginPath();
      ctx.moveTo(-11, -23);
      ctx.lineTo(-14.5, -30);
      ctx.quadraticCurveTo(0, -36, 14.5, -30);
      ctx.lineTo(11, -23);
      ctx.closePath();
      fillOutlined(ctx, '#1e3a8a');
      ctx.fillStyle = '#0f172a';
      ctx.fillRect(-11, -25.5, 22, 3);
      if (front) {
        ctx.beginPath();
        ctx.ellipse(sx, -22.2, 10, 2.6, 0, 0, Math.PI);
        fillOutlined(ctx, '#0f172a');
        ctx.fillStyle = '#facc15';
        ctx.beginPath();
        ctx.arc(sx, -29.5, 2.2, 0, Math.PI * 2);
        ctx.fill();
      }
      break;
    }
  }
  ctx.restore();
}

function drawHeldItem(
  ctx: CanvasRenderingContext2D,
  visual: HeldVisualId,
  x: number,
  y: number,
  time: number
): void {
  ctx.save();
  ctx.translate(x, y);

  switch (visual) {
    case 'cocoa': {
      // Cozy ceramic mug
      ctx.fillStyle = '#fff7ed';
      ctx.strokeStyle = '#9a3412';
      ctx.lineWidth = 1.1;
      roundRectPath(ctx, -3.5, -4, 7, 7.5, 1.8);
      ctx.fill();
      ctx.stroke();

      // Mug handle
      ctx.beginPath();
      ctx.arc(3.8, -0.3, 2, -Math.PI * 0.45, Math.PI * 0.45);
      ctx.stroke();

      // Cocoa top
      ctx.fillStyle = '#78350f';
      ctx.beginPath();
      ctx.ellipse(0, -3.6, 2.8, 1.1, 0, 0, Math.PI * 2);
      ctx.fill();

      // Gentle rising steam curl
      const drift = Math.sin(time * 0.006) * 1.2;
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.78)';
      ctx.lineWidth = 1;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(-0.8, -5.5);
      ctx.quadraticCurveTo(-2 + drift, -8, -0.4 + drift * 0.5, -10.5);
      ctx.moveTo(1.2, -5.8);
      ctx.quadraticCurveTo(2.4 - drift, -8.2, 1 - drift * 0.5, -10.2);
      ctx.stroke();
      break;
    }
    case 'pastry': {
      // Cozy stacked matcha macaron on a tiny porcelain plate
      ctx.fillStyle = '#f8fafc';
      ctx.strokeStyle = '#94a3b8';
      ctx.lineWidth = 0.9;
      ctx.beginPath();
      ctx.ellipse(0, 2.2, 5.2, 2.1, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      // Bottom matcha shell
      ctx.fillStyle = '#34d399';
      ctx.strokeStyle = '#065f46';
      ctx.lineWidth = 0.9;
      ctx.beginPath();
      ctx.ellipse(0, 0.7, 3.8, 1.5, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      // Cream filling
      ctx.fillStyle = '#fef3c7';
      ctx.fillRect(-3.5, -1.1, 7, 1.6);

      // Top matcha dome
      ctx.fillStyle = '#6ee7b7';
      ctx.beginPath();
      ctx.ellipse(0, -1.5, 3.8, 1.8, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      // Subtle berry dot highlight
      ctx.fillStyle = '#fb7185';
      ctx.beginPath();
      ctx.arc(0, -2.5, 1.1, 0, Math.PI * 2);
      ctx.fill();
      break;
    }
    case 'lantern': {
      const sway = Math.sin(time * 0.0045) * 0.14;
      // Short lantern pole
      ctx.strokeStyle = '#78350f';
      ctx.lineWidth = 1.4;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(-1, 2);
      ctx.lineTo(4.5, -8.5);
      ctx.stroke();

      // Hanging glowing paper lantern
      ctx.translate(4.5, -8.5);
      ctx.rotate(sway);

      const pulse = 0.8 + Math.sin(time * 0.007) * 0.2;
      ctx.fillStyle = `rgba(251, 191, 36, ${0.14 * pulse})`;
      ctx.beginPath();
      ctx.arc(0, 5.5, 13.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = `rgba(253, 224, 71, ${0.26 * pulse})`;
      ctx.beginPath();
      ctx.arc(0, 5.5, 7.5, 0, Math.PI * 2);
      ctx.fill();

      // Cord
      ctx.strokeStyle = '#92400e';
      ctx.lineWidth = 0.9;
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.lineTo(0, 2);
      ctx.stroke();

      // Amber paper body
      ctx.fillStyle = '#f59e0b';
      ctx.strokeStyle = '#b45309';
      ctx.lineWidth = 0.9;
      ctx.beginPath();
      ctx.ellipse(0, 5.5, 3.8, 4.4, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      // Warm inner core
      ctx.fillStyle = '#fef08a';
      ctx.beginPath();
      ctx.ellipse(0, 5.5, 1.9, 2.5, 0, 0, Math.PI * 2);
      ctx.fill();

      // Top & bottom caps
      ctx.fillStyle = '#78350f';
      ctx.fillRect(-2.2, 1.1, 4.4, 1.3);
      ctx.fillRect(-2, 9.4, 4, 1.3);
      break;
    }
    case 'sparkler': {
      // Wand stick
      ctx.strokeStyle = '#92400e';
      ctx.lineWidth = 1.4;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(-1, 2.5);
      ctx.lineTo(4.5, -8.5);
      ctx.stroke();

      // Twinkling 4-point golden star at tip
      ctx.translate(4.5, -8.5);
      const pulse = 0.85 + Math.sin(time * 0.014) * 0.22;
      ctx.fillStyle = 'rgba(254, 240, 138, 0.38)';
      ctx.beginPath();
      ctx.arc(0, 0, 6.2 * pulse, 0, Math.PI * 2);
      ctx.fill();

      ctx.rotate(time * 0.003);
      ctx.scale(pulse, pulse);
      ctx.fillStyle = '#facc15';
      ctx.beginPath();
      ctx.moveTo(0, -5.5);
      ctx.quadraticCurveTo(1, -1, 5.5, 0);
      ctx.quadraticCurveTo(1, 1, 0, 5.5);
      ctx.quadraticCurveTo(-1, 1, -5.5, 0);
      ctx.quadraticCurveTo(-1, -1, 0, -5.5);
      ctx.closePath();
      ctx.fill();

      ctx.fillStyle = '#ffffff';
      ctx.beginPath();
      ctx.arc(0, 0, 1.6, 0, Math.PI * 2);
      ctx.fill();
      break;
    }
    case 'flower': {
      const sway = Math.sin(time * 0.004) * 0.1;
      ctx.rotate(sway);
      // Stem & leaves
      ctx.strokeStyle = '#15803d';
      ctx.lineWidth = 1.4;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(0, 3);
      ctx.lineTo(1.5, -5.5);
      ctx.stroke();

      ctx.fillStyle = '#4ade80';
      ctx.beginPath();
      ctx.ellipse(-1.4, -0.8, 2.4, 1.2, -0.5, 0, Math.PI * 2);
      ctx.ellipse(3.1, -1.6, 2.4, 1.2, 0.5, 0, Math.PI * 2);
      ctx.fill();

      // Miniature blossom cluster
      ctx.fillStyle = '#fef08a';
      ctx.beginPath();
      ctx.arc(1.5, -8.2, 2, 0, Math.PI * 2);
      ctx.arc(3.8, -6.4, 2, 0, Math.PI * 2);
      ctx.arc(-0.8, -6.4, 2, 0, Math.PI * 2);
      ctx.arc(2.9, -4.3, 1.9, 0, Math.PI * 2);
      ctx.arc(0.1, -4.3, 1.9, 0, Math.PI * 2);
      ctx.fill();

      ctx.fillStyle = '#f59e0b';
      ctx.beginPath();
      ctx.arc(1.5, -6, 1.6, 0, Math.PI * 2);
      ctx.fill();
      break;
    }
    case 'book': {
      ctx.rotate(-0.18);
      // Leather cover
      ctx.fillStyle = '#9a3412';
      ctx.strokeStyle = '#451a03';
      ctx.lineWidth = 1;
      roundRectPath(ctx, -4, -4.5, 8.2, 9.2, 1.6);
      ctx.fill();
      ctx.stroke();

      // Cream page edge on right
      ctx.fillStyle = '#fef3c7';
      ctx.fillRect(2.3, -3.5, 1.7, 7.2);

      // Spine accent & golden clasp
      ctx.fillStyle = '#facc15';
      ctx.fillRect(-2.6, -2.5, 3.6, 1.1);
      ctx.fillRect(-2.6, 1.6, 3.6, 1.1);
      break;
    }
    case 'shell': {
      // Pearlescent spiral harbor shell
      ctx.fillStyle = '#fdf2f8';
      ctx.strokeStyle = '#94a3b8';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.ellipse(0.5, -1, 4.6, 3.8, -0.35, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      // Subtle iridescent highlight
      ctx.fillStyle = 'rgba(186, 230, 253, 0.72)';
      ctx.beginPath();
      ctx.ellipse(-0.4, -2, 2.3, 1.4, -0.35, 0, Math.PI * 2);
      ctx.fill();

      // Crisp inner spiral curl
      ctx.strokeStyle = '#f472b6';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.arc(1.1, -0.8, 2.2, 0.2, Math.PI * 1.55);
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(1.1, -0.8, 0.9, 0.5, Math.PI * 1.8);
      ctx.stroke();
      break;
    }
  }

  ctx.restore();
}

function drawErrandBadge(
  ctx: CanvasRenderingContext2D,
  badge: 'available' | 'active',
  time: number
): void {
  const y = -40 + Math.sin(time * 0.006) * 2.5;
  const isAvailable = badge === 'available';

  ctx.save();
  ctx.translate(0, y);

  // Subtle outer glow
  ctx.fillStyle = isAvailable
    ? 'rgba(250, 204, 21, 0.34)'
    : 'rgba(52, 211, 153, 0.32)';
  ctx.beginPath();
  ctx.arc(0, 0, 12.5 + Math.sin(time * 0.008) * 1.2, 0, Math.PI * 2);
  ctx.fill();

  // Crisp badge circle
  ctx.fillStyle = isAvailable ? '#facc15' : '#34d399';
  ctx.beginPath();
  ctx.arc(0, 0, 9.2, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = isAvailable ? '#fef08a' : '#a7f3d0';
  ctx.lineWidth = 1.6;
  ctx.stroke();

  // Bold marker symbol
  ctx.fillStyle = isAvailable ? '#713f12' : '#064e3b';
  ctx.font = isAvailable
    ? '800 13px "Plus Jakarta Sans", system-ui, sans-serif'
    : '800 11.5px "Plus Jakarta Sans", system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(isAvailable ? '!' : '★', 0, 0.8);

  ctx.restore();
}

function drawSpeechBubble(
  ctx: CanvasRenderingContext2D,
  text: string,
  anchorY: number,
  alpha: number,
  isNearby = false
): void {
  ctx.save();
  ctx.globalAlpha = alpha;
  ctx.font = '500 12px "Plus Jakarta Sans", system-ui, sans-serif';

  // Simple 2-line word wrap up to maxWidth
  const maxWidth = 175;
  const words = text.split(/\s+/);
  const lines: string[] = [];
  let current = '';
  for (const word of words) {
    const candidate = current ? `${current} ${word}` : word;
    if (ctx.measureText(candidate).width > maxWidth && current) {
      lines.push(current);
      current = word;
    } else {
      current = candidate;
    }
  }
  if (current) lines.push(current);
  const visibleLines = lines.slice(0, 3);

  const lineHeight = 15.5;
  const textWidth = Math.max(
    36,
    ...visibleLines.map((line) => ctx.measureText(line).width)
  );
  const padX = 11;
  const padY = 7;
  const boxW = textWidth + padX * 2;
  const boxH = visibleLines.length * lineHeight + padY * 2;
  const boxX = -boxW / 2;
  const boxY = anchorY - boxH - 8;

  // Drop shadow
  ctx.fillStyle = 'rgba(15, 23, 42, 0.22)';
  roundRectPath(ctx, boxX, boxY + 2, boxW, boxH, 11);
  ctx.fill();

  // Bubble body
  ctx.fillStyle = isNearby
    ? 'rgba(238, 242, 255, 0.96)'
    : 'rgba(255, 255, 255, 0.96)';
  roundRectPath(ctx, boxX, boxY, boxW, boxH, 11);
  ctx.fill();
  ctx.strokeStyle = isNearby
    ? 'rgba(99, 102, 241, 0.55)'
    : 'rgba(15, 23, 42, 0.14)';
  ctx.lineWidth = isNearby ? 1.8 : 1.2;
  ctx.stroke();

  // Pointer triangle
  ctx.beginPath();
  ctx.moveTo(-5, boxY + boxH - 1);
  ctx.lineTo(0, boxY + boxH + 6);
  ctx.lineTo(5, boxY + boxH - 1);
  ctx.closePath();
  ctx.fillStyle = isNearby
    ? 'rgba(238, 242, 255, 0.96)'
    : 'rgba(255, 255, 255, 0.96)';
  ctx.fill();

  // Text
  ctx.fillStyle = '#0f172a';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'top';
  visibleLines.forEach((line, idx) => {
    ctx.fillText(line, 0, boxY + padY + idx * lineHeight);
  });

  ctx.restore();
}
