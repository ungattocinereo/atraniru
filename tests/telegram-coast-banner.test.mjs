import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import test from 'node:test';

const read = path => readFileSync(new URL('../' + path, import.meta.url), 'utf8');
const home = read('src/pages/index.astro');
const spread = read('src/components/preview/PaperHomeContent.astro');

test('the public home places coast news beside the subscription form', () => {
  assert.match(home, /<PaperHomeContent\s*\/>/);
  assert.match(spread, /id="telegram-news"[\s\S]*?<PaperNewsletter\s*\/>/);
  assert.match(spread, /<h2 id="telegram-heading">Новости побережья[\s\S]*?Telegram<\/h2>[\s\S]*?Меж двух лимонов/);
  assert.match(spread, /href=\{TELEGRAM_CHANNEL_URL\}/);
  assert.match(read('src/data/site.mjs'), /TELEGRAM_CHANNEL_URL = 'https:\/\/t\.me\/amalfinovosti'/);
});

test('the Telegram illustrations are local files with a decorative alt', () => {
  const images = spread.match(/<img class="wh-lemons[\s\S]*?\/>/g);
  assert.equal(images.length, 2);
  for (const image of images) {
    assert.match(image, /alt=""/);
    const src = image.match(/src="([^"]+)"/)[1];
    assert.ok(existsSync(new URL('../public' + src, import.meta.url)), src);
  }
});
