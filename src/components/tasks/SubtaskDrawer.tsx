import React, { useState } from 'react';
import {
  Check,
  Edit3,
  ListChecks,
  Loader2,
  Plus,
  Sparkles,
  X,
} from 'lucide-react';
import type { Task } from '../../types';
import { runAiPrompt } from '../../services/aiService';
import { today } from '../../utils/dates';
import {
  MAX_SUBTASKS_PER_TASK,
  MAX_SUBTASK_TITLE_LENGTH,
  addSubtask,
  appendSubtasksBatch,
  deleteSubtask,
  getEffectiveSubtasksForDate,
  getSubtaskProgress,
  isRoutineOrRecurringTask,
  parseAiSubtaskSuggestions,
  toggleSubtask,
  updateSubtaskTitle,
} from '../../utils/subtaskUtils';
import './SubtaskDrawer.css';

export interface SubtaskTogglePillProps {
  task: Task;
  isExpanded: boolean;
  onToggle: (e: React.MouseEvent<HTMLButtonElement>) => void;
  targetDate?: string;
  compact?: boolean;
}

/**
 * Compact pill button for task/routine cards displaying `completed/total` or `+ Subtasks`.
 */
export function SubtaskTogglePill({
  task,
  isExpanded,
  onToggle,
  targetDate = today(),
  compact = false,
}: SubtaskTogglePillProps) {
  const { total, completed } = getSubtaskProgress(task, targetDate);
  const allDone = total > 0 && completed === total;

  let modifierClass = '';
  if (allDone) {
    modifierClass = ' subtask-pill--done';
  } else if (isExpanded) {
    modifierClass = ' subtask-pill--expanded';
  } else if (total > 0) {
    modifierClass = ' subtask-pill--active';
  }

  return (
    <button
      type="button"
      className={`subtask-pill${modifierClass}`}
      style={compact ? { padding: '2px 6px' } : undefined}
      onClick={(e) => {
        e.stopPropagation();
        onToggle(e);
      }}
      aria-expanded={isExpanded}
      aria-label={
        total > 0
          ? `Toggle subtasks for ${task.title} (${completed} of ${total} done)`
          : `Add subtasks to ${task.title}`
      }
      title={total > 0 ? `${completed}/${total} subtasks done` : 'Add subtasks'}
    >
      <ListChecks size={11} />
      {!compact && <span>{total > 0 ? `${completed}/${total}` : '+ Subtasks'}</span>}
      {compact && total > 0 && <span>{`${completed}/${total}`}</span>}
    </button>
  );
}

export interface SubtaskDrawerProps {
  task: Task;
  onUpdateTask: (updated: Task) => Promise<void> | void;
  targetDate?: string;
  flush?: boolean;
}

/**
 * Reusable inline subtask drawer supporting add, toggle, double-click/icon inline edit,
 * delete, progress bar, local-day routine reset, and optional AI Split via `/api/ai`.
 */
export default function SubtaskDrawer({
  task,
  onUpdateTask,
  targetDate = today(),
  flush = false,
}: SubtaskDrawerProps) {
  const [newTitle, setNewTitle] = useState('');
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editingTitle, setEditingTitle] = useState('');
  const [aiLoading, setAiLoading] = useState(false);

  const subtasks = getEffectiveSubtasksForDate(task, targetDate);
  const { total, completed, percent } = getSubtaskProgress(task, targetDate);
  const isRoutine = isRoutineOrRecurringTask(task);
  const atCap = total >= MAX_SUBTASKS_PER_TASK;

  const handleAdd = async () => {
    setErrorMsg(null);
    const result = addSubtask(task, newTitle, new Date().toISOString(), targetDate);
    if (result.error) {
      setErrorMsg(result.error);
      return;
    }
    setNewTitle('');
    await onUpdateTask(result.task);
  };

  const handleToggle = async (subtaskId: string) => {
    setErrorMsg(null);
    const nextTask = toggleSubtask(task, subtaskId, new Date().toISOString(), targetDate);
    await onUpdateTask(nextTask);
  };

  const handleDelete = async (subtaskId: string) => {
    setErrorMsg(null);
    if (editingId === subtaskId) {
      setEditingId(null);
      setEditingTitle('');
    }
    const nextTask = deleteSubtask(task, subtaskId, new Date().toISOString(), targetDate);
    await onUpdateTask(nextTask);
  };

  const beginEdit = (subtaskId: string, currentTitle: string) => {
    setErrorMsg(null);
    setEditingId(subtaskId);
    setEditingTitle(currentTitle);
  };

  const cancelEdit = () => {
    setEditingId(null);
    setEditingTitle('');
  };

  const commitEdit = async (subtaskId: string) => {
    const trimmed = editingTitle.trim();
    if (!trimmed) {
      cancelEdit();
      return;
    }
    const existing = subtasks.find((s) => s.id === subtaskId);
    if (existing && existing.title === trimmed) {
      cancelEdit();
      return;
    }
    const result = updateSubtaskTitle(
      task,
      subtaskId,
      editingTitle,
      new Date().toISOString(),
      targetDate
    );
    if (result.error) {
      setErrorMsg(result.error);
      return;
    }
    setEditingId(null);
    setEditingTitle('');
    setErrorMsg(null);
    await onUpdateTask(result.task);
  };

  const handleAiSplit = async () => {
    if (aiLoading || atCap) return;
    setErrorMsg(null);
    setAiLoading(true);
    try {
      const existingTitles = subtasks.map((s) => s.title);
      const existingNote =
        existingTitles.length > 0
          ? `Existing subtasks (do not duplicate): ${existingTitles.join('; ')}.`
          : '';
      const response = await runAiPrompt(
        `Break this task into 3 to 5 concise, actionable subtasks (plain text, under 80 chars each).\nTask title: "${task.title}"\n${task.notes ? `Context: ${task.notes.slice(0, 240)}\n` : ''}${existingNote}`,
        'Respond ONLY with a valid JSON array of 3 to 5 short string steps, e.g. ["Step 1", "Step 2", "Step 3"]. No markdown explanation.'
      );

      if (!response.success || !response.text) {
        setErrorMsg(response.error || 'Could not generate subtasks right now.');
        return;
      }

      const suggestions = parseAiSubtaskSuggestions(response.text, existingTitles, 5);
      if (suggestions.length === 0) {
        setErrorMsg('AI did not return usable new subtasks. Try adding one manually.');
        return;
      }

      const batchResult = appendSubtasksBatch(
        task,
        suggestions,
        new Date().toISOString(),
        targetDate
      );
      if (batchResult.error && batchResult.addedCount === 0) {
        setErrorMsg(batchResult.error);
        return;
      }
      if (batchResult.addedCount > 0) {
        await onUpdateTask(batchResult.task);
      }
    } catch {
      setErrorMsg('AI Split failed. Check your connection or AI provider settings.');
    } finally {
      setAiLoading(false);
    }
  };

  return (
    <div
      className={`subtask-drawer${flush ? ' subtask-drawer--flush' : ''}`}
      onClick={(e) => e.stopPropagation()}
      role="region"
      aria-label={`Subtasks for ${task.title}`}
    >
      {/* Header: Progress Counter + AI Split */}
      <div className="subtask-drawer-header">
        <span className="subtask-progress-label">
          {total > 0 ? `${completed} of ${total} subtasks done` : 'No subtasks yet'}
          {isRoutine && total > 0 ? ' · Resets tomorrow' : ''}
        </span>

        <button
          type="button"
          className="subtask-ai-btn"
          onClick={() => void handleAiSplit()}
          disabled={aiLoading || atCap}
          title={
            atCap
              ? `Limit of ${MAX_SUBTASKS_PER_TASK} subtasks reached`
              : 'Suggest 3–5 actionable subtasks with AI'
          }
          aria-label={`Suggest subtasks with AI for ${task.title}`}
        >
          {aiLoading ? <Loader2 size={11} className="spin" /> : <Sparkles size={11} />}
          <span>{aiLoading ? 'Splitting...' : 'AI Split'}</span>
        </button>
      </div>

      {/* Thin progress bar */}
      {total > 0 && (
        <div
          className="subtask-progress-track"
          role="progressbar"
          aria-valuemin={0}
          aria-valuemax={100}
          aria-valuenow={percent}
          aria-label="Subtask completion progress"
        >
          <div
            className={`subtask-progress-fill${percent === 100 ? ' subtask-progress-fill--done' : ''}`}
            style={{ width: `${percent}%` }}
          />
        </div>
      )}

      {/* Subtask rows (strictly plain text rendering) */}
      {subtasks.length > 0 && (
        <div className="subtask-list">
          {subtasks.map((sub) => {
            const isEditing = editingId === sub.id;
            return (
              <div key={sub.id} className="subtask-row">
                <button
                  type="button"
                  className={`subtask-check-btn${sub.completed ? ' subtask-check-btn--checked' : ''}`}
                  onClick={() => void handleToggle(sub.id)}
                  aria-label={
                    sub.completed
                      ? `Mark subtask "${sub.title}" incomplete`
                      : `Mark subtask "${sub.title}" complete`
                  }
                  aria-pressed={sub.completed}
                >
                  {sub.completed && <Check size={10} strokeWidth={3} />}
                </button>

                {isEditing ? (
                  <input
                    type="text"
                    className="subtask-edit-input"
                    value={editingTitle}
                    maxLength={MAX_SUBTASK_TITLE_LENGTH}
                    autoFocus
                    aria-label="Edit subtask title"
                    onChange={(e) => setEditingTitle(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') {
                        e.preventDefault();
                        void commitEdit(sub.id);
                      } else if (e.key === 'Escape') {
                        e.preventDefault();
                        cancelEdit();
                      }
                    }}
                    onBlur={() => void commitEdit(sub.id)}
                  />
                ) : (
                  <span
                    className={`subtask-title${sub.completed ? ' subtask-title--checked' : ''}`}
                    onDoubleClick={() => beginEdit(sub.id, sub.title)}
                    title="Double-click to edit"
                  >
                    {sub.title}
                  </span>
                )}

                {!isEditing && (
                  <div className="subtask-row-actions">
                    <button
                      type="button"
                      className="subtask-action-btn"
                      onClick={() => beginEdit(sub.id, sub.title)}
                      aria-label={`Edit subtask "${sub.title}"`}
                      title="Edit subtask"
                    >
                      <Edit3 size={11} />
                    </button>
                    <button
                      type="button"
                      className="subtask-action-btn subtask-action-btn--danger"
                      onClick={() => void handleDelete(sub.id)}
                      aria-label={`Delete subtask "${sub.title}"`}
                      title="Delete subtask"
                    >
                      <X size={12} />
                    </button>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}

      {/* Inline Add Input */}
      <div className="subtask-add-row">
        <input
          type="text"
          className="subtask-add-input"
          placeholder={
            atCap
              ? `Limit reached (${MAX_SUBTASKS_PER_TASK} max)`
              : '+ Add subtask... (Press Enter)'
          }
          value={newTitle}
          maxLength={MAX_SUBTASK_TITLE_LENGTH}
          disabled={atCap}
          aria-label={`Add subtask to ${task.title}`}
          onChange={(e) => {
            setNewTitle(e.target.value);
            if (errorMsg) setErrorMsg(null);
          }}
          onKeyDown={(e) => {
            if (e.key === 'Enter') {
              e.preventDefault();
              void handleAdd();
            } else if (e.key === 'Escape') {
              setNewTitle('');
              setErrorMsg(null);
            }
          }}
        />
        <button
          type="button"
          className="subtask-add-btn"
          onClick={() => void handleAdd()}
          disabled={atCap || !newTitle.trim()}
          aria-label="Add subtask"
          title="Add subtask"
        >
          <Plus size={12} />
        </button>
      </div>

      {errorMsg && (
        <div className="subtask-error" role="alert">
          {errorMsg}
        </div>
      )}

      {!errorMsg && atCap && (
        <div className="subtask-meta-hint">
          Maximum of {MAX_SUBTASKS_PER_TASK} subtasks reached for this task.
        </div>
      )}
    </div>
  );
}
