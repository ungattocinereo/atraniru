import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

const root = new URL('..', import.meta.url).pathname;
const read = (path) => readFileSync(join(root, path), 'utf8');
const imagePath = '/images/gastronomy-wine.webp';

test('the supplied wine photo represents the gastronomy tour everywhere', () => {
  const experience = read('src/pages/experience.astro');
  const landing = read('src/pages/tours-gastronomy.astro');

  assert.ok(existsSync(join(root, 'public/images/gastronomy-wine.webp')));
  assert.ok(experience.split(imagePath).length - 1 >= 2, 'card and ItemList schema must use the image');
  assert.match(landing, /image="\/images\/gastronomy-wine\.webp"/);
  assert.match(landing, /imageWidth=\{2000\}/);
  assert.match(landing, /imageHeight=\{2000\}/);
  assert.match(experience, /image: '\/images\/cooking-class\.webp', alt: 'Кулинарный мастер-класс/);
});

test('available experience cards are single full-card links', () => {
  const experience = read('src/pages/experience.astro');
  const routes = ['/tours-car', '/tours-boat', '/tours-moto', '/tours-gastronomy', '/photos'];

  for (const route of routes) {
    assert.match(experience, new RegExp(`href: '${route}', title:`));
    assert.doesNotMatch(experience, new RegExp(`<a href="${route}" class="btn btn-primary"`));
  }

  // One ticket component: a link when the tour is open, an article while it is not.
  assert.match(experience, /const Tag = item\.href \? 'a' : 'article';/);
  assert.match(experience, /<Tag class:list=\{\['wh-ticket experience-card reveal', !item\.href && 'coming-soon'\]\} href=\{item\.href\}>/);
  assert.match(read('src/styles/tickets.css'), /a\.wh-ticket:focus-visible/);
  assert.doesNotMatch(experience, /onclick=/);
});
