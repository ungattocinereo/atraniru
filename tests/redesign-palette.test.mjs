import assert from 'node:assert/strict';
import { globSync, readFileSync } from 'node:fs';
import test from 'node:test';
import { generate, lexer, parse, walk } from 'css-tree';

// Watercolor design: every colour value lives in night-tokens.css (see docs/redesign-nb).
const palette = 'src/styles/night-tokens.css';
const swatches = {
  '--night': '#12161d',
  '--night-sea': '#1b222d',
  '--night-deep': '#0a0d12',
  '--lantern': '#1e5d8c',
  '--lantern-soft': '#8ec3ea',
  '--lemon': '#f9e37e',
  '--wash': '#fbfbf8',
  '--terracotta': '#a33a2a',
  '--ink-muted': '#5d6676',
  '--rule-light': '#dee0e1',
  '--photo-ground-light': '#e6ebef',
};

test('the night tokens match the palette of the approved design', () => {
  const found = {};
  walk(parse(readFileSync(palette, 'utf8'), { parseCustomProperty: true }), {
    visit: 'Declaration',
    enter(node) {
      // The first declaration is the light theme; the dark theme redefines some of them further down.
      if (Object.hasOwn(swatches, node.property) && !found[node.property]) found[node.property] = generate(node.value).toLowerCase();
    },
  });
  assert.deepEqual(found, swatches);
});

// Concept-only sources (src/local-pages and what only they import) are exempt.
const archive = /^src\/styles\/(?:atrani-blender|atrani-live)\.css$/;

function colorLiteral(node) {
  if (node.type === 'Hash') {
    const hex = node.value.toLowerCase();
    const [r, g, b] = hex.length <= 4 ? hex : hex.match(/../g);
    if (r !== g || g !== b) return '#' + hex;
  }
  if (node.type === 'Identifier' && lexer.matchType('named-color', node).matched) {
    if (!['transparent', 'black', 'white', 'gray', 'grey'].includes(node.name.toLowerCase())) return node.name;
  }
  if (node.type === 'Function' && /^(?:rgb|rgba)$/i.test(node.name)) {
    const channels = node.children.toArray().filter(n => ['Number', 'Percentage'].includes(n.type)).slice(0, 3).map(generate);
    if (channels.length === 3 && new Set(channels).size > 1) return generate(node);
  }
  if (node.type === 'Function' && /^(?:hsl|hsla|hwb|lab|lch|oklab|oklch|color)$/i.test(node.name)) return generate(node);
}

test('visitor-facing UI styles take chromatic paint from the brand palette', () => {
  const violations = [];
  for (const file of globSync('src/{components,layouts,pages,styles}/**/*.{astro,css}')) {
    if (archive.test(file)) continue;
    const source = readFileSync(file, 'utf8');
    const css = file.endsWith('.css') ? source : [
      ...Array.from(source.matchAll(/<style\b[^>]*>([\s\S]*?)<\/style>/g), m => m[1]),
      ...Array.from(source.matchAll(/\sstyle="([^"]+)"/g), m => '.inline{' + m[1] + '}'),
    ].join('\n');

    walk(parse(css, { parseCustomProperty: true }), function (node) {
      if (!this.declaration) return;
      const color = colorLiteral(node);
      if (!color) return;
      const property = this.declaration.property;
      // The token file is the palette: it may declare any colour as a custom property.
      if (file === palette && property.startsWith('--')) return;
      const selector = this.rule && generate(this.rule.prelude);
      // The panorama's night sky and sea depict the real scene, independently of interface theming.
      if (file === 'src/components/preview/paper-scene.css' && selector === '.paper-scene[data-paper-scene="home"] .paper-viewport' && property === 'background' && ['#071324', '#3b888e'].includes(color)) return;
      violations.push(file + ' • ' + selector + ' • ' + property + ' ' + color);
    });
  }
  assert.deepEqual(violations, [], 'Use a token from src/styles/night-tokens.css.\n' + violations.join('\n'));
});
