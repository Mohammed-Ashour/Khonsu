import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { applyTheme, NIGHT_OFFER_KEY, readTheme, saveTheme, shouldOfferNight, THEME_KEY } from './theme.js';

function memoryStorage() {
  const data = new Map();
  return { getItem: (key) => data.get(key) ?? null, setItem: (key, value) => data.set(key, value), removeItem: (key) => data.delete(key), data };
}

test('the theme is saved, read back and applied to the root element', () => {
  const storage = memoryStorage();
  assert.equal(readTheme(storage), 'default');
  saveTheme(storage, 'night');
  assert.equal(storage.getItem(THEME_KEY), 'night');
  assert.equal(readTheme(storage), 'night');
  const root = { dataset: {} };
  applyTheme('night', root);
  assert.equal(root.dataset.theme, 'night');
  applyTheme('default', root);
  assert.equal('theme' in root.dataset, false);
  saveTheme(storage, 'default');
  assert.equal(storage.getItem(THEME_KEY), null);
  storage.setItem(THEME_KEY, 'neon');
  assert.equal(readTheme(storage), 'default');
  assert.equal(NIGHT_OFFER_KEY, 'khonsu.nightOffered');
});

test('night mode is offered once, only while the sky is dark', () => {
  const darkStart = '2026-12-29T17:00:00Z';
  const darkEnd = '2026-12-30T06:00:00Z';
  const at = (iso) => Date.parse(iso);
  const base = { darkStart, darkEnd, theme: 'default', offered: false };
  assert.equal(shouldOfferNight({ ...base, now: at('2026-12-29T16:59:00Z') }), false);
  assert.equal(shouldOfferNight({ ...base, now: at('2026-12-29T21:00:00Z') }), true);
  assert.equal(shouldOfferNight({ ...base, now: at('2026-12-30T06:00:00Z') }), false);
  assert.equal(shouldOfferNight({ ...base, now: at('2026-12-29T21:00:00Z'), offered: true }), false);
  assert.equal(shouldOfferNight({ ...base, now: at('2026-12-29T21:00:00Z'), theme: 'night' }), false);
  assert.equal(shouldOfferNight({ ...base, darkStart: null, now: at('2026-12-29T21:00:00Z') }), false);
  assert.equal(shouldOfferNight({ ...base, darkEnd: null, now: at('2026-12-29T21:00:00Z') }), true);
});

// The night palette must emit no blue or white light and still read clearly.
const css = readFileSync(new URL('./styles.css', import.meta.url), 'utf8');
const night = css.match(/:root\[data-theme="night"\]\s*\{([^}]*)\}/)?.[1] ?? '';
const tokens = Object.fromEntries([...night.matchAll(/--([\w-]+):\s*([^;]+);/g)].map((match) => [match[1], match[2].trim()]));

function rgb(value) {
  const hex = value.match(/^#([0-9a-f]{6})$/i);
  if (hex) return [0, 2, 4].map((offset) => parseInt(hex[1].slice(offset, offset + 2), 16));
  const fn = value.match(/^rgb\((\d+) (\d+) (\d+)/);
  return fn ? fn.slice(1, 4).map(Number) : null;
}
function luminance([r, g, b]) {
  const channel = (value) => {
    const c = value / 255;
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  };
  return 0.2126 * channel(r) + 0.7152 * channel(g) + 0.0722 * channel(b);
}
const contrast = (a, b) => {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
};

test('every night colour token is red on black, with no green or blue light', () => {
  assert.ok(Object.keys(tokens).length > 20, 'the night theme overrides the colour tokens');
  for (const [name, value] of Object.entries(tokens)) {
    const colour = rgb(value);
    if (!colour) continue;
    assert.equal(colour[2], 0, `--${name} has no blue`);
    assert.equal(colour[1], 0, `--${name} has no green`);
  }
});

test('night text stays readable on night surfaces', () => {
  for (const surface of ['bg-0', 'bg-1', 'bg-2']) {
    for (const text of ['text-1', 'text-2', 'text-3', 'text-placeholder', 'accent']) {
      assert.ok(contrast(rgb(tokens[text]), rgb(tokens[surface])) >= 4.5, `--${text} on --${surface}`);
    }
  }
  assert.ok(contrast(rgb(tokens['accent-ink']), rgb(tokens.accent)) >= 4.5, 'primary button text');
  // Surfaces are black or nearly so: the screen's light comes from the red text alone.
  for (const surface of ['bg-0', 'bg-1', 'bg-2', 'bg-3']) assert.ok(rgb(tokens[surface])[0] <= 40, `--${surface} is near black`);
});
