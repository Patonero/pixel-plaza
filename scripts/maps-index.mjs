// Rewrites shared/maps/index.ts from the JSON files in shared/maps (#251). Usage: npm run maps:index
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

export function writeMapIndex(dir = path.resolve('shared', 'maps')) {
  const ids = fs.readdirSync(dir).filter((f) => f.endsWith('.json')).map((f) => f.slice(0, -5)).sort();
  const name = (id) => `m_${id.replace(/-/g, '_')}`;
  const text = [
    '// Generated list of room maps (#245); add a room = add its JSON here.',
    ...ids.map((id) => `import ${name(id)} from './${id}.json' with { type: 'json' };`),
    '',
    'export const ROOM_MAPS: readonly unknown[] = [',
    ...ids.map((id) => `  ${name(id)},`),
    '];',
    '',
  ].join('\n');
  fs.writeFileSync(path.join(dir, 'index.ts'), text);
  return ids.length;
}

if (import.meta.url === pathToFileURL(process.argv[1]).href) console.log(`shared/maps/index.ts: ${writeMapIndex()} maps`);
