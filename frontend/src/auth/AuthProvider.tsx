import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { isAuthRetryableFetchError, type AuthChangeEvent, type Session, type SupabaseClient } from '@supabase/supabase-js';
import { AuthContext, type AuthContextValue, type SignUpResult } from './auth-context';
import { createSupabaseBrowserClient } from '../services/supabase';
import { ageConfirmation } from './ageConfirmation';
import { useBackendIdentity } from './useBackendIdentity';

function authErrorMessage(error: unknown, fallback: string): string {
  if (error instanceof Error && error.message.trim()) {
    return error.message;
  }

  return fallback;
}

/** A temporary Supabase failure keeps the saved session: the SDK refreshes it later by itself. */
function restoreErrorMessage(error: unknown): string {
  if (isAuthRetryableFetchError(error)) {
    return "We can't reach the sign-in service right now. Your sign-in is still saved on this device, and we'll reconnect automatically.";
  }
  return authErrorMessage(error, 'Unable to restore your session. Please sign in again.');
}

function redirectUrl(): string {
  return import.meta.env.VITE_SUPABASE_REDIRECT_URL || `${window.location.origin}/auth/callback`;
}

function recoveryRedirectUrl(): string {
  return import.meta.env.VITE_SUPABASE_RECOVERY_REDIRECT_URL || `${window.location.origin}/auth/recovery`;
}

function urlHasRecoveryMarker(): boolean {
  const params = new URLSearchParams(window.location.search);
  const hashParams = new URLSearchParams(window.location.hash.replace(/^#/, ''));
  return params.get('type') === 'recovery' || hashParams.get('type') === 'recovery';
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const [client, setClient] = useState<SupabaseClient | null>(null);
  const [session, setSession] = useState<Session | null>(null);
  const [isPasswordRecovery, setIsPasswordRecovery] = useState(() => urlHasRecoveryMarker());
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const authRevision = useRef(0);
  const mounted = useRef(false);
  const lastEvent = useRef<{ revision: number; event: AuthChangeEvent; userId: string | null } | null>(null);
  const recoveryFinished = useRef(false);
  const pendingPasswordUpdate = useRef<{ revision: number; userId: string | null; sawUserUpdated: boolean } | null>(null);
  const identity = useBackendIdentity(session?.access_token, session?.user.id);

  const acceptSession = useCallback((next: Session | null) => {
    authRevision.current += 1;
    setSession(next);
  }, []);
  const finishRecovery = useCallback(() => {
    recoveryFinished.current = true;
    setIsPasswordRecovery(false);
  }, []);

  useEffect(() => {
    mounted.current = true;
    let active = true;
    let initialized = false;
    let initializationFailed = false;
    const restoreRevision = authRevision.current;
    let observedEvents = 0;
    let hasLiveEvent = false;
    // Each event supersedes the pending snapshot. Explicit actions also change
    // the revision, so an old restore/error cannot undo a newer sign-in/logout.
    const unchangedOutsideEvents = () => authRevision.current === restoreRevision + observedEvents;

    try {
      const supabase = createSupabaseBrowserClient();
      setClient(supabase);

      const { data: listener } = supabase.auth.onAuthStateChange((event, nextSession) => {
        if (!active || (event === 'INITIAL_SESSION' && (initializationFailed || hasLiveEvent || !unchangedOutsideEvents()))) return;
        if (event !== 'INITIAL_SESSION') hasLiveEvent = true;
        // Only this update's user-update/refresh chain may finish recovery later.
        // Other events (including a new recovery for the same user) supersede it.
        const update = pendingPasswordUpdate.current;
        if (update && update.revision === authRevision.current && nextSession?.user.id === update.userId
          && (event === 'USER_UPDATED' || event === 'TOKEN_REFRESHED')) {
          update.revision = authRevision.current + 1;
          if (event === 'USER_UPDATED') update.sawUserUpdated = true;
        } else {
          pendingPasswordUpdate.current = null;
        }
        observedEvents += 1;
        authRevision.current += 1;
        lastEvent.current = { revision: authRevision.current, event, userId: nextSession?.user.id ?? null };
        setSession(nextSession);
        if (event === 'PASSWORD_RECOVERY') recoveryFinished.current = false;
        if (!nextSession) recoveryFinished.current = true;
        setIsPasswordRecovery(previous => Boolean(nextSession) && (
          event === 'PASSWORD_RECOVERY' || (!recoveryFinished.current && (previous || urlHasRecoveryMarker()))
        ));
        setError(null);
        if (initialized) setLoading(false);
      });

      void (async () => {
        try {
          // getSession alone can hide a rejected/reused URL callback behind an older session.
          const { error: initializationError } = await supabase.auth.initialize();
          initialized = true;
          if (initializationError) throw initializationError;
          const { data, error: sessionError } = await supabase.auth.getSession();
          if (!active || authRevision.current !== restoreRevision) return;
          if (sessionError) throw sessionError;
          setSession(data.session);
          if (!data.session) finishRecovery();
        } catch (sessionError) {
          if (active && !hasLiveEvent && unchangedOutsideEvents()) {
            initializationFailed = true;
            setError(restoreErrorMessage(sessionError));
            setSession(null);
            finishRecovery();
          }
        } finally {
          initialized = true;
          if (active) setLoading(false);
        }
      })();

      return () => {
        active = false;
        mounted.current = false;
        pendingPasswordUpdate.current = null;
        authRevision.current += 1;
        listener.subscription.unsubscribe();
      };
    } catch (configError) {
      setError(authErrorMessage(configError, 'Supabase authentication is not configured.'));
      setSession(null);
      setLoading(false);
    }

    return () => {
      active = false;
      mounted.current = false;
      pendingPasswordUpdate.current = null;
      authRevision.current += 1;
    };
  }, [finishRecovery]);

  const requireClient = useCallback(() => {
    if (!client) {
      throw new Error('Supabase authentication is not configured.');
    }

    return client;
  }, [client]);

  const isCurrentAction = useCallback((revision: number) => (
    mounted.current && authRevision.current === revision
  ), []);

  // An SDK action normally emits its event before its promise returns. That
  // event owns the session; only its matching terminal recovery transition may
  // complete. Any further event or action invalidates even that transition.
  const canFinishAction = useCallback((revision: number, event: AuthChangeEvent, userId: string | null) => (
    isCurrentAction(revision) || (mounted.current && authRevision.current === revision + 1
      && lastEvent.current?.revision === revision + 1
      && lastEvent.current.event === event && lastEvent.current.userId === userId)
  ), [isCurrentAction]);

  const signUp = useCallback(async (email: string, password: string): Promise<SignUpResult> => {
    const revision = ++authRevision.current;
    setError(null);
    const { data, error: signUpError } = await requireClient().auth.signUp({
      // The form asks for the age first, so a new email account carries the answer from the start.
      email, password, options: { data: ageConfirmation() },
    });

    if (signUpError) {
      const message = authErrorMessage(signUpError, 'Unable to create your account.');
      if (isCurrentAction(revision)) setError(message);
      throw new Error(message);
    }

    const result: SignUpResult = data.session ? 'signed-in' : 'confirm-email';
    if (!canFinishAction(revision, 'SIGNED_IN', data.session?.user.id ?? null)) return result;
    if (isCurrentAction(revision)) acceptSession(data.session);
    finishRecovery();
    return result;
  }, [acceptSession, canFinishAction, finishRecovery, isCurrentAction, requireClient]);

  const signIn = useCallback(async (email: string, password: string) => {
    const revision = ++authRevision.current;
    setError(null);
    const { data, error: signInError } = await requireClient().auth.signInWithPassword({ email, password });

    if (signInError) {
      const message = authErrorMessage(signInError, 'Unable to sign in.');
      if (isCurrentAction(revision)) setError(message);
      throw new Error(message);
    }

    if (!canFinishAction(revision, 'SIGNED_IN', data.session?.user.id ?? null)) return;
    if (isCurrentAction(revision)) acceptSession(data.session);
    finishRecovery();
  }, [acceptSession, canFinishAction, finishRecovery, isCurrentAction, requireClient]);

  const signInWithGoogle = useCallback(async () => {
    const revision = ++authRevision.current;
    setError(null);
    const { error: oauthError } = await requireClient().auth.signInWithOAuth({
      provider: 'google',
      options: {
        redirectTo: redirectUrl(),
      },
    });

    if (oauthError) {
      const message = authErrorMessage(oauthError, 'Unable to start Google sign-in.');
      if (isCurrentAction(revision)) setError(message);
      throw new Error(message);
    }
  }, [isCurrentAction, requireClient]);

  // The SDK's USER_UPDATED event brings the changed user into the session.
  const confirmAge = useCallback(async () => {
    const { error: updateError } = await requireClient().auth.updateUser({ data: ageConfirmation() });
    if (updateError) throw new Error('We could not save your answer. Please check your connection and try again.');
  }, [requireClient]);

  const signOut = useCallback(async () => {
    const revision = ++authRevision.current;
    setError(null);
    const { error: signOutError } = await requireClient().auth.signOut();

    if (signOutError) {
      const message = authErrorMessage(signOutError, 'Unable to sign out.');
      if (isCurrentAction(revision)) setError(message);
      throw new Error(message);
    }

    if (!canFinishAction(revision, 'SIGNED_OUT', null)) return;
    if (isCurrentAction(revision)) acceptSession(null);
    finishRecovery();
  }, [acceptSession, canFinishAction, finishRecovery, isCurrentAction, requireClient]);

  const resetPassword = useCallback(async (email: string) => {
    const revision = ++authRevision.current;
    setError(null);
    const { error: resetError } = await requireClient().auth.resetPasswordForEmail(email, {
      redirectTo: recoveryRedirectUrl(),
    });

    if (resetError) {
      const message = authErrorMessage(resetError, 'Unable to send password recovery email.');
      if (isCurrentAction(revision)) setError(message);
      throw new Error(message);
    }
  }, [isCurrentAction, requireClient]);

  const updatePassword = useCallback(async (password: string) => {
    const revision = ++authRevision.current;
    const update = { revision, userId: session?.user.id ?? null, sawUserUpdated: false };
    pendingPasswordUpdate.current = update;
    setError(null);
    try {
      const { data, error: updateError } = await requireClient().auth.updateUser({ password });

      if (updateError) {
        const message = authErrorMessage(updateError, 'Unable to update your password.');
        if (isCurrentAction(revision)) setError(message);
        throw new Error(message);
      }

      const canFinishRecovery = mounted.current && pendingPasswordUpdate.current === update
        && update.revision === authRevision.current && update.sawUserUpdated
        && update.userId !== null && data.user?.id === update.userId;
      if (!canFinishAction(revision, 'USER_UPDATED', data.user?.id ?? null) && !canFinishRecovery) return;
      // Recovery completion may survive refresh; session writes still require
      // the original revision so the latest event-owned session is preserved.
      if (isCurrentAction(revision) && data.user && session) {
        acceptSession({
          ...session,
          user: data.user,
        });
      }
      finishRecovery();
    } finally {
      if (pendingPasswordUpdate.current === update) pendingPasswordUpdate.current = null;
    }
  }, [acceptSession, canFinishAction, finishRecovery, isCurrentAction, requireClient, session]);

  const value = useMemo<AuthContextValue>(() => ({
    session,
    user: session?.user ?? null,
    ...identity,
    loading,
    isPasswordRecovery,
    error,
    signUp,
    signIn,
    signInWithGoogle,
    confirmAge,
    signOut,
    resetPassword,
    updatePassword,
    clearError: () => setError(null),
  }), [
    identity,
    error,
    isPasswordRecovery,
    loading,
    session,
    signIn,
    signInWithGoogle,
    confirmAge,
    signOut,
    signUp,
    resetPassword,
    updatePassword,
  ]);

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}
