// Writes published maps into shared/maps/ for a PR (#247, #335).
//   npm run maps:pull -- --local [room...]   newest versions from the local SQLite file (read-only, no cookie)
//   npm run maps:pull [-- --url <server>] [room...]   live maps from a server (MAPS_API_TOKEN or PLAZA_SESSION)
import { DatabaseSync } from 'node:sqlite';
import { mapTextHash } from '../server/maps.js';
import { planLocalPull, type StoredVersion } from '../server/mapsSync.js';
import { writeMapIndex } from './maps-index.mjs';
import { ROOM_SLUG, cliArgs, mapApi, repoText, writeRepo } from './mapsCli.js';

const { rooms, flags, value } = cliArgs();
let written = 0;
let created = 0;

if (flags.has('--local')) {
  const file = process.env.DATABASE_PATH || 'data/pixel-plaza.sqlite';
  const db = new DatabaseSync(file, { readOnly: true });
  const rows = (
    db
      .prepare(
        `SELECT m.room_id, m.version, m.map_json, m.base_hash FROM map_versions m
         JOIN (SELECT room_id, MAX(version) AS v FROM map_versions GROUP BY room_id) t ON t.room_id = m.room_id AND t.v = m.version`
      )
      .all() as { room_id: string; version: number; map_json: string; base_hash: string }[]
  ).map((r): StoredVersion => ({ roomId: r.room_id, version: r.version, mapJson: r.map_json, baseHash: r.base_hash }));
  db.close();
  for (const step of planLocalPull(rows, repoText, mapTextHash, rooms)) {
    if (step.action === 'write') {
      writeRepo(step.roomId, step.text);
      written++;
      if (step.created) created++;
      console.log(`wrote shared/maps/${step.roomId}.json (v${step.version})`);
    } else if (step.reason === 'stale') {
      console.warn(`skipped ${step.roomId} v${step.version}: stale (the repo file changed since it was published)`);
    } else if (step.reason === 'bad-id') console.warn(`skipped ${step.roomId}: bad room id`);
  }
} else {
  const api = mapApi(value('--url'));
  const r = await api.call<{ maps: Record<string, unknown> }>('/maps-export');
  if (r.status !== 200) {
    console.error(`maps-export: HTTP ${r.status}`);
    process.exit(1);
  }
  for (const [roomId, text] of Object.entries(r.body.maps)) {
    if (rooms.length && !rooms.includes(roomId)) continue;
    // The slug check keeps the path inside shared/maps; a new file is a room made in the editor (#251)
    if (!ROOM_SLUG.test(roomId) || typeof text !== 'string') {
      console.warn(`skipped ${roomId}`);
      continue;
    }
    if (repoText(roomId) === null) created++;
    writeRepo(roomId, text);
    written++;
    console.log(`wrote shared/maps/${roomId}.json`);
  }
}
if (created) writeMapIndex();
console.log(written ? `${written} map(s) pulled. Run npm test, then commit.` : 'Nothing to pull: published maps match the repo.');
