import { useState } from 'react';
import { Clock, Calendar, X } from 'lucide-react';
import { rescheduleOrSnoozeTask } from '../../services/pushClient';

export interface RescheduleSheetModalProps {
  taskId: string | null;
  taskTitle?: string;
  onClose: () => void;
  onDone?: (msg: string) => void;
}

export default function RescheduleSheetModal({
  taskId,
  taskTitle,
  onClose,
  onDone,
}: RescheduleSheetModalProps) {
  const [customDateTime, setCustomDateTime] = useState('');
  const [saving, setSaving] = useState(false);

  if (!taskId) return null;

  const scheduleAt = async (date: Date, snooze: boolean, label: string) => {
    setSaving(true);
    try {
      const ok = await rescheduleOrSnoozeTask({
        taskId,
        remindAt: date.toISOString(),
        snooze,
      });
      if (ok) {
        onDone?.(`Scheduled for ${label}`);
        onClose();
      } else {
        onDone?.('Failed to update reminder. Please check your connection.');
      }
    } finally {
      setSaving(false);
    }
  };

  const snoozeMinutes = (mins: number, label: string) => {
    const dt = new Date(Date.now() + mins * 60_000);
    void scheduleAt(dt, true, label);
  };

  const rescheduleDays = (days: number, label: string) => {
    const dt = new Date();
    dt.setDate(dt.getDate() + days);
    dt.setHours(9, 0, 0, 0);
    void scheduleAt(dt, false, label);
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Reschedule or Snooze Task"
      style={{
        position: 'fixed',
        inset: 0,
        zIndex: 1300,
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        background: 'rgba(2, 6, 23, 0.72)',
        backdropFilter: 'blur(6px)',
        padding: '16px',
      }}
    >
      <div
        style={{
          width: 'min(380px, 100%)',
          borderRadius: '16px',
          background: 'var(--bg-surface, #0f172a)',
          border: '1px solid rgba(168, 85, 247, 0.3)',
          padding: '18px',
          display: 'flex',
          flexDirection: 'column',
          gap: '12px',
        }}
      >
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
          <div style={{ fontSize: '0.95rem', fontWeight: 700 }}>
            {taskTitle ? `Reschedule: ${taskTitle}` : 'Reschedule or Snooze'}
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close"
            style={{ background: 'none', border: 'none', color: 'var(--text-muted)', cursor: 'pointer' }}
          >
            <X size={16} />
          </button>
        </div>

        <div style={{ fontSize: '0.74rem', fontWeight: 600, color: 'var(--text-muted)' }}>
          Quick Snooze
        </div>
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: '6px' }}>
          {[
            { mins: 5, label: '5 min' },
            { mins: 10, label: '10 min' },
            { mins: 30, label: '30 min' },
            { mins: 60, label: '1 hour' },
          ].map((opt) => (
            <button
              key={opt.mins}
              type="button"
              disabled={saving}
              onClick={() => snoozeMinutes(opt.mins, opt.label)}
              className="btn btn-secondary btn-xs"
            >
              <Clock size={12} />
              <span>{opt.label}</span>
            </button>
          ))}
        </div>

        <div style={{ fontSize: '0.74rem', fontWeight: 600, color: 'var(--text-muted)', marginTop: '4px' }}>
          Reschedule
        </div>
        <div style={{ display: 'flex', gap: '6px', flexWrap: 'wrap' }}>
          <button
            type="button"
            disabled={saving}
            onClick={() => rescheduleDays(1, 'Tomorrow 9:00 AM')}
            className="btn btn-secondary btn-xs"
          >
            <Calendar size={12} />
            <span>Tomorrow</span>
          </button>
          <button
            type="button"
            disabled={saving}
            onClick={() => rescheduleDays(7, 'Next week')}
            className="btn btn-secondary btn-xs"
          >
            <Calendar size={12} />
            <span>Next week</span>
          </button>
        </div>

        <div style={{ display: 'flex', gap: '8px', alignItems: 'center', marginTop: '4px' }}>
          <input
            type="datetime-local"
            value={customDateTime}
            onChange={(e) => setCustomDateTime(e.target.value)}
            className="input"
            style={{ flex: 1, fontSize: '0.78rem' }}
          />
          <button
            type="button"
            disabled={saving || !customDateTime}
            onClick={() => {
              const dt = new Date(customDateTime);
              if (!Number.isNaN(dt.getTime())) void scheduleAt(dt, false, dt.toLocaleString());
            }}
            className="btn btn-primary btn-xs"
          >
            Save
          </button>
        </div>
      </div>
    </div>
  );
}
