import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const bannedPrefix = ['nv', 'api', '-'].join('');
const ignoreDirs = new Set([
  '.git',
  'node_modules',
  'target',
  'gen',
  '.vite',
  'coverage',
]);
const binaryExts = new Set([
  '.png',
  '.jpg',
  '.jpeg',
  '.ico',
  '.icns',
  '.woff',
  '.woff2',
  '.zip',
  '.dmg',
  '.exe',
]);

const hits = [];

function walk(dir) {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    if (ignoreDirs.has(entry.name)) continue;
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      walk(full);
    } else {
      const ext = path.extname(entry.name).toLowerCase();
      if (binaryExts.has(ext)) continue;
      if (entry.name.startsWith('.env') && entry.name !== '.env.example') continue;
      const content = fs.readFileSync(full, 'utf8');
      if (content.includes(bannedPrefix)) {
        hits.push(path.relative(root, full));
      }
    }
  }
}

walk(root);

if (hits.length > 0) {
  console.error('Found disallowed key prefix in:', hits.join(', '));
  process.exit(1);
}

console.log('Secret prefix scan passed (0 matches).');
