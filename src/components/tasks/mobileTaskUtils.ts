import { addDays, format, parseISO } from 'date-fns';
import type { Task } from '../../types';
import { today } from '../../utils/dates';

export function addDaysToIso(baseDate: string, days: number): string {
  const parsed = parseISO(baseDate);
  if (Number.isNaN(parsed.getTime())) return today();
  return format(addDays(parsed, days), 'yyyy-MM-dd');
}

export function buildDuplicateTaskPayload(
  task: Task
): Omit<Task, 'id' | 'createdAt' | 'updatedAt'> {
  const assigned = task.scheduledDate || task.targetDate || task.dueDate || today();
  return {
    title: `${task.title} (Copy)`,
    description: task.description,
    lifeArea: task.lifeArea,
    projectId: task.projectId,
    roadmapMonth: task.roadmapMonth,
    dueDate: assigned,
    targetDate: assigned,
    scheduledDate: assigned,
    plannedStartTime: task.plannedStartTime,
    startTime: task.startTime,
    endTime: task.endTime,
    duration: task.duration,
    priority: task.priority,
    recurring: task.recurring,
    isRoutine: task.isRoutine,
    isRoutineActive: task.isRoutineActive,
    status: 'not-started',
    estimatedMinutes: task.estimatedMinutes,
    notes: task.notes,
    isStarred: task.isStarred,
    listId: task.listId,
    reminderDate: task.reminderDate,
    reminderTime: task.reminderTime,
    reminderEnabled: task.reminderEnabled,
    inlineSubtasks: task.inlineSubtasks?.map((s, idx) => ({
      id: `sub-${Date.now()}-${idx}-${Math.random().toString(36).slice(2, 6)}`,
      title: s.title,
      completed: false,
    })),
    subtasks: (task.subtasks ?? task.inlineSubtasks)?.map((s, idx) => ({
      id: `sub-${Date.now()}-${idx}-${Math.random().toString(36).slice(2, 6)}`,
      title: s.title,
      completed: false,
      createdAt: new Date().toISOString(),
    })),
  };
}

export function getSupportedTaskMenuActions(projectsCount: number): string[] {
  const actions = [
    'Edit Task',
    'Change Category',
    'Change Priority',
    'Set Reminder',
    'Set Due Date',
    'Add Description',
    'Duplicate Task',
  ];
  if (projectsCount > 0) {
    actions.push('Move to Another Project');
  }
  actions.push('Delete Task');
  return actions;
}
