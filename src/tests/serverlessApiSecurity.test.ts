import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import {
  ALLOWED_RSS_FEEDS,
  resolveAllowedFeedUrl,
  hasDisallowedUrlParam,
  handleHttpNewsRequest,
} from '../../api/news';
import {
  handleHttpAiRequest,
  handleAiRequest,
  resetAiRateLimits,
  MAX_AI_PROMPT_CHARS,
  MAX_AI_RAW_PAYLOAD_CHARS,
} from '../../api/ai';

function getRuntimeEnv(): Record<string, string | undefined> {
  return (globalThis as { process?: { env: Record<string, string | undefined> } }).process!.env;
}

describe('Serverless API Security Hardening', () => {
  const envRef = getRuntimeEnv();
  const origEnv = { ...envRef };

  beforeEach(() => {
    resetAiRateLimits();
    for (const k of Object.keys(envRef)) {
      if (!(k in origEnv)) delete envRef[k];
    }
    Object.assign(envRef, origEnv);
    delete envRef.SUPABASE_URL;
    delete envRef.VITE_SUPABASE_URL;
    delete envRef.SUPABASE_ANON_KEY;
    delete envRef.VITE_SUPABASE_ANON_KEY;
    delete envRef.SUPABASE_SERVICE_ROLE_KEY;
  });

  afterEach(() => {
    vi.unstubAllEnvs();
    for (const k of Object.keys(envRef)) {
      if (!(k in origEnv)) delete envRef[k];
    }
    Object.assign(envRef, origEnv);
    vi.restoreAllMocks();
  });

  describe('/api/news SSRF Prevention', () => {
    it('only allows exact URLs present on ALLOWED_RSS_FEEDS and rejects arbitrary/internal URLs', () => {
      for (const feed of ALLOWED_RSS_FEEDS) {
        expect(resolveAllowedFeedUrl(feed.url)).toBe(feed.url);
      }

      const ssrfAttempts = [
        'http://169.254.169.254/latest/meta-data/',
        'http://127.0.0.1:8080/admin',
        'http://localhost:5432/',
        'http://[::1]/',
        'https://evil.example.com/rss.xml',
        'file:///etc/passwd',
        `${ALLOWED_RSS_FEEDS[0].url}?evil=1`,
      ];

      for (const badUrl of ssrfAttempts) {
        expect(resolveAllowedFeedUrl(badUrl)).toBeNull();
      }
    });

    it('rejects requests containing custom feed URL query params without calling fetch', async () => {
      const fetchSpy = vi.fn();
      vi.stubGlobal('fetch', fetchSpy);

      const paramVariants = [
        { url: 'http://169.254.169.254/latest/meta-data' },
        { feedUrl: 'https://evil.com/feed.xml' },
        { feed: 'http://127.0.0.1:8000/secret' },
        { rss: 'https://attacker.tld/rss' },
        { target: 'http://10.0.0.1/internal' },
      ];

      for (const query of paramVariants) {
        expect(hasDisallowedUrlParam(query)).toBe(true);
        const res = await handleHttpNewsRequest('GET', query);
        expect(res.status).toBe(400);
        expect(res.body?.error).toBe('Custom feed URLs are not permitted.');
      }

      expect(fetchSpy).not.toHaveBeenCalled();
    });

    it('rejects non-GET/OPTIONS methods with 405 Method Not Allowed', async () => {
      const res = await handleHttpNewsRequest('POST', {});
      expect(res.status).toBe(405);
      expect(res.body?.error).toBe('Method not allowed');
    });

    it('uses only the scheduled news RPC on Vercel, with CDN cache headers', async () => {
      vi.stubEnv('VERCEL', '1');
      vi.stubEnv('VITE_SUPABASE_URL', 'https://project.supabase.co');
      vi.stubEnv('VITE_SUPABASE_ANON_KEY', 'test-anon');
      const fetchPage = vi.fn(async () => Response.json({
        fetchedAt: '2026-10-01T00:00:00Z', revision: 1, items: [],
      }));
      vi.stubGlobal('fetch', fetchPage);
      try {
        const result = await handleHttpNewsRequest('GET', {});
        expect(result.status).toBe(200);
        expect(result.body).toMatchObject({ scheduled: true, revision: 1 });
        expect(result.headers['Cache-Control']).toContain('s-maxage=30');
        expect(fetchPage).toHaveBeenCalledExactlyOnceWith(
          new URL('https://project.supabase.co/rest/v1/rpc/news_page'),
          expect.objectContaining({ method: 'POST', redirect: 'error' }),
        );
      } finally {
        vi.unstubAllGlobals();
      }
    });

    it('fetches strictly allowlisted feed URLs and strips unsafe article links in RSS XML', async () => {
      // This test targets the direct RSS adapter, not the Vercel database path.
      vi.stubEnv('VERCEL', '0');
      const allowlistedUrls = new Set(ALLOWED_RSS_FEEDS.map((f) => f.url));
      const fetchedUrls: string[] = [];

      vi.stubGlobal(
        'fetch',
        vi.fn(async (input: RequestInfo | URL) => {
          const requestedUrl = String(input);
          fetchedUrls.push(requestedUrl);
          return new Response(
            `<rss><channel>
              <item>
                <title>Malicious Item</title>
                <link>javascript:alert(1)</link>
                <description>Should be dropped</description>
              </item>
              <item>
                <title>Valid Sports Headline</title>
                <link>https://www.bbc.co.uk/sport/football/12345</link>
                <description>Match highlights</description>
              </item>
            </channel></rss>`,
            { status: 200 }
          );
        })
      );

      const res = await handleHttpNewsRequest('GET', { category: 'Sports' });
      expect(res.status).toBe(200);
      expect(fetchedUrls.length).toBeGreaterThan(0);
      for (const fetched of fetchedUrls) {
        expect(allowlistedUrls.has(fetched)).toBe(true);
      }

      const articles = (res.body?.articles || []) as Array<{ title: string; url: string }>;
      expect(articles).toHaveLength(1);
      expect(articles[0].title).toBe('Valid Sports Headline');
      expect(articles[0].url).toBe('https://www.bbc.co.uk/sport/football/12345');
    });
  });

  describe('/api/ai Input Validation & Safe Error Handling', () => {
    it('rejects oversized prompts and chat messages exceeding 10,000 characters', async () => {
      envRef.GEMINI_API_KEY = 'dummy-gemini-key';
      const fetchSpy = vi.fn();
      vi.stubGlobal('fetch', fetchSpy);

      const tooLongPrompt = 'a'.repeat(MAX_AI_PROMPT_CHARS + 1);
      const parseRes = await handleHttpAiRequest('POST', {}, '127.0.0.1', {
        action: 'parse_instruction',
        prompt: tooLongPrompt,
      });
      expect(parseRes.status).toBe(413);
      expect(parseRes.body.success).toBe(false);
      expect(parseRes.body.error).toContain('10,000');

      const chatRes = await handleHttpAiRequest('POST', {}, '127.0.0.1', {
        action: 'chat',
        messages: [{ role: 'user', content: tooLongPrompt }],
      });
      expect(chatRes.status).toBe(413);
      expect(chatRes.body.success).toBe(false);
      expect(chatRes.body.error).toContain('10,000');

      const directRes = await handleAiRequest({
        action: 'parse_instruction',
        prompt: tooLongPrompt,
      });
      expect(directRes.success).toBe(false);
      expect(directRes.error).toContain('10,000');

      expect(fetchSpy).not.toHaveBeenCalled();
    });

    it('rejects oversized raw payloads, invalid actions, invalid providers, and unsafe model paths', async () => {
      const hugeRawBody = JSON.stringify({
        action: 'chat',
        messages: [{ role: 'user', content: 'hi' }],
        padding: 'x'.repeat(MAX_AI_RAW_PAYLOAD_CHARS + 50),
      });

      const rawRes = await handleHttpAiRequest('POST', {}, '127.0.0.1', hugeRawBody);
      expect(rawRes.status).toBe(413);
      expect(rawRes.body.success).toBe(false);

      const badAction = await handleHttpAiRequest('POST', {}, '127.0.0.1', {
        action: 'execute_shell',
        prompt: 'ls',
      });
      expect(badAction.status).toBe(400);
      expect(badAction.body.success).toBe(false);

      const badModel = await handleHttpAiRequest('POST', {}, '127.0.0.1', {
        action: 'chat',
        model: '../../admin?leak=1',
        messages: [{ role: 'user', content: 'hi' }],
      });
      expect(badModel.status).toBe(400);
      expect(badModel.body.success).toBe(false);

      const badProvider = await handleHttpAiRequest('POST', {}, '127.0.0.1', {
        action: 'chat',
        provider: 'anthropic_custom',
        messages: [{ role: 'user', content: 'hi' }],
      });
      expect(badProvider.status).toBe(400);
      expect(badProvider.body.success).toBe(false);
    });

    it('returns generic errors without leaking API keys, internal URLs, or stack traces from catch blocks', async () => {
      envRef.GEMINI_API_KEY = 'SUPER_SECRET_GEMINI_KEY_VALUE';
      envRef.SUPABASE_URL = 'https://secret-internal-project.supabase.co';
      envRef.SUPABASE_ANON_KEY = 'secret-anon-key';

      // 1. Auth verification fetch failure must not leak internal URL or exception text
      vi.stubGlobal(
        'fetch',
        vi.fn(async () => {
          throw new Error('connect ETIMEDOUT https://secret-internal-project.supabase.co/auth/v1/user');
        })
      );

      const authErrRes = await handleHttpAiRequest(
        'POST',
        { authorization: 'Bearer tok-123' },
        '10.0.0.2',
        { action: 'chat', messages: [{ role: 'user', content: 'hello' }] }
      );
      expect(authErrRes.status).toBe(401);
      expect(authErrRes.body.error).toBe('Unauthorized: unable to verify session.');
      expect(authErrRes.body.error).not.toContain('ETIMEDOUT');
      expect(authErrRes.body.error).not.toContain('secret-internal-project');

      // 2. Gemini fetch throwing error containing API key must not leak key or message
      delete envRef.SUPABASE_URL;
      delete envRef.SUPABASE_ANON_KEY;

      vi.stubGlobal(
        'fetch',
        vi.fn(async () => {
          throw new Error(
            'request failed for https://generativelanguage.googleapis.com?key=SUPER_SECRET_GEMINI_KEY_VALUE'
          );
        })
      );

      const aiErrRes = await handleHttpAiRequest('POST', {}, '10.0.0.3', {
        action: 'chat',
        messages: [{ role: 'user', content: 'Summarize tasks' }],
      });
      expect(aiErrRes.status).toBe(400);
      expect(aiErrRes.body.success).toBe(false);
      expect(aiErrRes.body.error).not.toContain('SUPER_SECRET_GEMINI_KEY_VALUE');
      expect(aiErrRes.body.error).not.toContain('generativelanguage');

      // 3. Invalid JSON returned by upstream AI during parse_instruction must not leak SyntaxError message
      vi.stubGlobal(
        'fetch',
        vi.fn(async () =>
          new Response(
            JSON.stringify({ candidates: [{ content: { parts: [{ text: '{not valid json' }] } }] }),
            { status: 200 }
          )
        )
      );

      const parseErrRes = await handleHttpAiRequest('POST', {}, '10.0.0.4', {
        action: 'parse_instruction',
        prompt: 'Create a task to revise OS notes',
      });
      expect(parseErrRes.status).toBe(400);
      expect(parseErrRes.body.success).toBe(false);
      expect(parseErrRes.body.error).toBe('Failed to process AI instruction. Please try again.');
    });
  });
});
