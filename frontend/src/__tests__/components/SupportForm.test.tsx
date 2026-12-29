// The support form with a mocked provider. No test contacts Web3Forms.
import { act, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import HelpScreen, { type HelpTopic } from '../../pages/dashboard/HelpScreen';
import { resetSupportForTests } from '../../services/support';
import { MAX_DESCRIPTION } from '../../utils/support';

const KEY = '00000000-0000-4000-8000-000000000000';
const ACCOUNT = 'account@example.test';
let provider: ReturnType<typeof vi.fn>;
const answer = (status: number, body: unknown) => Promise.resolve(new Response(JSON.stringify(body), { status }));

const type = (label: RegExp, value: string) => fireEvent.change(screen.getByLabelText(label), { target: { value } });
const send = () => fireEvent.click(screen.getByRole('button', { name: /send request/i }));
function fill() {
  type(/^subject/i, 'Budget screen');
  type(/^description/i, 'It shows nothing at all.');
}

beforeEach(() => {
  resetSupportForTests();
  vi.stubEnv('VITE_WEB3FORMS_ACCESS_KEY', KEY);
  vi.spyOn(console, 'warn').mockImplementation(() => {});
  provider = vi.fn().mockImplementation(() => answer(200, { success: true }));
  vi.stubGlobal('fetch', provider);
});
afterEach(() => { vi.unstubAllEnvs(); vi.restoreAllMocks(); Reflect.deleteProperty(navigator, 'clipboard'); });
const open = (topic: HelpTopic = 'support') => render(<HelpScreen accountEmail={ACCOUNT} topic={topic} onOpen={vi.fn()} onBack={vi.fn()} onOpenData={vi.fn()} />);

describe('support form', () => {
  it('is not offered until it is configured', () => {
    vi.stubEnv('VITE_WEB3FORMS_ACCESS_KEY', '');
    open();
    expect(screen.queryByRole('button', { name: /send request/i })).not.toBeInTheDocument();
    expect(screen.getByText(/not available yet/i)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /copy feedback/i })).toBeInTheDocument();
  });

  it('shows the warning and what is sent, and offers every category', () => {
    open();
    expect(screen.getByText("Please don't include passwords, bank details, transaction information or other sensitive financial data in your support request.")).toBeInTheDocument();
    expect(screen.getByText(/web3forms, a service run from india.*delete its own copy after 7 days/i)).toBeInTheDocument();
    expect(screen.getAllByRole('option').map((option) => option.textContent)).toEqual([
      'Bug Report', 'Account & Login', 'Transactions', 'Budgets', 'Data & Privacy', 'General Feedback', 'Other']);
  });

  it.each([['on', KEY], ['off', '']])('explains support requests under privacy while the form is %s', (_state, key) => {
    vi.stubEnv('VITE_WEB3FORMS_ACCESS_KEY', key);
    open('privacy');
    const facts = screen.getByRole('list');
    for (const text of [/web3forms to our gmail inbox, trakoria\.support@gmail\.com/i, /servers outside india and record your ip address/i,
      /delete its copy after 7 days; this can take a few days longer/i, /leave out passwords, financial details/i]) {
      expect(facts).toHaveTextContent(text);
    }
    expect(facts).toHaveTextContent(/not end-to-end encrypted/i);
  });

  it('names every problem and sends nothing', () => {
    open();
    type(/^contact email/i, 'nope');
    send();
    expect(screen.getAllByRole('alert').map((alert) => alert.textContent)).toEqual([
      'Enter a subject.', 'Describe what you need help with.', 'Enter a valid email address, or leave it empty.']);
    type(/^description/i, 'x'.repeat(MAX_DESCRIPTION + 5));
    send();
    expect(screen.getByText(/use at most 2000 characters. you have 2005/i)).toBeInTheDocument();
    expect(provider).not.toHaveBeenCalled();
  });

  it('sends once for a double tap, shows progress, then confirms and clears', async () => {
    let finish!: (response: Response) => void;
    provider.mockReturnValue(new Promise<Response>((resolve) => { finish = resolve; }));
    open();
    fill();
    const button = screen.getByRole('button', { name: /send request/i });
    act(() => { button.click(); button.click(); });
    expect(screen.getByRole('button', { name: /sending/i })).toBeDisabled();
    expect(screen.queryByRole('status')).not.toBeInTheDocument();
    await act(async () => { finish(new Response('{"success":true}', { status: 200 })); });
    expect(await screen.findByRole('status')).toHaveTextContent('Your request was sent to Trakoria support.');
    expect(provider).toHaveBeenCalledTimes(1);
    expect(String(provider.mock.calls[0][1].body)).not.toContain(ACCOUNT); // never added by itself
    fireEvent.click(screen.getByRole('button', { name: /send another/i }));
    expect(screen.getByLabelText(/^subject/i)).toHaveValue('');
    fill();
    send();
    expect(await screen.findByRole('alert')).toHaveTextContent(/less than a minute ago/i);
    expect(provider).toHaveBeenCalledTimes(1);
  });

  it('uses the account email only when the user asks', async () => {
    open();
    fireEvent.click(screen.getByRole('button', { name: /use my account email/i }));
    fill();
    send();
    await screen.findByRole('status');
    expect(JSON.parse(String(provider.mock.calls[0][1].body)).email).toBe(ACCOUNT);
  });

  it.each([
    ['a refusal', () => answer(403, {}), /was not sent/i],
    ['a rate limit', () => answer(429, {}), /about an hour/i],
    ['no answer', () => Promise.reject(new TypeError('network')), /couldn't confirm/i],
  ])('after %s keeps the words and offers another way', async (_name, result, message) => {
    const writeText = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, 'clipboard', { value: { writeText }, configurable: true });
    provider.mockImplementation(result);
    open();
    fill();
    send();
    expect(await screen.findByRole('alert')).toHaveTextContent(message);
    expect(screen.queryByText(/your request was sent/i)).not.toBeInTheDocument();
    expect(screen.getByLabelText(/^description/i)).toHaveValue('It shows nothing at all.');
    expect(screen.getByRole('link', { name: /email support/i })).toHaveAttribute('href', expect.stringMatching(/^mailto:trakoria\.support@gmail\.com\?/));
    fireEvent.click(screen.getByRole('button', { name: /copy my request/i }));
    expect(await screen.findByText('Copied.')).toBeInTheDocument();
    expect(writeText.mock.calls[0][0]).toContain('It shows nothing at all.');
  });

  it('does not try while the device is offline', () => {
    vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false);
    open();
    fill();
    send();
    expect(screen.getByRole('alert')).toHaveTextContent(/you're offline/i);
    expect(provider).not.toHaveBeenCalled();
  });
});
