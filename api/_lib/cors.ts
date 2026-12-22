export const EXPLICIT_ALLOWED_ORIGINS = [
  'http://localhost:5173',
  'https://lets-do-it-cr4w.vercel.app',
] as const;

function getRuntimeEnv(): Record<string, string | undefined> {
  return (globalThis as { process?: { env?: Record<string, string | undefined> } }).process?.env || {};
}

function normalizeHttpsOrigin(value: string | undefined): string | null {
  if (!value) return null;
  try {
    const parsed = new URL(value.trim());
    return parsed.protocol === 'https:' && !parsed.username && !parsed.password
      ? parsed.origin
      : null;
  } catch {
    return null;
  }
}

/**
 * Accept only known local origins plus the active Vercel deployment and
 * explicitly configured production domains. This keeps preview deployments
 * functional without turning CORS into a wildcard allowlist.
 */
export function getAllowedCorsOrigins(): Set<string> {
  const env = getRuntimeEnv();
  const configuredOrigins = (env.APP_ORIGIN || '')
    .split(',')
    .map(normalizeHttpsOrigin)
    .filter((origin): origin is string => Boolean(origin));
  const vercelOrigin = env.VERCEL_URL ? normalizeHttpsOrigin(`https://${env.VERCEL_URL}`) : null;

  return new Set([
    ...EXPLICIT_ALLOWED_ORIGINS,
    ...configuredOrigins,
    ...(vercelOrigin ? [vercelOrigin] : []),
  ]);
}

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
  return getAllowedCorsOrigins().has(normalized) ? normalized : null;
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
