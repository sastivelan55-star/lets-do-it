// Pure, XSS-safe subtask utilities for Main Tasks and Daily Routines.
// Normalizes legacy tasks missing `subtasks` (or carrying `inlineSubtasks`)
// and enforces input sanitization, caps, and local-day reset semantics.

import type { Subtask, Task } from '../types';
import { today } from './dates';
import { parseAiJsonArray } from '../services/aiService';

export const MAX_SUBTASKS_PER_TASK = 25;
export const MAX_SUBTASK_TITLE_LENGTH = 200;

export interface SubtaskValidationResult {
  valid: boolean;
  title: string;
  error?: string;
}

export interface SubtaskProgress {
  total: number;
  completed: number;
  percent: number;
}

export function isRoutineOrRecurringTask(
  task: Pick<Task, 'isRoutine' | 'recurring'>
): boolean {
  return Boolean(task.isRoutine || (task.recurring && task.recurring !== 'none'));
}

function stripControlChars(value: string): string {
  // Replace control characters (ASCII 0x00–0x1F and 0x7F) with spaces, keeping printable text intact.
  let out = '';
  for (let i = 0; i < value.length; i++) {
    const code = value.charCodeAt(i);
    if (code <= 0x1f || code === 0x7f) {
      out += ' ';
    } else {
      out += value[i];
    }
  }
  return out;
}

/**
 * Sanitizes a subtask title as plain text (never HTML-interpreted in React).
 * Trims whitespace, strips control characters, rejects empty values and values over 200 chars.
 */
export function sanitizeSubtaskTitle(raw: string): SubtaskValidationResult {
  if (typeof raw !== 'string') {
    return { valid: false, title: '', error: 'Subtask title must be text.' };
  }

  const cleaned = stripControlChars(raw).replace(/\s+/g, ' ').trim();
  if (!cleaned) {
    return { valid: false, title: '', error: 'Subtask title cannot be empty.' };
  }
  if (cleaned.length > MAX_SUBTASK_TITLE_LENGTH) {
    return {
      valid: false,
      title: cleaned,
      error: `Subtask title must be ${MAX_SUBTASK_TITLE_LENGTH} characters or fewer.`,
    };
  }
  return { valid: true, title: cleaned };
}

function makeSubtaskId(seed = 0): string {
  return `sub-${Date.now()}-${seed}-${Math.random().toString(36).slice(2, 7)}`;
}

/**
 * Safely coerces an arbitrary subtask-like item into a valid `Subtask` object.
 */
export function normalizeSubtaskList(
  rawList: unknown,
  fallbackCreatedAt?: string
): Subtask[] {
  if (!Array.isArray(rawList)) return [];
  const defaultCreated = fallbackCreatedAt || new Date().toISOString();
  const result: Subtask[] = [];
  const seenIds = new Set<string>();

  for (let i = 0; i < rawList.length; i++) {
    const item = rawList[i];
    if (!item || typeof item !== 'object') continue;
    const rec = item as Record<string, unknown>;
    const rawTitle = typeof rec.title === 'string' ? stripControlChars(rec.title).replace(/\s+/g, ' ').trim() : '';
    if (!rawTitle) continue;

    let id = typeof rec.id === 'string' && rec.id.trim() ? rec.id.trim() : makeSubtaskId(i);
    if (seenIds.has(id)) {
      id = makeSubtaskId(i);
    }
    seenIds.add(id);

    const createdAt =
      typeof rec.createdAt === 'string' && rec.createdAt.trim()
        ? rec.createdAt
        : defaultCreated;

    result.push({
      id,
      title: rawTitle,
      completed: Boolean(rec.completed),
      createdAt,
    });
  }

  return result;
}

/**
 * Always returns a normalized `Subtask[]` for a task (falling back to legacy `inlineSubtasks`
 * when `subtasks` is missing or empty while `inlineSubtasks` contains items).
 */
export function normalizeSubtasks(
  task: Partial<Pick<Task, 'subtasks' | 'inlineSubtasks' | 'createdAt'>> | null | undefined
): Subtask[] {
  if (!task) return [];
  if (Array.isArray(task.subtasks) && task.subtasks.length > 0) {
    return normalizeSubtaskList(task.subtasks, task.createdAt);
  }
  if (Array.isArray(task.inlineSubtasks) && task.inlineSubtasks.length > 0) {
    return normalizeSubtaskList(task.inlineSubtasks, task.createdAt);
  }
  return [];
}

/**
 * Ensures a Task record always has `subtasks` initialized to a valid array (`[]` when absent).
 */
export function normalizeTaskSubtasks(task: Task): Task {
  const normalized = normalizeSubtasks(task);
  if (Array.isArray(task.subtasks) && task.subtasks.length === normalized.length) {
    const allMatch = normalized.every(
      (s, i) =>
        task.subtasks?.[i]?.id === s.id &&
        task.subtasks?.[i]?.title === s.title &&
        task.subtasks?.[i]?.completed === s.completed &&
        task.subtasks?.[i]?.createdAt === s.createdAt
    );
    if (allMatch) return task;
  }
  return {
    ...task,
    subtasks: normalized,
  };
}

/**
 * Returns the effective subtasks for a given local calendar date (`YYYY-MM-DD`).
 * Daily Routines automatically reset all subtasks to `completed: false` on a new day.
 */
export function getEffectiveSubtasksForDate(
  task: Partial<Pick<Task, 'subtasks' | 'inlineSubtasks' | 'createdAt' | 'isRoutine' | 'recurring' | 'subtasksDate' | 'lastCompletedDate'>>,
  targetDate: string = today()
): Subtask[] {
  const subs = normalizeSubtasks(task);
  if (subs.length === 0) return subs;
  if (!isRoutineOrRecurringTask(task)) return subs;

  const trackedDate = task.subtasksDate || task.lastCompletedDate;
  if (trackedDate && trackedDate !== targetDate) {
    return subs.map((s) => (s.completed ? { ...s, completed: false } : s));
  }
  return subs;
}

/**
 * Returns progress counts for a task's effective subtasks on `targetDate`.
 */
export function getSubtaskProgress(
  task: Partial<Pick<Task, 'subtasks' | 'inlineSubtasks' | 'createdAt' | 'isRoutine' | 'recurring' | 'subtasksDate' | 'lastCompletedDate'>>,
  targetDate: string = today()
): SubtaskProgress {
  const subs = getEffectiveSubtasksForDate(task, targetDate);
  const total = subs.length;
  const completed = subs.filter((s) => s.completed).length;
  const percent = total === 0 ? 0 : Math.round((completed / total) * 100);
  return { total, completed, percent };
}

function mirrorInlineSubtasks(
  subtasks: Subtask[]
): { id: string; title: string; completed: boolean }[] {
  return subtasks.map(({ id, title, completed }) => ({ id, title, completed }));
}

function applySubtasksUpdate(
  task: Task,
  nextSubtasks: Subtask[],
  nowIso: string,
  todayStr: string
): Task {
  return {
    ...task,
    subtasks: nextSubtasks,
    inlineSubtasks: mirrorInlineSubtasks(nextSubtasks),
    ...(isRoutineOrRecurringTask(task) ? { subtasksDate: todayStr } : {}),
    updatedAt: nowIso,
  };
}

export function addSubtask(
  task: Task,
  rawTitle: string,
  nowIso: string = new Date().toISOString(),
  todayStr: string = today()
): { task: Task; added?: Subtask; error?: string } {
  const current = getEffectiveSubtasksForDate(task, todayStr);
  if (current.length >= MAX_SUBTASKS_PER_TASK) {
    return {
      task,
      error: `Maximum of ${MAX_SUBTASKS_PER_TASK} subtasks reached for this task.`,
    };
  }

  const check = sanitizeSubtaskTitle(rawTitle);
  if (!check.valid) {
    return { task, error: check.error };
  }

  const added: Subtask = {
    id: makeSubtaskId(current.length),
    title: check.title,
    completed: false,
    createdAt: nowIso,
  };
  return {
    task: applySubtasksUpdate(task, [...current, added], nowIso, todayStr),
    added,
  };
}

export function appendSubtasksBatch(
  task: Task,
  rawTitles: string[],
  nowIso: string = new Date().toISOString(),
  todayStr: string = today()
): { task: Task; addedCount: number; error?: string } {
  const current = getEffectiveSubtasksForDate(task, todayStr);
  const remaining = MAX_SUBTASKS_PER_TASK - current.length;
  if (remaining <= 0) {
    return {
      task,
      addedCount: 0,
      error: `Maximum of ${MAX_SUBTASKS_PER_TASK} subtasks reached for this task.`,
    };
  }

  const seen = new Set(current.map((s) => s.title.toLowerCase()));
  const additions: Subtask[] = [];
  for (let i = 0; i < rawTitles.length && additions.length < remaining; i++) {
    const check = sanitizeSubtaskTitle(rawTitles[i]);
    if (!check.valid) continue;
    const key = check.title.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    additions.push({
      id: makeSubtaskId(current.length + additions.length),
      title: check.title,
      completed: false,
      createdAt: nowIso,
    });
  }

  if (additions.length === 0) {
    return { task, addedCount: 0 };
  }

  return {
    task: applySubtasksUpdate(task, [...current, ...additions], nowIso, todayStr),
    addedCount: additions.length,
  };
}

export function toggleSubtask(
  task: Task,
  subtaskId: string,
  nowIso: string = new Date().toISOString(),
  todayStr: string = today()
): Task {
  const current = getEffectiveSubtasksForDate(task, todayStr);
  const next = current.map((s) =>
    s.id === subtaskId ? { ...s, completed: !s.completed } : s
  );
  return applySubtasksUpdate(task, next, nowIso, todayStr);
}

export function updateSubtaskTitle(
  task: Task,
  subtaskId: string,
  rawTitle: string,
  nowIso: string = new Date().toISOString(),
  todayStr: string = today()
): { task: Task; error?: string } {
  const check = sanitizeSubtaskTitle(rawTitle);
  if (!check.valid) {
    return { task, error: check.error };
  }
  const current = getEffectiveSubtasksForDate(task, todayStr);
  const next = current.map((s) =>
    s.id === subtaskId ? { ...s, title: check.title } : s
  );
  return { task: applySubtasksUpdate(task, next, nowIso, todayStr) };
}

export function deleteSubtask(
  task: Task,
  subtaskId: string,
  nowIso: string = new Date().toISOString(),
  todayStr: string = today()
): Task {
  const current = getEffectiveSubtasksForDate(task, todayStr);
  const next = current.filter((s) => s.id !== subtaskId);
  return applySubtasksUpdate(task, next, nowIso, todayStr);
}

/**
 * Resets all subtasks on a Daily Routine to `completed: false` for a new calendar day.
 */
export function resetRoutineSubtasksForDate(
  task: Task,
  targetDate: string = today(),
  nowIso: string = new Date().toISOString()
): Task {
  if (!isRoutineOrRecurringTask(task)) return task;
  const subs = normalizeSubtasks(task);
  if (subs.length === 0) return task;
  const resetSubs = subs.map((s) => (s.completed ? { ...s, completed: false } : s));
  return applySubtasksUpdate(task, resetSubs, nowIso, targetDate);
}

/**
 * Parses 3–5 actionable plain-text subtask suggestions from an AI Split response.
 */
export function parseAiSubtaskSuggestions(
  rawText: string,
  existingTitles: string[] = [],
  maxCount = 5
): string[] {
  if (!rawText || !rawText.trim()) return [];
  const existingSet = new Set(existingTitles.map((t) => t.trim().toLowerCase()));
  const seen = new Set<string>();
  const results: string[] = [];

  const jsonArray = parseAiJsonArray<unknown>(rawText);
  const candidates: string[] = jsonArray
    ? jsonArray.map((item) => {
        if (typeof item === 'string') return item;
        if (item && typeof item === 'object' && 'title' in item && typeof (item as { title: unknown }).title === 'string') {
          return (item as { title: string }).title;
        }
        return '';
      })
    : rawText
        .split(/\r?\n/)
        .map((line) => line.replace(/^\s*(?:[-*•]|\d+[.)])\s+/, '').trim())
        .filter((line) => line.length > 0 && !line.startsWith('```'));

  for (const candidate of candidates) {
    if (results.length >= maxCount) break;
    const cleaned = candidate.replace(/^["'`]+|["'`]+$/g, '').trim();
    const check = sanitizeSubtaskTitle(cleaned);
    if (!check.valid) continue;
    const key = check.title.toLowerCase();
    if (existingSet.has(key) || seen.has(key)) continue;
    seen.add(key);
    results.push(check.title);
  }

  return results;
}
