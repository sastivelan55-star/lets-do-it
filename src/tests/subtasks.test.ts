import { describe, expect, it } from 'vitest';
import type { Task } from '../types';
import {
  MAX_SUBTASK_TITLE_LENGTH,
  addSubtask,
  appendSubtasksBatch,
  deleteSubtask,
  getEffectiveSubtasksForDate,
  getSubtaskProgress,
  normalizeSubtasks,
  normalizeTaskSubtasks,
  parseAiSubtaskSuggestions,
  resetRoutineSubtasksForDate,
  sanitizeSubtaskTitle,
  toggleSubtask,
  updateSubtaskTitle,
} from '../utils/subtaskUtils';
import { dbRowToTask, taskToDbRow, type DbTaskRow } from '../services/taskService';
import { buildDuplicateTaskPayload } from '../components/tasks/mobileTaskUtils';
import { parseAndValidateBackupJson } from '../context/AppContext';

function makeTask(overrides: Partial<Task> = {}): Task {
  return {
    id: 'task-1',
    title: 'Ship release notes',
    lifeArea: 'technical',
    dueDate: '2026-12-19',
    priority: 'high',
    status: 'not-started',
    createdAt: '2026-12-19T08:00:00.000Z',
    updatedAt: '2026-12-19T08:00:00.000Z',
    ...overrides,
  };
}

describe('Subtasks feature — CRUD & input sanitization', () => {
  it('sanitizes whitespace and control characters while preserving plain-text XSS payloads safely', () => {
    expect(sanitizeSubtaskTitle('   ')).toEqual({
      valid: false,
      title: '',
      error: 'Subtask title cannot be empty.',
    });

    const withControls = sanitizeSubtaskTitle('  Write\t\n<script>alert(1)</script>\u0007 docs  ');
    expect(withControls.valid).toBe(true);
    expect(withControls.title).toBe('Write <script>alert(1)</script> docs');

    const tooLong = sanitizeSubtaskTitle('a'.repeat(MAX_SUBTASK_TITLE_LENGTH + 1));
    expect(tooLong.valid).toBe(false);
    expect(tooLong.error).toContain(String(MAX_SUBTASK_TITLE_LENGTH));
  });

  it('adds, toggles, edits, and deletes subtasks without modifying parent completion state', () => {
    const base = makeTask();
    const added1 = addSubtask(base, '  Draft outline  ', '2026-12-19T08:05:00.000Z', '2026-12-19');
    expect(added1.error).toBeUndefined();
    expect(added1.added?.title).toBe('Draft outline');
    expect(added1.task.subtasks).toHaveLength(1);
    expect(added1.task.inlineSubtasks).toHaveLength(1);

    const added2 = addSubtask(added1.task, 'Review links', '2026-12-19T08:06:00.000Z', '2026-12-19');
    expect(added2.task.subtasks).toHaveLength(2);
    const firstId = added1.added!.id;

    // Toggle subtask — parent remains active and not recycled
    const toggled = toggleSubtask(added2.task, firstId, '2026-12-19T08:07:00.000Z', '2026-12-19');
    expect(toggled.status).toBe('not-started');
    expect(toggled.isDeleted).toBeFalsy();
    expect(toggled.subtasks?.[0].completed).toBe(true);
    expect(toggled.subtasks?.[1].completed).toBe(false);
    expect(getSubtaskProgress(toggled, '2026-12-19')).toEqual({
      total: 2,
      completed: 1,
      percent: 50,
    });

    // Edit title with validation
    const badEdit = updateSubtaskTitle(toggled, firstId, '   ');
    expect(badEdit.error).toBeTruthy();
    expect(badEdit.task.subtasks?.[0].title).toBe('Draft outline');

    const edited = updateSubtaskTitle(toggled, firstId, 'Finalize outline', '2026-12-19T08:08:00.000Z', '2026-12-19');
    expect(edited.error).toBeUndefined();
    expect(edited.task.subtasks?.[0].title).toBe('Finalize outline');
    expect(edited.task.inlineSubtasks?.[0].title).toBe('Finalize outline');

    // Delete subtask
    const deleted = deleteSubtask(edited.task, firstId, '2026-12-19T08:09:00.000Z', '2026-12-19');
    expect(deleted.subtasks).toHaveLength(1);
    expect(deleted.inlineSubtasks).toHaveLength(1);
    expect(deleted.subtasks?.[0].title).toBe('Review links');
  });

  it('supports adding 30+ subtasks cleanly without count caps and deduplicates AI Split suggestions', () => {
    let task = makeTask();
    for (let i = 1; i <= 35; i++) {
      const res = addSubtask(task, `Step ${i}`);
      expect(res.error).toBeUndefined();
      task = res.task;
    }
    expect(task.subtasks).toHaveLength(35);

    const extraBatch = Array.from({ length: 10 }, (_, idx) => `Batch ${idx + 1}`);
    const unlimitedBatch = appendSubtasksBatch(task, extraBatch);
    expect(unlimitedBatch.error).toBeUndefined();
    expect(unlimitedBatch.addedCount).toBe(10);
    expect(unlimitedBatch.task.subtasks).toHaveLength(45);

    const parsedJson = parseAiSubtaskSuggestions(
      '```json\n["Write tests", "write tests", "Deploy build", "Verify logs"]\n```',
      ['Deploy build']
    );
    expect(parsedJson).toEqual(['Write tests', 'Verify logs']);

    const parsedLines = parseAiSubtaskSuggestions('1. Check metrics\n- Update changelog\n* Notify team');
    expect(parsedLines).toEqual(['Check metrics', 'Update changelog', 'Notify team']);

    const batchTask = makeTask();
    const batchRes = appendSubtasksBatch(batchTask, parsedLines);
    expect(batchRes.addedCount).toBe(3);
    expect(batchRes.task.subtasks?.map((s) => s.title)).toEqual(parsedLines);
  });
});

describe('Subtasks feature — backward compatibility & sync serialization', () => {
  it('handles legacy tasks missing subtasks and migrates legacy inlineSubtasks seamlessly', () => {
    const legacyEmpty = makeTask({ subtasks: undefined, inlineSubtasks: undefined });
    expect(normalizeSubtasks(legacyEmpty)).toEqual([]);
    expect(normalizeTaskSubtasks(legacyEmpty).subtasks).toEqual([]);
    expect(getSubtaskProgress(legacyEmpty)).toEqual({ total: 0, completed: 0, percent: 0 });

    const legacyInline = makeTask({
      subtasks: undefined,
      inlineSubtasks: [{ id: 'old-1', title: 'Legacy step', completed: true }],
    });
    const migrated = normalizeTaskSubtasks(legacyInline);
    expect(migrated.subtasks).toHaveLength(1);
    expect(migrated.subtasks?.[0]).toMatchObject({
      id: 'old-1',
      title: 'Legacy step',
      completed: true,
    });
    expect(migrated.subtasks?.[0].createdAt).toBeTruthy();
  });

  it('round-trips subtasks and subtasksDate cleanly through taskToDbRow and dbRowToTask', () => {
    const task = makeTask({
      isRoutine: true,
      recurring: 'daily',
      subtasksDate: '2026-12-19',
      notes: 'Morning prep',
      subtasks: [
        { id: 's1', title: 'Hydrate', completed: true, createdAt: '2026-12-19T06:00:00.000Z' },
      ],
    });
    const dbRow = taskToDbRow(task, 'user-abc');
    expect(dbRow.subtasks).toHaveLength(1);
    expect(dbRow.inline_subtasks).toEqual([{ id: 's1', title: 'Hydrate', completed: true }]);
    expect(dbRow.notes).toContain('[subtasks_date:2026-12-19]');

    const restored = dbRowToTask({
      ...(dbRow as DbTaskRow),
      id: task.id,
      user_id: 'user-abc',
      title: task.title,
      area: task.lifeArea,
      priority: task.priority,
      status: task.status,
      created_at: task.createdAt,
      updated_at: task.updatedAt,
      notes: dbRow.notes ?? null,
    });
    expect(restored.subtasksDate).toBe('2026-12-19');
    expect(restored.notes).toBe('Morning prep');
    expect(restored.subtasks).toEqual(task.subtasks);

    // Pre-migration cloud row with missing `subtasks` column falls back to `inline_subtasks`
    const legacyRow = dbRowToTask({
      id: 'legacy-row',
      user_id: 'user-abc',
      title: 'Old cloud task',
      description: null,
      area: 'career',
      project_id: null,
      due_date: '2026-12-19',
      planned_start: null,
      estimated_minutes: null,
      actual_minutes: null,
      priority: 'medium',
      status: 'not-started',
      recurring_rule: null,
      notes: null,
      completed_at: null,
      created_at: '2026-12-01T00:00:00.000Z',
      updated_at: '2026-12-01T00:00:00.000Z',
      inline_subtasks: [{ id: 'il-1', title: 'From legacy column', completed: false }],
    });
    expect(legacyRow.subtasks).toHaveLength(1);
    expect(legacyRow.subtasks?.[0].title).toBe('From legacy column');
  });

  it('preserves subtasks and normalizes missing subtasks in JSON backup import validation', () => {
    const rawBackup = JSON.stringify({
      version: 2,
      tasks: [
        makeTask({ id: 'legacy-no-sub' }),
        makeTask({
          id: 'with-sub',
          subtasks: [{ id: 'b1', title: 'Backup item', completed: true, createdAt: '2026-12-19T08:00:00.000Z' }],
        }),
      ],
      projects: [],
    });
    const result = parseAndValidateBackupJson(rawBackup);
    const t1 = result.data.tasks.find((t) => t.id === 'legacy-no-sub');
    const t2 = result.data.tasks.find((t) => t.id === 'with-sub');
    expect(t1?.subtasks).toEqual([]);
    expect(t2?.subtasks).toEqual([
      { id: 'b1', title: 'Backup item', completed: true, createdAt: '2026-12-19T08:00:00.000Z' },
    ]);
  });

  it('duplicates subtasks unchecked when duplicating a task', () => {
    const original = makeTask({
      subtasks: [
        { id: 's1', title: 'Check step', completed: true, createdAt: '2026-12-19T08:00:00.000Z' },
      ],
    });
    const copy = buildDuplicateTaskPayload(original);
    expect(copy.subtasks).toHaveLength(1);
    expect(copy.subtasks?.[0].title).toBe('Check step');
    expect(copy.subtasks?.[0].completed).toBe(false);
    expect(copy.subtasks?.[0].id).not.toBe('s1');
  });
});

describe('Subtasks feature — Recycle Bin Undo & Daily Routine reset', () => {
  it('preserves exact subtask states across Main Task complete -> Recycle Bin -> Undo restore', () => {
    const original = makeTask({
      subtasks: [
        { id: 's1', title: 'Step A', completed: true, createdAt: '2026-12-19T08:00:00.000Z' },
        { id: 's2', title: 'Step B', completed: false, createdAt: '2026-12-19T08:01:00.000Z' },
      ],
    });

    // Complete & move to Recycle Bin (mirrors AppContext completeTask + removeTask)
    const recycled: Task = {
      ...original,
      status: 'completed',
      completedAt: '2026-12-19T09:00:00.000Z',
      isDeleted: true,
      deletedAt: '2026-12-19T09:00:00.000Z',
    };
    expect(recycled.subtasks).toEqual(original.subtasks);

    // Undo / restore (mirrors AppContext restoreTask with revertCompletion: true)
    const restored: Task = {
      ...recycled,
      isDeleted: false,
      deletedAt: undefined,
      status: 'not-started',
      completedAt: undefined,
    };
    expect(restored.subtasks).toEqual(original.subtasks);
    expect(getSubtaskProgress(restored, '2026-12-20')).toEqual({
      total: 2,
      completed: 1,
      percent: 50,
    });
  });

  it('automatically resets Daily Routine subtasks to unchecked on the next local calendar day', () => {
    let routine = makeTask({
      id: 'routine-1',
      title: 'Morning workout',
      isRoutine: true,
      recurring: 'daily',
      subtasks: [
        { id: 'r1', title: 'Warm up', completed: false, createdAt: '2026-12-19T06:00:00.000Z' },
        { id: 'r2', title: 'Pushups', completed: false, createdAt: '2026-12-19T06:01:00.000Z' },
      ],
    });

    // Complete both on day 1
    routine = toggleSubtask(routine, 'r1', '2026-12-19T06:10:00.000Z', '2026-12-19');
    routine = toggleSubtask(routine, 'r2', '2026-12-19T06:20:00.000Z', '2026-12-19');
    expect(routine.subtasksDate).toBe('2026-12-19');
    expect(getSubtaskProgress(routine, '2026-12-19')).toEqual({
      total: 2,
      completed: 2,
      percent: 100,
    });

    // On day 2, all routine subtasks appear unchecked with titles preserved
    const nextDayView = getEffectiveSubtasksForDate(routine, '2026-12-20');
    expect(nextDayView.map((s) => ({ title: s.title, completed: s.completed }))).toEqual([
      { title: 'Warm up', completed: false },
      { title: 'Pushups', completed: false },
    ]);
    expect(getSubtaskProgress(routine, '2026-12-20')).toEqual({
      total: 2,
      completed: 0,
      percent: 0,
    });

    // Ticking r1 on day 2 starts from day 2's reset state (so r2 stays unchecked!)
    const day2Updated = toggleSubtask(routine, 'r1', '2026-12-20T06:10:00.000Z', '2026-12-20');
    expect(day2Updated.subtasksDate).toBe('2026-12-20');
    expect(day2Updated.subtasks?.map((s) => s.completed)).toEqual([true, false]);

    // Explicit reset helper clears completion states while keeping titles
    const hardReset = resetRoutineSubtasksForDate(day2Updated, '2026-12-21', '2026-12-21T06:00:00.000Z');
    expect(hardReset.subtasksDate).toBe('2026-12-21');
    expect(hardReset.subtasks?.map((s) => ({ title: s.title, completed: s.completed }))).toEqual([
      { title: 'Warm up', completed: false },
      { title: 'Pushups', completed: false },
    ]);
  });
});
