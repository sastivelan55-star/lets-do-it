import { describe, it, expect, vi } from 'vitest';
import {
  getCompletedSection,
  getEligibleBulkCompleteOccurrences,
  executeBulkComplete,
  undoBulkComplete,
  type BulkCompletableOccurrence,
} from '../utils/bulkCompleteUtils';

describe('Home clear completed', () => {
  const overdue = ['practical', 'Sapadu'].map((taskId) => ({
    taskId, isCompleted: true, originalTask: { dueDate: '2026-12-11', isDeleted: false },
  }));

  it('includes overdue completions and hides the empty section after clearing', () => {
    const active = { taskId: 'active', isCompleted: false, originalTask: {} };
    const visible = [active, ...overdue];
    const section = getCompletedSection(visible);
    expect(section).toEqual({ count: 2, removableIds: ['practical', 'Sapadu'] });
    const remaining = visible.filter(row => !section.removableIds.includes(row.taskId));
    expect(getCompletedSection(remaining)).toEqual({ count: 0, removableIds: [] });
    expect(remaining).toEqual([active]);
  });

  it('counts routines but only clears visible one-offs', () => {
    expect(getCompletedSection([
      ...overdue,
      { taskId: 'today', isCompleted: true, originalTask: { recurring: 'none' } },
      { taskId: 'routine', isCompleted: true, originalTask: { isRoutine: true } },
      { taskId: 'weekly', isCompleted: true, originalTask: { recurring: 'weekly' } },
      { taskId: 'deleted', isCompleted: true, originalTask: { isDeleted: true } },
    ])).toEqual({ count: 5, removableIds: ['practical', 'Sapadu', 'today'] });
  });
});

describe('Bulk Complete All Tasks', () => {
  const sampleOccurrences: BulkCompletableOccurrence[] = [
    { taskId: 't1', title: 'Pending 1', completed: false, isDeleted: false, isRoutine: false },
    { taskId: 't2', title: 'Done 1', completed: true, isDeleted: false, isRoutine: false },
    { taskId: 't3', title: 'Deleted 1', completed: false, isDeleted: true, isRoutine: false },
    { taskId: 't4', title: 'Routine 1', completed: false, isDeleted: false, isRoutine: true },
  ];

  it('filters only incomplete, non-deleted tasks', () => {
    const eligible = getEligibleBulkCompleteOccurrences(sampleOccurrences);
    expect(eligible.map((o) => o.taskId)).toEqual(['t1', 't4']);
  });

  it('returns empty array when zero pending tasks exist', () => {
    const eligible = getEligibleBulkCompleteOccurrences([sampleOccurrences[1], sampleOccurrences[2]]);
    expect(eligible).toEqual([]);
  });

  it('completes eligible tasks and handles partial failures without faking success', async () => {
    const eligible = getEligibleBulkCompleteOccurrences(sampleOccurrences);
    const toggle = vi.fn(async (id: string) => {
      if (id === 't4') throw new Error('Network error');
    });

    const result = await executeBulkComplete(eligible, toggle);
    expect(toggle).toHaveBeenCalledTimes(2);
    expect(toggle).toHaveBeenCalledWith('t1', false);
    expect(toggle).toHaveBeenCalledWith('t4', false);
    expect(result.succeeded.map((o) => o.taskId)).toEqual(['t1']);
    expect(result.failed.map((o) => o.taskId)).toEqual(['t4']);
  });

  it('undoes completed tasks by reverting completion status', async () => {
    const eligible = getEligibleBulkCompleteOccurrences(sampleOccurrences);
    const toggle = vi.fn(async () => {});
    const result = await undoBulkComplete(eligible, toggle);
    expect(toggle).toHaveBeenCalledTimes(2);
    expect(toggle).toHaveBeenCalledWith('t1', true);
    expect(toggle).toHaveBeenCalledWith('t4', true);
    expect(result.succeeded.length).toBe(2);
  });
});
