import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const newsletterSource = readFileSync(new URL('../src/components/preview/PaperNewsletter.astro', import.meta.url), 'utf8');
const webhookSource = readFileSync(new URL('../webhook.mjs', import.meta.url), 'utf8');

test('home newsletter form posts to the public subscription hook and swaps to a success state', () => {
  assert.match(newsletterSource, /action="\/hooks\/subscribe-atrani-newsletter"/);
  assert.match(newsletterSource, /fetch\(form\.action/);
  assert.match(newsletterSource, /is-success/);
});

test('webhook exposes a hardened Ghost newsletter subscription endpoint', () => {
  assert.match(webhookSource, /GHOST_ADMIN_API_KEY/);
  assert.match(webhookSource, /POST \/hooks\/subscribe-atrani-newsletter/);
  assert.match(webhookSource, /handleNewsletterSignup/);
  assert.match(webhookSource, /ghost\/api\/admin\/members\//);
  assert.match(webhookSource, /GHOST_NEWSLETTER_ID/);
});
