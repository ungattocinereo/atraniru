import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import test from 'node:test';

const read = path => readFileSync(new URL('../' + path, import.meta.url), 'utf8');
const home = read('src/pages/index.astro');
const spread = read('src/components/preview/PaperHomeContent.astro');

test('the public home places coast news beside the subscription form', () => {
  assert.match(home, /<PaperHomeContent\s*\/>/);
  assert.match(spread, /id="telegram-news"[\s\S]*?<PaperNewsletter\s*\/>/);
  assert.match(spread, /<h2 id="telegram-heading">Меж двух\s*<span[^>]*>лимонов/);
  assert.match(spread, /href="https:\/\/t\.me\/amalfinovosti"/);
});

test('the Telegram illustration has locally available responsive sizes and decorative alt', () => {
  const image = spread.match(/<img src="\/images\/paper-preview\/amalfi-lemons[\s\S]*?\/>/)[0];
  assert.match(image, /alt=""/);
  const sources = [...image.matchAll(/(\/images\/paper-preview\/[\w-]+\.webp)/g)].map(match => match[1]);
  assert.equal(new Set(sources).size, 2);
  for (const src of sources) assert.ok(existsSync(new URL('../public' + src, import.meta.url)), src);
});
