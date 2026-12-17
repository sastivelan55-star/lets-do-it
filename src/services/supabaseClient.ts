import { createClient, type Session, type SupabaseClient } from '@supabase/supabase-js';
import { ENV, isSupabaseConfigured } from '../config/env';

let supabaseClient: SupabaseClient | null = null;

function migrateLegacySupabaseToken(): void {
  if (typeof window === 'undefined') return;
  try {
    const current = localStorage.getItem('lifeos_supabase_auth_token');
    if (current) return;

    // Check for legacy sb-*-auth-token keys and migrate seamlessly
    for (let i = 0; i < localStorage.length; i++) {
      const key = localStorage.key(i);
      if (key && key.startsWith('sb-') && key.endsWith('-auth-token')) {
        const val = localStorage.getItem(key);
        if (val) {
          localStorage.setItem('lifeos_supabase_auth_token', val);
          break;
        }
      }
    }
  } catch {}
}

export function getSupabase(): SupabaseClient | null {
  if (!isSupabaseConfigured) {
    return null;
  }
  if (!supabaseClient) {
    migrateLegacySupabaseToken();
    supabaseClient = createClient(ENV.supabaseUrl, ENV.supabaseAnonKey, {
      auth: {
        storageKey: 'lifeos_supabase_auth_token',
        persistSession: true,
        autoRefreshToken: true,
        detectSessionInUrl: true,
      },
    });
  }
  return supabaseClient;
}

// Export pre-initialized client (or null if not configured)
export const supabase = getSupabase();

export function isSupabaseSessionExpired(
  session: Pick<Session, 'expires_at'> | null | undefined,
  leewaySeconds = 5
): boolean {
  if (!session) return true;
  if (typeof session.expires_at === 'number' && Number.isFinite(session.expires_at)) {
    return session.expires_at * 1000 <= Date.now() + leewaySeconds * 1000;
  }
  return false;
}

export interface CloudSessionValidationResult {
  valid: boolean;
  session: Session | null;
  accessToken: string | null;
  userId: string | null;
  reason?: 'unconfigured' | 'guest' | 'unauthenticated' | 'expired' | 'user_mismatch';
  error?: string;
}

export async function ensureActiveSupabaseSession(options?: {
  expectedUserId?: string | null;
  leewaySeconds?: number;
  requireUserMatch?: boolean;
  client?: SupabaseClient | null;
}): Promise<CloudSessionValidationResult> {
  const expectedUserId = options?.expectedUserId?.trim() || null;
  if (expectedUserId === 'guest') {
    return {
      valid: false,
      session: null,
      accessToken: null,
      userId: null,
      reason: 'guest',
      error: 'Guest sessions cannot perform cloud operations.',
    };
  }

  const client = options?.client !== undefined ? options.client : getSupabase();
  if (!client) {
    return {
      valid: false,
      session: null,
      accessToken: null,
      userId: null,
      reason: 'unconfigured',
      error: 'Supabase is not configured.',
    };
  }

  const leewaySeconds = options?.leewaySeconds ?? 5;
  let hadSession = false;
  let session: Session | null = null;

  try {
    const { data, error } = await client.auth.getSession();
    session = error ? null : (data?.session ?? null);
    hadSession = Boolean(session);

    if (
      session &&
      isSupabaseSessionExpired(session, leewaySeconds) &&
      typeof client.auth.refreshSession === 'function'
    ) {
      const refreshed = await client.auth.refreshSession();
      session = refreshed.error ? null : (refreshed.data?.session ?? null);
    }
  } catch {
    session = null;
  }

  if (!session || !session.access_token || !session.access_token.trim()) {
    return {
      valid: false,
      session: null,
      accessToken: null,
      userId: null,
      reason: hadSession ? 'expired' : 'unauthenticated',
      error: hadSession
        ? 'Your session has expired. Please sign in again.'
        : 'Authentication required. Please sign in.',
    };
  }

  if (isSupabaseSessionExpired(session, 0)) {
    return {
      valid: false,
      session: null,
      accessToken: null,
      userId: null,
      reason: 'expired',
      error: 'Your session has expired. Please sign in again.',
    };
  }

  const sessionUserId = session.user?.id ?? null;
  if (options?.requireUserMatch !== false) {
    if (!sessionUserId || (expectedUserId && sessionUserId !== expectedUserId)) {
      return {
        valid: false,
        session: null,
        accessToken: null,
        userId: sessionUserId,
        reason: 'user_mismatch',
        error: 'Authenticated session does not match the target account.',
      };
    }
  }

  return {
    valid: true,
    session,
    accessToken: session.access_token,
    userId: sessionUserId ?? expectedUserId,
  };
}

export async function requireValidCloudSession(
  expectedUserId?: string | null,
  client?: SupabaseClient | null
): Promise<{ session: Session; accessToken: string; userId: string }> {
  const result = await ensureActiveSupabaseSession({
    expectedUserId,
    leewaySeconds: 5,
    requireUserMatch: true,
    client,
  });

  if (!result.valid || !result.session || !result.accessToken || !result.userId) {
    throw new Error(result.error || 'Authentication session expired. Please sign in again.');
  }

  return {
    session: result.session,
    accessToken: result.accessToken,
    userId: result.userId,
  };
}
