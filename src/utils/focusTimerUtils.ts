// Pure Focus Timer utilities: wall-clock countdown math, mode durations,
// GitHub-style annual contribution grid, and timezone-safe streak analytics.

import {
  addDays,
  differenceInCalendarDays,
  format,
  getDay,
  parseISO,
  subDays,
} from 'date-fns';
import type {
  FocusMode,
  FocusSessionRecord,
  FocusTimerSettings,
  PersistedFocusTimerState,
} from '../types';
import { today } from './dates';

export const DEFAULT_FOCUS_SETTINGS: FocusTimerSettings = {
  focusMinutes: 25,
  shortBreakMinutes: 5,
  longBreakMinutes: 15,
  dailyTarget: 4,
  soundEnabled: true,
};

export const FOCUS_MOTIVATION: Record<FocusMode, { idle: string; running: string; paused: string }> = {
  focus: {
    idle: 'Lock in your intention and build deep momentum.',
    running: 'Stay locked in — deep work compounds over time.',
    paused: 'Session paused. Resume when you are ready to lock back in.',
  },
  'short-break': {
    idle: 'Take 5 minutes to breathe, stretch, and reset your eyes.',
    running: 'Rest intentionally — your next sprint will feel sharper.',
    paused: 'Break paused. Finish resting or jump back into focus.',
  },
  'long-break': {
    idle: 'Step away and recharge after sustained deep work.',
    running: 'Deep recovery fuels consistent high-output days.',
    paused: 'Long break paused. Resume recovery or start a fresh sprint.',
  },
};

export const FOCUS_MODE_LABEL: Record<FocusMode, string> = {
  focus: 'Focus',
  'short-break': 'Short Break',
  'long-break': 'Long Break',
};

export function normalizeFocusSettings(
  raw?: Partial<FocusTimerSettings> | null
): FocusTimerSettings {
  const clamp = (val: unknown, fallback: number, min: number, max: number): number => {
    const n = typeof val === 'number' ? val : Number(val);
    if (!Number.isFinite(n)) return fallback;
    return Math.min(max, Math.max(min, Math.round(n)));
  };

  return {
    focusMinutes: clamp(raw?.focusMinutes, DEFAULT_FOCUS_SETTINGS.focusMinutes, 1, 180),
    shortBreakMinutes: clamp(raw?.shortBreakMinutes, DEFAULT_FOCUS_SETTINGS.shortBreakMinutes, 1, 60),
    longBreakMinutes: clamp(raw?.longBreakMinutes, DEFAULT_FOCUS_SETTINGS.longBreakMinutes, 1, 90),
    dailyTarget: clamp(raw?.dailyTarget, DEFAULT_FOCUS_SETTINGS.dailyTarget, 1, 20),
    soundEnabled: raw?.soundEnabled !== false,
  };
}

export function getModeDurationMinutes(
  mode: FocusMode,
  settings: FocusTimerSettings
): number {
  const norm = normalizeFocusSettings(settings);
  if (mode === 'short-break') return norm.shortBreakMinutes;
  if (mode === 'long-break') return norm.longBreakMinutes;
  return norm.focusMinutes;
}

export function getModeDurationSeconds(
  mode: FocusMode,
  settings: FocusTimerSettings
): number {
  return getModeDurationMinutes(mode, settings) * 60;
}

export function formatCountdownClock(totalSeconds: number): string {
  const safe = Math.max(0, Math.floor(totalSeconds));
  const mins = Math.floor(safe / 60);
  const secs = safe % 60;
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

export function formatFocusTotalDuration(totalSeconds: number): string {
  const safe = Math.max(0, Math.round(totalSeconds));
  const totalMinutes = Math.floor(safe / 60);
  if (totalMinutes < 60) {
    return `${totalMinutes}m`;
  }
  const hours = Math.floor(totalMinutes / 60);
  const remMinutes = totalMinutes % 60;
  return remMinutes === 0 ? `${hours}h` : `${hours}h ${remMinutes}m`;
}

/**
 * Resolves a session's local calendar date (`YYYY-MM-DD`) accurately across timezones.
 */
export function resolveSessionLocalDate(session: { completedAt: string; localDate?: string }): string {
  if (typeof session.localDate === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(session.localDate)) {
    return session.localDate;
  }
  const parsed = new Date(session.completedAt);
  if (!Number.isNaN(parsed.getTime())) {
    return format(parsed, 'yyyy-MM-dd');
  }
  return today();
}

export function createFocusSessionKey(
  mode: FocusMode,
  startedAtMs: number,
  durationSeconds: number
): string {
  return `focus_${mode}_${startedAtMs}_${durationSeconds}`;
}

export function createIdleTimerState(
  instanceId: string,
  mode: FocusMode,
  settings: FocusTimerSettings,
  task?: { id?: string; title?: string },
  nowMs: number = Date.now()
): PersistedFocusTimerState {
  const durationSeconds = getModeDurationSeconds(mode, settings);
  return {
    instanceId,
    mode,
    status: 'idle',
    durationSeconds,
    remainingSeconds: durationSeconds,
    startedAtMs: null,
    endAtMs: null,
    pausedAtMs: null,
    taskId: task?.id,
    taskTitle: task?.title,
    updatedAtMs: nowMs,
  };
}

export function startTimerState(
  state: PersistedFocusTimerState,
  nowMs: number = Date.now()
): PersistedFocusTimerState {
  if (state.status === 'running' && state.endAtMs && state.endAtMs > nowMs) {
    return state;
  }
  const remaining = Math.max(1, state.remainingSeconds || state.durationSeconds);
  const startedAtMs = state.startedAtMs ?? nowMs;
  return {
    ...state,
    status: 'running',
    startedAtMs,
    endAtMs: nowMs + remaining * 1000,
    pausedAtMs: null,
    updatedAtMs: nowMs,
  };
}

export function pauseTimerState(
  state: PersistedFocusTimerState,
  nowMs: number = Date.now()
): PersistedFocusTimerState {
  if (state.status !== 'running' || !state.endAtMs) return state;
  const remainingSeconds = Math.max(0, Math.ceil((state.endAtMs - nowMs) / 1000));
  return {
    ...state,
    status: 'paused',
    remainingSeconds,
    endAtMs: null,
    pausedAtMs: nowMs,
    updatedAtMs: nowMs,
  };
}

export function computeLiveRemainingSeconds(
  state: PersistedFocusTimerState,
  nowMs: number = Date.now()
): number {
  if (state.status === 'running' && typeof state.endAtMs === 'number') {
    return Math.max(0, Math.ceil((state.endAtMs - nowMs) / 1000));
  }
  return Math.max(0, state.remainingSeconds);
}

export function hasActiveSessionProgress(
  state: PersistedFocusTimerState,
  nowMs: number = Date.now()
): boolean {
  const remaining = computeLiveRemainingSeconds(state, nowMs);
  if (state.status === 'running') {
    return state.durationSeconds - remaining >= 3;
  }
  if (state.status === 'paused') {
    return remaining < state.durationSeconds;
  }
  return false;
}

export interface ReconcileTimerResult {
  nextState: PersistedFocusTimerState;
  completedSession: FocusSessionRecord | null;
}

export function generateFocusSessionUuid(): string {
  if (typeof globalThis !== 'undefined' && globalThis.crypto && typeof globalThis.crypto.randomUUID === 'function') {
    return globalThis.crypto.randomUUID();
  }
  const bytes = new Uint8Array(16);
  if (typeof globalThis !== 'undefined' && globalThis.crypto && typeof globalThis.crypto.getRandomValues === 'function') {
    globalThis.crypto.getRandomValues(bytes);
  } else {
    for (let i = 0; i < 16; i += 1) {
      bytes[i] = Math.floor(Math.random() * 256);
    }
  }
  bytes[6] = (bytes[6] & 0x0f) | 0x40;
  bytes[8] = (bytes[8] & 0x3f) | 0x80;
  const hex = Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}

/**
 * Reconciles a persisted timer state against `nowMs` (handling refreshes and background tabs).
 * Emits a completed FocusSessionRecord once when `endAtMs` has elapsed.
 */
export function reconcileTimerCompletion(
  state: PersistedFocusTimerState,
  settings: FocusTimerSettings,
  userId?: string,
  nowMs: number = Date.now()
): ReconcileTimerResult {
  if (state.status !== 'running' || typeof state.endAtMs !== 'number') {
    return { nextState: state, completedSession: null };
  }

  if (nowMs < state.endAtMs) {
    const remainingSeconds = Math.max(1, Math.ceil((state.endAtMs - nowMs) / 1000));
    return {
      nextState: { ...state, remainingSeconds },
      completedSession: null,
    };
  }

  const endMs = state.endAtMs;
  const startMs = state.startedAtMs ?? Math.max(0, endMs - state.durationSeconds * 1000);
  const completedDate = new Date(endMs);
  const localDate = format(completedDate, 'yyyy-MM-dd');
  const sessionKey = createFocusSessionKey(state.mode, startMs, state.durationSeconds);
  const durationMinutes = Math.max(1, Math.round(state.durationSeconds / 60));

  const completedSession: FocusSessionRecord = {
    id: generateFocusSessionUuid(),
    userId,
    sessionKey,
    mode: state.mode,
    durationMinutes,
    plannedMinutes: durationMinutes,
    durationSeconds: state.durationSeconds,
    startedAt: new Date(startMs).toISOString(),
    completedAt: completedDate.toISOString(),
    localDate,
    taskId: state.taskId,
    taskTitle: state.taskTitle,
  };

  const resetState = createIdleTimerState(
    state.instanceId,
    state.mode,
    settings,
    { id: state.taskId, title: state.taskTitle },
    nowMs
  );

  return {
    nextState: resetState,
    completedSession,
  };
}

/**
 * Deduplicates focus sessions by `sessionKey` / `id` and sorts newest first.
 */
export function mergeFocusSessions(
  existing: readonly FocusSessionRecord[],
  incoming: readonly FocusSessionRecord[]
): FocusSessionRecord[] {
  const byKey = new Map<string, FocusSessionRecord>();
  for (const item of [...existing, ...incoming]) {
    if (!item || !item.completedAt) continue;
    const key = item.sessionKey || item.id;
    if (!key) continue;
    const localDate = resolveSessionLocalDate(item);
    const resolvedMinutes =
      typeof item.durationMinutes === 'number' && Number.isFinite(item.durationMinutes) && item.durationMinutes > 0
        ? Math.round(item.durationMinutes)
        : Math.max(1, Math.round((item.durationSeconds || item.plannedMinutes * 60 || 1500) / 60));
    const resolvedSeconds =
      typeof item.durationSeconds === 'number' && Number.isFinite(item.durationSeconds) && item.durationSeconds > 0
        ? Math.round(item.durationSeconds)
        : resolvedMinutes * 60;
    byKey.set(key, {
      ...item,
      sessionKey: key,
      durationMinutes: resolvedMinutes,
      plannedMinutes: item.plannedMinutes || resolvedMinutes,
      durationSeconds: resolvedSeconds,
      localDate,
    });
  }
  return Array.from(byKey.values()).sort((a, b) =>
    b.completedAt.localeCompare(a.completedAt)
  );
}

export interface FocusStreakSummary {
  currentStreak: number;
  longestStreak: number;
  totalSessions: number;
  totalFocusSeconds: number;
  todaySessions: number;
  todayFocusSeconds: number;
  dailyCounts: Record<string, { count: number; seconds: number }>;
}

/**
 * Computes focus-only streak & summary stats using strict calendar-day rules:
 * - Only completed `mode === 'focus'` sessions count (never breaks/abandoned/incomplete).
 * - Current streak counts consecutive local calendar days ending today (or yesterday if today has 0 so far).
 * - Missing a full day resets current streak to 0; longest streak preserves the all-time maximum.
 */
export function computeFocusStreakSummary(
  sessions: readonly FocusSessionRecord[],
  referenceDateStr: string = today()
): FocusStreakSummary {
  const deduped = mergeFocusSessions(sessions, []);
  const dailyCounts: Record<string, { count: number; seconds: number }> = {};

  let totalSessions = 0;
  let totalFocusSeconds = 0;

  for (const s of deduped) {
    if (s.mode !== 'focus') continue;
    if (!Number.isFinite(s.durationSeconds) || s.durationSeconds <= 0) continue;

    const dateStr = resolveSessionLocalDate(s);
    if (!dailyCounts[dateStr]) {
      dailyCounts[dateStr] = { count: 0, seconds: 0 };
    }
    dailyCounts[dateStr].count += 1;
    dailyCounts[dateStr].seconds += Math.round(s.durationSeconds);

    totalSessions += 1;
    totalFocusSeconds += Math.round(s.durationSeconds);
  }

  const todayBucket = dailyCounts[referenceDateStr] || { count: 0, seconds: 0 };

  // Current streak (local calendar days ending today, or yesterday while today is still open)
  const refDate = parseISO(referenceDateStr);
  const yesterdayStr = format(subDays(refDate, 1), 'yyyy-MM-dd');
  let cursorStr: string | null = null;
  if ((dailyCounts[referenceDateStr]?.count ?? 0) > 0) {
    cursorStr = referenceDateStr;
  } else if ((dailyCounts[yesterdayStr]?.count ?? 0) > 0) {
    cursorStr = yesterdayStr;
  }

  let currentStreak = 0;
  if (cursorStr) {
    let probe = parseISO(cursorStr);
    while (true) {
      const key = format(probe, 'yyyy-MM-dd');
      if ((dailyCounts[key]?.count ?? 0) > 0) {
        currentStreak += 1;
        probe = subDays(probe, 1);
      } else {
        break;
      }
    }
  }

  // Longest streak across all recorded historical focus dates
  const activeDates = Object.keys(dailyCounts)
    .filter((d) => dailyCounts[d].count > 0)
    .sort();

  let longestStreak = 0;
  let run = 0;
  let prevDate: Date | null = null;

  for (const dStr of activeDates) {
    const currDate = parseISO(dStr);
    if (!prevDate) {
      run = 1;
    } else {
      const diff = differenceInCalendarDays(currDate, prevDate);
      if (diff === 1) {
        run += 1;
      } else if (diff > 1) {
        run = 1;
      }
    }
    prevDate = currDate;
    if (run > longestStreak) {
      longestStreak = run;
    }
  }

  if (currentStreak > longestStreak) {
    longestStreak = currentStreak;
  }

  return {
    currentStreak,
    longestStreak,
    totalSessions,
    totalFocusSeconds,
    todaySessions: todayBucket.count,
    todayFocusSeconds: todayBucket.seconds,
    dailyCounts,
  };
}

export interface HeatmapCell {
  date: string;
  count: number;
  minutes: number;
  level: 0 | 1 | 2 | 3 | 4;
  inYear: boolean;
  isToday: boolean;
  isFuture: boolean;
}

export interface YearHeatmapData {
  year: number;
  weeks: HeatmapCell[][];
  monthLabels: Array<{ weekIndex: number; label: string }>;
}

export function getHeatmapIntensityLevel(count: number): 0 | 1 | 2 | 3 | 4 {
  if (count <= 0) return 0;
  if (count === 1) return 1;
  if (count === 2) return 2;
  if (count === 3) return 3;
  return 4;
}

/**
 * Generates a full-year GitHub-style contribution grid (Sunday -> Saturday columns).
 */
export function buildYearHeatmapGrid(
  dailyCounts: Record<string, { count: number; seconds: number }>,
  year?: number,
  todayStr: string = today()
): YearHeatmapData {
  const targetYear = year ?? Number(todayStr.slice(0, 4));
  const jan1 = new Date(targetYear, 0, 1);
  const dec31 = new Date(targetYear, 11, 31);

  const startOffset = getDay(jan1); // 0 = Sun ... 6 = Sat
  const gridStart = subDays(jan1, startOffset);
  const endOffset = 6 - getDay(dec31);
  const gridEnd = addDays(dec31, endOffset);

  const weeks: HeatmapCell[][] = [];
  const monthLabels: Array<{ weekIndex: number; label: string }> = [];
  const seenMonths = new Set<number>();

  let cursor = gridStart;
  let currentWeek: HeatmapCell[] = [];
  let weekIdx = 0;

  while (cursor <= gridEnd) {
    const dateStr = format(cursor, 'yyyy-MM-dd');
    const inYear = cursor.getFullYear() === targetYear;
    const bucket = dailyCounts[dateStr];
    const count = inYear ? (bucket?.count ?? 0) : 0;
    const minutes = inYear ? Math.round((bucket?.seconds ?? 0) / 60) : 0;

    if (inYear && !seenMonths.has(cursor.getMonth()) && cursor.getDate() <= 7) {
      seenMonths.add(cursor.getMonth());
      monthLabels.push({ weekIndex: weekIdx, label: format(cursor, 'MMM') });
    }

    currentWeek.push({
      date: dateStr,
      count,
      minutes,
      level: inYear ? getHeatmapIntensityLevel(count) : 0,
      inYear,
      isToday: dateStr === todayStr,
      isFuture: dateStr > todayStr,
    });

    if (currentWeek.length === 7) {
      weeks.push(currentWeek);
      currentWeek = [];
      weekIdx += 1;
    }

    cursor = addDays(cursor, 1);
  }

  return {
    year: targetYear,
    weeks,
    monthLabels,
  };
}
