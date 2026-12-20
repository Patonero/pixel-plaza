import { CLUB_DECOR_SLOTS } from './clubs.js';
import type { DungeonRunState, RoomEventMarker, RunDoor } from './combat.js';
import type { LightingPreset, RoomKind } from './dungeons.js';
import { HOME_LOFT_ROOM_DEFINITION } from './lofts.js';

export const WORLD_WIDTH = 1200;
export const WORLD_HEIGHT = 800;
export const WORLD_PADDING = 36;
export const PLAYER_RADIUS = 16;
/** Two avatars side by side on the 76px plaza bench art */
const BENCH_SEAT_OFFSETS = [-18, 18] as const;
export const PLAYER_SPEED = 195; // pixels per second
export const PROXIMITY_CHAT_RADIUS = 260; // pixels for Nearby chat mode

export const ROOM_IDS = [
  'sunbeam-plaza',
  'rooftop-lounge',
  'cozy-library',
  'harbor-boardwalk',
  'lantern-market',
  'whispering-meadow',
  'lantern-grove',
] as const;

export type RoomId = (typeof ROOM_IDS)[number];
// Dungeon arena registry: one entry per DUNGEON_ROOM_DEFINITIONS layout (#122)
export const DUNGEON_ARENA_IDS = [
  'sunken-crypt',
  'eclipse-sanctum',
  'crypt-intro',
  'crypt-hall-a',
  'crypt-hall-b',
  'crypt-hall-c',
  'crypt-twist',
  'crypt-rest',
  'crypt-elite',
  'crypt-expanse',
  'sanctum-intro',
  'sanctum-hall-a',
  'sanctum-hall-b',
  'sanctum-hall-c',
  'sanctum-twist',
  'sanctum-rest',
  'sanctum-elite',
  'sanctum-expanse',
] as const;
export type DungeonArenaId = (typeof DUNGEON_ARENA_IDS)[number];
export type RoomTemplateId = RoomId | DungeonArenaId | 'club-lounge' | 'home-loft';

export function isDungeonArenaId(value: string): value is DungeonArenaId {
  return (DUNGEON_ARENA_IDS as readonly string[]).includes(value);
}

export type SeasonId = 'spring' | 'summer' | 'autumn' | 'winter';

export function getActiveSeason(date: Date = new Date()): SeasonId {
  const m = date.getMonth(); // 0-11
  if (m >= 2 && m <= 4) return 'spring';
  if (m >= 5 && m <= 7) return 'summer';
  if (m >= 8 && m <= 10) return 'autumn';
  return 'winter';
}

export interface ZoneDefinition {
  id: string;
  label: string;
  x: number;
  y: number;
  width: number;
  height: number;
  accent: string;
}

export interface CircleObstacle {
  kind: 'circle';
  id: string;
  x: number;
  y: number;
  radius: number;
}

export interface RectObstacle {
  kind: 'rect';
  id: string;
  x: number;
  y: number;
  width: number;
  height: number;
}

export type Obstacle = CircleObstacle | RectObstacle;

export interface PortalDefinition {
  id: string;
  label: string;
  targetRoomId: RoomId;
  x: number;
  y: number;
  width: number;
  height: number;
  spawnX: number;
  spawnY: number;
  accent: string;
  edge: 'top' | 'bottom' | 'left' | 'right';
}

export type PropKind =
  | 'seat'
  | 'jukebox'
  | 'arcade'
  | 'landmark'
  | 'guestbook'
  | 'wish_fountain'
  | 'market_mat'
  | 'fishing_spot'
  | 'forage_spot'
  | 'planter_box'
  | 'museum_case'
  | 'brew_station'
  | 'jam_circle'
  | 'tabletop'
  | 'sketch_easel'
  | 'tile_flip'
  | 'dungeon_gate'
  | 'dungeon_campfire'
  | 'dungeon_merchant'
  | 'club_decor_slot'
  | 'club_hearth'
  | 'armory';

export interface InteractiveProp {
  id: string;
  kind: PropKind;
  label: string;
  x: number;
  y: number;
  radius: number;
  seatX?: number;
  seatY?: number;
  seatFacing?: 'up' | 'down' | 'left' | 'right';
  /** Extra seats: offsets from seatX/seatY across the facing axis (benches, #190) */
  seatOffsets?: readonly number[];
  loreLine?: string;
  arcadeGameId?: 'star-catch' | 'meteor-dodge' | 'synth-tap';
  tabletopGame?: 'connect4' | 'card-duel';
}

export interface ArenaRect {
  x: number;
  y: number;
  width: number;
  height: number;
}

/** Anchors a dungeon run uses when it swaps this layout in (#122). */
export interface ArenaLayout {
  playerSpawns: readonly WorldPoint[];
  enemyZones: readonly ArenaRect[];
  /**
   * East exit doors (#164): door i leads to column i of the next map row. Colliders while the room is locked,
   * and always for a door with no node behind it; walking into an open door votes for it.
   */
  exitGates: readonly RectObstacle[];
  /** Rest-room merchant stand (#128). */
  merchantSpot?: WorldPoint;
  /** Breakable wall closing a west alcove; loot spawns at `loot` when it breaks (#162). */
  crackedWall?: { wall: RectObstacle; loot: WorldPoint };
  /**
   * Trigger packs (#168): wave i spawns in packs[i].zone when a player enters packs[i].trigger; the room clears
   * once every pack is out and dead. A reached trigger is a bleedout checkpoint.
   */
  packs?: readonly ArenaPack[];
  /** Lit landmarks: fixed light sources in dark rooms (#168). */
  lights?: readonly WorldPoint[];
}

export interface ArenaPack {
  zone: ArenaRect;
  trigger: ArenaRect;
}

export interface RoomDefinition {
  id: RoomTemplateId;
  name: string;
  tagline: string;
  backdropColor: string;
  accentColor: string;
  mapPos: { col: number; row: number };
  outdoor?: boolean;
  combatEnabled?: boolean;
  instancedOnly?: boolean;
  /** World size in px; defaults to WORLD_WIDTH x WORLD_HEIGHT */
  width?: number;
  height?: number;
  defaultSpawn: { x: number; y: number };
  zones: readonly ZoneDefinition[];
  obstacles: readonly Obstacle[];
  portals: readonly PortalDefinition[];
  props: readonly InteractiveProp[];
  arena?: ArenaLayout;
}

export const PLAZA_ZONES: readonly ZoneDefinition[] = [
  {
    id: 'cafe',
    label: 'Café Terrace',
    x: 90,
    y: 75,
    width: 310,
    height: 210,
    accent: '#fb7185',
  },
  {
    id: 'sakura',
    label: 'Sakura Park',
    x: 800,
    y: 75,
    width: 310,
    height: 220,
    accent: '#f472b6',
  },
  {
    id: 'fountain',
    label: 'Sunbeam Fountain',
    x: 470,
    y: 280,
    width: 260,
    height: 240,
    accent: '#38bdf8',
  },
  {
    id: 'campfire',
    label: 'Campfire Circle',
    x: 105,
    y: 515,
    width: 300,
    height: 210,
    accent: '#f59e0b',
  },
  {
    id: 'arcade',
    label: 'Arcade Nook',
    x: 800,
    y: 515,
    width: 310,
    height: 210,
    accent: '#a855f7',
  },
] as const;

export const PLAZA_OBSTACLES: readonly Obstacle[] = [
  { kind: 'circle', id: 'fountain-basin', x: 600, y: 400, radius: 58 },
  { kind: 'circle', id: 'campfire-pit', x: 255, y: 620, radius: 30 },
  { kind: 'rect', id: 'cafe-counter', x: 118, y: 95, width: 175, height: 52 },
  { kind: 'circle', id: 'cafe-table-1', x: 335, y: 175, radius: 22 },
  { kind: 'circle', id: 'cafe-table-2', x: 245, y: 225, radius: 22 },
  { kind: 'circle', id: 'sakura-tree-1', x: 855, y: 145, radius: 26 },
  { kind: 'circle', id: 'sakura-tree-2', x: 1035, y: 135, radius: 26 },
  { kind: 'circle', id: 'sakura-tree-3', x: 1050, y: 245, radius: 24 },
  { kind: 'rect', id: 'arcade-cabinets', x: 845, y: 535, width: 220, height: 48 },
];

export const ROOM_DEFINITIONS: Record<RoomId, RoomDefinition> = {
  'sunbeam-plaza': {
    id: 'sunbeam-plaza',
    name: 'Sunbeam Plaza',
    tagline: 'Sunny town square',
    backdropColor: '#2d5738',
    accentColor: '#4ade80',
    mapPos: { col: 1, row: 1 },
    outdoor: true,
    defaultSpawn: { x: 600, y: 520 },
    zones: PLAZA_ZONES,
    obstacles: PLAZA_OBSTACLES,
    portals: [
      {
        id: 'plaza-to-library',
        label: 'Cozy Library →',
        targetRoomId: 'cozy-library',
        x: 1148,
        y: 400,
        width: 44,
        height: 150,
        spawnX: 118,
        spawnY: 400,
        accent: '#f59e0b',
        edge: 'right',
      },
      {
        id: 'plaza-to-harbor',
        label: '← Harbor Boardwalk',
        targetRoomId: 'harbor-boardwalk',
        x: 52,
        y: 400,
        width: 44,
        height: 150,
        spawnX: 1082,
        spawnY: 400,
        accent: '#38bdf8',
        edge: 'left',
      },
      {
        id: 'plaza-to-market',
        label: '↓ Lantern Market',
        targetRoomId: 'lantern-market',
        x: 600,
        y: 716,
        width: 150,
        height: 44,
        spawnX: 600,
        spawnY: 132,
        accent: '#fb923c',
        edge: 'bottom',
      },
    ],
    props: [
      {
        id: 'fountain-wish',
        kind: 'wish_fountain',
        label: 'Sunbeam Fountain',
        x: 600,
        y: 472,
        radius: 68,
      },
      {
        id: 'plaza-tile-flip',
        kind: 'tile_flip',
        label: 'Tile-Flip Gate',
        x: 600,
        y: 318,
        radius: 64,
      },
      {
        id: 'fountain-plaque',
        kind: 'landmark',
        label: 'Fountain Plaque',
        x: 666,
        y: 400,
        radius: 58,
        loreLine: 'Built over the town’s first campfire.',
      },
      {
        id: 'plaza-fountain-fish',
        kind: 'fishing_spot',
        label: 'Fountain Rim',
        x: 534,
        y: 400,
        radius: 66,
      },
      {
        id: 'sakura-forage',
        kind: 'forage_spot',
        label: 'Sakura Petals',
        x: 918,
        y: 122,
        radius: 58,
      },
      {
        id: 'sakura-planter',
        kind: 'planter_box',
        label: 'Sakura Planter',
        x: 992,
        y: 238,
        radius: 60,
      },
      {
        id: 'plaza-sketch-easel',
        kind: 'sketch_easel',
        label: 'Sketch Easel',
        x: 835,
        y: 252,
        radius: 72,
      },
      {
        id: 'plaza-guestbook',
        kind: 'guestbook',
        label: 'Plaza Guestbook',
        x: 382,
        y: 256,
        radius: 66,
      },
      {
        id: 'plaza-armory',
        kind: 'armory',
        label: 'Armory',
        x: 470,
        y: 150,
        radius: 64,
      },
      {
        id: 'sakura-bench',
        kind: 'seat',
        label: 'Sakura Bench',
        x: 950,
        y: 174,
        radius: 68,
        seatX: 950,
        seatY: 168,
        seatFacing: 'down',
        seatOffsets: BENCH_SEAT_OFFSETS,
      },
      {
        id: 'campfire-log-left',
        kind: 'seat',
        label: 'Campfire Log',
        x: 191,
        y: 610,
        radius: 56,
        seatX: 191,
        seatY: 608,
        seatFacing: 'right',
      },
      {
        id: 'campfire-log-right',
        kind: 'seat',
        label: 'Campfire Log',
        x: 319,
        y: 612,
        radius: 56,
        seatX: 319,
        seatY: 610,
        seatFacing: 'left',
      },
      {
        id: 'campfire-log-south',
        kind: 'seat',
        label: 'Campfire Log',
        x: 255,
        y: 684,
        radius: 56,
        seatX: 255,
        seatY: 680,
        seatFacing: 'up',
      },
      {
        id: 'cafe-brew-station',
        kind: 'brew_station',
        label: 'Café Brew Bar',
        x: 158,
        y: 168,
        radius: 74,
      },
      {
        id: 'cafe-jukebox',
        kind: 'jukebox',
        label: 'Café Jukebox',
        x: 232,
        y: 158,
        radius: 82,
      },
      {
        id: 'cafe-table-connect4',
        kind: 'tabletop',
        tabletopGame: 'connect4',
        label: 'Connect 4 Table',
        x: 335,
        y: 204,
        radius: 68,
      },
      {
        id: 'cafe-table-duel',
        kind: 'tabletop',
        tabletopGame: 'card-duel',
        label: 'Element Duel Table',
        x: 245,
        y: 254,
        radius: 68,
      },
      {
        id: 'campfire-jam-circle',
        kind: 'jam_circle',
        label: 'Campfire Jam',
        x: 255,
        y: 562,
        radius: 76,
      },
      {
        id: 'arcade-cabinet',
        kind: 'arcade',
        arcadeGameId: 'star-catch',
        label: 'Star Catch Arcade',
        x: 878,
        y: 590,
        radius: 78,
      },
      {
        id: 'arcade-meteor',
        kind: 'arcade',
        arcadeGameId: 'meteor-dodge',
        label: 'Meteor Dodge',
        x: 955,
        y: 590,
        radius: 78,
      },
      {
        id: 'arcade-synth',
        kind: 'arcade',
        arcadeGameId: 'synth-tap',
        label: 'Synth Tap',
        x: 1032,
        y: 590,
        radius: 78,
      },
    ],
  },
  'rooftop-lounge': {
    id: 'rooftop-lounge',
    name: 'Rooftop Lounge',
    tagline: 'Twilight skyline deck',
    backdropColor: '#0f172a',
    accentColor: '#818cf8',
    mapPos: { col: 2, row: 0 },
    outdoor: true,
    defaultSpawn: { x: 600, y: 560 },
    zones: [
      { id: 'dj-booth', label: 'Lo-Fi DJ Booth', x: 95, y: 90, width: 280, height: 190, accent: '#a855f7' },
      { id: 'skyline-sofas', label: 'Skyline Sofas', x: 800, y: 90, width: 300, height: 190, accent: '#38bdf8' },
      { id: 'stargaze-pool', label: 'Reflection Pool', x: 480, y: 275, width: 240, height: 220, accent: '#818cf8' },
      { id: 'lantern-bar', label: 'Lantern Bar', x: 100, y: 510, width: 280, height: 190, accent: '#f472b6' },
      { id: 'telescope-deck', label: 'Telescope Deck', x: 820, y: 510, width: 280, height: 190, accent: '#facc15' },
    ],
    obstacles: [
      { kind: 'circle', id: 'rooftop-pool', x: 600, y: 385, radius: 52 },
      { kind: 'rect', id: 'dj-console', x: 130, y: 115, width: 175, height: 50 },
      { kind: 'rect', id: 'skyline-couch', x: 845, y: 110, width: 210, height: 46 },
      { kind: 'rect', id: 'bar-counter', x: 130, y: 545, width: 165, height: 48 },
      { kind: 'circle', id: 'telescope-stand', x: 985, y: 590, radius: 26 },
    ],
    portals: [
      {
        id: 'rooftop-to-library',
        label: '↓ Cozy Library',
        targetRoomId: 'cozy-library',
        x: 600,
        y: 716,
        width: 150,
        height: 44,
        spawnX: 600,
        spawnY: 122,
        accent: '#f59e0b',
        edge: 'bottom',
      },
    ],
    props: [
      {
        id: 'rooftop-sofa',
        kind: 'seat',
        label: 'Skyline Sofa',
        x: 950,
        y: 162,
        radius: 78,
        seatX: 950,
        seatY: 146,
        seatFacing: 'down',
      },
      {
        id: 'rooftop-dj',
        kind: 'jukebox',
        label: 'Lo-Fi DJ Deck',
        x: 215,
        y: 174,
        radius: 98,
      },
      {
        id: 'rooftop-jam-deck',
        kind: 'jam_circle',
        label: 'Rooftop Jam Pad',
        x: 325,
        y: 178,
        radius: 78,
      },
      {
        id: 'rooftop-brew-bar',
        kind: 'brew_station',
        label: 'Lantern Brew Bar',
        x: 212,
        y: 612,
        radius: 78,
      },
      {
        id: 'rooftop-telescope',
        kind: 'landmark',
        label: 'Brass Telescope',
        x: 985,
        y: 590,
        radius: 68,
        loreLine: 'Aimed at the distant Eclipse Spire.',
      },
    ],
  },
  'cozy-library': {
    id: 'cozy-library',
    name: 'Cozy Library',
    tagline: 'Warm reading hall',
    backdropColor: '#261811',
    accentColor: '#f59e0b',
    mapPos: { col: 2, row: 1 },
    outdoor: false,
    defaultSpawn: { x: 240, y: 400 },
    zones: [
      { id: 'hearth', label: 'Hearth Nook', x: 110, y: 80, width: 280, height: 195, accent: '#f97316' },
      { id: 'stacks', label: 'Grand Stacks', x: 760, y: 80, width: 340, height: 210, accent: '#eab308' },
      { id: 'reading-rug', label: 'Reading Lounge', x: 460, y: 290, width: 280, height: 220, accent: '#fb7185' },
      { id: 'study-tables', label: 'Study Desks', x: 120, y: 525, width: 410, height: 190, accent: '#22c55e' },
      { id: 'tea-bar', label: 'Tea Corner', x: 830, y: 525, width: 270, height: 190, accent: '#f59e0b' },
    ],
    obstacles: [
      { kind: 'rect', id: 'fireplace', x: 150, y: 88, width: 160, height: 48 },
      { kind: 'rect', id: 'museum-case', x: 538, y: 153, width: 124, height: 44 },
      { kind: 'rect', id: 'bookshelf-1', x: 785, y: 98, width: 130, height: 42 },
      { kind: 'rect', id: 'bookshelf-2', x: 960, y: 98, width: 130, height: 42 },
      { kind: 'rect', id: 'bookshelf-3', x: 865, y: 205, width: 155, height: 42 },
      { kind: 'rect', id: 'study-desk-1', x: 155, y: 560, width: 130, height: 52 },
      { kind: 'rect', id: 'study-desk-2', x: 350, y: 560, width: 130, height: 52 },
      { kind: 'rect', id: 'tea-counter', x: 885, y: 558, width: 165, height: 50 },
    ],
    portals: [
      {
        id: 'library-to-rooftop',
        label: '↑ Rooftop Lounge',
        targetRoomId: 'rooftop-lounge',
        x: 600,
        y: 66,
        width: 150,
        height: 44,
        spawnX: 600,
        spawnY: 645,
        accent: '#818cf8',
        edge: 'top',
      },
      {
        id: 'library-to-plaza',
        label: '← Sunbeam Plaza',
        targetRoomId: 'sunbeam-plaza',
        x: 52,
        y: 400,
        width: 44,
        height: 150,
        spawnX: 1082,
        spawnY: 400,
        accent: '#4ade80',
        edge: 'left',
      },
      {
        id: 'library-to-meadow',
        label: 'Whispering Meadow →',
        targetRoomId: 'whispering-meadow',
        x: 1148,
        y: 400,
        width: 44,
        height: 150,
        spawnX: 118,
        spawnY: 400,
        accent: '#a3e635',
        edge: 'right',
      },
    ],
    props: [
      {
        id: 'library-reading-spot',
        kind: 'seat',
        label: 'Reading Rug',
        x: 600,
        y: 390,
        radius: 70,
        seatX: 600,
        seatY: 388,
        seatFacing: 'down',
      },
      {
        id: 'library-phonograph',
        kind: 'jukebox',
        label: 'Tea Phonograph',
        x: 965,
        y: 618,
        radius: 95,
      },
      {
        id: 'library-chronicle',
        kind: 'landmark',
        label: 'Town Chronicle',
        x: 230,
        y: 156,
        radius: 68,
        loreLine: 'Archive of rare town finds.',
      },
      {
        id: 'library-guestbook',
        kind: 'guestbook',
        label: 'Library Ledger',
        x: 420,
        y: 295,
        radius: 68,
      },
      {
        id: 'library-museum-case',
        kind: 'museum_case',
        label: 'Museum Display',
        x: 600,
        y: 175,
        radius: 76,
      },
    ],
  },
  'harbor-boardwalk': {
    id: 'harbor-boardwalk',
    name: 'Harbor Boardwalk',
    tagline: 'Sea breeze & pier',
    backdropColor: '#0c4a6e',
    accentColor: '#38bdf8',
    mapPos: { col: 0, row: 1 },
    outdoor: true,
    defaultSpawn: { x: 960, y: 400 },
    zones: [
      { id: 'lighthouse', label: 'Beacon Lighthouse', x: 95, y: 80, width: 250, height: 200, accent: '#facc15' },
      { id: 'fishing-pier', label: 'Sunset Pier', x: 95, y: 480, width: 410, height: 200, accent: '#38bdf8' },
      { id: 'dockside-deck', label: 'Boardwalk Promenade', x: 520, y: 240, width: 480, height: 320, accent: '#f59e0b' },
    ],
    obstacles: [
      { kind: 'circle', id: 'lighthouse-tower', x: 195, y: 165, radius: 52 },
      { kind: 'rect', id: 'harbor-crates', x: 760, y: 120, width: 140, height: 48 },
      { kind: 'rect', id: 'pier-water-south', x: 60, y: 690, width: 780, height: 80 },
      { kind: 'circle', id: 'tide-bell-post', x: 425, y: 555, radius: 22 },
    ],
    portals: [
      {
        id: 'harbor-to-plaza',
        label: 'Sunbeam Plaza →',
        targetRoomId: 'sunbeam-plaza',
        x: 1148,
        y: 400,
        width: 44,
        height: 150,
        spawnX: 118,
        spawnY: 400,
        accent: '#4ade80',
        edge: 'right',
      },
    ],
    props: [
      {
        id: 'harbor-pier-bench',
        kind: 'seat',
        label: 'Pier Bench',
        x: 245,
        y: 555,
        radius: 68,
        seatX: 245,
        seatY: 550,
        seatFacing: 'down',
        seatOffsets: BENCH_SEAT_OFFSETS,
      },
      {
        id: 'harbor-tide-bell',
        kind: 'landmark',
        label: 'Harbor Tide Bell',
        x: 425,
        y: 555,
        radius: 72,
        loreLine: 'Rung at dusk for lucky silverfish.',
      },
      {
        id: 'harbor-pier-fish-west',
        kind: 'fishing_spot',
        label: 'Sunset Pier',
        x: 245,
        y: 650,
        radius: 72,
      },
      {
        id: 'harbor-pier-fish-east',
        kind: 'fishing_spot',
        label: 'Pier Edge',
        x: 560,
        y: 650,
        radius: 72,
      },
    ],
  },
  'lantern-market': {
    id: 'lantern-market',
    name: 'Lantern Market',
    tagline: 'Stalls & town board',
    backdropColor: '#431407',
    accentColor: '#fb923c',
    mapPos: { col: 1, row: 2 },
    outdoor: true,
    defaultSpawn: { x: 600, y: 200 },
    zones: [
      { id: 'west-stalls', label: 'Artisan Stalls', x: 110, y: 185, width: 320, height: 440, accent: '#fb923c' },
      { id: 'market-square', label: 'Lantern Square', x: 470, y: 270, width: 260, height: 260, accent: '#facc15' },
      { id: 'east-stalls', label: 'Pop-Up Mats', x: 770, y: 185, width: 320, height: 440, accent: '#fb7185' },
    ],
    obstacles: [
      { kind: 'rect', id: 'artisan-stall-1', x: 145, y: 220, width: 150, height: 48 },
      { kind: 'rect', id: 'artisan-stall-2', x: 145, y: 465, width: 150, height: 48 },
      { kind: 'circle', id: 'market-lantern-tree', x: 600, y: 400, radius: 40 },
      { kind: 'rect', id: 'town-board', x: 870, y: 115, width: 140, height: 38 },
    ],
    portals: [
      {
        id: 'market-to-plaza',
        label: '↑ Sunbeam Plaza',
        targetRoomId: 'sunbeam-plaza',
        x: 600,
        y: 66,
        width: 150,
        height: 44,
        spawnX: 600,
        spawnY: 645,
        accent: '#4ade80',
        edge: 'top',
      },
    ],
    props: [
      {
        id: 'market-notice-board',
        kind: 'landmark',
        label: 'Town Notice Board',
        x: 940,
        y: 165,
        radius: 72,
        loreLine: 'Open a Pop-Up Stall on any eastern mat · 5% stall fee.',
      },
      {
        id: 'market-bench',
        kind: 'seat',
        label: 'Lantern Bench',
        x: 600,
        y: 478,
        radius: 65,
        seatX: 600,
        seatY: 474,
        seatFacing: 'down',
        seatOffsets: BENCH_SEAT_OFFSETS,
      },
      {
        id: 'market-mat-1',
        kind: 'market_mat',
        label: 'Market Mat 1',
        x: 858,
        y: 261,
        radius: 58,
        seatX: 858,
        seatY: 257,
        seatFacing: 'down',
      },
      {
        id: 'market-mat-2',
        kind: 'market_mat',
        label: 'Market Mat 2',
        x: 983,
        y: 261,
        radius: 58,
        seatX: 983,
        seatY: 257,
        seatFacing: 'down',
      },
      {
        id: 'market-mat-3',
        kind: 'market_mat',
        label: 'Market Mat 3',
        x: 858,
        y: 381,
        radius: 58,
        seatX: 858,
        seatY: 377,
        seatFacing: 'down',
      },
      {
        id: 'market-mat-4',
        kind: 'market_mat',
        label: 'Market Mat 4',
        x: 983,
        y: 381,
        radius: 58,
        seatX: 983,
        seatY: 377,
        seatFacing: 'down',
      },
      {
        id: 'market-mat-5',
        kind: 'market_mat',
        label: 'Market Mat 5',
        x: 858,
        y: 501,
        radius: 58,
        seatX: 858,
        seatY: 497,
        seatFacing: 'down',
      },
      {
        id: 'market-mat-6',
        kind: 'market_mat',
        label: 'Market Mat 6',
        x: 983,
        y: 501,
        radius: 58,
        seatX: 983,
        seatY: 497,
        seatFacing: 'down',
      },
    ],
  },
  'whispering-meadow': {
    id: 'whispering-meadow',
    name: 'Whispering Meadow',
    tagline: 'Wildflowers & picnics',
    backdropColor: '#1e4620',
    accentColor: '#a3e635',
    mapPos: { col: 3, row: 1 },
    outdoor: true,
    defaultSpawn: { x: 200, y: 400 },
    zones: [
      { id: 'picnic-knoll', label: 'Picnic Knoll', x: 190, y: 140, width: 300, height: 230, accent: '#fb7185' },
      { id: 'ancient-willow', label: 'Ancient Willow', x: 750, y: 120, width: 320, height: 240, accent: '#a3e635' },
      { id: 'firefly-hollow', label: 'Firefly Trailhead', x: 520, y: 510, width: 360, height: 200, accent: '#facc15' },
    ],
    obstacles: [
      { kind: 'circle', id: 'willow-trunk', x: 910, y: 220, radius: 44 },
      { kind: 'circle', id: 'meadow-pond', x: 340, y: 580, radius: 56 },
      { kind: 'circle', id: 'meadow-boulder', x: 1010, y: 560, radius: 34 },
    ],
    portals: [
      {
        id: 'meadow-to-library',
        label: '← Cozy Library',
        targetRoomId: 'cozy-library',
        x: 52,
        y: 400,
        width: 44,
        height: 150,
        spawnX: 1082,
        spawnY: 400,
        accent: '#f59e0b',
        edge: 'left',
      },
      {
        id: 'meadow-to-grove',
        label: '↓ Lantern Grove ⚔️',
        targetRoomId: 'lantern-grove',
        x: 600,
        y: 716,
        width: 165,
        height: 44,
        spawnX: 600,
        spawnY: 132,
        accent: '#34d399',
        edge: 'bottom',
      },
    ],
    props: [
      {
        id: 'meadow-picnic-blanket',
        kind: 'seat',
        label: 'Picnic Blanket',
        x: 340,
        y: 255,
        radius: 75,
        seatX: 340,
        seatY: 252,
        seatFacing: 'down',
      },
      {
        id: 'meadow-willow-lore',
        kind: 'landmark',
        label: 'Ancient Willow',
        x: 910,
        y: 280,
        radius: 72,
        loreLine: 'Lantern Grove lies past the southern ridge.',
      },
      {
        id: 'meadow-pond-fish',
        kind: 'fishing_spot',
        label: 'Meadow Pond',
        x: 416,
        y: 580,
        radius: 70,
      },
      {
        id: 'meadow-firefly-forage',
        kind: 'forage_spot',
        label: 'Wildflower Patch',
        x: 720,
        y: 565,
        radius: 64,
      },
      {
        id: 'meadow-planter',
        kind: 'planter_box',
        label: 'Meadow Planter',
        x: 245,
        y: 185,
        radius: 62,
      },
    ],
  },
  'lantern-grove': {
    id: 'lantern-grove',
    name: 'Lantern Grove',
    tagline: 'Co-op adventure glade',
    backdropColor: '#0f2922',
    accentColor: '#34d399',
    mapPos: { col: 3, row: 2 },
    outdoor: true,
    combatEnabled: true,
    width: 2400,
    defaultSpawn: { x: 600, y: 155 },
    zones: [
      { id: 'grove-entry', label: 'Lantern Trail', x: 460, y: 90, width: 280, height: 120, accent: '#34d399' },
      { id: 'grove-west', label: 'Wisp Hollow', x: 150, y: 215, width: 310, height: 220, accent: '#38bdf8' },
      { id: 'grove-east', label: 'Bramble Patch', x: 740, y: 215, width: 310, height: 220, accent: '#4ade80' },
      { id: 'grove-shrine', label: 'Stag Clearing', x: 410, y: 420, width: 380, height: 260, accent: '#fbbf24' },
      { id: 'grove-glowcap', label: 'Glowcap Hollow', x: 1330, y: 170, width: 360, height: 240, accent: '#a78bfa' },
      { id: 'grove-thicket', label: 'Elder Thicket', x: 1820, y: 400, width: 420, height: 260, accent: '#f472b6' },
    ],
    obstacles: [
      { kind: 'circle', id: 'grove-pillar-nw', x: 420, y: 265, radius: 26 },
      { kind: 'circle', id: 'grove-pillar-ne', x: 780, y: 265, radius: 26 },
      { kind: 'circle', id: 'grove-pillar-sw', x: 350, y: 580, radius: 28 },
      { kind: 'circle', id: 'grove-pillar-se', x: 850, y: 580, radius: 28 },
      { kind: 'circle', id: 'grove-pillar-glow-w', x: 1360, y: 470, radius: 26 },
      { kind: 'circle', id: 'grove-pillar-glow-e', x: 1700, y: 250, radius: 26 },
      { kind: 'circle', id: 'grove-pillar-thicket-n', x: 1960, y: 300, radius: 28 },
      { kind: 'circle', id: 'grove-pillar-thicket-s', x: 2180, y: 690, radius: 28 },
    ],
    portals: [
      {
        id: 'grove-to-meadow',
        label: '↑ Whispering Meadow',
        targetRoomId: 'whispering-meadow',
        x: 600,
        y: 66,
        width: 165,
        height: 44,
        spawnX: 600,
        spawnY: 645,
        accent: '#a3e635',
        edge: 'top',
      },
    ],
    props: [
      {
        id: 'grove-lantern-stone',
        kind: 'landmark',
        label: 'Grove Waystone',
        x: 500,
        y: 145,
        radius: 64,
        loreLine: 'One-hit tag shares 100% rewards with every helper.',
      },
      {
        // shortcut: alpha test convenience near spawn; move or remove before launch
        id: 'grove-armory',
        kind: 'armory',
        label: 'Armory',
        x: 720,
        y: 150,
        radius: 64,
      },
      {
        id: 'grove-elder-stone',
        kind: 'landmark',
        label: 'Elder Waystone',
        x: 2240,
        y: 200,
        radius: 64,
        loreLine: 'The oldest lantern still burns where the trail ends.',
      },
      {
        id: 'grove-dungeon-gate',
        kind: 'dungeon_gate',
        label: 'Crypt & Sanctum Gate',
        x: 255,
        y: 155,
        radius: 82,
      },
    ],
  },
};

/** Where players land after a dungeon: beside the Grove gate. */
const GROVE_GATE = ROOM_DEFINITIONS['lantern-grove'].props.find((p) => p.kind === 'dungeon_gate')!;
export const DUNGEON_EXIT_SPAWN: WorldPoint = { x: GROVE_GATE.x + 70, y: GROVE_GATE.y };

// Crypt run arenas (#126): by default a 1200x800 shell, spawns at the top centre, two exit gates in the east wall.
// Larger arenas (#167) pass their own size, spawns and gates.
const CRYPT_SPAWNS: readonly WorldPoint[] = [
  { x: 570, y: 160 },
  { x: 630, y: 160 },
  { x: 570, y: 205 },
  { x: 630, y: 205 },
];
const CRYPT_GATES: readonly ArenaRect[] = [
  { x: 1124, y: 250, width: 40, height: 120 },
  { x: 1124, y: 450, width: 40, height: 120 },
];
const pillar = (id: string, x: number, y: number, radius = 24): Obstacle => ({ kind: 'circle', id, x, y, radius });
const rubble = (id: string, x: number, y: number, width: number, height: number): Obstacle => ({
  kind: 'rect',
  id,
  x,
  y,
  width,
  height,
});

export interface CryptArenaParts {
  name: string;
  zones: readonly ZoneDefinition[];
  obstacles: readonly Obstacle[];
  enemyZones: readonly ArenaRect[];
  props?: readonly InteractiveProp[];
  merchantSpot?: WorldPoint;
  /** West-wall alcove behind a Cracked Wall (#162) */
  alcove?: boolean;
  /** Room size, player spawns and exit gates (#167); defaults: 1200x800, top-centre spawns, north + south gates in the east wall */
  width?: number;
  height?: number;
  spawns?: readonly WorldPoint[];
  gates?: readonly ArenaRect[];
  packs?: readonly ArenaPack[];
  lights?: readonly WorldPoint[];
}

// West-wall alcove: two static arms and a breakable wall close an 78x80 pocket (#162)
const alcoveArms = (id: string): Obstacle[] => [rubble(`${id}-alcove-n`, 36, 372, 96, 18), rubble(`${id}-alcove-s`, 36, 470, 96, 18)];

interface RunArenaTheme {
  tagline: string;
  backdropColor: string;
  accentColor: string;
}
const CRYPT_THEME: RunArenaTheme = { tagline: 'Sunken Lantern Crypt', backdropColor: '#0f172a', accentColor: '#38bdf8' };
const SANCTUM_THEME: RunArenaTheme = { tagline: 'Eclipse Sanctum', backdropColor: '#130b24', accentColor: '#c084fc' };

export function cryptArena(id: DungeonArenaId, parts: CryptArenaParts, theme: RunArenaTheme = CRYPT_THEME): RoomDefinition {
  return {
    id,
    name: parts.name,
    ...theme,
    mapPos: { col: 3, row: 2 },
    outdoor: false,
    combatEnabled: true,
    instancedOnly: true,
    ...(parts.width ? { width: parts.width } : {}),
    ...(parts.height ? { height: parts.height } : {}),
    defaultSpawn: parts.spawns?.[0] ?? { x: 600, y: 160 },
    zones: parts.zones,
    obstacles: parts.alcove ? [...parts.obstacles, ...alcoveArms(id)] : parts.obstacles,
    portals: [],
    props: parts.props ?? [],
    arena: {
      playerSpawns: parts.spawns ?? CRYPT_SPAWNS,
      enemyZones: parts.enemyZones,
      exitGates: (parts.gates ?? CRYPT_GATES).map((g, i) => ({ kind: 'rect' as const, id: `${id}-exit-${i}`, ...g })),
      merchantSpot: parts.merchantSpot,
      ...(parts.packs ? { packs: parts.packs } : {}),
      ...(parts.lights ? { lights: parts.lights } : {}),
      ...(parts.alcove
        ? { crackedWall: { wall: { kind: 'rect' as const, id: `${id}-cracked-wall`, x: 114, y: 390, width: 18, height: 80 }, loot: { x: 74, y: 430 } } }
        : {}),
    },
  };
}

/**
 * Expanse (#168): a 2400x1600 combat hall. Spawn west, gates east; two broken walls make north, middle and
 * south lanes (crossings at both ends and a mid gap); a lit rune well per quadrant; four trigger packs whose
 * nearest neighbour is under 600 px; the west alcove is the side pocket.
 */
const EXPANSE_W = 2400;
const EXPANSE_H = 1600;
// A pack's trigger is its zone grown by this margin: the party wakes it on approach, not on contact
const PACK_TRIGGER_PAD = 200;
const expansePack = (x: number, y: number, width: number, height: number): ArenaPack => ({
  zone: { x, y, width, height },
  trigger: { x: x - PACK_TRIGGER_PAD, y: y - PACK_TRIGGER_PAD, width: width + PACK_TRIGGER_PAD * 2, height: height + PACK_TRIGGER_PAD * 2 },
});
const EXPANSE_PACKS: readonly ArenaPack[] = [
  expansePack(650, 650, 280, 280),
  expansePack(1000, 200, 300, 260),
  expansePack(1000, 1140, 300, 260),
  expansePack(1360, 660, 280, 280),
];
const EXPANSE_WELLS: readonly WorldPoint[] = [
  { x: 560, y: 300 },
  { x: 1800, y: 300 },
  { x: 560, y: 1300 },
  { x: 1800, y: 1300 },
];
function expanseParts(id: string, name: string, lanes: [string, string, string], accent: string): CryptArenaParts {
  return {
    name,
    alcove: true,
    width: EXPANSE_W,
    height: EXPANSE_H,
    spawns: [
      { x: 170, y: 770 },
      { x: 230, y: 770 },
      { x: 170, y: 830 },
      { x: 230, y: 830 },
    ],
    gates: [
      { x: EXPANSE_W - 76, y: 640, width: 40, height: 120 },
      { x: EXPANSE_W - 76, y: 860, width: 40, height: 120 },
    ],
    zones: [
      { id: `${id}-north`, label: lanes[0], x: 480, y: 120, width: 1420, height: 360, accent },
      { id: `${id}-mid`, label: lanes[1], x: 480, y: 600, width: 1420, height: 420, accent },
      { id: `${id}-south`, label: lanes[2], x: 480, y: 1120, width: 1420, height: 360, accent },
    ],
    obstacles: [
      rubble(`${id}-wall-nw`, 480, 520, 620, 36),
      rubble(`${id}-wall-ne`, 1260, 520, 640, 36),
      rubble(`${id}-wall-sw`, 480, 1060, 620, 36),
      rubble(`${id}-wall-se`, 1260, 1060, 640, 36),
      ...EXPANSE_WELLS.map((w, i) => pillar(`${id}-well-${i}`, w.x, w.y, 56)),
      pillar(`${id}-mid-n`, 1180, 700),
      pillar(`${id}-mid-s`, 1180, 920),
      pillar(`${id}-east-n`, 2000, 700),
      pillar(`${id}-east-s`, 2000, 920),
    ],
    enemyZones: EXPANSE_PACKS.map((p) => p.zone),
    packs: EXPANSE_PACKS,
    lights: EXPANSE_WELLS,
  };
}

const CRYPT_ARENAS = {
  'crypt-intro': cryptArena('crypt-intro', {
    name: 'Crypt Stair',
    zones: [
      { id: 'intro-landing', label: 'Lantern Landing', x: 470, y: 88, width: 260, height: 120, accent: '#f59e0b' },
      { id: 'intro-hall', label: 'Outer Crypt', x: 260, y: 300, width: 680, height: 320, accent: '#38bdf8' },
    ],
    obstacles: [pillar('intro-pillar-w', 420, 420), pillar('intro-pillar-e', 780, 420)],
    enemyZones: [{ x: 300, y: 330, width: 600, height: 270 }],
    // No return portal: a mid-run walk-out would end the run; the HUD Exit button leaves
    props: [{ id: 'intro-campfire', kind: 'dungeon_campfire', label: 'Checkpoint Fire', x: 525, y: 145, radius: 66 }],
  }),
  'crypt-hall-a': cryptArena('crypt-hall-a', {
    name: 'Ossuary Nave',
    zones: [{ id: 'nave', label: 'Ossuary Nave', x: 250, y: 260, width: 700, height: 360, accent: '#38bdf8' }],
    obstacles: [
      pillar('nave-n1', 330, 320),
      pillar('nave-n2', 510, 320),
      pillar('nave-n3', 690, 320),
      pillar('nave-n4', 870, 320),
      pillar('nave-s1', 330, 580),
      pillar('nave-s2', 510, 580),
      pillar('nave-s3', 690, 580),
      pillar('nave-s4', 870, 580),
    ],
    enemyZones: [
      { x: 280, y: 380, width: 640, height: 140 },
      { x: 120, y: 620, width: 860, height: 110 },
    ],
  }),
  'crypt-hall-b': cryptArena('crypt-hall-b', {
    name: 'Fallen Gallery',
    alcove: true,
    zones: [{ id: 'gallery', label: 'Fallen Gallery', x: 200, y: 260, width: 800, height: 360, accent: '#94a3b8' }],
    obstacles: [
      rubble('gallery-rubble-w', 260, 320, 220, 40),
      rubble('gallery-rubble-e', 720, 520, 220, 40),
      pillar('gallery-pillar', 600, 430, 34),
    ],
    enemyZones: [
      { x: 240, y: 400, width: 300, height: 260 },
      { x: 660, y: 280, width: 300, height: 200 },
    ],
  }),
  // #156: a choke-lane hall; two broken walls split the room into north, middle and south lanes
  'crypt-hall-c': cryptArena('crypt-hall-c', {
    name: 'Bone Aisles',
    alcove: true,
    zones: [{ id: 'aisles', label: 'Bone Aisles', x: 230, y: 255, width: 740, height: 365, accent: '#7dd3fc' }],
    obstacles: [
      rubble('aisles-n-w', 270, 350, 280, 34),
      rubble('aisles-n-e', 680, 350, 240, 34),
      rubble('aisles-s', 400, 500, 400, 34),
      pillar('aisles-sw', 300, 575, 22),
      pillar('aisles-se', 900, 575, 22),
    ],
    enemyZones: [
      { x: 280, y: 400, width: 640, height: 80 },
      { x: 360, y: 550, width: 480, height: 60 },
      { x: 860, y: 260, width: 100, height: 80 },
    ],
  }),
  'crypt-twist': cryptArena('crypt-twist', {
    name: 'Rune Well',
    zones: [{ id: 'well', label: 'Rune Well', x: 300, y: 270, width: 600, height: 350, accent: '#a78bfa' }],
    obstacles: [
      // Radius >= 50 draws as the rune well
      pillar('well-core', 600, 470, 70),
      pillar('well-nw', 450, 330, 18),
      pillar('well-ne', 750, 330, 18),
      pillar('well-sw', 450, 590, 18),
      pillar('well-se', 750, 590, 18),
    ],
    enemyZones: [
      { x: 300, y: 300, width: 160, height: 340 },
      { x: 740, y: 300, width: 160, height: 340 },
    ],
  }),
  'crypt-rest': cryptArena('crypt-rest', {
    name: 'Lantern Shrine',
    zones: [{ id: 'shrine', label: 'Lantern Shrine', x: 300, y: 260, width: 600, height: 360, accent: '#f59e0b' }],
    obstacles: [pillar('shrine-w', 380, 470, 22), pillar('shrine-e', 820, 470, 22)],
    enemyZones: [],
    props: [
      { id: 'shrine-campfire', kind: 'dungeon_campfire', label: 'Shrine Fire', x: 600, y: 330, radius: 66 },
      { id: 'shrine-merchant', kind: 'dungeon_merchant', label: 'Ember Merchant', x: 420, y: 330, radius: 34 },
    ],
    merchantSpot: { x: 420, y: 330 },
  }),
  'crypt-elite': cryptArena('crypt-elite', {
    name: 'Warden Antechamber',
    zones: [{ id: 'antechamber', label: 'Antechamber', x: 330, y: 280, width: 540, height: 340, accent: '#818cf8' }],
    obstacles: [
      pillar('ante-nw', 430, 330),
      pillar('ante-ne', 770, 330),
      pillar('ante-sw', 430, 600),
      pillar('ante-se', 770, 600),
    ],
    enemyZones: [{ x: 470, y: 380, width: 260, height: 180 }],
  }),
  'crypt-expanse': cryptArena('crypt-expanse', expanseParts('crypt-expanse', 'Drowned Catacombs', ['Bone Lane', 'Lantern Lane', 'Flooded Lane'], '#38bdf8')),
} satisfies Record<Extract<DungeonArenaId, `crypt-${string}`>, RoomDefinition>;

// Sanctum run arenas (#133): same 1200x800 shell, spawns and east exit gate as the Crypt; circles draw as obelisks
const sanctumArena = (id: DungeonArenaId, parts: CryptArenaParts) => cryptArena(id, parts, SANCTUM_THEME);
const SANCTUM_ARENAS = {
  'sanctum-intro': sanctumArena('sanctum-intro', {
    name: 'Starlit Approach',
    zones: [
      { id: 'approach-landing', label: 'Starlit Landing', x: 470, y: 88, width: 260, height: 120, accent: '#facc15' },
      { id: 'approach-court', label: 'Outer Court', x: 260, y: 300, width: 680, height: 320, accent: '#c084fc' },
    ],
    obstacles: [pillar('approach-ob-w', 400, 440), pillar('approach-ob-e', 800, 440)],
    enemyZones: [{ x: 300, y: 330, width: 600, height: 270 }],
    props: [{ id: 'approach-campfire', kind: 'dungeon_campfire', label: 'Starlit Fire', x: 525, y: 145, radius: 66 }],
  }),
  'sanctum-hall-a': sanctumArena('sanctum-hall-a', {
    name: 'Orrery Walk',
    // Zones stay above y 620 so labels and spawns clear the combat HUD
    zones: [{ id: 'orrery', label: 'Orrery Walk', x: 230, y: 250, width: 740, height: 370, accent: '#c084fc' }],
    obstacles: [
      pillar('orrery-1', 360, 320),
      pillar('orrery-2', 600, 290),
      pillar('orrery-3', 840, 320),
      pillar('orrery-4', 360, 550),
      pillar('orrery-5', 600, 580),
      pillar('orrery-6', 840, 550),
    ],
    enemyZones: [
      { x: 280, y: 370, width: 640, height: 150 },
      { x: 120, y: 300, width: 120, height: 280 },
    ],
  }),
  'sanctum-hall-b': sanctumArena('sanctum-hall-b', {
    alcove: true,
    name: 'Shattered Nave',
    zones: [{ id: 'shattered', label: 'Shattered Nave', x: 200, y: 250, width: 800, height: 370, accent: '#a78bfa' }],
    obstacles: [
      rubble('shattered-w', 280, 520, 200, 40),
      rubble('shattered-e', 720, 320, 200, 40),
      pillar('shattered-core', 600, 450, 30),
    ],
    enemyZones: [
      { x: 240, y: 280, width: 320, height: 200 },
      { x: 640, y: 400, width: 320, height: 200 },
    ],
  }),
  // #156: a stepped gallery; three offset slabs make a diagonal of cover from north-west to south-east
  'sanctum-hall-c': sanctumArena('sanctum-hall-c', {
    alcove: true,
    name: 'Comet Gallery',
    zones: [{ id: 'comet', label: 'Comet Gallery', x: 220, y: 255, width: 760, height: 365, accent: '#fde047' }],
    obstacles: [
      rubble('comet-1', 290, 320, 170, 38),
      rubble('comet-2', 515, 430, 170, 38),
      rubble('comet-3', 740, 540, 170, 38),
      pillar('comet-ob-n', 830, 330),
      pillar('comet-ob-s', 380, 580),
    ],
    enemyZones: [
      { x: 260, y: 400, width: 200, height: 120 },
      { x: 700, y: 390, width: 240, height: 110 },
      { x: 480, y: 495, width: 200, height: 70 },
    ],
  }),
  'sanctum-twist': sanctumArena('sanctum-twist', {
    name: 'Eclipse Well',
    zones: [{ id: 'eclipse-well', label: 'Eclipse Well', x: 300, y: 270, width: 600, height: 350, accent: '#facc15' }],
    obstacles: [
      // Radius >= 50 draws as the well
      pillar('ewell-core', 600, 460, 64),
      pillar('ewell-n', 600, 300, 18),
      pillar('ewell-w', 420, 460, 18),
      pillar('ewell-e', 780, 460, 18),
    ],
    enemyZones: [
      { x: 300, y: 530, width: 600, height: 70 },
      { x: 300, y: 300, width: 180, height: 140 },
      { x: 720, y: 300, width: 180, height: 140 },
    ],
  }),
  'sanctum-rest': sanctumArena('sanctum-rest', {
    name: 'Moonlit Cloister',
    zones: [{ id: 'cloister', label: 'Moonlit Cloister', x: 300, y: 260, width: 600, height: 360, accent: '#facc15' }],
    obstacles: [pillar('cloister-w', 380, 470, 22), pillar('cloister-e', 820, 470, 22)],
    enemyZones: [],
    props: [
      { id: 'cloister-campfire', kind: 'dungeon_campfire', label: 'Starlit Fire', x: 600, y: 330, radius: 66 },
      { id: 'cloister-merchant', kind: 'dungeon_merchant', label: 'Ember Merchant', x: 420, y: 330, radius: 34 },
    ],
    merchantSpot: { x: 420, y: 330 },
  }),
  'sanctum-elite': sanctumArena('sanctum-elite', {
    name: 'Archon Vestibule',
    zones: [{ id: 'vestibule', label: 'Vestibule', x: 330, y: 280, width: 540, height: 340, accent: '#c084fc' }],
    obstacles: [
      pillar('vest-n', 600, 320),
      pillar('vest-w', 420, 470),
      pillar('vest-e', 780, 470),
      pillar('vest-s', 600, 610),
    ],
    enemyZones: [{ x: 470, y: 380, width: 260, height: 180 }],
  }),
  'sanctum-expanse': sanctumArena('sanctum-expanse', expanseParts('sanctum-expanse', 'Starfall Terraces', ['Comet Walk', 'Dusk Walk', 'Nadir Walk'], '#c084fc')),
} satisfies Record<Extract<DungeonArenaId, `sanctum-${string}`>, RoomDefinition>;

export const DUNGEON_ROOM_DEFINITIONS: Record<DungeonArenaId, RoomDefinition> = {
  'sunken-crypt': {
    id: 'sunken-crypt',
    name: 'Sunken Lantern Crypt',
    tagline: 'Tier 2 instanced dungeon',
    backdropColor: '#0f172a',
    accentColor: '#38bdf8',
    mapPos: { col: 3, row: 2 },
    outdoor: false,
    combatEnabled: true,
    instancedOnly: true,
    defaultSpawn: { x: 600, y: 155 },
    zones: [
      { id: 'crypt-camp', label: 'Campfire Checkpoint', x: 470, y: 88, width: 260, height: 120, accent: '#f59e0b' },
      { id: 'crypt-hall', label: 'Rune Hall', x: 250, y: 245, width: 700, height: 225, accent: '#38bdf8' },
      { id: 'crypt-altar', label: 'Warden Sanctum', x: 380, y: 475, width: 440, height: 230, accent: '#818cf8' },
    ],
    obstacles: [
      { kind: 'circle', id: 'crypt-pillar-1', x: 460, y: 345, radius: 24 },
      { kind: 'circle', id: 'crypt-pillar-2', x: 740, y: 345, radius: 24 },
      { kind: 'circle', id: 'crypt-pillar-3', x: 420, y: 585, radius: 26 },
      { kind: 'circle', id: 'crypt-pillar-4', x: 780, y: 585, radius: 26 },
    ],
    portals: [
      {
        id: 'crypt-exit',
        label: '↑ Return to Lantern Grove',
        targetRoomId: 'lantern-grove',
        x: 600,
        y: 66,
        width: 175,
        height: 44,
        spawnX: 985,
        spawnY: 455,
        accent: '#34d399',
        edge: 'top',
      },
    ],
    props: [
      {
        id: 'crypt-campfire',
        kind: 'dungeon_campfire',
        label: 'Checkpoint Fire',
        x: 525,
        y: 145,
        radius: 66,
      },
    ],
    // shortcut: placeholder anchors on the legacy layout, replace with real arenas in #126
    arena: {
      playerSpawns: [
        { x: 570, y: 160 },
        { x: 630, y: 160 },
        { x: 570, y: 205 },
        { x: 630, y: 205 },
      ],
      enemyZones: [{ x: 250, y: 245, width: 700, height: 225 }],
      exitGates: [{ kind: 'rect', id: 'crypt-exit-gate', x: 1124, y: 360, width: 40, height: 120 }],
    },
  },
  'eclipse-sanctum': {
    id: 'eclipse-sanctum',
    name: 'Eclipse Sanctum',
    tagline: 'Starlit Hard Mode gauntlet',
    backdropColor: '#130b24',
    accentColor: '#c084fc',
    mapPos: { col: 3, row: 2 },
    outdoor: true,
    combatEnabled: true,
    instancedOnly: true,
    defaultSpawn: { x: 600, y: 155 },
    zones: [
      { id: 'eclipse-camp', label: 'Starlit Campfire', x: 470, y: 88, width: 260, height: 118, accent: '#facc15' },
      { id: 'eclipse-arena', label: 'Eclipse Dais', x: 290, y: 240, width: 620, height: 455, accent: '#c084fc' },
    ],
    obstacles: [
      { kind: 'circle', id: 'eclipse-obelisk-nw', x: 365, y: 315, radius: 24 },
      { kind: 'circle', id: 'eclipse-obelisk-ne', x: 835, y: 315, radius: 24 },
      { kind: 'circle', id: 'eclipse-obelisk-sw', x: 365, y: 615, radius: 24 },
      { kind: 'circle', id: 'eclipse-obelisk-se', x: 835, y: 615, radius: 24 },
    ],
    // Boss arena of the Sanctum run (#133): no return portal, the HUD Exit button leaves
    portals: [],
    props: [
      {
        id: 'eclipse-campfire',
        kind: 'dungeon_campfire',
        label: 'Starlit Fire',
        x: 525,
        y: 145,
        radius: 66,
      },
    ],
    arena: {
      playerSpawns: [
        { x: 570, y: 160 },
        { x: 630, y: 160 },
        { x: 570, y: 205 },
        { x: 630, y: 205 },
      ],
      enemyZones: [{ x: 290, y: 240, width: 620, height: 455 }],
      exitGates: [{ kind: 'rect', id: 'eclipse-exit-gate', x: 1124, y: 360, width: 40, height: 120 }],
    },
  },
  ...CRYPT_ARENAS,
  ...SANCTUM_ARENAS,
};

export const CLUB_LOUNGE_ROOM_DEFINITION: RoomDefinition = {
  id: 'club-lounge',
  name: 'Club Lounge',
  tagline: 'Warm hearth & pin-and-swap club hangout',
  backdropColor: '#291d19',
  accentColor: '#f59e0b',
  mapPos: { col: 1, row: 1 },
  instancedOnly: true,
  defaultSpawn: { x: 600, y: 585 },
  zones: [
    {
      id: 'club-hearth-zone',
      label: 'Club Hearth',
      x: 420,
      y: 120,
      width: 360,
      height: 145,
      accent: '#fb923c',
    },
    {
      id: 'club-gathering-zone',
      label: 'Gathering Rug',
      x: 410,
      y: 315,
      width: 380,
      height: 220,
      accent: '#fbbf24',
    },
  ],
  obstacles: [
    // Warm stone fireplace hearth on north wall (never blocks decor slots or spawn)
    { kind: 'rect', id: 'club-hearth-mantel', x: 525, y: 60, width: 150, height: 68 },
    // Two slim wooden side tables (east & west) — decor pins rest on top safely
    { kind: 'circle', id: 'club-side-table-w', x: 290, y: 390, radius: 24 },
    { kind: 'circle', id: 'club-side-table-e', x: 910, y: 390, radius: 24 },
  ],
  portals: [
    {
      id: 'club-exit-plaza',
      label: 'Return to Sunbeam Plaza',
      targetRoomId: 'sunbeam-plaza',
      x: 600,
      y: 734,
      width: 195,
      height: 44,
      spawnX: 600,
      spawnY: 545,
      accent: '#fbbf24',
      edge: 'bottom',
    },
  ],
  props: [
    {
      id: 'club-hearth',
      kind: 'club_hearth',
      label: 'Club Hearth',
      x: 600,
      y: 162,
      radius: 66,
      loreLine: 'A warm club hearth that glows brighter as friends gather each week.',
    },
    {
      id: 'club-jukebox',
      kind: 'jukebox',
      label: 'Lounge Jukebox',
      x: 1005,
      y: 268,
      radius: 62,
    },
    {
      id: 'club-seat-nw',
      kind: 'seat',
      label: 'Hearth Armchair',
      x: 430,
      y: 270,
      radius: 52,
      seatX: 430,
      seatY: 270,
      seatFacing: 'down',
    },
    {
      id: 'club-seat-ne',
      kind: 'seat',
      label: 'Hearth Armchair',
      x: 770,
      y: 270,
      radius: 52,
      seatX: 770,
      seatY: 270,
      seatFacing: 'down',
    },
    {
      id: 'club-seat-sw',
      kind: 'seat',
      label: 'Velvet Pouf',
      x: 430,
      y: 525,
      radius: 52,
      seatX: 430,
      seatY: 525,
      seatFacing: 'up',
    },
    {
      id: 'club-seat-se',
      kind: 'seat',
      label: 'Velvet Pouf',
      x: 770,
      y: 525,
      radius: 52,
      seatX: 770,
      seatY: 525,
      seatFacing: 'up',
    },
    ...CLUB_DECOR_SLOTS.map(
      (slot): InteractiveProp => ({
        id: slot.id,
        kind: 'club_decor_slot',
        label: slot.label,
        x: slot.x,
        y: slot.y,
        radius: slot.id === 'hearth-mantel' ? 76 : 64,
      })
    ),
  ],
};

export function resolveRoomTemplateId(roomKey: string): RoomTemplateId {
  if (roomKey.startsWith('home:') || roomKey === 'home-loft') {
    return 'home-loft';
  }
  if (roomKey.startsWith('club:') || roomKey === 'club-lounge') {
    return 'club-lounge';
  }
  if (roomKey.startsWith('dungeon:')) {
    const arena = dungeonArenas.get(roomKey);
    if (arena) return arena.arenaId;
    const tpl = roomKey.split(':')[1];
    if (isDungeonArenaId(tpl)) return tpl;
  }
  if (isDungeonArenaId(roomKey)) return roomKey;
  return isValidRoomId(roomKey) ? roomKey : 'sunbeam-plaza';
}

export function isValidRoomId(value: string): value is RoomId {
  return (ROOM_IDS as readonly string[]).includes(value);
}

// Current arena per dungeon run key; server and client both fill this (#122)
interface DungeonArenaSlot {
  arenaId: DungeonArenaId;
  gateLocked: boolean;
  /** Node kind (ready pad on rest/shop) and lighting preset (#125, #163) */
  kind: RoomKind;
  lighting: LightingPreset;
  /** Room event plates and braziers, and the brazier flash cycle start (#159) */
  markers: readonly RoomEventMarker[];
  markerCycleAt: number | null;
  /** Blackout mutator: the client darkens the room (#161) */
  blackout: boolean;
  /** Cracked Wall hits left; 0 = broken or none (#162) */
  wallHitsLeft: number;
  /** Open doors (#164): the next node behind door i and how many players stand in it */
  doors: readonly RunDoor[];
  /** Living players the door vote needs, and the plurality deadline */
  doorNeed: number;
  doorVoteEndsAt: number | null;
}
const dungeonArenas = new Map<string, DungeonArenaSlot>();
const NO_MARKERS: readonly RoomEventMarker[] = [];
const NO_DOORS: readonly RunDoor[] = [];

export function setDungeonArena(
  roomKey: string,
  arenaId: DungeonArenaId,
  gateLocked: boolean,
  kind: RoomKind = 'intro',
  lighting: LightingPreset = 'act1',
  markers: readonly RoomEventMarker[] = NO_MARKERS,
  markerCycleAt: number | null = null,
  blackout = false,
  wallHitsLeft = 0,
  doors: readonly RunDoor[] = NO_DOORS,
  doorNeed = 0,
  doorVoteEndsAt: number | null = null
): void {
  dungeonArenas.set(roomKey, { arenaId, gateLocked, kind, lighting, markers, markerCycleAt, blackout, wallHitsLeft, doors, doorNeed, doorVoteEndsAt });
}

export function clearDungeonArena(roomKey: string): void {
  dungeonArenas.delete(roomKey);
}

export function getDungeonArena(roomKey: string): Readonly<DungeonArenaSlot> | null {
  return dungeonArenas.get(roomKey) ?? null;
}

/** A run's campfire burns only in a cleared room, and never in a shop. One rule for healing, prompt and art. */
export function isCampfireLit(roomKey: string): boolean {
  const slot = dungeonArenas.get(roomKey);
  return slot !== undefined && !slot.gateLocked && slot.kind !== 'shop';
}

/** Applies a run's arena and gate state; one rule for server and client. */
export function syncDungeonArena(
  state: Pick<DungeonRunState, 'instanceId' | 'arenaId' | 'lifecycle' | 'roomState' | 'roomKind' | 'lightingPreset'> &
    Partial<Pick<DungeonRunState, 'eventMarkers' | 'eventCycleAt' | 'mutator' | 'wallHitsLeft' | 'doors' | 'doorNeed' | 'doorVoteEndsAt'>>
): void {
  setDungeonArena(
    state.instanceId,
    state.arenaId,
    state.lifecycle !== 'ACTIVE' || state.roomState !== 'CLEARED',
    state.roomKind,
    state.lightingPreset,
    state.lifecycle === 'ACTIVE' && state.roomState === 'LOCKED_COMBAT' ? (state.eventMarkers ?? NO_MARKERS) : NO_MARKERS,
    state.eventCycleAt ?? null,
    state.lifecycle === 'ACTIVE' && state.roomState === 'LOCKED_COMBAT' && state.mutator === 'blackout',
    state.wallHitsLeft ?? 0,
    state.lifecycle === 'ACTIVE' && state.roomState === 'CLEARED' ? (state.doors ?? NO_DOORS) : NO_DOORS,
    state.doorNeed ?? 0,
    state.doorVoteEndsAt ?? null
  );
}

/** Dynamic colliders per arena: exit doors 0..1 (#164), then the Cracked Wall (#162). */
const DYNAMIC_SLOTS = 3;

function dynamicObstacle(roomKey: string, i: number): RectObstacle | null {
  const slot = dungeonArenas.get(roomKey);
  if (!slot) return null;
  const arena = DUNGEON_ROOM_DEFINITIONS[slot.arenaId].arena;
  if (!arena) return null;
  if (i < DYNAMIC_SLOTS - 1) {
    const gate = arena.exitGates[i];
    return gate && (slot.gateLocked || i >= slot.doors.length) ? gate : null;
  }
  return slot.wallHitsLeft > 0 ? (arena.crackedWall?.wall ?? null) : null;
}

// Compiled per-instance loft definitions (home:<userId>); server and client both fill this
const loftRooms = new Map<string, RoomDefinition>();

export function setLoftRoomDefinition(roomId: string, def: RoomDefinition): void {
  loftRooms.set(roomId, def);
  walkGridCache.delete(roomId);
}

export function clearLoftRoomDefinition(roomId: string): void {
  loftRooms.delete(roomId);
  walkGridCache.delete(roomId);
}

export function getRoomDefinition(roomId: string): RoomDefinition {
  const tpl = resolveRoomTemplateId(roomId);
  if (tpl === 'home-loft') {
    return loftRooms.get(roomId) ?? HOME_LOFT_ROOM_DEFINITION;
  }
  if (tpl === 'club-lounge') {
    return CLUB_LOUNGE_ROOM_DEFINITION;
  }
  if (isDungeonArenaId(tpl)) {
    return DUNGEON_ROOM_DEFINITIONS[tpl];
  }
  return ROOM_DEFINITIONS[tpl] ?? ROOM_DEFINITIONS['sunbeam-plaza'];
}

export interface RoomSize {
  readonly width: number;
  readonly height: number;
}

// One size object per definition, so per-frame callers do not allocate
const roomSizeCache = new WeakMap<RoomDefinition, RoomSize>();

export function getRoomSize(roomId: string): RoomSize {
  const def = getRoomDefinition(roomId);
  let size = roomSizeCache.get(def);
  if (!size) {
    size = { width: def.width ?? WORLD_WIDTH, height: def.height ?? WORLD_HEIGHT };
    roomSizeCache.set(def, size);
  }
  return size;
}

export function clampToWorld(
  x: number,
  y: number,
  roomId: string = 'sunbeam-plaza'
): { x: number; y: number } {
  const { width, height } = getRoomSize(roomId);
  return {
    x: Math.max(WORLD_PADDING, Math.min(width - WORLD_PADDING, x)),
    y: Math.max(WORLD_PADDING, Math.min(height - WORLD_PADDING, y)),
  };
}

export function resolveCollisions(
  targetX: number,
  targetY: number,
  radius: number = PLAYER_RADIUS,
  roomId: string = 'sunbeam-plaza'
): { x: number; y: number } {
  const obstacles = getRoomDefinition(roomId).obstacles;
  // Dynamic colliders (locked gate, Cracked Wall) also feed the walk grid and line of sight (#162)
  const obstacleCount = obstacles.length + DYNAMIC_SLOTS;
  let { x, y } = clampToWorld(targetX, targetY, roomId);

  for (let pass = 0; pass < 2; pass++) {
    for (let i = 0; i < obstacleCount; i++) {
      const obs = i < obstacles.length ? obstacles[i]! : dynamicObstacle(roomId, i - obstacles.length);
      if (!obs) continue;
      if (obs.kind === 'circle') {
        const dx = x - obs.x;
        const dy = y - obs.y;
        const minDist = obs.radius + radius;
        const distSq = dx * dx + dy * dy;
        if (distSq < minDist * minDist) {
          const dist = Math.sqrt(distSq) || 0.001;
          x = obs.x + (dx / dist) * minDist;
          y = obs.y + (dy / dist) * minDist;
        }
      } else {
        const closestX = Math.max(obs.x, Math.min(x, obs.x + obs.width));
        const closestY = Math.max(obs.y, Math.min(y, obs.y + obs.height));
        const dx = x - closestX;
        const dy = y - closestY;
        const distSq = dx * dx + dy * dy;

        if (distSq < radius * radius) {
          if (distSq === 0) {
            const leftDist = x - obs.x;
            const rightDist = obs.x + obs.width - x;
            const topDist = y - obs.y;
            const bottomDist = obs.y + obs.height - y;
            const minEdge = Math.min(leftDist, rightDist, topDist, bottomDist);
            if (minEdge === leftDist) x = obs.x - radius;
            else if (minEdge === rightDist) x = obs.x + obs.width + radius;
            else if (minEdge === topDist) y = obs.y - radius;
            else y = obs.y + obs.height + radius;
          } else {
            const dist = Math.sqrt(distSq);
            const overlap = radius - dist;
            x += (dx / dist) * overlap;
            y += (dy / dist) * overlap;
          }
        }
      }
    }
    const clamped = clampToWorld(x, y, roomId);
    x = clamped.x;
    y = clamped.y;
  }

  return { x: Math.round(x * 10) / 10, y: Math.round(y * 10) / 10 };
}

export function getSpawnPoint(
  seed?: number,
  roomId: string = 'sunbeam-plaza'
): { x: number; y: number } {
  const def = getRoomDefinition(roomId);
  if (roomId === 'sunbeam-plaza') {
    const angle = (seed ?? Math.random()) * Math.PI * 2;
    const dist = 110 + (seed ?? Math.random()) * 35;
    return resolveCollisions(
      600 + Math.cos(angle) * dist,
      400 + Math.sin(angle) * dist,
      PLAYER_RADIUS,
      roomId
    );
  }
  const jitterX = ((seed ?? Math.random()) - 0.5) * 60;
  const jitterY = ((seed ?? Math.random()) - 0.5) * 40;
  return resolveCollisions(
    def.defaultSpawn.x + jitterX,
    def.defaultSpawn.y + jitterY,
    PLAYER_RADIUS,
    roomId
  );
}

export function findTriggeredPortal(
  roomId: string,
  x: number,
  y: number
): PortalDefinition | null {
  const portals = getRoomDefinition(roomId).portals;
  for (const portal of portals) {
    const halfW = portal.width / 2;
    const halfH = portal.height / 2;
    if (
      x >= portal.x - halfW &&
      x <= portal.x + halfW &&
      y >= portal.y - halfH &&
      y <= portal.y + halfH
    ) {
      return portal;
    }
  }
  return null;
}

export function findNearestProp(
  roomId: string,
  x: number,
  y: number
): InteractiveProp | null {
  const props = getRoomDefinition(roomId).props;
  let nearest: InteractiveProp | null = null;
  let bestDistSq = Infinity;
  for (const prop of props) {
    const dx = x - prop.x;
    const dy = y - prop.y;
    const distSq = dx * dx + dy * dy;
    if (distSq <= prop.radius * prop.radius && distSq < bestDistSq) {
      bestDistSq = distSq;
      nearest = prop;
    }
  }
  return nearest;
}

/** Seat spots of a prop; multi-seat props spread across their facing axis */
export function getPropSeats(prop: InteractiveProp): WorldPoint[] {
  const { seatX, seatY } = prop;
  if (seatX === undefined || seatY === undefined) return [];
  const alongY = prop.seatFacing === 'left' || prop.seatFacing === 'right';
  return (prop.seatOffsets ?? [0]).map((o) => (alongY ? { x: seatX, y: seatY + o } : { x: seatX + o, y: seatY }));
}

/** A seated occupant within 2px holds the spot */
export function isSeatTaken(
  x: number,
  y: number,
  occupants: Iterable<{ x: number; y: number; seated?: boolean }>
): boolean {
  for (const o of occupants) {
    if (o.seated && Math.abs(o.x - x) <= 2 && Math.abs(o.y - y) <= 2) return true;
  }
  return false;
}

/** Nearest free seat of a prop, or null when every seat is held */
export function findFreeSeat(
  prop: InteractiveProp,
  fromX: number,
  fromY: number,
  occupants: readonly { x: number; y: number; seated?: boolean }[]
): WorldPoint | null {
  let best: WorldPoint | null = null;
  let bestDist = Infinity;
  for (const seat of getPropSeats(prop)) {
    const d = Math.hypot(seat.x - fromX, seat.y - fromY);
    if (d < bestDist && !isSeatTaken(seat.x, seat.y, occupants)) {
      best = seat;
      bestDist = d;
    }
  }
  return best;
}

// === LIGHTWEIGHT A* CLICK-TO-MOVE PATHFINDING ===

export interface WorldPoint {
  x: number;
  y: number;
}

const NAV_CELL = 20;
const NAV_DIRS: readonly [number, number, number][] = [
  [1, 0, 1],
  [-1, 0, 1],
  [0, 1, 1],
  [0, -1, 1],
  [1, 1, Math.SQRT2],
  [1, -1, Math.SQRT2],
  [-1, 1, Math.SQRT2],
  [-1, -1, Math.SQRT2],
];

interface WalkGrid {
  cells: Uint8Array;
  cols: number;
  rows: number;
}

const walkGridCache = new Map<string, WalkGrid>();

function isPointBlocked(
  x: number,
  y: number,
  roomId: string,
  radius: number = PLAYER_RADIUS + 2
): boolean {
  const { width, height } = getRoomSize(roomId);
  if (
    x < WORLD_PADDING ||
    x > width - WORLD_PADDING ||
    y < WORLD_PADDING ||
    y > height - WORLD_PADDING
  ) {
    return true;
  }
  for (const obs of getRoomDefinition(roomId).obstacles) {
    if (obstacleBlocks(obs, x, y, radius)) return true;
  }
  for (let i = 0; i < DYNAMIC_SLOTS; i++) {
    const obs = dynamicObstacle(roomId, i);
    if (obs && obstacleBlocks(obs, x, y, radius)) return true;
  }
  return false;
}

function dynamicMask(roomKey: string): number {
  let mask = 0;
  for (let i = 0; i < DYNAMIC_SLOTS; i++) if (dynamicObstacle(roomKey, i)) mask |= 1 << i;
  return mask;
}

function obstacleBlocks(obs: Obstacle, x: number, y: number, radius: number): boolean {
  if (obs.kind === 'circle') {
    const dx = x - obs.x;
    const dy = y - obs.y;
    const minDist = obs.radius + radius;
    return dx * dx + dy * dy < minDist * minDist;
  }
  const cx = Math.max(obs.x, Math.min(x, obs.x + obs.width));
  const cy = Math.max(obs.y, Math.min(y, obs.y + obs.height));
  const dx = x - cx;
  const dy = y - cy;
  return dx * dx + dy * dy < radius * radius;
}

export function hasLineOfSight(
  roomId: string,
  from: WorldPoint,
  to: WorldPoint
): boolean {
  const dist = Math.hypot(to.x - from.x, to.y - from.y);
  const steps = Math.max(1, Math.ceil(dist / 10));
  for (let i = 1; i < steps; i++) {
    const t = i / steps;
    if (
      isPointBlocked(
        from.x + (to.x - from.x) * t,
        from.y + (to.y - from.y) * t,
        roomId,
        PLAYER_RADIUS + 1
      )
    ) {
      return false;
    }
  }
  return true;
}

function getWalkGrid(roomId: string): WalkGrid {
  // Lofts differ per instance, so they cache per room id; dungeon arenas per template and collider state (#162)
  const slot = dungeonArenas.get(roomId);
  const key = roomId.startsWith('home:')
    ? roomId
    : slot
      ? `${slot.arenaId}|${dynamicMask(roomId)}`
      : resolveRoomTemplateId(roomId);
  const cached = walkGridCache.get(key);
  if (cached) return cached;
  const { width, height } = getRoomSize(roomId);
  const cols = Math.floor(width / NAV_CELL);
  const rows = Math.floor(height / NAV_CELL);
  const cells = new Uint8Array(cols * rows);
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      cells[r * cols + c] = isPointBlocked(
        c * NAV_CELL + NAV_CELL / 2,
        r * NAV_CELL + NAV_CELL / 2,
        roomId
      )
        ? 1
        : 0;
    }
  }
  const grid = { cells, cols, rows };
  walkGridCache.set(key, grid);
  return grid;
}

function snapWalkable(walk: WalkGrid, col: number, row: number): [number, number] | null {
  const { cells: grid, cols: NAV_COLS, rows: NAV_ROWS } = walk;
  const cc = Math.max(0, Math.min(NAV_COLS - 1, col));
  const cr = Math.max(0, Math.min(NAV_ROWS - 1, row));
  if (grid[cr * NAV_COLS + cc] === 0) return [cc, cr];
  for (let rad = 1; rad <= 5; rad++) {
    let best: [number, number] | null = null;
    let bestD = Infinity;
    for (let dr = -rad; dr <= rad; dr++) {
      for (let dc = -rad; dc <= rad; dc++) {
        if (Math.abs(dr) !== rad && Math.abs(dc) !== rad) continue;
        const nc = cc + dc;
        const nr = cr + dr;
        if (nc < 0 || nc >= NAV_COLS || nr < 0 || nr >= NAV_ROWS) continue;
        if (grid[nr * NAV_COLS + nc] === 0) {
          const d = dc * dc + dr * dr;
          if (d < bestD) {
            bestD = d;
            best = [nc, nr];
          }
        }
      }
    }
    if (best) return best;
  }
  return null;
}

function smoothWaypoints(
  roomId: string,
  start: WorldPoint,
  points: WorldPoint[]
): WorldPoint[] {
  if (points.length <= 1) return points;
  const out: WorldPoint[] = [];
  let anchor = start;
  let i = 0;
  while (i < points.length) {
    let furthest = i;
    for (let j = points.length - 1; j > i; j--) {
      if (hasLineOfSight(roomId, anchor, points[j]!)) {
        furthest = j;
        break;
      }
    }
    const chosen = points[furthest]!;
    out.push(chosen);
    anchor = chosen;
    i = furthest + 1;
  }
  return out;
}

/** True when the nav grid connects the two points (flood fill); used by arena layout tests. */
export function navReachable(roomId: string, from: WorldPoint, to: WorldPoint): boolean {
  const walk = getWalkGrid(roomId);
  const start = snapWalkable(walk, Math.floor(from.x / NAV_CELL), Math.floor(from.y / NAV_CELL));
  const goal = snapWalkable(walk, Math.floor(to.x / NAV_CELL), Math.floor(to.y / NAV_CELL));
  if (!start || !goal) return false;
  const { cells, cols, rows } = walk;
  const seen = new Uint8Array(cols * rows);
  const queue = [start[1] * cols + start[0]];
  const goalIdx = goal[1] * cols + goal[0];
  seen[queue[0]!] = 1;
  for (let qi = 0; qi < queue.length; qi++) {
    const idx = queue[qi]!;
    if (idx === goalIdx) return true;
    const c = idx % cols;
    const r = (idx - c) / cols;
    for (const [dc, dr] of [[1, 0], [-1, 0], [0, 1], [0, -1]] as const) {
      const nc = c + dc;
      const nr = r + dr;
      if (nc < 0 || nr < 0 || nc >= cols || nr >= rows) continue;
      const n = nr * cols + nc;
      if (!seen[n] && !cells[n]) {
        seen[n] = 1;
        queue.push(n);
      }
    }
  }
  return false;
}

export function findPath(
  roomId: string,
  from: WorldPoint,
  to: WorldPoint
): WorldPoint[] {
  const goal = resolveCollisions(to.x, to.y, PLAYER_RADIUS, roomId);
  if (Math.hypot(goal.x - from.x, goal.y - from.y) < 4) return [];
  if (hasLineOfSight(roomId, from, goal)) return [goal];

  const walk = getWalkGrid(roomId);
  const { cells: grid, cols: NAV_COLS, rows: NAV_ROWS } = walk;
  const startCell = snapWalkable(walk, Math.floor(from.x / NAV_CELL), Math.floor(from.y / NAV_CELL));
  const goalCell = snapWalkable(walk, Math.floor(goal.x / NAV_CELL), Math.floor(goal.y / NAV_CELL));
  if (!startCell || !goalCell) return [goal];

  const total = NAV_COLS * NAV_ROWS;
  const startIdx = startCell[1] * NAV_COLS + startCell[0];
  const goalIdx = goalCell[1] * NAV_COLS + goalCell[0];
  if (startIdx === goalIdx) return [goal];

  const gScore = new Float32Array(total).fill(Infinity);
  const fScore = new Float32Array(total).fill(Infinity);
  const cameFrom = new Int32Array(total).fill(-1);
  const closed = new Uint8Array(total);
  const heap: number[] = [startIdx];

  const heuristic = (c: number, r: number) =>
    Math.hypot(goalCell[0] - c, goalCell[1] - r);

  gScore[startIdx] = 0;
  fScore[startIdx] = heuristic(startCell[0], startCell[1]);

  const heapPush = (idx: number) => {
    heap.push(idx);
    let i = heap.length - 1;
    while (i > 0) {
      const p = (i - 1) >> 1;
      if (fScore[heap[p]!]! <= fScore[heap[i]!]!) break;
      const tmp = heap[p]!;
      heap[p] = heap[i]!;
      heap[i] = tmp;
      i = p;
    }
  };

  const heapPop = (): number => {
    const top = heap[0]!;
    const last = heap.pop()!;
    if (heap.length > 0) {
      heap[0] = last;
      let i = 0;
      const n = heap.length;
      while (true) {
        let best = i;
        const l = i * 2 + 1;
        const r = l + 1;
        if (l < n && fScore[heap[l]!]! < fScore[heap[best]!]!) best = l;
        if (r < n && fScore[heap[r]!]! < fScore[heap[best]!]!) best = r;
        if (best === i) break;
        const tmp = heap[i]!;
        heap[i] = heap[best]!;
        heap[best] = tmp;
        i = best;
      }
    }
    return top;
  };

  let found = false;
  while (heap.length > 0) {
    const cur = heapPop();
    if (closed[cur]) continue;
    if (cur === goalIdx) {
      found = true;
      break;
    }
    closed[cur] = 1;

    const cc = cur % NAV_COLS;
    const cr = (cur - cc) / NAV_COLS;
    const curG = gScore[cur]!;

    for (const [dc, dr, cost] of NAV_DIRS) {
      const nc = cc + dc;
      const nr = cr + dr;
      if (nc < 0 || nc >= NAV_COLS || nr < 0 || nr >= NAV_ROWS) continue;
      const nIdx = nr * NAV_COLS + nc;
      if (closed[nIdx] || grid[nIdx]) continue;
      // Prevent corner-cutting diagonally past blocked orthogonal cells
      if (dc !== 0 && dr !== 0 && (grid[cr * NAV_COLS + nc] || grid[nr * NAV_COLS + cc])) {
        continue;
      }

      const nextG = curG + cost;
      if (nextG < gScore[nIdx]!) {
        cameFrom[nIdx] = cur;
        gScore[nIdx] = nextG;
        fScore[nIdx] = nextG + heuristic(nc, nr);
        heapPush(nIdx);
      }
    }
  }

  if (!found) return [goal];

  const rawPoints: WorldPoint[] = [];
  let trace = goalIdx;
  while (trace !== -1 && trace !== startIdx) {
    const c = trace % NAV_COLS;
    const r = (trace - c) / NAV_COLS;
    rawPoints.push({ x: c * NAV_CELL + NAV_CELL / 2, y: r * NAV_CELL + NAV_CELL / 2 });
    trace = cameFrom[trace]!;
  }
  rawPoints.reverse();
  rawPoints[rawPoints.length - 1] = goal;

  return smoothWaypoints(roomId, from, rawPoints);
}
