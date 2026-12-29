import { fireEvent, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import DashboardPage from '../../pages/DashboardPage';
import { feedbackText } from '../../utils/feedback';

const EMAIL = 'private-person@example.test';
let copied: ReturnType<typeof vi.fn>;

function define(name: 'clipboard' | 'share', value: unknown) {
  Object.defineProperty(navigator, name, { value, configurable: true });
}

function openHelp(topic?: RegExp) {
  const done = vi.fn().mockResolvedValue(undefined);
  render(<DashboardPage accountBoard={null} accountEmail={EMAIL}
    txns={[{ id: 't', date: '2026-12-01', category: 'food', amount: 98765, note: 'Secret dinner', type: 'expense' }]}
    config={{ currency: '₹', monthlyBudget: '0.00', budgets: {} }} financialError={null} identityVerified toast={null}
    onLogout={vi.fn()} onNotify={vi.fn()} onAddTransaction={done} onUpdateTransaction={done} onDeleteTransaction={done}
    onRetryLoad={vi.fn()} onAddBudget={done} onEditBudget={done} onDeleteBudget={done} onChangePassword={done} onExport={vi.fn()} />);
  const bottomBar = within(screen.getByRole('navigation', { name: /mobile primary/i }));
  fireEvent.click(bottomBar.getByRole('button', { name: /open more/i }));
  fireEvent.click(within(screen.getByRole('navigation', { name: /more screens/i })).getByRole('button', { name: /help & feedback/i }));
  if (topic) fireEvent.click(screen.getByRole('button', { name: topic }));
}

beforeEach(() => {
  copied = vi.fn().mockResolvedValue(undefined);
  define('clipboard', { writeText: copied });
  define('share', undefined);
});
afterEach(() => { Reflect.deleteProperty(navigator, 'clipboard'); Reflect.deleteProperty(navigator, 'share'); });

describe('Help & feedback', () => {
  it('explains the basics, privacy and keeping a copy, and leads to the exports', () => {
    openHelp(/keep your own copy/i);
    for (const text of [/it is not your bank balance/i, /could technically read it/i, /export your data once a week/i]) {
      expect(screen.getByText(text)).toBeInTheDocument();
    }
    fireEvent.click(screen.getByRole('button', { name: /open exports/i }));
    expect(screen.getByText(/data operations/i)).toBeInTheDocument();
    expect(screen.getByText(/cannot be loaded back into trakoria yet/i)).toBeInTheDocument();
  });

  it('copies what the tester wrote with the version and browser, and nothing about the account', () => {
    openHelp(/send feedback/i);
    fireEvent.change(screen.getByLabelText(/what did you try/i), { target: { value: 'Adding a budget' } });
    fireEvent.change(screen.getByLabelText(/what happened instead/i), { target: { value: 'Nothing' } });
    fireEvent.click(screen.getByRole('button', { name: /copy feedback/i }));
    const report = copied.mock.calls[0][0] as string;
    expect(report).toMatch(/Something is broken[\s\S]*Adding a budget[\s\S]*Nothing[\s\S]*App version: \w+[\s\S]*Screen: \d+ x \d+[\s\S]*Browser: /);
    expect(report).not.toMatch(/private-person|Secret dinner|98,?765|token/i);
    expect(screen.getByText(/adding a budget/i, { selector: 'pre' })).toBeInTheDocument(); // shown in full
  });

  it('asks for words before sending anything', () => {
    openHelp(/send feedback/i);
    fireEvent.click(screen.getByRole('button', { name: /copy feedback/i }));
    expect(screen.getByRole('alert')).toHaveTextContent(/write a few words/i);
    expect(copied).not.toHaveBeenCalled();
  });

  it('shares through the phone, respects a cancel, and keeps the words', async () => {
    const share = vi.fn().mockRejectedValueOnce(new DOMException('closed', 'AbortError')).mockResolvedValue(undefined);
    define('share', share);
    openHelp(/send feedback/i);
    const user = userEvent.setup({ writeToClipboard: false });
    define('clipboard', { writeText: copied });
    await user.selectOptions(screen.getByLabelText(/what is it about/i), 'idea');
    await user.type(screen.getByLabelText(/what would you like to do/i), 'Repeat rent');
    await user.click(screen.getByRole('button', { name: /share feedback/i }));
    expect(copied).not.toHaveBeenCalled();
    await user.click(screen.getByRole('button', { name: /share feedback/i }));
    expect(share.mock.calls[1][0].text).toContain('Repeat rent');
    expect(await screen.findByText(/thank you/i)).toBeInTheDocument();
    expect(screen.getByLabelText(/what would you like to do/i)).toHaveValue('Repeat rent');
  });

  it('says how to continue when copying is blocked', async () => {
    copied.mockRejectedValue(new Error('denied'));
    openHelp(/send feedback/i);
    fireEvent.change(screen.getByLabelText(/what did you try/i), { target: { value: 'x' } });
    fireEvent.click(screen.getByRole('button', { name: /copy feedback/i }));
    expect(await screen.findByText(/copying is blocked here/i)).toBeInTheDocument();
  });

  it('marks unanswered questions', () => {
    expect(feedbackText('confusing', ' ', 'Pace')).toContain('What were you trying to do?\n-\n');
  });
});

describe('help menu and policies inside the app', () => {
  const heading = (name: string) => screen.findByRole('heading', { level: 1, name });

  it('shows one topic at a time and returns to the menu', async () => {
    openHelp();
    expect(screen.getByRole('heading', { name: /how can we help/i })).toBeVisible();
    expect(screen.queryByRole('button', { name: /copy feedback/i })).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /how trakoria works/i }));
    expect(screen.getByText(/it is not your bank balance/i)).toBeVisible();
    expect(screen.queryByRole('heading', { name: /how can we help/i })).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /all help topics/i }));
    expect(await screen.findByRole('heading', { name: /how can we help/i })).toBeVisible();
  });

  it('opens a policy in place, keeps the address, and the browser Back button closes it', async () => {
    const newTab = vi.spyOn(window, 'open');
    const address = window.location.href;
    openHelp();
    screen.getByRole('link', { name: /privacy policy/i }).focus(); // a real click does this
    fireEvent.click(screen.getByRole('link', { name: /privacy policy/i }));
    expect(await heading('Privacy Policy')).toHaveFocus();
    expect(screen.queryByRole('heading', { name: /how can we help/i })).not.toBeInTheDocument();
    expect(window.location.href).toBe(address);
    fireEvent.click(screen.getByRole('link', { name: /terms of use/i }));
    expect(await heading('Terms of Use')).toBeVisible();
    window.history.back();
    expect(await heading('Privacy Policy')).toBeVisible();
    window.history.back();
    expect(await screen.findByRole('heading', { name: /how can we help/i })).toBeVisible();
    expect(screen.getByRole('link', { name: /privacy policy/i })).toHaveFocus();
    expect(newTab).not.toHaveBeenCalled();
  });

  it('keeps half-written feedback while a policy is read, and leaves nothing open on another screen', async () => {
    openHelp(/send feedback/i);
    fireEvent.change(screen.getByLabelText(/what did you try/i), { target: { value: 'Half a sentence' } });
    fireEvent.click(screen.getByRole('button', { name: /all help topics/i }));
    fireEvent.click(await screen.findByRole('link', { name: /security overview/i }));
    fireEvent.click(await screen.findByRole('button', { name: /contact support/i }));
    expect(screen.getByLabelText(/what did you try/i)).toHaveValue('Half a sentence');
    fireEvent.click(screen.getByRole('button', { name: /all help topics/i }));
    fireEvent.click(await screen.findByRole('link', { name: /security overview/i }));
    fireEvent.click(within(screen.getByRole('navigation', { name: /mobile primary/i })).getByRole('button', { name: /budgets/i }));
    expect(screen.queryByRole('heading', { level: 1, name: 'Security Overview' })).not.toBeInTheDocument();
  });

  it('leaves a click with Ctrl to the browser', () => {
    openHelp();
    expect(fireEvent.click(screen.getByRole('link', { name: /privacy policy/i }), { ctrlKey: true })).toBe(true);
    expect(screen.queryByRole('heading', { level: 1, name: 'Privacy Policy' })).not.toBeInTheDocument();
  });
});
