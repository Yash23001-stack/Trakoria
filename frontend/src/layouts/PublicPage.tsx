import type { ReactNode } from 'react';

/** A page with its own address that needs no account. It contacts neither the API nor the sign-in service. */
export default function PublicPage({ children, narrow = false }: { children: ReactNode; narrow?: boolean }) {
  return (
    <div className="min-h-screen bg-page px-4 py-6 font-mono text-ink md:py-10">
      <main className={`mx-auto ${narrow ? 'max-w-3xl' : 'max-w-5xl'}`}>
        <a href="/" className="mb-2 inline-flex min-h-11 items-center gap-2 text-sm text-accent hover:underline"><span aria-hidden="true">&larr;</span>Go to Trakoria</a>
        {children}
      </main>
    </div>
  );
}
