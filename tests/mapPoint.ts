import { ROOM_MAPS } from '../shared/maps/index.js';

/** A map object's position from the shipped map file, so tests follow map edits instead of pinning coordinates. */
export function mapPoint(roomId: string, objectId: string): { x: number; y: number } {
  const map = ROOM_MAPS.find((m) => m.id === roomId) as { objects: { id: string; x: number; y: number }[] } | undefined;
  const obj = map?.objects.find((o) => o.id === objectId);
  if (!obj) throw new Error(`${roomId} has no object ${objectId}`);
  return { x: obj.x, y: obj.y };
}
