import type { Task } from '../types';

type MissionRow = {
  taskId: string;
  isCompleted: boolean;
  originalTask: Pick<Task, 'isDeleted' | 'isRoutine' | 'recurring'>;
};

// The same visible rows drive both the Completed header and its clear action.
export function getCompletedSection(missions: readonly MissionRow[]) {
  const removable = new Set<string>();
  let count = 0;
  for (const { taskId, isCompleted, originalTask: task } of missions) {
    if (!isCompleted || task.isDeleted) continue;
    count++;
    if (!task.isRoutine && (!task.recurring || task.recurring === 'none')) {
      removable.add(taskId);
    }
  }
  return { count, removableIds: [...removable] };
}

export interface BulkCompletableOccurrence {
  taskId: string;
  title: string;
  isCompleted?: boolean;
  completed?: boolean;
  isDone?: boolean;
  isRoutine?: boolean;
  isDeleted?: boolean;
}

export function getEligibleBulkCompleteOccurrences<T extends BulkCompletableOccurrence>(
  occurrences: readonly T[]
): T[] {
  return occurrences.filter(
    (occ) => !occ.isCompleted && !occ.completed && !occ.isDone && !occ.isDeleted
  );
}

export interface BulkCompleteResult<T extends BulkCompletableOccurrence> {
  succeeded: T[];
  failed: T[];
}

export async function executeBulkComplete<T extends BulkCompletableOccurrence>(
  eligible: readonly T[],
  toggleCompletion: (taskId: string, currentlyDone: boolean) => Promise<void>,
  onNonRoutineComplete?: (taskId: string) => Promise<void>
): Promise<BulkCompleteResult<T>> {
  const succeeded: T[] = [];
  const failed: T[] = [];

  await Promise.all(
    eligible.map(async (occ) => {
      try {
        await toggleCompletion(occ.taskId, false);
        if (!occ.isRoutine && onNonRoutineComplete) {
          await onNonRoutineComplete(occ.taskId);
        }
        succeeded.push(occ);
      } catch {
        failed.push(occ);
      }
    })
  );

  return { succeeded, failed };
}

export async function undoBulkComplete<T extends BulkCompletableOccurrence>(
  completed: readonly T[],
  toggleCompletion: (taskId: string, currentlyDone: boolean) => Promise<void>
): Promise<BulkCompleteResult<T>> {
  const succeeded: T[] = [];
  const failed: T[] = [];

  await Promise.all(
    completed.map(async (occ) => {
      try {
        await toggleCompletion(occ.taskId, true);
        succeeded.push(occ);
      } catch {
        failed.push(occ);
      }
    })
  );

  return { succeeded, failed };
}
