/** What the labels mean and how they are worked out. Closed until asked for. */
export default function PaceGuide() {
  return (
    <details className="mt-4 rounded-lg border border-[#252930] bg-[#0B0D10] px-4 text-xs text-[#A3A8B0]">
      <summary className="flex min-h-11 items-center text-[#4ADE80] underline">What does budget pace mean?</summary>
      <div className="flex flex-col gap-2 pb-4">
        <p><strong className="text-[#4ADE80]">Within budget pace:</strong> if you keep spending like this, you stay within your budget.</p>
        <p><strong className="text-[#F2B544]">Over budget pace:</strong> you are still within your budget, but if you keep spending like this, you will go over it.</p>
        <p><strong className="text-[#FF7A6B]">Over budget:</strong> you have already spent more than you planned.</p>
        <p><strong className="text-[#ECEAE4]">Too early to tell:</strong> in the first 3 days of a month, one purchase would distort the estimate.</p>
        <p>Trakoria compares how much of the budget you used with how many days have passed, counting today. The yellow line on the bar marks the time passed.</p>
        <p>A large payment early on, such as rent, can show over budget pace even if nothing else is due. Pace looks at your budgets only, not at your income.</p>
      </div>
    </details>
  );
}
