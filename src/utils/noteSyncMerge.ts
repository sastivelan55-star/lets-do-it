import type { SyncQueueRecord } from '../db/storage';
import type { Note } from '../types';

export interface NoteSyncMergeResult {
  merged: Note[];
  conflictCount: number;
  preservedPendingIds: string[];
  suppressedDeletedIds: string[];
}

function compareNoteOrder(a: Note, b: Note): number {
  const pinDiff = Number(Boolean(b.isPinned)) - Number(Boolean(a.isPinned));
  if (pinDiff !== 0) return pinDiff;
  return (b.updatedAt || b.createdAt || '').localeCompare(a.updatedAt || a.createdAt || '');
}

/**
 * Merges a freshly fetched cloud snapshot of notes with local state and any
 * queued offline mutations (`syncQueue`) so:
 * - Locally deleted notes awaiting sync are never resurrected by stale fetches.
 * - Offline-edited or offline-created notes awaiting sync are never overwritten.
 * - Cloud edits from other devices are reflected cleanly for non-pending notes.
 */
export function mergeCloudNotesWithLocalPending(
  cloudNotes: readonly Note[],
  localNotes: readonly Note[],
  pendingQueue: readonly SyncQueueRecord[]
): NoteSyncMergeResult {
  const pendingUpserts = new Map<string, SyncQueueRecord>();
  const pendingDeletes = new Set<string>();

  for (const rec of pendingQueue) {
    if (rec.entityType !== 'notes') continue;
    if (rec.operation === 'delete') {
      pendingDeletes.add(rec.entityId);
    } else if (rec.operation === 'upsert') {
      pendingUpserts.set(rec.entityId, rec);
    }
  }

  const localById = new Map<string, Note>(localNotes.map((n) => [n.id, n]));
  const resultById = new Map<string, Note>();
  const preservedPendingIds: string[] = [];
  const suppressedDeletedIds: string[] = [];
  let conflictCount = 0;

  for (const cloudNote of cloudNotes) {
    if (pendingDeletes.has(cloudNote.id)) {
      suppressedDeletedIds.push(cloudNote.id);
      continue;
    }

    const pending = pendingUpserts.get(cloudNote.id);
    if (pending) {
      const payloadValue = (pending.payload as { value?: Note } | undefined)?.value;
      const pendingNote = payloadValue || localById.get(cloudNote.id);
      if (pendingNote) {
        if (
          cloudNote.updatedAt &&
          pendingNote.updatedAt &&
          cloudNote.updatedAt > pendingNote.updatedAt
        ) {
          conflictCount += 1;
        }
        resultById.set(cloudNote.id, pendingNote);
        preservedPendingIds.push(cloudNote.id);
        continue;
      }
    }

    resultById.set(cloudNote.id, cloudNote);
  }

  // Ensure offline-created notes not yet present in Supabase remain intact
  for (const [entityId, pending] of pendingUpserts.entries()) {
    if (pendingDeletes.has(entityId) || resultById.has(entityId)) continue;
    const payloadValue = (pending.payload as { value?: Note } | undefined)?.value;
    const pendingNote = payloadValue || localById.get(entityId);
    if (pendingNote) {
      resultById.set(entityId, pendingNote);
      preservedPendingIds.push(entityId);
    }
  }

  return {
    merged: Array.from(resultById.values()).sort(compareNoteOrder),
    conflictCount,
    preservedPendingIds,
    suppressedDeletedIds,
  };
}

/**
 * Filters local notes eligible for one-way local-to-cloud migration,
 * skipping records already in Supabase, empty ghost drafts, and notes
 * explicitly marked for deletion in the offline sync queue.
 */
export function filterNotesForCloudMigration(
  localNotes: readonly Note[],
  cloudNoteIds: ReadonlySet<string>,
  pendingQueue: readonly SyncQueueRecord[]
): Note[] {
  const pendingDeleteIds = new Set(
    pendingQueue
      .filter((r) => r.entityType === 'notes' && r.operation === 'delete')
      .map((r) => r.entityId)
  );

  return localNotes.filter((ln) => {
    if (cloudNoteIds.has(ln.id)) return false;
    if (pendingDeleteIds.has(ln.id)) return false;
    const hasTitle = Boolean(ln.title && ln.title.trim().length > 0);
    const hasContent = Boolean(ln.content && ln.content.trim().length > 0);
    const hasAttachments = Boolean(Array.isArray(ln.attachments) && ln.attachments.length > 0);
    return hasTitle || hasContent || hasAttachments;
  });
}
