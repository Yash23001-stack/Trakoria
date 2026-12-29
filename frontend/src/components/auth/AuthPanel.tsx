import { FormEvent, useRef, useState } from 'react';
import { useAuth } from '../../auth/useAuth';
import { useViewStack } from '../../hooks/useViewStack';
import { LEGAL_DOCUMENTS } from '../../legal/documents';
import type { LegalDocument } from '../../legal/types';
import { inPlace } from '../../utils/inPlace';
import AgeCheckbox from './AgeCheckbox';
import BackButton from '../ui/BackButton';
import LegalReader from '../ui/LegalReader';
import ReleaseNotes from '../ui/ReleaseNotes';
import { SIGN_UP_PATH } from '../../routes';
import { ABOUT_TEXT, ABOUT_TITLE } from '../../seo/pages';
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
  const { clearError, error, loading, resetPassword, signIn, signInWithGoogle, signUp } = useAuth();
  const [mode, setMode] = useState<AuthMode>(() => (window.location.pathname.startsWith(SIGN_UP_PATH) ? 'signup' : 'signin'));
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [isAdult, setIsAdult] = useState(false);
  const [formError, setFormError] = useState('');
  const [notice, setNotice] = useState('');
  const [submitting, setSubmitting] = useState(false);
  // Pages opened on top of the form: a policy or the release notes.
  const pages = useViewStack<LegalDocument | 'whats-new'>();
  const page = pages.views.at(-1);

  const emailField = useRef<HTMLInputElement>(null);
  const isSignup = mode === 'signup';
  const isForgot = mode === 'forgot';
  const feedback = passwordFeedback(password);
  const mismatch = isSignup ? passwordMismatch(password, confirmPassword) : '';

  // A message belongs to the form it came from, so it must not follow the user to another one.
  // While a request runs the forms cannot be switched, so its answer cannot land on another one either.
  const switchTo = (next: AuthMode) => {
    setMode(next);
    setFormError('');
    setNotice('');
    clearError();
    // The link that was used disappears, so the keyboard continues at the first field.
    if (next === 'forgot' || isForgot) emailField.current?.focus();
  };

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

  // On Sign In nobody can tell yet whether Google will create an account: AgeGate asks a new user afterwards.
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
    {page && (
      <div className="min-h-screen bg-page px-4 py-6 font-mono text-ink md:py-10">
        <main className={`mx-auto ${page === 'whats-new' ? 'max-w-3xl' : 'max-w-5xl'}`}>
          <div className="sticky top-0 z-10 mb-2 bg-page"><BackButton label={pages.views.length > 1 ? 'Back' : isSignup ? 'Back to sign up' : 'Back to sign in'} onClick={pages.back} /></div>
          {page === 'whats-new' ? <ReleaseNotes /> : <LegalReader page={page} onOpen={pages.open} />}
        </main>
      </div>
    )}
    {/* Hidden, not removed: what was typed is still there after reading. */}
    <div hidden={Boolean(page)}>
    <div className="min-h-screen bg-void text-bright font-mono flex flex-col items-center justify-center p-4 selection:bg-bright selection:text-on-bright">
      <section
        aria-labelledby="auth-heading"
        className="w-full max-w-[26.5rem] border border-zinc-800 bg-card p-5 sm:p-8 relative overflow-hidden shadow-[0_0_40px_rgba(255,255,255,0.04)]"
      >
        <div className="absolute top-0 left-0 w-full h-[2px] bg-bright/10 animate-[scan_4s_linear_infinite]" />

        <h1 id="auth-heading" className="text-2xl tracking-[0.2em] uppercase mb-1 font-bold">Trakoria</h1>
        <p className="text-[11px] text-zinc-400 mb-6 tracking-widest uppercase">Track money. Own your data.</p>

        {isForgot ? (
          <p className="mb-5 text-sm leading-6 text-zinc-300">Enter your email to get a link for a new password.</p>
        ) : (
          <div className="grid grid-cols-2 border border-zinc-800 mb-5" role="tablist" aria-label="Authentication mode">
            {([['signin', 'Sign In'], ['signup', 'Sign Up']] as const).map(([value, label]) => (
              <button
                key={value}
                type="button"
                role="tab"
                disabled={submitting}
                aria-selected={mode === value}
                className={`min-h-11 text-xs uppercase tracking-widest ${mode === value ? 'bg-bright text-on-bright' : 'text-zinc-400 hover:text-bright'}`}
                onClick={() => switchTo(value)}
              >
                {label}
              </button>
            ))}
          </div>
        )}

        <form onSubmit={handleSubmit} className="flex flex-col gap-4" noValidate>
          <label className="flex flex-col gap-2 text-[11px] uppercase tracking-widest text-zinc-400">
            Email
            <input
              ref={emailField}
              type="email"
              value={email}
              onChange={(event) => setEmail(event.target.value)}
              className="bg-field border border-zinc-700 text-bright text-sm normal-case tracking-normal p-3 focus:outline-none focus:border-bright transition-colors"
              autoComplete="email"
              disabled={disabled}
              required
            />
          </label>

          {!isForgot && (
            <>
              <label className="flex flex-col gap-2 text-[11px] uppercase tracking-widest text-zinc-400">
                Password
                <span className="flex">
                  <input
                    type={showPassword ? 'text' : 'password'}
                    value={password}
                    onChange={(event) => setPassword(event.target.value)}
                    className="bg-field border border-zinc-700 text-bright text-sm tracking-normal p-3 focus:outline-none focus:border-bright transition-colors flex-1 min-w-0"
                    autoComplete={isSignup ? 'new-password' : 'current-password'}
                    disabled={disabled}
                    minLength={MIN_PASSWORD_LENGTH}
                    aria-describedby={isSignup ? 'password-feedback' : undefined}
                    required
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword((current) => !current)}
                    className="border border-l-0 border-zinc-700 px-3 text-[11px] uppercase tracking-widest text-zinc-300"
                    disabled={disabled}
                  >
                    {showPassword ? 'Hide' : 'Show'}
                  </button>
                </span>
              </label>

              {isSignup && (
                <div id="password-feedback" aria-live="polite" className="-mt-2 text-xs leading-5 text-zinc-400">
                  {password && <div>Password strength: {feedback.label}</div>}
                  <div>{feedback.message}</div>
                </div>
              )}

              {isSignup && (
                <label className="flex flex-col gap-2 text-[11px] uppercase tracking-widest text-zinc-400">
                  Confirm Password
                  <input
                    type={showPassword ? 'text' : 'password'}
                    value={confirmPassword}
                    onChange={(event) => setConfirmPassword(event.target.value)}
                    className="bg-field border border-zinc-700 text-bright text-sm tracking-normal p-3 focus:outline-none focus:border-bright transition-colors"
                    autoComplete="new-password"
                    disabled={disabled}
                    required
                  />
                  {mismatch && <span className="text-red-500">{mismatch}</span>}
                </label>
              )}
            </>
          )}

          {mode === 'signin' && (
            <button type="button" disabled={submitting} onClick={() => switchTo('forgot')} className="-my-3 min-h-11 self-end text-xs text-zinc-300 underline hover:text-bright">
              Forgot password?
            </button>
          )}

          {isSignup && <AgeCheckbox checked={isAdult} disabled={disabled} onChange={(checked) => { setIsAdult(checked); setFormError(''); }} />}

          {message && (
            <div role="alert" className="text-red-500 text-xs leading-5">
              {message}
            </div>
          )}
          {notice && (
            <div role="status" className="text-emerald-400 text-xs leading-5">
              {notice}
            </div>
          )}

          <button
            type="submit"
            disabled={disabled}
            className="bg-bright text-on-bright font-bold uppercase text-xs tracking-widest min-h-12 mt-1 hover:bg-zinc-300 transition-colors disabled:opacity-50"
          >
            {submitting ? 'Working...' : isForgot ? 'Send Recovery Link' : isSignup ? 'Create Account' : 'Sign In'}
          </button>
        </form>

        {isForgot ? (
          <button type="button" disabled={submitting} onClick={() => switchTo('signin')} className="mt-3 min-h-11 text-xs text-zinc-300 underline hover:text-bright">
            Return to sign in
          </button>
        ) : (
          <>
            <div className="my-4 flex items-center gap-3 text-xs text-zinc-400" aria-hidden="true">
              <span className="h-px flex-1 bg-zinc-800" />or<span className="h-px flex-1 bg-zinc-800" />
            </div>
            <button
              type="button"
              disabled={disabled}
              onClick={handleGoogleSignIn}
              className="min-h-11 w-full border border-zinc-700 text-bright font-bold uppercase text-xs tracking-widest hover:border-bright transition-colors disabled:opacity-50"
            >
              Continue With Google
            </button>
          </>
        )}
        {mode === 'signin' && (
          <p className="mt-3 text-xs leading-5 text-zinc-400">New here? Continuing with Google creates an account, for people aged 18 or over. Please read the policies below first.</p>
        )}
      </section>

      <footer className="mt-3 w-full max-w-[26.5rem] text-center text-xs text-zinc-400">
        {!isForgot && (
          <p>Want to explore first? <a href="/preview" className="inline-flex min-h-11 items-center text-accent underline">Explore Trakoria <span aria-hidden="true">&nbsp;&rarr;</span></a></p>
        )}
        <nav aria-label="Policies" className="border-t border-zinc-800 pt-1">
          {isSignup && <p className="pt-2 leading-5">Before you create an account, please read how Trakoria handles your data:</p>}
          <div className="grid grid-cols-2 gap-x-3 sm:flex sm:justify-between sm:text-[11px]">
            {LEGAL_DOCUMENTS.map((policy) => (
              <a key={policy.path} href={policy.path} onClick={inPlace(() => pages.open(policy))} className="inline-flex min-h-11 items-center justify-center text-zinc-300 underline">{policy.title}</a>
            ))}
          </div>
        </nav>
        <p>
          Trakoria {APP_VERSION} · <a href="/whats-new" onClick={inPlace(() => pages.open('whats-new'))} className="inline-flex min-h-11 items-center text-zinc-300 underline">What's new</a>
        </p>
      </footer>

      {mode === 'signin' && (
        <section aria-labelledby="about-heading" className="w-full max-w-[26.5rem] text-center text-xs leading-5 text-zinc-400">
          <h2 id="about-heading" className="font-bold text-zinc-300">{ABOUT_TITLE}</h2>
          <p>{ABOUT_TEXT}</p>
        </section>
      )}
    </div>
    </div>
    </>
  );
}
