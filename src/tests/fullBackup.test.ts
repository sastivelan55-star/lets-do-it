import { describe, it, expect } from 'vitest';
import { buildFullBackupSnapshot } from '../context/AppContext';
import { getDefaultSettings } from '../db/storage';
import type { Task, Note, Project, RoadmapMilestone } from '../types';

describe('Full JSON Backup Snapshot', () => {
  it('exports tasks, routines, notes, projects, roadmap milestones, and groceries cleanly', () => {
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
        title: 'Ship backup feature',
        lifeArea: 'technical',
        priority: 'high',
        status: 'not-started',
        dueDate: '2026-12-04',
        createdAt: '2026-12-04T08:00:00Z',
        updatedAt: '2026-12-04T08:00:00Z',
      },
      {
        id: 'r1',
        title: 'Morning DSA Warmup',
        lifeArea: 'technical',
        priority: 'medium',
        status: 'not-started',
        dueDate: '2026-12-04',
        isRoutine: true,
        recurring: 'daily',
        createdAt: '2026-12-01T06:00:00Z',
        updatedAt: '2026-12-04T06:00:00Z',
      },
    ];

    const liveNotes: Note[] = [
      {
        id: 'n1',
        title: 'System Design Notes',
        content: 'Consistent hashing ring',
        category: 'System Design',
        isPinned: true,
        createdAt: '2026-12-04T08:00:00Z',
        updatedAt: '2026-12-04T08:00:00Z',
      },
    ];

    const liveProjects: Project[] = [
      {
        id: 'p1',
        name: 'Orbit App',
        description: 'Productivity & AI command center',
        status: 'in-progress',
        technologies: ['React', 'TypeScript'],
        goals: [],
        tasks: [],
        milestones: [],
        createdAt: '2026-12-01T00:00:00Z',
        updatedAt: '2026-12-04T00:00:00Z',
      },
    ];

    const liveMilestones: RoadmapMilestone[] = [
      {
        id: 'm1',
        month: 1,
        title: 'Foundations & Architecture',
        description: 'Core delivery',
        status: 'in-progress',
        subtasks: [],
        learningSessions: [],
      },
    ];

    const snapshot = buildFullBackupSnapshot(baseData, {
      settings: getDefaultSettings(),
      tasks: liveTasks,
      schedules: [],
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
            name: 'Organic Milk',
            quantity: 2,
            unit: 'litre',
            category: 'dairy',
            isPurchased: false,
            createdAt: '2026-12-04T00:00:00Z',
            updatedAt: '2026-12-04T00:00:00Z',
          },
        ],
      },
    });

    expect(snapshot.version).toBe(2);
    expect(snapshot.exportedAt).toBeTruthy();
    expect(snapshot.tasks).toHaveLength(2);
    expect(snapshot.routines?.map((r) => r.id)).toEqual(['r1']);
    expect(snapshot.notes).toHaveLength(1);
    expect(snapshot.projects).toHaveLength(1);
    expect(snapshot.roadmapMilestones).toHaveLength(1);
    expect(snapshot.groceries?.lists).toHaveLength(1);
    expect(snapshot.groceries?.items).toHaveLength(1);
    expect(snapshot.groceries?.items[0]?.name).toBe('Organic Milk');
  });
});
