/* oxlint-disable react/only-export-components */
import React, { useState, useMemo, useEffect, useRef } from 'react';
import {
  Clock,
  Plus,
  ChevronLeft,
  ChevronRight,
  Calendar,
  Check,
  CheckCircle2,
  Edit3,
  Trash2,
  TrendingUp,
  Sun,
  BookOpen,
  GraduationCap,
  Coffee,
  Laptop,
  Code2,
  RefreshCw,
  BarChart3,
  Moon,
  Dumbbell,
  Target,
  MoreVertical,
  CornerUpRight,
  X,
} from 'lucide-react';
import { useApp } from '../../context/AppContext';
import { useAuth } from '../../context/AuthContext';
import { useEscapeKey } from '../../hooks/useEscapeKey';
import type { Task, LifeArea, TaskPriority } from '../../types';
import { today, formatDate } from '../../utils/dates';
import TimetableScheduledBadge from '../common/TimetableScheduledBadge';
import {
  loadDraft,
  loadLocalDraft,
  saveDraft,
  saveLocalDraft,
  clearAllDrafts,
  hasDraftContent,
  DEFAULT_DRAFT_START_TIME,
  DEFAULT_DRAFT_AREA,
  DEFAULT_DRAFT_PRIORITY,
  type TimetableMissionDraft,
} from '../../services/timetableDraftService';

// Helper to format time into "04:00 AM"
export function formatTimetableTime(timeStr?: string): string {
  if (!timeStr) return '';
  const trimmed = timeStr.trim();
  if (trimmed.toLowerCase().includes('am') || trimmed.toLowerCase().includes('pm')) {
    return trimmed;
  }
  const parts = trimmed.split(':');
  if (parts.length < 2) return trimmed;
  const h = parseInt(parts[0], 10);
  const m = parseInt(parts[1], 10);
  if (isNaN(h) || isNaN(m)) return trimmed;
  const ampm = h >= 12 ? 'PM' : 'AM';
  const hour = h % 12 || 12;
  const hourPadded = String(hour).padStart(2, '0');
  const minPadded = String(m).padStart(2, '0');
  return `${hourPadded}:${minPadded} ${ampm}`;
}

// Convert time string to minutes for chronological sorting
export function timeToMinutes(timeStr?: string): number {
  if (!timeStr) return 9999;
  const clean = timeStr.trim().toUpperCase();
  const isPM = clean.includes('PM');
  const isAM = clean.includes('AM');
  const noAmPm = clean.replace(/[AP]M/, '').trim();
  const [hStr, mStr] = noAmPm.split(':');
  let h = parseInt(hStr, 10);
  const m = parseInt(mStr || '0', 10);
  if (isNaN(h)) return 9999;
  if (isPM && h < 12) h += 12;
  if (isAM && h === 12) h = 0;
  return h * 60 + (isNaN(m) ? 0 : m);
}

// Dynamically resolve category/mission icon
export function getTimetableIcon(title: string, area?: LifeArea) {
  const t = (title || '').toLowerCase();
  if (t.includes('wake') || t.includes('morning') || t.includes('freshen') || t.includes('breakfast') || t.includes('sun')) {
    return <Sun size={18} color="#fbbf24" />;
  }
  if (t.includes('ready') || t.includes('shower') || t.includes('prep') || t.includes('clean') || t.includes('dress')) {
    return <CheckCircle2 size={18} color="#34d399" />;
  }
  if (t.includes('study') || t.includes('reading') || t.includes('book') || t.includes('dsa') || t.includes('learn') || t.includes('course') || t.includes('java')) {
    return <BookOpen size={18} color="#60a5fa" />;
  }
  if (t.includes('college') || t.includes('school') || t.includes('university') || t.includes('exam') || t.includes('degree') || t.includes('class') || t.includes('lecture')) {
    return <GraduationCap size={18} color="#a78bfa" />;
  }
  if (t.includes('lunch') || t.includes('dinner') || t.includes('break') || t.includes('snack') || t.includes('coffee') || t.includes('tea') || t.includes('eat')) {
    return <Coffee size={18} color="#38bdf8" />;
  }
  if (t.includes('project') || t.includes('code') || t.includes('dev') || t.includes('program') || t.includes('build') || t.includes('app') || t.includes('git')) {
    return <Code2 size={18} color="#c084fc" />;
  }
  if (t.includes('revision') || t.includes('review') || t.includes('sync') || t.includes('repeat') || t.includes('recap')) {
    return <RefreshCw size={18} color="#06b6d4" />;
  }
  if (t.includes('exercise') || t.includes('gym') || t.includes('workout') || t.includes('walk') || t.includes('run') || t.includes('fitness')) {
    return <Dumbbell size={18} color="#f472b6" />;
  }
  if (t.includes('plan') || t.includes('strategy') || t.includes('chart') || t.includes('analytics') || t.includes('metric')) {
    return <BarChart3 size={18} color="#38bdf8" />;
  }
  if (t.includes('night') || t.includes('sleep') || t.includes('bed') || t.includes('tomorrow')) {
    return <Moon size={18} color="#818cf8" />;
  }
  if (t.includes('laptop') || t.includes('work') || t.includes('meeting') || t.includes('office') || area === 'work') {
    return <Laptop size={18} color="#a855f7" />;
  }
  return <Target size={18} color="#c084fc" />;
}

// 4-Point Diamond Star Component matching the screenshot
function DiamondStar({ size = 18, color = 'var(--accent)', glow = false }: { size?: number; color?: string; glow?: boolean }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      style={{
        filter: glow ? `drop-shadow(0 0 4px ${color})` : 'none',
        display: 'inline-block',
        verticalAlign: 'middle',
      }}
    >
      <path
        d="M12 0L14.7 9.3L24 12L14.7 14.7L12 24L9.3 14.7L0 12L9.3 9.3L12 0Z"
        fill={color}
      />
    </svg>
  );
}

interface DailyTimetableProps {
  onNavigateSection?: (section: string) => void;
}

export default function DailyTimetable({ onNavigateSection: _onNavigateSection }: DailyTimetableProps) {
  const { tasks, addTask, updateTask, completeTask, removeTask } = useApp();
  const { user } = useAuth();

  // Selected date defaults to today
  const [selectedDate, setSelectedDate] = useState<string>(today());
  const [currentTime, setCurrentTime] = useState<Date>(new Date());

  // Modals & Menu states
  const [isAddModalOpen, setIsAddModalOpen] = useState(false);
  const [editingTask, setEditingTask] = useState<Task | null>(null);
  const [activeMenuTaskId, setActiveMenuTaskId] = useState<string | null>(null);
  const [timeChangeTaskId, setTimeChangeTaskId] = useState<string | null>(null);
  const [tempStartTime, setTempStartTime] = useState<string>('08:00');
  const [tempEndTime, setTempEndTime] = useState<string>('');
  const [showUnscheduledDrawer, setShowUnscheduledDrawer] = useState(true);

  // Form states for Add / Edit
  const [modalTitle, setModalTitle] = useState('');
  const [modalStartTime, setModalStartTime] = useState(DEFAULT_DRAFT_START_TIME);
  const [modalEndTime, setModalEndTime] = useState('');
  const [modalArea, setModalArea] = useState<LifeArea>(DEFAULT_DRAFT_AREA);
  const [modalPriority, setModalPriority] = useState<TaskPriority>(DEFAULT_DRAFT_PRIORITY);
  const [modalNotes, setModalNotes] = useState('');

  // Draft auto-save and recovery state
  const [draftStatus, setDraftStatus] = useState<'idle' | 'saving' | 'saved' | 'error'>('idle');
  const [hasActiveDraft, setHasActiveDraft] = useState(false);

  useEscapeKey(isAddModalOpen, () => setIsAddModalOpen(false));
  useEscapeKey(Boolean(activeMenuTaskId), () => setActiveMenuTaskId(null));
  useEscapeKey(Boolean(timeChangeTaskId), () => setTimeChangeTaskId(null));
  const debounceTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const isInitialMountRef = useRef(true);

  // Synchronous and asynchronous draft recovery on mount or user change
  useEffect(() => {
    let isCancelled = false;

    // 1. Instant local storage recovery
    const local = loadLocalDraft(user?.id);
    if (local && hasDraftContent(local) && !editingTask) {
      setModalTitle((prev) => (prev ? prev : local.title || ''));
      setModalStartTime((prev) => (prev !== DEFAULT_DRAFT_START_TIME ? prev : local.startTime || DEFAULT_DRAFT_START_TIME));
      setModalEndTime((prev) => (prev ? prev : local.endTime || ''));
      setModalArea((prev) => (prev !== DEFAULT_DRAFT_AREA ? prev : local.area || DEFAULT_DRAFT_AREA));
      setModalPriority((prev) => (prev !== DEFAULT_DRAFT_PRIORITY ? prev : local.priority || DEFAULT_DRAFT_PRIORITY));
      setModalNotes((prev) => (prev ? prev : local.notes || ''));
      setHasActiveDraft(true);
      setDraftStatus('saved');
    }

    // 2. Cloud recovery for authenticated users (across devices / after login)
    if (user?.id) {
      loadDraft(user.id)
        .then((draft) => {
          if (isCancelled || !draft || !hasDraftContent(draft) || editingTask) return;
          setModalTitle(draft.title || '');
          setModalStartTime(draft.startTime || DEFAULT_DRAFT_START_TIME);
          setModalEndTime(draft.endTime || '');
          setModalArea(draft.area || DEFAULT_DRAFT_AREA);
          setModalPriority(draft.priority || DEFAULT_DRAFT_PRIORITY);
          setModalNotes(draft.notes || '');
          setHasActiveDraft(true);
          setDraftStatus('saved');
        })
        .catch(() => {});
    }

    return () => {
      isCancelled = true;
    };
  }, [user?.id, editingTask]);

  // Auto-save draft on form field changes with debounce
  useEffect(() => {
    // Never overwrite or auto-save draft while user is editing an existing task
    if (editingTask) return;

    if (isInitialMountRef.current) {
      isInitialMountRef.current = false;
      return;
    }

    const currentDraft: TimetableMissionDraft = {
      title: modalTitle,
      startTime: modalStartTime,
      endTime: modalEndTime,
      area: modalArea,
      priority: modalPriority,
      notes: modalNotes,
      updatedAt: new Date().toISOString(),
    };

    const hasContent = hasDraftContent(currentDraft);

    if (hasContent) {
      setHasActiveDraft(true);
      setDraftStatus('saving');

      // 1. Immediately save to localStorage (zero latency, resilient against instant close/refresh)
      saveLocalDraft(currentDraft, user?.id);

      // 2. Debounce cloud persistence (~750ms)
      if (debounceTimerRef.current) clearTimeout(debounceTimerRef.current);
      debounceTimerRef.current = setTimeout(async () => {
        try {
          const res = await saveDraft(currentDraft, user?.id);
          if (res.cloudSynced || !user) {
            setDraftStatus('saved');
          } else if (res.error) {
            setDraftStatus('error');
          } else {
            setDraftStatus('saved');
          }
        } catch {
          setDraftStatus('error');
        }
      }, 750);
    } else {
      if (hasActiveDraft) {
        if (debounceTimerRef.current) clearTimeout(debounceTimerRef.current);
        clearAllDrafts(user?.id);
        setHasActiveDraft(false);
        setDraftStatus('idle');
      }
    }

    return () => {
      if (debounceTimerRef.current) clearTimeout(debounceTimerRef.current);
    };
  }, [modalTitle, modalStartTime, modalEndTime, modalArea, modalPriority, modalNotes, editingTask, user?.id]);

  // Window beforeunload / pagehide listener: ensure immediate synchronous local flush
  useEffect(() => {
    const handleBeforeUnload = () => {
      if (!editingTask) {
        const currentDraft: TimetableMissionDraft = {
          title: modalTitle,
          startTime: modalStartTime,
          endTime: modalEndTime,
          area: modalArea,
          priority: modalPriority,
          notes: modalNotes,
          updatedAt: new Date().toISOString(),
        };
        if (hasDraftContent(currentDraft)) {
          saveLocalDraft(currentDraft, user?.id);
        }
      }
    };

    window.addEventListener('beforeunload', handleBeforeUnload);
    window.addEventListener('pagehide', handleBeforeUnload);
    return () => {
      window.removeEventListener('beforeunload', handleBeforeUnload);
      window.removeEventListener('pagehide', handleBeforeUnload);
    };
  }, [modalTitle, modalStartTime, modalEndTime, modalArea, modalPriority, modalNotes, editingTask, user?.id]);

  // Update current time every minute
  useEffect(() => {
    const timer = setInterval(() => setCurrentTime(new Date()), 60000);
    return () => clearInterval(timer);
  }, []);

  const isSelectedDateToday = selectedDate === today();

  // Day navigation
  const handlePrevDay = () => {
    const d = new Date(selectedDate);
    d.setDate(d.getDate() - 1);
    setSelectedDate(d.toISOString().slice(0, 10));
  };

  const handleNextDay = () => {
    const d = new Date(selectedDate);
    d.setDate(d.getDate() + 1);
    setSelectedDate(d.toISOString().slice(0, 10));
  };

  const handleJumpToToday = () => {
    setSelectedDate(today());
  };

  // Filter tasks for the selected date
  const { scheduledTasks, unscheduledTasks } = useMemo(() => {
    const dayTasks = tasks.filter((t) => {
      if (t.isDeleted) return false;
      const tDate = (t.scheduledDate || t.targetDate || t.dueDate || '').slice(0, 10);
      return tDate === selectedDate;
    });

    const scheduled = dayTasks.filter((t) => Boolean(t.startTime || t.plannedStartTime));
    const unscheduled = dayTasks.filter((t) => !t.startTime && !t.plannedStartTime);

    // Sort scheduled chronologically
    scheduled.sort((a, b) => {
      const timeA = timeToMinutes(a.startTime || a.plannedStartTime);
      const timeB = timeToMinutes(b.startTime || b.plannedStartTime);
      return timeA - timeB;
    });

    return { scheduledTasks: scheduled, unscheduledTasks: unscheduled };
  }, [tasks, selectedDate]);

  // Current system minutes from midnight
  const currentMinutes = useMemo(() => {
    return currentTime.getHours() * 60 + currentTime.getMinutes();
  }, [currentTime]);

  // Identify active / upcoming missions
  const activeMissionIndex = useMemo(() => {
    if (!isSelectedDateToday || scheduledTasks.length === 0) return -1;

    // First check if any mission is currently active by time window
    const activeIdx = scheduledTasks.findIndex((t) => {
      if (t.status === 'completed') return false;
      const startMin = timeToMinutes(t.startTime || t.plannedStartTime);
      const endMin = t.endTime ? timeToMinutes(t.endTime) : startMin + 60;
      return currentMinutes >= startMin && currentMinutes < endMin;
    });

    if (activeIdx !== -1) return activeIdx;

    // Otherwise find the first upcoming incomplete mission
    const upcomingIdx = scheduledTasks.findIndex((t) => {
      if (t.status === 'completed') return false;
      const startMin = timeToMinutes(t.startTime || t.plannedStartTime);
      return startMin > currentMinutes;
    });

    if (upcomingIdx !== -1) return upcomingIdx;

    // Fallback to first incomplete mission
    const firstIncomplete = scheduledTasks.findIndex((t) => t.status !== 'completed');
    return firstIncomplete !== -1 ? firstIncomplete : 0;
  }, [scheduledTasks, isSelectedDateToday, currentMinutes]);

  // Stats calculation
  const totalTasks = scheduledTasks.length;
  const completedTasks = scheduledTasks.filter((t) => t.status === 'completed').length;
  const completionPercent = totalTasks > 0 ? Math.round((completedTasks / totalTasks) * 100) : 0;

  // Toggle mission completion
  const handleToggleComplete = async (taskId: string) => {
    await completeTask(taskId);
  };

  // Open modal to add a brand new mission (restoring any existing draft)
  const handleOpenAddModal = async () => {
    setEditingTask(null);

    // Check if we have an active draft in memory
    const current = {
      title: modalTitle,
      startTime: modalStartTime,
      endTime: modalEndTime,
      area: modalArea,
      priority: modalPriority,
      notes: modalNotes,
    };

    if (hasDraftContent(current)) {
      setHasActiveDraft(true);
      setDraftStatus('saved');
    } else {
      // Check storage / cloud
      const draft = await loadDraft(user?.id);
      if (draft && hasDraftContent(draft)) {
        setModalTitle(draft.title || '');
        setModalStartTime(draft.startTime || DEFAULT_DRAFT_START_TIME);
        setModalEndTime(draft.endTime || '');
        setModalArea(draft.area || DEFAULT_DRAFT_AREA);
        setModalPriority(draft.priority || DEFAULT_DRAFT_PRIORITY);
        setModalNotes(draft.notes || '');
        setHasActiveDraft(true);
        setDraftStatus('saved');
      } else {
        setModalTitle('');
        setModalStartTime(DEFAULT_DRAFT_START_TIME);
        setModalEndTime('');
        setModalArea(DEFAULT_DRAFT_AREA);
        setModalPriority(DEFAULT_DRAFT_PRIORITY);
        setModalNotes('');
        setHasActiveDraft(false);
        setDraftStatus('idle');
      }
    }

    setIsAddModalOpen(true);
  };

  // Open modal to edit existing mission
  const handleOpenEditModal = (t: Task) => {
    setEditingTask(t);
    setModalTitle(t.title);
    setModalStartTime(t.startTime || t.plannedStartTime || DEFAULT_DRAFT_START_TIME);
    setModalEndTime(t.endTime || '');
    setModalArea(t.lifeArea || DEFAULT_DRAFT_AREA);
    setModalPriority(t.priority || DEFAULT_DRAFT_PRIORITY);
    setModalNotes(t.notes || t.description || '');
    setIsAddModalOpen(true);
    setActiveMenuTaskId(null);
  };

  // Explicitly discard the current draft and reset fields
  const handleDiscardDraft = async () => {
    if (window.confirm('Discard this draft and clear the entered information?')) {
      if (debounceTimerRef.current) clearTimeout(debounceTimerRef.current);
      await clearAllDrafts(user?.id);
      setModalTitle('');
      setModalStartTime(DEFAULT_DRAFT_START_TIME);
      setModalEndTime('');
      setModalArea(DEFAULT_DRAFT_AREA);
      setModalPriority(DEFAULT_DRAFT_PRIORITY);
      setModalNotes('');
      setHasActiveDraft(false);
      setDraftStatus('idle');
    }
  };

  // Save add or edit
  const handleSaveModal = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!modalTitle.trim()) return;

    if (editingTask) {
      await updateTask({
        ...editingTask,
        title: modalTitle.trim(),
        startTime: modalStartTime || undefined,
        plannedStartTime: modalStartTime || undefined,
        endTime: modalEndTime || undefined,
        lifeArea: modalArea,
        priority: modalPriority,
        notes: modalNotes.trim() || undefined,
        targetDate: selectedDate,
        dueDate: selectedDate,
        scheduledDate: selectedDate,
      });
      setIsAddModalOpen(false);
      setEditingTask(null);
    } else {
      // Create new mission — if creation fails, error is caught and draft is retained!
      try {
        await addTask({
          title: modalTitle.trim(),
          startTime: modalStartTime || undefined,
          plannedStartTime: modalStartTime || undefined,
          endTime: modalEndTime || undefined,
          lifeArea: modalArea,
          priority: modalPriority,
          status: 'not-started',
          notes: modalNotes.trim() || undefined,
          targetDate: selectedDate,
          dueDate: selectedDate,
          scheduledDate: selectedDate,
        });

        // Mission successfully created: now clear the draft!
        if (debounceTimerRef.current) clearTimeout(debounceTimerRef.current);
        await clearAllDrafts(user?.id);
        setModalTitle('');
        setModalStartTime(DEFAULT_DRAFT_START_TIME);
        setModalEndTime('');
        setModalArea(DEFAULT_DRAFT_AREA);
        setModalPriority(DEFAULT_DRAFT_PRIORITY);
        setModalNotes('');
        setHasActiveDraft(false);
        setDraftStatus('idle');

        setIsAddModalOpen(false);
        setEditingTask(null);
      } catch (err) {
        // Mission creation failed! Keep draft intact so the user can retry
        console.error('Failed to create mission from draft', err);
        alert('Failed to create mission. Your draft has been retained so you can retry.');
      }
    }
  };

  // Remove from timetable without deleting the mission (clears scheduling fields)
  const handleRemoveFromTimetable = async (t: Task) => {
    await updateTask({
      ...t,
      startTime: undefined,
      plannedStartTime: undefined,
      endTime: undefined,
      targetDate: t.targetDate || selectedDate,
      dueDate: t.dueDate || selectedDate,
      scheduledDate: t.scheduledDate || selectedDate,
    });
    setActiveMenuTaskId(null);
  };

  // Postpone mission to tomorrow
  const handlePostponeToTomorrow = async (t: Task) => {
    const d = new Date(selectedDate);
    d.setDate(d.getDate() + 1);
    const tomorrowStr = d.toISOString().slice(0, 10);

    await updateTask({
      ...t,
      targetDate: tomorrowStr,
      dueDate: tomorrowStr,
      scheduledDate: tomorrowStr,
    });
    setActiveMenuTaskId(null);
  };

  // Quick assign time to an unscheduled mission
  const handleQuickAssignTime = (t: Task) => {
    setTimeChangeTaskId(t.id);
    setTempStartTime(t.startTime || t.plannedStartTime || '08:00');
    setTempEndTime(t.endTime || '');
  };

  const handleSaveQuickTime = async (taskId: string) => {
    const t = tasks.find((item) => item.id === taskId);
    if (!t) return;

    await updateTask({
      ...t,
      startTime: tempStartTime,
      plannedStartTime: tempStartTime,
      endTime: tempEndTime || undefined,
      targetDate: selectedDate,
      dueDate: selectedDate,
      scheduledDate: selectedDate,
    });
    setTimeChangeTaskId(null);
  };

  // Delete mission with confirmation
  const handleDeleteTask = async (taskId: string) => {
    if (window.confirm('Are you sure you want to delete this mission?')) {
      await removeTask(taskId);
      setActiveMenuTaskId(null);
    }
  };

  return (
    <div
      className="daily-timetable-wrapper"
      style={{
        width: '100%',
        maxWidth: '100vw',
        overflowX: 'hidden',
        boxSizing: 'border-box',
        margin: '0 auto',
        padding: '0.25rem 0.5rem calc(96px + env(safe-area-inset-bottom, 24px))',
        display: 'flex',
        flexDirection: 'column',
        gap: '1.25rem',
      }}
    >
      {/* Main Tokenized Timetable Card */}
      <div
        className="card timetable-glass-panel"
        style={{
          borderRadius: 'var(--radius-lg)',
          padding: 'var(--space-5)',
          display: 'flex',
          flexDirection: 'column',
          gap: 'var(--space-5)',
          position: 'relative',
        }}
      >
        {/* Top Header: Clock + Title "Daily Timetable" + Date Controls */}
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            flexWrap: 'wrap',
            gap: 'var(--space-3)',
            borderBottom: '1px solid var(--border)',
            paddingBottom: 'var(--space-4)',
          }}
        >
          {/* Left: Clean Clock Tray + Title */}
          <div style={{ display: 'flex', alignItems: 'center', gap: 'var(--space-3)' }}>
            <div
              style={{
                width: '42px',
                height: '42px',
                borderRadius: 'var(--radius-md)',
                background: 'var(--accent-soft)',
                border: '1px solid var(--accent-border)',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                color: 'var(--accent)',
                flexShrink: 0,
              }}
            >
              <Clock size={20} />
            </div>

            <div>
              <h2
                style={{
                  margin: 0,
                  fontSize: 'var(--text-xl)',
                  fontWeight: 700,
                  letterSpacing: 'var(--tracking-tight)',
                  fontFamily: 'var(--font-display)',
                  color: 'var(--text-primary)',
                }}
              >
                Daily Timetable
              </h2>
              <p
                style={{
                  margin: '2px 0 0',
                  fontSize: 'var(--text-xs)',
                  color: 'var(--text-muted)',
                  fontWeight: 500,
                }}
              >
                Time-blocked daily execution schedule
              </p>
            </div>
          </div>

          {/* Right: Date Navigation & Quick Add */}
          <div style={{ display: 'flex', alignItems: 'center', gap: 'var(--space-2)', flexWrap: 'wrap' }}>
            {/* Day Nav: Prev, Date, Next */}
            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                background: 'var(--bg-surface-2)',
                border: '1px solid var(--border)',
                borderRadius: 'var(--radius-md)',
                padding: '2px 6px',
                gap: '4px',
              }}
            >
              <button
                type="button"
                className="btn-icon"
                onClick={handlePrevDay}
                aria-label="Previous day"
                style={{
                  width: '28px',
                  height: '28px',
                  border: 'none',
                  background: 'transparent',
                  color: 'var(--text-secondary)',
                }}
              >
                <ChevronLeft size={16} />
              </button>

              <label
                className="tabular-nums"
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: '6px',
                  fontSize: '0.8rem',
                  fontWeight: 600,
                  color: isSelectedDateToday ? 'var(--accent)' : 'var(--text-primary)',
                  cursor: 'pointer',
                  padding: '2px 6px',
                }}
              >
                <Calendar size={13} style={{ color: 'var(--accent)' }} />
                <span>{isSelectedDateToday ? 'Today' : formatDate(selectedDate)}</span>
                <input
                  type="date"
                  value={selectedDate}
                  onChange={(e) => e.target.value && setSelectedDate(e.target.value)}
                  style={{
                    opacity: 0,
                    width: '1px',
                    height: '1px',
                    position: 'absolute',
                    pointerEvents: 'none',
                  }}
                />
              </label>

              <button
                type="button"
                className="btn-icon"
                onClick={handleNextDay}
                aria-label="Next day"
                style={{
                  width: '28px',
                  height: '28px',
                  border: 'none',
                  background: 'transparent',
                  color: 'var(--text-secondary)',
                }}
              >
                <ChevronRight size={16} />
              </button>
            </div>

            {!isSelectedDateToday && (
              <button
                type="button"
                className="btn btn-secondary btn-sm"
                onClick={handleJumpToToday}
              >
                Today
              </button>
            )}

            <button
              type="button"
              className="btn btn-primary btn-sm"
              onClick={handleOpenAddModal}
            >
              <Plus size={15} /> Add Mission
            </button>
          </div>
        </div>

        {/* Timetable List Section with clean vertical rail */}
        <div style={{ position: 'relative', paddingLeft: '1.8rem', minHeight: '260px' }}>
          {/* Vertical rail line */}
          <div
            style={{
              position: 'absolute',
              left: '11px',
              top: '20px',
              bottom: '24px',
              width: '2px',
              background: 'var(--border-strong)',
            }}
          />

          {scheduledTasks.length === 0 ? (
            <div
              style={{
                padding: '2.5rem 1.5rem',
                textAlign: 'center',
                background: 'var(--bg-surface-2)',
                borderRadius: 'var(--radius-lg)',
                border: '1px dashed var(--border-strong)',
                display: 'flex',
                flexDirection: 'column',
                alignItems: 'center',
                gap: '12px',
                margin: '10px 0',
              }}
            >
              <div
                style={{
                  width: '44px',
                  height: '44px',
                  borderRadius: 'var(--radius-md)',
                  background: 'var(--accent-soft)',
                  border: '1px solid var(--accent-border)',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  color: 'var(--accent)',
                }}
              >
                <Clock size={20} />
              </div>
              <div>
                <h4 style={{ margin: '0 0 4px', fontSize: 'var(--text-base)', fontWeight: 700, color: 'var(--text-primary)' }}>
                  No Timetable Missions for {isSelectedDateToday ? 'Today' : selectedDate}
                </h4>
                <p style={{ margin: 0, fontSize: '0.8rem', color: 'var(--text-muted)', maxWidth: '340px' }}>
                  {unscheduledTasks.length > 0
                    ? `You have ${unscheduledTasks.length} unscheduled mission(s) for this day. Assign a time below or add a new scheduled mission.`
                    : 'Plan your day by adding missions with assigned start times.'}
                </p>
              </div>
              <button
                type="button"
                className="btn btn-primary btn-sm"
                onClick={handleOpenAddModal}
              >
                <Plus size={14} /> Schedule First Mission
              </button>
            </div>
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 'var(--space-2-5)' }}>
              {scheduledTasks.map((t, idx) => {
                const isActiveOrNext = idx === activeMissionIndex;
                const isCompleted = t.status === 'completed';
                const timeStr = formatTimetableTime(t.startTime || t.plannedStartTime);
                const endTimeStr = t.endTime ? formatTimetableTime(t.endTime) : '';
                const displayTime = endTimeStr ? `${timeStr} - ${endTimeStr}` : timeStr;

                // Activity icon
                const icon = getTimetableIcon(t.title, t.lifeArea);

                return (
                  <div
                    key={t.id}
                    style={{
                      position: 'relative',
                      display: 'flex',
                      alignItems: 'center',
                    }}
                  >
                    {/* Rail Node Indicator */}
                    <div
                      style={{
                        position: 'absolute',
                        left: '-1.8rem',
                        width: '24px',
                        height: '24px',
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        zIndex: 2,
                      }}
                    >
                      {isActiveOrNext ? (
                        <DiamondStar size={18} color="var(--accent)" glow={false} />
                      ) : (
                        <div
                          style={{
                            width: '10px',
                            height: '10px',
                            borderRadius: '50%',
                            background: isCompleted ? 'var(--success)' : 'var(--accent)',
                            border: '2px solid var(--bg-surface)',
                          }}
                        />
                      )}
                    </div>

                    {/* Mission Slot Card */}
                    <div
                      className={`timetable-slot ${isActiveOrNext ? 'active-slot' : ''}`}
                      style={{
                        flex: 1,
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'space-between',
                        padding: '0.8rem 1.1rem',
                        borderRadius: 'var(--radius-md)',
                        background: isActiveOrNext
                          ? 'var(--accent-soft)'
                          : isCompleted
                          ? 'var(--success-soft)'
                          : 'var(--bg-surface-2)',
                        border: isActiveOrNext
                          ? '1px solid var(--accent-border)'
                          : isCompleted
                          ? '1px solid var(--success-border)'
                          : '1px solid var(--border)',
                        transition: 'border-color 0.15s ease, background-color 0.15s ease',
                        gap: '12px',
                        flexWrap: 'wrap',
                      }}
                    >
                      {/* Left: Icon, Time, Separator, Title */}
                      <div
                        style={{
                          display: 'flex',
                          alignItems: 'center',
                          gap: '12px',
                          flex: 1,
                          minWidth: '220px',
                        }}
                      >
                        {/* Icon */}
                        <div
                          style={{
                            width: '32px',
                            height: '32px',
                            borderRadius: 'var(--radius-sm)',
                            background: isActiveOrNext ? 'var(--bg-surface)' : 'var(--bg-surface)',
                            border: '1px solid var(--border)',
                            display: 'flex',
                            alignItems: 'center',
                            justifyContent: 'center',
                            flexShrink: 0,
                          }}
                        >
                          {icon}
                        </div>

                        {/* Time */}
                        <span
                          className="tabular-nums"
                          style={{
                            fontSize: '0.84rem',
                            fontWeight: 700,
                            fontFamily: 'var(--font-mono)',
                            color: isCompleted ? 'var(--text-muted)' : 'var(--text-primary)',
                            letterSpacing: '0.01em',
                            whiteSpace: 'nowrap',
                          }}
                        >
                          {displayTime}
                        </span>

                        {/* Subtle Separator */}
                        <span style={{ color: 'var(--border-strong)', fontWeight: 300 }}>|</span>

                        {/* Title & Scheduled Tooltip Badge */}
                        <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
                          <span
                            style={{
                              fontSize: '0.92rem',
                              fontWeight: 600,
                              color: isCompleted ? 'var(--text-muted)' : 'var(--text-primary)',
                              textDecoration: isCompleted ? 'line-through' : 'none',
                            }}
                          >
                            {t.title}
                          </span>
                          <TimetableScheduledBadge />
                        </div>
                      </div>

                      {/* Right: Status Capsule Badge, Checkbox & Actions Menu */}
                      <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
                        {/* Status capsule pill */}
                        {isActiveOrNext && !isCompleted && (
                          <span
                            className="badge"
                            style={{
                              background: 'var(--bg-surface)',
                              border: '1px solid var(--accent-border)',
                              color: 'var(--accent)',
                              gap: '5px',
                            }}
                          >
                            <span
                              style={{
                                width: '6px',
                                height: '6px',
                                borderRadius: '50%',
                                background: 'var(--accent)',
                              }}
                            />
                            Upcoming
                          </span>
                        )}

                        {isCompleted && (
                          <span className="badge badge-success">
                            Completed
                          </span>
                        )}

                        {/* Completion Checkbox Ring */}
                        <button
                          type="button"
                          onClick={() => handleToggleComplete(t.id)}
                          aria-label={`Mark ${t.title} ${isCompleted ? 'incomplete' : 'complete'}`}
                          style={{
                            width: '24px',
                            height: '24px',
                            borderRadius: '50%',
                            border: isCompleted ? 'none' : '2px solid var(--border-strong)',
                            background: isCompleted ? 'var(--success)' : 'transparent',
                            color: '#ffffff',
                            display: 'flex',
                            alignItems: 'center',
                            justifyContent: 'center',
                            cursor: 'pointer',
                            flexShrink: 0,
                            transition: 'background-color 0.15s ease, border-color 0.15s ease',
                          }}
                        >
                          {isCompleted && <Check size={14} strokeWidth={3} />}
                        </button>

                        {/* Actions Menu Dropdown */}
                        <div style={{ position: 'relative' }}>
                          <button
                            type="button"
                            className="btn-icon"
                            onClick={() =>
                              setActiveMenuTaskId(activeMenuTaskId === t.id ? null : t.id)
                            }
                            aria-label="Mission actions"
                            style={{
                              width: '28px',
                              height: '28px',
                              border: 'none',
                              background: 'transparent',
                            }}
                          >
                            <MoreVertical size={16} />
                          </button>

                          {activeMenuTaskId === t.id && (
                            <div
                              className="popover-enter"
                              style={{
                                position: 'absolute',
                                right: 0,
                                top: '100%',
                                zIndex: 100,
                                background: 'var(--bg-elevated)',
                                border: '1px solid var(--border-strong)',
                                borderRadius: 'var(--radius-md)',
                                padding: '6px',
                                minWidth: '195px',
                                maxWidth: 'calc(100vw - 24px)',
                                boxShadow: 'var(--shadow-lg)',
                                display: 'flex',
                                flexDirection: 'column',
                                gap: '2px',
                              }}
                            >
                              <button
                                type="button"
                                className="btn btn-ghost btn-sm"
                                onClick={() => handleOpenEditModal(t)}
                                style={{ justifyContent: 'flex-start', width: '100%' }}
                              >
                                <Edit3 size={14} style={{ color: 'var(--info)' }} /> Edit Mission
                              </button>

                              <button
                                type="button"
                                className="btn btn-ghost btn-sm"
                                onClick={() => handleQuickAssignTime(t)}
                                style={{ justifyContent: 'flex-start', width: '100%' }}
                              >
                                <Clock size={14} style={{ color: 'var(--accent)' }} /> Change Time
                              </button>

                              <button
                                type="button"
                                className="btn btn-ghost btn-sm"
                                onClick={() => handlePostponeToTomorrow(t)}
                                style={{ justifyContent: 'flex-start', width: '100%' }}
                              >
                                <CornerUpRight size={14} style={{ color: 'var(--warning)' }} /> Postpone to Tomorrow
                              </button>

                              <button
                                type="button"
                                className="btn btn-ghost btn-sm"
                                onClick={() => handleRemoveFromTimetable(t)}
                                style={{ justifyContent: 'flex-start', width: '100%', color: 'var(--text-secondary)' }}
                              >
                                <X size={14} /> Remove from Timetable
                              </button>

                              <div style={{ height: '1px', background: 'var(--border)', margin: '2px 0' }} />

                              <button
                                type="button"
                                className="btn btn-ghost btn-sm"
                                onClick={() => handleDeleteTask(t.id)}
                                style={{ justifyContent: 'flex-start', width: '100%', color: 'var(--danger)' }}
                              >
                                <Trash2 size={14} /> Delete Mission
                              </button>
                            </div>
                          )}
                        </div>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        {/* Quick Time Change Modal / Popover */}
        {timeChangeTaskId && (
          <div
            style={{
              padding: 'var(--space-4)',
              background: 'var(--bg-elevated)',
              borderRadius: 'var(--radius-md)',
              border: '1px solid var(--border-strong)',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              gap: '12px',
              flexWrap: 'wrap',
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
              <Clock size={16} style={{ color: 'var(--accent)' }} />
              <span style={{ fontSize: '0.82rem', fontWeight: 700, color: 'var(--text-primary)' }}>
                Set Scheduled Time:
              </span>
            </div>

            <div style={{ display: 'flex', alignItems: 'center', gap: '10px', flexWrap: 'wrap' }}>
              <label style={{ fontSize: '0.75rem', color: 'var(--text-secondary)', display: 'flex', alignItems: 'center', gap: '6px' }}>
                Start:
                <input
                  type="time"
                  value={tempStartTime}
                  onChange={(e) => setTempStartTime(e.target.value)}
                  className="input tabular-nums"
                  style={{ width: 'auto', padding: '4px 8px', fontSize: '0.8rem' }}
                />
              </label>

              <label style={{ fontSize: '0.75rem', color: 'var(--text-secondary)', display: 'flex', alignItems: 'center', gap: '6px' }}>
                End (opt):
                <input
                  type="time"
                  value={tempEndTime}
                  onChange={(e) => setTempEndTime(e.target.value)}
                  className="input tabular-nums"
                  style={{ width: 'auto', padding: '4px 8px', fontSize: '0.8rem' }}
                />
              </label>

              <button
                type="button"
                className="btn btn-primary btn-xs"
                onClick={() => handleSaveQuickTime(timeChangeTaskId)}
              >
                Save
              </button>

              <button
                type="button"
                className="btn btn-secondary btn-xs"
                onClick={() => setTimeChangeTaskId(null)}
              >
                Cancel
              </button>
            </div>
          </div>
        )}

        {/* Unscheduled Today Missions Drawer */}
        {unscheduledTasks.length > 0 && (
          <div
            style={{
              marginTop: '0.5rem',
              padding: 'var(--space-4)',
              background: 'var(--bg-surface-2)',
              borderRadius: 'var(--radius-lg)',
              border: '1px solid var(--border)',
              display: 'flex',
              flexDirection: 'column',
              gap: '10px',
            }}
          >
            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                cursor: 'pointer',
              }}
              onClick={() => setShowUnscheduledDrawer(!showUnscheduledDrawer)}
            >
              <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
                <Target size={15} style={{ color: 'var(--accent)' }} />
                <span style={{ fontSize: '0.84rem', fontWeight: 700, color: 'var(--text-primary)' }}>
                  Unscheduled Today Missions ({unscheduledTasks.length})
                </span>
                <span style={{ fontSize: '0.72rem', color: 'var(--text-muted)' }}>
                  • Ready to schedule onto timeline
                </span>
              </div>
              <button
                type="button"
                className="btn btn-ghost btn-xs"
                style={{ color: 'var(--accent)' }}
              >
                {showUnscheduledDrawer ? 'Hide' : 'Show'}
              </button>
            </div>

            {showUnscheduledDrawer && (
              <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
                {unscheduledTasks.map((ut) => (
                  <div
                    key={ut.id}
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      padding: '0.6rem 0.9rem',
                      background: 'var(--bg-surface)',
                      borderRadius: 'var(--radius-md)',
                      border: '1px solid var(--border)',
                      gap: '10px',
                      flexWrap: 'wrap',
                    }}
                  >
                    <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                      <span
                        style={{
                          fontSize: '0.85rem',
                          fontWeight: 600,
                          color: ut.status === 'completed' ? 'var(--text-muted)' : 'var(--text-primary)',
                          textDecoration: ut.status === 'completed' ? 'line-through' : 'none',
                        }}
                      >
                        {ut.title}
                      </span>
                      <span className="badge" style={{ textTransform: 'capitalize' }}>
                        {ut.lifeArea}
                      </span>
                    </div>

                    <button
                      type="button"
                      className="btn btn-secondary btn-xs"
                      onClick={() => handleQuickAssignTime(ut)}
                      style={{ color: 'var(--accent)', borderColor: 'var(--accent-border)', background: 'var(--accent-soft)' }}
                    >
                      <Clock size={11} /> Schedule Time
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {/* Bottom Progress Card */}
        <div
          className="stay-focused-card"
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            padding: 'var(--space-4) var(--space-5)',
            borderRadius: 'var(--radius-lg)',
            background: 'var(--bg-surface-2)',
            border: '1px solid var(--border)',
            marginTop: '0.5rem',
            flexWrap: 'wrap',
            gap: 'var(--space-3)',
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
            <div
              style={{
                width: '36px',
                height: '36px',
                borderRadius: 'var(--radius-md)',
                background: 'var(--accent-soft)',
                border: '1px solid var(--accent-border)',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
              }}
            >
              <DiamondStar size={16} color="var(--accent)" glow={false} />
            </div>

            <div>
              <h4
                style={{
                  margin: 0,
                  fontSize: '0.96rem',
                  fontWeight: 700,
                  color: 'var(--text-primary)',
                }}
              >
                Daily Execution Progress
              </h4>
              <p
                style={{
                  margin: '2px 0 0',
                  fontSize: '0.78rem',
                  color: 'var(--text-muted)',
                  fontWeight: 500,
                }}
              >
                Time-blocked focus keeps priorities protected.
              </p>
            </div>
          </div>

          <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
            {totalTasks > 0 && (
              <span className="badge tabular-nums">
                {completedTasks}/{totalTasks} ({completionPercent}%)
              </span>
            )}
            <div
              style={{
                width: '32px',
                height: '32px',
                borderRadius: 'var(--radius-sm)',
                background: 'var(--accent-soft)',
                color: 'var(--accent)',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
              }}
            >
              <TrendingUp size={16} />
            </div>
          </div>
        </div>
      </div>

      {/* Add / Edit Mission Modal */}
      {isAddModalOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label={editingTask ? 'Edit Timetable Mission' : 'Add Timetable Mission'}
          style={{
            position: 'fixed',
            inset: 0,
            zIndex: 9999,
            background: 'var(--bg-backdrop)',
            backdropFilter: 'blur(6px)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            padding: '1rem',
          }}
          onClick={(e) => {
            if (e.target === e.currentTarget) setIsAddModalOpen(false);
          }}
        >
          <div
            style={{
              background: 'var(--bg-elevated)',
              border: '1px solid var(--border-strong)',
              borderRadius: 'var(--radius-lg)',
              padding: 'var(--space-6)',
              width: '100%',
              maxWidth: '460px',
              boxShadow: 'var(--shadow-lg)',
              display: 'flex',
              flexDirection: 'column',
              gap: 'var(--space-5)',
            }}
          >
            {/* Modal Header */}
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '8px' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '10px', flexWrap: 'wrap' }}>
                <Clock size={18} style={{ color: 'var(--accent)' }} />
                <h3 style={{ margin: 0, fontSize: 'var(--text-lg)', fontWeight: 700, color: 'var(--text-primary)' }}>
                  {editingTask ? 'Edit Timetable Mission' : 'Add Timetable Mission'}
                </h3>
                {!editingTask && hasActiveDraft && (
                  <span
                    className={`badge ${
                      draftStatus === 'saving'
                        ? ''
                        : draftStatus === 'error'
                        ? 'badge-danger'
                        : 'badge-success'
                    }`}
                  >
                    {draftStatus === 'saving' && 'Saving...'}
                    {draftStatus === 'saved' && 'Draft saved'}
                    {draftStatus === 'error' && 'Saved locally'}
                  </span>
                )}
              </div>
              <button
                type="button"
                className="btn-icon"
                onClick={() => setIsAddModalOpen(false)}
                aria-label="Close modal"
                style={{ width: '28px', height: '28px', border: 'none', background: 'transparent' }}
              >
                <X size={16} />
              </button>
            </div>

            {/* Modal Form */}
            <form onSubmit={handleSaveModal} style={{ display: 'flex', flexDirection: 'column', gap: 'var(--space-4)' }}>
              {/* Mission Title */}
              <div>
                <label style={{ display: 'block', fontSize: 'var(--text-xs)', color: 'var(--text-secondary)', fontWeight: 600, marginBottom: '4px' }}>
                  Mission Title *
                </label>
                <input
                  type="text"
                  className="input"
                  required
                  placeholder="e.g. Study (DSA + Java)"
                  value={modalTitle}
                  onChange={(e) => setModalTitle(e.target.value)}
                />
              </div>

              {/* Time Slots: Start Time & End Time */}
              <div className="form-grid-2">
                <div>
                  <label style={{ display: 'block', fontSize: 'var(--text-xs)', color: 'var(--text-secondary)', fontWeight: 600, marginBottom: '4px' }}>
                    Start Time *
                  </label>
                  <input
                    type="time"
                    className="input tabular-nums"
                    required
                    value={modalStartTime}
                    onChange={(e) => setModalStartTime(e.target.value)}
                  />
                </div>

                <div>
                  <label style={{ display: 'block', fontSize: 'var(--text-xs)', color: 'var(--text-muted)', fontWeight: 600, marginBottom: '4px' }}>
                    End Time (Optional)
                  </label>
                  <input
                    type="time"
                    className="input tabular-nums"
                    value={modalEndTime}
                    onChange={(e) => setModalEndTime(e.target.value)}
                  />
                </div>
              </div>

              {/* Category / Life Area */}
              <div className="form-grid-2">
                <div>
                  <label style={{ display: 'block', fontSize: 'var(--text-xs)', color: 'var(--text-secondary)', fontWeight: 600, marginBottom: '4px' }}>
                    Category / Area
                  </label>
                  <select
                    className="input select"
                    value={modalArea}
                    onChange={(e) => setModalArea(e.target.value as LifeArea)}
                  >
                    <option value="growth">Growth / Study</option>
                    <option value="work">Work / Dev</option>
                    <option value="routine">Routine / Habits</option>
                    <option value="health">Health / Fitness</option>
                    <option value="personal">Personal / Leisure</option>
                  </select>
                </div>

                <div>
                  <label style={{ display: 'block', fontSize: 'var(--text-xs)', color: 'var(--text-secondary)', fontWeight: 600, marginBottom: '4px' }}>
                    Priority
                  </label>
                  <select
                    className="input select"
                    value={modalPriority}
                    onChange={(e) => setModalPriority(e.target.value as TaskPriority)}
                  >
                    <option value="low">Low</option>
                    <option value="medium">Medium</option>
                    <option value="high">High</option>
                    <option value="critical">Critical</option>
                  </select>
                </div>
              </div>

              {/* Optional Notes */}
              <div>
                <label style={{ display: 'block', fontSize: 'var(--text-xs)', color: 'var(--text-secondary)', fontWeight: 600, marginBottom: '4px' }}>
                  Notes / Details
                </label>
                <textarea
                  rows={2}
                  className="input"
                  placeholder="Additional focus goals or notes..."
                  value={modalNotes}
                  onChange={(e) => setModalNotes(e.target.value)}
                  style={{ resize: 'vertical' }}
                />
              </div>

              {/* Submit Buttons */}
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '10px', marginTop: '4px' }}>
                <div>
                  {!editingTask && hasActiveDraft && (
                    <button
                      type="button"
                      className="btn btn-ghost btn-sm"
                      onClick={handleDiscardDraft}
                      style={{ color: 'var(--danger)' }}
                    >
                      Discard Draft
                    </button>
                  )}
                </div>

                <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                  <button
                    type="button"
                    className="btn btn-secondary btn-sm"
                    onClick={() => setIsAddModalOpen(false)}
                  >
                    Cancel
                  </button>

                  <button
                    type="submit"
                    className="btn btn-primary btn-sm"
                  >
                    {editingTask ? 'Save Changes' : 'Create Mission'}
                  </button>
                </div>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
