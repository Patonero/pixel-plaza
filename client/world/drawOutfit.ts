import type { AvatarPreset, TopStyle } from '@shared/avatars';
import type { Direction } from '@shared/protocol';
import { hexLuminance, roundRectPath } from './canvasUtils';

/*
 * Torso outfits (#183). Sprite units, +y down: torso x ±11.5, y -6..11. The head hides everything above
 * y ≈ -1 at the centre, so necklines start near y 0 or sit at the sides. Trim colours are fixed; only the
 * main fabric follows preset.bodyColor.
 */
const INK = 'rgba(15, 23, 42, 0.5)';
const SHADE = 'rgba(15, 23, 42, 0.22)';
const DENIM = 'rgba(30, 64, 175, 0.9)';
const CREAM = '#f3e3bd';
const GOLD = '#fbbf24';
const LEATHER = '#5b3418';
const WHITE = '#f8fafc';
const DARK = '#1e293b';
const RED = '#dc2626';
const ROYAL_PURPLE = '#7c3aed';

interface SleeveDef {
  /** null = the main fabric */
  fill: string | null;
  cuff?: string;
  short?: boolean;
  width?: number;
  /** Mantle fold over the shoulder end */
  mantle?: string;
}

const SLEEVES: Partial<Record<TopStyle, SleeveDef>> = {
  hoodie: { fill: null },
  overalls: { fill: null, short: true },
  'adventurer-vest': { fill: CREAM, short: true },
  'hawaiian-shirt': { fill: null, short: true },
  'royal-cape': { fill: null, cuff: GOLD, mantle: ROYAL_PURPLE },
  'space-suit': { fill: null, cuff: '#38bdf8', width: 6.4 },
  'pirate-vest': { fill: CREAM, width: 6.8 },
  'hazmat-suit': { fill: null, cuff: DARK, width: 6.2 },
  'superhero-suit': { fill: null },
  'wizard-robe': { fill: null, cuff: GOLD, width: 7 },
  'leather-jacket': { fill: null, cuff: '#94a3b8' },
  suspenders: { fill: null },
  'chef-coat': { fill: null },
  'ninja-gi': { fill: null, cuff: '#64748b' },
  'football-jersey': { fill: null, cuff: WHITE, short: true },
  'camo-fatigues': { fill: null },
};

/** Cape colour of tops that bring their own; the caller skips it when a back cape or combat cloak is worn. */
export const OUTFIT_CAPES: Partial<Record<TopStyle, string>> = {
  'royal-cape': ROYAL_PURPLE,
  'superhero-suit': RED,
};

// [x, y, gold flower]
const FLOWERS: readonly (readonly [number, number, boolean])[] = [
  [-7.2, 0.6, false],
  [6.6, 1.6, true],
  [-3.6, 5.2, true],
  [3.4, 7.8, false],
  [-7.4, 8, false],
  [8.2, 6.6, false],
];
const CAMO_TONES = ['rgba(20, 28, 12, 0.45)', 'rgba(255, 245, 200, 0.4)', 'rgba(92, 56, 24, 0.5)'] as const;
// [x, y, rx, ry, tone index]
const CAMO: readonly (readonly [number, number, number, number, 0 | 1 | 2])[] = [
  [-8, 0, 3.6, 2, 0],
  [0.5, 1.4, 3.2, 1.6, 1],
  [8, -0.5, 3, 1.8, 2],
  [-4, 5, 3.4, 1.7, 2],
  [5, 4.8, 3.6, 2, 0],
  [-8, 8.6, 3.4, 1.8, 1],
  [1, 9, 3.4, 1.7, 0],
  [8.5, 8.6, 2.8, 1.8, 1],
];
const ROBE_STARS: readonly (readonly [number, number])[] = [
  [-8, 1.5],
  [-5.5, 7],
  [7.8, 2.4],
  [5.8, 7.6],
  [-10.6, 8.2],
  [10.8, 8.4],
];

const isLight = (hex: string): boolean => hexLuminance(hex) > 0.4;
const isDark = (hex: string): boolean => hexLuminance(hex) < 0.08;

function dot(ctx: CanvasRenderingContext2D, x: number, y: number, r: number, color: string): void {
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.arc(x, y, r, 0, Math.PI * 2);
  ctx.fill();
}

function line(
  ctx: CanvasRenderingContext2D,
  x1: number,
  y1: number,
  x2: number,
  y2: number,
  color: string,
  width: number
): void {
  ctx.strokeStyle = color;
  ctx.lineWidth = width;
  ctx.beginPath();
  ctx.moveTo(x1, y1);
  ctx.lineTo(x2, y2);
  ctx.stroke();
}

function tri(
  ctx: CanvasRenderingContext2D,
  x1: number,
  y1: number,
  x2: number,
  y2: number,
  x3: number,
  y3: number,
  color: string
): void {
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.moveTo(x1, y1);
  ctx.lineTo(x2, y2);
  ctx.lineTo(x3, y3);
  ctx.closePath();
  ctx.fill();
}

function pocket(ctx: CanvasRenderingContext2D, x: number, y: number, color: string): void {
  ctx.fillStyle = SHADE;
  roundRectPath(ctx, x, y, 5, 4, 0.8);
  ctx.fill();
  ctx.strokeStyle = color;
  ctx.lineWidth = 0.7;
  ctx.stroke();
  line(ctx, x, y + 1.3, x + 5, y + 1.3, color, 0.7);
}

function belt(ctx: CanvasRenderingContext2D, y: number, h: number, color: string, buckleX: number | null): void {
  ctx.fillStyle = color;
  ctx.fillRect(-12, y, 24, h);
  if (buckleX === null) return;
  ctx.fillStyle = GOLD;
  roundRectPath(ctx, buckleX - 1.9, y - 0.5, 3.8, h + 1, 0.7);
  ctx.fill();
  ctx.fillStyle = color;
  ctx.fillRect(buckleX - 0.8, y + 0.6, 1.6, h - 1.2);
}

function sparkle(ctx: CanvasRenderingContext2D, x: number, y: number, r: number, color: string): void {
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.moveTo(x, y - r);
  ctx.quadraticCurveTo(x, y, x + r, y);
  ctx.quadraticCurveTo(x, y, x, y + r);
  ctx.quadraticCurveTo(x, y, x - r, y);
  ctx.quadraticCurveTo(x, y, x, y - r);
  ctx.fill();
}

/** Long sleeves cover the top of the hand, short ones stop at the shoulder. Draw after the hands. */
export function drawSleeves(ctx: CanvasRenderingContext2D, preset: AvatarPreset, footSwing: number): void {
  const def = SLEEVES[preset.topStyle];
  if (!def) return;
  const fill = def.fill ?? preset.bodyColor;
  const width = def.width ?? 5.6;
  ctx.save();
  ctx.lineCap = 'round';
  for (let side = -1; side <= 1; side += 2) {
    const handY = 2 + side * footSwing * 0.4;
    const endX = side * (def.short ? 11.2 : 11.9);
    const endY = handY - (def.short ? 3.4 : 1.6);
    line(ctx, side * 9.4, -2.6, endX, endY, INK, width + 1.3);
    line(ctx, side * 9.4, -2.6, endX, endY, fill, width);
    if (def.mantle) {
      line(ctx, side * 8.8, -3.4, side * 10.6, -1.8, GOLD, width + 1);
      line(ctx, side * 8.8, -3.4, side * 10.4, -2.4, def.mantle, width);
    }
    if (def.cuff) {
      const cuff = def.cuff === WHITE && isLight(fill) ? '#1e3a8a' : def.cuff;
      line(ctx, endX - width * 0.34, endY + 1.3, endX + width * 0.34, endY + 1.3, cuff, 1.5);
    }
    if (preset.topStyle === 'camo-fatigues') dot(ctx, side * 10.8, -1, 1.6, CAMO_TONES[0]);
  }
  ctx.restore();
}

/** The robe flares past the torso, so it draws its own silhouette instead of a clipped overlay. */
function drawRobe(ctx: CanvasRenderingContext2D, fabric: string, front: boolean, cx: number): void {
  const trim = isLight(fabric) ? '#b45309' : GOLD;
  ctx.save();
  ctx.beginPath();
  ctx.moveTo(-9, -6);
  ctx.lineTo(9, -6);
  ctx.quadraticCurveTo(12, 3, 14.2, 10.5);
  ctx.quadraticCurveTo(0, 14.6, -14.2, 10.5);
  ctx.quadraticCurveTo(-12, 3, -9, -6);
  ctx.closePath();
  ctx.strokeStyle = INK;
  ctx.lineWidth = 2.2;
  ctx.stroke();
  ctx.fillStyle = fabric;
  ctx.fill();
  ctx.clip();
  if (front) {
    tri(ctx, cx, 0.5, cx - 3, 14, cx + 3, 14, 'rgba(15, 23, 42, 0.45)');
    line(ctx, cx, 0, cx - 3, 14, trim, 1.2);
    line(ctx, cx, 0, cx + 3, 14, trim, 1.2);
  } else {
    sparkle(ctx, 0, 4.2, 3.4, trim);
  }
  for (let i = 0; i < ROBE_STARS.length; i++) sparkle(ctx, ROBE_STARS[i]![0], ROBE_STARS[i]![1], 1.8, trim);
  ctx.strokeStyle = trim;
  ctx.lineWidth = 2.6;
  ctx.beginPath();
  ctx.moveTo(-14.2, 10.5);
  ctx.quadraticCurveTo(0, 14.6, 14.2, 10.5);
  ctx.stroke();
  if (front) {
    // Crescent clasp
    dot(ctx, cx, 1.4, 2.2, '#fde68a');
    dot(ctx, cx + 1.1, 0.8, 1.7, fabric);
  }
  ctx.restore();
}

/** Torso overlay drawn over the base outfit and collar, clipped to the torso shape. */
export function drawTopStyle(ctx: CanvasRenderingContext2D, preset: AvatarPreset, facing: Direction): void {
  const style = preset.topStyle;
  if (style === 'tee') return;
  const front = facing !== 'up';
  const fabric = preset.bodyColor;
  // Centred details of full garments turn with the body
  const cx = facing === 'left' ? -2.6 : facing === 'right' ? 2.6 : 0;
  if (style === 'wizard-robe') {
    drawRobe(ctx, fabric, front, cx);
    return;
  }
  ctx.save();
  roundRectPath(ctx, -11.5, -6, 23, 17, 7);
  ctx.clip();
  switch (style) {
    case 'hoodie': {
      // Hood rim replaces the collar; bunched hood on the back
      ctx.fillStyle = fabric;
      roundRectPath(ctx, -10, -6.5, 20, front ? 5 : 8, 3);
      ctx.fill();
      ctx.fillStyle = SHADE;
      ctx.fill();
      if (front) {
        line(ctx, -2.5, -2, -2.5, 2.5, preset.accentColor, 1.1);
        line(ctx, 2.5, -2, 2.5, 2.5, preset.accentColor, 1.1);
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
        line(ctx, -5, -1, -7, -6, DENIM, 2);
        line(ctx, 5, -1, 7, -6, DENIM, 2);
        dot(ctx, -4.5, -0.5, 0.9, '#fde68a');
        dot(ctx, 4.5, -0.5, 0.9, '#fde68a');
      } else {
        line(ctx, -7, -6, 6, 6, DENIM, 2);
        line(ctx, 7, -6, -6, 6, DENIM, 2);
      }
      break;
    }
    case 'vest': {
      ctx.fillStyle = SHADE;
      if (front) {
        ctx.fillRect(-12, -6, 7.5, 18);
        ctx.fillRect(4.5, -6, 7.5, 18);
        dot(ctx, -5.8, 3, 0.9, preset.accentColor);
        dot(ctx, -5.8, 7, 0.9, preset.accentColor);
      } else {
        ctx.fillRect(-12, -6, 24, 18);
      }
      break;
    }
    default: {
      // Full garments hide the base collar
      ctx.fillStyle = fabric;
      ctx.fillRect(-12, -7, 24, 19);
      drawGarment(ctx, style, fabric, front, cx);
      ctx.strokeStyle = INK;
      ctx.lineWidth = 2;
      roundRectPath(ctx, -11.5, -6, 23, 17, 7);
      ctx.stroke();
    }
  }
  ctx.restore();
}

type Garment = Exclude<TopStyle, 'tee' | 'hoodie' | 'stripes' | 'overalls' | 'vest' | 'wizard-robe'>;

/** `cx` is the turned centre line; it is 0 from the back. */
function drawGarment(
  ctx: CanvasRenderingContext2D,
  style: Garment,
  fabric: string,
  front: boolean,
  cx: number
): void {
  const light = isLight(fabric);
  const dark = isDark(fabric);
  const seam = dark ? 'rgba(226, 232, 240, 0.45)' : INK;
  switch (style) {
    case 'adventurer-vest': {
      if (front) {
        tri(ctx, cx - 5.5, -6, cx + 5.5, -6, cx, 5, CREAM);
        line(ctx, cx, 4, cx, 11, seam, 0.9);
        pocket(ctx, cx - 8.6, 2.6, seam);
        pocket(ctx, cx + 3.6, 2.6, seam);
      }
      line(ctx, front ? -11 : 11, -5, front ? 9 : -9, 8, LEATHER, 1.9);
      belt(ctx, 7.8, 2.4, LEATHER, front ? cx : null);
      break;
    }
    case 'hawaiian-shirt': {
      for (let i = 0; i < FLOWERS.length; i++) {
        const [x, y, gold] = FLOWERS[i]!;
        dot(ctx, x + 1.7, y + 1.3, 1.5, '#15803d');
        const petal = gold ? GOLD : light ? '#ec4899' : '#ffffff';
        for (let p = 0; p < 5; p++) {
          const a = (p * Math.PI * 2) / 5 - Math.PI / 2;
          dot(ctx, x + Math.cos(a) * 1.25, y + Math.sin(a) * 1.25, 0.95, petal);
        }
        dot(ctx, x, y, 0.75, gold ? RED : '#f59e0b');
      }
      if (front) {
        tri(ctx, cx - 4, -3, cx + 4, -3, cx, 2.2, SHADE);
        line(ctx, cx, 2, cx, 11, seam, 0.8);
      }
      break;
    }
    case 'royal-cape': {
      if (front) line(ctx, cx, -2, cx, 11, GOLD, 1.8);
      belt(ctx, 6.4, 2.3, LEATHER, front ? cx : null);
      break;
    }
    case 'space-suit': {
      ctx.fillStyle = '#64748b';
      ctx.fillRect(-12, -6, 24, 5.6);
      line(ctx, -12, 0, 12, 0, '#cbd5e1', 1.2);
      if (front) {
        ctx.strokeStyle = '#94a3b8';
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.moveTo(cx - 4, 6);
        ctx.quadraticCurveTo(cx - 8, 8, cx - 8.5, 4);
        ctx.moveTo(cx + 4, 6);
        ctx.quadraticCurveTo(cx + 8, 8, cx + 8.5, 4);
        ctx.stroke();
        ctx.fillStyle = '#334155';
        roundRectPath(ctx, cx - 4.8, 2, 9.6, 5.4, 1.2);
        ctx.fill();
        dot(ctx, cx - 2.2, 4.7, 1.5, '#38bdf8');
        dot(ctx, cx + 1.6, 3.8, 0.9, '#f87171');
        dot(ctx, cx + 1.6, 5.8, 0.9, '#4ade80');
      } else {
        ctx.fillStyle = '#94a3b8';
        roundRectPath(ctx, -6.5, 0, 13, 8.5, 2);
        ctx.fill();
        line(ctx, 0, 1, 0, 7.5, '#475569', 1);
      }
      line(ctx, -12, 9.4, 12, 9.4, '#38bdf8', 1.3);
      break;
    }
    case 'pirate-vest': {
      if (front) {
        tri(ctx, cx - 7.5, -8, cx + 7.5, -8, cx, 13, CREAM);
        line(ctx, cx - 1.6, 1, cx + 1.6, 2.6, LEATHER, 0.8);
        line(ctx, cx + 1.6, 1, cx - 1.6, 2.6, LEATHER, 0.8);
        dot(ctx, cx - 6, 3.4, 0.9, GOLD);
        dot(ctx, cx + 6, 3.4, 0.9, GOLD);
      }
      belt(ctx, 5.6, 3, RED, front ? cx : null);
      if (front) tri(ctx, cx + 4.5, 8.2, cx + 8, 8.2, cx + 7.5, 12, '#991b1b');
      break;
    }
    case 'hazmat-suit': {
      line(ctx, -7.2, -6, -7.2, 11, DARK, 2.1);
      line(ctx, 7.2, -6, 7.2, 11, DARK, 2.1);
      belt(ctx, 8, 2, DARK, null);
      if (front) {
        // Three open rings on a hub
        const mark = hexLuminance(fabric) < 0.2 ? GOLD : DARK;
        ctx.strokeStyle = mark;
        ctx.lineWidth = 1.1;
        for (let i = 0; i < 3; i++) {
          const a = -Math.PI / 2 + (i * Math.PI * 2) / 3;
          ctx.beginPath();
          ctx.arc(cx + Math.cos(a) * 1.9, 3.6 + Math.sin(a) * 1.9, 1.7, 0, Math.PI * 2);
          ctx.stroke();
        }
        dot(ctx, cx, 3.6, 0.8, mark);
      } else {
        ctx.fillStyle = '#475569';
        roundRectPath(ctx, -4.5, -1, 9, 8, 2);
        ctx.fill();
      }
      break;
    }
    case 'superhero-suit': {
      ctx.fillStyle = RED;
      ctx.fillRect(-12, 8.6, 24, 4);
      belt(ctx, 7, 2, GOLD, null);
      if (front) {
        // Own emblem: a bolt on a round badge
        dot(ctx, cx, 2.7, 3.7, GOLD);
        ctx.fillStyle = RED;
        ctx.beginPath();
        ctx.moveTo(cx + 1.1, -0.2);
        ctx.lineTo(cx - 2, 3.3);
        ctx.lineTo(cx - 0.1, 3.3);
        ctx.lineTo(cx - 1.1, 5.7);
        ctx.lineTo(cx + 2, 2.2);
        ctx.lineTo(cx + 0.2, 2.2);
        ctx.closePath();
        ctx.fill();
      }
      break;
    }
    case 'leather-jacket': {
      if (front) {
        tri(ctx, cx - 6, -7, cx + 6, -7, cx, 5, RED);
        // Wide lapels over the tee, diagonal zip to the hem
        tri(ctx, cx - 9, -5, cx - 4.5, -5, cx - 1.2, 4.2, '#64748b');
        tri(ctx, cx + 9, -5, cx + 4.5, -5, cx + 1.2, 4.2, '#64748b');
        line(ctx, cx + 0.6, 4.2, cx - 2.6, 11, '#e2e8f0', 1.1);
        line(ctx, cx + 3.4, 6.2, cx + 7, 5, '#cbd5e1', 0.9);
      } else {
        line(ctx, -12, 1, 12, 1, seam, 0.8);
      }
      line(ctx, -12, 8.6, 12, 8.6, seam, 0.8);
      break;
    }
    case 'suspenders': {
      const strap = hexLuminance(fabric) < 0.2 ? '#f87171' : '#8f1d32';
      if (front) {
        line(ctx, cx - 5.4, -6, cx - 5.4, 11, strap, 2);
        line(ctx, cx + 5.4, -6, cx + 5.4, 11, strap, 2);
        dot(ctx, cx, 4, 0.7, seam);
        dot(ctx, cx, 7, 0.7, seam);
        tri(ctx, cx - 3.8, -1.2, cx - 3.8, 2.8, cx, 0.8, strap);
        tri(ctx, cx + 3.8, -1.2, cx + 3.8, 2.8, cx, 0.8, strap);
        dot(ctx, cx, 0.8, 1, '#4c0f1c');
      } else {
        line(ctx, -7, -6, 5, 11, strap, 2);
        line(ctx, 7, -6, -5, 11, strap, 2);
      }
      line(ctx, -12, 10, 12, 10, '#334155', 2);
      break;
    }
    case 'chef-coat': {
      if (front) {
        const button = hexLuminance(fabric) < 0.2 ? WHITE : '#334155';
        for (let i = 0; i < 3; i++) {
          dot(ctx, cx - 3, 2 + i * 2.3, 0.75, button);
          dot(ctx, cx + 3, 2 + i * 2.3, 0.75, button);
        }
        line(ctx, cx + 5, -2, cx + 5, 8, seam, 0.7);
        const scarf = light ? '#ef4444' : WHITE;
        tri(ctx, cx - 4.4, -2, cx + 4.4, -2, cx, 1.4, scarf);
        tri(ctx, cx, 0, cx - 1.8, 3.6, cx + 1.2, 3, scarf);
      }
      ctx.fillStyle = light ? '#cbd5e1' : WHITE;
      ctx.fillRect(-12, 8, 24, 1.6);
      dot(ctx, cx, 8.8, 1.3, '#94a3b8');
      break;
    }
    case 'ninja-gi': {
      if (front) {
        const lapel = dark ? '#64748b' : 'rgba(15, 23, 42, 0.6)';
        tri(ctx, cx - 5, -6, cx + 5, -6, cx, 2.4, '#0f172a');
        line(ctx, cx + 6, -6, cx, 1.4, lapel, 1.6);
        line(ctx, cx - 6, -6, cx + 4.2, 6.6, lapel, 1.6);
      }
      belt(ctx, 6, 2.5, RED, null);
      tri(ctx, cx, 7, cx - 4, 11.5, cx - 1.2, 12, RED);
      tri(ctx, cx, 7, cx + 4, 11.5, cx + 1.2, 12, RED);
      dot(ctx, cx, 7.2, 1.6, '#991b1b');
      break;
    }
    case 'football-jersey': {
      const trim = light ? '#1e3a8a' : WHITE;
      if (front) {
        line(ctx, cx - 4.6, -4, cx, 0.8, trim, 1.4);
        line(ctx, cx + 4.6, -4, cx, 0.8, trim, 1.4);
      }
      // "07" as strokes: text at this size blurs
      ctx.strokeStyle = trim;
      ctx.lineWidth = 1.7;
      roundRectPath(ctx, cx - 4.8, 2.9, 3.4, 5.6, 1.2);
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(cx + 0.9, 2.9);
      ctx.lineTo(cx + 4.8, 2.9);
      ctx.lineTo(cx + 2.4, 9.2);
      ctx.stroke();
      break;
    }
    case 'camo-fatigues': {
      for (let i = 0; i < CAMO.length; i++) {
        const [x, y, rx, ry, tone] = CAMO[i]!;
        ctx.fillStyle = dark && tone === 0 ? 'rgba(148, 163, 184, 0.45)' : CAMO_TONES[tone];
        ctx.beginPath();
        ctx.ellipse(x, y, rx, ry, (i % 3) * 0.5 - 0.4, 0, Math.PI * 2);
        ctx.fill();
      }
      if (front) {
        line(ctx, cx, -1, cx, 11, seam, 0.8);
        pocket(ctx, cx - 7.2, 1.6, seam);
        pocket(ctx, cx + 2.2, 1.6, seam);
      }
      belt(ctx, 7.8, 2.1, '#3f3a20', front ? cx : null);
      break;
    }
  }
}

export function drawCloakCape(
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
