import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import {
  handleAiRequest,
  handleHttpAiRequest,
  resetAiRateLimits,
  resolveGeminiModel,
  isValidConfiguredKey,
} from '../../api/ai';
import {
  checkAiConfig,
  testAiConnection,
  sendLiveAiChat,
  runAiPrompt,
  normalizeModelForProvider,
} from '../services/aiService';

function getRuntimeEnv(): Record<string, string | undefined> {
  return (globalThis as { process?: { env: Record<string, string | undefined> } }).process!.env;
}

describe('AI Provider Configuration, Routing, Error Handling & Fallback', () => {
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
    delete envRef.SUPABASE_URL;
    delete envRef.VITE_SUPABASE_URL;
    delete envRef.SUPABASE_ANON_KEY;
    delete envRef.VITE_SUPABASE_ANON_KEY;
    delete envRef.SUPABASE_SERVICE_ROLE_KEY;
  });

  afterEach(() => {
    for (const k of Object.keys(envRef)) {
      if (!(k in origEnv)) delete envRef[k];
    }
    Object.assign(envRef, origEnv);
    vi.restoreAllMocks();
  });

  it('normalizes legacy or retired Gemini model identifiers to supported models', () => {
    expect(resolveGeminiModel('gemini-2.0-flash')).toBe('gemini-3.5-flash-lite');
    expect(resolveGeminiModel('gemini-2.5-flash')).toBe('gemini-3.5-flash-lite');
    expect(resolveGeminiModel('gemini-1.5-flash')).toBe('gemini-3.5-flash-lite');
    expect(resolveGeminiModel('gemini-1.5-pro')).toBe('gemini-4-hydrogen');
    expect(resolveGeminiModel('gemini-3.5-flash-lite')).toBe('gemini-3.5-flash-lite');
    expect(resolveGeminiModel('gemini-3.8-flash')).toBe('gemini-3.8-flash');
    expect(resolveGeminiModel(undefined)).toBe('gemini-3.5-flash-lite');
    expect(normalizeModelForProvider('openai', 'gemini-3.5-flash-lite')).toBe('gpt-4.1-mini');
  });

  it('1. Gemini with valid credentials executes chat, summarize, parse_instruction, and test cleanly', async () => {
    envRef.GEMINI_API_KEY = 'valid-test-gemini-key';

    const requestedUrls: string[] = [];
    vi.stubGlobal(
      'fetch',
      vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
        const url = String(input);
        requestedUrls.push(url);
        const body = init?.body ? JSON.parse(String(init.body)) : {};
        const sysText = body?.systemInstruction?.parts?.[0]?.text || '';
        const replyText = sysText.includes('SINGLE JSON object')
          ? JSON.stringify({
              intent: 'create_task',
              explanation: 'Creating Python revision task.',
              needsConfirmation: false,
              actionParams: { taskTitle: 'Revise Python decorators', lifeArea: 'technical' },
            })
          : sysText.includes('Executive Summarizer')
            ? 'Summary: Key focus on backend security and tests.'
            : 'Gemini reply succeeded cleanly.';

        return new Response(
          JSON.stringify({
            candidates: [{ content: { parts: [{ text: replyText }] }, finishReason: 'STOP' }],
          }),
          { status: 200 }
        );
      })
    );

    const chatRes = await handleAiRequest({
      action: 'chat',
      provider: 'gemini',
      model: 'gemini-3.5-flash-lite',
      messages: [{ role: 'user', content: 'Hello Nova' }],
    });
    expect(chatRes.success).toBe(true);
    expect(chatRes.provider).toBe('gemini');
    expect(chatRes.model).toBe('gemini-3.5-flash-lite');
    expect(chatRes.fallbackUsed).toBe(false);
    expect(chatRes.reply).toBe('Gemini reply succeeded cleanly.');
    expect(requestedUrls[0]).toContain('/models/gemini-3.5-flash-lite:generateContent');

    const parseRes = await handleAiRequest({
      action: 'parse_instruction',
      provider: 'gemini',
      prompt: 'Create a task to revise Python decorators',
    });
    expect(parseRes.success).toBe(true);
    expect(parseRes.result?.intent).toBe('create_task');
    expect(parseRes.result?.actionParams?.taskTitle).toBe('Revise Python decorators');

    const sumRes = await handleAiRequest({
      action: 'summarize',
      provider: 'gemini',
      prompt: 'Summarize today work: fixed API routing and tests.',
    });
    expect(sumRes.success).toBe(true);
    expect(sumRes.summary).toContain('Summary:');

    const testRes = await handleAiRequest({
      action: 'test',
      provider: 'gemini',
      model: 'gemini-3.5-flash-lite',
    });
    expect(testRes.success).toBe(true);
    expect(testRes.provider).toBe('gemini');
    expect(testRes.model).toBe('gemini-3.5-flash-lite');
  });

  it('2. OpenAI with valid credentials executes chat, parse_instruction, summarize, and test cleanly', async () => {
    envRef.OPENAI_API_KEY = 'valid-test-openai-key';

    vi.stubGlobal(
      'fetch',
      vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
        const url = String(input);
        expect(url).toBe('https://api.openai.com/v1/chat/completions');
        const body = init?.body ? JSON.parse(String(init.body)) : {};
        const sysMsg = body?.messages?.[0]?.content || '';
        const text = sysMsg.includes('SINGLE JSON object')
          ? JSON.stringify({
              intent: 'create_task',
              explanation: 'Added benchmark task.',
              needsConfirmation: false,
              actionParams: { taskTitle: 'Run OpenAI benchmark', lifeArea: 'technical' },
            })
          : 'OpenAI reply succeeded cleanly.';

        return new Response(
          JSON.stringify({
            choices: [{ message: { content: text } }],
          }),
          { status: 200 }
        );
      })
    );

    const chatRes = await handleAiRequest({
      action: 'chat',
      provider: 'openai',
      model: 'gpt-4.1-mini',
      messages: [{ role: 'user', content: 'Explain circuit breakers.' }],
    });
    expect(chatRes.success).toBe(true);
    expect(chatRes.provider).toBe('openai');
    expect(chatRes.model).toBe('gpt-4.1-mini');
    expect(chatRes.fallbackUsed).toBe(false);

    const parseRes = await handleAiRequest({
      action: 'parse_instruction',
      provider: 'openai',
      model: 'gpt-4.1-mini',
      prompt: 'Create task to run OpenAI benchmark',
    });
    expect(parseRes.success).toBe(true);
    expect(parseRes.provider).toBe('openai');
    expect(parseRes.result?.actionParams?.taskTitle).toBe('Run OpenAI benchmark');

    const testRes = await handleAiRequest({
      action: 'test',
      provider: 'openai',
      model: 'gpt-4.1-mini',
    });
    expect(testRes.success).toBe(true);
    expect(testRes.provider).toBe('openai');
  });

  it('3. Missing credentials and template placeholder keys are detected clearly before execution', async () => {
    expect(isValidConfiguredKey('')).toBe(false);
    expect(isValidConfiguredKey('your-gemini-api-key')).toBe(false);
    expect(isValidConfiguredKey('your-openai-api-key')).toBe(false);
    expect(isValidConfiguredKey('dummy-gemini-key')).toBe(true);

    envRef.GEMINI_API_KEY = 'your-gemini-api-key';
    const fetchSpy = vi.fn();
    vi.stubGlobal('fetch', fetchSpy);

    const status = await handleAiRequest({ action: 'status' });
    expect(status.success).toBe(true);
    expect(status.providerConfigured).toEqual({ gemini: false, openai: false });

    const noKeysRes = await handleAiRequest({
      action: 'chat',
      provider: 'gemini',
      messages: [{ role: 'user', content: 'Hello' }],
    });
    expect(noKeysRes.success).toBe(false);
    expect(noKeysRes.errorCode).toBe('missing_key');
    expect(noKeysRes.error).toContain('GEMINI_API_KEY');
    expect(fetchSpy).not.toHaveBeenCalled();

    // Missing Gemini key while OpenAI key exists must report missing Gemini cleanly (no silent switch)
    envRef.OPENAI_API_KEY = 'valid-openai-only';
    const missingGeminiRes = await handleAiRequest({
      action: 'test',
      provider: 'gemini',
    });
    expect(missingGeminiRes.success).toBe(false);
    expect(missingGeminiRes.errorCode).toBe('missing_key');
    expect(missingGeminiRes.error).toContain('Gemini is not configured');
    expect(missingGeminiRes.providerConfigured).toEqual({ gemini: false, openai: true });
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it('4. Invalid API keys produce safe actionable errors without key leakage or redundant retries', async () => {
    envRef.GEMINI_API_KEY = 'SECRET_INVALID_GEMINI_KEY_12345';

    const fetchMock = vi.fn(async () =>
      new Response(
        JSON.stringify({
          error: {
            code: 400,
            message: 'API key not valid. Key=SECRET_INVALID_GEMINI_KEY_12345',
            status: 'INVALID_ARGUMENT',
          },
        }),
        { status: 403 }
      )
    );
    vi.stubGlobal('fetch', fetchMock);

    const res = await handleAiRequest({
      action: 'chat',
      provider: 'gemini',
      messages: [{ role: 'user', content: 'Hi' }],
    });

    expect(res.success).toBe(false);
    expect(res.errorCode).toBe('invalid_key');
    expect(res.error).toContain('Gemini API key is invalid or unauthorized');
    expect(res.error).not.toContain('SECRET_INVALID_GEMINI_KEY_12345');
    // Immediately aborts further Gemini model attempts once invalid_key is detected
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it('5. Handles provider timeouts cleanly without hanging', async () => {
    envRef.GEMINI_API_KEY = 'valid-gemini-key';

    vi.stubGlobal(
      'fetch',
      vi.fn((_input: RequestInfo | URL, init?: RequestInit) => {
        return new Promise((_resolve, reject) => {
          init?.signal?.addEventListener(
            'abort',
            () => reject(Object.assign(new Error('Aborted'), { name: 'AbortError' })),
            { once: true }
          );
        });
      })
    );

    const timeoutRes = await handleAiRequest(
      {
        action: 'chat',
        provider: 'gemini',
        messages: [{ role: 'user', content: 'Timeout test' }],
      },
      { timeoutMs: 25 }
    );

    expect(timeoutRes.success).toBe(false);
    expect(timeoutRes.errorCode).toBe('timeout');
    expect(timeoutRes.error).toContain('timed out');
  });

  it('6. Recovers across Gemini model 404s and surfaces rate limit errors clearly', async () => {
    envRef.GEMINI_API_KEY = 'valid-gemini-key';

    // Model fallback within Gemini: primary 404 -> next supported Gemini model succeeds
    vi.stubGlobal(
      'fetch',
      vi.fn(async (input: RequestInfo | URL) => {
        const url = String(input);
        if (url.includes('gemini-3.8-flash:')) {
          return new Response(JSON.stringify({ error: { message: 'Model not found' } }), { status: 404 });
        }
        return new Response(
          JSON.stringify({ candidates: [{ content: { parts: [{ text: 'Recovered via 3.5-flash-lite' }] } }] }),
          { status: 200 }
        );
      })
    );

    const modelRecoverRes = await handleAiRequest({
      action: 'chat',
      provider: 'gemini',
      model: 'gemini-3.8-flash',
      messages: [{ role: 'user', content: 'Hello' }],
    });
    expect(modelRecoverRes.success).toBe(true);
    expect(modelRecoverRes.model).toBe('gemini-3.5-flash-lite');
    expect(modelRecoverRes.fallbackUsed).toBe(false);

    // Rate limit (429) without OpenAI key returns explicit rate-limit error
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => new Response(JSON.stringify({ error: { message: 'Quota exceeded' } }), { status: 429 }))
    );

    const rateRes = await handleAiRequest({
      action: 'chat',
      provider: 'gemini',
      messages: [{ role: 'user', content: 'Hello' }],
    });
    expect(rateRes.success).toBe(false);
    expect(rateRes.errorCode).toBe('rate_limit');
    expect(rateRes.error).toContain('rate limit or quota exceeded');
  });

  it('7. Performs transparent cross-provider fallback only when secondary provider is configured, never fake-succeeding on test', async () => {
    envRef.GEMINI_API_KEY = 'gemini-key-rate-limited';
    envRef.OPENAI_API_KEY = 'openai-key-healthy';

    vi.stubGlobal(
      'fetch',
      vi.fn(async (input: RequestInfo | URL) => {
        const url = String(input);
        if (url.includes('generativelanguage.googleapis.com')) {
          return new Response(JSON.stringify({ error: { message: 'Quota exceeded' } }), { status: 429 });
        }
        return new Response(
          JSON.stringify({ choices: [{ message: { content: 'Answered via OpenAI' } }] }),
          { status: 200 }
        );
      })
    );

    // Runtime chat falls back transparently and flags fallbackUsed=true
    const fallbackChat = await handleAiRequest({
      action: 'chat',
      provider: 'gemini',
      messages: [{ role: 'user', content: 'Summarize updates' }],
    });
    expect(fallbackChat.success).toBe(true);
    expect(fallbackChat.requestedProvider).toBe('gemini');
    expect(fallbackChat.provider).toBe('openai');
    expect(fallbackChat.model).toBe('gpt-4.1-mini');
    expect(fallbackChat.fallbackUsed).toBe(true);
    expect(fallbackChat.fallbackReason).toContain('Gemini rate limit');

    // Action='test' must NOT pretend Gemini succeeded by failing over to OpenAI
    const geminiTestRes = await handleAiRequest({
      action: 'test',
      provider: 'gemini',
      model: 'gemini-3.5-flash-lite',
    });
    expect(geminiTestRes.success).toBe(false);
    expect(geminiTestRes.provider).toBe('gemini');
    expect(geminiTestRes.errorCode).toBe('rate_limit');

    // When BOTH providers fail, return explicit combined failure (never fake success)
    vi.stubGlobal(
      'fetch',
      vi.fn(async (input: RequestInfo | URL) => {
        const url = String(input);
        if (url.includes('generativelanguage.googleapis.com')) {
          return new Response(JSON.stringify({ error: { message: 'Quota exceeded' } }), { status: 429 });
        }
        return new Response(JSON.stringify({ error: { message: 'Server overloaded' } }), { status: 503 });
      })
    );

    const bothFail = await handleAiRequest({
      action: 'chat',
      provider: 'gemini',
      messages: [{ role: 'user', content: 'Hello' }],
    });
    expect(bothFail.success).toBe(false);
    expect(bothFail.error).toContain('Fallback provider (OpenAI) also failed');
  });

  it('distinguishes exhausted OpenAI billing quota from a transient 429 without leaking provider details', async () => {
    envRef.OPENAI_API_KEY = 'openai-test-key';
    delete envRef.GEMINI_API_KEY;
    vi.stubGlobal('fetch', vi.fn(async () => new Response(
      JSON.stringify({ error: { code: 'insufficient_quota', message: 'private diagnostic' } }),
      { status: 429 }
    )));
    const response = await handleAiRequest({ action: 'test', provider: 'openai' });
    expect(response.success).toBe(false);
    expect(response.errorCode).toBe('insufficient_quota');
    expect(response.error).toContain('billing');
    expect(response.error).not.toContain('private diagnostic');
  });

  it('8. Supports concurrent requests cleanly across both providers and surfaces fallback details in client helpers', async () => {
    envRef.GEMINI_API_KEY = 'gemini-ok';
    envRef.OPENAI_API_KEY = 'openai-ok';

    vi.stubGlobal(
      'fetch',
      vi.fn(async (input: RequestInfo | URL) => {
        const url = String(input);
        if (url === '/api/ai') {
          return new Response(
            JSON.stringify({
              success: true,
              provider: 'openai',
              model: 'gpt-4.1-mini',
              requestedProvider: 'gemini',
              fallbackUsed: true,
              fallbackReason: 'Gemini rate limit exceeded',
              reply: 'Client fallback response',
            }),
            { status: 200 }
          );
        }
        if (url.includes('generativelanguage.googleapis.com')) {
          return new Response(
            JSON.stringify({ candidates: [{ content: { parts: [{ text: 'OK-GEMINI' }] } }] }),
            { status: 200 }
          );
        }
        return new Response(
          JSON.stringify({ choices: [{ message: { content: 'OK-OPENAI' } }] }),
          { status: 200 }
        );
      })
    );

    const [r1, r2, r3, r4] = await Promise.all([
      handleHttpAiRequest('POST', {}, '10.0.0.10', {
        action: 'chat',
        provider: 'gemini',
        messages: [{ role: 'user', content: 'Q1' }],
      }),
      handleHttpAiRequest('POST', {}, '10.0.0.11', {
        action: 'chat',
        provider: 'openai',
        messages: [{ role: 'user', content: 'Q2' }],
      }),
      handleHttpAiRequest('POST', {}, '10.0.0.12', {
        action: 'test',
        provider: 'gemini',
      }),
      handleHttpAiRequest('POST', {}, '10.0.0.13', {
        action: 'test',
        provider: 'openai',
      }),
    ]);

    expect(r1.status).toBe(200);
    expect(r1.body.provider).toBe('gemini');
    expect(r1.body.reply).toBe('OK-GEMINI');

    expect(r2.status).toBe(200);
    expect(r2.body.provider).toBe('openai');
    expect(r2.body.reply).toBe('OK-OPENAI');

    expect(r3.status).toBe(200);
    expect(r3.body.provider).toBe('gemini');

    expect(r4.status).toBe(200);
    expect(r4.body.provider).toBe('openai');

    // Client helpers propagate provider/model/fallback metadata accurately
    const liveChat = await sendLiveAiChat(
      [{ role: 'user', content: 'Check status' }],
      [],
      undefined,
      'gemini',
      'gemini-3.5-flash-lite'
    );
    expect(liveChat.success).toBe(true);
    expect(liveChat.provider).toBe('OpenAI');
    expect(liveChat.model).toBe('gpt-4.1-mini');
    expect(liveChat.fallbackUsed).toBe(true);
    expect(liveChat.fallbackReason).toContain('Gemini rate limit');

    const promptRes = await runAiPrompt('Test inline', undefined, { provider: 'gemini' });
    expect(promptRes.success).toBe(true);
    expect(promptRes.provider).toBe('OpenAI');
    expect(promptRes.model).toBe('gpt-4.1-mini');
    expect(promptRes.fallbackUsed).toBe(true);

    // Client config & test endpoints preserve structure
    vi.stubGlobal(
      'fetch',
      vi.fn(async (_input: RequestInfo | URL, init?: RequestInit) => {
        if (!init?.method || init.method === 'GET') {
          return new Response(
            JSON.stringify({ success: true, providerConfigured: { gemini: true, openai: false } }),
            { status: 200 }
          );
        }
        return new Response(
          JSON.stringify({
            success: true,
            provider: 'gemini',
            model: 'gemini-3.5-flash-lite',
            latencyMs: 142,
            providerConfigured: { gemini: true, openai: false },
          }),
          { status: 200 }
        );
      })
    );

    const cfg = await checkAiConfig();
    expect(cfg.success).toBe(true);
    expect(cfg.providerConfigured).toEqual({ gemini: true, openai: false });

    const connTest = await testAiConnection('gemini', 'gemini-3.5-flash-lite');
    expect(connTest.success).toBe(true);
    expect(connTest.provider).toBe('gemini');
    expect(connTest.model).toBe('gemini-3.5-flash-lite');
    expect(connTest.latencyMs).toBe(142);
  });
});
