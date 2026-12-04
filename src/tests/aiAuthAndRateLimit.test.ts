import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import {
  handleHttpAiRequest,
  checkAiRateLimit,
  resetAiRateLimits,
  extractBearerToken,
  extractClientIp,
  RATE_LIMIT_MAX_REQUESTS,
} from '../../api/ai';
import { getAiAuthHeaders } from '../services/aiService';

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
});
