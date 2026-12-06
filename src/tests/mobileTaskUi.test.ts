import { describe, it, expect } from 'vitest';
import { getCompactCategoryIcon } from '../components/tasks/taskCategoryIcon';
import {
  addDaysToIso,
  buildDuplicateTaskPayload,
  getSupportedTaskMenuActions,
} from '../components/tasks/mobileTaskUtils';
import type { Task } from '../types';

function makeTask(overrides: Partial<Task> = {}): Task {
  return {
    id: 'task-1',
    title: 'git hub project',
    description: 'Initial repository review',
    notes: 'Check PR queue',
    lifeArea: 'technical',
    projectId: 'proj-1',
    dueDate: '2026-12-06',
    priority: 'high',
    status: 'completed',
    reminderDate: '2026-12-06',
    reminderTime: '10:30',
    reminderEnabled: true,
    inlineSubtasks: [
      { id: 's1', title: 'Clone repo', completed: true },
      { id: 's2', title: 'Run tests', completed: true },
    ],
    createdAt: '2026-12-06T08:00:00Z',
    updatedAt: '2026-12-06T08:00:00Z',
    ...overrides,
  };
}

describe('Mobile Task Card & Three-Dot Action Menu Logic', () => {
  it('maps task categories and keyword cues to compact icons consistently', () => {
    expect(getCompactCategoryIcon('technical', makeTask({ title: 'git hub project' }))).toBeTruthy();
    expect(getCompactCategoryIcon('technical', makeTask({ title: 'download app' }))).toBeTruthy();
    expect(getCompactCategoryIcon('technical', makeTask({ title: 'reposs check' }))).toBeTruthy();
    expect(getCompactCategoryIcon('communication', makeTask({ title: 'meeting notes' }))).toBeTruthy();
    expect(getCompactCategoryIcon('career', makeTask({ title: 'Resume polish' }))).toBeTruthy();
    expect(getCompactCategoryIcon('creativity', makeTask({ title: 'Design logo' }))).toBeTruthy();
    expect(getCompactCategoryIcon('health', makeTask({ title: 'Morning run' }))).toBeTruthy();
    expect(getCompactCategoryIcon('custom', makeTask({ isRoutine: true, recurring: 'daily' }))).toBeTruthy();
  });

  it('computes due date presets accurately without invalid date errors', () => {
    expect(addDaysToIso('2026-12-06', 1)).toBe('2026-12-07');
    expect(addDaysToIso('2026-12-06', 7)).toBe('2026-12-13');
  });

  it('builds duplicate task payload preserving fields while resetting completion state and subtask ids', () => {
    const source = makeTask();
    const copy = buildDuplicateTaskPayload(source);

    expect(copy.title).toBe('git hub project (Copy)');
    expect(copy.status).toBe('not-started');
    expect(copy.lifeArea).toBe('technical');
    expect(copy.projectId).toBe('proj-1');
    expect(copy.priority).toBe('high');
    expect(copy.reminderEnabled).toBe(true);
    expect(copy.reminderTime).toBe('10:30');
    expect(copy.inlineSubtasks).toHaveLength(2);
    expect(copy.inlineSubtasks?.every((s) => !s.completed)).toBe(true);
    expect(copy.inlineSubtasks?.[0]?.id).not.toBe('s1');
  });

  it('exposes only supported actions and omits Move to Another Project when no projects exist', () => {
    expect(getSupportedTaskMenuActions(0)).toEqual([
      'Edit Task',
      'Change Category',
      'Change Priority',
      'Set Reminder',
      'Set Due Date',
      'Add Description',
      'Duplicate Task',
      'Delete Task',
    ]);

    expect(getSupportedTaskMenuActions(3)).toEqual([
      'Edit Task',
      'Change Category',
      'Change Priority',
      'Set Reminder',
      'Set Due Date',
      'Add Description',
      'Duplicate Task',
      'Move to Another Project',
      'Delete Task',
    ]);
  });
});
