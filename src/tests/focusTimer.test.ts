import fs from 'node:fs';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { FocusSessionRecord } from '../types';
import {
  DEFAULT_FOCUS_SETTINGS,
  buildYearHeatmapGrid,
  computeFocusStreakSummary,
  computeLiveRemainingSeconds,
  createIdleTimerState,
  formatCountdownClock,
  formatFocusTotalDuration,
  getHeatmapIntensityLevel,
  getModeDurationSeconds,
  hasActiveSessionProgress,
  mergeFocusSessions,
  normalizeFocusSettings,
  pauseTimerState,
  reconcileTimerCompletion,
  resolveSessionLocalDate,
  startTimerState,
} from '../utils/focusTimerUtils';

const { mockEnsureActiveSupabaseSession, mockGetSupabase } = vi.hoisted(() => ({
  mockGetSupabase: vi.fn(),
  mockEnsureActiveSupabaseSession: vi.fn(),
}));

vi.mock('../services/supabaseClient', () => ({
  getSupabase: mockGetSupabase,
  ensureActiveSupabaseSession: mockEnsureActiveSupabaseSession,
}));

import {
  claimOrCheckTimerLeader,
  fetchUserFocusSessions,
  loadLocalFocusSessions,
  loadPersistedTimerState,
  persistCompletedFocusSession,
  saveLocalFocusSessions,
  savePersistedTimerState,
} from '../services/focusSessionService';

function createMemoryStorage(): Storage {
  const store = new Map<string, string>();
  return {
    get length() {
      return store.size;
    },
    clear() {
      store.clear();
    },
    getItem(key: string) {
      return store.has(key) ? store.get(key)! : null;
    },
    key(index: number) {
      return Array.from(store.keys())[index] ?? null;
    },
    removeItem(key: string) {
      store.delete(key);
    },
    setItem(key: string, value: string) {
      store.set(key, String(value));
    },
  };
}

function makeFocusSession(overrides: Partial<FocusSessionRecord> = {}): FocusSessionRecord {
  const localDate = overrides.localDate ?? '2026-12-19';
  return {
    id: overrides.id ?? `fs-${Math.random().toString(36).slice(2, 8)}`,
    userId: overrides.userId ?? 'user-1',
    sessionKey: overrides.sessionKey ?? `focus_focus_${localDate}_1`,
    mode: overrides.mode ?? 'focus',
    plannedMinutes: overrides.plannedMinutes ?? 25,
    durationSeconds: overrides.durationSeconds ?? 1500,
    startedAt: overrides.startedAt ?? `${localDate}T09:00:00.000Z`,
    completedAt: overrides.completedAt ?? `${localDate}T09:25:00.000Z`,
    localDate,
    taskId: overrides.taskId,
    taskTitle: overrides.taskTitle,
  };
}

const originalWindow = globalThis.window;

describe('Focus Timer engine & settings normalization', () => {
  it('exposes expected defaults and clamps invalid custom settings safely', () => {
    expect(getModeDurationSeconds('focus', DEFAULT_FOCUS_SETTINGS)).toBe(25 * 60);
    expect(getModeDurationSeconds('short-break', DEFAULT_FOCUS_SETTINGS)).toBe(5 * 60);
    expect(getModeDurationSeconds('long-break', DEFAULT_FOCUS_SETTINGS)).toBe(15 * 60);

    const normalized = normalizeFocusSettings({
      focusMinutes: 999,
      shortBreakMinutes: 0,
      longBreakMinutes: Number.NaN,
      dailyTarget: 42,
      soundEnabled: false,
    });
    expect(normalized).toEqual({
      focusMinutes: 180,
      shortBreakMinutes: 1,
      longBreakMinutes: 15,
      dailyTarget: 20,
      soundEnabled: false,
    });
  });

  it('tracks wall-clock start, pause, resume, formatting, and accidental reset guard', () => {
    const startMs = 1_700_000_000_000;
    const idle = createIdleTimerState('tab-a', 'focus', DEFAULT_FOCUS_SETTINGS, {
      id: 'quest-1',
      title: 'A-Rank: Leet code',
    }, startMs);

    expect(idle.status).toBe('idle');
    expect(formatCountdownClock(idle.remainingSeconds)).toBe('25:00');
    expect(hasActiveSessionProgress(idle, startMs)).toBe(false);

    const running = startTimerState(idle, startMs);
    expect(running.status).toBe('running');
    expect(running.endAtMs).toBe(startMs + 25 * 60 * 1000);
    // Calling start again while running is a no-op
    expect(startTimerState(running, startMs + 1000)).toBe(running);
    // Under 3 seconds elapsed does not prompt confirmation yet
    expect(hasActiveSessionProgress(running, startMs + 2000)).toBe(false);

    // Simulate background tab where 10 minutes pass
    const after10m = startMs + 10 * 60 * 1000;
    expect(computeLiveRemainingSeconds(running, after10m)).toBe(15 * 60);
    expect(formatCountdownClock(computeLiveRemainingSeconds(running, after10m))).toBe('15:00');
    expect(hasActiveSessionProgress(running, after10m)).toBe(true);

    const paused = pauseTimerState(running, after10m);
    expect(paused.status).toBe('paused');
    expect(paused.remainingSeconds).toBe(15 * 60);
    expect(paused.endAtMs).toBeNull();
    expect(hasActiveSessionProgress(paused, after10m)).toBe(true);

    const resumedMs = after10m + 30_000;
    const resumed = startTimerState(paused, resumedMs);
    expect(resumed.status).toBe('running');
    expect(resumed.startedAtMs).toBe(startMs);
    expect(resumed.endAtMs).toBe(resumedMs + 15 * 60 * 1000);
  });

  it('reconciles timer completion cleanly across browser refreshes without duplicate completion', () => {
    const startMs = new Date(2026, 11, 19, 10, 0, 0).getTime();
    const idle = createIdleTimerState(
      'tab-a',
      'focus',
      DEFAULT_FOCUS_SETTINGS,
      { id: 'task-42', title: 'Write unit tests' },
      startMs
    );
    const running = startTimerState(idle, startMs);

    // Mid-session refresh: updates remaining time, does not emit completed session
    const mid = reconcileTimerCompletion(
      running,
      DEFAULT_FOCUS_SETTINGS,
      'user-1',
      startMs + 5 * 60 * 1000
    );
    expect(mid.completedSession).toBeNull();
    expect(mid.nextState.remainingSeconds).toBe(20 * 60);

    // Past completion timestamp (e.g., tab slept / refreshed 26 mins later)
    const afterEndMs = startMs + 26 * 60 * 1000;
    const done = reconcileTimerCompletion(
      running,
      DEFAULT_FOCUS_SETTINGS,
      'user-1',
      afterEndMs
    );
    expect(done.completedSession).not.toBeNull();
    expect(done.completedSession?.mode).toBe('focus');
    expect(done.completedSession?.durationSeconds).toBe(1500);
    expect(done.completedSession?.localDate).toBe('2026-12-19');
    expect(done.completedSession?.taskTitle).toBe('Write unit tests');
    expect(done.nextState.status).toBe('idle');

    // Reconciling the reset idle state must never double-complete
    const repeat = reconcileTimerCompletion(
      done.nextState,
      DEFAULT_FOCUS_SETTINGS,
      'user-1',
      afterEndMs + 1000
    );
    expect(repeat.completedSession).toBeNull();
  });
});

describe('Focus Streak & GitHub-style Annual Calendar analytics', () => {
  it('excludes breaks and computes consecutive current & longest streaks accurately', () => {
    const sessions: FocusSessionRecord[] = [
      // Earlier 4-day streak (Dec 10..13)
      makeFocusSession({ sessionKey: 'k-10', localDate: '2026-12-10', completedAt: '2026-12-10T10:00:00Z' }),
      makeFocusSession({ sessionKey: 'k-11', localDate: '2026-12-11', completedAt: '2026-12-11T10:00:00Z' }),
      makeFocusSession({ sessionKey: 'k-12', localDate: '2026-12-12', completedAt: '2026-12-12T10:00:00Z' }),
      makeFocusSession({ sessionKey: 'k-13', localDate: '2026-12-13', completedAt: '2026-12-13T10:00:00Z' }),
      // Break sessions on Dec 14 should NOT bridge streak or increment totals
      makeFocusSession({ sessionKey: 'k-brk', mode: 'short-break', durationSeconds: 300, localDate: '2026-12-14', completedAt: '2026-12-14T10:00:00Z' }),
      // Recent 2-day run ending yesterday (Dec 17..18) + today (Dec 19)
      makeFocusSession({ sessionKey: 'k-17', localDate: '2026-12-17', completedAt: '2026-12-17T11:00:00Z' }),
      makeFocusSession({ sessionKey: 'k-18', localDate: '2026-12-18', completedAt: '2026-12-18T11:00:00Z' }),
      makeFocusSession({ sessionKey: 'k-19a', localDate: '2026-12-19', completedAt: '2026-12-19T08:00:00Z' }),
      makeFocusSession({ sessionKey: 'k-19b', localDate: '2026-12-19', completedAt: '2026-12-19T09:00:00Z' }),
      // Duplicate sessionKey ignored
      makeFocusSession({ sessionKey: 'k-19b', localDate: '2026-12-19', completedAt: '2026-12-19T09:00:00Z' }),
    ];

    const summary = computeFocusStreakSummary(sessions, '2026-12-19');
    expect(summary.currentStreak).toBe(3);
    expect(summary.longestStreak).toBe(4);
    expect(summary.totalSessions).toBe(8);
    expect(summary.totalFocusSeconds).toBe(8 * 1500);
    expect(summary.todaySessions).toBe(2);
    expect(summary.todayFocusSeconds).toBe(3000);
    expect(formatFocusTotalDuration(summary.totalFocusSeconds)).toBe('3h 20m');

    // Today still pending (Dec 20): streak continues at 3 from yesterday (Dec 19)
    const nextDayPending = computeFocusStreakSummary(sessions, '2026-12-20');
    expect(nextDayPending.currentStreak).toBe(3);
    expect(nextDayPending.todaySessions).toBe(0);

    // Missed Dec 20 completely -> on Dec 21 current streak resets to 0 while longest stays 4
    const missedDay = computeFocusStreakSummary(sessions, '2026-12-21');
    expect(missedDay.currentStreak).toBe(0);
    expect(missedDay.longestStreak).toBe(4);
  });

  it('builds a full-year GitHub-style heatmap grid with proper intensities and date boundaries', () => {
    const summary = computeFocusStreakSummary(
      [
        makeFocusSession({ sessionKey: 'y-1', localDate: '2026-01-01', completedAt: '2026-01-01T12:00:00Z' }),
        makeFocusSession({ sessionKey: 'y-2a', localDate: '2026-12-19', completedAt: '2026-12-19T08:00:00Z' }),
        makeFocusSession({ sessionKey: 'y-2b', localDate: '2026-12-19', completedAt: '2026-12-19T09:00:00Z' }),
        makeFocusSession({ sessionKey: 'y-2c', localDate: '2026-12-19', completedAt: '2026-12-19T10:00:00Z' }),
        makeFocusSession({ sessionKey: 'y-2d', localDate: '2026-12-19', completedAt: '2026-12-19T11:00:00Z' }),
      ],
      '2026-12-19'
    );

    const grid = buildYearHeatmapGrid(summary.dailyCounts, 2026, '2026-12-19');
    expect(grid.year).toBe(2026);
    expect(grid.weeks.length).toBeGreaterThanOrEqual(52);
    expect(grid.weeks.every((w) => w.length === 7)).toBe(true);
    expect(grid.monthLabels.map((m) => m.label)).toEqual([
      'Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun',
      'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec',
    ]);

    const allCells = grid.weeks.flat();
    const todayCell = allCells.find((c) => c.date === '2026-12-19');
    const jan1Cell = allCells.find((c) => c.date === '2026-01-01');
    const dec31Cell = allCells.find((c) => c.date === '2026-12-31');

    expect(todayCell).toMatchObject({ count: 4, minutes: 100, level: 4, isToday: true, isFuture: false });
    expect(jan1Cell).toMatchObject({ count: 1, minutes: 25, level: 1, inYear: true });
    expect(dec31Cell).toMatchObject({ count: 0, level: 0, isFuture: true, inYear: true });

    expect(getHeatmapIntensityLevel(0)).toBe(0);
    expect(getHeatmapIntensityLevel(1)).toBe(1);
    expect(getHeatmapIntensityLevel(2)).toBe(2);
    expect(getHeatmapIntensityLevel(3)).toBe(3);
    expect(getHeatmapIntensityLevel(6)).toBe(4);
    expect(resolveSessionLocalDate({ completedAt: '2026-07-04T12:00:00.000Z' })).toBe('2026-07-04');
  });
});

describe('Focus persistence service, deduplication, leader lock & cloud fallback', () => {
  beforeEach(() => {
    const storage = createMemoryStorage();
    (globalThis as unknown as { window: Record<string, unknown> }).window = {
      localStorage: storage,
    };
    mockGetSupabase.mockReset();
    mockEnsureActiveSupabaseSession.mockReset();
  });

  afterEach(() => {
    globalThis.window = originalWindow;
  });

  it('recovers persisted timer state across refresh and blocks concurrent duplicate timer leaders', () => {
    const state = startTimerState(
      createIdleTimerState('tab-1', 'short-break', DEFAULT_FOCUS_SETTINGS, undefined, 1000),
      1000
    );
    savePersistedTimerState(state, 'user-abc');
    const recovered = loadPersistedTimerState('user-abc');
    expect(recovered?.mode).toBe('short-break');
    expect(recovered?.endAtMs).toBe(1000 + 300_000);

    expect(claimOrCheckTimerLeader('tab-1', 'user-abc')).toBe(true);
    expect(claimOrCheckTimerLeader('tab-2', 'user-abc')).toBe(false);
  });

  it('upserts completed sessions cleanly to Supabase focus_sessions with deduplication conflict target', async () => {
    const upsertSpy = vi.fn().mockResolvedValue({ error: null });
    mockGetSupabase.mockReturnValue({
      from: (table: string) => {
        if (table === 'focus_sessions') {
          return { upsert: upsertSpy };
        }
        return {};
      },
    });
    mockEnsureActiveSupabaseSession.mockResolvedValue({ valid: true, userId: 'user-1' });

    const session = makeFocusSession({
      sessionKey: 'focus_focus_999_1500',
      taskId: 'q-1',
      taskTitle: 'Ship Focus Timer',
    });

    const res = await persistCompletedFocusSession(session, 'user-1');
    expect(res.savedToCloud).toBe(true);
    expect(res.sessions).toHaveLength(1);
    expect(upsertSpy).toHaveBeenCalledTimes(1);
    expect(upsertSpy.mock.calls[0][1]).toEqual({ onConflict: 'user_id,session_key' });
    expect(loadLocalFocusSessions('user-1')).toHaveLength(1);
  });

  it('falls back seamlessly to user_settings mirror when focus_sessions table migration is missing', async () => {
    const userSettingsUpsert = vi.fn().mockResolvedValue({ error: null });
    const schemaMissingError = {
      code: 'PGRST205',
      message: "Could not find the table 'public.focus_sessions' in the schema cache",
    };

    mockGetSupabase.mockReturnValue({
      from: (table: string) => {
        if (table === 'focus_sessions') {
          return {
            upsert: vi.fn().mockResolvedValue({ error: schemaMissingError }),
            select: () => ({
              eq: () => ({
                order: vi.fn().mockResolvedValue({ data: null, error: schemaMissingError }),
              }),
            }),
          };
        }
        if (table === 'user_settings') {
          return {
            select: () => ({
              eq: () => ({
                maybeSingle: vi.fn().mockResolvedValue({
                  data: { settings: { theme: 'dark', focusSessions: [] } },
                  error: null,
                }),
              }),
            }),
            upsert: userSettingsUpsert,
          };
        }
        return {};
      },
    });
    mockEnsureActiveSupabaseSession.mockResolvedValue({ valid: true, userId: 'user-2' });

    const session = makeFocusSession({ userId: 'user-2', sessionKey: 'fallback-key-1' });
    const saveRes = await persistCompletedFocusSession(session, 'user-2');
    expect(saveRes.savedToCloud).toBe(true);
    expect(userSettingsUpsert).toHaveBeenCalledTimes(1);
    expect(userSettingsUpsert.mock.calls[0][0].settings.focusSessions).toHaveLength(1);

    // Fetching merges local & cloud fallback sessions cleanly
    saveLocalFocusSessions([session], 'user-2');
    const fetchRes = await fetchUserFocusSessions('user-2');
    expect(fetchRes.cloudSynced).toBe(true);
    expect(fetchRes.sessions.some((s) => s.sessionKey === 'fallback-key-1')).toBe(true);
  });

  it('retains local session and returns friendly error when Supabase fails with network error', async () => {
    mockGetSupabase.mockReturnValue({
      from: () => ({
        upsert: vi.fn().mockRejectedValue(new Error('Network offline')),
      }),
    });
    mockEnsureActiveSupabaseSession.mockResolvedValue({ valid: true, userId: 'user-3' });

    const session = makeFocusSession({ userId: 'user-3', sessionKey: 'offline-key-1' });
    const merged = mergeFocusSessions([session], [session]);
    expect(merged).toHaveLength(1);

    const res = await persistCompletedFocusSession(session, 'user-3');
    expect(res.savedToCloud).toBe(false);
    expect(res.error).toContain('Network offline');
    expect(loadLocalFocusSessions('user-3')).toHaveLength(1);
  });

  it('retries safely without duration_minutes when remote focus_sessions schema predates that column', async () => {
    const upsertSpy = vi
      .fn()
      .mockResolvedValueOnce({
        error: {
          code: 'PGRST204',
          message: "Could not find the 'duration_minutes' column of 'focus_sessions' in the schema cache",
        },
      })
      .mockResolvedValueOnce({ error: null });

    mockGetSupabase.mockReturnValue({
      from: (table: string) => (table === 'focus_sessions' ? { upsert: upsertSpy } : {}),
    });
    mockEnsureActiveSupabaseSession.mockResolvedValue({ valid: true, userId: 'user-4' });

    const session = makeFocusSession({
      userId: 'user-4',
      sessionKey: 'compat-key-1',
      durationMinutes: 25,
    });

    const res = await persistCompletedFocusSession(session, 'user-4');
    expect(res.savedToCloud).toBe(true);
    expect(upsertSpy).toHaveBeenCalledTimes(2);
    expect(upsertSpy.mock.calls[0][0]).toHaveProperty('duration_minutes', 25);
    expect(upsertSpy.mock.calls[1][0]).not.toHaveProperty('duration_minutes');
  });
});

describe('Tasks cleanup & Focus Timer route architecture audit', () => {
  it('removes legacy QUEST // ZERO and RPG tabs from TaskBuilderPage and ModernTaskManager', () => {
    const rootDir = path.resolve(import.meta.dirname, '../..');
    const taskPageSrc = fs.readFileSync(path.join(rootDir, 'src/pages/TaskBuilderPage.tsx'), 'utf8');
    const taskManagerSrc = fs.readFileSync(
      path.join(rootDir, 'src/components/tasks/ModernTaskManager.tsx'),
      'utf8'
    );

    for (const forbidden of [
      'QUEST // ZERO',
      'HUNTER LICENSE',
      'RAID ZONES',
      'HUNTER STATUS',
      'AWAKEN FOCUS',
      'BOUNTIES',
      'RPG Mode',
      'Lists Board',
      'TaskListsBoard',
      'FocusTimerSection',
      'hubMode',
    ]) {
      expect(taskPageSrc).not.toContain(forbidden);
      expect(taskManagerSrc).not.toContain(forbidden);
    }

    const focusSectionPath = path.join(rootDir, 'src/components/focus/FocusTimerSection.tsx');
    const focusSqlPath = path.join(rootDir, 'supabase/focus_sessions.sql');
    expect(fs.existsSync(focusSectionPath)).toBe(true);
    expect(fs.existsSync(focusSqlPath)).toBe(true);
    const focusSql = fs.readFileSync(focusSqlPath, 'utf8');
    expect(focusSql).toContain('CREATE TABLE IF NOT EXISTS public.focus_sessions');
    expect(focusSql).toContain('duration_minutes');
    expect(focusSql).toContain('auth.uid() = user_id');
  });
});
