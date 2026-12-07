import { useState } from 'react';
import { Check, X, Edit3, Calendar, Clock, Flag, Repeat, FileText } from 'lucide-react';
import type { ExtractedTaskData } from '../../services/novaOrchestrator';

interface TaskPreviewCardProps {
  task: ExtractedTaskData;
  onConfirm: (task: ExtractedTaskData) => void;
  onCancel: () => void;
}

const LIFE_AREA_COLORS: Record<string, string> = {
  technical: '#3b82f6',
  communication: '#10b981',
  career: '#f59e0b',
  creativity: '#8b5cf6',
  health: '#ef4444',
};

const PRIORITY_COLORS: Record<string, string> = {
  low: '#64748b',
  medium: '#3b82f6',
  high: '#f59e0b',
  critical: '#ef4444',
};

export default function TaskPreviewCard({ task, onConfirm, onCancel }: TaskPreviewCardProps) {
  const [editMode, setEditMode] = useState(false);
  const [editedTask, setEditedTask] = useState<ExtractedTaskData>({ ...task });

  const areaColor = (editedTask.lifeArea && LIFE_AREA_COLORS[editedTask.lifeArea]) || '#6366f1';
  const priorityColor = PRIORITY_COLORS[editedTask.priority] || '#3b82f6';

  const handleConfirm = () => onConfirm(editedTask);

  return (
    <div
      className="card"
      style={{
        borderLeft: `3px solid ${areaColor}`,
        padding: 'var(--space-4)',
        marginTop: 'var(--space-2)',
        width: '100%',
      }}
    >
      {/* Header */}
      <div style={{ display: 'flex', alignItems: 'center', gap: 'var(--space-2)', marginBottom: 'var(--space-3)' }}>
        <div
          style={{
            width: '7px',
            height: '7px',
            borderRadius: '50%',
            background: areaColor,
            flexShrink: 0,
          }}
        />
        <span style={{ fontSize: '0.68rem', fontWeight: 700, color: areaColor, textTransform: 'uppercase', letterSpacing: '0.08em' }}>
          New Task Preview
        </span>
        <div style={{ flex: 1 }} />
        <button
          type="button"
          className="btn btn-ghost btn-xs"
          onClick={() => setEditMode(!editMode)}
          title="Edit task before saving"
        >
          <Edit3 size={11} />
          {editMode ? 'Done' : 'Edit'}
        </button>
      </div>

      {/* Task Title */}
      {editMode ? (
        <input
          className="input"
          value={editedTask.title}
          onChange={(e) => setEditedTask((p: ExtractedTaskData) => ({ ...p, title: e.target.value }))}
          style={{
            fontSize: '0.9rem',
            fontWeight: 600,
            padding: '0.45rem 0.65rem',
            marginBottom: 'var(--space-2-5)',
          }}
        />
      ) : (
        <h4 style={{ margin: '0 0 var(--space-2-5)', fontSize: '0.92rem', fontWeight: 700, color: 'var(--text-primary)', lineHeight: 1.3 }}>
          {editedTask.title}
        </h4>
      )}

      {/* Meta Row */}
      <div
        style={{
          display: 'flex',
          flexWrap: 'wrap',
          gap: '0.4rem',
          marginBottom: '0.7rem',
        }}
      >
        {/* Life Area Badge */}
        {editedTask.lifeArea && (
          <span
            style={{
              background: `${areaColor}22`,
              color: areaColor,
              border: `1px solid ${areaColor}44`,
              borderRadius: '6px',
              padding: '2px 8px',
              fontSize: '0.68rem',
              fontWeight: 700,
            }}
          >
            {editedTask.lifeArea}
          </span>
        )}

        {/* Priority Badge */}
        <span
          style={{
            background: `${priorityColor}22`,
            color: priorityColor,
            border: `1px solid ${priorityColor}44`,
            borderRadius: '6px',
            padding: '2px 8px',
            fontSize: '0.68rem',
            fontWeight: 700,
            display: 'flex',
            alignItems: 'center',
            gap: '3px',
          }}
        >
          <Flag size={9} />
          {editedTask.priority}
        </span>

        {/* Recurring */}
        {editedTask.recurring && editedTask.recurring !== 'none' && (
          <span
            className="badge badge-info"
            style={{
              background: 'var(--accent-soft)',
              color: 'var(--accent)',
              border: '1px solid var(--accent-border)',
              fontSize: '0.68rem',
              gap: '3px',
            }}
          >
            <Repeat size={9} />
            {editedTask.recurring}
          </span>
        )}
      </div>

      {/* Date/Time Row */}
      <div style={{ display: 'flex', gap: 'var(--space-3)', marginBottom: 'var(--space-2-5)', flexWrap: 'wrap' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: '0.3rem', fontSize: '0.78rem', color: 'var(--text-muted)' }}>
          <Calendar size={12} style={{ color: 'var(--accent)' }} />
          {editMode ? (
            <input
              type="date"
              className="input tabular-nums"
              value={editedTask.dueDate || ''}
              onChange={(e) => setEditedTask((p: ExtractedTaskData) => ({ ...p, dueDate: e.target.value }))}
              style={{
                width: 'auto',
                fontSize: '0.75rem',
                padding: '3px 8px',
              }}
            />
          ) : (
            <span className="tabular-nums" style={{ color: 'var(--text-secondary)', fontWeight: 600 }}>
              {editedTask.dueDate || 'No due date'}
            </span>
          )}
        </div>

        {editedTask.plannedStartTime && (
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.3rem', fontSize: '0.78rem', color: 'var(--text-muted)' }}>
            <Clock size={12} style={{ color: 'var(--accent)' }} />
            {editMode ? (
              <input
                type="time"
                className="input tabular-nums"
                value={editedTask.plannedStartTime}
                onChange={(e) => setEditedTask((p: ExtractedTaskData) => ({ ...p, plannedStartTime: e.target.value }))}
                style={{
                  width: 'auto',
                  fontSize: '0.75rem',
                  padding: '3px 8px',
                }}
              />
            ) : (
              <span className="tabular-nums" style={{ color: 'var(--text-secondary)', fontWeight: 600 }}>
                {editedTask.plannedStartTime}
              </span>
            )}
          </div>
        )}
      </div>

      {/* Description / Notes */}
      {(editedTask.description || editedTask.notes) && !editMode && (
        <p style={{ margin: '0 0 var(--space-2-5)', fontSize: '0.78rem', color: 'var(--text-muted)', lineHeight: 1.5 }}>
          {editedTask.description}
          {editedTask.notes && (
            <span style={{ color: 'var(--accent)', display: 'inline-flex', alignItems: 'center', gap: '4px', marginLeft: editedTask.description ? '6px' : 0 }}>
              <FileText size={11} />
              <span>{editedTask.notes}</span>
            </span>
          )}
        </p>
      )}

      {editMode && (
        <div style={{ display: 'flex', gap: 'var(--space-2)', marginBottom: 'var(--space-3)', flexWrap: 'wrap' }}>
          <select
            className="input select"
            value={editedTask.lifeArea || 'technical'}
            onChange={(e) => setEditedTask((p: ExtractedTaskData) => ({ ...p, lifeArea: e.target.value as any }))}
            style={{ width: 'auto', fontSize: '0.75rem', padding: '4px 28px 4px 8px' }}
          >
            <option value="technical">Technical</option>
            <option value="communication">Communication</option>
            <option value="career">Career</option>
            <option value="creativity">Creativity</option>
            <option value="health">Health</option>
          </select>
          <select
            className="input select"
            value={editedTask.priority}
            onChange={(e) => setEditedTask((p: ExtractedTaskData) => ({ ...p, priority: e.target.value as any }))}
            style={{ width: 'auto', fontSize: '0.75rem', padding: '4px 28px 4px 8px' }}
          >
            <option value="low">Low</option>
            <option value="medium">Medium</option>
            <option value="high">High</option>
            <option value="critical">Critical</option>
          </select>
        </div>
      )}

      {/* Action Buttons */}
      <div style={{ display: 'flex', gap: 'var(--space-2)' }}>
        <button
          type="button"
          className="btn btn-primary btn-sm"
          onClick={handleConfirm}
          style={{ flex: 1 }}
        >
          <Check size={14} />
          Save Task
        </button>
        <button
          type="button"
          className="btn btn-secondary btn-sm"
          onClick={onCancel}
          style={{ color: 'var(--danger)' }}
        >
          <X size={14} />
          Cancel
        </button>
      </div>
    </div>
  );
}
