// Life OS — Individual Daily Recurrence Toggle Button
// Allows any task to be marked as Daily with a single click.
// Preserves task ID, title, description, priority, and existing deadline.

import React, { useState } from 'react';
import { Repeat } from 'lucide-react';
import type { Task } from '../../types';
import { today } from '../../utils/dates';

export interface DailyRecurrenceToggleProps {
  task: Task;
  onUpdate?: (updatedTask: Task) => Promise<void> | void;
  onToggle?: (updatedTask: Task) => Promise<void> | void;
  compact?: boolean;
  size?: 'sm' | 'md' | string;
}

export default function DailyRecurrenceToggle({
  task,
  onUpdate,
  onToggle,
  compact = false,
  size,
}: DailyRecurrenceToggleProps) {
  const [isUpdating, setIsUpdating] = useState(false);
  const isDaily = task.recurring === 'daily';
  const isCompact = compact || size === 'sm';

  const handleToggleDaily = async (e: React.MouseEvent) => {
    e.stopPropagation();
    setIsUpdating(true);
    try {
      const nextRecurring = isDaily ? 'none' : 'daily';
      const updated: Task = {
        ...task,
        recurring: nextRecurring,
        isRoutine: nextRecurring === 'daily' ? true : undefined,
        // When enabling daily recurrence, track today as initial start/reset date for in-place rollover
        recurrenceStartDate: nextRecurring === 'daily' ? (task.recurrenceStartDate || today()) : undefined,
        lastResetDate: nextRecurring === 'daily' ? (task.lastResetDate || today()) : task.lastResetDate,
        updatedAt: new Date().toISOString(),
      };
      const callback = onToggle || onUpdate;
      if (callback) {
        await callback(updated);
      }
    } finally {
      setIsUpdating(false);
    }
  };

  return (
    <button
      type="button"
      onClick={handleToggleDaily}
      disabled={isUpdating}
      title={
        isDaily
          ? 'Daily Recurrence Active (Click to disable daily recurrence)'
          : 'Click to enable Daily Recurrence (repeats every day on Home)'
      }
      style={{
        display: 'inline-flex',
        alignItems: 'center',
        gap: '4px',
        padding: isCompact ? '2px 7px' : '3px 9px',
        borderRadius: 'var(--radius-sm)',
        fontSize: isCompact ? 'var(--text-2xs)' : 'var(--text-xs)',
        fontWeight: 600,
        cursor: isUpdating ? 'wait' : 'pointer',
        transition: 'background-color var(--duration-fast) var(--ease-standard), border-color var(--duration-fast) var(--ease-standard), color var(--duration-fast) var(--ease-standard)',
        background: isDaily ? 'var(--accent-soft)' : 'var(--bg-surface-2)',
        color: isDaily ? 'var(--accent)' : 'var(--text-muted)',
        border: isDaily ? '1px solid var(--accent-border)' : '1px solid var(--border)',
        whiteSpace: 'nowrap',
      }}
    >
      <Repeat
        size={compact ? 11 : 12}
        color={isDaily ? 'var(--accent)' : 'var(--text-muted)'}
        style={{
          transition: 'transform var(--duration-base) var(--ease-standard)',
          transform: isDaily ? 'rotate(180deg)' : 'none',
        }}
      />
      <span>{isDaily ? 'Daily Active' : 'Daily'}</span>
    </button>
  );
}
