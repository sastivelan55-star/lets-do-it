export const EXPLICIT_ALLOWED_ORIGINS = [
  'http://localhost:5173',
  'https://lets-do-it-cr4w.vercel.app',
] as const;

const ALLOWED_ORIGIN_SET = new Set<string>(EXPLICIT_ALLOWED_ORIGINS);

export function extractRequestOrigin(
  headers?: Record<string, string | string[] | undefined>
): string | undefined {
  if (!headers) return undefined;
  for (const [key, value] of Object.entries(headers)) {
    if (key.toLowerCase() === 'origin') {
      const first = Array.isArray(value) ? value[0] : value;
      return typeof first === 'string' ? first : undefined;
    }
  }
  return undefined;
}

export function resolveAllowedCorsOrigin(origin?: string): string | null {
  if (!origin || typeof origin !== 'string') return null;
  const normalized = origin.trim();
  if (!normalized || normalized === '*') return null;
  return ALLOWED_ORIGIN_SET.has(normalized) ? normalized : null;
}

export function buildCorsHeaders(
  headers?: Record<string, string | string[] | undefined>,
  allowedMethods = 'GET, POST, OPTIONS'
): {
  origin: string | undefined;
  allowedOrigin: string | null;
  isDisallowedOrigin: boolean;
  corsHeaders: Record<string, string>;
} {
  const origin = extractRequestOrigin(headers)?.trim();
  const allowedOrigin = resolveAllowedCorsOrigin(origin);
  const isDisallowedOrigin = Boolean(origin && !allowedOrigin);

  const corsHeaders: Record<string, string> = {
    'Access-Control-Allow-Methods': allowedMethods,
    'Access-Control-Allow-Headers': 'Content-Type, Authorization',
    Vary: 'Origin',
  };

  if (allowedOrigin) {
    corsHeaders['Access-Control-Allow-Origin'] = allowedOrigin;
  }

  return {
    origin,
    allowedOrigin,
    isDisallowedOrigin,
    corsHeaders,
  };
}

export function applyCorsToNodeResponse(
  req: { method?: string; headers?: Record<string, string | string[] | undefined> } | undefined,
  res: {
    setHeader?: (key: string, value: string) => void;
    status?: (code: number) => {
      end?: () => unknown;
      json?: (body: unknown) => unknown;
    };
  },
  allowedMethods = 'GET, POST, OPTIONS'
): { handled: boolean; isDisallowedOrigin: boolean } {
  const { isDisallowedOrigin, corsHeaders } = buildCorsHeaders(req?.headers, allowedMethods);

  if (typeof res?.setHeader === 'function') {
    for (const [key, value] of Object.entries(corsHeaders)) {
      res.setHeader(key, value);
    }
  }

  if (req?.method === 'OPTIONS') {
    if (typeof res?.status === 'function') {
      const chain = res.status(204);
      if (typeof chain?.end === 'function') {
        chain.end();
      } else if (typeof chain?.json === 'function') {
        chain.json({ ok: true });
      }
    }
    return { handled: true, isDisallowedOrigin };
  }

  if (isDisallowedOrigin) {
    if (typeof res?.status === 'function') {
      res.status(403).json?.({ error: 'Forbidden: origin not allowed by CORS policy.' });
    }
    return { handled: true, isDisallowedOrigin };
  }

  return { handled: false, isDisallowedOrigin };
}
