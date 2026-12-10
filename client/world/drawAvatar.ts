import {
  getNameColorHex,
  resolveAvatarAppearance,
  type AvatarCustomization,
  type AvatarId,
  type NameColorId,
} from '@shared/avatars';
import { getEmoteEmoji, type ChatScope, type Direction, type EmoteId } from '@shared/protocol';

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
  scale?: number;
  speech?: { text: string; ageMs: number; scope?: ChatScope } | null;
  emote?: { emote: EmoteId; ageMs: number } | null;
}

function drawRoundedRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
) {
  const radius = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + radius, y);
  ctx.arcTo(x + w, y, x + w, y + h, radius);
  ctx.arcTo(x + w, y + h, x, y + h, radius);
  ctx.arcTo(x, y + h, x, y, radius);
  ctx.arcTo(x, y, x + w, y, radius);
  ctx.closePath();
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

  // Outfit torso
  ctx.fillStyle = preset.bodyColor;
  drawRoundedRect(ctx, -11.5, -6, 23, 17, 7);
  ctx.fill();
  ctx.strokeStyle = 'rgba(15, 23, 42, 0.25)';
  ctx.lineWidth = 1.3;
  ctx.stroke();

  // Accent scarf / collar
  ctx.fillStyle = preset.accentColor;
  drawRoundedRect(ctx, -9.5, -5.5, 19, 5, 3);
  ctx.fill();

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

  ctx.restore(); // end bob

  // Nameplate
  if (opts.username) {
    ctx.save();
    ctx.font = '600 11.5px "Plus Jakarta Sans", system-ui, sans-serif';
    const badgePrefix =
      opts.provider === 'discord' ? '● ' : opts.provider === 'npc' ? '★ ' : '';
    const label = `${badgePrefix}${opts.username}`;
    const textWidth = ctx.measureText(label).width;
    const pillW = textWidth + 14;
    const pillH = 19;
    const pillY = 17;

    ctx.fillStyle = opts.isSelf
      ? 'rgba(30, 41, 59, 0.92)'
      : 'rgba(15, 23, 42, 0.78)';
    drawRoundedRect(ctx, -pillW / 2, pillY, pillW, pillH, 9.5);
    ctx.fill();

    if (opts.isSelf) {
      ctx.strokeStyle = 'rgba(250, 204, 21, 0.65)';
      ctx.lineWidth = 1.2;
      ctx.stroke();
    }

    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = getNameColorHex(opts.nameColor, opts.provider);
    ctx.fillText(label, 0, pillY + pillH / 2 + 0.5);

    // Optional short status subtitle under nameplate
    if (opts.statusText) {
      ctx.font = '500 10px "Plus Jakarta Sans", system-ui, sans-serif';
      const statusLabel = opts.statusText.slice(0, 40);
      const sw = ctx.measureText(statusLabel).width + 10;
      const sy = pillY + pillH + 3;
      ctx.fillStyle = 'rgba(15, 23, 42, 0.58)';
      drawRoundedRect(ctx, -sw / 2, sy, sw, 15, 7.5);
      ctx.fill();
      ctx.fillStyle = 'rgba(226, 232, 240, 0.92)';
      ctx.fillText(statusLabel, 0, sy + 7.8);
    }
    ctx.restore();
  }

  // Floating Emote (nudge to side when a speech bubble is also visible so neither overlaps)
  if (opts.emote && opts.emote.ageMs < 3200) {
    const progress = opts.emote.ageMs / 3200;
    const alpha = progress < 0.75 ? 1 : 1 - (progress - 0.75) / 0.25;
    const rise = progress * 24;
    const popScale = progress < 0.12 ? 0.5 + (progress / 0.12) * 0.65 : 1.05;
    const hasSpeech = Boolean(opts.speech && opts.speech.ageMs < 7500);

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
      drawRoundedRect(ctx, -9 + shiftX, -16, 18, 6.2, 3);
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
      drawRoundedRect(ctx, -12, -23, 24, 4.5, 2.2);
      ctx.fill();
      ctx.restore();
      break;
    }
    case 'goggles': {
      ctx.save();
      ctx.fillStyle = '#78350f';
      drawRoundedRect(ctx, -12, -22, 24, 3.2, 1.5);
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
      drawRoundedRect(ctx, -15.2, -18, 4.2, 8.5, 2);
      ctx.fill();
      drawRoundedRect(ctx, 11, -18, 4.2, 8.5, 2);
      ctx.fill();
      ctx.restore();
      break;
    }
  }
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
  drawRoundedRect(ctx, boxX, boxY + 2, boxW, boxH, 11);
  ctx.fill();

  // Bubble body
  ctx.fillStyle = isNearby
    ? 'rgba(238, 242, 255, 0.96)'
    : 'rgba(255, 255, 255, 0.96)';
  drawRoundedRect(ctx, boxX, boxY, boxW, boxH, 11);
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
