import LegalReader from '../components/ui/LegalReader';
import type { LegalDocument } from '../legal/types';

/** A policy at its own address. Readable without an account; it contacts neither the API nor the sign-in service. */
export default function LegalPage({ document: page }: { document: LegalDocument }) {
  return (
    <div className="min-h-screen bg-[#0B0D10] px-4 py-6 font-mono text-[#ECEAE4] md:py-10">
      <main className="mx-auto max-w-5xl">
        <a href="/" className="mb-2 inline-flex min-h-11 items-center text-sm text-[#4ADE80] underline">Go to Trakoria</a>
        <LegalReader page={page} />
      </main>
    </div>
  );
}
