import {
  deleteSyncQueueRecord,
  getSyncQueueRecords,
  putSyncQueueRecord,
  type SyncQueueEntityType,
  type SyncQueueRecord,
} from './storage';

export type { SyncQueueEntityType, SyncQueueRecord } from './storage';

export async function enqueueSyncMutation(input: Omit<SyncQueueRecord, 'key' | 'retryCount'>): Promise<SyncQueueRecord> {
  const key = `${input.entityType}:${input.entityId}`;
  const existing = (await getSyncQueueRecords()).find((item) => item.key === key);
  // A local create followed by a delete has no cloud effect to replay.
  if (existing?.operation === 'upsert' && input.operation === 'delete') {
    await deleteSyncQueueRecord(key);
    return { ...input, key, retryCount: 0 };
  }
  const record: SyncQueueRecord = {
    ...input,
    key,
    retryCount: existing?.retryCount ?? 0,
    lastError: undefined,
  };
  await putSyncQueueRecord(record);
  return record;
}

export const listSyncQueue = getSyncQueueRecords;
