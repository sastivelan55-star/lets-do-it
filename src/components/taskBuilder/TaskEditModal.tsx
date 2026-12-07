import { useState } from 'react';
import type { Task, LifeArea, TaskPriority } from '../../types';
import Modal from '../ui/Modal';
import { today } from '../../utils/dates';
import { AlertCircle } from 'lucide-react';
import { useApp } from '../../context/AppContext';

interface TaskEditModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSave: (data: Omit<Task, 'id' | 'createdAt' | 'updatedAt'>) => Promise<void>;
  initialTask?: Task | null;
  parentTask?: Task | null;
}

const PRIORITIES: { value: TaskPriority; label: string; color: string }[] = [
  { value: 'low', label: 'Low', color: '#64748b' },
  { value: 'medium', label: 'Medium', color: '#f59e0b' },
  { value: 'high', label: 'High', color: '#f97316' },
  { value: 'critical', label: 'Critical', color: '#ef4444' },
];

interface FormProps {
  onClose: () => void;
  onSave: (data: Omit<Task, 'id' | 'createdAt' | 'updatedAt'>) => Promise<void>;
  initialTask?: Task | null;
  parentTask?: Task | null;
}

function TaskEditForm({ onClose, onSave, initialTask, parentTask }: FormProps) {
  const { customLifeAreas } = useApp();
  const availableAreas = customLifeAreas.filter((a) => a.isEnabled !== false);
  const defaultArea = availableAreas[0]?.id || 'technical';

  const [title, setTitle] = useState(() => initialTask?.title || '');
  const [notes, setNotes] = useState(() => initialTask?.notes || '');
  const [lifeArea, setLifeArea] = useState<LifeArea>(() => initialTask?.lifeArea || parentTask?.lifeArea || defaultArea);
  const [priority, setPriority] = useState<TaskPriority>(() => initialTask?.priority || parentTask?.priority || 'medium');
  const [dueDate, setDueDate] = useState(() => initialTask?.dueDate || parentTask?.dueDate || today());
  const [estimatedMinutes, setEstimatedMinutes] = useState<string>(() =>
    initialTask?.estimatedMinutes ? String(initialTask.estimatedMinutes) : ''
  );
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [validationError, setValidationError] = useState<string | null>(null);

  const isEditing = Boolean(initialTask);
  const isSubtask = Boolean(parentTask || initialTask?.parentId);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanTitle = title.trim();
    if (!cleanTitle) {
      setValidationError('Please enter a task title.');
      return;
    }

    setIsSubmitting(true);
    setValidationError(null);

    try {
      const minutesNum = estimatedMinutes ? parseInt(estimatedMinutes, 10) : undefined;
      await onSave({
        title: cleanTitle,
        notes: notes.trim() || undefined,
        description: initialTask?.description,
        lifeArea,
        priority,
        dueDate: dueDate || today(),
        status: initialTask?.status || 'not-started',
        estimatedMinutes: !isNaN(minutesNum as number) && (minutesNum as number) >= 0 ? minutesNum : undefined,
        parentId: initialTask ? initialTask.parentId : (parentTask ? parentTask.id : null),
        orderIndex: initialTask ? initialTask.orderIndex : 0,
      });
      onClose();
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Failed to save task';
      setValidationError(msg);
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <form onSubmit={handleSubmit} style={{ display: 'flex', flexDirection: 'column', gap: 'var(--space-4)' }}>
      {parentTask && !isEditing && (
        <div className="alert alert-info">
          <span>
            Adding nested subtask under: <strong style={{ color: 'var(--text-primary)' }}>{parentTask.title}</strong>
          </span>
        </div>
      )}

      {validationError && (
        <div role="alert" className="alert alert-error">
          <AlertCircle size={15} style={{ flexShrink: 0, marginTop: 1 }} />
          <span>{validationError}</span>
        </div>
      )}

      {/* Title */}
      <div>
        <label htmlFor="task-edit-title">
          Task Title <span style={{ color: 'var(--danger)' }}>*</span>
        </label>
        <input
          id="task-edit-title"
          type="text"
          className="input"
          placeholder={isSubtask ? 'e.g. Practise loops or finish exercises' : 'e.g. Learn Python or Build full-stack app'}
          value={title}
          onChange={(e) => setTitle(e.target.value)}
          aria-invalid={Boolean(validationError) && !title.trim()}
          autoFocus
          required
        />
      </div>

      {/* Independent Notes at this level */}
      <div>
        <label htmlFor="task-edit-notes">
          Notes & Details <span style={{ fontSize: 'var(--text-xs)', fontWeight: 400, color: 'var(--text-muted)' }}>(Independent at this level)</span>
        </label>
        <textarea
          id="task-edit-notes"
          className="input"
          rows={3}
          placeholder="e.g. Practise strings, numbers, booleans, or specific action items…"
          value={notes}
          onChange={(e) => setNotes(e.target.value)}
          style={{ resize: 'vertical' }}
        />
      </div>

      {/* Area and Priority */}
      <div className="form-grid-2">
        <div>
          <label htmlFor="task-edit-area">Life Area</label>
          <select
            id="task-edit-area"
            className="input select"
            value={lifeArea}
            onChange={(e) => setLifeArea(e.target.value as LifeArea)}
          >
            {availableAreas.map((a) => (
              <option key={a.id} value={a.id}>
                {a.icon} {a.name}
              </option>
            ))}
          </select>
        </div>

        <div>
          <label htmlFor="task-edit-priority">Priority</label>
          <select
            id="task-edit-priority"
            className="input select"
            value={priority}
            onChange={(e) => setPriority(e.target.value as TaskPriority)}
          >
            {PRIORITIES.map((p) => (
              <option key={p.value} value={p.value}>
                {p.label}
              </option>
            ))}
          </select>
        </div>
      </div>

      {/* Due Date and Estimated Minutes */}
      <div className="form-grid-2">
        <div>
          <label htmlFor="task-edit-due">Due Date</label>
          <input
            id="task-edit-due"
            type="date"
            className="input"
            value={dueDate}
            onChange={(e) => setDueDate(e.target.value)}
          />
        </div>

        <div>
          <label htmlFor="task-edit-minutes">Est. Minutes</label>
          <input
            id="task-edit-minutes"
            type="number"
            className="input"
            placeholder="e.g. 45"
            min="0"
            value={estimatedMinutes}
            onChange={(e) => setEstimatedMinutes(e.target.value)}
          />
        </div>
      </div>

      {/* Actions */}
      <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 'var(--space-2)', marginTop: 'var(--space-2)' }}>
        <button type="button" className="btn btn-ghost" onClick={onClose} disabled={isSubmitting}>
          Cancel
        </button>
        <button type="submit" className="btn btn-primary" disabled={isSubmitting}>
          {isSubmitting ? 'Saving…' : isEditing ? 'Save Changes' : isSubtask ? 'Add Subtask' : 'Create Task'}
        </button>
      </div>
    </form>
  );
}

export default function TaskEditModal({
  isOpen,
  onClose,
  onSave,
  initialTask,
  parentTask,
}: TaskEditModalProps) {
  const isEditing = Boolean(initialTask);
  const isSubtask = Boolean(parentTask || initialTask?.parentId);

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      title={isEditing ? 'Edit Task' : isSubtask ? 'Add Subtask' : 'Add Main Task'}
    >
      {isOpen && (
        <TaskEditForm
          key={initialTask?.id || parentTask?.id || 'new-task'}
          onClose={onClose}
          onSave={onSave}
          initialTask={initialTask}
          parentTask={parentTask}
        />
      )}
    </Modal>
  );
}
