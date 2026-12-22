import {
  LOFT_DOOR_TILE,
  LOFT_GRID_ROWS,
  LOFT_TILE,
  getLoftItemDef,
  type DecorGrid,
  type GridItemDef,
  type GridLayoutItem,
  type LoftItemDef,
} from '@shared/lofts';
import { WORLD_HEIGHT, WORLD_WIDTH } from '@shared/world';
import { roundRectPath } from './canvasUtils';

/** Mutable per-frame view the canvas fills in place (no per-frame allocation) */
export interface LoftDrawView {
  grid: DecorGrid;
  layout: readonly GridLayoutItem[];
  editing: boolean;
  hoveredIndex: number;
  liftedIndex: number;
  ghostItemId: string | null;
  ghostGx: number;
  ghostGy: number;
  ghostRot: number;
  ghostValid: boolean;
}

const WALL_H = LOFT_TILE;
const SIDE_WALL_W = 14;
const BOTTOM_WALL_Y = LOFT_GRID_ROWS * LOFT_TILE + 8;
const DOOR_X = LOFT_DOOR_TILE.gx * LOFT_TILE;
const DOOR_Y = LOFT_DOOR_TILE.gy * LOFT_TILE;
const BOOK_COLORS = ['#f87171', '#fbbf24', '#34d399', '#a78bfa', '#f472b6'] as const;
const HOVER_DASH = [6, 4];

export function drawLoftStatic(ctx: CanvasRenderingContext2D): void {
  // Warm honey-oak planks, staggered seams
  ctx.fillStyle = '#8a5a3a';
  ctx.fillRect(0, 0, WORLD_WIDTH, WORLD_HEIGHT);
  const plankH = 16;
  const plankW = 144;
  ctx.strokeStyle = 'rgba(48, 26, 14, 0.32)';
  ctx.lineWidth = 1;
  for (let row = 0; row * plankH < WORLD_HEIGHT; row++) {
    const py = row * plankH;
    const shift = ((row * 53) % 3) * (plankW / 3);
    for (let px = -shift; px < WORLD_WIDTH; px += plankW) {
      ctx.fillStyle = (row + Math.round(px / plankW)) % 3 === 0 ? '#93633f' : row % 2 ? '#86573a' : '#8c5d3c';
      ctx.fillRect(px, py, plankW, plankH);
      ctx.strokeRect(px + 0.5, py + 0.5, plankW - 1, plankH - 1);
    }
  }

  const vig = ctx.createRadialGradient(600, 420, 200, 600, 420, 720);
  vig.addColorStop(0, 'rgba(253, 230, 138, 0.06)');
  vig.addColorStop(1, 'rgba(30, 16, 8, 0.42)');
  ctx.fillStyle = vig;
  ctx.fillRect(0, 0, WORLD_WIDTH, WORLD_HEIGHT);

  // Back wall with wallpaper stripes and baseboard
  ctx.fillStyle = '#5b3426';
  ctx.fillRect(0, 0, WORLD_WIDTH, WALL_H);
  ctx.fillStyle = 'rgba(253, 230, 138, 0.06)';
  for (let x = 0; x < WORLD_WIDTH; x += 24) ctx.fillRect(x, 0, 10, WALL_H - 8);
  ctx.fillStyle = '#3f2219';
  ctx.fillRect(0, WALL_H - 8, WORLD_WIDTH, 8);
  ctx.fillStyle = '#a16b45';
  ctx.fillRect(0, WALL_H - 8, WORLD_WIDTH, 2);

  // Two small windows with a sunset sky
  for (const wx of [264, 888]) {
    ctx.fillStyle = '#3f2219';
    roundRectPath(ctx, wx - 4, 4, 56, 36, 5);
    ctx.fill();
    const sky = ctx.createLinearGradient(0, 8, 0, 36);
    sky.addColorStop(0, '#fb923c');
    sky.addColorStop(1, '#fde68a');
    ctx.fillStyle = sky;
    ctx.fillRect(wx, 8, 48, 28);
    ctx.fillStyle = '#3f2219';
    ctx.fillRect(wx + 23, 8, 2, 28);
    ctx.fillRect(wx, 21, 48, 2);
  }

  // Side and front walls; the left wall opens at the door
  ctx.fillStyle = '#3f2219';
  ctx.fillRect(0, 0, SIDE_WALL_W, DOOR_Y);
  ctx.fillRect(0, DOOR_Y + LOFT_TILE, SIDE_WALL_W, WORLD_HEIGHT);
  ctx.fillRect(WORLD_WIDTH - SIDE_WALL_W, 0, SIDE_WALL_W, WORLD_HEIGHT);
  ctx.fillRect(0, BOTTOM_WALL_Y, WORLD_WIDTH, WORLD_HEIGHT - BOTTOM_WALL_Y);
  ctx.fillStyle = '#a16b45';
  ctx.fillRect(SIDE_WALL_W - 2, WALL_H, 2, BOTTOM_WALL_Y - WALL_H);
  ctx.fillRect(WORLD_WIDTH - SIDE_WALL_W, WALL_H, 2, BOTTOM_WALL_Y - WALL_H);

  // Door mat on the door tile
  ctx.fillStyle = 'rgba(30, 16, 8, 0.35)';
  roundRectPath(ctx, DOOR_X + 2, DOOR_Y + 8, LOFT_TILE - 2, LOFT_TILE - 12, 6);
  ctx.fill();
  ctx.fillStyle = '#a3542a';
  roundRectPath(ctx, DOOR_X, DOOR_Y + 6, LOFT_TILE - 2, LOFT_TILE - 12, 6);
  ctx.fill();
  ctx.strokeStyle = '#fcd34d';
  ctx.lineWidth = 1.5;
  roundRectPath(ctx, DOOR_X + 4, DOOR_Y + 10, LOFT_TILE - 10, LOFT_TILE - 20, 4);
  ctx.stroke();
}

export function drawDecorGrid(ctx: CanvasRenderingContext2D, grid: DecorGrid): void {
  ctx.save();
  ctx.strokeStyle = 'rgba(255, 237, 213, 0.14)';
  ctx.lineWidth = 1;
  ctx.beginPath();
  for (let gx = 1; gx < grid.cols; gx++) {
    ctx.moveTo(gx * LOFT_TILE + 0.5, 0);
    ctx.lineTo(gx * LOFT_TILE + 0.5, grid.rows * LOFT_TILE);
  }
  for (let gy = 1; gy < grid.rows; gy++) {
    ctx.moveTo(0, gy * LOFT_TILE + 0.5);
    ctx.lineTo(grid.cols * LOFT_TILE, gy * LOFT_TILE + 0.5);
  }
  ctx.stroke();
  // No item at all / no solid item
  for (let i = 0; i < grid.blocked.length; i++) {
    if (!grid.blocked[i] && !grid.keepClear[i]) continue;
    ctx.fillStyle = grid.blocked[i] ? 'rgba(15, 9, 6, 0.32)' : 'rgba(251, 113, 133, 0.16)';
    ctx.fillRect((i % grid.cols) * LOFT_TILE, Math.floor(i / grid.cols) * LOFT_TILE, LOFT_TILE, LOFT_TILE);
  }
  ctx.restore();
}

function shadow(ctx: CanvasRenderingContext2D, w: number, h: number, r: number): void {
  ctx.fillStyle = 'rgba(30, 16, 8, 0.32)';
  roundRectPath(ctx, -w / 2 + 3, -h / 2 + 5, w, h, r);
  ctx.fill();
}

/** Draws one item centered at the origin in its rot-0 frame (W×H px) */
function drawItemShape(
  ctx: CanvasRenderingContext2D,
  def: LoftItemDef,
  W: number,
  H: number,
  time: number,
  seed: number
): void {
  const c = def.color;
  const a = def.accent;
  const w = W - 6;
  const h = H - 6;
  switch (def.id) {
    case 'sofa':
    case 'armchair': {
      shadow(ctx, w, h, 10);
      ctx.fillStyle = c;
      roundRectPath(ctx, -w / 2, -h / 2, w, h, 10);
      ctx.fill();
      // Back rest and arms
      ctx.fillStyle = 'rgba(0, 0, 0, 0.22)';
      roundRectPath(ctx, -w / 2, -h / 2, w, 13, 8);
      ctx.fill();
      roundRectPath(ctx, -w / 2, -h / 2, 9, h, 6);
      ctx.fill();
      roundRectPath(ctx, w / 2 - 9, -h / 2, 9, h, 6);
      ctx.fill();
      // Seat cushions
      const n = def.id === 'sofa' ? 2 : 1;
      const cw = (w - 22) / n;
      ctx.fillStyle = a;
      for (let i = 0; i < n; i++) {
        roundRectPath(ctx, -w / 2 + 11 + i * cw + 1, -h / 2 + 15, cw - 2, h - 20, 5);
        ctx.fill();
      }
      ctx.fillStyle = 'rgba(255, 255, 255, 0.18)';
      roundRectPath(ctx, -w / 2 + 4, -h / 2 + 2, w - 8, 4, 2);
      ctx.fill();
      break;
    }
    case 'stool': {
      ctx.fillStyle = 'rgba(30, 16, 8, 0.3)';
      ctx.beginPath();
      ctx.ellipse(2, 5, 15, 12, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = c;
      ctx.beginPath();
      ctx.arc(0, 0, 14, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = a;
      ctx.beginPath();
      ctx.arc(0, 0, 10, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = 'rgba(255, 255, 255, 0.22)';
      ctx.beginPath();
      ctx.arc(-3, -4, 4, 0, Math.PI * 2);
      ctx.fill();
      break;
    }
    case 'bench': {
      shadow(ctx, w, h - 12, 4);
      ctx.fillStyle = 'rgba(0, 0, 0, 0.35)';
      ctx.fillRect(-w / 2 + 6, -h / 2 + 10, 5, h - 14);
      ctx.fillRect(w / 2 - 11, -h / 2 + 10, 5, h - 14);
      ctx.fillStyle = c;
      for (let i = 0; i < 3; i++) {
        roundRectPath(ctx, -w / 2, -h / 2 + 8 + i * 9, w, 7, 2);
        ctx.fill();
      }
      ctx.fillStyle = a;
      ctx.fillRect(-w / 2 + 4, -h / 2 + 9, w - 8, 1.5);
      break;
    }
    case 'bookshelf': {
      shadow(ctx, w, h, 4);
      ctx.fillStyle = c;
      roundRectPath(ctx, -w / 2, -h / 2, w, h, 4);
      ctx.fill();
      ctx.fillStyle = 'rgba(0, 0, 0, 0.35)';
      ctx.fillRect(-w / 2 + 4, -h / 2 + 4, w - 8, h / 2 - 6);
      ctx.fillRect(-w / 2 + 4, 2, w - 8, h / 2 - 6);
      const spineW = 6;
      for (let shelf = 0; shelf < 2; shelf++) {
        const top = shelf === 0 ? -h / 2 + 5 : 3;
        const bh = h / 2 - 8;
        for (let i = 0, x = -w / 2 + 6; x + spineW < w / 2 - 4; i++, x += spineW + 1) {
          const k = (i * 7 + shelf * 3 + seed) % 6;
          if (k === 5) continue;
          ctx.fillStyle = k === 0 ? a : BOOK_COLORS[k % BOOK_COLORS.length]!;
          ctx.fillRect(x, top + (k % 2) * 2, spineW, bh - (k % 2) * 2);
        }
      }
      break;
    }
    case 'plant': {
      ctx.fillStyle = 'rgba(30, 16, 8, 0.3)';
      ctx.beginPath();
      ctx.ellipse(2, 8, 13, 9, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = a;
      roundRectPath(ctx, -10, 0, 20, 15, 4);
      ctx.fill();
      ctx.fillStyle = c;
      const sway = Math.sin(time * 0.0015 + seed) * 1.5;
      for (let i = 0; i < 5; i++) {
        const ang = (i / 5) * Math.PI * 2 - Math.PI / 2;
        ctx.beginPath();
        ctx.ellipse(Math.cos(ang) * 9 + sway, Math.sin(ang) * 7 - 6, 8, 5, ang, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.fillStyle = 'rgba(255, 255, 255, 0.18)';
      ctx.beginPath();
      ctx.arc(-3 + sway, -9, 3, 0, Math.PI * 2);
      ctx.fill();
      break;
    }
    case 'table': {
      shadow(ctx, w - 8, h - 8, 12);
      ctx.fillStyle = c;
      roundRectPath(ctx, -w / 2 + 4, -h / 2 + 4, w - 8, h - 8, 12);
      ctx.fill();
      ctx.strokeStyle = 'rgba(0, 0, 0, 0.18)';
      ctx.lineWidth = 1;
      for (let y = -h / 2 + 16; y < h / 2 - 8; y += 12) {
        ctx.beginPath();
        ctx.moveTo(-w / 2 + 10, y);
        ctx.lineTo(w / 2 - 10, y);
        ctx.stroke();
      }
      ctx.fillStyle = a;
      roundRectPath(ctx, -12, -h / 2 + 8, 24, h - 16, 4);
      ctx.fill();
      ctx.fillStyle = '#fef9c3';
      ctx.beginPath();
      ctx.arc(0, 0, 6, 0, Math.PI * 2);
      ctx.fill();
      break;
    }
    case 'lamp': {
      const glow = 0.18 + 0.06 * Math.sin(time * 0.003 + seed);
      ctx.fillStyle = `rgba(253, 224, 71, ${glow})`;
      ctx.beginPath();
      ctx.arc(0, 0, 30, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = 'rgba(30, 16, 8, 0.35)';
      ctx.beginPath();
      ctx.arc(2, 4, 12, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = a;
      ctx.beginPath();
      ctx.arc(0, 0, 13, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = c;
      ctx.beginPath();
      ctx.arc(0, 0, 9, 0, Math.PI * 2);
      ctx.fill();
      break;
    }
    case 'rug': {
      ctx.fillStyle = c;
      roundRectPath(ctx, -w / 2, -h / 2, w, h, 14);
      ctx.fill();
      ctx.strokeStyle = a;
      ctx.lineWidth = 3;
      roundRectPath(ctx, -w / 2 + 8, -h / 2 + 8, w - 16, h - 16, 9);
      ctx.stroke();
      ctx.fillStyle = a;
      for (let i = -1; i <= 1; i++) {
        ctx.beginPath();
        ctx.moveTo(i * 36, -12);
        ctx.lineTo(i * 36 + 12, 0);
        ctx.lineTo(i * 36, 12);
        ctx.lineTo(i * 36 - 12, 0);
        ctx.closePath();
        ctx.fill();
      }
      break;
    }
    case 'bed': {
      shadow(ctx, w, h, 8);
      ctx.fillStyle = '#7c4a2d';
      roundRectPath(ctx, -w / 2, -h / 2, w, h, 8);
      ctx.fill();
      ctx.fillStyle = c;
      roundRectPath(ctx, -w / 2 + 5, -h / 2 + 10, w - 10, h - 15, 6);
      ctx.fill();
      ctx.fillStyle = '#ffffff';
      roundRectPath(ctx, -w / 2 + 10, -h / 2 + 14, w / 2 - 14, 18, 6);
      ctx.fill();
      roundRectPath(ctx, 4, -h / 2 + 14, w / 2 - 14, 18, 6);
      ctx.fill();
      ctx.fillStyle = a;
      roundRectPath(ctx, -w / 2 + 5, -h / 2 + 42, w - 10, h - 47, 6);
      ctx.fill();
      ctx.fillStyle = 'rgba(255, 255, 255, 0.2)';
      ctx.fillRect(-w / 2 + 5, -h / 2 + 42, w - 10, 4);
      break;
    }
    case 'lantern-string': {
      ctx.strokeStyle = '#3f2219';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.moveTo(-w / 2, -6);
      ctx.quadraticCurveTo(0, 14, w / 2, -6);
      ctx.stroke();
      for (let i = 0; i < 5; i++) {
        const t = (i + 0.5) / 5;
        const x = -w / 2 + t * w;
        const y = -6 + 20 * t * (1 - t) * 2 - 1;
        const flicker = 0.25 + 0.1 * Math.sin(time * 0.004 + i * 1.7 + seed);
        const col = i % 2 === 0 ? c : a;
        ctx.fillStyle = `rgba(253, 224, 71, ${flicker})`;
        ctx.beginPath();
        ctx.arc(x, y + 4, 11, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = col;
        roundRectPath(ctx, x - 5, y, 10, 12, 4);
        ctx.fill();
      }
      break;
    }
    case 'fireplace': {
      shadow(ctx, w, h, 6);
      ctx.fillStyle = c;
      roundRectPath(ctx, -w / 2, -h / 2, w, h, 6);
      ctx.fill();
      ctx.strokeStyle = 'rgba(0, 0, 0, 0.25)';
      ctx.lineWidth = 1;
      for (let x = -w / 2 + 14; x < w / 2; x += 14) {
        ctx.beginPath();
        ctx.moveTo(x, -h / 2 + 2);
        ctx.lineTo(x, -h / 2 + 8);
        ctx.stroke();
      }
      ctx.fillStyle = '#1c1917';
      roundRectPath(ctx, -w / 4 - 4, -h / 2 + 10, w / 2 + 8, h - 14, 8);
      ctx.fill();
      for (let i = 0; i < 3; i++) {
        const fh = 12 + 5 * Math.sin(time * 0.009 + i * 2.1 + seed);
        ctx.fillStyle = i === 1 ? '#fde047' : a;
        ctx.beginPath();
        ctx.moveTo(-12 + i * 12 - 6, h / 2 - 6);
        ctx.quadraticCurveTo(-12 + i * 12, h / 2 - 6 - fh * 1.6, -12 + i * 12 + 6, h / 2 - 6);
        ctx.closePath();
        ctx.fill();
      }
      break;
    }
    case 'aquarium': {
      shadow(ctx, w, h, 5);
      ctx.fillStyle = '#292524';
      roundRectPath(ctx, -w / 2, -h / 2, w, h, 5);
      ctx.fill();
      ctx.fillStyle = c;
      roundRectPath(ctx, -w / 2 + 3, -h / 2 + 3, w - 6, h - 6, 3);
      ctx.fill();
      ctx.fillStyle = a;
      ctx.globalAlpha = 0.35;
      ctx.fillRect(-w / 2 + 3, -h / 2 + 3, w - 6, 6);
      ctx.globalAlpha = 1;
      for (let i = 0; i < 2; i++) {
        const fx = Math.sin(time * 0.0012 + i * 2.4 + seed) * (w / 2 - 14);
        const fy = i === 0 ? -4 : 6;
        const dir = Math.cos(time * 0.0012 + i * 2.4 + seed) >= 0 ? 1 : -1;
        ctx.fillStyle = i === 0 ? '#fb923c' : '#fde047';
        ctx.beginPath();
        ctx.ellipse(fx, fy, 5, 3, 0, 0, Math.PI * 2);
        ctx.moveTo(fx - dir * 4, fy);
        ctx.lineTo(fx - dir * 9, fy - 3);
        ctx.lineTo(fx - dir * 9, fy + 3);
        ctx.fill();
      }
      ctx.fillStyle = 'rgba(255, 255, 255, 0.5)';
      const by = ((time * 0.02 + seed * 7) % (h - 10)) - (h - 10) / 2;
      ctx.beginPath();
      ctx.arc(w / 2 - 12, -by, 1.6, 0, Math.PI * 2);
      ctx.fill();
      break;
    }
    case 'record-player': {
      shadow(ctx, w - 4, h - 4, 5);
      ctx.fillStyle = c;
      roundRectPath(ctx, -w / 2 + 2, -h / 2 + 2, w - 4, h - 4, 5);
      ctx.fill();
      ctx.fillStyle = '#0c0a09';
      ctx.beginPath();
      ctx.arc(-2, 1, 14, 0, Math.PI * 2);
      ctx.fill();
      ctx.save();
      ctx.translate(-2, 1);
      ctx.rotate(time * 0.004);
      ctx.fillStyle = a;
      ctx.beginPath();
      ctx.arc(0, 0, 5, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#0c0a09';
      ctx.fillRect(1, -1, 3, 2);
      ctx.restore();
      ctx.strokeStyle = '#d6d3d1';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(w / 2 - 6, -h / 2 + 6);
      ctx.lineTo(6, 2);
      ctx.stroke();
      break;
    }
  }
}

export function drawLoftItem(
  ctx: CanvasRenderingContext2D,
  itemId: string,
  gx: number,
  gy: number,
  rot: number,
  time: number,
  seed: number
): LoftItemDef | null {
  const def = getLoftItemDef(itemId);
  if (!def) return null;
  // Inline footprint (odd rot swaps w/h): this runs per item per frame
  const w = rot % 2 ? def.h : def.w;
  const h = rot % 2 ? def.w : def.h;
  ctx.save();
  ctx.translate((gx + w / 2) * LOFT_TILE, (gy + h / 2) * LOFT_TILE);
  ctx.rotate((rot * Math.PI) / 2);
  drawItemShape(ctx, def, def.w * LOFT_TILE, def.h * LOFT_TILE, time, seed);
  ctx.restore();
  return def;
}

function footprintRect(
  ctx: CanvasRenderingContext2D,
  def: GridItemDef,
  gx: number,
  gy: number,
  rot: number
): void {
  // Inline footprint (odd rot swaps w/h): this runs per item per frame
  const w = rot % 2 ? def.h : def.w;
  const h = rot % 2 ? def.w : def.h;
  roundRectPath(ctx, gx * LOFT_TILE + 1, gy * LOFT_TILE + 1, w * LOFT_TILE - 2, h * LOFT_TILE - 2, 6);
}

// Rugs lie flat, string lights hang overhead, everything else draws back-to-front by row
function layerOf(itemId: string): number {
  return itemId === 'rug' || itemId.startsWith('rug-') ? 0 : itemId === 'lantern-string' ? 2 : 1;
}

/** `draw` renders one item of the shared catalog (loft art or club art) */
export function drawLoftFurniture(
  ctx: CanvasRenderingContext2D,
  view: LoftDrawView,
  time: number,
  draw: GridItemDrawer = drawLoftItem
): void {
  const layout = view.layout;
  if (view.editing) drawDecorGrid(ctx, view.grid);

  for (let layer = 0; layer < 3; layer++) {
    for (let gy = 0; gy < LOFT_GRID_ROWS; gy++) {
      if (layer !== 1 && gy > 0) break;
      for (let i = 0; i < layout.length; i++) {
        if (i === view.liftedIndex) continue;
        const item = layout[i]!;
        if (layerOf(item.itemId) !== layer || (layer === 1 && item.gy !== gy)) continue;
        draw(ctx, item.itemId, item.gx, item.gy, item.rot, time, i);
      }
    }
  }

  drawGridEditOverlay(ctx, view, time, draw);
}

export type GridItemDrawer = (
  ctx: CanvasRenderingContext2D,
  itemId: string,
  gx: number,
  gy: number,
  rot: number,
  time: number,
  seed: number
) => GridItemDef | null | undefined;

/** Edit mode only: hover outline and the held-item ghost */
export function drawGridEditOverlay(
  ctx: CanvasRenderingContext2D,
  view: LoftDrawView,
  time: number,
  draw: GridItemDrawer
): void {
  if (!view.editing) return;
  const layout = view.layout;

  if (view.hoveredIndex >= 0 && view.hoveredIndex !== view.liftedIndex) {
    const item = layout[view.hoveredIndex];
    const def = item ? view.grid.getDef(item.itemId) : undefined;
    if (item && def) {
      ctx.save();
      ctx.strokeStyle = '#fef3c7';
      ctx.lineWidth = 2;
      ctx.setLineDash(HOVER_DASH);
      footprintRect(ctx, def, item.gx, item.gy, item.rot);
      ctx.stroke();
      ctx.restore();
    }
  }

  if (view.ghostItemId) {
    ctx.save();
    ctx.globalAlpha = 0.7;
    const def = draw(ctx, view.ghostItemId, view.ghostGx, view.ghostGy, view.ghostRot, time, 0);
    ctx.globalAlpha = 1;
    if (def) {
      ctx.fillStyle = view.ghostValid ? 'rgba(52, 211, 153, 0.22)' : 'rgba(244, 63, 94, 0.3)';
      ctx.strokeStyle = view.ghostValid ? '#34d399' : '#f43f5e';
      ctx.lineWidth = 2;
      footprintRect(ctx, def, view.ghostGx, view.ghostGy, view.ghostRot);
      ctx.fill();
      ctx.stroke();
    }
    ctx.restore();
  }
}

/** Catalog tile art: the item fitted into a size×size box */
export function drawLoftItemPreview(ctx: CanvasRenderingContext2D, itemId: string, size: number): void {
  const def = getLoftItemDef(itemId);
  if (!def) return;
  const W = def.w * LOFT_TILE;
  const H = def.h * LOFT_TILE;
  const scale = size / Math.max(W, H);
  ctx.save();
  ctx.translate(size / 2, size / 2);
  ctx.scale(scale, scale);
  drawItemShape(ctx, def, W, H, 0, 0);
  ctx.restore();
}
