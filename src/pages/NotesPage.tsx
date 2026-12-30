import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  Archive,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  Clock,
  FileText,
  Pin,
  Plus,
  RefreshCw,
  RotateCcw,
  Sparkles,
  Trash2,
  WifiOff,
  X,
} from 'lucide-react';
import { useApp } from '../context/AppContext';
import Modal from '../components/ui/Modal';
import NoteForm from '../components/notes/NoteForm';
import RichMarkdownRenderer from '../components/notes/RichMarkdownRenderer';
import NoteGrid from '../components/notes/NoteGrid';
import NoteList from '../components/notes/NoteList';
import NotesToolbar from '../components/notes/NotesToolbar';
import NotesEmptyState from '../components/notes/NotesEmptyState';
import NotesLoadingState from '../components/notes/NotesLoadingState';
import type { NotesViewMode } from '../components/notes/NoteCard';
import type { NotesCollectionScope } from '../components/notes/NotesFilters';
import type { Note } from '../types';
import {
  NOTE_SORT_OPTIONS,
  loadSortPreference,
  saveSortPreference,
  sortNotes,
  type NoteSortOption,
} from '../utils/sortUtils';
import {
  buildDuplicatedNotePayload,
  getNoteDisplayTitle,
  matchesNoteSearch,
} from '../utils/notePreview';
import { formatSafeErrorMessage } from '../utils/errorUtils';
import { notifyErrorToast, notifySuccessToast } from '../utils/errorToast';
import { runAiPrompt, parseAiJsonArray } from '../services/aiService';
import { today } from '../utils/dates';
import '../components/notes/NotesDashboard.css';

export type NotePageMode = 'all' | 'notes' | 'knowledge';

interface NotesPageProps {
  mode?: NotePageMode;
  hideHeader?: boolean;
  newNoteTrigger?: number;
}

const VIEW_MODE_STORAGE_KEY = 'lifeos.notes.viewMode';
const CATEGORY_FILTER_STORAGE_KEY = 'lifeos.notes.filterCategory';
const NOTES_PAGE_BATCH_SIZE = 24;

const KNOWLEDGE_KEYWORDS = [
  'tech', 'dsa', 'system design', 'placement', 'interview',
  'algorithm', 'data structure', 'leetcode', 'backend', 'frontend',
  'database', 'sql', 'python', 'javascript', 'typescript', 'react',
  'code', 'study', 'architecture', 'api', 'dev', 'engineering',
];

function isKnowledgeNote(note: Note): boolean {
  const cat = (note.category || '').toLowerCase();
  const title = (note.title || '').toLowerCase();
  if (
    cat.includes('technical') ||
    cat.includes('dsa') ||
    cat.includes('system design') ||
    cat.includes('placement') ||
    cat.includes('interview')
  ) {
    return true;
  }
  return KNOWLEDGE_KEYWORDS.some((kw) => cat.includes(kw) || title.includes(kw));
}

function loadSavedViewMode(): NotesViewMode {
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      const saved = window.localStorage.getItem(VIEW_MODE_STORAGE_KEY);
      if (saved === 'list' || saved === 'grid') return saved;
    }
  } catch {
    // ignore storage errors
  }
  return 'grid';
}

function loadSavedCategoryFilter(): string {
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      const saved = window.localStorage.getItem(CATEGORY_FILTER_STORAGE_KEY);
      if (saved && saved.trim()) return saved;
    }
  } catch {
    // ignore storage errors
  }
  return 'All';
}

export default function NotesPage({
  mode = 'all',
  hideHeader = false,
  newNoteTrigger = 0,
}: NotesPageProps = {}) {
  const {
    notes,
    deletedNotes,
    isLoading,
    notesError,
    retryNotesSync,
    addNote,
    updateNote,
    archiveNote,
    moveNoteToRecycleBin,
    restoreDeletedNote,
    permanentDeleteNote,
    emptyNotesRecycleBin,
    addTask,
    settings,
    error,
  } = useApp();

  const [searchInput, setSearchInput] = useState('');
  const [debouncedQuery, setDebouncedQuery] = useState('');
  const [sortBy, setSortBy] = useState<NoteSortOption>(() =>
    loadSortPreference('notes', 'updated_desc', NOTE_SORT_OPTIONS.map((o) => o.value))
  );
  const [viewMode, setViewMode] = useState<NotesViewMode>(loadSavedViewMode);
  const [selectedCategory, setSelectedCategory] = useState<string>(loadSavedCategoryFilter);
  const [collectionScope, setCollectionScope] = useState<NotesCollectionScope>('active');
  const [pinnedCollapsed, setPinnedCollapsed] = useState(false);
  const [visibleLimit, setVisibleLimit] = useState(NOTES_PAGE_BATCH_SIZE);

  const [showAddModal, setShowAddModal] = useState(false);
  const [editingNote, setEditingNote] = useState<Note | null>(null);
  const [viewingNote, setViewingNote] = useState<Note | null>(null);
  const [isRetrying, setIsRetrying] = useState(false);
  const [confirmEmptyBin, setConfirmEmptyBin] = useState(false);
  const [recentDeletedUndo, setRecentDeletedUndo] = useState<{ id: string; title: string } | null>(null);

  // Internal AI Note Reader state (preserved from existing implementation)
  const [aiNoteLoading, setAiNoteLoading] = useState<'summary' | 'tasks' | null>(null);
  const [aiNoteSummary, setAiNoteSummary] = useState<string | null>(null);
  const [aiExtractedTasks, setAiExtractedTasks] = useState<string[]>([]);
  const [addedTaskIndices, setAddedTaskIndices] = useState<Set<number>>(new Set());
  const [aiNoteError, setAiNoteError] = useState<string | null>(null);

  const shellRef = useRef<HTMLDivElement>(null);
  const savedScrollTopRef = useRef<number | null>(null);
  const lastTriggerRef = useRef(newNoteTrigger);
  const undoTimerRef = useRef<number | null>(null);

  // Respond cleanly to parent KnowledgePage "+ New note" button
  useEffect(() => {
    if (newNoteTrigger > lastTriggerRef.current) {
      lastTriggerRef.current = newNoteTrigger;
      setShowAddModal(true);
    }
  }, [newNoteTrigger]);

  // Debounced search query (prevents stale updates & heavy parsing per keystroke)
  useEffect(() => {
    const timer = window.setTimeout(() => {
      setDebouncedQuery(searchInput);
    }, searchInput.trim() ? 170 : 0);
    return () => window.clearTimeout(timer);
  }, [searchInput]);

  const effectiveQuery = searchInput.trim() ? debouncedQuery : '';

  // Auto-dismiss local recycle undo toast after 6s
  useEffect(() => {
    if (!recentDeletedUndo) return;
    if (undoTimerRef.current) window.clearTimeout(undoTimerRef.current);
    undoTimerRef.current = window.setTimeout(() => {
      setRecentDeletedUndo(null);
    }, 6000);
    return () => {
      if (undoTimerRef.current) window.clearTimeout(undoTimerRef.current);
    };
  }, [recentDeletedUndo]);

  const captureScrollPosition = useCallback(() => {
    const scroller = shellRef.current?.closest('.composite-content, .route-transition');
    if (scroller) {
      savedScrollTopRef.current = scroller.scrollTop;
    }
  }, []);

  const restoreScrollPosition = useCallback(() => {
    const targetScroll = savedScrollTopRef.current;
    if (targetScroll === null) return;
    savedScrollTopRef.current = null;
    requestAnimationFrame(() => {
      const scroller = shellRef.current?.closest('.composite-content, .route-transition');
      if (scroller) {
        scroller.scrollTop = targetScroll;
      }
    });
  }, []);

  const handleSortChange = (next: NoteSortOption) => {
    setSortBy(next);
    saveSortPreference('notes', next);
  };

  const handleViewModeChange = (next: NotesViewMode) => {
    setViewMode(next);
    try {
      window.localStorage?.setItem(VIEW_MODE_STORAGE_KEY, next);
    } catch {
      // ignore
    }
  };

  const handleCategoryChange = (cat: string) => {
    setSelectedCategory(cat);
    setVisibleLimit(NOTES_PAGE_BATCH_SIZE);
    try {
      window.localStorage?.setItem(CATEGORY_FILTER_STORAGE_KEY, cat);
    } catch {
      // ignore
    }
  };

  const resetAiNoteState = () => {
    setAiNoteLoading(null);
    setAiNoteSummary(null);
    setAiExtractedTasks([]);
    setAddedTaskIndices(new Set());
    setAiNoteError(null);
  };

  const handleAiNoteSummarize = async (note: Note) => {
    setAiNoteLoading('summary');
    setAiNoteError(null);
    const res = await runAiPrompt(
      `Summarize and polish this note clearly in 3-5 concise bullet points:\n\nTitle: ${note.title}\nContent:\n${note.content || '(Empty)'}`,
      'You are a sharp personal knowledge assistant in Life OS. Return concise, high-signal markdown bullets.',
      {
        provider: settings.aiSettings?.provider || 'gemini',
        model: settings.aiSettings?.model,
      }
    );
    setAiNoteLoading(null);
    if (res.success && res.text) {
      setAiNoteSummary(res.text);
    } else {
      setAiNoteError(res.error || 'AI summarize failed.');
    }
  };

  const handleAiExtractTasks = async (note: Note) => {
    setAiNoteLoading('tasks');
    setAiNoteError(null);
    setAddedTaskIndices(new Set());
    const res = await runAiPrompt(
      `Extract concrete, actionable to-do tasks from this note as a JSON array of 2 to 6 short task title strings (no explanations, valid JSON array only):\n\nTitle: ${note.title}\nContent:\n${note.content || '(Empty)'}`,
      'Output ONLY a valid JSON array of short task title strings, e.g. ["Task 1", "Task 2"].',
      {
        provider: settings.aiSettings?.provider || 'gemini',
        model: settings.aiSettings?.model,
      }
    );
    setAiNoteLoading(null);
    if (!res.success || !res.text) {
      setAiNoteError(res.error || 'AI task extraction failed.');
      return;
    }
    const parsed = parseAiJsonArray<string>(res.text);
    const fallback = res.text
      .split('\n')
      .map((l) => l.replace(/^[-*\d.)\s]+/, '').trim())
      .filter((l) => l.length > 2)
      .slice(0, 6);
    const extracted = (parsed && parsed.length > 0 ? parsed : fallback)
      .map((s) => String(s).trim())
      .filter(Boolean);
    if (extracted.length === 0) {
      setAiNoteError('No clear actionable tasks found in this note.');
      return;
    }
    setAiExtractedTasks(extracted);
  };

  const scopeFilter = useCallback(
    (list: Note[]) => {
      if (mode === 'knowledge') return list.filter((n) => isKnowledgeNote(n));
      if (mode === 'notes') return list.filter((n) => !isKnowledgeNote(n));
      return list;
    },
    [mode]
  );

  const activeNotesPool = useMemo(
    () => scopeFilter(notes).filter((n) => !n.isArchived && !n.isDeleted),
    [notes, scopeFilter]
  );
  const archivedNotesPool = useMemo(
    () => scopeFilter(notes).filter((n) => Boolean(n.isArchived) && !n.isDeleted),
    [notes, scopeFilter]
  );
  const binNotesPool = useMemo(() => scopeFilter(deletedNotes), [deletedNotes, scopeFilter]);

  const currentScopeNotes = useMemo(() => {
    if (collectionScope === 'archived') return archivedNotesPool;
    if (collectionScope === 'bin') return binNotesPool;
    return activeNotesPool;
  }, [collectionScope, activeNotesPool, archivedNotesPool, binNotesPool]);

  // Dynamic user categories from current notes (preserving exact names)
  const { categories, hasUncategorized } = useMemo(() => {
    const map = new Map<string, string>();
    let missingCat = false;
    for (const n of currentScopeNotes) {
      const cat = (n.category || '').trim();
      if (!cat) {
        missingCat = true;
      } else if (!map.has(cat.toLowerCase())) {
        map.set(cat.toLowerCase(), cat);
      }
    }
    return {
      categories: Array.from(map.values()),
      hasUncategorized: missingCat,
    };
  }, [currentScopeNotes]);

  // Ensure selected category resets cleanly if user switched scope and category doesn't exist there
  const effectiveSelectedCategory =
    selectedCategory === 'All' ||
    (selectedCategory === 'Uncategorized' && hasUncategorized) ||
    categories.includes(selectedCategory)
      ? selectedCategory
      : 'All';

  // Filter & sort notes cleanly
  const { pinnedNotes, recentNotes, totalMatchingCount } = useMemo(() => {
    const filtered = currentScopeNotes.filter((note) => {
      const noteCat = (note.category || '').trim();
      const matchesCategory =
        effectiveSelectedCategory === 'All' ||
        (effectiveSelectedCategory === 'Uncategorized'
          ? !noteCat
          : noteCat === effectiveSelectedCategory);
      if (!matchesCategory) return false;
      return matchesNoteSearch(note, effectiveQuery);
    });

    const sorted = sortNotes(filtered, sortBy);
    if (collectionScope !== 'active') {
      return {
        pinnedNotes: [] as Note[],
        recentNotes: sorted,
        totalMatchingCount: sorted.length,
      };
    }

    const pinned = sorted.filter((n) => Boolean(n.isPinned));
    const regular = sorted.filter((n) => !n.isPinned);
    return {
      pinnedNotes: pinned,
      recentNotes: regular,
      totalMatchingCount: sorted.length,
    };
  }, [currentScopeNotes, effectiveSelectedCategory, effectiveQuery, sortBy, collectionScope]);

  const paginatedRecentNotes = useMemo(
    () => recentNotes.slice(0, visibleLimit),
    [recentNotes, visibleLimit]
  );

  // Sync viewingNote if updated or removed externally
  const resolvedViewingNote = useMemo(() => {
    if (!viewingNote) return null;
    return notes.find((n) => n.id === viewingNote.id) || deletedNotes.find((n) => n.id === viewingNote.id) || null;
  }, [viewingNote, notes, deletedNotes]);

  const handleOpenView = useCallback(
    (note: Note) => {
      captureScrollPosition();
      setViewingNote(note);
    },
    [captureScrollPosition]
  );

  const handleCloseView = useCallback(() => {
    setViewingNote(null);
    resetAiNoteState();
    restoreScrollPosition();
  }, [restoreScrollPosition]);

  const handleOpenEdit = useCallback(
    (note: Note) => {
      captureScrollPosition();
      setEditingNote(note);
    },
    [captureScrollPosition]
  );

  const handleAddSubmit = async (data: Omit<Note, 'id' | 'createdAt' | 'updatedAt'>) => {
    await addNote(data);
    setShowAddModal(false);
    if (collectionScope !== 'active') {
      setCollectionScope('active');
    }
    notifySuccessToast('Note created');
    restoreScrollPosition();
  };

  const handleEditSubmit = async (data: Omit<Note, 'id' | 'createdAt' | 'updatedAt'>) => {
    if (!editingNote) return;
    await updateNote({ ...editingNote, ...data });
    setEditingNote(null);
    notifySuccessToast('Note updated');
    restoreScrollPosition();
  };

  const handleTogglePin = useCallback(
    async (note: Note) => {
      const nextPinned = !note.isPinned;
      await updateNote({ ...note, isPinned: nextPinned });
      notifySuccessToast(nextPinned ? 'Pinned note' : 'Unpinned note');
    },
    [updateNote]
  );

  const handleDuplicate = useCallback(
    async (note: Note) => {
      await addNote(buildDuplicatedNotePayload(note));
      notifySuccessToast('Note duplicated');
    },
    [addNote]
  );

  const handleChangeCategory = useCallback(
    async (note: Note, category?: string) => {
      await updateNote({ ...note, category });
      notifySuccessToast(`Category updated to ${category || 'Uncategorized'}`);
    },
    [updateNote]
  );

  const handleCopyContent = useCallback(async (note: Note) => {
    if (note.isPrivate) return;
    const textToCopy = note.content?.trim() ? `${note.title ? `${note.title}\n\n` : ''}${note.content}` : note.title;
    try {
      await navigator.clipboard.writeText(textToCopy || '');
      notifySuccessToast('Note content copied');
    } catch {
      notifyErrorToast('Clipboard permission denied — unable to copy');
    }
  }, []);

  const handleArchive = useCallback(
    async (note: Note, archived: boolean) => {
      await archiveNote(note.id, archived);
      notifySuccessToast(archived ? 'Note archived' : 'Note restored from archive');
    },
    [archiveNote]
  );

  const handleMoveToRecycleBin = useCallback(
    async (note: Note) => {
      const label = getNoteDisplayTitle(note);
      await moveNoteToRecycleBin(note.id);
      setRecentDeletedUndo({ id: note.id, title: label });
    },
    [moveNoteToRecycleBin]
  );

  const handleRestoreFromBin = useCallback(
    async (note: Note) => {
      await restoreDeletedNote(note.id);
      setRecentDeletedUndo(null);
      notifySuccessToast('Note restored');
    },
    [restoreDeletedNote]
  );

  const handlePermanentDelete = useCallback(
    async (note: Note) => {
      await permanentDeleteNote(note.id);
      notifySuccessToast('Note permanently deleted');
    },
    [permanentDeleteNote]
  );

  const handleRetrySync = async () => {
    setIsRetrying(true);
    try {
      await retryNotesSync();
    } finally {
      setIsRetrying(false);
    }
  };

  const defaultCategoryForMode = mode === 'knowledge' ? 'Technical & DSA' : 'General';
  const hasActiveFilters = Boolean(searchInput.trim()) || effectiveSelectedCategory !== 'All';
  const recentSectionHeading =
    collectionScope === 'archived'
      ? 'Archived notes'
      : collectionScope === 'bin'
        ? 'Recycle bin'
        : sortBy === 'updated_desc'
          ? 'Recent notes'
          : 'All notes';

  const cardGridProps = {
    categories,
    onView: handleOpenView,
    onEdit: handleOpenEdit,
    onTogglePin: handleTogglePin,
    onDuplicate: handleDuplicate,
    onChangeCategory: handleChangeCategory,
    onCopyContent: handleCopyContent,
    onArchive: handleArchive,
    onMoveToRecycleBin: handleMoveToRecycleBin,
    onRestoreFromBin: handleRestoreFromBin,
    onPermanentDelete: handlePermanentDelete,
  };

  return (
    <div ref={shellRef} className="notes-shell">
      {/* Standalone header (used only when NotesPage is rendered outside KnowledgePage) */}
      {!hideHeader && (
        <header className="notes-header">
          <div className="notes-header-brand">
            <span className="notes-header-icon" aria-hidden="true">
              <FileText size={18} />
            </span>
            <div className="notes-header-copy">
              <h1 className="notes-header-title">My notes</h1>
              <p className="notes-header-subtitle">
                Capture ideas, remember details and keep everything in one place.
              </p>
            </div>
          </div>

          <div className="notes-header-controls">
            <button
              type="button"
              className="btn btn-primary notes-new-btn"
              onClick={() => {
                captureScrollPosition();
                setShowAddModal(true);
              }}
            >
              <Plus size={15} aria-hidden="true" />
              <span>New note</span>
            </button>
          </div>
        </header>
      )}

      {/* Unobtrusive Network / Notes Sync Error Banner (preserves cached notes + Retry) */}
      {notesError && (
        <div
          className="alert alert-warning"
          role="status"
          style={{
            marginBottom: '1rem',
            alignItems: 'center',
            justifyContent: 'space-between',
            flexWrap: 'wrap',
            gap: '0.65rem',
          }}
        >
          <span style={{ display: 'inline-flex', alignItems: 'center', gap: '8px' }}>
            <WifiOff size={15} aria-hidden="true" />
            <span>{notesError}</span>
          </span>
          <button
            type="button"
            className="btn btn-secondary btn-xs"
            disabled={isRetrying}
            onClick={() => void handleRetrySync()}
          >
            <RefreshCw size={12} className={isRetrying ? 'animate-spin' : ''} aria-hidden="true" />
            <span>{isRetrying ? 'Retrying…' : 'Retry'}</span>
          </button>
        </div>
      )}

      {/* General Mutation Error Banner */}
      {error && (
        <div className="alert alert-error" role="alert" style={{ marginBottom: '1rem', alignItems: 'center' }}>
          <AlertCircle size={16} style={{ flexShrink: 0 }} aria-hidden="true" />
          <span>{typeof error === 'string' && error !== '[object Object]' ? error : formatSafeErrorMessage(error)}</span>
        </div>
      )}

      {/* Reversible Recycle Bin Undo Toast Banner */}
      {recentDeletedUndo && (
        <div
          role="status"
          aria-live="polite"
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            flexWrap: 'wrap',
            gap: '0.65rem',
            padding: '0.65rem 0.9rem',
            marginBottom: '1rem',
            borderRadius: '11px',
            background: 'var(--bg-elevated)',
            border: '1px solid var(--border-strong)',
            boxShadow: 'var(--shadow-sm)',
          }}
        >
          <span style={{ fontSize: '0.84rem', color: 'var(--text-primary)' }}>
            Moved <strong>{recentDeletedUndo.title}</strong> to recycle bin
          </span>
          <div style={{ display: 'inline-flex', alignItems: 'center', gap: '0.45rem' }}>
            <button
              type="button"
              className="btn btn-primary btn-xs"
              onClick={async () => {
                const targetId = recentDeletedUndo.id;
                setRecentDeletedUndo(null);
                await restoreDeletedNote(targetId);
                notifySuccessToast('Note restored');
              }}
            >
              <RotateCcw size={12} aria-hidden="true" />
              <span>Undo</span>
            </button>
            <button
              type="button"
              className="btn btn-ghost btn-xs"
              onClick={() => setCollectionScope('bin')}
            >
              Open bin
            </button>
            <button
              type="button"
              className="btn btn-ghost btn-icon"
              style={{ width: 26, height: 26, minHeight: 26 }}
              aria-label="Dismiss notification"
              onClick={() => setRecentDeletedUndo(null)}
            >
              <X size={13} />
            </button>
          </div>
        </div>
      )}

      {/* Search, Category Filter Chips, Status Scopes, Sort & View Toggle Toolbar */}
      <NotesToolbar
        searchQuery={searchInput}
        onSearchChange={(next) => {
          setSearchInput(next);
          setVisibleLimit(NOTES_PAGE_BATCH_SIZE);
        }}
        sortBy={sortBy}
        onSortChange={handleSortChange}
        viewMode={viewMode}
        onViewModeChange={handleViewModeChange}
        categories={categories}
        hasUncategorized={hasUncategorized}
        selectedCategory={effectiveSelectedCategory}
        onSelectCategory={handleCategoryChange}
        collectionScope={collectionScope}
        onSelectScope={(scope) => {
          setCollectionScope(scope);
          setConfirmEmptyBin(false);
          setVisibleLimit(NOTES_PAGE_BATCH_SIZE);
        }}
        archivedCount={archivedNotesPool.length}
        binCount={binNotesPool.length}
        filteredCount={totalMatchingCount}
        totalCount={currentScopeNotes.length}
        hasActiveFilters={hasActiveFilters}
        onClearFilters={() => {
          setSearchInput('');
          setDebouncedQuery('');
          handleCategoryChange('All');
        }}
      />

      {/* Main Content Area: Loading -> Empty -> Pinned + Recent */}
      {isLoading && notes.length === 0 ? (
        <NotesLoadingState count={6} />
      ) : currentScopeNotes.length === 0 ? (
        collectionScope === 'active' ? (
          <NotesEmptyState
            kind="first-time"
            onCreateFirstNote={() => {
              captureScrollPosition();
              setShowAddModal(true);
            }}
          />
        ) : (
          <NotesEmptyState
            kind="scope-empty"
            collectionScope={collectionScope}
            onBackToActive={() => setCollectionScope('active')}
          />
        )
      ) : totalMatchingCount === 0 ? (
        <NotesEmptyState
          kind="no-matches"
          hasSearch={Boolean(searchInput.trim())}
          onClearSearch={() => {
            setSearchInput('');
            setDebouncedQuery('');
          }}
          onResetFilters={() => {
            setSearchInput('');
            setDebouncedQuery('');
            handleCategoryChange('All');
          }}
        />
      ) : (
        <>
          {/* Pinned Section (Hidden completely when 0 pinned notes match) */}
          {collectionScope === 'active' && pinnedNotes.length > 0 && (
            <section className="notes-section" aria-labelledby="pinned-notes-heading">
              <div className="notes-section-header">
                <button
                  type="button"
                  id="pinned-notes-heading"
                  className="notes-section-toggle"
                  aria-expanded={!pinnedCollapsed}
                  onClick={() => setPinnedCollapsed((c) => !c)}
                >
                  <Pin size={14} style={{ color: 'var(--accent)' }} aria-hidden="true" />
                  <span>Pinned</span>
                  <span className="notes-section-count">({pinnedNotes.length})</span>
                  {pinnedCollapsed ? (
                    <ChevronRight size={14} aria-hidden="true" />
                  ) : (
                    <ChevronDown size={14} aria-hidden="true" />
                  )}
                </button>
              </div>

              {!pinnedCollapsed && (
                viewMode === 'list' ? (
                  <NoteList notes={pinnedNotes} {...cardGridProps} />
                ) : (
                  <NoteGrid notes={pinnedNotes} {...cardGridProps} />
                )
              )}
            </section>
          )}

          {/* Recent / Scoped Notes Section */}
          {recentNotes.length > 0 && (
            <section className="notes-section" aria-labelledby="recent-notes-heading">
              <div className="notes-section-header">
                <div
                  id="recent-notes-heading"
                  style={{
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: '0.45rem',
                    fontSize: '0.875rem',
                    fontWeight: 600,
                    color: 'var(--text-secondary)',
                  }}
                >
                  {collectionScope === 'archived' ? (
                    <Archive size={14} aria-hidden="true" />
                  ) : collectionScope === 'bin' ? (
                    <Trash2 size={14} aria-hidden="true" />
                  ) : (
                    <Clock size={14} aria-hidden="true" />
                  )}
                  <span>{recentSectionHeading}</span>
                  <span className="notes-section-count">({recentNotes.length})</span>
                </div>

                {collectionScope === 'bin' && binNotesPool.length > 0 && (
                  confirmEmptyBin ? (
                    <div style={{ display: 'inline-flex', alignItems: 'center', gap: '6px' }}>
                      <button
                        type="button"
                        className="btn btn-danger btn-xs"
                        onClick={async () => {
                          await emptyNotesRecycleBin();
                          setConfirmEmptyBin(false);
                          notifySuccessToast('Recycle bin emptied');
                        }}
                      >
                        Confirm empty bin
                      </button>
                      <button
                        type="button"
                        className="btn btn-ghost btn-xs"
                        onClick={() => setConfirmEmptyBin(false)}
                      >
                        Cancel
                      </button>
                    </div>
                  ) : (
                    <button
                      type="button"
                      className="btn btn-ghost btn-xs"
                      style={{ color: 'var(--danger)' }}
                      onClick={() => setConfirmEmptyBin(true)}
                    >
                      <Trash2 size={12} aria-hidden="true" />
                      <span>Empty recycle bin</span>
                    </button>
                  )
                )}
              </div>

              {viewMode === 'list' ? (
                <NoteList notes={paginatedRecentNotes} {...cardGridProps} />
              ) : (
                <NoteGrid notes={paginatedRecentNotes} {...cardGridProps} />
              )}

              {recentNotes.length > paginatedRecentNotes.length && (
                <div style={{ display: 'flex', justifyContent: 'center', marginTop: '1.25rem' }}>
                  <button
                    type="button"
                    className="btn btn-secondary btn-sm"
                    onClick={() => setVisibleLimit((prev) => prev + NOTES_PAGE_BATCH_SIZE)}
                  >
                    Show more notes ({recentNotes.length - paginatedRecentNotes.length} remaining)
                  </button>
                </div>
              )}
            </section>
          )}
        </>
      )}

      {/* Add Note Modal (existing creation flow preserved) */}
      {showAddModal && (
        <Modal
          isOpen={true}
          onClose={() => {
            setShowAddModal(false);
            restoreScrollPosition();
          }}
          title="Create New Note"
          maxWidth="640px"
        >
          <NoteForm
            initial={{ category: effectiveSelectedCategory !== 'All' && effectiveSelectedCategory !== 'Uncategorized' ? effectiveSelectedCategory : defaultCategoryForMode }}
            onSubmit={handleAddSubmit}
            onCancel={() => {
              setShowAddModal(false);
              restoreScrollPosition();
            }}
          />
        </Modal>
      )}

      {/* Edit Note Modal (existing editor flow preserved) */}
      {editingNote && (
        <Modal
          isOpen={true}
          onClose={() => {
            setEditingNote(null);
            restoreScrollPosition();
          }}
          title="Edit Note"
          maxWidth="640px"
        >
          <NoteForm
            initial={editingNote}
            onSubmit={handleEditSubmit}
            onCancel={() => {
              setEditingNote(null);
              restoreScrollPosition();
            }}
          />
        </Modal>
      )}

      {/* Internal Note Viewer Modal (preserved untouched visually & functionally) */}
      {viewingNote && (
        <Modal
          isOpen={true}
          onClose={handleCloseView}
          title={resolvedViewingNote ? getNoteDisplayTitle(resolvedViewingNote) : 'Note unavailable'}
          maxWidth="680px"
        >
          {!resolvedViewingNote ? (
            <div style={{ padding: '1rem 0', display: 'flex', flexDirection: 'column', gap: '1rem' }}>
              <p style={{ margin: 0, color: 'var(--text-secondary)', fontSize: '0.9rem' }}>
                This note is no longer available or has been deleted.
              </p>
              <div style={{ display: 'flex', justifyContent: 'flex-end' }}>
                <button type="button" className="btn btn-primary" onClick={handleCloseView}>
                  Close
                </button>
              </div>
            </div>
          ) : (
            <div>
              <div
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: '0.5rem',
                  marginBottom: '1rem',
                  flexWrap: 'wrap',
                }}
              >
                <span
                  className="badge"
                  style={{
                    background: 'var(--accent-soft)',
                    border: '1px solid var(--accent-border)',
                    color: 'var(--accent)',
                    fontSize: '0.75rem',
                    fontWeight: 600,
                  }}
                >
                  {resolvedViewingNote.category || 'Uncategorized'}
                </span>

                {resolvedViewingNote.isPinned && (
                  <span
                    style={{
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: '3px',
                      fontSize: '0.72rem',
                      color: 'var(--accent)',
                    }}
                  >
                    <Pin size={11} /> Pinned
                  </span>
                )}

                <span
                  className="tabular-nums"
                  style={{
                    fontSize: '0.75rem',
                    color: 'var(--text-muted)',
                    marginLeft: 'auto',
                  }}
                >
                  Updated {resolvedViewingNote.updatedAt?.slice(0, 10) || ''}
                </span>
              </div>

              <div
                style={{
                  fontSize: '0.92rem',
                  lineHeight: 1.65,
                  color: 'var(--text-primary)',
                  background: 'var(--bg-surface-2)',
                  padding: '1.25rem',
                  borderRadius: 'var(--radius-md)',
                  border: '1px solid var(--border)',
                  maxHeight: '60vh',
                  overflowY: 'auto',
                }}
              >
                <RichMarkdownRenderer content={resolvedViewingNote.content || ''} />
              </div>

              {(aiNoteSummary || aiExtractedTasks.length > 0 || aiNoteError) && (
                <div
                  style={{
                    marginTop: '1rem',
                    padding: '0.9rem 1rem',
                    borderRadius: 'var(--radius-md)',
                    background: aiNoteError ? 'var(--danger-soft)' : 'var(--accent-soft)',
                    border: aiNoteError ? '1px solid var(--danger-border)' : '1px solid var(--accent-border)',
                  }}
                >
                  {aiNoteError && (
                    <p style={{ margin: 0, fontSize: '0.82rem', color: 'var(--danger)' }}>{aiNoteError}</p>
                  )}
                  {aiNoteSummary && (
                    <div style={{ marginBottom: aiExtractedTasks.length > 0 ? '0.75rem' : 0 }}>
                      <div style={{ fontSize: '0.76rem', fontWeight: 700, color: 'var(--accent)', marginBottom: '0.35rem', display: 'flex', alignItems: 'center', gap: '5px' }}>
                        <Sparkles size={12} /> AI Summary &amp; Polish
                      </div>
                      <div style={{ fontSize: '0.84rem', lineHeight: 1.55, color: 'var(--text-primary)', whiteSpace: 'pre-wrap' }}>
                        {aiNoteSummary}
                      </div>
                    </div>
                  )}
                  {aiExtractedTasks.length > 0 && (
                    <div>
                      <div style={{ fontSize: '0.76rem', fontWeight: 700, color: 'var(--success)', marginBottom: '0.45rem' }}>
                        Extracted Actionable Tasks
                      </div>
                      <div style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
                        {aiExtractedTasks.map((taskTitle, idx) => {
                          const alreadyAdded = addedTaskIndices.has(idx);
                          return (
                            <div
                              key={idx}
                              style={{
                                display: 'flex',
                                alignItems: 'center',
                                justifyContent: 'space-between',
                                gap: '8px',
                                padding: '0.45rem 0.65rem',
                                borderRadius: 'var(--radius-sm)',
                                background: 'var(--bg-surface)',
                                border: '1px solid var(--border)',
                                fontSize: '0.82rem',
                              }}
                            >
                              <span style={{ color: 'var(--text-primary)', flex: 1 }}>{taskTitle}</span>
                              <button
                                type="button"
                                disabled={alreadyAdded}
                                onClick={async () => {
                                  await addTask({
                                    title: taskTitle,
                                    lifeArea: 'technical',
                                    dueDate: today(),
                                    priority: 'medium',
                                    status: 'not-started',
                                    notes: `Extracted from note: ${resolvedViewingNote.title}`,
                                  });
                                  setAddedTaskIndices((prev) => new Set(prev).add(idx));
                                }}
                                className="btn btn-xs"
                                style={{
                                  background: alreadyAdded ? 'var(--success-soft)' : 'var(--accent-soft)',
                                  color: alreadyAdded ? 'var(--success)' : 'var(--accent)',
                                  border: `1px solid ${alreadyAdded ? 'var(--success-border)' : 'var(--accent-border)'}`,
                                  flexShrink: 0,
                                }}
                              >
                                {alreadyAdded ? <><CheckCircle2 size={11} /> Added</> : '+ Add to Tasks'}
                              </button>
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  )}
                </div>
              )}

              <div
                style={{
                  display: 'flex',
                  justifyContent: 'space-between',
                  alignItems: 'center',
                  flexWrap: 'wrap',
                  gap: '0.5rem',
                  marginTop: '1.25rem',
                }}
              >
                <div style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap' }}>
                  <button
                    type="button"
                    disabled={aiNoteLoading !== null}
                    onClick={() => handleAiNoteSummarize(resolvedViewingNote)}
                    className="btn btn-secondary btn-sm"
                  >
                    <Sparkles size={13} className={aiNoteLoading === 'summary' ? 'animate-spin' : ''} />
                    {aiNoteLoading === 'summary' ? 'Summarizing…' : 'AI Summarize'}
                  </button>
                  <button
                    type="button"
                    disabled={aiNoteLoading !== null}
                    onClick={() => handleAiExtractTasks(resolvedViewingNote)}
                    className="btn btn-secondary btn-sm"
                  >
                    <Plus size={13} />
                    {aiNoteLoading === 'tasks' ? 'Extracting…' : 'Extract Tasks'}
                  </button>
                </div>
                <div style={{ display: 'flex', gap: '0.75rem' }}>
                  <button
                    type="button"
                    className="btn btn-secondary"
                    onClick={() => {
                      const toEdit = resolvedViewingNote;
                      setViewingNote(null);
                      resetAiNoteState();
                      setEditingNote(toEdit);
                    }}
                  >
                    Edit Note
                  </button>
                  <button type="button" className="btn btn-primary" onClick={handleCloseView}>
                    Close
                  </button>
                </div>
              </div>
            </div>
          )}
        </Modal>
      )}
    </div>
  );
}
