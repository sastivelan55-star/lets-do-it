import { describe, it, expect, afterEach, vi } from 'vitest';
import { ENV } from '../config/env';
import { checkAiConfig } from '../services/aiService';

describe('Client-Side Secret Exposure Guardrails', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('ENV exposes only non-secret public Supabase client fields and zero private API keys', () => {
    const keys = Object.keys(ENV);
    expect(keys).toEqual(['supabaseUrl', 'supabaseAnonKey', 'isConfigured']);

    const record = ENV as unknown as Record<string, unknown>;
    expect('openAiApiKey' in record).toBe(false);
    expect('geminiApiKey' in record).toBe(false);
    expect('serviceRoleKey' in record).toBe(false);
    expect('supabaseServiceRoleKey' in record).toBe(false);
  });

  it('checkAiConfig relies exclusively on the server /api/ai status response', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => new Response(JSON.stringify({ ok: false }), { status: 503 }))
    );

    const status = await checkAiConfig();
    expect(status.success).toBe(false);
    expect(status.providerConfigured).toEqual({ openai: false, gemini: false });
  });
});
