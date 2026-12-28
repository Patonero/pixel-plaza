// Shared I/O for the map pipeline scripts (#335): repo files, server auth, argument parsing.
import 'dotenv/config';
import fs from 'node:fs';
import path from 'node:path';
import { MapFile, stringifyMap } from '../shared/mapSchema.js';
import type { LiveRoom } from '../server/mapsSync.js';

export const MAPS_DIR = path.resolve('shared', 'maps');
export const ROOM_SLUG = /^[a-z][a-z0-9-]{1,39}$/;

/** The repo map normalised the way the server hashes its baseline, or null when the room has no file. */
export function repoText(roomId: string): string | null {
  if (!ROOM_SLUG.test(roomId)) return null;
  const file = path.join(MAPS_DIR, `${roomId}.json`);
  return fs.existsSync(file) ? stringifyMap(MapFile.parse(JSON.parse(fs.readFileSync(file, 'utf8')))) : null;
}

export function writeRepo(roomId: string, text: string): void {
  if (!ROOM_SLUG.test(roomId)) throw new Error(`bad room id ${roomId}`);
  fs.writeFileSync(path.join(MAPS_DIR, `${roomId}.json`), text);
}

export function cliArgs(): { rooms: string[]; flags: Set<string>; value: (name: string) => string | undefined } {
  const argv = process.argv.slice(2);
  const flags = new Set(argv.filter((a) => a.startsWith('--')));
  const valued = new Set(['--note', '--url']);
  const rooms = argv.filter((a, i) => !a.startsWith('--') && !valued.has(argv[i - 1] ?? ''));
  const value = (name: string) => {
    const i = argv.indexOf(name);
    return i >= 0 ? argv[i + 1] : undefined;
  };
  return { rooms, flags, value };
}

/** Admin map API on PLAZA_URL (or --url): MAPS_API_TOKEN as a bearer token, else an admin PLAZA_SESSION cookie. */
export function mapApi(url?: string) {
  const base = (url || process.env.PLAZA_URL || 'https://pixel-plaza.fly.dev').replace(/\/$/, '');
  const token = process.env.MAPS_API_TOKEN?.trim();
  const session = process.env.PLAZA_SESSION?.trim();
  if (!token && !session) {
    console.error('Set MAPS_API_TOKEN (the server secret) or PLAZA_SESSION (an admin pp_session cookie).');
    process.exit(1);
  }
  const auth: Record<string, string> = token ? { Authorization: `Bearer ${token}` } : { Cookie: `pp_session=${session}` };
  const call = async <T>(route: string, init: RequestInit = {}): Promise<{ status: number; body: T }> => {
    const res = await fetch(`${base}/api/admin${route}`, { ...init, headers: { ...auth, 'Content-Type': 'application/json', ...init.headers } });
    return { status: res.status, body: (await res.json().catch(() => ({}))) as T };
  };
  const room = async (roomId: string): Promise<LiveRoom | null> => {
    const r = await call<{ text: string; liveVersion: number | null; versions: { version: number; baseHash: string }[] }>(`/maps/${roomId}`);
    if (r.status === 404) return null;
    if (r.status !== 200) throw new Error(`GET /maps/${roomId}: HTTP ${r.status}`);
    const live = r.body.versions.find((v) => v.version === r.body.liveVersion);
    return { roomId, text: r.body.text, liveVersion: r.body.liveVersion, liveBaseHash: live?.baseHash ?? null };
  };
  return { base, call, room };
}
