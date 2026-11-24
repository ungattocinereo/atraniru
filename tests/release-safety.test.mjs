import assert from 'node:assert/strict';
import test from 'node:test';
import { mkdtempSync, mkdirSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { productionIssues, checkGhostContent } from '../scripts/check-production.mjs';
import { verifyDist } from '../scripts/verify-dist.mjs';
import { reportGhostFailure } from '../src/lib/ghostSafety.mjs';
import { usableAvailability } from '../src/lib/availabilitySafety.mjs';

const env = {
  GHOST_URL: 'http://127.0.0.1:40002/blog', GHOST_PUBLIC_URL: 'https://atrani.ru/blog',
  CONTENT_API_KEY: 'content-key', GHOST_ADMIN_API_KEY: `${'a'.repeat(24)}:${'b'.repeat(64)}`,
  TELEGRAM_BOT_TOKEN: 'bot-key', TELEGRAM_CHAT_ID: '-100123456789', WEBHOOK_SECRET: 'c'.repeat(48),
};

test('missing, failed or stale calendar feeds never imply that every day is free', () => {
  const now = Date.now();
  const apartment = { bookedDates: [], feedsFailed: 0, totalFeeds: 1 };
  const fresh = { generated: new Date(now).toISOString(), apartments: { room: apartment } };
  assert.equal(usableAvailability(fresh, 'room', now), apartment);
  assert.equal(usableAvailability(fresh, 'missing', now), null);
  assert.equal(usableAvailability({ ...fresh, generated: new Date(now - 49 * 3600000).toISOString() }, 'room', now), null);
  assert.equal(usableAvailability({ ...fresh, apartments: { room: { ...apartment, feedsFailed: 1 } } }, 'room', now), null);
});

test('production guard rejects missing credentials and local public URLs without disclosing values', () => {
  assert.deepEqual(productionIssues(env), []);
  assert.deepEqual(productionIssues({ ...env, GHOST_ADMIN_API_KEY: undefined }), []);
  const privateValue = 'private-value-123';
  const issues = productionIssues({ ...env, GHOST_PUBLIC_URL: 'http://localhost:40002/blog', GHOST_ADMIN_API_KEY: privateValue, WEBHOOK_SECRET: '' });
  assert.ok(issues.some((issue) => issue.includes('GHOST_PUBLIC_URL')));
  assert.ok(issues.some((issue) => issue.includes('WEBHOOK_SECRET')));
  assert.ok(!issues.join().includes(privateValue));
  assert.ok(productionIssues({ ...env, CONTENT_API_KEY: 'YOUR_GHOST_CONTENT_API_KEY' }).length);
});

test('Ghost preflight accepts published posts and rejects unavailable or empty CMS safely', async () => {
  await checkGhostContent(env, async () => ({ ok: true, json: async () => ({ posts: [{ id: '1' }] }) }));
  for (const fetcher of [async () => ({ ok: false }), async () => ({ ok: true, json: async () => ({ posts: [] }) }),
    async () => { throw new Error(`https://cms.invalid/?key=${env.CONTENT_API_KEY}`); }]) {
    await assert.rejects(() => checkGhostContent(env, fetcher), (error) => error.message.includes('Release cancelled') && !error.message.includes(env.CONTENT_API_KEY));
  }
});

test('Ghost logging never prints upstream request details and fails a strict release', () => {
  const messages = [];
  const error = { code: 'ECONNREFUSED', message: `request key=${env.CONTENT_API_KEY}`, config: { key: env.CONTENT_API_KEY } };
  reportGhostFailure('Posts unavailable', error, { strict: false, logger: (message) => messages.push(message) });
  assert.deepEqual(messages, ['[Ghost] Posts unavailable: ECONNREFUSED']);
  assert.throws(() => reportGhostFailure('Posts unavailable', error, { strict: true, logger: () => {} }), /Release cancelled/);
});

test('artifact guard understands compressed HTML and catches missing anchors, files and secrets', () => {
  const dir = mkdtempSync(join(tmpdir(), 'atrani-artifact-test-'));
  const put = (name, content) => { const path = join(dir, name); mkdirSync(join(path, '..'), { recursive: true }); writeFileSync(path, content); };
  const html = '<html><head><meta name=description content="Routes > timetables"><link rel=canonical href=https://atrani.ru/></head><body><h1>Page</h1><div id=details></div><a href=/#details>Details</a></body></html>';
  try {
    for (const name of ['index.html', 'apartments/index.html', 'contacts/index.html', 'experience/index.html', 'transport/index.html', 'tours-moto/index.html', 'blog/index.html', '404.html']) put(name, html);
    for (const name of ['robots.txt', 'llms.txt', 'sitemap-index.xml', 'sitemap-0.xml', 'data/availability.json']) put(name, '{}');
    put('tours-vespa/index.html', '<meta http-equiv=refresh content="0;url=/tours-moto">');
    assert.deepEqual(verifyDist(dir, { requireBlog: false }), []);
    assert.ok(verifyDist(dir).some((issue) => issue.includes('No published blog articles')));
    put('index.html', html.replace('href=/#details', 'href=/#missing') + '<img src=/missing-image.webp>private-client-secret');
    const issues = verifyDist(dir, { env: { CONTENT_API_KEY: 'private-client-secret' }, requireBlog: false });
    assert.ok(issues.some((issue) => issue.includes('Missing anchor')));
    assert.ok(issues.some((issue) => issue.includes('missing-image.webp')));
    assert.ok(issues.some((issue) => issue.includes('Embedded credential')));
    assert.ok(!issues.join().includes('private-client-secret'));
  } finally { rmSync(dir, { recursive: true, force: true }); }
});
