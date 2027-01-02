// Cloud Task Service (Supabase PostgreSQL with RLS)
import { getSupabase, ensureActiveSupabaseSession, requireValidCloudSession } from './supabaseClient';
import type { Task, LifeArea, TaskPriority, TaskStatus, TaskList } from '../types';
import { formatSafeErrorMessage, logSafeError } from '../utils/errorUtils';
import { executeServiceCall, type ServiceResult } from './serviceResult';
import { validSchedule } from '../utils/repeatSchedule';
import { normalizeSubtaskList } from '../utils/subtaskUtils';

export interface DbTaskRow {
  id: string;
  user_id: string;
  title: string;
  description: string | null;
  area: LifeArea;
  project_id: string | null;
  roadmap_month?: number | null;
  due_date: string | null;
  planned_start: string | null;
  estimated_minutes: number | null;
  actual_minutes: number | null;
  priority: TaskPriority;
  status: TaskStatus;
  recurring_rule: string | null;
  notes: string | null;
  completed_at: string | null;
  created_at: string;
  updated_at: string;
  parent_id?: string | null;
  order_index?: number | null;
  is_deleted?: boolean | null;
  deleted_at?: string | null;
  is_starred?: boolean | null;
  list_id?: string | null;
  recurrence_start_date?: string | null;
  reminder_date?: string | null;
  reminder_time?: string | null;
  reminder_enabled?: boolean | null;
  inline_subtasks?: any;
  subtasks?: any;
}

export function dbRowToTask(row: DbTaskRow): Task {
  const assignedDate = row.due_date ?? new Date().toISOString().slice(0, 10);

  // Safely extract metadata if encoded in notes
  let parentRecurringId: string | undefined = undefined;
  let isStarred: boolean = Boolean(row.is_starred);
  let listId: string | undefined = row.list_id ?? undefined;
  let recurrenceStartDate: string | undefined = row.recurrence_start_date ?? undefined;
  let reminderDate: string | undefined = row.reminder_date ?? undefined;
  let reminderTime: string | undefined = row.reminder_time ?? undefined;
  let reminderEnabled: boolean = Boolean(row.reminder_enabled);
  let inlineSubtasks: { id: string; title: string; completed: boolean }[] | undefined =
    Array.isArray(row.inline_subtasks) ? row.inline_subtasks : undefined;
  const rawStructuredSubtasks = Array.isArray(row.subtasks) && row.subtasks.length > 0
    ? row.subtasks
    : inlineSubtasks;
  const subtasks = normalizeSubtaskList(rawStructuredSubtasks, row.created_at);
  if (!inlineSubtasks && subtasks.length > 0) {
    inlineSubtasks = subtasks.map(({ id, title, completed }) => ({ id, title, completed }));
  }

  let cleanNotes = row.notes ?? undefined;
  let repeatSchedule: Task['repeatSchedule'];
  const scheduleTag = cleanNotes?.match(/^\[orbit_repeat_v1:([^\]]+)\]\s?/);
  if (scheduleTag) {
    try {
      const parsed: unknown = JSON.parse(scheduleTag[1]);
      if (validSchedule(parsed)) {
        repeatSchedule = parsed;
        cleanNotes = cleanNotes?.slice(scheduleTag[0].length);
      }
    } catch { /* Preserve user text that resembles a metadata tag. */ }
  }

  let isRoutine: boolean | undefined = undefined;
  let isRoutineActive: boolean | undefined = undefined;
  let lastCompletedDate: string | undefined = undefined;
  let lastResetDate: string | undefined = undefined;
  let subtasksDate: string | undefined = undefined;

  if (row.notes) {
    if (row.notes.includes('[recur_parent:')) {
      const match = row.notes.match(/\[recur_parent:([^\]]+)\]/);
      if (match) {
        parentRecurringId = match[1];
        cleanNotes = cleanNotes?.replace(/\[recur_parent:[^\]]+\]\s?/, '');
      }
    }
    if (row.notes.includes('[starred:true]')) {
      isStarred = true;
      cleanNotes = cleanNotes?.replace(/\[starred:true\]\s?/, '');
    }
    if (row.notes.includes('[list:')) {
      const match = row.notes.match(/\[list:([^\]]+)\]/);
      if (match) {
        listId = match[1];
        cleanNotes = cleanNotes?.replace(/\[list:[^\]]+\]\s?/, '');
      }
    }
    if (row.notes.includes('[recur_start:')) {
      const match = row.notes.match(/\[recur_start:([^\]]+)\]/);
      if (match) {
        recurrenceStartDate = match[1];
        cleanNotes = cleanNotes?.replace(/\[recur_start:[^\]]+\]\s?/, '');
      }
    }
    if (row.notes.includes('[reminder:')) {
      const match = row.notes.match(/\[reminder:([^:]+):([^\]]+)\]/);
      if (match) {
        reminderDate = match[1];
        reminderTime = match[2];
        reminderEnabled = true;
        cleanNotes = cleanNotes?.replace(/\[reminder:[^\]]+\]\s?/, '');
      }
    }
    if (row.notes.includes('[routine:true]')) {
      isRoutine = true;
      cleanNotes = cleanNotes?.replace(/\[routine:true\]\s?/, '');
    }
    if (row.notes.includes('[routine_active:false]')) {
      isRoutineActive = false;
      cleanNotes = cleanNotes?.replace(/\[routine_active:false\]\s?/, '');
    }
    if (row.notes.includes('[last_done:')) {
      const match = row.notes.match(/\[last_done:([^\]]+)\]/);
      if (match) {
        lastCompletedDate = match[1];
        cleanNotes = cleanNotes?.replace(/\[last_done:[^\]]+\]\s?/, '');
      }
    }
    if (row.notes.includes('[last_reset:')) {
      const match = row.notes.match(/\[last_reset:([^\]]+)\]/);
      if (match) {
        lastResetDate = match[1];
        cleanNotes = cleanNotes?.replace(/\[last_reset:[^\]]+\]\s?/, '');
      }
    }
    if (row.notes.includes('[subtasks_date:')) {
      const match = row.notes.match(/\[subtasks_date:([^\]]+)\]/);
      if (match) {
        subtasksDate = match[1];
        cleanNotes = cleanNotes?.replace(/\[subtasks_date:[^\]]+\]\s?/, '');
      }
    }
    if (cleanNotes) {
      cleanNotes = cleanNotes.trim() || undefined;
    }
  }

  return {
    id: row.id,
    userId: row.user_id,
    title: row.title,
    description: row.description ?? undefined,
    lifeArea: row.area,
    projectId: row.project_id ?? undefined,
    roadmapMonth: typeof row.roadmap_month === 'number' ? row.roadmap_month : undefined,
    dueDate: assignedDate,
    targetDate: assignedDate,
    scheduledDate: assignedDate,
    plannedStartTime: row.planned_start ?? undefined,
    startTime: row.planned_start ?? undefined,
    timetablePosition: row.order_index ?? undefined,
    priority: row.priority,
    status: row.status,
    estimatedMinutes: row.estimated_minutes ?? undefined,
    actualMinutes: row.actual_minutes ?? undefined,
    notes: cleanNotes,
    recurring: (row.recurring_rule as Task['recurring']) ?? undefined,
    completedAt: row.completed_at ?? undefined,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
    parentId: row.parent_id ?? undefined,
    parentRecurringId: parentRecurringId,
    orderIndex: row.order_index ?? 0,
    order: row.order_index ?? undefined,
    isDeleted: Boolean(row.is_deleted),
    deletedAt: row.deleted_at ?? undefined,
    isStarred,
    starred: isStarred,
    listId,
    recurrenceStartDate,
    repeatSchedule,
    reminderDate,
    reminderTime,
    reminderEnabled,
    inlineSubtasks,
    subtasks,
    subtasksDate,
    isRoutine,
    isRoutineActive,
    lastCompletedDate,
    lastResetDate,
  };
}

export function taskToDbRow(task: Partial<Task>, userId: string): Partial<DbTaskRow> {
  const row: Partial<DbTaskRow> = {
    user_id: userId,
  };

  if (task.id !== undefined) row.id = task.id;
  if (task.title !== undefined) row.title = task.title.trim();
  if (task.description !== undefined) row.description = task.description || null;
  if (task.lifeArea !== undefined) row.area = task.lifeArea;
  if (task.projectId !== undefined) row.project_id = task.projectId || null;
  if (task.roadmapMonth !== undefined) row.roadmap_month = typeof task.roadmapMonth === 'number' ? task.roadmapMonth : null;
  const assignedDate = task.scheduledDate || task.targetDate || task.dueDate;
  if (assignedDate !== undefined) row.due_date = assignedDate || null;
  const start = task.startTime !== undefined ? task.startTime : task.plannedStartTime;
  if (start !== undefined) row.planned_start = start || null;
  if (task.timetablePosition !== undefined) row.order_index = task.timetablePosition;
  if (task.estimatedMinutes !== undefined) {
    row.estimated_minutes = typeof task.estimatedMinutes === 'number' && !isNaN(task.estimatedMinutes)
      ? Math.max(0, Math.round(task.estimatedMinutes))
      : null;
  }
  if (task.actualMinutes !== undefined) {
    row.actual_minutes = typeof task.actualMinutes === 'number' && !isNaN(task.actualMinutes)
      ? Math.max(0, Math.round(task.actualMinutes))
      : null;
  }
  if (task.priority !== undefined) row.priority = task.priority;
  if (task.status !== undefined) {
    row.status = task.status;
    if (task.status === 'completed') {
      row.completed_at = task.completedAt || new Date().toISOString();
    } else {
      row.completed_at = null;
    }
  } else if (task.completedAt !== undefined) {
    row.completed_at = task.completedAt || null;
  }
  if (task.recurring !== undefined) row.recurring_rule = task.recurring || null;

  const resolvedStarred =
    task.starred !== undefined
      ? Boolean(task.starred)
      : task.isStarred !== undefined
      ? Boolean(task.isStarred)
      : undefined;

  // Combine notes and metadata tags
  let finalNotes = task.notes || '';
  if (task.parentRecurringId && !finalNotes.includes(`[recur_parent:${task.parentRecurringId}]`)) {
    finalNotes = `[recur_parent:${task.parentRecurringId}] ${finalNotes}`.trim();
  }
  if (resolvedStarred && !finalNotes.includes('[starred:true]')) {
    finalNotes = `[starred:true] ${finalNotes}`.trim();
  }
  if (task.listId && !finalNotes.includes(`[list:${task.listId}]`)) {
    finalNotes = `[list:${task.listId}] ${finalNotes}`.trim();
  }
  if (task.recurrenceStartDate && !finalNotes.includes(`[recur_start:${task.recurrenceStartDate}]`)) {
    finalNotes = `[recur_start:${task.recurrenceStartDate}] ${finalNotes}`.trim();
  }
  if (task.reminderEnabled && task.reminderDate && task.reminderTime && !finalNotes.includes(`[reminder:${task.reminderDate}:${task.reminderTime}]`)) {
    finalNotes = `[reminder:${task.reminderDate}:${task.reminderTime}] ${finalNotes}`.trim();
  }
  if (task.isRoutine && !finalNotes.includes('[routine:true]')) {
    finalNotes = `[routine:true] ${finalNotes}`.trim();
  }
  if (task.isRoutineActive === false && !finalNotes.includes('[routine_active:false]')) {
    finalNotes = `[routine_active:false] ${finalNotes}`.trim();
  }
  if (task.lastCompletedDate && !finalNotes.includes(`[last_done:${task.lastCompletedDate}]`)) {
    finalNotes = `[last_done:${task.lastCompletedDate}] ${finalNotes}`.trim();
  }
  if (task.lastResetDate && !finalNotes.includes(`[last_reset:${task.lastResetDate}]`)) {
    finalNotes = `[last_reset:${task.lastResetDate}] ${finalNotes}`.trim();
  }
  if (task.subtasksDate && !finalNotes.includes(`[subtasks_date:${task.subtasksDate}]`)) {
    finalNotes = `[subtasks_date:${task.subtasksDate}] ${finalNotes}`.trim();
  }
  if (task.repeatSchedule && task.recurring !== 'none') {
    finalNotes = `[orbit_repeat_v1:${JSON.stringify(task.repeatSchedule)}] ${finalNotes}`.trim();
  }
  row.notes = finalNotes || null;

  if (task.parentId !== undefined) row.parent_id = task.parentId || null;
  // Reuse the long-standing `order_index` column for the new client `order`
  // field. This is schema-safe for existing Supabase projects.
  if (task.order !== undefined || task.orderIndex !== undefined) row.order_index = task.order ?? task.orderIndex ?? 0;
  if (task.isDeleted !== undefined) row.is_deleted = task.isDeleted;
  if (task.deletedAt !== undefined) row.deleted_at = task.deletedAt || null;
  if (resolvedStarred !== undefined) row.is_starred = resolvedStarred;
  if (task.listId !== undefined) row.list_id = task.listId || null;
  if (task.recurrenceStartDate !== undefined) row.recurrence_start_date = task.recurrenceStartDate || null;
  if (task.reminderDate !== undefined) row.reminder_date = task.reminderDate || null;
  if (task.reminderTime !== undefined) row.reminder_time = task.reminderTime || null;
  if (task.reminderEnabled !== undefined) row.reminder_enabled = task.reminderEnabled;
  if (task.subtasks !== undefined) {
    const normalizedSubs = normalizeSubtaskList(task.subtasks, task.createdAt);
    row.subtasks = normalizedSubs;
    row.inline_subtasks = normalizedSubs.map(({ id, title, completed }) => ({ id, title, completed }));
  } else if (task.inlineSubtasks !== undefined) {
    row.inline_subtasks = task.inlineSubtasks;
    row.subtasks = normalizeSubtaskList(task.inlineSubtasks, task.createdAt);
  } else {
    row.subtasks = [];
  }

  return row;
}

// ── Schema Fallback Helpers ──────────────────────────────────────────────────

const EXTENSION_COLUMNS: ReadonlyArray<keyof DbTaskRow> = [
  'parent_id',
  'order_index',
  'is_deleted',
  'deleted_at',
  'is_starred',
  'list_id',
  'recurrence_start_date',
  'reminder_date',
  'reminder_time',
  'reminder_enabled',
  'inline_subtasks',
  'subtasks',
];

function stripSubtasksColumn(payload: Partial<DbTaskRow>): Partial<DbTaskRow> {
  if (!('subtasks' in payload)) return payload;
  const stripped = { ...payload };
  delete stripped.subtasks;
  return stripped;
}

function isMissingSubtasksColumnError(error: { message?: string; code?: string }): boolean {
  const msg = (error.message || '').toLowerCase();
  return isMissingColumnError(error) && msg.includes('subtasks') && !msg.includes('inline_subtasks');
}

function isMissingColumnError(error: { message?: string; code?: string }): boolean {
  const msg = (error.message || '').toLowerCase();
  return (
    error.code === 'PGRST204' ||
    error.code === '42703' ||
    msg.includes('column') ||
    msg.includes('schema cache')
  );
}

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function stripExtensionColumns(payload: Partial<DbTaskRow>): Partial<DbTaskRow> {
  const stripped = { ...payload };
  for (const col of EXTENSION_COLUMNS) {
    delete stripped[col];
  }
  return stripped;
}

const TASK_BATCH_CHUNK_SIZE = 100;

// ── CRUD Operations ──────────────────────────────────────────────────────────

export async function fetchUserTasks(userId: string): Promise<Task[]> {
  const supabase = getSupabase();
  if (!supabase) throw new Error('Supabase is not configured');
  const { userId: verifiedUserId } = await requireValidCloudSession(userId, supabase);

  const { data, error } = await supabase
    .from('tasks')
    .select('*')
    .eq('user_id', verifiedUserId)
    .order('created_at', { ascending: false });

  if (error) {
    logSafeError('Fetch tasks', error);
    throw new Error(formatSafeErrorMessage(error, 'Failed to fetch tasks'));
  }

  return (data as DbTaskRow[]).map(dbRowToTask);
}

export async function createCloudTask(
  taskData: Omit<Task, 'id' | 'createdAt' | 'updatedAt'> | Task,
  userId: string
): Promise<Task> {
  const supabase = getSupabase();
  if (!supabase) throw new Error('Supabase is not configured');
  const { userId: verifiedUserId } = await requireValidCloudSession(userId, supabase);

  const insertPayload = taskToDbRow(taskData, verifiedUserId);
  // Ensure non-UUID client ids (e.g. from local nanoid) are stripped so Postgres generates a valid UUID
  if (insertPayload.id && !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(insertPayload.id)) {
    delete insertPayload.id;
  }

  const { data, error } = await supabase
    .from('tasks')
    .insert(insertPayload)
    .select()
    .single();

  if (error) {
    if (isMissingColumnError(error)) {
      if (isMissingSubtasksColumnError(error) && 'subtasks' in insertPayload) {
        const { data: subRetryData, error: subRetryError } = await supabase
          .from('tasks')
          .insert(stripSubtasksColumn(insertPayload))
          .select()
          .single();
        if (!subRetryError && subRetryData) {
          return dbRowToTask(subRetryData as DbTaskRow);
        }
      }
      const fallbackPayload = stripExtensionColumns(insertPayload);
      const { data: retryData, error: retryError } = await supabase
        .from('tasks')
        .insert(fallbackPayload)
        .select()
        .single();

      if (!retryError && retryData) {
        return dbRowToTask(retryData as DbTaskRow);
      }
      logSafeError('Create task (fallback)', retryError || error);
      throw new Error(formatSafeErrorMessage(retryError || error, 'Failed to create task'));
    }
    logSafeError('Create task', error);
    throw new Error(formatSafeErrorMessage(error, 'Failed to create task'));
  }

  return dbRowToTask(data as DbTaskRow);
}

export async function updateCloudTask(task: Task, userId: string): Promise<Task> {
  const supabase = getSupabase();
  if (!supabase) throw new Error('Supabase is not configured');
  const { userId: verifiedUserId } = await requireValidCloudSession(userId, supabase);

  const updatePayload = taskToDbRow(task, verifiedUserId);
  delete updatePayload.id; // Primary key should not be in update set

  const { data, error } = await supabase
    .from('tasks')
    .update(updatePayload)
    .eq('id', task.id)
    .eq('user_id', verifiedUserId)
    .select()
    .single();

  if (error) {
    if (isMissingColumnError(error)) {
      if (isMissingSubtasksColumnError(error) && 'subtasks' in updatePayload) {
        const { data: subRetryData, error: subRetryError } = await supabase
          .from('tasks')
          .update(stripSubtasksColumn(updatePayload))
          .eq('id', task.id)
          .eq('user_id', verifiedUserId)
          .select()
          .single();
        if (!subRetryError && subRetryData) {
          return dbRowToTask(subRetryData as DbTaskRow);
        }
      }
      const fallbackPayload = stripExtensionColumns(updatePayload);
      const { data: retryData, error: retryError } = await supabase
        .from('tasks')
        .update(fallbackPayload)
        .eq('id', task.id)
        .eq('user_id', verifiedUserId)
        .select()
        .single();

      if (!retryError && retryData) {
        return dbRowToTask(retryData as DbTaskRow);
      }
      logSafeError('Update task (fallback)', retryError || error);
      throw new Error(formatSafeErrorMessage(retryError || error, 'Failed to update task'));
    }
    logSafeError('Update task', error);
    throw new Error(formatSafeErrorMessage(error, 'Failed to update task'));
  }

  return dbRowToTask(data as DbTaskRow);
}

/**
 * Batch upsert/insert tasks in chunked PostgreSQL queries to avoid N+1 network roundtrips.
 */
export async function batchUpsertCloudTasks(
  tasks: Array<Omit<Task, 'id' | 'createdAt' | 'updatedAt'> | Task>,
  userId: string
): Promise<Task[]> {
  if (tasks.length === 0) return [];
  const supabase = getSupabase();
  if (!supabase) throw new Error('Supabase is not configured');
  const { userId: verifiedUserId } = await requireValidCloudSession(userId, supabase);

  const upsertPayloads: Partial<DbTaskRow>[] = [];
  const insertPayloads: Partial<DbTaskRow>[] = [];

  for (const item of tasks) {
    const row = taskToDbRow(item, verifiedUserId);
    if (row.id && UUID_REGEX.test(row.id)) {
      upsertPayloads.push(row);
    } else {
      delete row.id;
      insertPayloads.push(row);
    }
  }

  const executeBatchChunk = async (
    rows: Partial<DbTaskRow>[],
    mode: 'upsert' | 'insert'
  ): Promise<Task[]> => {
    const runQuery = (batch: Partial<DbTaskRow>[]) =>
      mode === 'upsert'
        ? supabase.from('tasks').upsert(batch, { onConflict: 'id' }).select()
        : supabase.from('tasks').insert(batch).select();

    const { data, error } = await runQuery(rows);
    if (error) {
      if (isMissingColumnError(error)) {
        if (isMissingSubtasksColumnError(error) && rows.some((r) => 'subtasks' in r)) {
          const { data: subRetryData, error: subRetryError } = await runQuery(
            rows.map(stripSubtasksColumn)
          );
          if (!subRetryError && subRetryData) {
            return (subRetryData as DbTaskRow[]).map(dbRowToTask);
          }
        }
        const fallbackBatch = rows.map(stripExtensionColumns);
        const { data: retryData, error: retryError } = await runQuery(fallbackBatch);
        if (!retryError && retryData) {
          return (retryData as DbTaskRow[]).map(dbRowToTask);
        }
        logSafeError(`Batch ${mode} tasks (fallback)`, retryError || error);
        throw new Error(formatSafeErrorMessage(retryError || error, 'Failed to sync tasks batch'));
      }
      logSafeError(`Batch ${mode} tasks`, error);
      throw new Error(formatSafeErrorMessage(error, 'Failed to sync tasks batch'));
    }

    return ((data || []) as DbTaskRow[]).map(dbRowToTask);
  };

  const results: Task[] = [];
  for (let i = 0; i < upsertPayloads.length; i += TASK_BATCH_CHUNK_SIZE) {
    const chunk = upsertPayloads.slice(i, i + TASK_BATCH_CHUNK_SIZE);
    results.push(...(await executeBatchChunk(chunk, 'upsert')));
  }
  for (let i = 0; i < insertPayloads.length; i += TASK_BATCH_CHUNK_SIZE) {
    const chunk = insertPayloads.slice(i, i + TASK_BATCH_CHUNK_SIZE);
    results.push(...(await executeBatchChunk(chunk, 'insert')));
  }
  return results;
}

export async function deleteCloudTask(taskId: string, userId: string): Promise<void> {
  const supabase = getSupabase();
  if (!supabase) throw new Error('Supabase is not configured');
  const { userId: verifiedUserId } = await requireValidCloudSession(userId, supabase);

  const { error } = await supabase
    .from('tasks')
    .delete()
    .eq('id', taskId)
    .eq('user_id', verifiedUserId);

  if (error) {
    logSafeError('Delete task', error);
    throw new Error(formatSafeErrorMessage(error, 'Failed to delete task'));
  }
}

export async function softDeleteCloudTasks(
  taskIds: string[],
  userId: string,
  deletedAt: string
): Promise<void> {
  const supabase = getSupabase();
  if (!supabase) throw new Error('Supabase is not configured');
  if (taskIds.length === 0) return;
  const { userId: verifiedUserId } = await requireValidCloudSession(userId, supabase);

  const { error } = await supabase
    .from('tasks')
    .update({ is_deleted: true, deleted_at: deletedAt })
    .in('id', taskIds)
    .eq('user_id', verifiedUserId);

  if (error) {
    logSafeError('Soft delete tasks', error);
    throw new Error(formatSafeErrorMessage(error, 'Failed to move tasks to Recycle Bin'));
  }
}

export async function restoreCloudTasks(
  restores: { id: string; parentId?: string | null }[],
  userId: string
): Promise<void> {
  const supabase = getSupabase();
  if (!supabase) throw new Error('Supabase is not configured');
  if (restores.length === 0) return;
  const { userId: verifiedUserId } = await requireValidCloudSession(userId, supabase);

  const plainIds = restores.filter((item) => item.parentId === undefined).map((item) => item.id);
  const reparented = restores.filter((item) => item.parentId !== undefined);

  const queries: PromiseLike<{ error: unknown }>[] = [];
  if (plainIds.length > 0) {
    queries.push(
      supabase
        .from('tasks')
        .update({ is_deleted: false, deleted_at: null })
        .in('id', plainIds)
        .eq('user_id', verifiedUserId)
    );
  }
  for (const item of reparented) {
    queries.push(
      supabase
        .from('tasks')
        .update({ is_deleted: false, deleted_at: null, parent_id: item.parentId })
        .eq('id', item.id)
        .eq('user_id', verifiedUserId)
    );
  }

  const results = await Promise.allSettled(queries);
  for (const res of results) {
    if (res.status === 'rejected' || (res.status === 'fulfilled' && res.value.error)) {
      logSafeError('Restore tasks', res.status === 'rejected' ? res.reason : res.value.error);
      throw new Error('Failed to restore tasks from Recycle Bin');
    }
  }
}

export async function permanentDeleteCloudTasks(
  taskIds: string[],
  userId: string
): Promise<void> {
  const supabase = getSupabase();
  if (!supabase) throw new Error('Supabase is not configured');
  if (taskIds.length === 0) return;
  const { userId: verifiedUserId } = await requireValidCloudSession(userId, supabase);

  const { error } = await supabase
    .from('tasks')
    .delete()
    .in('id', taskIds)
    .eq('user_id', verifiedUserId);

  if (error) {
    logSafeError('Permanent delete tasks', error);
    throw new Error(formatSafeErrorMessage(error, 'Failed to permanently delete tasks'));
  }
}

export async function emptyCloudRecycleBin(userId: string): Promise<void> {
  const supabase = getSupabase();
  if (!supabase) throw new Error('Supabase is not configured');
  const { userId: verifiedUserId } = await requireValidCloudSession(userId, supabase);

  const { error } = await supabase
    .from('tasks')
    .delete()
    .eq('user_id', verifiedUserId)
    .eq('is_deleted', true);

  if (error) {
    logSafeError('Empty cloud recycle bin', error);
    throw new Error(formatSafeErrorMessage(error, 'Failed to empty Recycle Bin'));
  }
}

export async function updateCloudTaskOrder(
  updates: { id: string; orderIndex: number }[],
  userId: string
): Promise<void> {
  const supabase = getSupabase();
  if (!supabase) throw new Error('Supabase is not configured');
  if (updates.length === 0) return;
  const { userId: verifiedUserId } = await requireValidCloudSession(userId, supabase);

  const promises = updates.map((u) =>
    supabase
      .from('tasks')
      .update({ order_index: u.orderIndex })
      .eq('id', u.id)
      .eq('user_id', verifiedUserId)
  );

  const results = await Promise.allSettled(promises);
  for (const res of results) {
    if (res.status === 'rejected') {
      logSafeError('Update task order', res.reason);
      throw new Error('Failed to update task order in cloud');
    }
    if (res.value.error) {
      const message = res.value.error.message || '';
      // Older installations may not yet have order_index. Local IndexedDB has
      // already persisted the position, so keep the app usable and retry once
      // the database migration is available instead of failing the drag.
      if (/order_index|column/i.test(message)) {
        logSafeError('Update task order (cloud column unavailable)', res.value.error);
        continue;
      }
      throw new Error(formatSafeErrorMessage(res.value.error, 'Failed to update task order in cloud'));
    }
  }
}

// ── Realtime subscription ────────────────────────────────────────────────────

export function subscribeToUserTasks(userId: string, onChange: () => void): () => void {
  const supabase = getSupabase();
  if (!supabase) return () => { };

  const channel = supabase
    .channel(`realtime:tasks:${userId}`)
    .on(
      'postgres_changes',
      {
        event: '*',
        schema: 'public',
        table: 'tasks',
        filter: `user_id=eq.${userId}`,
      },
      () => {
        onChange();
      }
    )
    .subscribe();

  return () => {
    supabase.removeChannel(channel);
  };
}

// ── Optional Starter Tasks for Onboarding ────────────────────────────────────

export const STARTER_TASKS: Omit<Task, 'id' | 'createdAt' | 'updatedAt'>[] = [
  {
    title: 'Solve 1 LeetCode medium array/hashmap problem',
    lifeArea: 'technical',
    priority: 'high',
    status: 'not-started',
    dueDate: new Date().toISOString().slice(0, 10),
    plannedStartTime: '06:45',
    estimatedMinutes: 30,
    notes: 'Focus on time & space complexity analysis.',
  },
  {
    title: 'English speaking: record 3-min audio on daily goal',
    lifeArea: 'communication',
    priority: 'medium',
    status: 'not-started',
    dueDate: new Date().toISOString().slice(0, 10),
    plannedStartTime: '06:20',
    estimatedMinutes: 25,
    notes: 'Speak clearly, no filler words, listen to playback.',
  },
  {
    title: 'Work on Temple Management System project backend',
    lifeArea: 'technical',
    priority: 'critical',
    status: 'not-started',
    dueDate: new Date().toISOString().slice(0, 10),
    plannedStartTime: '18:00',
    estimatedMinutes: 90,
    notes: 'Build Spring Boot REST endpoints for devotee booking.',
  },
  {
    title: 'Update GitHub README and push today’s commit',
    lifeArea: 'career',
    priority: 'medium',
    status: 'not-started',
    dueDate: new Date().toISOString().slice(0, 10),
    plannedStartTime: '20:30',
    estimatedMinutes: 20,
    notes: 'Keep the green contribution streak consistent.',
  },
  {
    title: 'Evening reflection & outline tomorrow’s top 3 tasks',
    lifeArea: 'health',
    priority: 'low',
    status: 'not-started',
    dueDate: new Date().toISOString().slice(0, 10),
    plannedStartTime: '21:30',
    estimatedMinutes: 15,
    notes: 'Wind down, 8 hours of sleep tonight.',
  },
];

export async function seedStarterTasks(userId: string): Promise<Task[]> {
  return batchUpsertCloudTasks(STARTER_TASKS, userId);
}

// ── Custom Task Lists CRUD (Cloud + Local Fallback) ──────────────────────────

import type { CustomTaskList } from '../types';

const LOCAL_CUSTOM_LISTS_KEY = 'lifeos.custom_task_lists.v1';

export const DEFAULT_CUSTOM_LISTS: CustomTaskList[] = [
  { id: 'list-personal', name: 'Personal', color: '#ec4899', icon: 'User', orderIndex: 0 },
  { id: 'list-college', name: 'College & Academics', color: '#38bdf8', icon: 'GraduationCap', orderIndex: 1 },
  { id: 'list-projects', name: 'Projects', color: '#6366f1', icon: 'FolderGit2', orderIndex: 2 },
  { id: 'list-learning', name: 'Learning & Skills', color: '#10b981', icon: 'BookOpen', orderIndex: 3 },
  { id: 'list-health', name: 'Health & Routines', color: '#f59e0b', icon: 'Heart', orderIndex: 4 },
];

function getStoredCustomLists(): CustomTaskList[] {
  try {
    const raw = localStorage.getItem(LOCAL_CUSTOM_LISTS_KEY);
    if (!raw) return DEFAULT_CUSTOM_LISTS;
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) && parsed.length > 0 ? parsed : DEFAULT_CUSTOM_LISTS;
  } catch {
    return DEFAULT_CUSTOM_LISTS;
  }
}

function persistStoredCustomLists(lists: CustomTaskList[]): void {
  try {
    localStorage.setItem(LOCAL_CUSTOM_LISTS_KEY, JSON.stringify(lists));
  } catch {
    // ignore
  }
}

export async function fetchUserCustomLists(userId?: string): Promise<CustomTaskList[]> {
  const local = getStoredCustomLists();
  const supabase = getSupabase();
  if (!supabase || !userId || userId === 'guest') return local;

  const authCheck = await ensureActiveSupabaseSession({ expectedUserId: userId, client: supabase });
  if (!authCheck.valid || !authCheck.userId) return local;
  const verifiedUserId = authCheck.userId;

  try {
    const { data, error } = await supabase
      .from('custom_task_lists')
      .select('*')
      .eq('user_id', verifiedUserId)
      .order('order_index', { ascending: true });

    if (error) {
      logSafeError('Fetch custom lists', error);
      return local;
    }

    if (data && data.length > 0) {
      const cloudLists: CustomTaskList[] = data.map((d: any) => ({
        id: d.id,
        name: d.name,
        color: d.color,
        icon: d.icon,
        orderIndex: d.order_index,
        userId: d.user_id,
        createdAt: d.created_at,
        updatedAt: d.updated_at,
      }));
      persistStoredCustomLists(cloudLists);
      return cloudLists;
    }

    return local;
  } catch {
    return local;
  }
}

export async function saveUserCustomList(list: CustomTaskList, userId?: string): Promise<CustomTaskList> {
  const current = getStoredCustomLists();
  const existingIdx = current.findIndex((l) => l.id === list.id);
  const updatedList = { ...list, updatedAt: new Date().toISOString() };
  if (existingIdx >= 0) {
    current[existingIdx] = updatedList;
  } else {
    current.push(updatedList);
  }
  persistStoredCustomLists(current);

  const supabase = getSupabase();
  if (supabase && userId && userId !== 'guest') {
    const authCheck = await ensureActiveSupabaseSession({ expectedUserId: userId, client: supabase });
    if (authCheck.valid) {
      try {
        const payload: any = {
          id: list.id,
          user_id: authCheck.userId || userId,
          name: list.name,
          color: list.color,
          icon: list.icon || 'ListTodo',
          order_index: list.orderIndex ?? 0,
        };
        await supabase.from('custom_task_lists').upsert(payload);
      } catch (err) {
        logSafeError('Save custom list cloud', err);
      }
    } else {
      logSafeError('Save custom list blocked (unauthenticated/expired session)', authCheck.error);
    }
  }

  return updatedList;
}

export async function deleteUserCustomList(listId: string, userId?: string): Promise<void> {
  const current = getStoredCustomLists();
  const filtered = current.filter((l) => l.id !== listId);
  persistStoredCustomLists(filtered);

  const supabase = getSupabase();
  if (supabase && userId && userId !== 'guest') {
    const authCheck = await ensureActiveSupabaseSession({ expectedUserId: userId, client: supabase });
    if (authCheck.valid) {
      try {
        await supabase
          .from('custom_task_lists')
          .delete()
          .eq('id', listId)
          .eq('user_id', authCheck.userId || userId);
      } catch (err) {
        logSafeError('Delete custom list cloud', err);
      }
    } else {
      logSafeError('Delete custom list blocked (unauthenticated/expired session)', authCheck.error);
    }
  }
}

/**
 * Fetches cloud TaskList records from public.custom_task_lists when authenticated.
 * Falls back gracefully to [] if offline or columns haven't been migrated yet.
 */
export async function fetchUserTaskLists(userId?: string): Promise<TaskList[]> {
  const supabase = getSupabase();
  if (!supabase || !userId || userId === 'guest') return [];

  const authCheck = await ensureActiveSupabaseSession({ expectedUserId: userId, client: supabase });
  if (!authCheck.valid || !authCheck.userId) return [];

  try {
    const { data, error } = await supabase
      .from('custom_task_lists')
      .select('*')
      .eq('user_id', authCheck.userId)
      .order('order_index', { ascending: true });

    if (error || !Array.isArray(data)) {
      if (error) logSafeError('Fetch task lists cloud', error);
      return [];
    }

    return data.map((d: any, index: number) => ({
      id: d.id,
      title: d.name,
      isRoutineList: Boolean(d.is_routine_list),
      visible: d.visible !== undefined ? Boolean(d.visible) : true,
      order: typeof d.order_index === 'number' ? d.order_index : index,
      createdAt: d.created_at || new Date().toISOString(),
      color: d.color || '#8ab4f8',
      icon: d.icon || 'ListTodo',
    }));
  } catch {
    return [];
  }
}

/**
 * Syncs UUID-keyed TaskLists to public.custom_task_lists with missing-column fallback.
 * Complete board state (including string-ID defaults) also syncs via user_settings.taskLists.
 */
export async function syncTaskListsToCloud(lists: TaskList[], userId?: string): Promise<void> {
  const supabase = getSupabase();
  if (!supabase || !userId || userId === 'guest') return;

  const authCheck = await ensureActiveSupabaseSession({ expectedUserId: userId, client: supabase });
  if (!authCheck.valid || !authCheck.userId) return;

  const cloudRows = lists
    .filter((l) => UUID_REGEX.test(l.id))
    .map((l) => ({
      id: l.id,
      user_id: authCheck.userId!,
      name: l.title,
      color: l.color || '#8ab4f8',
      icon: l.icon || 'ListTodo',
      is_routine_list: Boolean(l.isRoutineList),
      visible: l.visible !== false,
      order_index: l.order,
    }));

  if (cloudRows.length === 0) return;

  try {
    const { error } = await supabase.from('custom_task_lists').upsert(cloudRows);
    if (error && isMissingColumnError(error)) {
      const legacyRows = cloudRows.map(({ is_routine_list: _r, visible: _v, ...rest }) => rest);
      const { error: retryErr } = await supabase.from('custom_task_lists').upsert(legacyRows);
      if (retryErr) {
        logSafeError('Sync task lists cloud (fallback)', retryErr);
      }
    } else if (error) {
      logSafeError('Sync task lists cloud', error);
    }
  } catch (err) {
    logSafeError('Sync task lists cloud', err);
  }
}

export async function deleteCloudTaskListById(listId: string, userId?: string): Promise<void> {
  if (!UUID_REGEX.test(listId)) return;
  const supabase = getSupabase();
  if (!supabase || !userId || userId === 'guest') return;
  const authCheck = await ensureActiveSupabaseSession({ expectedUserId: userId, client: supabase });
  if (!authCheck.valid || !authCheck.userId) return;
  try {
    await supabase
      .from('custom_task_lists')
      .delete()
      .eq('id', listId)
      .eq('user_id', authCheck.userId);
  } catch (err) {
    logSafeError('Delete task list cloud', err);
  }
}

export const fetchUserTasksSafe = (userId: string): Promise<ServiceResult<Task[]>> =>
  executeServiceCall('Fetch tasks', () => fetchUserTasks(userId));

export const createCloudTaskSafe = (
  taskData: Omit<Task, 'id' | 'createdAt' | 'updatedAt'> | Task,
  userId: string
): Promise<ServiceResult<Task>> =>
  executeServiceCall('Create task', () => createCloudTask(taskData, userId));

export const updateCloudTaskSafe = (task: Task, userId: string): Promise<ServiceResult<Task>> =>
  executeServiceCall('Update task', () => updateCloudTask(task, userId));

export const batchUpsertCloudTasksSafe = (
  tasks: Array<Omit<Task, 'id' | 'createdAt' | 'updatedAt'> | Task>,
  userId: string
): Promise<ServiceResult<Task[]>> =>
  executeServiceCall('Sync tasks batch', () => batchUpsertCloudTasks(tasks, userId));

export const deleteCloudTaskSafe = (taskId: string, userId: string): Promise<ServiceResult<void>> =>
  executeServiceCall('Delete task', () => deleteCloudTask(taskId, userId));
