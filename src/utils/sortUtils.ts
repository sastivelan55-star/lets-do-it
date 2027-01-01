export type SortDirection = 'asc' | 'desc';

export interface SortOptionItem<T extends string = string> {
  value: T;
  label: string;
  direction: SortDirection;
}

export type TaskSortOption =
  | 'created_desc'
  | 'created_asc'
  | 'due_asc'
  | 'due_desc'
  | 'priority_desc'
  | 'priority_asc'
  | 'title_asc'
  | 'title_desc'
  | 'updated_desc'
  | 'status';

export const TASK_SORT_OPTIONS: readonly SortOptionItem<TaskSortOption>[] = [
  { value: 'created_desc', label: 'Recently Created', direction: 'desc' },
  { value: 'created_asc', label: 'Oldest Created', direction: 'asc' },
  { value: 'due_asc', label: 'Due Date — Earliest First', direction: 'asc' },
  { value: 'due_desc', label: 'Due Date — Latest First', direction: 'desc' },
  { value: 'priority_desc', label: 'Priority — Highest First', direction: 'desc' },
  { value: 'priority_asc', label: 'Priority — Lowest First', direction: 'asc' },
  { value: 'title_asc', label: 'Alphabetical — A to Z', direction: 'asc' },
  { value: 'title_desc', label: 'Alphabetical — Z to A', direction: 'desc' },
  { value: 'updated_desc', label: 'Recently Updated', direction: 'desc' },
  { value: 'status', label: 'Status', direction: 'asc' },
];

const PRIORITY_WEIGHT: Record<string, number> = {
  critical: 4,
  high: 3,
  medium: 2,
  low: 1,
};

function parseTimestamp(value?: string | number | null): number | null {
  if (value === undefined || value === null || value === '') return null;
  if (typeof value === 'number') return Number.isFinite(value) ? value : null;
  const parsed = Date.parse(value);
  return Number.isNaN(parsed) ? null : parsed;
}

export interface SortableTaskLike {
  title: string;
  createdAt?: string;
  updatedAt?: string;
  dueDate?: string;
  priority?: string;
  status?: string;
  cleared?: boolean;
}

export function sortTasks<T extends SortableTaskLike>(
  items: readonly T[],
  sortBy: TaskSortOption
): T[] {
  const copy = [...items];
  copy.sort((a, b) => {
    switch (sortBy) {
      case 'created_desc': {
        const ta = parseTimestamp(a.createdAt) ?? 0;
        const tb = parseTimestamp(b.createdAt) ?? 0;
        return tb - ta;
      }
      case 'created_asc': {
        const ta = parseTimestamp(a.createdAt) ?? 0;
        const tb = parseTimestamp(b.createdAt) ?? 0;
        return ta - tb;
      }
      case 'due_asc': {
        const da = parseTimestamp(a.dueDate);
        const db = parseTimestamp(b.dueDate);
        if (da === null && db === null) return 0;
        if (da === null) return 1;
        if (db === null) return -1;
        return da - db;
      }
      case 'due_desc': {
        const da = parseTimestamp(a.dueDate);
        const db = parseTimestamp(b.dueDate);
        if (da === null && db === null) return 0;
        if (da === null) return 1;
        if (db === null) return -1;
        return db - da;
      }
      case 'priority_desc': {
        const pa = PRIORITY_WEIGHT[(a.priority || '').toLowerCase()] ?? 0;
        const pb = PRIORITY_WEIGHT[(b.priority || '').toLowerCase()] ?? 0;
        return pb - pa;
      }
      case 'priority_asc': {
        const pa = PRIORITY_WEIGHT[(a.priority || '').toLowerCase()] ?? 0;
        const pb = PRIORITY_WEIGHT[(b.priority || '').toLowerCase()] ?? 0;
        return pa - pb;
      }
      case 'title_asc':
        return a.title.localeCompare(b.title, undefined, { sensitivity: 'base' });
      case 'title_desc':
        return b.title.localeCompare(a.title, undefined, { sensitivity: 'base' });
      case 'updated_desc': {
        const ua = parseTimestamp(a.updatedAt) ?? parseTimestamp(a.createdAt) ?? 0;
        const ub = parseTimestamp(b.updatedAt) ?? parseTimestamp(b.createdAt) ?? 0;
        return ub - ua;
      }
      case 'status': {
        const sa = a.cleared || a.status === 'completed' ? 1 : 0;
        const sb = b.cleared || b.status === 'completed' ? 1 : 0;
        if (sa !== sb) return sa - sb;
        return a.title.localeCompare(b.title, undefined, { sensitivity: 'base' });
      }
      default:
        return 0;
    }
  });
  return copy;
}

export type ProjectSortOption = 'updated_desc' | 'created_desc' | 'title_asc' | 'title_desc' | 'status';
export const PROJECT_SORT_OPTIONS: readonly SortOptionItem<ProjectSortOption>[] = [
  { value: 'updated_desc', label: 'Recently Updated', direction: 'desc' },
  { value: 'created_desc', label: 'Recently Created', direction: 'desc' },
  { value: 'title_asc', label: 'Alphabetical — A to Z', direction: 'asc' },
  { value: 'title_desc', label: 'Alphabetical — Z to A', direction: 'desc' },
  { value: 'status', label: 'Status', direction: 'asc' },
];

export function sortProjects<T extends { name: string; createdAt?: string; updatedAt?: string; status?: string }>(
  items: readonly T[],
  sortBy: ProjectSortOption
): T[] {
  const copy = [...items];
  copy.sort((a, b) => {
    if (sortBy === 'updated_desc') {
      return (parseTimestamp(b.updatedAt) ?? 0) - (parseTimestamp(a.updatedAt) ?? 0);
    }
    if (sortBy === 'created_desc') {
      return (parseTimestamp(b.createdAt) ?? 0) - (parseTimestamp(a.createdAt) ?? 0);
    }
    if (sortBy === 'title_asc') {
      return a.name.localeCompare(b.name, undefined, { sensitivity: 'base' });
    }
    if (sortBy === 'title_desc') {
      return b.name.localeCompare(a.name, undefined, { sensitivity: 'base' });
    }
    return (a.status || '').localeCompare(b.status || '', undefined, { sensitivity: 'base' });
  });
  return copy;
}

export type NoteSortOption =
  | 'updated_desc'
  | 'created_desc'
  | 'created_asc'
  | 'title_asc'
  | 'title_desc'
  | 'category_asc'
  | 'manual';
export const NOTE_SORT_OPTIONS: readonly SortOptionItem<NoteSortOption>[] = [
  { value: 'updated_desc', label: 'Recently updated', direction: 'desc' },
  { value: 'created_desc', label: 'Recently created', direction: 'desc' },
  { value: 'created_asc', label: 'Oldest first', direction: 'asc' },
  { value: 'title_asc', label: 'Title A–Z', direction: 'asc' },
  { value: 'title_desc', label: 'Title Z–A', direction: 'desc' },
  { value: 'category_asc', label: 'Category', direction: 'asc' },
];

export const MANUAL_NOTE_SORT_OPTION: SortOptionItem<NoteSortOption> = {
  value: 'manual',
  label: 'Manual order',
  direction: 'asc',
};

export function sortNotes<
  T extends { title: string; content?: string; category?: string; manualOrder?: number; createdAt?: string; updatedAt?: string }
>(items: readonly T[], sortBy: NoteSortOption): T[] {
  const copy = [...items];
  const displayTitle = (item: T) =>
    (item.title || '').trim() || (item.content || '').trim().split('\n')[0]?.trim() || 'Untitled note';

  copy.sort((a, b) => {
    if (sortBy === 'updated_desc') {
      return (
        (parseTimestamp(b.updatedAt) ?? parseTimestamp(b.createdAt) ?? 0) -
        (parseTimestamp(a.updatedAt) ?? parseTimestamp(a.createdAt) ?? 0)
      );
    }
    if (sortBy === 'created_desc') {
      return (parseTimestamp(b.createdAt) ?? 0) - (parseTimestamp(a.createdAt) ?? 0);
    }
    if (sortBy === 'created_asc') {
      return (parseTimestamp(a.createdAt) ?? 0) - (parseTimestamp(b.createdAt) ?? 0);
    }
    if (sortBy === 'title_asc') {
      return displayTitle(a).localeCompare(displayTitle(b), undefined, { sensitivity: 'base' });
    }
    if (sortBy === 'title_desc') {
      return displayTitle(b).localeCompare(displayTitle(a), undefined, { sensitivity: 'base' });
    }
    if (sortBy === 'category_asc') {
      const catA = (a.category || '').trim() || 'Uncategorized';
      const catB = (b.category || '').trim() || 'Uncategorized';
      const cmp = catA.localeCompare(catB, undefined, { sensitivity: 'base' });
      if (cmp !== 0) return cmp;
      return displayTitle(a).localeCompare(displayTitle(b), undefined, { sensitivity: 'base' });
    }
    if (sortBy === 'manual') {
      const oa = typeof a.manualOrder === 'number' ? a.manualOrder : Number.MAX_SAFE_INTEGER;
      const ob = typeof b.manualOrder === 'number' ? b.manualOrder : Number.MAX_SAFE_INTEGER;
      if (oa !== ob) return oa - ob;
      return (
        (parseTimestamp(b.updatedAt) ?? parseTimestamp(b.createdAt) ?? 0) -
        (parseTimestamp(a.updatedAt) ?? parseTimestamp(a.createdAt) ?? 0)
      );
    }
    return 0;
  });
  return copy;
}

export type GrocerySortOption = 'status' | 'name_asc' | 'name_desc' | 'created_desc';
export const GROCERY_SORT_OPTIONS: readonly SortOptionItem<GrocerySortOption>[] = [
  { value: 'status', label: 'Unpurchased First', direction: 'asc' },
  { value: 'name_asc', label: 'Alphabetical — A to Z', direction: 'asc' },
  { value: 'name_desc', label: 'Alphabetical — Z to A', direction: 'desc' },
  { value: 'created_desc', label: 'Recently Added', direction: 'desc' },
];

export function sortGroceryItems<T extends { name: string; isPurchased?: boolean; createdAt?: string }>(
  items: readonly T[],
  sortBy: GrocerySortOption
): T[] {
  const copy = [...items];
  copy.sort((a, b) => {
    if (sortBy === 'status') {
      const pa = a.isPurchased ? 1 : 0;
      const pb = b.isPurchased ? 1 : 0;
      if (pa !== pb) return pa - pb;
      return a.name.localeCompare(b.name, undefined, { sensitivity: 'base' });
    }
    if (sortBy === 'name_asc') {
      return a.name.localeCompare(b.name, undefined, { sensitivity: 'base' });
    }
    if (sortBy === 'name_desc') {
      return b.name.localeCompare(a.name, undefined, { sensitivity: 'base' });
    }
    return (parseTimestamp(b.createdAt) ?? 0) - (parseTimestamp(a.createdAt) ?? 0);
  });
  return copy;
}

export type NewsSortOption = 'published_desc' | 'published_asc' | 'title_asc';
export const NEWS_SORT_OPTIONS: readonly SortOptionItem<NewsSortOption>[] = [
  { value: 'published_desc', label: 'Newest First', direction: 'desc' },
  { value: 'published_asc', label: 'Oldest First', direction: 'asc' },
  { value: 'title_asc', label: 'Headline — A to Z', direction: 'asc' },
];

export function sortNewsArticles<T extends { title: string; publishedAt?: string }>(
  items: readonly T[],
  sortBy: NewsSortOption
): T[] {
  const copy = [...items];
  copy.sort((a, b) => {
    if (sortBy === 'published_desc') {
      return (parseTimestamp(b.publishedAt) ?? 0) - (parseTimestamp(a.publishedAt) ?? 0);
    }
    if (sortBy === 'published_asc') {
      return (parseTimestamp(a.publishedAt) ?? 0) - (parseTimestamp(b.publishedAt) ?? 0);
    }
    return a.title.localeCompare(b.title, undefined, { sensitivity: 'base' });
  });
  return copy;
}

export function loadSortPreference<T extends string>(
  pageKey: string,
  defaultValue: T,
  allowedValues: readonly T[]
): T {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return defaultValue;
    const raw = window.localStorage.getItem(`lifeos.sort.${pageKey}`);
    if (raw && (allowedValues as readonly string[]).includes(raw)) {
      return raw as T;
    }
  } catch {
    // ignore storage errors
  }
  return defaultValue;
}

export function saveSortPreference(pageKey: string, value: string): void {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return;
    window.localStorage.setItem(`lifeos.sort.${pageKey}`, value);
  } catch {
    // ignore storage errors
  }
}
