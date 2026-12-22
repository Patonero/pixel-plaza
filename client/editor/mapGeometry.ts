import { isDecorKind } from '@shared/decor';
import type { MapObject } from '@shared/mapSchema';
import { decorBounds } from '../world/decor';

/** Overlay layers in the editor (#248); each map object kind belongs to one. */
export const LAYERS = [
  { id: 'zones', label: 'Zones', color: '#38bdf8' },
  { id: 'obstacles', label: 'Colliders', color: '#f87171' },
  { id: 'portals', label: 'Portals', color: '#a78bfa' },
  { id: 'props', label: 'Props', color: '#fbbf24' },
  { id: 'spawns', label: 'Spawns', color: '#34d399' },
  { id: 'arena', label: 'Arena', color: '#fb923c' },
  { id: 'lights', label: 'Lights', color: '#fde68a' },
  { id: 'npcs', label: 'NPCs', color: '#f59e0b' },
  { id: 'mobs', label: 'Mobs', color: '#ef4444' },
  { id: 'decor', label: 'Decor', color: '#4ade80' },
] as const;
export type LayerId = (typeof LAYERS)[number]['id'];

const LAYER_OF: Record<MapObject['kind'], LayerId> = {
  zone: 'zones',
  'obstacle-circle': 'obstacles',
  'obstacle-rect': 'obstacles',
  portal: 'portals',
  prop: 'props',
  spawn: 'spawns',
  'player-spawn': 'spawns',
  'enemy-zone': 'arena',
  'exit-gate': 'arena',
  pack: 'arena',
  merchant: 'arena',
  'cracked-wall': 'arena',
  light: 'lights',
  npc: 'npcs',
  'mob-spawn': 'mobs',
  decor: 'decor',
};
export const layerOf = (o: MapObject): LayerId => LAYER_OF[o.kind];

/** Half size of the box drawn and hit-tested for point objects (spawns, lights, merchant). */
export const POINT_HALF = 10;

export interface Box {
  x: number;
  y: number;
  width: number;
  height: number;
}

export function objectBounds(o: MapObject): Box {
  switch (o.kind) {
    case 'obstacle-circle':
    case 'prop': {
      const r = Math.max(o.radius, POINT_HALF);
      return { x: o.x - r, y: o.y - r, width: r * 2, height: r * 2 };
    }
    case 'spawn':
    case 'player-spawn':
    case 'light':
    case 'merchant':
    case 'npc':
    case 'mob-spawn':
      return { x: o.x - POINT_HALF, y: o.y - POINT_HALF, width: POINT_HALF * 2, height: POINT_HALF * 2 };
    case 'decor': {
      if (!isDecorKind(o.decorKind)) return { x: o.x - POINT_HALF, y: o.y - POINT_HALF, width: POINT_HALF * 2, height: POINT_HALF * 2 };
      const b = decorBounds(o.decorKind, o.params);
      return { x: o.x + b.x, y: o.y + b.y, width: b.width, height: b.height };
    }
    case 'pack': {
      const x = Math.min(o.zone.x, o.trigger.x);
      const y = Math.min(o.zone.y, o.trigger.y);
      return {
        x,
        y,
        width: Math.max(o.zone.x + o.zone.width, o.trigger.x + o.trigger.width) - x,
        height: Math.max(o.zone.y + o.zone.height, o.trigger.y + o.trigger.height) - y,
      };
    }
    default:
      return { x: o.x, y: o.y, width: o.width, height: o.height };
  }
}

/** Every object under the point (bounds grown by tol), smallest first, so a prop wins over the zone it sits in. */
export function hitAll(objects: readonly MapObject[], x: number, y: number, layers: ReadonlySet<LayerId>, tol = 0): MapObject[] {
  const hits: Array<{ o: MapObject; area: number }> = [];
  for (const o of objects) {
    if (!layers.has(layerOf(o))) continue;
    const b = objectBounds(o);
    if (x < b.x - tol || y < b.y - tol || x > b.x + b.width + tol || y > b.y + b.height + tol) continue;
    hits.push({ o, area: b.width * b.height });
  }
  return hits.sort((a, b) => a.area - b.area).map((h) => h.o);
}

export const hitTest = (objects: readonly MapObject[], x: number, y: number, layers: ReadonlySet<LayerId>, tol = 0): MapObject | null =>
  hitAll(objects, x, y, layers, tol)[0] ?? null;

/** screen = (world - camera) * zoom */
export interface Camera {
  x: number;
  y: number;
  zoom: number;
}

export const ZOOM_STEPS = [0.25, 0.35, 0.5, 0.7, 1, 1.4, 2, 2.8, 4] as const;
const FIT_MARGIN = 0.95;

export const toWorld = (cam: Camera, sx: number, sy: number) => ({ x: sx / cam.zoom + cam.x, y: sy / cam.zoom + cam.y });

/** Next zoom step in or out, keeping the world point under the cursor fixed. */
export function zoomAt(cam: Camera, sx: number, sy: number, zoomIn: boolean): Camera {
  const steps = ZOOM_STEPS as readonly number[];
  const next = zoomIn ? steps.find((z) => z > cam.zoom + 1e-6) : [...steps].reverse().find((z) => z < cam.zoom - 1e-6);
  if (next === undefined) return cam;
  const w = toWorld(cam, sx, sy);
  return { x: w.x - sx / next, y: w.y - sy / next, zoom: next };
}

/** Whole room centred in the viewport; may sit between steps. */
export function fitRoom(width: number, height: number, viewW: number, viewH: number): Camera {
  const zoom = Math.min(viewW / width, viewH / height) * FIT_MARGIN;
  return { x: width / 2 - viewW / 2 / zoom, y: height / 2 - viewH / 2 / zoom, zoom };
}
