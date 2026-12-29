import { FormEvent, useState } from 'react';
import { useAuth } from '../../auth/useAuth';
import { useViewStack } from '../../hooks/useViewStack';
import { LEGAL_DOCUMENTS } from '../../legal/documents';
import type { LegalDocument } from '../../legal/types';
import { inPlace } from '../../utils/inPlace';
import BackButton from '../ui/BackButton';
import LegalReader from '../ui/LegalReader';
import PrivacyFacts from '../ui/PrivacyFacts';
import { APP_VERSION } from '../../utils/feedback';
import { MIN_PASSWORD_LENGTH, passwordFeedback, passwordMismatch } from '../../utils/password';

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

const AGE_ERROR = 'Please confirm that you are at least 18 years old.';

type AuthMode = 'signin' | 'signup' | 'forgot';

function readableError(error: unknown, fallback: string): string {
  if (error instanceof Error && error.message.trim()) {
    return error.message;
  }

  return fallback;
}

export default function AuthPanel() {
  const { error, loading, resetPassword, signIn, signInWithGoogle, signUp } = useAuth();
  const [mode, setMode] = useState<AuthMode>('signin');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [isAdult, setIsAdult] = useState(false);
  const [formError, setFormError] = useState('');
  const [notice, setNotice] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const policies = useViewStack<LegalDocument>();
  const policy = policies.views.at(-1);

  const isSignup = mode === 'signup';
  const isForgot = mode === 'forgot';
  const feedback = passwordFeedback(password);
  const mismatch = isSignup ? passwordMismatch(password, confirmPassword) : '';

  const validate = () => {
    if (!EMAIL_PATTERN.test(email.trim())) {
      return 'Enter a valid email address.';
    }

    if (isForgot) {
      return '';
    }

    if (isSignup && !feedback.isValid) {
      return feedback.message;
    }

    if (!isSignup && password.length < MIN_PASSWORD_LENGTH) {
      return `Password must be at least ${MIN_PASSWORD_LENGTH} characters.`;
    }

    if (mismatch) {
      return mismatch;
    }

    if (isSignup && !isAdult) {
      return AGE_ERROR;
    }

    return '';
  };

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const validationError = validate();

    if (validationError) {
      setFormError(validationError);
      return;
    }

    setSubmitting(true);
    setFormError('');
    setNotice('');

    try {
      if (isForgot) {
        await resetPassword(email.trim());
        setNotice('If that email can sign in, a password reset link will be sent.');
      } else if (isSignup) {
        if (await signUp(email.trim(), password) === 'confirm-email') {
          // Supabase answers the same for a known address, so this must not claim an account was created.
          setNotice('Check your email for a link to confirm your account, then sign in. Nothing after a few minutes? Use Continue with Google.');
        }
      } else {
        await signIn(email.trim(), password);
      }
    } catch (submitError) {
      setFormError(readableError(
        submitError,
        isForgot ? 'Unable to start password recovery.' : isSignup ? 'Unable to create your account.' : 'Unable to sign in.',
      ));
    } finally {
      setSubmitting(false);
    }
  };

  const handleGoogleSignIn = async () => {
    if (isSignup && !isAdult) {
      setFormError(AGE_ERROR);
      return;
    }

    setSubmitting(true);
    setFormError('');

    try {
      await signInWithGoogle();
    } catch (oauthError) {
      setFormError(readableError(oauthError, 'Unable to start Google sign-in.'));
      setSubmitting(false);
    }
  };

  const message = formError || error;
  const disabled = loading || submitting;

  return (
    <>
    {policy && (
      <div className="min-h-screen bg-[#0B0D10] px-4 py-6 font-mono text-[#ECEAE4] md:py-10">
        <main className="mx-auto max-w-5xl">
          <div className="sticky top-0 z-10 mb-2 bg-[#0B0D10]"><BackButton label="Back" onClick={policies.back} /></div>
          <LegalReader page={policy} onOpen={policies.open} />
        </main>
      </div>
    )}
    {/* Hidden, not removed: what was typed is still there after reading. */}
    <div hidden={Boolean(policy)}>
    <div className="min-h-screen bg-black text-white font-mono flex flex-col items-center justify-center p-4 selection:bg-white selection:text-black">
      <section
        aria-labelledby="auth-heading"
        className="w-full max-w-sm border border-zinc-800 bg-[#0a0a0a] p-8 relative overflow-hidden shadow-[0_0_40px_rgba(255,255,255,0.04)]"
      >
        <div className="absolute top-0 left-0 w-full h-[2px] bg-white/10 animate-[scan_4s_linear_infinite]" />

        <h1 id="auth-heading" className="text-2xl tracking-[0.2em] uppercase mb-1 font-bold">Trakoria</h1>
        <p className="text-[10px] text-zinc-400 mb-6 tracking-widest uppercase">
          {isForgot ? 'Recover access to your account' : 'Sign in to your account'}
        </p>

        <div className="grid grid-cols-2 border border-zinc-800 mb-5" role="tablist" aria-label="Authentication mode">
          <button
            type="button"
            role="tab"
            aria-selected={!isSignup}
            className={`py-2 text-xs uppercase tracking-widest ${!isSignup ? 'bg-white text-black' : 'text-zinc-400 hover:text-white'}`}
            onClick={() => setMode('signin')}
          >
            Sign In
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={isSignup}
            className={`py-2 text-xs uppercase tracking-widest ${isSignup ? 'bg-white text-black' : 'text-zinc-400 hover:text-white'}`}
            onClick={() => setMode('signup')}
          >
            Sign Up
          </button>
        </div>

        <form onSubmit={handleSubmit} className="flex flex-col gap-4" noValidate>
          <label className="flex flex-col gap-2 text-[10px] uppercase tracking-widest text-zinc-400">
            Email
            <input
              type="email"
              value={email}
              onChange={(event) => setEmail(event.target.value)}
              className="bg-black border border-zinc-700 text-white text-sm normal-case tracking-normal p-3 focus:outline-none focus:border-white transition-colors"
              autoComplete="email"
              disabled={disabled}
              required
            />
          </label>

          {!isForgot && (
            <>
              <label className="flex flex-col gap-2 text-[10px] uppercase tracking-widest text-zinc-400">
                Password
                <span className="flex">
                  <input
                    type={showPassword ? 'text' : 'password'}
                    value={password}
                    onChange={(event) => setPassword(event.target.value)}
                    className="bg-black border border-zinc-700 text-white text-sm tracking-normal p-3 focus:outline-none focus:border-white transition-colors flex-1 min-w-0"
                    autoComplete={isSignup ? 'new-password' : 'current-password'}
                    disabled={disabled}
                    minLength={MIN_PASSWORD_LENGTH}
                    aria-describedby="password-feedback"
                    required
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword((current) => !current)}
                    className="border border-l-0 border-zinc-700 px-3 text-[10px] uppercase tracking-widest text-zinc-300"
                    disabled={disabled}
                  >
                    {showPassword ? 'Hide' : 'Show'}
                  </button>
                </span>
              </label>

              <div id="password-feedback" aria-live="polite" className="text-[10px] uppercase tracking-widest text-zinc-400 leading-5">
                <div>Password Strength: {feedback.label}</div>
                <div>{feedback.message}</div>
              </div>

              {isSignup && (
                <label className="flex flex-col gap-2 text-[10px] uppercase tracking-widest text-zinc-400">
                  Confirm Password
                  <input
                    type={showPassword ? 'text' : 'password'}
                    value={confirmPassword}
                    onChange={(event) => setConfirmPassword(event.target.value)}
                    className="bg-black border border-zinc-700 text-white text-sm tracking-normal p-3 focus:outline-none focus:border-white transition-colors"
                    autoComplete="new-password"
                    disabled={disabled}
                    required
                  />
                  {mismatch && <span className="text-red-500">{mismatch}</span>}
                </label>
              )}
            </>
          )}

          {isSignup && (
            <label className="flex min-h-11 items-center gap-3 text-xs leading-5 text-zinc-200">
              <input type="checkbox" checked={isAdult} disabled={disabled} onChange={(event) => { setIsAdult(event.target.checked); setFormError(''); }} className="h-5 w-5 shrink-0" />
              I confirm that I am at least 18 years old.
            </label>
          )}

          {message && (
            <div role="alert" className="text-red-500 text-[10px] uppercase text-center leading-5">
              {message}
            </div>
          )}
          {notice && (
            <div role="status" className="text-emerald-400 text-[10px] uppercase text-center leading-5">
              {notice}
            </div>
          )}

          <button
            type="submit"
            disabled={disabled}
            className="bg-white text-black font-bold uppercase text-xs tracking-widest py-3 mt-1 hover:bg-zinc-300 transition-colors disabled:opacity-50"
          >
            {submitting ? 'Working...' : isForgot ? 'Send Recovery Link' : isSignup ? 'Create Account' : 'Sign In'}
          </button>
        </form>

        <button
          type="button"
          onClick={() => {
            setMode(isForgot ? 'signin' : 'forgot');
            setFormError('');
            setNotice('');
          }}
          className="mt-2 min-h-11 text-[10px] uppercase tracking-widest text-zinc-400 hover:text-white"
        >
          {isForgot ? 'Return To Sign In' : 'Forgot Password?'}
        </button>

        {!isForgot && <div className="my-5 h-px bg-zinc-800" />}

        {!isForgot && (
          <button
            type="button"
            disabled={disabled}
            onClick={handleGoogleSignIn}
            className="w-full border border-zinc-700 text-white font-bold uppercase text-xs tracking-widest py-3 hover:border-white transition-colors disabled:opacity-50"
          >
            Continue With Google
          </button>
        )}
        {!isForgot && !isSignup && (
          <p className="mt-3 text-xs leading-5 text-zinc-400">New here? Continuing with Google creates an account. Trakoria is for people aged 18 or over.</p>
        )}

        <nav aria-label="Policies" className="mt-5 border-t border-zinc-800 pt-3 text-xs leading-5 text-zinc-400">
          <p>Before you create an account, please read how Trakoria handles your data:</p>
          <div className="flex flex-wrap gap-x-4">
            {LEGAL_DOCUMENTS.map((page) => (
              <a key={page.path} href={page.path} onClick={inPlace(() => policies.open(page))} className="inline-flex min-h-11 items-center text-zinc-200 underline">{page.title}</a>
            ))}
          </div>
        </nav>

        <details className="border-t border-zinc-800 pt-2 text-xs leading-5 text-zinc-400">
          <summary className="py-2">How your data is stored</summary>
          <div className="mt-3"><PrivacyFacts /></div>
        </details>
        <p className="mt-3 text-center text-xs text-zinc-400">Trakoria {APP_VERSION}</p>
      </section>
    </div>
    </div>
    </>
  );
}
