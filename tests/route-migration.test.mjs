import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { checkMigration } from '../scripts/verify-route-migration.mjs';

const xml = paths => '<urlset>' + paths.map(path => '<url><loc>https://atrani.ru' + path + '</loc></url>').join('') + '</urlset>';
test('a release must contain a real page for each old URL or its permanent destination', () => {
  const dir = mkdtempSync(join(tmpdir(), 'atrani-urls-'));
  try {
    mkdirSync(join(dir, 'tours-moto'));
    writeFileSync(join(dir, 'index.html'), 'home');
    writeFileSync(join(dir, 'tours-moto/index.html'), 'tour');
    const previous = xml(['/', '/tours-vespa', '/blog/a', '/blog/page/16']);
    const next = xml(['/', '/tours-moto', '/blog/a']);
    const result = checkMigration(previous, next, 'redir /tours-vespa /tours-moto{redirect_query} 308', dir);
    assert.deepEqual(result, { total: 4, moved: [['/tours-vespa', '/tours-moto']], missing: ['/blog/a', '/blog/page/16'] });
  } finally { rmSync(dir, { recursive: true, force: true }); }
});
