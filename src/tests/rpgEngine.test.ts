import { describe, it, expect } from 'vitest';
import {
  applyLedgerAward,
  buildTaskRewardKey,
  computeDynamicQuests,
  computeHunterProgress,
  computeProjectRaids,
  getHunterRankForLevel,
  getTaskRewardValues,
  reverseTaskRewardInLedger,
  xpRequiredForLevel,
  type PersistentRpgState,
} from '../utils/rpgEngine';
import type { Project, Task } from '../types';

describe('QUEST // ZERO Persistent RPG Engine', () => {
  const mkState = (): PersistentRpgState => ({
    userId: 'user-test-1',
    hunterName: 'Tester',
    ledger: [],
    unlockedCosmetics: [],
    equippedTitle: 'Beginner',
    acceptedBountyIds: [],
  });

  it('starts new hunters cleanly at Level 1 Beginner Hunter with 0 XP and 0 Gold', () => {
    const progress = computeHunterProgress([]);
    expect(progress.level).toBe(1);
    expect(progress.totalXp).toBe(0);
    expect(progress.goldBalance).toBe(0);
    expect(progress.rank).toBe('Beginner Hunter');
    expect(progress.nextLevelRequiredXp).toBe(xpRequiredForLevel(1));
  });

  it('calculates transparent task rewards by priority', () => {
    expect(getTaskRewardValues('low')).toEqual({ xp: 10, gold: 5 });
    expect(getTaskRewardValues('medium')).toEqual({ xp: 20, gold: 10 });
    expect(getTaskRewardValues('high')).toEqual({ xp: 30, gold: 18 });
    expect(getTaskRewardValues('critical')).toEqual({ xp: 50, gold: 30 });
  });

  it('prevents duplicate XP rewards on the same task key and supports reversal on reopen', () => {
    let s = mkState();
    const key = buildTaskRewardKey({ id: 't1', isRoutine: false, recurring: 'none' });

    const first = applyLedgerAward(s, {
      sourceKey: key,
      sourceType: 'task',
      taskId: 't1',
      xpDelta: 30,
      goldDelta: 18,
      reason: 'Completed: Deploy API',
    });
    expect(first.added).toBe(true);
    s = first.state;

    // Duplicate award attempt
    const dup = applyLedgerAward(s, {
      sourceKey: key,
      sourceType: 'task',
      taskId: 't1',
      xpDelta: 30,
      goldDelta: 18,
      reason: 'Completed: Deploy API',
    });
    expect(dup.added).toBe(false);
    expect(computeHunterProgress(dup.state.ledger).totalXp).toBe(30);

    // Reversal when reopened
    const rev = reverseTaskRewardInLedger(dup.state, key, 'Deploy API');
    expect(rev.reversed).toBe(true);
    expect(computeHunterProgress(rev.state.ledger).totalXp).toBe(0);
    expect(computeHunterProgress(rev.state.ledger).goldBalance).toBe(0);
  });

  it('scopes recurring task rewards per occurrence date', () => {
    const day1Key = buildTaskRewardKey({ id: 'r1', isRoutine: true, recurring: 'daily' }, '2026-12-11');
    const day2Key = buildTaskRewardKey({ id: 'r1', isRoutine: true, recurring: 'daily' }, '2026-12-12');
    expect(day1Key).toBe('task:r1:2026-12-11');
    expect(day2Key).toBe('task:r1:2026-12-12');
  });

  it('levels up and advances Hunter Rank progressively', () => {
    let s = mkState();
    // 350 XP -> passes Lv 1 (100) and Lv 2 (122) -> reaches Lv 3 (E-Rank Hunter)
    s = applyLedgerAward(s, {
      sourceKey: 'quest:bulk',
      sourceType: 'quest',
      xpDelta: 350,
      goldDelta: 100,
      reason: 'Campaign milestone',
    }).state;
    const prog = computeHunterProgress(s.ledger);
    expect(prog.level).toBe(3);
    expect(prog.rank).toBe('E-Rank Hunter');
    expect(getHunterRankForLevel(40).rank).toBe('Legendary Hunter');
  });

  it('derives Daily & Weekly quests and Project Raid progress from real tasks', () => {
    const todayStr = '2026-12-12';
    const tasks: Task[] = [
      {
        id: 't1',
        title: 'Task 1',
        lifeArea: 'technical',
        priority: 'high',
        status: 'completed',
        dueDate: todayStr,
        completedAt: `${todayStr}T09:00:00Z`,
        projectId: 'p1',
        createdAt: `${todayStr}T08:00:00Z`,
        updatedAt: `${todayStr}T09:00:00Z`,
      },
      {
        id: 't2',
        title: 'Routine 1',
        lifeArea: 'health',
        priority: 'medium',
        status: 'completed',
        isRoutine: true,
        dueDate: todayStr,
        completedAt: `${todayStr}T10:00:00Z`,
        projectId: 'p1',
        createdAt: `${todayStr}T08:00:00Z`,
        updatedAt: `${todayStr}T10:00:00Z`,
      },
    ];
    const quests = computeDynamicQuests(tasks, [], todayStr);
    const dailyHigh = quests.find((q) => q.id.startsWith('quest:daily_high:'));
    const dailyRoutine = quests.find((q) => q.id.startsWith('quest:daily_routine:'));
    expect(dailyHigh?.progress).toBe(1);
    expect(dailyRoutine?.progress).toBe(1);

    const projects: Project[] = [
      {
        id: 'p1',
        name: 'Nova Release',
        description: 'Ship Nova',
        status: 'in-progress',
        technologies: ['React'],
        goals: [],
        tasks: [],
        milestones: [],
        createdAt: `${todayStr}T00:00:00Z`,
        updatedAt: `${todayStr}T00:00:00Z`,
      },
    ];
    const raids = computeProjectRaids(projects, tasks, []);
    expect(raids[0].totalTasks).toBe(2);
    expect(raids[0].completedTasks).toBe(2);
    expect(raids[0].progressPct).toBe(100);
  });
});
