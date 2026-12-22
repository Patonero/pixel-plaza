import { lintRoom, type MapIssue } from '@shared/mapLint';
import { MapFile, toRoomDefinition } from '@shared/mapSchema';
import { DUNGEON_ARENA_IDS, ROOM_IDS, getRoomDefinition, type RoomDefinition } from '@shared/world';


/**
 * What the server's publish check (server/maps.ts checkMap) will say, run in the browser on every edit (#250):
 * schema, then map lint on this room and on every room whose portals land in it.
 */
export function checkMapLocally(map: MapFile): MapIssue[] {
  const parsed = MapFile.safeParse(map);
  if (!parsed.success) return parsed.error.issues.map((i) => ({ roomId: map.id, objectId: '', message: `${i.path.join('.') || 'map'}: ${i.message}` }));
  const def = toRoomDefinition(parsed.data);
  // Read per call: ROOM_IDS grows when a room is made in the editor (#251)
  const KNOWN = new Set<string>([...ROOM_IDS, ...DUNGEON_ARENA_IDS, 'club-lounge', map.id]);
  const get = (id: string): RoomDefinition | undefined => (id === map.id ? def : KNOWN.has(id) ? getRoomDefinition(id) : undefined);
  const rooms = [def, ...[...KNOWN].filter((id) => id !== map.id).map((id) => get(id)!).filter((d) => d.portals.some((p) => p.targetRoomId === map.id))];
  return rooms.flatMap((d) => lintRoom(d, get)).map((i) => (i.roomId === map.id ? withObjectIds(map, i) : i));
}

/** Lint names arena markers by kind and order (`pack-0`, `player-spawn-1`); the editor needs the object ids (#252). */
function withObjectIds(map: MapFile, issue: MapIssue): MapIssue {
  const idOf = (kind: string, n: string) => map.objects.filter((o) => o.kind === kind)[Number(n)]?.id ?? `${kind}-${n}`;
  const objectId = issue.objectId.replace(/^(pack|enemy-zone|player-spawn)-(\d+)$/, (_, k: string, n: string) => idOf(k, n));
  const message = issue.message.replace(/\b(player-spawn)-(\d+)\b/g, (_, k: string, n: string) => idOf(k, n));
  return { ...issue, objectId, message };
}
