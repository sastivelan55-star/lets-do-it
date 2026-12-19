import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowRightLeft,
  Calendar,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Clock,
  Edit3,
  ListPlus,
  MoreVertical,
  PanelLeft,
  Plus,
  Repeat,
  Star,
  Trash2,
  X,
} from 'lucide-react';
import { useApp } from '../../context/AppContext';
import { useAuth } from '../../context/AuthContext';
import { upsertTaskCompletion } from '../../services/dailyCompletionService';
import type { Task, TaskList } from '../../types';
import { formatDate, today } from '../../utils/dates';
import {
  addSubtask,
  deleteSubtask,
  sanitizeSubtaskTitle,
  toggleSubtask,
} from '../../utils/subtaskUtils';
import {
  DEFAULT_MY_TASKS_LIST_ID,
  buildTaskListsSummaryCounts,
  getEffectiveListTaskSubtasks,
  isTaskCompletedForDate,
  isTaskInRoutineList,
  isTaskStarred,
  resolveDefaultListIdForTask,
  sanitizeListTitle,
  sanitizeTaskTitle,
} from '../../utils/taskListUtils';
import './TaskListsBoard.css';

export type BoardFilterMode = 'all' | 'starred';

export interface TaskListsBoardProps {
  searchQuery?: string;
}

/**
 * Google Tasks-inspired two-panel Multi-List Board:
 * - Left collapsible sidebar (`All tasks`, `Starred`, `Lists` accordion, `+ Create new list`)
 * - Horizontal multi-column list cards (`min-width: 310px`, `max-width: 360px`) with inline
 *   task entry, nested subtasks, star toggle, move-to-list menu, and collapsible `Completed (N)`.
 */
export default function TaskListsBoard({ searchQuery = '' }: TaskListsBoardProps) {
  const {
    tasks,
    taskLists,
    settings,
    currentDate,
    addTask,
    updateTask,
    removeTask,
    showRecycleUndoToast,
    createTaskList,
    renameTaskList,
    toggleTaskListVisibility,
    toggleTaskListRoutineReset,
    deleteCompletedInList,
    deleteTaskList,
  } = useApp();
  const { user } = useAuth();

  const isLight = settings.appearance?.theme === 'light' || settings.theme === 'light';
  const todayStr = currentDate || today();

  // Sidebar & Filter State
  const [filterMode, setFilterMode] = useState<BoardFilterMode>('all');
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const [mobileSidebarOpen, setMobileSidebarOpen] = useState(false);
  const [listsAccordionOpen, setListsAccordionOpen] = useState(true);

  // Create new list inline form
  const [creatingList, setCreatingList] = useState(false);
  const [newListTitle, setNewListTitle] = useState('');
  const [newListRoutine, setNewListRoutine] = useState(false);
  const [boardError, setBoardError] = useState<string | null>(null);

  // Per-list UI states
  const [addingTaskListId, setAddingTaskListId] = useState<string | null>(null);
  const [newTaskDrafts, setNewTaskDrafts] = useState<Record<string, string>>({});
  const addTaskInputRefs = useRef<Record<string, HTMLInputElement | null>>({});

  const [renamingListId, setRenamingListId] = useState<string | null>(null);
  const [renameListTitle, setRenameListTitle] = useState('');
  const [openListMenuId, setOpenListMenuId] = useState<string | null>(null);
  const [expandedCompletedLists, setExpandedCompletedLists] = useState<Record<string, boolean>>({});

  // Per-task UI states
  const [openTaskMenuId, setOpenTaskMenuId] = useState<string | null>(null);
  const [moveMenuTaskId, setMoveMenuTaskId] = useState<string | null>(null);
  const [editingTaskId, setEditingTaskId] = useState<string | null>(null);
  const [editingTaskTitle, setEditingTaskTitle] = useState('');

  // Per-task inline subtask add input
  const [addingSubtaskTaskId, setAddingSubtaskTaskId] = useState<string | null>(null);
  const [newSubtaskDrafts, setNewSubtaskDrafts] = useState<Record<string, string>>({});
  const addSubtaskInputRefs = useRef<Record<string, HTMLInputElement | null>>({});

  // Close menus on outside click / Escape
  useEffect(() => {
    const closeMenus = () => {
      setOpenListMenuId(null);
      setOpenTaskMenuId(null);
      setMoveMenuTaskId(null);
    };
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        closeMenus();
        setAddingTaskListId(null);
        setRenamingListId(null);
        setEditingTaskId(null);
        setAddingSubtaskTaskId(null);
        setCreatingList(false);
      }
    };
    window.addEventListener('click', closeMenus);
    window.addEventListener('keydown', handleKey);
    return () => {
      window.removeEventListener('click', closeMenus);
      window.removeEventListener('keydown', handleKey);
    };
  }, []);

  // Re-focus inline task input right after creation so rapid entry stays seamless
  useEffect(() => {
    if (addingTaskListId) {
      addTaskInputRefs.current[addingTaskListId]?.focus();
    }
  }, [addingTaskListId]);

  useEffect(() => {
    if (addingSubtaskTaskId) {
      addSubtaskInputRefs.current[addingSubtaskTaskId]?.focus();
    }
  }, [addingSubtaskTaskId]);

  const activeTasks = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return tasks.filter((t) => {
      if (t.isDeleted) return false;
      if (!q) return true;
      return (
        t.title.toLowerCase().includes(q) ||
        (t.notes || '').toLowerCase().includes(q) ||
        getEffectiveListTaskSubtasks(t, taskLists, todayStr).some((s) =>
          s.title.toLowerCase().includes(q)
        )
      );
    });
  }, [tasks, searchQuery, taskLists, todayStr]);

  const listCounts = useMemo(
    () => buildTaskListsSummaryCounts(activeTasks, taskLists, todayStr),
    [activeTasks, taskLists, todayStr]
  );

  const totalIncompleteCount = useMemo(
    () =>
      activeTasks.filter((t) => !isTaskCompletedForDate(t, taskLists, todayStr)).length,
    [activeTasks, taskLists, todayStr]
  );

  const starredIncompleteCount = useMemo(
    () =>
      activeTasks.filter(
        (t) => isTaskStarred(t) && !isTaskCompletedForDate(t, taskLists, todayStr)
      ).length,
    [activeTasks, taskLists, todayStr]
  );

  // Group tasks per listId (respecting Starred filter when active)
  const groupedByList = useMemo(() => {
    const map = new Map<string, { incomplete: Task[]; completed: Task[] }>();
    for (const l of taskLists) {
      map.set(l.id, { incomplete: [], completed: [] });
    }

    for (const task of activeTasks) {
      if (filterMode === 'starred' && !isTaskStarred(task)) continue;
      const listId = resolveDefaultListIdForTask(task, taskLists);
      if (!map.has(listId)) {
        map.set(listId, { incomplete: [], completed: [] });
      }
      const bucket = map.get(listId)!;
      if (isTaskCompletedForDate(task, taskLists, todayStr)) {
        bucket.completed.push(task);
      } else {
        bucket.incomplete.push(task);
      }
    }

    for (const bucket of map.values()) {
      bucket.incomplete.sort(
        (a, b) => (a.orderIndex ?? 0) - (b.orderIndex ?? 0) || b.createdAt.localeCompare(a.createdAt)
      );
      bucket.completed.sort((a, b) => (b.completedAt || b.updatedAt).localeCompare(a.completedAt || a.updatedAt));
    }

    return map;
  }, [activeTasks, taskLists, filterMode, todayStr]);

  const visibleLists = useMemo(() => {
    if (filterMode === 'all') {
      return taskLists.filter((l) => l.visible);
    }
    return taskLists.filter((l) => {
      const bucket = groupedByList.get(l.id);
      const hasStarredMatches =
        (bucket?.incomplete.length ?? 0) > 0 || (bucket?.completed.length ?? 0) > 0;
      return l.visible || hasStarredMatches;
    });
  }, [taskLists, filterMode, groupedByList]);

  // ── Handlers ─────────────────────────────────────────────────────────────────

  const handleCreateListSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setBoardError(null);
    const check = sanitizeListTitle(newListTitle);
    if (!check.valid) {
      setBoardError(check.error || 'List name is invalid.');
      return;
    }
    try {
      await createTaskList(check.title, { isRoutineList: newListRoutine });
      setNewListTitle('');
      setNewListRoutine(false);
      setCreatingList(false);
    } catch (err) {
      setBoardError(err instanceof Error ? err.message : 'Failed to create list.');
    }
  };

  const handleRenameListCommit = async (list: TaskList) => {
    const trimmed = renameListTitle.trim();
    if (!trimmed || trimmed === list.title) {
      setRenamingListId(null);
      return;
    }
    const check = sanitizeListTitle(trimmed);
    if (!check.valid) {
      setBoardError(check.error || 'List name is invalid.');
      return;
    }
    setRenamingListId(null);
    await renameTaskList(list.id, check.title);
  };

  const handleInlineTaskSubmit = async (list: TaskList) => {
    const draft = newTaskDrafts[list.id] || '';
    const check = sanitizeTaskTitle(draft);
    if (!check.valid) {
      if (draft.trim()) setBoardError(check.error || 'Task title is invalid.');
      return;
    }
    setBoardError(null);
    setNewTaskDrafts((prev) => ({ ...prev, [list.id]: '' }));

    await addTask({
      title: check.title,
      lifeArea: list.isRoutineList ? 'health' : 'technical',
      priority: 'medium',
      status: 'not-started',
      dueDate: todayStr,
      targetDate: todayStr,
      scheduledDate: todayStr,
      listId: list.id,
      isRoutine: Boolean(list.isRoutineList),
      isRoutineActive: list.isRoutineList ? true : undefined,
      recurring: list.isRoutineList ? 'daily' : 'none',
      starred: filterMode === 'starred',
      isStarred: filterMode === 'starred',
      subtasks: [],
    });

    // Keep the inline input focused for rapid entry
    window.requestAnimationFrame(() => {
      addTaskInputRefs.current[list.id]?.focus();
    });
  };

  const handleToggleTaskDone = async (task: Task, currentlyDone: boolean) => {
    const nowIso = new Date().toISOString();
    const routineMode = isTaskInRoutineList(task, taskLists);
    const nextDone = !currentlyDone;
    if (routineMode) {
      await updateTask({
        ...task,
        lastCompletedDate: nextDone ? todayStr : undefined,
        completedAt: nextDone ? nowIso : undefined,
        status: 'not-started',
        updatedAt: nowIso,
      });
    } else {
      await updateTask({
        ...task,
        status: nextDone ? 'completed' : 'not-started',
        completedAt: nextDone ? nowIso : undefined,
        updatedAt: nowIso,
      });
    }
    upsertTaskCompletion(user?.id || 'guest', task.id, todayStr, nextDone).catch(() => {});
  };

  const handleToggleTaskStar = async (task: Task, e: React.MouseEvent) => {
    e.stopPropagation();
    const nextStar = !isTaskStarred(task);
    await updateTask({
      ...task,
      starred: nextStar,
      isStarred: nextStar,
      updatedAt: new Date().toISOString(),
    });
  };

  const handleEditTaskCommit = async (task: Task) => {
    const check = sanitizeTaskTitle(editingTaskTitle);
    if (!check.valid) {
      setEditingTaskId(null);
      return;
    }
    setEditingTaskId(null);
    if (check.title !== task.title) {
      await updateTask({
        ...task,
        title: check.title,
        updatedAt: new Date().toISOString(),
      });
    }
  };

  const handleMoveTaskToList = async (task: Task, targetList: TaskList) => {
    setOpenTaskMenuId(null);
    setMoveMenuTaskId(null);
    await updateTask({
      ...task,
      listId: targetList.id,
      isRoutine: Boolean(targetList.isRoutineList || task.isRoutine),
      recurring: targetList.isRoutineList ? 'daily' : task.recurring || 'none',
      updatedAt: new Date().toISOString(),
    });
  };

  const handleDeleteTask = async (task: Task) => {
    setOpenTaskMenuId(null);
    await removeTask(task.id);
    showRecycleUndoToast({
      taskId: task.id,
      title: task.title,
      revertCompletion: false,
      occurrenceDate: todayStr,
    });
  };

  const handleAddInlineSubtask = async (task: Task) => {
    const raw = newSubtaskDrafts[task.id] || '';
    const check = sanitizeSubtaskTitle(raw);
    if (!check.valid) {
      if (raw.trim()) setBoardError(check.error || 'Subtask title is invalid.');
      return;
    }
    setBoardError(null);
    const result = addSubtask(task, check.title, new Date().toISOString(), todayStr);
    if (result.error) {
      setBoardError(result.error);
      return;
    }
    setNewSubtaskDrafts((prev) => ({ ...prev, [task.id]: '' }));
    await updateTask(result.task);
    window.requestAnimationFrame(() => {
      addSubtaskInputRefs.current[task.id]?.focus();
    });
  };

  const handleToggleSubtaskItem = async (task: Task, subtaskId: string) => {
    const nextTask = toggleSubtask(task, subtaskId, new Date().toISOString(), todayStr);
    await updateTask(nextTask);
  };

  const handleDeleteSubtaskItem = async (task: Task, subtaskId: string) => {
    const nextTask = deleteSubtask(task, subtaskId, new Date().toISOString(), todayStr);
    await updateTask(nextTask);
  };

  const renderTaskCardRow = (task: Task, list: TaskList, isCompletedRow: boolean) => {
    const starred = isTaskStarred(task);
    const effectiveSubs = getEffectiveListTaskSubtasks(task, taskLists, todayStr);
    const completedSubCount = effectiveSubs.filter((s) => s.completed).length;
    const isTaskMenuOpen = openTaskMenuId === task.id;
    const isSubtaskInputOpen = addingSubtaskTaskId === task.id;
    const isEditingTitle = editingTaskId === task.id;

    return (
      <div key={task.id} className="tlb-task-block">
        <div className="tlb-task-row">
          <button
            type="button"
            className={`tlb-circle-check${isCompletedRow ? ' tlb-circle-check--checked' : ''}`}
            onClick={(e) => {
              e.stopPropagation();
              void handleToggleTaskDone(task, isCompletedRow);
            }}
            aria-label={
              isCompletedRow
                ? `Mark "${task.title}" incomplete`
                : `Mark "${task.title}" complete`
            }
          >
            {isCompletedRow && <Check size={11} strokeWidth={3} />}
          </button>

          <div className="tlb-task-body">
            {isEditingTitle ? (
              <input
                type="text"
                className="tlb-inline-input"
                style={{
                  borderBottom: '1px solid var(--tlb-accent)',
                  paddingBottom: '2px',
                }}
                value={editingTaskTitle}
                autoFocus
                onChange={(e) => setEditingTaskTitle(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    e.preventDefault();
                    void handleEditTaskCommit(task);
                  } else if (e.key === 'Escape') {
                    setEditingTaskId(null);
                  }
                }}
                onBlur={() => void handleEditTaskCommit(task)}
              />
            ) : (
              <span
                className={`tlb-task-title${isCompletedRow ? ' tlb-task-title--done' : ''}`}
                onDoubleClick={() => {
                  setEditingTaskId(task.id);
                  setEditingTaskTitle(task.title);
                }}
              >
                {task.title}
              </span>
            )}

            {(task.dueDate || task.estimatedMinutes || task.duration || effectiveSubs.length > 0) && (
              <div className="tlb-task-meta">
                {task.dueDate && !list.isRoutineList && (
                  <span className="tlb-meta-chip">
                    <Calendar size={10} />
                    {formatDate(task.dueDate)}
                  </span>
                )}
                {(task.estimatedMinutes || task.duration) && (
                  <span className="tlb-meta-chip">
                    <Clock size={10} />
                    {task.estimatedMinutes || task.duration}m
                  </span>
                )}
                {effectiveSubs.length > 0 && (
                  <span className="tlb-meta-chip">
                    {completedSubCount}/{effectiveSubs.length}
                  </span>
                )}
              </div>
            )}
          </div>

          <div className={`tlb-row-actions${starred ? ' tlb-row-actions--starred' : ''}`}>
            <div className="tlb-menu-anchor">
              <button
                type="button"
                className="tlb-icon-btn"
                aria-label={`More actions for ${task.title}`}
                onClick={(e) => {
                  e.stopPropagation();
                  setOpenListMenuId(null);
                  setMoveMenuTaskId(null);
                  setOpenTaskMenuId((prev) => (prev === task.id ? null : task.id));
                }}
              >
                <MoreVertical size={14} />
              </button>

              {isTaskMenuOpen && (
                <div
                  className="tlb-popover-menu"
                  role="menu"
                  onClick={(e) => e.stopPropagation()}
                >
                  <button
                    type="button"
                    className="tlb-menu-item"
                    onClick={() => {
                      setOpenTaskMenuId(null);
                      setAddingSubtaskTaskId(task.id);
                    }}
                  >
                    <span>Add a subtask</span>
                    <ListPlus size={13} />
                  </button>

                  <button
                    type="button"
                    className="tlb-menu-item"
                    onClick={() => {
                      setOpenTaskMenuId(null);
                      setEditingTaskId(task.id);
                      setEditingTaskTitle(task.title);
                    }}
                  >
                    <span>Edit title</span>
                    <Edit3 size={13} />
                  </button>

                  <button
                    type="button"
                    className="tlb-menu-item"
                    onClick={() =>
                      setMoveMenuTaskId((prev) => (prev === task.id ? null : task.id))
                    }
                  >
                    <span>Move to another list</span>
                    <ArrowRightLeft size={13} />
                  </button>

                  {moveMenuTaskId === task.id && (
                    <div className="tlb-move-submenu">
                      {taskLists
                        .filter((dest) => dest.id !== list.id)
                        .map((dest) => (
                          <button
                            key={dest.id}
                            type="button"
                            className="tlb-menu-item"
                            onClick={() => void handleMoveTaskToList(task, dest)}
                          >
                            <span>{dest.title}</span>
                          </button>
                        ))}
                    </div>
                  )}

                  <button
                    type="button"
                    className="tlb-menu-item tlb-menu-item--danger"
                    onClick={() => void handleDeleteTask(task)}
                  >
                    <span>Delete</span>
                    <Trash2 size={13} />
                  </button>
                </div>
              )}
            </div>

            <button
              type="button"
              className={`tlb-star-btn${starred ? ' tlb-star-btn--active' : ''}`}
              onClick={(e) => void handleToggleTaskStar(task, e)}
              aria-label={starred ? `Unstar ${task.title}` : `Star ${task.title}`}
              title={starred ? 'Remove star' : 'Star task'}
            >
              <Star size={15} fill={starred ? 'currentColor' : 'none'} />
            </button>
          </div>
        </div>

        {/* Nested Subtasks + Inline Add Subtask Row */}
        {(effectiveSubs.length > 0 || isSubtaskInputOpen) && (
          <div className="tlb-subtasks-nest">
            {effectiveSubs.map((sub) => (
              <div key={sub.id} className="tlb-subtask-row">
                <button
                  type="button"
                  className={`tlb-circle-check tlb-circle-check--sm${
                    sub.completed ? ' tlb-circle-check--checked' : ''
                  }`}
                  onClick={() => void handleToggleSubtaskItem(task, sub.id)}
                  aria-label={
                    sub.completed
                      ? `Mark subtask "${sub.title}" incomplete`
                      : `Mark subtask "${sub.title}" complete`
                  }
                >
                  {sub.completed && <Check size={9} strokeWidth={3} />}
                </button>
                <span
                  className={`tlb-subtask-title${sub.completed ? ' tlb-subtask-title--done' : ''}`}
                >
                  {sub.title}
                </span>
                <button
                  type="button"
                  className="tlb-subtask-del"
                  aria-label={`Delete subtask ${sub.title}`}
                  onClick={() => void handleDeleteSubtaskItem(task, sub.id)}
                >
                  <X size={12} />
                </button>
              </div>
            ))}

            {isSubtaskInputOpen && (
              <div className="tlb-inline-input-row" style={{ marginTop: '4px' }}>
                <input
                  ref={(el) => {
                    addSubtaskInputRefs.current[task.id] = el;
                  }}
                  type="text"
                  className="tlb-inline-input"
                  placeholder="Add a subtask... (Enter)"
                  value={newSubtaskDrafts[task.id] || ''}
                  onChange={(e) =>
                    setNewSubtaskDrafts((prev) => ({ ...prev, [task.id]: e.target.value }))
                  }
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      e.preventDefault();
                      void handleAddInlineSubtask(task);
                    } else if (e.key === 'Escape') {
                      setAddingSubtaskTaskId(null);
                    }
                  }}
                />
                <button
                  type="button"
                  className="tlb-icon-btn"
                  aria-label="Close subtask entry"
                  onClick={() => setAddingSubtaskTaskId(null)}
                >
                  <X size={13} />
                </button>
              </div>
            )}
          </div>
        )}
      </div>
    );
  };

  return (
    <div className={`tlb-root${isLight ? ' tlb-light' : ''}`}>
      {/* Left Collapsible Lists Sidebar */}
      <aside
        className={`tlb-sidebar${sidebarCollapsed ? ' tlb-sidebar--collapsed' : ''}${
          !mobileSidebarOpen ? ' tlb-sidebar--mobile-hidden' : ''
        }`}
        aria-label="Task lists sidebar"
      >
        <div className="tlb-sidebar-top">
          {!sidebarCollapsed && <span className="tlb-sidebar-title">Lists Board</span>}
          <button
            type="button"
            className="tlb-icon-btn"
            onClick={() => setSidebarCollapsed((c) => !c)}
            aria-label={sidebarCollapsed ? 'Expand lists sidebar' : 'Collapse lists sidebar'}
            title={sidebarCollapsed ? 'Expand sidebar' : 'Collapse sidebar'}
          >
            {sidebarCollapsed ? <ChevronRight size={16} /> : <ChevronLeft size={16} />}
          </button>
        </div>

        {!sidebarCollapsed && (
          <>
            <div className="tlb-nav-filters">
              <button
                type="button"
                className={`tlb-filter-pill${filterMode === 'all' ? ' tlb-filter-pill--active' : ''}`}
                onClick={() => setFilterMode('all')}
              >
                <span className="tlb-filter-pill-left">
                  <CheckCircle2 size={15} />
                  <span>All tasks</span>
                </span>
                <span className="tlb-count-badge">{totalIncompleteCount}</span>
              </button>

              <button
                type="button"
                className={`tlb-filter-pill${
                  filterMode === 'starred' ? ' tlb-filter-pill--active' : ''
                }`}
                onClick={() => setFilterMode('starred')}
              >
                <span className="tlb-filter-pill-left">
                  <Star size={15} />
                  <span>Starred</span>
                </span>
                <span className="tlb-count-badge">{starredIncompleteCount}</span>
              </button>
            </div>

            <div className="tlb-lists-section">
              <button
                type="button"
                className="tlb-lists-accordion-btn"
                onClick={() => setListsAccordionOpen((v) => !v)}
                aria-expanded={listsAccordionOpen}
              >
                <span>Lists</span>
                {listsAccordionOpen ? <ChevronDown size={14} /> : <ChevronRight size={14} />}
              </button>

              {listsAccordionOpen && (
                <div className="tlb-lists-items">
                  {taskLists.map((list) => {
                    const count = listCounts[list.id]?.incomplete ?? 0;
                    return (
                      <label key={list.id} className="tlb-list-check-row">
                        <span className="tlb-list-check-label">
                          <input
                            type="checkbox"
                            className="tlb-list-checkbox"
                            checked={list.visible}
                            onChange={() => void toggleTaskListVisibility(list.id)}
                          />
                          <span className="tlb-list-check-title">{list.title}</span>
                          {list.isRoutineList && (
                            <Repeat size={11} style={{ color: 'var(--tlb-routine)', flexShrink: 0 }} />
                          )}
                        </span>
                        <span className="tlb-count-badge">{count}</span>
                      </label>
                    );
                  })}
                </div>
              )}

              {creatingList ? (
                <form className="tlb-create-list-form" onSubmit={(e) => void handleCreateListSubmit(e)}>
                  <input
                    type="text"
                    className="tlb-inline-input"
                    placeholder="New list name..."
                    value={newListTitle}
                    autoFocus
                    onChange={(e) => setNewListTitle(e.target.value)}
                  />
                  <label
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      gap: '6px',
                      fontSize: '0.74rem',
                      color: 'var(--tlb-text-muted)',
                      cursor: 'pointer',
                    }}
                  >
                    <input
                      type="checkbox"
                      checked={newListRoutine}
                      onChange={(e) => setNewListRoutine(e.target.checked)}
                    />
                    <span>Daily Auto-Reset list</span>
                  </label>
                  <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '6px' }}>
                    <button
                      type="button"
                      className="tlb-icon-btn"
                      style={{ fontSize: '0.74rem', padding: '4px 8px' }}
                      onClick={() => {
                        setCreatingList(false);
                        setNewListTitle('');
                        setBoardError(null);
                      }}
                    >
                      Cancel
                    </button>
                    <button
                      type="submit"
                      style={{
                        background: 'var(--tlb-accent)',
                        color: isLight ? '#ffffff' : '#131314',
                        border: 'none',
                        borderRadius: '8px',
                        padding: '4px 10px',
                        fontSize: '0.74rem',
                        fontWeight: 700,
                        cursor: 'pointer',
                      }}
                    >
                      Create
                    </button>
                  </div>
                </form>
              ) : (
                <button
                  type="button"
                  className="tlb-create-list-btn"
                  onClick={() => {
                    setBoardError(null);
                    setCreatingList(true);
                  }}
                >
                  <Plus size={15} />
                  <span>Create new list</span>
                </button>
              )}
            </div>
          </>
        )}
      </aside>

      {/* Right Multi-Column Cards Area */}
      <div className="tlb-board-main">
        <div className="tlb-board-mobile-bar">
          <button
            type="button"
            className="tlb-filter-pill"
            style={{ width: 'auto', padding: '6px 12px', background: 'var(--tlb-card)' }}
            onClick={() => setMobileSidebarOpen((v) => !v)}
          >
            <span className="tlb-filter-pill-left">
              <PanelLeft size={15} />
              <span>{mobileSidebarOpen ? 'Hide Lists' : 'Show Lists & Filters'}</span>
            </span>
          </button>
        </div>

        {boardError && (
          <div
            role="alert"
            style={{
              padding: '8px 12px',
              borderRadius: '10px',
              background: 'rgba(242, 139, 130, 0.14)',
              border: '1px solid rgba(242, 139, 130, 0.35)',
              color: 'var(--tlb-danger)',
              fontSize: '0.78rem',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
            }}
          >
            <span>{boardError}</span>
            <button type="button" className="tlb-icon-btn" onClick={() => setBoardError(null)}>
              <X size={13} />
            </button>
          </div>
        )}

        <div
          className={`tlb-cards-viewport${
            visibleLists.length <= 3 ? ' tlb-cards-viewport--grid' : ''
          }`}
        >
          {visibleLists.length === 0 ? (
            <div className="tlb-empty-state">
              All lists are currently hidden. Enable a list in the left sidebar or create a new one.
            </div>
          ) : (
            visibleLists.map((list) => {
              const group = groupedByList.get(list.id) || { incomplete: [], completed: [] };
              const isAddingHere = addingTaskListId === list.id;
              const isRenamingHere = renamingListId === list.id;
              const isListMenuOpen = openListMenuId === list.id;
              const isCompletedExpanded = Boolean(expandedCompletedLists[list.id]);

              return (
                <section
                  key={list.id}
                  className="tlb-card"
                  aria-label={`List: ${list.title}`}
                >
                  {/* Card Header */}
                  <div className="tlb-card-header">
                    <div className="tlb-card-title-group">
                      {isRenamingHere ? (
                        <input
                          type="text"
                          className="tlb-inline-input"
                          style={{
                            fontSize: '1rem',
                            fontWeight: 700,
                            borderBottom: '1px solid var(--tlb-accent)',
                          }}
                          value={renameListTitle}
                          autoFocus
                          onChange={(e) => setRenameListTitle(e.target.value)}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter') {
                              e.preventDefault();
                              void handleRenameListCommit(list);
                            } else if (e.key === 'Escape') {
                              setRenamingListId(null);
                            }
                          }}
                          onBlur={() => void handleRenameListCommit(list)}
                        />
                      ) : (
                        <h3 className="tlb-card-title" title={list.title}>
                          {list.title}
                        </h3>
                      )}

                      {list.isRoutineList && (
                        <span className="tlb-daily-badge" title="Resets automatically each day">
                          Daily
                        </span>
                      )}
                    </div>

                    <div className="tlb-menu-anchor">
                      <button
                        type="button"
                        className="tlb-icon-btn"
                        aria-label={`List options for ${list.title}`}
                        onClick={(e) => {
                          e.stopPropagation();
                          setOpenTaskMenuId(null);
                          setOpenListMenuId((prev) => (prev === list.id ? null : list.id));
                        }}
                      >
                        <MoreVertical size={16} />
                      </button>

                      {isListMenuOpen && (
                        <div
                          className="tlb-popover-menu"
                          role="menu"
                          onClick={(e) => e.stopPropagation()}
                        >
                          <button
                            type="button"
                            className="tlb-menu-item"
                            onClick={() => {
                              setOpenListMenuId(null);
                              setRenamingListId(list.id);
                              setRenameListTitle(list.title);
                            }}
                          >
                            <span>Rename list</span>
                            <Edit3 size={13} />
                          </button>

                          <button
                            type="button"
                            className="tlb-menu-item"
                            onClick={() => {
                              setOpenListMenuId(null);
                              void toggleTaskListRoutineReset(list.id);
                            }}
                          >
                            <span>
                              {list.isRoutineList
                                ? 'Disable Daily Auto-Reset'
                                : 'Toggle Daily Auto-Reset'}
                            </span>
                            <Repeat size={13} />
                          </button>

                          <button
                            type="button"
                            className="tlb-menu-item"
                            disabled={group.completed.length === 0}
                            onClick={() => {
                              setOpenListMenuId(null);
                              void deleteCompletedInList(list.id, todayStr);
                            }}
                          >
                            <span>Delete completed ({group.completed.length})</span>
                            <Trash2 size={13} />
                          </button>

                          <button
                            type="button"
                            className="tlb-menu-item tlb-menu-item--danger"
                            disabled={taskLists.length <= 1 || list.id === DEFAULT_MY_TASKS_LIST_ID}
                            title={
                              list.id === DEFAULT_MY_TASKS_LIST_ID
                                ? 'Default My Tasks list cannot be deleted'
                                : 'Delete list (tasks move safely to My Tasks)'
                            }
                            onClick={() => {
                              setOpenListMenuId(null);
                              void deleteTaskList(list.id);
                            }}
                          >
                            <span>Delete list</span>
                            <Trash2 size={13} />
                          </button>
                        </div>
                      )}
                    </div>
                  </div>

                  {/* Inline Add a task trigger / input */}
                  {isAddingHere ? (
                    <div className="tlb-inline-input-row">
                      <span className="tlb-circle-check" aria-hidden="true" />
                      <input
                        ref={(el) => {
                          addTaskInputRefs.current[list.id] = el;
                        }}
                        type="text"
                        className="tlb-inline-input"
                        placeholder="Title (Press Enter to add)"
                        aria-label={`Add a task to ${list.title}`}
                        value={newTaskDrafts[list.id] || ''}
                        onChange={(e) =>
                          setNewTaskDrafts((prev) => ({ ...prev, [list.id]: e.target.value }))
                        }
                        onKeyDown={(e) => {
                          if (e.key === 'Enter') {
                            e.preventDefault();
                            void handleInlineTaskSubmit(list);
                          } else if (e.key === 'Escape') {
                            setAddingTaskListId(null);
                          }
                        }}
                      />
                      <button
                        type="button"
                        className="tlb-icon-btn"
                        aria-label="Close add task input"
                        onClick={() => setAddingTaskListId(null)}
                      >
                        <X size={13} />
                      </button>
                    </div>
                  ) : (
                    <button
                      type="button"
                      className="tlb-add-task-trigger"
                      onClick={() => setAddingTaskListId(list.id)}
                    >
                      <Plus size={16} />
                      <span>Add a task</span>
                    </button>
                  )}

                  {/* Active Tasks */}
                  <div className="tlb-task-list">
                    {group.incomplete.length === 0 ? (
                      <div
                        style={{
                          padding: '10px 8px',
                          fontSize: '0.78rem',
                          color: 'var(--tlb-text-muted)',
                        }}
                      >
                        {filterMode === 'starred'
                          ? 'No starred tasks in this list.'
                          : 'No active tasks yet.'}
                      </div>
                    ) : (
                      group.incomplete.map((task) => renderTaskCardRow(task, list, false))
                    )}
                  </div>

                  {/* Collapsible Completed (N) Footer */}
                  {group.completed.length > 0 && (
                    <div className="tlb-completed-footer">
                      <button
                        type="button"
                        className="tlb-completed-toggle"
                        aria-expanded={isCompletedExpanded}
                        onClick={() =>
                          setExpandedCompletedLists((prev) => ({
                            ...prev,
                            [list.id]: !prev[list.id],
                          }))
                        }
                      >
                        {isCompletedExpanded ? (
                          <ChevronDown size={14} />
                        ) : (
                          <ChevronRight size={14} />
                        )}
                        <span>Completed ({group.completed.length})</span>
                      </button>

                      {isCompletedExpanded && (
                        <div className="tlb-task-list" style={{ marginTop: '4px' }}>
                          {list.isRoutineList && (
                            <div
                              style={{
                                fontSize: '0.7rem',
                                color: 'var(--tlb-text-muted)',
                                padding: '2px 8px 4px',
                              }}
                            >
                              Resets automatically tomorrow ({todayStr})
                            </div>
                          )}
                          {group.completed.map((task) => renderTaskCardRow(task, list, true))}
                        </div>
                      )}
                    </div>
                  )}
                </section>
              );
            })
          )}
        </div>
      </div>
    </div>
  );
}
