import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { handleAiRequest, resetAiRateLimits } from '../../api/ai';
import { testAiConnection } from '../services/aiService';
import { DEFAULT_APPEARANCE, type ThemeSwitchStyle } from '../types';

function getRuntimeEnv(): Record<string, string | undefined> {
  return (globalThis as { process?: { env: Record<string, string | undefined> } }).process!.env;
}

describe('Nova End-to-End Reliability & Regression Suite', () => {
  const envRef = getRuntimeEnv();
  const origEnv = { ...envRef };

  beforeEach(() => {
    resetAiRateLimits();
    for (const k of Object.keys(envRef)) {
      if (!(k in origEnv)) delete envRef[k];
    }
    Object.assign(envRef, origEnv);
    delete envRef.GEMINI_API_KEY;
    delete envRef.OPENAI_API_KEY;
  });

  afterEach(() => {
    for (const k of Object.keys(envRef)) {
      if (!(k in origEnv)) delete envRef[k];
    }
    Object.assign(envRef, origEnv);
    vi.restoreAllMocks();
  });

  it('injects newsContext and workspace grounding rules into Gemini chat requests', async () => {
    envRef.GEMINI_API_KEY = 'valid-gemini-key';
    let capturedPayload: any = null;

    vi.stubGlobal(
      'fetch',
      vi.fn(async (_input: RequestInfo | URL, init?: RequestInit) => {
        capturedPayload = init?.body ? JSON.parse(String(init.body)) : null;
        return new Response(
          JSON.stringify({ candidates: [{ content: { parts: [{ text: 'Grounded response' }] } }] }),
          { status: 200 }
        );
      })
    );

    const res = await handleAiRequest({
      action: 'chat',
      provider: 'gemini',
      model: 'gemini-3.5-flash-lite',
      messages: [
        { role: 'user', content: 'Summarize today news' },
      ],
      newsContext: [
        {
          id: 'art-1',
          title: 'ISRO Launches New Satellite',
          source: 'The Hindu',
          publishedAt: '2026-12-08',
          description: 'ISRO successfully placed the satellite into orbit.',
          url: 'https://www.thehindu.com/sci-tech/science/isro-launch',
        },
      ],
    });

    expect(res.success).toBe(true);
    const sysText = capturedPayload?.systemInstruction?.parts?.[0]?.text || '';
    expect(sysText).toContain('ISRO Launches New Satellite');
    expect(sysText).toContain('The Hindu');
    expect(sysText).toContain('2026-12-08');
  });

  it('testAiConnection surfaces 401 and 429 errors without masking failure', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => new Response(JSON.stringify({ error: 'Unauthorized' }), { status: 401 }))
    );
    const unauth = await testAiConnection('gemini', 'gemini-3.5-flash-lite');
    expect(unauth.success).toBe(false);
    expect(unauth.error).toContain('Unauthorized');

    vi.stubGlobal(
      'fetch',
      vi.fn(async () => new Response(JSON.stringify({}), { status: 429 }))
    );
    const rateLimited = await testAiConnection('openai', 'gpt-4.1-mini');
    expect(rateLimited.success).toBe(false);
    expect(rateLimited.error).toContain('Rate limit');
  });

  it('preserves default celestial theme switch style configuration', () => {
    const allowed: ThemeSwitchStyle[] = ['earth', 'galaxy', 'constellation'];
    expect(allowed).toContain(DEFAULT_APPEARANCE.themeSwitchStyle);
    expect(DEFAULT_APPEARANCE.themeSwitchStyle).toBe('earth');
  });
});
