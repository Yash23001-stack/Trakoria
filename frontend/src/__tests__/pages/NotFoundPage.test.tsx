// BUG-021: Cloudflare's SPA fallback serves index.html for every path, so unknown
// paths must show a not-found page instead of silently rendering the app.
import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import NotFoundPage from '../../pages/NotFoundPage';
import { resolveRoute } from '../../routes';

describe('resolveRoute', () => {
  it.each([
    ['/', 'app'], ['/index.html', 'app'], ['', 'app'],
    ['/auth/callback', 'auth-callback'], ['/auth/callback/', 'auth-callback'],
    ['/auth/recovery', 'auth-recovery'], ['/auth/recovery//', 'auth-recovery'],
    ['/does-not-exist', 'not-found'], ['/dashboard/budgets', 'not-found'], ['/auth', 'not-found'],
    ['/auth/callbacks', 'not-found'], ['/AUTH/CALLBACK', 'not-found'], ['/index.htm', 'not-found'],
  ])('%j -> %s', (path, route) => {
    expect(resolveRoute(path)).toBe(route);
  });
});

describe('NotFoundPage', () => {
  it('explains the missing page and links home without needing a session', () => {
    render(<NotFoundPage />);
    expect(screen.getByRole('heading', { name: /page not found/i })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /go to trakoria/i })).toHaveAttribute('href', '/');
  });
});
