// Publishes one repo map to a server without a deploy (#335). Usage:
//   MAPS_API_TOKEN=... npm run maps:push -- <room> [--note "text"] [--force] [--url <server>]
// The server runs the same checks as the editor (schema, lint, versioning, revert). Commit the same file so the next
// deploy keeps it.
import { pushBlock } from '../server/mapsSync.js';
import { cliArgs, mapApi, repoText } from './mapsCli.js';

const { rooms, flags, value } = cliArgs();
const roomId = rooms[0];
const text = roomId ? repoText(roomId) : null;
if (!roomId || text === null) {
  console.error('Usage: npm run maps:push -- <room> [--note "text"] [--force]   (the room needs a shared/maps file)');
  process.exit(1);
}
const api = mapApi(value('--url'));
const live = await api.room(roomId);
const map = JSON.parse(text);
const note = value('--note') ?? 'maps:push';
if (!live) {
  // A room made locally: create it (published as v1)
  const r = await api.call<{ version?: number; errors?: string[]; error?: string }>('/maps', { method: 'POST', body: JSON.stringify({ map }) });
  report(r);
} else {
  const block = pushBlock(live, text, flags.has('--force'));
  if (block === 'already live') {
    console.log(`${roomId}: already live on ${api.base}`);
    process.exit(0);
  }
  if (block) {
    console.error(`${roomId}: ${block}`);
    process.exit(1);
  }
  report(await api.call(`/maps/${roomId}`, { method: 'PUT', body: JSON.stringify({ map, note }) }));
}

function report(r: { status: number; body: { version?: number; errors?: string[]; error?: string } }): void {
  if (r.status === 200 && r.body.version) {
    console.log(`${roomId}: published v${r.body.version} on ${api.base}`);
    return;
  }
  console.error(`${roomId}: HTTP ${r.status} ${r.body.error ?? ''}`);
  for (const e of r.body.errors ?? []) console.error(`  ${e}`);
  process.exit(1);
}
