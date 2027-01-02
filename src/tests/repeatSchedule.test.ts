import { describe, expect, it } from 'vitest';
import { repeatsOn, type RepeatSchedule } from '../utils/repeatSchedule';
import { getTasksForDate } from '../services/occurrenceEngine';
import { autoResetRoutineListsForDate } from '../utils/taskListUtils';
import { dbRowToTask, taskToDbRow, type DbTaskRow } from '../services/taskService';
import type { Task } from '../types';

const rule: RepeatSchedule = { start: '2027-01-01', interval: 2, unit: 'week', count: 2 };
const task = {
  id: 'r', title: 'Wake up', recurring: 'weekly', isRoutine: true, notes: 'Personal note',
  repeatSchedule: rule, recurrenceStartDate: rule.start, dueDate: rule.start, startTime: '04:01',
} as Task;

describe('Home repeat settings', () => {
  it('counts scheduled dates including the first occurrence, independent of ticks', () => {
    for (const [date, expected] of [['2026-12-18', 0], ['2027-01-01', 1], ['2027-01-08', 0],
      ['2027-01-15', 1], ['2027-01-29', 0]] as const) {
      expect(getTasksForDate([task], [], date)).toHaveLength(expected);
    }
  });
  it('includes the end date and skips intervening days', () => {
    const daily = { ...rule, unit: 'day', count: undefined, until: '2027-01-03' } as const;
    expect(repeatsOn(daily, '2027-01-02')).toBe(false);
    expect(repeatsOn(daily, '2027-01-03')).toBe(true);
    expect(repeatsOn(daily, '2027-01-05')).toBe(false);
  });
  it('uses local month ends and returns to the original day', () => {
    const monthly = { unit: 'month', interval: 1, start: '2027-01-31' } as const;
    expect(repeatsOn(monthly, '2027-02-28')).toBe(true);
    expect(repeatsOn(monthly, '2027-03-28')).toBe(false);
    expect(repeatsOn(monthly, '2027-03-31')).toBe(true);
  });
  it('keeps a completed routine in the bin until its next scheduled date', () => {
    const completedAt = '2027-01-01T08:00:00Z';
    const done: Task = { ...task, isDeleted: true, deletedAt: completedAt, completedAt, status: 'completed' };
    expect(autoResetRoutineListsForDate([done], [], '2027-01-02').tasks[0].isDeleted).toBe(true);
    expect(autoResetRoutineListsForDate([done], [], '2027-01-15').tasks[0].isDeleted).toBe(false);
  });
  it('round trips cloud metadata without exposing it in notes', () => {
    const saved = dbRowToTask(taskToDbRow(task, 'user') as DbTaskRow);
    expect(saved.repeatSchedule).toEqual(rule);
    expect(saved.notes).toBe(task.notes);
    expect(saved.startTime).toBe(task.startTime);
  });
});
