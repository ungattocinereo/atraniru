import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { lstatSync, readdirSync, readFileSync, readlinkSync } from 'node:fs';
import { join } from 'node:path';

const defaultRef = 'refs/heads/codex/atrani-paper-release';
const roots = /^(?:src|public|scripts|tests|demo)\//;
const configs = /^(?:package[^/]*|(?:astro|vite|tailwind|postcss)\.config\.[^/]+|tsconfig(?:\.[^/]+)?\.json|\.(?:dockerignore|env\.example|gitignore|node-version|npmrc|nvmrc)|Caddyfile|Dockerfile|compose\.ya?ml|[^/]+\.service|deploy\.sh|rebuild\.sh|webhook\.mjs)$/;
// The Astro build currently has no integrations that add file extensions to routing.
const pageExtensions = /\.(?:astro|html|markdown|mdown|mkdn|mkd|mdwn|md|js|ts)$/;

function git(...args) {
  return execFileSync('git', args, { encoding: 'utf8', maxBuffer: 16 * 1024 * 1024, env: { ...process.env, GIT_OPTIONAL_LOCKS: '0' } }).trimEnd();
}

function localEntry(path) {
  try {
    return lstatSync(path);
  } catch (error) {
    if (error.code !== 'ENOENT' && error.code !== 'ENOTDIR') throw error;
    return null;
  }
}

function* pageFiles(directory) {
  if (!localEntry(directory)?.isDirectory()) return;
  for (const entry of readdirSync(directory, { withFileTypes: true })) {
    if (/^[._]/.test(entry.name) && entry.name !== '.well-known') continue;
    const path = `${directory}/${entry.name}`;
    if (entry.isDirectory()) yield* pageFiles(path);
    else if ((entry.isFile() || entry.isSymbolicLink()) && pageExtensions.test(entry.name)) yield path;
  }
}

function compare(ref) {
  const root = git('rev-parse', '--show-toplevel');
  process.chdir(root);
  const revision = git('rev-parse', '--verify', '--end-of-options', `${ref}^{commit}`);
  const hashAlgorithm = git('rev-parse', '--show-object-format');
  const entries = new Map();
  for (const entry of git('ls-tree', '-rz', '--full-tree', revision).split('\0').filter(Boolean)) {
    const boundary = entry.indexOf('\t');
    const [mode, type, oid] = entry.slice(0, boundary).split(' ');
    const path = entry.slice(boundary + 1);
    if (type === 'blob' && (mode === '120000' || roots.test(path) || configs.test(path))) {
      entries.set(path, { mode, oid });
    }
  }

  const differences = [];
  for (const [path, { mode, oid }] of entries) {
    const file = join(root, path);
    const entry = localEntry(file);
    if (!entry) {
      differences.push(`отсутствует ${JSON.stringify(path)}`);
      continue;
    }

    const symlink = mode === '120000';
    if (symlink ? !entry.isSymbolicLink() : !entry.isFile()) {
      differences.push(`изменился тип ${JSON.stringify(path)}`);
      continue;
    }

    const content = symlink ? readlinkSync(file, { encoding: 'buffer' }) : readFileSync(file);
    const actual = createHash(hashAlgorithm).update(`blob ${content.length}\0`).update(content).digest('hex');
    const wrongMode = !symlink && Boolean(entry.mode & 0o100) !== (mode === '100755');
    if (actual !== oid || wrongMode) differences.push(`изменено ${JSON.stringify(path)}`);
  }

  for (const path of pageFiles('src/pages')) {
    if (!entries.has(path)) differences.push(`новый маршрут ${JSON.stringify(path)}`);
  }

  console.log(`Релиз ${revision} (${ref}), проверено файлов: ${entries.size}`);
  if (differences.length) {
    console.error(differences.sort().join('\n'));
    process.exitCode = 1;
  }
}

try {
  if (process.argv.length > 3) throw new Error('Использование: node scripts/check-release-sync.mjs [git-ref]');
  compare(process.argv[2] ?? defaultRef);
} catch (error) {
  console.error(`Проверка не выполнена: ${error.message}`);
  process.exitCode = 2;
}
