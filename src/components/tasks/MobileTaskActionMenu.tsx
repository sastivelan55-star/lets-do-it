import { Repeat } from 'lucide-react';
import React, { useState } from 'react';
import { createPortal } from 'react-dom';
import {
  Edit3,
  Tag,
  Flag,
  Bell,
  Calendar,
  AlignLeft,
  Copy,
  FolderKanban,
  Trash2,
  X,
  ChevronLeft,
  Check,
} from 'lucide-react';
import { useApp } from '../../context/AppContext';
import { useEscapeKey } from '../../hooks/useEscapeKey';
import type { Task, TaskPriority } from '../../types';
import { today, formatDate } from '../../utils/dates';
import { getAllDescendantIds } from '../../utils/taskTreeUtils';
import DeleteTaskModal from '../taskBuilder/DeleteTaskModal';
import { addDaysToIso, buildDuplicateTaskPayload } from './mobileTaskUtils';

type ActionSubView =
  | 'menu'
  | 'category'
  | 'priority'
  | 'reminder'
  | 'dueDate'
  | 'description'
  | 'project';

export interface MobileTaskActionMenuProps {
  task: Task | null;
  anchorRect?: DOMRect | null;
  isOpen: boolean;
  onClose: () => void;
  onEditTask: (task: Task) => void;
  onRepeat?: (task: Task) => void;
  onFocusTask?: (task: Task) => void;
  onSubtasks?: (task: Task) => void;
}

const PRIORITY_OPTIONS: { value: TaskPriority; label: string; color: string }[] = [
  { value: 'critical', label: 'Critical', color: '#ef4444' },
  { value: 'high', label: 'High', color: '#f97316' },
  { value: 'medium', label: 'Medium', color: '#f59e0b' },
  { value: 'low', label: 'Low', color: '#64748b' },
];

interface ActionMenuSheetProps {
  task: Task;
  anchorRect?: DOMRect | null;
  onClose: () => void;
  onEditTask: (task: Task) => void;
  onRepeat?: (task: Task) => void;
  onFocusTask?: (task: Task) => void;
  onSubtasks?: (task: Task) => void;
  onRequestDelete: (task: Task) => void;
}

function ActionMenuSheet({
  task,
  anchorRect,
  onClose,
  onEditTask,
  onRepeat,
  onFocusTask,
  onSubtasks,
  onRequestDelete,
}: ActionMenuSheetProps) {
  const { customLifeAreas, projects, addTask, updateTask, assignTask, settings } = useApp();

  const [subView, setSubView] = useState<ActionSubView>('menu');
  const [dueDateInput, setDueDateInput] = useState(
    () => task.scheduledDate || task.targetDate || task.dueDate || today()
  );
  const [reminderDateInput, setReminderDateInput] = useState(
    () => task.reminderDate || task.dueDate || today()
  );
  const [reminderTimeInput, setReminderTimeInput] = useState(
    () => task.reminderTime || task.startTime || '09:00'
  );
  const [descInput, setDescInput] = useState(() => task.description ?? task.notes ?? '');
  const [isSaving, setIsSaving] = useState(false);

  const isLight =
    settings.theme === 'light' ||
    settings.appearance?.theme === 'light' ||
    settings.appearance?.themePreset === 'clean-light';

  useEscapeKey(true, onClose);

  const openSubView = (view: ActionSubView) => {
    if (view === 'dueDate') {
      setDueDateInput(task.scheduledDate || task.targetDate || task.dueDate || today());
    } else if (view === 'reminder') {
      setReminderDateInput(task.reminderDate || task.dueDate || today());
      setReminderTimeInput(task.reminderTime || task.startTime || '09:00');
    } else if (view === 'description') {
      setDescInput(task.description ?? task.notes ?? '');
    }
    setSubView(view);
  };

  const availableAreas = customLifeAreas.filter((a) => a.isEnabled !== false);
  const activeProject = projects.find((p) => p.id === task.projectId);
  const activeArea = availableAreas.find((a) => a.id === task.lifeArea);

  const isSmallScreen = typeof window !== 'undefined' && window.innerWidth < 640;

  let containerStyle: React.CSSProperties;
  if (isSmallScreen || !anchorRect) {
    containerStyle = {
      position: 'fixed',
      left: '12px',
      right: '12px',
      bottom: 'calc(14px + env(safe-area-inset-bottom, 0px))',
      maxWidth: '440px',
      margin: '0 auto',
      maxHeight: 'calc(100dvh - 32px)',
      zIndex: 10020,
    };
  } else {
    const menuWidth = Math.min(340, window.innerWidth - 24);
    const estHeight = 430;
    let left = anchorRect.right - menuWidth;
    if (left < 12) left = 12;
    if (left + menuWidth > window.innerWidth - 12) {
      left = window.innerWidth - menuWidth - 12;
    }
    let top = anchorRect.bottom + 8;
    if (top + estHeight > window.innerHeight - 12) {
      top = Math.max(12, anchorRect.top - estHeight - 8);
    }
    containerStyle = {
      position: 'fixed',
      top: `${top}px`,
      left: `${left}px`,
      width: `${menuWidth}px`,
      maxHeight: 'calc(100dvh - 24px)',
      zIndex: 10020,
    };
  }

  const surfaceBg = isLight ? 'rgba(255, 255, 255, 0.98)' : '#140c28';
  const borderCol = isLight ? 'rgba(148, 163, 184, 0.35)' : 'rgba(168, 85, 247, 0.3)';
  const textMain = isLight ? '#0f172a' : '#f8fafc';
  const textMuted = isLight ? '#64748b' : '#94a3b8';
  const rowHoverBg = isLight ? 'rgba(124, 58, 237, 0.08)' : 'rgba(139, 92, 246, 0.12)';

  const runUpdate = async (patch: Partial<Task>) => {
    if (isSaving) return;
    setIsSaving(true);
    try {
      await updateTask({
        ...task,
        ...patch,
        updatedAt: new Date().toISOString(),
      });
      onClose();
    } finally {
      setIsSaving(false);
    }
  };

  const handleDuplicate = async () => {
    if (isSaving) return;
    setIsSaving(true);
    try {
      await addTask(buildDuplicateTaskPayload(task));
      onClose();
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <div
      style={{
        position: 'fixed',
        inset: 0,
        background: 'rgba(5, 3, 14, 0.58)',
        backdropFilter: 'blur(4px)',
        WebkitBackdropFilter: 'blur(4px)',
        zIndex: 10015,
        animation: 'fadeIn var(--duration-fast) ease',
      }}
      onClick={onClose}
      aria-hidden="true"
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label={`Actions for ${task.title}`}
        onClick={(e) => e.stopPropagation()}
        style={{
          ...containerStyle,
          background: surfaceBg,
          border: `1px solid ${borderCol}`,
          borderRadius: '18px',
          boxShadow: '0 20px 56px rgba(0, 0, 0, 0.65)',
          display: 'flex',
          flexDirection: 'column',
          overflow: 'hidden',
          boxSizing: 'border-box',
          animation:
            isSmallScreen || !anchorRect
              ? 'slideUp var(--duration-base) var(--ease-out)'
              : 'popoverEnter var(--duration-fast) var(--ease-out)',
        }}
      >
        {/* Header */}
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: '8px',
            padding: '0.85rem 1rem',
            borderBottom: `1px solid ${isLight ? 'rgba(148,163,184,0.2)' : 'rgba(255,255,255,0.08)'}`,
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: '8px', minWidth: 0, flex: 1 }}>
            {subView !== 'menu' && (
              <button
                type="button"
                onClick={() => setSubView('menu')}
                aria-label="Back to task actions"
                style={{
                  background: 'transparent',
                  border: 'none',
                  color: '#a855f7',
                  cursor: 'pointer',
                  padding: '4px',
                  display: 'inline-flex',
                  flexShrink: 0,
                }}
              >
                <ChevronLeft size={18} />
              </button>
            )}
            <span
              style={{
                fontSize: '0.9rem',
                fontWeight: 700,
                color: textMain,
                overflow: 'hidden',
                textOverflow: 'ellipsis',
                whiteSpace: 'nowrap',
              }}
            >
              {subView === 'menu'
                ? task.title
                : subView === 'category'
                  ? 'Change Category'
                  : subView === 'priority'
                    ? 'Change Priority'
                    : subView === 'reminder'
                      ? 'Set Reminder'
                      : subView === 'dueDate'
                        ? 'Set Due Date'
                        : subView === 'description'
                          ? 'Add Description'
                          : 'Move to Project'}
            </span>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close task actions"
            style={{
              background: 'transparent',
              border: 'none',
              color: textMuted,
              cursor: 'pointer',
              padding: '6px',
              display: 'inline-flex',
              flexShrink: 0,
            }}
          >
            <X size={18} />
          </button>
        </div>

        {/* Scrollable Body */}
        <div style={{ overflowY: 'auto', padding: '0.5rem', boxSizing: 'border-box' }}>
          {subView === 'menu' && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: '2px' }}>
              {onSubtasks && <MenuRow icon={<Edit3 size={16}/>} label="Subtasks" textColor={textMain} hoverBg={rowHoverBg} onClick={() => { onClose(); onSubtasks(task); }} />}
              {onRepeat && <MenuRow icon={<Repeat size={16}/>} label="Repeat" textColor={textMain} hoverBg={rowHoverBg} onClick={() => { onClose(); onRepeat(task); }} />}
              {onFocusTask && <MenuRow icon={<Bell size={16}/>} label="Focus" textColor={textMain} hoverBg={rowHoverBg} onClick={() => { onClose(); onFocusTask(task); }} />}
              <MenuRow
                icon={<Edit3 size={16} color="#a855f7" />}
                label="Edit Task"
                textColor={textMain}
                hoverBg={rowHoverBg}
                onClick={() => {
                  onClose();
                  onEditTask(task);
                }}
              />
              <MenuRow
                icon={<Tag size={16} color="#a855f7" />}
                label="Change Category"
                meta={activeArea?.name || task.lifeArea}
                textColor={textMain}
                metaColor={textMuted}
                hoverBg={rowHoverBg}
                onClick={() => openSubView('category')}
              />
              <MenuRow
                icon={<Flag size={16} color="#a855f7" />}
                label="Change Priority"
                meta={task.priority}
                textColor={textMain}
                metaColor={textMuted}
                hoverBg={rowHoverBg}
                onClick={() => openSubView('priority')}
              />
              <MenuRow
                icon={<Bell size={16} color="#a855f7" />}
                label="Set Reminder"
                meta={task.reminderEnabled && task.reminderTime ? `${task.reminderTime}` : undefined}
                textColor={textMain}
                metaColor={textMuted}
                hoverBg={rowHoverBg}
                onClick={() => openSubView('reminder')}
              />
              <MenuRow
                icon={<Calendar size={16} color="#a855f7" />}
                label="Set Due Date"
                meta={task.dueDate ? formatDate(task.dueDate) : undefined}
                textColor={textMain}
                metaColor={textMuted}
                hoverBg={rowHoverBg}
                onClick={() => openSubView('dueDate')}
              />
              <MenuRow
                icon={<AlignLeft size={16} color="#a855f7" />}
                label="Add Description"
                meta={task.description || task.notes ? 'Added' : undefined}
                textColor={textMain}
                metaColor={textMuted}
                hoverBg={rowHoverBg}
                onClick={() => openSubView('description')}
              />
              <MenuRow
                icon={<Copy size={16} color="#a855f7" />}
                label="Duplicate Task"
                textColor={textMain}
                hoverBg={rowHoverBg}
                onClick={handleDuplicate}
              />
              {projects.length > 0 && (
                <MenuRow
                  icon={<FolderKanban size={16} color="#a855f7" />}
                  label="Move to Another Project"
                  meta={activeProject?.name}
                  textColor={textMain}
                  metaColor={textMuted}
                  hoverBg={rowHoverBg}
                  onClick={() => openSubView('project')}
                />
              )}
              <div
                style={{
                  margin: '4px 6px',
                  borderTop: `1px solid ${isLight ? 'rgba(148,163,184,0.2)' : 'rgba(255,255,255,0.08)'}`,
                }}
              />
              <MenuRow
                icon={<Trash2 size={16} color="#f87171" />}
                label="Delete Task"
                textColor="#f87171"
                hoverBg="rgba(239, 68, 68, 0.1)"
                onClick={() => {
                  onClose();
                  onRequestDelete(task);
                }}
              />
            </div>
          )}

          {subView === 'category' && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: '4px', padding: '0.25rem' }}>
              {availableAreas.map((area) => {
                const active = task.lifeArea === area.id;
                return (
                  <button
                    key={area.id}
                    type="button"
                    disabled={isSaving}
                    onClick={() => void runUpdate({ lifeArea: area.id })}
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      gap: '10px',
                      width: '100%',
                      minHeight: '44px',
                      padding: '0.55rem 0.75rem',
                      borderRadius: '10px',
                      border: active
                        ? '1px solid rgba(168, 85, 247, 0.45)'
                        : '1px solid transparent',
                      background: active ? 'rgba(168, 85, 247, 0.14)' : 'transparent',
                      color: textMain,
                      fontSize: '0.88rem',
                      fontWeight: active ? 700 : 500,
                      cursor: 'pointer',
                      textAlign: 'left',
                    }}
                  >
                    <span style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                      <span
                        style={{
                          width: '10px',
                          height: '10px',
                          borderRadius: '50%',
                          background: area.color || '#8b5cf6',
                          flexShrink: 0,
                        }}
                      />
                      <span>{area.name}</span>
                    </span>
                    {active && <Check size={16} color="#a855f7" />}
                  </button>
                );
              })}
            </div>
          )}

          {subView === 'priority' && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: '4px', padding: '0.25rem' }}>
              {PRIORITY_OPTIONS.map((p) => {
                const active = task.priority === p.value;
                return (
                  <button
                    key={p.value}
                    type="button"
                    disabled={isSaving}
                    onClick={() => void runUpdate({ priority: p.value })}
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      gap: '10px',
                      width: '100%',
                      minHeight: '44px',
                      padding: '0.55rem 0.75rem',
                      borderRadius: '10px',
                      border: active
                        ? '1px solid rgba(168, 85, 247, 0.45)'
                        : '1px solid transparent',
                      background: active ? 'rgba(168, 85, 247, 0.14)' : 'transparent',
                      color: textMain,
                      fontSize: '0.88rem',
                      fontWeight: active ? 700 : 500,
                      cursor: 'pointer',
                      textAlign: 'left',
                    }}
                  >
                    <span style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                      <span
                        style={{
                          width: '10px',
                          height: '10px',
                          borderRadius: '50%',
                          background: p.color,
                          flexShrink: 0,
                        }}
                      />
                      <span>{p.label}</span>
                    </span>
                    {active && <Check size={16} color="#a855f7" />}
                  </button>
                );
              })}
            </div>
          )}

          {subView === 'dueDate' && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: '0.75rem', padding: '0.5rem' }}>
              <div style={{ display: 'flex', gap: '6px', flexWrap: 'wrap' }}>
                {[
                  { label: 'Today', date: today() },
                  { label: 'Tomorrow', date: addDaysToIso(today(), 1) },
                  { label: 'Next Week', date: addDaysToIso(today(), 7) },
                ].map((preset) => (
                  <button
                    key={preset.label}
                    type="button"
                    disabled={isSaving}
                    onClick={() =>
                      void runUpdate({
                        dueDate: preset.date,
                        targetDate: preset.date,
                        scheduledDate: preset.date,
                      })
                    }
                    className="btn btn-secondary btn-sm"
                    style={{ flex: '1 1 0', minHeight: '38px' }}
                  >
                    {preset.label}
                  </button>
                ))}
              </div>
              <input
                type="date"
                className="input"
                value={dueDateInput}
                onChange={(e) => setDueDateInput(e.target.value)}
                style={{ width: '100%', boxSizing: 'border-box' }}
              />
              <button
                type="button"
                disabled={isSaving || !dueDateInput}
                className="btn btn-primary"
                onClick={() =>
                  void runUpdate({
                    dueDate: dueDateInput,
                    targetDate: dueDateInput,
                    scheduledDate: dueDateInput,
                  })
                }
                style={{ minHeight: '42px' }}
              >
                {isSaving ? 'Saving…' : 'Save Due Date'}
              </button>
            </div>
          )}

          {subView === 'reminder' && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: '0.75rem', padding: '0.5rem' }}>
              <div className="form-grid-2" style={{ gap: '8px' }}>
                <div>
                  <label style={{ fontSize: '0.74rem', color: textMuted, display: 'block', marginBottom: '4px' }}>
                    Date
                  </label>
                  <input
                    type="date"
                    className="input"
                    value={reminderDateInput}
                    onChange={(e) => setReminderDateInput(e.target.value)}
                    style={{ width: '100%', boxSizing: 'border-box' }}
                  />
                </div>
                <div>
                  <label style={{ fontSize: '0.74rem', color: textMuted, display: 'block', marginBottom: '4px' }}>
                    Time
                  </label>
                  <input
                    type="time"
                    className="input"
                    value={reminderTimeInput}
                    onChange={(e) => setReminderTimeInput(e.target.value)}
                    style={{ width: '100%', boxSizing: 'border-box' }}
                  />
                </div>
              </div>
              <div style={{ display: 'flex', gap: '8px' }}>
                {task.reminderEnabled && (
                  <button
                    type="button"
                    disabled={isSaving}
                    className="btn btn-secondary"
                    onClick={() =>
                      void runUpdate({
                        reminderEnabled: false,
                        reminderDate: undefined,
                        reminderTime: undefined,
                      })
                    }
                    style={{ flex: 1, minHeight: '42px' }}
                  >
                    Clear
                  </button>
                )}
                <button
                  type="button"
                  disabled={isSaving || !reminderDateInput || !reminderTimeInput}
                  className="btn btn-primary"
                  onClick={() =>
                    void runUpdate({
                      reminderDate: reminderDateInput,
                      reminderTime: reminderTimeInput,
                      reminderEnabled: true,
                    })
                  }
                  style={{ flex: 2, minHeight: '42px' }}
                >
                  {isSaving ? 'Saving…' : 'Save Reminder'}
                </button>
              </div>
            </div>
          )}

          {subView === 'description' && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: '0.75rem', padding: '0.5rem' }}>
              <textarea
                rows={4}
                className="input"
                placeholder="Add task details, links, or notes…"
                value={descInput}
                onChange={(e) => setDescInput(e.target.value)}
                autoFocus
                style={{ width: '100%', boxSizing: 'border-box', resize: 'vertical' }}
              />
              <button
                type="button"
                disabled={isSaving}
                className="btn btn-primary"
                onClick={() =>
                  void runUpdate({
                    description: descInput.trim() || undefined,
                    notes: descInput.trim() || undefined,
                  })
                }
                style={{ minHeight: '42px' }}
              >
                {isSaving ? 'Saving…' : 'Save Description'}
              </button>
            </div>
          )}

          {subView === 'project' && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: '4px', padding: '0.25rem' }}>
              <button
                type="button"
                disabled={isSaving}
                onClick={async () => {
                  setIsSaving(true);
                  try {
                    await assignTask(task.id, { projectId: null });
                    onClose();
                  } finally {
                    setIsSaving(false);
                  }
                }}
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  width: '100%',
                  minHeight: '44px',
                  padding: '0.55rem 0.75rem',
                  borderRadius: '10px',
                  border: !task.projectId
                    ? '1px solid rgba(168, 85, 247, 0.45)'
                    : '1px solid transparent',
                  background: !task.projectId ? 'rgba(168, 85, 247, 0.14)' : 'transparent',
                  color: textMuted,
                  fontSize: '0.86rem',
                  fontWeight: 600,
                  cursor: 'pointer',
                  textAlign: 'left',
                }}
              >
                <span>No Project (Unassigned)</span>
                {!task.projectId && <Check size={16} color="#a855f7" />}
              </button>
              {projects.map((proj) => {
                const active = task.projectId === proj.id;
                return (
                  <button
                    key={proj.id}
                    type="button"
                    disabled={isSaving}
                    onClick={async () => {
                      setIsSaving(true);
                      try {
                        await assignTask(task.id, { projectId: proj.id });
                        onClose();
                      } finally {
                        setIsSaving(false);
                      }
                    }}
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      gap: '10px',
                      width: '100%',
                      minHeight: '44px',
                      padding: '0.55rem 0.75rem',
                      borderRadius: '10px',
                      border: active
                        ? '1px solid rgba(168, 85, 247, 0.45)'
                        : '1px solid transparent',
                      background: active ? 'rgba(168, 85, 247, 0.14)' : 'transparent',
                      color: textMain,
                      fontSize: '0.88rem',
                      fontWeight: active ? 700 : 500,
                      cursor: 'pointer',
                      textAlign: 'left',
                    }}
                  >
                    <span
                      style={{
                        overflow: 'hidden',
                        textOverflow: 'ellipsis',
                        whiteSpace: 'nowrap',
                      }}
                    >
                      {proj.name}
                    </span>
                    {active && <Check size={16} color="#a855f7" />}
                  </button>
                );
              })}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

export default function MobileTaskActionMenu({
  task,
  anchorRect,
  isOpen,
  onClose,
  onEditTask,
  onRepeat,
  onFocusTask,
  onSubtasks,
}: MobileTaskActionMenuProps) {
  const { tasks, removeTask, showRecycleUndoToast } = useApp();
  const [deleteTarget, setDeleteTarget] = useState<Task | null>(null);

  if (typeof document === 'undefined') return null;

  const deleteHierarchicalTask = deleteTarget
    ? {
        ...deleteTarget,
        children: [],
        depth: 0,
        subtaskCount: getAllDescendantIds(deleteTarget.id, tasks).length,
        completedSubtaskCount: 0,
        progressPercent: deleteTarget.status === 'completed' ? 100 : 0,
      }
    : null;

  return createPortal(
    <>
      {isOpen && task && (
        <ActionMenuSheet
          key={task.id}
          task={task}
          anchorRect={anchorRect}
          onClose={onClose}
          onEditTask={onEditTask}
          onRepeat={onRepeat}
          onFocusTask={onFocusTask}
          onSubtasks={onSubtasks}
          onRequestDelete={(t) => setDeleteTarget(t)}
        />
      )}

      <DeleteTaskModal
        isOpen={Boolean(deleteTarget)}
        onClose={() => setDeleteTarget(null)}
        task={deleteHierarchicalTask}
        onConfirm={async () => {
          if (!deleteTarget) return;
          const target = deleteTarget;
          await removeTask(target.id);
          showRecycleUndoToast({
            taskId: target.id,
            title: target.title,
            revertCompletion: false,
          });
        }}
      />
    </>,
    document.body
  );
}

function MenuRow({
  icon,
  label,
  meta,
  textColor,
  metaColor,
  hoverBg,
  onClick,
}: {
  icon: React.ReactNode;
  label: string;
  meta?: string;
  textColor: string;
  metaColor?: string;
  hoverBg: string;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      style={{
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'space-between',
        gap: '10px',
        width: '100%',
        minHeight: '44px',
        padding: '0.55rem 0.75rem',
        borderRadius: '10px',
        border: 'none',
        background: 'transparent',
        color: textColor,
        fontSize: '0.88rem',
        fontWeight: 500,
        cursor: 'pointer',
        textAlign: 'left',
        transition: 'background 0.14s ease',
      }}
      onMouseEnter={(e) => {
        e.currentTarget.style.background = hoverBg;
      }}
      onMouseLeave={(e) => {
        e.currentTarget.style.background = 'transparent';
      }}
    >
      <span style={{ display: 'flex', alignItems: 'center', gap: '10px', minWidth: 0 }}>
        <span style={{ display: 'inline-flex', flexShrink: 0 }}>{icon}</span>
        <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
          {label}
        </span>
      </span>
      {meta && (
        <span
          style={{
            fontSize: '0.74rem',
            color: metaColor || '#94a3b8',
            textTransform: 'capitalize',
            maxWidth: '120px',
            overflow: 'hidden',
            textOverflow: 'ellipsis',
            whiteSpace: 'nowrap',
            flexShrink: 0,
          }}
        >
          {meta}
        </span>
      )}
    </button>
  );
}
