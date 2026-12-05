import { describe, it, expect } from 'vitest';
import {
  buildFullBackupSnapshot,
  parseAndValidateBackupJson,
} from '../context/AppContext';
import { getDefaultSettings } from '../db/storage';
import type { Task, Note, Project, RoadmapMilestone, ScheduleEntry } from '../types';

function makeValidBackupJson(): string {
  const baseData = {
    settings: getDefaultSettings(),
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
  };

  const liveTasks: Task[] = [
    {
      id: 't1',
      title: 'Ship restore flow',
      lifeArea: 'technical',
      priority: 'high',
      status: 'not-started',
      dueDate: '2026-12-05',
      createdAt: '2026-12-05T08:00:00Z',
      updatedAt: '2026-12-05T08:00:00Z',
    },
    {
      id: 'r1',
      title: 'Daily Algorithms Warmup',
      lifeArea: 'technical',
      priority: 'medium',
      status: 'not-started',
      dueDate: '2026-12-05',
      isRoutine: true,
      recurring: 'daily',
      createdAt: '2026-12-01T06:00:00Z',
      updatedAt: '2026-12-05T06:00:00Z',
    },
  ];

  const liveSchedules: ScheduleEntry[] = [
    {
      id: 's1',
      date: '2026-12-05',
      startTime: '09:00',
      endTime: '10:30',
      title: 'Deep Focus Block',
      createdAt: '2026-12-05T07:00:00Z',
      updatedAt: '2026-12-05T07:00:00Z',
    },
  ];

  const liveNotes: Note[] = [
    {
      id: 'n1',
      title: 'Backup Architecture',
      content: 'Validate before confirming replace or merge.',
      category: 'Engineering',
      isPinned: true,
      createdAt: '2026-12-05T08:00:00Z',
      updatedAt: '2026-12-05T08:00:00Z',
    },
  ];

  const liveProjects: Project[] = [
    {
      id: 'p1',
      name: 'Orbit Productivity OS',
      description: 'Personal command center',
      status: 'in-progress',
      technologies: ['React', 'TypeScript'],
      goals: [],
      tasks: [],
      milestones: [],
      createdAt: '2026-12-01T00:00:00Z',
      updatedAt: '2026-12-05T00:00:00Z',
    },
  ];

  const liveMilestones: RoadmapMilestone[] = [
    {
      id: 'm1',
      month: 1,
      title: 'Production Hardening',
      description: 'Backups, offline resync, and error boundaries',
      status: 'in-progress',
      subtasks: [],
      learningSessions: [],
    },
  ];

  const snapshot = buildFullBackupSnapshot(baseData, {
    settings: getDefaultSettings(),
    tasks: liveTasks,
    schedules: liveSchedules,
    notes: liveNotes,
    uploads: [],
    projects: liveProjects,
    milestones: liveMilestones,
    dailyRecords: [],
    communicationSessions: [],
    groceries: {
      activeListId: 'list-weekly',
      lists: [
        {
          id: 'list-weekly',
          name: 'Weekly Groceries',
          color: '#10b981',
          createdAt: '2026-12-04T00:00:00Z',
          updatedAt: '2026-12-04T00:00:00Z',
        },
      ],
      items: [
        {
          id: 'g1',
          listId: 'list-weekly',
          name: 'Almond Milk',
          quantity: 1,
          unit: 'litre',
          category: 'dairy',
          isPurchased: false,
          createdAt: '2026-12-04T00:00:00Z',
          updatedAt: '2026-12-04T00:00:00Z',
        },
      ],
    },
  });

  return JSON.stringify(snapshot);
}

describe('Backup JSON Parsing & Validation', () => {
  it('parses and validates a complete v2 Orbit backup round-trip cleanly', () => {
    const validated = parseAndValidateBackupJson(makeValidBackupJson());

    expect(validated.summary.version).toBe(2);
    expect(validated.summary.hasSettings).toBe(true);
    expect(validated.summary.tasks).toBe(2);
    expect(validated.summary.routines).toBe(1);
    expect(validated.summary.notes).toBe(1);
    expect(validated.summary.projects).toBe(1);
    expect(validated.summary.milestones).toBe(1);
    expect(validated.summary.schedules).toBe(1);
    expect(validated.summary.groceryLists).toBe(1);
    expect(validated.summary.groceryItems).toBe(1);
    expect(validated.data.groceries?.items[0]?.name).toBe('Almond Milk');
  });

  it('deduplicates overlapping routines and merges unique routines into tasks', () => {
    const raw = JSON.stringify({
      tasks: [
        { id: 't1', title: 'Write tests' },
        { id: 'r1', title: 'Morning Run', isRoutine: true, recurring: 'daily' },
      ],
      routines: [
        { id: 'r1', title: 'Morning Run', isRoutine: true, recurring: 'daily' },
        { id: 'r2', title: 'Evening Review', recurring: 'daily' },
      ],
      projects: [],
    });

    const validated = parseAndValidateBackupJson(raw);

    expect(validated.summary.tasks).toBe(3);
    expect(validated.summary.routines).toBe(2);
    expect(validated.data.tasks.map((t) => t.id)).toEqual(['t1', 'r1', 'r2']);
    expect(validated.data.tasks.find((t) => t.id === 'r2')?.isRoutine).toBe(true);
  });

  it('tracks hasSettings=false when settings are omitted and normalizes grocery activeListId', () => {
    const raw = JSON.stringify({
      tasks: [{ id: 't1', title: 'Minimal task' }],
      projects: [],
      groceries: {
        lists: [{ id: 'list-custom', name: 'Pantry' }],
        items: [{ id: 'item-1', name: 'Rolled Oats' }],
      },
    });

    const validated = parseAndValidateBackupJson(raw);

    expect(validated.summary.hasSettings).toBe(false);
    expect(validated.summary.groceryLists).toBe(1);
    expect(validated.summary.groceryItems).toBe(1);
    expect(validated.data.groceries?.activeListId).toBe('list-custom');
  });

  it('rejects invalid JSON syntax', () => {
    expect(() => parseAndValidateBackupJson('{ broken json')).toThrow(/Invalid JSON syntax/i);
  });

  it('rejects non-object JSON root values', () => {
    expect(() => parseAndValidateBackupJson('[]')).toThrow(/root value must be a JSON object/i);
    expect(() => parseAndValidateBackupJson('"just a string"')).toThrow(/root value must be a JSON object/i);
    expect(() => parseAndValidateBackupJson('null')).toThrow(/root value must be a JSON object/i);
  });

  it('rejects unrelated JSON objects missing Orbit tasks or projects arrays', () => {
    expect(() => parseAndValidateBackupJson('{"hello": "world"}')).toThrow(/missing or invalid "tasks"/i);
    expect(() => parseAndValidateBackupJson('{"tasks": []}')).toThrow(/missing or invalid "projects"/i);
  });

  it('rejects malformed array items inside tasks, projects, notes, or dailyRecords', () => {
    expect(() =>
      parseAndValidateBackupJson(JSON.stringify({ tasks: [{ title: 'No ID' }], projects: [] }))
    ).toThrow(/tasks\[0\]\.id/i);

    expect(() =>
      parseAndValidateBackupJson(JSON.stringify({ tasks: [{ id: 't1' }], projects: [] }))
    ).toThrow(/tasks\[0\]\.title/i);

    expect(() =>
      parseAndValidateBackupJson(JSON.stringify({ tasks: [], projects: [{ id: 'p1' }] }))
    ).toThrow(/projects\[0\]\.name/i);

    expect(() =>
      parseAndValidateBackupJson(JSON.stringify({ tasks: [], projects: [], notes: [{}] }))
    ).toThrow(/notes\[0\]\.id/i);

    expect(() =>
      parseAndValidateBackupJson(JSON.stringify({ tasks: [], projects: [], dailyRecords: [{ date: '' }] }))
    ).toThrow(/dailyRecords\[0\]\.date/i);
  });

  it('rejects malformed optional stores such as routines, settings, and groceries', () => {
    expect(() =>
      parseAndValidateBackupJson(JSON.stringify({ tasks: [], projects: [], routines: 'invalid' }))
    ).toThrow(/"routines" must be an array/i);

    expect(() =>
      parseAndValidateBackupJson(JSON.stringify({ tasks: [], projects: [], settings: [] }))
    ).toThrow(/"settings" must be an object/i);

    expect(() =>
      parseAndValidateBackupJson(JSON.stringify({ tasks: [], projects: [], groceries: { lists: [] } }))
    ).toThrow(/"groceries\.lists" and "groceries\.items" must be arrays/i);

    expect(() =>
      parseAndValidateBackupJson(
        JSON.stringify({
          tasks: [],
          projects: [],
          groceries: { lists: [{ id: '', name: 'Bad' }], items: [] },
        })
      )
    ).toThrow(/groceries\.lists\[0\]\.id/i);
  });
});
