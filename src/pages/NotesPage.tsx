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
import NoteMediaRenderer from '../components/notes/media/NoteMediaRenderer';
import MediaLightboxModal from '../components/notes/media/MediaLightboxModal';
import {
  NoteMediaProvider,
  type MediaLightboxRequest,
} from '../components/notes/media/NoteMediaContext';
import {
  getExternalLinkPreviewsEnabled,
  setExternalLinkPreviewsEnabled,
} from '../utils/mediaPreviewResolver';
import {
  DEFAULT_NOTES_ACCOUNT_PREFS,
  type NoteFolder,
  type NoteSmartRule,
  type NoteTemplate,
  type NotesAccountPreferences,
  type NotesDevicePreferences,
} from '../types/notesOrganization';
import {
  applyTagRenameOrMergeToNotes,
  computeReorderedManualOrderPatch,
  deduplicateTagsCaseInsensitive,
  getDescendantFolderIds,
  loadNotesDevicePrefs,
  matchesBuiltinSmartCollection,
  matchesSmartRule,
  normalizeTagName,
  resolveEffectiveNotePrivacy,
  saveNotesDevicePrefs,
} from '../utils/noteOrganization';
import {
  BUILTIN_NOTE_TEMPLATES,
  createNotePayloadFromTemplate,
  createTemplateFromNote,
} from '../utils/noteTemplates';
import {
  clearAllUnlockedNoteSessions,
  getUnlockedCount,
  markNoteUnlockedInMemory,
} from '../services/noteLockService';
import { getSupabase } from '../services/supabaseClient';
import NotesPersonalizationDrawer from '../components/notes/personalization/NotesPersonalizationDrawer';
import NoteAppearanceModal from '../components/notes/personalization/NoteAppearanceModal';
import NoteTemplateModal from '../components/notes/personalization/NoteTemplateModal';
import FolderAndCollectionBar, {
  type ActiveCollectionFilter,
} from '../components/notes/organization/FolderAndCollectionBar';
import BulkSelectionBar from '../components/notes/organization/BulkSelectionBar';
import NoteUnlockModal from '../components/notes/organization/NoteUnlockModal';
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
  resolveNotePreview,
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
    updateSettings = async () => {},
    uploads = [],
    getDownloadUrl,
    error,
  } = useApp();

  const [searchInput, setSearchInput] = useState('');
  const [debouncedQuery, setDebouncedQuery] = useState('');
  const [sortBy, setSortBy] = useState<NoteSortOption>(() =>
    loadSortPreference('notes', 'updated_desc', [...NOTE_SORT_OPTIONS.map((o) => o.value), 'manual'])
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
  const [externalLinkPreviewsEnabled, setExternalLinkPreviewsState] = useState<boolean>(
    getExternalLinkPreviewsEnabled
  );
  const [lightboxRequest, setLightboxRequest] = useState<MediaLightboxRequest | null>(null);

  // Phase 4: Device & Account Personalization, Folders, Smart Collections, Selection, Lock & Templates
  const [devicePrefs, setDevicePrefs] = useState<NotesDevicePreferences>(loadNotesDevicePrefs);
  const accountPrefs: NotesAccountPreferences = useMemo(
    () => ({ ...DEFAULT_NOTES_ACCOUNT_PREFS, ...(settings.notesOrganization || {}) }),
    [settings.notesOrganization]
  );
  const activeFolders = useMemo(
    () => accountPrefs.folders.filter((f) => !f.isDeleted),
    [accountPrefs.folders]
  );
  const deletedFolders = useMemo(
    () => accountPrefs.folders.filter((f) => Boolean(f.isDeleted)),
    [accountPrefs.folders]
  );

  const [showPersonalization, setShowPersonalization] = useState(false);
  const [appearanceTargetNote, setAppearanceTargetNote] = useState<Note | null>(null);
  const [showTemplateModal, setShowTemplateModal] = useState(false);
  const [newNoteInitialDraft, setNewNoteInitialDraft] = useState<Partial<Note> | null>(null);

  const [selectedFolderId, setSelectedFolderId] = useState<string | null>(null);
  const [activeCollection, setActiveCollection] = useState<ActiveCollectionFilter>({ kind: 'all' });
  const [selectedTags, setSelectedTags] = useState<string[]>([]);

  const [selectionMode, setSelectionMode] = useState(false);
  const [selectedNoteIds, setSelectedNoteIds] = useState<Set<string>>(new Set());
  const lastSelectedIdRef = useRef<string | null>(null);
  const draggingIndexRef = useRef<number | null>(null);

  const [unlockedNoteIds, setUnlockedNoteIds] = useState<Set<string>>(new Set());
  const [lockModalState, setLockModalState] = useState<{
    mode: 'unlock' | 'configure';
    note: Note;
  } | null>(null);
  const [currentUserEmail, setCurrentUserEmail] = useState<string | undefined>(undefined);
  const [isAuthenticatedUser, setIsAuthenticatedUser] = useState(false);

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

  // Phase 4: Check active Supabase email session for lock capabilities & auto-relock on background
  useEffect(() => {
    const supabase = getSupabase();
    if (!supabase) return;
    let active = true;
    supabase.auth.getSession().then(({ data }) => {
      if (!active) return;
      const u = data?.session?.user;
      setIsAuthenticatedUser(Boolean(u));
      setCurrentUserEmail(u?.email ?? undefined);
    }).catch(() => {});
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    if (!accountPrefs.relockOnBackground) return;
    const onVisChange = () => {
      if (document.visibilityState === 'hidden') {
        clearAllUnlockedNoteSessions();
        setUnlockedNoteIds(new Set());
      }
    };
    document.addEventListener('visibilitychange', onVisChange);
    return () => document.removeEventListener('visibilitychange', onVisChange);
  }, [accountPrefs.relockOnBackground]);

  useEffect(() => {
    if (!accountPrefs.autoRelockMinutes || unlockedNoteIds.size === 0) return;
    const timer = window.setInterval(() => {
      if (getUnlockedCount() === 0) {
        setUnlockedNoteIds(new Set());
      }
    }, 15_000);
    return () => window.clearInterval(timer);
  }, [accountPrefs.autoRelockMinutes, unlockedNoteIds.size]);

  const saveAccountNotesPrefs = useCallback(
    async (next: NotesAccountPreferences) => {
      await updateSettings({ notesOrganization: next });
    },
    [updateSettings]
  );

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

  // Filter & sort notes cleanly (incorporating folders, smart collections, multi-tag filters & privacy protection)
  const { pinnedNotes, recentNotes, totalMatchingCount } = useMemo(() => {
    const folderFilterSet = selectedFolderId
      ? getDescendantFolderIds(accountPrefs.folders, selectedFolderId)
      : null;

    const customRule =
      activeCollection.kind === 'custom'
        ? accountPrefs.customSmartCollections.find((r) => r.id === activeCollection.id)
        : undefined;

    const basePool =
      activeCollection.kind === 'builtin' && activeCollection.id === 'archived'
        ? archivedNotesPool
        : currentScopeNotes;

    const filtered = basePool.filter((note) => {
      const privacy = resolveEffectiveNotePrivacy(note, accountPrefs.folders);
      const isSessionUnlocked = unlockedNoteIds.has(note.id);

      if (folderFilterSet && (!note.folderId || !folderFilterSet.has(note.folderId))) {
        return false;
      }

      if (activeCollection.kind === 'builtin') {
        if (!matchesBuiltinSmartCollection(note, activeCollection.id, accountPrefs.folders)) {
          return false;
        }
      } else if (activeCollection.kind === 'custom' && customRule) {
        if (!matchesSmartRule(note, customRule, accountPrefs.folders)) {
          return false;
        }
      }

      if (selectedTags.length > 0) {
        if (privacy.isProtected && !isSessionUnlocked) return false;
        const noteTagKeys = new Set((note.tags || []).map((t) => normalizeTagName(t).toLowerCase()));
        if (!selectedTags.every((t) => noteTagKeys.has(normalizeTagName(t).toLowerCase()))) {
          return false;
        }
      }

      const noteCat = (note.category || '').trim();
      const matchesCategory =
        effectiveSelectedCategory === 'All' ||
        (effectiveSelectedCategory === 'Uncategorized'
          ? !noteCat
          : noteCat === effectiveSelectedCategory);
      if (!matchesCategory) return false;

      return matchesNoteSearch(note, effectiveQuery, {
        isProtectedFolder: privacy.inheritedFromPrivateFolder,
        showTitleOnLockedNotes: accountPrefs.showTitleOnLockedNotes,
      });
    });

    const sorted = sortNotes(filtered, sortBy);
    if (collectionScope !== 'active' && !(activeCollection.kind === 'builtin' && activeCollection.id === 'archived')) {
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
  }, [
    currentScopeNotes,
    archivedNotesPool,
    selectedFolderId,
    activeCollection,
    selectedTags,
    accountPrefs.folders,
    accountPrefs.customSmartCollections,
    accountPrefs.showTitleOnLockedNotes,
    unlockedNoteIds,
    effectiveSelectedCategory,
    effectiveQuery,
    sortBy,
    collectionScope,
  ]);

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
      const privacy = resolveEffectiveNotePrivacy(note, accountPrefs.folders);
      if (privacy.isLocked && !unlockedNoteIds.has(note.id)) {
        setLockModalState({ mode: 'unlock', note });
        return;
      }
      captureScrollPosition();
      setViewingNote(note);
    },
    [captureScrollPosition, accountPrefs.folders, unlockedNoteIds]
  );

  const handleCloseView = useCallback(() => {
    setViewingNote(null);
    resetAiNoteState();
    restoreScrollPosition();
  }, [restoreScrollPosition]);

  const handleOpenEdit = useCallback(
    (note: Note) => {
      const privacy = resolveEffectiveNotePrivacy(note, accountPrefs.folders);
      if (privacy.isLocked && !unlockedNoteIds.has(note.id)) {
        setLockModalState({ mode: 'unlock', note });
        return;
      }
      captureScrollPosition();
      setEditingNote(note);
    },
    [captureScrollPosition, accountPrefs.folders, unlockedNoteIds]
  );

  const handleToggleFavourite = useCallback(
    async (note: Note) => {
      const nextFav = !note.isFavourite;
      await updateNote({ ...note, isFavourite: nextFav });
      notifySuccessToast(nextFav ? 'Added to favourites' : 'Removed from favourites');
    },
    [updateNote]
  );

  const handleMoveToFolder = useCallback(
    async (note: Note, folderId?: string) => {
      const privacy = resolveEffectiveNotePrivacy(note, accountPrefs.folders);
      const targetFolder = folderId ? accountPrefs.folders.find((f) => f.id === folderId) : undefined;
      await updateNote({ ...note, folderId });
      if (privacy.inheritedFromPrivateFolder && (!targetFolder || !targetFolder.isPrivate) && !note.isLocked && !note.isPrivate) {
        notifySuccessToast('Moved out of protected folder — note now uses its own privacy setting');
      } else {
        notifySuccessToast(targetFolder ? `Moved to ${targetFolder.name}` : 'Removed from folder');
      }
    },
    [updateNote, accountPrefs.folders]
  );

  const handleToggleHidePreview = useCallback(
    async (note: Note) => {
      const nextHidden = !note.isHiddenPreview;
      await updateNote({
        ...note,
        isHiddenPreview: nextHidden,
        appearance: {
          ...note.appearance,
          previewStyle: nextHidden ? 'hidden' : 'automatic',
        },
      });
      notifySuccessToast(nextHidden ? 'Preview hidden on dashboard' : 'Preview visible');
    },
    [updateNote]
  );

  const handleSaveAsTemplate = useCallback(
    async (note: Note) => {
      if (note.isPrivate || note.isLocked) return;
      const tpl = createTemplateFromNote(note);
      await saveAccountNotesPrefs({
        ...accountPrefs,
        customTemplates: [...accountPrefs.customTemplates, tpl],
      });
      notifySuccessToast(`Saved "${tpl.name}" template`);
    },
    [accountPrefs, saveAccountNotesPrefs]
  );

  const handleToggleSelectNote = useCallback(
    (note: Note, event?: React.MouseEvent | React.ChangeEvent) => {
      if (!selectionMode) setSelectionMode(true);
      const visibleOrdered = [...pinnedNotes, ...recentNotes];
      const shift = Boolean((event as React.MouseEvent | undefined)?.shiftKey);

      setSelectedNoteIds((prev) => {
        const next = new Set(prev);
        if (shift && lastSelectedIdRef.current) {
          const idxA = visibleOrdered.findIndex((x) => x.id === lastSelectedIdRef.current);
          const idxB = visibleOrdered.findIndex((x) => x.id === note.id);
          if (idxA !== -1 && idxB !== -1) {
            const [start, end] = idxA < idxB ? [idxA, idxB] : [idxB, idxA];
            for (let i = start; i <= end; i++) {
              next.add(visibleOrdered[i].id);
            }
            return next;
          }
        }
        if (next.has(note.id)) next.delete(note.id);
        else next.add(note.id);
        lastSelectedIdRef.current = note.id;
        return next;
      });
    },
    [selectionMode, pinnedNotes, recentNotes]
  );

  const executeBulkAction = useCallback(
    async (
      label: string,
      mutator: (note: Note) => Promise<void>
    ) => {
      const ids = Array.from(selectedNoteIds);
      if (ids.length === 0) return;
      const targetNotes = notes.filter((n) => ids.includes(n.id));
      let failed = 0;
      for (const n of targetNotes) {
        try {
          await mutator(n);
        } catch {
          failed++;
        }
      }
      if (failed > 0) {
        notifyErrorToast(`${targetNotes.length - failed} updated, ${failed} failed to ${label}.`);
      } else {
        notifySuccessToast(`Updated ${targetNotes.length} note${targetNotes.length === 1 ? '' : 's'}`);
      }
      setSelectedNoteIds(new Set());
      setSelectionMode(false);
    },
    [selectedNoteIds, notes]
  );

  const persistReorderPatch = useCallback(
    async (list: Note[], fromIdx: number, toIdx: number) => {
      const patched = computeReorderedManualOrderPatch(list, fromIdx, toIdx);
      if (patched.length === 0) return;
      try {
        for (const item of patched) {
          await updateNote(item);
        }
      } catch {
        notifyErrorToast('Unable to persist manual note order.');
      }
    },
    [updateNote]
  );

  const handleAddSubmit = async (data: Omit<Note, 'id' | 'createdAt' | 'updatedAt'>) => {
    await addNote({
      ...data,
      folderId: data.folderId ?? (selectedFolderId || accountPrefs.defaultFolderId || undefined),
      appearance: data.appearance ?? accountPrefs.defaultAppearance,
      isPrivate: data.isPrivate ?? (accountPrefs.defaultPrivacy === 'private'),
    });
    setShowAddModal(false);
    setNewNoteInitialDraft(null);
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

  const defaultCategoryForMode = mode === 'knowledge' ? 'Technical & DSA' : (accountPrefs.defaultCategory || 'General');
  const hasActiveFilters =
    Boolean(searchInput.trim()) ||
    effectiveSelectedCategory !== 'All' ||
    Boolean(selectedFolderId) ||
    activeCollection.kind !== 'all' ||
    selectedTags.length > 0;
  const recentSectionHeading =
    collectionScope === 'archived' || (activeCollection.kind === 'builtin' && activeCollection.id === 'archived')
      ? 'Archived notes'
      : collectionScope === 'bin'
        ? 'Recycle bin'
        : sortBy === 'updated_desc'
          ? 'Recent notes'
          : 'All notes';

  const manualReorderEnabled = sortBy === 'manual' && !selectionMode && !effectiveQuery;

  const cardGridProps = {
    categories,
    folders: activeFolders,
    devicePrefs,
    accountPrefs,
    selectionMode,
    selectedNoteIds,
    unlockedNoteIds,
    manualReorderEnabled,
    onToggleSelect: handleToggleSelectNote,
    onView: handleOpenView,
    onEdit: handleOpenEdit,
    onTogglePin: handleTogglePin,
    onToggleFavourite: handleToggleFavourite,
    onCustomizeAppearance: (n: Note) => setAppearanceTargetNote(n),
    onMoveToFolder: handleMoveToFolder,
    onToggleHidePreview: handleToggleHidePreview,
    onConfigureLock: (n: Note) => setLockModalState({ mode: 'configure', note: n }),
    onSaveAsTemplate: handleSaveAsTemplate,
    onUnlockRequested: (n: Note) => setLockModalState({ mode: 'unlock', note: n }),
    onDuplicate: handleDuplicate,
    onChangeCategory: handleChangeCategory,
    onCopyContent: handleCopyContent,
    onArchive: handleArchive,
    onMoveToRecycleBin: handleMoveToRecycleBin,
    onRestoreFromBin: handleRestoreFromBin,
    onPermanentDelete: handlePermanentDelete,
  };

  const mediaContextValue = useMemo(
    () => ({
      getDownloadUrl,
      externalLinkPreviewsEnabled:
        externalLinkPreviewsEnabled &&
        !devicePrefs.lowDataMode &&
        devicePrefs.externalLoadMode !== 'off' &&
        devicePrefs.showWebsitePreviews,
      onOpenMediaLightbox: (req: MediaLightboxRequest) => setLightboxRequest(req),
    }),
    [getDownloadUrl, externalLinkPreviewsEnabled, devicePrefs.lowDataMode, devicePrefs.externalLoadMode, devicePrefs.showWebsitePreviews]
  );

  const handleToggleExternalLinkPreviews = useCallback(() => {
    setExternalLinkPreviewsState((prev) => {
      const next = !prev;
      setExternalLinkPreviewsEnabled(next);
      return next;
    });
  }, []);

  const shellClassName = [
    'notes-shell',
    `density-${devicePrefs.density}`,
    `notes-font-${devicePrefs.fontSize}`,
    `notes-leading-${devicePrefs.lineSpacing}`,
    devicePrefs.reduceAnimations ? 'notes-reduced-motion' : '',
    devicePrefs.lowDataMode ? 'notes-low-data' : '',
  ]
    .filter(Boolean)
    .join(' ');

  return (
    <NoteMediaProvider value={mediaContextValue}>
    <div ref={shellRef} className={shellClassName}>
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
        externalLinkPreviewsEnabled={externalLinkPreviewsEnabled}
        onToggleExternalLinkPreviews={handleToggleExternalLinkPreviews}
        selectionMode={selectionMode}
        onToggleSelectionMode={() => {
          setSelectionMode((prev) => {
            if (prev) setSelectedNoteIds(new Set());
            return !prev;
          });
        }}
        onOpenTemplates={() => setShowTemplateModal(true)}
        onOpenPersonalization={() => setShowPersonalization(true)}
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
          setSelectedFolderId(null);
          setActiveCollection({ kind: 'all' });
          setSelectedTags([]);
        }}
      />

      {/* Compact Folder, Smart Collection & Tag Organization Controls */}
      <FolderAndCollectionBar
        notes={notes}
        folders={activeFolders}
        deletedFolders={deletedFolders}
        selectedFolderId={selectedFolderId}
        onSelectFolder={(fid) => {
          setSelectedFolderId(fid);
          setVisibleLimit(NOTES_PAGE_BATCH_SIZE);
        }}
        activeCollection={activeCollection}
        onSelectCollection={(col) => {
          setActiveCollection(col);
          setVisibleLimit(NOTES_PAGE_BATCH_SIZE);
        }}
        customCollections={accountPrefs.customSmartCollections}
        devicePrefs={devicePrefs}
        userTags={accountPrefs.userTags}
        selectedTags={selectedTags}
        onToggleTagFilter={(tag) => {
          setSelectedTags((prev) =>
            prev.includes(tag) ? prev.filter((x) => x !== tag) : [...prev, tag]
          );
        }}
        onCreateFolder={(folder) => {
          const now = new Date().toISOString();
          const newFolder: NoteFolder = {
            ...folder,
            id: `fld_${crypto.randomUUID()}`,
            createdAt: now,
            updatedAt: now,
          };
          void saveAccountNotesPrefs({
            ...accountPrefs,
            folders: [...accountPrefs.folders, newFolder],
          });
          notifySuccessToast(`Created folder "${newFolder.name}"`);
        }}
        onUpdateFolder={(updated) => {
          void saveAccountNotesPrefs({
            ...accountPrefs,
            folders: accountPrefs.folders.map((f) => (f.id === updated.id ? updated : f)),
          });
          notifySuccessToast(`Updated folder "${updated.name}"`);
        }}
        onDeleteFolder={async (folderId, strategy, targetFolderId) => {
          const affected = notes.filter((n) => n.folderId === folderId);
          for (const n of affected) {
            await updateNote({
              ...n,
              folderId: strategy === 'move_to_folder' ? targetFolderId : undefined,
            });
          }
          const now = new Date().toISOString();
          await saveAccountNotesPrefs({
            ...accountPrefs,
            folders: accountPrefs.folders.map((f) =>
              f.id === folderId ? { ...f, isDeleted: true, deletedAt: now } : f
            ),
          });
          if (selectedFolderId === folderId) setSelectedFolderId(null);
          notifySuccessToast('Folder deleted; notes preserved cleanly');
        }}
        onRestoreFolder={(folderId) => {
          void saveAccountNotesPrefs({
            ...accountPrefs,
            folders: accountPrefs.folders.map((f) =>
              f.id === folderId ? { ...f, isDeleted: false, deletedAt: undefined } : f
            ),
          });
          notifySuccessToast('Folder restored');
        }}
        onSaveSmartRule={(rule: NoteSmartRule) => {
          const exists = accountPrefs.customSmartCollections.some((r) => r.id === rule.id);
          const nextRules = exists
            ? accountPrefs.customSmartCollections.map((r) => (r.id === rule.id ? rule : r))
            : [...accountPrefs.customSmartCollections, rule];
          void saveAccountNotesPrefs({
            ...accountPrefs,
            customSmartCollections: nextRules,
          });
          notifySuccessToast(`Saved collection "${rule.name}"`);
        }}
        onDeleteSmartRule={(ruleId) => {
          if (activeCollection.kind === 'custom' && activeCollection.id === ruleId) {
            setActiveCollection({ kind: 'all' });
          }
          void saveAccountNotesPrefs({
            ...accountPrefs,
            customSmartCollections: accountPrefs.customSmartCollections.filter((r) => r.id !== ruleId),
          });
          notifySuccessToast('Smart collection removed (notes untouched)');
        }}
        onCreateUserTag={(tag) => {
          void saveAccountNotesPrefs({
            ...accountPrefs,
            userTags: deduplicateTagsCaseInsensitive([...accountPrefs.userTags, tag]),
          });
          notifySuccessToast(`Created tag #${tag}`);
        }}
        onRenameOrMergeTag={async (fromTag, toTag) => {
          const updatedNotes = applyTagRenameOrMergeToNotes(notes, fromTag, toTag);
          for (const n of updatedNotes) {
            await updateNote(n);
          }
          const cleanedUserTags = deduplicateTagsCaseInsensitive(
            accountPrefs.userTags
              .map((t) => (normalizeTagName(t).toLowerCase() === normalizeTagName(fromTag).toLowerCase() ? (toTag || '') : t))
              .filter(Boolean)
          );
          await saveAccountNotesPrefs({ ...accountPrefs, userTags: cleanedUserTags });
          notifySuccessToast(toTag ? `Merged #${fromTag} -> #${toTag}` : `Removed tag #${fromTag}`);
        }}
      />

      {/* Contextual Bulk Actions Bar */}
      <BulkSelectionBar
        selectedCount={selectedNoteIds.size}
        visibleCount={pinnedNotes.length + recentNotes.length}
        folders={activeFolders}
        categories={categories}
        isArchivedScope={collectionScope === 'archived'}
        onSelectAllVisible={() => {
          setSelectedNoteIds(new Set([...pinnedNotes, ...recentNotes].map((n) => n.id)));
        }}
        onClearSelection={() => {
          setSelectedNoteIds(new Set());
          setSelectionMode(false);
        }}
        onBulkMoveFolder={(folderId) =>
          executeBulkAction('move', (n) => updateNote({ ...n, folderId }))
        }
        onBulkApplyTag={(rawTag) => {
          const clean = normalizeTagName(rawTag);
          return executeBulkAction('tag', (n) =>
            updateNote({ ...n, tags: deduplicateTagsCaseInsensitive([...(n.tags || []), clean]) })
          );
        }}
        onBulkChangeCategory={(cat) =>
          executeBulkAction('recategorize', (n) => updateNote({ ...n, category: cat }))
        }
        onBulkPin={(pinned) =>
          executeBulkAction('pin', (n) => updateNote({ ...n, isPinned: pinned }))
        }
        onBulkFavourite={(fav) =>
          executeBulkAction('favourite', (n) => updateNote({ ...n, isFavourite: fav }))
        }
        onBulkArchive={(archived) =>
          executeBulkAction('archive', (n) => archiveNote(n.id, archived))
        }
        onBulkRecycle={() =>
          executeBulkAction('trash', (n) => moveNoteToRecycleBin(n.id))
        }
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
            setSelectedFolderId(null);
            setActiveCollection({ kind: 'all' });
            setSelectedTags([]);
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
                  <NoteList
                    notes={pinnedNotes}
                    {...cardGridProps}
                    onReorderStep={(idx, dir) => {
                      const target = dir === 'up' ? idx - 1 : idx + 1;
                      void persistReorderPatch(pinnedNotes, idx, target);
                    }}
                    onDragStartNote={(idx) => { draggingIndexRef.current = idx; }}
                    onDropOnNote={(targetIdx) => {
                      if (draggingIndexRef.current !== null) {
                        void persistReorderPatch(pinnedNotes, draggingIndexRef.current, targetIdx);
                        draggingIndexRef.current = null;
                      }
                    }}
                  />
                ) : (
                  <NoteGrid
                    notes={pinnedNotes}
                    {...cardGridProps}
                    onReorderStep={(idx, dir) => {
                      const target = dir === 'up' ? idx - 1 : idx + 1;
                      void persistReorderPatch(pinnedNotes, idx, target);
                    }}
                    onDragStartNote={(idx) => { draggingIndexRef.current = idx; }}
                    onDropOnNote={(targetIdx) => {
                      if (draggingIndexRef.current !== null) {
                        void persistReorderPatch(pinnedNotes, draggingIndexRef.current, targetIdx);
                        draggingIndexRef.current = null;
                      }
                    }}
                  />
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
                <NoteList
                  notes={paginatedRecentNotes}
                  {...cardGridProps}
                  onReorderStep={(idx, dir) => {
                    const target = dir === 'up' ? idx - 1 : idx + 1;
                    void persistReorderPatch(recentNotes, idx, target);
                  }}
                  onDragStartNote={(idx) => { draggingIndexRef.current = idx; }}
                  onDropOnNote={(targetIdx) => {
                    if (draggingIndexRef.current !== null) {
                      void persistReorderPatch(recentNotes, draggingIndexRef.current, targetIdx);
                      draggingIndexRef.current = null;
                    }
                  }}
                />
              ) : (
                <NoteGrid
                  notes={paginatedRecentNotes}
                  {...cardGridProps}
                  onReorderStep={(idx, dir) => {
                    const target = dir === 'up' ? idx - 1 : idx + 1;
                    void persistReorderPatch(recentNotes, idx, target);
                  }}
                  onDragStartNote={(idx) => { draggingIndexRef.current = idx; }}
                  onDropOnNote={(targetIdx) => {
                    if (draggingIndexRef.current !== null) {
                      void persistReorderPatch(recentNotes, draggingIndexRef.current, targetIdx);
                      draggingIndexRef.current = null;
                    }
                  }}
                />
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
            initial={
              newNoteInitialDraft || {
                category:
                  effectiveSelectedCategory !== 'All' && effectiveSelectedCategory !== 'Uncategorized'
                    ? effectiveSelectedCategory
                    : defaultCategoryForMode,
                folderId: selectedFolderId || accountPrefs.defaultFolderId || undefined,
              }
            }
            vaultUploads={uploads}
            folders={activeFolders}
            onSubmit={handleAddSubmit}
            onCancel={() => {
              setShowAddModal(false);
              setNewNoteInitialDraft(null);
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
            vaultUploads={uploads}
            folders={activeFolders}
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
                {!resolvedViewingNote.isPrivate &&
                  (() => {
                    const viewingPreview = resolveNotePreview(resolvedViewingNote);
                    return viewingPreview.media && viewingPreview.media.totalMediaCount > 0 ? (
                      <div style={{ marginTop: '1rem' }}>
                        <NoteMediaRenderer
                          note={resolvedViewingNote}
                          media={viewingPreview.media}
                          extraLinksCount={viewingPreview.extraLinksCount}
                        />
                      </div>
                    ) : null;
                  })()}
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
      <MediaLightboxModal
        request={lightboxRequest}
        getDownloadUrl={getDownloadUrl}
        onClose={() => setLightboxRequest(null)}
      />

      {/* Phase 4 Personalization, Appearance, Templates & Privacy Lock Modals */}
      <NotesPersonalizationDrawer
        isOpen={showPersonalization}
        devicePrefs={devicePrefs}
        accountPrefs={accountPrefs}
        unlockedCount={unlockedNoteIds.size}
        categories={categories}
        onPreviewDevicePrefs={setDevicePrefs}
        onSavePreferences={async (nextDev, nextAcc) => {
          setDevicePrefs(nextDev);
          saveNotesDevicePrefs(nextDev);
          await saveAccountNotesPrefs(nextAcc);
          notifySuccessToast('Notes preferences saved');
        }}
        onLockAllUnlocked={() => {
          clearAllUnlockedNoteSessions();
          setUnlockedNoteIds(new Set());
          notifySuccessToast('All unlocked notes locked');
        }}
        onClose={() => setShowPersonalization(false)}
      />

      <NoteAppearanceModal
        note={appearanceTargetNote}
        vaultUploads={uploads}
        onSave={async (targetNote, updates) => {
          await updateNote({ ...targetNote, ...updates });
          notifySuccessToast('Note appearance updated');
        }}
        onClose={() => setAppearanceTargetNote(null)}
      />

      <NoteTemplateModal
        isOpen={showTemplateModal}
        customTemplates={accountPrefs.customTemplates}
        onUseTemplate={(tpl: NoteTemplate) => {
          const fallbackTpl = BUILTIN_NOTE_TEMPLATES[0];
          const payload = createNotePayloadFromTemplate(tpl || fallbackTpl, {
            folderId: selectedFolderId || accountPrefs.defaultFolderId || undefined,
          });
          setNewNoteInitialDraft(payload);
          captureScrollPosition();
          setShowAddModal(true);
        }}
        onSaveCustomTemplate={(tpl) => {
          const exists = accountPrefs.customTemplates.some((t) => t.id === tpl.id);
          const nextTpls = exists
            ? accountPrefs.customTemplates.map((t) => (t.id === tpl.id ? tpl : t))
            : [...accountPrefs.customTemplates, tpl];
          void saveAccountNotesPrefs({ ...accountPrefs, customTemplates: nextTpls });
          notifySuccessToast(`Saved template "${tpl.name}"`);
        }}
        onDeleteCustomTemplate={(tplId) => {
          void saveAccountNotesPrefs({
            ...accountPrefs,
            customTemplates: accountPrefs.customTemplates.filter((t) => t.id !== tplId),
          });
          notifySuccessToast('Template deleted');
        }}
        onClose={() => setShowTemplateModal(false)}
      />

      <NoteUnlockModal
        mode={lockModalState?.mode || 'unlock'}
        note={lockModalState?.note || null}
        isAuthenticated={isAuthenticatedUser}
        userEmail={currentUserEmail}
        existingCredentialId={accountPrefs.webAuthnCredentialId}
        onUnlockSuccess={(unlockedNote, newCredId) => {
          markNoteUnlockedInMemory(unlockedNote.id, accountPrefs.autoRelockMinutes);
          setUnlockedNoteIds((prev) => new Set(prev).add(unlockedNote.id));
          if (newCredId && newCredId !== accountPrefs.webAuthnCredentialId) {
            void saveAccountNotesPrefs({ ...accountPrefs, webAuthnCredentialId: newCredId });
          }
          captureScrollPosition();
          setViewingNote(unlockedNote);
        }}
        onUpdateLockState={async (targetNote, locked, newCredId) => {
          await updateNote({ ...targetNote, isLocked: locked });
          if (newCredId && newCredId !== accountPrefs.webAuthnCredentialId) {
            await saveAccountNotesPrefs({ ...accountPrefs, webAuthnCredentialId: newCredId });
          }
          notifySuccessToast(locked ? 'Note authentication lock enabled' : 'Note lock removed');
        }}
        onFallbackHidePreview={async (targetNote) => {
          await handleToggleHidePreview(targetNote);
        }}
        onClose={() => setLockModalState(null)}
      />
    </div>
    </NoteMediaProvider>
  );
}
