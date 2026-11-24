// prepare -> bake -> pack, with --quality draft|final handed to bake.
// Usage: npm run atrani-blender:build -- [--quality draft|final]
import { spawnSync } from 'node:child_process';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '../..');
const argv = process.argv.slice(2);
const qi = argv.indexOf('--quality');
const quality = qi >= 0 ? argv[qi + 1] : 'draft';
if (!['draft', 'final'].includes(quality)) {
  console.error(`--quality must be draft or final, got ${quality}`);
  process.exit(2);
}
for (const args of [['run', 'atrani-blender:prepare'],
  ['run', 'atrani-blender:bake', '--', '--quality', quality],
  ['run', 'atrani-blender:pack']]) {
  console.log(`\n> npm ${args.join(' ')}`);
  const r = spawnSync('npm', args, { cwd: ROOT, stdio: 'inherit' });
  if (r.status !== 0) process.exit(r.status ?? 1);
}
