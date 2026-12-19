// Cloud + Local Focus Timer & Session Persistence Service
// Syncs completed focus sessions and active timer state across tabs, page refreshes,
// IndexedDB/localStorage, and Supabase (with safe fallback when focus_sessions migration is pending).

import { getSupabase, ensureActiveSupabaseSession } from './supabaseClient';
import type {
  FocusSessionRecord,
  FocusTimerSettings,
  PersistedFocusTimerState,
} from '../types';
import {
  DEFAULT_FOCUS_SETTINGS,
  mergeFocusSessions,
  normalizeFocusSettings,
  resolveSessionLocalDate,
} from '../utils/focusTimerUtils';
import { extractErrorInfo, formatSafeErrorMessage, logSafeError } from '../utils/errorUtils';

const FOCUS_SESSIONS_PREFIX = 'lifeos_focus_sessions_v1_';
const FOCUS_TIMER_STATE_PREFIX = 'lifeos_focus_timer_state_v1_';
const FOCUS_SETTINGS_PREFIX = 'lifeos_focus_settings_v1_';
const FOCUS_LOCK_PREFIX = 'lifeos_focus_leader_v1_';
export const FOCUS_BROADCAST_CHANNEL = 'lifeos-focus-timer';

interface DbFocusSessionRow {
  id: string;
  user_id: string;
  session_key: string;
  mode: FocusSessionRecord['mode'];
  planned_minutes: number;
  duration_seconds: number;
  started_at: string;
  completed_at: string;
  local_date: string;
  task_id?: string | null;
  task_title?: string | null;
}

function dbRowToFocusSession(row: DbFocusSessionRow): FocusSessionRecord {
  return {
    id: row.id,
    userId: row.user_id,
    sessionKey: row.session_key,
    mode: row.mode,
    plannedMinutes: row.planned_minutes,
    durationSeconds: row.duration_seconds,
    startedAt: row.started_at,
    completedAt: row.completed_at,
    localDate: resolveSessionLocalDate({
      localDate: row.local_date,
      completedAt: row.completed_at,
    }),
    taskId: row.task_id ?? undefined,
    taskTitle: row.task_title ?? undefined,
  };
}

function keyUser(userId?: string): string {
  return userId && userId !== 'guest' ? userId : 'guest';
}

export function loadLocalFocusSessions(userId?: string): FocusSessionRecord[] {
  if (typeof window === 'undefined' || !('localStorage' in window)) return [];
  try {
    const raw = window.localStorage.getItem(`${FOCUS_SESSIONS_PREFIX}${keyUser(userId)}`);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? mergeFocusSessions(parsed as FocusSessionRecord[], []) : [];
  } catch {
    return [];
  }
}

export function saveLocalFocusSessions(
  sessions: readonly FocusSessionRecord[],
  userId?: string
): FocusSessionRecord[] {
  const merged = mergeFocusSessions(sessions, []);
  if (typeof window !== 'undefined' && 'localStorage' in window) {
    try {
      window.localStorage.setItem(
        `${FOCUS_SESSIONS_PREFIX}${keyUser(userId)}`,
        JSON.stringify(merged)
      );
    } catch {
      // ignore storage quota errors
    }
  }
  return merged;
}

export function loadLocalFocusSettings(userId?: string): FocusTimerSettings {
  if (typeof window === 'undefined' || !('localStorage' in window)) {
    return DEFAULT_FOCUS_SETTINGS;
  }
  try {
    const raw = window.localStorage.getItem(`${FOCUS_SETTINGS_PREFIX}${keyUser(userId)}`);
    if (!raw) return DEFAULT_FOCUS_SETTINGS;
    return normalizeFocusSettings(JSON.parse(raw));
  } catch {
    return DEFAULT_FOCUS_SETTINGS;
  }
}

export function saveLocalFocusSettings(
  settings: FocusTimerSettings,
  userId?: string
): FocusTimerSettings {
  const normalized = normalizeFocusSettings(settings);
  if (typeof window !== 'undefined' && 'localStorage' in window) {
    try {
      window.localStorage.setItem(
        `${FOCUS_SETTINGS_PREFIX}${keyUser(userId)}`,
        JSON.stringify(normalized)
      );
    } catch {
      // ignore quota errors
    }
  }
  return normalized;
}

export function loadPersistedTimerState(userId?: string): PersistedFocusTimerState | null {
  if (typeof window === 'undefined' || !('localStorage' in window)) return null;
  try {
    const raw = window.localStorage.getItem(`${FOCUS_TIMER_STATE_PREFIX}${keyUser(userId)}`);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as PersistedFocusTimerState;
    if (!parsed || typeof parsed.mode !== 'string' || typeof parsed.durationSeconds !== 'number') {
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}

export function savePersistedTimerState(
  state: PersistedFocusTimerState,
  userId?: string
): void {
  if (typeof window === 'undefined' || !('localStorage' in window)) return;
  try {
    window.localStorage.setItem(
      `${FOCUS_TIMER_STATE_PREFIX}${keyUser(userId)}`,
      JSON.stringify(state)
    );
  } catch {
    // ignore quota errors
  }
}

const LEADER_TTL_MS = 12_000;

export function claimOrCheckTimerLeader(instanceId: string, userId?: string): boolean {
  if (typeof window === 'undefined' || !('localStorage' in window)) return true;
  try {
    const key = `${FOCUS_LOCK_PREFIX}${keyUser(userId)}`;
    const now = Date.now();
    const raw = window.localStorage.getItem(key);
    if (raw) {
      const parsed = JSON.parse(raw) as { instanceId: string; ts: number };
      if (parsed.instanceId !== instanceId && now - parsed.ts < LEADER_TTL_MS) {
        return false;
      }
    }
    window.localStorage.setItem(key, JSON.stringify({ instanceId, ts: now }));
    return true;
  } catch {
    return true;
  }
}

export interface FetchFocusSessionsResult {
  sessions: FocusSessionRecord[];
  cloudSynced: boolean;
  error?: string;
}

/**
 * Fetches historical focus sessions for the active user from Supabase and merges
 * with local unsynced records. Handles missing tables or network failures gracefully.
 */
export async function fetchUserFocusSessions(
  userId?: string
): Promise<FetchFocusSessionsResult> {
  const local = loadLocalFocusSessions(userId);
  const supabase = getSupabase();
  if (!supabase || !userId || userId === 'guest') {
    return { sessions: local, cloudSynced: false };
  }

  const authCheck = await ensureActiveSupabaseSession({
    expectedUserId: userId,
    client: supabase,
  });
  if (!authCheck.valid || !authCheck.userId) {
    return { sessions: local, cloudSynced: false };
  }

  try {
    const { data, error } = await supabase
      .from('focus_sessions')
      .select('*')
      .eq('user_id', authCheck.userId)
      .order('completed_at', { ascending: false });

    if (error) {
      const info = extractErrorInfo(error, 'Fetch focus sessions');
      if (info.isSchemaMissing) {
        // Fallback cleanly to user_settings mirror when focus_sessions migration has not yet run
        const { data: settingsRow } = await supabase
          .from('user_settings')
          .select('settings')
          .eq('user_id', authCheck.userId)
          .maybeSingle();
        const fallbackRaw = (settingsRow?.settings as { focusSessions?: FocusSessionRecord[] } | undefined)?.focusSessions;
        const cloudFallback = Array.isArray(fallbackRaw) ? fallbackRaw : [];
        const merged = saveLocalFocusSessions(mergeFocusSessions(local, cloudFallback), authCheck.userId);
        return { sessions: merged, cloudSynced: true };
      }
      logSafeError('Fetch focus sessions', error);
      return {
        sessions: local,
        cloudSynced: false,
        error: formatSafeErrorMessage(error, 'Failed to load cloud focus history'),
      };
    }

    const cloud = ((data || []) as DbFocusSessionRow[]).map(dbRowToFocusSession);
    // Merge any unsynced local sessions and push them once migrated
    const merged = saveLocalFocusSessions(mergeFocusSessions(local, cloud), authCheck.userId);
    const cloudKeys = new Set(cloud.map((c) => c.sessionKey));
    const pendingUpload = local.filter((s) => !cloudKeys.has(s.sessionKey));
    if (pendingUpload.length > 0) {
      const rows = pendingUpload.map((s) => ({
        user_id: authCheck.userId!,
        session_key: s.sessionKey,
        mode: s.mode,
        planned_minutes: s.plannedMinutes,
        duration_seconds: s.durationSeconds,
        started_at: s.startedAt,
        completed_at: s.completedAt,
        local_date: resolveSessionLocalDate(s),
        task_id: s.taskId || null,
        task_title: s.taskTitle || null,
      }));
      try {
        await supabase
          .from('focus_sessions')
          .upsert(rows, { onConflict: 'user_id,session_key' });
      } catch {
        // Ignore background upload errors; unsynced items remain in localStorage
      }
    }
    return { sessions: merged, cloudSynced: true };
  } catch (err) {
    logSafeError('Fetch focus sessions catch', err);
    return {
      sessions: local,
      cloudSynced: false,
      error: formatSafeErrorMessage(err, 'Unable to reach cloud focus history'),
    };
  }
}

export interface PersistFocusSessionResult {
  sessions: FocusSessionRecord[];
  savedToCloud: boolean;
  error?: string;
}

/**
 * Persists a completed focus session locally and to Supabase (`onConflict: user_id,session_key`
 * prevents duplicate rows across retries or tabs).
 */
export async function persistCompletedFocusSession(
  session: FocusSessionRecord,
  userId?: string
): Promise<PersistFocusSessionResult> {
  const existing = loadLocalFocusSessions(userId);
  const alreadySaved = existing.some((s) => s.sessionKey === session.sessionKey);
  const merged = saveLocalFocusSessions(existing, userId);
  const nextSessions = alreadySaved
    ? merged
    : saveLocalFocusSessions([session, ...merged], userId);

  const supabase = getSupabase();
  if (!supabase || !userId || userId === 'guest') {
    return { sessions: nextSessions, savedToCloud: false };
  }

  const authCheck = await ensureActiveSupabaseSession({
    expectedUserId: userId,
    client: supabase,
  });
  if (!authCheck.valid || !authCheck.userId) {
    return {
      sessions: nextSessions,
      savedToCloud: false,
      error: 'Session saved locally. Sign in again to sync to cloud.',
    };
  }

  try {
    const payload = {
      user_id: authCheck.userId,
      session_key: session.sessionKey,
      mode: session.mode,
      planned_minutes: session.plannedMinutes,
      duration_seconds: session.durationSeconds,
      started_at: session.startedAt,
      completed_at: session.completedAt,
      local_date: resolveSessionLocalDate(session),
      task_id: session.taskId || null,
      task_title: session.taskTitle || null,
    };

    const { error } = await supabase
      .from('focus_sessions')
      .upsert(payload, { onConflict: 'user_id,session_key' });

    if (error) {
      const info = extractErrorInfo(error, 'Save focus session');
      if (info.isSchemaMissing) {
        // Fallback: mirror sessions in user_settings JSONB so logout/login works before SQL migration runs
        try {
          const { data: existingRow } = await supabase
            .from('user_settings')
            .select('settings')
            .eq('user_id', authCheck.userId)
            .maybeSingle();
          const currentSettingsObj =
            existingRow?.settings && typeof existingRow.settings === 'object'
              ? (existingRow.settings as Record<string, unknown>)
              : {};
          const prevCloudSessions = Array.isArray(currentSettingsObj.focusSessions)
            ? (currentSettingsObj.focusSessions as FocusSessionRecord[])
            : [];
          const syncedSessions = mergeFocusSessions(prevCloudSessions, nextSessions);
          await supabase.from('user_settings').upsert(
            {
              user_id: authCheck.userId,
              settings: { ...currentSettingsObj, focusSessions: syncedSessions },
              updated_at: new Date().toISOString(),
            },
            { onConflict: 'user_id' }
          );
          return { sessions: syncedSessions, savedToCloud: true };
        } catch {
          return { sessions: nextSessions, savedToCloud: false };
        }
      }
      logSafeError('Save focus session cloud', error);
      return {
        sessions: nextSessions,
        savedToCloud: false,
        error: formatSafeErrorMessage(error, 'Saved locally — cloud sync will retry later.'),
      };
    }

    return { sessions: nextSessions, savedToCloud: true };
  } catch (err) {
    logSafeError('Save focus session catch', err);
    return {
      sessions: nextSessions,
      savedToCloud: false,
      error: formatSafeErrorMessage(err, 'Saved locally — cloud sync unavailable.'),
    };
  }
}

/**
 * Plays a gentle synthesized completion chime via Web Audio API without external assets.
 */
export function playFocusCompletionChime(mode: FocusSessionRecord['mode']): void {
  if (typeof window === 'undefined') return;
  try {
    const AudioCtxClass =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtxClass) return;
    const ctx = new AudioCtxClass();
    const now = ctx.currentTime;
    const freqs = mode === 'focus' ? [523.25, 659.25, 783.99, 1046.5] : [440, 554.37, 659.25];
    freqs.forEach((freq, idx) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq, now + idx * 0.11);
      gain.gain.setValueAtTime(0.08, now + idx * 0.11);
      gain.gain.exponentialRampToValueAtTime(0.001, now + idx * 0.11 + 0.35);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now + idx * 0.11);
      osc.stop(now + idx * 0.11 + 0.35);
    });
  } catch {
    // Ignore autoplay / audio-context restrictions
  }
}

/**
 * Sends a browser notification if Notifications are enabled & permitted.
 */
export function notifyFocusSessionCompleted(session: FocusSessionRecord): void {
  if (typeof window === 'undefined' || !('Notification' in window)) return;
  if (window.Notification.permission !== 'granted') return;
  try {
    const title =
      session.mode === 'focus'
        ? 'Focus Session Complete!'
        : session.mode === 'short-break'
        ? 'Short Break Complete'
        : 'Long Break Complete';
    const body =
      session.mode === 'focus'
        ? `Completed ${session.plannedMinutes}m deep focus${session.taskTitle ? ` on "${session.taskTitle}"` : ''}.`
        : 'Time to jump back into focused work.';
    new window.Notification(title, { body });
  } catch {
    // Ignore Notification API restrictions in mobile browsers
  }
}
