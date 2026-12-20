// Helpers for persistent Sidebar Expanding / Collapsing Rail & Ctrl+B / Cmd+B shortcut

export const SIDEBAR_COLLAPSED_STORAGE_KEY = 'lifeos_sidebar_collapsed';

export function loadSidebarCollapsed(): boolean {
  if (typeof window === 'undefined' || !('localStorage' in window)) return false;
  try {
    return window.localStorage.getItem(SIDEBAR_COLLAPSED_STORAGE_KEY) === 'true';
  } catch {
    return false;
  }
}

export function saveSidebarCollapsed(collapsed: boolean): void {
  if (typeof window === 'undefined' || !('localStorage' in window)) return;
  try {
    window.localStorage.setItem(SIDEBAR_COLLAPSED_STORAGE_KEY, String(collapsed));
  } catch {
    // Ignore storage quota or private-browsing errors
  }
}

export function isTypingElement(target: EventTarget | null): boolean {
  if (!target || typeof target !== 'object') return false;
  const el = target as Partial<HTMLElement>;
  const tagName = typeof el.tagName === 'string' ? el.tagName.toUpperCase() : '';
  return (
    tagName === 'INPUT' ||
    tagName === 'TEXTAREA' ||
    tagName === 'SELECT' ||
    Boolean(el.isContentEditable)
  );
}

export function shouldToggleSidebarShortcut(e: {
  key: string;
  ctrlKey?: boolean;
  metaKey?: boolean;
  altKey?: boolean;
  shiftKey?: boolean;
  target?: EventTarget | null;
}): boolean {
  if (!e || e.altKey || e.shiftKey) return false;
  if (!(e.ctrlKey || e.metaKey)) return false;
  if (typeof e.key !== 'string' || e.key.toLowerCase() !== 'b') return false;
  if (isTypingElement(e.target ?? null)) return false;
  return true;
}
