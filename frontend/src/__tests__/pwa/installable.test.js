// T-014: what Android needs to install the app.
// @vitest-environment node
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import html from '../../../index.html?raw';
import manifestText from '../../../public/manifest.webmanifest?raw';

const manifest = JSON.parse(manifestText);

describe('installable app', () => {
  it('opens full-screen as Trakoria', () => {
    expect(manifest).toMatchObject({ name: 'Trakoria', short_name: 'Trakoria', display: 'standalone', start_url: '/', scope: '/' });
    expect(html).toContain('<link rel="manifest" href="/manifest.webmanifest" />');
    expect(html).toContain(`<meta name="theme-color" content="${manifest.theme_color}" />`);
    expect(html).toContain('viewport-fit=cover');
  });

  it('has real PNG icons of the stated sizes, for both icon shapes', () => {
    const offered = manifest.icons.map(({ sizes, purpose }) => `${purpose} ${sizes}`);
    expect(offered).toEqual(['any 192x192', 'any 512x512', 'maskable 192x192', 'maskable 512x512']);
    for (const { src, sizes } of manifest.icons) {
      const png = readFileSync(`public${src}`);
      expect(png.subarray(1, 4).toString('latin1')).toBe('PNG');
      expect(`${png.readUInt32BE(16)}x${png.readUInt32BE(20)}`).toBe(sizes);
    }
    expect(readFileSync('public/app-icons/apple-touch-icon.png').readUInt32BE(16)).toBe(180);
  });

  it('keeps field text at 16 px on touch screens, so iPhone Safari does not zoom (BUG-049)', () => {
    expect(readFileSync('src/index.css', 'utf8')).toMatch(
      /@media \(pointer: coarse\) \{\s*input:not\(\[type='checkbox'\]\),\s*select,\s*textarea \{\s*font-size: 16px;/);
  });
});
