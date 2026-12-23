import type { Project, Task, TaskPriority } from '../types/index.js';

export type LedgerSourceType =
  | 'task'
  | 'quest'
  | 'bounty'
  | 'project_raid'
  | 'achievement'
  | 'cosmetic_spend'
  | 'reversal';

export interface XpLedgerEntry {
  id: string;
  userId: string;
  sourceKey: string;
  sourceType: LedgerSourceType;
  taskId?: string;
  xpDelta: number;
  goldDelta: number;
  reason: string;
  createdAt: string;
}

export interface PersistentRpgState {
  userId: string;
  hunterName: string;
  ledger: XpLedgerEntry[];
  unlockedCosmetics: string[];
  equippedTitle: string;
  acceptedBountyIds: string[];
}

export interface HunterProgressSummary {
  level: number;
  currentLevelXp: number;
  nextLevelRequiredXp: number;
  totalXp: number;
  goldBalance: number;
  rank: string;
  nextRank: string;
}

export interface HunterAchievementDef {
  id: string;
  title: string;
  description: string;
  rewardXp: number;
  rewardGold: number;
  target: number;
  getProgress: (stats: {
    completedTasks: number;
    completedHighPriority: number;
    completedProjects: number;
    level: number;
    bestStreak: number;
  }) => number;
}

export interface CosmeticItem {
  id: string;
  name: string;
  description: string;
  costGold: number;
  titleGrant: string;
}

export const COSMETIC_CATALOG: readonly CosmeticItem[] = [
  {
    id: 'title_vanguard',
    name: 'Vanguard Crest',
    description: 'Equips the Vanguard Hunter title on your license',
    costGold: 50,
    titleGrant: 'Vanguard',
  },
  {
    id: 'title_architect',
    name: 'Systems Architect Seal',
    description: 'Equips the Systems Architect title on your license',
    costGold: 120,
    titleGrant: 'Systems Architect',
  },
  {
    id: 'title_sovereign',
    name: 'Sovereign Emblem',
    description: 'Equips the Sovereign Commander title on your license',
    costGold: 250,
    titleGrant: 'Sovereign Commander',
  },
];

export const HUNTER_ACHIEVEMENTS: readonly HunterAchievementDef[] = [
  {
    id: 'first_mission',
    title: 'First Mission',
    description: 'Complete your first real task',
    rewardXp: 25,
    rewardGold: 15,
    target: 1,
    getProgress: (s) => s.completedTasks,
  },
  {
    id: 'focused_hunter',
    title: 'Focused Hunter',
    description: 'Complete 10 tasks',
    rewardXp: 60,
    rewardGold: 30,
    target: 10,
    getProgress: (s) => s.completedTasks,
  },
  {
    id: 'high_stakes',
    title: 'High Stakes',
    description: 'Complete 5 high or critical priority tasks',
    rewardXp: 75,
    rewardGold: 40,
    target: 5,
    getProgress: (s) => s.completedHighPriority,
  },
  {
    id: 'elite_performer',
    title: 'Elite Performer',
    description: 'Complete 50 tasks',
    rewardXp: 200,
    rewardGold: 100,
    target: 50,
    getProgress: (s) => s.completedTasks,
  },
  {
    id: 'project_finisher',
    title: 'Project Finisher',
    description: 'Complete at least 1 project',
    rewardXp: 150,
    rewardGold: 75,
    target: 1,
    getProgress: (s) => s.completedProjects,
  },
  {
    id: 'consistent_streak',
    title: 'Steady Momentum',
    description: 'Reach a 7-day activity streak',
    rewardXp: 100,
    rewardGold: 50,
    target: 7,
    getProgress: (s) => s.bestStreak,
  },
];

export function xpRequiredForLevel(level: number): number {
  const safeLevel = Math.max(1, level);
  return Math.round(100 * Math.pow(1.22, safeLevel - 1));
}

export function getHunterRankForLevel(level: number): { rank: string; nextRank: string } {
  if (level >= 40) return { rank: 'Legendary Hunter', nextRank: 'Max Rank' };
  if (level >= 30) return { rank: 'Elite Hunter', nextRank: 'Legendary Hunter (Lv 40)' };
  if (level >= 23) return { rank: 'S-Rank Hunter', nextRank: 'Elite Hunter (Lv 30)' };
  if (level >= 17) return { rank: 'A-Rank Hunter', nextRank: 'S-Rank Hunter (Lv 23)' };
  if (level >= 12) return { rank: 'B-Rank Hunter', nextRank: 'A-Rank Hunter (Lv 17)' };
  if (level >= 8) return { rank: 'C-Rank Hunter', nextRank: 'B-Rank Hunter (Lv 12)' };
  if (level >= 5) return { rank: 'D-Rank Hunter', nextRank: 'C-Rank Hunter (Lv 8)' };
  if (level >= 3) return { rank: 'E-Rank Hunter', nextRank: 'D-Rank Hunter (Lv 5)' };
  return { rank: 'Beginner Hunter', nextRank: 'E-Rank Hunter (Lv 3)' };
}

export function getTaskRewardValues(priority?: TaskPriority): { xp: number; gold: number } {
  switch (priority) {
    case 'critical':
      return { xp: 50, gold: 30 };
    case 'high':
      return { xp: 30, gold: 18 };
    case 'medium':
      return { xp: 20, gold: 10 };
    case 'low':
    default:
      return { xp: 10, gold: 5 };
  }
}

export function computeHunterProgress(ledger: readonly XpLedgerEntry[]): HunterProgressSummary {
  let rawXp = 0;
  let goldBalance = 0;
  for (const entry of ledger) {
    rawXp += entry.xpDelta;
    goldBalance += entry.goldDelta;
  }
  const totalXp = Math.max(0, rawXp);
  const safeGold = Math.max(0, goldBalance);

  let level = 1;
  let remaining = totalXp;
  let req = xpRequiredForLevel(level);
  while (remaining >= req && level < 200) {
    remaining -= req;
    level += 1;
    req = xpRequiredForLevel(level);
  }

  const { rank, nextRank } = getHunterRankForLevel(level);
  return {
    level,
    currentLevelXp: remaining,
    nextLevelRequiredXp: req,
    totalXp,
    goldBalance: safeGold,
    rank,
    nextRank,
  };
}

export function buildTaskRewardKey(task: Pick<Task, 'id' | 'isRoutine' | 'recurring'>, dateStr?: string): string {
  const isRecurring = Boolean(task.isRoutine || (task.recurring && task.recurring !== 'none'));
  if (isRecurring && dateStr) {
    return `task:${task.id}:${dateStr}`;
  }
  return `task:${task.id}`;
}

export function applyLedgerAward(
  state: PersistentRpgState,
  params: {
    sourceKey: string;
    sourceType: LedgerSourceType;
    taskId?: string;
    xpDelta: number;
    goldDelta: number;
    reason: string;
  }
): { state: PersistentRpgState; added: boolean } {
  // Never grant duplicate reward if sourceKey already exists (and has not been reversed cleanly)
  const netForKey = state.ledger
    .filter((e) => e.sourceKey === params.sourceKey)
    .reduce((acc, e) => acc + e.xpDelta, 0);

  if (params.xpDelta > 0 && netForKey > 0) {
    return { state, added: false };
  }

  const entry: XpLedgerEntry = {
    id: `led-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    userId: state.userId,
    sourceKey: params.sourceKey,
    sourceType: params.sourceType,
    taskId: params.taskId,
    xpDelta: params.xpDelta,
    goldDelta: params.goldDelta,
    reason: params.reason,
    createdAt: new Date().toISOString(),
  };

  return {
    state: {
      ...state,
      ledger: [entry, ...state.ledger],
    },
    added: true,
  };
}

export function reverseTaskRewardInLedger(
  state: PersistentRpgState,
  sourceKey: string,
  taskTitle: string
): { state: PersistentRpgState; reversed: boolean } {
  const netXp = state.ledger
    .filter((e) => e.sourceKey === sourceKey)
    .reduce((sum, e) => sum + e.xpDelta, 0);
  const netGold = state.ledger
    .filter((e) => e.sourceKey === sourceKey)
    .reduce((sum, e) => sum + e.goldDelta, 0);

  if (netXp <= 0 && netGold <= 0) {
    return { state, reversed: false };
  }

  const reversal: XpLedgerEntry = {
    id: `rev-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    userId: state.userId,
    sourceKey,
    sourceType: 'reversal',
    xpDelta: -netXp,
    goldDelta: -netGold,
    reason: `Reverted completion: ${taskTitle}`,
    createdAt: new Date().toISOString(),
  };

  return {
    state: {
      ...state,
      ledger: [reversal, ...state.ledger],
    },
    reversed: true,
  };
}

export interface DynamicQuest {
  id: string;
  period: 'daily' | 'weekly';
  title: string;
  description: string;
  progress: number;
  target: number;
  rewardXp: number;
  rewardGold: number;
  claimed: boolean;
}

export function computeDynamicQuests(
  tasks: readonly Task[],
  ledger: readonly XpLedgerEntry[],
  todayDate: string
): DynamicQuest[] {
  const completedToday = tasks.filter(
    (t) => !t.isDeleted && t.status === 'completed' && (t.completedAt || '').startsWith(todayDate)
  );
  const highToday = completedToday.filter(
    (t) => t.priority === 'high' || t.priority === 'critical'
  );
  const routineToday = completedToday.filter((t) => t.isRoutine);

  // Past 7 days window
  const cutoff = new Date(`${todayDate}T00:00:00Z`);
  cutoff.setUTCDate(cutoff.getUTCDate() - 6);
  const cutoffMs = cutoff.getTime();
  const completedWeek = tasks.filter((t) => {
    if (t.isDeleted || t.status !== 'completed' || !t.completedAt) return false;
    const ms = Date.parse(t.completedAt);
    return !Number.isNaN(ms) && ms >= cutoffMs;
  });
  const highWeek = completedWeek.filter((t) => t.priority === 'high' || t.priority === 'critical');

  const isClaimed = (key: string) =>
    ledger.some((e) => e.sourceKey === key && e.xpDelta > 0);

  return [
    {
      id: `quest:daily_3:${todayDate}`,
      period: 'daily',
      title: 'Daily Momentum',
      description: 'Complete 3 tasks today',
      progress: Math.min(3, completedToday.length),
      target: 3,
      rewardXp: 30,
      rewardGold: 15,
      claimed: isClaimed(`quest:daily_3:${todayDate}`),
    },
    {
      id: `quest:daily_high:${todayDate}`,
      period: 'daily',
      title: 'Priority Strike',
      description: 'Complete 1 high or critical priority task today',
      progress: Math.min(1, highToday.length),
      target: 1,
      rewardXp: 25,
      rewardGold: 15,
      claimed: isClaimed(`quest:daily_high:${todayDate}`),
    },
    {
      id: `quest:daily_routine:${todayDate}`,
      period: 'daily',
      title: 'Habit Discipline',
      description: 'Complete 1 daily routine today',
      progress: Math.min(1, routineToday.length),
      target: 1,
      rewardXp: 20,
      rewardGold: 10,
      claimed: isClaimed(`quest:daily_routine:${todayDate}`),
    },
    {
      id: `quest:weekly_15:${todayDate.slice(0, 7)}`,
      period: 'weekly',
      title: 'Weekly Campaign',
      description: 'Complete 15 tasks across the last 7 days',
      progress: Math.min(15, completedWeek.length),
      target: 15,
      rewardXp: 120,
      rewardGold: 60,
      claimed: isClaimed(`quest:weekly_15:${todayDate.slice(0, 7)}`),
    },
    {
      id: `quest:weekly_high_5:${todayDate.slice(0, 7)}`,
      period: 'weekly',
      title: 'Boss Slayer',
      description: 'Complete 5 high/critical priority tasks this week',
      progress: Math.min(5, highWeek.length),
      target: 5,
      rewardXp: 100,
      rewardGold: 50,
      claimed: isClaimed(`quest:weekly_high_5:${todayDate.slice(0, 7)}`),
    },
  ];
}

export interface ProjectRaidSummary {
  project: Project;
  totalTasks: number;
  completedTasks: number;
  progressPct: number;
  rewardKey: string;
  rewardClaimed: boolean;
}

export function computeProjectRaids(
  projects: readonly Project[],
  tasks: readonly Task[],
  ledger: readonly XpLedgerEntry[]
): ProjectRaidSummary[] {
  return projects.map((project) => {
    const linked = tasks.filter((t) => !t.isDeleted && t.projectId === project.id);
    const done = linked.filter((t) => t.status === 'completed');
    const progressPct =
      linked.length > 0
        ? Math.round((done.length / linked.length) * 100)
        : project.status === 'completed'
          ? 100
          : 0;
    const rewardKey = `project_raid:${project.id}`;
    const rewardClaimed = ledger.some((e) => e.sourceKey === rewardKey && e.xpDelta > 0);
    return {
      project,
      totalTasks: linked.length,
      completedTasks: done.length,
      progressPct,
      rewardKey,
      rewardClaimed,
    };
  });
}

export function loadRpgState(userId: string, defaultName: string): PersistentRpgState {
  const key = `quest_zero_rpg_v1_${userId}`;
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      const raw = window.localStorage.getItem(key);
      if (raw) {
        const parsed = JSON.parse(raw) as PersistentRpgState;
        if (parsed && Array.isArray(parsed.ledger)) {
          return {
            userId,
            hunterName: parsed.hunterName || defaultName,
            ledger: parsed.ledger,
            unlockedCosmetics: Array.isArray(parsed.unlockedCosmetics) ? parsed.unlockedCosmetics : [],
            equippedTitle: parsed.equippedTitle || 'Beginner',
            acceptedBountyIds: Array.isArray(parsed.acceptedBountyIds) ? parsed.acceptedBountyIds : [],
          };
        }
      }
    }
  } catch {
    // ignore corrupted storage
  }
  return {
    userId,
    hunterName: defaultName,
    ledger: [],
    unlockedCosmetics: [],
    equippedTitle: 'Beginner',
    acceptedBountyIds: [],
  };
}

export function saveRpgState(state: PersistentRpgState): void {
  const key = `quest_zero_rpg_v1_${state.userId}`;
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      window.localStorage.setItem(key, JSON.stringify(state));
    }
  } catch {
    // ignore storage quota errors
  }
}
