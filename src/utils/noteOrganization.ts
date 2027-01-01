import type { Note } from '../types';
import {
  DEFAULT_NOTES_DEVICE_PREFS,
  type NoteFolder,
  type NoteSmartRule,
  type NotesDevicePreferences,
} from '../types/notesOrganization';
import { resolveNotePreview, type NotePreviewModel } from './notePreview';

const DEVICE_PREFS_STORAGE_KEY = 'lifeos.notes.device_prefs.v1';
let memoryDevicePrefs: NotesDevicePreferences = { ...DEFAULT_NOTES_DEVICE_PREFS };

export function loadNotesDevicePrefs(): NotesDevicePreferences {
  if (typeof window === 'undefined' || !('localStorage' in window)) {
    return { ...memoryDevicePrefs };
  }
  try {
    const raw = window.localStorage.getItem(DEVICE_PREFS_STORAGE_KEY);
    if (!raw) return { ...DEFAULT_NOTES_DEVICE_PREFS };
    const parsed = JSON.parse(raw) as Partial<NotesDevicePreferences>;
    return { ...DEFAULT_NOTES_DEVICE_PREFS, ...parsed };
  } catch {
    return { ...DEFAULT_NOTES_DEVICE_PREFS };
  }
}

export function saveNotesDevicePrefs(prefs: NotesDevicePreferences): void {
  memoryDevicePrefs = { ...prefs };
  if (typeof window === 'undefined' || !('localStorage' in window)) return;
  try {
    window.localStorage.setItem(DEVICE_PREFS_STORAGE_KEY, JSON.stringify(prefs));
  } catch {
    // Ignore storage error
  }
}

// ── Folder Hierarchy, Cycle Prevention & Protected Inheritance ───────────────

export function getActiveFolders(folders: readonly NoteFolder[]): NoteFolder[] {
  return folders.filter((f) => !f.isDeleted);
}

export function wouldCreateFolderCycle(
  folders: readonly NoteFolder[],
  folderId: string,
  targetParentId?: string | null
): boolean {
  if (!targetParentId) return false;
  if (folderId === targetParentId) return true;
  const byId = new Map(folders.map((f) => [f.id, f]));
  const visited = new Set<string>([folderId]);
  let cursor: string | null | undefined = targetParentId;
  while (cursor) {
    if (visited.has(cursor)) return true;
    visited.add(cursor);
    cursor = byId.get(cursor)?.parentId;
  }
  return false;
}

export function getFolderBreadcrumbs(
  folders: readonly NoteFolder[],
  folderId?: string | null
): NoteFolder[] {
  if (!folderId) return [];
  const byId = new Map(folders.map((f) => [f.id, f]));
  const chain: NoteFolder[] = [];
  const seen = new Set<string>();
  let curr: string | null | undefined = folderId;
  while (curr && !seen.has(curr)) {
    const f = byId.get(curr);
    if (!f || f.isDeleted) break;
    chain.unshift(f);
    seen.add(curr);
    curr = f.parentId;
  }
  return chain;
}

export function getDescendantFolderIds(
  folders: readonly NoteFolder[],
  rootFolderId: string
): Set<string> {
  const result = new Set<string>([rootFolderId]);
  let changed = true;
  while (changed) {
    changed = false;
    for (const f of folders) {
      if (!f.isDeleted && f.parentId && result.has(f.parentId) && !result.has(f.id)) {
        result.add(f.id);
        changed = true;
      }
    }
  }
  return result;
}

export function resolveEffectiveNotePrivacy(
  note: Note,
  folders: readonly NoteFolder[]
): {
  isPrivate: boolean;
  isLocked: boolean;
  isHiddenPreview: boolean;
  inheritedFromPrivateFolder: boolean;
  isProtected: boolean;
} {
  const crumbs = getFolderBreadcrumbs(folders, note.folderId);
  const inheritedFromPrivateFolder = crumbs.some((f) => Boolean(f.isPrivate));
  const isPrivate = Boolean(note.isPrivate) || inheritedFromPrivateFolder;
  const isLocked = Boolean(note.isLocked);
  const isHiddenPreview = Boolean(note.isHiddenPreview) || note.appearance?.previewStyle === 'hidden';
  return {
    isPrivate,
    isLocked,
    isHiddenPreview,
    inheritedFromPrivateFolder,
    isProtected: isPrivate || isLocked,
  };
}

// ── Tag Normalization & Management (Unicode/Tamil safe) ───────────────────────

export function normalizeTagName(raw: string): string {
  return raw
    .trim()
    .replace(/^#+/, '')
    .replace(/\s+/g, ' ')
    .slice(0, 48);
}

export function deduplicateTagsCaseInsensitive(tags: readonly string[]): string[] {
  const seen = new Set<string>();
  const result: string[] = [];
  for (const raw of tags) {
    const clean = normalizeTagName(raw);
    if (!clean) continue;
    const key = clean.toLocaleLowerCase();
    if (!seen.has(key)) {
      seen.add(key);
      result.push(clean);
    }
  }
  return result;
}

export function extractAllKnownTags(
  notes: readonly Note[],
  userTags: readonly string[] = []
): { tag: string; count: number }[] {
  const counts = new Map<string, { display: string; count: number }>();

  for (const t of userTags) {
    const clean = normalizeTagName(t);
    if (!clean) continue;
    const key = clean.toLocaleLowerCase();
    if (!counts.has(key)) counts.set(key, { display: clean, count: 0 });
  }

  for (const note of notes) {
    if (note.isDeleted) continue;
    const tags = Array.isArray(note.tags) ? note.tags : [];
    for (const raw of tags) {
      const clean = normalizeTagName(raw);
      if (!clean) continue;
      const key = clean.toLocaleLowerCase();
      const prev = counts.get(key);
      if (prev) {
        prev.count += 1;
      } else {
        counts.set(key, { display: clean, count: 1 });
      }
    }
  }

  return Array.from(counts.values())
    .sort((a, b) => b.count - a.count || a.display.localeCompare(b.display))
    .map((entry) => ({ tag: entry.display, count: entry.count }));
}

export function applyTagRenameOrMergeToNotes(
  notes: readonly Note[],
  fromTag: string,
  toTag?: string
): Note[] {
  const targetKey = normalizeTagName(fromTag).toLocaleLowerCase();
  const replacement = toTag ? normalizeTagName(toTag) : '';
  const modified: Note[] = [];

  for (const note of notes) {
    if (!Array.isArray(note.tags) || note.tags.length === 0) continue;
    const hadTag = note.tags.some((t) => normalizeTagName(t).toLocaleLowerCase() === targetKey);
    if (!hadTag) continue;

    const updatedTags = deduplicateTagsCaseInsensitive(
      note.tags
        .map((t) => (normalizeTagName(t).toLocaleLowerCase() === targetKey ? replacement : t))
        .filter(Boolean)
    );
    modified.push({
      ...note,
      tags: updatedTags.length > 0 ? updatedTags : undefined,
    });
  }
  return modified;
}

// ── Built-in & Custom Smart Collections ──────────────────────────────────────

export type BuiltinSmartCollectionId =
  | 'recent-edited'
  | 'recent-created'
  | 'pinned'
  | 'favourites'
  | 'checklists'
  | 'incomplete-checklists'
  | 'with-images'
  | 'with-documents'
  | 'audio-notes'
  | 'website-links'
  | 'code-snippets'
  | 'tables'
  | 'untagged'
  | 'uncategorized'
  | 'no-folder'
  | 'archived';

export interface BuiltinSmartCollectionDef {
  id: BuiltinSmartCollectionId;
  label: string;
}

export const BUILTIN_SMART_COLLECTIONS: readonly BuiltinSmartCollectionDef[] = [
  { id: 'recent-edited', label: 'Recently edited' },
  { id: 'recent-created', label: 'Recently created' },
  { id: 'pinned', label: 'Pinned' },
  { id: 'favourites', label: 'Favourites' },
  { id: 'checklists', label: 'Checklists' },
  { id: 'incomplete-checklists', label: 'Incomplete checklists' },
  { id: 'with-images', label: 'Notes with images' },
  { id: 'with-documents', label: 'Notes with documents' },
  { id: 'audio-notes', label: 'Audio notes' },
  { id: 'website-links', label: 'Website links' },
  { id: 'code-snippets', label: 'Code snippets' },
  { id: 'tables', label: 'Tables' },
  { id: 'untagged', label: 'Untagged notes' },
  { id: 'uncategorized', label: 'Uncategorized notes' },
  { id: 'no-folder', label: 'Notes without folders' },
  { id: 'archived', label: 'Archived notes' },
];

const SEVEN_DAYS_MS = 7 * 24 * 60 * 60 * 1000;

export function matchesBuiltinSmartCollection(
  note: Note,
  collectionId: BuiltinSmartCollectionId,
  folders: readonly NoteFolder[],
  preview?: NotePreviewModel,
  nowMs = Date.now()
): boolean {
  if (note.isDeleted) return false;
  if (collectionId === 'archived') return Boolean(note.isArchived);
  if (note.isArchived) return false;

  const privacy = resolveEffectiveNotePrivacy(note, folders);

  switch (collectionId) {
    case 'recent-edited': {
      const ts = Date.parse(note.updatedAt || note.createdAt || '');
      return Number.isFinite(ts) && nowMs - ts <= SEVEN_DAYS_MS;
    }
    case 'recent-created': {
      const ts = Date.parse(note.createdAt || '');
      return Number.isFinite(ts) && nowMs - ts <= SEVEN_DAYS_MS;
    }
    case 'pinned':
      return Boolean(note.isPinned);
    case 'favourites':
      return Boolean(note.isFavourite);
    case 'untagged':
      return !Array.isArray(note.tags) || note.tags.length === 0;
    case 'uncategorized':
      return !note.category || !note.category.trim() || /^uncategorized$/i.test(note.category.trim());
    case 'no-folder':
      return !note.folderId;
    default:
      break;
  }

  // Protected/Private notes MUST NEVER leak content type into smart content collections
  if (privacy.isProtected) return false;

  const p = preview || resolveNotePreview(note);
  switch (collectionId) {
    case 'checklists':
      return Boolean(p.checklist && p.checklist.total > 0);
    case 'incomplete-checklists':
      return Boolean(p.checklist && p.checklist.completed < p.checklist.total);
    case 'with-images':
      return Boolean(p.media && p.media.images.length > 0);
    case 'with-documents':
      return Boolean(
        p.media &&
          (p.media.pdfs.length > 0 ||
            p.media.presentations.length > 0 ||
            p.media.spreadsheets.length > 0 ||
            p.media.documents.length > 0)
      );
    case 'audio-notes':
      return Boolean(p.media && p.media.audios.length > 0);
    case 'website-links':
      return Boolean(p.links.length > 0 || (p.media && (p.media.websites.length > 0 || p.media.videoLinks.length > 0)));
    case 'code-snippets':
      return Boolean(p.code);
    case 'tables':
      return Boolean(p.table);
    default:
      return false;
  }
}

export function matchesSmartRule(
  note: Note,
  rule: NoteSmartRule,
  folders: readonly NoteFolder[],
  preview?: NotePreviewModel,
  nowMs = Date.now()
): boolean {
  if (note.isDeleted || note.isArchived) return false;
  if (!rule.conditions || rule.conditions.length === 0) return false;

  const privacy = resolveEffectiveNotePrivacy(note, folders);

  const checkOne = (cond: NoteSmartRule['conditions'][number]): boolean => {
    const val = cond.value.trim().toLowerCase();
    switch (cond.field) {
      case 'category':
        return (note.category || '').trim().toLowerCase() === val;
      case 'folder':
        return (note.folderId || '') === cond.value;
      case 'tag':
        return Array.isArray(note.tags) && note.tags.some((t) => normalizeTagName(t).toLowerCase() === val);
      case 'isPinned':
        return Boolean(note.isPinned) === (val !== 'false');
      case 'isFavourite':
        return Boolean(note.isFavourite) === (val !== 'false');
      case 'createdDays': {
        const days = Math.max(1, Number(cond.value) || 30);
        const ts = Date.parse(note.createdAt || '');
        return Number.isFinite(ts) && nowMs - ts <= days * 24 * 60 * 60 * 1000;
      }
      case 'updatedDays': {
        const days = Math.max(1, Number(cond.value) || 30);
        const ts = Date.parse(note.updatedAt || note.createdAt || '');
        return Number.isFinite(ts) && nowMs - ts <= days * 24 * 60 * 60 * 1000;
      }
      case 'hasAttachments':
        if (privacy.isProtected) return false;
        return (Array.isArray(note.attachments) && note.attachments.length > 0) === (val !== 'false');
      case 'contentKind': {
        if (privacy.isProtected) return false;
        const p = preview || resolveNotePreview(note);
        return p.kind === val;
      }
      case 'checklistState': {
        if (privacy.isProtected) return false;
        const p = preview || resolveNotePreview(note);
        if (!p.checklist) return false;
        if (val === 'incomplete') return p.checklist.completed < p.checklist.total;
        if (val === 'complete') return p.checklist.completed >= p.checklist.total;
        return p.checklist.total > 0;
      }
      default:
        return false;
    }
  };

  return rule.matchMode === 'any'
    ? rule.conditions.some(checkOne)
    : rule.conditions.every(checkOne);
}

// ── Incremental Manual Reordering (Sparse float / minimal writes) ───────────

export function computeReorderedManualOrderPatch(
  orderedList: readonly Note[],
  fromIndex: number,
  toIndex: number
): Note[] {
  if (
    fromIndex < 0 ||
    toIndex < 0 ||
    fromIndex >= orderedList.length ||
    toIndex >= orderedList.length ||
    fromIndex === toIndex
  ) {
    return [];
  }

  // Ensure every item has an initial monotonic baseline only if duplicates/gaps force normalization,
  // otherwise move strictly using midpoint order between neighbors to avoid rewriting all notes.
  const withoutMoved = orderedList.filter((_, idx) => idx !== fromIndex);
  const prev = toIndex > 0 ? withoutMoved[toIndex - 1] : undefined;
  const next = toIndex < withoutMoved.length ? withoutMoved[toIndex] : undefined;

  const getOrd = (idx: number, n?: Note) =>
    n && typeof n.manualOrder === 'number' ? n.manualOrder : (idx + 1) * 1000;

  const allHaveManualOrder = orderedList.every((n) => typeof n.manualOrder === 'number');
  if (allHaveManualOrder) {
    const moved = orderedList[fromIndex];
    const prevOrd = prev ? (prev.manualOrder as number) : undefined;
    const nextOrd = next ? (next.manualOrder as number) : undefined;
    let newOrder: number;
    if (prevOrd !== undefined && nextOrd !== undefined) {
      newOrder = (prevOrd + nextOrd) / 2;
      if (newOrder !== prevOrd && newOrder !== nextOrd) {
        return [{ ...moved, manualOrder: newOrder }];
      }
    } else if (prevOrd === undefined && nextOrd !== undefined) {
      return [{ ...moved, manualOrder: nextOrd - 1000 }];
    } else if (prevOrd !== undefined && nextOrd === undefined) {
      return [{ ...moved, manualOrder: prevOrd + 1000 }];
    }
  }

  // Assign sparse sequence numbers only for items whose order value changed
  const reordered = [...withoutMoved];
  reordered.splice(toIndex, 0, orderedList[fromIndex]);
  const changed: Note[] = [];
  reordered.forEach((item, idx) => {
    const desired = (idx + 1) * 1000;
    if (getOrd(idx, item) !== desired || item.manualOrder === undefined) {
      changed.push({ ...item, manualOrder: desired });
    }
  });
  return changed;
}
