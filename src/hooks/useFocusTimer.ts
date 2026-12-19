// Production-Ready Focus Timer React Hook
// Features: wall-clock timestamp accuracy across browser refreshes & background tabs,
// single-instance multi-tab synchronization, idempotent session persistence, sound + notifications,
// accidental reset protection, and custom duration settings.

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useApp } from '../context/AppContext';
import { useAuth } from '../context/AuthContext';
import type {
  FocusMode,
  FocusSessionRecord,
  FocusTimerSettings,
  PersistedFocusTimerState,
} from '../types';
import {
  DEFAULT_FOCUS_SETTINGS,
  buildYearHeatmapGrid,
  computeFocusStreakSummary,
  computeLiveRemainingSeconds,
  createIdleTimerState,
  getModeDurationSeconds,
  hasActiveSessionProgress,
  mergeFocusSessions,
  normalizeFocusSettings,
  pauseTimerState,
  reconcileTimerCompletion,
  startTimerState,
} from '../utils/focusTimerUtils';
import {
  FOCUS_BROADCAST_CHANNEL,
  claimOrCheckTimerLeader,
  fetchUserFocusSessions,
  loadLocalFocusSessions,
  loadLocalFocusSettings,
  loadPersistedTimerState,
  notifyFocusSessionCompleted,
  persistCompletedFocusSession,
  playFocusCompletionChime,
  saveLocalFocusSettings,
  savePersistedTimerState,
} from '../services/focusSessionService';

const INSTANCE_ID = `tab-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;

export interface PendingTimerConfirmation {
  action: 'reset' | 'switch-mode';
  targetMode?: FocusMode;
}

export function useFocusTimer(lockedTask?: { id?: string; title?: string }) {
  const { user } = useAuth();
  const { settings, updateSettings, currentDate } = useApp();
  const userId = user?.id || 'guest';

  const focusSettings = useMemo<FocusTimerSettings>(() => {
    if (settings.focusSettings) {
      return normalizeFocusSettings(settings.focusSettings);
    }
    return loadLocalFocusSettings(userId);
  }, [settings.focusSettings, userId]);

  const [sessions, setSessions] = useState<FocusSessionRecord[]>(() =>
    loadLocalFocusSessions(userId)
  );
  const [sessionsLoading, setSessionsLoading] = useState(true);
  const [syncError, setSyncError] = useState<string | null>(null);
  const [lastCompletedBanner, setLastCompletedBanner] = useState<FocusSessionRecord | null>(null);
  const [pendingConfirmation, setPendingConfirmation] =
    useState<PendingTimerConfirmation | null>(null);

  const [timerState, setTimerState] = useState<PersistedFocusTimerState>(() => {
    const saved = loadPersistedTimerState(userId);
    if (saved) return saved;
    return createIdleTimerState(INSTANCE_ID, 'focus', focusSettings, lockedTask);
  });

  const [nowMs, setNowMs] = useState<number>(() => Date.now());
  const timerStateRef = useRef<PersistedFocusTimerState>(timerState);
  timerStateRef.current = timerState;

  const settingsRef = useRef<FocusTimerSettings>(focusSettings);
  settingsRef.current = focusSettings;

  const handledSessionKeysRef = useRef<Set<string>>(new Set());
  useEffect(() => {
    for (const s of sessions) {
      handledSessionKeysRef.current.add(s.sessionKey);
    }
  }, [sessions]);

  const channelRef = useRef<BroadcastChannel | null>(null);

  const broadcastTimerUpdate = useCallback(
    (next: PersistedFocusTimerState, completed?: FocusSessionRecord) => {
      savePersistedTimerState(next, userId);
      if (channelRef.current) {
        try {
          channelRef.current.postMessage({
            senderId: INSTANCE_ID,
            userId,
            timerState: next,
            completedSession: completed ?? null,
          });
        } catch {
          // ignore closed channel errors
        }
      }
    },
    [userId]
  );

  // Sync locked quest/task metadata cleanly when idle or active without resetting clock
  useEffect(() => {
    if (!lockedTask) return;
    setTimerState((prev) => {
      if (prev.taskId === lockedTask.id && prev.taskTitle === lockedTask.title) {
        return prev;
      }
      const next = {
        ...prev,
        taskId: lockedTask.id,
        taskTitle: lockedTask.title,
      };
      savePersistedTimerState(next, userId);
      return next;
    });
  }, [lockedTask?.id, lockedTask?.title, userId]);

  // Handle session completion idempotently (prevents duplicates across tabs/refreshes)
  const handleReconcile = useCallback(
    async (candidateState: PersistedFocusTimerState, timestampMs: number) => {
      const reconciled = reconcileTimerCompletion(
        candidateState,
        settingsRef.current,
        userId === 'guest' ? undefined : userId,
        timestampMs
      );

      if (!reconciled.completedSession) {
        return;
      }

      const completed = reconciled.completedSession;
      setTimerState(reconciled.nextState);
      timerStateRef.current = reconciled.nextState;

      if (handledSessionKeysRef.current.has(completed.sessionKey)) {
        broadcastTimerUpdate(reconciled.nextState);
        return;
      }
      handledSessionKeysRef.current.add(completed.sessionKey);

      const isLeader = claimOrCheckTimerLeader(INSTANCE_ID, userId);
      broadcastTimerUpdate(reconciled.nextState, completed);

      if (settingsRef.current.soundEnabled && isLeader) {
        playFocusCompletionChime(completed.mode);
      }
      if (isLeader) {
        notifyFocusSessionCompleted(completed);
      }
      setLastCompletedBanner(completed);

      const persisted = await persistCompletedFocusSession(completed, userId);
      setSessions(persisted.sessions);
      setSyncError(persisted.error || null);
    },
    [userId, broadcastTimerUpdate]
  );

  // Load persisted sessions & reconcile timer state on user change / mount (survives logout/login & page refresh)
  useEffect(() => {
    let cancelled = false;
    setSessionsLoading(true);
    setSyncError(null);
    setLastCompletedBanner(null);
    setPendingConfirmation(null);
    setSessions([]);
    handledSessionKeysRef.current.clear();

    const saved = loadPersistedTimerState(userId);
    const baseState =
      saved ||
      createIdleTimerState(INSTANCE_ID, 'focus', settingsRef.current, lockedTask);
    setTimerState(baseState);
    timerStateRef.current = baseState;
    setNowMs(Date.now());

    // Immediately reconcile if timer finished while browser was closed
    if (baseState.status === 'running' && baseState.endAtMs && Date.now() >= baseState.endAtMs) {
      void handleReconcile(baseState, Date.now());
    }

    fetchUserFocusSessions(userId)
      .then((res) => {
        if (cancelled) return;
        setSessions(res.sessions);
        if (res.error) setSyncError(res.error);
      })
      .finally(() => {
        if (!cancelled) setSessionsLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [userId]);

  const selectFocusTask = useCallback(
    (task: { id?: string; title?: string } | null) => {
      const next: PersistedFocusTimerState = {
        ...timerStateRef.current,
        taskId: task?.id,
        taskTitle: task?.title,
        updatedAtMs: Date.now(),
      };
      setTimerState(next);
      timerStateRef.current = next;
      broadcastTimerUpdate(next);
    },
    [broadcastTimerUpdate]
  );

  // Multi-tab BroadcastChannel listener so only one active instance governs ticks & completions
  useEffect(() => {
    if (typeof BroadcastChannel === 'undefined') return;
    const ch = new BroadcastChannel(FOCUS_BROADCAST_CHANNEL);
    channelRef.current = ch;

    const onMessage = (event: MessageEvent) => {
      const data = event.data as {
        senderId?: string;
        userId?: string;
        timerState?: PersistedFocusTimerState;
        completedSession?: FocusSessionRecord | null;
      };
      if (!data || data.senderId === INSTANCE_ID || data.userId !== userId) return;
      if (data.timerState) {
        setTimerState(data.timerState);
        timerStateRef.current = data.timerState;
        setNowMs(Date.now());
      }
      if (data.completedSession) {
        handledSessionKeysRef.current.add(data.completedSession.sessionKey);
        setSessions((prev) => mergeFocusSessions(prev, [data.completedSession!]));
        setLastCompletedBanner(data.completedSession);
      }
    };

    ch.addEventListener('message', onMessage);
    return () => {
      ch.removeEventListener('message', onMessage);
      ch.close();
      if (channelRef.current === ch) channelRef.current = null;
    };
  }, [userId]);

  // Single 250ms interval + background-tab visibility recovery
  useEffect(() => {
    if (timerState.status !== 'running') return;

    claimOrCheckTimerLeader(INSTANCE_ID, userId);

    const tick = () => {
      const currentNow = Date.now();
      setNowMs(currentNow);
      const current = timerStateRef.current;
      if (current.status === 'running' && current.endAtMs && currentNow >= current.endAtMs) {
        void handleReconcile(current, currentNow);
      }
    };

    tick();
    const intervalId = window.setInterval(tick, 250);
    const heartbeatId = window.setInterval(
      () => claimOrCheckTimerLeader(INSTANCE_ID, userId),
      5000
    );

    const onVisible = () => {
      if (document.visibilityState === 'visible') {
        tick();
      }
    };
    window.addEventListener('visibilitychange', onVisible);
    window.addEventListener('focus', tick);

    return () => {
      window.clearInterval(intervalId);
      window.clearInterval(heartbeatId);
      window.removeEventListener('visibilitychange', onVisible);
      window.removeEventListener('focus', tick);
    };
  }, [timerState.status, userId, handleReconcile]);

  // Actions
  const startOrResume = useCallback(() => {
    setPendingConfirmation(null);
    setLastCompletedBanner(null);
    const now = Date.now();
    const next = startTimerState(timerStateRef.current, now);
    setNowMs(now);
    setTimerState(next);
    timerStateRef.current = next;
    claimOrCheckTimerLeader(INSTANCE_ID, userId);
    broadcastTimerUpdate(next);
  }, [userId, broadcastTimerUpdate]);

  const pause = useCallback(() => {
    const now = Date.now();
    const next = pauseTimerState(timerStateRef.current, now);
    setNowMs(now);
    setTimerState(next);
    timerStateRef.current = next;
    broadcastTimerUpdate(next);
  }, [broadcastTimerUpdate]);

  const executeReset = useCallback(() => {
    const now = Date.now();
    const next = createIdleTimerState(
      INSTANCE_ID,
      timerStateRef.current.mode,
      settingsRef.current,
      lockedTask,
      now
    );
    setPendingConfirmation(null);
    setNowMs(now);
    setTimerState(next);
    timerStateRef.current = next;
    broadcastTimerUpdate(next);
  }, [lockedTask, broadcastTimerUpdate]);

  const requestReset = useCallback(() => {
    if (hasActiveSessionProgress(timerStateRef.current, Date.now())) {
      setPendingConfirmation({ action: 'reset' });
      return;
    }
    executeReset();
  }, [executeReset]);

  const executeModeSwitch = useCallback(
    (mode: FocusMode) => {
      const now = Date.now();
      const next = createIdleTimerState(
        INSTANCE_ID,
        mode,
        settingsRef.current,
        lockedTask,
        now
      );
      setPendingConfirmation(null);
      setNowMs(now);
      setTimerState(next);
      timerStateRef.current = next;
      broadcastTimerUpdate(next);
    },
    [lockedTask, broadcastTimerUpdate]
  );

  const requestModeSwitch = useCallback(
    (mode: FocusMode) => {
      if (mode === timerStateRef.current.mode) return;
      if (hasActiveSessionProgress(timerStateRef.current, Date.now())) {
        setPendingConfirmation({ action: 'switch-mode', targetMode: mode });
        return;
      }
      executeModeSwitch(mode);
    },
    [executeModeSwitch]
  );

  const confirmPendingAction = useCallback(() => {
    const pending = pendingConfirmation;
    if (!pending) return;
    if (pending.action === 'reset') {
      executeReset();
    } else if (pending.action === 'switch-mode' && pending.targetMode) {
      executeModeSwitch(pending.targetMode);
    }
  }, [pendingConfirmation, executeReset, executeModeSwitch]);

  const cancelPendingAction = useCallback(() => {
    setPendingConfirmation(null);
  }, []);

  const updateFocusPreferences = useCallback(
    async (partial: Partial<FocusTimerSettings>) => {
      const nextPrefs = normalizeFocusSettings({
        ...settingsRef.current,
        ...partial,
      });
      saveLocalFocusSettings(nextPrefs, userId);

      // Update idle timer remaining duration immediately if not running/paused
      const current = timerStateRef.current;
      if (current.status === 'idle') {
        const nextSecs = getModeDurationSeconds(current.mode, nextPrefs);
        const nextState: PersistedFocusTimerState = {
          ...current,
          durationSeconds: nextSecs,
          remainingSeconds: nextSecs,
          updatedAtMs: Date.now(),
        };
        setTimerState(nextState);
        timerStateRef.current = nextState;
        broadcastTimerUpdate(nextState);
      }

      await updateSettings({ focusSettings: nextPrefs });
    },
    [userId, updateSettings, broadcastTimerUpdate]
  );

  const dismissCompletedBanner = useCallback(() => {
    setLastCompletedBanner(null);
  }, []);

  const remainingSeconds = computeLiveRemainingSeconds(timerState, nowMs);
  const progressFraction =
    timerState.durationSeconds > 0
      ? Math.min(1, Math.max(0, 1 - remainingSeconds / timerState.durationSeconds))
      : 0;

  const streakSummary = useMemo(
    () => computeFocusStreakSummary(sessions, currentDate),
    [sessions, currentDate]
  );

  const yearHeatmap = useMemo(
    () => buildYearHeatmapGrid(streakSummary.dailyCounts, undefined, currentDate),
    [streakSummary.dailyCounts, currentDate]
  );

  return {
    timerState,
    remainingSeconds,
    progressFraction,
    focusSettings: focusSettings ?? DEFAULT_FOCUS_SETTINGS,
    sessions,
    sessionsLoading,
    syncError,
    lastCompletedBanner,
    pendingConfirmation,
    streakSummary,
    yearHeatmap,
    todayDate: currentDate,
    startOrResume,
    pause,
    requestReset,
    requestModeSwitch,
    confirmPendingAction,
    cancelPendingAction,
    updateFocusPreferences,
    dismissCompletedBanner,
    selectFocusTask,
  };
}
