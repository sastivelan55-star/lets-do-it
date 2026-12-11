import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Trash2, RotateCcw, X, AlertTriangle } from 'lucide-react';
import type { Task } from '../../types';

export function sortDeletedTasksNewestFirst(tasks: readonly Task[]): Task[] {
  return [...tasks].sort((a, b) => {
    const ta = Date.parse(a.deletedAt || a.updatedAt || '') || 0;
    const tb = Date.parse(b.deletedAt || b.updatedAt || '') || 0;
    return tb - ta;
  });
}

function formatDeletedTimestamp(iso?: string): string {
  if (!iso) return 'Recently';
  const ts = Date.parse(iso);
  if (Number.isNaN(ts)) return 'Recently';
  try {
    return new Date(ts).toLocaleString(undefined, {
      month: 'short',
      day: 'numeric',
      hour: 'numeric',
      minute: '2-digit',
    });
  } catch {
    return 'Recently';
  }
}

const PRIORITY_COLORS: Record<string, { bg: string; fg: string }> = {
  critical: { bg: 'rgba(239, 68, 68, 0.16)', fg: '#f87171' },
  high: { bg: 'rgba(249, 115, 22, 0.16)', fg: '#fb923c' },
  medium: { bg: 'rgba(168, 85, 247, 0.16)', fg: '#c084fc' },
  low: { bg: 'rgba(148, 163, 184, 0.16)', fg: '#94a3b8' },
};

export interface RecycleBinPopoverProps {
  isOpen: boolean;
  anchorRef: React.RefObject<HTMLButtonElement | null>;
  deletedTasks: Task[];
  onClose: () => void;
  onRestore: (taskId: string) => Promise<void>;
  onPermanentDelete: (taskId: string) => Promise<void>;
  onEmptyBin?: () => Promise<void>;
  onToast: (msg: string) => void;
}

export default function RecycleBinPopover({
  isOpen,
  anchorRef,
  deletedTasks,
  onClose,
  onRestore,
  onPermanentDelete,
  onEmptyBin,
  onToast,
}: RecycleBinPopoverProps) {
  const popoverRef = useRef<HTMLDivElement | null>(null);
  const [processingId, setProcessingId] = useState<string | null>(null);
  const [confirmDeleteTask, setConfirmDeleteTask] = useState<Task | null>(null);
  const [confirmEmptyAll, setConfirmEmptyAll] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [position, setPosition] = useState<{ top: number; left: number; width: number }>({
    top: 80,
    left: 16,
    width: 360,
  });

  const sortedTasks = useMemo(() => sortDeletedTasksNewestFirst(deletedTasks), [deletedTasks]);

  useEffect(() => {
    if (!isOpen) {
      setConfirmDeleteTask(null);
      setConfirmEmptyAll(false);
      setErrorMsg(null);
      return;
    }

    const updatePosition = () => {
      const vw = window.innerWidth;
      const vh = window.innerHeight;
      const width = Math.min(368, vw - 24);
      const maxH = 420;
      const anchorEl = anchorRef.current;
      if (!anchorEl) {
        setPosition({ top: 72, left: Math.max(12, vw - width - 12), width });
        return;
      }
      const rect = anchorEl.getBoundingClientRect();
      let left = rect.right - width;
      if (left < 12) left = 12;
      if (left + width > vw - 12) left = Math.max(12, vw - width - 12);

      let top = rect.bottom + 8;
      if (top + maxH > vh - 12) {
        const aboveTop = rect.top - maxH - 8;
        top = aboveTop >= 12 ? aboveTop : Math.max(12, vh - maxH - 12);
      }
      setPosition({ top, left, width });
    };

    updatePosition();
    window.addEventListener('resize', updatePosition);
    window.addEventListener('scroll', updatePosition, true);
    return () => {
      window.removeEventListener('resize', updatePosition);
      window.removeEventListener('scroll', updatePosition, true);
    };
  }, [isOpen, anchorRef]);

  useEffect(() => {
    if (!isOpen) return;
    const handlePointerDown = (e: MouseEvent) => {
      const target = e.target as Node;
      if (
        popoverRef.current &&
        !popoverRef.current.contains(target) &&
        anchorRef.current &&
        !anchorRef.current.contains(target)
      ) {
        onClose();
      }
    };
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        if (confirmDeleteTask) {
          setConfirmDeleteTask(null);
        } else if (confirmEmptyAll) {
          setConfirmEmptyAll(false);
        } else {
          onClose();
        }
      }
    };
    document.addEventListener('mousedown', handlePointerDown);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handlePointerDown);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [isOpen, anchorRef, onClose, confirmDeleteTask, confirmEmptyAll]);

  if (!isOpen) return null;

  const handleRestoreClick = async (task: Task) => {
    if (processingId) return;
    setProcessingId(task.id);
    setErrorMsg(null);
    try {
      await onRestore(task.id);
      onToast('Task restored successfully.');
    } catch {
      setErrorMsg(`Could not restore "${task.title}". Please try again.`);
    } finally {
      setProcessingId(null);
    }
  };

  const handleConfirmDelete = async () => {
    if (!confirmDeleteTask || processingId) return;
    const target = confirmDeleteTask;
    setProcessingId(target.id);
    setErrorMsg(null);
    try {
      await onPermanentDelete(target.id);
      setConfirmDeleteTask(null);
      onToast('Task permanently deleted.');
    } catch {
      setErrorMsg(`Could not delete "${target.title}". Please try again.`);
    } finally {
      setProcessingId(null);
    }
  };

  const handleConfirmEmpty = async () => {
    if (!onEmptyBin || processingId) return;
    setProcessingId('__empty_all__');
    setErrorMsg(null);
    try {
      await onEmptyBin();
      setConfirmEmptyAll(false);
      onToast('Recycle bin emptied.');
    } catch {
      setErrorMsg('Failed to empty recycle bin. Please try again.');
    } finally {
      setProcessingId(null);
    }
  };

  return (
    <div
      ref={popoverRef}
      role="dialog"
      aria-label="Recycle Bin"
      style={{
        position: 'fixed',
        top: `${position.top}px`,
        left: `${position.left}px`,
        width: `${position.width}px`,
        maxHeight: '420px',
        zIndex: 1100,
        display: 'flex',
        flexDirection: 'column',
        borderRadius: '16px',
        background: 'var(--bg-surface, #0f172a)',
        border: '1px solid rgba(168, 85, 247, 0.25)',
        boxShadow: '0 20px 45px rgba(2, 6, 23, 0.65)',
        overflow: 'hidden',
      }}
    >
      {/* Header */}
      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          padding: '12px 14px',
          borderBottom: '1px solid rgba(255, 255, 255, 0.08)',
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
          <Trash2 size={14} style={{ color: 'var(--danger, #f87171)' }} />
          <span style={{ fontSize: '0.86rem', fontWeight: 700, color: 'var(--text-primary, #f8fafc)' }}>
            Recycle Bin
          </span>
          <span
            className="tabular-nums"
            style={{
              fontSize: '0.68rem',
              fontWeight: 700,
              padding: '1px 7px',
              borderRadius: '999px',
              background: 'rgba(248, 113, 113, 0.14)',
              color: '#f87171',
            }}
          >
            {deletedTasks.length}
          </span>
        </div>
        <button
          type="button"
          onClick={onClose}
          aria-label="Close Recycle Bin"
          style={{
            background: 'transparent',
            border: 'none',
            color: 'var(--text-muted, #94a3b8)',
            cursor: 'pointer',
            padding: '4px',
            borderRadius: '8px',
            display: 'inline-flex',
            alignItems: 'center',
          }}
        >
          <X size={15} />
        </button>
      </div>

      {/* Inline Error Banner */}
      {errorMsg && (
        <div
          style={{
            padding: '8px 14px',
            background: 'rgba(239, 68, 68, 0.14)',
            borderBottom: '1px solid rgba(239, 68, 68, 0.25)',
            color: '#fca5a5',
            fontSize: '0.75rem',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: '8px',
          }}
        >
          <span>{errorMsg}</span>
          <button
            type="button"
            onClick={() => setErrorMsg(null)}
            style={{ background: 'none', border: 'none', color: '#fca5a5', cursor: 'pointer', fontWeight: 700 }}
          >
            Dismiss
          </button>
        </div>
      )}

      {/* Permanent Delete Confirmation */}
      {confirmDeleteTask && (
        <div
          style={{
            padding: '10px 14px',
            background: 'rgba(239, 68, 68, 0.12)',
            borderBottom: '1px solid rgba(239, 68, 68, 0.28)',
            display: 'flex',
            flexDirection: 'column',
            gap: '8px',
          }}
        >
          <div style={{ display: 'flex', alignItems: 'flex-start', gap: '8px', fontSize: '0.78rem', color: '#fecaca' }}>
            <AlertTriangle size={14} style={{ flexShrink: 0, marginTop: '2px', color: '#f87171' }} />
            <span>
              Permanently delete <strong>&ldquo;{confirmDeleteTask.title}&rdquo;</strong>? This cannot be undone.
            </span>
          </div>
          <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '6px' }}>
            <button
              type="button"
              className="btn btn-secondary btn-xs"
              disabled={Boolean(processingId)}
              onClick={() => setConfirmDeleteTask(null)}
            >
              Cancel
            </button>
            <button
              type="button"
              className="btn btn-danger btn-xs"
              disabled={Boolean(processingId)}
              onClick={handleConfirmDelete}
            >
              {processingId === confirmDeleteTask.id ? 'Deleting…' : 'Permanently Delete'}
            </button>
          </div>
        </div>
      )}

      {/* Empty Bin Confirmation */}
      {confirmEmptyAll && (
        <div
          style={{
            padding: '10px 14px',
            background: 'rgba(239, 68, 68, 0.12)',
            borderBottom: '1px solid rgba(239, 68, 68, 0.28)',
            display: 'flex',
            flexDirection: 'column',
            gap: '8px',
          }}
        >
          <div style={{ fontSize: '0.78rem', color: '#fecaca' }}>
            Permanently delete all {deletedTasks.length} deleted tasks? This cannot be undone.
          </div>
          <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '6px' }}>
            <button
              type="button"
              className="btn btn-secondary btn-xs"
              disabled={Boolean(processingId)}
              onClick={() => setConfirmEmptyAll(false)}
            >
              Cancel
            </button>
            <button
              type="button"
              className="btn btn-danger btn-xs"
              disabled={Boolean(processingId)}
              onClick={handleConfirmEmpty}
            >
              {processingId === '__empty_all__' ? 'Emptying…' : 'Empty Recycle Bin'}
            </button>
          </div>
        </div>
      )}

      {/* Content List */}
      <div
        style={{
          overflowY: 'auto',
          flex: 1,
          padding: sortedTasks.length === 0 ? '24px 16px' : '8px',
          display: 'flex',
          flexDirection: 'column',
          gap: '6px',
        }}
      >
        {sortedTasks.length === 0 ? (
          <div style={{ textAlign: 'center', color: 'var(--text-muted, #94a3b8)' }}>
            <Trash2 size={24} style={{ margin: '0 auto 8px', opacity: 0.45 }} />
            <div style={{ fontSize: '0.84rem', fontWeight: 600, color: 'var(--text-primary, #e2e8f0)' }}>
              Your recycle bin is empty.
            </div>
            <div style={{ fontSize: '0.74rem', marginTop: '4px' }}>
              Deleted tasks will appear here so you can restore them anytime.
            </div>
          </div>
        ) : (
          sortedTasks.map((task) => {
            const pStyle = PRIORITY_COLORS[(task.priority || '').toLowerCase()] || PRIORITY_COLORS.low;
            const busy = processingId === task.id || processingId === '__empty_all__';
            return (
              <div
                key={task.id}
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  gap: '8px',
                  padding: '8px 10px',
                  borderRadius: '10px',
                  background: 'rgba(255, 255, 255, 0.03)',
                  border: '1px solid rgba(255, 255, 255, 0.06)',
                }}
              >
                <div style={{ minWidth: 0, flex: 1 }}>
                  <div
                    style={{
                      fontSize: '0.8rem',
                      fontWeight: 600,
                      color: 'var(--text-primary, #f1f5f9)',
                      whiteSpace: 'nowrap',
                      overflow: 'hidden',
                      textOverflow: 'ellipsis',
                    }}
                    title={task.title}
                  >
                    {task.title}
                  </div>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '6px', marginTop: '3px', fontSize: '0.68rem', color: 'var(--text-muted, #94a3b8)' }}>
                    {task.priority && (
                      <span
                        style={{
                          padding: '1px 6px',
                          borderRadius: '999px',
                          background: pStyle.bg,
                          color: pStyle.fg,
                          fontWeight: 600,
                          textTransform: 'capitalize',
                        }}
                      >
                        {task.priority}
                      </span>
                    )}
                    <span>{formatDeletedTimestamp(task.deletedAt || task.updatedAt)}</span>
                  </div>
                </div>

                <div style={{ display: 'flex', alignItems: 'center', gap: '4px', flexShrink: 0 }}>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => handleRestoreClick(task)}
                    title={`Restore "${task.title}"`}
                    aria-label={`Restore ${task.title}`}
                    className="btn btn-secondary btn-xs"
                    style={{
                      padding: '4px 8px',
                      color: '#34d399',
                      borderColor: 'rgba(16, 185, 129, 0.3)',
                      background: 'rgba(16, 185, 129, 0.1)',
                      opacity: busy ? 0.5 : 1,
                    }}
                  >
                    <RotateCcw size={12} />
                    <span>Restore</span>
                  </button>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => {
                      setConfirmEmptyAll(false);
                      setConfirmDeleteTask(task);
                    }}
                    title={`Permanently delete "${task.title}"`}
                    aria-label={`Permanently delete ${task.title}`}
                    style={{
                      background: 'transparent',
                      border: '1px solid rgba(248, 113, 113, 0.25)',
                      color: '#f87171',
                      borderRadius: '8px',
                      padding: '4px 6px',
                      cursor: busy ? 'not-allowed' : 'pointer',
                      display: 'inline-flex',
                      alignItems: 'center',
                      opacity: busy ? 0.5 : 1,
                    }}
                  >
                    <Trash2 size={12} />
                  </button>
                </div>
              </div>
            );
          })
        )}
      </div>

      {/* Footer */}
      {sortedTasks.length > 0 && onEmptyBin && (
        <div
          style={{
            padding: '8px 14px',
            borderTop: '1px solid rgba(255, 255, 255, 0.08)',
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
          }}
        >
          <span style={{ fontSize: '0.7rem', color: 'var(--text-muted, #94a3b8)' }}>
            Sorted by newest deleted
          </span>
          <button
            type="button"
            disabled={Boolean(processingId)}
            onClick={() => {
              setConfirmDeleteTask(null);
              setConfirmEmptyAll(true);
            }}
            style={{
              background: 'none',
              border: 'none',
              color: '#f87171',
              fontSize: '0.72rem',
              fontWeight: 600,
              cursor: 'pointer',
            }}
          >
            Empty Bin
          </button>
        </div>
      )}
    </div>
  );
}
