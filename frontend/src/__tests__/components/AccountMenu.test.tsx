import { fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import DashboardPage from '../../pages/DashboardPage';

beforeEach(() => localStorage.clear());
afterEach(() => localStorage.clear());

function open(preview = false) {
  const done = vi.fn().mockResolvedValue(undefined);
  const onLogout = vi.fn();
  render(<DashboardPage preview={preview} accountBoard={null} accountEmail="synthetic@example.test" txns={[]}
    config={{ currency: '₹', month: '2026-10', monthlyBudget: '0.00', budgets: {}, budgetItems: [] }}
    financialError={null} identityVerified toast={null} onLogout={onLogout} onNotify={vi.fn()} onAddTransaction={done} onUpdateTransaction={done}
    onDeleteTransaction={done} onRetryLoad={vi.fn()} onAddBudget={done} onEditBudget={done} onDeleteBudget={done} onChangePassword={done} />);
  return { onLogout };
}
const trigger = () => screen.getByRole('button', { name: /my account/i });
const list = () => screen.queryByRole('list', { name: 'Account and settings' });
const labels = () => within(list()!).getAllByRole('button').map(({ textContent }) => textContent);
const pick = (name: string) => { fireEvent.click(trigger()); fireEvent.click(within(list()!).getByRole('button', { name })); };

describe('account menu', () => {
  it('names the account and opens the chosen part of Settings', () => {
    open();
    expect(trigger()).toHaveTextContent('synthetic@example.test');
    expect(trigger()).toHaveAttribute('aria-expanded', 'false');
    expect(list()).toBeNull();
    fireEvent.click(trigger());
    expect(labels()).toEqual(['Account', 'Password', 'Categories', 'Appearance', 'Currency & format', 'Your data & privacy']);
    fireEvent.click(within(list()!).getByRole('button', { name: 'Password' }));
    expect(list()).toBeNull();
    expect(screen.getByRole('heading', { name: 'Change password' })).toBeVisible();
    pick('Appearance'); // while Settings is already open
    expect(screen.getByRole('heading', { name: 'Appearance' })).toBeVisible();
  });

  it('keeps a half-typed password while another part is opened from the menu', () => {
    open();
    pick('Password');
    fireEvent.change(screen.getByLabelText('New password'), { target: { value: 'half typed' } });
    pick('Categories');
    pick('Password');
    expect(screen.getByLabelText('New password')).toHaveValue('half typed');
  });

  it('closes with Escape, returning the focus, and with a press outside', () => {
    open();
    fireEvent.click(trigger());
    fireEvent.keyDown(document, { key: 'Escape' });
    expect(list()).toBeNull();
    expect(trigger()).toHaveFocus();
    fireEvent.click(trigger());
    fireEvent.pointerDown(document.body);
    expect(list()).toBeNull();
  });

  it('logs out with one press', () => {
    const { onLogout } = open();
    fireEvent.click(screen.getByRole('button', { name: 'Log out' }));
    expect(onLogout).toHaveBeenCalledTimes(1);
  });

  it('offers no account parts and no log out in the preview', () => {
    open(true);
    fireEvent.click(trigger());
    expect(labels()).toEqual(['Appearance', 'Currency & format']);
    expect(screen.queryByRole('button', { name: 'Log out' })).toBeNull();
  });
});
