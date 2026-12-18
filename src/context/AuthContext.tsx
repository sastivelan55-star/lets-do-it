/* oxlint-disable react/only-export-components */
import React, { createContext, useContext, useEffect, useState, useCallback } from 'react';
import type { User, Session } from '@supabase/supabase-js';
import {
  getSupabase,
  ensureActiveSupabaseSession,
  isSupabaseSessionExpired,
} from '../services/supabaseClient';
import { isSupabaseConfigured } from '../config/env';
import { clearAllData } from '../db/storage';

interface AuthContextValue {
  user: User | null;
  session: Session | null;
  isLoading: boolean;
  authError: string | null;
  isConfigured: boolean;
  isGuest: boolean;
  isAuthenticated: boolean;
  isPasswordRecovery: boolean;
  signIn: (email: string, password: string) => Promise<{ success: boolean; error?: string }>;
  signUp: (email: string, password: string) => Promise<{ success: boolean; error?: string; message?: string }>;
  signInWithGoogle: () => Promise<{ success: boolean; error?: string }>;
  signOut: () => Promise<void>;
  resetPassword: (email: string) => Promise<{ success: boolean; error?: string; message?: string }>;
  updatePassword: (newPassword: string) => Promise<{ success: boolean; error?: string; message?: string }>;
  requireAuthenticatedWrite: (actionLabel?: string) => Promise<{ allowed: boolean; userId?: string; error?: string }>;
  clearError: () => void;
  continueAsGuest: () => void;
  dismissPasswordRecovery: () => void;
}

export function canPerformProtectedWrite(state: {
  user: Pick<User, 'id'> | null | undefined;
  session: Pick<Session, 'access_token' | 'expires_at'> | null | undefined;
  isGuest?: boolean;
}): boolean {
  if (!state.user?.id || !state.session?.access_token || state.isGuest) {
    return false;
  }
  return !isSupabaseSessionExpired(state.session, 0);
}

import { extractErrorInfo, logSafeError } from '../utils/errorUtils';

export function formatAuthErrorMessage(
  err: unknown,
  context: 'signup' | 'signin' | 'reset' | 'google' = 'signin'
): string {
  if (!err) return 'An unexpected authentication error occurred.';
  const info = extractErrorInfo(err, 'Authentication');
  const rawMessage = info.message;
  if (!rawMessage || rawMessage === '[object Object]') {
    return 'An unexpected authentication error occurred. Please try again.';
  }
  const lower = rawMessage.toLowerCase();

  // Supabase provider email rate limit
  if (
    lower.includes('rate limit') ||
    lower.includes('over_email_send_rate_limit') ||
    lower.includes('email rate limit exceeded') ||
    lower.includes('too many requests')
  ) {
    if (context === 'signup' || context === 'reset') {
      return 'Supabase email rate limit exceeded: The built-in email sender hourly quota has been reached on this Supabase project. If you already created an account, you can Sign In directly without needing a new email. Otherwise, please wait for the hourly cooldown or configure a custom SMTP provider in the Supabase Dashboard.';
    }
    return 'Rate limit exceeded: Too many requests were sent to the authentication provider. Please wait a few moments before trying again.';
  }

  if (lower.includes('email not confirmed')) {
    return 'Your email has not been verified yet. Please check your inbox for the confirmation email before signing in.';
  }

  if (lower.includes('invalid login credentials')) {
    return 'Invalid email or password. Please verify your credentials and try again.';
  }

  if (lower.includes('user already registered') || lower.includes('already exists')) {
    return 'An account with this email already exists. Please sign in or reset your password.';
  }

  if (
    lower.includes('provider is not enabled') ||
    lower.includes('unsupported provider') ||
    lower.includes('provider disabled')
  ) {
    return 'Google sign-in is not enabled in this Supabase project. Please enable Google provider under Supabase Dashboard -> Authentication -> Providers -> Google.';
  }

  return rawMessage;
}

const LIFEOS_AUTH_USER_KEY = 'lifeos_auth_user';
const LIFEOS_AUTH_SESSION_KEY = 'lifeos_auth_session';
const LIFEOS_GUEST_MODE_KEY = 'lifeos_guest_mode';

function getCachedRefreshSession(): Session | null {
  if (typeof window === 'undefined') return null;
  try {
    const rawSession = localStorage.getItem(LIFEOS_AUTH_SESSION_KEY);
    if (rawSession) {
      const parsed = JSON.parse(rawSession) as Session;
      if (parsed?.access_token && parsed?.refresh_token) return parsed;
    }

    const rawToken = localStorage.getItem('lifeos_supabase_auth_token');
    if (rawToken) {
      const parsed = JSON.parse(rawToken) as Session;
      if (parsed?.access_token && parsed?.refresh_token) return parsed;
    }

    for (let i = 0; i < localStorage.length; i++) {
      const key = localStorage.key(i);
      if (key && key.startsWith('sb-') && key.endsWith('-auth-token')) {
        const val = localStorage.getItem(key);
        if (val) {
          const parsed = JSON.parse(val) as Session;
          if (parsed?.access_token && parsed?.refresh_token) return parsed;
        }
      }
    }
  } catch {
    return null;
  }
  return null;
}

function getInitialSession(): Session | null {
  if (typeof window === 'undefined') return null;
  try {
    const rawSession = localStorage.getItem(LIFEOS_AUTH_SESSION_KEY);
    if (rawSession) {
      const parsed = JSON.parse(rawSession) as Session;
      if (parsed && parsed.access_token && !isSupabaseSessionExpired(parsed, 0)) {
        return parsed;
      }
    }

    const rawToken = localStorage.getItem('lifeos_supabase_auth_token');
    if (rawToken) {
      const parsed = JSON.parse(rawToken) as Session;
      if (parsed?.access_token && !isSupabaseSessionExpired(parsed, 0)) {
        return parsed;
      }
    }

    for (let i = 0; i < localStorage.length; i++) {
      const key = localStorage.key(i);
      if (key && key.startsWith('sb-') && key.endsWith('-auth-token')) {
        const val = localStorage.getItem(key);
        if (val) {
          const parsed = JSON.parse(val) as Session;
          if (parsed?.access_token && !isSupabaseSessionExpired(parsed, 0)) {
            return parsed;
          }
        }
      }
    }
  } catch {
    return null;
  }
  return null;
}

function getInitialUser(): User | null {
  if (typeof window === 'undefined') return null;
  try {
    // Only hydrate cached signed-in user immediately if there is a non-expired session.
    // Expired or refresh-needed sessions are verified asynchronously via Supabase on boot.
    const activeSession = getInitialSession();
    if (!activeSession) {
      return null;
    }

    const rawUser = localStorage.getItem(LIFEOS_AUTH_USER_KEY);
    if (rawUser) {
      const parsed = JSON.parse(rawUser);
      if (parsed && parsed.id) return parsed;
    }

    // Inspect Supabase storage token
    const rawToken = localStorage.getItem('lifeos_supabase_auth_token');
    if (rawToken) {
      const parsed = JSON.parse(rawToken);
      if (parsed?.user?.id) return parsed.user;
    }

    // Legacy Supabase keys
    for (let i = 0; i < localStorage.length; i++) {
      const key = localStorage.key(i);
      if (key && key.startsWith('sb-') && key.endsWith('-auth-token')) {
        const val = localStorage.getItem(key);
        if (val) {
          const parsed = JSON.parse(val);
          if (parsed?.user?.id) return parsed.user;
        }
      }
    }
  } catch {
    return null;
  }
  return null;
}

function getInitialGuestMode(): boolean {
  if (typeof window === 'undefined') return false;
  try {
    return localStorage.getItem(LIFEOS_GUEST_MODE_KEY) === 'true';
  } catch {
    return false;
  }
}

function persistAuthState(u: User | null, s: Session | null) {
  if (typeof window === 'undefined') return;
  try {
    if (u) {
      localStorage.setItem(LIFEOS_AUTH_USER_KEY, JSON.stringify(u));
      localStorage.removeItem(LIFEOS_GUEST_MODE_KEY);
    } else {
      localStorage.removeItem(LIFEOS_AUTH_USER_KEY);
    }
    if (s) {
      localStorage.setItem(LIFEOS_AUTH_SESSION_KEY, JSON.stringify(s));
    } else {
      localStorage.removeItem(LIFEOS_AUTH_SESSION_KEY);
    }
  } catch {}
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<User | null>(getInitialUser);
  const [session, setSession] = useState<Session | null>(getInitialSession);
  const [isLoading, setIsLoading] = useState<boolean>(() => {
    // If a saved session or guest mode exists, unlock dashboard immediately without blocking
    const hasCachedUser = Boolean(getInitialUser());
    const hasCachedGuest = getInitialGuestMode();
    if (hasCachedUser || hasCachedGuest) {
      return false;
    }
    return isSupabaseConfigured;
  });
  const [authError, setAuthError] = useState<string | null>(() => {
    if (typeof window === 'undefined') return null;
    const hash = window.location.hash;
    const search = window.location.search;
    const params = new URLSearchParams(hash.startsWith('#') ? hash.substring(1) : search);
    const error = params.get('error');
    const errorCode = params.get('error_code');
    const errorDescription = params.get('error_description');

    if (error || errorDescription) {
      let msg = errorDescription
        ? decodeURIComponent(errorDescription.replace(/\+/g, ' '))
        : 'Authentication verification failed';
      const lower = msg.toLowerCase();
      if (errorCode === 'otp_expired' || lower.includes('expired')) {
        msg = 'The verification or reset link has expired. Please request a new link.';
      } else if (errorCode === 'access_denied') {
        msg = 'Access denied. The verification link is invalid or has already been used.';
      } else if (errorCode === 'over_email_send_rate_limit' || lower.includes('rate limit')) {
        msg = formatAuthErrorMessage(msg, 'signup');
      }
      return msg;
    }
    return null;
  });
  const [isGuest, setIsGuest] = useState<boolean>(getInitialGuestMode);
  const [isPasswordRecovery, setIsPasswordRecovery] = useState<boolean>(() => {
    if (typeof window === 'undefined') return false;
    const hash = window.location.hash;
    const search = window.location.search;
    const params = new URLSearchParams(hash.startsWith('#') ? hash.substring(1) : search);
    return params.get('type') === 'recovery';
  });

  const signOut = useCallback(async () => {
    persistAuthState(null, null);
    try {
      localStorage.removeItem(LIFEOS_GUEST_MODE_KEY);
      localStorage.removeItem('lifeos_supabase_auth_token');
      for (let i = localStorage.length - 1; i >= 0; i--) {
        const key = localStorage.key(i);
        if (key && (key.startsWith('sb-') || key.startsWith('lifeos_')) && key.endsWith('-auth-token')) {
          localStorage.removeItem(key);
        }
      }
    } catch {}
    try {
      await clearAllData();
    } catch {
      // Ignore IndexedDB cleanup errors during sign-out
    }
    const supabase = getSupabase();
    if (supabase) {
      try {
        await supabase.auth.signOut();
      } catch {
        // Ignore signout network errors
      }
    }
    setUser(null);
    setSession(null);
    setIsGuest(false);
    setIsPasswordRecovery(false);
    setAuthError(null);
  }, []);

  useEffect(() => {
    // Clean up error params in URL address bar on mount
    if (typeof window !== 'undefined' && (window.location.hash.includes('error=') || window.location.search.includes('error='))) {
      window.history.replaceState({}, document.title, window.location.pathname);
    }

    if (!isSupabaseConfigured) {
      return;
    }

    const supabase = getSupabase();
    if (!supabase) {
      return;
    }

    let isMounted = true;

    // 2. Restore active session with automatic refresh token fallback
    supabase.auth
      .getSession()
      .then(async ({ data: { session }, error }) => {
        if (!isMounted) return;
        if (error) {
          setAuthError(formatAuthErrorMessage(error.message));
        }
        let activeSession = session;
        if (activeSession && isSupabaseSessionExpired(activeSession, 5)) {
          try {
            const refreshed = await supabase.auth.refreshSession();
            if (!isMounted) return;
            activeSession = refreshed.error ? null : (refreshed.data?.session ?? null);
          } catch {
            activeSession = null;
          }
        }

        if (activeSession && !isSupabaseSessionExpired(activeSession, 0)) {
          setSession(activeSession);
          setUser(activeSession.user);
          setIsGuest(false);
          persistAuthState(activeSession.user, activeSession);
        } else {
          // If Supabase client memory had no valid session, check cached refresh token to restore safely
          const cachedSession = getCachedRefreshSession();
          if (cachedSession?.refresh_token) {
            try {
              const res = await supabase.auth.setSession({
                access_token: cachedSession.access_token,
                refresh_token: cachedSession.refresh_token,
              });
              if (!isMounted) return;
              if (res.data?.session && !isSupabaseSessionExpired(res.data.session, 0)) {
                setSession(res.data.session);
                setUser(res.data.session.user);
                setIsGuest(false);
                persistAuthState(res.data.session.user, res.data.session);
                return;
              }
            } catch {
              // Fall through to clearing unverified expired session state
            }
          }

          if (!getInitialGuestMode()) {
            setSession(null);
            setUser(null);
            setIsGuest(false);
            persistAuthState(null, null);
            if (session || cachedSession) {
              setAuthError('Your session has expired. Please sign in again.');
            }
          }
        }
      })
      .catch((err: unknown) => {
        if (!isMounted) return;
        logSafeError('Restore session', err);
        const message = formatAuthErrorMessage(err, 'signin');
        setAuthError(message);
      })
      .finally(() => {
        if (isMounted) {
          setIsLoading(false);
          // If session was established from an auth token in the hash, clean up the address bar
          if (typeof window !== 'undefined' && window.location.hash.includes('access_token=')) {
            window.history.replaceState({}, document.title, window.location.pathname);
          }
        }
      });

    // 3. Listen for auth changes (sign in, token refresh, sign out, password recovery)
    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((event, newSession) => {
      if (!isMounted) return;
      if (newSession && !isSupabaseSessionExpired(newSession, 0)) {
        setSession(newSession);
        setUser(newSession.user);
        setIsGuest(false);
        persistAuthState(newSession.user, newSession);
        setAuthError(null);
        setIsLoading(false);
      } else if (
        event === 'SIGNED_OUT' ||
        event === 'TOKEN_REFRESHED' ||
        (newSession && isSupabaseSessionExpired(newSession, 0))
      ) {
        setSession(null);
        setUser(null);
        setIsGuest(false);
        persistAuthState(null, null);
        setIsLoading(false);
      }
      if (event === 'PASSWORD_RECOVERY') {
        setIsPasswordRecovery(true);
      }
      if (event === 'SIGNED_IN') {
        if (typeof window !== 'undefined' && window.location.hash.includes('access_token=')) {
          window.history.replaceState({}, document.title, window.location.pathname);
        }
      }
      // Note: do not call setIsLoading(false) on INITIAL_SESSION null to prevent premature flash of login page
    });

    return () => {
      isMounted = false;
      subscription.unsubscribe();
    };
  }, [signOut]);

  const signIn = useCallback(
    async (email: string, password: string): Promise<{ success: boolean; error?: string }> => {
      setAuthError(null);
      const supabase = getSupabase();
      if (!supabase) {
        return { success: false, error: 'Supabase credentials are not configured in .env.local.' };
      }

      if (!email.trim() || !password) {
        const err = 'Email and password are required.';
        setAuthError(err);
        return { success: false, error: err };
      }

      setIsLoading(true);
      try {
        const { data, error } = await supabase.auth.signInWithPassword({
          email: email.trim(),
          password,
        });

        if (error) {
          const userFriendlyMessage = formatAuthErrorMessage(error.message, 'signin');
          setAuthError(userFriendlyMessage);
          return { success: false, error: userFriendlyMessage };
        }

        setUser(data.user);
        setSession(data.session);
        setIsGuest(false);
        persistAuthState(data.user, data.session);
        return { success: true };
      } catch (err: unknown) {
        logSafeError('Sign In', err);
        const message = formatAuthErrorMessage(err, 'signin');
        setAuthError(message);
        return { success: false, error: message };
      } finally {
        setIsLoading(false);
      }
    },
    []
  );

  const signUp = useCallback(
    async (email: string, password: string): Promise<{ success: boolean; error?: string; message?: string }> => {
      setAuthError(null);
      const supabase = getSupabase();
      if (!supabase) {
        return { success: false, error: 'Supabase credentials are not configured in .env.local.' };
      }

      const trimmedEmail = email.trim();
      if (!trimmedEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmedEmail)) {
        const err = 'Please enter a valid email address.';
        setAuthError(err);
        return { success: false, error: err };
      }

      if (password.length < 6) {
        const err = 'Password must be at least 6 characters.';
        setAuthError(err);
        return { success: false, error: err };
      }

      setIsLoading(true);
      try {
        const redirectUrl = typeof window !== 'undefined' ? window.location.origin : undefined;
        const { data, error } = await supabase.auth.signUp({
          email: trimmedEmail,
          password,
          options: redirectUrl ? { emailRedirectTo: redirectUrl } : undefined,
        });

        if (error) {
          const formatted = formatAuthErrorMessage(error.message, 'signup');
          setAuthError(formatted);
          return { success: false, error: formatted };
        }

        // Supabase returns an empty identities array if an account with this email already exists
        if (data.user && Array.isArray(data.user.identities) && data.user.identities.length === 0) {
          const err = 'An account with this email already exists. Please sign in or reset your password.';
          setAuthError(err);
          return { success: false, error: err };
        }

        if (data.session && data.user) {
          setUser(data.user);
          setSession(data.session);
          setIsGuest(false);
          persistAuthState(data.user, data.session);
          return { success: true };
        } else {
          // If Supabase created the user but returned session: null, immediately attempt auto-login
          const autoLogin = await supabase.auth.signInWithPassword({
            email: trimmedEmail,
            password,
          });

          if (autoLogin.data?.session && autoLogin.data?.user) {
            setUser(autoLogin.data.user);
            setSession(autoLogin.data.session);
            setIsGuest(false);
            persistAuthState(autoLogin.data.user, autoLogin.data.session);
            return { success: true };
          }

          // Email confirmation is required by Supabase project settings (mailer_autoconfirm = false)
          return {
            success: true,
            message: 'Account created! Please check your email inbox to confirm your registration before signing in.',
          };
        }
      } catch (err: unknown) {
        logSafeError('Sign Up', err);
        const message = formatAuthErrorMessage(err, 'signup');
        setAuthError(message);
        return { success: false, error: message };
      } finally {
        setIsLoading(false);
      }
    },
    []
  );

  const signInWithGoogle = useCallback(async (): Promise<{ success: boolean; error?: string }> => {
    setAuthError(null);
    const supabase = getSupabase();
    if (!supabase) {
      const err = 'Supabase credentials are not configured.';
      setAuthError(err);
      return { success: false, error: err };
    }

    setIsLoading(true);
    try {
      const redirectUrl = typeof window !== 'undefined' ? window.location.origin : undefined;
      const { data, error } = await supabase.auth.signInWithOAuth({
        provider: 'google',
        options: {
          redirectTo: redirectUrl,
        },
      });

      if (error) {
        const formatted = formatAuthErrorMessage(error, 'google');
        setAuthError(formatted);
        return { success: false, error: formatted };
      }

      // If Supabase returned an OAuth authorization URL, redirect the browser
      if (data?.url && typeof window !== 'undefined') {
        window.location.assign(data.url);
      }

      return { success: true };
    } catch (err: unknown) {
      logSafeError('Google Sign In', err);
      const formatted = formatAuthErrorMessage(err, 'google');
      setAuthError(formatted);
      return { success: false, error: formatted };
    } finally {
      setIsLoading(false);
    }
  }, []);

  const resetPassword = useCallback(
    async (email: string): Promise<{ success: boolean; error?: string; message?: string }> => {
      setAuthError(null);
      const supabase = getSupabase();
      if (!supabase) {
        return { success: false, error: 'Supabase credentials are not configured in .env.local.' };
      }

      const trimmedEmail = email.trim();
      if (!trimmedEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmedEmail)) {
        const err = 'Please enter a valid email address.';
        setAuthError(err);
        return { success: false, error: err };
      }

      try {
        const redirectUrl = typeof window !== 'undefined' ? window.location.origin : undefined;
        const { error } = await supabase.auth.resetPasswordForEmail(trimmedEmail, {
          redirectTo: redirectUrl,
        });

        if (error) {
          const formatted = formatAuthErrorMessage(error, 'reset');
          setAuthError(formatted);
          return { success: false, error: formatted };
        }

        return {
          success: true,
          message: 'Password reset link sent to your email. Check your inbox and follow the link to set a new password.',
        };
      } catch (err: unknown) {
        logSafeError('Reset Password', err);
        const formatted = formatAuthErrorMessage(err, 'reset');
        return { success: false, error: formatted };
      }
    },
    []
  );

  const updatePassword = useCallback(
    async (newPassword: string): Promise<{ success: boolean; error?: string; message?: string }> => {
      setAuthError(null);
      const supabase = getSupabase();
      if (!supabase) {
        return { success: false, error: 'Supabase credentials are not configured.' };
      }

      if (newPassword.length < 6) {
        const err = 'Password must be at least 6 characters.';
        setAuthError(err);
        return { success: false, error: err };
      }

      setIsLoading(true);
      try {
        const authCheck = await ensureActiveSupabaseSession({
          requireUserMatch: false,
          client: supabase,
        });
        if (!authCheck.valid) {
          const msg = authCheck.error || 'Authentication session expired. Please sign in again.';
          setAuthError(msg);
          return { success: false, error: msg };
        }

        const { error } = await supabase.auth.updateUser({ password: newPassword });
        if (error) {
          const formatted = formatAuthErrorMessage(error, 'signin');
          setAuthError(formatted);
          return { success: false, error: formatted };
        }
        setIsPasswordRecovery(false);
        return {
          success: true,
          message: 'Password updated successfully! You can now continue using your account.',
        };
      } catch (err: unknown) {
        logSafeError('Update Password', err);
        const formatted = formatAuthErrorMessage(err, 'signin');
        setAuthError(formatted);
        return { success: false, error: formatted };
      } finally {
        setIsLoading(false);
      }
    },
    []
  );

  const clearError = useCallback(() => {
    setAuthError(null);
  }, []);

  const continueAsGuest = useCallback(() => {
    try {
      localStorage.setItem(LIFEOS_GUEST_MODE_KEY, 'true');
    } catch {}
    persistAuthState(null, null);
    setIsGuest(true);
    setUser(null);
    setSession(null);
    setAuthError(null);
    setIsPasswordRecovery(false);
  }, []);

  const dismissPasswordRecovery = useCallback(() => {
    setIsPasswordRecovery(false);
  }, []);

  const isAuthenticated = canPerformProtectedWrite({ user, session, isGuest });

  const requireAuthenticatedWrite = useCallback(
    async (
      actionLabel = 'this operation'
    ): Promise<{ allowed: boolean; userId?: string; error?: string }> => {
      if (!canPerformProtectedWrite({ user, session, isGuest })) {
        const msg = `Authentication required to perform ${actionLabel}. Please sign in.`;
        setAuthError(msg);
        return { allowed: false, error: msg };
      }

      const supabase = getSupabase();
      if (!supabase) {
        return { allowed: false, error: 'Supabase is not configured.' };
      }

      const authCheck = await ensureActiveSupabaseSession({
        expectedUserId: user?.id,
        client: supabase,
      });
      if (!authCheck.valid || !authCheck.userId) {
        const msg = authCheck.error || `Session expired before ${actionLabel}. Please sign in again.`;
        setAuthError(msg);
        setSession(null);
        setUser(null);
        persistAuthState(null, null);
        return { allowed: false, error: msg };
      }

      return { allowed: true, userId: authCheck.userId };
    },
    [user, session, isGuest]
  );

  return (
    <AuthContext.Provider
      value={{
        user,
        session,
        isLoading,
        authError,
        isConfigured: isSupabaseConfigured,
        isGuest,
        isAuthenticated,
        isPasswordRecovery,
        signIn,
        signUp,
        signInWithGoogle,
        signOut,
        resetPassword,
        updatePassword,
        requireAuthenticatedWrite,
        clearError,
        continueAsGuest,
        dismissPasswordRecovery,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth(): AuthContextValue {
  const context = useContext(AuthContext);
  if (!context) {
    throw new Error('useAuth must be used within an AuthProvider');
  }
  return context;
}
