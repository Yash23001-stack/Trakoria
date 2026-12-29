import { useEffect, useRef, useState } from 'react';
import { usePreviewStore } from '../preview/usePreviewStore';
import { PREVIEW_PAGE } from '../seo/pages';
import DashboardPage from './DashboardPage';

const TOAST_MS = 3_000;
const nothing = () => undefined;
const notInPreview = () => Promise.reject(new Error('Not available in the preview.'));

/**
 * The real screens with invented data, at /preview. App renders it outside AuthProvider, so there
 * is no session, no API client and no account here, even for someone who is signed in.
 */
export default function PreviewPage() {
  const store = usePreviewStore();
  const [toast, setToast] = useState<string | null>(null);
  const timer = useRef(0);
  useEffect(() => {
    const before = document.title;
    document.title = PREVIEW_PAGE.title;
    return () => {
      document.title = before;
      window.clearTimeout(timer.current);
    };
  }, []);
  const notify = (message: string) => {
    setToast(message);
    window.clearTimeout(timer.current);
    timer.current = window.setTimeout(() => setToast(null), TOAST_MS);
  };

  return (
    <DashboardPage
      preview
      accountBoard={null}
      accountEmail="Sample data"
      txns={store.txns}
      config={store.config}
      selectedMonth={store.month}
      onMonthChange={store.setMonth}
      financialError={null}
      identityVerified={false}
      toast={toast}
      onLogout={nothing}
      onNotify={notify}
      onAddTransaction={store.addTransaction}
      onUpdateTransaction={store.editTransaction}
      onDeleteTransaction={store.removeTransaction}
      onRetryLoad={nothing}
      onAddBudget={store.addBudget}
      onEditBudget={store.editBudget}
      onDeleteBudget={store.removeBudget}
      onChangePassword={notInPreview}
      loadMonth={store.loadMonth}
    />
  );
}
