// Structured Frontend Logger with Automatic Secret, Token & Email Redaction

export type LogLevel = 'debug' | 'info' | 'warn' | 'error';

export interface StructuredLogEntry {
  timestamp: string;
  level: LogLevel;
  scope: string;
  message: string;
  context?: unknown;
}

const SENSITIVE_KEY_NAMES = new Set([
  'password',
  'token',
  'access_token',
  'refresh_token',
  'apikey',
  'api_key',
  'authorization',
  'secret',
  'email',
  'p256dh',
  'auth',
  'geminiapikey',
  'openaiapikey',
  'service_role_key',
  'private_key',
]);

/**
 * Redacts Bearer tokens, JWTs, API keys, URL secret parameters, and email addresses from strings.
 */
export function redactSensitiveValue(input: unknown): string {
  if (input === null || input === undefined) return '';
  const text = typeof input === 'string' ? input : String(input);
  if (!text) return '';
  return text
    .replace(
      /Bearer\s+([A-Za-z0-9\-_=]+\.[A-Za-z0-9\-_=]+\.?[A-Za-z0-9\-_.+/=]*)/gi,
      'Bearer [REDACTED_TOKEN]'
    )
    .replace(/Bearer\s+\S+/gi, 'Bearer [REDACTED_TOKEN]')
    .replace(/eyJ[A-Za-z0-9\-_=]+\.[A-Za-z0-9\-_=]+\.?[A-Za-z0-9\-_.+/=]*/g, '[REDACTED_JWT]')
    .replace(/\bAIza[A-Za-z0-9_-]{16,}\b/g, '[REDACTED_API_KEY]')
    .replace(/\bsk-(?:proj-)?[A-Za-z0-9_-]{16,}\b/g, '[REDACTED_API_KEY]')
    .replace(/sb_publishable_[A-Za-z0-9_-]+/g, 'sb_publishable_[REDACTED]')
    .replace(/sb_secret_[A-Za-z0-9_-]+/g, 'sb_secret_[REDACTED]')
    .replace(/([?&](?:key|apikey|token|access_token|refresh_token|secret)=)[^&\s]+/gi, '$1[REDACTED]')
    .replace(/[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/g, '[REDACTED_EMAIL]');
}

/**
 * Recursively strips/redacts sensitive keys and string values from arbitrary objects before logging.
 */
export function redactObject(value: unknown, depth = 0): unknown {
  if (depth > 5) return '[TRUNCATED]';
  if (value === null || value === undefined) return value;
  if (typeof value === 'string') return redactSensitiveValue(value);
  if (typeof value === 'number' || typeof value === 'boolean') return value;

  if (value instanceof Error) {
    return {
      name: value.name,
      message: redactSensitiveValue(value.message || ''),
    };
  }

  if (Array.isArray(value)) {
    return value.slice(0, 50).map((item) => redactObject(item, depth + 1));
  }

  if (typeof value === 'object') {
    const out: Record<string, unknown> = {};
    for (const [key, val] of Object.entries(value as Record<string, unknown>)) {
      const normalized = key.toLowerCase().replace(/[^a-z0-9_]/g, '');
      if (SENSITIVE_KEY_NAMES.has(normalized) || SENSITIVE_KEY_NAMES.has(key.toLowerCase())) {
        out[key] = '[REDACTED]';
      } else {
        out[key] = redactObject(val, depth + 1);
      }
    }
    return out;
  }

  return redactSensitiveValue(String(value));
}

function buildEntry(level: LogLevel, scope: string, rawMessage: unknown, context?: unknown): StructuredLogEntry {
  const rawStr =
    typeof rawMessage === 'string'
      ? rawMessage
      : rawMessage instanceof Error
        ? rawMessage.message || rawMessage.name
        : (() => {
            try {
              return JSON.stringify(rawMessage);
            } catch {
              return String(rawMessage);
            }
          })();

  const entry: StructuredLogEntry = {
    timestamp: new Date().toISOString(),
    level,
    scope: redactSensitiveValue(scope),
    message: redactSensitiveValue(rawStr),
  };

  if (context !== undefined) {
    entry.context = redactObject(context);
  }
  return entry;
}

export const logger = {
  debug(scope: string, message: unknown, context?: unknown): StructuredLogEntry {
    const entry = buildEntry('debug', scope, message, context);
    console.debug(`[Orbit:${entry.scope}]`, entry);
    return entry;
  },

  info(scope: string, message: unknown, context?: unknown): StructuredLogEntry {
    const entry = buildEntry('info', scope, message, context);
    console.info(`[Orbit:${entry.scope}]`, entry);
    return entry;
  },

  warn(scope: string, message: unknown, context?: unknown): StructuredLogEntry {
    const entry = buildEntry('warn', scope, message, context);
    console.warn(`[Orbit:${entry.scope}]`, entry);
    return entry;
  },

  error(scope: string, messageOrErr: unknown, context?: unknown): StructuredLogEntry {
    const entry = buildEntry('error', scope, messageOrErr, context);
    console.error(`[Orbit:${entry.scope}]`, entry);
    return entry;
  },
};
