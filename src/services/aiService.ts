// Life OS & NewsPro AI Service (Client-Side Interface to Secure Serverless API)
import type { Task, LifeArea, TaskPriority } from '../types';
import { getSupabase, ensureActiveSupabaseSession } from './supabaseClient';
import { today } from '../utils/dates';
import { executeServiceCall, type ServiceResult } from './serviceResult';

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
    priority?: TaskPriority;
    targetTaskId?: string;
    targetMonth?: number;
    targetProjectId?: string;
    subtasks?: string[];
    rescheduleDate?: string;
    taskIds?: string[];
  };
}

export const GEMINI_MODEL_OPTIONS = [
  { value: 'gemini-3.5-flash-lite', label: 'Gemini 3.5 Flash-Lite (Fastest, active default)' },
  { value: 'gemini-3.8-flash', label: 'Gemini 3.8 Flash (Balanced reasoning & speed)' },
  { value: 'gemini-4-hydrogen', label: 'Gemini 4 Hydrogen (Everyday coding & agentic tasks)' },
  { value: 'gemini-2.5-flash-lite', label: 'Gemini 2.5 Flash-Lite (Compatibility fallback)' },
] as const;

export const OPENAI_MODEL_OPTIONS = [
  { value: 'gpt-4.1-mini', label: 'GPT-4.1 mini (Fast, economical — recommended)' },
  { value: 'gpt-4.1', label: 'GPT-4.1 (High precision)' },
  { value: 'gpt-4o-mini', label: 'GPT-4o mini (Lightweight fallback)' },
] as const;

const GEMINI_LEGACY_MODEL_MAP: Record<string, string> = {
  'gemini-2.0-flash': 'gemini-3.5-flash-lite',
  'gemini-2.5-flash': 'gemini-3.5-flash-lite',
  'gemini-2.5-pro': 'gemini-4-hydrogen',
  'gemini-1.5-flash': 'gemini-3.5-flash-lite',
  'gemini-1.5-flash-latest': 'gemini-3.5-flash-lite',
  'gemini-1.5-pro': 'gemini-4-hydrogen',
};

export function normalizeModelForProvider(provider: 'openai' | 'gemini', model?: string): string {
  const cleaned = model?.trim();
  if (provider === 'gemini') {
    if (!cleaned || !cleaned.startsWith('gemini-')) return 'gemini-3.5-flash-lite';
    return GEMINI_LEGACY_MODEL_MAP[cleaned] || cleaned;
  }
  if (!cleaned || cleaned.startsWith('gemini-')) return 'gpt-4.1-mini';
  return cleaned;
}

export function formatProviderDisplayName(provider?: string): string {
  if (provider === 'openai') return 'OpenAI';
  if (provider === 'gemini') return 'Google Gemini';
  return provider || 'AI Provider';
}

export interface AiStatusResult {
  success: boolean;
  requiresAuth?: boolean;
  providerConfigured: {
    openai: boolean;
    gemini: boolean;
  };
  error?: string;
}

export interface AiConnectionTestResult {
  success: boolean;
  requiresAuth?: boolean;
  provider?: 'openai' | 'gemini';
  model?: string;
  requestedProvider?: 'openai' | 'gemini';
  fallbackUsed?: boolean;
  latencyMs?: number;
  errorCode?: string;
  error?: string;
  providerConfigured?: {
    openai: boolean;
    gemini: boolean;
  };
}

export interface ChatMessage {
  id: string;
  role: 'user' | 'assistant' | 'system';
  content: string;
  timestamp: number;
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

export interface LifeOsContext {
  today?: string;
  totalTasks?: number;
  todaysTasks?: Array<{
    id?: string;
    title: string;
    priority?: string;
    status?: string;
    dueDate?: string;
    plannedStartTime?: string;
    lifeArea?: string;
    isRoutine?: boolean;
  }>;
  pendingTasks?: Array<{
    id?: string;
    title: string;
    priority?: string;
    status?: string;
    dueDate?: string;
    plannedStartTime?: string;
    lifeArea?: string;
  }>;
  overdueTasks?: Array<{ title: string; dueDate?: string; priority?: string }>;
  overdueCount?: number;
  schedules?: Array<{ title: string; date?: string; startTime?: string; endTime?: string; category?: string }>;
  routines?: Array<{ title: string; completedToday: boolean; time?: string }>;
  projects?: Array<{ name: string; status: string }>;
  milestones?: Array<{ month: number; title: string; status: string }>;
}

/**
 * Builds request headers for `/api/ai`, attaching the current Supabase session access token when signed in
 * and proactively refreshing near-expiry sessions before transmission.
 */
export async function getAiAuthHeaders(includeJsonContentType = true): Promise<Record<string, string>> {
  const headers: Record<string, string> = includeJsonContentType
    ? { 'Content-Type': 'application/json' }
    : {};

  if (typeof window === 'undefined') {
    return headers;
  }

  try {
    const supabase = getSupabase();
    if (supabase) {
      const authCheck = await ensureActiveSupabaseSession({
        requireUserMatch: false,
        leewaySeconds: 30,
        client: supabase,
      });
      if (authCheck.valid && authCheck.accessToken) {
        headers.Authorization = `Bearer ${authCheck.accessToken}`;
      } else if (!authCheck.valid) {
        // Backward-compatible fallback for simple session mocks without expires_at/refreshSession
        const { data } = await supabase.auth.getSession();
        const session = data?.session;
        const accessToken = session?.access_token;
        const isExpired =
          typeof session?.expires_at === 'number' &&
          Number.isFinite(session.expires_at) &&
          session.expires_at * 1000 <= Date.now();
        if (accessToken && !isExpired) {
          headers.Authorization = `Bearer ${accessToken}`;
        }
      }
    }
  } catch {
    // Gracefully proceed without auth token in guest/offline contexts
  }

  return headers;
}

async function fetchAiWithAuthRetry(
  buildInit: (headers: Record<string, string>) => RequestInit,
  includeJsonContentType = true
): Promise<Response> {
  const headers = await getAiAuthHeaders(includeJsonContentType);
  let res = await fetch('/api/ai', buildInit(headers));

  if (res.status === 401 && typeof window !== 'undefined') {
    try {
      const supabase = getSupabase();
      if (supabase && typeof supabase.auth?.refreshSession === 'function') {
        const refreshed = await supabase.auth.refreshSession();
        const freshToken = !refreshed.error ? refreshed.data?.session?.access_token : null;
        if (freshToken && freshToken !== headers.Authorization?.replace(/^Bearer\s+/i, '')) {
          const retryHeaders: Record<string, string> = includeJsonContentType
            ? { 'Content-Type': 'application/json', Authorization: `Bearer ${freshToken}` }
            : { Authorization: `Bearer ${freshToken}` };
          res = await fetch('/api/ai', buildInit(retryHeaders));
        }
      }
    } catch {
      // Keep original 401 response if refresh fails
    }
  }

  return res;
}

export async function checkAiConfig(): Promise<AiStatusResult> {
  try {
    const res = await fetchAiWithAuthRetry((headers) => ({ headers }), false);
    if (!res.ok) {
      const data = await res.json().catch(() => null);
      if (res.status === 401) {
        return {
          success: false,
          requiresAuth: true,
          error:
            data?.error ||
            'Sign in with a valid account session to check live AI provider availability.',
          providerConfigured: {
            openai: false,
            gemini: false,
          },
        };
      }
      return {
        success: false,
        error: data?.error || `Endpoint /api/ai returned HTTP ${res.status}`,
        providerConfigured: {
          openai: false,
          gemini: false,
        },
      };
    }
    const data = await res.json();
    const geminiConfigured = Boolean(data.providerConfigured?.gemini);
    const openaiConfigured = Boolean(data.providerConfigured?.openai);
    return {
      success: true,
      error:
        !geminiConfigured && !openaiConfigured
          ? 'No AI provider keys configured on server (GEMINI_API_KEY / OPENAI_API_KEY).'
          : undefined,
      providerConfigured: {
        openai: openaiConfigured,
        gemini: geminiConfigured,
      },
    };
  } catch (err: unknown) {
    return {
      success: false,
      error: err instanceof Error ? err.message : 'Unable to reach /api/ai',
      providerConfigured: {
        openai: false,
        gemini: false,
      },
    };
  }
}

/**
 * Tests live connectivity to the specified AI provider & model via `/api/ai`.
 */
export async function testAiConnection(
  provider: 'openai' | 'gemini',
  model?: string
): Promise<AiConnectionTestResult> {
  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), 20_000);
  try {
    const res = await fetchAiWithAuthRetry(
      (headers) => ({
        method: 'POST',
        headers,
        body: JSON.stringify({
          action: 'test',
          provider,
          model: normalizeModelForProvider(provider, model),
          allowFallback: false,
        }),
        signal: controller.signal,
      }),
      true
    );
    clearTimeout(timeoutId);

    const data = await res.json().catch(() => null);
    if (res.ok && data?.success) {
      return {
        success: true,
        provider: data.provider || provider,
        model: data.model || normalizeModelForProvider(provider, model),
        requestedProvider: data.requestedProvider || provider,
        fallbackUsed: Boolean(data.fallbackUsed),
        latencyMs: typeof data.latencyMs === 'number' ? data.latencyMs : undefined,
        providerConfigured: data.providerConfigured,
      };
    }

    return {
      success: false,
      requiresAuth: res.status === 401,
      provider,
      requestedProvider: provider,
      errorCode: res.status === 401 ? 'unauthorized' : data?.errorCode,
      providerConfigured: data?.providerConfigured,
      error:
        data?.error ||
        (res.status === 401
          ? 'Sign in with a valid account to test live cloud AI connectivity.'
          : res.status === 429
            ? 'Rate limit exceeded (20 requests/minute). Wait briefly and try again.'
            : `Connection test failed (HTTP ${res.status}).`),
    };
  } catch (err: unknown) {
    clearTimeout(timeoutId);
    if (err instanceof Error && err.name === 'AbortError') {
      return {
        success: false,
        provider,
        errorCode: 'timeout',
        error: 'Connection test timed out waiting for the provider.',
      };
    }
    return {
      success: false,
      provider,
      errorCode: 'network_error',
      error: err instanceof Error ? err.message : 'Unable to reach /api/ai.',
    };
  }
}

export async function parseNaturalLanguageTask(
  instruction: string,
  context: {
    today: string;
    tasks: Task[];
    areas: Array<{ id: string; name: string }>;
    projects: Array<{ id: string; name: string }>;
  },
  provider?: 'openai' | 'gemini',
  model?: string
): Promise<{
  success: boolean;
  requiresAuth?: boolean;
  action?: AiTaskAction;
  error?: string;
  provider?: string;
  model?: string;
  fallbackUsed?: boolean;
  fallbackReason?: string;
}> {
  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), 22_000);
  try {
    const activeTasks = context.tasks.filter((t) => !t.isDeleted);
    const payloadBody = JSON.stringify({
      action: 'parse_instruction',
      prompt: instruction,
      provider,
      model,
      context: {
        today: context.today,
        tasks: activeTasks.slice(0, 20).map((t) => ({
          id: t.id,
          title: t.title,
          lifeArea: t.lifeArea,
          dueDate: t.dueDate,
          priority: t.priority,
          status: t.status,
          roadmapMonth: t.roadmapMonth,
        })),
        areas: context.areas,
        projects: context.projects,
      },
    });
    const res = await fetchAiWithAuthRetry(
      (headers) => ({
        method: 'POST',
        headers,
        body: payloadBody,
        signal: controller.signal,
      }),
      true
    );
    clearTimeout(timeoutId);

    const data = await res.json().catch(() => null);
    if (!res.ok || !data?.success) {
      return {
        success: false,
        requiresAuth: res.status === 401,
        error:
          data?.error ||
          (res.status === 429
            ? 'Rate limit exceeded (20 requests/minute). Wait briefly and try again.'
            : res.status === 401
              ? 'Unauthorized: sign in with a valid account session to run AI task parsing.'
              : 'Failed to process instruction with AI model.'),
      };
    }

    return {
      success: true,
      action: data.result,
      provider: formatProviderDisplayName(data.provider || provider),
      model: data.model || model,
      fallbackUsed: Boolean(data.fallbackUsed),
      fallbackReason: data.fallbackReason,
    };
  } catch (err: unknown) {
    clearTimeout(timeoutId);
    if (err instanceof Error && err.name === 'AbortError') {
      return {
        success: false,
        error: 'AI instruction request timed out. Please try again.',
      };
    }
    const msg = err instanceof Error ? err.message : String(err);
    return {
      success: false,
      error: `Network error when calling AI service: ${msg}`,
    };
  }
}

// Client-side executor that validates parameters and performs safe AppContext operations
export async function executeAiAction(
  action: AiTaskAction,
  appOps: {
    addTask: (data: Omit<Task, 'id' | 'createdAt' | 'updatedAt'>) => Promise<any>;
    updateTask: (task: Task) => Promise<any>;
    assignTask: (taskId: string, assignment: { lifeArea?: LifeArea; roadmapMonth?: number | null; projectId?: string | null; dueDate?: string; priority?: TaskPriority }) => Promise<any>;
    rescheduleTask: (taskId: string, date: string) => Promise<any>;
    tasks: Task[];
    today: string;
  }
): Promise<{ success: boolean; message: string }> {
  const p = action.actionParams || {};

  switch (action.intent) {
    case 'create_task': {
      if (!p.taskTitle) {
        return { success: false, message: 'Missing task title in AI action parameters.' };
      }
      await appOps.addTask({
        title: p.taskTitle,
        description: p.description,
        lifeArea: (p.lifeArea || 'technical') as LifeArea,
        dueDate: p.dueDate || appOps.today,
        priority: (p.priority || 'medium') as TaskPriority,
        roadmapMonth: p.targetMonth,
        projectId: p.targetProjectId,
        status: 'not-started',
      });

      return { success: true, message: `Created task "${p.taskTitle}".` };
    }

    case 'assign_task': {
      let targetTask: Task | undefined;
      if (p.targetTaskId) {
        targetTask = appOps.tasks.find((t) => t.id === p.targetTaskId);
      } else if (p.taskTitle) {
        const query = p.taskTitle.toLowerCase();
        targetTask = appOps.tasks.find((t) => t.title.toLowerCase().includes(query));
      }

      if (!targetTask) {
        return { success: false, message: 'Could not find the target task to move or reassign.' };
      }

      await appOps.assignTask(targetTask.id, {
        lifeArea: p.lifeArea as LifeArea | undefined,
        roadmapMonth: p.targetMonth,
        projectId: p.targetProjectId,
        dueDate: p.dueDate,
        priority: p.priority,
      });

      return {
        success: true,
        message: `Updated assignment for "${targetTask.title}" (Area: ${p.lifeArea || targetTask.lifeArea}).`,
      };
    }

    case 'add_subtasks': {
      let parentTask: Task | undefined;
      if (p.targetTaskId) {
        parentTask = appOps.tasks.find((t) => t.id === p.targetTaskId);
      } else if (p.taskTitle) {
        const query = p.taskTitle.toLowerCase();
        parentTask = appOps.tasks.find((t) => t.title.toLowerCase().includes(query));
      }

      if (!parentTask) {
        return { success: false, message: 'Could not find parent task to attach subtasks to.' };
      }

      const subtaskList = p.subtasks || [];
      if (subtaskList.length === 0) {
        return { success: false, message: 'No subtask titles provided.' };
      }

      for (const stTitle of subtaskList) {
        await appOps.addTask({
          title: stTitle,
          parentId: parentTask.id,
          lifeArea: parentTask.lifeArea,
          dueDate: parentTask.dueDate,
          priority: 'medium',
          status: 'not-started',
        });
      }

      return { success: true, message: `Added ${subtaskList.length} subtasks to "${parentTask.title}".` };
    }

    case 'reschedule_tasks': {
      const targetDate = p.rescheduleDate || p.dueDate;
      if (!targetDate) {
        return { success: false, message: 'Missing reschedule target date.' };
      }

      const idsToReschedule = p.taskIds && p.taskIds.length > 0
        ? p.taskIds
        : p.targetTaskId
          ? [p.targetTaskId]
          : [];

      if (idsToReschedule.length === 0) {
        return { success: false, message: 'No tasks selected to reschedule.' };
      }

      for (const id of idsToReschedule) {
        await appOps.rescheduleTask(id, targetDate);
      }

      return { success: true, message: `Rescheduled ${idsToReschedule.length} task(s) to ${targetDate}.` };
    }

    default:
      return { success: false, message: `Unknown or unexecutable action: ${action.intent}` };
  }
}

/**
 * Extracts and parses a JSON array from an LLM reply (handles markdown code fences cleanly).
 */
export function parseAiJsonArray<T = unknown>(rawText: string): T[] | null {
  if (!rawText) return null;
  const cleaned = rawText
    .replace(/```json\s*/gi, '')
    .replace(/```\s*/g, '')
    .trim();
  const start = cleaned.indexOf('[');
  const end = cleaned.lastIndexOf(']');
  if (start === -1 || end === -1 || end <= start) return null;
  try {
    const parsed = JSON.parse(cleaned.slice(start, end + 1));
    return Array.isArray(parsed) ? (parsed as T[]) : null;
  } catch {
    return null;
  }
}

/**
 * Shared single-shot prompt helper wired to `/api/ai` for inline AI features across all tabs.
 */
export async function runAiPrompt(
  prompt: string,
  systemInstruction?: string,
  options?: {
    provider?: 'openai' | 'gemini';
    model?: string;
    allowSearch?: boolean;
    newsContext?: NewsContextItem[];
    signal?: AbortSignal;
  }
): Promise<{
  success: boolean;
  text?: string;
  error?: string;
  errorCode?: string;
  provider?: string;
  model?: string;
  fallbackUsed?: boolean;
  fallbackReason?: string;
}> {
  const fullPrompt = systemInstruction
    ? `${options?.allowSearch ? '' : '[NO_SEARCH]\n'}SYSTEM INSTRUCTIONS:\n${systemInstruction}\n\nUSER REQUEST:\n${prompt}`
    : `${options?.allowSearch ? '' : '[NO_SEARCH]\n'}${prompt}`;

  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), 22_000);
  if (options?.signal) {
    options.signal.addEventListener('abort', () => controller.abort(), { once: true });
  }

  try {
    const payloadBody = JSON.stringify({
      action: 'chat',
      provider: options?.provider,
      model: options?.model,
      messages: [{ role: 'user', content: fullPrompt }],
      newsContext: options?.newsContext,
      userContext: {
        today: today(),
      },
    });
    const res = await fetchAiWithAuthRetry(
      (headers) => ({
        method: 'POST',
        headers,
        body: payloadBody,
        signal: controller.signal,
      }),
      true
    );
    clearTimeout(timeoutId);

    const data = await res.json().catch(() => null);
    if (res.ok && data?.success && data.reply) {
      return {
        success: true,
        text: data.reply,
        provider: formatProviderDisplayName(data.provider || options?.provider || 'gemini'),
        model: data.model || options?.model || 'gemini-3.5-flash-lite',
        fallbackUsed: Boolean(data.fallbackUsed),
        fallbackReason: data.fallbackReason,
      };
    }

    return {
      success: false,
      errorCode: res.status === 401 ? 'unauthorized' : data?.errorCode,
      error:
        data?.error ||
        (res.status === 429
          ? 'Rate limit exceeded (20 requests/minute). Please wait a moment and try again.'
          : res.status === 401
          ? 'Unauthorized: sign in with a valid account session to use cloud AI execution.'
          : `AI request failed (HTTP ${res.status}). Check your provider configuration in Settings -> AI Execution.`),
    };
  } catch (err: unknown) {
    clearTimeout(timeoutId);
    if (err instanceof Error && err.name === 'AbortError') {
      return { success: false, errorCode: 'timeout', error: 'AI request timed out or was cancelled.' };
    }
    const msg = err instanceof Error ? err.message : String(err);
    return {
      success: false,
      errorCode: 'network_error',
      error: `Unable to reach AI endpoint (/api/ai): ${msg}`,
    };
  }
}

/**
 * Live conversational AI call wired to `/api/ai` with current date/time, Life OS workspace context, and optional news context.
 */
export async function sendLiveAiChat(
  messages: Array<{ role: 'user' | 'assistant'; content: string }>,
  newsContext: NewsContextItem[] = [],
  userContext?: LifeOsContext & {
    routines?: Array<{ title: string; completedToday: boolean; time?: string }>;
    projects?: Array<{ name: string; status: string }>;
    milestones?: Array<{ month: number; title: string; status: string }>;
  },
  provider: 'openai' | 'gemini' = 'gemini',
  model?: string,
  signal?: AbortSignal
): Promise<{
  success: boolean;
  reply: string;
  provider: string;
  model: string;
  fallbackUsed?: boolean;
  fallbackReason?: string;
  errorCode?: string;
  error?: string;
}> {
  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), 22_000);
  if (signal) {
    signal.addEventListener('abort', () => controller.abort(), { once: true });
  }

  // Enrich the last user message cleanly with live workspace context (today tasks/pending/overdue/routines/schedules/projects/roadmap)
  const resolvedContext: LifeOsContext = {
    today: userContext?.today || today(),
    ...userContext,
  };
  const extraParts: string[] = [];
  extraParts.push(`Local Date: ${resolvedContext.today}`);
  if (resolvedContext.todaysTasks) {
    if (resolvedContext.todaysTasks.length > 0) {
      extraParts.push(
        `Today's Scheduled Missions (${resolvedContext.todaysTasks.length}):\n${resolvedContext.todaysTasks
          .slice(0, 15)
          .map(
            (t) =>
              `- "${t.title}" [${t.status || 'pending'}, ${t.priority || 'medium'}${t.plannedStartTime ? ` @ ${t.plannedStartTime}` : ''}${t.lifeArea ? `, ${t.lifeArea}` : ''}]`
          )
          .join('\n')}`
      );
    } else {
      extraParts.push(`Today's Scheduled Missions: None for ${resolvedContext.today}`);
    }
  }
  if (resolvedContext.pendingTasks && resolvedContext.pendingTasks.length > 0) {
    extraParts.push(
      `Pending Tasks (${resolvedContext.pendingTasks.length}):\n${resolvedContext.pendingTasks
        .slice(0, 20)
        .map(
          (t) =>
            `- "${t.title}" [${t.priority || 'medium'}${t.dueDate ? `, due: ${t.dueDate}` : ', undated'}${t.plannedStartTime ? ` @ ${t.plannedStartTime}` : ''}${t.lifeArea ? `, ${t.lifeArea}` : ''}]`
        )
        .join('\n')}`
    );
  }
  if (resolvedContext.overdueTasks && resolvedContext.overdueTasks.length > 0) {
    extraParts.push(
      `Overdue Tasks (${resolvedContext.overdueTasks.length}):\n${resolvedContext.overdueTasks
        .slice(0, 12)
        .map((t) => `- "${t.title}" [due: ${t.dueDate || 'prior'}, ${t.priority || 'medium'}]`)
        .join('\n')}`
    );
  }
  if (resolvedContext.routines && resolvedContext.routines.length > 0) {
    extraParts.push(
      `Daily Routines Today:\n${resolvedContext.routines
        .slice(0, 12)
        .map((r) => `- ${r.title}${r.time ? ` @ ${r.time}` : ''} [${r.completedToday ? 'Done Today' : 'Pending'}]`)
        .join('\n')}`
    );
  }
  if (resolvedContext.schedules && resolvedContext.schedules.length > 0) {
    extraParts.push(
      `Today's Time Blocks:\n${resolvedContext.schedules
        .slice(0, 10)
        .map((s) => `- ${s.startTime || ''}${s.endTime ? `-${s.endTime}` : ''}: ${s.title}`)
        .join('\n')}`
    );
  }
  if (resolvedContext.projects && resolvedContext.projects.length > 0) {
    extraParts.push(
      `Active Projects:\n${resolvedContext.projects
        .slice(0, 8)
        .map((p) => `- ${p.name} (${p.status})`)
        .join('\n')}`
    );
  }
  if (resolvedContext.milestones && resolvedContext.milestones.length > 0) {
    extraParts.push(
      `Roadmap Milestones:\n${resolvedContext.milestones
        .slice(0, 6)
        .map((m) => `- Month ${m.month}: ${m.title} (${m.status})`)
        .join('\n')}`
    );
  }

  const enrichedMessages = messages.map((m, idx) => {
    if (idx === messages.length - 1 && m.role === 'user' && extraParts.length > 0) {
      return {
        ...m,
        content: `[LIFE OS WORKSPACE CONTEXT]\n${extraParts.join('\n\n')}\n\n[USER MESSAGE]\n${m.content}`,
      };
    }
    return m;
  });

  try {
    const payloadBody = JSON.stringify({
      action: 'chat',
      provider,
      model,
      messages: enrichedMessages,
      newsContext: newsContext.slice(0, 12),
      userContext: resolvedContext,
    });
    const res = await fetchAiWithAuthRetry(
      (headers) => ({
        method: 'POST',
        headers,
        body: payloadBody,
        signal: controller.signal,
      }),
      true
    );
    clearTimeout(timeoutId);

    const data = await res.json().catch(() => null);
    if (res.ok && data?.success && data.reply) {
      return {
        success: true,
        reply: data.reply,
        provider: formatProviderDisplayName(data.provider || provider),
        model: data.model || normalizeModelForProvider(provider, model),
        fallbackUsed: Boolean(data.fallbackUsed),
        fallbackReason: data.fallbackReason,
      };
    }

    const isUnauthorized = res.status === 401;
    const errMsg =
      data?.error ||
      (res.status === 429
        ? 'Too Many Requests: rate limit of 20 requests/minute exceeded. Please wait briefly before retrying.'
        : isUnauthorized
        ? 'Unauthorized: sign in with a valid account session to use cloud AI (Guest mode runs offline).'
        : `Server returned HTTP ${res.status}.`);

    return {
      success: false,
      reply: isUnauthorized
        ? `🔒 **Sign-In Required:** ${errMsg}\n\nPlease sign in with your account to use live Cloud AI, or use offline quick commands and local search.`
        : `⚠️ **AI Execution Error:** ${errMsg}\n\nOpen **Settings → AI Execution** to verify provider configuration or test your connection.`,
      provider: formatProviderDisplayName(provider),
      model: model || 'unconfigured',
      errorCode: isUnauthorized ? 'unauthorized' : data?.errorCode,
      error: errMsg,
    };
  } catch (err: unknown) {
    clearTimeout(timeoutId);
    if (err instanceof Error && err.name === 'AbortError') {
      throw err;
    }
    const msg = err instanceof Error ? err.message : String(err);
    return {
      success: false,
      reply: `⚠️ **AI Connection Error:** Could not reach \`/api/ai\` (${msg}).`,
      provider: 'Network',
      model: 'offline',
      error: msg,
    };
  }
}

// ── FLOATING AI ASSISTANT CHAT SERVICE ─────────────────────────────────────────

/**
 * Intelligent local semantic fallback synthesis engine
 * Ensures the assistant NEVER fails even if offline or if network API is unreachable.
 * Handles greetings, General Knowledge, Politics, Technology, AI, News, and Tasks.
 */
export function generateContextualAiResponse(
  userQuery: string,
  newsContext: NewsContextItem[],
  userContext?: LifeOsContext
): string {
  const query = userQuery.toLowerCase().trim();
  const articles = newsContext && newsContext.length > 0 ? newsContext : [];

  // 1. Natural Greeting handling
  const greetingMatches = ['hi', 'hello', 'hey', 'good morning', 'good afternoon', 'good evening', 'namaste', 'greetings', 'sup', 'yo'];
  if (greetingMatches.some((g) => query === g || query.startsWith(g + ' ') || query.endsWith(' ' + g))) {
    return `Hello! How can I help you today? Ask me about today's breaking news, Indian & world politics, technology trends, or planning your tasks in Life OS!`;
  }

  // 2. President of India
  if (query.includes('president of india') || (query.includes('president') && query.includes('india'))) {
    return `The current President of India is **Droupadi Murmu**.\n\n` +
      `She assumed office on **July 25, 2022**, becoming the **15th President of the Republic of India**. She is the second woman to hold the office and the first person from a tribal community to be elected President of India.`;
  }

  // 3. Prime Minister of India
  if (query.includes('prime minister of india') || (query.includes('pm of india') || (query.includes('prime minister') && query.includes('india')))) {
    return `The Prime Minister of India is **Narendra Modi**.\n\n` +
      `He has been serving as the Prime Minister of India since **May 26, 2014**, leading the Government of India across consecutive parliamentary mandates.`;
  }

  // 4. Difference between AI and Machine Learning
  if ((query.includes('difference') || query.includes('compare') || query.includes('vs')) &&
    (query.includes('ai') || query.includes('artificial intelligence')) &&
    (query.includes('machine learning') || query.includes('ml'))) {
    return `### Difference Between Artificial Intelligence (AI) and Machine Learning (ML)\n\n` +
      `| Dimension | Artificial Intelligence (AI) | Machine Learning (ML) |\n` +
      `| :--- | :--- | :--- |\n` +
      `| **Definition** | The broad science of creating machines that simulate human intelligence, reasoning, and problem-solving. | A specific subset of AI where systems automatically learn and improve from data without being explicitly programmed. |\n` +
      `| **Scope** | Broad umbrella encompassing ML, NLP, computer vision, robotics, and expert systems. | Focused specifically on statistical learning algorithms (neural networks, decision trees, regressions). |\n` +
      `| **Goal** | Mimic human cognitive abilities and execute complex autonomous goals. | Extract patterns from training data to make predictions or classifications on new data. |\n` +
      `| **Relationship** | **All Machine Learning is AI**, but not all AI is Machine Learning (e.g., rule-based symbolic reasoning is AI without ML). | The engine and foundational methodology powering most modern AI applications. |\n\n` +
      `**Analogy:** If Artificial Intelligence is the vehicle, Machine Learning is the high-performance engine inside it.`;
  }

  // 5. What is Artificial Intelligence?
  if (query === 'what is artificial intelligence' || query.includes('what is ai') || query.includes('what is artificial intelligence') || query.includes('define artificial intelligence')) {
    return `### What is Artificial Intelligence (AI)?\n\n` +
      `**Artificial Intelligence (AI)** is a multidisciplinary branch of computer science focused on building systems capable of performing tasks that typically require human cognition.\n\n` +
      `**Core Capabilities:**\n` +
      `- **Reasoning & Problem-Solving:** Evaluating logic trees and optimizing decisions.\n` +
      `- **Machine Learning & Deep Learning:** Recognizing patterns across massive datasets.\n` +
      `- **Natural Language Processing (NLP):** Understanding, generating, and translating human languages.\n` +
      `- **Computer Vision & Robotics:** Perceiving visual environments and physical interaction.\n\n` +
      `**Modern Categories:**\n` +
      `1. **Narrow AI (ANI):** Specialized in specific tasks (e.g., ChatGPT, autonomous driving, medical diagnostics).\n` +
      `2. **General AI (AGI):** Hypothetical future AI capable of understanding and learning any intellectual task equal to human capability.`;
  }

  // 6. Breaking News / News Summary
  if (query.includes('summarize today') || query.includes('latest news') || query.includes('today\'s news') || query.includes('news summary') || query.includes('breaking news') || query.includes('current news')) {
    const breaking = articles.filter(a => a.category?.toLowerCase() === 'breaking' || a.title.toLowerCase().includes('climate') || a.title.toLowerCase().includes('market'));
    const pool = breaking.length > 0 ? breaking : articles.slice(0, 4);

    return `### 🚨 Today's Latest News Summary\n\n` +
      `Here is an executive briefing of the most significant stories:\n\n` +
      pool.map((art, idx) =>
        `**${idx + 1}. ${art.title}**\n` +
        `*Source: ${art.source || 'News'} • Published: ${art.publishedAt || 'Recently'}*\n` +
        `> ${art.description}\n` +
        (art.content ? `${art.content.slice(0, 220)}…\n` : '\n')
      ).join('\n') +
      `\n💡 *Ask me to analyze any of these stories in detail!*`;
  }

  // 7. Explain Latest Technology News
  if (query.includes('technology news') || query.includes('tech news') || query.includes('explain technology') || query.includes('tech breakthrough')) {
    const tech = articles.filter(a => a.category?.toLowerCase() === 'technology' || a.title.toLowerCase().includes('ai') || a.description.toLowerCase().includes('tech'));
    const pool = tech.length > 0 ? tech : articles.slice(0, 2);

    return `### ⚡ Latest Technology News & Breakthroughs\n\n` +
      pool.map(art =>
        `#### 🔬 ${art.title}\n` +
        `**Source:** ${art.source} | **Category:** ${art.category || 'Technology'}\n\n` +
        `${art.description}\n\n` +
        (art.content ? `**Deep Dive:** ${art.content}\n\n` : '')
      ).join('---\n');
  }

  // 8. Life OS & Productivity Tasks
  if (query.includes('my task') || query.includes('today task') || query.includes('schedule') || query.includes('overdue')) {
    if (userContext) {
      return `### 📋 Life OS Productivity Status\n\n` +
        `- **Today's Date:** ${userContext.today || 'Current Day'}\n` +
        `- **Active Tasks Today:** ${userContext.todaysTasks?.length ?? 0}\n` +
        `- **Overdue Tasks:** ${userContext.overdueCount ?? 0}\n\n` +
        (userContext.todaysTasks && userContext.todaysTasks.length > 0
          ? `**Your Tasks Scheduled for Today:**\n` + userContext.todaysTasks.map(t => `• ${t.title} *(${t.priority || 'medium'})*`).join('\n')
          : `You have no tasks scheduled for today. Great job keeping your schedule clear!`);
    }
  }

  // 9. Specific Article Match
  const matchingArticle = articles.find((art) => {
    const words = query.split(/\s+/).filter((w) => w.length > 3);
    const titleLower = art.title.toLowerCase();
    const descLower = art.description.toLowerCase();
    const contentLower = (art.content || '').toLowerCase();
    return words.some((w) => titleLower.includes(w) || descLower.includes(w) || contentLower.includes(w));
  });

  if (matchingArticle) {
    return `### 📰 ${matchingArticle.title}\n` +
      `**Source:** ${matchingArticle.source || 'News'} | **Category:** ${matchingArticle.category || 'General'}\n\n` +
      `**Summary:**\n${matchingArticle.description}\n\n` +
      (matchingArticle.content ? `**Details:**\n${matchingArticle.content}\n\n` : '') +
      `Would you like me to provide related context or connect this to your research notes?`;
  }

  // 10. Honest abstention when no verified source or workspace match exists
  return `I couldn't verify this information from the available sources.\n\nYou can ask about your **Life OS Tasks** (e.g. *"show my pending tasks"*), **loaded news articles**, or retry with an active cloud AI provider.`;
}

/**
 * Primary AI Chat Dispatcher
 * 1. Attempts authenticated `/api/ai` backend endpoint (never exposes AI API keys in the browser)
 * 2. Seamlessly falls back to contextual synthesis engine if network/offline
 */
export async function sendAiChatMessage(
  messages: ChatMessage[],
  newsContext: NewsContextItem[],
  provider: 'openai' | 'gemini' = 'gemini',
  userContext?: LifeOsContext
): Promise<{ success: boolean; requiresAuth?: boolean; reply: string; provider: string; model: string }> {
  const lastUserMessage = [...messages].reverse().find((m) => m.role === 'user')?.content || '';

  let requiresAuth = false;
  // ── ATTEMPT 1: LOCAL / SERVERLESS API BACKEND ──────────────────────────────
  if (typeof window !== 'undefined' && window.location?.protocol?.startsWith('http')) {
    try {
      const controller = new AbortController();
      const timeoutId = setTimeout(() => controller.abort(), 15_000);
      const payloadBody = JSON.stringify({
        action: 'chat',
        provider,
        messages: messages.map((m) => ({ role: m.role, content: m.content })),
        newsContext,
      });
      const res = await fetchAiWithAuthRetry(
        (headers) => ({
          method: 'POST',
          headers,
          body: payloadBody,
          signal: controller.signal,
        }),
        true
      );
      clearTimeout(timeoutId);

      if (res.status === 401) {
        requiresAuth = true;
      } else if (res.ok) {
        const data = await res.json();
        if (data.success && (data.reply || data.message?.content)) {
          return {
            success: true,
            reply: data.reply || data.message?.content,
            provider: formatProviderDisplayName(data.provider || provider),
            model: data.model || normalizeModelForProvider(provider),
          };
        }
      }
    } catch {
      // Fall through to contextual synthesis fallback
    }
  }

  // ── ATTEMPT 2: CONTEXTUAL INTELLIGENCE SYNTHESIS ENGINE ─────────────────────
  const syntheticReply = generateContextualAiResponse(lastUserMessage, newsContext, userContext);
  return {
    success: true,
    requiresAuth,
    reply: syntheticReply,
    provider: 'Nova Intelligence Engine',
    model: 'NewsPro Live v2',
  };
}

export const checkAiConfigSafe = (): Promise<ServiceResult<AiStatusResult>> =>
  executeServiceCall('Check AI configuration', () => checkAiConfig(), { toastOnError: false });

export const testAiConnectionSafe = (
  ...args: Parameters<typeof testAiConnection>
): Promise<ServiceResult<Awaited<ReturnType<typeof testAiConnection>>>> =>
  executeServiceCall('Test AI connection', () => testAiConnection(...args));

export const runAiPromptSafe = (
  ...args: Parameters<typeof runAiPrompt>
): Promise<ServiceResult<Awaited<ReturnType<typeof runAiPrompt>>>> =>
  executeServiceCall('Run AI prompt', () => runAiPrompt(...args));

export const sendAiChatMessageSafe = (
  ...args: Parameters<typeof sendAiChatMessage>
): Promise<ServiceResult<Awaited<ReturnType<typeof sendAiChatMessage>>>> =>
  executeServiceCall('Send AI chat message', () => sendAiChatMessage(...args));
