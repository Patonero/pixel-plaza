// Release check (#335): per room, the live server against the local repo. Exits 1 when a deploy of this checkout would
// drop a published edit (the server would skip it as map_version_stale). Usage:
//   MAPS_API_TOKEN=... npm run maps:status [-- --url <server>]
import { mapTextHash } from '../server/maps.js';
import { mapStatus, type LiveRoom } from '../server/mapsSync.js';
import { cliArgs, mapApi, repoText } from './mapsCli.js';

const { value } = cliArgs();
const api = mapApi(value('--url'));
const list = await api.call<{ maps: { roomId: string; liveVersion: number | null }[] }>('/maps');
if (list.status !== 200) {
  console.error(`GET /maps: HTTP ${list.status}`);
  process.exit(1);
}
const live: LiveRoom[] = [];
for (const m of list.body.maps) {
  const room = m.liveVersion === null ? null : await api.room(m.roomId);
  live.push(room ?? { roomId: m.roomId, text: repoText(m.roomId) ?? '', liveVersion: null, liveBaseHash: null });
}
const rows = mapStatus(live, repoText, mapTextHash).filter((r) => r.state !== 'in-sync');
const label = { drop: 'DROPS ON DEPLOY', 'prod-edit': 'prod edit not in repo', 'repo-ahead': 'repo ahead (ships next deploy)' } as const;
for (const r of rows) console.log(`${r.roomId}: ${label[r.state as keyof typeof label]}${'version' in r ? ` (v${r.version})` : ''}`);
const drops = rows.filter((r) => r.state === 'drop');
if (drops.length) {
  console.error(`\n${drops.length} published edit(s) would be lost: npm run maps:pull -- ${drops.map((r) => r.roomId).join(' ')}, then commit.`);
  process.exit(1);
}
console.log(rows.length ? '\nNo published edit is lost by deploying this checkout.' : `All ${live.length} rooms match ${api.base}.`);
