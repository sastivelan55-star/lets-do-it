// Cloud Note Service (Supabase PostgreSQL with RLS)
import { getSupabase, requireValidCloudSession } from './supabaseClient';
import type { Note } from '../types';
import { formatSafeErrorMessage, logSafeError } from '../utils/errorUtils';
import { executeServiceCall, type ServiceResult } from './serviceResult';

export interface DbNoteRow {
  id: string;
  user_id: string;
  title: string;
  content: string;
  category: string | null;
  is_pinned: boolean;
  created_at: string;
  updated_at: string;
}

export function dbRowToNote(row: DbNoteRow): Note {
  return {
    id: row.id,
    userId: row.user_id,
    title: row.title,
    content: row.content,
    category: row.category ?? undefined,
    isPinned: row.is_pinned,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

export function noteToDbRow(note: Partial<Note>, userId: string): Partial<DbNoteRow> {
  const row: Partial<DbNoteRow> = {
    user_id: userId,
  };

  if (note.id !== undefined) row.id = note.id;
  if (note.title !== undefined) row.title = note.title.trim();
  if (note.content !== undefined) row.content = note.content;
  if (note.category !== undefined) row.category = note.category ? note.category.trim() : null;
  if (note.isPinned !== undefined) row.is_pinned = Boolean(note.isPinned);

  return row;
}

// ── CRUD Operations ──────────────────────────────────────────────────────────

export async function fetchUserNotes(userId: string): Promise<Note[]> {
  const supabase = getSupabase();
  if (!supabase) throw new Error('Supabase is not configured');
  const { userId: verifiedUserId } = await requireValidCloudSession(userId, supabase);

  const { data, error } = await supabase
    .from('notes')
    .select('*')
    .eq('user_id', verifiedUserId)
    .order('is_pinned', { ascending: false })
    .order('updated_at', { ascending: false });

  if (error) {
    logSafeError('Fetch notes', error);
    throw new Error(formatSafeErrorMessage(error, 'Failed to fetch notes'));
  }

  return (data as DbNoteRow[]).map(dbRowToNote);
}

export async function createCloudNote(
  noteData: Omit<Note, 'id' | 'createdAt' | 'updatedAt'> | Note,
  userId: string
): Promise<Note> {
  const supabase = getSupabase();
  if (!supabase) throw new Error('Supabase is not configured');
  const { userId: verifiedUserId } = await requireValidCloudSession(userId, supabase);

  const insertPayload = noteToDbRow(noteData, verifiedUserId);
  // Ensure non-UUID client ids (e.g. from local nanoid) are stripped so Postgres generates a valid UUID
  if (
    insertPayload.id &&
    !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(insertPayload.id)
  ) {
    delete insertPayload.id;
  }

  const { data, error } = await supabase
    .from('notes')
    .insert(insertPayload)
    .select()
    .single();

  if (error) {
    logSafeError('Create note', error);
    throw new Error(formatSafeErrorMessage(error, 'Failed to create note'));
  }

  return dbRowToNote(data as DbNoteRow);
}

export async function batchCreateCloudNotes(notes: Note[], userId: string): Promise<Note[]> {
  if (notes.length === 0) return [];
  const supabase = getSupabase();
  if (!supabase) throw new Error('Supabase is not configured');
  const { userId: verifiedUserId } = await requireValidCloudSession(userId, supabase);

  const uuidRegex = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
  const payloads = notes.map((n) => {
    const row = noteToDbRow(n, verifiedUserId);
    if (row.id && !uuidRegex.test(row.id)) {
      delete row.id;
    }
    return row;
  });

  const { data, error } = await supabase.from('notes').insert(payloads).select();
  if (error) {
    logSafeError('Batch create notes', error);
    throw new Error(formatSafeErrorMessage(error, 'Failed to migrate notes batch'));
  }

  return ((data || []) as DbNoteRow[]).map(dbRowToNote);
}

export async function updateCloudNote(note: Note, userId: string): Promise<Note> {
  const supabase = getSupabase();
  if (!supabase) throw new Error('Supabase is not configured');
  const { userId: verifiedUserId } = await requireValidCloudSession(userId, supabase);

  const updatePayload = noteToDbRow(note, verifiedUserId);
  delete updatePayload.id; // Primary key should not be in update set

  const { data, error } = await supabase
    .from('notes')
    .update(updatePayload)
    .eq('id', note.id)
    .eq('user_id', verifiedUserId)
    .select()
    .single();

  if (error) {
    logSafeError('Update note', error);
    throw new Error(formatSafeErrorMessage(error, 'Failed to update note'));
  }

  return dbRowToNote(data as DbNoteRow);
}

export async function deleteCloudNote(noteId: string, userId: string): Promise<void> {
  const supabase = getSupabase();
  if (!supabase) throw new Error('Supabase is not configured');
  const { userId: verifiedUserId } = await requireValidCloudSession(userId, supabase);

  const { error } = await supabase
    .from('notes')
    .delete()
    .eq('id', noteId)
    .eq('user_id', verifiedUserId);

  if (error) {
    logSafeError('Delete note', error);
    throw new Error(formatSafeErrorMessage(error, 'Failed to delete note'));
  }
}

// ── Realtime subscription ────────────────────────────────────────────────────

export function subscribeToUserNotes(userId: string, onChange: () => void): () => void {
  const supabase = getSupabase();
  if (!supabase || !userId) return () => {};

  const channel = supabase
    .channel(`realtime:notes:${userId}`)
    .on(
      'postgres_changes',
      {
        event: '*',
        schema: 'public',
        table: 'notes',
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

export const fetchUserNotesSafe = (userId: string): Promise<ServiceResult<Note[]>> =>
  executeServiceCall('Fetch notes', () => fetchUserNotes(userId));

export const createCloudNoteSafe = (
  noteData: Omit<Note, 'id' | 'createdAt' | 'updatedAt'> | Note,
  userId: string
): Promise<ServiceResult<Note>> =>
  executeServiceCall('Create note', () => createCloudNote(noteData, userId));

export const updateCloudNoteSafe = (note: Note, userId: string): Promise<ServiceResult<Note>> =>
  executeServiceCall('Update note', () => updateCloudNote(note, userId));

export const deleteCloudNoteSafe = (noteId: string, userId: string): Promise<ServiceResult<void>> =>
  executeServiceCall('Delete note', () => deleteCloudNote(noteId, userId));
