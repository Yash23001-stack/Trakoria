// TTU-001 phase 3: the policy pages and what they may claim.
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import headers from '../../../public/_headers?raw';
import App from '../../App';
import AuthPanel from '../../components/auth/AuthPanel';
import { LEGAL_DOCUMENTS, legalDocumentAt } from '../../legal/documents';
import { LEGAL_UPDATED, OPERATOR } from '../../legal/operator';
import { PROVIDERS } from '../../legal/providers';
import * as supabase from '../../services/supabase';
import { SUPPORT_EMAIL, SUPPORT_RETENTION } from '../../utils/support';

vi.mock('../../auth/useAuth', () => ({ useAuth: () => ({ error: null, loading: false }) }));
afterEach(() => { window.history.replaceState(null, '', '/'); vi.restoreAllMocks(); });

const everything = JSON.stringify(LEGAL_DOCUMENTS);

describe('policy pages', () => {
  it.each(LEGAL_DOCUMENTS.map((document) => [document.path, document] as const))('%s opens without an account or the sign-in service', (path, document) => {
    const client = vi.spyOn(supabase, 'createSupabaseBrowserClient');
    window.history.replaceState(null, '', `${path}/`);
    render(<App />);
    expect(screen.getByRole('heading', { level: 1, name: document.title })).toBeInTheDocument();
    expect(screen.getAllByRole('heading', { level: 2 }).map((heading) => heading.textContent)).toEqual(['Key points', ...document.sections.map(({ title }) => title)]);
    expect(screen.getByRole('link', { name: 'Go to Trakoria' })).toHaveAttribute('href', '/');
    expect(within(screen.getByRole('navigation', { name: 'Policies' })).getAllByRole('link')).toHaveLength(LEGAL_DOCUMENTS.length - 1);
    expect(screen.getByRole('main')).not.toHaveTextContent(/\[\[|\]\]|undefined|to be confirmed/i);
    expect(screen.getByRole('main')).toHaveTextContent(SUPPORT_EMAIL);
    expect(client).not.toHaveBeenCalled();
    for (const link of screen.getAllByRole('link')) {
      const href = link.getAttribute('href')!;
      if (href.startsWith('mailto:')) expect(href).toBe(`mailto:${SUPPORT_EMAIL}`);
      else if (href.startsWith('/')) expect(href === '/' || legalDocumentAt(href), href).toBeTruthy();
      else {
        expect(href).toMatch(/^https:\/\//);
        expect(link).toHaveAttribute('rel', 'noopener noreferrer');
      }
    }
  });

  it('knows only its own addresses', () => {
    expect(legalDocumentAt('/legal')).toBeUndefined();
    expect(legalDocumentAt('/legal/privacy/x')).toBeUndefined();
    expect(legalDocumentAt('/')).toBeUndefined();
  });

  it('names the operator, gives one date and leaves nothing open', () => {
    for (const { title, updated } of LEGAL_DOCUMENTS) {
      expect(JSON.stringify(LEGAL_DOCUMENTS.find((page) => page.title === title)), title).toContain(OPERATOR);
      expect(updated).toBe(LEGAL_UPDATED);
    }
    expect(everything).not.toMatch(/\[\[|to be confirmed|\bbeta\b|draft|3\.1\.1/i);
  });

  it('is for adults, without claiming that the law sets that age for every service', () => {
    for (const path of ['/legal/privacy', '/legal/terms']) expect(JSON.stringify(legalDocumentAt(path))).toMatch(/must be at least 18 years old/);
    expect(JSON.stringify(legalDocumentAt('/legal/dpdp-notice'))).toMatch(/does not set a minimum age of 18 for every service/);
  });
});

describe('policy claims', () => {
  it('names a provider for every outside address the site may contact', () => {
    const hosts = [...headers.match(/connect-src ([^;]+)/)![1].matchAll(/(?:https|wss):\/\/([^\s]+)/g)].map(([, host]) => host);
    const owners: Record<string, string> = { 'vercel.app': 'Vercel', 'onrender.com': 'Render', 'supabase.co': 'Supabase', 'web3forms.com': 'Web3Forms' };
    expect(hosts.length).toBeGreaterThan(0);
    for (const host of hosts) {
      const owner = owners[host.split('.').slice(-2).join('.')];
      expect(owner, `${host} is missing from the provider list`).toBeDefined();
      expect(PROVIDERS.some(({ name }) => name.startsWith(owner)), host).toBe(true);
    }
  });

  it('claims no protection, certificate or company that does not exist', () => {
    expect(everything).toMatch(/not end-to-end encrypted/i);
    expect(everything).toMatch(/could technically read/i);
    expect(everything.replace(/not end-to-end encrypted/gi, '')).not.toMatch(/end-to-end|zero.knowledge|bank.grade|military|100%|fully compliant|DPDP compliant|ISO 27001|SOC 2|Pvt|Private Limited|LLP|lawyer|legally reviewed|audited|registered company|guaranteed/i);
  });

  it('says openly what the free Vercel plan allows (docs/VERCEL_API_TRIAL.md)', () => {
    const vercel = PROVIDERS.find(({ name }) => name.startsWith('Vercel'))!;
    expect(vercel.role).toMatch(/cover only its paid plans, not the free plan we use/);
    expect(vercel.role).toMatch(/improve its services/);
    expect(vercel.role).toMatch(/switched off its option to use content for training AI models/);
    expect(JSON.stringify(legalDocumentAt('/legal/privacy')!.highlights)).toMatch(/Vercel/);
  });

  it('repeats the retention set in Web3Forms', () => {
    expect(PROVIDERS.find(({ name }) => name.startsWith('Web3Forms'))!.retention).toContain(SUPPORT_RETENTION);
  });
});

it('sign-in shows the policies in place, keeps what was typed and asks for no agreement', async () => {
  render(<AuthPanel />);
  expect(within(screen.getByRole('navigation', { name: 'Policies' })).getAllByRole('link').map((link) => link.getAttribute('href'))).toEqual(LEGAL_DOCUMENTS.map(({ path }) => path));
  expect(screen.queryByRole('checkbox')).not.toBeInTheDocument();
  expect(screen.getByRole('button', { name: /continue with google/i })).toBeEnabled();
  fireEvent.change(screen.getByLabelText(/^email/i), { target: { value: 'half@typed' } });
  fireEvent.click(screen.getByRole('link', { name: /terms of use/i }));
  expect(screen.getByRole('heading', { level: 1, name: 'Terms of Use' })).toBeVisible();
  fireEvent.click(screen.getByRole('button', { name: 'Back to sign in' }));
  expect(await screen.findByLabelText(/^email/i)).toHaveValue('half@typed');
  await waitFor(() => expect(screen.getByRole('button', { name: /continue with google/i })).toBeVisible());
});
