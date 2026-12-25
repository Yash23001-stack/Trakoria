// BUG-028: on phone widths there was no way to reach Data (exports) or Insights.
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { expect, it, vi } from 'vitest';
import DashboardPage from '../../pages/DashboardPage';

function renderPage() {
  const done = vi.fn().mockResolvedValue(undefined);
  render(<DashboardPage accountBoard={null} accountEmail="synthetic@example.test" txns={[]}
    config={{ currency: '₹', monthlyBudget: '0.00', budgets: {} }} financialError={null} identityVerified toast={null}
    onLogout={vi.fn()} onNotify={vi.fn()} onAddTransaction={done} onUpdateTransaction={done} onDeleteTransaction={done}
    onRetryLoad={vi.fn()} onAddBudget={done} onEditBudget={done} onDeleteBudget={done} onChangePassword={done} onExport={vi.fn()} />);
}

it.each([['Data', /data operations/i], ['Insights', /entries analyzed/i]])(
  'the bottom bar reaches %s through More, and More leads back', async (name, content) => {
    renderPage();
    const user = userEvent.setup();
    const bottomBar = within(screen.getByRole('navigation', { name: /mobile primary/i }));
    await user.click(bottomBar.getByRole('button', { name: /open more/i }));
    await user.click(within(screen.getByRole('navigation', { name: /more screens/i })).getByRole('button', { name: new RegExp(`^${name}`) }));
    expect(screen.getByText(content)).toBeVisible();
    expect(bottomBar.getByRole('button', { name: /open more/i }).className).toContain('text-[#ECEAE4]'); // still highlighted
    await user.click(bottomBar.getByRole('button', { name: /open more/i }));
    expect(screen.getByRole('navigation', { name: /more screens/i })).toBeVisible();
  });
