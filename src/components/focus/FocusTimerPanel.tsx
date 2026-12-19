import React, { useEffect, useId, useState } from 'react';
import {
  Bell,
  Coffee,
  Crosshair,
  Maximize2,
  Minimize2,
  Pause,
  Play,
  RotateCcw,
  Settings,
  Sparkles,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import { useFocusTimer } from '../../hooks/useFocusTimer';
import type { FocusMode, FocusTimerSettings } from '../../types';
import {
  FOCUS_MODE_LABEL,
  FOCUS_MOTIVATION,
  formatCountdownClock,
  formatFocusTotalDuration,
} from '../../utils/focusTimerUtils';
import FocusStreakCalendar from './FocusStreakCalendar';
import './FocusTimerPanel.css';

export interface FocusTimerPanelProps {
  lockedTask?: { id?: string; title?: string; rank?: string };
}

/**
 * Production-Ready Focus Timer card replacing the legacy Awaken Focus widget:
 * - Circular cyan/blue gradient countdown timer with center icon, mode label & motivation
 * - Modes: Focus (25m), Short Break (5m), Long Break (15m)
 * - Controls: Reset | Start/Pause/Resume | Settings (custom durations + daily target)
 * - Full-year GitHub-style streak contribution calendar & Today's Progress analytics
 */
export default function FocusTimerPanel({ lockedTask }: FocusTimerPanelProps) {
  const gradId = useId().replace(/:/g, '');
  const progressGradId = useId().replace(/:/g, '');

  const {
    timerState,
    remainingSeconds,
    progressFraction,
    focusSettings,
    sessionsLoading,
    syncError,
    lastCompletedBanner,
    pendingConfirmation,
    streakSummary,
    yearHeatmap,
    startOrResume,
    pause,
    requestReset,
    requestModeSwitch,
    confirmPendingAction,
    cancelPendingAction,
    updateFocusPreferences,
    dismissCompletedBanner,
  } = useFocusTimer(
    lockedTask?.id && lockedTask?.title
      ? { id: lockedTask.id, title: lockedTask.title }
      : undefined
  );

  const [settingsOpen, setSettingsOpen] = useState(false);
  const [expandedOpen, setExpandedOpen] = useState(false);
  const [draftSettings, setDraftSettings] = useState<FocusTimerSettings>(focusSettings);
  const [notifPerm, setNotifPerm] = useState<string>(() =>
    typeof window !== 'undefined' && 'Notification' in window
      ? window.Notification.permission
      : 'unsupported'
  );

  useEffect(() => {
    setDraftSettings(focusSettings);
  }, [focusSettings]);

  const isRunning = timerState.status === 'running';
  const isPaused = timerState.status === 'paused';
  const mode = timerState.mode;

  const ringRadius = 86;
  const ringCircumference = 2 * Math.PI * ringRadius;
  const ringOffset = ringCircumference * (1 - progressFraction);

  const todayRadius = 26;
  const todayCircumference = 2 * Math.PI * todayRadius;
  const todayRatio = Math.min(
    1,
    streakSummary.todaySessions / Math.max(1, focusSettings.dailyTarget)
  );
  const todayOffset = todayCircumference * (1 - todayRatio);
  const todayPercent = Math.round(todayRatio * 100);

  const motivationText = isRunning
    ? FOCUS_MOTIVATION[mode].running
    : isPaused
    ? FOCUS_MOTIVATION[mode].paused
    : FOCUS_MOTIVATION[mode].idle;

  const primaryButtonLabel = isRunning ? 'Pause' : isPaused ? 'Resume' : 'Start';

  const handleSaveSettings = async (e: React.FormEvent) => {
    e.preventDefault();
    await updateFocusPreferences(draftSettings);
    setSettingsOpen(false);
  };

  const handleEnableNotifications = async () => {
    if (typeof window === 'undefined' || !('Notification' in window)) return;
    try {
      const res = await window.Notification.requestPermission();
      setNotifPerm(res);
    } catch {
      // ignore permission prompt restrictions
    }
  };

  const renderModeIcon = (targetMode: FocusMode, size = 13) => {
    if (targetMode === 'short-break') return <Coffee size={size} />;
    if (targetMode === 'long-break') return <Sparkles size={size} />;
    return <Crosshair size={size} />;
  };

  const renderTimerBody = (wide: boolean) => (
    <section
      className={`ft-card${isRunning ? ' ft-card--running' : ''}${wide ? ' ft-card--wide' : ''}`}
      aria-label="Focus Timer"
    >
      {/* Header */}
      <div className="ft-header">
        <div className="ft-brand">
          <span className="ft-brand-icon" aria-hidden="true">
            <Crosshair size={15} />
          </span>
          <h3 className="ft-brand-title">Focus Timer</h3>
        </div>

        <div className="ft-header-right">
          <span
            className={`ft-status-badge${
              isRunning
                ? ' ft-status-badge--running'
                : isPaused
                ? ' ft-status-badge--paused'
                : ''
            }`}
          >
            {isRunning ? 'Focusing' : isPaused ? 'Paused' : 'Standby'}
          </span>

          <button
            type="button"
            className="ft-icon-btn"
            onClick={() => setExpandedOpen((v) => !v)}
            title={wide ? 'Close expanded view' : 'Expand Focus Timer & full year grid'}
            aria-label={wide ? 'Close expanded Focus Timer' : 'Expand Focus Timer'}
          >
            {wide ? <Minimize2 size={14} /> : <Maximize2 size={14} />}
          </button>
        </div>
      </div>

      {/* Timer Modes */}
      <div className="ft-mode-tabs" role="tablist" aria-label="Focus timer mode">
        {(
          [
            { id: 'focus', label: `Focus · ${focusSettings.focusMinutes}m` },
            { id: 'short-break', label: `Short · ${focusSettings.shortBreakMinutes}m` },
            { id: 'long-break', label: `Long · ${focusSettings.longBreakMinutes}m` },
          ] as { id: FocusMode; label: string }[]
        ).map((tab) => {
          const active = mode === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              role="tab"
              aria-selected={active}
              className={`ft-mode-tab${active ? ' ft-mode-tab--active' : ''}`}
              onClick={() => requestModeSwitch(tab.id)}
            >
              {tab.label}
            </button>
          );
        })}
      </div>

      {/* Completion Banner */}
      {lastCompletedBanner && (
        <div className="ft-alert-bar ft-alert-bar--success" role="status">
          <span>
            {FOCUS_MODE_LABEL[lastCompletedBanner.mode]} session completed (
            {lastCompletedBanner.plannedMinutes}m)!
          </span>
          <button
            type="button"
            className="ft-icon-btn"
            style={{ width: '24px', height: '24px', border: 'none', background: 'transparent' }}
            aria-label="Dismiss completion notice"
            onClick={dismissCompletedBanner}
          >
            <X size={13} />
          </button>
        </div>
      )}

      {/* Accidental Action Confirmation */}
      {pendingConfirmation && (
        <div className="ft-alert-bar" role="alert">
          <span>
            {pendingConfirmation.action === 'reset'
              ? 'Reset current session? Unfinished time will not count toward your streak.'
              : `Switch to ${
                  pendingConfirmation.targetMode
                    ? FOCUS_MODE_LABEL[pendingConfirmation.targetMode]
                    : 'another mode'
                } and discard current timer progress?`}
          </span>
          <div className="ft-alert-actions">
            <button type="button" className="ft-btn-xs" onClick={cancelPendingAction}>
              Keep Going
            </button>
            <button
              type="button"
              className="ft-btn-xs ft-btn-xs--primary"
              onClick={confirmPendingAction}
            >
              Confirm
            </button>
          </div>
        </div>
      )}

      {/* Circular Countdown Timer */}
      <div className="ft-dial-stage">
        <div className="ft-ring-wrap">
          <svg
            viewBox="0 0 200 200"
            className={`ft-ring-svg${isRunning ? ' ft-ring-svg--glow' : ''}`}
            aria-hidden="true"
          >
            <defs>
              <linearGradient id={`ft-ring-${gradId}`} x1="0%" y1="0%" x2="100%" y2="100%">
                <stop offset="0%" stopColor="#22d3ee" />
                <stop offset="55%" stopColor="#0ea5e9" />
                <stop offset="100%" stopColor="#3b82f6" />
              </linearGradient>
            </defs>
            <circle
              cx="100"
              cy="100"
              r={ringRadius}
              fill="transparent"
              stroke="rgba(148, 163, 184, 0.14)"
              strokeWidth="10"
            />
            <circle
              cx="100"
              cy="100"
              r={ringRadius}
              fill="transparent"
              stroke={`url(#ft-ring-${gradId})`}
              strokeWidth="10"
              strokeLinecap="round"
              strokeDasharray={ringCircumference}
              strokeDashoffset={ringOffset}
              style={{ transition: 'stroke-dashoffset 0.25s linear' }}
            />
          </svg>

          <div className="ft-ring-center">
            <span className="ft-center-mode-chip">
              {renderModeIcon(mode, 12)}
              <span>{FOCUS_MODE_LABEL[mode]}</span>
            </span>
            <span className="ft-clock-digits" role="timer" aria-live="off">
              {formatCountdownClock(remainingSeconds)}
            </span>
          </div>
        </div>

        <p className="ft-motivation">{motivationText}</p>
      </div>

      {/* Locked Target Task */}
      {lockedTask?.title && (
        <div className="ft-target-pill">
          <Crosshair size={13} color="#22d3ee" style={{ flexShrink: 0 }} />
          <div className="ft-target-copy">
            <div className="ft-target-kicker">Locked Focus Target</div>
            <div className="ft-target-title">
              {lockedTask.rank ? `${lockedTask.rank}-Rank: ` : ''}
              {lockedTask.title}
            </div>
          </div>
        </div>
      )}

      {/* Controls: Reset (Left) | Start/Pause/Resume (Center) | Settings (Right) */}
      <div className="ft-controls-row">
        <button
          type="button"
          className="ft-ctrl-side-btn"
          onClick={requestReset}
          title="Reset timer"
          aria-label="Reset timer"
        >
          <RotateCcw size={17} />
        </button>

        <button
          type="button"
          className={`ft-primary-btn${isPaused ? ' ft-primary-btn--paused' : ''}`}
          onClick={isRunning ? pause : startOrResume}
          aria-label={primaryButtonLabel}
        >
          {isRunning ? <Pause size={17} /> : <Play size={17} />}
          <span>{primaryButtonLabel}</span>
        </button>

        <button
          type="button"
          className={`ft-ctrl-side-btn${settingsOpen ? ' ft-ctrl-side-btn--active' : ''}`}
          onClick={() => setSettingsOpen((v) => !v)}
          title="Timer settings"
          aria-label="Timer settings"
          aria-expanded={settingsOpen}
        >
          <Settings size={17} />
        </button>
      </div>

      {/* Customizable Durations & Target Settings */}
      {settingsOpen && (
        <form className="ft-settings-panel" onSubmit={(e) => void handleSaveSettings(e)}>
          <div className="ft-settings-grid">
            <div className="ft-field">
              <label htmlFor={`ft-focus-${gradId}`}>Focus (min)</label>
              <input
                id={`ft-focus-${gradId}`}
                type="number"
                min={1}
                max={180}
                value={draftSettings.focusMinutes}
                onChange={(e) =>
                  setDraftSettings((prev) => ({
                    ...prev,
                    focusMinutes: Number(e.target.value) || 25,
                  }))
                }
              />
            </div>

            <div className="ft-field">
              <label htmlFor={`ft-short-${gradId}`}>Short Break (min)</label>
              <input
                id={`ft-short-${gradId}`}
                type="number"
                min={1}
                max={60}
                value={draftSettings.shortBreakMinutes}
                onChange={(e) =>
                  setDraftSettings((prev) => ({
                    ...prev,
                    shortBreakMinutes: Number(e.target.value) || 5,
                  }))
                }
              />
            </div>

            <div className="ft-field">
              <label htmlFor={`ft-long-${gradId}`}>Long Break (min)</label>
              <input
                id={`ft-long-${gradId}`}
                type="number"
                min={1}
                max={90}
                value={draftSettings.longBreakMinutes}
                onChange={(e) =>
                  setDraftSettings((prev) => ({
                    ...prev,
                    longBreakMinutes: Number(e.target.value) || 15,
                  }))
                }
              />
            </div>

            <div className="ft-field">
              <label htmlFor={`ft-target-${gradId}`}>Daily Goal (sessions)</label>
              <input
                id={`ft-target-${gradId}`}
                type="number"
                min={1}
                max={20}
                value={draftSettings.dailyTarget}
                onChange={(e) =>
                  setDraftSettings((prev) => ({
                    ...prev,
                    dailyTarget: Number(e.target.value) || 4,
                  }))
                }
              />
            </div>
          </div>

          <div className="ft-settings-toggles">
            <button
              type="button"
              className="ft-btn-xs"
              style={{ display: 'inline-flex', alignItems: 'center', gap: '5px' }}
              onClick={() =>
                setDraftSettings((prev) => ({ ...prev, soundEnabled: !prev.soundEnabled }))
              }
            >
              {draftSettings.soundEnabled ? <Volume2 size={12} /> : <VolumeX size={12} />}
              <span>Sound: {draftSettings.soundEnabled ? 'On' : 'Muted'}</span>
            </button>

            {notifPerm === 'default' && (
              <button
                type="button"
                className="ft-btn-xs"
                style={{ display: 'inline-flex', alignItems: 'center', gap: '5px' }}
                onClick={() => void handleEnableNotifications()}
              >
                <Bell size={12} />
                <span>Enable Alerts</span>
              </button>
            )}

            <div style={{ display: 'flex', gap: '6px', marginLeft: 'auto' }}>
              <button
                type="button"
                className="ft-btn-xs"
                onClick={() => {
                  setDraftSettings(focusSettings);
                  setSettingsOpen(false);
                }}
              >
                Cancel
              </button>
              <button type="submit" className="ft-btn-xs ft-btn-xs--primary">
                Save
              </button>
            </div>
          </div>
        </form>
      )}

      {syncError && (
        <div className="ft-alert-bar ft-alert-bar--error" role="status">
          <span>{syncError}</span>
        </div>
      )}

      {/* GitHub-Style Streak Calendar */}
      <FocusStreakCalendar
        heatmap={yearHeatmap}
        summary={streakSummary}
        loading={sessionsLoading}
        compact={!wide}
      />

      {/* Today's Progress Analytics Card */}
      <div className="ft-today-card" aria-label="Today's Focus Progress">
        <div className="ft-today-ring-wrap">
          <svg viewBox="0 0 64 64" width="64" height="64" style={{ transform: 'rotate(-90deg)' }}>
            <defs>
              <linearGradient
                id={`ft-today-${progressGradId}`}
                x1="0%"
                y1="0%"
                x2="100%"
                y2="100%"
              >
                <stop offset="0%" stopColor="#22d3ee" />
                <stop offset="100%" stopColor="#3b82f6" />
              </linearGradient>
            </defs>
            <circle
              cx="32"
              cy="32"
              r={todayRadius}
              fill="transparent"
              stroke="rgba(148, 163, 184, 0.16)"
              strokeWidth="6"
            />
            <circle
              cx="32"
              cy="32"
              r={todayRadius}
              fill="transparent"
              stroke={`url(#ft-today-${progressGradId})`}
              strokeWidth="6"
              strokeLinecap="round"
              strokeDasharray={todayCircumference}
              strokeDashoffset={todayOffset}
            />
          </svg>
          <div className="ft-today-ring-center">
            <span>{todayPercent}%</span>
          </div>
        </div>

        <div className="ft-today-details">
          <div className="ft-today-top">
            <span className="ft-today-heading">Today&apos;s Progress</span>
            <span className="ft-today-time">
              {formatFocusTotalDuration(streakSummary.todayFocusSeconds)} today
            </span>
          </div>

          <div
            className="ft-today-bars"
            style={{
              gridTemplateColumns: `repeat(${Math.min(12, Math.max(1, focusSettings.dailyTarget))}, 1fr)`,
            }}
            aria-hidden="true"
          >
            {Array.from({ length: Math.min(12, Math.max(1, focusSettings.dailyTarget)) }).map(
              (_, idx) => (
                <div
                  key={idx}
                  className={`ft-today-seg${
                    idx < streakSummary.todaySessions ? ' ft-today-seg--filled' : ''
                  }`}
                />
              )
            )}
          </div>

          <div className="ft-today-sub">
            {streakSummary.todaySessions} of {focusSettings.dailyTarget} focus sessions completed
          </div>
        </div>
      </div>
    </section>
  );

  return (
    <>
      {renderTimerBody(false)}

      {expandedOpen && (
        <div
          className="ft-modal-backdrop"
          role="dialog"
          aria-modal="true"
          aria-label="Expanded Focus Timer"
          onClick={() => setExpandedOpen(false)}
        >
          <div onClick={(e) => e.stopPropagation()} style={{ width: '100%', maxWidth: '960px' }}>
            {renderTimerBody(true)}
          </div>
        </div>
      )}
    </>
  );
}
