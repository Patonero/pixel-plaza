// Writes live published maps into shared/maps/ for a PR (#247).
// Usage: PLAZA_SESSION=<pp_session cookie of an admin> [PLAZA_URL=https://pixel-plaza.fly.dev] npm run maps:pull
import fs from 'node:fs';
import path from 'node:path';
import { writeMapIndex } from './maps-index.mjs';

const base = (process.env.PLAZA_URL || 'https://pixel-plaza.fly.dev').replace(/\/$/, '');
const session = process.env.PLAZA_SESSION;
if (!session) {
  console.error('Set PLAZA_SESSION to an admin pp_session cookie.');
  process.exit(1);
}

const res = await fetch(`${base}/api/admin/maps-export`, { headers: { Cookie: `pp_session=${session}` } });
if (!res.ok) {
  console.error(`maps-export: HTTP ${res.status}`);
  process.exit(1);
}
const { maps } = await res.json();
const dir = path.resolve('shared', 'maps');
let written = 0;
let created = 0;
for (const [roomId, text] of Object.entries(maps)) {
  // The slug check keeps the path inside shared/maps; a new file is a room made in the editor (#251)
  const file = path.join(dir, `${roomId}.json`);
  if (!/^[a-z][a-z0-9-]{1,39}$/.test(roomId) || typeof text !== 'string') {
    console.warn(`skipped ${roomId}`);
    continue;
  }
  if (!fs.existsSync(file)) created++;
  fs.writeFileSync(file, text);
  written++;
  console.log(`wrote shared/maps/${roomId}.json`);
}
if (created) writeMapIndex(dir);
console.log(written ? `${written} map(s) pulled. Run npm test, then commit.` : 'No published maps differ from the repo.');
