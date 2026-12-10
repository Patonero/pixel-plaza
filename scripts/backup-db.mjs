import fs from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';

const sourcePath = (process.env.DATABASE_PATH || '/data/pixel-plaza.sqlite').trim();
const timestamp = new Date().toISOString().replace(/[:.]/g, '-');
const defaultDestPath = path.join(
  path.dirname(sourcePath),
  'backups',
  `pixel-plaza-${timestamp}.sqlite`
);
const destPath = path.resolve(process.argv[2] || defaultDestPath);

if (!fs.existsSync(sourcePath)) {
  console.error(`Source database not found: ${sourcePath}`);
  process.exit(1);
}

fs.mkdirSync(path.dirname(destPath), { recursive: true });

const db = new DatabaseSync(sourcePath, { readOnly: true });
try {
  db.exec('PRAGMA busy_timeout = 5000;');
  const escapedDest = destPath.replace(/'/g, "''");
  db.exec(`VACUUM INTO '${escapedDest}'`);
} finally {
  db.close();
}

const { size } = fs.statSync(destPath);
const sizeKb = (size / 1024).toFixed(1);
console.log(`SQLite backup created: ${destPath} (${sizeKb} KB)`);
