import { useState, type FormEvent } from 'react';
import NewCategory from '../../components/ui/NewCategory';
import type { TransactionType } from '../../types/transaction';
import { MAX_CATEGORY_NAME, sortCategories, useCategoryStore, type Category } from '../../utils/categories';

const SMALL_BUTTON = 'min-h-9 rounded-md border border-line-strong px-3 text-[11px] uppercase tracking-[0.08em] text-muted hover:text-bright disabled:opacity-50';

function CategoryRow({ category }: { category: Category }) {
  const { rename, setHidden, editable } = useCategoryStore();
  const [editing, setEditing] = useState(false);
  const [name, setName] = useState(category.name);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const run = async (change: () => Promise<void>) => {
    setBusy(true);
    setError('');
    try {
      await change();
      setEditing(false);
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : 'Unable to change this category.');
    } finally {
      setBusy(false);
    }
  };
  const save = (event: FormEvent) => {
    event.preventDefault();
    if (!name.trim()) setError('Enter a name.');
    else if (name.trim() === category.name) setEditing(false);
    else void run(() => rename(category.id, name));
  };

  return (
    <li className="py-3">
      {editing ? (
        <form onSubmit={save} className="flex flex-wrap gap-2">
          <input value={name} onChange={(event) => setName(event.target.value)} maxLength={MAX_CATEGORY_NAME} autoFocus aria-label={`New name for ${category.name}`} className="h-10 min-w-0 flex-1 rounded-md border border-line-strong bg-field px-3 text-sm text-bright" />
          <button disabled={busy} className={SMALL_BUTTON}>{busy ? 'Saving...' : 'Save'}</button>
          <button type="button" disabled={busy} onClick={() => { setEditing(false); setError(''); }} className={SMALL_BUTTON}>Cancel</button>
        </form>
      ) : (
        <div className="flex items-center justify-between gap-3">
          <span className={`min-w-0 break-words text-sm ${category.hidden ? 'text-faint' : 'text-ink'}`}>
            {category.name}
            {category.hidden && <span className="ml-2 text-[11px] text-warn">hidden</span>}
          </span>
          {editable && (
            <span className="flex shrink-0 gap-2">
              {!category.is_default && <button type="button" disabled={busy} aria-label={`Rename ${category.name}`} onClick={() => { setName(category.name); setEditing(true); }} className={SMALL_BUTTON}>Rename</button>}
              <button type="button" disabled={busy} aria-label={`${category.hidden ? 'Show' : 'Hide'} ${category.name}`} onClick={() => void run(() => setHidden(category.id, !category.hidden))} className={SMALL_BUTTON}>{category.hidden ? 'Show' : 'Hide'}</button>
            </span>
          )}
        </div>
      )}
      {error && <div role="alert" className="mt-2 text-xs text-danger">{error}</div>}
    </li>
  );
}

function CategoryGroup({ title, type, categories }: { title: string; type: TransactionType; categories: Category[] }) {
  return (
    <section>
      <h3 className="text-[11px] uppercase tracking-[0.14em] text-muted">{title}</h3>
      <ul className="mb-3 mt-1 divide-y divide-line-soft">
        {sortCategories(categories.filter((item) => item.type === type), type).map((item) => <CategoryRow key={item.id} category={item} />)}
      </ul>
      <NewCategory type={type} />
    </section>
  );
}

export default function CategorySettings() {
  const { categories, status, editable, reload } = useCategoryStore();
  if (status === 'loading') return <p role="status" className="text-sm text-muted">Loading your categories...</p>;
  if (!categories) {
    return (
      <div>
        <p className="text-sm text-muted">Your categories could not be loaded. You can still use the default ones.</p>
        <button type="button" onClick={reload} className={`mt-4 ${SMALL_BUTTON}`}>Try again</button>
      </div>
    );
  }
  return (
    <>
      <p className="mb-5 text-xs text-muted">
        {editable
          ? 'Hiding a category only stops offering it for new entries. Existing entries and budgets keep it. Default categories can be hidden but not renamed.'
          : 'Adding and hiding categories is not available yet.'}
      </p>
      <div className="grid gap-8 lg:grid-cols-2">
        <CategoryGroup title="Expenses" type="expense" categories={categories} />
        <CategoryGroup title="Income" type="income" categories={categories} />
      </div>
    </>
  );
}
