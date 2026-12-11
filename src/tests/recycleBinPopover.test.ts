import { describe, it, expect } from 'vitest';
import { sortDeletedTasksNewestFirst } from '../components/dashboard/RecycleBinPopover';
import type { Task } from '../types';

describe('RecycleBinPopover utilities', () => {
  const mkTask = (id: string, title: string, deletedAt?: string, updatedAt?: string): Task => ({
    id,
    title,
    lifeArea: 'growth',
    priority: 'medium',
    status: 'not-started',
    dueDate: '2026-12-10',
    isDeleted: true,
    deletedAt,
    updatedAt: updatedAt || '2026-12-01T00:00:00Z',
    createdAt: '2026-12-01T00:00:00Z',
  });

  it('sorts deleted tasks with the most recently deleted item first without mutating input', () => {
    const input = [
      mkTask('t1', 'Older deleted', '2026-12-08T10:00:00Z'),
      mkTask('t2', 'Newest deleted', '2026-12-11T10:00:00Z'),
      mkTask('t3', 'Fallback updated', undefined, '2026-12-09T10:00:00Z'),
    ];
    const snapshot = [...input];
    const sorted = sortDeletedTasksNewestFirst(input);

    expect(input).toEqual(snapshot);
    expect(sorted.map((t) => t.id)).toEqual(['t2', 't3', 't1']);
  });
});
