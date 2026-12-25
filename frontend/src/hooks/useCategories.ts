import { useCallback, useEffect, useMemo, useState } from 'react';
import { createSecureCategory, fetchSecureCategories, updateSecureCategory } from '../services/api';
import { readWithRetry } from '../services/retry';
import type { Category, CategoryStore } from '../utils/categories';

type Held = { user: string; categories: Category[] | null; editable: boolean };

/**
 * The verified user's categories. A failed load leaves the forms on the defaults. Data is
 * bound to its user: another user never sees it, and a renewed token keeps it.
 */
export function useCategories(accessToken: string | undefined, userId: string | undefined, onRenamed: () => void): CategoryStore {
  const [held, setHeld] = useState<Held | null>(null);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    if (!accessToken || !userId) return undefined;
    const controller = new AbortController();
    readWithRetry(() => fetchSecureCategories(accessToken), { signal: controller.signal }).then(
      (list) => { if (!controller.signal.aborted) setHeld({ user: userId, ...list }); },
      () => {
        // Keep a list that already loaded; otherwise record that there is none.
        if (!controller.signal.aborted) {
          setHeld((current) => (current?.user === userId && current.categories ? current : { user: userId, categories: null, editable: false }));
        }
      },
    );
    return () => controller.abort();
  }, [accessToken, attempt, userId]);

  const put = useCallback((category: Category) => {
    setHeld((current) => {
      if (!current?.categories || current.user !== userId) return current;
      const others = current.categories.filter((item) => item.id !== category.id);
      return { ...current, categories: [...others, category] };
    });
  }, [userId]);

  const current = userId && held?.user === userId ? held : null;
  const add = useCallback<CategoryStore['add']>(async (name, type) => {
    const category = await createSecureCategory(accessToken, name, type);
    put(category);
    return category.name;
  }, [accessToken, put]);
  const rename = useCallback<CategoryStore['rename']>(async (id, name) => {
    put(await updateSecureCategory(accessToken, id, { name }));
    onRenamed(); // transactions and budgets show the name too
  }, [accessToken, onRenamed, put]);
  const setHidden = useCallback<CategoryStore['setHidden']>(async (id, hidden) => {
    put(await updateSecureCategory(accessToken, id, { hidden }));
  }, [accessToken, put]);
  const reload = useCallback(() => {
    setHeld(null);
    setAttempt((value) => value + 1);
  }, []);

  return useMemo(() => ({
    categories: current?.categories ?? null,
    status: !current ? 'loading' : current.categories ? 'ready' : 'unavailable',
    editable: current?.editable ?? false,
    add, rename, setHidden, reload,
  }), [add, current, reload, rename, setHidden]);
}
