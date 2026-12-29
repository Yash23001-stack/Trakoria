import { useEffect } from 'react';

export default function NotFoundPage() {
  useEffect(() => {
    const before = document.title;
    document.title = 'Page not found | Trakoria';
    return () => { document.title = before; };
  }, []);
  return (
    <main className="min-h-screen bg-void text-bright font-mono flex items-center justify-center p-4">
      <section aria-labelledby="not-found-heading" className="w-full max-w-sm border border-zinc-800 bg-card p-8">
        <h1 id="not-found-heading" className="text-xl tracking-[0.2em] uppercase font-bold mb-3">Page not found</h1>
        <p className="text-xs text-zinc-400 leading-5 mb-6">
          There is nothing at this address. Your data is safe; head back to the dashboard.
        </p>
        <a href="/" className="inline-block bg-bright text-on-bright font-bold uppercase text-xs tracking-widest py-3 px-4">
          Go to Trakoria
        </a>
      </section>
    </main>
  );
}
