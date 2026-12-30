import { act, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState } from 'react';
import { expect, it, vi } from 'vitest';
import DashboardPage from '../../pages/DashboardPage';
import type { Budget, Transaction } from '../../types/transaction';
import { DEFAULT_CATEGORY_STORE, categoryNames, type Category, type CategoryStore } from '../../utils/categories';

const item = (name: string, extra: Partial<Category> = {}): Category => ({ id: name, name, type: 'expense', is_default: false, hidden: false, ...extra });
const LIST = [item('other', { is_default: true }), item('pets'), item('food', { is_default: true }), item('drink', { is_default: true, hidden: true }),
  item('salary', { type: 'income', is_default: true })];
const txns: Transaction[] = [{ id: 't1', date: '2026-10-11', category: 'drink', amount: '32.00', note: 'Tea', type: 'expense' }];
const budget: Budget = { id: 'b1', category: 'drink', amount: '100', period: 'monthly', start_date: '2026-10-01', spent: '0', remaining: '100' };

function setup(overrides: Partial<CategoryStore> = {}, list: Category[] = LIST) {
  const done = vi.fn().mockResolvedValue(undefined);
  const spies = { add: vi.fn(), rename: vi.fn().mockResolvedValue(undefined), setHidden: vi.fn().mockResolvedValue(undefined) };
  function Harness() {
    const [categories, setCategories] = useState<Category[] | null>(list);
    spies.add.mockImplementation(async (name: string, type: Category['type']) => {
      const added = item(name.trim().toLowerCase(), { type });
      setCategories((current) => [...(current ?? []), added]);
      return added.name;
    });
    const store: CategoryStore = { ...DEFAULT_CATEGORY_STORE, categories, status: 'ready', editable: true, ...spies, ...overrides };
    return <DashboardPage accountBoard={null} accountEmail="synthetic@example.test" txns={txns} selectedMonth="2026-10" onMonthChange={vi.fn()} categories={store}
      config={{ currency: '₹', monthlyBudget: '0.00', budgets: {}, budgetItems: [budget] }} financialError={null} identityVerified toast={null}
      onLogout={vi.fn()} onNotify={vi.fn()} onAddTransaction={done} onUpdateTransaction={done} onDeleteTransaction={done}
      onRetryLoad={vi.fn()} onAddBudget={done} onEditBudget={done} onDeleteBudget={done} onChangePassword={done} />;
  }
  render(<Harness />);
  return { user: userEvent.setup(), save: done, ...spies };
}
const go = (name: string) => userEvent.setup().click(within(screen.getByRole('navigation', { name: /^primary$/i })).getByRole('button', { name }));
const openAdd = async () => { await userEvent.setup().click(screen.getByRole('button', { name: '+ Add' })); return within(screen.getByRole('dialog')); };
async function openSettings() {
  await go('Settings');
  await userEvent.setup().click(within(screen.getByRole('navigation', { name: /settings sections/i })).getByRole('button', { name: 'Categories' }));
}

it('orders defaults, own categories, then other, and leaves out hidden ones except the one in use', () => {
  expect(categoryNames(LIST, 'expense')).toEqual(['food', 'pets', 'other']);
  expect(categoryNames(LIST, 'expense', 'drink')).toEqual(['food', 'drink', 'pets', 'other']);
  expect(categoryNames(LIST, 'INCOME')).toEqual(['salary']);
  expect(categoryNames(null, 'income')).toEqual(['salary', 'bonus', 'extra income', 'other']);
  expect(categoryNames(null, 'expense', 'pets')).toContain('pets');
});

it('adds a category from the entry form with Enter, selects it, and saves the entry once with it', async () => {
  const { user, save, add } = setup();
  const dialog = await openAdd();
  await user.type(dialog.getByRole('spinbutton'), '50');
  await user.click(dialog.getByRole('button', { name: '+ New' }));
  await user.type(dialog.getByLabelText(/new expense category/i), 'Gym{Enter}');
  expect(add).toHaveBeenCalledExactlyOnceWith('Gym', 'expense');
  expect(save).not.toHaveBeenCalled(); // Enter did not submit the entry
  expect(await dialog.findByRole('button', { name: 'gym' })).toBeInTheDocument();
  await user.click(dialog.getByRole('button', { name: /save entry/i }));
  expect(save).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({ category: 'gym', amount: '50.00', type: 'expense' }));
});

it('Escape closes only the new-category field, and an error keeps what was typed', async () => {
  const { user } = setup({ add: vi.fn().mockRejectedValue(new Error('Synthetic limit')) });
  const dialog = await openAdd();
  await user.click(dialog.getByRole('button', { name: '+ New' }));
  await user.type(dialog.getByLabelText(/new expense category/i), 'Gym{Enter}');
  expect(await dialog.findByRole('alert')).toHaveTextContent('Synthetic limit');
  expect(dialog.getByLabelText(/new expense category/i)).toHaveValue('Gym');
  await user.keyboard('{Escape}');
  expect(screen.getByRole('dialog')).toBeInTheDocument();
  expect(dialog.getByRole('button', { name: '+ New' })).toBeInTheDocument();
});

it('income gets its own categories', async () => {
  const { user, save } = setup();
  const dialog = await openAdd();
  await user.click(dialog.getByRole('button', { name: 'income' }));
  expect(dialog.queryByRole('button', { name: 'pets' })).not.toBeInTheDocument();
  await user.type(dialog.getByRole('spinbutton'), '5');
  await user.click(dialog.getByRole('button', { name: /save entry/i }));
  expect(save).toHaveBeenCalledWith(expect.objectContaining({ category: 'salary', type: 'income' }));
});

it('asks for a category when every one is hidden, instead of saving a wrong one', async () => {
  const { user, save } = setup({}, [item('food', { hidden: true })]);
  const dialog = await openAdd();
  expect(dialog.getByText(/every expense category is hidden/i)).toBeInTheDocument();
  await user.type(dialog.getByRole('spinbutton'), '5');
  await user.click(dialog.getByRole('button', { name: /save entry/i }));
  expect(dialog.getByRole('alert')).toHaveTextContent(/choose or add a category/i);
  expect(save).not.toHaveBeenCalled();
  await user.keyboard('{Escape}');
  await go('Budgets');
  expect(screen.getByRole('button', { name: 'Budget category' })).toHaveTextContent(/all hidden/i);
});

it('editing an entry or budget keeps its hidden category', async () => {
  const { user, save } = setup();
  await go('Transactions');
  await user.click(screen.getByRole('button', { name: /^tea/i }));
  await user.click(screen.getByRole('button', { name: /^edit$/i }));
  expect(within(screen.getByRole('dialog')).getByLabelText(/category/i)).toHaveValue('drink');
  await user.keyboard('{Escape}');
  await go('Budgets');
  expect(screen.getByRole('button', { name: 'Budget category' })).toHaveTextContent('food');
  await user.click(screen.getByRole('button', { name: /^edit$/i }));
  await user.click(screen.getByRole('button', { name: /update budget/i }));
  await waitFor(() => expect(save).toHaveBeenCalledWith('b1', expect.objectContaining({ category: 'drink' })));
});

it('settings rename own categories only, and hide or show any', async () => {
  const { user, rename, setHidden } = setup();
  await openSettings();
  expect(screen.queryByRole('button', { name: 'Rename food' })).not.toBeInTheDocument();
  await user.click(screen.getByRole('button', { name: 'Hide food' }));
  await user.click(screen.getByRole('button', { name: 'Show drink' }));
  expect(setHidden.mock.calls).toEqual([['food', true], ['drink', false]]);
  await user.click(screen.getByRole('button', { name: 'Rename pets' }));
  const field = screen.getByLabelText('New name for pets');
  await user.clear(field);
  await user.type(field, 'Dogs{Enter}');
  expect(rename).toHaveBeenCalledExactlyOnceWith('pets', 'Dogs');
});

it('a failed change is shown beside its category', async () => {
  const { user } = setup({ setHidden: vi.fn().mockRejectedValue(new Error('Synthetic outage')) });
  await openSettings();
  await user.click(screen.getByRole('button', { name: 'Hide food' }));
  expect(await screen.findByRole('alert')).toHaveTextContent('Synthetic outage');
});

it('before the database allows changes, the list is read-only and the forms still work', async () => {
  setup({ editable: false });
  await openSettings();
  expect(screen.getByText(/not available yet/i)).toBeVisible();
  expect(screen.queryByRole('button', { name: /^(hide|rename|show) |\+ new/i })).not.toBeInTheDocument();
  const dialog = await openAdd();
  expect(dialog.queryByRole('button', { name: '+ New' })).not.toBeInTheDocument();
  expect(dialog.getByRole('button', { name: 'food' })).toBeInTheDocument();
});

it('without a loaded list the defaults are offered and settings can try again', async () => {
  const reload = vi.fn();
  const { user } = setup({ categories: null, status: 'unavailable', editable: false, reload });
  await openSettings();
  await act(async () => { await user.click(screen.getByRole('button', { name: /try again/i })); });
  expect(reload).toHaveBeenCalledTimes(1);
  const dialog = await openAdd();
  expect(dialog.getByRole('button', { name: 'rent' })).toBeInTheDocument();
});
