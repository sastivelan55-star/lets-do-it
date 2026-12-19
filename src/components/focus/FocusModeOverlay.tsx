import { useEffect, useState } from 'react';
import { Check, CheckCircle2, Pause, Play, Plus, RotateCcw, Target, X } from 'lucide-react';
import type { Task } from '../../types';
import { getEffectiveSubtasksForDate, toggleSubtask } from '../../utils/subtaskUtils';
import { today } from '../../utils/dates';

export interface FocusModeOverlayProps {
  task: Task | null;
  onClose: () => void;
  onUpdateTask: (updated: Task) => Promise<void> | void;
  onCompleteTask: (task: Task) => Promise<void> | void;
}

function formatTimerSeconds(totalSeconds: number): string {
  const safe = Math.max(0, totalSeconds);
  const mins = Math.floor(safe / 60);
  const secs = safe % 60;
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

export default function FocusModeOverlay({
  task,
  onClose,
  onUpdateTask,
  onCompleteTask,
}: FocusModeOverlayProps) {
  const [presetMinutes, setPresetMinutes] = useState(25);
  const [customMinutes, setCustomMinutes] = useState('45');
  const [secondsLeft, setSecondsLeft] = useState(25 * 60);
  const [running, setRunning] = useState(false);
  const [completing, setCompleting] = useState(false);

  useEffect(() => {
    if (!task) return;
    setRunning(false);
    setPresetMinutes(25);
    setSecondsLeft(25 * 60);
  }, [task?.id]);

  useEffect(() => {
    if (!task) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [task, onClose]);

  useEffect(() => {
    if (!running || !task) return;
    const id = window.setInterval(() => {
      setSecondsLeft((prev) => {
        if (prev <= 1) {
          setRunning(false);
          return 0;
        }
        return prev - 1;
      });
    }, 1000);
    return () => window.clearInterval(id);
  }, [running, task]);

  if (!task) return null;

  const applyPreset = (mins: number) => {
    const safe = Math.max(1, Math.min(240, mins));
    setRunning(false);
    setPresetMinutes(safe);
    setSecondsLeft(safe * 60);
  };

  const todayStr = today();
  const effectiveSubtasks = getEffectiveSubtasksForDate(task, todayStr);

  const handleToggleSubtask = async (subId: string) => {
    const updatedTask = toggleSubtask(task, subId, new Date().toISOString(), todayStr);
    await onUpdateTask(updatedTask);
  };

  const handleCompleteAndExit = async () => {
    if (completing) return;
    setCompleting(true);
    setRunning(false);
    try {
      await onCompleteTask(task);
      onClose();
    } finally {
      setCompleting(false);
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Deep Work Focus Mode"
      style={{
        position: 'fixed',
        inset: 0,
        zIndex: 1400,
        background: 'var(--bg-surface, #090d16)',
        color: 'var(--text-primary, #f8fafc)',
        display: 'flex',
        flexDirection: 'column',
        padding: 'clamp(16px, 4vw, 36px)',
        overflowY: 'auto',
      }}
    >
      {/* Top Bar */}
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', maxWidth: '760px', width: '100%', margin: '0 auto' }}>
        <div style={{ display: 'inline-flex', alignItems: 'center', gap: '8px', fontSize: '0.82rem', fontWeight: 700, color: 'var(--accent)' }}>
          <Target size={16} />
          <span>DEEP WORK FOCUS</span>
        </div>
        <button
          type="button"
          onClick={onClose}
          aria-label="Close Focus Mode"
          className="btn btn-secondary btn-xs"
        >
          <X size={14} />
          <span>Exit</span>
        </button>
      </div>

      {/* Main Centered Container */}
      <div
        style={{
          maxWidth: '640px',
          width: '100%',
          margin: 'auto',
          display: 'flex',
          flexDirection: 'column',
          gap: '1.25rem',
          padding: '1.75rem',
          borderRadius: '20px',
          background: 'var(--bg-card)',
          border: '1px solid var(--border)',
          boxShadow: '0 24px 60px rgba(0,0,0,0.28)',
        }}
      >
        <div style={{ textAlign: 'center' }}>
          <div style={{ display: 'inline-flex', gap: '8px', alignItems: 'center', marginBottom: '0.5rem', fontSize: '0.72rem', fontWeight: 700, textTransform: 'uppercase', color: 'var(--text-muted)' }}>
            <span>{task.lifeArea}</span>
            <span>·</span>
            <span>{task.priority} priority</span>
            {task.isRoutine && <span>· Daily Routine</span>}
          </div>
          <h2 style={{ margin: 0, fontSize: 'clamp(1.25rem, 3vw, 1.75rem)', fontWeight: 800, color: 'var(--text-primary)' }}>
            {task.title}
          </h2>
        </div>

        {/* Countdown Display */}
        <div style={{ textAlign: 'center', padding: '1rem 0' }}>
          <div
            className="tabular-nums"
            style={{
              fontSize: 'clamp(3rem, 8vw, 4.75rem)',
              fontWeight: 800,
              letterSpacing: '-0.02em',
              color: secondsLeft === 0 ? '#10b981' : 'var(--text-primary)',
              lineHeight: 1,
            }}
          >
            {formatTimerSeconds(secondsLeft)}
          </div>

          <div style={{ display: 'flex', justifyContent: 'center', gap: '8px', flexWrap: 'wrap', marginTop: '1rem' }}>
            <button
              type="button"
              onClick={() => setRunning((r) => !r)}
              className="btn btn-primary btn-sm"
            >
              {running ? <Pause size={14} /> : <Play size={14} />}
              <span>{running ? 'Pause' : 'Start'}</span>
            </button>
            <button
              type="button"
              onClick={() => applyPreset(presetMinutes)}
              className="btn btn-secondary btn-sm"
            >
              <RotateCcw size={14} />
              <span>Reset</span>
            </button>
            <button
              type="button"
              onClick={() => setSecondsLeft((s) => s + 5 * 60)}
              className="btn btn-secondary btn-sm"
            >
              <Plus size={14} />
              <span>5m</span>
            </button>
          </div>

          {/* Presets & Custom Input */}
          <div style={{ display: 'flex', justifyContent: 'center', alignItems: 'center', gap: '6px', flexWrap: 'wrap', marginTop: '0.85rem' }}>
            <button
              type="button"
              onClick={() => applyPreset(25)}
              className={`btn btn-xs ${presetMinutes === 25 ? 'btn-primary' : 'btn-secondary'}`}
            >
              25m Pomodoro
            </button>
            <button
              type="button"
              onClick={() => applyPreset(50)}
              className={`btn btn-xs ${presetMinutes === 50 ? 'btn-primary' : 'btn-secondary'}`}
            >
              50m Deep Work
            </button>
            <div style={{ display: 'inline-flex', alignItems: 'center', gap: '4px' }}>
              <input
                type="number"
                min={1}
                max={240}
                value={customMinutes}
                onChange={(e) => setCustomMinutes(e.target.value)}
                className="input"
                aria-label="Custom minutes"
                style={{ width: '64px', padding: '4px 8px', fontSize: '0.75rem' }}
              />
              <button
                type="button"
                onClick={() => {
                  const n = parseInt(customMinutes, 10);
                  if (!Number.isNaN(n)) applyPreset(n);
                }}
                className="btn btn-secondary btn-xs"
              >
                Set
              </button>
            </div>
          </div>
        </div>

        {/* Toggleable Subtasks Checklist */}
        {effectiveSubtasks.length > 0 && (
          <div style={{ borderTop: '1px solid var(--border)', paddingTop: '1rem' }}>
            <div style={{ fontSize: '0.78rem', fontWeight: 700, color: 'var(--text-muted)', marginBottom: '0.5rem' }}>
              Subtasks ({effectiveSubtasks.filter((s) => s.completed).length}/{effectiveSubtasks.length})
            </div>
            <div style={{ display: 'flex', flexDirection: 'column', gap: '6px', maxHeight: '180px', overflowY: 'auto' }}>
              {effectiveSubtasks.map((sub) => (
                <button
                  key={sub.id}
                  type="button"
                  onClick={() => void handleToggleSubtask(sub.id)}
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    gap: '10px',
                    padding: '8px 10px',
                    borderRadius: '10px',
                    background: 'var(--bg-surface)',
                    border: '1px solid var(--border)',
                    color: sub.completed ? 'var(--text-muted)' : 'var(--text-primary)',
                    textDecoration: sub.completed ? 'line-through' : 'none',
                    fontSize: '0.82rem',
                    textAlign: 'left',
                    cursor: 'pointer',
                  }}
                >
                  <Check size={14} style={{ color: sub.completed ? '#10b981' : 'var(--text-muted)', flexShrink: 0 }} />
                  <span>{sub.title}</span>
                </button>
              ))}
            </div>
          </div>
        )}

        {/* Complete & Exit Action */}
        <button
          type="button"
          disabled={completing}
          onClick={handleCompleteAndExit}
          className="btn btn-primary btn-sm"
          style={{
            width: '100%',
            justifyContent: 'center',
            background: '#10b981',
            borderColor: '#10b981',
            color: '#022c22',
            fontWeight: 800,
            padding: '10px 16px',
          }}
        >
          <CheckCircle2 size={16} />
          <span>{completing ? 'Completing…' : 'Complete & Exit'}</span>
        </button>
      </div>
    </div>
  );
}
