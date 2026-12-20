import fs from 'node:fs';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import {
  SIDEBAR_COLLAPSED_STORAGE_KEY,
  isTypingElement,
  loadSidebarCollapsed,
  saveSidebarCollapsed,
  shouldToggleSidebarShortcut,
} from '../utils/sidebarUtils';

function createMemoryStorage(): Storage {
  const store = new Map<string, string>();
  return {
    get length() {
      return store.size;
    },
    clear() {
      store.clear();
    },
    getItem(key: string) {
      return store.has(key) ? store.get(key)! : null;
    },
    key(index: number) {
      return Array.from(store.keys())[index] ?? null;
    },
    removeItem(key: string) {
      store.delete(key);
    },
    setItem(key: string, value: string) {
      store.set(key, String(value));
    },
  };
}

const originalWindow = globalThis.window;

describe('Sidebar Expanding / Collapsing Rail', () => {
  beforeEach(() => {
    const storage = createMemoryStorage();
    (globalThis as unknown as { window: Record<string, unknown> }).window = {
      localStorage: storage,
    };
  });

  afterEach(() => {
    globalThis.window = originalWindow;
  });

  it('persists collapsed state in localStorage under lifeos_sidebar_collapsed', () => {
    expect(SIDEBAR_COLLAPSED_STORAGE_KEY).toBe('lifeos_sidebar_collapsed');
    expect(loadSidebarCollapsed()).toBe(false);

    saveSidebarCollapsed(true);
    expect(window.localStorage.getItem('lifeos_sidebar_collapsed')).toBe('true');
    expect(loadSidebarCollapsed()).toBe(true);

    saveSidebarCollapsed(false);
    expect(window.localStorage.getItem('lifeos_sidebar_collapsed')).toBe('false');
    expect(loadSidebarCollapsed()).toBe(false);
  });

  it('matches Ctrl+B and Cmd+B globally while ignoring keystrokes inside inputs and textareas', () => {
    expect(shouldToggleSidebarShortcut({ key: 'b', ctrlKey: true, target: null })).toBe(true);
    expect(shouldToggleSidebarShortcut({ key: 'B', metaKey: true, target: null })).toBe(true);
    expect(shouldToggleSidebarShortcut({ key: 'b', ctrlKey: false, metaKey: false, target: null })).toBe(false);
    expect(shouldToggleSidebarShortcut({ key: 'b', ctrlKey: true, altKey: true, target: null })).toBe(false);
    expect(shouldToggleSidebarShortcut({ key: 'b', ctrlKey: true, shiftKey: true, target: null })).toBe(false);

    expect(
      shouldToggleSidebarShortcut({
        key: 'b',
        ctrlKey: true,
        target: { tagName: 'INPUT', isContentEditable: false } as unknown as EventTarget,
      })
    ).toBe(false);

    expect(
      shouldToggleSidebarShortcut({
        key: 'b',
        metaKey: true,
        target: { tagName: 'TEXTAREA', isContentEditable: false } as unknown as EventTarget,
      })
    ).toBe(false);

    expect(
      shouldToggleSidebarShortcut({
        key: 'b',
        ctrlKey: true,
        target: { tagName: 'DIV', isContentEditable: true } as unknown as EventTarget,
      })
    ).toBe(false);

    expect(isTypingElement({ tagName: 'SELECT' } as unknown as EventTarget)).toBe(true);
    expect(isTypingElement({ tagName: 'BUTTON', isContentEditable: false } as unknown as EventTarget)).toBe(false);
  });

  it('defines 248px expanded / 68px collapsed widths, 220ms cubic-bezier transition, and mini task badge', () => {
    const rootDir = path.resolve(import.meta.dirname, '../..');
    const tokensCss = fs.readFileSync(path.join(rootDir, 'src/styles/tokens.css'), 'utf8');
    const indexCss = fs.readFileSync(path.join(rootDir, 'src/index.css'), 'utf8');
    const sidebarSrc = fs.readFileSync(path.join(rootDir, 'src/components/layout/Sidebar.tsx'), 'utf8');

    expect(tokensCss).toContain('--sidebar-width:     248px;');
    expect(tokensCss).toContain('--sidebar-collapsed: 68px;');
    expect(indexCss).toContain('220ms cubic-bezier(0.2, 0, 0, 1)');
    expect(indexCss).toContain('.sidebar-count-mini');
    expect(indexCss).toContain('.sidebar:not(.is-collapsed) [data-tooltip]::after');
    expect(indexCss).toContain('.sidebar-account.is-collapsed');
    expect(sidebarSrc).toContain('sidebar-count-mini');
    expect(sidebarSrc).toContain('aria-current={activeItem ? \'page\' : undefined}');
    expect(sidebarSrc).toContain('aria-expanded={!effectiveCollapsed}');
    expect(sidebarSrc).toContain('Expand sidebar (Ctrl+B)');
    expect(sidebarSrc).toContain('sidebar-avatar-btn');
    expect(sidebarSrc).toContain('Switch to Dark Mode');
  });

  it('provides a 272px mobile slide-over drawer with blur backdrop, Escape/resize/route dismissal, and scroll lock', () => {
    const rootDir = path.resolve(import.meta.dirname, '../..');
    const appSrc = fs.readFileSync(path.join(rootDir, 'src/App.tsx'), 'utf8');
    const topBarSrc = fs.readFileSync(path.join(rootDir, 'src/components/layout/TopBar.tsx'), 'utf8');
    const sidebarSrc = fs.readFileSync(path.join(rootDir, 'src/components/layout/Sidebar.tsx'), 'utf8');
    const indexCss = fs.readFileSync(path.join(rootDir, 'src/index.css'), 'utf8');

    expect(topBarSrc).toContain('topbar-hamburger-btn');
    expect(topBarSrc).toContain('aria-label="Open navigation menu"');
    expect(topBarSrc).toContain('aria-controls="mobile-sidebar-drawer"');

    expect(sidebarSrc).toContain('is-mobile-drawer');
    expect(sidebarSrc).toContain("width: '272px'");
    expect(sidebarSrc).toContain('Close navigation menu');

    expect(appSrc).toContain('useEscapeKey(isMobile && mobileDrawerOpen');
    expect(appSrc).toContain("document.body.style.overflow = 'hidden'");
    expect(appSrc).toContain("document.documentElement.style.overflow = 'hidden'");
    expect(appSrc).toContain('is-drawer-open');
    expect(appSrc).toContain('mobile-sidebar-backdrop');

    expect(indexCss).toContain('.mobile-sidebar-backdrop');
    expect(indexCss).toContain('backdrop-filter: blur(4px)');
    expect(indexCss).toContain('transform: translateX(-100%)');
    expect(indexCss).toContain('.sidebar.is-mobile-drawer.is-open');
  });
});
