// Cloud Schedule Service (Supabase PostgreSQL with RLS)
import { getSupabase, requireValidCloudSession } from './supabaseClient';
import type { ScheduleEntry } from '../types';
import { formatSafeErrorMessage, logSafeError } from '../utils/errorUtils';
import { executeServiceCall, type ServiceResult } from './serviceResult';

export interface DbScheduleRow {
  id: string;
  user_id: string;
  title: string;
  description: string | null;
  date: string;
  start_time: string;
  end_time: string;
  linked_task_id: string | null;
  created_at: string;
  updated_at: string;
}

export function dbRowToSchedule(row: DbScheduleRow): ScheduleEntry {
  return {
    id: row.id,
    userId: row.user_id,
    title: row.title,
    description: row.description ?? undefined,
    date: row.date,
    startTime: row.start_time,
    endTime: row.end_time,
    linkedTaskId: row.linked_task_id ?? undefined,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

export function scheduleToDbRow(
  schedule: Partial<ScheduleEntry>,
  userId: string
): Partial<DbScheduleRow> {
  const row: Partial<DbScheduleRow> = {
    user_id: userId,
  };

  if (schedule.id !== undefined) row.id = schedule.id;
  if (schedule.title !== undefined) row.title = schedule.title.trim();
  if (schedule.description !== undefined) row.description = schedule.description || null;
  if (schedule.date !== undefined) row.date = schedule.date;
  if (schedule.startTime !== undefined) row.start_time = schedule.startTime;
  if (schedule.endTime !== undefined) row.end_time = schedule.endTime;
  if (schedule.linkedTaskId !== undefined) row.linked_task_id = schedule.linkedTaskId || null;

  return row;
}

// ── CRUD Operations ──────────────────────────────────────────────────────────

export async function fetchUserSchedules(userId: string): Promise<ScheduleEntry[]> {
  const supabase = getSupabase();
  if (!supabase) throw new Error('Supabase is not configured');
  const { userId: verifiedUserId } = await requireValidCloudSession(userId, supabase);

  const { data, error } = await supabase
    .from('schedules')
    .select('*')
    .eq('user_id', verifiedUserId)
    .order('date', { ascending: true })
    .order('start_time', { ascending: true });

  if (error) {
    logSafeError('Fetch schedules', error);
    throw new Error(formatSafeErrorMessage(error, 'Failed to fetch schedules'));
  }

  return (data as DbScheduleRow[]).map(dbRowToSchedule);
}

export async function createCloudSchedule(
  scheduleData: Omit<ScheduleEntry, 'id' | 'createdAt' | 'updatedAt'> | ScheduleEntry,
  userId: string
): Promise<ScheduleEntry> {
  const supabase = getSupabase();
  if (!supabase) throw new Error('Supabase is not configured');
  const { userId: verifiedUserId } = await requireValidCloudSession(userId, supabase);

  const insertPayload = scheduleToDbRow(scheduleData, verifiedUserId);
  // Ensure non-UUID client ids (e.g. from local nanoid) are stripped so Postgres generates a valid UUID
  if (
    insertPayload.id &&
    !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(insertPayload.id)
  ) {
    delete insertPayload.id;
  }
  if (
    insertPayload.linked_task_id &&
    !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(insertPayload.linked_task_id)
  ) {
    insertPayload.linked_task_id = null;
  }

  const { data, error } = await supabase
    .from('schedules')
    .insert(insertPayload)
    .select()
    .single();

  if (error) {
    logSafeError('Create schedule', error);
    throw new Error(formatSafeErrorMessage(error, 'Failed to create schedule'));
  }

  return dbRowToSchedule(data as DbScheduleRow);
}

export async function batchCreateCloudSchedules(
  schedules: ScheduleEntry[],
  userId: string
): Promise<ScheduleEntry[]> {
  if (schedules.length === 0) return [];
  const supabase = getSupabase();
  if (!supabase) throw new Error('Supabase is not configured');
  const { userId: verifiedUserId } = await requireValidCloudSession(userId, supabase);

  const uuidRegex = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
  const payloads = schedules.map((s) => {
    const row = scheduleToDbRow(s, verifiedUserId);
    if (row.id && !uuidRegex.test(row.id)) {
      delete row.id;
    }
    if (row.linked_task_id && !uuidRegex.test(row.linked_task_id)) {
      row.linked_task_id = null;
    }
    return row;
  });

  const { data, error } = await supabase.from('schedules').insert(payloads).select();
  if (error) {
    logSafeError('Batch create schedules', error);
    throw new Error(formatSafeErrorMessage(error, 'Failed to migrate schedules batch'));
  }

  return ((data || []) as DbScheduleRow[]).map(dbRowToSchedule);
}

export async function updateCloudSchedule(
  schedule: ScheduleEntry,
  userId: string
): Promise<ScheduleEntry> {
  const supabase = getSupabase();
  if (!supabase) throw new Error('Supabase is not configured');
  const { userId: verifiedUserId } = await requireValidCloudSession(userId, supabase);

  const updatePayload = scheduleToDbRow(schedule, verifiedUserId);
  delete updatePayload.id; // Primary key should not be in update set
  if (
    updatePayload.linked_task_id &&
    !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(updatePayload.linked_task_id)
  ) {
    updatePayload.linked_task_id = null;
  }

  const { data, error } = await supabase
    .from('schedules')
    .update(updatePayload)
    .eq('id', schedule.id)
    .eq('user_id', verifiedUserId)
    .select()
    .single();

  if (error) {
    logSafeError('Update schedule', error);
    throw new Error(formatSafeErrorMessage(error, 'Failed to update schedule'));
  }

  return dbRowToSchedule(data as DbScheduleRow);
}

export async function deleteCloudSchedule(scheduleId: string, userId: string): Promise<void> {
  const supabase = getSupabase();
  if (!supabase) throw new Error('Supabase is not configured');
  const { userId: verifiedUserId } = await requireValidCloudSession(userId, supabase);

  const { error } = await supabase
    .from('schedules')
    .delete()
    .eq('id', scheduleId)
    .eq('user_id', verifiedUserId);

  if (error) {
    logSafeError('Delete schedule', error);
    throw new Error(formatSafeErrorMessage(error, 'Failed to delete schedule'));
  }
}

// ── Realtime subscription ────────────────────────────────────────────────────

export function subscribeToUserSchedules(userId: string, onChange: () => void): () => void {
  const supabase = getSupabase();
  if (!supabase || !userId) return () => {};

  const channel = supabase
    .channel(`realtime:schedules:${userId}`)
    .on(
      'postgres_changes',
      {
        event: '*',
        schema: 'public',
        table: 'schedules',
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

export const fetchUserSchedulesSafe = (userId: string): Promise<ServiceResult<ScheduleEntry[]>> =>
  executeServiceCall('Fetch schedules', () => fetchUserSchedules(userId));

export const createCloudScheduleSafe = (
  scheduleData: Omit<ScheduleEntry, 'id' | 'createdAt' | 'updatedAt'> | ScheduleEntry,
  userId: string
): Promise<ServiceResult<ScheduleEntry>> =>
  executeServiceCall('Create schedule', () => createCloudSchedule(scheduleData, userId));

export const updateCloudScheduleSafe = (
  schedule: ScheduleEntry,
  userId: string
): Promise<ServiceResult<ScheduleEntry>> =>
  executeServiceCall('Update schedule', () => updateCloudSchedule(schedule, userId));

export const deleteCloudScheduleSafe = (
  scheduleId: string,
  userId: string
): Promise<ServiceResult<void>> =>
  executeServiceCall('Delete schedule', () => deleteCloudSchedule(scheduleId, userId));
