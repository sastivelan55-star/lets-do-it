// LifeMap — Safe Non-Destructive Local-to-Cloud Data Migration Service
// Preserves all existing user records on web and mobile devices, ensuring zero data loss.
import type { Task, Project, RoadmapMilestone, ScheduleEntry, Note, DailyRecord } from '../types';
import {
  getAllTasks,
  getAllProjects,
  getAllMilestones,
  getAllSchedules,
  getAllNotes,
  getAllDailyRecords,
} from '../db/storage';
import { createCloudTask, batchUpsertCloudTasks } from './taskService';
import { createCloudProject, batchUpsertCloudProjects } from './projectService';
import { saveCloudMilestone, batchSaveCloudMilestones } from './milestoneService';
import { createCloudSchedule, batchCreateCloudSchedules } from './scheduleService';
import { createCloudNote, batchCreateCloudNotes } from './noteService';
import { saveCloudDailyRecord, batchSaveCloudDailyRecords } from './dailyRecordService';
import { logSafeError } from '../utils/errorUtils';
import { executeServiceCall, type ServiceResult } from './serviceResult';

// Track migrations per user in sessionStorage so we don't spam requests repeatedly
const MIGRATED_USERS_KEY = 'lifeos_migrated_users';

function hasMigratedForSession(userId: string): boolean {
  try {
    const raw = sessionStorage.getItem(MIGRATED_USERS_KEY);
    if (!raw) return false;
    const set = JSON.parse(raw);
    return Array.isArray(set) && set.includes(userId);
  } catch {
    return false;
  }
}

function markMigratedForSession(userId: string): void {
  try {
    const raw = sessionStorage.getItem(MIGRATED_USERS_KEY);
    const set: string[] = raw ? JSON.parse(raw) : [];
    if (!set.includes(userId)) {
      set.push(userId);
      sessionStorage.setItem(MIGRATED_USERS_KEY, JSON.stringify(set));
    }
  } catch { }
}

export interface MigrationSummary {
  tasksMigrated: number;
  projectsMigrated: number;
  milestonesMigrated: number;
  schedulesMigrated: number;
  notesMigrated: number;
  dailyRecordsMigrated: number;
}

/**
 * Safely migrates any local IndexedDB records that exist only on this device
 * up to the centralized Supabase database without overwriting existing cloud records.
 */
export async function migrateLocalDataToCloud(
  userId: string,
  cloudData: {
    tasks: Task[];
    projects: Project[];
    milestones: RoadmapMilestone[];
    schedules: ScheduleEntry[];
    notes: Note[];
    dailyRecords: DailyRecord[];
  },
  options?: { force?: boolean }
): Promise<MigrationSummary> {
  const summary: MigrationSummary = {
    tasksMigrated: 0,
    projectsMigrated: 0,
    milestonesMigrated: 0,
    schedulesMigrated: 0,
    notesMigrated: 0,
    dailyRecordsMigrated: 0,
  };

  if (!userId || userId === 'guest') return summary;
  if (!options?.force && hasMigratedForSession(userId)) return summary;

  try {
    const [localTasks, localProjects, localMilestones, localSchedules, localNotes, localRecords] =
      await Promise.all([
        getAllTasks(),
        getAllProjects(),
        getAllMilestones(),
        getAllSchedules(),
        getAllNotes(),
        getAllDailyRecords(),
      ]);

    const cloudTaskIdSet = new Set(cloudData.tasks.map((t) => t.id));
    const cloudProjectIdSet = new Set(cloudData.projects.map((p) => p.id));
    const cloudMilestoneIdSet = new Set(cloudData.milestones.map((m) => m.id));
    const cloudScheduleIdSet = new Set(cloudData.schedules.map((s) => s.id));
    const cloudNoteIdSet = new Set(cloudData.notes.map((n) => n.id));
    const cloudRecordDateSet = new Set(cloudData.dailyRecords.map((r) => r.date));

    // 1. Migrate Local Tasks (single helper for 1 offline task, batched upsert for 2+)
    const tasksToMigrate = localTasks.filter(
      (lt) =>
        !cloudTaskIdSet.has(lt.id) &&
        lt.title &&
        lt.title.trim().length > 0 &&
        !lt.isDeleted &&
        (!lt.userId || lt.userId === userId)
    );
    if (tasksToMigrate.length === 1) {
      try {
        await createCloudTask(tasksToMigrate[0], userId);
        summary.tasksMigrated = 1;
      } catch (err) {
        logSafeError('migrateLocalData: task', err);
      }
    } else if (tasksToMigrate.length > 1) {
      try {
        const migrated = await batchUpsertCloudTasks(tasksToMigrate, userId);
        summary.tasksMigrated = migrated.length;
      } catch (err) {
        logSafeError('migrateLocalData: tasks batch', err);
      }
    }

    // 2. Migrate Local Projects in a single batch
    const projectsToMigrate = localProjects.filter(
      (lp) => !cloudProjectIdSet.has(lp.id) && lp.name && lp.name.trim().length > 0
    );
    if (projectsToMigrate.length === 1) {
      try {
        await createCloudProject(projectsToMigrate[0], userId);
        summary.projectsMigrated = 1;
      } catch (err) {
        logSafeError('migrateLocalData: project', err);
      }
    } else if (projectsToMigrate.length > 1) {
      try {
        const migrated = await batchUpsertCloudProjects(projectsToMigrate, userId);
        summary.projectsMigrated = migrated.length;
      } catch (err) {
        logSafeError('migrateLocalData: projects batch', err);
      }
    }

    // 3. Migrate Local Milestones in a single batch
    const milestonesToMigrate = localMilestones.filter(
      (lm) => !cloudMilestoneIdSet.has(lm.id) && lm.title && lm.title.trim().length > 0
    );
    if (milestonesToMigrate.length === 1) {
      try {
        await saveCloudMilestone(milestonesToMigrate[0], userId);
        summary.milestonesMigrated = 1;
      } catch (err) {
        logSafeError('migrateLocalData: milestone', err);
      }
    } else if (milestonesToMigrate.length > 1) {
      try {
        const migrated = await batchSaveCloudMilestones(milestonesToMigrate, userId);
        summary.milestonesMigrated = migrated.length;
      } catch (err) {
        logSafeError('migrateLocalData: milestones batch', err);
      }
    }

    // 4. Migrate Local Schedules in a single batch
    const schedulesToMigrate = localSchedules.filter(
      (ls) => !cloudScheduleIdSet.has(ls.id) && ls.title && ls.title.trim().length > 0
    );
    if (schedulesToMigrate.length === 1) {
      try {
        await createCloudSchedule(schedulesToMigrate[0], userId);
        summary.schedulesMigrated = 1;
      } catch (err) {
        logSafeError('migrateLocalData: schedule', err);
      }
    } else if (schedulesToMigrate.length > 1) {
      try {
        const migrated = await batchCreateCloudSchedules(schedulesToMigrate, userId);
        summary.schedulesMigrated = migrated.length;
      } catch (err) {
        logSafeError('migrateLocalData: schedules batch', err);
      }
    }

    // 5. Migrate Local Notes in a single batch (skip notes queued for deletion)
    const { getSyncQueueRecords } = await import('../db/storage');
    const { filterNotesForCloudMigration } = await import('../utils/noteSyncMerge');
    const pendingQueue = await getSyncQueueRecords().catch(() => []);
    const notesToMigrate = filterNotesForCloudMigration(localNotes, cloudNoteIdSet, pendingQueue);
    if (notesToMigrate.length === 1) {
      try {
        await createCloudNote(notesToMigrate[0], userId);
        summary.notesMigrated = 1;
      } catch (err) {
        logSafeError('migrateLocalData: note', err);
      }
    } else if (notesToMigrate.length > 1) {
      try {
        const migrated = await batchCreateCloudNotes(notesToMigrate, userId);
        summary.notesMigrated = migrated.length;
      } catch (err) {
        logSafeError('migrateLocalData: notes batch', err);
      }
    }

    // 6. Migrate Local Daily Records in a single batch
    const recordsToMigrate = localRecords.filter((lr) => !cloudRecordDateSet.has(lr.date));
    if (recordsToMigrate.length === 1) {
      try {
        await saveCloudDailyRecord(recordsToMigrate[0], userId);
        summary.dailyRecordsMigrated = 1;
      } catch (err) {
        logSafeError('migrateLocalData: dailyRecord', err);
      }
    } else if (recordsToMigrate.length > 1) {
      try {
        const migrated = await batchSaveCloudDailyRecords(recordsToMigrate, userId);
        summary.dailyRecordsMigrated = migrated.length;
      } catch (err) {
        logSafeError('migrateLocalData: dailyRecords batch', err);
      }
    }

    markMigratedForSession(userId);
  } catch (err) {
    logSafeError('migrateLocalDataToCloud global', err);
  }

  return summary;
}

export const migrateLocalDataToCloudSafe = (
  userId: string,
  cloudData: Parameters<typeof migrateLocalDataToCloud>[1],
  options?: { force?: boolean }
): Promise<ServiceResult<MigrationSummary>> =>
  executeServiceCall('Migrate local data to cloud', () =>
    migrateLocalDataToCloud(userId, cloudData, options)
  );
