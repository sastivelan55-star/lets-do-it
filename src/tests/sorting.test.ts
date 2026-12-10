import { describe, it, expect, beforeEach } from 'vitest';
import {
  sortTasks,
  sortProjects,
  sortNotes,
  sortGroceryItems,
  sortNewsArticles,
  loadSortPreference,
  saveSortPreference,
  TASK_SORT_OPTIONS,
  type TaskSortOption,
} from '../utils/sortUtils';

describe('Sorting Utilities & Persistence', () => {
  beforeEach(() => {
    if (typeof window !== 'undefined' && window.localStorage) {
      window.localStorage.clear();
    }
  });

  const sampleTasks = [
    {
      id: '1',
      title: 'zebra task',
      createdAt: '2026-12-01T10:00:00Z',
      updatedAt: '2026-12-02T10:00:00Z',
      dueDate: '2026-12-15',
      priority: 'low',
      status: 'pending',
      cleared: false,
    },
    {
      id: '2',
      title: 'Alpha task',
      createdAt: '2026-12-03T10:00:00Z',
      updatedAt: '2026-12-05T10:00:00Z',
      dueDate: undefined,
      priority: 'critical',
      status: 'completed',
      cleared: true,
    },
    {
      id: '3',
      title: 'beta task',
      createdAt: '2026-12-02T10:00:00Z',
      updatedAt: '2026-12-04T10:00:00Z',
      dueDate: '2026-12-10',
      priority: 'high',
      status: 'pending',
      cleared: false,
    },
  ];

  it('does not mutate the original array', () => {
    const original = [...sampleTasks];
    const sorted = sortTasks(sampleTasks, 'title_asc');
    expect(sampleTasks).toEqual(original);
    expect(sorted).not.toBe(sampleTasks);
  });

  it('sorts by Recently Created and Oldest Created', () => {
    expect(sortTasks(sampleTasks, 'created_desc').map((t) => t.id)).toEqual(['2', '3', '1']);
    expect(sortTasks(sampleTasks, 'created_asc').map((t) => t.id)).toEqual(['1', '3', '2']);
  });

  it('sorts by Due Date (Earliest & Latest) keeping missing dates at the end', () => {
    expect(sortTasks(sampleTasks, 'due_asc').map((t) => t.id)).toEqual(['3', '1', '2']);
    expect(sortTasks(sampleTasks, 'due_desc').map((t) => t.id)).toEqual(['1', '3', '2']);
  });

  it('sorts by Priority (Highest & Lowest)', () => {
    expect(sortTasks(sampleTasks, 'priority_desc').map((t) => t.id)).toEqual(['2', '3', '1']);
    expect(sortTasks(sampleTasks, 'priority_asc').map((t) => t.id)).toEqual(['1', '3', '2']);
  });

  it('sorts Alphabetically (A-Z and Z-A) case-insensitively', () => {
    expect(sortTasks(sampleTasks, 'title_asc').map((t) => t.id)).toEqual(['2', '3', '1']);
    expect(sortTasks(sampleTasks, 'title_desc').map((t) => t.id)).toEqual(['1', '3', '2']);
  });

  it('sorts by Recently Updated and Status', () => {
    expect(sortTasks(sampleTasks, 'updated_desc').map((t) => t.id)).toEqual(['2', '3', '1']);
    expect(sortTasks(sampleTasks, 'status').map((t) => t.id)).toEqual(['3', '1', '2']);
  });

  it('sorts projects, notes, grocery items, and news articles', () => {
    expect(
      sortProjects(
        [
          { name: 'Beta', status: 'planned' },
          { name: 'Alpha', status: 'in-progress' },
        ],
        'title_asc'
      ).map((p) => p.name)
    ).toEqual(['Alpha', 'Beta']);

    expect(
      sortNotes(
        [
          { title: 'Note B', updatedAt: '2026-12-01T00:00:00Z' },
          { title: 'Note A', updatedAt: '2026-12-05T00:00:00Z' },
        ],
        'updated_desc'
      ).map((n) => n.title)
    ).toEqual(['Note A', 'Note B']);

    expect(
      sortGroceryItems(
        [
          { name: 'Milk', isPurchased: true },
          { name: 'Apples', isPurchased: false },
        ],
        'status'
      ).map((g) => g.name)
    ).toEqual(['Apples', 'Milk']);

    expect(
      sortNewsArticles(
        [
          { title: 'Old', publishedAt: '2026-12-01T00:00:00Z' },
          { title: 'New', publishedAt: '2026-12-08T00:00:00Z' },
        ],
        'published_desc'
      ).map((a) => a.title)
    ).toEqual(['New', 'Old']);
  });

  it('persists and restores sort preferences per page', () => {
    const store = new Map<string, string>();
    const prevWindow = globalThis.window;
    (globalThis as unknown as { window: unknown }).window = {
      localStorage: {
        getItem: (k: string) => store.get(k) ?? null,
        setItem: (k: string, v: string) => store.set(k, v),
        clear: () => store.clear(),
      },
    };
    try {
      const allowed = TASK_SORT_OPTIONS.map((o) => o.value) as TaskSortOption[];
      expect(loadSortPreference('tasks', 'created_desc', allowed)).toBe('created_desc');
      saveSortPreference('tasks', 'priority_desc');
      expect(loadSortPreference('tasks', 'created_desc', allowed)).toBe('priority_desc');
    } finally {
      (globalThis as unknown as { window: unknown }).window = prevWindow;
    }
  });
});
