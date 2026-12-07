import { useState } from 'react';
import { Clock, Edit3, Trash2, CheckCircle2, Link2 } from 'lucide-react';
import type { ScheduleEntry, Task } from '../../types';

interface ScheduleCardProps {
  schedule: ScheduleEntry;
  linkedTask?: Task;
  onEdit: (schedule: ScheduleEntry) => void;
  onDelete: (id: string) => void;
}

export default function ScheduleCard({
  schedule,
  linkedTask,
  onEdit,
  onDelete,
}: ScheduleCardProps) {
  const [confirmDelete, setConfirmDelete] = useState(false);

  return (
    <div
      className="card"
      style={{
        display: 'flex',
        gap: 'var(--space-3)',
        alignItems: 'flex-start',
      }}
    >
      {/* Time block pill */}
      <div
        className="tabular-nums"
        style={{
          display: 'flex',
          flexDirection: 'column',
          alignItems: 'center',
          justifyContent: 'center',
          padding: 'var(--space-2) var(--space-2_5)',
          borderRadius: 'var(--radius-md)',
          background: 'var(--accent-soft)',
          border: '1px solid var(--accent-border)',
          minWidth: '5.2rem',
          flexShrink: 0,
        }}
      >
        <span
          style={{
            display: 'flex',
            alignItems: 'center',
            gap: '4px',
            fontSize: 'var(--text-xs)',
            fontWeight: 600,
            color: 'var(--accent)',
          }}
        >
          <Clock size={11} /> {schedule.startTime}
        </span>
        <span
          style={{
            fontSize: 'var(--text-2xs)',
            color: 'var(--text-muted)',
            marginTop: '2px',
          }}
        >
          to {schedule.endTime}
        </span>
      </div>

      {/* Main details */}
      <div style={{ flex: 1, minWidth: 0 }}>
        <h3
          className="task-title"
          style={{
            fontWeight: 600,
            fontSize: 'var(--text-md)',
            margin: '0 0 4px 0',
            color: 'var(--text-primary)',
            overflowWrap: 'anywhere',
          }}
        >
          {schedule.title}
        </h3>

        {schedule.description && (
          <p
            style={{
              fontSize: 'var(--text-sm)',
              color: 'var(--text-secondary)',
              margin: '0 0 var(--space-1_5) 0',
              lineHeight: 'var(--leading-snug)',
              overflowWrap: 'anywhere',
            }}
          >
            {schedule.description}
          </p>
        )}

        {/* Linked Task badge */}
        {linkedTask && (
          <div
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: '5px',
              padding: '2px var(--space-2)',
              borderRadius: 'var(--radius-chip)',
              background: 'var(--bg-surface-2)',
              border: '1px solid var(--border)',
              fontSize: 'var(--text-xs)',
              color: 'var(--text-secondary)',
              marginTop: '2px',
            }}
          >
            <Link2 size={11} color="var(--accent)" />
            <span>Task: {linkedTask.title}</span>
            {linkedTask.status === 'completed' && <CheckCircle2 size={11} color="var(--success)" />}
          </div>
        )}
      </div>

      {/* Action buttons */}
      <div style={{ display: 'flex', gap: 'var(--space-1)', alignItems: 'center', flexShrink: 0 }}>
        <button
          type="button"
          className="btn btn-ghost btn-icon"
          onClick={() => onEdit(schedule)}
          title="Edit Schedule"
          aria-label="Edit Schedule"
          style={{ width: '28px', height: '28px', minHeight: '28px' }}
        >
          <Edit3 size={14} />
        </button>

        {confirmDelete ? (
          <div style={{ display: 'flex', gap: '4px', alignItems: 'center' }}>
            <button
              type="button"
              className="btn btn-xs btn-danger"
              onClick={() => onDelete(schedule.id)}
            >
              Delete
            </button>
            <button
              type="button"
              className="btn btn-xs btn-ghost"
              onClick={() => setConfirmDelete(false)}
            >
              Cancel
            </button>
          </div>
        ) : (
          <button
            type="button"
            className="btn btn-ghost btn-icon"
            style={{ width: '28px', height: '28px', minHeight: '28px', color: 'var(--danger)' }}
            onClick={() => setConfirmDelete(true)}
            title="Delete Schedule"
            aria-label="Delete Schedule"
          >
            <Trash2 size={14} />
          </button>
        )}
      </div>
    </div>
  );
}
