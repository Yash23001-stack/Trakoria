// One look for buttons: the main colours are only written in utils/styles.ts.
import { describe, expect, it } from 'vitest';

const sources = import.meta.glob('../../**/*.tsx', { query: '?raw', import: 'default', eager: true }) as Record<string, string>;
/** Older components that are no longer shown. */
const UNUSED = /(AccountBoard|AddTransactionPanel|CalendarView|ChartsGrid|Header|LedgerStream|MetricsGrid)\.tsx$/;

describe('buttons', () => {
  it('take the filled colours from the shared styles', () => {
    const shown = Object.entries(sources).filter(([path]) => !path.includes('__tests__') && !UNUSED.test(path));
    expect(shown.length).toBeGreaterThan(30);
    const own = shown.flatMap(([path, text]) => text.split('\n')
      .filter((line) => /bg-(accent|danger)\b(?!-)/.test(line) && /\bpx-\d/.test(line))
      .map((line) => `${path}: ${line.trim().slice(0, 100)}`));
    expect(own).toEqual([]);
  });

  it('name Cancel the same everywhere', () => {
    for (const [path, text] of Object.entries(sources)) if (!path.includes('__tests__') && !UNUSED.test(path)) expect(text, path).not.toMatch(/Cancel<span/);
  });
});
