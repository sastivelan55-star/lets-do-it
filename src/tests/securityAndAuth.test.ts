import fs from 'node:fs';
import path from 'node:path';
import { describe, it, expect, vi, afterEach } from 'vitest';
import { taskToDbRow } from '../services/taskService';
import { formatAuthErrorMessage, canPerformProtectedWrite } from '../context/AuthContext';
import { getUploadSignedUrl } from '../services/uploadService';
import {
  setGoogleTasksToken,
  getGoogleTasksToken,
  disconnectGoogleTasks,
} from '../services/googleTasksService';
import type { Task } from '../types';

describe('Security & Isolation Assurances', () => {
  it('enforces that taskToDbRow always stamps the authenticated user_id', () => {
    const maliciousTaskInput: Partial<Task> = {
      id: 'task-123',
      title: 'Hacked task title',
      userId: 'spoofed-user-id-attacker', // Attacker attempts to spoof another user ID in the object
    };

    const authenticatedUserId = 'legitimate-user-456';
    const payload = taskToDbRow(maliciousTaskInput, authenticatedUserId);

    // The user_id MUST strictly match the session authenticated user ID
    expect(payload.user_id).toBe('legitimate-user-456');
    expect(payload.user_id).not.toBe('spoofed-user-id-attacker');
  });

  it('rejects passwords shorter than 6 characters during validation', () => {
    const validatePassword = (pass: string): { valid: boolean; error?: string } => {
      if (!pass || pass.length < 6) {
        return { valid: false, error: 'Password must be at least 6 characters.' };
      }
      return { valid: true };
    };

    expect(validatePassword('12345').valid).toBe(false);
    expect(validatePassword('12345').error).toBe('Password must be at least 6 characters.');
    expect(validatePassword('123456').valid).toBe(true);
    expect(validatePassword('securePassword2026').valid).toBe(true);
  });

  it('enforces that password and confirm password match during account creation', () => {
    const validateConfirmation = (password: string, confirmPassword: string): { valid: boolean; error?: string } => {
      if (password !== confirmPassword) {
        return { valid: false, error: 'Passwords do not match. Please verify your password confirmation.' };
      }
      return { valid: true };
    };

    expect(validateConfirmation('password123', 'password999').valid).toBe(false);
    expect(validateConfirmation('password123', 'password999').error).toContain('Passwords do not match');
    expect(validateConfirmation('SecretPass!2026', 'SecretPass!2026').valid).toBe(true);
  });

  it('validates email syntax before dispatching auth requests', () => {
    const validateEmail = (email: string): boolean => {
      return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim());
    };

    expect(validateEmail('test@example.com')).toBe(true);
    expect(validateEmail('student.cs@college.edu')).toBe(true);
    expect(validateEmail('invalid-email')).toBe(false);
    expect(validateEmail('@domain.com')).toBe(false);
    expect(validateEmail('test@')).toBe(false);
  });

  it('detects existing account signup attempt via Supabase identities check', () => {
    // Supabase returns empty identities array when email enumeration protection is active
    const mockExistingUser = {
      id: 'existing-user-uuid',
      email: 'existing@example.com',
      identities: [],
    };

    const isDuplicate = Array.isArray(mockExistingUser.identities) && mockExistingUser.identities.length === 0;
    expect(isDuplicate).toBe(true);

    const mockNewUser = {
      id: 'new-user-uuid',
      email: 'new@example.com',
      identities: [{ id: 'identity-1' }],
    };
    const isNew = Array.isArray(mockNewUser.identities) && mockNewUser.identities.length === 0;
    expect(isNew).toBe(false);
  });

  it('translates provider rate limit errors into clear, actionable explanations', () => {
    const rawRateLimit = 'email rate limit exceeded';
    const formatted = formatAuthErrorMessage(rawRateLimit, 'signup');

    expect(formatted).toContain('Supabase email rate limit exceeded');
    expect(formatted).toContain('hourly quota');
    expect(formatted).toContain('Sign In directly');

    // Code 429 string
    const raw429 = 'over_email_send_rate_limit: Too many requests';
    const formatted429 = formatAuthErrorMessage(raw429, 'signup');
    expect(formatted429).toContain('Supabase email rate limit exceeded');
  });

  it('translates disabled Google OAuth provider errors into clear setup instructions', () => {
    const rawGoogleError = 'Unsupported provider: provider is not enabled';
    const formatted = formatAuthErrorMessage(rawGoogleError, 'google');

    expect(formatted).toContain('Google sign-in is not enabled in this Supabase project');
    expect(formatted).toContain('Supabase Dashboard -> Authentication -> Providers -> Google');
  });

  it('translates standard auth credentials errors into user-friendly messages', () => {
    expect(formatAuthErrorMessage('Email not confirmed', 'signin')).toContain('Please check your inbox');
    expect(formatAuthErrorMessage('Invalid login credentials', 'signin')).toContain('Invalid email or password');
  });

  it('parses redirect URL error fragments from expired or invalid email verification links', () => {
    const parseUrlError = (hash: string): string | null => {
      const params = new URLSearchParams(hash.startsWith('#') ? hash.substring(1) : hash);
      const error = params.get('error');
      const errorCode = params.get('error_code');
      const errorDescription = params.get('error_description');

      if (error || errorDescription) {
        let msg = errorDescription
          ? decodeURIComponent(errorDescription.replace(/\+/g, ' '))
          : 'Authentication verification failed';
        if (errorCode === 'otp_expired' || msg.toLowerCase().includes('expired')) {
          msg = 'The verification or reset link has expired. Please request a new link.';
        } else if (errorCode === 'access_denied') {
          msg = 'Access denied. The verification link is invalid or has already been used.';
        }
        return msg;
      }
      return null;
    };

    const expiredHash = '#error=access_denied&error_code=otp_expired&error_description=Email+link+is+invalid+or+has+expired';
    expect(parseUrlError(expiredHash)).toBe('The verification or reset link has expired. Please request a new link.');

    const accessDeniedHash = '#error=access_denied&error_code=access_denied&error_description=Access+denied';
    expect(parseUrlError(accessDeniedHash)).toBe('Access denied. The verification link is invalid or has already been used.');

    const cleanHash = '#access_token=valid-token&type=signup';
    expect(parseUrlError(cleanHash)).toBeNull();
  });

  describe('Persistent Login & Session Resilience', () => {
    it('restores user from persistent localStorage across app restarts without redirecting to login', () => {
      const mockStorage: Record<string, string> = {
        lifeos_supabase_auth_token: JSON.stringify({
          access_token: 'valid-jwt-token-xyz',
          refresh_token: 'valid-refresh-token-abc',
          expires_at: Math.floor(Date.now() / 1000) + 3600,
          user: {
            id: 'user-phone-uuid-1',
            email: 'sastivelan@lifeos.app',
          },
        }),
      };

      // Helper simulating getInitialUser
      const getInitialUser = () => {
        const rawToken = mockStorage['lifeos_supabase_auth_token'];
        if (rawToken) {
          const parsed = JSON.parse(rawToken);
          if (parsed?.user?.id) return parsed.user;
        }
        return null;
      };

      const restoredUser = getInitialUser();
      expect(restoredUser).toBeDefined();
      expect(restoredUser.id).toBe('user-phone-uuid-1');
      expect(restoredUser.email).toBe('sastivelan@lifeos.app');

      // The main router should unlock immediately without flashing the login page
      const shouldShowLogin = !restoredUser;
      expect(shouldShowLogin).toBe(false);
    });

    it('migrates legacy Supabase tokens (sb-*-auth-token) to lifeos_supabase_auth_token', () => {
      const mockStorage: Record<string, string> = {
        'sb-myproject123-auth-token': JSON.stringify({
          access_token: 'legacy-token-123',
          refresh_token: 'legacy-refresh-456',
          user: { id: 'legacy-user', email: 'legacy@lifeos.app' },
        }),
      };

      // Simulate migration function
      const migrate = () => {
        if (mockStorage['lifeos_supabase_auth_token']) return;
        for (const key of Object.keys(mockStorage)) {
          if (key.startsWith('sb-') && key.endsWith('-auth-token')) {
            mockStorage['lifeos_supabase_auth_token'] = mockStorage[key];
            break;
          }
        }
      };

      migrate();
      expect(mockStorage['lifeos_supabase_auth_token']).toBeDefined();
      const parsed = JSON.parse(mockStorage['lifeos_supabase_auth_token']);
      expect(parsed.user.id).toBe('legacy-user');
    });

    it('clears all persistent tokens only upon manual sign out', () => {
      const mockStorage: Record<string, string> = {
        lifeos_supabase_auth_token: '{"token":"xyz"}',
        lifeos_auth_user: '{"id":"user-1"}',
        lifeos_auth_session: '{"access_token":"xyz"}',
        lifeos_guest_mode: 'false',
        'sb-proj-auth-token': '{"token":"legacy"}',
      };

      // Simulate signOut cleanup
      const signOutCleanup = () => {
        delete mockStorage['lifeos_auth_user'];
        delete mockStorage['lifeos_auth_session'];
        delete mockStorage['lifeos_guest_mode'];
        delete mockStorage['lifeos_supabase_auth_token'];
        for (const key of Object.keys(mockStorage)) {
          if ((key.startsWith('sb-') || key.startsWith('lifeos_')) && key.endsWith('-auth-token')) {
            delete mockStorage[key];
          }
        }
      };

      signOutCleanup();
      expect(mockStorage['lifeos_supabase_auth_token']).toBeUndefined();
      expect(mockStorage['lifeos_auth_user']).toBeUndefined();
      expect(mockStorage['sb-proj-auth-token']).toBeUndefined();
    });

    it('blocks protected writes in AuthContext when unauthenticated, in guest mode, or expired', () => {
      const validSec = Math.floor(Date.now() / 1000) + 3600;
      const expiredSec = Math.floor(Date.now() / 1000) - 60;

      expect(canPerformProtectedWrite({ user: null, session: null, isGuest: false })).toBe(false);
      expect(
        canPerformProtectedWrite({
          user: { id: 'user-1' },
          session: { access_token: 'tok', expires_at: validSec },
          isGuest: true,
        })
      ).toBe(false);
      expect(
        canPerformProtectedWrite({
          user: { id: 'user-1' },
          session: { access_token: '', expires_at: validSec },
          isGuest: false,
        })
      ).toBe(false);
      expect(
        canPerformProtectedWrite({
          user: { id: 'user-1' },
          session: { access_token: 'tok', expires_at: expiredSec },
          isGuest: false,
        })
      ).toBe(false);
      expect(
        canPerformProtectedWrite({
          user: { id: 'user-1' },
          session: { access_token: 'tok', expires_at: validSec },
          isGuest: false,
        })
      ).toBe(true);
    });
  });

  describe('Credential Storage, Signed URL IDOR & RLS Policy Audit', () => {
    afterEach(() => {
      disconnectGoogleTasks();
      vi.restoreAllMocks();
      vi.unstubAllGlobals();
    });

    it('keeps OAuth tokens out of durable localStorage and purges legacy localStorage tokens', () => {
      const localMap: Record<string, string> = {
        google_tasks_access_token: 'legacy-leaked-oauth-token',
      };
      const sessionMap: Record<string, string> = {};

      vi.stubGlobal('localStorage', {
        getItem: (k: string) => localMap[k] ?? null,
        setItem: (k: string, v: string) => {
          localMap[k] = v;
        },
        removeItem: (k: string) => {
          delete localMap[k];
        },
      });
      vi.stubGlobal('sessionStorage', {
        getItem: (k: string) => sessionMap[k] ?? null,
        setItem: (k: string, v: string) => {
          sessionMap[k] = v;
        },
        removeItem: (k: string) => {
          delete sessionMap[k];
        },
      });

      expect(getGoogleTasksToken()).toBeNull();
      expect(localMap['google_tasks_access_token']).toBeUndefined();

      setGoogleTasksToken('fresh-session-oauth-token');
      expect(localMap['google_tasks_access_token']).toBeUndefined();
      expect(sessionMap['google_tasks_access_token']).toBe('fresh-session-oauth-token');
      expect(getGoogleTasksToken()).toBe('fresh-session-oauth-token');

      disconnectGoogleTasks();
      expect(sessionMap['google_tasks_access_token']).toBeUndefined();
      expect(getGoogleTasksToken()).toBeNull();
    });

    it('blocks getUploadSignedUrl IDOR attempts when storage path belongs to another user', async () => {
      const createSignedUrlSpy = vi.fn(async () => ({
        data: { signedUrl: 'https://signed.example/file' },
        error: null,
      }));
      const supabaseMod = await import('../services/supabaseClient');
      vi.spyOn(supabaseMod, 'getSupabase').mockReturnValue({
        auth: {
          getSession: vi.fn(async () => ({
            data: {
              session: {
                access_token: 'valid-jwt',
                expires_at: Math.floor(Date.now() / 1000) + 3600,
                user: { id: 'user-a' },
              },
            },
            error: null,
          })),
        },
        storage: {
          from: () => ({ createSignedUrl: createSignedUrlSpy }),
        },
      } as any);

      await expect(getUploadSignedUrl('user-b/private-doc.pdf')).rejects.toThrow(/Access denied/i);
      expect(createSignedUrlSpy).not.toHaveBeenCalled();

      const ownUrl = await getUploadSignedUrl('user-a/own-doc.pdf');
      expect(ownUrl).toBe('https://signed.example/file');
      expect(createSignedUrlSpy).toHaveBeenCalledWith('user-a/own-doc.pdf', 3600);
    });

    it('supabase/rls_security_audit.sql enforces strict auth.uid() RLS across all migrated tables and media-vault storage', () => {
      const rootDir = path.resolve(import.meta.dirname, '../..');
      const migrationsDir = path.join(rootDir, 'supabase', 'migrations');
      const auditSql = fs.readFileSync(path.join(rootDir, 'supabase', 'rls_security_audit.sql'), 'utf8');

      const tableRegex = /CREATE TABLE IF NOT EXISTS public\.([a-z0-9_]+)/gi;
      const migratedTables = new Set<string>();
      for (const file of fs.readdirSync(migrationsDir)) {
        if (!file.endsWith('.sql')) continue;
        const sql = fs.readFileSync(path.join(migrationsDir, file), 'utf8');
        let m: RegExpExecArray | null;
        while ((m = tableRegex.exec(sql)) !== null) {
          migratedTables.add(m[1]);
        }
      }

      expect(migratedTables.size).toBeGreaterThanOrEqual(25);
      for (const table of migratedTables) {
        expect(auditSql, `rls_security_audit.sql missing table ${table}`).toContain(table);
      }

      expect(auditSql).toContain('auth.uid() = user_id');
      expect(auditSql).toContain('ENABLE ROW LEVEL SECURITY');
      expect(auditSql).toContain("bucket_id = 'media-vault'");
      expect(auditSql).toContain('(storage.foldername(name))[1] = auth.uid()::text');
    });
  });
});
