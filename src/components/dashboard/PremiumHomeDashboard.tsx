import { EventHighlights } from '../../events/EventsContext';
// Life OS — Premium Home Productivity Dashboard
// Streamlined layout: Today's Missions on the left, Quick Actions, Calendar,
// Upcoming Tasks, and Recent Activity on the right.

import React, { useState, useEffect, useMemo, useCallback } from 'react';
import RecycleBinPopover from './RecycleBinPopover';
import {
  getCompletedSection,
  getEligibleBulkCompleteOccurrences,
  executeBulkComplete,
  undoBulkComplete,
} from '../../utils/bulkCompleteUtils';
import SortButton from '../ui/SortButton';
import {
  TASK_SORT_OPTIONS,
  loadSortPreference,
  saveSortPreference,
  type TaskSortOption,
} from '../../utils/sortUtils';
import {
  ChevronLeft,
  ChevronRight,
  Calendar as CalendarIcon,
  CheckCircle2,
  CheckCheck,
  Circle,
  Clock,
  Star,
  Plus,
  ArrowRight,
  Check,
  Edit3,
  Sparkles,
  RotateCcw,
  Trash2,
  MoreVertical,
  Target,
  Timer,
  X,
  GripVertical,
} from 'lucide-react';
import FocusModeOverlay from '../focus/FocusModeOverlay';
import {
  format,
  parseISO,
  startOfWeek,
  endOfWeek,
  startOfMonth,
  endOfMonth,
  eachDayOfInterval,
  isSameDay,
  isSameMonth,
  addMonths,
  subMonths,
  subDays,
} from 'date-fns';
import { useDailyExecution } from '../../hooks/useDailyExecution';
import { useEscapeKey } from '../../hooks/useEscapeKey';
import { useApp } from '../../context/AppContext';
import { useAuth } from '../../context/AuthContext';
import { today, getGreeting, formatTime } from '../../utils/dates';
import { ALL_CHARACTERS } from '../../data/animeCharacters';
import { runAiPrompt } from '../../services/aiService';
import type { Task, DailyTaskOccurrence, DailyTaskCompletion, TaskPriority } from '../../types';
import FloatingTimePicker, { type TimePickerResult } from '../common/FloatingTimePicker';
import EmptyStateCard from '../common/EmptyStateCard';
import MobileTaskActionMenu from '../tasks/MobileTaskActionMenu';
import { getCompactCategoryIcon } from '../tasks/taskCategoryIcon';
import TaskEditModal from '../taskBuilder/TaskEditModal';
import SubtaskDrawer, { SubtaskTogglePill } from '../tasks/SubtaskDrawer';
import { getSubtaskProgress } from '../../utils/subtaskUtils';

// ─── Theme & Styling Constants ───────────────────────────────────────────────

// Category Tag Colors using readable contrast across light and dark themes
const CATEGORY_COLORS: Record<string, { bg: string; color: string; border: string }> = {
  habit: { bg: 'var(--success-soft)', color: 'var(--success)', border: 'var(--success-border)' },
  health: { bg: 'var(--success-soft)', color: 'var(--success)', border: 'var(--success-border)' },
  study: { bg: 'var(--accent-soft)', color: 'var(--accent)', border: 'var(--accent-border)' },
  work: { bg: 'var(--info-soft)', color: 'var(--info)', border: 'var(--info-border)' },
  career: { bg: 'var(--warning-soft)', color: 'var(--warning)', border: 'var(--warning-border)' },
  technical: { bg: 'var(--accent-soft)', color: 'var(--accent)', border: 'var(--accent-border)' },
  personal: { bg: 'var(--accent-soft)', color: 'var(--accent)', border: 'var(--accent-border)' },
  default: { bg: 'var(--accent-soft)', color: 'var(--accent)', border: 'var(--accent-border)' },
};

function getCategoryBadge(area?: string) {
  const key = (area || 'default').toLowerCase();
  return CATEGORY_COLORS[key] || CATEGORY_COLORS.default;
}

interface PremiumHomeDashboardProps {
  onNavigateSection?: (section: string) => void;
  onOpenQuickCapture?: () => void;
  onOpenSearch?: () => void;
  onOpenTaskBuilder?: () => void;
}

export default function PremiumHomeDashboard({
  onNavigateSection,
  onOpenQuickCapture,
  onOpenSearch: _onOpenSearch,
  onOpenTaskBuilder: _onOpenTaskBuilder,
}: PremiumHomeDashboardProps) {
  const { user } = useAuth();
  const {
    tasks,
    deletedTasks,
    settings,
    updateTask,
    reorderTasks,
    addTask,
    removeTask,
    restoreTask,
    permanentDeleteTask,
    emptyRecycleBin,
  } = useApp();

  const isLight = settings.theme === 'light' || settings.appearance?.theme === 'light';

  const glassCardStyle: React.CSSProperties = useMemo(() => ({
    background: 'var(--bg-surface)',
    borderRadius: 'var(--radius-lg)',
    border: '1px solid var(--border)',
    boxShadow: 'var(--shadow-sm)',
    padding: 'var(--space-5)',
    position: 'relative',
    overflow: 'hidden',
  }), []);

  // Selected date state (defaults to today)
  const [selectedDate, setSelectedDate] = useState<string>(today());
  const [calendarMonth, setCalendarMonth] = useState<Date>(() => parseISO(today()));

  // Today's Missions Filter ('all' | 'pending' | 'completed')
  const [missionsFilter] = useState<'all' | 'pending' | 'completed'>('all');


  // Floating time picker popover state
  const [timePickerTask, setTimePickerTask] = useState<DailyTaskOccurrence | Task | null>(null);
  const [timePickerAnchor, setTimePickerAnchor] = useState<HTMLElement | null>(null);

  const [toastMessage, setToastMessage] = useState<string | null>(null);
  const [aiFocusText, setAiFocusText] = useState<string | null>(null);
  const [aiFocusLoading, setAiFocusLoading] = useState(false);
  const [aiFocusError, setAiFocusError] = useState<string | null>(null);
  const [routineEditor, setRoutineEditor] = useState<{
    mode: 'add' | 'edit';
    task?: Task;
    title: string;
    startTime: string;
    lifeArea: string;
    notes: string;
    isRoutineActive: boolean;
  } | null>(null);

  useEscapeKey(Boolean(routineEditor), () => setRoutineEditor(null));
  const [isMobileView, setIsMobileView] = useState(() =>
    typeof window !== 'undefined' ? window.matchMedia('(max-width: 767px)').matches : false
  );
  const [missionMenuTask, setMissionMenuTask] = useState<Task | null>(null);
  const [missionMenuAnchorRect, setMissionMenuAnchorRect] = useState<DOMRect | null>(null);
  const [editingMissionTask, setEditingMissionTask] = useState<Task | null>(null);
  const [expandedSubtaskIds, setExpandedSubtaskIds] = useState<Set<string>>(new Set());
  const [draggedMissionId, setDraggedMissionId] = useState<string | null>(null);
  const [dropBeforeMissionId, setDropBeforeMissionId] = useState<string | null>(null);
  const toggleSubtaskDrawer = useCallback((taskId: string) => {
    setExpandedSubtaskIds((prev) => {
      const next = new Set(prev);
      if (next.has(taskId)) next.delete(taskId);
      else next.add(taskId);
      return next;
    });
  }, []);

  useEffect(() => {
    const mobileMedia = window.matchMedia('(max-width: 767px)');
    const apply = () => setIsMobileView(mobileMedia.matches);
    apply();
    mobileMedia.addEventListener('change', apply);
    return () => mobileMedia.removeEventListener('change', apply);
  }, []);

  // Daily Execution engine hook for the selected date
  const { occurrences, toggleCompletion, completions } = useDailyExecution(selectedDate);
  const eligiblePendingOccurrences = useMemo(
    () => getEligibleBulkCompleteOccurrences(occurrences),
    [occurrences]
  );
  const [bulkConfirmOpen, setBulkConfirmOpen] = useState(false);
  const [bulkLoading, setBulkLoading] = useState(false);
  const [lastBulkCompleted, setLastBulkCompleted] = useState<typeof eligiblePendingOccurrences>([]);
  const [isRecycleBinOpen, setIsRecycleBinOpen] = useState(false);
  const recycleBtnRef = React.useRef<HTMLButtonElement | null>(null);
  const [focusTask, setFocusTask] = useState<Task | null>(null);
  const [expandedMissionId, setExpandedMissionId] = useState<string | null>(null);
  const [missionsSortBy, setMissionsSortBy] = useState<TaskSortOption>(() =>
    loadSortPreference('dashboard_missions', 'created_desc', TASK_SORT_OPTIONS.map((o) => o.value))
  );
  const handleMissionsSortChange = (next: TaskSortOption) => {
    setMissionsSortBy(next);
    saveSortPreference('dashboard_missions', next);
  };

  const handleConfirmBulkComplete = async () => {
    if (bulkLoading || eligiblePendingOccurrences.length === 0) return;
    setBulkLoading(true);
    setBulkConfirmOpen(false);
    try {
      const { succeeded, failed } = await executeBulkComplete(
        eligiblePendingOccurrences,
        toggleCompletion,
        removeTask
      );
      if (succeeded.length > 0) {
        setLastBulkCompleted(succeeded);
        showToast(
          failed.length > 0
            ? `${succeeded.length} tasks completed (${failed.length} failed).`
            : `${succeeded.length} ${succeeded.length === 1 ? 'task' : 'tasks'} completed successfully.`
        );
      } else if (failed.length > 0) {
        showToast('Failed to complete tasks. Please try again.');
      }
    } finally {
      setBulkLoading(false);
    }
  };

  const handleUndoBulkComplete = async () => {
    if (bulkLoading || lastBulkCompleted.length === 0) return;
    setBulkLoading(true);
    try {
      const { succeeded } = await undoBulkComplete(lastBulkCompleted, toggleCompletion);
      setLastBulkCompleted([]);
      if (succeeded.length > 0) {
        showToast(`Restored ${succeeded.length} ${succeeded.length === 1 ? 'task' : 'tasks'}.`);
      }
    } finally {
      setBulkLoading(false);
    }
  };

  const handleCompleteMission = useCallback(
    async (taskId: string, isCurrentlyDone: boolean) => {
      // Completion is a reversible state, not a delete. `toggleCompletion`
      // persists status/completedAt and retains subtasks unchanged.
      await toggleCompletion(taskId, isCurrentlyDone);
    },
    [toggleCompletion]
  );

  const handleSaveRoutineEditor = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!routineEditor || !routineEditor.title.trim()) return;
    const now = new Date().toISOString();
    if (routineEditor.mode === 'edit' && routineEditor.task) {
      await updateTask({
        ...routineEditor.task,
        title: routineEditor.title.trim(),
        startTime: routineEditor.startTime || undefined,
        plannedStartTime: routineEditor.startTime || undefined,
        lifeArea: routineEditor.lifeArea || 'technical',
        notes: routineEditor.notes.trim() || undefined,
        isRoutine: true,
        recurring:
          routineEditor.task.recurring && routineEditor.task.recurring !== 'none'
            ? routineEditor.task.recurring
            : 'daily',
        isRoutineActive: routineEditor.isRoutineActive,
        updatedAt: now,
      });
      showToast('Routine updated');
    } else {
      await addTask({
        title: routineEditor.title.trim(),
        lifeArea: routineEditor.lifeArea || 'health',
        priority: 'medium',
        dueDate: selectedDate,
        targetDate: selectedDate,
        scheduledDate: selectedDate,
        startTime: routineEditor.startTime || undefined,
        plannedStartTime: routineEditor.startTime || undefined,
        notes: routineEditor.notes.trim() || undefined,
        recurring: 'daily',
        isRoutine: true,
        isRoutineActive: routineEditor.isRoutineActive,
        lastResetDate: selectedDate,
        status: 'not-started',
      });
      showToast('Daily routine added');
    }
    setRoutineEditor(null);
  };

  // Live digital clock (updates every second)
  const [nowTime, setNowTime] = useState<Date>(() => new Date());
  useEffect(() => {
    const timer = setInterval(() => setNowTime(new Date()), 1000);
    return () => clearInterval(timer);
  }, []);

  // Active user name and greeting
  const greeting = useMemo(() => getGreeting(), []);
  const userName = useMemo(() => {
    return settings.displayName || user?.user_metadata?.full_name || user?.email?.split('@')[0] || 'Sastivelan';
  }, [settings.displayName, user]);

  // Active user avatar (custom Settings avatar -> companion fallback)
  const activeAvatar = useMemo(() => {
    if (settings.avatarUrl) return settings.avatarUrl;
    if (settings.profileAvatar) return settings.profileAvatar;
    const charId = settings.personalization?.activeCharacterId || 'nami';
    const found = ALL_CHARACTERS.find((c) => c.id === charId);
    return (
      found?.avatarUrl ||
      found?.artworkUrl ||
      'https://images.unsplash.com/photo-1578632767115-351597cf2477?w=150&auto=format&fit=crop&q=80'
    );
  }, [settings.avatarUrl, settings.profileAvatar, settings.personalization?.activeCharacterId]);

  // Toast feedback helper
  const showToast = useCallback((msg: string) => {
    setToastMessage(msg);
    setTimeout(() => setToastMessage(null), 2500);
  }, []);

  // ─── OVERDUE TASKS & ACTIVE MISSIONS MERGE ─────────────────────────────────

  // Fast lookup of per-task completion status for selectedDate
  const completionMap = useMemo(() => {
    const map = new Map<string, boolean>();
    for (const c of completions) {
      if (c.occurrenceDate.slice(0, 10) === selectedDate) {
        map.set(c.taskId, c.isCompleted);
      }
    }
    return map;
  }, [completions, selectedDate]);

  // Overdue tasks from previous days to avoid hidden tasks
  const overdueTasks = useMemo(() => {
    return tasks.filter((t) => {
      if (t.isDeleted) return false;
      if (t.isRoutine || (t.recurring && t.recurring !== 'none')) return false;
      const taskDate = (t.scheduledDate || t.targetDate || t.dueDate || '').slice(0, 10);
      if (!taskDate || taskDate >= selectedDate) return false;

      // Pending tasks from earlier dates
      if (t.status !== 'completed' && t.status !== 'rescheduled') return true;

      // Overdue tasks that were marked completed on selectedDate
      if (completionMap.get(t.id) === true) return true;
      if (t.completedAt) {
        try {
          if (format(parseISO(t.completedAt), 'yyyy-MM-dd') === selectedDate) return true;
        } catch {
          if (t.completedAt.slice(0, 10) === selectedDate) return true;
        }
      }

      return false;
    });
  }, [tasks, selectedDate, completionMap]);

  // Fast lookup set of overdue task IDs
  const overdueTaskIdSet = useMemo(() => {
    return new Set(overdueTasks.map((t) => t.id));
  }, [overdueTasks]);

  // All missions for selected date:
  // When viewing today, automatically include any pending overdue missions from previous days
  // so the user never sees an empty "0 of 0 completed" when there are pending missions waiting!
  const allMissions = useMemo(() => {
    if (selectedDate === today() && overdueTasks.length > 0) {
      const occurrenceTaskIds = new Set(occurrences.map((o) => o.taskId));
      const overdueOccurrences: DailyTaskOccurrence[] = overdueTasks
        .filter((t) => !occurrenceTaskIds.has(t.id))
        .map((t) => {
          const isDone = completionMap.has(t.id)
            ? completionMap.get(t.id)!
            : t.status === 'completed';

          return {
            taskId: t.id,
            title: t.title,
            lifeArea: t.lifeArea,
            priority: t.priority,
            recurring: t.recurring,
            startTime: t.startTime,
            endTime: t.endTime,
            estimatedMinutes: t.estimatedMinutes,
            notes: t.notes,
            projectId: t.projectId,
            occurrenceDate: selectedDate,
            isCompleted: isDone,
            completedAt: t.completedAt,
            originalTask: t,
          };
        });
      return [...occurrences, ...overdueOccurrences];
    }
    return occurrences;
  }, [occurrences, overdueTasks, selectedDate, completionMap]);

  // ─── TODAY'S MISSIONS LIST & FILTERS ───────────────────────────────────────

  const filteredMissions = useMemo(() => {
    const matching =
      missionsFilter === 'completed'
        ? allMissions.filter((o) => o.isCompleted)
        : missionsFilter === 'pending'
          ? allMissions.filter((o) => !o.isCompleted)
          : allMissions;
    // Active missions always lead with newest first; completed work settles
    // beneath them in most-recently-completed order.
    const active = matching
      .filter((o) => !o.isCompleted)
      .sort((a, b) => (b.originalTask?.createdAt || '').localeCompare(a.originalTask?.createdAt || ''));
    const completed = matching
      .filter((o) => o.isCompleted)
      .sort((a, b) => (b.completedAt || '').localeCompare(a.completedAt || ''));
    return [...active, ...completed];
  }, [allMissions, missionsFilter, missionsSortBy]);

  // filteredMissions includes overdue tasks finished today as well as today's schedule.
  const { count: completedCount, removableIds } = useMemo(
    () => getCompletedSection(filteredMissions),
    [filteredMissions]
  );

  const handleMoveCompletedToRecycle = async () => {
    if (bulkLoading || !removableIds.length) return;
    setBulkLoading(true);
    try {
      const results = await Promise.allSettled(removableIds.map((id) => removeTask(id)));
      const moved = results.filter((result) => result.status === 'fulfilled').length;
      if (moved < removableIds.length) {
        showToast(`Moved ${moved} of ${removableIds.length} tasks to Recycle Bin. Retry the remaining tasks.`);
      } else {
        showToast(`Moved ${moved} completed ${moved === 1 ? 'task' : 'tasks'} to Recycle Bin.`);
      }
    } finally {
      setBulkLoading(false);
    }
  };

  const moveMission = useCallback(async (sourceId: string, targetId: string) => {
    if (sourceId === targetId) return;
    const active = filteredMissions.filter((mission) => !mission.isCompleted && mission.originalTask);
    const from = active.findIndex((mission) => mission.taskId === sourceId);
    const to = active.findIndex((mission) => mission.taskId === targetId);
    if (from < 0 || to < 0) return;
    const next = [...active];
    const [moved] = next.splice(from, 1);
    next.splice(to, 0, moved);
    await reorderTasks(next.map((mission, index) => ({ id: mission.taskId, orderIndex: index, order: index })));
  }, [filteredMissions, reorderTasks]);

  const moveMissionByKeyboard = (missionId: string, direction: -1 | 1) => {
    const active = filteredMissions.filter((mission) => !mission.isCompleted && mission.originalTask);
    const index = active.findIndex((mission) => mission.taskId === missionId);
    const target = active[index + direction];
    if (target) void moveMission(missionId, target.taskId);
  };

  // ─── CACHED COMPLETIONS FOR CALENDAR DOT INDICATORS ────────────────────────
  const [allCompletions, setAllCompletions] = useState<DailyTaskCompletion[]>([]);

  useEffect(() => {
    try {
      const raw = localStorage.getItem('lifeos.daily_task_completions.v1');
      if (raw) {
        setAllCompletions(JSON.parse(raw));
      }
    } catch { }
  }, [occurrences]);

  // ─── COMPACT MONTHLY CALENDAR WIDGET ───────────────────────────────────────

  const calendarDays = useMemo(() => {
    const start = startOfWeek(startOfMonth(calendarMonth), { weekStartsOn: 0 });
    const end = endOfWeek(endOfMonth(calendarMonth), { weekStartsOn: 0 });
    return eachDayOfInterval({ start, end });
  }, [calendarMonth]);

  // Map of date strings that have tasks or completed tasks for calendar dot indicators
  const dateTaskIndicators = useMemo(() => {
    const hasTasks = new Set<string>();
    const hasCompleted = new Set<string>();

    for (const t of tasks) {
      if (t.isDeleted) continue;
      const d = (t.scheduledDate || t.targetDate || t.dueDate || '').slice(0, 10);
      if (d) {
        hasTasks.add(d);
        if (t.status === 'completed') {
          hasCompleted.add(d);
        }
      }
    }

    for (const c of allCompletions) {
      if (c.isCompleted) {
        hasCompleted.add(c.occurrenceDate.slice(0, 10));
      }
    }

    return { hasTasks, hasCompleted };
  }, [tasks, allCompletions]);

  // ─── UPCOMING TASKS ────────────────────────────────────────────────────────

  const upcomingTasks = useMemo(() => {
    return tasks
      .filter((t) => {
        if (t.isDeleted || t.status === 'completed') return false;
        if (t.isRoutine || (t.recurring && t.recurring !== 'none')) return false;
        const taskDate = (t.scheduledDate || t.targetDate || t.dueDate || '').slice(0, 10);
        return taskDate > selectedDate;
      })
      .sort((a, b) => {
        const da = (a.scheduledDate || a.targetDate || a.dueDate || '').slice(0, 10);
        const db = (b.scheduledDate || b.targetDate || b.dueDate || '').slice(0, 10);
        return da.localeCompare(db);
      })
      .slice(0, 4);
  }, [tasks, selectedDate]);

  // ─── RECENT ACTIVITY FEED ──────────────────────────────────────────────────

  const recentActivities = useMemo(() => {
    type ActivityItem = {
      id: string;
      action: 'completed' | 'added' | 'updated';
      title: string;
      timestamp: string;
      timeDisplay: string;
      color: string;
      icon: React.ReactNode;
    };

    const items: ActivityItem[] = [];

    // Completed tasks
    for (const t of tasks) {
      if (t.completedAt) {
        items.push({
          id: `comp-${t.id}`,
          action: 'completed',
          title: t.title,
          timestamp: t.completedAt,
          timeDisplay: formatRelativeTime(t.completedAt),
          color: '#10b981',
          icon: <Check size={13} color="#10b981" />,
        });
      }
    }

    // Recently added tasks
    for (const t of tasks) {
      if (t.createdAt && t.createdAt !== t.completedAt) {
        items.push({
          id: `add-${t.id}`,
          action: 'added',
          title: t.title,
          timestamp: t.createdAt,
          timeDisplay: formatRelativeTime(t.createdAt),
          color: '#c084fc',
          icon: <Plus size={13} color="#c084fc" />,
        });
      }
    }

    // Recently updated tasks
    for (const t of tasks) {
      if (t.updatedAt && t.updatedAt !== t.createdAt && t.updatedAt !== t.completedAt) {
        items.push({
          id: `upd-${t.id}`,
          action: 'updated',
          title: t.title,
          timestamp: t.updatedAt,
          timeDisplay: formatRelativeTime(t.updatedAt),
          color: '#38bdf8',
          icon: <Edit3 size={13} color="#38bdf8" />,
        });
      }
    }

    return items
      .sort((a, b) => new Date(b.timestamp).getTime() - new Date(a.timestamp).getTime())
      .slice(0, 3);
  }, [tasks]);

  function formatRelativeTime(isoStr: string): string {
    try {
      const d = parseISO(isoStr);
      const isToday = isSameDay(d, new Date());
      const isYest = isSameDay(d, subDays(new Date(), 1));
      const timeStr = format(d, 'h:mm a');
      if (isToday) return `Today • ${timeStr}`;
      if (isYest) return `Yesterday • ${timeStr}`;
      return `${format(d, 'MMM d')} • ${timeStr}`;
    } catch {
      return 'Recently';
    }
  }

  // Helper to get priority badge styling
  const getPriorityBadgeStyle = (priority?: TaskPriority) => {
    switch (priority) {
      case 'critical':
      case 'high':
        return { bg: 'rgba(239, 68, 68, 0.2)', color: '#ef4444', border: 'rgba(239, 68, 68, 0.45)' };
      case 'medium':
        return { bg: 'rgba(245, 158, 11, 0.2)', color: '#f59e0b', border: 'rgba(245, 158, 11, 0.45)' };
      default:
        return { bg: 'rgba(16, 185, 129, 0.2)', color: '#10b981', border: 'rgba(16, 185, 129, 0.45)' };
    }
  };

  return (
    <div
      className="home-dashboard"
      style={{
        minHeight: 0,
        background: 'var(--bg-base)',
        color: 'var(--text-primary)',
        fontFamily: 'var(--font-sans)',
        padding: 'var(--space-5) clamp(1rem, 2.5vw, 2.25rem)',
        maxWidth: '1680px',
        margin: '0 auto',
        boxSizing: 'border-box',
      }}
    >
      {/* Toast Notification Pill */}
      {toastMessage && (
        <div
          role="status"
          style={{
            position: 'fixed',
            top: '20px',
            right: '24px',
            zIndex: 999999,
            background: 'var(--bg-elevated)',
            border: '1px solid var(--accent-border)',
            color: 'var(--text-primary)',
            padding: '10px 16px',
            borderRadius: 'var(--radius-full)',
            fontSize: '0.84rem',
            fontWeight: 600,
            boxShadow: 'var(--shadow-lg)',
            display: 'flex',
            alignItems: 'center',
            gap: '8px',
            animation: 'fadeIn 0.2s ease',
          }}
        >
          <Sparkles size={15} style={{ color: 'var(--accent)' }} />
          <span>{toastMessage}</span>
        </div>
      )}

      {/* ─── WELCOME HEADER ROW ──────────────────────────────────────────────── */}
      <div
        className="home-welcome"
        style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          flexWrap: 'wrap',
          gap: 'var(--space-4)',
          marginBottom: 'var(--space-6)',
          padding: 'var(--space-4) var(--space-5)',
          borderRadius: 'var(--radius-lg)',
          background: 'var(--bg-surface)',
          border: '1px solid var(--border)',
          boxShadow: 'var(--shadow-sm)',
        }}
      >
        {/* Left: Profile Avatar & Warm Greeting */}
        <div className="home-greeting" style={{ display: 'flex', alignItems: 'center', gap: 'var(--space-4)', minWidth: 0 }}>
          <div
            style={{
              position: 'relative',
              width: '52px',
              height: '52px',
              borderRadius: '50%',
              padding: '2px',
              background: 'var(--accent-soft)',
              border: '2px solid var(--accent-border)',
              flexShrink: 0,
            }}
          >
            <img
              src={activeAvatar}
              alt={userName}
              style={{
                width: '100%',
                height: '100%',
                borderRadius: '50%',
                objectFit: 'cover',
                background: 'var(--bg-surface-2)',
              }}
            />
          </div>

          <div style={{ minWidth: 0 }}>
            <h1
              style={{
                margin: 0,
                fontSize: 'clamp(1.25rem, 2.4vw, 1.7rem)',
                fontWeight: 700,
                letterSpacing: 'var(--tracking-tight)',
                color: 'var(--text-primary)',
                fontFamily: 'var(--font-display)',
                lineHeight: 1.2,
              }}
            >
              {greeting}, {userName}
            </h1>
            <p
              style={{
                margin: '3px 0 0',
                fontSize: 'var(--text-sm)',
                color: 'var(--text-secondary)',
                fontWeight: 500,
              }}
            >
              Let&apos;s make today focused and productive.
            </p>
          </div>
        </div>

        {/* Right: Return-to-Today & Live Clock */}
        <div style={{ display: 'flex', alignItems: 'center', gap: 'var(--space-2-5)', flexWrap: 'wrap' }}>
          {selectedDate !== today() && (
            <button
              type="button"
              className="btn btn-secondary btn-sm"
              onClick={() => {
                setSelectedDate(today());
                setCalendarMonth(parseISO(today()));
                showToast('Returned to Today');
              }}
              style={{ borderColor: 'var(--accent-border)', color: 'var(--accent)' }}
              title="Click to reset view back to today"
            >
              <RotateCcw size={13} />
              <span>Viewing {format(parseISO(selectedDate), 'MMM d')} • Today</span>
            </button>
          )}

          <div
            className="tabular-nums"
            style={{
              display: 'flex',
              flexDirection: 'column',
              alignItems: 'flex-end',
              padding: '0.5rem 0.9rem',
              borderRadius: 'var(--radius-md)',
              background: 'var(--bg-surface-2)',
              border: '1px solid var(--border)',
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', gap: '7px' }}>
              <span
                style={{
                  width: '7px',
                  height: '7px',
                  borderRadius: '50%',
                  background: 'var(--success)',
                  flexShrink: 0,
                }}
              />
              <span
                style={{
                  fontSize: '1.05rem',
                  fontWeight: 700,
                  letterSpacing: '0.02em',
                  color: 'var(--text-primary)',
                }}
              >
                {format(nowTime, 'hh:mm:ss a')}
              </span>
            </div>
            <div
              style={{
                fontSize: '0.72rem',
                fontWeight: 500,
                color: 'var(--text-muted)',
                marginTop: '2px',
              }}
            >
              {format(nowTime, 'EEEE, MMMM d, yyyy')}
            </div>
          </div>
        </div>
      </div>

      {/* ─── MAIN TWO-COLUMN DASHBOARD GRID ──────────────────────────────────── */}
      <div
        style={{
          display: 'grid',
          gap: 'var(--space-6)',
          alignItems: 'start',
        }}
        className="premium-dashboard-grid"
      >
        {/* ─── LEFT COLUMN: ONLY TODAY'S MISSIONS ───────────────────────────── */}
        <div style={{ display: 'flex', flexDirection: 'column', gap: 'var(--space-6)' }}>
          <div className="mission-panel" style={glassCardStyle}>
            {/* Header */}
            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                flexWrap: 'wrap',
                gap: 'var(--space-2)',
                marginBottom: 'var(--space-4)',
              }}
            >
              <div style={{ display: 'flex', alignItems: 'center', gap: 'var(--space-2-5)' }}>
                <div
                  style={{
                    width: '32px',
                    height: '32px',
                    flexShrink: 0,
                    borderRadius: 'var(--radius-md)',
                    background: 'var(--success-soft)',
                    border: '1px solid var(--success-border)',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    color: 'var(--success)',
                  }}
                >
                  <CheckCircle2 size={17} />
                </div>
                <div>
                  <h3 style={{ margin: 0, fontSize: 'var(--text-base)', fontWeight: 700, color: 'var(--text-primary)', display: 'flex', alignItems: 'center', gap: 'var(--space-2)', flexWrap: 'wrap' }}>
                    <span>Today&apos;s Missions</span>
                    {allMissions.length > 0 && (
                      <span className="badge tabular-nums">
                        {allMissions.filter((m) => m.isCompleted).length}/{allMissions.length} done
                      </span>
                    )}
                    {onOpenQuickCapture && (
                      <button
                        type="button"
                        className="btn btn-secondary btn-xs"
                        onClick={onOpenQuickCapture}
                        style={{ color: 'var(--accent)', borderColor: 'var(--accent-border)', background: 'var(--accent-soft)' }}
                        title="Quick Capture New Task (Ctrl + K)"
                      >
                        <Plus size={13} />
                        <span>Add Task</span>
                      </button>
                    )}
                    <button
                      type="button"
                      className="btn btn-secondary btn-xs"
                      onClick={() =>
                        setRoutineEditor({
                          mode: 'add',
                          title: '',
                          startTime: '',
                          lifeArea: 'health',
                          notes: '',
                          isRoutineActive: true,
                        })
                      }
                      title="Add Daily Routine (Resets automatically each day)"
                    >
                      <RotateCcw size={12} />
                      <span>+ Routine</span>
                    </button>
                  </h3>
                </div>
              </div>

              <div className="mission-toolbar">
                <button
                  type="button"
                  className="btn btn-secondary btn-xs"
                  disabled={aiFocusLoading}
                  onClick={async () => {
                    setAiFocusLoading(true);
                    setAiFocusError(null);
                    const pendingList = filteredMissions
                      .filter((m) => !m.isCompleted)
                      .map((m, i) => {
                        const rawTask = tasks.find((t) => t.id === m.taskId);
                        const isRoutine = Boolean(rawTask?.isRoutine || (rawTask?.recurring && rawTask.recurring !== 'none'));
                        return `${i + 1}. ${m.title} [priority: ${m.priority || 'medium'}, area: ${m.lifeArea}${m.startTime ? `, at ${m.startTime}` : ''}${isRoutine ? ', routine' : ''}]`;
                      });
                    if (pendingList.length === 0) {
                      setAiFocusText('All of today’s missions are completed. Use the free block to review tomorrow’s roadmap or unwind.');
                      setAiFocusLoading(false);
                      return;
                    }
                    const res = await runAiPrompt(
                      `Here are my pending missions and routines for today (${selectedDate}):\n${pendingList.join('\n')}\n\nPick the TOP 3 priorities to tackle first, recommend the best execution order with a quick reason for each, and keep the reply concise (bullet list, under 120 words).`,
                      'You are an executive productivity coach inside Life OS. Be direct, practical, and reference the user’s actual task titles.',
                      {
                        provider: settings.aiSettings?.provider || 'gemini',
                        model: settings.aiSettings?.model,
                      }
                    );
                    setAiFocusLoading(false);
                    if (res.success && res.text) {
                      setAiFocusText(res.text);
                    } else {
                      setAiFocusError(res.error || 'Unable to generate AI Focus.');
                    }
                  }}
                  title="Analyze today's tasks & routines with AI to highlight top 3 priorities"
                  style={{
                    color: 'var(--accent)',
                    borderColor: 'var(--accent-border)',
                    background: 'var(--accent-soft)',
                    cursor: aiFocusLoading ? 'wait' : 'pointer',
                  }}
                >
                  <Sparkles size={12} className={aiFocusLoading ? 'animate-spin' : ''} />
                  <span>{aiFocusLoading ? 'Analyzing…' : 'AI Focus'}</span>
                </button>
                <button
                  type="button"
                  className="btn btn-secondary btn-xs"
                  disabled={eligiblePendingOccurrences.length === 0 || bulkLoading}
                  onClick={() => setBulkConfirmOpen(true)}
                  title={
                    eligiblePendingOccurrences.length === 0
                      ? 'No pending tasks to complete'
                      : `Complete all ${eligiblePendingOccurrences.length} pending tasks`
                  }
                  style={{
                    color: eligiblePendingOccurrences.length > 0 ? '#34d399' : 'var(--text-muted)',
                    borderColor:
                      eligiblePendingOccurrences.length > 0
                        ? 'rgba(16, 185, 129, 0.35)'
                        : 'var(--border)',
                    background:
                      eligiblePendingOccurrences.length > 0
                        ? 'rgba(16, 185, 129, 0.12)'
                        : 'transparent',
                    opacity: eligiblePendingOccurrences.length === 0 ? 0.5 : 1,
                    cursor:
                      eligiblePendingOccurrences.length === 0 || bulkLoading
                        ? 'not-allowed'
                        : 'pointer',
                    transition: 'all 0.15s ease',
                  }}
                >
                  <CheckCheck size={12} />
                  <span>
                    {bulkLoading
                      ? 'Completing…'
                      : `Complete All (${eligiblePendingOccurrences.length})`}
                  </span>
                </button>
                {lastBulkCompleted.length > 0 && (
                  <button
                    type="button"
                    className="btn btn-secondary btn-xs"
                    disabled={bulkLoading}
                    onClick={handleUndoBulkComplete}
                    title="Undo last bulk completion"
                    style={{
                      color: '#fbbf24',
                      borderColor: 'rgba(251, 191, 36, 0.35)',
                      background: 'rgba(251, 191, 36, 0.12)',
                    }}
                  >
                    <RotateCcw size={12} />
                    <span>Undo ({lastBulkCompleted.length})</span>
                  </button>
                )}
                <SortButton
                  value={missionsSortBy}
                  options={TASK_SORT_OPTIONS}
                  onChange={handleMissionsSortChange}
                />
                <button
                  ref={recycleBtnRef}
                  type="button"
                  className="btn btn-secondary btn-xs"
                  aria-haspopup="dialog"
                  aria-expanded={isRecycleBinOpen}
                  onClick={() => setIsRecycleBinOpen((prev) => !prev)}
                  title="Inspect or restore completed/deleted tasks"
                >
                  <Trash2 size={12} style={{ color: 'var(--danger)' }} />
                  <span>Recycle Bin</span>
                  <span
                    className="tabular-nums"
                    style={{
                      fontSize: '0.68rem',
                      padding: '0 6px',
                      borderRadius: 'var(--radius-full)',
                      background: 'var(--danger-soft)',
                      color: 'var(--danger)',
                      fontWeight: 700,
                    }}
                  >
                    {deletedTasks.length}
                  </span>
                </button>
                {onNavigateSection && (
                  <button
                    type="button"
                    className="btn btn-secondary btn-xs"
                    onClick={() => onNavigateSection('focus')}
                    title="Open Focus Timer & Yearly Streak Calendar"
                    style={{
                      color: '#22d3ee',
                      borderColor: 'rgba(34, 211, 238, 0.35)',
                      background: 'rgba(34, 211, 238, 0.1)',
                    }}
                  >
                    <Timer size={12} />
                    <span>Focus Timer</span>
                  </button>
                )}
              </div>
            </div>

            {/* AI Focus Top-3 Priority Panel */}
            {(aiFocusText || aiFocusError) && (
              <div
                className={`alert ${aiFocusError ? 'alert-error' : 'alert-info'}`}
                style={{ flexDirection: 'column', gap: 'var(--space-1-5)', marginBottom: 'var(--space-3-5)' }}
              >
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', width: '100%' }}>
                  <span style={{ fontSize: 'var(--text-xs)', fontWeight: 700, display: 'flex', alignItems: 'center', gap: '6px' }}>
                    <Sparkles size={13} /> {aiFocusError ? 'AI Focus Notice' : 'AI Focus — Top 3 Priorities'}
                  </span>
                  <button
                    type="button"
                    className="btn btn-ghost btn-xs"
                    onClick={() => { setAiFocusText(null); setAiFocusError(null); }}
                  >
                    Dismiss
                  </button>
                </div>
                <div style={{ fontSize: '0.82rem', lineHeight: 1.5, color: 'var(--text-primary)', whiteSpace: 'pre-wrap' }}>
                  {aiFocusError || aiFocusText}
                </div>
              </div>
            )}

            {/* Overdue Banner if prior tasks are pending */}

            {/* Mission Items List */}
            <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
              {filteredMissions.length > 0 ? (
                <>
                {completedCount > 0 && (
                  <div
                    style={{ order: 1, display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '8px 2px 2px', color: 'var(--text-secondary)' }}
                  >
                    <span style={{ fontSize: '0.8rem', fontWeight: 800 }}>
                      Completed ({completedCount})
                    </span>
                    {removableIds.length > 0 && (
                      <button type="button" className="btn btn-ghost btn-xs" onClick={handleMoveCompletedToRecycle} disabled={bulkLoading}>
                        Clear completed
                      </button>
                    )}
                  </div>
                )}
                {filteredMissions.map((occ) => {
                  const cat = getCategoryBadge(occ.lifeArea);
                  const isDone = Boolean(occ.isCompleted);
                  const isCompleting = false;
                  const sourceTask = occ.originalTask || tasks.find((t) => t.id === occ.taskId);
                  const isSubtaskExpanded = expandedSubtaskIds.has(occ.taskId);

                  if (isMobileView) {
                    return (
                      <div key={occ.taskId} style={{ display: 'flex', flexDirection: 'column', gap: '4px', order: isDone ? 2 : 0, borderTop: dropBeforeMissionId === occ.taskId ? '2px solid #22d3ee' : undefined, opacity: draggedMissionId === occ.taskId ? 0.45 : 1 }}
                        onDragOver={(event) => { if (!isDone) { event.preventDefault(); setDropBeforeMissionId(occ.taskId); } }}
                        onDrop={(event) => { event.preventDefault(); if (draggedMissionId) void moveMission(draggedMissionId, occ.taskId); setDraggedMissionId(null); setDropBeforeMissionId(null); }}>
                      <div
                        className={`mobile-task-card${isDone ? ' is-completed' : ''}${isLight ? ' is-light' : ''}`}
                        style={{
                          opacity: isCompleting ? 0 : 1,
                          transform: isCompleting ? 'translateX(16px) scale(0.98)' : 'translateX(0) scale(1)',
                          transition: 'all 0.24s cubic-bezier(0.16, 1, 0.3, 1)',
                        }}
                        onClick={() => {
                          if (!sourceTask) return;
                          if (sourceTask.isRoutine || (sourceTask.recurring && sourceTask.recurring !== 'none')) {
                            setRoutineEditor({
                              mode: 'edit',
                              task: sourceTask,
                              title: sourceTask.title,
                              startTime: sourceTask.startTime || '',
                              lifeArea: sourceTask.lifeArea || 'health',
                              notes: sourceTask.notes || '',
                              isRoutineActive: sourceTask.isRoutineActive !== false,
                            });
                          } else {
                            setEditingMissionTask(sourceTask);
                          }
                        }}
                      >
                        {!isDone && (
                          <button type="button" draggable aria-label={`Reorder ${occ.title}`} title="Drag to reorder. Alt + Arrow keys also work."
                            onDragStart={(event) => { event.dataTransfer.effectAllowed = 'move'; setDraggedMissionId(occ.taskId); }} onDragEnd={() => { setDraggedMissionId(null); setDropBeforeMissionId(null); }}
                            onKeyDown={(event) => { if (event.altKey && event.key === 'ArrowUp') { event.preventDefault(); moveMissionByKeyboard(occ.taskId, -1); } if (event.altKey && event.key === 'ArrowDown') { event.preventDefault(); moveMissionByKeyboard(occ.taskId, 1); } }}
                            style={{ border: 0, background: 'transparent', color: 'var(--text-muted)', cursor: 'grab', padding: 2, display: 'flex' }}><GripVertical size={15} /></button>
                        )}
                        <button
                          type="button"
                          className="mobile-task-check-btn"
                          onClick={(e) => {
                            e.stopPropagation();
                            void handleCompleteMission(occ.taskId, isDone);
                          }}
                          aria-label={isDone ? `Mark "${occ.title}" incomplete` : `Mark "${occ.title}" complete`}
                        >
                          <span className={`mobile-task-checkbox${isDone || isCompleting ? ' checked' : ''}`}>
                            {(isDone || isCompleting) && <Check size={12} strokeWidth={3} color="#ffffff" />}
                          </span>
                        </button>

                        <span className="mobile-task-title">{occ.title}</span>

                        <div className="mobile-task-trailing">
                          <span
                            className="mobile-task-cat-icon"
                            title={occ.lifeArea}
                            aria-label={`Category: ${occ.lifeArea}`}
                          >
                            {getCompactCategoryIcon(occ.lifeArea, sourceTask, 18)}
                          </span>
                          {sourceTask && (
                            <SubtaskTogglePill
                              task={sourceTask}
                              isExpanded={isSubtaskExpanded}
                              onToggle={() => toggleSubtaskDrawer(occ.taskId)}
                              targetDate={selectedDate}
                              compact
                            />
                          )}
                          {!isDone && occ.originalTask && (
                            <button
                              type="button"
                              className="mobile-task-menu-btn"
                              aria-label={`Focus on ${occ.title}`}
                              title="Deep Work Focus Mode"
                              onClick={(e) => {
                                e.stopPropagation();
                                setFocusTask(occ.originalTask || null);
                              }}
                              style={{ color: '#a855f7' }}
                            >
                              <Target size={16} />
                            </button>
                          )}
                          {sourceTask && (
                            <button
                              type="button"
                              className="mobile-task-menu-btn"
                              aria-label={`Actions for ${occ.title}`}
                              onClick={(e) => {
                                e.stopPropagation();
                                setMissionMenuAnchorRect(e.currentTarget.getBoundingClientRect());
                                setMissionMenuTask(sourceTask);
                              }}
                            >
                              <MoreVertical size={18} />
                            </button>
                          )}
                        </div>
                      </div>
                      {isSubtaskExpanded && sourceTask && (
                        <SubtaskDrawer
                          task={sourceTask}
                          onUpdateTask={updateTask}
                          targetDate={selectedDate}
                          flush
                        />
                      )}
                      </div>
                    );
                  }

                  return (
                    <div
                      key={occ.taskId}
                      style={{
                        order: isDone ? 2 : 0,
                        borderTop: dropBeforeMissionId === occ.taskId ? '2px solid #22d3ee' : undefined,
                        opacity: draggedMissionId === occ.taskId ? 0.45 : isCompleting ? 0 : 1,
                        display: 'flex',
                        flexDirection: 'column',
                        alignItems: 'stretch',
                        padding: '10px 14px',
                        borderRadius: 'var(--radius-md)',
                        background: isCompleting
                          ? 'var(--success-soft)'
                          : 'var(--bg-surface-2)',
                        border: isCompleting
                          ? '1px solid var(--success-border)'
                          : '1px solid var(--border)',
                        gap: '4px',
                        transform: isCompleting ? 'translateX(16px) scale(0.98)' : 'translateX(0) scale(1)',
                        transition: 'all 0.28s cubic-bezier(0.16, 1, 0.3, 1)',
                      }}
                      onDragOver={(event) => { if (!isDone) { event.preventDefault(); setDropBeforeMissionId(occ.taskId); } }}
                      onDrop={(event) => { event.preventDefault(); if (draggedMissionId) void moveMission(draggedMissionId, occ.taskId); setDraggedMissionId(null); setDropBeforeMissionId(null); }}
                    >
                      <div className="mission-row">
                      {/* Left: Checkbox + Title */}
                      <div className="mission-summary">
                        {!isDone && (
                          <button type="button" draggable aria-label={`Reorder ${occ.title}`} title="Drag to reorder. Alt + Arrow keys also work."
                            onClick={(event) => event.stopPropagation()} onDragStart={(event) => { event.stopPropagation(); event.dataTransfer.effectAllowed = 'move'; setDraggedMissionId(occ.taskId); }} onDragEnd={() => { setDraggedMissionId(null); setDropBeforeMissionId(null); }}
                            onKeyDown={(event) => { if (event.altKey && event.key === 'ArrowUp') { event.preventDefault(); moveMissionByKeyboard(occ.taskId, -1); } if (event.altKey && event.key === 'ArrowDown') { event.preventDefault(); moveMissionByKeyboard(occ.taskId, 1); } }}
                            style={{ border: 0, background: 'transparent', color: 'var(--text-muted)', cursor: 'grab', padding: 2, display: 'flex', flexShrink: 0 }}><GripVertical size={16} /></button>
                        )}
                        <button
                          type="button"
                          onClick={() => handleCompleteMission(occ.taskId, isDone)}
                          style={{
                            background: 'none',
                            border: 'none',
                            padding: 0,
                            cursor: 'pointer',
                            color: isDone || isCompleting ? 'var(--success)' : 'var(--text-muted)',
                            display: 'flex',
                            flexShrink: 0,
                            transform: isCompleting ? 'scale(1.2)' : 'scale(1)',
                            transition: 'transform 0.2s cubic-bezier(0.34, 1.56, 0.64, 1)',
                          }}
                          title={isDone ? 'Mark incomplete' : 'Mark complete'}
                          aria-label={isDone ? `Mark "${occ.title}" incomplete` : `Complete "${occ.title}"`}
                        >
                          {isDone || isCompleting ? <CheckCircle2 size={20} /> : <Circle size={20} />}
                        </button>

                        <button type="button" aria-expanded={expandedMissionId === occ.taskId} onClick={() => setExpandedMissionId(expandedMissionId === occ.taskId ? null : occ.taskId)}
                          style={{
                            background: 'none', border: 0, padding: 0, textAlign: 'left', cursor: 'pointer',
                            fontSize: '0.88rem',
                            fontWeight: 600,
                            color: isDone ? 'var(--text-muted)' : 'var(--text-primary)',
                            textDecoration: isDone ? 'line-through' : 'none',
                            overflowWrap: 'anywhere',
                          }}
                        >
                          {occ.title}
                        </button>
                      </div>

                      {/* Right: Badges & Actions */}
                      {expandedMissionId !== occ.taskId && <div className="mission-actions">
                        {occ.startTime && <span className="badge"><Clock size={11} /> {formatTime(occ.startTime)}</span>}
                        {Boolean(occ.originalTask?.isRoutine || (occ.recurring && occ.recurring !== 'none')) && <span className="badge">↻ Daily</span>}
                        {sourceTask && getSubtaskProgress(sourceTask, selectedDate).total > 0 && <SubtaskTogglePill task={sourceTask} isExpanded={isSubtaskExpanded} onToggle={() => toggleSubtaskDrawer(occ.taskId)} targetDate={selectedDate} compact />}
                        {(occ.priority === 'high' || occ.priority === 'critical') && <span className="badge" style={getPriorityBadgeStyle(occ.priority)}>{occ.priority}</span>}
                        {!isDone && sourceTask && !sourceTask.isRoutine && (!sourceTask.recurring || sourceTask.recurring === 'none') && <button type="button" className="btn btn-secondary btn-xs" onClick={() => setFocusTask(sourceTask)}>Focus</button>}
                        <button type="button" aria-label={`Actions for ${occ.title}`} onClick={(e) => {setMissionMenuAnchorRect(e.currentTarget.getBoundingClientRect());setMissionMenuTask(sourceTask || null);}}>⋯</button>
                      </div>}
                      {expandedMissionId === occ.taskId && (
                      <div className="mission-actions">
                        {sourceTask && (
                          <SubtaskTogglePill
                            task={sourceTask}
                            isExpanded={isSubtaskExpanded}
                            onToggle={() => toggleSubtaskDrawer(occ.taskId)}
                            targetDate={selectedDate}
                          />
                        )}
                        {!isDone && occ.originalTask && (
                          <button
                            type="button"
                            onClick={() => setFocusTask(occ.originalTask || null)}
                            className="btn btn-secondary btn-xs"
                            title="Launch Deep Work Focus Mode"
                            aria-label={`Focus on ${occ.title}`}
                            style={{ color: '#c084fc', borderColor: 'rgba(168, 85, 247, 0.3)', padding: '3px 7px' }}
                          >
                            <Target size={12} />
                            <span>Focus</span>
                          </button>
                        )}
                        {Boolean(occ.originalTask?.isRoutine || (occ.recurring && occ.recurring !== 'none')) && (
                          <>
                            <span
                              className="badge"
                              style={{
                                background: 'var(--accent-soft)',
                                color: 'var(--accent)',
                                border: '1px solid var(--accent-border)',
                                gap: '3px',
                              }}
                            >
                              <RotateCcw size={10} /> Routine
                            </span>
                            {occ.originalTask && (
                              <button
                                type="button"
                                onClick={() =>
                                  setRoutineEditor({
                                    mode: 'edit',
                                    task: occ.originalTask,
                                    title: occ.title,
                                    startTime: occ.startTime || '',
                                    lifeArea: occ.lifeArea || 'health',
                                    notes: occ.notes || '',
                                    isRoutineActive: occ.originalTask.isRoutineActive !== false,
                                  })
                                }
                                title="Edit routine"
                                aria-label={`Edit routine ${occ.title}`}
                                style={{
                                  background: 'none',
                                  border: 'none',
                                  padding: '3px',
                                  color: 'var(--text-muted)',
                                  cursor: 'pointer',
                                  display: 'inline-flex',
                                  alignItems: 'center',
                                }}
                              >
                                <Edit3 size={13} />
                              </button>
                            )}
                          </>
                        )}

                        {overdueTaskIdSet.has(occ.taskId) && (
                          <span className="badge badge-danger">
                            Overdue
                          </span>
                        )}

                        {occ.priority && (occ.priority === 'high' || occ.priority === 'critical') && (
                          <span
                            className="badge"
                            style={{
                              textTransform: 'capitalize',
                              ...getPriorityBadgeStyle(occ.priority),
                            }}
                          >
                            {occ.priority}
                          </span>
                        )}

                        {occ.lifeArea && (
                          <span
                            className="badge"
                            style={{
                              textTransform: 'capitalize',
                              background: cat.bg,
                              color: cat.color,
                              border: `1px solid ${cat.border}`,
                            }}
                          >
                            {occ.lifeArea}
                          </span>
                        )}

                        {occ.startTime && (
                          <span
                            className="tabular-nums"
                            style={{
                              fontSize: '0.72rem',
                              fontFamily: 'var(--font-mono)',
                              color: 'var(--text-secondary)',
                              background: 'var(--bg-surface)',
                              border: '1px solid var(--border)',
                              padding: '2px 6px',
                              borderRadius: 'var(--radius-sm)',
                              display: 'inline-flex',
                              alignItems: 'center',
                              gap: '3px',
                            }}
                          >
                            <Clock size={10} style={{ color: 'var(--accent)' }} />
                            {formatTime(occ.startTime)}
                          </span>
                        )}

                        {/* Set Time Trigger */}
                        <button
                          type="button"
                          onClick={(e) => {
                            setTimePickerAnchor(e.currentTarget);
                            setTimePickerTask(occ);
                          }}
                          style={{
                            background: 'none',
                            border: 'none',
                            color: 'var(--text-muted)',
                            cursor: 'pointer',
                            padding: '4px',
                            display: 'flex',
                          }}
                          title="Set Time"
                          aria-label={`Set time for ${occ.title}`}
                        >
                          <Clock size={14} />
                        </button>

                        {/* Star Toggle */}
                        <button
                          type="button"
                          onClick={async () => {
                            if (occ.originalTask) {
                              await updateTask({
                                ...occ.originalTask,
                                isStarred: !occ.originalTask.isStarred,
                              });
                            }
                          }}
                          style={{
                            background: 'none',
                            border: 'none',
                            padding: '4px',
                            color: occ.originalTask?.isStarred ? '#eab308' : 'var(--text-muted)',
                            cursor: 'pointer',
                            display: 'flex',
                          }}
                        >
                          <Star size={15} fill={occ.originalTask?.isStarred ? '#eab308' : 'none'} />
                        </button>
                      </div>
                      )}
                      </div>
                      {isSubtaskExpanded && sourceTask && (
                        <SubtaskDrawer
                          task={sourceTask}
                          onUpdateTask={updateTask}
                          targetDate={selectedDate}
                        />
                      )}
                    </div>
                  );
                })}
                </>
              ) : (
                <EmptyStateCard
                  compact
                  icon={<CheckCircle2 size={20} />}
                  message="No missions scheduled for this day."
                  actionLabel="Add Task"
                  accentColor="#a855f7"
                  onAction={() => {
                    if (onOpenQuickCapture) {
                      onOpenQuickCapture();
                    } else {
                      window.dispatchEvent(new CustomEvent('lifeos:open-quick-capture'));
                    }
                  }}
                />
              )}
            </div>
          </div>
        </div>

        {/* ─── RIGHT COLUMN: UTILITY PANELS (Quick Actions, Calendar, Upcoming, Recent) ─── */}
        <div style={{ display: 'flex', flexDirection: 'column', gap: 'var(--space-6)', paddingBottom: '5rem' }}>
          {/* ── 2. COMPACT MONTHLY CALENDAR WIDGET ── */}
          <div style={glassCardStyle}>
            {/* Header with Month & Controls */}
            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                marginBottom: 'var(--space-4)',
              }}
            >
              <button
                type="button"
                className="btn-icon"
                onClick={() => setCalendarMonth((m) => subMonths(m, 1))}
                style={{ width: '28px', height: '28px', border: 'none', background: 'transparent' }}
                title="Previous Month"
                aria-label="Previous Month"
              >
                <ChevronLeft size={16} />
              </button>

              <span style={{ fontSize: 'var(--text-sm)', fontWeight: 700, color: 'var(--text-primary)' }}>
                {format(calendarMonth, 'MMMM yyyy')}
              </span>

              <button
                type="button"
                className="btn-icon"
                onClick={() => setCalendarMonth((m) => addMonths(m, 1))}
                style={{ width: '28px', height: '28px', border: 'none', background: 'transparent' }}
                title="Next Month"
                aria-label="Next Month"
              >
                <ChevronRight size={16} />
              </button>
            </div>

            {/* Weekday Names Header */}
            <div
              style={{
                display: 'grid',
                gridTemplateColumns: 'repeat(7, 1fr)',
                textAlign: 'center',
                fontSize: '0.68rem',
                color: 'var(--text-muted)',
                fontWeight: 600,
                marginBottom: '6px',
              }}
            >
              {['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].map((d) => (
                <div key={d}>{d}</div>
              ))}
            </div>

            {/* Days Grid */}
            <div
              className="tabular-nums"
              style={{
                display: 'grid',
                gridTemplateColumns: 'repeat(7, 1fr)',
                gap: '4px',
                textAlign: 'center',
              }}
            >
              {calendarDays.map((d) => {
                const dateStr = format(d, 'yyyy-MM-dd');
                const isSelected = dateStr === selectedDate;
                const isCurrentToday = dateStr === today();
                const isCurrentMonth = isSameMonth(d, calendarMonth);
                const hasTask = dateTaskIndicators.hasTasks.has(dateStr);
                const hasDone = dateTaskIndicators.hasCompleted.has(dateStr);

                return (
                  <button
                    key={dateStr}
                    type="button"
                    onClick={() => {
                      setSelectedDate(dateStr);
                      showToast(`Selected ${format(d, 'MMM d, yyyy')}`);
                    }}
                    style={{
                      height: '34px',
                      borderRadius: '50%',
                      border: isCurrentToday && !isSelected ? '1px solid var(--accent-border)' : 'none',
                      background: isSelected ? 'var(--accent)' : 'transparent',
                      color: isSelected
                        ? '#ffffff'
                        : isCurrentMonth
                          ? 'var(--text-primary)'
                          : 'var(--text-muted)',
                      opacity: isCurrentMonth || isSelected ? 1 : 0.45,
                      fontSize: '0.78rem',
                      fontWeight: isSelected || isCurrentToday ? 700 : 500,
                      cursor: 'pointer',
                      display: 'flex',
                      flexDirection: 'column',
                      alignItems: 'center',
                      justifyContent: 'center',
                      position: 'relative',
                      transition: 'background-color 0.15s ease, color 0.15s ease',
                    }}
                  >
                    <span>{format(d, 'd')}</span>

                    {/* Dot Indicators */}
                    <div style={{ display: 'flex', gap: '2px', position: 'absolute', bottom: '2px' }}>
                      {hasDone && (
                        <span style={{ width: '3px', height: '3px', borderRadius: '50%', background: 'var(--success)' }} />
                      )}
                      {!hasDone && hasTask && (
                        <span style={{ width: '3px', height: '3px', borderRadius: '50%', background: 'var(--info)' }} />
                      )}
                      {isCurrentToday && !isSelected && (
                        <span style={{ width: '3px', height: '3px', borderRadius: '50%', background: 'var(--accent)' }} />
                      )}
                    </div>
                  </button>
                );
              })}
            </div>

            {/* Calendar Legend */}
            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                gap: '12px',
                marginTop: '12px',
                paddingTop: '8px',
                borderTop: '1px solid var(--border)',
                fontSize: '0.68rem',
                color: 'var(--text-muted)',
              }}
            >
              <div style={{ display: 'flex', alignItems: 'center', gap: '4px' }}>
                <span style={{ width: '6px', height: '6px', borderRadius: '50%', background: 'var(--accent)' }} />
                <span>Today</span>
              </div>
              <div style={{ display: 'flex', alignItems: 'center', gap: '4px' }}>
                <span style={{ width: '6px', height: '6px', borderRadius: '50%', background: 'var(--success)' }} />
                <span>Completed</span>
              </div>
              <div style={{ display: 'flex', alignItems: 'center', gap: '4px' }}>
                <span style={{ width: '6px', height: '6px', borderRadius: '50%', background: 'var(--info)' }} />
                <span>Has Tasks</span>
              </div>
            </div>
          </div>

          <EventHighlights/>
          {/* ── 3. UPCOMING TASKS ── */}
          <div style={glassCardStyle}>
            {/* Header */}
            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                marginBottom: 'var(--space-3-5)',
              }}
            >
              <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                <CalendarIcon size={16} style={{ color: 'var(--accent)' }} />
                <span style={{ fontSize: 'var(--text-sm)', fontWeight: 700, color: 'var(--text-primary)' }}>
                  Upcoming Tasks
                </span>
              </div>

              <button
                type="button"
                className="btn btn-ghost btn-xs"
                onClick={() => onNavigateSection && onNavigateSection('tasks')}
                style={{ color: 'var(--accent)' }}
              >
                <span>View All</span>
                <ArrowRight size={13} />
              </button>
            </div>

            {/* Upcoming List */}
            {upcomingTasks.length > 0 ? (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 'var(--space-2-5)' }}>
                {upcomingTasks.map((t) => {
                  const taskDateStr = (t.scheduledDate || t.targetDate || t.dueDate || '').slice(0, 10);
                  const formatted = taskDateStr ? format(parseISO(taskDateStr), 'MMM d, yyyy') : 'Upcoming';
                  const priStyle = getPriorityBadgeStyle(t.priority);

                  return (
                    <div
                      key={t.id}
                      onClick={() => onNavigateSection && onNavigateSection('tasks')}
                      role="button"
                      tabIndex={0}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter' || e.key === ' ') {
                          e.preventDefault();
                          if (onNavigateSection) onNavigateSection('tasks');
                        }
                      }}
                      style={{
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'space-between',
                        padding: '8px 12px',
                        borderRadius: 'var(--radius-md)',
                        background: 'var(--bg-surface-2)',
                        border: '1px solid var(--border)',
                        cursor: 'pointer',
                      }}
                    >
                      <div style={{ display: 'flex', alignItems: 'center', gap: '10px', minWidth: 0, flex: 1 }}>
                        <div
                          style={{
                            width: '26px',
                            height: '26px',
                            borderRadius: 'var(--radius-sm)',
                            background: priStyle.bg,
                            display: 'flex',
                            alignItems: 'center',
                            justifyContent: 'center',
                            color: priStyle.color,
                            flexShrink: 0,
                          }}
                        >
                          <CalendarIcon size={13} />
                        </div>

                        <div style={{ minWidth: 0, flex: 1 }}>
                          <div
                            style={{
                              fontSize: '0.82rem',
                              fontWeight: 600,
                              color: 'var(--text-primary)',
                              whiteSpace: 'nowrap',
                              overflow: 'hidden',
                              textOverflow: 'ellipsis',
                            }}
                          >
                            {t.title}
                          </div>
                          <div className="tabular-nums" style={{ fontSize: '0.68rem', color: 'var(--text-muted)' }}>
                            {formatted} {t.priority && `• ${t.priority}`}
                          </div>
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            ) : (
              <div style={{ textAlign: 'center', padding: '0.85rem 0', color: 'var(--text-muted)', fontSize: '0.78rem' }}>
                No upcoming scheduled tasks.
              </div>
            )}
          </div>

          {/* ── 4. RECENT ACTIVITY ── */}
          <div style={glassCardStyle}>
            {/* Header */}
            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                marginBottom: 'var(--space-3-5)',
              }}
            >
              <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                <Clock size={16} style={{ color: 'var(--info)' }} />
                <span style={{ fontSize: 'var(--text-sm)', fontWeight: 700, color: 'var(--text-primary)' }}>
                  Recent Activity
                </span>
              </div>

              <button
                type="button"
                className="btn btn-ghost btn-xs"
                onClick={() => onNavigateSection && onNavigateSection('tasks')}
                style={{ color: 'var(--accent)' }}
              >
                <span>View All</span>
                <ArrowRight size={13} />
              </button>
            </div>

            {/* Activity List */}
            {recentActivities.length > 0 ? (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 'var(--space-2-5)' }}>
                {recentActivities.map((act) => (
                  <div
                    key={act.id}
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      gap: '10px',
                      padding: '7px 10px',
                      borderRadius: 'var(--radius-md)',
                      background: 'var(--bg-surface-2)',
                      border: '1px solid var(--border)',
                    }}
                  >
                    <div
                      style={{
                        width: '24px',
                        height: '24px',
                        borderRadius: '50%',
                        background: `${act.color}20`,
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        flexShrink: 0,
                      }}
                    >
                      {act.icon}
                    </div>

                    <div style={{ minWidth: 0, flex: 1 }}>
                      <div
                        style={{
                          fontSize: '0.78rem',
                          fontWeight: 600,
                          color: 'var(--text-primary)',
                          whiteSpace: 'nowrap',
                          overflow: 'hidden',
                          textOverflow: 'ellipsis',
                        }}
                      >
                        <span style={{ textTransform: 'capitalize' }}>{act.action}</span>: {act.title}
                      </div>
                      <div className="tabular-nums" style={{ fontSize: '0.68rem', color: 'var(--text-muted)' }}>
                        {act.timeDisplay}
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            ) : (
              <div style={{ textAlign: 'center', padding: '0.85rem 0', color: 'var(--text-muted)', fontSize: '0.78rem' }}>
                No recent activity logged yet.
              </div>
            )}
          </div>
        </div>
      </div>

      {/* ─── ANCHORED FLOATING TIME PICKER ───────────────────────────────────── */}
      <FloatingTimePicker
        isOpen={Boolean(timePickerTask && timePickerAnchor)}
        anchorEl={timePickerAnchor}
        initialStartTime={
          timePickerTask
            ? 'originalTask' in timePickerTask
              ? timePickerTask.startTime
              : timePickerTask.startTime || timePickerTask.plannedStartTime
            : undefined
        }
        initialEndTime={
          timePickerTask
            ? 'originalTask' in timePickerTask
              ? timePickerTask.endTime
              : timePickerTask.endTime
            : undefined
        }
        initialDate={
          timePickerTask
            ? 'originalTask' in timePickerTask
              ? timePickerTask.occurrenceDate || selectedDate
              : timePickerTask.targetDate || timePickerTask.dueDate || selectedDate
            : selectedDate
        }
        taskTitle={timePickerTask?.title || 'Set Time'}
        onSave={async (result: TimePickerResult) => {
          if (!timePickerTask) return;
          const original = 'originalTask' in timePickerTask ? timePickerTask.originalTask : timePickerTask;
          const updatedDate = result.date || result.targetDate || selectedDate;
          await updateTask({
            ...original,
            startTime: result.startTime || undefined,
            plannedStartTime: result.startTime || undefined,
            endTime: result.endTime || undefined,
            targetDate: updatedDate,
            dueDate: updatedDate,
            scheduledDate: updatedDate,
            updatedAt: new Date().toISOString(),
          });
          setTimePickerTask(null);
          setTimePickerAnchor(null);
          showToast(`Scheduled "${timePickerTask.title}" at ${result.startTime || 'time'}`);
        }}
        onCancel={() => {
          setTimePickerTask(null);
          setTimePickerAnchor(null);
        }}
        onClear={async () => {
          if (!timePickerTask) return;
          const original = 'originalTask' in timePickerTask ? timePickerTask.originalTask : timePickerTask;
          await updateTask({
            ...original,
            startTime: undefined,
            plannedStartTime: undefined,
            endTime: undefined,
            updatedAt: new Date().toISOString(),
          });
          setTimePickerTask(null);
          setTimePickerAnchor(null);
          showToast(`Cleared schedule for "${timePickerTask.title}"`);
        }}
      />

      {/* ─── QUICK ROUTINE EDITOR MODAL ───────────────────────────────────────── */}
      {routineEditor && (
        <div
          onClick={() => setRoutineEditor(null)}
          style={{
            position: 'fixed',
            inset: 0,
            background: 'rgba(2, 6, 23, 0.72)',
            backdropFilter: 'blur(6px)',
            zIndex: 9999,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            padding: '1rem',
          }}
        >
          <form
            onClick={(e) => e.stopPropagation()}
            onSubmit={handleSaveRoutineEditor}
            role="dialog"
            aria-modal="true"
            aria-label={routineEditor.mode === 'edit' ? 'Edit Daily Routine' : 'New Daily Routine'}
            style={{
              width: '100%',
              maxWidth: '420px',
              background: 'var(--bg-elevated)',
              border: '1px solid var(--border-strong)',
              borderRadius: 'var(--radius-lg)',
              padding: 'var(--space-5)',
              display: 'flex',
              flexDirection: 'column',
              gap: 'var(--space-3-5)',
              boxShadow: 'var(--shadow-lg)',
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
              <h4 style={{ margin: 0, fontSize: 'var(--text-base)', fontWeight: 700, color: 'var(--text-primary)', display: 'flex', alignItems: 'center', gap: '8px' }}>
                <RotateCcw size={16} style={{ color: 'var(--accent)' }} />
                {routineEditor.mode === 'edit' ? 'Edit Daily Routine' : 'New Daily Routine'}
              </h4>
              <button
                type="button"
                className="btn-icon"
                onClick={() => setRoutineEditor(null)}
                aria-label="Close routine editor"
                style={{ width: '28px', height: '28px', border: 'none', background: 'transparent' }}
              >
                <X size={16} />
              </button>
            </div>

            <div>
              <label style={{ display: 'block', fontSize: 'var(--text-xs)', fontWeight: 600, color: 'var(--text-secondary)', marginBottom: '4px' }}>
                Routine Title
              </label>
              <input
                className="input"
                required
                value={routineEditor.title}
                onChange={(e) => setRoutineEditor({ ...routineEditor, title: e.target.value })}
                placeholder="e.g., Morning Workout / DSA Practice"
              />
            </div>

            <div className="form-grid-2">
              <div>
                <label style={{ display: 'block', fontSize: 'var(--text-xs)', fontWeight: 600, color: 'var(--text-secondary)', marginBottom: '4px' }}>
                  Time (Optional)
                </label>
                <input
                  className="input tabular-nums"
                  type="time"
                  value={routineEditor.startTime}
                  onChange={(e) => setRoutineEditor({ ...routineEditor, startTime: e.target.value })}
                />
              </div>
              <div>
                <label style={{ display: 'block', fontSize: 'var(--text-xs)', fontWeight: 600, color: 'var(--text-secondary)', marginBottom: '4px' }}>
                  Category
                </label>
                <select
                  className="input select"
                  value={routineEditor.lifeArea}
                  onChange={(e) => setRoutineEditor({ ...routineEditor, lifeArea: e.target.value })}
                >
                  <option value="health">Health</option>
                  <option value="technical">Technical</option>
                  <option value="communication">Communication</option>
                  <option value="career">Career</option>
                  <option value="creativity">Creativity</option>
                </select>
              </div>
            </div>

            <div>
              <label style={{ display: 'block', fontSize: 'var(--text-xs)', fontWeight: 600, color: 'var(--text-secondary)', marginBottom: '4px' }}>
                Notes
              </label>
              <input
                className="input"
                value={routineEditor.notes}
                onChange={(e) => setRoutineEditor({ ...routineEditor, notes: e.target.value })}
                placeholder="Quick routine details..."
              />
            </div>

            <label style={{ display: 'flex', alignItems: 'center', gap: '8px', fontSize: '0.82rem', color: 'var(--text-primary)', cursor: 'pointer' }}>
              <input
                type="checkbox"
                checked={routineEditor.isRoutineActive}
                onChange={(e) => setRoutineEditor({ ...routineEditor, isRoutineActive: e.target.checked })}
              />
              <span>Active daily (resets automatically every day)</span>
            </label>

            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginTop: '0.25rem' }}>
              {routineEditor.mode === 'edit' && routineEditor.task ? (
                <button
                  type="button"
                  className="btn btn-danger btn-sm"
                  onClick={async () => {
                    if (routineEditor.task) await removeTask(routineEditor.task.id);
                    setRoutineEditor(null);
                    showToast('Routine moved to Recycle Bin');
                  }}
                >
                  Delete
                </button>
              ) : (
                <span />
              )}
              <div style={{ display: 'flex', gap: '0.5rem' }}>
                <button type="button" className="btn btn-secondary btn-sm" onClick={() => setRoutineEditor(null)}>
                  Cancel
                </button>
                <button type="submit" className="btn btn-primary btn-sm">
                  {routineEditor.mode === 'edit' ? 'Save Routine' : 'Add Routine'}
                </button>
              </div>
            </div>
          </form>
        </div>
      )}
      {/* Reusable Three-Dot Mobile Action Menu for Today's Missions */}
      <MobileTaskActionMenu
        task={missionMenuTask}
        anchorRect={missionMenuAnchorRect}
        isOpen={Boolean(missionMenuTask)}
        onClose={() => {
          setMissionMenuTask(null);
          setMissionMenuAnchorRect(null);
        }}
        onEditTask={(t) => {
          if (t.isRoutine || (t.recurring && t.recurring !== 'none')) {
            setRoutineEditor({
              mode: 'edit',
              task: t,
              title: t.title,
              startTime: t.startTime || '',
              lifeArea: t.lifeArea || 'health',
              notes: t.notes || '',
              isRoutineActive: t.isRoutineActive !== false,
            });
          } else {
            setEditingMissionTask(t);
          }
        }}
      />

      {/* Existing Task Edit Modal for Home Tasks */}
      <TaskEditModal
        isOpen={Boolean(editingMissionTask)}
        onClose={() => setEditingMissionTask(null)}
        initialTask={editingMissionTask}
        onSave={async (patch) => {
          if (!editingMissionTask) return;
          await updateTask({
            ...editingMissionTask,
            ...patch,
            updatedAt: new Date().toISOString(),
          });
          setEditingMissionTask(null);
        }}
      />
      <FocusModeOverlay
        task={focusTask}
        onClose={() => setFocusTask(null)}
        onUpdateTask={async (updated) => {
          await updateTask(updated);
          setFocusTask(updated);
        }}
        onCompleteTask={async (t) => {
          await handleCompleteMission(t.id, false);
        }}
      />
      <RecycleBinPopover
        isOpen={isRecycleBinOpen}
        anchorRef={recycleBtnRef}
        deletedTasks={deletedTasks}
        onClose={() => setIsRecycleBinOpen(false)}
        onRestore={(id) => restoreTask(id, { revertCompletion: true })}
        onPermanentDelete={permanentDeleteTask}
        onEmptyBin={emptyRecycleBin}
        onToast={showToast}
      />
      {bulkConfirmOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="bulk-complete-title"
          style={{
            position: 'fixed',
            inset: 0,
            zIndex: 1000,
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
              width: '100%',
              maxWidth: '400px',
              borderRadius: '16px',
              background: 'var(--bg-surface, #0f172a)',
              border: '1px solid var(--border, rgba(255,255,255,0.12))',
              padding: '20px',
              boxShadow: '0 24px 48px rgba(0,0,0,0.45)',
            }}
          >
            <h3
              id="bulk-complete-title"
              style={{ margin: '0 0 8px', fontSize: '1rem', fontWeight: 700, color: 'var(--text-primary)' }}
            >
              Complete all pending tasks?
            </h3>
            <p style={{ margin: '0 0 18px', fontSize: '0.85rem', color: 'var(--text-secondary)', lineHeight: 1.5 }}>
              You are about to complete {eligiblePendingOccurrences.length} pending{' '}
              {eligiblePendingOccurrences.length === 1 ? 'task' : 'tasks'} in Today&apos;s Missions.
              This action will update their completion status.
            </p>
            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '10px' }}>
              <button
                type="button"
                className="btn btn-secondary btn-sm"
                disabled={bulkLoading}
                onClick={() => setBulkConfirmOpen(false)}
              >
                Cancel
              </button>
              <button
                type="button"
                className="btn btn-primary btn-sm"
                disabled={bulkLoading}
                onClick={handleConfirmBulkComplete}
                style={{
                  background: '#10b981',
                  borderColor: '#10b981',
                  color: '#022c22',
                  fontWeight: 700,
                }}
              >
                {bulkLoading ? 'Completing…' : 'Complete All'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
