import type { DecorKind } from '@shared/decor';
import { MapObjectSchema, PROP_KINDS, type MapFile, type MapObject } from '@shared/mapSchema';
import { layerOf, type LayerId } from './mapGeometry';
import { translate } from './mapEdit';

type Kind = MapObject['kind'];

/**
 * Starting shape per kind for "Add" (#250), centred on (0, 0) and moved to the drop point.
 * The single `spawn` is not addable: a room has exactly one.
 */
const TEMPLATES: { [K in Exclude<Kind, 'spawn'>]: Omit<Extract<MapObject, { kind: K }>, 'id'> } = {
  zone: { kind: 'zone', label: 'Zone', x: -100, y: -60, width: 200, height: 120, accent: '#38bdf8' },
  'obstacle-circle': { kind: 'obstacle-circle', x: 0, y: 0, radius: 30 },
  'obstacle-rect': { kind: 'obstacle-rect', x: -40, y: -20, width: 80, height: 40 },
  portal: {
    kind: 'portal', label: 'Portal', targetRoomId: 'sunbeam-plaza', x: -22, y: -75, width: 44, height: 150,
    spawnX: 600, spawnY: 400, accent: '#a78bfa', edge: 'right',
  },
  prop: { kind: 'prop', propKind: PROP_KINDS[0], label: 'Prop', x: 0, y: 0, radius: 40 },
  'player-spawn': { kind: 'player-spawn', x: 0, y: 0 },
  'enemy-zone': { kind: 'enemy-zone', x: -120, y: -120, width: 240, height: 240 },
  'exit-gate': { kind: 'exit-gate', x: -20, y: -60, width: 40, height: 120 },
  pack: { kind: 'pack', zone: { x: -120, y: -120, width: 240, height: 240 }, trigger: { x: -200, y: -200, width: 400, height: 400 } },
  light: { kind: 'light', x: 0, y: 0 },
  merchant: { kind: 'merchant', x: 0, y: 0 },
  'cracked-wall': { kind: 'cracked-wall', x: -20, y: -80, width: 40, height: 160, lootX: -60, lootY: 0 },
  npc: { kind: 'npc', x: 0, y: 0, facing: 'down', waypoints: [], name: 'New NPC', avatarId: 'sprout', statusText: '', lines: ['Hi there!'], emotes: ['wave'] },
  'mob-spawn': { kind: 'mob-spawn', enemyId: 'grove-wisp', x: 0, y: 0 },
  decor: { kind: 'decor', decorKind: 'tree', x: 0, y: 0, params: {} },
};

export const ADDABLE_KINDS = Object.keys(TEMPLATES) as Array<Exclude<Kind, 'spawn'>>;
export const kindsInLayer = (layer: LayerId) => ADDABLE_KINDS.filter((k) => layerOf({ kind: k } as MapObject) === layer);

/** `base`, or `base-2`, `base-3`... whichever is free in the map. */
export function freeId(map: MapFile, base: string): string {
  const taken = new Set(map.objects.map((o) => o.id));
  if (!taken.has(base)) return base;
  const stem = base.replace(/-\d+$/, '');
  for (let n = 2; ; n++) if (!taken.has(`${stem}-${n}`)) return `${stem}-${n}`;
}

export function newObject(map: MapFile, kind: Exclude<Kind, 'spawn'>, x: number, y: number): MapObject {
  const obj = MapObjectSchema.parse({ ...TEMPLATES[kind], id: freeId(map, kind) });
  return translate(obj, Math.round(x), Math.round(y));
}

/** Decor of one kind with its default params (#253); the Add menu lists decor by kind. */
export function newDecor(map: MapFile, decorKind: DecorKind, x: number, y: number): MapObject {
  return MapObjectSchema.parse({ id: freeId(map, decorKind), kind: 'decor', decorKind, x: Math.round(x), y: Math.round(y), params: {} });
}

/** Copies with fresh ids, offset so they do not sit on the originals. */
export function cloneObjects(map: MapFile, objects: readonly MapObject[], dx: number, dy: number): MapObject[] {
  const out: MapObject[] = [];
  let scratch = map;
  for (const o of objects) {
    const copy = translate({ ...o, id: freeId(scratch, o.id) }, dx, dy);
    out.push(copy);
    scratch = { ...scratch, objects: [...scratch.objects, copy] };
  }
  return out;
}
