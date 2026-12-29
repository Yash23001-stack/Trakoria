import { useCallback, useEffect, useMemo, useState } from 'react';
import { AuthProvider } from './auth/AuthProvider';
import { useAuth } from './auth/useAuth';
import { needsAgeConfirmation } from './auth/ageConfirmation';
import AuthPanel from './components/auth/AuthPanel';
import AgeGate from './components/auth/AgeGate';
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
import PreviewPage from './pages/PreviewPage';
import PublicPage from './layouts/PublicPage';
import ReleaseNotes from './components/ui/ReleaseNotes';
import { legalDocumentAt } from './legal/documents';
import { SIGN_UP_PATH, resolveRoute } from './routes';
import { useNoIndex } from './seo/useNoIndex';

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

  // Signed in from /signup: the address must not offer the sign-up form again after signing out.
  const signedIn = Boolean(session);
  useEffect(() => {
    if (signedIn && window.location.pathname.startsWith(SIGN_UP_PATH)) window.history.replaceState(window.history.state, '', '/');
  }, [signedIn]);

  if (authLoading || loading) {
    return (
      <div className="min-h-screen bg-void text-bright font-mono flex items-center justify-center uppercase tracking-widest text-xs">
        {reconnecting ? 'Reconnecting to the server. This can take up to a minute...' : 'Opening your account...'}
      </div>
    );
  }

  if (!session) {
    return <AuthPanel />;
  }

  if (identityLoading || !identityVerified) {
    return (
      <div className="min-h-screen bg-void text-bright font-mono flex items-center justify-center p-4">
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
  const { user } = useAuth();
  const route = resolveRoute(pathname);
  useNoIndex(route !== 'app');
  if (route === 'auth-callback') {
    return <AuthCallbackPage redirectTo={navigate} />;
  }

  if (route === 'auth-recovery') {
    return <PasswordRecoveryPage />;
  }

  if (route === 'not-found') {
    return <NotFoundPage />;
  }

  // Before the shell, so that no account data is requested until a new user has answered.
  if (user && needsAgeConfirmation(user)) return <AgeGate />;

  return <AuthenticatedShell />;
}

export default function App() {
  // Outside AuthProvider: these pages must not contact the sign-in service or see a session.
  const legalDocument = legalDocumentAt(window.location.pathname);
  if (legalDocument) return <LegalPage document={legalDocument} />;
  const route = resolveRoute(window.location.pathname);
  if (route === 'preview') return <PreviewPage />;
  if (route === 'whats-new') return <PublicPage narrow><ReleaseNotes /></PublicPage>;
  return (
    <>
      <AppStatus />
      <AuthProvider>
        <AppRoutes />
      </AuthProvider>
    </>
  );
}
