/** Drawn for the default categories. A user's own category gets the tag. */
const PATHS: Readonly<Record<string, string>> = {
  food: 'M7 3v7a2 2 0 0 0 4 0V3M9 12v9M17 3c-2 1-3 3.5-3 8h3M17 3v18',
  drink: 'M5 8h12v6a5 5 0 0 1-5 5h-2a5 5 0 0 1-5-5zM17 10h1.5a2.5 2.5 0 0 1 0 5H17M9 3v2M13 3v2',
  petrol: 'M5 21V5a2 2 0 0 1 2-2h5a2 2 0 0 1 2 2v16M3 21h13M7.5 7h4v4h-4zM14 13h1a2 2 0 0 1 2 2v2a1.5 1.5 0 0 0 3 0V9l-3-3',
  travel: 'M4 8h16v12H4zM9 8V5a1 1 0 0 1 1-1h4a1 1 0 0 1 1 1v3M8 8v12M16 8v12',
  shopping: 'M5 8h14l1 13H4zM9 11V7a3 3 0 0 1 6 0v4',
  bills: 'M6 3h12v18l-3-2-3 2-3-2-3 2zM9 8h6M9 12h6',
  rent: 'M4 11l8-7 8 7v9H4zM10 20v-5h4v5',
  entertainment: 'M3 7h18v3a2 2 0 0 0 0 4v3H3v-3a2 2 0 0 0 0-4zM14 7v10',
  health: 'M12 20C7 16 3.5 12.5 3.5 8.8A4.3 4.3 0 0 1 12 7.5a4.3 4.3 0 0 1 8.5 1.3C20.5 12.5 17 16 12 20z',
  salary: 'M4 7h16v13H4zM4 7l12-4v4M15 13.5h5',
  bonus: 'M4 11h16v10H4zM3 7h18v4H3zM12 7v14M12 7C9 7 7.5 3 10 3s2 4 2 4zM12 7c3 0 4.5-4 2-4s-2 4-2 4z',
  'extra income': 'M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18zM12 8v8M8 12h8',
  other: 'M4 8l8-4 8 4v9l-8 4-8-4zM4 8l8 4 8-4M12 12v9',
};
const TAG = 'M4 4h7l9 9-7 7-9-9zM8 8v.01';

/** Decorative: the category is always written next to it. */
export default function CategoryIcon({ category, income }: { category: string; income: boolean }) {
  const name = category.toLowerCase();
  return (
    <span aria-hidden="true" className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-track ${income ? 'text-income' : 'text-muted'}`}>
      <svg viewBox="0 0 24 24" className="h-[18px] w-[18px]" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round">
        <path d={Object.hasOwn(PATHS, name) ? PATHS[name] : TAG} />
      </svg>
    </span>
  );
}
