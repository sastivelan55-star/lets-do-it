import { deleteSyncQueueRecord, getSyncQueueRecords, putSyncQueueRecord, type SyncQueueRecord } from '../db/storage';

export type SyncExecutor = (record: SyncQueueRecord) => Promise<void>;
let flushing: Promise<void> | null = null;
let executor: SyncExecutor | null = null;

export function configureOfflineSyncExecutor(next: SyncExecutor): void { executor = next; }
export function isTransientSyncError(error: unknown): boolean {
  const message = String((error as Error)?.message || error).toLowerCase();
  return /network|fetch|timeout|5\d\d|offline|temporar/.test(message);
}

export async function flushSyncQueue(run: SyncExecutor = executor || (async () => {})): Promise<void> {
  if (flushing) return flushing;
  flushing = (async () => {
    const queued = (await getSyncQueueRecords()).sort((a, b) => a.updatedAt.localeCompare(b.updatedAt));
    for (const record of queued) {
      try {
        await run(record);
        await deleteSyncQueueRecord(record.key);
      } catch (error) {
        const retryCount = record.retryCount + 1;
        await putSyncQueueRecord({ ...record, retryCount, lastError: String((error as Error)?.message || error) });
        if (!isTransientSyncError(error)) continue;
        // Backoff is scheduled by the next online/visibility trigger; never
        // block user interactions or discard a mutation.
      }
    }
  })().finally(() => { flushing = null; });
  return flushing;
}

export function startOfflineSyncEngine(run?: SyncExecutor): () => void {
  if (run) configureOfflineSyncExecutor(run);
  const flush = () => { if (typeof navigator === 'undefined' || navigator.onLine) void flushSyncQueue(); };
  const visible = () => { if (document.visibilityState === 'visible') flush(); };
  window.addEventListener('online', flush);
  document.addEventListener('visibilitychange', visible);
  flush();
  return () => { window.removeEventListener('online', flush); document.removeEventListener('visibilitychange', visible); };
}
