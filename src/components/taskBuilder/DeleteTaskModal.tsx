import { useState } from 'react';
import Modal from '../ui/Modal';
import { AlertTriangle } from 'lucide-react';
import type { HierarchicalTask } from '../../types';

interface DeleteTaskModalProps {
  isOpen: boolean;
  onClose: () => void;
  onConfirm: () => Promise<void>;
  task: HierarchicalTask | null;
}

export default function DeleteTaskModal({
  isOpen,
  onClose,
  onConfirm,
  task,
}: DeleteTaskModalProps) {
  const [isDeleting, setIsDeleting] = useState(false);

  if (!task) return null;

  const hasSubtasks = task.subtaskCount > 0;

  const handleDelete = async () => {
    setIsDeleting(true);
    try {
      await onConfirm();
      onClose();
    } catch {
      // Handled in parent
    } finally {
      setIsDeleting(false);
    }
  };

  return (
    <Modal isOpen={isOpen} onClose={onClose} title="Move to Recycle Bin">
      <div style={{ display: 'flex', flexDirection: 'column', gap: 'var(--space-4)' }}>
        <div style={{ display: 'flex', gap: 'var(--space-3)', alignItems: 'flex-start' }}>
          <div
            style={{
              width: '40px',
              height: '40px',
              borderRadius: 'var(--radius-lg)',
              background: 'var(--danger-soft)',
              border: '1px solid var(--danger-border)',
              color: 'var(--danger)',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              flexShrink: 0,
            }}
          >
            <AlertTriangle size={20} />
          </div>

          <div>
            <h4 style={{ margin: '0 0 var(--space-1)', fontSize: 'var(--text-md)', fontWeight: 600, color: 'var(--text-primary)' }}>
              Move &ldquo;{task.title}&rdquo; to Recycle Bin?
            </h4>
            {hasSubtasks ? (
              <p style={{ margin: 0, fontSize: 'var(--text-sm)', color: 'var(--danger)', lineHeight: 'var(--leading-normal)' }}>
                This task contains <strong>{task.subtaskCount}</strong> nested {task.subtaskCount === 1 ? 'subtask' : 'subtasks'}. Moving it to the Recycle Bin will also move all nested subtasks. You can restore them anytime from the Recycle Bin.
              </p>
            ) : (
              <p style={{ margin: 0, fontSize: 'var(--text-sm)', color: 'var(--text-secondary)', lineHeight: 'var(--leading-normal)' }}>
                This task will be moved to the Recycle Bin. You can restore it anytime or delete it permanently later.
              </p>
            )}
          </div>
        </div>

        <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 'var(--space-2)', marginTop: 'var(--space-2)' }}>
          <button
            type="button"
            className="btn btn-ghost"
            onClick={onClose}
            disabled={isDeleting}
          >
            Cancel
          </button>
          <button
            type="button"
            className="btn btn-danger"
            onClick={handleDelete}
            disabled={isDeleting}
          >
            {isDeleting ? 'Moving…' : hasSubtasks ? `Move All (${task.subtaskCount + 1}) to Bin` : 'Move to Recycle Bin'}
          </button>
        </div>
      </div>
    </Modal>
  );
}
