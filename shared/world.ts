export const WORLD_WIDTH = 1200;
export const WORLD_HEIGHT = 800;
export const WORLD_PADDING = 36;
export const PLAYER_RADIUS = 16;
export const PLAYER_SPEED = 195; // pixels per second
export const PROXIMITY_CHAT_RADIUS = 260; // pixels for Nearby chat mode

export const ROOM_IDS = [
  'sunbeam-plaza',
  'rooftop-lounge',
  'cozy-library',
] as const;

export type RoomId = (typeof ROOM_IDS)[number];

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

export type PropKind = 'seat' | 'jukebox' | 'arcade';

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
}

export interface RoomDefinition {
  id: RoomId;
  name: string;
  tagline: string;
  backdropColor: string;
  defaultSpawn: { x: number; y: number };
  zones: readonly ZoneDefinition[];
  obstacles: readonly Obstacle[];
  portals: readonly PortalDefinition[];
  props: readonly InteractiveProp[];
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
    defaultSpawn: { x: 600, y: 520 },
    zones: PLAZA_ZONES,
    obstacles: PLAZA_OBSTACLES,
    portals: [
      {
        id: 'plaza-to-rooftop',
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
    ],
    props: [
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
        id: 'cafe-jukebox',
        kind: 'jukebox',
        label: 'Café Jukebox',
        x: 205,
        y: 158,
        radius: 95,
      },
      {
        id: 'arcade-cabinet',
        kind: 'arcade',
        label: 'Star Catch Arcade',
        x: 955,
        y: 590,
        radius: 105,
      },
    ],
  },
  'rooftop-lounge': {
    id: 'rooftop-lounge',
    name: 'Rooftop Lounge',
    tagline: 'Twilight skyline deck',
    backdropColor: '#0f172a',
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
        id: 'rooftop-to-plaza',
        label: '↓ Sunbeam Plaza',
        targetRoomId: 'sunbeam-plaza',
        x: 600,
        y: 716,
        width: 150,
        height: 44,
        spawnX: 600,
        spawnY: 132,
        accent: '#4ade80',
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
    ],
  },
  'cozy-library': {
    id: 'cozy-library',
    name: 'Cozy Library',
    tagline: 'Warm reading hall',
    backdropColor: '#261811',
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
      { kind: 'rect', id: 'bookshelf-1', x: 785, y: 98, width: 130, height: 42 },
      { kind: 'rect', id: 'bookshelf-2', x: 960, y: 98, width: 130, height: 42 },
      { kind: 'rect', id: 'bookshelf-3', x: 865, y: 205, width: 155, height: 42 },
      { kind: 'rect', id: 'study-desk-1', x: 155, y: 560, width: 130, height: 52 },
      { kind: 'rect', id: 'study-desk-2', x: 350, y: 560, width: 130, height: 52 },
      { kind: 'rect', id: 'tea-counter', x: 885, y: 558, width: 165, height: 50 },
    ],
    portals: [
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
    ],
  },
};

export function isValidRoomId(value: string): value is RoomId {
  return (ROOM_IDS as readonly string[]).includes(value);
}

export function getRoomDefinition(roomId: RoomId): RoomDefinition {
  return ROOM_DEFINITIONS[roomId] ?? ROOM_DEFINITIONS['sunbeam-plaza'];
}

export function clampToWorld(x: number, y: number): { x: number; y: number } {
  return {
    x: Math.max(WORLD_PADDING, Math.min(WORLD_WIDTH - WORLD_PADDING, x)),
    y: Math.max(WORLD_PADDING, Math.min(WORLD_HEIGHT - WORLD_PADDING, y)),
  };
}

export function resolveCollisions(
  targetX: number,
  targetY: number,
  radius: number = PLAYER_RADIUS,
  roomId: RoomId = 'sunbeam-plaza'
): { x: number; y: number } {
  const obstacles = getRoomDefinition(roomId).obstacles;
  let { x, y } = clampToWorld(targetX, targetY);

  for (let pass = 0; pass < 2; pass++) {
    for (const obs of obstacles) {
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
    const clamped = clampToWorld(x, y);
    x = clamped.x;
    y = clamped.y;
  }

  return { x: Math.round(x * 10) / 10, y: Math.round(y * 10) / 10 };
}

export function getSpawnPoint(
  seed?: number,
  roomId: RoomId = 'sunbeam-plaza'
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
  roomId: RoomId,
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
  roomId: RoomId,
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
