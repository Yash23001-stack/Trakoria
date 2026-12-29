import { useCallback, useMemo, useState } from 'react';
import { AuthProvider } from './auth/AuthProvider';
import { useAuth } from './auth/useAuth';
import AuthPanel from './components/auth/AuthPanel';
import AccountBoard from './components/auth/AccountBoard';
import DashboardPage from './pages/DashboardPage';
import AuthCallbackPage from './pages/AuthCallbackPage';
import PasswordRecoveryPage from './pages/PasswordRecoveryPage';
import { useCategories } from './hooks/useCategories';
import { useTransactions } from './hooks/useTransactions';
import { useAuthNavigation } from './auth/useAuthNavigation';
import { currentMonthKey, todayISO } from './utils/date';
import { downloadSecureExport, fetchSecureDashboardData } from './services/api';
import { readWithRetry } from './services/retry';
import AppStatus from './components/ui/AppStatus';
import NotFoundPage from './pages/NotFoundPage';
import LegalPage from './pages/LegalPage';
import { legalDocumentAt } from './legal/documents';
import { resolveRoute } from './routes';

function AuthenticatedShell() {
  const {
    backendIdentity,
    identityError,
    identityLoading,
    identityVerified,
    identityStatus,
    identityWaking,
    retryBackendIdentity,
    loading: authLoading,
    session,
    signOut,
    updatePassword,
    user,
  } = useAuth();
  const [toast, setToast] = useState<string | null>(null);
  const [selectedMonth, setSelectedMonth] = useState(currentMonthKey);
  const today = todayISO();
  const period = useMemo(() => ({ month: selectedMonth, today }), [selectedMonth, today]);
  const {
    txns,
    config,
    loading,
    error: financialError,
    dataReady,
    reconnecting,
    addTransaction,
    closeEntryForm,
    editTransaction,
    removeTransaction,
    addBudget,
    editBudget,
    removeBudget,
    refresh,
  } = useTransactions(session?.access_token, backendIdentity?.user_id, period);

  const accessToken = session?.access_token;
  const refreshNames = useCallback(() => { void refresh(); }, [refresh]);
  const categories = useCategories(accessToken, backendIdentity?.user_id, refreshNames);
  const loadMonth = useCallback(
    (month: string) => readWithRetry(() => fetchSecureDashboardData(accessToken, { month, today })), [accessToken, today],
  );

  const showNotification = (message: string) => {
    setToast(message);
    window.setTimeout(() => setToast(null), 3000);
  };

  const handleLogout = () => {
    try { localStorage.removeItem('ledger_pin'); } catch { /* Restricted storage must not prevent SDK logout. */ }
    void signOut();
  };

  if (authLoading || loading) {
    return (
      <div className="min-h-screen bg-black text-white font-mono flex items-center justify-center uppercase tracking-widest text-xs">
        {reconnecting ? 'Reconnecting to the server. This can take up to a minute...' : 'Opening your account...'}
      </div>
    );
  }

  if (!session) {
    return <AuthPanel />;
  }

  if (identityLoading || !identityVerified) {
    return (
      <div className="min-h-screen bg-black text-white font-mono flex items-center justify-center p-4">
        <div className="w-full max-w-md flex flex-col gap-4">
          <AccountBoard
            email={user?.email}
            identity={backendIdentity}
            identityError={identityError}
            identityLoading={identityLoading}
            identityStatus={identityStatus}
            identityWaking={identityWaking}
            onRetryVerification={retryBackendIdentity}
            onLogout={handleLogout}
            onChangePassword={updatePassword}
          />
        </div>
      </div>
    );
  }

  return (
    <DashboardPage
      accountBoard={(
        <AccountBoard
          email={user?.email}
          identity={backendIdentity}
          identityError={identityError}
          identityLoading={identityLoading}
          identityStatus={identityStatus}
          identityWaking={identityWaking}
          onRetryVerification={retryBackendIdentity}
          onLogout={handleLogout}
          onChangePassword={updatePassword}
        />
      )}
      txns={txns}
      config={config}
      selectedMonth={selectedMonth}
      onMonthChange={setSelectedMonth}
      accountEmail={user?.email}
      financialError={financialError}
      dataReady={dataReady}
      reconnecting={reconnecting}
      identityVerified={identityVerified}
      toast={toast}
      onLogout={handleLogout}
      onNotify={showNotification}
      onAddTransaction={addTransaction}
      onCloseEntryForm={closeEntryForm}
      onUpdateTransaction={editTransaction}
      onDeleteTransaction={removeTransaction}
      onRetryLoad={refresh}
      onAddBudget={addBudget}
      onEditBudget={editBudget}
      onDeleteBudget={removeBudget}
      onChangePassword={updatePassword}
      loadMonth={loadMonth}
      categories={categories}
      onExport={(kind) => readWithRetry(() => downloadSecureExport(session?.access_token, kind, period))}
    />
  );
}

function AppRoutes() {
  const { pathname, navigate } = useAuthNavigation();
  const route = resolveRoute(pathname);
  if (route === 'auth-callback') {
    return <AuthCallbackPage redirectTo={navigate} />;
  }

  if (route === 'auth-recovery') {
    return <PasswordRecoveryPage />;
  }

  if (route === 'not-found') {
    return <NotFoundPage />;
  }

  return <AuthenticatedShell />;
}

export default function App() {
  // Outside AuthProvider: reading a policy must not contact the sign-in service.
  const legalDocument = legalDocumentAt(window.location.pathname);
  if (legalDocument) return <LegalPage document={legalDocument} />;
  return (
    <>
      <AppStatus />
      <AuthProvider>
        <AppRoutes />
      </AuthProvider>
    </>
  );
}
