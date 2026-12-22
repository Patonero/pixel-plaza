import { WORLD_PADDING, getRoomDefinition, getRoomSize, obstacleBlocks, type CircleObstacle, type InteractiveProp, type PortalDefinition, type RectObstacle } from '../shared/world.js';

/** Map objects by id (#246): tests follow the map when a designer moves things. */
function find<T extends { id: string }>(list: readonly T[], roomId: string, id: string): T {
  const hit = list.find((o) => o.id === id);
  if (!hit) throw new Error(`${roomId}: no object ${id}`);
  return hit;
}
export const mapProp = (roomId: string, id: string): InteractiveProp => find(getRoomDefinition(roomId).props, roomId, id);
export const mapPortal = (roomId: string, id: string): PortalDefinition => find(getRoomDefinition(roomId).portals, roomId, id);
export const mapCircle = (roomId: string, id: string) => find(getRoomDefinition(roomId).obstacles, roomId, id) as CircleObstacle;
export const mapRect = (roomId: string, id: string) => find(getRoomDefinition(roomId).obstacles, roomId, id) as RectObstacle;
export const mapMob = (roomId: string, id: string) => find(getRoomDefinition(roomId).mobSpawns ?? [], roomId, id);
export const mapNpc = (roomId: string, id: string) => find(getRoomDefinition(roomId).npcs ?? [], roomId, id);

/** First grid point (row by row) with `clearance` px of open floor around it: a stand-in for "anywhere open". */
export function openSpot(roomId: string, clearance: number): { x: number; y: number } {
  const def = getRoomDefinition(roomId);
  const { width, height } = getRoomSize(roomId);
  const pad = WORLD_PADDING + clearance;
  for (let y = pad; y <= height - pad; y += 20) {
    for (let x = pad; x <= width - pad; x += 20) {
      if (!def.obstacles.some((o) => obstacleBlocks(o, x, y, clearance))) return { x, y };
    }
  }
  throw new Error(`${roomId}: no spot with ${clearance}px clearance`);
}

/** The room corner (inset 80 px) farthest from `p`: a spot out of reach of a prop. */
export function farFrom(roomId: string, p: { x: number; y: number }): { x: number; y: number } {
  const { width, height } = getRoomSize(roomId);
  const corners = [80, width - 80].flatMap((x) => [80, height - 80].map((y) => ({ x, y })));
  return corners.reduce((a, b) => (Math.hypot(b.x - p.x, b.y - p.y) > Math.hypot(a.x - p.x, a.y - p.y) ? b : a));
}
