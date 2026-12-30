// Both themes: the same tokens, readable text, and no colour written into a component.
// @vitest-environment node
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import html from '../../../index.html?raw';
import worker from '../../../public/sw.js?raw';
import { PAGE_COLOURS } from '../../utils/theme';

const css = readFileSync('src/index.css', 'utf8').replaceAll('\r\n', '\n');
const block = (selector) => {
  const start = css.indexOf(`\n${selector} {`);
  expect(start, selector).toBeGreaterThan(-1);
  return Object.fromEntries([...css.slice(start, css.indexOf('\n}', start)).matchAll(/--([\w-]+):\s*(#[0-9A-Fa-f]{6})/g)].map(([, name, value]) => [name, value.toUpperCase()]));
};
const THEMES = { dark: block(':root'), light: block(":root[data-theme='light']") };

function luminance(hex) {
  const [r, g, b] = [1, 3, 5].map((at) => parseInt(hex.slice(at, at + 2), 16) / 255).map((c) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}
function contrast(a, b) {
  const [high, low] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (high + 0.05) / (low + 0.05);
}

const SURFACES = ['page', 'void', 'panel', 'card', 'field'];
const TEXT = ['bright', 'ink', 'prose', 'muted', 'faint', 'accent', 'danger', 'warn', 'income'];
/** Text on its own background, as used in the components. */
const PAIRS = [
  ...SURFACES.flatMap((surface) => TEXT.map((text) => [text, surface])),
  ['ink', 'raised'], ['muted', 'raised'], ['danger', 'raised'], ['ink', 'heat-1'], ['ink', 'heat-2'], ['ink', 'heat-3'], ['accent', 'raised'], ['bright', 'line'],
  ['on-accent', 'accent'], ['on-accent', 'accent-hover'], ['on-bright', 'bright'], ['on-bright', 'danger'], ['on-bright', 'accent'], ['panel', 'ink'],
  ['accent', 'accent-tint'], ['accent-soft', 'accent-tint'], ['ink', 'accent-tint'], ['muted', 'accent-tint'], ['danger-soft', 'accent-tint'], ['danger-soft', 'panel'],
  ['accent', 'accent-wash'], ['danger', 'danger-tint'], ['warn', 'warn-tint'], ['notice', 'notice-tint'],
];

describe.each(['dark', 'light'])('%s theme', (theme) => {
  const colours = THEMES[theme];
  it.each(PAIRS)('%s on %s is readable (WCAG AA, 4.5)', (text, surface) => {
    expect(contrast(colours[text], colours[surface])).toBeGreaterThanOrEqual(4.5);
  });
  it.each(['ink', 'danger', 'warn', 'bar'])('a %s bar stands out from its track (3)', (bar) => {
    expect(contrast(colours[bar], colours.track)).toBeGreaterThanOrEqual(3);
  });
  // The chosen day is also written out above the columns, so its colour may be a little closer.
  it('columns stand out from the panel (3), and the chosen one from the others', () => {
    expect(contrast(colours['bar-dim'], colours.panel)).toBeGreaterThanOrEqual(3);
    expect(contrast(colours.ink, colours['bar-dim'])).toBeGreaterThanOrEqual(2.5);
  });
  it('colours the browser bar like the page', () => {
    expect(PAGE_COLOURS[theme].toUpperCase()).toBe(colours.page);
  });
});

it('the light theme sets every dark colour, and only known ones', () => {
  const own = Object.keys(THEMES.light).filter((name) => !name.startsWith('color-'));
  expect(own.sort()).toEqual(Object.keys(THEMES.dark).sort());
});

it('the sign-in greys and reds are readable on the light card', () => {
  for (const name of ['zinc-200', 'zinc-300', 'zinc-400', 'zinc-500', 'red-400', 'red-500', 'emerald-400', 'amber-300', 'yellow-400']) {
    expect(contrast(THEMES.light[`color-${name}`], THEMES.light.card), name).toBeGreaterThanOrEqual(4.5);
  }
});

it('components name tokens, never a colour', () => {
  const sources = import.meta.glob('../../**/*.tsx', { query: '?raw', import: 'default', eager: true });
  // Old components that the app does not render.
  const unused = /(\.test\.|components\/(Header|MetricsGrid|CalendarView|ChartsGrid|LedgerStream|AddTransactionPanel)|DashboardLayout)/;
  const live = Object.entries(sources).filter(([path]) => !unused.test(path));
  expect(live.length).toBeGreaterThan(35);
  for (const [path, text] of live) {
    expect(text.match(/#[0-9A-Fa-f]{6}\b|\b(?:text|border)-(?:white|black)\b|\bbg-(?:white|black)\b(?!\/)/g), path).toBeNull();
  }
});

it('the theme is set by a file before the app, because the content policy forbids inline scripts', () => {
  expect(html.indexOf('<script src="/theme.js"></script>')).toBeGreaterThan(html.indexOf('name="theme-color"'));
  expect(html.indexOf('/theme.js')).toBeLessThan(html.indexOf('</head>'));
  expect(html).not.toMatch(/<script(?![^>]*\ssrc=)/);
});

it('the offline page follows the device', () => {
  expect(worker).toContain('@media (prefers-color-scheme: light)');
});
