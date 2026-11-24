import assert from 'node:assert/strict';
import test from 'node:test';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, readlinkSync, realpathSync, existsSync, readdirSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

// Exercise the real script against disposable files and stubbed server commands.
// No network, production repository, service or external form is touched.
function sandbox() {
  const root = realpathSync(mkdtempSync(join(tmpdir(), 'atrani-deploy-test-')));
  const app = join(root, 'app'), bin = join(root, 'bin'), fixture = join(root, 'fixture');
  for (const dir of [app, bin, fixture, join(app, '.git'), join(app, 'dist'), join(app, 'node_modules')]) mkdirSync(dir, { recursive: true });
  writeFileSync(join(app, '.env'), 'TEST_ONLY=1\n');
  writeFileSync(join(app, 'dist/index.html'), 'old');
  writeFileSync(join(app, 'dist/sitemap-index.xml'), '<old/>');
  writeFileSync(join(fixture, 'package.json'), '{}');
  mkdirSync(join(fixture, 'scripts'));
  writeFileSync(join(fixture, 'scripts/verify-route-migration.mjs'), "if (process.env.TEST_MISSING_URL) process.exitCode = 4;");
  const archive = join(root, 'archive.tar');
  const tar = spawnSync('tar', ['-cf', archive, '-C', fixture, '.']);
  assert.equal(tar.status, 0);
  const shim = (name, content) => writeFileSync(join(bin, name), content, { mode: 0o755 });
  shim('flock', '#!/bin/sh\nexit 0\n');
  shim('git', '#!/bin/sh\ncase "$1" in\n archive) cat "$TEST_ARCHIVE" ;;\n rev-parse) echo "${TEST_REVISION:-abc123}" ;;\n branch) echo main ;;\n *) exit 0 ;;\nesac\n');
  shim('npm', '#!/bin/sh\n[ "$1" = ci ] && exit 0\n[ "$TEST_BUILD_FAIL" = 1 ] && exit 7\nmkdir -p dist\necho new > dist/index.html\necho sitemap > dist/sitemap-index.xml\necho discovery > dist/llms.txt\n');
  shim('sudo', '#!/bin/sh\n[ "$TEST_RESTART_FAIL" = 1 ] && [ "$1" = systemctl ] && [ "$2" = restart ] && exit 9\nexit 0\n');
  shim('curl', '#!/bin/sh\nexit 0\n');
  // Native rename is atomic on both macOS and Linux, equivalent to GNU mv -Tf.
  shim('mv', `#!${process.execPath}\nconst fs=require('node:fs');const a=process.argv.slice(2).filter(v=>!v.startsWith('-'));fs.renameSync(a[0],a[1]);\n`);
  const env = { ...process.env, PATH: `${bin}:${process.env.PATH}`, ATRANI_APP_DIR: app,
    ATRANI_BACKUP_DIR: join(root, 'releases'), ATRANI_DEPLOY_LOCK: join(root, 'lock'), TEST_ARCHIVE: archive };
  const run = (mode = '--rebuild-only', overrides = {}) => spawnSync('bash', [new URL('../deploy.sh', import.meta.url).pathname, ...[mode].flat()], { env: { ...env, ...overrides }, encoding: 'utf8' });
  return { root, app, run, dispose: () => rmSync(root, { recursive: true, force: true }) };
}

test('failed release build leaves the old site available and removes temporary staging', () => {
  const s = sandbox();
  try {
    assert.equal(s.run('--rebuild-only', { TEST_BUILD_FAIL: '1' }).status, 7);
    assert.equal(readlinkSync(join(s.app, 'current')), join(s.app, 'dist'));
    assert.equal(readFileSync(join(s.app, 'dist/index.html'), 'utf8'), 'old');
    assert.ok(!readdirSync(s.app).some((name) => name.startsWith('.deploy-build.')));
  } finally { s.dispose(); }
});

test('activation keeps the old release intact and explicit rollback swaps versions', () => {
  const s = sandbox();
  try {
    const result = s.run();
    assert.equal(result.status, 0, result.stdout + result.stderr);
    const release = readlinkSync(join(s.app, 'current'));
    assert.equal(readFileSync(join(release, 'index.html'), 'utf8').trim(), 'new');
    assert.equal(readFileSync(join(s.app, 'dist/index.html'), 'utf8'), 'old');
    assert.equal(s.run('--rollback').status, 0);
    assert.equal(readlinkSync(join(s.app, 'current')), join(s.app, 'dist'));
    assert.equal(s.run('--rollback').status, 0);
    assert.equal(readlinkSync(join(s.app, 'current')), release);
  } finally { s.dispose(); }
});

test('service failure after activation restores the old static site', () => {
  const s = sandbox();
  try {
    assert.equal(s.run('deploy', { TEST_RESTART_FAIL: '1' }).status, 9);
    assert.equal(readlinkSync(join(s.app, 'current')), join(s.app, 'dist'));
    assert.equal(readFileSync(join(s.app, 'current/index.html'), 'utf8'), 'old');
    assert.ok(!existsSync(join(s.app, 'previous')));
  } finally { s.dispose(); }
});


test('a full deploy keeps the live release when a published address would disappear', () => {
  const s = sandbox();
  try {
    assert.equal(s.run('deploy', { TEST_MISSING_URL: '1' }).status, 4);
    assert.equal(readFileSync(join(s.app, 'current/index.html'), 'utf8'), 'old');
  } finally { s.dispose(); }
});

test('direct publication pins the candidate and runs the full URL migration check', () => {
  const s = sandbox();
  const revision = 'a'.repeat(40);
  const mode = ['--from-commit', revision];
  try {
    const stale = s.run(mode);
    assert.equal(stale.status, 1);
    assert.match(stale.stdout, /candidate changed/);
    const blocked = s.run(mode, { TEST_REVISION: revision, TEST_MISSING_URL: '1' });
    assert.equal(blocked.status, 4);
    assert.equal(readlinkSync(join(s.app, 'current')), join(s.app, 'dist'));
    const accepted = s.run(mode, { TEST_REVISION: revision });
    assert.equal(accepted.status, 0, accepted.stdout + accepted.stderr);
    assert.equal(readFileSync(join(s.app, 'current/index.html'), 'utf8').trim(), 'new');
  } finally { s.dispose(); }
});
