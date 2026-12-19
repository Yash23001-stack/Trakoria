// BUG-009: the dashboard now holds only the viewed month, so exports must come
// from the server (every transaction), not from the loaded month.
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { downloadBlob } from '../../components/activity/download';
import DashboardPage from '../../pages/DashboardPage';
import { downloadSecureExport } from '../../services/api';
import type { AppConfig, Transaction } from '../../types/transaction';

vi.mock('../../components/activity/download', () => ({ downloadBlob: vi.fn() }));

const txns: Transaction[] = [{ id: 't1', date: '2026-10-11', category: 'food', amount: '320.00', note: 'Dinner', type: 'expense' }];
const config: AppConfig = { currency: '₹', month: '2026-10', monthlyBudget: '0.00', budgets: {}, budgetItems: [] };

function renderPage(extra: Record<string, unknown> = {}) {
  const props = {
    accountBoard: null, accountEmail: 'synthetic@example.test', txns, config, financialError: null,
    identityVerified: true, toast: null, onLogout: vi.fn(), onNotify: vi.fn(),
    onAddTransaction: vi.fn(), onUpdateTransaction: vi.fn(), onDeleteTransaction: vi.fn(), onRetryLoad: vi.fn(),
    onAddBudget: vi.fn(), onEditBudget: vi.fn(), onDeleteBudget: vi.fn(), onChangePassword: vi.fn(),
    ...extra,
  };
  render(<DashboardPage {...props} />);
  return props;
}

async function openData(user: ReturnType<typeof userEvent.setup>) {
  await user.click(screen.getAllByRole('button', { name: /^data$|more|open more/i })[0]);
  if (!screen.queryByText(/data operations/i)) {
    await user.click(screen.getAllByRole('button', { name: /data/i })[0]);
  }
  expect(screen.getByText(/data operations/i)).toBeInTheDocument();
}

describe('Data screen exports come from the server', () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date(2026, 9, 15, 12, 0, 0));
    vi.mocked(downloadBlob).mockReset();
  });
  afterEach(() => vi.useRealTimers());

  it('downloads the full CSV and JSON exports via onExport', async () => {
    const user = userEvent.setup();
    const onExport = vi.fn(async (kind: string) => new Blob([kind === 'csv' ? 'ID,Date\n' : '{}']));
    renderPage({ onExport });
    await openData(user);
    expect(screen.getByText(/every transaction/i)).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: /csv/i }));
    await waitFor(() => expect(downloadBlob).toHaveBeenCalledTimes(1));
    expect(onExport).toHaveBeenCalledWith('csv');
    expect(vi.mocked(downloadBlob).mock.calls[0][1]).toBe('trakoria_export_2026-10-15.csv');

    await user.click(screen.getByRole('button', { name: /json/i }));
    await waitFor(() => expect(downloadBlob).toHaveBeenCalledTimes(2));
    expect(onExport).toHaveBeenLastCalledWith('json');
    expect(vi.mocked(downloadBlob).mock.calls[1][1]).toBe('trakoria_backup_2026-10-15.json');
  });

  it('shows a failed export and does not download', async () => {
    const user = userEvent.setup();
    const onExport = vi.fn().mockRejectedValue(new Error('Unable to export your data. Please try again.'));
    renderPage({ onExport });
    await openData(user);
    await user.click(screen.getByRole('button', { name: /csv/i }));
    expect(await screen.findByRole('alert')).toHaveTextContent(/unable to export/i);
    expect(downloadBlob).not.toHaveBeenCalled();
  });

  it('disables exports when no export handler or no verified identity is available', async () => {
    const user = userEvent.setup();
    renderPage({ identityVerified: false, onExport: vi.fn() });
    await openData(user);
    expect(screen.getByRole('button', { name: /csv/i })).toBeDisabled();
    expect(screen.getByRole('button', { name: /json/i })).toBeDisabled();
  });
});

describe('downloadSecureExport', () => {
  afterEach(() => vi.unstubAllGlobals());

  it.each([
    ['csv', '/api/secure/export'],
    ['json', '/api/secure/backup'],
  ] as const)('%s calls %s with the bearer token and period', async (kind, path) => {
    const fetchMock = vi.fn().mockResolvedValue({ ok: true, status: 200, blob: async () => new Blob(['x']) });
    vi.stubGlobal('fetch', fetchMock);
    await downloadSecureExport('synthetic-token', kind, { month: '2026-12', today: '2026-12-19' });
    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toMatch(new RegExp(`${path}\\?month=2026-12&today=2026-12-19$`));
    expect(init.headers.Authorization).toBe('Bearer synthetic-token');
  });

  it('turns a failed export into a readable error', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue({ ok: false, status: 502 }));
    await expect(downloadSecureExport('synthetic-token', 'csv')).rejects.toThrow(/unable to export/i);
  });
});
