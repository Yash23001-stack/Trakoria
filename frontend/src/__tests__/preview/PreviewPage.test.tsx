// The preview must be useful without an account, and unable to reach one.
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import App from '../../App';
import * as api from '../../services/api';
import * as supabase from '../../services/supabase';
import * as support from '../../services/support';

vi.mock('../../services/api', { spy: true });
vi.mock('../../services/supabase', { spy: true });
vi.mock('../../services/support', { spy: true });

const KEY = 'sb-project-auth-token';
let saved: string;

function openPreview(day = 20) {
  vi.setSystemTime(new Date(2026, 11, day, 12));
  window.history.replaceState(null, '', '/preview');
  const view = render(<App />);
  return { view, user: userEvent.setup() };
}
const menu = () => within(screen.getByRole('navigation', { name: /^primary$/i }));
const go = (name: string) => fireEvent.click(menu().getByRole('button', { name }));
const figure = (term: RegExp) => screen.getByText(term, { selector: 'dt' }).nextElementSibling?.textContent;

beforeEach(() => {
  vi.clearAllMocks();
  vi.useFakeTimers({ toFake: ['Date'] });
  localStorage.clear();
  // Someone who is signed in opens the preview.
  localStorage.setItem(KEY, JSON.stringify({ access_token: 'private-token', user: { email: 'real-person@example.test' } }));
  localStorage.setItem('trakoria_display', JSON.stringify({ currency: '€', grouping: 'international', decimals: true }));
  saved = JSON.stringify({ ...localStorage });
});
afterEach(() => {
  // Whatever a test did: no request, no client, nothing written.
  expect(fetch).not.toHaveBeenCalled();
  for (const service of [api, supabase, support]) {
    for (const [name, member] of Object.entries(service)) if (vi.isMockFunction(member) && name !== 'isSupportConfigured') expect(member, name).not.toHaveBeenCalled();
  }
  expect(JSON.stringify({ ...localStorage })).toBe(saved);
  vi.useRealTimers();
  localStorage.clear();
  window.history.replaceState(null, '', '/');
});

describe('preview', () => {
  it('opens at its own address, labelled as sample data, with both ways out', () => {
    openPreview();
    const banner = within(screen.getByRole('complementary', { name: /about this preview/i }));
    expect(banner.getByText(/preview with sample data/i)).toBeVisible();
    expect(banner.getByRole('link', { name: 'Create your account' })).toHaveAttribute('href', '/signup');
    expect(banner.getByRole('link', { name: 'Back to sign in' })).toHaveAttribute('href', '/');
    expect(document.title).toBe('Preview with Sample Data | Trakoria');
    expect(document.body).not.toHaveTextContent(/real-person|€/);
  });

  it('shows cash flow and budgets telling different stories, and why', () => {
    openPreview();
    expect(figure(/^income/i)).toBe('₹68,500');
    expect(figure(/^total expenses/i)).toBe('₹71,442');
    expect(screen.getByRole('heading', { name: 'You spent ₹2,942 more than you earned' })).toBeVisible();
    expect(figure(/^total budget/i)).toBe('₹21,500');
    expect(screen.getByText(/of your spending was outside your monthly budgets/i)).toBeVisible();
  });

  it('has every screen that needs no account, each with the label', async () => {
    openPreview();
    expect(menu().getAllByRole('button').map((button) => button.textContent)).toEqual(['Overview', 'Transactions', 'Budgets', 'Insights', 'Settings', 'Help & feedback']);
    for (const [name, content] of [['Transactions', /new laptop/i], ['Budgets', /what you planned/i], ['Insights', /where your money went/i], ['Settings', /choose how trakoria looks/i], ['Help & feedback', /how can we help/i]] as const) {
      go(name);
      expect(screen.getAllByText(content)[0]).toBeVisible();
      expect(screen.getByText(/preview with sample data/i)).toBeVisible();
    }
    go('Insights');
    await waitFor(() => expect(screen.getAllByText(/than 1.*nov/i).length).toBeGreaterThan(0));
  });

  it('offers no account, password, export or support form', () => {
    openPreview();
    go('Settings');
    expect(within(screen.getByRole('navigation', { name: /settings sections/i })).getAllByRole('button').map((button) => button.textContent)).toEqual(['Appearance', 'Currency & format']);
    expect(screen.queryByText(/log out|change password|sign in with/i)).toBeNull();
    expect(screen.queryByRole('button', { name: /^data/i })).toBeNull();
    go('Help & feedback');
    expect(screen.queryByRole('button', { name: /contact support|send feedback|export|keep your own copy/i, hidden: true })).toBeNull();
    expect(document.querySelector('form')).toBeNull();
    fireEvent.click(screen.getByRole('link', { name: /privacy policy/i }));
    expect(screen.queryByRole('button', { name: /contact support/i })).toBeNull();
  });

  it('adds an entry in memory, and forgets it afterwards', async () => {
    const { user, view } = openPreview();
    await user.click(screen.getByRole('button', { name: '+ Add' }));
    const form = within(screen.getByRole('dialog'));
    await user.type(form.getByLabelText(/^amount/i), '1000.50');
    await user.type(form.getByLabelText(/^note/i), 'My test entry');
    await user.click(form.getByRole('button', { name: /save entry/i }));
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    expect(figure(/^total expenses/i)).toBe('₹72,443');
    view.unmount();
    openPreview();
    expect(figure(/^total expenses/i)).toBe('₹71,442');
  });

  it('changes and deletes an entry in memory', async () => {
    const { user } = openPreview();
    go('Transactions');
    const rows = () => screen.getAllByRole('button', { expanded: false }).filter((button) => /₹/.test(button.textContent ?? ''));
    const count = rows().length;
    await user.click(rows()[0]);
    await user.click(screen.getByRole('button', { name: 'Edit' }));
    const amount = within(screen.getByRole('dialog')).getByLabelText(/^amount/i);
    await user.clear(amount);
    await user.type(amount, '2000');
    await user.click(screen.getByRole('button', { name: /save changes/i }));
    expect(await screen.findByText('-₹2,000.00')).toBeVisible();
    await user.click(screen.getByRole('button', { name: 'Delete' }));
    await user.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Delete' }));
    await waitFor(() => expect(screen.queryByText('-₹2,000.00')).toBeNull());
    expect(rows()).toHaveLength(count - 1);
  });

  it('adds, changes and deletes a budget in memory', async () => {
    const { user } = openPreview();
    go('Budgets');
    await user.click(screen.getByRole('button', { name: 'Budget category' }));
    await user.click(screen.getByRole('option', { name: 'rent' }));
    await user.type(screen.getByLabelText(/^amount/i), '20000');
    await user.click(screen.getByRole('button', { name: 'Add budget' }));
    const card = () => screen.getByRole('heading', { level: 3, name: 'rent' }).closest('article')!;
    await waitFor(() => expect(card()).toHaveTextContent('₹2,000 left'));
    await user.click(within(card()).getByRole('button', { name: 'Edit' }));
    const amount = screen.getByLabelText(/^amount/i);
    await user.clear(amount);
    await user.type(amount, '17000');
    await user.click(screen.getByRole('button', { name: 'Save changes' }));
    await waitFor(() => expect(card()).toHaveTextContent('₹1,000 over'));
    await user.click(within(card()).getByRole('button', { name: 'Delete' }));
    await user.click(screen.getByRole('button', { name: /delete budget/i }));
    await waitFor(() => expect(screen.queryByRole('heading', { level: 3, name: 'rent' })).toBeNull());
  });

  it('keeps the currency choice to itself', async () => {
    const { user } = openPreview();
    go('Settings');
    fireEvent.click(screen.getByRole('button', { name: /currency & format/i }));
    await user.selectOptions(screen.getByLabelText(/currency symbol/i), '$');
    go('Overview');
    expect(figure(/^income/i)).toBe('$68,500');
  });

  it('opens on the month before while the current one has just begun', () => {
    openPreview(3);
    expect(screen.getByRole('button', { name: 'Change month, Nov 2026' })).toBeInTheDocument();
    expect(figure(/^income/i)).toBe('₹68,500');
  });
});

it('the sample layer imports no service, session or storage', () => {
  const sources = import.meta.glob('../../preview/*.{ts,tsx}', { query: '?raw', import: 'default', eager: true }) as Record<string, string>;
  expect(Object.keys(sources)).toHaveLength(4);
  for (const [path, text] of Object.entries(sources)) {
    const code = text.replace(/\/\*[\s\S]*?\*\/|\/\/.*/g, '');
    expect(code, path).not.toMatch(/services\/|auth\/|supabase|fetch\(|localStorage|sessionStorage|indexedDB/i);
  }
});
