export const WORLD_WIDTH = 1200;
export const WORLD_HEIGHT = 800;
export const WORLD_PADDING = 36;
export const PLAYER_RADIUS = 16;
export const PLAYER_SPEED = 195; // pixels per second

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
  // Central fountain basin
  { kind: 'circle', id: 'fountain-basin', x: 600, y: 400, radius: 58 },
  // Campfire stone ring
  { kind: 'circle', id: 'campfire-pit', x: 255, y: 620, radius: 30 },
  // Café counter
  { kind: 'rect', id: 'cafe-counter', x: 118, y: 95, width: 175, height: 52 },
  // Café bistro tables
  { kind: 'circle', id: 'cafe-table-1', x: 335, y: 175, radius: 22 },
  { kind: 'circle', id: 'cafe-table-2', x: 245, y: 225, radius: 22 },
  // Sakura trees
  { kind: 'circle', id: 'sakura-tree-1', x: 855, y: 145, radius: 26 },
  { kind: 'circle', id: 'sakura-tree-2', x: 1035, y: 135, radius: 26 },
  { kind: 'circle', id: 'sakura-tree-3', x: 1050, y: 245, radius: 24 },
  // Arcade cabinets row
  { kind: 'rect', id: 'arcade-cabinets', x: 845, y: 535, width: 220, height: 48 },
];

export function clampToWorld(x: number, y: number): { x: number; y: number } {
  return {
    x: Math.max(WORLD_PADDING, Math.min(WORLD_WIDTH - WORLD_PADDING, x)),
    y: Math.max(WORLD_PADDING, Math.min(WORLD_HEIGHT - WORLD_PADDING, y)),
  };
}

export function resolveCollisions(
  targetX: number,
  targetY: number,
  radius: number = PLAYER_RADIUS
): { x: number; y: number } {
  let { x, y } = clampToWorld(targetX, targetY);

  // Two passes cleanly resolve adjacent obstacle edges
  for (let pass = 0; pass < 2; pass++) {
    for (const obs of PLAZA_OBSTACLES) {
      if (obs.kind === 'circle') {
        const dx = x - obs.x;
        const dy = y - obs.y;
        const minDist = obs.radius + radius;
        const distSq = dx * dx + dy * dy;
        if (distSq < minDist * minDist) {
          const dist = Math.sqrt(distSq) || 0.001;
          const nx = dx / dist;
          const ny = dy / dist;
          x = obs.x + nx * minDist;
          y = obs.y + ny * minDist;
        }
      } else {
        const closestX = Math.max(obs.x, Math.min(x, obs.x + obs.width));
        const closestY = Math.max(obs.y, Math.min(y, obs.y + obs.height));
        const dx = x - closestX;
        const dy = y - closestY;
        const distSq = dx * dx + dy * dy;

        if (distSq < radius * radius) {
          if (distSq === 0) {
            // Inside rect: push out along nearest edge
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

export function getSpawnPoint(seed?: number): { x: number; y: number } {
  const angle = (seed ?? Math.random()) * Math.PI * 2;
  const dist = 110 + ((seed ?? Math.random()) * 35);
  return resolveCollisions(
    600 + Math.cos(angle) * dist,
    400 + Math.sin(angle) * dist
  );
}
