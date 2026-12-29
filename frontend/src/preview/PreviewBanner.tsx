import type { Screen } from '../pages/DashboardPage';

const TIPS: Partial<Record<Screen, string>> = {
  overview: 'Net cash flow is income minus everything you spent. Budget remaining only looks at the limits you set. That is why one can be negative while the other still has room.',
  transactions: 'Everything you earn or spend is one entry with an amount, a category and a date. Add one to see the figures change.',
  budgets: 'A budget is a limit for one category. Trakoria compares how much you used with how many days have passed.',
  insights: 'Where the money went this month, compared with the same days of last month.',
  settings: 'Your choice of light or dark stays on this device. Everything else in this preview is forgotten when you leave.',
};

/** Above every preview screen, so sample figures are never mistaken for real ones. Plain links: leaving loads a fresh page. */
export default function PreviewBanner({ screen }: { screen: Screen }) {
  return (
    <aside aria-label="About this preview" className="mb-5 rounded-xl border border-accent-line bg-accent-tint p-4 md:p-5">
      <div className="flex flex-wrap items-center justify-between gap-x-6 gap-y-3">
        <div className="min-w-0 flex-1 basis-72">
          <p className="text-sm font-bold text-ink">Preview with sample data</p>
          <p className="mt-1 text-xs leading-5 text-muted">All entries and amounts here are invented. What you change stays on this page and is never sent.</p>
        </div>
        <div className="flex flex-wrap items-center gap-x-5 gap-y-2">
          <a href="/signup" className="inline-flex min-h-11 items-center rounded-md bg-accent px-4 text-xs font-bold uppercase tracking-[0.12em] text-on-accent">Create your account</a>
          <a href="/" className="inline-flex min-h-11 items-center text-xs text-accent underline">Back to sign in</a>
        </div>
      </div>
      {TIPS[screen] && <p className="mt-3 border-t border-accent-line pt-3 text-xs leading-5 text-ink">{TIPS[screen]}</p>}
    </aside>
  );
}
