import { createContext } from 'react';
import type { Session, User } from '@supabase/supabase-js';
import type { BackendIdentity } from '../services/api';
import type { IdentityStatus } from '../services/identity';

export type SignUpResult = 'signed-in' | 'confirm-email';

export type AuthContextValue = {
  session: Session | null;
  user: User | null;
  backendIdentity: BackendIdentity | null;
  loading: boolean;
  identityLoading: boolean;
  identityVerified: boolean;
  identityError: string | null;
  identityStatus: IdentityStatus;
  /** Verification is slow or being retried; the API host is probably waking up. */
  identityWaking?: boolean;
  retryBackendIdentity: () => void;
  isPasswordRecovery: boolean;
  error: string | null;
  /** Resolves to 'confirm-email' when the account must be confirmed from an email before signing in. */
  signUp: (email: string, password: string) => Promise<SignUpResult>;
  signIn: (email: string, password: string) => Promise<void>;
  signInWithGoogle: () => Promise<void>;
  /** Saves with the account that its user is at least 18. */
  confirmAge: () => Promise<void>;
  signOut: () => Promise<void>;
  resetPassword: (email: string) => Promise<void>;
  updatePassword: (password: string) => Promise<void>;
  verifyBackendIdentity: () => Promise<BackendIdentity>;
  clearError: () => void;
};

export const AuthContext = createContext<AuthContextValue | null>(null);
