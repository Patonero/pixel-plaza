/**
 * Map pipeline decisions (#335), pure so tests cover them; scripts/maps-{pull,push,status}.ts do the I/O.
 * "Repo text" is a shared/maps file normalised with stringifyMap, the same text the server hashes as its baseline.
 */

const ROOM_SLUG = /^[a-z][a-z0-9-]{1,39}$/;

export interface StoredVersion {
  roomId: string;
  version: number;
  mapJson: string;
  baseHash: string;
}

export type PullStep =
  | { roomId: string; action: 'write'; text: string; created: boolean; version: number }
  | { roomId: string; action: 'skip'; reason: 'stale' | 'same' | 'filtered' | 'bad-id'; version: number };

/**
 * `maps:pull --local`: the newest version of each room becomes its repo file, unless a deploy since changed the room's
 * baseline (stale: that edit would overwrite newer repo work) or it already matches the repo.
 */
export function planLocalPull(
  rows: readonly StoredVersion[],
  repoText: (roomId: string) => string | null,
  hash: (text: string) => string,
  rooms: readonly string[] = []
): PullStep[] {
  return rows.map((row): PullStep => {
    const base = { roomId: row.roomId, version: row.version };
    if (!ROOM_SLUG.test(row.roomId)) return { ...base, action: 'skip', reason: 'bad-id' };
    if (rooms.length && !rooms.includes(row.roomId)) return { ...base, action: 'skip', reason: 'filtered' };
    const repo = repoText(row.roomId);
    if (row.baseHash !== hash(repo ?? '')) return { ...base, action: 'skip', reason: 'stale' };
    if (repo === row.mapJson) return { ...base, action: 'skip', reason: 'same' };
    return { ...base, action: 'write', text: row.mapJson, created: repo === null };
  });
}

export interface LiveRoom {
  roomId: string;
  /** Live published text, or the server's baseline when liveVersion is null */
  text: string;
  liveVersion: number | null;
  /** Base hash of the live version (null when nothing is published) */
  liveBaseHash: string | null;
}

export type RoomStatus =
  | { roomId: string; state: 'in-sync' | 'repo-ahead' }
  | { roomId: string; state: 'prod-edit' | 'drop'; version: number };

/**
 * `maps:status`: per room, the live server against the local repo.
 * - drop: prod has a published edit that is not in the repo, and the repo file changed since that edit's baseline, so
 *   the next deploy marks it stale and prod silently loses it (map_version_stale).
 * - prod-edit: a published edit not in the repo that survives a deploy (baseline unchanged); pull it to keep it.
 * - repo-ahead: no published edit and the repo differs from the server (ships with the next deploy).
 */
export function mapStatus(live: readonly LiveRoom[], repoText: (roomId: string) => string | null, hash: (text: string) => string): RoomStatus[] {
  return live.map((room): RoomStatus => {
    // A room made in the prod editor has no repo file: its versions' baseline is the empty text
    const repo = repoText(room.roomId) ?? '';
    if (repo === room.text) return { roomId: room.roomId, state: 'in-sync' };
    if (room.liveVersion === null) return { roomId: room.roomId, state: 'repo-ahead' };
    const state = room.liveBaseHash !== hash(repo) ? 'drop' : 'prod-edit';
    return { roomId: room.roomId, state, version: room.liveVersion };
  });
}

/** `maps:push`: refuse when the server holds a published edit the repo does not have, unless forced. */
export function pushBlock(room: LiveRoom, repo: string, force: boolean): string | null {
  if (room.text === repo) return 'already live';
  if (room.liveVersion !== null && !force) return `server has v${room.liveVersion}, not in the repo: run maps:pull first, or --force`;
  return null;
}
