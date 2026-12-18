import { buildCorsHeaders } from './_lib/cors.js';
import { ALLOWED_RSS_FEEDS } from './news.js';

const PLACEHOLDER_PATTERNS = [
  'your-gemini-api-key',
  'your-openai-api-key',
  'your-api-key',
  'your-project',
  'example-api-key',
  'replace-with',
  'changeme',
];

function hasConfiguredValue(value: string | undefined): boolean {
  if (!value) return false;
  const trimmed = value.trim();
  if (!trimmed) return false;
  const lower = trimmed.toLowerCase();
  return !PLACEHOLDER_PATTERNS.some((pattern) => lower.includes(pattern));
}

function getRuntimeEnv(): Record<string, string | undefined> {
  return (globalThis as { process?: { env?: Record<string, string | undefined> } }).process?.env || {};
}

export async function handleHttpHealthRequest(
  method: string | undefined,
  headers?: Record<string, string | string[] | undefined>
): Promise<{
  status: number;
  headers: Record<string, string>;
  body: Record<string, unknown> | null;
}> {
  const { isDisallowedOrigin, corsHeaders } = buildCorsHeaders(headers, 'GET, OPTIONS');

  if (method === 'OPTIONS') {
    return { status: 204, headers: corsHeaders, body: null };
  }

  if (isDisallowedOrigin) {
    return {
      status: 403,
      headers: { ...corsHeaders, 'Content-Type': 'application/json', 'Cache-Control': 'no-store' },
      body: { status: 'forbidden', error: 'Forbidden: origin not allowed by CORS policy.' },
    };
  }

  if (method !== 'GET') {
    return {
      status: 405,
      headers: { ...corsHeaders, 'Content-Type': 'application/json', 'Cache-Control': 'no-store' },
      body: { status: 'error', error: 'Method not allowed' },
    };
  }

  const env = getRuntimeEnv();
  const supabaseUrl = env.SUPABASE_URL || env.VITE_SUPABASE_URL;
  const supabaseKey = env.SUPABASE_ANON_KEY || env.VITE_SUPABASE_ANON_KEY || env.SUPABASE_SERVICE_ROLE_KEY;
  const supabaseReady = hasConfiguredValue(supabaseUrl) && hasConfiguredValue(supabaseKey);
  const geminiReady = hasConfiguredValue(env.GEMINI_API_KEY);
  const openaiReady = hasConfiguredValue(env.OPENAI_API_KEY);
  const pythonNewsConfigured = hasConfiguredValue(env.VITE_NEWS_API_URL || env.NEWS_BACKEND_URL);

  const integrations = {
    supabase: {
      configured: supabaseReady,
      status: supabaseReady ? 'ready' : 'unconfigured',
    },
    gemini: {
      configured: geminiReady,
      status: geminiReady ? 'ready' : 'unconfigured',
    },
    openai: {
      configured: openaiReady,
      status: openaiReady ? 'ready' : 'unconfigured',
    },
    news: {
      configured: true,
      status: 'ready',
      feedCount: ALLOWED_RSS_FEEDS.length,
      pythonBackendConfigured: pythonNewsConfigured,
    },
  };

  const overallStatus = supabaseReady && (geminiReady || openaiReady) ? 'ok' : 'degraded';

  return {
    status: 200,
    headers: {
      ...corsHeaders,
      'Content-Type': 'application/json',
      'Cache-Control': 'no-store',
    },
    body: {
      status: overallStatus,
      service: 'life-os-api',
      version: '2.0.0',
      timestamp: new Date().toISOString(),
      uptimeSeconds:
        typeof process !== 'undefined' && typeof process.uptime === 'function'
          ? Math.floor(process.uptime())
          : 0,
      integrations,
    },
  };
}

export default async function handler(req: any, res: any) {
  try {
    const response = await handleHttpHealthRequest(req?.method, req?.headers);
    if (typeof res.setHeader === 'function') {
      for (const [k, v] of Object.entries(response.headers)) {
        res.setHeader(k, v);
      }
    }
    if (response.body === null) {
      return res.status(response.status).end();
    }
    return res.status(response.status).json(response.body);
  } catch {
    return res.status(500).json({ status: 'error', error: 'Health check unavailable.' });
  }
}
