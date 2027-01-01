// LifeMap Storage Layer — IndexedDB via idb
// This module is UI-framework-agnostic. All DB interactions go here.

import { openDB, type IDBPDatabase } from 'idb';
import type { AppData, AppSettings, Task, RoadmapMilestone, Project, DailyRecord, ScheduleEntry, Note, UserUpload, TaskList, FocusSessionRecord } from '../types';
import type { VaultResource } from '../types/vault';
import { DEFAULT_LIFE_AREAS, DEFAULT_APPEARANCE, DEFAULT_AI_SETTINGS, DEFAULT_PERSONALIZATION } from '../types';
import { getSupabase, ensureActiveSupabaseSession } from '../services/supabaseClient';
import { disconnectGoogleTasks } from '../services/googleTasksService';
import { normalizeTaskSubtasks } from '../utils/subtaskUtils';
import { createDefaultTaskLists, normalizeTaskStarAndSubtasks } from '../utils/taskListUtils';
import { clearAllNoteMediaStorage } from '../services/noteMediaStorage';

const STORE_TO_TABLE_MAP: Record<string, string> = {
  careerItems: 'career_items',
  internshipApplications: 'internship_applications',
  contentItems: 'content_items',
  healthEntries: 'health_entries',
  weeklyReviews: 'weekly_reviews',
};

function camelToSnakeCase(str: string): string {
  return str.replace(/[A-Z]/g, (letter) => `_${letter.toLowerCase()}`);
}

function snakeToCamelCase(str: string): string {
  return str.replace(/_([a-z])/g, (_, letter) => letter.toUpperCase());
}

function objectToDbRow(obj: any, userId: string): any {
  if (!obj || typeof obj !== 'object') return obj;
  const row: Record<string, any> = { user_id: userId };
  for (const [key, val] of Object.entries(obj)) {
    if (key === 'userId') continue;
    row[camelToSnakeCase(key)] = val;
  }
  return row;
}

function dbRowToObject(row: any): any {
  if (!row || typeof row !== 'object') return row;
  const obj: Record<string, any> = {};
  for (const [key, val] of Object.entries(row)) {
    if (key === 'user_id') {
      obj.userId = val;
    } else {
      obj[snakeToCamelCase(key)] = val;
    }
  }
  return obj;
}

const DB_NAME = 'lifemap-db';
const DB_VERSION = 6;

const STORES = {
  settings: 'settings',
  tasks: 'tasks',
  schedules: 'schedules',
  notes: 'notes',
  dailyRecords: 'dailyRecords',
  roadmapMilestones: 'roadmapMilestones',
  communicationEntries: 'communicationEntries',
  careerItems: 'careerItems',
  internshipApplications: 'internshipApplications',
  projects: 'projects',
  contentItems: 'contentItems',
  healthEntries: 'healthEntries',
  weeklyReviews: 'weeklyReviews',
  uploads: 'uploads',
  vaultResources: 'vaultResources',
  focusSessions: 'focusSessions',
  syncQueue: 'sync_queue',
} as const;

let dbPromise: Promise<IDBPDatabase> | null = null;

function getDB(): Promise<IDBPDatabase> {
  if (!dbPromise) {
    dbPromise = openDB(DB_NAME, DB_VERSION, {
      upgrade(db, _oldVersion, _newVersion, transaction) {
        // Settings store (single object with key 'app')
        if (!db.objectStoreNames.contains(STORES.settings)) {
          db.createObjectStore(STORES.settings);
        }
        // Tasks store
        if (!db.objectStoreNames.contains(STORES.tasks)) {
          const tasksStore = db.createObjectStore(STORES.tasks, { keyPath: 'id' });
          tasksStore.createIndex('dueDate', 'dueDate');
          tasksStore.createIndex('lifeArea', 'lifeArea');
          tasksStore.createIndex('status', 'status');
          tasksStore.createIndex('projectId', 'projectId');
          tasksStore.createIndex('parentId', 'parentId');
        } else {
          const tasksStore = transaction.objectStore(STORES.tasks);
          if (!tasksStore.indexNames.contains('parentId')) {
            tasksStore.createIndex('parentId', 'parentId');
          }
        }
        // Schedules store
        if (!db.objectStoreNames.contains(STORES.schedules)) {
          const schedStore = db.createObjectStore(STORES.schedules, { keyPath: 'id' });
          schedStore.createIndex('date', 'date');
        }
        // Notes store
        if (!db.objectStoreNames.contains(STORES.notes)) {
          const notesStore = db.createObjectStore(STORES.notes, { keyPath: 'id' });
          notesStore.createIndex('updatedAt', 'updatedAt');
          notesStore.createIndex('category', 'category');
        }
        // Daily records
        if (!db.objectStoreNames.contains(STORES.dailyRecords)) {
          db.createObjectStore(STORES.dailyRecords, { keyPath: 'date' });
        }
        // Roadmap milestones
        if (!db.objectStoreNames.contains(STORES.roadmapMilestones)) {
          const ms = db.createObjectStore(STORES.roadmapMilestones, { keyPath: 'id' });
          ms.createIndex('month', 'month');
        }
        // Communication entries
        if (!db.objectStoreNames.contains(STORES.communicationEntries)) {
          const ce = db.createObjectStore(STORES.communicationEntries, { keyPath: 'id' });
          ce.createIndex('date', 'date');
        }
        // Career items
        if (!db.objectStoreNames.contains(STORES.careerItems)) {
          db.createObjectStore(STORES.careerItems, { keyPath: 'id' });
        }
        // Internship applications
        if (!db.objectStoreNames.contains(STORES.internshipApplications)) {
          const ia = db.createObjectStore(STORES.internshipApplications, { keyPath: 'id' });
          ia.createIndex('appliedDate', 'appliedDate');
        }
        // Projects
        if (!db.objectStoreNames.contains(STORES.projects)) {
          db.createObjectStore(STORES.projects, { keyPath: 'id' });
        }
        // Content items
        if (!db.objectStoreNames.contains(STORES.contentItems)) {
          const ci = db.createObjectStore(STORES.contentItems, { keyPath: 'id' });
          ci.createIndex('type', 'type');
        }
        // Health entries
        if (!db.objectStoreNames.contains(STORES.healthEntries)) {
          const he = db.createObjectStore(STORES.healthEntries, { keyPath: 'id' });
          he.createIndex('date', 'date');
        }
        // Weekly reviews
        if (!db.objectStoreNames.contains(STORES.weeklyReviews)) {
          const wr = db.createObjectStore(STORES.weeklyReviews, { keyPath: 'id' });
          wr.createIndex('weekStart', 'weekStart');
        }
        // Media vault uploads
        if (!db.objectStoreNames.contains(STORES.uploads)) {
          const ups = db.createObjectStore(STORES.uploads, { keyPath: 'id' });
          ups.createIndex('createdAt', 'createdAt');
        }
        // Digital vault resources
        if (!db.objectStoreNames.contains(STORES.vaultResources)) {
          const vr = db.createObjectStore(STORES.vaultResources, { keyPath: 'id' });
          vr.createIndex('userId', 'userId');
        }
        // Focus timer sessions (offline-first analytics & streak storage)
        if (!db.objectStoreNames.contains(STORES.focusSessions)) {
          const fsStore = db.createObjectStore(STORES.focusSessions, { keyPath: 'id' });
          fsStore.createIndex('localDate', 'localDate');
          fsStore.createIndex('userId', 'userId');
          fsStore.createIndex('completedAt', 'completedAt');
        }
        // Durable, coalesced offline mutation queue. Adding this store is
        // additive: all existing user stores remain untouched on upgrade.
        if (!db.objectStoreNames.contains(STORES.syncQueue)) {
          const queue = db.createObjectStore(STORES.syncQueue, { keyPath: 'key' });
          queue.createIndex('updatedAt', 'updatedAt');
        }
      },
    });
  }
  return dbPromise;
}

export type SyncQueueEntityType = 'tasks' | 'daily_routines' | 'notes' | 'settings' | 'groceries' | 'projects' | 'roadmap' | 'focus_sessions' | 'vault_items';
export interface SyncQueueRecord {
  key: string;
  entityType: SyncQueueEntityType;
  entityId: string;
  operation: 'upsert' | 'delete';
  payload: unknown;
  updatedAt: string;
  retryCount: number;
  lastError?: string;
}

export async function putSyncQueueRecord(record: SyncQueueRecord): Promise<void> {
  const db = await getDB();
  await db.put(STORES.syncQueue, record);
}
export async function getSyncQueueRecords(): Promise<SyncQueueRecord[]> {
  const db = await getDB();
  return (await db.getAll(STORES.syncQueue)) as SyncQueueRecord[];
}
export async function deleteSyncQueueRecord(key: string): Promise<void> {
  const db = await getDB();
  await db.delete(STORES.syncQueue, key);
}

// ─── Settings ────────────────────────────────────────────────────────────────

export async function getSettings(): Promise<AppSettings | undefined> {
  const db = await getDB();
  const raw = await db.get(STORES.settings, 'app');
  if (!raw) return undefined;
  // Gracefully merge with defaults for newly added fields
  return {
    ...getDefaultSettings(),
    ...raw,
    lifeAreas: raw.lifeAreas && raw.lifeAreas.length > 0 ? raw.lifeAreas : DEFAULT_LIFE_AREAS,
    appearance: { ...DEFAULT_APPEARANCE, ...(raw.appearance || {}) },
    aiSettings: { ...DEFAULT_AI_SETTINGS, ...(raw.aiSettings || {}) },
    taskLists: Array.isArray(raw.taskLists) && raw.taskLists.length > 0 ? raw.taskLists : undefined,
  };
}

export async function saveSettings(settings: AppSettings): Promise<void> {
  const db = await getDB();
  await db.put(STORES.settings, settings, 'app');
}

// ─── Tasks ───────────────────────────────────────────────────────────────────

export async function getAllTasks(): Promise<Task[]> {
  const db = await getDB();
  const rows = (await db.getAll(STORES.tasks)) as Task[];
  return rows.map((t) => normalizeTaskStarAndSubtasks(normalizeTaskSubtasks(t)));
}

export async function getTasksByDate(date: string): Promise<Task[]> {
  const db = await getDB();
  const index = db.transaction(STORES.tasks).store.index('dueDate');
  const rows = (await index.getAll(date)) as Task[];
  return rows.map((t) => normalizeTaskStarAndSubtasks(normalizeTaskSubtasks(t)));
}

export async function saveTask(task: Task): Promise<void> {
  const db = await getDB();
  await db.put(STORES.tasks, normalizeTaskStarAndSubtasks(normalizeTaskSubtasks(task)));
}

export async function saveTasksBatch(tasks: Task[]): Promise<void> {
  await saveManyLocalOnly(STORES.tasks, tasks.map((t) => normalizeTaskStarAndSubtasks(normalizeTaskSubtasks(t))));
}

export async function deleteTask(id: string): Promise<void> {
  const db = await getDB();
  await db.delete(STORES.tasks, id);
}

export async function deleteTasksBatch(ids: string[]): Promise<void> {
  await deleteManyLocalOnly(STORES.tasks, ids);
}

// ─── Schedules ───────────────────────────────────────────────────────────────

export async function getAllSchedules(): Promise<ScheduleEntry[]> {
  const db = await getDB();
  return db.getAll(STORES.schedules);
}

export async function saveSchedule(schedule: ScheduleEntry): Promise<void> {
  const db = await getDB();
  await db.put(STORES.schedules, schedule);
}

export async function saveSchedulesBatch(schedules: ScheduleEntry[]): Promise<void> {
  await saveManyLocalOnly(STORES.schedules, schedules);
}

export async function deleteSchedule(id: string): Promise<void> {
  const db = await getDB();
  await db.delete(STORES.schedules, id);
}

// ─── Notes ───────────────────────────────────────────────────────────────────

export async function getAllNotes(): Promise<Note[]> {
  const db = await getDB();
  const all = await db.getAll(STORES.notes);
  return all.sort((a, b) => (b.updatedAt || '').localeCompare(a.updatedAt || ''));
}

export async function saveNote(note: Note): Promise<void> {
  const db = await getDB();
  await db.put(STORES.notes, note);
}

export async function saveNotesBatch(notes: Note[]): Promise<void> {
  await saveManyLocalOnly(STORES.notes, notes);
}

export async function replaceAllNotes(notes: Note[]): Promise<void> {
  if (typeof indexedDB === 'undefined') return;
  const db = await getDB();
  const tx = db.transaction(STORES.notes, 'readwrite');
  await tx.store.clear();
  for (const item of notes) {
    void tx.store.put(item);
  }
  await tx.done;
}

export async function deleteNote(id: string): Promise<void> {
  const db = await getDB();
  await db.delete(STORES.notes, id);
}

// ─── Daily Records ────────────────────────────────────────────────────────────

export async function getAllDailyRecords(): Promise<DailyRecord[]> {
  const db = await getDB();
  return db.getAll(STORES.dailyRecords);
}

export async function getDailyRecord(date: string): Promise<DailyRecord | undefined> {
  const db = await getDB();
  return db.get(STORES.dailyRecords, date);
}

export async function saveDailyRecord(record: DailyRecord): Promise<void> {
  const db = await getDB();
  await db.put(STORES.dailyRecords, record);
}

export async function saveDailyRecordsBatch(records: DailyRecord[]): Promise<void> {
  await saveManyLocalOnly(STORES.dailyRecords, records);
}

// ─── Roadmap Milestones ───────────────────────────────────────────────────────

export async function getAllMilestones(): Promise<RoadmapMilestone[]> {
  const db = await getDB();
  const all = await db.getAll(STORES.roadmapMilestones);
  return all.sort((a, b) => a.month - b.month);
}

export async function saveMilestone(milestone: RoadmapMilestone): Promise<void> {
  const db = await getDB();
  await db.put(STORES.roadmapMilestones, milestone);
}

export async function saveMilestonesBatch(milestones: RoadmapMilestone[]): Promise<void> {
  await saveManyLocalOnly(STORES.roadmapMilestones, milestones);
}

// ─── Projects ────────────────────────────────────────────────────────────────

export async function getAllProjects(): Promise<Project[]> {
  const db = await getDB();
  return db.getAll(STORES.projects);
}

export async function saveProject(project: Project): Promise<void> {
  const db = await getDB();
  await db.put(STORES.projects, project);
}

export async function saveProjectsBatch(projects: Project[]): Promise<void> {
  await saveManyLocalOnly(STORES.projects, projects);
}

export async function deleteProject(id: string): Promise<void> {
  const db = await getDB();
  await db.delete(STORES.projects, id);
}

// ─── Media Vault Uploads & Digital Vault Resources ────────────────────────────

export async function getAllUploads(): Promise<UserUpload[]> {
  if (typeof indexedDB === 'undefined') return [];
  const db = await getDB();
  const all = (await db.getAll(STORES.uploads)) as UserUpload[];
  return all.sort((a, b) => (b.createdAt || '').localeCompare(a.createdAt || ''));
}

export async function saveUploadRecord(upload: UserUpload): Promise<void> {
  if (typeof indexedDB === 'undefined') return;
  const db = await getDB();
  await db.put(STORES.uploads, upload);
}

export async function deleteUploadRecord(id: string): Promise<void> {
  if (typeof indexedDB === 'undefined') return;
  const db = await getDB();
  await db.delete(STORES.uploads, id);
}

export async function replaceAllUploads(uploads: UserUpload[]): Promise<void> {
  if (typeof indexedDB === 'undefined') return;
  const db = await getDB();
  const tx = db.transaction(STORES.uploads, 'readwrite');
  await tx.store.clear();
  for (const item of uploads) {
    await tx.store.put(item);
  }
  await tx.done;
}

export async function getVaultResourcesByUser(userId: string): Promise<VaultResource[]> {
  if (typeof indexedDB === 'undefined') return [];
  const db = await getDB();
  const all = (await db.getAllFromIndex(STORES.vaultResources, 'userId', userId)) as VaultResource[];
  return all.sort((a, b) => (b.createdAt || '').localeCompare(a.createdAt || ''));
}

export async function saveVaultResourceRecord(resource: VaultResource): Promise<void> {
  if (typeof indexedDB === 'undefined') return;
  const db = await getDB();
  await db.put(STORES.vaultResources, resource);
}

export async function deleteVaultResourceRecord(id: string): Promise<void> {
  if (typeof indexedDB === 'undefined') return;
  const db = await getDB();
  await db.delete(STORES.vaultResources, id);
}

export async function replaceUserVaultResources(userId: string, resources: VaultResource[]): Promise<void> {
  if (typeof indexedDB === 'undefined') return;
  const db = await getDB();
  const tx = db.transaction(STORES.vaultResources, 'readwrite');
  const existingKeys = await tx.store.index('userId').getAllKeys(userId);
  for (const key of existingKeys) {
    await tx.store.delete(key);
  }
  for (const item of resources) {
    await tx.store.put(item);
  }
  await tx.done;
}

// ─── Generic store helpers ────────────────────────────────────────────────────

export async function saveManyLocalOnly<T>(storeName: string, items: T[]): Promise<void> {
  if (typeof indexedDB === 'undefined' || items.length === 0) return;
  const db = await getDB();
  const tx = db.transaction(storeName, 'readwrite');
  for (const item of items) {
    void tx.store.put(item);
  }
  await tx.done;
}

export async function deleteManyLocalOnly(storeName: string, ids: string[]): Promise<void> {
  if (typeof indexedDB === 'undefined' || ids.length === 0) return;
  const db = await getDB();
  const tx = db.transaction(storeName, 'readwrite');
  for (const id of ids) {
    void tx.store.delete(id);
  }
  await tx.done;
}

export async function getAllFromStore<T>(storeName: string): Promise<T[]> {
  const db = await getDB();
  const local = await db.getAll(storeName);

  const tableName = STORE_TO_TABLE_MAP[storeName];
  if (!tableName) return local;

  try {
    const supabase = getSupabase();
    if (!supabase) return local;
    const authCheck = await ensureActiveSupabaseSession({ client: supabase });
    if (!authCheck.valid || !authCheck.userId) return local;

    const { data, error } = await supabase
      .from(tableName)
      .select('*')
      .eq('user_id', authCheck.userId);

    if (!error && data && data.length > 0) {
      const cloudItems = data.map(dbRowToObject) as T[];
      await saveManyLocalOnly(storeName, cloudItems);
      return cloudItems;
    }
  } catch {}

  return local;
}

export async function saveToStore<T>(storeName: string, item: T): Promise<void> {
  const db = await getDB();
  await db.put(storeName, item);

  const tableName = STORE_TO_TABLE_MAP[storeName];
  if (!tableName) return;

  try {
    const supabase = getSupabase();
    if (!supabase) return;
    const authCheck = await ensureActiveSupabaseSession({ client: supabase });
    if (!authCheck.valid || !authCheck.userId) return;

    const payload = objectToDbRow(item, authCheck.userId);
    await supabase.from(tableName).upsert(payload, { onConflict: 'id' });
  } catch {}
}

export async function deleteFromStore(storeName: string, id: string): Promise<void> {
  const db = await getDB();
  await db.delete(storeName, id);

  const tableName = STORE_TO_TABLE_MAP[storeName];
  if (!tableName) return;

  try {
    const supabase = getSupabase();
    if (!supabase) return;
    const authCheck = await ensureActiveSupabaseSession({ client: supabase });
    if (!authCheck.valid || !authCheck.userId) return;

    await supabase.from(tableName).delete().eq('id', id).eq('user_id', authCheck.userId);
  } catch {}
}

// ─── Focus Timer Sessions (IndexedDB Offline-First Store) ───────────────────

export async function getAllFocusSessions(): Promise<FocusSessionRecord[]> {
  if (typeof indexedDB === 'undefined') return [];
  const db = await getDB();
  const rows = (await db.getAll(STORES.focusSessions)) as FocusSessionRecord[];
  return rows.sort((a, b) => (b.completedAt || '').localeCompare(a.completedAt || ''));
}

export async function saveFocusSession(session: FocusSessionRecord): Promise<void> {
  if (typeof indexedDB === 'undefined') return;
  const db = await getDB();
  await db.put(STORES.focusSessions, session);
}

export async function saveFocusSessionsBatch(sessions: FocusSessionRecord[]): Promise<void> {
  if (typeof indexedDB === 'undefined' || sessions.length === 0) return;
  await saveManyLocalOnly(STORES.focusSessions, sessions);
}

export async function clearFocusSessions(): Promise<void> {
  if (typeof indexedDB === 'undefined') return;
  const db = await getDB();
  await db.clear(STORES.focusSessions);
}

// ─── Daily / Weekly Checklist Persistence (Local storage with daily key) ─────

export function getStoredChecklist(key: string): Record<string, boolean> {
  try {
    const raw = localStorage.getItem(`lifemap_chk_${key}`);
    return raw ? JSON.parse(raw) : {};
  } catch {
    return {};
  }
}

export function saveStoredChecklist(key: string, checked: Record<string, boolean>): void {
  try {
    localStorage.setItem(`lifemap_chk_${key}`, JSON.stringify(checked));
  } catch {
    // ignore quota error
  }
}

// ─── Export / Import ──────────────────────────────────────────────────────────

export async function exportAllData(): Promise<AppData> {
  const db = await getDB();
  const [
    settings,
    tasks,
    schedules,
    notes,
    dailyRecords,
    roadmapMilestones,
    communicationEntries,
    careerItems,
    internshipApplications,
    projects,
    contentItems,
    healthEntries,
    weeklyReviews,
  ] = await Promise.all([
    db.get(STORES.settings, 'app'),
    db.getAll(STORES.tasks),
    db.getAll(STORES.schedules),
    db.getAll(STORES.notes),
    db.getAll(STORES.dailyRecords),
    db.getAll(STORES.roadmapMilestones),
    db.getAll(STORES.communicationEntries),
    db.getAll(STORES.careerItems),
    db.getAll(STORES.internshipApplications),
    db.getAll(STORES.projects),
    db.getAll(STORES.contentItems),
    db.getAll(STORES.healthEntries),
    db.getAll(STORES.weeklyReviews),
  ]);

  const resolvedSettings = settings ?? getDefaultSettings();
  return {
    exportedAt: new Date().toISOString(),
    version: 2,
    schemaVersion: '2.0.0',
    settings: resolvedSettings,
    tasks: (tasks as Task[]).map((t) => normalizeTaskStarAndSubtasks(normalizeTaskSubtasks(t))),
    taskLists: resolvedSettings.taskLists,
    schedules,
    notes,
    dailyRecords,
    roadmapMilestones,
    communicationEntries,
    careerItems,
    internshipApplications,
    projects,
    contentItems,
    healthEntries,
    weeklyReviews,
  };
}

const IMPORT_STORE_ENTRIES: ReadonlyArray<
  readonly [Exclude<keyof typeof STORES, 'settings'>, Exclude<keyof AppData, 'settings'>]
> = [
  ['tasks', 'tasks'],
  ['schedules', 'schedules'],
  ['notes', 'notes'],
  ['dailyRecords', 'dailyRecords'],
  ['roadmapMilestones', 'roadmapMilestones'],
  ['communicationEntries', 'communicationEntries'],
  ['careerItems', 'careerItems'],
  ['internshipApplications', 'internshipApplications'],
  ['projects', 'projects'],
  ['contentItems', 'contentItems'],
  ['healthEntries', 'healthEntries'],
  ['weeklyReviews', 'weeklyReviews'],
];

async function writeImportData(
  data: AppData,
  clearExisting: boolean,
  includeSettings = true
): Promise<void> {
  // Validate basic structure
  if (!data || typeof data !== 'object') throw new Error('Invalid data: not an object');
  if (!Array.isArray(data.tasks)) throw new Error('Invalid data: tasks must be an array');
  if (!Array.isArray(data.projects)) throw new Error('Invalid data: projects must be an array');

  const db = await getDB();
  const tx = db.transaction(Object.values(STORES), 'readwrite');
  const settingsStore = tx.objectStore(STORES.settings);

  if (clearExisting) {
    await settingsStore.clear();
    if (includeSettings && data.settings) {
      await settingsStore.put(
        data.taskLists && !data.settings.taskLists
          ? { ...data.settings, taskLists: data.taskLists }
          : data.settings,
        'app'
      );
    } else if (data.taskLists && data.taskLists.length > 0) {
      const fallbackSettings = getDefaultSettings();
      await settingsStore.put({ ...fallbackSettings, taskLists: data.taskLists }, 'app');
    }
  } else if (includeSettings && data.settings) {
    const existing = (await settingsStore.get('app')) as AppSettings | undefined;
    const baseSettings = existing ?? getDefaultSettings();
    const mergedTaskLists: TaskList[] | undefined =
      data.taskLists ?? data.settings.taskLists ?? baseSettings.taskLists;
    const mergedSettings: AppSettings = {
      ...baseSettings,
      ...data.settings,
      appearance: {
        ...baseSettings.appearance,
        ...(data.settings.appearance ?? {}),
      },
      ...(mergedTaskLists ? { taskLists: mergedTaskLists } : {}),
    };
    await settingsStore.put(mergedSettings, 'app');
  } else if (data.taskLists && data.taskLists.length > 0) {
    const existing = (await settingsStore.get('app')) as AppSettings | undefined;
    const baseSettings = existing ?? getDefaultSettings();
    await settingsStore.put({ ...baseSettings, taskLists: data.taskLists }, 'app');
  }

  for (const [storeKey, dataKey] of IMPORT_STORE_ENTRIES) {
    const store = tx.objectStore(STORES[storeKey]);
    if (clearExisting) {
      await store.clear();
    }
    const items = (data[dataKey] as unknown[] | undefined) ?? [];
    for (const item of items) {
      await store.put(
        dataKey === 'tasks'
          ? normalizeTaskStarAndSubtasks(normalizeTaskSubtasks(item as Task))
          : item
      );
    }
  }

  await tx.done;
}

/**
 * Replaces all local IndexedDB stores with the contents of an Orbit backup snapshot.
 */
export async function importAllData(data: AppData): Promise<void> {
  await writeImportData(data, true, true);
}

/**
 * Merges an Orbit backup snapshot into local IndexedDB stores by record primary key (`id` / `date`).
 */
export async function mergeImportData(
  data: AppData,
  options?: { includeSettings?: boolean }
): Promise<void> {
  await writeImportData(data, false, options?.includeSettings ?? true);
}

export async function clearAllData(): Promise<void> {
  if (typeof indexedDB === 'undefined') return;
  const db = await getDB();
  const tx = db.transaction(Object.values(STORES), 'readwrite');
  for (const store of Object.values(STORES)) {
    await tx.objectStore(store).clear();
  }
  await tx.done;
}

const USER_LOCAL_STORAGE_PREFIXES = [
  'lifemap_chk_',
  'lifeos_vault_',
  'lifeos_groceries_',
  'lifeos_task_lists_',
  'lifeos_focus_',
  'lifeos_timetable_mission_draft_',
  'career_',
  'comm_',
  'creativity_',
  'health_',
];

const USER_LOCAL_STORAGE_EXACT_KEYS = [
  'lifeos_auth_session',
  'lifeos.daily_task_completions.v1',
  'lifeos.custom_task_lists.v1',
  'lifeos.notes.extra_meta.v1',
  'nova_conversations_v4',
  'nova_active_conversation_id_v4',
  'newspro_articles_cache_v2',
  'lifeos_google_news_bookmarks',
  'lifeos_followed_topics',
  'lifeos_pre_import_rollback_snapshot_v1',
];

const PRE_IMPORT_ROLLBACK_KEY = 'lifeos_pre_import_rollback_snapshot_v1';

export interface PreImportRollbackRecord {
  savedAt: string;
  data: AppData;
}

/**
 * Stores an automatic safety snapshot before destructive backup restoration so
 * partial failures or unintended imports can roll back cleanly.
 */
export function savePreImportRollbackSnapshot(data: AppData): boolean {
  if (typeof window === 'undefined' || !('localStorage' in window)) return false;
  try {
    const record: PreImportRollbackRecord = {
      savedAt: new Date().toISOString(),
      data,
    };
    window.localStorage.setItem(PRE_IMPORT_ROLLBACK_KEY, JSON.stringify(record));
    return true;
  } catch {
    return false;
  }
}

export function getPreImportRollbackSnapshot(): PreImportRollbackRecord | null {
  if (typeof window === 'undefined' || !('localStorage' in window)) return null;
  try {
    const raw = window.localStorage.getItem(PRE_IMPORT_ROLLBACK_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as PreImportRollbackRecord;
    if (!parsed || typeof parsed.savedAt !== 'string' || !parsed.data || !Array.isArray(parsed.data.tasks)) {
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}

export function clearPreImportRollbackSnapshot(): void {
  if (typeof window === 'undefined' || !('localStorage' in window)) return;
  try {
    window.localStorage.removeItem(PRE_IMPORT_ROLLBACK_KEY);
  } catch {
    // Ignore storage error
  }
}

/**
 * Clears all IndexedDB stores and per-user local caches on sign-out or account switch
 * so another account signing into the same browser never sees prior user records.
 */
export async function clearAllUserLocalData(options?: { preserveAuthTokens?: boolean }): Promise<void> {
  try {
    await clearAllData();
  } catch {
    // Ignore IndexedDB cleanup failures in constrained contexts
  }

  disconnectGoogleTasks();

  if (typeof window === 'undefined') return;
  try {
    for (const exactKey of USER_LOCAL_STORAGE_EXACT_KEYS) {
      localStorage.removeItem(exactKey);
    }

    for (let i = localStorage.length - 1; i >= 0; i--) {
      const key = localStorage.key(i);
      if (!key) continue;

      if (USER_LOCAL_STORAGE_PREFIXES.some((prefix) => key.startsWith(prefix))) {
        localStorage.removeItem(key);
        continue;
      }

      if (
        !options?.preserveAuthTokens &&
        (key === 'lifeos_auth_user' ||
          key === 'lifeos_guest_mode' ||
          key === 'lifeos_supabase_auth_token' ||
          ((key.startsWith('sb-') || key.startsWith('lifeos_')) && key.endsWith('-auth-token')))
      ) {
        localStorage.removeItem(key);
      }
    }

    if (typeof sessionStorage !== 'undefined') {
      sessionStorage.removeItem('lifeos_migrated_users');
    }
    void clearAllNoteMediaStorage();
    window.dispatchEvent(new CustomEvent('lifeos:clear-note-cache'));
  } catch {
    // Ignore storage cleanup errors
  }
}


// ─── Defaults ────────────────────────────────────────────────────────────────

export function getDefaultSettings(): AppSettings {
  return {
    theme: 'dark',
    displayName: 'Sastivelan',
    lifeAreaWeights: {
      technical: 50,
      communication: 15,
      career: 15,
      creativity: 10,
      health: 10,
    },
    lifeAreas: DEFAULT_LIFE_AREAS,
    appearance: {
      ...DEFAULT_APPEARANCE,
      themePreset: 'purple-fantasy',
      accentColor: '#c084fc',
      wallpaperId: 'sakura-night',
      backgroundImageUrl: '/wallpapers/sakura-night.svg',
    },
    personalization: DEFAULT_PERSONALIZATION,
    aiSettings: DEFAULT_AI_SETTINGS,
    workingHoursStart: '07:00',
    workingHoursEnd: '22:00',
    timezone: Intl.DateTimeFormat().resolvedOptions().timeZone,
    dataVersion: 2,
    taskLists: createDefaultTaskLists(),
  };
}
