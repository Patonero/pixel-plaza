import { createHash } from 'node:crypto';
import { writeFileSync } from 'node:fs';
import path from 'node:path';
import { lintRoom } from '../shared/mapLint.js';
import { MapFile, stringifyMap, toRoomDefinition } from '../shared/mapSchema.js';
import { ROOM_MAPS } from '../shared/maps/index.js';
import { CLUB_LOUNGE_ROOM_DEFINITION, DUNGEON_ROOM_DEFINITIONS, ROOM_DEFINITIONS, applyRoomDefinition, type RoomDefinition } from '../shared/world.js';
import type { ProfileStore } from './db.js';

/**
 * Live map publishing (#247). The repo files are the baseline; a published version overrides one room until a deploy
 * changes that room's baseline (the version's base hash no longer matches), so stale edits never resurface.
 */
const baseline = new Map<string, string>(
  ROOM_MAPS.map((raw) => {
    const map = MapFile.parse(raw);
    return [map.id, stringifyMap(map)];
  })
);
const live = new Map<string, MapFile>();
const liveVersion = new Map<string, number>();

export const MAP_BODY_LIMIT = 512 * 1024;
const hash = (text: string) => createHash('sha256').update(text).digest('hex').slice(0, 16);

export const isMapRoomId = (roomId: string): boolean => baseline.has(roomId);
export const mapRoomIds = (): string[] => [...baseline.keys()];
export const baselineHash = (roomId: string): string => hash(baseline.get(roomId) ?? '');
export const liveMapOverrides = (): MapFile[] => [...live.values()];
export const liveMapVersion = (roomId: string): number | null => liveVersion.get(roomId) ?? null;
export const currentMapText = (roomId: string): string => {
  const map = live.get(roomId);
  return map ? stringifyMap(map) : (baseline.get(roomId) ?? '');
};

function currentDefs(): Map<string, RoomDefinition> {
  const all = [...Object.values(ROOM_DEFINITIONS), ...Object.values(DUNGEON_ROOM_DEFINITIONS), CLUB_LOUNGE_ROOM_DEFINITION];
  return new Map(all.map((d) => [d.id, d]));
}

export type MapCheck = { ok: true; map: MapFile; text: string } | { ok: false; errors: string[] };

/** Schema, id, then map lint for this room and for every room whose portals land in it. */
export function checkMap(roomId: string, raw: unknown): MapCheck {
  if (!isMapRoomId(roomId)) return { ok: false, errors: [`unknown room ${roomId}`] };
  const parsed = MapFile.safeParse(raw);
  if (!parsed.success) return { ok: false, errors: parsed.error.issues.map((i) => `${i.path.join('.') || 'map'}: ${i.message}`) };
  if (parsed.data.id !== roomId) return { ok: false, errors: [`map id ${parsed.data.id} does not match ${roomId}`] };
  const defs = currentDefs();
  const def = toRoomDefinition(parsed.data);
  defs.set(roomId, def);
  const get = (id: string) => defs.get(id);
  const linked = [...defs.values()].filter((d) => d.id === roomId || d.portals.some((p) => p.targetRoomId === roomId));
  const issues = linked.flatMap((d) => lintRoom(d, get));
  if (issues.length) return { ok: false, errors: issues.map((i) => `${i.roomId}/${i.objectId}: ${i.message}`) };
  return { ok: true, map: parsed.data, text: stringifyMap(parsed.data) };
}

function apply(map: MapFile, version: number | null): void {
  applyRoomDefinition(toRoomDefinition(map));
  if (version === null || stringifyMap(map) === baseline.get(map.id)) {
    live.delete(map.id);
    liveVersion.delete(map.id);
  } else {
    live.set(map.id, map);
    liveVersion.set(map.id, version);
  }
}

/** Stores a checked map as a new version and makes it live. */
export function publishMap(profiles: ProfileStore, map: MapFile, text: string, authorId: string, note: string): number {
  const version = profiles.insertMapVersion(map.id, text, baselineHash(map.id), authorId, note);
  apply(map, version);
  return version;
}

/** Dev only (MAPS_WRITE_REPO=1): also write the repo file so the edit can be committed. Room id is whitelisted. */
export function writeRepoMap(roomId: string, text: string): void {
  if (!isMapRoomId(roomId)) throw new Error(`unknown room ${roomId}`);
  writeFileSync(path.join(process.cwd(), 'shared', 'maps', `${roomId}.json`), text);
}

/** Boot: re-apply each room's newest version unless a deploy changed that room's baseline since. */
export function loadPublishedMaps(profiles: ProfileStore, log: (event: string, data: Record<string, unknown>) => void): void {
  // A second server in one process (tests) starts from the repo baseline
  for (const id of [...live.keys()]) apply(MapFile.parse(JSON.parse(baseline.get(id)!)), null);
  for (const row of profiles.latestMapVersions()) {
    if (!isMapRoomId(row.roomId)) continue;
    if (row.baseHash !== baselineHash(row.roomId)) {
      log('map_version_stale', { roomId: row.roomId, version: row.version });
      continue;
    }
    const check = checkMap(row.roomId, JSON.parse(row.mapJson));
    if (!check.ok) {
      log('map_version_invalid', { roomId: row.roomId, version: row.version, errors: check.errors.slice(0, 5) });
      continue;
    }
    apply(check.map, row.version);
  }
}
