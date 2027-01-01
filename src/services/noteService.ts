// Cloud Note Service (Supabase PostgreSQL with RLS + zero-downtime column fallback)
import { getSupabase, requireValidCloudSession } from './supabaseClient';
import type { Note, NoteAppearanceMeta, NoteAttachmentMeta } from '../types';
import { formatSafeErrorMessage, logSafeError } from '../utils/errorUtils';
import { executeServiceCall, type ServiceResult } from './serviceResult';

export interface DbNoteRow {
  id: string;
  user_id: string;
  title: string;
  content: string;
  category: string | null;
  folder_id?: string | null;
  is_pinned: boolean;
  is_favourite?: boolean;
  manual_order?: number | null;
  is_archived?: boolean;
  archived_at?: string | null;
  is_deleted?: boolean;
  deleted_at?: string | null;
  tags?: string[] | null;
  attachments?: NoteAttachmentMeta[] | null;
  is_private?: boolean;
  is_hidden_preview?: boolean;
  is_locked?: boolean;
  appearance?: NoteAppearanceMeta | null;
  created_at: string;
  updated_at: string;
}

const NOTE_EXTRA_META_STORAGE_KEY = 'lifeos.notes.extra_meta.v1';

interface CachedNoteExtraMeta {
  userId: string;
  folderId?: string;
  isFavourite?: boolean;
  manualOrder?: number;
  isArchived?: boolean;
  archivedAt?: string;
  isDeleted?: boolean;
  deletedAt?: string;
  tags?: string[];
  attachments?: NoteAttachmentMeta[];
  isPrivate?: boolean;
  isHiddenPreview?: boolean;
  isLocked?: boolean;
  appearance?: NoteAppearanceMeta;
}

const EXTENDED_NOTE_KEYS: ReadonlyArray<keyof DbNoteRow> = [
  'folder_id',
  'is_favourite',
  'manual_order',
  'is_archived',
  'archived_at',
  'is_deleted',
  'deleted_at',
  'tags',
  'attachments',
  'is_private',
  'is_hidden_preview',
  'is_locked',
  'appearance',
];

function readExtraMetaMap(): Record<string, CachedNoteExtraMeta> {
  if (typeof window === 'undefined' || !('localStorage' in window)) return {};
  try {
    const raw = window.localStorage.getItem(NOTE_EXTRA_META_STORAGE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' ? (parsed as Record<string, CachedNoteExtraMeta>) : {};
  } catch {
    return {};
  }
}

function saveExtraMetaForNote(note: Partial<Note>, userId: string): void {
  if (!note.id || typeof window === 'undefined' || !('localStorage' in window)) return;
  try {
    const map = readExtraMetaMap();
    const prev = map[note.id] && map[note.id].userId === userId ? map[note.id] : { userId };
    map[note.id] = {
      userId,
      folderId: note.folderId !== undefined ? note.folderId : prev.folderId,
      isFavourite: note.isFavourite !== undefined ? note.isFavourite : prev.isFavourite,
      manualOrder: note.manualOrder !== undefined ? note.manualOrder : prev.manualOrder,
      isArchived: note.isArchived !== undefined ? note.isArchived : prev.isArchived,
      archivedAt: note.archivedAt !== undefined ? note.archivedAt : prev.archivedAt,
      isDeleted: note.isDeleted !== undefined ? note.isDeleted : prev.isDeleted,
      deletedAt: note.deletedAt !== undefined ? note.deletedAt : prev.deletedAt,
      tags: note.tags !== undefined ? note.tags : prev.tags,
      attachments: note.attachments !== undefined ? note.attachments : prev.attachments,
      isPrivate: note.isPrivate !== undefined ? note.isPrivate : prev.isPrivate,
      isHiddenPreview: note.isHiddenPreview !== undefined ? note.isHiddenPreview : prev.isHiddenPreview,
      isLocked: note.isLocked !== undefined ? note.isLocked : prev.isLocked,
      appearance: note.appearance !== undefined ? note.appearance : prev.appearance,
    };
    window.localStorage.setItem(NOTE_EXTRA_META_STORAGE_KEY, JSON.stringify(map));
  } catch {
    // Ignore storage quota / private mode issues
  }
}

function removeExtraMetaForNote(noteId: string): void {
  if (!noteId || typeof window === 'undefined' || !('localStorage' in window)) return;
  try {
    const map = readExtraMetaMap();
    if (noteId in map) {
      delete map[noteId];
      window.localStorage.setItem(NOTE_EXTRA_META_STORAGE_KEY, JSON.stringify(map));
    }
  } catch {
    // ignore
  }
}

function applyExtraMetaFallback(note: Note, row: DbNoteRow, userId: string): Note {
  const map = readExtraMetaMap();
  const cached = map[note.id];
  if (!cached || cached.userId !== userId) return note;

  return {
    ...note,
    folderId: row.folder_id !== undefined ? row.folder_id ?? undefined : cached.folderId,
    isFavourite: row.is_favourite !== undefined ? Boolean(row.is_favourite) : cached.isFavourite,
    manualOrder: row.manual_order !== undefined ? row.manual_order ?? undefined : cached.manualOrder,
    isArchived: row.is_archived !== undefined ? Boolean(row.is_archived) : cached.isArchived,
    archivedAt: row.archived_at !== undefined ? row.archived_at ?? undefined : cached.archivedAt,
    isDeleted: row.is_deleted !== undefined ? Boolean(row.is_deleted) : cached.isDeleted,
    deletedAt: row.deleted_at !== undefined ? row.deleted_at ?? undefined : cached.deletedAt,
    tags: row.tags !== undefined ? row.tags ?? undefined : cached.tags,
    attachments: row.attachments !== undefined ? row.attachments ?? undefined : cached.attachments,
    isPrivate: row.is_private !== undefined ? Boolean(row.is_private) : cached.isPrivate,
    isHiddenPreview: row.is_hidden_preview !== undefined ? Boolean(row.is_hidden_preview) : cached.isHiddenPreview,
    isLocked: row.is_locked !== undefined ? Boolean(row.is_locked) : cached.isLocked,
    appearance: row.appearance !== undefined ? row.appearance ?? undefined : cached.appearance,
  };
}

function isMissingNoteColumnError(error: unknown): boolean {
  if (!error || typeof error !== 'object') return false;
  const errObj = error as { code?: string; message?: string; details?: string; hint?: string };
  const code = String(errObj.code || '');
  const text = `${errObj.message || ''} ${errObj.details || ''} ${errObj.hint || ''}`.toLowerCase();
  return (
    code === '42703' ||
    code === 'PGRST204' ||
    text.includes('does not exist') ||
    text.includes('schema cache') ||
    (text.includes('column') &&
      EXTENDED_NOTE_KEYS.some((key) => text.includes(String(key).toLowerCase())))
  );
}

function stripExtendedColumns<T extends Record<string, unknown>>(payload: T): Partial<T> {
  const clone = { ...payload };
  for (const key of EXTENDED_NOTE_KEYS) {
    delete clone[key as keyof T];
  }
  return clone;
}

export function dbRowToNote(row: DbNoteRow): Note {
  const base: Note = {
    id: row.id,
    userId: row.user_id,
    title: row.title,
    content: row.content,
    category: row.category ?? undefined,
    isPinned: row.is_pinned,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };

  if (row.folder_id !== undefined && row.folder_id !== null) base.folderId = row.folder_id;
  if (row.is_favourite !== undefined) base.isFavourite = Boolean(row.is_favourite);
  if (row.manual_order !== undefined && row.manual_order !== null) base.manualOrder = row.manual_order;
  if (row.is_archived !== undefined) base.isArchived = Boolean(row.is_archived);
  if (row.archived_at !== undefined && row.archived_at !== null) base.archivedAt = row.archived_at;
  if (row.is_deleted !== undefined) base.isDeleted = Boolean(row.is_deleted);
  if (row.deleted_at !== undefined && row.deleted_at !== null) base.deletedAt = row.deleted_at;
  if (Array.isArray(row.tags)) base.tags = row.tags;
  if (Array.isArray(row.attachments)) base.attachments = row.attachments;
  if (row.is_private !== undefined) base.isPrivate = Boolean(row.is_private);
  if (row.is_hidden_preview !== undefined) base.isHiddenPreview = Boolean(row.is_hidden_preview);
  if (row.is_locked !== undefined) base.isLocked = Boolean(row.is_locked);
  if (row.appearance && typeof row.appearance === 'object' && Object.keys(row.appearance).length > 0) {
    base.appearance = row.appearance;
  }

  return base;
}

export function noteToDbRow(note: Partial<Note>, userId: string): Partial<DbNoteRow> {
  const row: Partial<DbNoteRow> = {
    user_id: userId,
  };

  if (note.id !== undefined) row.id = note.id;
  if (note.title !== undefined) row.title = note.title.trim() || 'Untitled note';
  if (note.content !== undefined) row.content = note.content;
  if (note.category !== undefined) row.category = note.category ? note.category.trim() : null;
  if (note.folderId !== undefined) row.folder_id = note.folderId || null;
  if (note.isPinned !== undefined) row.is_pinned = Boolean(note.isPinned);
  if (note.isFavourite !== undefined) row.is_favourite = Boolean(note.isFavourite);
  if (note.manualOrder !== undefined) row.manual_order = note.manualOrder ?? null;
  if (note.isArchived !== undefined) row.is_archived = Boolean(note.isArchived);
  if (note.archivedAt !== undefined) row.archived_at = note.archivedAt || null;
  if (note.isDeleted !== undefined) row.is_deleted = Boolean(note.isDeleted);
  if (note.deletedAt !== undefined) row.deleted_at = note.deletedAt || null;
  if (note.tags !== undefined) row.tags = note.tags;
  if (note.attachments !== undefined) row.attachments = note.attachments;
  if (note.isPrivate !== undefined) row.is_private = Boolean(note.isPrivate);
  if (note.isHiddenPreview !== undefined) row.is_hidden_preview = Boolean(note.isHiddenPreview);
  if (note.isLocked !== undefined) row.is_locked = Boolean(note.isLocked);
  if (note.appearance !== undefined) row.appearance = note.appearance;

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

  return (data as DbNoteRow[]).map((row) =>
    applyExtraMetaFallback(dbRowToNote(row), row, verifiedUserId)
  );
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

  let result = await supabase
    .from('notes')
    .insert(insertPayload)
    .select()
    .single();

  if (result.error && isMissingNoteColumnError(result.error)) {
    const corePayload = stripExtendedColumns(insertPayload as Record<string, unknown>);
    result = await supabase.from('notes').insert(corePayload).select().single();
  }

  if (result.error) {
    logSafeError('Create note', result.error);
    throw new Error(formatSafeErrorMessage(result.error, 'Failed to create note'));
  }

  const savedRow = result.data as DbNoteRow;
  const converted = dbRowToNote(savedRow);
  const mergedWithInput: Note = {
    ...noteData,
    ...converted,
    folderId: converted.folderId ?? (noteData as Partial<Note>).folderId,
    isFavourite: converted.isFavourite ?? (noteData as Partial<Note>).isFavourite,
    manualOrder: converted.manualOrder ?? (noteData as Partial<Note>).manualOrder,
    isArchived: converted.isArchived ?? (noteData as Partial<Note>).isArchived,
    archivedAt: converted.archivedAt ?? (noteData as Partial<Note>).archivedAt,
    isDeleted: converted.isDeleted ?? (noteData as Partial<Note>).isDeleted,
    deletedAt: converted.deletedAt ?? (noteData as Partial<Note>).deletedAt,
    tags: converted.tags ?? (noteData as Partial<Note>).tags,
    attachments: converted.attachments ?? (noteData as Partial<Note>).attachments,
    isPrivate: converted.isPrivate ?? (noteData as Partial<Note>).isPrivate,
    isHiddenPreview: converted.isHiddenPreview ?? (noteData as Partial<Note>).isHiddenPreview,
    isLocked: converted.isLocked ?? (noteData as Partial<Note>).isLocked,
    appearance: converted.appearance ?? (noteData as Partial<Note>).appearance,
  };
  saveExtraMetaForNote(mergedWithInput, verifiedUserId);
  return mergedWithInput;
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

  let result = await supabase.from('notes').insert(payloads).select();
  if (result.error && isMissingNoteColumnError(result.error)) {
    const corePayloads = payloads.map((p) => stripExtendedColumns(p as Record<string, unknown>));
    result = await supabase.from('notes').insert(corePayloads).select();
  }

  if (result.error) {
    logSafeError('Batch create notes', result.error);
    throw new Error(formatSafeErrorMessage(result.error, 'Failed to migrate notes batch'));
  }

  return ((result.data || []) as DbNoteRow[]).map((row) => dbRowToNote(row));
}

export async function updateCloudNote(note: Note, userId: string): Promise<Note> {
  const supabase = getSupabase();
  if (!supabase) throw new Error('Supabase is not configured');
  const { userId: verifiedUserId } = await requireValidCloudSession(userId, supabase);

  const updatePayload = noteToDbRow(note, verifiedUserId);
  delete updatePayload.id; // Primary key should not be in update set

  let result = await supabase
    .from('notes')
    .update(updatePayload)
    .eq('id', note.id)
    .eq('user_id', verifiedUserId)
    .select()
    .single();

  if (result.error && isMissingNoteColumnError(result.error)) {
    const corePayload = stripExtendedColumns(updatePayload as Record<string, unknown>);
    result = await supabase
      .from('notes')
      .update(corePayload)
      .eq('id', note.id)
      .eq('user_id', verifiedUserId)
      .select()
      .single();
  }

  if (result.error) {
    logSafeError('Update note', result.error);
    throw new Error(formatSafeErrorMessage(result.error, 'Failed to update note'));
  }

  const savedRow = result.data as DbNoteRow;
  const converted = dbRowToNote(savedRow);
  const merged: Note = {
    ...note,
    ...converted,
    folderId: converted.folderId !== undefined ? converted.folderId : note.folderId,
    isFavourite: converted.isFavourite !== undefined ? converted.isFavourite : note.isFavourite,
    manualOrder: converted.manualOrder !== undefined ? converted.manualOrder : note.manualOrder,
    isArchived: converted.isArchived !== undefined ? converted.isArchived : note.isArchived,
    archivedAt: converted.archivedAt !== undefined ? converted.archivedAt : note.archivedAt,
    isDeleted: converted.isDeleted !== undefined ? converted.isDeleted : note.isDeleted,
    deletedAt: converted.deletedAt !== undefined ? converted.deletedAt : note.deletedAt,
    tags: converted.tags !== undefined ? converted.tags : note.tags,
    attachments: converted.attachments !== undefined ? converted.attachments : note.attachments,
    isPrivate: converted.isPrivate !== undefined ? converted.isPrivate : note.isPrivate,
    isHiddenPreview: converted.isHiddenPreview !== undefined ? converted.isHiddenPreview : note.isHiddenPreview,
    isLocked: converted.isLocked !== undefined ? converted.isLocked : note.isLocked,
    appearance: converted.appearance !== undefined ? converted.appearance : note.appearance,
  };
  saveExtraMetaForNote(merged, verifiedUserId);
  return merged;
}

export async function upsertCloudNote(note: Note, userId: string): Promise<Note> {
  const supabase = getSupabase();
  if (!supabase) throw new Error('Supabase is not configured');
  const { userId: verifiedUserId } = await requireValidCloudSession(userId, supabase);

  const upsertPayload = noteToDbRow(note, verifiedUserId);
  if (
    upsertPayload.id &&
    !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(upsertPayload.id)
  ) {
    delete upsertPayload.id;
  }

  let result = await supabase
    .from('notes')
    .upsert(upsertPayload, { onConflict: 'id' })
    .select()
    .single();

  if (result.error && isMissingNoteColumnError(result.error)) {
    const corePayload = stripExtendedColumns(upsertPayload as Record<string, unknown>);
    result = await supabase
      .from('notes')
      .upsert(corePayload, { onConflict: 'id' })
      .select()
      .single();
  }

  if (result.error) {
    logSafeError('Upsert note', result.error);
    throw new Error(formatSafeErrorMessage(result.error, 'Failed to sync note'));
  }

  const savedRow = result.data as DbNoteRow;
  const converted = dbRowToNote(savedRow);
  const merged: Note = {
    ...note,
    ...converted,
    folderId: converted.folderId !== undefined ? converted.folderId : note.folderId,
    isFavourite: converted.isFavourite !== undefined ? converted.isFavourite : note.isFavourite,
    manualOrder: converted.manualOrder !== undefined ? converted.manualOrder : note.manualOrder,
    isArchived: converted.isArchived !== undefined ? converted.isArchived : note.isArchived,
    archivedAt: converted.archivedAt !== undefined ? converted.archivedAt : note.archivedAt,
    isDeleted: converted.isDeleted !== undefined ? converted.isDeleted : note.isDeleted,
    deletedAt: converted.deletedAt !== undefined ? converted.deletedAt : note.deletedAt,
    tags: converted.tags !== undefined ? converted.tags : note.tags,
    attachments: converted.attachments !== undefined ? converted.attachments : note.attachments,
    isPrivate: converted.isPrivate !== undefined ? converted.isPrivate : note.isPrivate,
    isHiddenPreview: converted.isHiddenPreview !== undefined ? converted.isHiddenPreview : note.isHiddenPreview,
    isLocked: converted.isLocked !== undefined ? converted.isLocked : note.isLocked,
    appearance: converted.appearance !== undefined ? converted.appearance : note.appearance,
  };
  saveExtraMetaForNote(merged, verifiedUserId);
  return merged;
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
  removeExtraMetaForNote(noteId);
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
