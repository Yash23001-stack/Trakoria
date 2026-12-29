// One source for the release number: package.json.
import { describe, expect, it } from 'vitest';
import packageText from '../../../package.json?raw';
import lockText from '../../../package-lock.json?raw';
import { APP_VERSION, deviceDetails } from '../../utils/feedback';

const sources = import.meta.glob('../../**/*.{ts,tsx}', { query: '?raw', import: 'default', eager: true }) as Record<string, string>;

describe('app version', () => {
  const { version } = JSON.parse(packageText) as { version: string };

  it('comes from package.json and is named in reports', () => {
    expect(APP_VERSION).toBe(`v${version}`);
    expect(JSON.parse(lockText).packages[''].version).toBe(version);
    expect(deviceDetails()).toContain(`App version: v${version}`);
  });

  it('is not repeated in the code', () => {
    const repeated = Object.entries(sources).filter(([path, text]) => !path.includes('__tests__')
      && text.replace(/\/\*[\s\S]*?\*\//g, '').includes(version)).map(([path]) => path);
    expect(Object.keys(sources).length).toBeGreaterThan(50);
    expect(repeated).toEqual([]);
  });
});
