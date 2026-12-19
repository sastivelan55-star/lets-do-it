import { describe, expect, it } from 'vitest';
import type { CustomTaskList, Task, TaskList } from '../types';
import {
  DEFAULT_DAILY_ROUTINE_LIST_ID,
  DEFAULT_MY_TASKS_LIST_ID,
  autoResetRoutineListsForDate,
  buildTaskListsSummaryCounts,
  createDefaultTaskLists,
  getEffectiveListTaskSubtasks,
  isTaskCompletedForDate,
  isTaskStarred,
  migrateTasksAndLists,
  resolveDefaultListIdForTask,
  sanitizeListTitle,
  sanitizeTaskTitle,
} from '../utils/taskListUtils';
import { addSubtask, deleteSubtask, toggleSubtask } from '../utils/subtaskUtils';
import { dbRowToTask, taskToDbRow, type DbTaskRow } from '../services/taskService';
import { buildFullBackupSnapshot, parseAndValidateBackupJson } from '../context/AppContext';
import { getDefaultSettings } from '../db/storage';

function makeTask(overrides: Partial<Task> = {}): Task {
  return {
    id: 'task-1',
    title: 'Prepare sprint demo',
    lifeArea: 'technical',
    dueDate: '2026-12-19',
    priority: 'medium',
    status: 'not-started',
    createdAt: '2026-12-19T08:00:00.000Z',
    updatedAt: '2026-12-19T08:00:00.000Z',
    ...overrides,
  };
}

describe('Multi-List Board — lists, visibility, sanitization & inline task counts', () => {
  it('sanitizes list and task titles as plain text with bounds checks', () => {
    expect(sanitizeListTitle('   ')).toEqual({
      valid: false,
      title: '',
      error: 'List name cannot be empty.',
    });

    const sanitizedList = sanitizeListTitle('  Deep\t\nWork <b>Focus</b>  ');
    expect(sanitizedList.valid).toBe(true);
    expect(sanitizedList.title).toBe('Deep Work <b>Focus</b>');

    const tooLongList = sanitizeListTitle('x'.repeat(81));
    expect(tooLongList.valid).toBe(false);

    const sanitizedTask = sanitizeTaskTitle('  Finish API <img src=x onerror=alert(1)>  ');
    expect(sanitizedTask.valid).toBe(true);
    expect(sanitizedTask.title).toBe('Finish API <img src=x onerror=alert(1)>');
  });

  it('tracks list visibility toggles and incomplete counts per list accurately', () => {
    const lists: TaskList[] = [
      ...createDefaultTaskLists('2026-12-19T00:00:00.000Z'),
      {
        id: 'uuid-side-project',
        title: 'Side Projects',
        isRoutineList: false,
        visible: true,
        order: 2,
        createdAt: '2026-12-19T01:00:00.000Z',
      },
    ];

    const tasks: Task[] = [
      makeTask({ id: 't1', listId: DEFAULT_MY_TASKS_LIST_ID, status: 'not-started' }),
      makeTask({ id: 't2', listId: DEFAULT_MY_TASKS_LIST_ID, status: 'completed' }),
      makeTask({
        id: 't3',
        listId: DEFAULT_DAILY_ROUTINE_LIST_ID,
        isRoutine: true,
        lastCompletedDate: '2026-12-19',
      }),
      makeTask({
        id: 't4',
        listId: 'uuid-side-project',
        status: 'not-started',
        starred: true,
        isStarred: true,
      }),
      makeTask({
        id: 't5-deleted',
        listId: 'uuid-side-project',
        isDeleted: true,
      }),
    ];

    const counts = buildTaskListsSummaryCounts(tasks, lists, '2026-12-19');
    expect(counts[DEFAULT_MY_TASKS_LIST_ID]).toEqual({ incomplete: 1, completed: 1 });
    expect(counts[DEFAULT_DAILY_ROUTINE_LIST_ID]).toEqual({ incomplete: 0, completed: 1 });
    expect(counts['uuid-side-project']).toEqual({ incomplete: 1, completed: 0 });

    const toggledVisibility = lists.map((l) =>
      l.id === 'uuid-side-project' ? { ...l, visible: !l.visible } : l
    );
    expect(toggledVisibility.filter((l) => l.visible).map((l) => l.id)).toEqual([
      DEFAULT_MY_TASKS_LIST_ID,
      DEFAULT_DAILY_ROUTINE_LIST_ID,
    ]);
    expect(isTaskStarred(tasks[3])).toBe(true);
  });
});

describe('Multi-List Board — nested subtasks without breaking parent tasks', () => {
  it('adds, toggles, and deletes nested subtasks while parent task stays active in its list', () => {
    const parent = makeTask({
      id: 'parent-1',
      listId: 'uuid-work',
      starred: true,
      isStarred: true,
    });

    const add1 = addSubtask(parent, 'Write schema', '2026-12-19T08:10:00.000Z', '2026-12-19');
    expect(add1.task.subtasks).toHaveLength(1);
    const add2 = addSubtask(add1.task, 'Run Vitest', '2026-12-19T08:11:00.000Z', '2026-12-19');
    expect(add2.task.subtasks).toHaveLength(2);

    const toggled = toggleSubtask(add2.task, add1.added!.id, '2026-12-19T08:12:00.000Z', '2026-12-19');
    expect(toggled.status).toBe('not-started');
    expect(toggled.isDeleted).toBeFalsy();
    expect(toggled.listId).toBe('uuid-work');
    expect(isTaskStarred(toggled)).toBe(true);
    expect(toggled.subtasks?.[0].completed).toBe(true);
    expect(toggled.subtasks?.[1].completed).toBe(false);

    const afterDelete = deleteSubtask(toggled, add1.added!.id, '2026-12-19T08:13:00.000Z', '2026-12-19');
    expect(afterDelete.status).toBe('not-started');
    expect(afterDelete.subtasks).toHaveLength(1);
    expect(afterDelete.subtasks?.[0].title).toBe('Run Vitest');
  });
});

describe('Multi-List Board — backward compatibility & zero data loss migration', () => {
  it('assigns legacy tasks without listId to My Tasks and routines to Daily Routine', () => {
    const legacyTasks: Task[] = [
      makeTask({ id: 'legacy-1', title: 'Legacy general task', listId: undefined, subtasks: undefined }),
      makeTask({
        id: 'legacy-routine',
        title: 'Legacy morning habit',
        isRoutine: true,
        recurring: 'daily',
        listId: undefined,
      }),
      makeTask({
        id: 'legacy-custom',
        title: 'Custom list task',
        listId: 'list-college',
        isStarred: true,
      }),
    ];

    const legacyCustomLists: CustomTaskList[] = [
      { id: 'list-college', name: 'College & Academics', color: '#38bdf8', orderIndex: 0 },
      { id: 'list-unused', name: 'Empty Legacy List', color: '#10b981', orderIndex: 1 },
    ];

    const migrated = migrateTasksAndLists(
      legacyTasks,
      undefined,
      legacyCustomLists,
      '2026-12-19T09:00:00.000Z'
    );

    expect(migrated.tasks.find((t) => t.id === 'legacy-1')?.listId).toBe(DEFAULT_MY_TASKS_LIST_ID);
    expect(migrated.tasks.find((t) => t.id === 'legacy-1')?.subtasks).toEqual([]);
    expect(migrated.tasks.find((t) => t.id === 'legacy-routine')?.listId).toBe(
      DEFAULT_DAILY_ROUTINE_LIST_ID
    );
    expect(migrated.tasks.find((t) => t.id === 'legacy-custom')?.listId).toBe('list-college');
    expect(migrated.tasks.find((t) => t.id === 'legacy-custom')?.starred).toBe(true);

    // Populated legacy list stays visible; empty legacy list is kept in sidebar (visible: false)
    expect(migrated.taskLists.find((l) => l.id === 'list-college')?.visible).toBe(true);
    expect(migrated.taskLists.find((l) => l.id === 'list-unused')?.visible).toBe(false);
    expect(migrated.taskLists.find((l) => l.id === DEFAULT_DAILY_ROUTINE_LIST_ID)?.isRoutineList).toBe(true);
  });

  it('round-trips listId, starred, and subtasks through cloud serialization and JSON backups', () => {
    const task = makeTask({
      id: 'sync-1',
      listId: 'uuid-custom-list',
      starred: true,
      subtasks: [{ id: 's1', title: 'Nested step', completed: true }],
    });

    const dbRow = taskToDbRow(task, 'user-123');
    expect(dbRow.is_starred).toBe(true);
    expect(dbRow.list_id).toBe('uuid-custom-list');
    expect(dbRow.subtasks).toHaveLength(1);

    const parsedRow = dbRowToTask({
      ...(dbRow as DbTaskRow),
      id: 'sync-1',
      user_id: 'user-123',
      title: task.title,
      area: task.lifeArea,
      priority: task.priority,
      status: task.status,
      created_at: task.createdAt,
      updated_at: task.updatedAt,
      notes: dbRow.notes ?? null,
    });
    expect(parsedRow.starred).toBe(true);
    expect(parsedRow.isStarred).toBe(true);
    expect(parsedRow.listId).toBe('uuid-custom-list');

    const lists: TaskList[] = [
      ...createDefaultTaskLists('2026-12-19T00:00:00.000Z'),
      {
        id: 'uuid-custom-list',
        title: 'Reading Queue',
        isRoutineList: false,
        visible: true,
        order: 2,
        createdAt: '2026-12-19T00:00:00.000Z',
      },
    ];

    const settings = { ...getDefaultSettings(), taskLists: lists };
    const snapshot = buildFullBackupSnapshot(
      {
        settings,
        tasks: [],
        schedules: [],
        notes: [],
        dailyRecords: [],
        roadmapMilestones: [],
        communicationEntries: [],
        careerItems: [],
        internshipApplications: [],
        projects: [],
        contentItems: [],
        healthEntries: [],
        weeklyReviews: [],
      },
      {
        settings,
        tasks: [task],
        taskLists: lists,
        schedules: [],
        notes: [],
        uploads: [],
        projects: [],
        milestones: [],
        dailyRecords: [],
        communicationSessions: [],
        groceries: { lists: [], items: [], activeListId: '' },
      }
    );

    const validated = parseAndValidateBackupJson(JSON.stringify(snapshot));
    expect(validated.data.taskLists?.some((l) => l.title === 'Reading Queue')).toBe(true);
    expect(validated.data.tasks[0].starred).toBe(true);
    expect(validated.data.tasks[0].listId).toBe('uuid-custom-list');
    expect(validated.data.tasks[0].subtasks).toHaveLength(1);
    expect(resolveDefaultListIdForTask(makeTask({ listId: undefined }), lists)).toBe(
      DEFAULT_MY_TASKS_LIST_ID
    );
  });
});

describe('Multi-List Board — next-day auto-reset for isRoutineList lists', () => {
  it('resets completed items and nested subtasks on the next local day for isRoutineList lists while preserving normal lists', () => {
    const lists: TaskList[] = [
      {
        id: DEFAULT_MY_TASKS_LIST_ID,
        title: 'My Tasks',
        isRoutineList: false,
        visible: true,
        order: 0,
        createdAt: '2026-12-19T00:00:00.000Z',
      },
      {
        id: DEFAULT_DAILY_ROUTINE_LIST_ID,
        title: 'Daily Routine',
        isRoutineList: true,
        visible: true,
        order: 1,
        createdAt: '2026-12-19T00:00:00.000Z',
      },
    ];

    // Regular task (not routine list) vs Task inside isRoutineList: true list (even without recurring flag)
    const normalDone = makeTask({
      id: 'normal-done',
      listId: DEFAULT_MY_TASKS_LIST_ID,
      status: 'completed',
      completedAt: '2026-12-19T18:00:00.000Z',
    });
    const routineListItemDone = makeTask({
      id: 'routine-list-item',
      listId: DEFAULT_DAILY_ROUTINE_LIST_ID,
      lastCompletedDate: '2026-12-19',
      subtasksDate: '2026-12-19',
      completedAt: '2026-12-19T07:30:00.000Z',
      subtasks: [
        { id: 'r1', title: 'Stretch', completed: true },
        { id: 'r2', title: 'Journal', completed: true },
      ],
    });

    // Day 1 ('2026-12-19'): both are completed
    expect(isTaskCompletedForDate(normalDone, lists, '2026-12-19')).toBe(true);
    expect(isTaskCompletedForDate(routineListItemDone, lists, '2026-12-19')).toBe(true);
    expect(
      getEffectiveListTaskSubtasks(routineListItemDone, lists, '2026-12-19').every((s) => s.completed)
    ).toBe(true);

    // Day 2 ('2026-12-20'): normal task remains completed, routine-list task + subtasks auto-reset!
    expect(isTaskCompletedForDate(normalDone, lists, '2026-12-20')).toBe(true);
    expect(isTaskCompletedForDate(routineListItemDone, lists, '2026-12-20')).toBe(false);
    expect(
      getEffectiveListTaskSubtasks(routineListItemDone, lists, '2026-12-20').every(
        (s) => !s.completed
      )
    ).toBe(true);

    // Explicit rollover sweep also resets stored flags cleanly
    const sweep = autoResetRoutineListsForDate(
      [normalDone, routineListItemDone],
      lists,
      '2026-12-20',
      '2026-12-20T00:05:00.000Z'
    );
    expect(sweep.resetCount).toBe(1);
    const sweptNormal = sweep.tasks.find((t) => t.id === 'normal-done')!;
    const sweptRoutine = sweep.tasks.find((t) => t.id === 'routine-list-item')!;
    expect(sweptNormal.status).toBe('completed');
    expect(isTaskCompletedForDate(sweptRoutine, lists, '2026-12-20')).toBe(false);
    expect(sweptRoutine.subtasks?.map((s) => s.completed)).toEqual([false, false]);
  });
});
