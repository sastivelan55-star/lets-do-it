// Offline-First Focus Session & Timer Persistence Service
// Persists completed focus sessions immediately to IndexedDB (+ localStorage mirror)
// and syncs to Supabase `focus_sessions` (with graceful schema-missing fallback to `user_settings`).

import { getSupabase, ensureActiveSupabaseSession } from './supabaseClient';
import {
  getAllFocusSessions as idbGetAllFocusSessions,
  saveFocusSession as idbSaveFocusSession,
  saveFocusSessionsBatch as idbSaveFocusSessionsBatch,
} from '../db/storage';
import type {
  FocusSessionRecord,
  FocusTimerSettings,
  PersistedFocusTimerState,
} from '../types';
import {
  DEFAULT_FOCUS_SETTINGS,
  generateFocusSessionUuid,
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

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

interface DbFocusSessionRow {
  id: string;
  user_id: string;
  session_key: string;
  mode: FocusSessionRecord['mode'];
  duration_minutes?: number | null;
  planned_minutes?: number | null;
  duration_seconds?: number | null;
  started_at: string;
  completed_at: string;
  local_date: string;
  task_id?: string | null;
  task_title?: string | null;
}

function keyUser(userId?: string): string {
  return userId && userId !== 'guest' ? userId : 'guest';
}

function resolveUserMatch(record: FocusSessionRecord, userId?: string): boolean {
  const target = keyUser(userId);
  if (target === 'guest') {
    return !record.userId || record.userId === 'guest';
  }
  return record.userId === target || !record.userId;
}

function dbRowToFocusSession(row: DbFocusSessionRow): FocusSessionRecord {
  const resolvedMinutes =
    typeof row.duration_minutes === 'number' && row.duration_minutes > 0
      ? row.duration_minutes
      : typeof row.planned_minutes === 'number' && row.planned_minutes > 0
      ? row.planned_minutes
      : typeof row.duration_seconds === 'number' && row.duration_seconds > 0
      ? Math.max(1, Math.round(row.duration_seconds / 60))
      : 25;

  const resolvedSeconds =
    typeof row.duration_seconds === 'number' && row.duration_seconds > 0
      ? row.duration_seconds
      : resolvedMinutes * 60;

  return {
    id: row.id,
    userId: row.user_id,
    sessionKey: row.session_key,
    mode: row.mode,
    durationMinutes: resolvedMinutes,
    plannedMinutes: row.planned_minutes && row.planned_minutes > 0 ? row.planned_minutes : resolvedMinutes,
    durationSeconds: resolvedSeconds,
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

function sessionToDbPayload(
  s: FocusSessionRecord,
  userId: string,
  includeDurationMinutes = true
): Record<string, unknown> {
  const durationMinutes =
    s.durationMinutes ?? s.plannedMinutes ?? Math.max(1, Math.round(s.durationSeconds / 60));
  const payload: Record<string, unknown> = {
    user_id: userId,
    session_key: s.sessionKey,
    mode: s.mode,
    planned_minutes: s.plannedMinutes || durationMinutes,
    duration_seconds: s.durationSeconds || durationMinutes * 60,
    started_at: s.startedAt,
    completed_at: s.completedAt,
    local_date: resolveSessionLocalDate(s),
    task_id: s.taskId || null,
    task_title: s.taskTitle || null,
  };
  if (UUID_REGEX.test(s.id)) {
    payload.id = s.id;
  }
  if (includeDurationMinutes) {
    payload.duration_minutes = durationMinutes;
  }
  return payload;
}

function isMissingDurationMinutesColumn(error: unknown): boolean {
  const info = extractErrorInfo(error, 'Focus schema check');
  const msg = info.message.toLowerCase();
  return msg.includes('duration_minutes') && (msg.includes('column') || msg.includes('schema cache'));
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
      // ignore quota limits
    }
  }
  return merged;
}

async function loadIndexedDbFocusSessions(userId?: string): Promise<FocusSessionRecord[]> {
  if (typeof indexedDB === 'undefined') return [];
  try {
    const all = await idbGetAllFocusSessions();
    return all
      .filter((s) => resolveUserMatch(s, userId))
      .map((s) => ({ ...s, userId: userId && userId !== 'guest' ? userId : s.userId }));
  } catch {
    return [];
  }
}

async function writeIndexedDbFocusSession(session: FocusSessionRecord): Promise<void> {
  if (typeof indexedDB === 'undefined') return;
  try {
    const safeSession: FocusSessionRecord = {
      ...session,
      id: UUID_REGEX.test(session.id) ? session.id : generateFocusSessionUuid(),
      durationMinutes:
        session.durationMinutes ??
        session.plannedMinutes ??
        Math.max(1, Math.round(session.durationSeconds / 60)),
    };
    await idbSaveFocusSession(safeSession);
  } catch {
    // Fallback remains intact in localStorage
  }
}

async function writeIndexedDbFocusBatch(sessions: readonly FocusSessionRecord[]): Promise<void> {
  if (typeof indexedDB === 'undefined' || sessions.length === 0) return;
  try {
    await idbSaveFocusSessionsBatch([...sessions]);
  } catch {
    // Fallback remains intact in localStorage
  }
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
 * Fetches historical focus sessions offline-first (IndexedDB + localStorage), then syncs
 * with Supabase `focus_sessions` (falling back gracefully to `user_settings` if table not created).
 */
export async function fetchUserFocusSessions(
  userId?: string
): Promise<FetchFocusSessionsResult> {
  const [idbSessions, lsSessions] = await Promise.all([
    loadIndexedDbFocusSessions(userId),
    Promise.resolve(loadLocalFocusSessions(userId)),
  ]);
  const local = saveLocalFocusSessions(mergeFocusSessions(idbSessions, lsSessions), userId);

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
        const { data: settingsRow } = await supabase
          .from('user_settings')
          .select('settings')
          .eq('user_id', authCheck.userId)
          .maybeSingle();
        const fallbackRaw = (settingsRow?.settings as { focusSessions?: FocusSessionRecord[] } | undefined)?.focusSessions;
        const cloudFallback = Array.isArray(fallbackRaw) ? fallbackRaw : [];
        const merged = saveLocalFocusSessions(mergeFocusSessions(local, cloudFallback), authCheck.userId);
        await writeIndexedDbFocusBatch(merged);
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
    const merged = saveLocalFocusSessions(mergeFocusSessions(local, cloud), authCheck.userId);
    await writeIndexedDbFocusBatch(merged);

    const cloudKeys = new Set(cloud.map((c) => c.sessionKey));
    const pendingUpload = local.filter((s) => !cloudKeys.has(s.sessionKey));
    if (pendingUpload.length > 0) {
      try {
        const rows = pendingUpload.map((s) => sessionToDbPayload(s, authCheck.userId!, true));
        const upRes = await supabase
          .from('focus_sessions')
          .upsert(rows, { onConflict: 'user_id,session_key' });
        if (upRes.error && isMissingDurationMinutesColumn(upRes.error)) {
          const fallbackRows = pendingUpload.map((s) => sessionToDbPayload(s, authCheck.userId!, false));
          await supabase
            .from('focus_sessions')
            .upsert(fallbackRows, { onConflict: 'user_id,session_key' });
        }
      } catch {
        // Keep local copy safe for next retry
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
 * Persists a completed focus session immediately to IndexedDB & localStorage,
 * then upserts to Supabase (`onConflict: user_id,session_key` prevents duplicates).
 */
export async function persistCompletedFocusSession(
  session: FocusSessionRecord,
  userId?: string
): Promise<PersistFocusSessionResult> {
  const normalizedSession: FocusSessionRecord = {
    ...session,
    id: UUID_REGEX.test(session.id) ? session.id : generateFocusSessionUuid(),
    userId: userId && userId !== 'guest' ? userId : session.userId,
    durationMinutes:
      session.durationMinutes ??
      session.plannedMinutes ??
      Math.max(1, Math.round(session.durationSeconds / 60)),
  };

  const existing = loadLocalFocusSessions(userId);
  const alreadySaved = existing.some((s) => s.sessionKey === normalizedSession.sessionKey);
  const nextSessions = alreadySaved
    ? saveLocalFocusSessions(existing, userId)
    : saveLocalFocusSessions([normalizedSession, ...existing], userId);

  if (!alreadySaved) {
    await writeIndexedDbFocusSession(normalizedSession);
  }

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
      error: 'Saved offline in IndexedDB. Sign in again to sync to cloud.',
    };
  }

  try {
    let { error } = await supabase
      .from('focus_sessions')
      .upsert(sessionToDbPayload(normalizedSession, authCheck.userId, true), {
        onConflict: 'user_id,session_key',
      });

    if (error && isMissingDurationMinutesColumn(error)) {
      const retry = await supabase
        .from('focus_sessions')
        .upsert(sessionToDbPayload(normalizedSession, authCheck.userId, false), {
          onConflict: 'user_id,session_key',
        });
      error = retry.error;
    }

    if (error) {
      const info = extractErrorInfo(error, 'Save focus session');
      if (info.isSchemaMissing) {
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
        error: formatSafeErrorMessage(error, 'Saved locally in IndexedDB — cloud sync will retry later.'),
      };
    }

    return { sessions: nextSessions, savedToCloud: true };
  } catch (err) {
    logSafeError('Save focus session catch', err);
    return {
      sessions: nextSessions,
      savedToCloud: false,
      error: formatSafeErrorMessage(err, 'Saved locally in IndexedDB — cloud sync unavailable.'),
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
    // Ignore audio-context / autoplay restrictions
  }
}

/**
 * Sends a browser notification if Notifications are enabled & permitted.
 */
export function notifyFocusSessionCompleted(session: FocusSessionRecord): void {
  if (typeof window === 'undefined' || !('Notification' in window)) return;
  if (window.Notification.permission !== 'granted') return;
  try {
    const mins = session.durationMinutes ?? session.plannedMinutes;
    const title =
      session.mode === 'focus'
        ? 'Focus Session Complete!'
        : session.mode === 'short-break'
        ? 'Short Break Complete'
        : 'Long Break Complete';
    const body =
      session.mode === 'focus'
        ? `Completed ${mins}m deep focus${session.taskTitle ? ` on "${session.taskTitle}"` : ''}.`
        : 'Time to jump back into focused work.';
    new window.Notification(title, { body });
  } catch {
    // Ignore Notification API restrictions in mobile browsers
  }
}
