// Writes live published maps into shared/maps/ for a PR (#247).
// Usage: PLAZA_SESSION=<pp_session cookie of an admin> [PLAZA_URL=https://pixel-plaza.fly.dev] npm run maps:pull
import fs from 'node:fs';
import path from 'node:path';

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
for (const [roomId, text] of Object.entries(maps)) {
  // Only overwrite files that already exist: the server's room ids never build a new path
  const file = path.join(dir, `${roomId}.json`);
  if (!/^[a-z0-9-]+$/.test(roomId) || !fs.existsSync(file) || typeof text !== 'string') {
    console.warn(`skipped ${roomId}`);
    continue;
  }
  fs.writeFileSync(file, text);
  written++;
  console.log(`wrote shared/maps/${roomId}.json`);
}
console.log(written ? `${written} map(s) pulled. Run npm test, then commit.` : 'No published maps differ from the repo.');
