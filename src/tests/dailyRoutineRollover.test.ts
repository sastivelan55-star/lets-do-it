import { describe, expect, it } from 'vitest';
import type { Task, TaskList } from '../types';
import {
  autoResetRoutineListsForDate,
  createDefaultTaskLists,
  deduplicateRoutineTasks,
  reconcileDailyRoutinesForDate,
} from '../utils/taskListUtils';
import { getMissingRecurringOccurrences } from '../utils/recurringEngine';
import { dbRowToTask, taskToDbRow, type DbTaskRow } from '../services/taskService';

function makeTask(overrides: Partial<Task> = {}): Task {
  return {
    id: overrides.id || 'task-1',
    userId: overrides.userId || 'user-1',
    title: overrides.title ?? 'Sample Task',
    lifeArea: overrides.lifeArea || 'technical',
    priority: overrides.priority || 'medium',
    status: overrides.status || 'not-started',
    dueDate: overrides.dueDate ?? '2026-12-29',
    targetDate: overrides.targetDate ?? overrides.dueDate ?? '2026-12-29',
    scheduledDate: overrides.scheduledDate ?? overrides.dueDate ?? '2026-12-29',
    createdAt: overrides.createdAt || '2026-12-28T08:00:00.000Z',
    updatedAt: overrides.updatedAt || '2026-12-29T08:00:00.000Z',
    ...overrides,
  };
}

describe('Daily Routine In-Place Rollover & Deduplication', () => {
  const lists: TaskList[] = createDefaultTaskLists('2026-12-28T00:00:00.000Z');

  it('resets a completed or uncompleted Daily Routine strictly in-place across Day 1 -> Day 2 -> Day 3 without cloning', () => {
    // Day 1: User completes routine + all nested subtasks on 2027-01-01
    const day1Routine = makeTask({
      id: 'routine-songs-1',
      title: 'songs download',
      isRoutine: true,
      recurring: 'daily',
      dueDate: '2027-01-01',
      targetDate: '2027-01-01',
      scheduledDate: '2027-01-01',
      lastResetDate: '2027-01-01',
      status: 'completed',
      completedAt: '2027-01-01T18:30:00.000Z',
      lastCompletedDate: '2027-01-01',
      subtasksDate: '2027-01-01',
      subtasks: [
        { id: 's1', title: 'Check playlist', completed: true, createdAt: '2027-01-01T08:00:00Z' },
        { id: 's2', title: 'Sync offline files', completed: true, createdAt: '2027-01-01T08:05:00Z' },
      ],
    });

    // Day 2 (2027-01-02): Verify recurring generator creates ZERO clones & rollover updates exact same ID in-place
    expect(getMissingRecurringOccurrences([day1Routine], '2027-01-02')).toEqual([]);

    const day2Res = reconcileDailyRoutinesForDate([day1Routine], lists, '2027-01-02', '2027-01-02T00:01:00.000Z');
    expect(day2Res.tasks).toHaveLength(1);
    expect(day2Res.removedIds).toEqual([]);
    expect(day2Res.resetCount).toBe(1);

    const onDay2 = day2Res.tasks[0];
    expect(onDay2.id).toBe('routine-songs-1');
    expect(onDay2.status).toBe('not-started');
    expect(onDay2.completedAt).toBeUndefined();
    expect(onDay2.lastCompletedDate).toBeUndefined();
    expect(onDay2.dueDate).toBe('2027-01-02');
    expect(onDay2.targetDate).toBe('2027-01-02');
    expect(onDay2.scheduledDate).toBe('2027-01-02');
    expect(onDay2.lastResetDate).toBe('2027-01-02');
    expect(onDay2.subtasks?.every((s) => !s.completed)).toBe(true);

    // Same-day rerun is strictly idempotent
    const day2SecondRun = reconcileDailyRoutinesForDate(day2Res.tasks, lists, '2027-01-02');
    expect(day2SecondRun.resetCount).toBe(0);
    expect(day2SecondRun.tasks).toHaveLength(1);

    // Day 3 (2027-01-03): Even if left UNCOMPLETED on Day 2, rolls forward in-place to Day 3 with zero copies left on Day 2
    expect(getMissingRecurringOccurrences(day2Res.tasks, '2027-01-03')).toEqual([]);

    const day3Res = reconcileDailyRoutinesForDate(day2Res.tasks, lists, '2027-01-03', '2027-01-03T00:01:00.000Z');
    expect(day3Res.tasks).toHaveLength(1);
    expect(day3Res.resetCount).toBe(1);

    const onDay3 = day3Res.tasks[0];
    expect(onDay3.id).toBe('routine-songs-1');
    expect(onDay3.status).toBe('not-started');
    expect(onDay3.dueDate).toBe('2027-01-03');
    expect(onDay3.targetDate).toBe('2027-01-03');
    expect(onDay3.scheduledDate).toBe('2027-01-03');
    expect(onDay3.lastResetDate).toBe('2027-01-03');
  });

  it('does not reset a routine completed earlier today when rollover runs again on the same day', () => {
    const completedToday = makeTask({
      id: 'routine-today',
      title: 'INSTAGRAM SAVED',
      isRoutine: true,
      recurring: 'daily',
      dueDate: '2027-01-01',
      lastResetDate: '2027-01-01',
      status: 'completed',
      completedAt: '2027-01-01T10:00:00.000Z',
      lastCompletedDate: '2027-01-01',
      subtasksDate: '2027-01-01',
      subtasks: [{ id: 's1', title: 'Review reels', completed: true }],
    });

    const res = autoResetRoutineListsForDate([completedToday], lists, '2027-01-01');
    expect(res.resetCount).toBe(0);
    expect(res.tasks[0].status).toBe('completed');
    expect(res.tasks[0].subtasks?.[0].completed).toBe(true);
  });

  it('collapses legacy duplicate routines into 1 canonical record per title while keeping regular tasks untouched', () => {
    const todayStr = '2027-01-01';
    const tasks: Task[] = [
      // Duplicate routine copies of "songs download" across 4 days
      makeTask({
        id: 'songs-dec29',
        title: 'songs download',
        recurring: 'daily',
        dueDate: '2026-12-29',
        updatedAt: '2026-12-29T09:00:00Z',
      }),
      makeTask({
        id: 'songs-dec30',
        title: 'Songs Download',
        recurring: 'daily',
        parentRecurringId: 'songs-dec29',
        dueDate: '2026-12-30',
        updatedAt: '2026-12-30T09:00:00Z',
      }),
      makeTask({
        id: 'songs-today',
        title: '  songs download ',
        recurring: 'daily',
        parentRecurringId: 'songs-dec29',
        dueDate: todayStr,
        order: 3,
        subtasks: [{ id: 'sub-keep', title: 'Download MP3s', completed: false }],
        updatedAt: '2027-01-01T07:00:00Z',
      }),
      // Duplicate copies of "INSTAGRAM SAVED" (one in list-daily-routine, one with isRoutine)
      makeTask({
        id: 'ig-old',
        title: 'INSTAGRAM SAVED',
        isRoutine: true,
        recurring: 'daily',
        dueDate: '2026-12-30',
        updatedAt: '2026-12-30T11:00:00Z',
      }),
      makeTask({
        id: 'ig-newest',
        title: 'INSTAGRAM SAVED',
        isRoutine: true,
        recurring: 'daily',
        dueDate: '2026-12-31',
        order: 5,
        updatedAt: '2026-12-31T21:00:00Z',
      }),
      // Regular non-routine tasks sharing identical titles (MUST NEVER be deleted!)
      makeTask({
        id: 'regular-1',
        title: 'Call bank',
        isRoutine: false,
        recurring: 'none',
        dueDate: '2026-12-30',
      }),
      makeTask({
        id: 'regular-2',
        title: 'Call bank',
        isRoutine: false,
        recurring: 'none',
        dueDate: '2027-01-01',
      }),
    ];

    const dedup = deduplicateRoutineTasks(tasks, lists, todayStr);
    expect(dedup.removedIds.sort()).toEqual(['ig-old', 'songs-dec29', 'songs-dec30']);

    const remainingRoutines = dedup.tasks.filter((t) => t.isRoutine || t.recurring === 'daily');
    expect(remainingRoutines).toHaveLength(2);

    const canonicalSongs = remainingRoutines.find((t) => t.id === 'songs-today');
    expect(canonicalSongs).toBeDefined();
    expect(canonicalSongs?.order).toBe(3);
    expect(canonicalSongs?.subtasks).toHaveLength(1);
    expect(canonicalSongs?.parentRecurringId).toBeUndefined();
    expect(canonicalSongs?.isRoutine).toBe(true);

    const canonicalIg = remainingRoutines.find((t) => t.id === 'ig-newest');
    expect(canonicalIg).toBeDefined();
    expect(canonicalIg?.order).toBe(5);

    // Regular tasks are untouched
    const regularTasks = dedup.tasks.filter((t) => t.title === 'Call bank');
    expect(regularTasks).toHaveLength(2);

    // Now full reconcile rolls ig-newest forward in-place from Dec 31 to Jan 1
    const full = reconcileDailyRoutinesForDate(tasks, lists, todayStr);
    expect(full.removedIds).toEqual([]);
    expect(full.tasks).toHaveLength(tasks.length);
    const reconciledIg = full.tasks.find((t) => t.id === 'ig-newest');
    expect(reconciledIg?.dueDate).toBe(todayStr);
    expect(reconciledIg?.lastResetDate).toBe(todayStr);
  });

  it('persists lastResetDate losslessly through Supabase task serialization', () => {
    const routine = makeTask({
      id: 'sync-1',
      title: 'Evening Stretch',
      isRoutine: true,
      recurring: 'daily',
      dueDate: '2027-01-01',
      lastResetDate: '2027-01-01',
      notes: 'Keep back straight',
    });

    const dbRow = taskToDbRow(routine, 'user-1') as DbTaskRow;
    expect(dbRow.notes).toContain('[last_reset:2027-01-01]');

    const restored = dbRowToTask({
      ...dbRow,
      id: 'sync-1',
      user_id: 'user-1',
      title: 'Evening Stretch',
      area: 'health',
      priority: 'medium',
      status: 'not-started',
      created_at: '2026-12-30T00:00:00Z',
      updated_at: '2027-01-01T00:00:00Z',
    } as DbTaskRow);

    expect(restored.lastResetDate).toBe('2027-01-01');
    expect(restored.notes).toBe('Keep back straight');
  });
});
