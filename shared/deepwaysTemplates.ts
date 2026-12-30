/**
 * Deepways room template pool (#382). Each entry is a raw map file plus the roles and families it serves.
 * Add a room: append an entry to TEMPLATE_ENTRIES (a JSON map import or a built map). Its id must start with `dw-`;
 * its doors are its `exit-gate` objects with a `side`. A stairs room needs one exit gate without a side: the stairs.
 */
import { DEEPWAYS_ROLES, DOOR_E, DOOR_N, DOOR_S, DOOR_W, generateDeepway, type DeepwaysDungeon, type DeepwaysRole, type DeepwaysTemplate } from './deepwaysGenerator.js';
import type { FamilyId, KeywordTriple } from './keywords.js';
import { CRYPT_TEMPLATE_ENTRIES } from './deepwaysTemplatesCrypt.js';
import { DOOR_SIDES, MapFile, toRoomDefinition } from './mapSchema.js';
import { registerRoomTemplate, type RuntimeRoomId } from './world.js';

export interface DeepwaysTemplateEntry {
  /** Raw map file JSON (id `dw-...`) */
  map: unknown;
  roles: readonly DeepwaysRole[];
  /** Empty = generic, any family */
  families: readonly FamilyId[];
}

const ROLE_NAMES: Record<DeepwaysRole, string> = {
  start: 'Deepway Landing',
  combat: 'Deepway Hall',
  ambush: 'Deepway Snare',
  treasure: 'Deepway Vault',
  rest: 'Deepway Alcove',
  stairs: 'Deepway Stair',
  idol: 'Lantern Idol',
};

/** Generic 4-door crypt room, 1200x800. Doors sit in the wall padding; N and S sit right of centre, clear of the top strip and the hotbar. */
function genericCryptRoom(role: DeepwaysRole): DeepwaysTemplateEntry {
  const id = `dw-crypt-${role}`;
  const doors = {
    n: { x: 870, y: 16, width: 60, height: 44 },
    e: { x: 1140, y: 370, width: 44, height: 60 },
    s: { x: 870, y: 740, width: 60, height: 44 },
    w: { x: 16, y: 370, width: 44, height: 60 },
  };
  const quadrants = [
    { x: 160, y: 160, width: 240, height: 140 },
    { x: 800, y: 160, width: 240, height: 140 },
    { x: 160, y: 500, width: 240, height: 140 },
    { x: 800, y: 500, width: 240, height: 140 },
  ];
  const zones = role === 'idol' ? [{ x: 450, y: 160, width: 300, height: 140 }] : quadrants;
  // Wisp Circle spots (#384): clear of the spawn, the pillars and the door landings
  const circles = role === 'combat' || role === 'ambush' ? [[240, 400], [960, 400], [600, 230]] : [];
  return {
    roles: [role],
    families: [],
    map: {
      formatVersion: 1,
      id,
      name: ROLE_NAMES[role],
      tagline: 'Deepways',
      backdropColor: '#0f172a',
      accentColor: '#38bdf8',
      mapPos: { col: 0, row: 0 },
      combatEnabled: true,
      instancedOnly: true,
      width: 1200,
      height: 800,
      objects: [
        { id: 'spawn', kind: 'spawn', x: 600, y: 500 },
        ...[[570, 480], [630, 480], [570, 525], [630, 525]].map(([x, y], i) => ({ id: `player-spawn-${i}`, kind: 'player-spawn', x, y })),
        ...zones.map((z, i) => ({ id: `enemy-zone-${i}`, kind: 'enemy-zone', ...z })),
        ...DOOR_SIDES.map((side) => ({ id: `door-${side}`, kind: 'exit-gate', side, ...doors[side] })),
        ...(role === 'stairs' ? [{ id: 'stairs', kind: 'exit-gate', x: 560, y: 300, width: 80, height: 80 }] : []),
        ...[[420, 300], [780, 300], [420, 620], [780, 620]].map(([x, y], i) => ({ id: `pillar-${i}`, kind: 'decor', decorKind: 'crypt-pillar', x, y, params: {} })),
        ...circles.map(([x, y], i) => ({ id: `circle-${i}`, kind: 'decor', decorKind: 'wisp-circle', x, y, params: {} })),
        ...[[200, 100], [1000, 100], [200, 700], [1000, 700]].map(([x, y], i) => ({ id: `light-${i}`, kind: 'light', x, y, flicker: true })),
        // The Lantern Idol's glow (#386)
        ...(role === 'idol' ? [{ id: 'light-idol', kind: 'light', x: 600, y: 250, color: '#fbbf24' }] : []),
      ],
    },
  };
}

const TEMPLATE_ENTRIES: DeepwaysTemplateEntry[] = [
  ...DEEPWAYS_ROLES.map(genericCryptRoom),
  ...CRYPT_TEMPLATE_ENTRIES,
];

const DOOR_BITS = [DOOR_N, DOOR_E, DOOR_S, DOOR_W];

const PARSED = TEMPLATE_ENTRIES.map((e) => {
  const map = MapFile.parse(e.map);
  if (!map.id.startsWith('dw-')) throw new Error(`deepways template ${map.id}: id must start with dw-`);
  let doors = 0;
  for (const o of map.objects) if (o.kind === 'exit-gate' && o.side) doors |= DOOR_BITS[DOOR_SIDES.indexOf(o.side)]!;
  return { map, template: { id: map.id, doors, roles: e.roles, families: e.families } };
});

/** Parsed maps by template id */
export const DEEPWAYS_TEMPLATE_MAPS: ReadonlyMap<string, MapFile> = new Map(PARSED.map((p) => [p.map.id, p.map]));

/** The generator's pool */
export const DEEPWAYS_TEMPLATES: DeepwaysTemplate[] = PARSED.map((p) => p.template);

/** The Deepways dungeon of a triple from this pool; null when the triple is invalid. */
export const deepwaysDungeon = (triple: KeywordTriple): DeepwaysDungeon | null => generateDeepway(triple, DEEPWAYS_TEMPLATES);

/** Registers a template (#378 rule: right before a slot plays it) and returns its raw map for the client map_update. */
export function useDeepwaysTemplate(id: RuntimeRoomId): MapFile {
  const map = DEEPWAYS_TEMPLATE_MAPS.get(id);
  if (!map) throw new Error(`unknown deepways template ${id}`);
  registerRoomTemplate(toRoomDefinition(map));
  return map;
}
