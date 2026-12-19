// Multi-List Board & Zero-Data-Loss Migration Utilities
// Manages TaskList normalization, plain-text sanitization, Starred syncing,
// backward-compatible task list assignment, and next-day reset for isRoutineList lists.

import type { CustomTaskList, Task, TaskList } from '../types';
import { today } from './dates';
import {
  getEffectiveSubtasksForDate,
  isRoutineOrRecurringTask,
  normalizeSubtasks,
} from './subtaskUtils';

export const DEFAULT_MY_TASKS_LIST_ID = 'list-my-tasks';
export const DEFAULT_DAILY_ROUTINE_LIST_ID = 'list-daily-routine';

export const MAX_LIST_TITLE_LENGTH = 80;
export const MAX_TASK_TITLE_LENGTH = 250;

const TASK_LISTS_CACHE_PREFIX = 'lifeos_task_lists_v1_';

export interface TextValidationResult {
  valid: boolean;
  title: string;
  error?: string;
}

function stripControlChars(value: string): string {
  let out = '';
  for (let i = 0; i < value.length; i++) {
    const code = value.charCodeAt(i);
    out += code <= 0x1f || code === 0x7f ? ' ' : value[i];
  }
  return out;
}

export function sanitizeListTitle(raw: string): TextValidationResult {
  if (typeof raw !== 'string') {
    return { valid: false, title: '', error: 'List name must be text.' };
  }
  const cleaned = stripControlChars(raw).replace(/\s+/g, ' ').trim();
  if (!cleaned) {
    return { valid: false, title: '', error: 'List name cannot be empty.' };
  }
  if (cleaned.length > MAX_LIST_TITLE_LENGTH) {
    return {
      valid: false,
      title: cleaned,
      error: `List name must be ${MAX_LIST_TITLE_LENGTH} characters or fewer.`,
    };
  }
  return { valid: true, title: cleaned };
}

export function sanitizeTaskTitle(raw: string): TextValidationResult {
  if (typeof raw !== 'string') {
    return { valid: false, title: '', error: 'Task title must be text.' };
  }
  const cleaned = stripControlChars(raw).replace(/\s+/g, ' ').trim();
  if (!cleaned) {
    return { valid: false, title: '', error: 'Task title cannot be empty.' };
  }
  if (cleaned.length > MAX_TASK_TITLE_LENGTH) {
    return {
      valid: false,
      title: cleaned,
      error: `Task title must be ${MAX_TASK_TITLE_LENGTH} characters or fewer.`,
    };
  }
  return { valid: true, title: cleaned };
}

export function createDefaultTaskLists(nowIso: string = new Date().toISOString()): TaskList[] {
  return [
    {
      id: DEFAULT_MY_TASKS_LIST_ID,
      title: 'My Tasks',
      isRoutineList: false,
      visible: true,
      order: 0,
      createdAt: nowIso,
      color: '#8ab4f8',
      icon: 'CheckCircle2',
    },
    {
      id: DEFAULT_DAILY_ROUTINE_LIST_ID,
      title: 'Daily Routine',
      isRoutineList: true,
      visible: true,
      order: 1,
      createdAt: nowIso,
      color: '#f472b6',
      icon: 'Repeat',
    },
  ];
}

export function isTaskStarred(task: Pick<Task, 'starred' | 'isStarred'>): boolean {
  return Boolean(task.starred ?? task.isStarred);
}

/**
 * Normalizes `starred`/`isStarred` and `subtasks` on any Task record safely.
 */
export function normalizeTaskStarAndSubtasks(task: Task): Task {
  const star = isTaskStarred(task);
  const subtasks = normalizeSubtasks(task);
  return {
    ...task,
    starred: star,
    isStarred: star,
    subtasks,
    inlineSubtasks: subtasks.map(({ id, title, completed }) => ({ id, title, completed })),
  };
}

export function resolveDefaultListIdForTask(
  task: Partial<Pick<Task, 'listId' | 'isRoutine' | 'recurring'>>,
  availableLists?: TaskList[]
): string {
  const rawListId = typeof task.listId === 'string' ? task.listId.trim() : '';
  if (rawListId) {
    if (!availableLists || availableLists.some((l) => l.id === rawListId)) {
      return rawListId;
    }
  }
  if (isRoutineOrRecurringTask(task)) {
    const routineList = availableLists?.find((l) => l.isRoutineList);
    return routineList?.id || DEFAULT_DAILY_ROUTINE_LIST_ID;
  }
  const primaryList = availableLists?.find((l) => l.id === DEFAULT_MY_TASKS_LIST_ID) || availableLists?.[0];
  return primaryList?.id || DEFAULT_MY_TASKS_LIST_ID;
}

/**
 * Converts legacy `CustomTaskList` rows cleanly into `TaskList` objects.
 */
export function customListToTaskList(
  legacy: CustomTaskList,
  visible: boolean,
  fallbackOrder: number,
  nowIso: string = new Date().toISOString()
): TaskList {
  const cleanedTitle = sanitizeListTitle(legacy.name);
  const isLegacyHealthRoutine = legacy.id === 'list-health' || /routine/i.test(legacy.name);
  return {
    id: legacy.id,
    title: cleanedTitle.valid ? cleanedTitle.title : 'Untitled List',
    isRoutineList: isLegacyHealthRoutine,
    visible,
    order: typeof legacy.orderIndex === 'number' ? legacy.orderIndex : fallbackOrder,
    createdAt: legacy.createdAt || nowIso,
    color: legacy.color || '#8ab4f8',
    icon: legacy.icon || 'ListTodo',
  };
}

export interface MigrationResult {
  taskLists: TaskList[];
  tasks: Task[];
  listsChanged: boolean;
  tasksChanged: boolean;
}

/**
 * Zero-data-loss migration:
 * 1. Ensures default "My Tasks" and "Daily Routine" lists exist.
 * 2. Preserves all existing custom lists and dynamically creates fallback list entries for
 *    any orphaned task.listId values so no task is ever hidden or lost.
 * 3. Assigns tasks lacking a listId to "My Tasks" (or "Daily Routine" for daily routines).
 * 4. Normalizes `starred`/`isStarred` and `subtasks` to [] when absent.
 */
export function migrateTasksAndLists(
  rawTasks: Task[],
  existingLists?: TaskList[],
  legacyCustomLists?: CustomTaskList[],
  nowIso: string = new Date().toISOString()
): MigrationResult {
  const listMap = new Map<string, TaskList>();

  // 1. Seed existing TaskLists first
  if (Array.isArray(existingLists)) {
    for (let i = 0; i < existingLists.length; i++) {
      const item = existingLists[i];
      if (!item || typeof item.id !== 'string' || !item.id.trim()) continue;
      const check = sanitizeListTitle(item.title || '');
      listMap.set(item.id, {
        id: item.id.trim(),
        title: check.valid ? check.title : 'Untitled List',
        isRoutineList: Boolean(item.isRoutineList),
        visible: item.visible !== false,
        order: typeof item.order === 'number' ? item.order : i,
        createdAt: item.createdAt || nowIso,
        color: item.color || '#8ab4f8',
        icon: item.icon || 'ListTodo',
      });
    }
  }

  // Track which legacy listIds actually contain tasks so populated legacy lists stay visible
  const populatedListIds = new Set<string>();
  for (const t of rawTasks) {
    if (!t.isDeleted && typeof t.listId === 'string' && t.listId.trim()) {
      populatedListIds.add(t.listId.trim());
    }
  }

  // 2. Ensure defaults ("My Tasks" and "Daily Routine") exist
  for (const def of createDefaultTaskLists(nowIso)) {
    if (!listMap.has(def.id)) {
      listMap.set(def.id, def);
    }
  }

  // 3. Merge legacy custom lists without dropping them or cluttering an empty default board
  if (Array.isArray(legacyCustomLists)) {
    for (let i = 0; i < legacyCustomLists.length; i++) {
      const legacy = legacyCustomLists[i];
      if (!legacy || !legacy.id) continue;
      if (!listMap.has(legacy.id)) {
        const hasTasks = populatedListIds.has(legacy.id);
        listMap.set(
          legacy.id,
          customListToTaskList(legacy, hasTasks, listMap.size + i, nowIso)
        );
      }
    }
  }

  // 4. Create fallback lists for any orphaned non-empty task.listId
  for (const listId of populatedListIds) {
    if (!listMap.has(listId)) {
      const readableTitle = listId
        .replace(/^list[-_]?/, '')
        .replace(/[-_]+/g, ' ')
        .replace(/\b\w/g, (c) => c.toUpperCase())
        .trim();
      listMap.set(listId, {
        id: listId,
        title: readableTitle || 'Custom List',
        isRoutineList: false,
        visible: true,
        order: listMap.size,
        createdAt: nowIso,
        color: '#8ab4f8',
        icon: 'ListTodo',
      });
    }
  }

  const normalizedLists = Array.from(listMap.values())
    .sort((a, b) => a.order - b.order)
    .map((l, idx) => ({ ...l, order: idx }));

  let tasksChanged = false;
  const migratedTasks = rawTasks.map((t) => {
    const resolvedListId =
      typeof t.listId === 'string' && t.listId.trim() && listMap.has(t.listId.trim())
        ? t.listId.trim()
        : isRoutineOrRecurringTask(t)
        ? DEFAULT_DAILY_ROUTINE_LIST_ID
        : DEFAULT_MY_TASKS_LIST_ID;

    const star = isTaskStarred(t);
    const subs = normalizeSubtasks(t);
    const nextInline = subs.map(({ id, title, completed }) => ({ id, title, completed }));

    const hadSubtasksArray = Array.isArray(t.subtasks);
    const sameSubtasks =
      hadSubtasksArray &&
      t.subtasks!.length === subs.length &&
      subs.every((s, idx) => t.subtasks?.[idx]?.id === s.id && t.subtasks?.[idx]?.title === s.title && t.subtasks?.[idx]?.completed === s.completed);

    if (
      t.listId !== resolvedListId ||
      t.starred !== star ||
      t.isStarred !== star ||
      !sameSubtasks
    ) {
      tasksChanged = true;
    }

    return {
      ...t,
      listId: resolvedListId,
      starred: star,
      isStarred: star,
      subtasks: subs,
      inlineSubtasks: nextInline,
    };
  });

  const listsChanged =
    !existingLists ||
    existingLists.length !== normalizedLists.length ||
    normalizedLists.some(
      (l, i) =>
        existingLists[i]?.id !== l.id ||
        existingLists[i]?.title !== l.title ||
        Boolean(existingLists[i]?.isRoutineList) !== Boolean(l.isRoutineList) ||
        existingLists[i]?.visible !== l.visible ||
        existingLists[i]?.order !== l.order
    );

  return {
    taskLists: normalizedLists,
    tasks: migratedTasks,
    listsChanged,
    tasksChanged,
  };
}

/**
 * Checks whether a task belongs to an auto-resetting routine list or is a daily routine itself.
 */
export function isTaskInRoutineList(
  task: Pick<Task, 'listId' | 'isRoutine' | 'recurring'>,
  taskLists: readonly TaskList[]
): boolean {
  if (isRoutineOrRecurringTask(task)) return true;
  if (!task.listId) return false;
  const list = taskLists.find((l) => l.id === task.listId);
  return Boolean(list?.isRoutineList);
}

/**
 * Evaluates whether a task is currently completed on `targetDate` (`YYYY-MM-DD`).
 * For tasks inside `isRoutineList: true` lists (or recurring routines), completion applies
 * only to the current local calendar day and automatically resets to unchecked next day.
 */
export function isTaskCompletedForDate(
  task: Task,
  taskLists: readonly TaskList[],
  targetDate: string = today()
): boolean {
  if (isTaskInRoutineList(task, taskLists)) {
    if (task.lastCompletedDate) {
      return task.lastCompletedDate === targetDate;
    }
    if (task.status === 'completed' && task.completedAt) {
      return task.completedAt.slice(0, 10) === targetDate;
    }
    return false;
  }
  return task.status === 'completed';
}

/**
 * Returns the effective subtasks for a task on `targetDate`, ensuring tasks inside
 * `isRoutineList: true` lists also reset subtasks on a new local calendar day.
 */
export function getEffectiveListTaskSubtasks(
  task: Task,
  taskLists: readonly TaskList[],
  targetDate: string = today()
) {
  const inRoutineList = isTaskInRoutineList(task, taskLists);
  if (!inRoutineList) {
    return normalizeSubtasks(task);
  }
  return getEffectiveSubtasksForDate(
    {
      ...task,
      isRoutine: true,
    },
    targetDate
  );
}

/**
 * Explicitly resets completed tasks and subtasks belonging to any `isRoutineList: true` list
 * whenever the recorded completion/subtask date is from a previous calendar day.
 */
export function autoResetRoutineListsForDate(
  tasks: Task[],
  taskLists: readonly TaskList[],
  targetDate: string = today(),
  nowIso: string = new Date().toISOString()
): { tasks: Task[]; resetCount: number } {
  let resetCount = 0;
  const routineListIds = new Set(taskLists.filter((l) => l.isRoutineList).map((l) => l.id));

  const nextTasks = tasks.map((task) => {
    if (task.isDeleted) return task;
    const belongsToRoutineList =
      (task.listId && routineListIds.has(task.listId)) || isRoutineOrRecurringTask(task);
    if (!belongsToRoutineList) return task;

    const doneDate =
      task.lastCompletedDate ||
      (task.status === 'completed' && task.completedAt ? task.completedAt.slice(0, 10) : undefined);
    const subs = normalizeSubtasks(task);
    const hasCompletedSubtasks = subs.some((s) => s.completed);
    const trackedSubDate = task.subtasksDate || doneDate;

    const needsTaskReset = Boolean(
      (doneDate && doneDate !== targetDate) ||
        (task.status === 'completed' && doneDate !== targetDate)
    );
    const needsSubReset = Boolean(hasCompletedSubtasks && trackedSubDate && trackedSubDate !== targetDate);

    if (!needsTaskReset && !needsSubReset) return task;

    resetCount++;
    const resetSubs = needsSubReset
      ? subs.map((s) => (s.completed ? { ...s, completed: false } : s))
      : subs;

    return {
      ...task,
      status: needsTaskReset ? ('not-started' as const) : task.status,
      completedAt: needsTaskReset ? undefined : task.completedAt,
      lastCompletedDate: needsTaskReset ? undefined : task.lastCompletedDate,
      subtasks: resetSubs,
      inlineSubtasks: resetSubs.map(({ id, title, completed }) => ({ id, title, completed })),
      subtasksDate: needsSubReset ? targetDate : task.subtasksDate,
      updatedAt: nowIso,
    };
  });

  return { tasks: nextTasks, resetCount };
}

export function loadCachedTaskLists(userId?: string): TaskList[] | null {
  if (typeof window === 'undefined' || !('localStorage' in window)) return null;
  try {
    const key = `${TASK_LISTS_CACHE_PREFIX}${userId || 'guest'}`;
    const raw = window.localStorage.getItem(key);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) && parsed.length > 0 ? (parsed as TaskList[]) : null;
  } catch {
    return null;
  }
}

export function saveCachedTaskLists(lists: TaskList[], userId?: string): void {
  if (typeof window === 'undefined' || !('localStorage' in window)) return;
  try {
    const key = `${TASK_LISTS_CACHE_PREFIX}${userId || 'guest'}`;
    window.localStorage.setItem(key, JSON.stringify(lists));
  } catch {
    // Ignore quota errors
  }
}

export function buildTaskListsSummaryCounts(
  tasks: readonly Task[],
  taskLists: readonly TaskList[],
  targetDate: string = today()
): Record<string, { incomplete: number; completed: number }> {
  const counts: Record<string, { incomplete: number; completed: number }> = {};
  for (const l of taskLists) {
    counts[l.id] = { incomplete: 0, completed: 0 };
  }
  for (const task of tasks) {
    if (task.isDeleted) continue;
    const listId = task.listId || resolveDefaultListIdForTask(task, [...taskLists]);
    if (!counts[listId]) {
      counts[listId] = { incomplete: 0, completed: 0 };
    }
    if (isTaskCompletedForDate(task, taskLists, targetDate)) {
      counts[listId].completed += 1;
    } else {
      counts[listId].incomplete += 1;
    }
  }
  return counts;
}
