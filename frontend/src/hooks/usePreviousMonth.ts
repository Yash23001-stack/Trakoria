import { useEffect, useState } from 'react';
import type { DashboardData, Transaction } from '../types/transaction';

export type LoadMonth = (month: string) => Promise<DashboardData>;
type Loaded = { month: string; txns: Transaction[] | null };

/** Another month's transactions, read once for comparison. A failure only removes the comparison. */
export function usePreviousMonth(month: string, loadMonth?: LoadMonth) {
  const [loaded, setLoaded] = useState<Loaded | null>(null);

  useEffect(() => {
    if (!loadMonth) return undefined;
    let current = true;
    loadMonth(month).then(
      (data) => { if (current) setLoaded({ month, txns: data.transactions ?? [] }); },
      () => { if (current) setLoaded({ month, txns: null }); },
    );
    return () => { current = false; };
  }, [loadMonth, month]);

  const settled = loaded?.month === month ? loaded : null;
  return {
    txns: settled?.txns ?? null,
    status: !loadMonth || (settled && !settled.txns) ? 'unavailable' as const : settled ? 'ready' as const : 'loading' as const,
  };
}
