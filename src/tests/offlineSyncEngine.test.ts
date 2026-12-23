import { beforeEach, describe, expect, it, vi } from 'vitest';

const records = new Map<string, any>();
vi.mock('../db/storage', () => ({
  getSyncQueueRecords: vi.fn(async () => Array.from(records.values())),
  putSyncQueueRecord: vi.fn(async (record: any) => { records.set(record.key, record); }),
  deleteSyncQueueRecord: vi.fn(async (key: string) => { records.delete(key); }),
}));

import { enqueueSyncMutation, listSyncQueue } from '../db/syncQueue';
import { flushSyncQueue } from '../services/offlineSyncEngine';

describe('offline sync queue', () => {
  beforeEach(() => records.clear());

  it('coalesces offline task and note edits to their latest payload', async () => {
    await enqueueSyncMutation({ entityType: 'tasks', entityId: 't1', operation: 'upsert', payload: { title: 'first' }, updatedAt: '2026-12-22T01:00:00Z' });
    await enqueueSyncMutation({ entityType: 'tasks', entityId: 't1', operation: 'upsert', payload: { title: 'latest' }, updatedAt: '2026-12-22T02:00:00Z' });
    await enqueueSyncMutation({ entityType: 'notes', entityId: 'n1', operation: 'upsert', payload: { body: 'offline' }, updatedAt: '2026-12-22T03:00:00Z' });
    expect(await listSyncQueue()).toHaveLength(2);
    expect(records.get('tasks:t1').payload).toEqual({ title: 'latest' });
  });

  it('flushes queued changes after reconnect and removes synced entries', async () => {
    await enqueueSyncMutation({ entityType: 'tasks', entityId: 't1', operation: 'upsert', payload: {}, updatedAt: '2026-12-22T01:00:00Z' });
    const execute = vi.fn(async () => {});
    await flushSyncQueue(execute);
    expect(execute).toHaveBeenCalledTimes(1);
    expect(await listSyncQueue()).toHaveLength(0);
  });

  it('retains transient failures and increments retry count', async () => {
    await enqueueSyncMutation({ entityType: 'projects', entityId: 'p1', operation: 'upsert', payload: {}, updatedAt: '2026-12-22T01:00:00Z' });
    await flushSyncQueue(async () => { throw new Error('network unavailable'); });
    expect(records.get('projects:p1').retryCount).toBe(1);
    expect(records.get('projects:p1').lastError).toContain('network');
  });
});
