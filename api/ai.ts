// Serverless API route for Life OS & NewsPro AI Task & Chat Execution
// Works in Vercel Serverless Functions and local Vite dev middleware

export interface AiTaskAction {
  intent: 'create_task' | 'edit_task' | 'assign_task' | 'add_subtasks' | 'reschedule_tasks' | 'summarize_progress' | 'clarify';
  explanation: string;
  needsConfirmation?: boolean;
  confirmationMessage?: string;
  clarificationQuestion?: string;
  actionParams?: {
    taskTitle?: string;
    description?: string;
    lifeArea?: string;
    dueDate?: string;
    priority?: 'low' | 'medium' | 'high' | 'critical';
    targetTaskId?: string;
    targetMonth?: number;
    targetProjectId?: string;
    subtasks?: string[];
    rescheduleDate?: string;
    taskIds?: string[];
    summaryText?: string;
  };
}

export interface ChatMessage {
  role: 'user' | 'assistant' | 'system';
  content: string;
}

export interface NewsContextItem {
  id: string;
  title: string;
  description: string;
  content?: string;
  category?: string;
  source?: string;
  publishedAt?: string;
  url?: string;
}

export type AiProviderName = 'openai' | 'gemini';
export type AiProviderErrorCode =
  | 'missing_key'
  | 'invalid_key'
  | 'rate_limit'
  | 'timeout'
  | 'model_not_found'
  | 'provider_error'
  | 'network_error'
  | 'parse_error';

export interface AiApiRequest {
  action: 'status' | 'test' | 'parse_instruction' | 'summarize' | 'chat';
  provider?: AiProviderName;
  model?: string;
  allowFallback?: boolean;
  prompt?: string;
  messages?: ChatMessage[];
  newsContext?: NewsContextItem[];
  context?: {
    today: string;
    tasks?: Array<{ id: string; title: string; lifeArea: string; dueDate: string; priority: string; status: string; roadmapMonth?: number }>;
    areas?: Array<{ id: string; name: string }>;
    projects?: Array<{ id: string; name: string }>;
  };
}

export interface AiApiResponse {
  success: boolean;
  provider?: AiProviderName;
  model?: string;
  requestedProvider?: AiProviderName;
  fallbackUsed?: boolean;
  fallbackReason?: string;
  latencyMs?: number;
  errorCode?: AiProviderErrorCode;
  providerConfigured?: {
    openai: boolean;
    gemini: boolean;
  };
  result?: AiTaskAction;
  summary?: string;
  message?: ChatMessage;
  reply?: string;
  error?: string;
}

const SYSTEM_PROMPT = `You are Life OS AI Task Assistant, a precise, structured personal execution assistant.
Your job is to understand natural language instructions from the user and output a SINGLE JSON object with strict parameters for task management actions.

Current date context: {TODAY}

Available life planning areas:
{AREAS}

Available projects:
{PROJECTS}

Existing tasks sample:
{TASKS}

Rules:
1. Output ONLY valid JSON matching this schema:
{
  "intent": "create_task" | "edit_task" | "assign_task" | "add_subtasks" | "reschedule_tasks" | "summarize_progress" | "clarify",
  "explanation": "Clear, friendly sentence describing what will be done",
  "needsConfirmation": boolean,
  "confirmationMessage": "string if needsConfirmation is true",
  "clarificationQuestion": "string if instruction is ambiguous",
  "actionParams": {
    "taskTitle": "string",
    "description": "string",
    "lifeArea": "technical" | "communication" | "career" | "creativity" | "health" | custom area id,
    "dueDate": "YYYY-MM-DD",
    "priority": "low" | "medium" | "high" | "critical",
    "targetTaskId": "id if matching an existing task",
    "targetMonth": integer 1-8 if assigned to roadmap,
    "targetProjectId": "project id if linked to project",
    "subtasks": ["subtask title 1", "subtask title 2"],
    "rescheduleDate": "YYYY-MM-DD",
    "taskIds": ["id1", "id2"]
  }
}
2. Never output markdown fences. Output pure JSON only.
3. For destructive or bulk actions, always set "needsConfirmation": true with a helpful confirmationMessage.
4. If instruction is ambiguous, set "intent": "clarify" with "clarificationQuestion".
5. Match the closest lifeArea from the available areas. Default to "technical" if coding/DSA related.
6. Calculate dates accurately relative to {TODAY}.`;

export const AI_PROVIDER_TIMEOUT_MS = 18_000;
export const GEMINI_DEFAULT_MODEL = 'gemini-3.5-flash-lite';
export const GEMINI_FALLBACK_MODELS = [
  'gemini-3.5-flash-lite',
  'gemini-3.8-flash',
  'gemini-4-hydrogen',
  'gemini-2.5-flash-lite',
] as const;

export const OPENAI_DEFAULT_MODEL = 'gpt-4.1-mini';
export const OPENAI_FALLBACK_MODELS = ['gpt-4.1-mini', 'gpt-4o-mini'] as const;

const GEMINI_MODEL_ALIASES: Record<string, string> = {
  'gemini-2.0-flash': 'gemini-3.5-flash-lite',
  'gemini-2.5-flash': 'gemini-3.5-flash-lite',
  'gemini-2.5-flash-lite': 'gemini-3.5-flash-lite',
  'gemini-2.5-pro': 'gemini-4-hydrogen',
  'gemini-1.5-flash': 'gemini-3.5-flash-lite',
  'gemini-1.5-flash-latest': 'gemini-3.5-flash-lite',
  'gemini-1.5-pro': 'gemini-4-hydrogen',
};

const PLACEHOLDER_KEY_PATTERNS = [
  'your-gemini-api-key',
  'your-openai-api-key',
  'your-api-key',
  'example-api-key',
  'replace-with',
  'changeme',
];

export function isValidConfiguredKey(value: string | undefined): boolean {
  if (!value) return false;
  const trimmed = value.trim();
  if (!trimmed) return false;
  const lower = trimmed.toLowerCase();
  return !PLACEHOLDER_KEY_PATTERNS.some((pattern) => lower.includes(pattern));
}

export function resolveGeminiModel(requestedModel?: string): string {
  const cleaned = requestedModel?.trim();
  if (!cleaned || !cleaned.startsWith('gemini-')) {
    return GEMINI_DEFAULT_MODEL;
  }
  return GEMINI_MODEL_ALIASES[cleaned] || cleaned;
}

export function resolveOpenAiModel(requestedModel?: string): string {
  const cleaned = requestedModel?.trim();
  if (!cleaned || cleaned.startsWith('gemini-')) {
    return OPENAI_DEFAULT_MODEL;
  }
  return cleaned;
}

interface ProviderCallResult {
  success: boolean;
  text?: string;
  model?: string;
  errorCode?: AiProviderErrorCode;
  error?: string;
}

function logServerAiDiagnostic(
  provider: AiProviderName,
  model: string,
  errorCode: AiProviderErrorCode,
  httpStatus?: number
): void {
  try {
    console.error(
      `[api/ai] provider=${provider} model=${model} category=${errorCode}${httpStatus ? ` status=${httpStatus}` : ''}`
    );
  } catch {
    // Logging must never throw
  }
}

async function fetchWithTimeout(
  url: string,
  init: RequestInit,
  timeoutMs: number
): Promise<Response> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(url, {
      ...init,
      signal: controller.signal,
    });
  } finally {
    clearTimeout(timer);
  }
}

// Helper to execute Gemini generateContent with valid fallback models & explicit error classification
async function callGeminiApi(
  geminiKey: string,
  systemInstruction: string,
  userPrompt: string,
  preferredModel?: string,
  options?: { maxOutputTokens?: number; timeoutMs?: number; allowModelFallback?: boolean }
): Promise<ProviderCallResult> {
  const primaryModel = resolveGeminiModel(preferredModel);
  const candidateList =
    options?.allowModelFallback === false
      ? [primaryModel]
      : [primaryModel, ...GEMINI_FALLBACK_MODELS].filter(
          (model, idx, arr) => arr.indexOf(model) === idx
        );

  const timeoutMs = options?.timeoutMs ?? AI_PROVIDER_TIMEOUT_MS;
  const maxOutputTokens = options?.maxOutputTokens ?? 2000;

  let lastErrorCode: AiProviderErrorCode = 'provider_error';
  let lastError = 'Gemini service is temporarily unavailable. Please try again.';

  for (const model of candidateList) {
    try {
      const safeModel = encodeURIComponent(model);
      const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${safeModel}:generateContent?key=${geminiKey}`;
      const basePayload = {
        systemInstruction: { parts: [{ text: systemInstruction }] },
        contents: [{ parts: [{ text: userPrompt }] }],
        generationConfig: {
          temperature: 0.7,
          maxOutputTokens,
        },
      };
      const useGrounding =
        systemInstruction.includes('LIVE DATE & REAL-TIME GROUNDING') &&
        !model.startsWith('gemini-1.');
      const requestBody = useGrounding
        ? { ...basePayload, tools: [{ google_search: {} }] }
        : basePayload;

      let res = await fetchWithTimeout(
        endpoint,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(requestBody),
        },
        timeoutMs
      );

      let errBodyText = '';
      if (!res.ok && useGrounding) {
        errBodyText = await res.text().catch(() => '');
        const lowerErr = errBodyText.toLowerCase();
        if (res.status === 400 && (lowerErr.includes('tool') || lowerErr.includes('search'))) {
          res = await fetchWithTimeout(
            endpoint,
            {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify(basePayload),
            },
            timeoutMs
          );
          errBodyText = '';
        }
      }

      if (res.ok) {
        const data = (await res.json().catch(() => null)) as any;
        if (!data) {
          logServerAiDiagnostic('gemini', model, 'parse_error', res.status);
          lastErrorCode = 'parse_error';
          lastError = 'Gemini returned an unreadable response. Please try again.';
          continue;
        }
        const candidate = data?.candidates?.[0];
        const parts = candidate?.content?.parts || [];
        const text = parts.map((p: any) => p?.text || '').join('').trim();
        if (text) {
          return { success: true, text, model };
        }
        const finishReason = String(candidate?.finishReason || '');
        logServerAiDiagnostic('gemini', model, 'provider_error', res.status);
        lastErrorCode = 'provider_error';
        lastError =
          finishReason === 'SAFETY' || finishReason === 'RECITATION'
            ? 'Gemini filtered this response for safety policy reasons. Please rephrase your prompt.'
            : 'Gemini returned an empty response. Please try again.';
        continue;
      }

      const rawError = errBodyText || (await res.text().catch(() => ''));
      const lowerMsg = rawError.toLowerCase();

      if (
        res.status === 401 ||
        res.status === 403 ||
        lowerMsg.includes('api_key_invalid') ||
        lowerMsg.includes('api key not valid') ||
        lowerMsg.includes('permission_denied')
      ) {
        logServerAiDiagnostic('gemini', model, 'invalid_key', res.status);
        return {
          success: false,
          model,
          errorCode: 'invalid_key',
          error: 'Gemini API key is invalid or unauthorized. Verify GEMINI_API_KEY in AI Settings or server configuration.',
        };
      }

      if (
        res.status === 429 ||
        lowerMsg.includes('quota') ||
        lowerMsg.includes('resource_exhausted') ||
        lowerMsg.includes('rate limit')
      ) {
        logServerAiDiagnostic('gemini', model, 'rate_limit', res.status);
        return {
          success: false,
          model,
          errorCode: 'rate_limit',
          error: 'Gemini rate limit or quota exceeded. Please try again shortly or switch to OpenAI in AI Settings.',
        };
      }

      if (res.status === 404 || lowerMsg.includes('not found') || lowerMsg.includes('is not supported for')) {
        logServerAiDiagnostic('gemini', model, 'model_not_found', res.status);
        lastErrorCode = 'model_not_found';
        lastError = 'Configured Gemini model is unavailable. Select a supported Gemini model in AI Settings.';
        continue;
      }

      logServerAiDiagnostic('gemini', model, 'provider_error', res.status);
      lastErrorCode = 'provider_error';
      lastError = 'Gemini service returned an error response. Please try again.';
    } catch (err: unknown) {
      if (err instanceof Error && err.name === 'AbortError') {
        logServerAiDiagnostic('gemini', model, 'timeout');
        return {
          success: false,
          model,
          errorCode: 'timeout',
          error: 'Gemini request timed out. Please try again.',
        };
      }
      logServerAiDiagnostic('gemini', model, 'network_error');
      lastErrorCode = 'network_error';
      lastError = 'Unable to reach Gemini right now. Please try again.';
    }
  }

  return { success: false, errorCode: lastErrorCode, error: lastError };
}

async function callOpenAiApi(
  openaiKey: string,
  systemInstruction: string,
  messages: ChatMessage[],
  preferredModel?: string,
  options?: { maxTokens?: number; timeoutMs?: number; allowModelFallback?: boolean }
): Promise<ProviderCallResult> {
  const primaryModel = resolveOpenAiModel(preferredModel);
  const candidateList =
    options?.allowModelFallback === false
      ? [primaryModel]
      : [primaryModel, ...OPENAI_FALLBACK_MODELS].filter(
          (model, idx, arr) => arr.indexOf(model) === idx
        );

  const timeoutMs = options?.timeoutMs ?? AI_PROVIDER_TIMEOUT_MS;
  const maxTokens = options?.maxTokens ?? 1500;

  let lastErrorCode: AiProviderErrorCode = 'provider_error';
  let lastError = 'OpenAI service is temporarily unavailable. Please try again.';

  for (const model of candidateList) {
    try {
      const res = await fetchWithTimeout(
        'https://api.openai.com/v1/chat/completions',
        {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${openaiKey}`,
          },
          body: JSON.stringify({
            model,
            messages: [
              { role: 'system', content: systemInstruction },
              ...messages.map((m) => ({ role: m.role, content: m.content })),
            ],
            temperature: 0.7,
            max_tokens: maxTokens,
          }),
        },
        timeoutMs
      );

      if (res.ok) {
        const data = (await res.json().catch(() => null)) as any;
        const text = String(data?.choices?.[0]?.message?.content || '').trim();
        if (text) {
          return { success: true, text, model };
        }
        logServerAiDiagnostic('openai', model, 'provider_error', res.status);
        lastErrorCode = 'provider_error';
        lastError = 'OpenAI returned an empty response. Please try again.';
        continue;
      }

      const rawError = await res.text().catch(() => '');
      const lowerMsg = rawError.toLowerCase();

      if (res.status === 401 || res.status === 403 || lowerMsg.includes('invalid_api_key')) {
        logServerAiDiagnostic('openai', model, 'invalid_key', res.status);
        return {
          success: false,
          model,
          errorCode: 'invalid_key',
          error: 'OpenAI API key is invalid or unauthorized. Verify OPENAI_API_KEY in AI Settings or server configuration.',
        };
      }

      if (
        res.status === 429 ||
        lowerMsg.includes('insufficient_quota') ||
        lowerMsg.includes('rate_limit')
      ) {
        logServerAiDiagnostic('openai', model, 'rate_limit', res.status);
        return {
          success: false,
          model,
          errorCode: 'rate_limit',
          error: 'OpenAI rate limit or quota exceeded. Please try again shortly or switch to Gemini in AI Settings.',
        };
      }

      if (res.status === 404 || lowerMsg.includes('model_not_found')) {
        logServerAiDiagnostic('openai', model, 'model_not_found', res.status);
        lastErrorCode = 'model_not_found';
        lastError = 'Configured OpenAI model is unavailable. Select another OpenAI model in AI Settings.';
        continue;
      }

      logServerAiDiagnostic('openai', model, 'provider_error', res.status);
      lastErrorCode = 'provider_error';
      lastError = 'OpenAI service returned an error response. Please try again.';
    } catch (err: unknown) {
      if (err instanceof Error && err.name === 'AbortError') {
        logServerAiDiagnostic('openai', model, 'timeout');
        return {
          success: false,
          model,
          errorCode: 'timeout',
          error: 'OpenAI request timed out. Please try again.',
        };
      }
      logServerAiDiagnostic('openai', model, 'network_error');
      lastErrorCode = 'network_error';
      lastError = 'Unable to reach OpenAI right now. Please try again.';
    }
  }

  return { success: false, errorCode: lastErrorCode, error: lastError };
}

// ─── Strict Input Validation ─────────────────────────────────────────────────
export const MAX_AI_PROMPT_CHARS = 10_000;
export const MAX_AI_RAW_PAYLOAD_CHARS = 100_000;
export const MAX_AI_MESSAGES_COUNT = 50;
export const MAX_AI_TOTAL_MESSAGES_CHARS = 50_000;
export const MAX_AI_NEWS_CONTEXT_ITEMS = 30;

const ALLOWED_AI_ACTIONS = new Set(['status', 'test', 'parse_instruction', 'summarize', 'chat']);
const ALLOWED_AI_PROVIDERS = new Set(['openai', 'gemini']);
const ALLOWED_MESSAGE_ROLES = new Set(['user', 'assistant', 'system']);
const SAFE_MODEL_NAME_REGEX = /^[a-zA-Z0-9._-]{1,80}$/;

export function validateAiRequestPayload(
  rawInput: unknown,
  rawTextLength?: number,
  allowImplicitStatus = false
): { valid: true; request: AiApiRequest } | { valid: false; status: 400 | 413; error: string } {
  if (rawTextLength !== undefined && rawTextLength > MAX_AI_RAW_PAYLOAD_CHARS) {
    return {
      valid: false,
      status: 413,
      error: `Payload too large: request body exceeds maximum ${MAX_AI_RAW_PAYLOAD_CHARS.toLocaleString()} characters.`,
    };
  }

  if (!rawInput || typeof rawInput !== 'object' || Array.isArray(rawInput)) {
    return { valid: false, status: 400, error: 'Invalid request body: expected a JSON object.' };
  }

  if (rawTextLength === undefined) {
    try {
      const serializedLen = JSON.stringify(rawInput).length;
      if (serializedLen > MAX_AI_RAW_PAYLOAD_CHARS) {
        return {
          valid: false,
          status: 413,
          error: `Payload too large: request body exceeds maximum ${MAX_AI_RAW_PAYLOAD_CHARS.toLocaleString()} characters.`,
        };
      }
    } catch {
      return { valid: false, status: 400, error: 'Invalid request payload structure.' };
    }
  }

  const candidate = rawInput as Record<string, unknown>;

  if (candidate.prompt !== undefined) {
    if (typeof candidate.prompt !== 'string') {
      return { valid: false, status: 400, error: 'Invalid prompt format: expected string.' };
    }
    if (candidate.prompt.length > MAX_AI_PROMPT_CHARS) {
      return {
        valid: false,
        status: 413,
        error: `Prompt too large: maximum allowed length is ${MAX_AI_PROMPT_CHARS.toLocaleString()} characters.`,
      };
    }
  }

  if (candidate.instruction !== undefined) {
    if (typeof candidate.instruction !== 'string') {
      return { valid: false, status: 400, error: 'Invalid instruction format: expected string.' };
    }
    if (candidate.instruction.length > MAX_AI_PROMPT_CHARS) {
      return {
        valid: false,
        status: 413,
        error: `Instruction too large: maximum allowed length is ${MAX_AI_PROMPT_CHARS.toLocaleString()} characters.`,
      };
    }
  }

  if (candidate.messages !== undefined) {
    if (!Array.isArray(candidate.messages)) {
      return { valid: false, status: 400, error: 'Invalid messages format: expected array.' };
    }
    if (candidate.messages.length > MAX_AI_MESSAGES_COUNT) {
      return {
        valid: false,
        status: 413,
        error: `Too many messages: maximum allowed is ${MAX_AI_MESSAGES_COUNT}.`,
      };
    }
    let totalMsgChars = 0;
    for (const msg of candidate.messages) {
      if (!msg || typeof msg !== 'object' || Array.isArray(msg)) {
        return { valid: false, status: 400, error: 'Invalid chat message object.' };
      }
      const typedMsg = msg as Record<string, unknown>;
      if (typeof typedMsg.role !== 'string' || !ALLOWED_MESSAGE_ROLES.has(typedMsg.role)) {
        return { valid: false, status: 400, error: 'Invalid chat message role.' };
      }
      if (typeof typedMsg.content !== 'string') {
        return { valid: false, status: 400, error: 'Invalid chat message content.' };
      }
      if (typedMsg.content.length > MAX_AI_PROMPT_CHARS) {
        return {
          valid: false,
          status: 413,
          error: `Message content too large: maximum allowed length is ${MAX_AI_PROMPT_CHARS.toLocaleString()} characters.`,
        };
      }
      totalMsgChars += typedMsg.content.length;
    }
    if (totalMsgChars > MAX_AI_TOTAL_MESSAGES_CHARS) {
      return {
        valid: false,
        status: 413,
        error: `Conversation content too large: exceeds ${MAX_AI_TOTAL_MESSAGES_CHARS.toLocaleString()} characters.`,
      };
    }
  }

  const resolvedAction =
    candidate.action === undefined && allowImplicitStatus && Object.keys(candidate).length === 0
      ? 'status'
      : candidate.action;

  if (typeof resolvedAction !== 'string' || !ALLOWED_AI_ACTIONS.has(resolvedAction)) {
    return { valid: false, status: 400, error: 'Invalid or missing AI action.' };
  }

  if (candidate.provider !== undefined) {
    if (typeof candidate.provider !== 'string' || !ALLOWED_AI_PROVIDERS.has(candidate.provider)) {
      return { valid: false, status: 400, error: 'Invalid AI provider specified.' };
    }
  }

  if (candidate.model !== undefined) {
    if (typeof candidate.model !== 'string' || !SAFE_MODEL_NAME_REGEX.test(candidate.model)) {
      return { valid: false, status: 400, error: 'Invalid AI model identifier.' };
    }
  }

  if (candidate.allowFallback !== undefined && typeof candidate.allowFallback !== 'boolean') {
    return { valid: false, status: 400, error: 'Invalid allowFallback flag: expected boolean.' };
  }

  if (candidate.newsContext !== undefined) {
    if (!Array.isArray(candidate.newsContext)) {
      return { valid: false, status: 400, error: 'Invalid newsContext format: expected array.' };
    }
    if (candidate.newsContext.length > MAX_AI_NEWS_CONTEXT_ITEMS) {
      return {
        valid: false,
        status: 413,
        error: `newsContext too large: maximum ${MAX_AI_NEWS_CONTEXT_ITEMS} items allowed.`,
      };
    }
  }

  if (
    candidate.context !== undefined &&
    (!candidate.context || typeof candidate.context !== 'object' || Array.isArray(candidate.context))
  ) {
    return { valid: false, status: 400, error: 'Invalid workspace context format.' };
  }

  if (resolvedAction === 'chat') {
    const msgs = candidate.messages as ChatMessage[] | undefined;
    if (!msgs || msgs.length === 0) {
      return { valid: false, status: 400, error: 'Chat action requires at least one message.' };
    }
  }

  if (resolvedAction === 'parse_instruction' || resolvedAction === 'summarize') {
    const promptStr = typeof candidate.prompt === 'string' ? candidate.prompt.trim() : '';
    if (!promptStr) {
      return { valid: false, status: 400, error: 'Empty instruction prompt provided.' };
    }
  }

  return {
    valid: true,
    request: {
      ...(candidate as unknown as AiApiRequest),
      action: resolvedAction as AiApiRequest['action'],
    },
  };
}

// ─── Rate Limiting (In-Memory Sliding/Fixed 1-Minute Window per IP / User) ───
export const RATE_LIMIT_MAX_REQUESTS = 20;
export const RATE_LIMIT_WINDOW_MS = 60_000;

interface RateLimitBucket {
  count: number;
  resetAt: number;
}

const rateLimitStore = new Map<string, RateLimitBucket>();

export function resetAiRateLimits(): void {
  rateLimitStore.clear();
}

export function checkAiRateLimit(
  identityKey: string,
  nowMs = Date.now()
): { allowed: boolean; limit: number; remaining: number; resetAt: number; retryAfterSeconds: number } {
  // Periodic pruning so long-lived containers never leak memory
  if (rateLimitStore.size > 1000) {
    for (const [k, bucket] of rateLimitStore.entries()) {
      if (bucket.resetAt <= nowMs) {
        rateLimitStore.delete(k);
      }
    }
  }

  let bucket = rateLimitStore.get(identityKey);
  if (!bucket || bucket.resetAt <= nowMs) {
    bucket = { count: 0, resetAt: nowMs + RATE_LIMIT_WINDOW_MS };
    rateLimitStore.set(identityKey, bucket);
  }

  if (bucket.count >= RATE_LIMIT_MAX_REQUESTS) {
    const retryAfterSeconds = Math.max(1, Math.ceil((bucket.resetAt - nowMs) / 1000));
    return {
      allowed: false,
      limit: RATE_LIMIT_MAX_REQUESTS,
      remaining: 0,
      resetAt: bucket.resetAt,
      retryAfterSeconds,
    };
  }

  bucket.count += 1;
  return {
    allowed: true,
    limit: RATE_LIMIT_MAX_REQUESTS,
    remaining: Math.max(0, RATE_LIMIT_MAX_REQUESTS - bucket.count),
    resetAt: bucket.resetAt,
    retryAfterSeconds: 0,
  };
}

function getHeaderValue(
  headers: Record<string, string | string[] | undefined> | undefined,
  name: string
): string {
  if (!headers) return '';
  const targetLower = name.toLowerCase();
  for (const [k, v] of Object.entries(headers)) {
    if (k.toLowerCase() === targetLower) {
      if (Array.isArray(v)) return String(v[0] || '').trim();
      return String(v || '').trim();
    }
  }
  return '';
}

export function extractBearerToken(
  headers: Record<string, string | string[] | undefined> | undefined
): string | null {
  const authHeader = getHeaderValue(headers, 'authorization');
  if (!authHeader) return null;
  const match = authHeader.match(/^Bearer\s+(.+)$/i);
  return match?.[1]?.trim() || null;
}

export function extractClientIp(
  headers: Record<string, string | string[] | undefined> | undefined,
  remoteAddress?: string
): string {
  const forwardedFor = getHeaderValue(headers, 'x-forwarded-for');
  if (forwardedFor) {
    const first = forwardedFor.split(',')[0]?.trim();
    if (first) return first;
  }
  const realIp = getHeaderValue(headers, 'x-real-ip');
  if (realIp) return realIp;
  return remoteAddress?.trim() || 'unknown';
}

function getServerEnv(key: string): string {
  const nodeEnv = (globalThis as { process?: { env?: Record<string, string | undefined> } }).process?.env;
  return (nodeEnv?.[key] || '').trim();
}

function getSupabaseServerConfig(): { url: string; apiKey: string } | null {
  const url = getServerEnv('SUPABASE_URL') || getServerEnv('VITE_SUPABASE_URL');
  const apiKey =
    getServerEnv('SUPABASE_ANON_KEY') ||
    getServerEnv('SUPABASE_SERVICE_ROLE_KEY') ||
    getServerEnv('VITE_SUPABASE_ANON_KEY');

  if (
    !url ||
    !apiKey ||
    url === 'https://your-project-id.supabase.co' ||
    apiKey.includes('example-anon-key') ||
    apiKey.includes('your-anon-key-placeholder')
  ) {
    return null;
  }

  return { url: url.replace(/\/$/, ''), apiKey };
}

export async function verifySupabaseSessionToken(
  token: string | null
): Promise<{ configured: boolean; valid: boolean; userId?: string; error?: string }> {
  const cfg = getSupabaseServerConfig();
  if (!cfg) {
    return { configured: false, valid: true };
  }

  if (!token) {
    return { configured: true, valid: false, error: 'Unauthorized: missing Bearer session token.' };
  }

  try {
    const res = await fetch(`${cfg.url}/auth/v1/user`, {
      method: 'GET',
      headers: {
        Authorization: `Bearer ${token}`,
        apikey: cfg.apiKey,
      },
    });

    if (!res.ok) {
      return {
        configured: true,
        valid: false,
        error: 'Unauthorized: invalid or expired Supabase session token.',
      };
    }

    const userData = (await res.json()) as { id?: string } | null;
    if (!userData?.id) {
      return {
        configured: true,
        valid: false,
        error: 'Unauthorized: Supabase session user could not be verified.',
      };
    }

    return { configured: true, valid: true, userId: userData.id };
  } catch {
    return {
      configured: true,
      valid: false,
      error: 'Unauthorized: unable to verify session.',
    };
  }
}

interface ExecuteWithFallbackParams {
  requestedProvider: AiProviderName;
  requestedModel?: string;
  geminiKey: string;
  openaiKey: string;
  systemInstruction: string;
  userPrompt: string;
  openAiMessages: ChatMessage[];
  allowFallback: boolean;
  allowModelFallback: boolean;
  maxOutputTokens?: number;
  timeoutMs?: number;
}

async function executeWithProviderFallback(
  params: ExecuteWithFallbackParams
): Promise<
  | {
      success: true;
      text: string;
      provider: AiProviderName;
      model: string;
      requestedProvider: AiProviderName;
      fallbackUsed: boolean;
      fallbackReason?: string;
    }
  | {
      success: false;
      provider: AiProviderName;
      requestedProvider: AiProviderName;
      errorCode: AiProviderErrorCode;
      error: string;
    }
> {
  const {
    requestedProvider,
    requestedModel,
    geminiKey,
    openaiKey,
    systemInstruction,
    userPrompt,
    openAiMessages,
    allowFallback,
    allowModelFallback,
    maxOutputTokens,
    timeoutMs,
  } = params;

  const secondaryProvider: AiProviderName = requestedProvider === 'gemini' ? 'openai' : 'gemini';
  const secondaryKey = secondaryProvider === 'gemini' ? geminiKey : openaiKey;

  const invokeProvider = (target: AiProviderName, modelOverride?: string): Promise<ProviderCallResult> => {
    if (target === 'gemini') {
      return callGeminiApi(geminiKey, systemInstruction, userPrompt, modelOverride, {
        maxOutputTokens,
        timeoutMs,
        allowModelFallback,
      });
    }
    return callOpenAiApi(openaiKey, systemInstruction, openAiMessages, modelOverride, {
      maxTokens: maxOutputTokens,
      timeoutMs,
      allowModelFallback,
    });
  };

  const primaryRes = await invokeProvider(requestedProvider, requestedModel);
  if (primaryRes.success && primaryRes.text) {
    return {
      success: true,
      text: primaryRes.text,
      provider: requestedProvider,
      model: primaryRes.model || (requestedProvider === 'gemini' ? GEMINI_DEFAULT_MODEL : OPENAI_DEFAULT_MODEL),
      requestedProvider,
      fallbackUsed: false,
    };
  }

  const primaryError = primaryRes.error || 'AI provider request failed.';
  const primaryErrorCode = primaryRes.errorCode || 'provider_error';

  if (allowFallback && secondaryKey) {
    logServerAiDiagnostic(
      requestedProvider,
      primaryRes.model || requestedModel || 'default',
      primaryErrorCode
    );
    const secondaryRes = await invokeProvider(secondaryProvider, undefined);
    if (secondaryRes.success && secondaryRes.text) {
      return {
        success: true,
        text: secondaryRes.text,
        provider: secondaryProvider,
        model: secondaryRes.model || (secondaryProvider === 'gemini' ? GEMINI_DEFAULT_MODEL : OPENAI_DEFAULT_MODEL),
        requestedProvider,
        fallbackUsed: true,
        fallbackReason: primaryError,
      };
    }

    return {
      success: false,
      provider: requestedProvider,
      requestedProvider,
      errorCode: secondaryRes.errorCode || primaryErrorCode,
      error: `${primaryError} Fallback provider (${secondaryProvider === 'openai' ? 'OpenAI' : 'Gemini'}) also failed: ${secondaryRes.error || 'Request failed.'}`,
    };
  }

  return {
    success: false,
    provider: requestedProvider,
    requestedProvider,
    errorCode: primaryErrorCode,
    error: primaryError,
  };
}

export async function handleAiRequest(
  rawRequest: AiApiRequest,
  runtimeOptions?: { timeoutMs?: number }
): Promise<AiApiResponse> {
  const startTime = Date.now();
  const validation = validateAiRequestPayload(rawRequest);
  if (!validation.valid) {
    return { success: false, error: validation.error };
  }
  const body = validation.request;
  const rawOpenaiKey = getServerEnv('OPENAI_API_KEY') || getServerEnv('VITE_OPENAI_API_KEY');
  const rawGeminiKey = getServerEnv('GEMINI_API_KEY') || getServerEnv('VITE_GEMINI_API_KEY');
  const openaiKey = isValidConfiguredKey(rawOpenaiKey) ? rawOpenaiKey : '';
  const geminiKey = isValidConfiguredKey(rawGeminiKey) ? rawGeminiKey : '';

  const providerConfigured = {
    openai: Boolean(openaiKey),
    gemini: Boolean(geminiKey),
  };

  if (body.action === 'status') {
    return {
      success: true,
      providerConfigured,
    };
  }

  const preferredProvider = body.provider || (geminiKey ? 'gemini' : openaiKey ? 'openai' : null);

  if (!preferredProvider) {
    return {
      success: false,
      errorCode: 'missing_key',
      error: 'No AI provider is configured. Add GEMINI_API_KEY or OPENAI_API_KEY in your server environment.',
      providerConfigured,
      latencyMs: Date.now() - startTime,
    };
  }

  if (preferredProvider === 'gemini' && !geminiKey) {
    return {
      success: false,
      provider: 'gemini',
      requestedProvider: 'gemini',
      errorCode: 'missing_key',
      error: 'Gemini is not configured. Add GEMINI_API_KEY in your server environment (or switch to OpenAI in AI Settings).',
      providerConfigured,
      latencyMs: Date.now() - startTime,
    };
  }

  if (preferredProvider === 'openai' && !openaiKey) {
    return {
      success: false,
      provider: 'openai',
      requestedProvider: 'openai',
      errorCode: 'missing_key',
      error: 'OpenAI is not configured. Add OPENAI_API_KEY in your server environment (or switch to Gemini in AI Settings).',
      providerConfigured,
      latencyMs: Date.now() - startTime,
    };
  }

  // ── ACTION: CONNECTION HEALTH PROBE ────────────────────────────────────────
  if (body.action === 'test') {
    const testResult = await executeWithProviderFallback({
      requestedProvider: preferredProvider,
      requestedModel: body.model,
      geminiKey,
      openaiKey,
      systemInstruction: 'Respond concisely with "OK" to confirm API connectivity.',
      userPrompt: 'Connection health check. Reply with OK.',
      openAiMessages: [{ role: 'user', content: 'Connection health check. Reply with OK.' }],
      allowFallback: body.allowFallback === true,
      allowModelFallback: body.allowFallback !== false,
      maxOutputTokens: 24,
      timeoutMs: runtimeOptions?.timeoutMs,
    });

    const latencyMs = Date.now() - startTime;
    if (!testResult.success) {
      return {
        success: false,
        provider: testResult.provider,
        requestedProvider: testResult.requestedProvider,
        errorCode: testResult.errorCode,
        error: testResult.error,
        providerConfigured,
        latencyMs,
      };
    }

    return {
      success: true,
      provider: testResult.provider,
      model: testResult.model,
      requestedProvider: testResult.requestedProvider,
      fallbackUsed: testResult.fallbackUsed,
      fallbackReason: testResult.fallbackReason,
      reply: testResult.text,
      providerConfigured,
      latencyMs,
    };
  }

  // ── ACTION: CHAT CONVERSATION WITH NEWS & APP CONTEXT ──────────────────────
  if (body.action === 'chat') {
    const rawMessages = body.messages || [];
    const newsContext = body.newsContext || [];

    let newsPromptSection = '';
    if (newsContext.length > 0) {
      newsPromptSection = `\n\n### LIVE LOADED REAL-TIME NEWS ARTICLES CONTEXT:\n` +
        newsContext.slice(0, 20).map((art, idx) =>
          `[Article ${idx + 1}] Title: ${art.title}\nCategory: ${art.category || 'General'} | Source: ${art.source || 'News'} | Published: ${art.publishedAt || 'Recent'}\n${art.url ? `URL: ${art.url}\n` : ''}Summary: ${art.description}\n${art.content ? `Full Details: ${art.content}\n` : ''}`
        ).join('\n---\n');
    }

    // Format the multi-turn conversation into a prompt
    const rawConversationPrompt = rawMessages
      .map((m) => `${m.role === 'assistant' ? 'Assistant (Nova)' : 'User'}: ${m.content}`)
      .join('\n\n');
    const useSearchGrounding = !rawConversationPrompt.includes('[NO_SEARCH]');
    const conversationPrompt = rawConversationPrompt.replace(/\[NO_SEARCH\]\s*/g, '');

    const nowTimestamp = new Date().toLocaleString('en-US', {
      dateStyle: 'full',
      timeStyle: 'short',
    });
    const systemPromptChat = `You are Nova, an intelligent, articulate, and accurate AI Assistant in Life OS & NewsPro.
${useSearchGrounding ? 'LIVE DATE & REAL-TIME GROUNDING:' : 'LIVE DATE & TIME CONTEXT:'}
Current local date and time: ${nowTimestamp}
Key Capabilities and Knowledge:
1. General Knowledge & Real-Time Facts: Use live Google Search grounding (when available) and current date awareness (${nowTimestamp}) to answer questions accurately across Indian and international politics, world history, sciences, arts, geography, and current events. Never rely on outdated knowledge cutoffs when answering about current officeholders, recent events, or live facts.
2. Technology & AI: Explain software concepts, artificial intelligence, machine learning, systems architecture, coding, and practical engineering clearly.
3. News & Real-Time Events: Use the LIVE LOADED REAL-TIME NEWS ARTICLES CONTEXT provided below (plus live search grounding) to answer questions about breaking stories, tech breakthroughs, markets, sports, or world events with accurate citations and sources.
4. Life OS Productivity: Assist the user with time management, routines, tasks, projects, notes, grocery planning, roadmap milestones, and daily execution using the Life OS workspace context provided in the conversation.
5. Formatting: Format all answers with clean GitHub-flavored markdown (bullet points, bold highlights, concise headers), unless the prompt explicitly asks for raw JSON—in which case output valid JSON only. Never invent facts or citations. Be friendly, direct, and helpful.${newsPromptSection}`;

    const chatResult = await executeWithProviderFallback({
      requestedProvider: preferredProvider,
      requestedModel: body.model,
      geminiKey,
      openaiKey,
      systemInstruction: systemPromptChat,
      userPrompt: conversationPrompt,
      openAiMessages: rawMessages.map((m) => ({
        role: m.role,
        content: m.content.replace(/\[NO_SEARCH\]\s*/g, ''),
      })),
      allowFallback: body.allowFallback !== false,
      allowModelFallback: true,
      maxOutputTokens: 2000,
      timeoutMs: runtimeOptions?.timeoutMs,
    });

    const latencyMs = Date.now() - startTime;
    if (chatResult.success) {
      return {
        success: true,
        provider: chatResult.provider,
        model: chatResult.model,
        requestedProvider: chatResult.requestedProvider,
        fallbackUsed: chatResult.fallbackUsed,
        fallbackReason: chatResult.fallbackReason,
        latencyMs,
        message: { role: 'assistant', content: chatResult.text },
        reply: chatResult.text,
      };
    }

    return {
      success: false,
      provider: chatResult.provider,
      requestedProvider: chatResult.requestedProvider,
      errorCode: chatResult.errorCode,
      error: chatResult.error,
      providerConfigured,
      latencyMs,
    };
  }

  // ── ACTION: SUMMARIZE OR PARSE INSTRUCTION ─────────────────────────────────
  const promptText = body.prompt?.trim() || '';
  if (!promptText) {
    return {
      success: false,
      error: 'Empty instruction prompt provided.',
      providerConfigured,
      latencyMs: Date.now() - startTime,
    };
  }

  if (body.action === 'summarize') {
    const sumResult = await executeWithProviderFallback({
      requestedProvider: preferredProvider,
      requestedModel: body.model,
      geminiKey,
      openaiKey,
      systemInstruction:
        'You are Life OS Executive Summarizer. Provide concise, accurate summaries strictly grounded in the user input without inventing facts.',
      userPrompt: promptText,
      openAiMessages: [{ role: 'user', content: promptText }],
      allowFallback: body.allowFallback !== false,
      allowModelFallback: true,
      maxOutputTokens: 1200,
      timeoutMs: runtimeOptions?.timeoutMs,
    });

    const latencyMs = Date.now() - startTime;
    if (sumResult.success) {
      return {
        success: true,
        summary: sumResult.text,
        reply: sumResult.text,
        provider: sumResult.provider,
        model: sumResult.model,
        requestedProvider: sumResult.requestedProvider,
        fallbackUsed: sumResult.fallbackUsed,
        fallbackReason: sumResult.fallbackReason,
        latencyMs,
      };
    }

    return {
      success: false,
      provider: sumResult.provider,
      requestedProvider: sumResult.requestedProvider,
      errorCode: sumResult.errorCode,
      error: sumResult.error,
      providerConfigured,
      latencyMs,
    };
  }

  // ── ACTION: PARSE INSTRUCTION INTO STRUCTURED ACTIONS ──────────────────────
  const context = body.context || { today: new Date().toISOString().slice(0, 10) };

  const populatedSystemPrompt = SYSTEM_PROMPT
    .replace('{TODAY}', context.today)
    .replace('{AREAS}', (context.areas || []).map((a) => `- ${a.id}: ${a.name}`).join('\n') || 'technical, communication, career, creativity, health')
    .replace('{PROJECTS}', (context.projects || []).map((p) => `- ${p.id}: ${p.name}`).join('\n') || 'None')
    .replace('{TASKS}', (context.tasks || []).slice(0, 15).map((t) => `- [${t.id}] "${t.title}" (area: ${t.lifeArea}, due: ${t.dueDate}, status: ${t.status})`).join('\n') || 'None');

  try {
    const actionRes = await executeWithProviderFallback({
      requestedProvider: preferredProvider,
      requestedModel: body.model,
      geminiKey,
      openaiKey,
      systemInstruction: populatedSystemPrompt,
      userPrompt: promptText,
      openAiMessages: [{ role: 'user', content: promptText }],
      allowFallback: body.allowFallback !== false,
      allowModelFallback: true,
      maxOutputTokens: 1500,
      timeoutMs: runtimeOptions?.timeoutMs,
    });

    const latencyMs = Date.now() - startTime;
    if (actionRes.success) {
      let cleaned = actionRes.text.trim();
      if (cleaned.startsWith('```json')) cleaned = cleaned.replace(/^```json/, '').replace(/```$/, '').trim();
      else if (cleaned.startsWith('```')) cleaned = cleaned.replace(/^```/, '').replace(/```$/, '').trim();
      const parsed: AiTaskAction = JSON.parse(cleaned);
      return {
        success: true,
        result: parsed,
        provider: actionRes.provider,
        model: actionRes.model,
        requestedProvider: actionRes.requestedProvider,
        fallbackUsed: actionRes.fallbackUsed,
        fallbackReason: actionRes.fallbackReason,
        latencyMs,
      };
    }

    return {
      success: false,
      provider: actionRes.provider,
      requestedProvider: actionRes.requestedProvider,
      errorCode: actionRes.errorCode,
      error: actionRes.error || 'Failed to process task action with AI.',
      providerConfigured,
      latencyMs,
    };
  } catch {
    return {
      success: false,
      errorCode: 'parse_error',
      error: 'Failed to process AI instruction. Please try again.',
      providerConfigured,
      latencyMs: Date.now() - startTime,
    };
  }
}

export async function handleHttpAiRequest(
  method: string | undefined,
  headers: Record<string, string | string[] | undefined> | undefined,
  remoteAddress: string | undefined,
  rawBody: unknown
): Promise<{ status: number; headers: Record<string, string>; body: AiApiResponse }> {
  try {
    if (method !== 'GET' && method !== 'POST') {
      return {
        status: 405,
        headers: { 'Content-Type': 'application/json' },
        body: { success: false, error: 'Method not allowed' },
      };
    }

    let parsedBody: AiApiRequest = { action: 'status' };
    if (method === 'POST') {
      if (typeof rawBody === 'string' && rawBody.length > MAX_AI_RAW_PAYLOAD_CHARS) {
        return {
          status: 413,
          headers: { 'Content-Type': 'application/json' },
          body: {
            success: false,
            error: `Payload too large: request body exceeds maximum ${MAX_AI_RAW_PAYLOAD_CHARS.toLocaleString()} characters.`,
          },
        };
      }

      let decoded: unknown;
      try {
        decoded =
          typeof rawBody === 'string'
            ? JSON.parse(rawBody || '{}')
            : rawBody ?? { action: 'status' };
      } catch {
        return {
          status: 400,
          headers: { 'Content-Type': 'application/json' },
          body: { success: false, error: 'Invalid JSON request body.' },
        };
      }

      const validation = validateAiRequestPayload(
        decoded,
        typeof rawBody === 'string' ? rawBody.length : undefined,
        true
      );
      if (!validation.valid) {
        return {
          status: validation.status,
          headers: { 'Content-Type': 'application/json' },
          body: { success: false, error: validation.error },
        };
      }
      parsedBody = validation.request;
    }

    const isStatusAction = method === 'GET' || parsedBody.action === 'status';
    const token = extractBearerToken(headers);

    let verifiedUserId: string | undefined;
    if (!isStatusAction) {
      const authCheck = await verifySupabaseSessionToken(token);
      if (authCheck.configured && !authCheck.valid) {
        return {
          status: 401,
          headers: { 'Content-Type': 'application/json' },
          body: { success: false, error: authCheck.error || 'Unauthorized' },
        };
      }
      verifiedUserId = authCheck.userId;
    } else if (token) {
      // Opportunistically resolve user id for rate-limit attribution when token is supplied
      const authCheck = await verifySupabaseSessionToken(token);
      if (authCheck.valid && authCheck.userId) {
        verifiedUserId = authCheck.userId;
      }
    }

    const clientIp = extractClientIp(headers, remoteAddress);
    const rateIdentity = verifiedUserId ? `user:${verifiedUserId}` : `ip:${clientIp}`;
    const rateResult = checkAiRateLimit(rateIdentity);

    const rateHeaders: Record<string, string> = {
      'Content-Type': 'application/json',
      'X-RateLimit-Limit': String(rateResult.limit),
      'X-RateLimit-Remaining': String(rateResult.remaining),
      'X-RateLimit-Reset': String(Math.ceil(rateResult.resetAt / 1000)),
    };

    if (!rateResult.allowed) {
      return {
        status: 429,
        headers: {
          ...rateHeaders,
          'Retry-After': String(rateResult.retryAfterSeconds),
        },
        body: {
          success: false,
          error: `Too Many Requests: exceeded ${rateResult.limit} requests/minute. Retry in ${rateResult.retryAfterSeconds}s.`,
        },
      };
    }

    const result = await handleAiRequest(parsedBody);
    return {
      status: result.success ? 200 : 400,
      headers: rateHeaders,
      body: result,
    };
  } catch {
    return {
      status: 500,
      headers: { 'Content-Type': 'application/json' },
      body: { success: false, error: 'Internal server error.' },
    };
  }
}

// Vercel Serverless Function Handler
export default async function handler(req: any, res: any) {
  try {
    const response = await handleHttpAiRequest(
      req?.method,
      req?.headers,
      req?.socket?.remoteAddress,
      req?.body
    );
    for (const [key, value] of Object.entries(response.headers)) {
      if (typeof res.setHeader === 'function') {
        res.setHeader(key, value);
      }
    }
    return res.status(response.status).json(response.body);
  } catch {
    return res.status(500).json({ success: false, error: 'Internal server error.' });
  }
}
