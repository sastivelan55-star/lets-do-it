import { describe, expect, it } from 'vitest';
import type { Task } from '../types';
import { autoResetRoutineListsForDate } from '../utils/taskListUtils';
import { nextTopOrderIndex, reorderActiveTasks, splitTasksIntoSections } from '../utils/taskSections';

const task = (overrides: Partial<Task> = {}): Task => ({
  id: overrides.id || 'task',
  title: 'Mission',
  lifeArea: 'technical',
  dueDate: '2026-12-22',
  priority: 'medium',
  status: 'not-started',
  createdAt: '2026-12-22T08:00:00.000Z',
  updatedAt: '2026-12-22T08:00:00.000Z',
  ...overrides,
});

describe('task active and completed sections', () => {
  it('places newly added missions at the top of active work', () => {
    const older = task({ id: 'older', createdAt: '2026-12-22T08:00:00.000Z', orderIndex: 0 });
    const newer = task({ id: 'newer', createdAt: '2026-12-22T09:00:00.000Z', orderIndex: -1 });

    expect(splitTasksIntoSections([older, newer]).active.map((item) => item.id)).toEqual(['newer', 'older']);
    expect(nextTopOrderIndex([older], newer)).toBe(-1);
  });

  it('settles ticked work below active items and restores it to the active top when unchecked', () => {
    const existing = task({ id: 'existing', createdAt: '2026-12-22T08:00:00.000Z' });
    const completed = task({
      id: 'completed',
      status: 'completed',
      completedAt: '2026-12-22T10:00:00.000Z',
      createdAt: '2026-12-22T09:00:00.000Z',
    });
    const settled = splitTasksIntoSections([existing, completed]);
    expect(settled.active.map((item) => item.id)).toEqual(['existing']);
    expect(settled.completed.map((item) => item.id)).toEqual(['completed']);

    const restored = { ...completed, status: 'not-started' as const, completedAt: undefined, createdAt: '2026-12-22T11:00:00.000Z' };
    expect(splitTasksIntoSections([existing, restored]).active.map((item) => item.id)).toEqual(['completed', 'existing']);
  });

  it('reorders active tasks deterministically without touching completed work', () => {
    const first = task({ id: 'first', order: 0, orderIndex: 0 });
    const second = task({ id: 'second', order: 1, orderIndex: 1 });
    const done = task({ id: 'done', status: 'completed', completedAt: '2026-12-22T12:00:00Z' });
    const reordered = reorderActiveTasks([first, second, done], 'second', 'first');
    expect(reordered.map((item) => `${item.id}:${item.order}`)).toEqual(['second:0', 'first:1']);
    expect(splitTasksIntoSections([...reordered, done]).completed.map((item) => item.id)).toEqual(['done']);
  });

  it('resets completed daily routines on the next local calendar day', () => {
    const routine = task({
      id: 'daily',
      isRoutine: true,
      recurring: 'daily',
      status: 'completed',
      completedAt: '2026-12-22T20:00:00.000Z',
      lastCompletedDate: '2026-12-22',
    });

    const result = autoResetRoutineListsForDate([routine], [], '2026-12-23');
    expect(result.resetCount).toBe(1);
    expect(result.tasks[0]).toMatchObject({ status: 'not-started', completedAt: undefined, lastCompletedDate: undefined });
    expect(splitTasksIntoSections(result.tasks).active.map((item) => item.id)).toEqual(['daily']);
  });
});
