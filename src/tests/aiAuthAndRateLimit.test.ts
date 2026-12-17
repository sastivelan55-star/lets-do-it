import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import {
  handleHttpAiRequest,
  checkAiRateLimit,
  resetAiRateLimits,
  extractBearerToken,
  extractClientIp,
  RATE_LIMIT_MAX_REQUESTS,
} from '../../api/ai';
import { getAiAuthHeaders, checkAiConfig, testAiConnection } from '../services/aiService';
import {
  ensureActiveSupabaseSession,
  requireValidCloudSession,
  isSupabaseSessionExpired,
} from '../services/supabaseClient';
import { createCloudTask } from '../services/taskService';
import { syncGroceryDataToCloud } from '../services/groceryService';

function getRuntimeEnv(): Record<string, string | undefined> {
  return (globalThis as { process?: { env: Record<string, string | undefined> } }).process!.env;
}

describe('/api/ai Auth Verification & Rate Limiting', () => {
  const envRef = getRuntimeEnv();
  const origEnv = { ...envRef };

  beforeEach(() => {
    resetAiRateLimits();
    for (const k of Object.keys(envRef)) {
      if (!(k in origEnv)) {
        delete envRef[k];
      }
    }
    Object.assign(envRef, origEnv);
    delete envRef.SUPABASE_URL;
    delete envRef.VITE_SUPABASE_URL;
    delete envRef.SUPABASE_ANON_KEY;
    delete envRef.VITE_SUPABASE_ANON_KEY;
    delete envRef.SUPABASE_SERVICE_ROLE_KEY;
  });

  afterEach(() => {
    for (const k of Object.keys(envRef)) {
      if (!(k in origEnv)) {
        delete envRef[k];
      }
    }
    Object.assign(envRef, origEnv);
    vi.restoreAllMocks();
  });

  it('extracts Bearer tokens and client IPs cleanly from headers', () => {
    expect(extractBearerToken({ Authorization: 'Bearer abc.123.xyz' })).toBe('abc.123.xyz');
    expect(extractBearerToken({ authorization: 'bearer tok-99' })).toBe('tok-99');
    expect(extractBearerToken({ authorization: 'Basic 123' })).toBeNull();
    expect(extractBearerToken({ authorization: 'Bearer   ' })).toBeNull();
    expect(extractBearerToken({ authorization: 'Bearer tok1 tok2' })).toBeNull();

    expect(extractClientIp({ 'x-forwarded-for': '203.0.113.5, 10.0.0.1' }, '127.0.0.1')).toBe('203.0.113.5');
    expect(extractClientIp({ 'x-real-ip': '198.51.100.7' }, '127.0.0.1')).toBe('198.51.100.7');
    expect(extractClientIp(undefined, '127.0.0.1')).toBe('127.0.0.1');
  });

  it('rejects unauthenticated POST requests with 401 when Supabase env vars are configured', async () => {
    envRef.SUPABASE_URL = 'https://test-project.supabase.co';
    envRef.SUPABASE_ANON_KEY = 'real-anon-key-for-test';

    const res = await handleHttpAiRequest(
      'POST',
      {},
      '10.0.0.5',
      { action: 'chat', messages: [{ role: 'user', content: 'Hello' }] }
    );

    expect(res.status).toBe(401);
    expect(res.body.success).toBe(false);
    expect(res.body.error).toContain('Unauthorized');
  });

  it('rejects invalid Supabase session tokens with 401', async () => {
    envRef.SUPABASE_URL = 'https://test-project.supabase.co';
    envRef.SUPABASE_ANON_KEY = 'real-anon-key-for-test';

    vi.stubGlobal(
      'fetch',
      vi.fn(async () => new Response(JSON.stringify({ error: 'invalid_jwt' }), { status: 401 }))
    );

    const res = await handleHttpAiRequest(
      'POST',
      { authorization: 'Bearer forged-token' },
      '10.0.0.5',
      { action: 'chat', messages: [{ role: 'user', content: 'Hello' }] }
    );

    expect(res.status).toBe(401);
    expect(res.body.success).toBe(false);
    expect(res.body.error).toContain('Unauthorized');
  });

  it('verifies valid Supabase tokens and applies per-user 20 req/min rate limiting returning 429', async () => {
    envRef.SUPABASE_URL = 'https://test-project.supabase.co';
    envRef.SUPABASE_ANON_KEY = 'real-anon-key-for-test';
    envRef.GEMINI_API_KEY = 'dummy-gemini-key';

    vi.stubGlobal(
      'fetch',
      vi.fn(async (input: RequestInfo | URL) => {
        const url = String(input);
        if (url.endsWith('/auth/v1/user')) {
          return new Response(JSON.stringify({ id: 'user-verified-1' }), { status: 200 });
        }
        return new Response(
          JSON.stringify({ candidates: [{ content: { parts: [{ text: 'AI Reply OK' }] } }] }),
          { status: 200 }
        );
      })
    );

    for (let i = 0; i < RATE_LIMIT_MAX_REQUESTS; i++) {
      const okRes = await handleHttpAiRequest(
        'POST',
        { authorization: 'Bearer valid-jwt-token' },
        '192.0.2.10',
        { action: 'chat', messages: [{ role: 'user', content: 'Hi' }] }
      );
      expect(okRes.status).toBe(200);
      expect(okRes.headers['X-RateLimit-Remaining']).toBe(String(RATE_LIMIT_MAX_REQUESTS - i - 1));
    }

    const blockedRes = await handleHttpAiRequest(
      'POST',
      { authorization: 'Bearer valid-jwt-token' },
      '192.0.2.10',
      { action: 'chat', messages: [{ role: 'user', content: 'Hi 21st' }] }
    );

    expect(blockedRes.status).toBe(429);
    expect(blockedRes.body.success).toBe(false);
    expect(blockedRes.body.error).toContain('Too Many Requests');
    expect(Number(blockedRes.headers['Retry-After'])).toBeGreaterThanOrEqual(1);
    expect(blockedRes.headers['X-RateLimit-Remaining']).toBe('0');
  });

  it('isolates in-memory rate limits per IP and resets cleanly after the 1-minute window', () => {
    const start = 1_700_000_000_000;
    for (let i = 0; i < RATE_LIMIT_MAX_REQUESTS; i++) {
      expect(checkAiRateLimit('ip:1.1.1.1', start).allowed).toBe(true);
    }
    expect(checkAiRateLimit('ip:1.1.1.1', start).allowed).toBe(false);
    expect(checkAiRateLimit('ip:2.2.2.2', start).allowed).toBe(true);
    expect(checkAiRateLimit('ip:1.1.1.1', start + 61_000).allowed).toBe(true);
  });

  it('attaches Bearer token from Supabase session when running in browser context', async () => {
    const mockGetSession = vi.fn(async () => ({
      data: { session: { access_token: 'supabase-session-jwt-xyz' } },
    }));
    const supabaseMod = await import('../services/supabaseClient');
    vi.spyOn(supabaseMod, 'getSupabase').mockReturnValue({
      auth: { getSession: mockGetSession },
    } as any);
    vi.stubGlobal('window', {});

    try {
      const headers = await getAiAuthHeaders(true);
      expect(headers['Content-Type']).toBe('application/json');
      expect(headers.Authorization).toBe('Bearer supabase-session-jwt-xyz');
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it('getAiAuthHeaders returns Content-Type without throwing in non-browser/guest mode', async () => {
    const headers = await getAiAuthHeaders(true);
    expect(headers['Content-Type']).toBe('application/json');
  });

  it('rejects GET /api/ai and POST status with 401 when unauthenticated or malformed and succeeds with valid token', async () => {
    // Even without Supabase env configured, malformed Authorization headers return 401
    const malformedNoEnv = await handleHttpAiRequest(
      'GET',
      { authorization: 'Basic dXNlcjpwYXNz' },
      '10.0.0.20',
      undefined
    );
    expect(malformedNoEnv.status).toBe(401);
    expect(malformedNoEnv.body.success).toBe(false);

    envRef.SUPABASE_URL = 'https://test-project.supabase.co';
    envRef.SUPABASE_ANON_KEY = 'real-anon-key-for-test';

    const missingGet = await handleHttpAiRequest('GET', {}, '10.0.0.21', undefined);
    expect(missingGet.status).toBe(401);
    expect(missingGet.body.success).toBe(false);

    const missingStatusPost = await handleHttpAiRequest('POST', {}, '10.0.0.22', {
      action: 'status',
    });
    expect(missingStatusPost.status).toBe(401);
    expect(missingStatusPost.body.success).toBe(false);

    const malformedGet = await handleHttpAiRequest(
      'GET',
      { authorization: 'Bearer bad token spacing' },
      '10.0.0.23',
      undefined
    );
    expect(malformedGet.status).toBe(401);

    vi.stubGlobal(
      'fetch',
      vi.fn(async (input: RequestInfo | URL) => {
        const url = String(input);
        if (url.endsWith('/auth/v1/user')) {
          return new Response(JSON.stringify({ id: 'user-status-1' }), { status: 200 });
        }
        return new Response(JSON.stringify({ error: 'unexpected' }), { status: 500 });
      })
    );

    const authedGet = await handleHttpAiRequest(
      'GET',
      { authorization: 'Bearer valid-jwt-status' },
      '10.0.0.24',
      undefined
    );
    expect(authedGet.status).toBe(200);
    expect(authedGet.body.success).toBe(true);

    const authedStatusPost = await handleHttpAiRequest(
      'POST',
      { authorization: 'Bearer valid-jwt-status' },
      '10.0.0.25',
      { action: 'status' }
    );
    expect(authedStatusPost.status).toBe(200);
    expect(authedStatusPost.body.success).toBe(true);
  });

  it('validates session expiry, user ownership, and blocks unauthenticated/expired cloud writes', async () => {
    const expiredSec = Math.floor(Date.now() / 1000) - 60;
    const validSec = Math.floor(Date.now() / 1000) + 3600;

    expect(isSupabaseSessionExpired({ expires_at: expiredSec })).toBe(true);
    expect(isSupabaseSessionExpired({ expires_at: validSec })).toBe(false);

    const fromSpy = vi.fn();
    const expiredClient = {
      auth: {
        getSession: vi.fn(async () => ({
          data: {
            session: {
              access_token: 'expired-jwt',
              expires_at: expiredSec,
              user: { id: 'user-a' },
            },
          },
          error: null,
        })),
        refreshSession: vi.fn(async () => ({
          data: { session: null },
          error: new Error('refresh_token_not_found'),
        })),
      },
      from: fromSpy,
    } as any;

    const guestRes = await ensureActiveSupabaseSession({
      expectedUserId: 'guest',
      client: expiredClient,
    });
    expect(guestRes.valid).toBe(false);
    expect(guestRes.reason).toBe('guest');

    const mismatchClient = {
      auth: {
        getSession: vi.fn(async () => ({
          data: {
            session: {
              access_token: 'valid-jwt',
              expires_at: validSec,
              user: { id: 'user-a' },
            },
          },
          error: null,
        })),
      },
      from: fromSpy,
    } as any;

    await expect(requireValidCloudSession('user-b', mismatchClient)).rejects.toThrow(
      /does not match/i
    );

    const supabaseMod = await import('../services/supabaseClient');
    vi.spyOn(supabaseMod, 'getSupabase').mockReturnValue(expiredClient);

    await expect(
      createCloudTask(
        {
          title: 'Should Be Blocked',
          lifeArea: 'technical',
          priority: 'medium',
          status: 'not-started',
          dueDate: '2026-12-17',
        },
        'user-a'
      )
    ).rejects.toThrow(/expired|sign in/i);

    const groceryRes = await syncGroceryDataToCloud('user-a', {
      lists: [
        {
          id: 'l1',
          name: 'Groceries',
          color: '#10b981',
          createdAt: '2026-12-01T00:00:00Z',
          updatedAt: '2026-12-01T00:00:00Z',
        },
      ],
      items: [],
      activeListId: 'l1',
    });
    expect(groceryRes.success).toBe(false);
    expect(fromSpy).not.toHaveBeenCalled();
  });

  it('handles 401 gracefully in checkAiConfig and refreshes token once on 401 in aiService', async () => {
    const supabaseMod = await import('../services/supabaseClient');
    const mockRefresh = vi.fn(async () => ({
      data: {
        session: {
          access_token: 'refreshed-jwt-token',
          expires_at: Math.floor(Date.now() / 1000) + 3600,
          user: { id: 'user-1' },
        },
      },
      error: null,
    }));

    vi.spyOn(supabaseMod, 'getSupabase').mockReturnValue({
      auth: {
        getSession: vi.fn(async () => ({
          data: {
            session: {
              access_token: 'stale-jwt-token',
              expires_at: Math.floor(Date.now() / 1000) + 120,
              user: { id: 'user-1' },
            },
          },
          error: null,
        })),
        refreshSession: mockRefresh,
      },
    } as any);
    vi.stubGlobal('window', {});

    let callCount = 0;
    const seenAuthHeaders: string[] = [];
    vi.stubGlobal(
      'fetch',
      vi.fn(async (_input: RequestInfo | URL, init?: RequestInit) => {
        callCount++;
        const hdrs = (init?.headers || {}) as Record<string, string>;
        seenAuthHeaders.push(hdrs.Authorization || '');
        if (callCount === 1) {
          return new Response(JSON.stringify({ success: false, error: 'Token expired' }), { status: 401 });
        }
        return new Response(
          JSON.stringify({
            success: true,
            provider: 'gemini',
            model: 'gemini-3.5-flash-lite',
            providerConfigured: { gemini: true, openai: false },
          }),
          { status: 200 }
        );
      })
    );

    const testRes = await testAiConnection('gemini', 'gemini-3.5-flash-lite');
    expect(testRes.success).toBe(true);
    expect(mockRefresh).toHaveBeenCalledTimes(1);
    expect(seenAuthHeaders).toEqual([
      'Bearer stale-jwt-token',
      'Bearer refreshed-jwt-token',
    ]);

    // When session remains unauthenticated (401 without refresh), checkAiConfig reports requiresAuth cleanly
    vi.spyOn(supabaseMod, 'getSupabase').mockReturnValue(null);
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => new Response(JSON.stringify({ success: false, error: 'Unauthorized' }), { status: 401 }))
    );

    const cfg = await checkAiConfig();
    expect(cfg.success).toBe(false);
    expect(cfg.requiresAuth).toBe(true);
    expect(cfg.error).toContain('Unauthorized');
  });
});
