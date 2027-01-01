/* oxlint-disable react/only-export-components */
import React, { createContext, useContext, useEffect, useRef, useState, useCallback, useMemo } from 'react';
import type {
  AppData,
  AppSettings,
  Task,
  RoadmapMilestone,
  Project,
  DailyRecord,
  ScheduleEntry,
  Note,
  UserUpload,
  CustomLifeArea,
  AppearanceSettings,
  CommunicationSession,
  LifeArea,
  TaskPriority,
  TaskList,
} from '../types';
import { DEFAULT_LIFE_AREAS, DEFAULT_APPEARANCE } from '../types';
import { useAuth } from './AuthContext';
import {
  fetchUserTasks,
  createCloudTask,
  updateCloudTask,
  batchUpsertCloudTasks,
  softDeleteCloudTasks,
  restoreCloudTasks,
  permanentDeleteCloudTasks,
  emptyCloudRecycleBin,
  updateCloudTaskOrder,
  subscribeToUserTasks,
  seedStarterTasks,
  STARTER_TASKS,
  fetchUserCustomLists,
  fetchUserTaskLists,
  syncTaskListsToCloud,
  deleteCloudTaskListById,
} from '../services/taskService';
import { getAllDescendantIds } from '../utils/taskTreeUtils';
import { nextTopOrderIndex } from '../utils/taskSections';
import { normalizeSubtasks, normalizeTaskSubtasks } from '../utils/subtaskUtils';
import {
  DEFAULT_MY_TASKS_LIST_ID,
  createDefaultTaskLists,
  isTaskCompletedForDate,
  isTaskStarred,
  loadCachedTaskLists,
  migrateTasksAndLists,
  normalizeTaskStarAndSubtasks,
  reconcileDailyRoutinesForDate,
  resolveDefaultListIdForTask,
  sanitizeListTitle,
  saveCachedTaskLists,
} from '../utils/taskListUtils';
import {
  fetchUserSchedules,
  createCloudSchedule,
  updateCloudSchedule,
  deleteCloudSchedule,
} from '../services/scheduleService';
import {
  fetchUserNotes,
  createCloudNote,
  updateCloudNote,
  upsertCloudNote,
  deleteCloudNote,
} from '../services/noteService';
import {
  fetchUserUploads,
  uploadUserFile,
  deleteUserUpload,
  updateUserUploadMetadata,
  getUploadSignedUrl,
} from '../services/uploadService';
import {
  fetchUserCommunicationSessions,
  createCommunicationSession,
  updateCommunicationSession as updateCloudCommSession,
  deleteCommunicationSession as deleteCloudCommSession,
} from '../services/communicationService';
import {
  fetchUserProjects,
  updateCloudProject,
  deleteCloudProject,
  subscribeToUserProjects,
} from '../services/projectService';
import {
  fetchUserMilestones,
  saveCloudMilestone,
  subscribeToUserMilestones,
} from '../services/milestoneService';
import {
  fetchUserDailyRecords,
  saveCloudDailyRecord,
  subscribeToUserDailyRecords,
} from '../services/dailyRecordService';
import {
  fetchUserSettings,
  saveCloudSettings,
  subscribeToUserSettings,
} from '../services/settingsService';
import { subscribeToUserSchedules } from '../services/scheduleService';
import { subscribeToUserNotes } from '../services/noteService';
import { upsertTaskCompletion } from '../services/dailyCompletionService';
import {
  loadGroceryData,
  saveGroceryData,
  fetchCloudGroceryData,
  type GroceryStorageState,
} from '../services/groceryService';
import { migrateLocalDataToCloud } from '../services/localMigrationService';
import { extractErrorInfo, formatSafeErrorMessage, logSafeError } from '../utils/errorUtils';
import { logger } from '../utils/logger';
import { notifyErrorToast } from '../utils/errorToast';
import { nanoid } from '../utils/nanoid';
import { enqueueSyncMutation } from '../db/syncQueue';
import { flushSyncQueue, isTransientSyncError, startOfflineSyncEngine } from '../services/offlineSyncEngine';
import { clearAllUnlockedNoteSessions } from '../services/noteLockService';
import { mergeCloudNotesWithLocalPending } from '../utils/noteSyncMerge';
import {
  getSettings,
  saveSettings,
  getAllTasks,
  saveTask,
  saveTasksBatch,
  deleteTasksBatch,
  getAllSchedules,
  saveSchedule,
  saveSchedulesBatch,
  deleteSchedule,
  getAllNotes,
  saveNote,
  saveNotesBatch,
  replaceAllNotes,
  deleteNote,
  getSyncQueueRecords,
  deleteSyncQueueRecord,
  getAllMilestones,
  saveMilestone,
  saveMilestonesBatch,
  getAllProjects,
  saveProject,
  saveProjectsBatch,
  deleteProject,
  getAllDailyRecords,
  saveDailyRecord,
  getAllUploads,
  saveUploadRecord,
  deleteUploadRecord,
  replaceAllUploads,
  getDefaultSettings,
  exportAllData,
  importAllData,
  mergeImportData,
  clearAllData,
  clearAllUserLocalData,
  savePreImportRollbackSnapshot,
  getPreImportRollbackSnapshot,
  clearPreImportRollbackSnapshot,
} from '../db/storage';
import { INITIAL_MILESTONES, INITIAL_PROJECTS } from '../db/seedData';
import { today, nowISO } from '../utils/dates';
import { clearNotePreviewCache } from '../utils/notePreview';
import { calculateStreak, DEFAULT_DAILY_MISSION_GOAL } from '../utils/streakEngine';
import type { StreakData } from '../utils/streakEngine';
import { getMissingRecurringOccurrences, getOverdueTasks } from '../utils/recurringEngine';
import { DEFAULT_PERSONALIZATION } from '../types';

export type SyncStatus = 'synced' | 'syncing' | 'error' | 'offline';

interface AppContextValue {
  // State
  settings: AppSettings;
  tasks: Task[];
  schedules: ScheduleEntry[];
  notes: Note[];
  uploads: UserUpload[];
  milestones: RoadmapMilestone[];
  projects: Project[];
  dailyRecords: DailyRecord[];
  communicationSessions: CommunicationSession[];
  isLoading: boolean;
  error: string | null;
  syncStatus: SyncStatus;
  isOnline: boolean;
  resyncFromCloud: () => Promise<void>;

  // Settings & Customization
  updateSettings: (partial: Partial<AppSettings>) => Promise<void>;
  customLifeAreas: CustomLifeArea[];
  updateLifeAreas: (areas: CustomLifeArea[]) => Promise<void>;
  restoreDefaultLifeAreas: () => Promise<void>;
  updateAppearance: (appearance: Partial<AppearanceSettings>) => Promise<void>;

  // Tasks CRUD
  addTask: (task: Omit<Task, 'id' | 'createdAt' | 'updatedAt'>) => Promise<Task>;
  updateTask: (task: Task) => Promise<void>;
  completeTask: (id: string, forcedCompleted?: boolean) => Promise<void>;
  rescheduleTask: (id: string, newDate: string) => Promise<void>;
  removeTask: (id: string) => Promise<void>;
  restoreTask: (id: string, options?: { revertCompletion?: boolean }) => Promise<void>;
  permanentDeleteTask: (id: string) => Promise<void>;
  recycleUndoToast: RecycleUndoToastState | null;
  showRecycleUndoToast: (payload: {
    taskId: string;
    title: string;
    revertCompletion?: boolean;
    occurrenceDate?: string;
  }) => void;
  dismissRecycleUndoToast: () => void;
  undoRecycleUndoToast: () => Promise<void>;
  emptyRecycleBin: () => Promise<void>;
  reorderTasks: (updates: { id: string; orderIndex: number; order?: number }[]) => Promise<void>;
  loadStarterPack: () => Promise<void>;
  moveTaskArea: (taskId: string, targetArea: LifeArea) => Promise<void>;
  assignTask: (
    taskId: string,
    updates: {
      lifeArea?: LifeArea;
      roadmapMonth?: number | null;
      projectId?: string | null;
      dueDate?: string;
      priority?: TaskPriority;
    }
  ) => Promise<void>;
  rescheduleAllOverdueTasks: (newDate: string) => Promise<{ count: number }>;
  todaysTasks: Task[];
  overdueTasks: Task[];
  deletedTasks: Task[];

  // Multi-List Board CRUD
  taskLists: TaskList[];
  createTaskList: (title: string, options?: { isRoutineList?: boolean; color?: string }) => Promise<TaskList>;
  renameTaskList: (listId: string, title: string) => Promise<void>;
  toggleTaskListVisibility: (listId: string) => Promise<void>;
  toggleTaskListRoutineReset: (listId: string) => Promise<void>;
  deleteCompletedInList: (listId: string, targetDate?: string) => Promise<number>;
  deleteTaskList: (listId: string) => Promise<void>;

  // Schedules CRUD
  addSchedule: (data: Omit<ScheduleEntry, 'id' | 'createdAt' | 'updatedAt'>) => Promise<ScheduleEntry>;
  updateSchedule: (schedule: ScheduleEntry) => Promise<void>;
  removeSchedule: (id: string) => Promise<void>;

  // Notes CRUD
  deletedNotes: Note[];
  notesError: string | null;
  retryNotesSync: () => Promise<void>;
  addNote: (data: Omit<Note, 'id' | 'createdAt' | 'updatedAt'>) => Promise<Note>;
  updateNote: (note: Note) => Promise<void>;
  archiveNote: (id: string, archived?: boolean) => Promise<void>;
  moveNoteToRecycleBin: (id: string) => Promise<void>;
  restoreDeletedNote: (id: string) => Promise<void>;
  permanentDeleteNote: (id: string) => Promise<void>;
  emptyNotesRecycleBin: () => Promise<void>;
  removeNote: (id: string) => Promise<void>;

  // Communication Practice & Attendance Tracking
  addCommunicationSession: (session: Omit<CommunicationSession, 'id' | 'createdAt' | 'updatedAt'>) => Promise<CommunicationSession>;
  updateCommunicationSession: (session: CommunicationSession) => Promise<void>;
  removeCommunicationSession: (id: string) => Promise<void>;

  // Uploads & Media Vault
  uploadFile: (file: File, description?: string, onProgress?: (percent: number) => void,signal?:AbortSignal) => Promise<UserUpload>;
  removeUpload: (upload: UserUpload) => Promise<void>;
  updateUpload: (id: string, updates: { fileName?: string; description?: string }) => Promise<void>;
  getDownloadUrl: (filePath: string) => Promise<string>;

  // Milestones
  updateMilestone: (milestone: RoadmapMilestone) => Promise<void>;

  // Projects
  updateProject: (project: Project) => Promise<void>;
  removeProject: (id: string) => Promise<void>;

  // Daily records
  saveTodayRecord: () => Promise<void>;

  // Data management
  exportData: () => Promise<void>;
  importData: (
    source: File | ValidatedBackupResult,
    options?: ImportBackupOptions
  ) => Promise<ValidatedBackupSummary>;
  rollbackLastImport: () => Promise<boolean>;
  resetData: () => Promise<void>;

  // Computed & Weighted progress
  todayCompletionRate: number;
  weightedTodayRate: number;
  weeklyCompletionRate: number;

  // Streak & Daily Rollover Engine
  currentDate: string;
  streakData: StreakData;
  dailyMissionGoal: number;
  updateDailyMissionGoal: (goal: number) => Promise<void>;
  generateRecurringTasksForDate: (targetDate?: string) => Promise<void>;
  carryForwardOverdueTasks: (taskIds?: string[]) => Promise<number>;
  batchUpdateTasks: (tasks: Task[]) => Promise<void>;
}

export type ImportBackupMode = 'replace' | 'merge';

export interface ImportBackupOptions {
  mode?: ImportBackupMode;
}

export interface ValidatedBackupSummary {
  exportedAt?: string;
  version?: number;
  tasks: number;
  routines: number;
  notes: number;
  projects: number;
  milestones: number;
  schedules: number;
  dailyRecords: number;
  groceryLists: number;
  groceryItems: number;
  hasSettings: boolean;
}

export interface ValidatedBackupResult {
  data: AppData;
  summary: ValidatedBackupSummary;
}

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function assertOptionalArray(
  record: Record<string, unknown>,
  key: string
): unknown[] | undefined {
  if (!(key in record) || record[key] === undefined) return undefined;
  const val = record[key];
  if (!Array.isArray(val)) {
    throw new Error(`Invalid backup file: "${key}" must be an array.`);
  }
  return val;
}

function assertObjectItemsWithStringField(
  items: unknown[],
  key: string,
  requiredFields: readonly string[]
): void {
  for (let i = 0; i < items.length; i++) {
    const item = items[i];
    if (!isPlainObject(item)) {
      throw new Error(`Invalid backup file: ${key}[${i}] must be an object.`);
    }
    for (const field of requiredFields) {
      const val = item[field];
      const requiresNonEmpty = field === 'id' || field === 'date';
      if (typeof val !== 'string' || (requiresNonEmpty && val.trim().length === 0)) {
        throw new Error(
          `Invalid backup file: ${key}[${i}].${field} must be a ${requiresNonEmpty ? 'non-empty ' : ''}string.`
        );
      }
    }
  }
}

function mergeRecordsById<T extends { id: string }>(existing: T[], incoming: T[]): T[] {
  const merged = new Map<string, T>();
  for (const item of existing) merged.set(item.id, item);
  for (const item of incoming) merged.set(item.id, item);
  return Array.from(merged.values());
}

/**
 * Parses and validates an Orbit JSON backup string, normalizing optional stores
 * and deduplicating routines into tasks before computing a preview summary.
 */
export function parseAndValidateBackupJson(rawText: string): ValidatedBackupResult {
  let parsed: unknown;
  try {
    parsed = JSON.parse(rawText);
  } catch {
    throw new Error('Invalid JSON syntax. Please select a valid Orbit .json backup file.');
  }

  if (!isPlainObject(parsed)) {
    throw new Error('Invalid backup file: root value must be a JSON object.');
  }

  if (!Array.isArray(parsed.tasks)) {
    throw new Error('Invalid backup file: missing or invalid "tasks" array.');
  }
  if (!Array.isArray(parsed.projects)) {
    throw new Error('Invalid backup file: missing or invalid "projects" array.');
  }

  assertObjectItemsWithStringField(parsed.tasks, 'tasks', ['id', 'title']);
  assertObjectItemsWithStringField(parsed.projects, 'projects', ['id', 'name']);

  const rawRoutines = assertOptionalArray(parsed, 'routines');
  if (rawRoutines) {
    assertObjectItemsWithStringField(rawRoutines, 'routines', ['id', 'title']);
  }

  const rawNotes = assertOptionalArray(parsed, 'notes');
  if (rawNotes) {
    assertObjectItemsWithStringField(rawNotes, 'notes', ['id']);
  }

  const rawSchedules = assertOptionalArray(parsed, 'schedules');
  if (rawSchedules) {
    assertObjectItemsWithStringField(rawSchedules, 'schedules', ['id']);
  }

  const rawMilestones = assertOptionalArray(parsed, 'roadmapMilestones');
  if (rawMilestones) {
    assertObjectItemsWithStringField(rawMilestones, 'roadmapMilestones', ['id', 'title']);
  }

  const rawDailyRecords = assertOptionalArray(parsed, 'dailyRecords');
  if (rawDailyRecords) {
    assertObjectItemsWithStringField(rawDailyRecords, 'dailyRecords', ['date']);
  }

  const rawTaskLists = assertOptionalArray(parsed, 'taskLists');
  if (rawTaskLists) {
    assertObjectItemsWithStringField(rawTaskLists, 'taskLists', ['id', 'title']);
  }

  const optionalStoreKeys = [
    'communicationEntries',
    'communicationSessions',
    'careerItems',
    'internshipApplications',
    'contentItems',
    'healthEntries',
    'weeklyReviews',
    'uploads',
  ] as const;
  for (const key of optionalStoreKeys) {
    assertOptionalArray(parsed, key);
  }

  let validatedSettings: AppSettings | undefined;
  if ('settings' in parsed && parsed.settings !== undefined) {
    if (!isPlainObject(parsed.settings)) {
      throw new Error('Invalid backup file: "settings" must be an object.');
    }
    const base = getDefaultSettings();
    const rawAppearance = isPlainObject(parsed.settings.appearance)
      ? (parsed.settings.appearance as Partial<AppearanceSettings>)
      : {};
    validatedSettings = {
      ...base,
      ...(parsed.settings as Partial<AppSettings>),
      appearance: {
        ...base.appearance,
        ...rawAppearance,
      },
    };
  }

  let validatedGroceries: AppData['groceries'];
  if ('groceries' in parsed && parsed.groceries !== undefined) {
    if (!isPlainObject(parsed.groceries)) {
      throw new Error('Invalid backup file: "groceries" must be an object.');
    }
    if (!Array.isArray(parsed.groceries.lists) || !Array.isArray(parsed.groceries.items)) {
      throw new Error('Invalid backup file: "groceries.lists" and "groceries.items" must be arrays.');
    }
    assertObjectItemsWithStringField(parsed.groceries.lists, 'groceries.lists', ['id', 'name']);
    assertObjectItemsWithStringField(parsed.groceries.items, 'groceries.items', ['id', 'name']);
    const lists = parsed.groceries.lists as NonNullable<AppData['groceries']>['lists'];
    const items = parsed.groceries.items as NonNullable<AppData['groceries']>['items'];
    const activeListId =
      typeof parsed.groceries.activeListId === 'string' && parsed.groceries.activeListId.trim()
        ? parsed.groceries.activeListId
        : lists[0]?.id || 'list-weekly';
    validatedGroceries = { lists, items, activeListId };
  }

  const taskMap = new Map<string, Task>();
  for (const t of parsed.tasks as Task[]) {
    taskMap.set(t.id, normalizeTaskStarAndSubtasks(normalizeTaskSubtasks(t)));
  }
  for (const r of (rawRoutines ?? []) as Task[]) {
    if (!taskMap.has(r.id)) {
      taskMap.set(
        r.id,
        normalizeTaskStarAndSubtasks(normalizeTaskSubtasks({ ...r, isRoutine: r.isRoutine ?? true }))
      );
    }
  }
  const initialMergedTasks = Array.from(taskMap.values());
  const migratedBackup = migrateTasksAndLists(
    initialMergedTasks,
    (rawTaskLists as TaskList[] | undefined) ?? validatedSettings?.taskLists
  );
  const mergedTasks = migratedBackup.tasks;
  if (validatedSettings) {
    validatedSettings.taskLists = migratedBackup.taskLists;
  }
  const routinesList = mergedTasks.filter((t) =>
    Boolean(t.isRoutine || (t.recurring && t.recurring !== 'none'))
  );

  const notes = (rawNotes ?? []) as Note[];
  const schedules = (rawSchedules ?? []) as ScheduleEntry[];
  const milestones = (rawMilestones ?? []) as RoadmapMilestone[];
  const projects = parsed.projects as Project[];
  const dailyRecords = (rawDailyRecords ?? []) as DailyRecord[];

  const normalizedData: AppData = {
    exportedAt: typeof parsed.exportedAt === 'string' ? parsed.exportedAt : undefined,
    version: typeof parsed.version === 'number' ? parsed.version : undefined,
    settings: validatedSettings ?? getDefaultSettings(),
    tasks: mergedTasks,
    taskLists: migratedBackup.taskLists,
    routines: routinesList,
    schedules,
    notes,
    uploads: (parsed.uploads as UserUpload[] | undefined) ?? [],
    dailyRecords,
    roadmapMilestones: milestones,
    communicationEntries: (parsed.communicationEntries as AppData['communicationEntries'] | undefined) ?? [],
    communicationSessions: (parsed.communicationSessions as CommunicationSession[] | undefined) ?? [],
    careerItems: (parsed.careerItems as AppData['careerItems'] | undefined) ?? [],
    internshipApplications: (parsed.internshipApplications as AppData['internshipApplications'] | undefined) ?? [],
    projects,
    contentItems: (parsed.contentItems as AppData['contentItems'] | undefined) ?? [],
    healthEntries: (parsed.healthEntries as AppData['healthEntries'] | undefined) ?? [],
    weeklyReviews: (parsed.weeklyReviews as AppData['weeklyReviews'] | undefined) ?? [],
    groceries: validatedGroceries,
  };

  return {
    data: normalizedData,
    summary: {
      exportedAt: normalizedData.exportedAt,
      version: normalizedData.version,
      tasks: mergedTasks.length,
      routines: routinesList.length,
      notes: notes.length,
      projects: projects.length,
      milestones: milestones.length,
      schedules: schedules.length,
      dailyRecords: dailyRecords.length,
      groceryLists: validatedGroceries?.lists.length ?? 0,
      groceryItems: validatedGroceries?.items.length ?? 0,
      hasSettings: Boolean(validatedSettings),
    },
  };
}

export function buildFullBackupSnapshot(
  base: Awaited<ReturnType<typeof exportAllData>>,
  live: {
    settings: AppSettings;
    tasks: Task[];
    taskLists?: TaskList[];
    schedules: ScheduleEntry[];
    notes: Note[];
    uploads: UserUpload[];
    projects: Project[];
    milestones: RoadmapMilestone[];
    dailyRecords: DailyRecord[];
    communicationSessions: CommunicationSession[];
    groceries: GroceryStorageState;
  }
) {
  const normalizedTasks = live.tasks.map((t) =>
    normalizeTaskStarAndSubtasks(normalizeTaskSubtasks(t))
  );
  const resolvedTaskLists =
    live.taskLists ?? live.settings.taskLists ?? createDefaultTaskLists();
  const routines = normalizedTasks.filter(
    (t) => Boolean(t.isRoutine || (t.recurring && t.recurring !== 'none'))
  );

  return {
    ...base,
    exportedAt: new Date().toISOString(),
    version: 2,
    schemaVersion: '2.0.0',
    settings: live.settings,
    tasks: normalizedTasks,
    taskLists: resolvedTaskLists,
    routines,
    schedules: live.schedules,
    notes: live.notes,
    uploads: live.uploads,
    projects: live.projects,
    roadmapMilestones: live.milestones,
    dailyRecords: live.dailyRecords,
    communicationSessions: live.communicationSessions,
    groceries: {
      lists: live.groceries.lists,
      items: live.groceries.items,
      activeListId: live.groceries.activeListId,
    },
  };
}

/**
 * Performs backup restoration atomically with a pre-import safety snapshot and
 * automatic rollback if IndexedDB, grocery storage, or post-restore steps fail.
 */
export async function executeAtomicBackupRestore(params: {
  validated: ValidatedBackupResult;
  mode: ImportBackupMode;
  captureSnapshot: () => Promise<AppData>;
  saveRollbackRecord?: (snapshot: AppData) => void;
  applyRestore: (data: AppData, mode: ImportBackupMode, includeSettings: boolean) => Promise<void>;
  applyGroceries?: (groceries: NonNullable<AppData['groceries']>, mode: ImportBackupMode) => void;
  rollbackRestore: (snapshot: AppData) => Promise<void>;
}): Promise<ValidatedBackupSummary> {
  const preSnapshot = await params.captureSnapshot();
  params.saveRollbackRecord?.(preSnapshot);

  try {
    await params.applyRestore(
      params.validated.data,
      params.mode,
      params.validated.summary.hasSettings
    );
    if (params.validated.data.groceries && params.applyGroceries) {
      params.applyGroceries(params.validated.data.groceries, params.mode);
    }
    return params.validated.summary;
  } catch (restoreErr: unknown) {
    logger.error('BackupRestoreRollback', restoreErr, { mode: params.mode });
    try {
      await params.rollbackRestore(preSnapshot);
    } catch (rollbackErr: unknown) {
      logger.error('BackupRollbackFailure', rollbackErr);
      const rollbackMsg = formatSafeErrorMessage(rollbackErr, 'Rollback failed');
      const originalMsg = formatSafeErrorMessage(restoreErr, 'Backup restore failed');
      throw new Error(`${originalMsg} Automatic rollback also failed: ${rollbackMsg}`);
    }
    const baseMsg = formatSafeErrorMessage(restoreErr, 'Backup restore failed');
    throw new Error(`${baseMsg} Previous workspace data was automatically restored.`);
  }
}

export const MULTI_TAB_SYNC_CHANNEL = 'lifeos-sync';
export const MULTI_TAB_SYNC_STORAGE_KEY = 'lifeos-sync:event';

export type MultiTabSyncScope = 'settings' | 'tasks' | 'notes' | 'schedules' | 'all';

export interface MultiTabSyncMessage {
  scope: MultiTabSyncScope;
  senderId: string;
  timestamp: number;
  nonce: string;
  userId?: string | null;
  settings?: AppSettings;
}

export interface MultiTabSyncBridge {
  transport: 'broadcast-channel' | 'storage' | 'none';
  post: (
    scope: MultiTabSyncScope,
    extra?: { userId?: string | null; settings?: AppSettings }
  ) => void;
  close: () => void;
}

function isValidMultiTabSyncMessage(value: unknown): value is MultiTabSyncMessage {
  return (
    isPlainObject(value) &&
    typeof value.scope === 'string' &&
    typeof value.senderId === 'string' &&
    typeof value.timestamp === 'number' &&
    typeof value.nonce === 'string'
  );
}

/**
 * Coordinates instant cross-tab state notifications via BroadcastChannel('lifeos-sync')
 * with an automatic window.storage event fallback for environments without BroadcastChannel.
 */
export function createMultiTabSyncBridge(
  tabId: string,
  onMessage: (message: MultiTabSyncMessage) => void
): MultiTabSyncBridge {
  let channel: BroadcastChannel | null = null;
  if (typeof BroadcastChannel !== 'undefined') {
    try {
      channel = new BroadcastChannel(MULTI_TAB_SYNC_CHANNEL);
    } catch {
      channel = null;
    }
  }

  const handleIncoming = (raw: unknown) => {
    if (!isValidMultiTabSyncMessage(raw)) return;
    if (raw.senderId === tabId) return;
    onMessage(raw);
  };

  const handleChannelMessage = (event: MessageEvent) => {
    handleIncoming(event.data);
  };

  const handleStorageEvent = (event: StorageEvent) => {
    if (event.key !== MULTI_TAB_SYNC_STORAGE_KEY || !event.newValue) return;
    try {
      handleIncoming(JSON.parse(event.newValue));
    } catch {
      // Ignore malformed cross-tab storage payloads
    }
  };

  if (channel) {
    channel.addEventListener('message', handleChannelMessage);
  }
  if (typeof window !== 'undefined' && typeof window.addEventListener === 'function') {
    window.addEventListener('storage', handleStorageEvent);
  }

  const writeStorageFallback = (message: MultiTabSyncMessage): boolean => {
    if (typeof window === 'undefined') return false;
    try {
      window.localStorage.setItem(MULTI_TAB_SYNC_STORAGE_KEY, JSON.stringify(message));
      return true;
    } catch {
      return false;
    }
  };

  const transport: MultiTabSyncBridge['transport'] = channel
    ? 'broadcast-channel'
    : typeof window !== 'undefined' && 'localStorage' in window
      ? 'storage'
      : 'none';

  return {
    transport,
    post: (scope, extra) => {
      const message: MultiTabSyncMessage = {
        scope,
        senderId: tabId,
        timestamp: Date.now(),
        nonce: nanoid(),
        ...(extra?.userId !== undefined ? { userId: extra.userId } : {}),
        ...(extra?.settings ? { settings: extra.settings } : {}),
      };

      if (channel) {
        try {
          channel.postMessage(message);
          return;
        } catch {
          // Fall back to storage event if BroadcastChannel post fails
        }
      }
      writeStorageFallback(message);
    },
    close: () => {
      if (channel) {
        channel.removeEventListener('message', handleChannelMessage);
        try {
          channel.close();
        } catch {
          // Ignore close errors
        }
      }
      if (typeof window !== 'undefined' && typeof window.removeEventListener === 'function') {
        window.removeEventListener('storage', handleStorageEvent);
      }
    },
  };
}

export interface RecycleUndoToastState {
  taskId: string;
  title: string;
  revertCompletion: boolean;
  occurrenceDate?: string;
  key: number;
}

const AppContext = createContext<AppContextValue | null>(null);

export function AppProvider({ children }: { children: React.ReactNode }) {
  const { user, isConfigured, isLoading: authIsLoading } = useAuth();

  const [settings, setSettings] = useState<AppSettings>(getDefaultSettings());
  const settingsRef = useRef<AppSettings>(settings);
  useEffect(() => {
    settingsRef.current = settings;
  }, [settings]);
  const taskLists = useMemo<TaskList[]>(() => {
    const raw =
      settings.taskLists && settings.taskLists.length > 0
        ? settings.taskLists
        : loadCachedTaskLists(user?.id) || createDefaultTaskLists();
    return [...raw].sort((a, b) => a.order - b.order);
  }, [settings.taskLists, user?.id]);
  const taskListsRef = useRef<TaskList[]>(taskLists);
  useEffect(() => {
    taskListsRef.current = taskLists;
  }, [taskLists]);
  const [allTasks, setAllTasks] = useState<Task[]>([]);
  const allTasksRef = useRef<Task[]>(allTasks);
  useEffect(() => {
    allTasksRef.current = allTasks;
  }, [allTasks]);
  const tabIdRef = useRef<string>(nanoid());
  const userIdRef = useRef<string | null>(user?.id ?? null);
  useEffect(() => {
    userIdRef.current = user?.id ?? null;
  }, [user?.id]);
  const syncBridgeRef = useRef<MultiTabSyncBridge | null>(null);
  const broadcastSync = useCallback(
    (scope: MultiTabSyncScope, extra?: { settings?: AppSettings }) => {
      syncBridgeRef.current?.post(scope, {
        userId: userIdRef.current,
        ...extra,
      });
    },
    []
  );
  const [recycleUndoToast, setRecycleUndoToast] = useState<RecycleUndoToastState | null>(null);
  const tasks = useMemo(() => allTasks.filter((t) => !t.isDeleted), [allTasks]);
  const deletedTasks = useMemo(
    () =>
      allTasks
        .filter((t) => Boolean(t.isDeleted))
        .sort((a, b) => (b.deletedAt || '').localeCompare(a.deletedAt || '')),
    [allTasks]
  );
  const [schedules, setSchedules] = useState<ScheduleEntry[]>([]);
  const [allNotes, setAllNotes] = useState<Note[]>([]);
  const notes = useMemo(() => allNotes.filter((n) => !n.isDeleted), [allNotes]);
  const deletedNotes = useMemo(
    () =>
      allNotes
        .filter((n) => Boolean(n.isDeleted))
        .sort((a, b) => (b.deletedAt || b.updatedAt || '').localeCompare(a.deletedAt || a.updatedAt || '')),
    [allNotes]
  );
  const [notesError, setNotesError] = useState<string | null>(null);
  const [uploads, setUploads] = useState<UserUpload[]>([]);
  const [milestones, setMilestones] = useState<RoadmapMilestone[]>([]);
  const [projects, setProjects] = useState<Project[]>([]);
  const [dailyRecords, setDailyRecords] = useState<DailyRecord[]>([]);
  const [communicationSessions, setCommunicationSessions] = useState<CommunicationSession[]>([]);
  // Start loading=true until auth resolves, so we never flash stale/offline data
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    if (error) {
      notifyErrorToast(error);
    }
  }, [error]);
  const [isOnline, setIsOnline] = useState<boolean>(() =>
    typeof navigator !== 'undefined' ? navigator.onLine : true
  );
  const isOnlineRef = useRef<boolean>(isOnline);
  const isResyncingRef = useRef<boolean>(false);
  const [syncStatus, setSyncStatus] = useState<SyncStatus>(() =>
    typeof navigator !== 'undefined' && !navigator.onLine ? 'offline' : 'synced'
  );

  // Queue delivery is deliberately independent from UI state. The normal
  // optimistic writes below remain instant; queued records survive reloads.
  useEffect(() => startOfflineSyncEngine(async (record) => {
    const data = record.payload as { value?: any; userId?: string; deletedAt?: string; permanent?: boolean };
    if (!data?.userId) throw new Error('Offline mutation is waiting for sign-in');
    if (record.entityType === 'tasks' || record.entityType === 'daily_routines') {
      if (record.operation === 'upsert') {
        if (!data.value) return;
        await updateCloudTask(data.value, data.userId);
      } else if (data.permanent) {
        await permanentDeleteCloudTasks([record.entityId], data.userId);
      } else {
        await softDeleteCloudTasks([record.entityId], data.userId, data.value?.deletedAt || data.deletedAt || record.updatedAt);
      }
    } else if (record.entityType === 'notes') {
      if (record.operation === 'upsert') {
        if (!data.value) return;
        await upsertCloudNote(data.value, data.userId);
      } else {
        await deleteCloudNote(record.entityId, data.userId);
      }
    } else if (record.entityType === 'settings' && record.operation === 'upsert') {
      if (!data.value) return;
      await saveCloudSettings(data.value, data.userId);
    } else if (record.entityType === 'projects' && record.operation === 'upsert') {
      if (!data.value) return;
      await updateCloudProject(data.value, data.userId);
    }
  }), [user?.id]);

  // Track previous user id so we can detect account switches
  const prevUserIdRef = useRef<string | null | undefined>(undefined);

  // ── Apply Theme & Appearance ──────────────────────────────────────────────
  function applyTheme(theme: AppSettings['theme'], appearance?: AppearanceSettings) {
    const root = document.documentElement;
    const systemPrefersLight =
      typeof window !== 'undefined' &&
      typeof window.matchMedia === 'function' &&
      window.matchMedia('(prefers-color-scheme: light)').matches;
    const isLight =
      theme === 'light' ||
      appearance?.theme === 'light' ||
      appearance?.themePreset === 'clean-light' ||
      (theme === 'system' && appearance?.theme !== 'dark' && systemPrefersLight);

    try {
      localStorage.setItem(
        'lifeos_theme_cache',
        JSON.stringify({
          mode: isLight ? 'light' : 'dark',
          preset: isLight ? 'clean-light' : appearance?.themePreset || 'purple-fantasy',
        })
      );
    } catch {
      // ignore storage quota
    }

    if (isLight) {
      root.classList.remove('dark');
      root.classList.add('light');
      root.setAttribute('data-theme-mode', 'light');
      root.setAttribute('data-theme-preset', 'clean-light');
      root.style.setProperty('--bg-base', '#f1f5f9');
      root.style.setProperty('--bg-surface', '#ffffff');
      root.style.setProperty('--bg-surface-2', '#f8fafc');
      root.style.setProperty('--bg-sidebar', '#ffffff');
      root.style.setProperty('--text-primary', '#0f172a');
      root.style.setProperty('--text-secondary', '#475569');
      root.style.setProperty('--text-muted', '#94a3b8');
      root.style.setProperty('--border', 'rgba(203, 213, 225, 0.7)');
      root.style.setProperty('--glass-bg', 'rgba(255, 255, 255, 0.94)');
      root.style.setProperty('--glass-bg-2', 'rgba(248, 250, 252, 0.98)');
      root.style.setProperty('--glass-border', 'rgba(148, 163, 184, 0.28)');
      if (typeof document !== 'undefined' && document.body) {
        document.body.style.backgroundColor = '#f1f5f9';
        document.body.style.color = '#0f172a';
      }
    } else {
      root.classList.add('dark');
      root.classList.remove('light');
      root.setAttribute('data-theme-mode', 'dark');
      const preset = appearance?.themePreset && appearance.themePreset !== 'clean-light'
        ? appearance.themePreset
        : 'purple-fantasy';
      root.setAttribute('data-theme-preset', preset);
      // Remove inline variable overrides so dark CSS presets apply cleanly
      root.style.removeProperty('--bg-base');
      root.style.removeProperty('--bg-surface');
      root.style.removeProperty('--bg-surface-2');
      root.style.removeProperty('--bg-sidebar');
      root.style.removeProperty('--text-primary');
      root.style.removeProperty('--text-secondary');
      root.style.removeProperty('--text-muted');
      root.style.removeProperty('--border');
      root.style.removeProperty('--glass-bg');
      root.style.removeProperty('--glass-bg-2');
      root.style.removeProperty('--glass-border');
      if (typeof document !== 'undefined' && document.body) {
        document.body.style.backgroundColor = '#070314';
        document.body.style.color = '#e2e8f0';
      }
    }

    if (appearance) {
      if (appearance.accentColor) {
        root.style.setProperty('--accent', appearance.accentColor);
        root.style.setProperty('--accent-glow', `${appearance.accentColor}33`);
      }
      if (appearance.secondaryAccent) {
        root.style.setProperty('--accent-secondary', appearance.secondaryAccent);
      }
      if (typeof appearance.glassBlur === 'number') {
        root.style.setProperty('--glass-blur', `${appearance.glassBlur}px`);
      }
      if (typeof appearance.cardTransparency === 'number' && !isLight) {
        const alpha = Math.max(0.2, Math.min(0.95, 1 - appearance.cardTransparency));
        root.style.setProperty('--glass-bg', `rgba(18, 10, 40, ${alpha})`);
      }

      // Resolve background wallpaper URL
      let resolvedBgUrl = appearance.backgroundImageUrl?.trim() || '';
      if (!resolvedBgUrl && appearance.wallpaperId && appearance.wallpaperId !== 'none' && !isLight) {
        resolvedBgUrl = `/wallpapers/${appearance.wallpaperId}.svg`;
      }

      if (resolvedBgUrl && !isLight) {
        root.style.setProperty('--user-bg-image', `url("${resolvedBgUrl}")`);
        root.style.setProperty('--user-bg-overlay-display', 'block');
        const raw = typeof appearance.backgroundOverlayOpacity === 'number'
          ? appearance.backgroundOverlayOpacity
          : 0.25;
        const normalized = raw > 1 ? raw / 100 : raw;
        const clamped = Math.min(0.85, Math.max(0.05, normalized));
        root.style.setProperty('--user-bg-overlay-opacity', String(clamped));
        if (appearance.wallpaperScaling) {
          root.style.setProperty('--user-bg-size', appearance.wallpaperScaling);
        }
        if (appearance.wallpaperPosition) {
          root.style.setProperty('--user-bg-position', appearance.wallpaperPosition);
        }
      } else {
        root.style.removeProperty('--user-bg-image');
        root.style.setProperty('--user-bg-overlay-display', 'none');
        root.style.setProperty('--user-bg-overlay-opacity', '0');
      }
    } else {
      root.style.removeProperty('--user-bg-image');
      root.style.setProperty('--user-bg-overlay-display', 'none');
      root.style.setProperty('--user-bg-overlay-opacity', '0');
    }
  }

  // ── Initial Bootstrap (Settings, Milestones, Projects, Daily Records) ───
  useEffect(() => {
    (async () => {
      try {
        let s = await getSettings();
        if (!s) {
          s = getDefaultSettings();
          await saveSettings(s);
        }
        setSettings(s);
        applyTheme(s.theme, s.appearance);

        let ms = await getAllMilestones();
        if (ms.length === 0) {
          await saveMilestonesBatch(INITIAL_MILESTONES);
          ms = INITIAL_MILESTONES;
        }
        setMilestones(ms);

        let ps = await getAllProjects();
        if (ps.length === 0) {
          await saveProjectsBatch(INITIAL_PROJECTS);
          ps = INITIAL_PROJECTS;
        }
        setProjects(ps);

        const dr = await getAllDailyRecords();
        setDailyRecords(dr);
      } catch (e) {
        logSafeError('Initial bootstrap', e);
        setError(formatSafeErrorMessage(e, 'Failed to load settings'));
      }
    })();
  }, []);

  // ── Load & Synchronize User Data based on Auth State ─────────────────────
  // IMPORTANT: Do NOT run while auth is still resolving — user could be transiently null
  // during session restoration, which would incorrectly fall through to offline mode.
  const loadUserData = useCallback(async (options?: { silent?: boolean; forceMigration?: boolean }) => {
    if (authIsLoading) return;

    if (!options?.silent) {
      setIsLoading(true);
    }
    setError(null);
    try {
      const currentlyOnline =
        typeof navigator !== 'undefined' ? navigator.onLine : isOnlineRef.current;

      if (user && isConfigured && currentlyOnline) {
        setSyncStatus('syncing');

        const [
          tasksRes,
          schedulesRes,
          notesRes,
          uploadsRes,
          commRes,
          projectsRes,
          milestonesRes,
          recordsRes,
          settingsRes,
        ] = await Promise.allSettled([
          fetchUserTasks(user.id),
          fetchUserSchedules(user.id),
          fetchUserNotes(user.id),
          fetchUserUploads(user.id),
          fetchUserCommunicationSessions(user.id),
          fetchUserProjects(user.id),
          fetchUserMilestones(user.id),
          fetchUserDailyRecords(user.id),
          fetchUserSettings(user.id),
        ]);

        let hasCriticalTaskError = false;
        let taskErrorMessage = '';

        // 1. Process Tasks
        let loadedTasks: Task[] = [];
        if (tasksRes.status === 'fulfilled') {
          loadedTasks = tasksRes.value;
          setAllTasks(tasksRes.value);
          // Mirror to local IndexedDB in one transaction for fast offline cache
          saveTasksBatch(tasksRes.value).catch(() => { });
        } else {
          hasCriticalTaskError = true;
          logSafeError('Load User Tasks', tasksRes.reason);
          const info = extractErrorInfo(tasksRes.reason, 'Load tasks');
          if (info.isSchemaMissing) {
            taskErrorMessage = "Database tasks table is not yet initialized in Supabase. Please execute the database migration in supabase/migrations/20261011000000_create_tasks_table.sql.";
          } else if (info.isAuthError) {
            taskErrorMessage = 'Authentication failed when connecting to Supabase. Check your Supabase API credentials.';
          } else {
            taskErrorMessage = formatSafeErrorMessage(tasksRes.reason, 'Failed to load tasks from Supabase');
          }
        }

        // 2. Process Schedules
        if (schedulesRes.status === 'fulfilled') {
          setSchedules(schedulesRes.value);
          saveSchedulesBatch(schedulesRes.value).catch(() => { });
        } else {
          logSafeError('Load User Schedules', schedulesRes.reason);
          setSchedules([]);
        }

        // 3. Process Notes (merge with pending offline queue so edits/deletes never revert or resurrect)
        if (notesRes.status === 'fulfilled') {
          const [pendingQueue, cachedNotes] = await Promise.all([
            getSyncQueueRecords().catch(() => []),
            getAllNotes().catch(() => []),
          ]);
          const scopedLocal = cachedNotes.filter((n) => !n.userId || n.userId === user.id);
          const { merged } = mergeCloudNotesWithLocalPending(notesRes.value, scopedLocal, pendingQueue);
          setAllNotes(merged);
          setNotesError(null);
          replaceAllNotes(merged).catch(() => saveNotesBatch(merged).catch(() => { }));
        } else {
          logSafeError('Load User Notes', notesRes.reason);
          const cachedNotes = await getAllNotes().catch(() => []);
          const scopedCached = cachedNotes.filter((n) => !n.userId || n.userId === user.id);
          setAllNotes(scopedCached);
          setNotesError(formatSafeErrorMessage(notesRes.reason, 'Could not refresh cloud notes. Showing cached notes.'));
        }

        // 4. Process Uploads
        if (uploadsRes.status === 'fulfilled') {
          setUploads(uploadsRes.value);
          replaceAllUploads(uploadsRes.value).catch(() => { });
        } else {
          logSafeError('Load User Uploads', uploadsRes.reason);
          const cachedUploads = await getAllUploads().catch(() => []);
          setUploads(cachedUploads.filter((u) => u.userId === user.id));
        }

        // 5. Process Communication Sessions
        if (commRes.status === 'fulfilled') {
          setCommunicationSessions(commRes.value);
        } else {
          logSafeError('Load User Communication Sessions', commRes.reason);
          setCommunicationSessions([]);
        }

        // 6. Process Projects (Cloud + Local Mirror)
        if (projectsRes.status === 'fulfilled') {
          setProjects(projectsRes.value.projects);
        }

        // 7. Process Roadmap Milestones (Cloud + Local Mirror)
        if (milestonesRes.status === 'fulfilled') {
          setMilestones(milestonesRes.value.milestones);
        }

        // 8. Process Daily Records (Cloud + Local Mirror)
        if (recordsRes.status === 'fulfilled') {
          setDailyRecords(recordsRes.value.records);
        }

        // 9. Process User Settings (Cloud + Local Mirror)
        let activeSettings = settingsRef.current;
        if (settingsRes.status === 'fulfilled') {
          activeSettings = settingsRes.value.settings;
          setSettings(settingsRes.value.settings);
          applyTheme(settingsRes.value.settings.theme, settingsRes.value.settings.appearance);
        }

        // Zero-data-loss TaskList & Task migration + Routine-list next-day reset
        if (tasksRes.status === 'fulfilled') {
          const [legacyCustom, cloudLists] = await Promise.all([
            fetchUserCustomLists(user.id).catch(() => []),
            fetchUserTaskLists(user.id).catch(() => []),
          ]);
          const seedLists =
            activeSettings.taskLists && activeSettings.taskLists.length > 0
              ? activeSettings.taskLists
              : cloudLists.length > 0
              ? cloudLists
              : loadCachedTaskLists(user.id) || undefined;
          const migrated = migrateTasksAndLists(loadedTasks, seedLists, legacyCustom);
          const reconcileRes = reconcileDailyRoutinesForDate(
            migrated.tasks,
            migrated.taskLists,
            today()
          );
          if (migrated.tasksChanged || reconcileRes.resetCount > 0 || reconcileRes.removedIds.length > 0) {
            allTasksRef.current = reconcileRes.tasks;
            setAllTasks(reconcileRes.tasks);
            if (reconcileRes.removedIds.length > 0) {
              deleteTasksBatch(reconcileRes.removedIds).catch(() => { });
              permanentDeleteCloudTasks(reconcileRes.removedIds, user.id).catch((err) => {
                logSafeError('Deduplicate cloud routines', err);
                const nowStr = nowISO();
                for (const dupId of reconcileRes.removedIds) {
                  void enqueueSyncMutation({
                    entityType: 'tasks',
                    entityId: dupId,
                    operation: 'delete',
                    payload: { userId: user.id, permanent: true },
                    updatedAt: nowStr,
                  });
                }
              });
            }
            saveTasksBatch(reconcileRes.tasks).catch(() => { });
            const origMap = new Map(loadedTasks.map((t) => [t.id, t]));
            const changedSubset = reconcileRes.tasks.filter((t) => {
              const prev = origMap.get(t.id);
              return (
                !prev ||
                prev.listId !== t.listId ||
                prev.status !== t.status ||
                prev.lastCompletedDate !== t.lastCompletedDate ||
                prev.lastResetDate !== t.lastResetDate ||
                prev.dueDate !== t.dueDate ||
                prev.parentRecurringId !== t.parentRecurringId
              );
            });
            if (changedSubset.length > 0) {
              batchUpsertCloudTasks(changedSubset, user.id).catch((err) =>
                logSafeError('Migrate tasks listId', err)
              );
            }
          }
          if (migrated.listsChanged || !activeSettings.taskLists) {
            const nextSettings = { ...activeSettings, taskLists: migrated.taskLists };
            settingsRef.current = nextSettings;
            setSettings(nextSettings);
            saveCachedTaskLists(migrated.taskLists, user.id);
            saveSettings(nextSettings).catch(() => { });
            saveCloudSettings(nextSettings, user.id).catch((err) =>
              logSafeError('Migrate taskLists settings', err)
            );
            syncTaskListsToCloud(migrated.taskLists, user.id).catch(() => { });
          } else {
            saveCachedTaskLists(migrated.taskLists, user.id);
          }
        }

        // 10. Safe Non-Destructive Local-to-Cloud Migration
        // Safely push any local records that only exist on this device up to Supabase
        migrateLocalDataToCloud(
          user.id,
          {
            tasks: tasksRes.status === 'fulfilled' ? tasksRes.value : [],
            projects: projectsRes.status === 'fulfilled' ? projectsRes.value.projects : [],
            milestones: milestonesRes.status === 'fulfilled' ? milestonesRes.value.milestones : [],
            schedules: schedulesRes.status === 'fulfilled' ? schedulesRes.value : [],
            notes: notesRes.status === 'fulfilled' ? notesRes.value : [],
            dailyRecords: recordsRes.status === 'fulfilled' ? recordsRes.value.records : [],
          },
          { force: options?.forceMigration }
        )
          .then(async (summary) => {
            const totalMigrated =
              summary.tasksMigrated +
              summary.projectsMigrated +
              summary.milestonesMigrated +
              summary.schedulesMigrated +
              summary.notesMigrated +
              summary.dailyRecordsMigrated;
            if (options?.forceMigration && totalMigrated > 0) {
              const freshTasks = await fetchUserTasks(user.id).catch(() => null);
              if (freshTasks) setAllTasks(freshTasks);
              const freshNotes = await fetchUserNotes(user.id).catch(() => null);
              if (freshNotes) setAllNotes(freshNotes);
            }
          })
          .catch((err) => logSafeError('Data migration error', err));

        if (hasCriticalTaskError) {
          setError(taskErrorMessage);
          setSyncStatus('error');
        } else {
          setSyncStatus('synced');
          setError(null);
        }
      } else {
        // Fallback to local storage (Guest mode or Supabase not configured)
        setSyncStatus('offline');
        const [localTasks, localSchedules, localNotes, localComm, localProjects, localMilestones, localRecords, localUploads, localSettings] =
          await Promise.all([
            getAllTasks(),
            getAllSchedules(),
            getAllNotes(),
            fetchUserCommunicationSessions(''),
            getAllProjects(),
            getAllMilestones(),
            getAllDailyRecords(),
            getAllUploads(),
            getSettings(),
          ]);
        setAllTasks(localTasks);
        setSchedules(localSchedules);
        setAllNotes(localNotes);
        setNotesError(null);
        setUploads(user ? localUploads.filter((u) => u.userId === user.id) : []);
        setCommunicationSessions(localComm);
        setProjects(localProjects.length > 0 ? localProjects : INITIAL_PROJECTS);
        setMilestones(localMilestones.length > 0 ? localMilestones : INITIAL_MILESTONES);
        setDailyRecords(localRecords);
        const effectiveLocalSettings = localSettings ?? settingsRef.current;
        if (localSettings) {
          setSettings(localSettings);
          applyTheme(localSettings.theme, localSettings.appearance);
        }
        const legacyLocalLists = await fetchUserCustomLists(user?.id).catch(() => []);
        const migratedLocal = migrateTasksAndLists(
          localTasks,
          effectiveLocalSettings.taskLists ?? loadCachedTaskLists(user?.id) ?? undefined,
          legacyLocalLists
        );
        const reconcileLocal = reconcileDailyRoutinesForDate(
          migratedLocal.tasks,
          migratedLocal.taskLists,
          today()
        );
        if (migratedLocal.tasksChanged || reconcileLocal.resetCount > 0 || reconcileLocal.removedIds.length > 0) {
          allTasksRef.current = reconcileLocal.tasks;
          setAllTasks(reconcileLocal.tasks);
          if (reconcileLocal.removedIds.length > 0) {
            deleteTasksBatch(reconcileLocal.removedIds).catch(() => { });
            if (user?.id) {
              const nowStr = nowISO();
              for (const dupId of reconcileLocal.removedIds) {
                void enqueueSyncMutation({
                  entityType: 'tasks',
                  entityId: dupId,
                  operation: 'delete',
                  payload: { userId: user.id, permanent: true },
                  updatedAt: nowStr,
                });
              }
            }
          }
          saveTasksBatch(reconcileLocal.tasks).catch(() => { });
        }
        if (migratedLocal.listsChanged || !effectiveLocalSettings.taskLists) {
          const nextSettings = { ...effectiveLocalSettings, taskLists: migratedLocal.taskLists };
          settingsRef.current = nextSettings;
          setSettings(nextSettings);
          saveCachedTaskLists(migratedLocal.taskLists, user?.id);
          saveSettings(nextSettings).catch(() => { });
        } else {
          saveCachedTaskLists(migratedLocal.taskLists, user?.id);
        }
      }
    } catch (err: unknown) {
      logSafeError('Bootstrap User Data', err);
      const msg = formatSafeErrorMessage(err, 'Failed to load user data');
      setError(msg);
      setSyncStatus('error');
    } finally {
      if (!options?.silent) {
        setIsLoading(false);
      }
    }
  }, [user, isConfigured, authIsLoading]);

  const resyncFromCloud = useCallback(async () => {
    if (authIsLoading || isResyncingRef.current) return;
    isResyncingRef.current = true;
    try {
      // Flush offline mutations first so pending note edits, deletes & settings reach cloud before snapshot fetch
      await flushSyncQueue().catch(() => { });
      await loadUserData({ silent: true, forceMigration: true });
      if (typeof window !== 'undefined') {
        window.dispatchEvent(new CustomEvent('orbit:online-resync'));
      }
    } finally {
      isResyncingRef.current = false;
    }
  }, [authIsLoading, loadUserData]);

  // Listen to browser online / offline events and auto-resync when connectivity returns
  useEffect(() => {
    if (typeof window === 'undefined') return;

    const handleOffline = () => {
      isOnlineRef.current = false;
      setIsOnline(false);
      setSyncStatus('offline');
    };

    const handleOnline = () => {
      isOnlineRef.current = true;
      setIsOnline(true);
      if (!authIsLoading) {
        void resyncFromCloud();
      }
    };

    window.addEventListener('offline', handleOffline);
    window.addEventListener('online', handleOnline);
    return () => {
      window.removeEventListener('offline', handleOffline);
      window.removeEventListener('online', handleOnline);
    };
  }, [authIsLoading, resyncFromCloud]);

  // Listen to BroadcastChannel('lifeos-sync') + window storage fallback across open browser tabs
  const refreshTasksFromRemoteOrLocal = useCallback(async () => {
    const freshTasks =
      user && isConfigured && isOnlineRef.current
        ? await fetchUserTasks(user.id)
        : await getAllTasks();
    allTasksRef.current = freshTasks;
    setAllTasks(freshTasks);
    if (typeof window !== 'undefined') {
      window.dispatchEvent(new CustomEvent('orbit:online-resync'));
    }
  }, [user, isConfigured]);

  const refreshNotesFromRemoteOrLocal = useCallback(async () => {
    try {
      if (user && isConfigured && isOnlineRef.current) {
        const [freshNotes, pendingQueue, cachedLocal] = await Promise.all([
          fetchUserNotes(user.id),
          getSyncQueueRecords().catch(() => []),
          getAllNotes().catch(() => []),
        ]);
        const scopedLocal = cachedLocal.filter((n) => !n.userId || n.userId === user.id);
        const { merged } = mergeCloudNotesWithLocalPending(freshNotes, scopedLocal, pendingQueue);
        setAllNotes(merged);
        setNotesError(null);
        replaceAllNotes(merged).catch(() => saveNotesBatch(merged).catch(() => { }));
      } else {
        const localNotes = await getAllNotes();
        setAllNotes(user?.id ? localNotes.filter((n) => !n.userId || n.userId === user.id) : localNotes);
        setNotesError(null);
      }
    } catch (err: unknown) {
      logSafeError('Refresh Notes', err);
      const cached = await getAllNotes().catch(() => []);
      if (cached.length > 0) {
        setAllNotes(user?.id ? cached.filter((n) => !n.userId || n.userId === user.id) : cached);
      }
      setNotesError(formatSafeErrorMessage(err, 'Unable to sync notes right now.'));
    }
  }, [user, isConfigured]);

  const retryNotesSync = useCallback(async () => {
    await refreshNotesFromRemoteOrLocal();
  }, [refreshNotesFromRemoteOrLocal]);

  const refreshSchedulesFromRemoteOrLocal = useCallback(async () => {
    const freshSchedules =
      user && isConfigured && isOnlineRef.current
        ? await fetchUserSchedules(user.id)
        : await getAllSchedules();
    setSchedules(freshSchedules);
  }, [user, isConfigured]);

  const refreshSettingsFromRemoteOrLocal = useCallback(async () => {
    const freshSettings =
      user && isConfigured && isOnlineRef.current
        ? (await fetchUserSettings(user.id)).settings
        : await getSettings();
    if (freshSettings) {
      settingsRef.current = freshSettings;
      setSettings(freshSettings);
      applyTheme(freshSettings.theme, freshSettings.appearance);
    }
  }, [user, isConfigured]);

  const crossTabMessageHandlerRef = useRef<(msg: MultiTabSyncMessage) => void>(() => { });

  useEffect(() => {
    let flushTimer: ReturnType<typeof setTimeout> | null = null;
    const pendingScopes = new Set<MultiTabSyncScope>();

    const flushPendingRefreshes = async () => {
      const scopes = new Set(pendingScopes);
      pendingScopes.clear();

      if (scopes.has('all')) {
        try {
          if (user && isConfigured && isOnlineRef.current) {
            await loadUserData({ silent: true });
          } else {
            const [t, sc, nt, ms, ps, dr, s, comm] = await Promise.all([
              getAllTasks(),
              getAllSchedules(),
              getAllNotes(),
              getAllMilestones(),
              getAllProjects(),
              getAllDailyRecords(),
              getSettings(),
              fetchUserCommunicationSessions(user?.id || ''),
            ]);
            allTasksRef.current = t;
            setAllTasks(t);
            setSchedules(sc);
            setAllNotes(nt);
            setMilestones(ms);
            setProjects(ps);
            setDailyRecords(dr);
            setCommunicationSessions(comm);
            if (s) {
              settingsRef.current = s;
              setSettings(s);
              applyTheme(s.theme, s.appearance);
            }
          }
          if (typeof window !== 'undefined') {
            window.dispatchEvent(new CustomEvent('orbit:online-resync'));
          }
        } catch (err) {
          logSafeError('Cross-tab full refresh', err);
        }
        return;
      }

      const jobs: Promise<void>[] = [];
      if (scopes.has('tasks')) {
        jobs.push(refreshTasksFromRemoteOrLocal());
      }
      if (scopes.has('notes')) {
        jobs.push(refreshNotesFromRemoteOrLocal());
      }
      if (scopes.has('schedules')) {
        jobs.push(refreshSchedulesFromRemoteOrLocal());
      }
      if (scopes.has('settings')) {
        jobs.push(refreshSettingsFromRemoteOrLocal());
      }

      if (jobs.length > 0) {
        const settled = await Promise.allSettled(jobs);
        for (const item of settled) {
          if (item.status === 'rejected') {
            logSafeError('Cross-tab scoped refresh', item.reason);
          }
        }
      }
    };

    crossTabMessageHandlerRef.current = (msg: MultiTabSyncMessage) => {
      if ((msg.userId ?? null) !== (user?.id ?? null)) return;

      if (msg.settings) {
        settingsRef.current = msg.settings;
        setSettings(msg.settings);
        applyTheme(msg.settings.theme, msg.settings.appearance);
        saveSettings(msg.settings).catch(() => { });
        if (msg.scope === 'settings') {
          return;
        }
      }

      pendingScopes.add(msg.scope);
      if (flushTimer) clearTimeout(flushTimer);
      flushTimer = setTimeout(() => {
        flushTimer = null;
        void flushPendingRefreshes();
      }, 60);
    };

    return () => {
      if (flushTimer) clearTimeout(flushTimer);
      pendingScopes.clear();
    };
  }, [
    user,
    isConfigured,
    loadUserData,
    refreshTasksFromRemoteOrLocal,
    refreshNotesFromRemoteOrLocal,
    refreshSchedulesFromRemoteOrLocal,
    refreshSettingsFromRemoteOrLocal,
  ]);

  useEffect(() => {
    const bridge = createMultiTabSyncBridge(tabIdRef.current, (msg) => {
      crossTabMessageHandlerRef.current(msg);
    });
    syncBridgeRef.current = bridge;

    return () => {
      bridge.close();
      if (syncBridgeRef.current === bridge) {
        syncBridgeRef.current = null;
      }
    };
  }, []);

  // Guard: clear state immediately when user identity changes to prevent cross-account flash
  useEffect(() => {
    const prevId = prevUserIdRef.current;
    const currentId = user?.id ?? null;

    if (prevId !== undefined && prevId !== currentId) {
      clearNotePreviewCache();
      clearAllUnlockedNoteSessions();
      if (prevId && currentId) {
        // Switching accounts: clear prior user's local IndexedDB/cache data immediately
        void clearAllUserLocalData({ preserveAuthTokens: true });
      }
      setAllTasks([]);
      setSchedules([]);
      setAllNotes([]);
      setNotesError(null);
      setUploads([]);
      setCommunicationSessions([]);
      setProjects([]);
      setMilestones([]);
      setDailyRecords([]);
      setSyncStatus('synced');
      setError(null);
    }
    prevUserIdRef.current = currentId;
  }, [user]);

  useEffect(() => {
    if (!authIsLoading) {
      queueMicrotask(() => {
        loadUserData();
      });
    }
  }, [loadUserData, authIsLoading]);

  // ── Multi-Module Realtime Subscriptions for Authenticated User ───────────
  useEffect(() => {
    if (!user || !isConfigured || authIsLoading) return;

    const unsubs: (() => void)[] = [];

    // 1. Tasks Realtime
    unsubs.push(
      subscribeToUserTasks(user.id, () => {
        fetchUserTasks(user.id)
          .then((fresh) => {
            const reconciled = reconcileDailyRoutinesForDate(fresh, taskListsRef.current, today());
            allTasksRef.current = reconciled.tasks;
            setAllTasks(reconciled.tasks);
            setSyncStatus('synced');
          })
          .catch((err) => logSafeError('Realtime refresh tasks', err));
      })
    );

    // 2. Schedules Realtime
    unsubs.push(
      subscribeToUserSchedules(user.id, () => {
        fetchUserSchedules(user.id)
          .then((fresh) => {
            setSchedules(fresh);
            setSyncStatus('synced');
          })
          .catch((err) => logSafeError('Realtime refresh schedules', err));
      })
    );

    // 3. Notes Realtime
    unsubs.push(
      subscribeToUserNotes(user.id, () => {
        Promise.all([
          fetchUserNotes(user.id),
          getSyncQueueRecords().catch(() => []),
          getAllNotes().catch(() => []),
        ])
          .then(([fresh, pendingQueue, cachedLocal]) => {
            const scopedLocal = cachedLocal.filter((n) => !n.userId || n.userId === user.id);
            const { merged } = mergeCloudNotesWithLocalPending(fresh, scopedLocal, pendingQueue);
            setAllNotes(merged);
            setNotesError(null);
            replaceAllNotes(merged).catch(() => saveNotesBatch(merged).catch(() => { }));
            setSyncStatus(pendingQueue.some((r) => r.entityType === 'notes') ? 'offline' : 'synced');
          })
          .catch((err) => logSafeError('Realtime refresh notes', err));
      })
    );

    // 4. Projects Realtime
    unsubs.push(
      subscribeToUserProjects(user.id, () => {
        fetchUserProjects(user.id)
          .then((res) => {
            setProjects(res.projects);
            setSyncStatus('synced');
          })
          .catch((err) => logSafeError('Realtime refresh projects', err));
      })
    );

    // 5. Milestones Realtime
    unsubs.push(
      subscribeToUserMilestones(user.id, () => {
        fetchUserMilestones(user.id)
          .then((res) => {
            setMilestones(res.milestones);
            setSyncStatus('synced');
          })
          .catch((err) => logSafeError('Realtime refresh milestones', err));
      })
    );

    // 6. Daily Records Realtime
    unsubs.push(
      subscribeToUserDailyRecords(user.id, () => {
        fetchUserDailyRecords(user.id)
          .then((res) => {
            setDailyRecords(res.records);
            setSyncStatus('synced');
          })
          .catch((err) => logSafeError('Realtime refresh daily records', err));
      })
    );

    // 7. Settings Realtime
    unsubs.push(
      subscribeToUserSettings(user.id, (freshSettings) => {
        setSettings(freshSettings);
        applyTheme(freshSettings.theme, freshSettings.appearance);
      })
    );

    return () => {
      unsubs.forEach((u) => u());
    };
  }, [user, isConfigured, authIsLoading]);

  // ── Auto-Sync on Tab Focus & Mobile App Resume ───────────────────────────
  useEffect(() => {
    if (!user || !isConfigured || authIsLoading) return;

    let debounceTimer: ReturnType<typeof setTimeout> | null = null;
    const handleResume = () => {
      if (document.visibilityState === 'visible') {
        if (debounceTimer) clearTimeout(debounceTimer);
        debounceTimer = setTimeout(() => {
          loadUserData();
        }, 300);
      }
    };

    document.addEventListener('visibilitychange', handleResume);
    window.addEventListener('focus', handleResume);

    return () => {
      if (debounceTimer) clearTimeout(debounceTimer);
      document.removeEventListener('visibilitychange', handleResume);
      window.removeEventListener('focus', handleResume);
    };
  }, [user, isConfigured, authIsLoading, loadUserData]);

  // ── Settings & Customization ─────────────────────────────────────────────
  const updateSettings = useCallback(
    async (partial: Partial<AppSettings>) => {
      const next = { ...settingsRef.current, ...partial };
      settingsRef.current = next;
      setSettings(next);
      if (partial.taskLists) {
        saveCachedTaskLists(partial.taskLists, user?.id);
      }
      applyTheme(next.theme, next.appearance);
      // Always persist locally first so offline changes (folders, collections, templates, views) survive reloads
      await saveSettings(next).catch(() => { });
      if (user && isConfigured) {
        const canPushOnline =
          isOnlineRef.current && (typeof navigator === 'undefined' || navigator.onLine);
        if (canPushOnline) {
          saveCloudSettings(next, user.id)
            .then(() => {
              void deleteSyncQueueRecord(`settings:${user.id}`).catch(() => { });
            })
            .catch((err) => {
              logSafeError('saveCloudSettings', err);
              void enqueueSyncMutation({
                entityType: 'settings',
                entityId: user.id,
                operation: 'upsert',
                payload: { value: next, userId: user.id },
                updatedAt: nowISO(),
              });
            });
        } else {
          void enqueueSyncMutation({
            entityType: 'settings',
            entityId: user.id,
            operation: 'upsert',
            payload: { value: next, userId: user.id },
            updatedAt: nowISO(),
          });
        }
      }
      broadcastSync('settings', { settings: next });
    },
    [user, isConfigured, broadcastSync]
  );

  const customLifeAreas = useMemo(() => {
    return settings.lifeAreas && settings.lifeAreas.length > 0
      ? settings.lifeAreas
      : DEFAULT_LIFE_AREAS;
  }, [settings.lifeAreas]);

  const updateLifeAreas = useCallback(
    async (areas: CustomLifeArea[]) => {
      const weights: Record<string, number> = {};
      for (const a of areas) {
        weights[a.id] = a.weight;
      }
      await updateSettings({ lifeAreas: areas, lifeAreaWeights: weights as any });
    },
    [updateSettings]
  );

  const restoreDefaultLifeAreas = useCallback(async () => {
    const defaultWeights = {
      technical: 50,
      communication: 15,
      career: 15,
      creativity: 10,
      health: 10,
    };
    await updateSettings({ lifeAreas: DEFAULT_LIFE_AREAS, lifeAreaWeights: defaultWeights });
  }, [updateSettings]);

  const updateAppearance = useCallback(
    async (partial: Partial<AppearanceSettings>) => {
      const nextAppearance: AppearanceSettings = {
        ...(settingsRef.current.appearance || DEFAULT_APPEARANCE),
        ...partial,
      };
      await updateSettings({ appearance: nextAppearance, theme: nextAppearance.theme });
    },
    [updateSettings]
  );

  // ── Tasks Operations (with Optimistic UI + Server Rollback) ──────────────
  const addTask = useCallback(
    async (taskData: Omit<Task, 'id' | 'createdAt' | 'updatedAt'>): Promise<Task> => {
      setError(null);

      const assigned = taskData.scheduledDate || taskData.targetDate || taskData.dueDate || today();
      const startTime = taskData.startTime !== undefined ? taskData.startTime : taskData.plannedStartTime;
      const star = Boolean(taskData.starred ?? taskData.isStarred);
      const normalizedSubs = normalizeSubtasks({
        subtasks: taskData.subtasks,
        inlineSubtasks: taskData.inlineSubtasks,
      });
      const resolvedListId = resolveDefaultListIdForTask(taskData, taskListsRef.current);
      const enrichedData = {
        ...taskData,
        listId: resolvedListId,
        starred: star,
        isStarred: star,
        subtasks: normalizedSubs,
        inlineSubtasks: normalizedSubs.map(({ id, title, completed }) => ({ id, title, completed })),
        dueDate: assigned,
        targetDate: assigned,
        scheduledDate: assigned,
        lastResetDate:
          taskData.isRoutine || taskData.recurring === 'daily'
            ? taskData.lastResetDate || assigned
            : taskData.lastResetDate,
        startTime: startTime,
        plannedStartTime: startTime,
      };

      // Create a UUID up front so the optimistic local item and cloud row
      // share the same primary key. This makes retries and cross-tab sync
      // idempotent while keeping capture interactions off the network path.
      const timestamp = nowISO();
      const task: Task = {
        ...enrichedData,
        id: typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
          ? crypto.randomUUID()
          : `task-${Date.now()}-${nanoid(8)}`,
        createdAt: timestamp,
        updatedAt: timestamp,
        // New missions must be visible at the top even in manual-order views.
        order: taskData.order ?? taskData.orderIndex ?? nextTopOrderIndex(allTasksRef.current, taskData),
        orderIndex: taskData.orderIndex ?? taskData.order ?? nextTopOrderIndex(allTasksRef.current, taskData),
      };

      // Optimistic state is deliberately synchronous: the caller can close
      // its UI immediately, while IndexedDB and Supabase finish in the background.
      allTasksRef.current = [task, ...allTasksRef.current];
      setAllTasks((prev) => [task, ...prev]);
      setSyncStatus(user && isConfigured ? 'syncing' : 'offline');
      if (user?.id) {
        void enqueueSyncMutation({ entityType: task.isRoutine ? 'daily_routines' : 'tasks', entityId: task.id, operation: 'upsert', payload: { value: task, userId: user.id }, updatedAt: task.updatedAt })
          .then(() => { if (navigator.onLine) return flushSyncQueue(); });
      }

      void (async () => {
        try {
          await saveTask(task);
        } catch (err) {
          allTasksRef.current = allTasksRef.current.filter((item) => item.id !== task.id);
          setAllTasks((prev) => prev.filter((item) => item.id !== task.id));
          setSyncStatus('error');
          const msg = formatSafeErrorMessage(err, 'Failed to save task locally');
          setError(msg);
          notifyErrorToast(msg);
          return;
        }

        if (user && isConfigured) {
          try {
            const savedTask = await createCloudTask(task, user.id);
            const fullSaved: Task = {
              ...savedTask,
              targetDate: savedTask.targetDate || savedTask.dueDate || assigned,
              dueDate: savedTask.dueDate || assigned,
            };
            allTasksRef.current = allTasksRef.current.map((item) =>
              item.id === task.id ? fullSaved : item
            );
            setAllTasks((prev) => prev.map((item) => (item.id === task.id ? fullSaved : item)));
            await saveTask(fullSaved).catch(() => {});
            setSyncStatus('synced');
          } catch (err) {
            // The local record is durable, so retain it and let normal resync
            // recover cloud persistence when connectivity returns.
            logSafeError('Create Task (queued for resync)', err);
            setSyncStatus('offline');
          }
        }
        broadcastSync('tasks');
      })();

      return task;
    },
    [user, isConfigured, broadcastSync]
  );

  const updateTask = useCallback(
    async (task: Task) => {
      const assigned = task.scheduledDate || task.targetDate || task.dueDate || today();
      const startTime = task.startTime !== undefined ? task.startTime : task.plannedStartTime;
      const star = isTaskStarred(task);
      const normalizedSubs = normalizeSubtasks(task);
      const resolvedListId = resolveDefaultListIdForTask(task, taskListsRef.current);
      const updated: Task = {
        ...task,
        listId: resolvedListId,
        starred: star,
        isStarred: star,
        subtasks: normalizedSubs,
        inlineSubtasks: normalizedSubs.map(({ id, title, completed }) => ({ id, title, completed })),
        targetDate: assigned,
        dueDate: assigned,
        scheduledDate: assigned,
        startTime: startTime,
        plannedStartTime: startTime,
        updatedAt: nowISO(),
      };

      // Optimistic state update
      allTasksRef.current = allTasksRef.current.map((t) => (t.id === task.id ? updated : t));
      setAllTasks((prev) => prev.map((t) => (t.id === task.id ? updated : t)));
      setSyncStatus('syncing');
      if (user?.id) {
        void enqueueSyncMutation({ entityType: updated.isRoutine ? 'daily_routines' : 'tasks', entityId: updated.id, operation: 'upsert', payload: { value: updated, userId: user.id }, updatedAt: updated.updatedAt })
          .then(() => { if (navigator.onLine) return flushSyncQueue(); });
      }

      if (user && isConfigured) {
        try {
          const saved = await updateCloudTask(updated, user.id);
          allTasksRef.current = allTasksRef.current.map((t) => (t.id === task.id ? saved : t));
          setAllTasks((prev) => prev.map((t) => (t.id === task.id ? saved : t)));
          await saveTask(saved).catch(() => { });
          setSyncStatus('synced');
          broadcastSync('tasks');
        } catch (err: unknown) {
          logSafeError('Update Task (falling back to offline persistence)', err);
          // Persist the updated task locally so user work is NEVER lost!
          await saveTask(updated).catch(() => { });
          setSyncStatus('offline');
          broadcastSync('tasks');
        }
      } else {
        await saveTask(updated);
        setSyncStatus('offline');
        broadcastSync('tasks');
      }
    },
    [user, isConfigured, broadcastSync]
  );

  const batchUpdateTasks = useCallback(
    async (updatedTasks: Task[]) => {
      if (updatedTasks.length === 0) return;

      const updatedMap = new Map(updatedTasks.map((t) => [t.id, t]));

      // Single synchronous React state update for instant UI responsiveness
      setAllTasks((prev) =>
        prev.map((t) => (updatedMap.has(t.id) ? updatedMap.get(t.id)! : t))
      );

      // Save all updated tasks locally in a single IndexedDB transaction
      await saveTasksBatch(updatedTasks);

      // Sync to cloud in batched chunked upsert (eliminates N+1 PATCH roundtrips)
      if (user && isConfigured) {
        try {
          setSyncStatus('syncing');
          await batchUpsertCloudTasks(updatedTasks, user.id);
          setSyncStatus('synced');
        } catch {
          setSyncStatus('offline');
        }
      } else {
        setSyncStatus('offline');
      }
      broadcastSync('tasks');
    },
    [user, isConfigured, broadcastSync]
  );

  const completeTask = useCallback(
    async (id: string, forcedCompleted?: boolean) => {
      const current = allTasksRef.current.find((t) => t.id === id);
      if (!current) return;

      const isCompleted = current.status === 'completed';
      const newCompleted = forcedCompleted !== undefined ? forcedCompleted : !isCompleted;
      const newStatus = newCompleted ? 'completed' : 'not-started';
      const isRoutine = Boolean(current.isRoutine || (current.recurring && current.recurring !== 'none') || taskListsRef.current.some((list) => list.id === current.listId && list.isRoutineList));
      const completedTime = newCompleted ? nowISO() : undefined;
      const updated: Task = {
        ...current,
        status: newStatus,
        isDeleted: newCompleted ? true : current.isDeleted,
        deletedAt: newCompleted ? completedTime : current.deletedAt,
        completedAt: completedTime,
        lastCompletedDate: isRoutine ? (newCompleted ? today() : undefined) : current.lastCompletedDate,
        updatedAt: nowISO(),
        // Reopened work returns straight to the active section's first slot.
        order: newCompleted ? current.order : nextTopOrderIndex(allTasksRef.current, current),
        orderIndex: newCompleted ? current.orderIndex : nextTopOrderIndex(allTasksRef.current, current),
      };

      try {
        await updateTask(updated);
      } catch {
        // Rollback and error display are already handled inside updateTask
      }
    },
    [updateTask]
  );

  const rescheduleTask = useCallback(
    async (id: string, newDate: string) => {
      const current = allTasksRef.current.find((t) => t.id === id);
      if (!current) return;

      const updated: Task = {
        ...current,
        status: 'rescheduled',
        rescheduledFrom: current.dueDate,
        rescheduledTo: newDate,
        dueDate: newDate,
        updatedAt: nowISO(),
      };

      try {
        await updateTask(updated);
      } catch {
        // Rollback and error handled in updateTask
      }
    },
    [updateTask]
  );

  // Soft Delete: Move task and all its subtasks to Recycle Bin
  const removeTask = useCallback(
    async (id: string) => {
      const snapshotTasks = allTasksRef.current;
      const descendantIds = getAllDescendantIds(id, snapshotTasks);
      const allIdsToDelete = new Set([id, ...descendantIds]);
      const deletionTime = nowISO();

      // Optimistic update
      let prevSnapshot: Task[] = [];
      setAllTasks((prev) => {
        prevSnapshot = prev;
        const next = prev.map((t) =>
          allIdsToDelete.has(t.id)
            ? { ...t, isDeleted: true, deletedAt: deletionTime, updatedAt: deletionTime }
            : t
        );
        allTasksRef.current = next;
        return next;
      });
      setSyncStatus('syncing');

      const deletedBatch: Task[] = snapshotTasks
        .filter((t) => allIdsToDelete.has(t.id))
        .map((item) => ({
          ...item,
          isDeleted: true,
          deletedAt: deletionTime,
          updatedAt: deletionTime,
        }));

      if (user?.id) {
        for (const item of deletedBatch) {
          void enqueueSyncMutation({
            entityType: item.isRoutine ? 'daily_routines' : 'tasks',
            entityId: item.id,
            operation: 'delete',
            payload: { value: item, userId: user.id },
            updatedAt: deletionTime,
          });
        }
        if (navigator.onLine) void flushSyncQueue();
      }

      if (user && isConfigured) {
        try {
          await softDeleteCloudTasks(Array.from(allIdsToDelete), user.id, deletionTime);
          await saveTasksBatch(deletedBatch).catch(() => { });
          setSyncStatus('synced');
          broadcastSync('tasks');
        } catch (err: unknown) {
          allTasksRef.current = prevSnapshot;
          setAllTasks(prevSnapshot);
          setSyncStatus('error');
          logSafeError('Delete Task', err);
          const msg = formatSafeErrorMessage(err, 'Failed to move task to Recycle Bin');
          setError(msg);
          throw err;
        }
      } else {
        await saveTasksBatch(deletedBatch);
        setSyncStatus('offline');
        broadcastSync('tasks');
      }
    },
    [user, isConfigured, broadcastSync]
  );

  // Restore: Move task and all its subtasks back to active tasks (optionally reverting completion status)
  const restoreTask = useCallback(
    async (id: string, options?: { revertCompletion?: boolean }) => {
      const snapshotTasks = allTasksRef.current;
      const target = snapshotTasks.find((t) => t.id === id);
      if (!target) return;

      const descendantIds = getAllDescendantIds(id, snapshotTasks);
      const allIdsToRestore = new Set([id, ...descendantIds]);
      const revertCompletion = Boolean(options?.revertCompletion);

      // Check if parent is active or still in recycle bin; if parent is deleted, re-parent to top level
      const activeParent = target.parentId
        ? snapshotTasks.find((t) => t.id === target.parentId && !t.isDeleted)
        : null;
      const shouldReparentRoot = Boolean(target.parentId && !activeParent);

      const restoreTime = nowISO();
      const restorePayloads: { id: string; parentId?: string | null }[] = [];
      allIdsToRestore.forEach((tId) => {
        if (tId === id && shouldReparentRoot) {
          restorePayloads.push({ id: tId, parentId: null });
        } else {
          restorePayloads.push({ id: tId });
        }
      });

      let prevSnapshot: Task[] = [];
      setAllTasks((prev) => {
        prevSnapshot = prev;
        const next = prev.map((t) => {
          if (allIdsToRestore.has(t.id)) {
            const shouldReopen = revertCompletion && t.id === id;
            return {
              ...t,
              isDeleted: false,
              deletedAt: undefined,
              status: shouldReopen ? ('not-started' as const) : t.status,
              completedAt: shouldReopen ? undefined : t.completedAt,
              parentId: t.id === id && shouldReparentRoot ? null : t.parentId,
              updatedAt: restoreTime,
            };
          }
          return t;
        });
        allTasksRef.current = next;
        return next;
      });
      setSyncStatus('syncing');

      if (user && isConfigured) {
        try {
          await restoreCloudTasks(restorePayloads, user.id);
          if (revertCompletion) {
            await updateCloudTask(
              {
                ...target,
                isDeleted: false,
                deletedAt: undefined,
                status: 'not-started',
                completedAt: undefined,
                parentId: shouldReparentRoot ? null : target.parentId,
                updatedAt: restoreTime,
              },
              user.id
            );
          }
          setSyncStatus('synced');
          broadcastSync('tasks');
        } catch (err: unknown) {
          allTasksRef.current = prevSnapshot;
          setAllTasks(prevSnapshot);
          setSyncStatus('error');
          logSafeError('Restore Task', err);
          const msg = formatSafeErrorMessage(err, 'Failed to restore task');
          setError(msg);
          throw err;
        }
      } else {
        const snapshotMap = new Map(snapshotTasks.map((t) => [t.id, t]));
        const restoredBatch: Task[] = [];
        for (const item of restorePayloads) {
          const found = snapshotMap.get(item.id);
          if (found) {
            const shouldReopen = revertCompletion && found.id === id;
            restoredBatch.push({
              ...found,
              isDeleted: false,
              deletedAt: undefined,
              status: shouldReopen ? 'not-started' : found.status,
              completedAt: shouldReopen ? undefined : found.completedAt,
              parentId: item.parentId !== undefined ? item.parentId : found.parentId,
              updatedAt: restoreTime,
            });
          }
        }
        await saveTasksBatch(restoredBatch);
        setSyncStatus('offline');
        broadcastSync('tasks');
      }
    },
    [user, isConfigured, broadcastSync]
  );

  // Auto-dismiss Recycle Bin Undo Toast after 4 seconds
  useEffect(() => {
    if (!recycleUndoToast) return;
    const timerId = window.setTimeout(() => {
      setRecycleUndoToast(null);
    }, 4000);
    return () => window.clearTimeout(timerId);
  }, [recycleUndoToast]);

  const showRecycleUndoToast = useCallback(
    (payload: {
      taskId: string;
      title: string;
      revertCompletion?: boolean;
      occurrenceDate?: string;
    }) => {
      setRecycleUndoToast({
        taskId: payload.taskId,
        title: payload.title,
        revertCompletion: Boolean(payload.revertCompletion),
        occurrenceDate: payload.occurrenceDate,
        key: Date.now() + Math.random(),
      });
    },
    []
  );

  const dismissRecycleUndoToast = useCallback(() => {
    setRecycleUndoToast(null);
  }, []);

  const undoRecycleUndoToast = useCallback(async () => {
    const currentToast = recycleUndoToast;
    if (!currentToast) return;
    setRecycleUndoToast(null);

    try {
      if (currentToast.occurrenceDate && currentToast.revertCompletion) {
        const effectiveUid = user?.id || 'guest';
        await upsertTaskCompletion(effectiveUid, currentToast.taskId, currentToast.occurrenceDate, false);
        if (typeof window !== 'undefined') {
          window.dispatchEvent(
            new CustomEvent('orbit:task-restored', {
              detail: { taskId: currentToast.taskId, occurrenceDate: currentToast.occurrenceDate },
            })
          );
        }
      }
      await restoreTask(currentToast.taskId, {
        revertCompletion: currentToast.revertCompletion,
      });
    } catch (err: unknown) {
      logSafeError('Undo Task Recycle Bin', err);
    }
  }, [recycleUndoToast, restoreTask, user]);

  // Permanent Delete: Hard delete task and all its subtasks
  const permanentDeleteTask = useCallback(
    async (id: string) => {
      const descendantIds = getAllDescendantIds(id, allTasks);
      const allIdsToDelete = new Set([id, ...descendantIds]);
      const idList = Array.from(allIdsToDelete);

      let prevSnapshot: Task[] = [];
      setAllTasks((prev) => {
        prevSnapshot = prev;
        return prev.filter((t) => !allIdsToDelete.has(t.id));
      });
      setSyncStatus('syncing');

      if (user && isConfigured) {
        try {
          await permanentDeleteCloudTasks(idList, user.id);
          await deleteTasksBatch(idList).catch(() => { });
          setSyncStatus('synced');
          broadcastSync('tasks');
        } catch (err: unknown) {
          setAllTasks(prevSnapshot);
          setSyncStatus('error');
          logSafeError('Permanent Delete Task', err);
          const msg = formatSafeErrorMessage(err, 'Failed to permanently delete task');
          setError(msg);
          throw err;
        }
      } else {
        await deleteTasksBatch(idList);
        setSyncStatus('offline');
        broadcastSync('tasks');
      }
    },
    [user, isConfigured, allTasks, broadcastSync]
  );

  // Empty Recycle Bin: Permanently delete all soft-deleted tasks for the authenticated user
  const emptyRecycleBin = useCallback(async () => {
    const deletedIds = allTasks.filter((t) => Boolean(t.isDeleted)).map((t) => t.id);
    if (deletedIds.length === 0) return;

    let prevSnapshot: Task[] = [];
    setAllTasks((prev) => {
      prevSnapshot = prev;
      return prev.filter((t) => !t.isDeleted);
    });
    setSyncStatus('syncing');

    if (user && isConfigured) {
      try {
        await emptyCloudRecycleBin(user.id);
        await deleteTasksBatch(deletedIds).catch(() => { });
        setSyncStatus('synced');
        broadcastSync('tasks');
      } catch (err: unknown) {
        setAllTasks(prevSnapshot);
        setSyncStatus('error');
        logSafeError('Empty Recycle Bin', err);
        const msg = formatSafeErrorMessage(err, 'Failed to empty Recycle Bin');
        setError(msg);
        throw err;
      }
    } else {
      await deleteTasksBatch(deletedIds);
      setSyncStatus('offline');
      broadcastSync('tasks');
    }
  }, [user, isConfigured, allTasks, broadcastSync]);

  const reorderTasks = useCallback(
    async (updates: { id: string; orderIndex: number; order?: number }[]) => {
      if (updates.length === 0) return;
      const orderMap = new Map(updates.map((u) => [u.id, u.orderIndex]));

      // Optimistic update
      let prevSnapshot: Task[] = [];
      let optimisticReordered: Task[] = [];
      setAllTasks((prev) => {
        prevSnapshot = prev;
        const next = prev.map((t) => {
          if (orderMap.has(t.id)) {
            const order = orderMap.get(t.id)!;
            return { ...t, order, orderIndex: order, updatedAt: nowISO() };
          }
          return t;
        });
        optimisticReordered = next.filter((task) => orderMap.has(task.id));
        allTasksRef.current = next;
        return next;
      });
      setSyncStatus('syncing');
      // IndexedDB is the durable source for guest/offline and cross-tab reloads.
      await saveTasksBatch(optimisticReordered);

      if (user && isConfigured) {
        try {
          await updateCloudTaskOrder(updates, user.id);
          setSyncStatus('synced');
          broadcastSync('tasks');
        } catch (err: unknown) {
          setAllTasks(prevSnapshot);
          setSyncStatus('error');
          logSafeError('Reorder Tasks', err);
          const msg = formatSafeErrorMessage(err, 'Failed to update task order');
          setError(msg);
          throw err;
        }
      } else {
        const reorderTime = nowISO();
        const taskMap = new Map(allTasks.map((t) => [t.id, t]));
        const reorderedBatch: Task[] = [];
        for (const u of updates) {
          const item = taskMap.get(u.id);
          if (item) {
            reorderedBatch.push({ ...item, order: u.order ?? u.orderIndex, orderIndex: u.orderIndex, updatedAt: reorderTime });
          }
        }
        await saveTasksBatch(reorderedBatch);
        setSyncStatus('offline');
        broadcastSync('tasks');
      }
    },
    [user, isConfigured, allTasks, broadcastSync]
  );

  const loadStarterPack = useCallback(async () => {
    if (user && isConfigured) {
      setSyncStatus('syncing');
      try {
        const seeded = await seedStarterTasks(user.id);
        setAllTasks((prev) => [...seeded, ...prev]);
        setSyncStatus('synced');
        broadcastSync('tasks');
      } catch (err: unknown) {
        setSyncStatus('error');
        logSafeError('Load Starter Pack', err);
        const msg = formatSafeErrorMessage(err, 'Failed to load starter pack');
        setError(msg);
      }
    } else {
      // Local seed in one batch transaction
      const seedNow = nowISO();
      const localSeeded: Task[] = STARTER_TASKS.map((st) => ({
        ...st,
        id: nanoid(),
        createdAt: seedNow,
        updatedAt: seedNow,
      }));
      await saveTasksBatch(localSeeded);
      setAllTasks((prev) => [...localSeeded, ...prev]);
      broadcastSync('tasks');
    }
  }, [user, isConfigured, broadcastSync]);

  const moveTaskArea = useCallback(
    async (taskId: string, targetArea: LifeArea) => {
      const task = allTasks.find((t) => t.id === taskId);
      if (!task) return;
      const updated: Task = {
        ...task,
        lifeArea: targetArea,
        updatedAt: nowISO(),
      };
      await updateTask(updated);
    },
    [allTasks, updateTask]
  );

  const assignTask = useCallback(
    async (
      taskId: string,
      updates: {
        lifeArea?: LifeArea;
        roadmapMonth?: number | null;
        projectId?: string | null;
        dueDate?: string;
        priority?: TaskPriority;
      }
    ) => {
      const task = allTasks.find((t) => t.id === taskId);
      if (!task) return;
      const updated: Task = {
        ...task,
        ...(updates.lifeArea !== undefined ? { lifeArea: updates.lifeArea } : {}),
        ...(updates.roadmapMonth !== undefined ? { roadmapMonth: updates.roadmapMonth ?? undefined } : {}),
        ...(updates.projectId !== undefined ? { projectId: updates.projectId ?? undefined } : {}),
        ...(updates.dueDate !== undefined ? { dueDate: updates.dueDate } : {}),
        ...(updates.priority !== undefined ? { priority: updates.priority } : {}),
        updatedAt: nowISO(),
      };
      await updateTask(updated);
    },
    [allTasks, updateTask]
  );

  const rescheduleAllOverdueTasks = useCallback(
    async (newDate: string): Promise<{ count: number }> => {
      const todayStr = today();
      const toReschedule = allTasks.filter(
        (t) => !t.isDeleted && t.dueDate < todayStr && t.status !== 'completed' && t.status !== 'rescheduled'
      );

      if (toReschedule.length === 0) return { count: 0 };

      const updateTime = nowISO();
      const updatedBatch: Task[] = toReschedule.map((task) => ({
        ...task,
        dueDate: newDate,
        status: 'rescheduled',
        rescheduledFrom: task.dueDate,
        rescheduledTo: newDate,
        updatedAt: updateTime,
      }));
      await batchUpdateTasks(updatedBatch);
      return { count: toReschedule.length };
    },
    [allTasks, batchUpdateTasks]
  );

  // ── Multi-List Board CRUD ──────────────────────────────────────────────
  const persistTaskListsUpdate = useCallback(
    async (nextLists: TaskList[]) => {
      const normalized = [...nextLists]
        .sort((a, b) => a.order - b.order)
        .map((l, idx) => ({ ...l, order: idx }));
      saveCachedTaskLists(normalized, user?.id);
      await updateSettings({ taskLists: normalized });
      if (user && isConfigured) {
        syncTaskListsToCloud(normalized, user.id).catch((err) =>
          logSafeError('Sync taskLists cloud', err)
        );
      }
    },
    [user, isConfigured, updateSettings]
  );

  const createTaskList = useCallback(
    async (title: string, options?: { isRoutineList?: boolean; color?: string }): Promise<TaskList> => {
      const check = sanitizeListTitle(title);
      if (!check.valid) {
        throw new Error(check.error || 'List name is invalid.');
      }
      const listId =
        typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
          ? crypto.randomUUID()
          : `list-${Date.now()}-${nanoid(6)}`;
      const current = taskListsRef.current;
      const created: TaskList = {
        id: listId,
        title: check.title,
        isRoutineList: Boolean(options?.isRoutineList),
        visible: true,
        order: current.length,
        createdAt: nowISO(),
        color: options?.color || (options?.isRoutineList ? '#f472b6' : '#8ab4f8'),
        icon: options?.isRoutineList ? 'Repeat' : 'ListTodo',
      };
      await persistTaskListsUpdate([...current, created]);
      return created;
    },
    [persistTaskListsUpdate]
  );

  const renameTaskList = useCallback(
    async (listId: string, title: string) => {
      const check = sanitizeListTitle(title);
      if (!check.valid) {
        throw new Error(check.error || 'List name is invalid.');
      }
      const next = taskListsRef.current.map((l) =>
        l.id === listId ? { ...l, title: check.title } : l
      );
      await persistTaskListsUpdate(next);
    },
    [persistTaskListsUpdate]
  );

  const toggleTaskListVisibility = useCallback(
    async (listId: string) => {
      const next = taskListsRef.current.map((l) =>
        l.id === listId ? { ...l, visible: !l.visible } : l
      );
      await persistTaskListsUpdate(next);
    },
    [persistTaskListsUpdate]
  );

  const toggleTaskListRoutineReset = useCallback(
    async (listId: string) => {
      const next = taskListsRef.current.map((l) =>
        l.id === listId ? { ...l, isRoutineList: !l.isRoutineList } : l
      );
      await persistTaskListsUpdate(next);
    },
    [persistTaskListsUpdate]
  );

  const deleteCompletedInList = useCallback(
    async (listId: string, targetDateStr: string = today()): Promise<number> => {
      const currentLists = taskListsRef.current;
      const snapshotTasks = allTasksRef.current;
      const toDelete = snapshotTasks.filter(
        (t) =>
          !t.isDeleted &&
          resolveDefaultListIdForTask(t, currentLists) === listId &&
          isTaskCompletedForDate(t, currentLists, targetDateStr)
      );
      if (toDelete.length === 0) return 0;

      const deleteIds = new Set(toDelete.map((t) => t.id));
      const deletionTime = nowISO();
      const updatedBatch = toDelete.map((item) => ({
        ...item,
        isDeleted: true,
        deletedAt: deletionTime,
        updatedAt: deletionTime,
      }));

      setAllTasks((prev) => {
        const next = prev.map((t) =>
          deleteIds.has(t.id)
            ? { ...t, isDeleted: true, deletedAt: deletionTime, updatedAt: deletionTime }
            : t
        );
        allTasksRef.current = next;
        return next;
      });

      await saveTasksBatch(updatedBatch);
      if (user && isConfigured) {
        try {
          await softDeleteCloudTasks(Array.from(deleteIds), user.id, deletionTime);
          setSyncStatus('synced');
        } catch (err) {
          logSafeError('Delete completed tasks in list', err);
          setSyncStatus('offline');
        }
      }
      broadcastSync('tasks');
      return toDelete.length;
    },
    [user, isConfigured, broadcastSync]
  );

  const deleteTaskList = useCallback(
    async (listId: string) => {
      const currentLists = taskListsRef.current;
      if (currentLists.length <= 1) {
        throw new Error('At least one task list must remain.');
      }
      const remaining = currentLists.filter((l) => l.id !== listId);
      const fallbackListId =
        remaining.find((l) => l.id === DEFAULT_MY_TASKS_LIST_ID)?.id || remaining[0].id;

      const affectedTasks = allTasksRef.current.filter((t) => t.listId === listId);
      if (affectedTasks.length > 0) {
        const updateTime = nowISO();
        const reassigned = affectedTasks.map((t) => ({
          ...t,
          listId: fallbackListId,
          updatedAt: updateTime,
        }));
        await batchUpdateTasks(reassigned);
      }

      await persistTaskListsUpdate(remaining);
      if (user && isConfigured) {
        deleteCloudTaskListById(listId, user.id).catch(() => { });
      }
    },
    [batchUpdateTasks, persistTaskListsUpdate, user, isConfigured]
  );

  // ── Reactive Current Date & Midnight Rollover Engine ───────────────────────
  const [currentDate, setCurrentDate] = useState<string>(today());

  useEffect(() => {
    const checkDateChange = () => {
      const nowStr = today();
      if (nowStr !== currentDate) {
        setCurrentDate(nowStr);
      }
    };

    const interval = setInterval(checkDateChange, 30000); // Check every 30s
    const handleVisibility = () => {
      if (document.visibilityState === 'visible') checkDateChange();
    };
    const handleFocus = () => checkDateChange();

    window.addEventListener('visibilitychange', handleVisibility);
    window.addEventListener('focus', handleFocus);

    return () => {
      clearInterval(interval);
      window.removeEventListener('visibilitychange', handleVisibility);
      window.removeEventListener('focus', handleFocus);
    };
  }, [currentDate]);

  // ── Recurring Task Generation (Idempotent, Zero Duplicates) ────────────────
  const generateRecurringTasksForDate = useCallback(
    async (targetDateStr: string = currentDate) => {
      const missing = getMissingRecurringOccurrences(
        allTasks.filter((task) => !taskListsRef.current.some((list) => list.id === task.listId && list.isRoutineList)),
        targetDateStr
      );
      if (missing.length === 0) return;

      for (const occ of missing) {
        try {
          await addTask(occ);
        } catch (err) {
          logSafeError('Auto-generate recurring task', err);
        }
      }
    },
    [allTasks, currentDate, addTask]
  );

  // Auto-reconcile routines in-place on boot / when tasks finish loading or local date rolls over
  const lastGeneratedDateRef = useRef<string | null>(null);
  useEffect(() => {
    if (!isLoading && allTasks.length > 0 && lastGeneratedDateRef.current !== currentDate) {
      lastGeneratedDateRef.current = currentDate;
      void generateRecurringTasksForDate(currentDate);
      const reconcileRes = reconcileDailyRoutinesForDate(
        allTasksRef.current,
        taskListsRef.current,
        currentDate
      );
      if (reconcileRes.resetCount > 0 || reconcileRes.removedIds.length > 0) {
        allTasksRef.current = reconcileRes.tasks;
        setAllTasks(reconcileRes.tasks);
        if (reconcileRes.removedIds.length > 0) {
          deleteTasksBatch(reconcileRes.removedIds).catch(() => { });
          if (user && isConfigured) {
            permanentDeleteCloudTasks(reconcileRes.removedIds, user.id).catch((err) => {
              logSafeError('Midnight dedupe cloud routines', err);
              const nowStr = nowISO();
              for (const dupId of reconcileRes.removedIds) {
                void enqueueSyncMutation({
                  entityType: 'tasks',
                  entityId: dupId,
                  operation: 'delete',
                  payload: { userId: user.id, permanent: true },
                  updatedAt: nowStr,
                });
              }
            });
          }
        }
        if (reconcileRes.changedTasks.length > 0) {
          saveTasksBatch(reconcileRes.changedTasks).catch(() => { });
          if (user && isConfigured && isOnlineRef.current) {
            batchUpsertCloudTasks(reconcileRes.changedTasks, user.id).catch((err) => {
              logSafeError('Midnight rollover sync', err);
            });
          }
        }
      }
    }
  }, [currentDate, isLoading, allTasks.length, generateRecurringTasksForDate, user, isConfigured]);

  // ── Carry Forward Overdue Tasks ───────────────────────────────────────────
  const carryForwardOverdueTasks = useCallback(
    async (taskIds?: string[]): Promise<number> => {
      const overdue = getOverdueTasks(tasks, currentDate);
      const toRoll = taskIds
        ? overdue.filter((t) => taskIds.includes(t.id))
        : overdue;

      if (toRoll.length === 0) return 0;

      const updatedList: Task[] = toRoll.map((t) => ({
        ...t,
        rescheduledFrom: t.dueDate,
        rescheduledTo: currentDate,
        dueDate: currentDate,
        targetDate: currentDate,
        scheduledDate: currentDate,
        status: 'not-started',
        updatedAt: nowISO(),
      }));

      await batchUpdateTasks(updatedList);
      return toRoll.length;
    },
    [tasks, currentDate, batchUpdateTasks]
  );

  // ── Streak Engine & Daily Mission Goal ────────────────────────────────────
  const dailyMissionGoal = settings.personalization?.dailyMissionGoal || DEFAULT_DAILY_MISSION_GOAL;
  const bestStreakSaved = settings.personalization?.bestStreak || 0;

  const streakData = useMemo(() => {
    return calculateStreak(
      tasks,
      dailyRecords,
      dailyMissionGoal,
      bestStreakSaved,
      currentDate
    );
  }, [tasks, dailyRecords, dailyMissionGoal, bestStreakSaved, currentDate]);

  // Automatically update bestStreak in settings if newly achieved
  const lastSavedStreakRef = useRef<number>(bestStreakSaved);
  useEffect(() => {
    if (streakData.bestStreak > bestStreakSaved && streakData.bestStreak > lastSavedStreakRef.current) {
      lastSavedStreakRef.current = streakData.bestStreak;
      updateSettings({
        personalization: {
          ...(settings.personalization || DEFAULT_PERSONALIZATION),
          bestStreak: streakData.bestStreak,
        },
      });
    }
  }, [streakData.bestStreak, bestStreakSaved, settings.personalization, updateSettings]);

  const updateDailyMissionGoal = useCallback(
    async (goal: number) => {
      await updateSettings({
        personalization: {
          ...(settings.personalization || DEFAULT_PERSONALIZATION),
          dailyMissionGoal: Math.max(1, goal),
        },
      });
    },
    [settings.personalization, updateSettings]
  );

  // ── Computed Lists & Metrics ─────────────────────────────────────────────

  const todaysTasks = tasks.filter(
    (t) => (t.targetDate || t.dueDate) === currentDate && t.status !== 'rescheduled'
  );

  const overdueTasks = tasks.filter(
    (t) =>
      Boolean(t.dueDate) &&
      t.dueDate < currentDate &&
      t.status !== 'completed' &&
      t.status !== 'rescheduled'
  );

  const todayCompletionRate = todaysTasks.length
    ? Math.round(
      (todaysTasks.filter((t) => t.status === 'completed').length / todaysTasks.length) * 100
    )
    : 0;

  // Weighted Today completion based on LifeArea planning weights (50, 15, 15, 10, 10)
  const weightedTodayRate = (() => {
    if (!todaysTasks.length) return 0;
    const weights = settings.lifeAreaWeights;
    const areas = Object.keys(weights) as (keyof typeof weights)[];

    let totalWeightActive = 0;
    let earnedWeight = 0;

    for (const area of areas) {
      const areaTasks = todaysTasks.filter((t) => t.lifeArea === area);
      if (areaTasks.length > 0) {
        const areaWeight = weights[area] || 0;
        totalWeightActive += areaWeight;
        const completedInArea = areaTasks.filter((t) => t.status === 'completed').length;
        const ratio = completedInArea / areaTasks.length;
        earnedWeight += ratio * areaWeight;
      }
    }

    if (totalWeightActive === 0) return 0;
    return Math.round((earnedWeight / totalWeightActive) * 100);
  })();

  const weeklyCompletionRate = useMemo(() => {
    const d = new Date(currentDate);
    d.setDate(d.getDate() - 7);
    const sevenDaysAgo = d.toISOString().slice(0, 10);
    const weekDueTasks = tasks.filter((t) => t.dueDate >= sevenDaysAgo);
    const weekCompleted = weekDueTasks.filter((t) => t.status === 'completed').length;
    return weekDueTasks.length ? Math.round((weekCompleted / weekDueTasks.length) * 100) : 0;
  }, [tasks, currentDate]);

  // ── Milestones & Projects (Cloud Sync + Local Mirror) ───────────────────
  const updateMilestone = useCallback(
    async (milestone: RoadmapMilestone) => {
      setMilestones((prev) => {
        const exists = prev.some((m) => m.id === milestone.id);
        return exists ? prev.map((m) => (m.id === milestone.id ? milestone : m)) : [...prev, milestone];
      });
      if (user && isConfigured) {
        await saveCloudMilestone(milestone, user.id);
      } else {
        await saveMilestone(milestone);
      }
    },
    [user, isConfigured]
  );

  const updateProject = useCallback(
    async (project: Project) => {
      const updated = { ...project, updatedAt: nowISO() };
      setProjects((prev) => {
        const exists = prev.some((p) => p.id === project.id);
        return exists ? prev.map((p) => (p.id === project.id ? updated : p)) : [updated, ...prev];
      });
      if (user && isConfigured) {
        await updateCloudProject(updated, user.id);
      } else {
        await saveProject(updated);
      }
    },
    [user, isConfigured]
  );

  const removeProject = useCallback(
    async (id: string) => {
      setProjects((prev) => prev.filter((p) => p.id !== id));
      if (user && isConfigured) {
        await deleteCloudProject(id, user.id);
      } else {
        await deleteProject(id);
      }
    },
    [user, isConfigured]
  );

  // ── Daily Record / Reflections (Cloud Sync + Local Mirror) ───────────────
  const saveTodayRecord = useCallback(async () => {
    const record: DailyRecord = {
      date: today(),
      tasksCompleted: todaysTasks.filter((t) => t.status === 'completed').length,
      tasksTotal: todaysTasks.length,
      minutesSpent: todaysTasks
        .filter((t) => t.status === 'completed')
        .reduce((sum, t) => sum + (t.actualMinutes ?? t.estimatedMinutes ?? 0), 0),
      savedAt: nowISO(),
    };
    setDailyRecords((prev) => {
      const exists = prev.findIndex((r) => r.date === today());
      return exists >= 0 ? prev.map((r, i) => (i === exists ? record : r)) : [...prev, record];
    });
    if (user && isConfigured) {
      await saveCloudDailyRecord(record, user.id);
    } else {
      await saveDailyRecord(record);
    }
  }, [todaysTasks, user, isConfigured]);

  // ── Schedules Operations (with Optimistic UI + Server Rollback) ─────────
  const addSchedule = useCallback(
    async (scheduleData: Omit<ScheduleEntry, 'id' | 'createdAt' | 'updatedAt'>): Promise<ScheduleEntry> => {
      setSyncStatus('syncing');
      setError(null);

      if (user && isConfigured) {
        try {
          const savedSchedule = await createCloudSchedule(scheduleData, user.id);
          setSchedules((prev) =>
            [...prev, savedSchedule].sort(
              (a, b) => a.date.localeCompare(b.date) || a.startTime.localeCompare(b.startTime)
            )
          );
          await saveSchedule(savedSchedule).catch(() => { });
          setSyncStatus('synced');
          broadcastSync('schedules');
          return savedSchedule;
        } catch (err: unknown) {
          setSyncStatus('error');
          logSafeError('Create Schedule', err);
          const msg = formatSafeErrorMessage(err, 'Failed to create cloud schedule');
          setError(msg);
          throw err;
        }
      } else {
        const schedule: ScheduleEntry = {
          ...scheduleData,
          id: nanoid(),
          createdAt: nowISO(),
          updatedAt: nowISO(),
        };
        await saveSchedule(schedule);
        setSchedules((prev) =>
          [...prev, schedule].sort(
            (a, b) => a.date.localeCompare(b.date) || a.startTime.localeCompare(b.startTime)
          )
        );
        setSyncStatus('offline');
        broadcastSync('schedules');
        return schedule;
      }
    },
    [user, isConfigured, broadcastSync]
  );

  const updateSchedule = useCallback(
    async (schedule: ScheduleEntry) => {
      const updated: ScheduleEntry = { ...schedule, updatedAt: nowISO() };
      let originalSchedule: ScheduleEntry | undefined;
      setSchedules((prev) => {
        originalSchedule = prev.find((s) => s.id === schedule.id);
        return prev
          .map((s) => (s.id === schedule.id ? updated : s))
          .sort((a, b) => a.date.localeCompare(b.date) || a.startTime.localeCompare(b.startTime));
      });
      setSyncStatus('syncing');

      if (user && isConfigured) {
        try {
          const saved = await updateCloudSchedule(updated, user.id);
          setSchedules((prev) =>
            prev
              .map((s) => (s.id === schedule.id ? saved : s))
              .sort((a, b) => a.date.localeCompare(b.date) || a.startTime.localeCompare(b.startTime))
          );
          await saveSchedule(saved).catch(() => { });
          setSyncStatus('synced');
          broadcastSync('schedules');
        } catch (err: unknown) {
          if (originalSchedule) {
            setSchedules((prev) =>
              prev
                .map((s) => (s.id === schedule.id ? originalSchedule! : s))
                .sort((a, b) => a.date.localeCompare(b.date) || a.startTime.localeCompare(b.startTime))
            );
          }
          setSyncStatus('error');
          logSafeError('Update Schedule', err);
          const msg = formatSafeErrorMessage(err, 'Failed to update cloud schedule');
          setError(msg);
          throw err;
        }
      } else {
        await saveSchedule(updated);
        setSyncStatus('offline');
        broadcastSync('schedules');
      }
    },
    [user, isConfigured, broadcastSync]
  );

  const removeSchedule = useCallback(
    async (id: string) => {
      let originalSchedule: ScheduleEntry | undefined;
      setSchedules((prev) => {
        originalSchedule = prev.find((s) => s.id === id);
        return prev.filter((s) => s.id !== id);
      });
      setSyncStatus('syncing');

      if (user && isConfigured) {
        try {
          await deleteCloudSchedule(id, user.id);
          await deleteSchedule(id).catch(() => { });
          setSyncStatus('synced');
          broadcastSync('schedules');
        } catch (err: unknown) {
          if (originalSchedule) {
            setSchedules((prev) =>
              (prev.some((s) => s.id === id) ? prev : [...prev, originalSchedule!]).sort(
                (a, b) => a.date.localeCompare(b.date) || a.startTime.localeCompare(b.startTime)
              )
            );
          }
          setSyncStatus('error');
          logSafeError('Delete Schedule', err);
          const msg = formatSafeErrorMessage(err, 'Failed to delete schedule from cloud');
          setError(msg);
          throw err;
        }
      } else {
        await deleteSchedule(id);
        setSyncStatus('offline');
        broadcastSync('schedules');
      }
    },
    [user, isConfigured, broadcastSync]
  );

  // ── Notes Operations (with Offline-First IndexedDB + Resilient Cloud Sync) ─
  const addNote = useCallback(
    async (noteData: Omit<Note, 'id' | 'createdAt' | 'updatedAt'>): Promise<Note> => {
      setError(null);
      setNotesError(null);
      const timestamp = nowISO();
      const note: Note = {
        ...noteData,
        userId: noteData.userId ?? user?.id,
        id: typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
          ? crypto.randomUUID()
          : `note-${Date.now()}-${nanoid(8)}`,
        createdAt: timestamp,
        updatedAt: timestamp,
      };

      const onlineNow =
        isOnlineRef.current && (typeof navigator === 'undefined' || navigator.onLine);

      setAllNotes((prev) => [note, ...prev]);
      setSyncStatus(user && isConfigured ? (onlineNow ? 'syncing' : 'offline') : 'offline');

      try {
        await saveNote(note);
      } catch (err) {
        setAllNotes((prev) => prev.filter((item) => item.id !== note.id));
        setSyncStatus('error');
        const msg = formatSafeErrorMessage(err, 'Failed to save note locally');
        setError(msg);
        notifyErrorToast(msg);
        throw err;
      }

      let persistedNote = note;
      if (user && isConfigured) {
        if (onlineNow) {
          try {
            const savedNote = await createCloudNote(note, user.id);
            persistedNote = savedNote;
            setAllNotes((prev) => prev.map((item) => (item.id === note.id ? savedNote : item)));
            await saveNote(savedNote).catch(() => {});
            await deleteSyncQueueRecord(`notes:${note.id}`).catch(() => {});
            if (savedNote.id !== note.id) {
              await deleteNote(note.id).catch(() => {});
              await deleteSyncQueueRecord(`notes:${savedNote.id}`).catch(() => {});
            }
            setSyncStatus('synced');
          } catch (err) {
            logSafeError('Create Note (queued for resync)', err);
            await enqueueSyncMutation({
              entityType: 'notes',
              entityId: note.id,
              operation: 'upsert',
              payload: { value: note, userId: user.id },
              updatedAt: note.updatedAt,
            });
            setSyncStatus('offline');
          }
        } else {
          await enqueueSyncMutation({
            entityType: 'notes',
            entityId: note.id,
            operation: 'upsert',
            payload: { value: note, userId: user.id },
            updatedAt: note.updatedAt,
          });
          setSyncStatus('offline');
        }
      }
      broadcastSync('notes');

      return persistedNote;
    },
    [user, isConfigured, broadcastSync]
  );

  const updateNote = useCallback(
    async (note: Note) => {
      const updated: Note = {
        ...note,
        userId: note.userId ?? user?.id,
        updatedAt: nowISO(),
      };
      let originalNote: Note | undefined;
      setAllNotes((prev) => {
        originalNote = prev.find((n) => n.id === note.id);
        return prev.map((n) => (n.id === note.id ? updated : n));
      });

      const onlineNow =
        isOnlineRef.current && (typeof navigator === 'undefined' || navigator.onLine);

      // Persist to local IndexedDB BEFORE attempting cloud sync so offline/network failures never drop edits
      try {
        await saveNote(updated);
      } catch (err) {
        if (originalNote) {
          setAllNotes((prev) => prev.map((n) => (n.id === note.id ? originalNote! : n)));
        }
        setSyncStatus('error');
        const msg = formatSafeErrorMessage(err, 'Failed to save note locally');
        setError(msg);
        throw err;
      }

      if (user && isConfigured) {
        if (onlineNow) {
          setSyncStatus('syncing');
          try {
            const saved = await updateCloudNote(updated, user.id);
            setAllNotes((prev) => prev.map((n) => (n.id === note.id ? saved : n)));
            await saveNote(saved).catch(() => { });
            await deleteSyncQueueRecord(`notes:${saved.id}`).catch(() => { });
            setSyncStatus('synced');
            broadcastSync('notes');
          } catch (err: unknown) {
            const offlineFallback =
              (typeof navigator !== 'undefined' && !navigator.onLine) ||
              isTransientSyncError(err) ||
              String((err as Error)?.message || '').toLowerCase().includes('0 rows');

            if (offlineFallback) {
              logSafeError('Update Note (queued for resync)', err);
              await enqueueSyncMutation({
                entityType: 'notes',
                entityId: updated.id,
                operation: 'upsert',
                payload: { value: updated, userId: user.id },
                updatedAt: updated.updatedAt,
              });
              setSyncStatus('offline');
              broadcastSync('notes');
            } else {
              if (originalNote) {
                setAllNotes((prev) => prev.map((n) => (n.id === note.id ? originalNote! : n)));
                await saveNote(originalNote).catch(() => { });
              }
              setSyncStatus('error');
              logSafeError('Update Note', err);
              const msg = formatSafeErrorMessage(err, 'Failed to update cloud note');
              setError(msg);
              throw err;
            }
          }
        } else {
          await enqueueSyncMutation({
            entityType: 'notes',
            entityId: updated.id,
            operation: 'upsert',
            payload: { value: updated, userId: user.id },
            updatedAt: updated.updatedAt,
          });
          setSyncStatus('offline');
          broadcastSync('notes');
        }
      } else {
        setSyncStatus('offline');
        broadcastSync('notes');
      }
    },
    [user, isConfigured, broadcastSync]
  );

  const archiveNote = useCallback(
    async (id: string, archived = true) => {
      const target = allNotes.find((n) => n.id === id);
      if (!target) return;
      const now = nowISO();
      await updateNote({
        ...target,
        isArchived: archived,
        archivedAt: archived ? now : undefined,
        isPinned: archived ? false : target.isPinned,
      });
    },
    [allNotes, updateNote]
  );

  const moveNoteToRecycleBin = useCallback(
    async (id: string) => {
      const target = allNotes.find((n) => n.id === id);
      if (!target) return;
      const now = nowISO();
      await updateNote({
        ...target,
        isDeleted: true,
        deletedAt: now,
        isPinned: false,
      });
    },
    [allNotes, updateNote]
  );

  const restoreDeletedNote = useCallback(
    async (id: string) => {
      const target = allNotes.find((n) => n.id === id);
      if (!target) return;
      await updateNote({
        ...target,
        isDeleted: false,
        deletedAt: undefined,
      });
    },
    [allNotes, updateNote]
  );

  const removeNote = useCallback(
    async (id: string) => {
      let originalNote: Note | undefined;
      setAllNotes((prev) => {
        originalNote = prev.find((n) => n.id === id);
        return prev.filter((n) => n.id !== id);
      });

      await deleteNote(id).catch(() => { });

      const onlineNow =
        isOnlineRef.current && (typeof navigator === 'undefined' || navigator.onLine);

      if (user && isConfigured) {
        if (onlineNow) {
          setSyncStatus('syncing');
          try {
            await deleteCloudNote(id, user.id);
            await deleteSyncQueueRecord(`notes:${id}`).catch(() => { });
            setSyncStatus('synced');
            broadcastSync('notes');
          } catch (err: unknown) {
            if ((typeof navigator !== 'undefined' && !navigator.onLine) || isTransientSyncError(err)) {
              logSafeError('Delete Note (queued for resync)', err);
              await enqueueSyncMutation({
                entityType: 'notes',
                entityId: id,
                operation: 'delete',
                payload: { userId: user.id, deletedAt: nowISO() },
                updatedAt: nowISO(),
              });
              setSyncStatus('offline');
              broadcastSync('notes');
            } else {
              if (originalNote) {
                setAllNotes((prev) => (prev.some((n) => n.id === id) ? prev : [originalNote!, ...prev]));
                await saveNote(originalNote).catch(() => { });
              }
              setSyncStatus('error');
              logSafeError('Delete Note', err);
              const msg = formatSafeErrorMessage(err, 'Failed to delete note from cloud');
              setError(msg);
              throw err;
            }
          }
        } else {
          await enqueueSyncMutation({
            entityType: 'notes',
            entityId: id,
            operation: 'delete',
            payload: { userId: user.id, deletedAt: nowISO() },
            updatedAt: nowISO(),
          });
          setSyncStatus('offline');
          broadcastSync('notes');
        }
      } else {
        setSyncStatus('offline');
        broadcastSync('notes');
      }
    },
    [user, isConfigured, broadcastSync]
  );

  const permanentDeleteNote = useCallback(
    async (id: string) => {
      await removeNote(id);
    },
    [removeNote]
  );

  const emptyNotesRecycleBin = useCallback(async () => {
    const toDelete = allNotes.filter((n) => Boolean(n.isDeleted)).map((n) => n.id);
    if (toDelete.length === 0) return;
    await Promise.all(toDelete.map((id) => removeNote(id)));
  }, [allNotes, removeNote]);

  // ── Communication Practice & Attendance Tracking Operations ────────────
  const addCommunicationSession = useCallback(
    async (
      sessionData: Omit<CommunicationSession, 'id' | 'createdAt' | 'updatedAt'>
    ): Promise<CommunicationSession> => {
      setSyncStatus('syncing');
      try {
        const created = await createCommunicationSession(sessionData, user?.id);
        setCommunicationSessions((prev) => [created, ...prev.filter((s) => s.id !== created.id)]);
        setSyncStatus(user && isConfigured ? 'synced' : 'offline');
        return created;
      } catch (err: unknown) {
        setSyncStatus('error');
        logSafeError('Create Communication Session', err);
        const msg = formatSafeErrorMessage(err, 'Failed to save communication session');
        setError(msg);
        throw err;
      }
    },
    [user, isConfigured]
  );

  const updateCommunicationSession = useCallback(
    async (session: CommunicationSession): Promise<void> => {
      setSyncStatus('syncing');
      try {
        const updated = await updateCloudCommSession(session, user?.id);
        setCommunicationSessions((prev) => prev.map((s) => (s.id === updated.id ? updated : s)));
        setSyncStatus(user && isConfigured ? 'synced' : 'offline');
      } catch (err: unknown) {
        setSyncStatus('error');
        logSafeError('Update Communication Session', err);
        const msg = formatSafeErrorMessage(err, 'Failed to update communication session');
        setError(msg);
        throw err;
      }
    },
    [user, isConfigured]
  );

  const removeCommunicationSession = useCallback(
    async (id: string): Promise<void> => {
      setSyncStatus('syncing');
      try {
        await deleteCloudCommSession(id, user?.id);
        setCommunicationSessions((prev) => prev.filter((s) => s.id !== id));
        setSyncStatus(user && isConfigured ? 'synced' : 'offline');
      } catch (err: unknown) {
        setSyncStatus('error');
        logSafeError('Delete Communication Session', err);
        const msg = formatSafeErrorMessage(err, 'Failed to delete communication session');
        setError(msg);
        throw err;
      }
    },
    [user, isConfigured]
  );

  // ── Uploads & Media Vault Operations ─────────────────────────────────────
  const uploadFile = useCallback(
    async (file: File, description?: string, onProgress?: (percent: number) => void,signal?:AbortSignal): Promise<UserUpload> => {
      if (!user || !isConfigured) {
        throw new Error('Cloud Media Vault requires an authenticated account. Please Sign In to upload files.');
      }
      setSyncStatus('syncing');
      setError(null);
      try {
        const saved = await uploadUserFile(file, user.id, description, onProgress,signal);
        setUploads((prev) => [saved, ...prev]);
        saveUploadRecord(saved).catch(() => { });
        setSyncStatus('synced');
        return saved;
      } catch (err: unknown) {
        setSyncStatus('error');
        logSafeError('Upload File', err);
        const msg = formatSafeErrorMessage(err, 'Upload failed');
        setError(msg);
        throw err;
      }
    },
    [user, isConfigured]
  );

  const removeUpload = useCallback(
    async (upload: UserUpload) => {
      if (!user || !isConfigured) {
        throw new Error('Cloud Media Vault requires an authenticated account.');
      }
      let originalUpload: UserUpload | undefined;
      setUploads((prev) => {
        originalUpload = prev.find((u) => u.id === upload.id);
        return prev.filter((u) => u.id !== upload.id);
      });
      setSyncStatus('syncing');
      try {
        await deleteUserUpload(upload, user.id);
        deleteUploadRecord(upload.id).catch(() => { });
        setSyncStatus('synced');
      } catch (err: unknown) {
        if (originalUpload) {
          setUploads((prev) => (prev.some((u) => u.id === upload.id) ? prev : [originalUpload!, ...prev]));
        }
        setSyncStatus('error');
        logSafeError('Delete Upload', err);
        const msg = formatSafeErrorMessage(err, 'Failed to delete upload');
        setError(msg);
        throw err;
      }
    },
    [user, isConfigured]
  );

  const updateUpload = useCallback(
    async (id: string, updates: { fileName?: string; description?: string }) => {
      if (!user || !isConfigured) {
        throw new Error('Cloud Media Vault requires an authenticated account.');
      }
      let originalUpload: UserUpload | undefined;
      setUploads((prev) => {
        originalUpload = prev.find((u) => u.id === id);
        return prev.map((u) => (u.id === id ? { ...u, ...updates, updatedAt: nowISO() } : u));
      });
      setSyncStatus('syncing');
      try {
        const updated = await updateUserUploadMetadata(id, user.id, updates);
        const updatedWithUrl: UserUpload = {
          ...updated,
          signedUrl: updated.signedUrl ?? originalUpload?.signedUrl,
        };
        setUploads((prev) => prev.map((u) => (u.id === id ? updatedWithUrl : u)));
        saveUploadRecord(updatedWithUrl).catch(() => { });
        setSyncStatus('synced');
      } catch (err: unknown) {
        if (originalUpload) {
          setUploads((prev) => prev.map((u) => (u.id === id ? originalUpload! : u)));
        }
        setSyncStatus('error');
        logSafeError('Update Upload', err);
        const msg = formatSafeErrorMessage(err, 'Failed to update upload');
        setError(msg);
        throw err;
      }
    },
    [user, isConfigured]
  );

  const getDownloadUrl = useCallback(
    async (filePath: string): Promise<string> => {
      return getUploadSignedUrl(filePath, 3600);
    },
    []
  );

  // ── Backup / Export / Import / Reset ─────────────────────────────────────
  const exportData = useCallback(async () => {
    const baseData = await exportAllData();
    const uid = user?.id || 'guest';
    let groceries: GroceryStorageState = loadGroceryData(uid);
    if (user && isConfigured && isOnlineRef.current) {
      const cloudGrocery = await fetchCloudGroceryData(user.id).catch(() => null);
      if (cloudGrocery?.state) {
        groceries = cloudGrocery.state;
      }
    }

    const fullBackup = buildFullBackupSnapshot(baseData, {
      settings,
      tasks,
      taskLists,
      schedules,
      notes,
      uploads,
      projects,
      milestones,
      dailyRecords,
      communicationSessions,
      groceries,
    });

    const blob = new Blob([JSON.stringify(fullBackup, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `orbit-full-backup-${today()}.json`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  }, [
    settings,
    tasks,
    taskLists,
    schedules,
    notes,
    uploads,
    projects,
    milestones,
    dailyRecords,
    communicationSessions,
    user,
    isConfigured,
  ]);

  const importData = useCallback(
    async (
      source: File | ValidatedBackupResult,
      options?: ImportBackupOptions
    ): Promise<ValidatedBackupSummary> => {
      const mode: ImportBackupMode = options?.mode ?? 'replace';
      const validated =
        source instanceof File
          ? parseAndValidateBackupJson(await source.text())
          : source;

      const uid = user?.id || 'guest';

      const reloadLocalState = async () => {
        const [t, sc, nt, ms, ps, dr, s, comm] = await Promise.all([
          getAllTasks(),
          getAllSchedules(),
          getAllNotes(),
          getAllMilestones(),
          getAllProjects(),
          getAllDailyRecords(),
          getSettings(),
          fetchUserCommunicationSessions(user?.id || ''),
        ]);
        setAllTasks(t);
        allTasksRef.current = t;
        setSchedules(sc);
        setAllNotes(nt);
        setMilestones(ms);
        setProjects(ps);
        setDailyRecords(dr);
        setCommunicationSessions(comm);
        if (s) {
          settingsRef.current = s;
          setSettings(s);
          applyTheme(s.theme, s.appearance);
        }
        return s;
      };

      const applyGroceryRestore = (
        incomingGroceries: NonNullable<AppData['groceries']>,
        restoreMode: ImportBackupMode
      ) => {
        if (restoreMode === 'merge') {
          const existingGroceries = loadGroceryData(uid);
          const mergedLists = mergeRecordsById(existingGroceries.lists, incomingGroceries.lists);
          const mergedItems = mergeRecordsById(existingGroceries.items, incomingGroceries.items);
          saveGroceryData(uid, {
            lists: mergedLists,
            items: mergedItems,
            activeListId:
              existingGroceries.activeListId ||
              incomingGroceries.activeListId ||
              mergedLists[0]?.id ||
              'list-weekly',
          });
        } else {
          saveGroceryData(uid, {
            lists: incomingGroceries.lists,
            items: incomingGroceries.items,
            activeListId:
              incomingGroceries.activeListId ||
              incomingGroceries.lists[0]?.id ||
              'list-weekly',
          });
        }
      };

      const summary = await executeAtomicBackupRestore({
        validated,
        mode,
        captureSnapshot: async () => {
          const baseSnapshot = await exportAllData();
          return {
            ...baseSnapshot,
            groceries: loadGroceryData(uid),
          };
        },
        saveRollbackRecord: (snapshot) => {
          savePreImportRollbackSnapshot(snapshot);
        },
        applyRestore: async (data, restoreMode, includeSettings) => {
          if (restoreMode === 'merge') {
            await mergeImportData(data, { includeSettings });
          } else {
            await importAllData(data);
          }
        },
        applyGroceries: applyGroceryRestore,
        rollbackRestore: async (snapshot) => {
          await importAllData(snapshot);
          if (snapshot.groceries) {
            saveGroceryData(uid, {
              lists: snapshot.groceries.lists,
              items: snapshot.groceries.items,
              activeListId:
                snapshot.groceries.activeListId ||
                snapshot.groceries.lists[0]?.id ||
                'list-weekly',
            });
          }
          const restoredSettings = await reloadLocalState();
          broadcastSync('all', restoredSettings ? { settings: restoredSettings } : undefined);
        },
      });

      const s = await reloadLocalState();
      broadcastSync('all', s ? { settings: s } : undefined);

      // Non-blocking background sync of restored local records if signed in & online
      if (user && isConfigured && isOnlineRef.current) {
        void Promise.allSettled([
          fetchUserTasks(user.id),
          fetchUserProjects(user.id),
          fetchUserMilestones(user.id),
          fetchUserSchedules(user.id),
          fetchUserNotes(user.id),
          fetchUserDailyRecords(user.id),
        ]).then(([tRes, pRes, mRes, sRes, nRes, dRes]) => {
          return migrateLocalDataToCloud(
            user.id,
            {
              tasks: tRes.status === 'fulfilled' ? tRes.value : [],
              projects: pRes.status === 'fulfilled' ? pRes.value.projects : [],
              milestones: mRes.status === 'fulfilled' ? mRes.value.milestones : [],
              schedules: sRes.status === 'fulfilled' ? sRes.value : [],
              notes: nRes.status === 'fulfilled' ? nRes.value : [],
              dailyRecords: dRes.status === 'fulfilled' ? dRes.value.records : [],
            },
            { force: true }
          );
        }).catch((err) => logSafeError('Backup Cloud Sync', err));

        if (s && validated.summary.hasSettings) {
          saveCloudSettings(s, user.id).catch((err) => logSafeError('Backup Settings Sync', err));
        }
      }

      return summary;
    },
    [user, isConfigured, broadcastSync]
  );

  const rollbackLastImport = useCallback(async (): Promise<boolean> => {
    const snapshotRecord = getPreImportRollbackSnapshot();
    if (!snapshotRecord) return false;

    const uid = user?.id || 'guest';
    await importAllData(snapshotRecord.data);
    if (snapshotRecord.data.groceries) {
      saveGroceryData(uid, {
        lists: snapshotRecord.data.groceries.lists,
        items: snapshotRecord.data.groceries.items,
        activeListId:
          snapshotRecord.data.groceries.activeListId ||
          snapshotRecord.data.groceries.lists[0]?.id ||
          'list-weekly',
      });
    }

    const [t, sc, nt, ms, ps, dr, s, comm] = await Promise.all([
      getAllTasks(),
      getAllSchedules(),
      getAllNotes(),
      getAllMilestones(),
      getAllProjects(),
      getAllDailyRecords(),
      getSettings(),
      fetchUserCommunicationSessions(user?.id || ''),
    ]);
    setAllTasks(t);
    allTasksRef.current = t;
    setSchedules(sc);
    setAllNotes(nt);
    setMilestones(ms);
    setProjects(ps);
    setDailyRecords(dr);
    setCommunicationSessions(comm);
    if (s) {
      settingsRef.current = s;
      setSettings(s);
      applyTheme(s.theme, s.appearance);
    }
    clearPreImportRollbackSnapshot();
    broadcastSync('all', s ? { settings: s } : undefined);
    return true;
  }, [user?.id, broadcastSync]);

  const resetData = useCallback(async () => {
    await clearAllData();
    const s = getDefaultSettings();
    await saveSettings(s);
    settingsRef.current = s;
    setSettings(s);
    applyTheme(s.theme, s.appearance);
    setAllTasks([]);
    allTasksRef.current = [];
    setSchedules([]);
    setAllNotes([]);
    setUploads([]);
    setDailyRecords([]);
    setCommunicationSessions([]);
    await Promise.all([
      saveMilestonesBatch(INITIAL_MILESTONES),
      saveProjectsBatch(INITIAL_PROJECTS),
    ]);
    setMilestones(INITIAL_MILESTONES);
    setProjects(INITIAL_PROJECTS);
    broadcastSync('all', { settings: s });
  }, [broadcastSync]);

  return (
    <AppContext.Provider
      value={{
        settings,
        tasks,
        schedules,
        notes,
        deletedNotes,
        notesError,
        retryNotesSync,
        uploads,
        milestones,
        projects,
        dailyRecords,
        communicationSessions,
        isLoading,
        error,
        syncStatus,
        isOnline,
        resyncFromCloud,
        updateSettings,
        customLifeAreas,
        updateLifeAreas,
        restoreDefaultLifeAreas,
        updateAppearance,
        addTask,
        updateTask,
        completeTask,
        rescheduleTask,
        removeTask,
        restoreTask,
        permanentDeleteTask,
        recycleUndoToast,
        showRecycleUndoToast,
        dismissRecycleUndoToast,
        undoRecycleUndoToast,
        emptyRecycleBin,
        reorderTasks,
        loadStarterPack,
        moveTaskArea,
        assignTask,
        rescheduleAllOverdueTasks,
        todaysTasks,
        overdueTasks,
        deletedTasks,
        taskLists,
        createTaskList,
        renameTaskList,
        toggleTaskListVisibility,
        toggleTaskListRoutineReset,
        deleteCompletedInList,
        deleteTaskList,
        addSchedule,
        updateSchedule,
        removeSchedule,
        addNote,
        updateNote,
        archiveNote,
        moveNoteToRecycleBin,
        restoreDeletedNote,
        permanentDeleteNote,
        emptyNotesRecycleBin,
        removeNote,
        addCommunicationSession,
        updateCommunicationSession,
        removeCommunicationSession,
        uploadFile,
        removeUpload,
        updateUpload,
        getDownloadUrl,
        updateMilestone,
        updateProject,
        removeProject,
        saveTodayRecord,
        exportData,
        importData,
        rollbackLastImport,
        resetData,
        todayCompletionRate,
        weightedTodayRate,
        weeklyCompletionRate,
        currentDate,
        streakData,
        dailyMissionGoal,
        updateDailyMissionGoal,
        generateRecurringTasksForDate,
        carryForwardOverdueTasks,
        batchUpdateTasks,
      }}
    >
      {children}
    </AppContext.Provider>
  );

}

export function useApp(): AppContextValue {
  const ctx = useContext(AppContext);
  if (!ctx) throw new Error('useApp must be used within AppProvider');
  return ctx;
}
