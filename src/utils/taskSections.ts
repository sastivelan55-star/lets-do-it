import type { Task } from '../types';

/**
 * Keeps the task board deterministic across every surface.  Active work is
 * always newest-first; settled work is kept separately and newest-completed
 * first.  `orderIndex` remains available for drag/drop metadata, but never
 * lets an older task hide a newly-created mission at the bottom of the board.
 */
export function splitTasksIntoSections(tasks: readonly Task[]): {
  active: Task[];
  completed: Task[];
} {
  const visible = tasks.filter((task) => !task.isDeleted);
  const newestFirst = (left: Task, right: Task, field: 'createdAt' | 'completedAt') =>
    (right[field] || '').localeCompare(left[field] || '');

  return {
    active: visible
      .filter((task) => task.status !== 'completed')
      .sort((left, right) => newestFirst(left, right, 'createdAt')),
    completed: visible
      .filter((task) => task.status === 'completed')
      .sort((left, right) => newestFirst(left, right, 'completedAt')),
  };
}

/** Assign an order value that places a newly active task before its siblings. */
export function nextTopOrderIndex(tasks: readonly Task[], task?: Pick<Task, 'parentId'>): number {
  const siblingOrders = tasks
    .filter((item) => !item.isDeleted && item.status !== 'completed' && item.parentId === task?.parentId)
    .map((item) => item.orderIndex)
    .filter((value): value is number => typeof value === 'number');
  return siblingOrders.length ? Math.min(...siblingOrders) - 1 : 0;
}
