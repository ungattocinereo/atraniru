import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';

const initializer = readFileSync(new URL('../src/scripts/theme-init.js', import.meta.url), 'utf8');

function initialize({ preference = null, systemDark = false, blockedStorage = false } = {}) {
  const root = { dataset: {}, style: {} };
  let toolbarColor;
  runInNewContext(initializer, {
    document: {
      documentElement: root,
      querySelector: () => ({ setAttribute: (_key, value) => { toolbarColor = value; } }),
    },
    window: { matchMedia: () => ({ matches: systemDark }) },
    localStorage: { getItem: () => {
      if (blockedStorage) throw new Error('Storage is unavailable');
      return preference;
    } },
  });
  return { root, toolbarColor };
}

test('first visit follows the system preference before content renders', () => {
  for (const dark of [true, false]) {
    const { root } = initialize({ systemDark: dark });
    assert.equal(root.dataset.theme, dark ? 'dark' : 'light');
    assert.equal(root.dataset.themePreference, 'system');
  }
});

test('a saved explicit choice takes priority over the system theme', () => {
  assert.equal(initialize({ preference: 'light', systemDark: true }).root.dataset.theme, 'light');
  const { root, toolbarColor } = initialize({ preference: 'dark', systemDark: false });
  assert.equal(root.dataset.theme, 'dark');
  assert.equal(root.style.colorScheme, 'dark');
  assert.equal(toolbarColor, '#191919');
});

test('invalid saved values fall back to the system preference', () => {
  const { root } = initialize({ preference: 'invalid', systemDark: true });
  assert.equal(root.dataset.theme, 'dark');
  assert.equal(root.dataset.themePreference, 'system');
});

test('blocked storage keeps the page usable and honors the system preference', () => {
  const { root } = initialize({ blockedStorage: true, systemDark: true });
  assert.equal(root.dataset.theme, 'dark');
});
