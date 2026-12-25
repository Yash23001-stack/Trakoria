import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import AppStatus from '../../components/ui/AppStatus';
import { VERSION_CHECK_GAP_MS, isNewVersion } from '../../pwa/newVersion';

const published = (hash: string) => `<!doctype html><script type="module" src="/assets/index-${hash}.js"></script>`;
let now = 1_000_000;
let running: HTMLScriptElement;

function setOnline(value: boolean) {
  vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(value);
}

beforeEach(() => {
  now = 1_000_000;
  vi.spyOn(Date, 'now').mockImplementation(() => now);
  setOnline(true);
  running = document.createElement('script');
  running.type = 'text/plain';
  running.setAttribute('src', '/assets/index-old.js');
  document.head.append(running);
});
afterEach(() => { running.remove(); vi.restoreAllMocks(); });

function showAppAgain(after: number) {
  now += after;
  fireEvent(document, new Event('visibilitychange'));
}

describe('offline notice', () => {
  it('appears while the connection is gone and leaves when it returns', () => {
    render(<AppStatus />);
    expect(screen.queryByText(/You're offline/)).not.toBeInTheDocument();
    setOnline(false);
    act(() => { window.dispatchEvent(new Event('offline')); });
    expect(screen.getByText(/You're offline.*can't be saved/)).toBeInTheDocument();
    setOnline(true);
    act(() => { window.dispatchEvent(new Event('online')); });
    expect(screen.queryByText(/You're offline/)).not.toBeInTheDocument();
  });
});

describe('new version notice', () => {
  it('offers the update and reloads only when asked', async () => {
    const load = vi.fn().mockResolvedValue(new Response(published('new')));
    vi.stubGlobal('fetch', load);
    const onUpdate = vi.fn();
    render(<AppStatus onUpdate={onUpdate} />);
    showAppAgain(VERSION_CHECK_GAP_MS);
    expect(await screen.findByText(/New version available/)).toBeInTheDocument();
    expect(load).toHaveBeenCalledWith('/', { cache: 'no-store' });
    expect(onUpdate).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: 'Update' }));
    expect(onUpdate).toHaveBeenCalledOnce();
  });

  it('checks at most once per gap, and stays quiet without a new release or connection', async () => {
    const load = vi.fn().mockResolvedValueOnce(new Response(published('old'))).mockRejectedValueOnce(new TypeError('offline'));
    vi.stubGlobal('fetch', load);
    render(<AppStatus />);
    showAppAgain(VERSION_CHECK_GAP_MS - 1);
    expect(load).not.toHaveBeenCalled();
    showAppAgain(1);
    showAppAgain(1);
    expect(load).toHaveBeenCalledTimes(1);
    showAppAgain(VERSION_CHECK_GAP_MS);
    await waitFor(() => expect(load).toHaveBeenCalledTimes(2));
    await act(async () => { await Promise.resolve(); });
    expect(screen.queryByText(/New version/)).not.toBeInTheDocument();
  });

  it('ignores answers that are not a build of the app', () => {
    expect(isNewVersion('<h1>Wi-Fi sign-in</h1><script src="/portal.js"></script>')).toBe(false);
    expect(isNewVersion(published('new'))).toBe(true);
    running.setAttribute('src', '/src/main.tsx');
    expect(isNewVersion(published('new'))).toBe(false);
  });
});
