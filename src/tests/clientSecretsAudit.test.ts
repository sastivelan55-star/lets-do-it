import fs from 'node:fs';
import path from 'node:path';
import { describe, it, expect, afterEach, vi } from 'vitest';
import { ENV } from '../config/env';
import { checkAiConfig } from '../services/aiService';
import { handleAiRequest } from '../../api/ai';

function collectClientFiles(dir: string, acc: string[] = []): string[] {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      if (entry.name === 'tests') continue;
      collectClientFiles(full, acc);
    } else if (/\.(ts|tsx|js|jsx|html)$/.test(entry.name)) {
      acc.push(full);
    }
  }
  return acc;
}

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

  it('src/, index.html, and vite.config.ts contain zero VITE_-prefixed private keys, process.env reads, or hardcoded secrets', () => {
    const rootDir = path.resolve(import.meta.dirname, '../..');
    const files = [
      ...collectClientFiles(path.join(rootDir, 'src')),
      path.join(rootDir, 'index.html'),
      path.join(rootDir, 'vite.config.ts'),
    ];

    const forbiddenPatterns: RegExp[] = [
      /VITE_(GEMINI|OPENAI|ANTHROPIC|GUARDIAN|CURRENTS|NEWSDATA)_API_KEY/,
      /VITE_SUPABASE_SERVICE_ROLE_KEY/,
      /VITE_VAPID_PRIVATE_KEY/,
      /VITE_(CRON_SECRET|NOTIFICATION_SIGNING_SECRET)/,
      /import\.meta\.env\.[A-Z0-9_]*(SERVICE_ROLE|PRIVATE_KEY|SECRET|GEMINI_API_KEY|OPENAI_API_KEY)/,
      /AIza[0-9A-Za-z_-]{35}/,
      /sb_secret_[A-Za-z0-9_-]{12,}/,
      /sk-proj-[A-Za-z0-9_-]{20,}/,
    ];

    const clientRuntimeForbidden: RegExp[] = [
      /\bprocess\.env\b/,
      /SUPABASE_SERVICE_ROLE_KEY/,
    ];

    for (const filePath of files) {
      const content = fs.readFileSync(filePath, 'utf8');
      for (const pattern of forbiddenPatterns) {
        expect(content, `${path.relative(rootDir, filePath)} matched ${pattern}`).not.toMatch(pattern);
      }
      if (filePath.startsWith(path.join(rootDir, 'src')) || filePath === path.join(rootDir, 'index.html')) {
        for (const pattern of clientRuntimeForbidden) {
          expect(content, `${path.relative(rootDir, filePath)} matched ${pattern}`).not.toMatch(pattern);
        }
      }
    }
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

  it('server /api/ai ignores VITE_-prefixed AI keys and only accepts server-only GEMINI_API_KEY / OPENAI_API_KEY', async () => {
    const env = (globalThis as { process?: { env: Record<string, string | undefined> } }).process!.env;
    const origGemini = env.GEMINI_API_KEY;
    const origOpenai = env.OPENAI_API_KEY;
    const origViteGemini = env.VITE_GEMINI_API_KEY;
    const origViteOpenai = env.VITE_OPENAI_API_KEY;

    try {
      delete env.GEMINI_API_KEY;
      delete env.OPENAI_API_KEY;
      env.VITE_GEMINI_API_KEY = 'should-never-be-read-from-vite-prefix';
      env.VITE_OPENAI_API_KEY = 'should-never-be-read-from-vite-prefix';

      const status = await handleAiRequest({ action: 'status' });
      expect(status.success).toBe(true);
      expect(status.providerConfigured).toEqual({ gemini: false, openai: false });
    } finally {
      if (origGemini === undefined) delete env.GEMINI_API_KEY; else env.GEMINI_API_KEY = origGemini;
      if (origOpenai === undefined) delete env.OPENAI_API_KEY; else env.OPENAI_API_KEY = origOpenai;
      if (origViteGemini === undefined) delete env.VITE_GEMINI_API_KEY; else env.VITE_GEMINI_API_KEY = origViteGemini;
      if (origViteOpenai === undefined) delete env.VITE_OPENAI_API_KEY; else env.VITE_OPENAI_API_KEY = origViteOpenai;
    }
  });

  it('root and news-backend .gitignore ignore env files and private key material while .env.example files contain placeholders only', () => {
    const rootDir = path.resolve(import.meta.dirname, '../..');
    const rootIgnore = fs.readFileSync(path.join(rootDir, '.gitignore'), 'utf8');
    const backendIgnore = fs.readFileSync(path.join(rootDir, 'news-backend', '.gitignore'), 'utf8');

    for (const rule of ['.env', '.env.local', '.env.*.local', '*.pem', '*.key']) {
      expect(rootIgnore).toContain(rule);
      expect(backendIgnore).toContain(rule);
    }

    const rootEnvExample = fs.readFileSync(path.join(rootDir, '.env.example'), 'utf8');
    for (const requiredKey of [
      'VITE_SUPABASE_URL=',
      'VITE_SUPABASE_ANON_KEY=',
      'GEMINI_API_KEY=',
      'OPENAI_API_KEY=',
    ]) {
      expect(rootEnvExample).toContain(requiredKey);
    }

    const backendEnvExample = fs.readFileSync(path.join(rootDir, 'news-backend', '.env.example'), 'utf8');
    for (const envContent of [rootEnvExample, backendEnvExample]) {
      expect(envContent).not.toMatch(/AIza[0-9A-Za-z_-]{20,}/);
      expect(envContent).not.toMatch(/sk-[A-Za-z0-9_-]{20,}/);
      expect(envContent).not.toMatch(/sb_secret_[A-Za-z0-9_-]{8,}/);
      expect(envContent).not.toContain('eyJhbGci');
    }
  });
});
