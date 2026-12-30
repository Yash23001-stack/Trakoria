// BUG-010: dialogs show "Cancel Esc", so Escape must actually close them.
import { render, renderHook, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { useEscapeToClose } from '../../components/ui/useEscapeToClose';
import DashboardPage from '../../pages/DashboardPage';
import type { AppConfig, Transaction } from '../../types/transaction';

const txns: Transaction[] = [
  { id: 't1', date: '2026-10-11', category: 'food', amount: '320.00', note: 'Dinner', type: 'expense' },
];
const config: AppConfig = { currency: '₹', month: '2026-10', monthlyBudget: '0.00', budgets: {}, budgetItems: [] };

function renderPage() {
  const props = {
    accountBoard: null, accountEmail: 'synthetic@example.test', txns, config, financialError: null,
    identityVerified: true, toast: null, onLogout: vi.fn(), onNotify: vi.fn(),
    onAddTransaction: vi.fn().mockResolvedValue(undefined), onUpdateTransaction: vi.fn().mockResolvedValue(undefined),
    onDeleteTransaction: vi.fn().mockResolvedValue(undefined), onRetryLoad: vi.fn().mockResolvedValue(true),
    onAddBudget: vi.fn().mockResolvedValue(undefined), onEditBudget: vi.fn().mockResolvedValue(undefined),
    onDeleteBudget: vi.fn().mockResolvedValue(undefined), onChangePassword: vi.fn().mockResolvedValue(undefined),
  };
  render(<DashboardPage {...props} />);
  return props;
}

describe('Escape closes dialogs', () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date(2026, 9, 15, 12, 0, 0));
  });
  afterEach(() => vi.useRealTimers());

  it('closes the add-transaction dialog without saving', async () => {
    const user = userEvent.setup();
    const props = renderPage();
    await user.click(screen.getAllByRole('button', { name: /^add/i })[0]);
    expect(screen.getByRole('dialog')).toBeInTheDocument();
    await user.keyboard('{Escape}');
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(props.onAddTransaction).not.toHaveBeenCalled();
  });

  it('closes the edit dialog without saving', async () => {
    const user = userEvent.setup();
    const props = renderPage();
    await user.click(screen.getAllByRole('button', { name: /transactions/i })[0]);
    await user.click(screen.getByRole('button', { name: /dinner/i }));
    await user.click(screen.getByRole('button', { name: /^edit$/i }));
    expect(screen.getByRole('dialog')).toBeInTheDocument();
    await user.keyboard('{Escape}');
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(props.onUpdateTransaction).not.toHaveBeenCalled();
  });

  it('cancels the delete confirmation without deleting', async () => {
    const user = userEvent.setup();
    const props = renderPage();
    await user.click(screen.getAllByRole('button', { name: /transactions/i })[0]);
    await user.click(screen.getByRole('button', { name: /dinner/i }));
    await user.click(screen.getByRole('button', { name: /^delete$/i }));
    expect(screen.getByRole('dialog')).toHaveTextContent(/delete this transaction/i);
    await user.keyboard('{Escape}');
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(props.onDeleteTransaction).not.toHaveBeenCalled();
  });
});

describe('useEscapeToClose', () => {
  it('ignores an Escape already handled inside the dialog and stops when inactive', () => {
    const onClose = vi.fn();
    const { rerender } = renderHook(({ active }) => useEscapeToClose(active, onClose), { initialProps: { active: true } });
    const handled = new KeyboardEvent('keydown', { key: 'Escape', cancelable: true, bubbles: true });
    handled.preventDefault();
    document.dispatchEvent(handled);
    expect(onClose).not.toHaveBeenCalled();

    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', cancelable: true }));
    expect(onClose).not.toHaveBeenCalled();
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', cancelable: true }));
    expect(onClose).toHaveBeenCalledTimes(1);

    rerender({ active: false });
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', cancelable: true }));
    expect(onClose).toHaveBeenCalledTimes(1);
  });
});
