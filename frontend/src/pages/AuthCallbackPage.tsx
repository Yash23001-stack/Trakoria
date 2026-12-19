import { useEffect, useMemo, useRef, useState } from 'react';
import { useAuth } from '../auth/useAuth';

function callbackErrorFromLocation(location: Location): string {
  const searchParams = new URLSearchParams(location.search);
  const hashParams = new URLSearchParams(location.hash.replace(/^#/, ''));

  return (
    searchParams.get('error_description') ||
    searchParams.get('error') ||
    hashParams.get('error_description') ||
    hashParams.get('error') || searchParams.get('error_code') || hashParams.get('error_code') ||
    ''
  );
}

type AuthCallbackPageProps = {
  redirectTo: (url: string) => void;
};

export default function AuthCallbackPage({ redirectTo }: AuthCallbackPageProps) {
  const { error, isPasswordRecovery, loading, session } = useAuth();
  const completed = useRef(false);
  const [sessionError, setSessionError] = useState('');
  const [terminalError, setTerminalError] = useState('');
  const callbackError = useMemo(() => callbackErrorFromLocation(window.location), []);
  const usableSession = Boolean(session?.access_token?.trim());
  const unconsumedCode = !loading && new URLSearchParams(window.location.search).has('code');
  const message = terminalError || callbackError || error || sessionError || (!loading && (!usableSession || unconsumedCode)
    ? 'Sign-in could not be completed. The link may be missing, expired, rejected, or already used. Please sign in again.' : '');

  useEffect(() => {
    if (!loading && message && !terminalError) {
      setTerminalError(message);
      return;
    }
    if (!completed.current && !loading && usableSession && !message) {
      if (session?.expires_at && session.expires_at * 1000 <= Date.now()) {
        setSessionError('Sign-in session has expired. Please sign in again.');
        return;
      }
      completed.current = true;
      redirectTo(isPasswordRecovery ? '/auth/recovery' : '/');
    }
  }, [isPasswordRecovery, loading, message, redirectTo, session, terminalError, usableSession]);

  return (
    <div className="min-h-screen bg-black text-white font-mono flex flex-col items-center justify-center p-4">
      <section aria-labelledby="callback-heading" className="w-full max-w-sm border border-zinc-800 bg-[#0a0a0a] p-8">
        <h1 id="callback-heading" className="text-xl tracking-[0.2em] uppercase font-bold mb-3">
          Auth Callback
        </h1>
        {message ? (
          <>
            <p role="alert" className="text-red-500 text-xs uppercase leading-5 mb-5">
              {message}
            </p>
            <a href="/" onClick={event => { event.preventDefault(); redirectTo('/'); }} className="inline-block bg-white text-black font-bold uppercase text-xs tracking-widest py-3 px-4">
              Return To Sign In
            </a>
          </>
        ) : (
          <p className="text-zinc-400 text-xs uppercase tracking-widest">
            {loading ? 'Restoring session...' : 'Session restored. Redirecting...'}
          </p>
        )}
      </section>
    </div>
  );
}
