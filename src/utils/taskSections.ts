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
  const activeOrder = (left: Task, right: Task) => {
    const leftOrder = left.order ?? left.orderIndex;
    const rightOrder = right.order ?? right.orderIndex;
    if (leftOrder !== undefined && rightOrder !== undefined && leftOrder !== rightOrder) return leftOrder - rightOrder;
    if (leftOrder !== undefined) return -1;
    if (rightOrder !== undefined) return 1;
    return newestFirst(left, right, 'createdAt');
  };

  return {
    active: visible
      .filter((task) => task.status !== 'completed')
      .sort(activeOrder),
    completed: visible
      .filter((task) => task.status === 'completed')
      .sort((left, right) => newestFirst(left, right, 'completedAt')),
  };
}

/** Assign an order value that places a newly active task before its siblings. */
export function nextTopOrderIndex(tasks: readonly Task[], task?: Pick<Task, 'parentId'>): number {
  const siblingOrders = tasks
    .filter((item) => !item.isDeleted && item.status !== 'completed' && item.parentId === task?.parentId)
    .map((item) => item.order ?? item.orderIndex)
    .filter((value): value is number => typeof value === 'number');
  return siblingOrders.length ? Math.min(...siblingOrders) - 1 : 0;
}

/** Returns a deterministic, contiguous order update for a drag/drop move. */
export function reorderActiveTasks(tasks: readonly Task[], sourceId: string, targetId: string): Task[] {
  const { active } = splitTasksIntoSections(tasks);
  const from = active.findIndex((task) => task.id === sourceId);
  const to = active.findIndex((task) => task.id === targetId);
  if (from < 0 || to < 0 || from === to) return active;
  const next = [...active];
  const [moved] = next.splice(from, 1);
  next.splice(to, 0, moved);
  return next.map((task, index) => ({ ...task, order: index, orderIndex: index }));
}
