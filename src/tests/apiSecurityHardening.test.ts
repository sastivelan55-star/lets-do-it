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
import { sanitizeExternalUrl } from '../utils/urlSanitizer';

describe('API Security Hardening (Part 2)', () => {
  beforeEach(() => {
    resetNewsRateLimits();
    resetAiRateLimits();
  });

  describe('CORS Security (api/news.ts)', () => {
    it('rejects untrusted origins and never returns wildcard *', async () => {
      expect(resolveAllowedCorsOrigin('https://evil.example')).toBeNull();
      expect(resolveAllowedCorsOrigin('*')).toBeNull();

      const res = await handleHttpNewsRequest('OPTIONS', undefined, {
        origin: 'https://evil.example',
      });
      expect(res.status).toBe(204);
      expect(res.headers['Access-Control-Allow-Origin']).toBeUndefined();
      expect(res.headers['Vary']).toBe('Origin');
    });

    it('allows explicit trusted localhost origin', async () => {
      expect(resolveAllowedCorsOrigin('http://localhost:5173')).toBe('http://localhost:5173');
      const res = await handleHttpNewsRequest('OPTIONS', undefined, {
        origin: 'http://localhost:5173',
      });
      expect(res.status).toBe(204);
      expect(res.headers['Access-Control-Allow-Origin']).toBe('http://localhost:5173');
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
