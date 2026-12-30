import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import DashboardPage from '../../pages/DashboardPage';
import type { Transaction } from '../../types/transaction';
import { compactPaise } from '../../utils/money';
import { DEFAULT_MONEY_FORMAT, loadMoneyFormat } from '../../utils/moneyFormat';

const txns: Transaction[] = [
  { id: 'big', date: '2026-10-11', category: 'rent', amount: '1234567.50', note: 'Flat', type: 'expense' },
  { id: 'pay', date: '2026-10-01', category: 'salary', amount: '10.00', note: 'Pay', type: 'income' },
];
function page() {
  const done = vi.fn().mockResolvedValue(undefined);
  const view = render(<DashboardPage accountBoard={null} accountEmail="synthetic@example.test" txns={txns} selectedMonth="2026-10" onMonthChange={vi.fn()}
    config={{ currency: '₹', monthlyBudget: '0.00', budgets: {} }} financialError={null} identityVerified toast={null}
    onLogout={vi.fn()} onNotify={vi.fn()} onAddTransaction={done} onUpdateTransaction={done} onDeleteTransaction={done}
    onRetryLoad={vi.fn()} onAddBudget={done} onEditBudget={done} onDeleteBudget={done} onChangePassword={done} />);
  return { view, user: userEvent.setup() };
}
const primary = () => within(screen.getByRole('navigation', { name: /^primary$/i }));
const sections = () => within(screen.getByRole('navigation', { name: /settings sections/i }));

beforeEach(() => { vi.useFakeTimers({ toFake: ['Date'] }); vi.setSystemTime(new Date(2026, 9, 15, 12)); localStorage.clear(); });
afterEach(() => { vi.useRealTimers(); localStorage.clear(); });

it('shows no shortcut hints that do nothing', async () => {
  const { user } = page();
  expect(primary().getAllByRole('button').map((button) => button.textContent)).toEqual(['Overview', 'Transactions', 'Budgets', 'Insights', 'Data', 'Settings', 'Help & feedback']);
  await user.click(screen.getByRole('button', { name: '+ Add' }));
  expect(screen.getByRole('dialog')).not.toHaveTextContent(/press 1-9|↵/i);
});

it('each settings entry opens its own section, without a terminal lock, and keeps a half-typed password', async () => {
  const { user } = page();
  await user.click(primary().getByRole('button', { name: 'Settings' }));
  expect(sections().getAllByRole('button').map((button) => button.textContent)).toEqual(['Account', 'Password', 'Categories', 'Appearance', 'Currency & format', 'Your data & privacy', 'Session']);
  expect(screen.queryByText(/terminal lock/i)).not.toBeInTheDocument();
  await user.click(sections().getByRole('button', { name: 'Password' }));
  await user.type(screen.getByLabelText(/^new password/i), 'half');
  await user.click(sections().getByRole('button', { name: 'Session' }));
  expect(within(screen.getByRole('main')).getByRole('button', { name: /log out/i })).toBeVisible();
  expect(screen.getByLabelText(/^new password/i)).not.toBeVisible();
  await user.click(sections().getByRole('button', { name: 'Password' }));
  expect(screen.getByLabelText(/^new password/i)).toHaveValue('half');
});

it('Your data & privacy leads to every policy, support and the exports', async () => {
  const { user } = page();
  await user.click(primary().getByRole('button', { name: 'Settings' }));
  await user.click(sections().getByRole('button', { name: 'Your data & privacy' }));
  expect(screen.getAllByRole('link').map((link) => link.getAttribute('href'))).toEqual(['/legal/privacy', '/legal/dpdp-notice', '/legal/terms', '/legal/security']);
  expect(screen.getByText(/delete your account, email trakoria\.support@gmail\.com/i)).toBeVisible();
  await user.click(screen.getByRole('button', { name: /get a copy of your data/i }));
  expect(screen.getByText(/data operations/i)).toBeInTheDocument();
  await user.click(primary().getByRole('button', { name: 'Settings' }));
  await user.click(sections().getByRole('button', { name: 'Your data & privacy' }));
  await user.click(screen.getByRole('link', { name: /dpdp notice/i }));
  expect(screen.getByRole('heading', { level: 1, name: 'DPDP Notice' })).toBeVisible();
  await user.click(screen.getByRole('button', { name: 'Back' }));
  await user.click(await screen.findByRole('button', { name: /contact support/i }));
  expect(screen.getByLabelText(/what did you try/i)).toBeVisible();
});

describe('currency and format', () => {
  it('changes every screen, not only the preview, and is remembered', async () => {
    const { user, view } = page();
    expect(screen.getAllByText('₹12,34,568').length).toBeGreaterThan(0);
    await user.click(primary().getByRole('button', { name: 'Settings' }));
    await user.click(sections().getByRole('button', { name: /currency/i }));
    await user.selectOptions(screen.getByLabelText(/number grouping/i), 'international');
    await user.click(screen.getByLabelText(/always show paise/i));
    expect(screen.getByText('Preview: ₹1,234,567.89')).toBeVisible();
    await user.click(primary().getByRole('button', { name: 'Overview' }));
    expect(screen.getAllByText('₹1,234,567.50').length).toBeGreaterThan(0);
    view.unmount();
    page();
    expect(screen.getAllByText('₹1,234,567.50').length).toBeGreaterThan(0);
  });

  it.each(['not json', '"text"', 'null', '{"currency":"<b>","grouping":"x","decimals":"yes"}'])('falls back safely for stored %s', (stored) => {
    localStorage.setItem('trakoria_display', stored);
    expect(loadMoneyFormat()).toEqual(DEFAULT_MONEY_FORMAT);
  });

  it('shortens calendar amounts', () => {
    expect([85000, 99999, 342300, 1700000, 12345600, 199_99_99_900].map((paise) => compactPaise(paise))).toEqual(['850', '1K', '3.4K', '17K', '1.2L', '1.9Cr']);
    expect(compactPaise(123_456_700, 'international')).toBe('1.2M');
  });
});

describe('categories fit the type', () => {
  it('offers every default income category', async () => {
    const { user } = page();
    await user.click(screen.getByRole('button', { name: '+ Add' }));
    const dialog = within(screen.getByRole('dialog'));
    await user.click(dialog.getByRole('button', { name: 'income' }));
    for (const name of ['salary', 'bonus', 'extra income', 'other']) expect(dialog.getByRole('button', { name })).toBeInTheDocument();
    expect(dialog.queryByRole('button', { name: 'food' })).not.toBeInTheDocument();
  });

  it('does not offer an income category when editing an expense, or the reverse', async () => {
    const { user } = page();
    await user.click(primary().getByRole('button', { name: 'Transactions' }));
    const options = () => [...within(screen.getByRole('dialog')).getByLabelText(/category/i).querySelectorAll('option')].map((option) => option.value);
    const rows = screen.getAllByRole('button').filter((button) => button.hasAttribute('aria-expanded') && button.textContent?.includes('₹'));
    const edit = async (row: HTMLElement) => { await user.click(row); await user.click(screen.getByRole('button', { name: /^edit$/i })); };
    await edit(rows[0]);
    expect(options()).toContain('rent');
    expect(options()).not.toContain('salary');
    await user.keyboard('{Escape}');
    await edit(rows[1]);
    expect(options()).toEqual(['salary', 'bonus', 'extra income', 'other']);
  });
});
