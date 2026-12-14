import {
  getNameColorHex,
  resolveAvatarAppearance,
  type AvatarCustomization,
  type AvatarId,
  type NameColorId,
} from '@shared/avatars';
import { getEmoteEmoji, type ChatScope, type Direction, type EmoteId } from '@shared/protocol';
import { getPocketItemDef, type HeldVisualId, type PocketItemId } from '@shared/economy';
import { getClubEmblemDef, type ClubBadge, type ClubEmblemId } from '@shared/clubs';
import { roundRectPath } from './canvasUtils';

const NPC_GROUND_RING_DASH = [4, 3];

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
  const idleBob = Math.sin(opts.time * 0.004 + opts.x * 0.05) * (opts.seated ? 0.6 : 1.2);
  const walkBob = opts.isMoving && !opts.seated ? Math.abs(Math.sin(opts.walkPhase)) * 3.5 : 0;
  const bob = idleBob - walkBob + (opts.seated ? 4 : 0);
  const footSwing = opts.isMoving && !opts.seated ? Math.sin(opts.walkPhase) * 3.8 : 0;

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

  // Ground shadow
  ctx.fillStyle = 'rgba(15, 23, 42, 0.28)';
  ctx.beginPath();
  ctx.ellipse(0, 12, 14, 6, 0, 0, Math.PI * 2);
  ctx.fill();

  // Shoes / feet (tucked gently forward when seated)
  ctx.fillStyle = preset.shoeColor;
  if (opts.seated) {
    ctx.beginPath();
    ctx.ellipse(-6, 11.5, 4.8, 2.8, 0.2, 0, Math.PI * 2);
    ctx.ellipse(6, 11.5, 4.8, 2.8, -0.2, 0, Math.PI * 2);
    ctx.fill();
  } else {
    ctx.beginPath();
    ctx.ellipse(-5.5, 10 + footSwing * 0.5, 4.2, 3, 0, 0, Math.PI * 2);
    ctx.ellipse(5.5, 10 - footSwing * 0.5, 4.2, 3, 0, 0, Math.PI * 2);
    ctx.fill();
  }

  // Body / cozy outfit
  ctx.save();
  ctx.translate(0, bob);

  // Translucent cyan Dodge-Roll i-frame shimmer aura
  if (opts.dodgeGlow) {
    const shimmer = 0.78 + 0.22 * Math.sin(opts.time * 0.032);
    ctx.save();
    ctx.fillStyle = `rgba(56, 189, 248, ${0.26 * shimmer})`;
    ctx.beginPath();
    ctx.ellipse(0, -4, 19, 22, 0, 0, Math.PI * 2);
    ctx.fill();

    ctx.strokeStyle = `rgba(125, 211, 252, ${0.9 * shimmer})`;
    ctx.lineWidth = 2.1;
    ctx.beginPath();
    ctx.ellipse(0, -4, 17, 20, 0, 0, Math.PI * 2);
    ctx.stroke();

    // Subtle directional speed streaks
    const streakDir = opts.facing === 'left' ? 1 : opts.facing === 'right' ? -1 : 0;
    ctx.strokeStyle = 'rgba(224, 242, 254, 0.72)';
    ctx.lineWidth = 1.6;
    ctx.lineCap = 'round';
    ctx.beginPath();
    if (streakDir !== 0) {
      ctx.moveTo(streakDir * 14, -10);
      ctx.lineTo(streakDir * 24, -10);
      ctx.moveTo(streakDir * 15, 1);
      ctx.lineTo(streakDir * 27, 1);
    } else {
      ctx.moveTo(-16, -6);
      ctx.lineTo(-16, 4);
      ctx.moveTo(16, -6);
      ctx.lineTo(16, 4);
    }
    ctx.stroke();
    ctx.restore();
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

  // Hair cap
  ctx.fillStyle = preset.hairColor;
  ctx.beginPath();
  if (opts.facing === 'up') {
    ctx.arc(0, -14.5, 12.3, 0, Math.PI * 2);
  } else {
    ctx.arc(0, -16, 12.3, Math.PI * 0.96, Math.PI * 2.04);
    ctx.quadraticCurveTo(6, -18, 0, -19);
    ctx.quadraticCurveTo(-6, -18, -12, -14);
  }
  ctx.fill();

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

  // Unique seeded accessory
  drawAccessory(ctx, preset.accessory, opts.facing, opts.time);

  // Held Pocket item near right hand
  if (opts.heldItemId) {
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

function drawAccessory(
  ctx: CanvasRenderingContext2D,
  accessory: ReturnType<typeof resolveAvatarAppearance>['accessory'],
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
      if (facing === 'up') break;
      ctx.save();
      ctx.strokeStyle = '#0f766e';
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      ctx.arc(-4.2 + shiftX, -12.5, 3.4, 0, Math.PI * 2);
      ctx.arc(4.2 + shiftX, -12.5, 3.4, 0, Math.PI * 2);
      ctx.moveTo(-0.8 + shiftX, -12.5);
      ctx.lineTo(0.8 + shiftX, -12.5);
      ctx.stroke();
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
  }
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
