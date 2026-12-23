import { getVerifiedCurrentAffairsResponse } from './novaKnowledge';
export { getVerifiedCurrentAffairsResponse } from './novaKnowledge';
import { isTaskCompletedForDate, isTaskInRoutineList } from '../utils/taskListUtils';
import type { LifeArea, TaskPriority, TaskList, Task, Project, RoadmapMilestone, Note } from '../types';
import type { GroceryCategory, GroceryUnit } from '../types/grocery';
import {
  sendLiveAiChat,
  type NewsContextItem,
  type LifeOsContext,
} from './aiService';
import { today } from '../utils/dates';
import {
  createGoogleTask,
  isGoogleTasksConnected,
  getGoogleTasksNavigationMarkdown,
} from './googleTasksService';

// ─── Types ───────────────────────────────────────────────────────────────────

export type NovaIntentType =
  | 'GENERAL_QUESTION'
  | 'CURRENT_AFFAIRS'
  | 'NEWS_SEARCH'
  | 'TASK_CREATE'
  | 'TASK_UPDATE'
  | 'TASK_DELETE'
  | 'TASK_COMPLETE'
  | 'DAY_PLAN'
  | 'TASK_LIST'
  | 'NAVIGATION_HELP'
  | 'FOLLOW_UP'
  | 'CASUAL_CHAT';

export interface ExtractedTaskData {
  title: string;
  description?: string;
  lifeArea?: LifeArea;
  dueDate?: string; // YYYY-MM-DD or empty
  plannedStartTime?: string; // HH:mm
  priority: TaskPriority;
  recurring?: 'daily' | 'weekly' | 'weekdays' | 'none';
  notes?: string; // location or specific details
  target: 'lifeos' | 'gtasks';
}

export type ExtractedTask = ExtractedTaskData;

export interface TaskContextMemory {
  lastTask?: {
    id?: string;
    title: string;
    dueDate?: string;
    plannedStartTime?: string;
    target: 'lifeos' | 'gtasks';
    notes?: string;
  };
  lastIntent?: NovaIntentType;
  lastTopic?: string;
}

export interface NovaChatRequest {
  messages: Array<{ role: 'user' | 'assistant'; content: string }>;
  newsContext?: NewsContextItem[];
  lifeOsContext?: LifeOsContext;
  userQuery?: string;
  guest?: boolean;
  tasks?: Task[];
  taskLists?: TaskList[];
  projects?: Project[];
  milestones?: RoadmapMilestone[];
  aiSettings?: {
    provider?: 'openai' | 'gemini';
    model?: string;
  };
  appOps?: {
    addTask: (data: Omit<Task, 'id' | 'createdAt' | 'updatedAt'>) => Promise<Task>;
    updateTask: (task: Task) => Promise<void>;
    completeTask: (id: string) => Promise<void>;
    removeTask: (id: string) => Promise<void>;
    addGroceryItem?: (item: {
      name: string;
      quantity: number;
      unit: GroceryUnit;
      category: GroceryCategory;
      notes?: string;
    }) => void;
    addNote?: (data: Omit<Note, 'id' | 'createdAt' | 'updatedAt'>) => Promise<Note>;
  };
  memory?: TaskContextMemory;
  conversationId?: string;
  signal?: AbortSignal;
}

export interface NovaChatResponse {
  reply: string;
  intent: NovaIntentType;
  provider: string;
  model: string;
  latencyMs: number;
  fallbackUsed?: boolean;
  fallbackNotice?: string;
  isError?: boolean;
  cloudReply?: boolean;
  publicTopic?: string;
  actionButton?: {
    label: string;
    section: string; // NavSection e.g. 'tasks'
  };
  createdTask?: Task;
  updatedMemory?: TaskContextMemory;
}

// ─── Constants ───────────────────────────────────────────────────────────────

const MONTH_MAP: Record<string, number> = {
  january: 1, jan: 1,
  february: 2, feb: 2,
  march: 3, mar: 3,
  april: 4, apr: 4,
  may: 5,
  june: 6, jun: 6,
  july: 7, jul: 7,
  august: 8, aug: 8,
  september: 9, sep: 9, sept: 9,
  october: 10, oct: 10,
  november: 11, nov: 11,
  december: 12, dec: 12,
};

const SAFE_TYPO_MAP: Record<string, string> = {
  bithday: 'birthday',
  celebretion: 'celebration',
  grocceries: 'groceries',
  groceries: 'groceries',
  meating: 'meeting',
  exersise: 'exercise',
  exercize: 'exercise',
  taks: 'task',
  tsak: 'task',
  tomorow: 'tomorrow',
  tommorrow: 'tomorrow',
};

// In-memory session context tracker scoped per conversationId
const sessionMemoryMap = new Map<string, TaskContextMemory>();

export function getSessionMemory(conversationId = 'default'): TaskContextMemory {
  return sessionMemoryMap.get(conversationId) || {};
}

export function updateSessionMemory(mem: Partial<TaskContextMemory>, conversationId = 'default'): void {
  const current = sessionMemoryMap.get(conversationId) || {};
  sessionMemoryMap.set(conversationId, { ...current, ...mem });
}

export function resetSessionMemory(conversationId?: string): void {
  if (conversationId) {
    sessionMemoryMap.delete(conversationId);
  } else {
    sessionMemoryMap.clear();
  }
}

// ─── Intent Recognition ───────────────────────────────────────────────────────

export function detectIntent(text: string, memory?: TaskContextMemory): NovaIntentType {
  const q = text.toLowerCase().trim();

  // 1. Casual Chat / Greetings
  if (/^(hi|hello|hey|good morning|good afternoon|good evening|namaste|greetings|sup|yo|vanakkam)(?: nova)?[!. ]*$/i.test(q)) {
    return 'CASUAL_CHAT';
  }

  // 2. Navigation / Where to see
  if (
    q.includes('where to see') ||
    q.includes('where can i see') ||
    q.includes('where is it') ||
    q.includes('how to view') ||
    q.includes('show where') ||
    q === 'where'
  ) {
    return 'NAVIGATION_HELP';
  }

  // 3. Current Affairs & Politics (e.g. "cm vijay", President of India, PM of India)
  if (
    q.includes('cm vijay') ||
    q.includes('vijay cm') ||
    q.includes('chief minister vijay') ||
    q.includes('president of india') ||
    q.includes('prime minister of india') ||
    q.includes('pm of india') ||
    (q.includes('who is') && (q.includes('president') || q.includes('minister') || q.includes('governor') || q.includes('cm')))
  ) {
    return 'CURRENT_AFFAIRS';
  }

  if (/^(?:please )?(plan my day|show (?:my )?(?:schedule|agenda)|today's plan)\b/.test(q)) return 'DAY_PLAN';
  if (/^(?:please )?(show|list|view|what are|summarize)\b.*\b(tasks|pending|todos|missions)\b/.test(q) ||
    /^(?:my |pending |my pending )?(tasks|missions)$/.test(q)) return 'TASK_LIST';

  // Only explicit instructions may write to the workspace.
  if (/^(?:please )?(?:complete|check off|finish|done)\s+/.test(q) ||
    /^(?:please )?mark .+ (?:done|completed?)$/.test(q)) return 'TASK_COMPLETE';
  if (/^(?:please )?(delete|remove|cancel|drop)\s+/.test(q)) return 'TASK_DELETE';
  if (/^(?:please )?(move|reschedule|change|update|edit|shift|postpone|push)\s+/.test(q) &&
    (memory?.lastTask || /\b(task|meeting|appointment|gym|schedule|to|at)\b/.test(q))) return 'TASK_UPDATE';
  if (/^(?:please )?(?:add|create (?:a )?(?:task|reminder)|make (?:a )?task|schedule|remind me|book|new task)\s+/.test(q) &&
    !/^add \d+ (?:and|to|plus) \d+/.test(q)) return 'TASK_CREATE';

  // 10. News Queries
  if (
    /\b(news|headlines?|breaking|latest news|ai news|technology news|tech news|summarize news)\b/i.test(q)
  ) {
    return 'NEWS_SEARCH';
  }

  return 'GENERAL_QUESTION';
}

// ─── Date & Time Resolvers (Asia/Kolkata) ──────────────────────────────────────

export function resolveKolkataDate(datePhrase?: string): string {
  if (!datePhrase) return '';
  const now = new Date(new Date().toLocaleString('en-US', { timeZone: 'Asia/Kolkata' }));
  const p = datePhrase.toLowerCase().trim();
  const pad = (n: number) => String(n).padStart(2, '0');
  const fmt = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;

  if (p === 'today') return fmt(now);
  if (p === 'tomorrow') {
    const t = new Date(now);
    t.setDate(t.getDate() + 1);
    return fmt(t);
  }
  if (p === 'day after tomorrow' || p === 'overmorrow') {
    const t = new Date(now);
    t.setDate(t.getDate() + 2);
    return fmt(t);
  }
  if (p.includes('monday')) {
    const t = new Date(now);
    t.setDate(t.getDate() + ((1 - t.getDay() + 7) % 7 || 7));
    return fmt(t);
  }
  if (p.includes('sunday')) {
    const t = new Date(now);
    t.setDate(t.getDate() + ((7 - t.getDay() + 7) % 7 || 7));
    return fmt(t);
  }
  if (p.includes('saturday') || p.includes('weekend')) {
    const t = new Date(now);
    t.setDate(t.getDate() + ((6 - t.getDay() + 7) % 7 || 7));
    return fmt(t);
  }

  // Try direct date string parsing
  const d = new Date(datePhrase);
  if (!isNaN(d.getTime())) return fmt(d);

  return '';
}

export function resolveTimeIST(timePhrase?: string): string | undefined {
  if (!timePhrase) return undefined;
  const p = timePhrase.toLowerCase().trim();

  // Special named times
  if (p === 'morning') return '09:00';
  if (p === 'noon' || p === 'midday') return '12:00';
  if (p === 'afternoon') return '14:00';
  if (p === 'evening') return '18:00';
  if (p === 'night') return '20:00';

  // 12-hour format e.g. "9 AM", "10:30 AM", "5 PM", "6:15 PM"
  const match = p.match(/(\d{1,2})(?::(\d{2}))?\s*(am|pm)/i);
  if (match) {
    let hours = parseInt(match[1], 10);
    const minutes = match[2] ? parseInt(match[2], 10) : 0;
    const meridian = match[3].toLowerCase();

    if (hours < 1 || hours > 12 || minutes >= 60) return undefined;
    if (meridian === 'pm' && hours < 12) hours += 12;
    if (meridian === 'am' && hours === 12) hours = 0;

    return `${String(hours).padStart(2, '0')}:${String(minutes).padStart(2, '0')}`;
  }

  // 24-hour format e.g. "17:00", "09:00"
  const match24 = p.match(/^([01]?\d|2[0-3]):([0-5]\d)$/);
  if (match24) {
    return `${match24[1].padStart(2, '0')}:${match24[2]}`;
  }

  return undefined;
}

// ─── Comprehensive Strict Field Extraction (Module 3) ─────────────────────────

/**
 * Extracts task fields from natural language WITHOUT combining dates/times into the title:
 * - "add poy to the date of 23rd december" -> title: "Poy", dueDate: "2026-12-23", time: null
 * - "add pot in this application" -> title: "Pot", target: "lifeos", no date, no time, no category, no location
 * - "add pot in gtasks" -> title: "Pot", target: "gtasks"
 * - "remind me to call Ravi tomorrow at 10 AM" -> title: "Call Ravi", date=tomorrow, time="10:00"
 * - "add a gym session every Monday at 7 AM" -> title: "Gym session", recurring="weekly", time="07:00", lifeArea="health"
 * - "create a meeting with Arun at Starbucks" -> title: "Meeting with Arun", location="Starbucks", lifeArea="communication"
 */
export function extractTaskData(prompt: string): ExtractedTaskData {
  let cleaned = prompt.trim().replace(/[.,;!?]+$/, '').trim();
  const lower = cleaned.toLowerCase();

  // 1. Detect target (Google Tasks vs Life OS)
  let target: 'lifeos' | 'gtasks' = 'lifeos';
  if (
    lower.includes('in gtasks') ||
    lower.includes('to gtasks') ||
    lower.includes('in google tasks') ||
    lower.includes('to google tasks') ||
    lower.includes('on google tasks')
  ) {
    target = 'gtasks';
    cleaned = cleaned.replace(/\b(in|to|on)\s+(gtasks|google\s+tasks)\b/gi, '').trim();
  } else if (
    lower.includes('in this application') ||
    lower.includes('in this app') ||
    lower.includes('in life os') ||
    lower.includes('to life os')
  ) {
    target = 'lifeos';
    cleaned = cleaned.replace(/\b(in|to)\s+(this\s+application|this\s+app|life\s+os)\b/gi, '').trim();
  }

  // 2. Extract Recurring
  let recurring: 'daily' | 'weekly' | 'weekdays' | 'none' = 'none';
  if (/\bevery\s+monday\b/i.test(cleaned)) {
    recurring = 'weekly';
    cleaned = cleaned.replace(/\bevery\s+monday\b/gi, '').trim();
  } else if (/\bevery\s+day\b|\bdaily\b/i.test(cleaned)) {
    recurring = 'daily';
    cleaned = cleaned.replace(/\bevery\s+day\b|\bdaily\b/gi, '').trim();
  } else if (/\bweekdays\b/i.test(cleaned)) {
    recurring = 'weekdays';
    cleaned = cleaned.replace(/\bweekdays\b/gi, '').trim();
  }

  // 3. Extract Time (e.g. "at 7 AM", "at 5:30 PM", "at 10:00")
  let plannedStartTime: string | undefined;
  const timeMatch = cleaned.match(/\bat\s+(\d{1,2}(?::\d{2})?\s*(?:am|pm)?|\d{1,2}:\d{2})\b/i);
  if (timeMatch) {
    plannedStartTime = resolveTimeIST(timeMatch[1]);
    cleaned = cleaned.replace(timeMatch[0], '').trim();
  }

  // 4. Extract Explicit Calendar Dates (e.g. "to the date of 23rd december", "on 23rd december", "23rd dec")
  let dueDate: string | undefined;
  const now = new Date(new Date().toLocaleString('en-US', { timeZone: 'Asia/Kolkata' }));
  const currentYear = now.getFullYear();
  const pad = (n: number) => String(n).padStart(2, '0');

  // Match pattern: (prefix)? (day) (month) (optional year)?
  // e.g. "to the date of 23rd december", "on 23rd dec 2026", "23rd december"
  const explicitDateRegex = /(?:(?:to|for|on)\s+the\s+date\s+of\s+|(?:to|for|on|due\s+on|by)\s+)?\b(\d{1,2})(?:st|nd|rd|th)?\s+(january|february|march|april|may|june|july|august|september|october|november|december|jan|feb|mar|apr|jun|jul|aug|sep|sept|oct|nov|dec)(?:\s+(\d{4}))?\b/i;
  const expMatch = cleaned.match(explicitDateRegex);

  if (expMatch) {
    const day = parseInt(expMatch[1], 10);
    const monthStr = expMatch[2].toLowerCase();
    const month = MONTH_MAP[monthStr] || 1;
    const year = expMatch[3] ? parseInt(expMatch[3], 10) : currentYear;

    dueDate = `${year}-${pad(month)}-${pad(day)}`;
    cleaned = cleaned.replace(expMatch[0], '').trim();
  } else {
    // Match month first: e.g. "december 23", "dec 23rd"
    const monthFirstRegex = /(?:(?:to|for|on)\s+the\s+date\s+of\s+|(?:to|for|on|due\s+on|by)\s+)?\b(january|february|march|april|may|june|july|august|september|october|november|december|jan|feb|mar|apr|jun|jul|aug|sep|sept|oct|nov|dec)\s+(\d{1,2})(?:st|nd|rd|th)?(?:\s+(\d{4}))?\b/i;
    const mExpMatch = cleaned.match(monthFirstRegex);
    if (mExpMatch) {
      const month = MONTH_MAP[mExpMatch[1].toLowerCase()] || 1;
      const day = parseInt(mExpMatch[2], 10);
      const year = mExpMatch[3] ? parseInt(mExpMatch[3], 10) : currentYear;

      dueDate = `${year}-${pad(month)}-${pad(day)}`;
      cleaned = cleaned.replace(mExpMatch[0], '').trim();
    }
  }

  // 5. Extract Relative Dates (e.g. "tomorrow", "day after tomorrow", "today", "next monday")
  if (!dueDate) {
    const relDateRegex = /(?:(?:to|for|on)\s+the\s+date\s+of\s+|(?:to|for|on|due\s+on|by)\s+)?\b(tomorrow|day\s+after\s+tomorrow|overmorrow|today|this\s+weekend|next\s+monday|next\s+week)\b/i;
    const dateMatch = cleaned.match(relDateRegex);
    if (dateMatch) {
      dueDate = resolveKolkataDate(dateMatch[1]);
      cleaned = cleaned.replace(dateMatch[0], '').trim();
    }
  }

  // 6. Extract Day of Week: e.g. "for Sunday", "on Monday"
  if (!dueDate) {
    const dowRegex = /(?:(?:to|for|on)\s+the\s+date\s+of\s+|(?:to|for|on|due\s+on|by)\s+)?\b(monday|tuesday|wednesday|thursday|friday|saturday|sunday)\b/i;
    const dowMatch = cleaned.match(dowRegex);
    if (dowMatch) {
      dueDate = resolveKolkataDate(dowMatch[1]);
      cleaned = cleaned.replace(dowMatch[0], '').trim();
    }
  }

  // 7. Extract Physical Location (e.g. "at Starbucks", "at Apollo Hospital")
  let location: string | undefined;
  const locMatch = cleaned.match(/\b(?:at|in)\s+([A-Z][a-zA-Z0-9\s]+?)(?=\s+(?:tomorrow|at|for|to)|$)/);
  if (locMatch && !locMatch[1].toLowerCase().includes('application') && !locMatch[1].toLowerCase().includes('app')) {
    location = locMatch[1].trim();
    cleaned = cleaned.replace(locMatch[0], '').trim();
  }

  // 8. Normalize meeting phrases and strip command verbs
  if (/^(create|schedule|add)\s+a\s+meeting\s+with\s+/i.test(cleaned)) {
    cleaned = cleaned.replace(/^(create|schedule|add)\s+a\s+meeting\s+with\s+/i, 'Meeting with ');
  } else {
    cleaned = cleaned
      .replace(/^(add\s+a\s+task\s+to|add\s+task\s+to|add\s+a\s+task|add\s+task|add\s+a|add|create\s+a\s+task|create\s+task|create\s+a|create|remind\s+me\s+to|remind\s+me|book\s+a|book|schedule\s+a|schedule)\s+/i, '')
      .trim();
  }

  // Strip dangling prepositions at the end or start e.g. "poy to the date of" -> already stripped
  cleaned = cleaned.replace(/\s+(?:to|for|on|at|by|in)\s*$/i, '').trim();
  cleaned = cleaned.replace(/^(?:to|for|on|at|by|in)\s+/i, '').trim();
  cleaned = cleaned.replace(/[.,;!?]+$/, '').trim();

  // 9. Safe Spelling Correction (Module 3.4) without altering proper nouns
  const words = cleaned.split(/\s+/);
  const correctedWords = words.map((w) => {
    // Preserve capitalized proper nouns
    if (w.length > 1 && w[0] === w[0].toUpperCase() && w.slice(1) === w.slice(1).toLowerCase()) {
      return w;
    }
    const lowerW = w.toLowerCase();
    if (SAFE_TYPO_MAP[lowerW]) {
      return SAFE_TYPO_MAP[lowerW];
    }
    return w;
  });
  cleaned = correctedWords.join(' ');

  // 10. Resolve category / LifeArea ONLY if user explicitly indicated or obvious context
  let lifeArea: LifeArea | undefined;
  const clower = cleaned.toLowerCase();
  if (clower.includes('personal task') || clower.includes('personal')) {
    cleaned = cleaned.replace(/\bpersonal\s+task\s+to\b|\bpersonal\s+task\b|\bpersonal\b/gi, '').trim();
    lifeArea = 'career';
  } else if (clower.includes('gym') || clower.includes('workout') || clower.includes('exercise')) {
    lifeArea = 'health';
  } else if (clower.includes('meeting') || clower.includes('call') || clower.includes('meet')) {
    lifeArea = 'communication';
  } else if (clower.includes('shopping') || clower.includes('groceries') || clower.includes('vegetables')) {
    lifeArea = 'creativity'; // mapped into lifeArea
  } else if (clower.includes('code') || clower.includes('study') || clower.includes('assignment')) {
    lifeArea = 'technical';
  }

  // Clean title capitalization
  let title = cleaned.trim();
  if (title.length > 0) {
    title = title.charAt(0).toUpperCase() + title.slice(1);
  } else {
    title = 'Task';
  }

  const priority: TaskPriority = 'medium';

  return {
    title,
    dueDate: dueDate || '',
    plannedStartTime,
    priority,
    lifeArea: lifeArea || 'technical',
    recurring,
    notes: location,
    target,
  };
}

// ─── Main Dispatcher ─────────────────────────────────────────────────────────

export async function processNovaMessage(req: NovaChatRequest): Promise<NovaChatResponse> {
  const startTime = Date.now();
  const query = (req.userQuery || req.messages[req.messages.length - 1]?.content || '').trim();
  const convId = req.conversationId || 'default';
  const memory = req.memory || getSessionMemory(convId);
  const intent = detectIntent(query, memory);

  req.signal?.throwIfAborted();
  const date = req.lifeOsContext?.today || today();
  const lists = req.taskLists ?? [];
  const pending = (req.tasks ?? []).filter(t => !t.isDeleted && !isTaskCompletedForDate(t, lists, date));
  const tasksLink = { label: 'View Tasks', section: 'tasks' };
  const local = (reply: string, actionButton?: NovaChatResponse['actionButton']): NovaChatResponse => ({
    reply, intent, actionButton, provider: 'Life OS', model: 'local', latencyMs: Date.now() - startTime,
  });

  // ── 1. CASUAL CHAT / GREETING ──────────────────────────────────────────────
  if (intent === 'CASUAL_CHAT') {
    return local('Hi! I can plan your day, manage your tasks and notes, or answer questions with cloud AI.');
  }

  // ── 2. STRUCTURED GROCERY & NOTE COMMANDS ────────────────────────────────
  if (req.appOps?.addGroceryItem) {
    const groceryMatch =
      query.match(/^(?:please\s+)?(?:add|put|buy)\s+(.+?)\s+(?:to|into|on)\s+(?:my\s+|the\s+)?(?:grocery|shopping)(?:\s+list)?$/i) ||
      query.match(/^grocery\s*:\s*(.+)$/i);
    if (groceryMatch?.[1]) {
      const rawItems = groceryMatch[1]
        .split(/\s*(?:,| and )\s*/i)
        .map((s) => s.trim())
        .filter(Boolean);
      if (rawItems.length > 0) {
        for (const itemName of rawItems) {
          req.appOps.addGroceryItem({
            name: itemName.charAt(0).toUpperCase() + itemName.slice(1),
            quantity: 1,
            unit: 'pcs',
            category: 'other',
          });
        }
        return {
          reply: `🛒 Added **${rawItems.join(', ')}** to your active **Grocery List**.`,
          intent: 'TASK_CREATE',
          provider: 'Life OS Grocery Engine',
          model: 'grocery-action-v1',
          latencyMs: Date.now() - startTime,
          actionButton: { label: 'Open Grocery List', section: 'groceries' },
        };
      }
    }
  }

  if (req.appOps?.addNote) {
    const noteMatch = query.match(/^(?:please\s+)?(?:create|add|save|make|write)\s+(?:a\s+)?note(?:\s+titled|\s+called|\s*:\s*|\s+about|\s+for)?\s+(.+)$/i);
    if (noteMatch?.[1]) {
      const rawTitle = noteMatch[1].trim().replace(/^["']|["']$/g, '');
      const [titlePart, ...bodyParts] = rawTitle.split(/\s*[-:]\s*/);
      const noteTitle = (titlePart || rawTitle).trim();
      const noteBody = bodyParts.join(': ').trim() || `Created via Nova AI on ${new Date().toLocaleDateString()}.`;
      await req.appOps.addNote({
        title: noteTitle,
        content: noteBody,
        category: 'General',
        isPinned: false,
      });
      return {
        reply: `📝 Created note **"${noteTitle}"** in your Notes workspace.`,
        intent: 'TASK_CREATE',
        provider: 'Life OS Notes Engine',
        model: 'notes-action-v1',
        latencyMs: Date.now() - startTime,
        actionButton: { label: 'Open Notes', section: 'notes' },
      };
    }
  }

  // ── 3. NAVIGATION HELP ("where to see", "where can I see it") ───────────────
  if (intent === 'NAVIGATION_HELP') {
    if (memory.lastTask?.target === 'gtasks') {
      return {
        reply: getGoogleTasksNavigationMarkdown(),
        intent,
        provider: 'Google Tasks Integration',
        model: 'navigation-helper',
        latencyMs: Date.now() - startTime,
      };
    }

    const taskName = memory.lastTask?.title || 'your task';
    return {
      reply: `You can view **${taskName}** under **Tasks** in the left navigation menu. It is also visible under today's missions on your Home dashboard.\n\nClick the **View Tasks** button below to navigate there directly.`,
      intent,
      provider: 'Life OS Navigation',
      model: 'navigation-helper',
      latencyMs: Date.now() - startTime,
      actionButton: {
        label: 'View Tasks',
        section: 'tasks',
      },
    };
  }

  // ── 4. TASK CREATION ───────────────────────────────────────────────────────
  if (intent === 'TASK_CREATE') {
    if (/^(?:please )?(?:(?:add|create|make) (?:a )?task(?: to)?|remind me(?: to)?)$/i.test(query)) {
      return local('Include a title, for example “Add a task to call Ravi”.', tasksLink);
    }
    const taskData = extractTaskData(query.replace(/^please\s+/i, '').replace(/^(new task|make (?:a )?task|create (?:a )?reminder)\s+/i, 'add '));

    // TARGET: GOOGLE TASKS
    if (taskData.target === 'gtasks') {
      const gResult = await createGoogleTask({
        title: taskData.title,
        notes: taskData.notes,
        due: taskData.dueDate,
      });

      if (gResult.success) {
        const mem: TaskContextMemory = {
          lastTask: {
            id: gResult.task?.id,
            title: taskData.title,
            target: 'gtasks',
            dueDate: taskData.dueDate,
          },
          lastIntent: 'TASK_CREATE',
        };
        updateSessionMemory(mem, convId);

        return {
          reply: `Done! I've added **${taskData.title}** to Google Tasks (${gResult.list || 'My Tasks'}).\n\nYou can access it at [tasks.google.com](https://tasks.google.com), in Google Calendar, or the Gmail side panel.`,
          intent,
          provider: 'Google Tasks API',
          model: 'v1/tasks',
          latencyMs: Date.now() - startTime,
          updatedMemory: mem,
        };
      } else {
        return {
          reply: isGoogleTasksConnected()
            ? `⚠️ **Google Tasks Error:** ${gResult.error || 'Failed to create task in Google Tasks.'}`
            : `ℹ️ **Google Tasks Connection Required**\n\nTo add **${taskData.title}** directly to Google Tasks, an authorized Google account connection is needed.\n\nIn the meantime, you can create tasks directly at [tasks.google.com](https://tasks.google.com), or tell me *"Add ${taskData.title} in this application"* to save it inside Life OS.`,
          intent,
          provider: 'Google Tasks API',
          model: 'v1/tasks',
          latencyMs: Date.now() - startTime,
        };
      }
    }

    // TARGET: LIFE OS INTERNAL TASKS
    if (req.appOps?.addTask) {
      try {
        const created = await req.appOps.addTask({
          title: taskData.title,
          description: taskData.description,
          lifeArea: taskData.lifeArea || 'technical',
          dueDate: taskData.dueDate || '',
          plannedStartTime: taskData.plannedStartTime,
          priority: taskData.priority,
          recurring: taskData.recurring !== 'none' ? taskData.recurring : undefined,
          notes: taskData.notes,
          status: 'not-started',
        });

        const mem: TaskContextMemory = {
          lastTask: {
            id: created.id,
            title: created.title,
            target: 'lifeos',
            dueDate: created.dueDate,
            plannedStartTime: created.plannedStartTime,
            notes: created.notes,
          },
          lastIntent: 'TASK_CREATE',
        };
        updateSessionMemory(mem, convId);

        const dateSuffix = created.dueDate ? ` for ${created.dueDate}` : '';
        const timeSuffix = created.plannedStartTime ? ` at ${created.plannedStartTime}` : '';

        return {
          reply: `Done! I've added ${created.title}${dateSuffix}${timeSuffix} to your Life OS Tasks. You can find it under Tasks in the left navigation.`,
          intent,
          provider: 'Life OS Data Engine',
          model: 'storage-put',
          latencyMs: Date.now() - startTime,
          createdTask: created,
          updatedMemory: mem,
          actionButton: {
            label: 'View Task',
            section: 'tasks',
          },
        };
      } catch (err) {
        const msg = err instanceof Error ? err.message : String(err);
        return {
          reply: `⚠️ **Task Creation Failed:** Could not save "${taskData.title}" to storage (${msg}). Please try again.`,
          intent,
          provider: 'Life OS Data Engine',
          model: 'storage-error',
          isError: true,
          latencyMs: Date.now() - startTime,
        };
      }
    }
    return local('Open Tasks to add this task.', tasksLink);
  }

  if (intent === 'TASK_DELETE') {
    return local('Choose the task to delete in Tasks. You can undo it there.', tasksLink);
  }

  if (intent === 'TASK_COMPLETE' || intent === 'TASK_UPDATE') {
    const change = query.match(/\s+(?:to|at)\s+((?:today|tomorrow)(?:\s+at\s+)?(?:\d{1,2}(?::\d{2})?\s*(?:am|pm)?)?|\d{1,2}(?::\d{2})?\s*(?:am|pm)?|evening|morning|afternoon|noon)$/i);
    const name = (intent === 'TASK_UPDATE' && change ? query.slice(0, change.index) : query)
      .replace(/^(?:please\s+)?(?:move|reschedule|change|update|edit|shift|postpone|push|complete|finish|mark|check off|done)\s+/i, '')
      .replace(/^(?:(?:my|the)\s+)?task\s+/i, '').replace(/\s+(?:as\s+)?(?:done|completed?)$/i, '').trim().toLowerCase();
    const matches = pending.filter(t => /^(it|that|this task)$/.test(name)
      ? memory.lastTask?.target === 'lifeos' && t.id === memory.lastTask.id
      : t.title.trim().toLowerCase() === name);
    if (matches.length !== 1 || !req.appOps) {
      return local(matches.length > 1 ? 'Several tasks share this name. Choose one in Tasks.'
        : "I couldn't find a matching pending task. Specify its exact name.", tasksLink);
    }
    const task = matches[0];
    if (intent === 'TASK_COMPLETE') {
      await req.appOps.completeTask(task.id);
      return local(`Completed **${task.title}**.`, tasksLink);
    }
    const when = change?.[1] ?? '';
    const day = when.match(/^(today|tomorrow)/i)?.[1];
    const time = when.replace(/^(today|tomorrow)(\s+at)?/i, '').trim();
    const clock = resolveTimeIST(time);
    if ((!day && !clock) || (time && (!clock || !/^([01]\d|2[0-3]):[0-5]\d$/.test(clock)))) {
      return local('Use a time like “move it to 5 PM” or “move it to tomorrow”.', tasksLink);
    }
    const dueDate = day && resolveKolkataDate(day);
    const updated = { ...task, ...(dueDate && { dueDate, targetDate: dueDate, scheduledDate: dueDate }),
      ...(clock && { plannedStartTime: clock, startTime: clock }) };
    await req.appOps.updateTask(updated);
    updateSessionMemory({ lastTask: { id: task.id, title: task.title, target: 'lifeos',
      dueDate: updated.dueDate, plannedStartTime: updated.plannedStartTime }, lastIntent: intent }, convId);
    return { ...local(`I've moved **${task.title}** to ${[day && updated.dueDate, clock].filter(Boolean).join(' at ')}.`, tasksLink),
      updatedMemory: getSessionMemory(convId) };
  }

  if (intent === 'DAY_PLAN' || intent === 'TASK_LIST') {
    const plan = intent === 'DAY_PLAN';
    const priority = { critical: 0, high: 1, medium: 2, low: 3 };
    const due = (t: Task) => isTaskInRoutineList(t, lists) ? date : t.dueDate || '9999';
    const ranked = pending.slice().sort((a, b) =>
      Number(due(a) > date) - Number(due(b) > date) ||
      priority[a.priority] - priority[b.priority] || due(a).localeCompare(due(b)));
    const shortlist = plan || /\btop 3\b/i.test(query);
    const blocks = plan ? (req.lifeOsContext?.schedules ?? []).filter(s => !s.date || s.date === date)
      .sort((a, b) => (a.startTime || '').localeCompare(b.startTime || ''))
      .map(s => `${s.startTime || ''}–${s.endTime || ''}  ${s.title}`) : [];
    const items = ranked.slice(0, shortlist ? 3 : 12).map((t, i) => {
      const label = isTaskInRoutineList(t, lists) ? 'Routine' : t.dueDate === date ? 'Today' :
        t.dueDate && t.dueDate < date ? 'Overdue ' + t.dueDate : t.dueDate;
      return `${i + 1}. **${t.title}** · ${[t.priority, label, t.startTime || t.plannedStartTime].filter(Boolean).join(' · ')}`;
    });
    return local([
      blocks.length ? '**Today’s schedule**\n' + blocks.join('\n') : '',
      items.length ? `**${shortlist ? 'Suggested priorities' : 'Pending tasks'} · ${pending.length} pending**\n` + items.join('\n')
        : 'You have **no pending tasks** in Life OS.',
    ].filter(Boolean).join('\n\n'), tasksLink);
  }

  const selected = req.newsContext?.find(a => query === 'Summarize this news article — ' + a.title);
  if (selected && selected.description) {
    return local([selected.title, selected.description, selected.source, selected.publishedAt].filter(Boolean).join('\n\n'),
      { label: 'Open News', section: 'pulse' });
  }
  if (intent === 'NEWS_SEARCH' && /^(?:give me a crisp live news briefing|(?:saved |live )?news(?: briefing)?$|(?:saved )?headlines$)/i.test(query)) {
    const articles = req.newsContext?.slice(0, 5) ?? [];
    return local(articles.length ? '**Saved headlines**\n\n' + articles.map(a =>
      [a.url ? `[${a.title}](${a.url})` : a.title, a.source, a.publishedAt].filter(Boolean).join(' · ')).join('\n\n')
      : 'No saved headlines yet. Open News while online to refresh the feed.', { label: 'Open News', section: 'pulse' });
  }

  const math = query.match(/^(-?\d+(?:\.\d+)?)\s*([+*/×÷-])\s*(-?\d+(?:\.\d+)?)$/);
  if (math) {
    const a = Number(math[1]), b = Number(math[3]);
    const result = math[2] === '+' ? a + b : math[2] === '-' ? a - b : /[×*]/.test(math[2]) ? a * b : a / b;
    return local(Number.isFinite(result) ? `${query} = **${result}**` : 'This calculation has no finite result.');
  }

  const fact = getVerifiedCurrentAffairsResponse(query);
  if (fact) return local(fact);
  const subject = query.match(/^(?:who (?:is|was)|what (?:is|are)|explain|define|tell me about)\s+(.{2,70})[?]?$/i)?.[1].replace(/[?.!]+$/, '');
  const publicTopic = subject && /^[\p{L}\p{M}\d .'-]+$/u.test(subject) &&
    !/\b(my|our|me|account|password|address|phone|email|tasks?|key|secret|token)\b/i.test(subject)
    ? subject : undefined;
  if (req.guest) {
    return { ...local(publicTopic ? 'Look up this topic on Wikipedia, or sign in for a cloud answer.'
      : 'Sign in for cloud chat. I can help with tasks, a day plan, saved headlines and basic calculations here.'),
      publicTopic };
  }
  if (typeof navigator !== 'undefined' && navigator.onLine === false) {
    return { ...local('You’re offline. You can still plan your day, view tasks and read saved headlines.'), isError: true, cloudReply: true };
  }

  const workspace = /\b(tasks?|missions?|projects?|milestones?|routines?|roadmap|agenda|schedule|life os)\b/i.test(query);
  const history = req.messages.at(-1)?.role === 'user' && req.messages.at(-1)?.content === query
    ? req.messages : [...req.messages, { role: 'user' as const, content: query }];
  const result = await sendLiveAiChat(history,
    intent === 'NEWS_SEARCH' || intent === 'CURRENT_AFFAIRS' ? req.newsContext : [],
    workspace ? {
      ...req.lifeOsContext,
      routines: (req.tasks ?? []).filter(t => !t.isDeleted && isTaskInRoutineList(t, lists)).slice(0, 10)
        .map(t => ({ title: t.title, completedToday: isTaskCompletedForDate(t, lists, date), time: t.startTime || t.plannedStartTime })),
      projects: req.projects?.slice(0, 8).map(p => ({ name: p.name, status: p.status })),
      milestones: req.milestones?.slice(0, 8).map(m => ({ month: m.month, title: m.title, status: m.status })),
    } : undefined, req.aiSettings?.provider, req.aiSettings?.model, req.signal);
  return {
    reply: result.success ? result.reply : result.reply + '\n\nLocal tasks, day plans and saved headlines still work.',
    intent, provider: result.provider, model: result.model, latencyMs: Date.now() - startTime,
    fallbackUsed: result.fallbackUsed, fallbackNotice: result.fallbackUsed ? 'Backup provider' : undefined,
    isError: !result.success, cloudReply: true, publicTopic: result.success ? undefined : publicTopic,
    actionButton: result.errorCode === 'missing_key' ? { label: 'Settings', section: 'settings' } : undefined,
  };
}
