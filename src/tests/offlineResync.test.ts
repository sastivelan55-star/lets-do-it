import { describe, it, expect, beforeEach, vi } from 'vitest';
import { migrateLocalDataToCloud } from '../services/localMigrationService';
import * as storage from '../db/storage';
import * as taskService from '../services/taskService';

describe('Offline Status & Forced Auto-Resync Migration', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    const store: Record<string, string> = {};
    vi.stubGlobal('sessionStorage', {
      getItem: (k: string) => store[k] ?? null,
      setItem: (k: string, v: string) => {
        store[k] = v;
      },
      removeItem: (k: string) => {
        delete store[k];
      },
      clear: () => {
        Object.keys(store).forEach((k) => delete store[k]);
      },
    });
  });

  it('re-uploads newly created offline local tasks when force migration runs after reconnect', async () => {
    vi.spyOn(storage, 'getAllProjects').mockResolvedValue([]);
    vi.spyOn(storage, 'getAllMilestones').mockResolvedValue([]);
    vi.spyOn(storage, 'getAllSchedules').mockResolvedValue([]);
    vi.spyOn(storage, 'getAllNotes').mockResolvedValue([]);
    vi.spyOn(storage, 'getAllDailyRecords').mockResolvedValue([]);

    const createSpy = vi.spyOn(taskService, 'createCloudTask').mockResolvedValue({
      id: 'offline-task-1',
      title: 'Offline Task',
      lifeArea: 'technical',
      priority: 'medium',
      status: 'not-started',
      dueDate: '2026-12-04',
      createdAt: '2026-12-04T10:00:00Z',
      updatedAt: '2026-12-04T10:00:00Z',
    });

    // First initial session migration with no local tasks marks user migrated
    vi.spyOn(storage, 'getAllTasks').mockResolvedValueOnce([]);
    const initial = await migrateLocalDataToCloud('user-1', {
      tasks: [],
      projects: [],
      milestones: [],
      schedules: [],
      notes: [],
      dailyRecords: [],
    });
    expect(initial.tasksMigrated).toBe(0);

    // Simulate task saved locally while offline, then reconnect triggers force: true
    vi.spyOn(storage, 'getAllTasks').mockResolvedValueOnce([
      {
        id: 'offline-task-1',
        title: 'Offline Task',
        lifeArea: 'technical',
        priority: 'medium',
        status: 'not-started',
        dueDate: '2026-12-04',
        createdAt: '2026-12-04T10:00:00Z',
        updatedAt: '2026-12-04T10:00:00Z',
      },
    ]);

    const resync = await migrateLocalDataToCloud(
      'user-1',
      {
        tasks: [],
        projects: [],
        milestones: [],
        schedules: [],
        notes: [],
        dailyRecords: [],
      },
      { force: true }
    );

    expect(resync.tasksMigrated).toBe(1);
    expect(createSpy).toHaveBeenCalledTimes(1);
  });
});
