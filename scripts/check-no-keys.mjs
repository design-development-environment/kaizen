import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const webDistDir = path.join(root, 'apps', 'web', 'dist');
const requireDist = process.argv.includes('--require-dist');

const bannedPrefix = ['nv', 'api', '-'].join('');
const distBannedTerms = [
  bannedPrefix,
  'NVIDIA_API_KEY',
  'SUPABASE_SERVICE_ROLE_KEY',
  'service_role',
];
// Case-insensitive model secrecy terms forbidden in built bundles users download.
const distBannedCaseInsensitive = [
  ['nv', 'idia'].join(''),
  ['nemo', 'tron'].join(''),
];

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
const visited = new Set();
let totalFiles = 0;
let distFiles = 0;

function isInsideDist(filePath) {
  const rel = path.relative(root, filePath).split(path.sep);
  return rel.includes('dist');
}

function scanFile(full) {
  const resolved = path.resolve(full);
  if (visited.has(resolved)) return;
  visited.add(resolved);

  const ext = path.extname(resolved).toLowerCase();
  if (binaryExts.has(ext)) return;

  const base = path.basename(resolved);
  if (base.startsWith('.env') && base !== '.env.example') return;

  const inDist = isInsideDist(resolved);
  const content = fs.readFileSync(resolved, 'utf8');
  totalFiles += 1;
  if (inDist) distFiles += 1;

  const rel = path.relative(root, resolved);
  if (content.includes(bannedPrefix)) {
    hits.push(`${rel} (disallowed key prefix)`);
    return;
  }

  if (inDist) {
    for (const term of distBannedTerms) {
      if (term !== bannedPrefix && content.includes(term)) {
        hits.push(`${rel} (disallowed bundle term: ${term})`);
        return;
      }
    }
    const lower = content.toLowerCase();
    for (const term of distBannedCaseInsensitive) {
      if (lower.includes(term)) {
        hits.push(`${rel} (disallowed model-secrecy term: ${term})`);
        return;
      }
    }
  }
}

function walk(dir) {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    if (ignoreDirs.has(entry.name)) continue;
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      walk(full);
    } else if (entry.isFile()) {
      scanFile(full);
    }
  }
}

walk(root);

const distExists = fs.existsSync(webDistDir);
if (distExists) {
  walk(webDistDir);
} else if (requireDist) {
  console.error(
    `Secret scan failed: expected built bundle at ${path.relative(root, webDistDir)}, but it does not exist.`,
  );
  process.exit(1);
}

if (requireDist && distFiles === 0) {
  console.error(
    `Secret scan failed: ${path.relative(root, webDistDir)} contains no scannable files.`,
  );
  process.exit(1);
}

if (hits.length > 0) {
  console.error('Secret scan found disallowed strings in:', hits.join(', '));
  process.exit(1);
}

const distSummary = distExists
  ? `${distFiles} dist file(s) scanned`
  : 'dist not present (run after build or pass --require-dist)';

console.log(
  `Secret prefix scan passed (0 matches across ${totalFiles} files; ${distSummary}).`,
);
