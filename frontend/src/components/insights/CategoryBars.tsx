import type { CategorySpend, Comparison } from '../../utils/insights';
import { useMoney } from '../../utils/moneyFormat';

/** One measure across categories, so one colour. Every value is also written out. */
export default function CategoryBars({ categories, comparison }: { categories: CategorySpend[]; comparison: Comparison | null }) {
  const money = useMoney();
  const largest = categories[0]?.amount ?? 0;
  return (
    <ul className="flex flex-col gap-4">
      {categories.map(({ category, amount, share, count, soFar }) => {
        const change = comparison ? soFar - (comparison.categories.get(category) ?? 0) : null;
        return (
          <li key={category}>
            <div className="flex items-baseline justify-between gap-3 text-sm">
              <span className="uppercase tracking-[0.08em] text-[#ECEAE4]">{category}</span>
              <strong className="text-[#ECEAE4]">{money(amount)}</strong>
            </div>
            <div aria-hidden="true" className="mt-2 h-2 rounded-r bg-[#1F232A]">
              <div className="h-2 rounded-r bg-[#D9D6CC]" style={{ width: `${largest > 0 ? Math.max(1, (amount / largest) * 100) : 0}%` }} />
            </div>
            <div className="mt-1.5 flex justify-between gap-3 text-[11px] text-[#A3A8B0]">
              <span>{Math.round(share * 100)}% · {count} {count === 1 ? 'entry' : 'entries'}</span>
              {change !== null && comparison && (
                <span>{change === 0 ? 'Same as' : `${money(Math.abs(change))} ${change > 0 ? 'more than' : 'less than'}`} {comparison.label}</span>
              )}
            </div>
          </li>
        );
      })}
    </ul>
  );
}
