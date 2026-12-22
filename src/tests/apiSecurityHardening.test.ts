import { describe, it, expect, beforeEach } from 'vitest';
import {
  handleHttpNewsRequest,
  resolveAllowedCorsOrigin,
  checkNewsRateLimit,
  resetNewsRateLimits,
} from '../../api/news';
import {
  handleHttpAiRequest,
  resetAiRateLimits,
  MAX_AI_RAW_PAYLOAD_CHARS,
} from '../../api/ai';
import { applyCorsToNodeResponse, getAllowedCorsOrigins } from '../../api/_lib/cors';
import pushSubscribeHandler from '../../api/push-subscribe';
import notificationsHistoryHandler from '../../api/notifications/history';
import rpgProgressionHandler from '../../api/rpg/progression';
import completeNotificationHandler from '../../api/tasks/complete-from-notification';
import sendRemindersHandler from '../../api/cron/send-reminders';
import { sanitizeExternalUrl } from '../utils/urlSanitizer';

function getRuntimeEnv(): Record<string, string | undefined> {
  return (globalThis as { process?: { env: Record<string, string | undefined> } }).process!.env;
}

describe('API Security Hardening (Part 2)', () => {
  beforeEach(() => {
    resetNewsRateLimits();
    resetAiRateLimits();
  });

  describe('CORS Security (api/news.ts, api/ai.ts & serverless routes)', () => {
    it('rejects untrusted origins, wildcards, and arbitrary subdomains and never returns wildcard *', async () => {
      expect(resolveAllowedCorsOrigin('https://evil.example')).toBeNull();
      expect(resolveAllowedCorsOrigin('https://evil.vercel.app')).toBeNull();
      expect(resolveAllowedCorsOrigin('http://localhost:3000')).toBeNull();
      expect(resolveAllowedCorsOrigin('*')).toBeNull();

      const newsPreflight = await handleHttpNewsRequest('OPTIONS', undefined, {
        origin: 'https://evil.example',
      });
      expect(newsPreflight.status).toBe(204);
      expect(newsPreflight.headers['Access-Control-Allow-Origin']).toBeUndefined();
      expect(newsPreflight.headers['Access-Control-Allow-Methods']).toBe('GET, POST, OPTIONS');
      expect(newsPreflight.headers['Access-Control-Allow-Headers']).toBe('Content-Type, Authorization');
      expect(newsPreflight.headers['Vary']).toBe('Origin');

      const newsDisallowedGet = await handleHttpNewsRequest('GET', undefined, {
        origin: 'https://evil.example',
      });
      expect(newsDisallowedGet.status).toBe(403);
      expect(newsDisallowedGet.headers['Access-Control-Allow-Origin']).toBeUndefined();

      const aiDisallowedPost = await handleHttpAiRequest(
        'POST',
        { origin: 'https://evil.example' },
        '127.0.0.1',
        { action: 'status' }
      );
      expect(aiDisallowedPost.status).toBe(403);
      expect(aiDisallowedPost.headers['Access-Control-Allow-Origin']).toBeUndefined();
    });

    it('allows explicit localhost and production Vercel origins with proper preflight headers', async () => {
      for (const trustedOrigin of ['http://localhost:5173', 'https://lets-do-it-cr4w.vercel.app']) {
        expect(resolveAllowedCorsOrigin(trustedOrigin)).toBe(trustedOrigin);

        const newsOpt = await handleHttpNewsRequest('OPTIONS', undefined, {
          origin: trustedOrigin,
        });
        expect(newsOpt.status).toBe(204);
        expect(newsOpt.headers['Access-Control-Allow-Origin']).toBe(trustedOrigin);
        expect(newsOpt.headers['Access-Control-Allow-Methods']).toBe('GET, POST, OPTIONS');
        expect(newsOpt.headers['Access-Control-Allow-Headers']).toBe('Content-Type, Authorization');

        const aiOpt = await handleHttpAiRequest('OPTIONS', { origin: trustedOrigin }, '127.0.0.1', undefined);
        expect(aiOpt.status).toBe(204);
        expect(aiOpt.headers['Access-Control-Allow-Origin']).toBe(trustedOrigin);
        expect(aiOpt.headers['Access-Control-Allow-Methods']).toBe('GET, POST, OPTIONS');
        expect(aiOpt.headers['Access-Control-Allow-Headers']).toBe('Content-Type, Authorization');
      }
    });

    it('allows only configured custom HTTPS origins and the active Vercel deployment', () => {
      const env = getRuntimeEnv();
      const previousAppOrigin = env.APP_ORIGIN;
      const previousVercelUrl = env.VERCEL_URL;
      try {
        env.APP_ORIGIN = 'https://app.example.com, http://not-secure.example.com, invalid-url';
        env.VERCEL_URL = 'life-os-preview-123.vercel.app';

        const origins = getAllowedCorsOrigins();
        expect(origins.has('https://app.example.com')).toBe(true);
        expect(origins.has('https://life-os-preview-123.vercel.app')).toBe(true);
        expect(origins.has('http://not-secure.example.com')).toBe(false);
        expect(resolveAllowedCorsOrigin('https://app.example.com')).toBe('https://app.example.com');
      } finally {
        if (previousAppOrigin === undefined) delete env.APP_ORIGIN; else env.APP_ORIGIN = previousAppOrigin;
        if (previousVercelUrl === undefined) delete env.VERCEL_URL; else env.VERCEL_URL = previousVercelUrl;
      }
    });

    it('enforces explicit CORS allowlist and OPTIONS preflight on push, notification, rpg, and cron handlers', async () => {
      const makeMockRes = () => {
        const headers: Record<string, string> = {};
        let statusCode = 0;
        let ended = false;
        let body: unknown = null;
        return {
          get headers() {
            return headers;
          },
          get statusCode() {
            return statusCode;
          },
          get ended() {
            return ended;
          },
          get body() {
            return body;
          },
          setHeader(k: string, v: string) {
            headers[k] = v;
          },
          status(code: number) {
            statusCode = code;
            return {
              end() {
                ended = true;
              },
              json(payload: unknown) {
                body = payload;
              },
            };
          },
        };
      };

      for (const routeHandler of [
        pushSubscribeHandler,
        notificationsHistoryHandler,
        rpgProgressionHandler,
        completeNotificationHandler,
        sendRemindersHandler,
      ]) {
        const preflightRes = makeMockRes();
        await routeHandler(
          { method: 'OPTIONS', headers: { origin: 'https://lets-do-it-cr4w.vercel.app' } },
          preflightRes
        );
        expect(preflightRes.statusCode).toBe(204);
        expect(preflightRes.headers['Access-Control-Allow-Origin']).toBe('https://lets-do-it-cr4w.vercel.app');
        expect(preflightRes.headers['Access-Control-Allow-Methods']).toContain('GET');
        expect(preflightRes.headers['Access-Control-Allow-Methods']).toContain('POST');
        expect(preflightRes.headers['Access-Control-Allow-Methods']).toContain('OPTIONS');
        expect(preflightRes.headers['Access-Control-Allow-Headers']).toBe('Content-Type, Authorization');

        const blockedRes = makeMockRes();
        await routeHandler({ method: 'GET', headers: { origin: 'https://attacker.example' } }, blockedRes);
        expect(blockedRes.statusCode).toBe(403);
        expect(blockedRes.headers['Access-Control-Allow-Origin']).toBeUndefined();
      }

      const helperCheck = applyCorsToNodeResponse(
        { method: 'GET', headers: { origin: 'http://localhost:5173' } },
        makeMockRes()
      );
      expect(helperCheck.handled).toBe(false);
      expect(helperCheck.isDisallowedOrigin).toBe(false);
    });
  });

  describe('Request Validation & Injection Protection (api/news.ts)', () => {
    it('blocks custom feed URL / SSRF query parameters', async () => {
      const res = await handleHttpNewsRequest('GET', { url: 'http://169.254.169.254/latest/meta-data' });
      expect(res.status).toBe(400);
      expect(res.body?.error).toContain('Custom feed URLs');
    });

    it('rejects oversized SQL-injection-like query parameters', async () => {
      const longPayload = "' OR 1=1; DROP TABLE tasks; --".repeat(20);
      const res = await handleHttpNewsRequest('GET', { q: longPayload });
      expect(res.status).toBe(400);
      expect(res.body?.error).toContain('exceeds allowed length');
    });
  });

  describe('XSS & URL Sanitization', () => {
    it('blocks javascript: and data: URI payloads', () => {
      expect(sanitizeExternalUrl('javascript:alert(document.cookie)')).toBeNull();
      expect(sanitizeExternalUrl('data:text/html,<script>alert(1)</script>')).toBeNull();
      expect(sanitizeExternalUrl('https://example.com/safe')).toBe('https://example.com/safe');
    });
  });

  describe('Rate Limiting (api/news.ts)', () => {
    it('returns 429 with Retry-After after exceeding 30 requests/minute', async () => {
      for (let i = 0; i < 30; i++) {
        const check = checkNewsRateLimit('news:203.0.113.10', 1_000_000);
        expect(check.allowed).toBe(true);
      }
      const blocked = checkNewsRateLimit('news:203.0.113.10', 1_000_000);
      expect(blocked.allowed).toBe(false);
      expect(blocked.retryAfterSeconds).toBeGreaterThan(0);

      // Simulate HTTP 429 through handleHttpNewsRequest
      for (let i = 0; i < 30; i++) {
        await handleHttpNewsRequest('OPTIONS', undefined, undefined, '203.0.113.11');
      }
      // OPTIONS bypasses rate limit, so test GET directly:
      resetNewsRateLimits();
      for (let i = 0; i < 30; i++) {
        checkNewsRateLimit('news:203.0.113.12', Date.now());
      }
      const res = await handleHttpNewsRequest('GET', { category: 'All' }, { 'x-forwarded-for': '203.0.113.12' });
      expect(res.status).toBe(429);
      expect(res.headers['Retry-After']).toBeDefined();
    });
  });

  describe('AI Endpoint Auth & Payload Validation (api/ai.ts)', () => {
    it('rejects oversized raw payloads with 413', async () => {
      const oversized = 'x'.repeat(MAX_AI_RAW_PAYLOAD_CHARS + 1);
      const res = await handleHttpAiRequest('POST', {}, '127.0.0.1', oversized);
      expect(res.status).toBe(413);
      expect(res.body.success).toBe(false);
    });

    it('rejects unauthenticated AI execution requests when Supabase auth is required', async () => {
      const res = await handleHttpAiRequest(
        'POST',
        { authorization: 'Bearer invalid.jwt.token' },
        '127.0.0.1',
        { action: 'chat', messages: [{ role: 'user', content: 'hi' }] }
      );
      expect([401, 400]).toContain(res.status);
      expect(res.body.success).toBe(false);
    });
  });
});
