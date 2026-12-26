import fs from 'node:fs';
import path from 'node:path';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { DEFAULT_AI_SETTINGS, DEFAULT_APPEARANCE, DEFAULT_LIFE_AREAS, DEFAULT_PERSONALIZATION } from '../types';
import {
  SIDEBAR_COLLAPSED_STORAGE_KEY,
  loadSidebarCollapsed,
  saveSidebarCollapsed,
  shouldToggleSidebarShortcut,
} from '../utils/sidebarUtils';
import {
  getActiveEscapeDepth,
  handleGlobalEscapeEvent,
  registerEscapeHandler,
} from '../hooks/useEscapeKey';

const { mockUseAuth, mockUseApp, mockUpdateSettings, mockSignOut } = vi.hoisted(() => ({
  mockUseAuth: vi.fn(),
  mockUseApp: vi.fn(),
  mockUpdateSettings: vi.fn(async () => {}),
  mockSignOut: vi.fn(async () => {}),
}));

vi.mock('../context/AuthContext', () => ({
  useAuth: mockUseAuth,
}));

vi.mock('../context/AppContext', () => ({
  useApp: mockUseApp,
}));

import Sidebar from '../components/layout/Sidebar';
import TopBar from '../components/layout/TopBar';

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

function makeAppState(overrides?: { theme?: 'dark' | 'light'; pendingCount?: number }) {
  const theme = overrides?.theme ?? 'dark';
  const pendingCount = overrides?.pendingCount ?? 3;
  const tasks = Array.from({ length: pendingCount }, (_, idx) => ({
    id: `task-${idx + 1}`,
    title: `Pending Task ${idx + 1}`,
    lifeArea: 'technical',
    priority: 'medium',
    status: 'not-started',
    dueDate: '2026-12-20',
    createdAt: '2026-12-20T08:00:00Z',
    updatedAt: '2026-12-20T08:00:00Z',
  }));

  return {
    syncStatus: 'synced' as const,
    isOnline: true,
    tasks,
    updateSettings: mockUpdateSettings,
    settings: {
      theme,
      displayName: 'Sastivelan',
      lifeAreaWeights: { technical: 50, communication: 15, career: 15, creativity: 10, health: 10 },
      lifeAreas: DEFAULT_LIFE_AREAS,
      appearance: {
        ...DEFAULT_APPEARANCE,
        theme,
        themePreset: theme === 'light' ? 'clean-light' : 'navy-purple',
      },
      personalization: DEFAULT_PERSONALIZATION,
      aiSettings: DEFAULT_AI_SETTINGS,
      workingHoursStart: '07:00',
      workingHoursEnd: '22:00',
      timezone: 'UTC',
      dataVersion: 2,
    },
    unreadNotificationsCount: 0,
    notifications: [],
    markAllNotificationsRead: vi.fn(),
    clearNotification: vi.fn(),
  };
}

const originalWindow = globalThis.window;

function collectButtons(
  node: React.ReactNode,
  out: Array<React.ReactElement<Record<string, unknown>>> = []
): Array<React.ReactElement<Record<string, unknown>>> {
  if (!node || typeof node === 'boolean' || typeof node === 'string' || typeof node === 'number') {
    return out;
  }
  if (Array.isArray(node)) {
    for (const child of node) collectButtons(child, out);
    return out;
  }
  if (React.isValidElement(node)) {
    const props = node.props as Record<string, unknown>;
    if (node.type === 'button') {
      out.push(node as React.ReactElement<Record<string, unknown>>);
    }
    if (props?.children) {
      collectButtons(props.children as React.ReactNode, out);
    }
  }
  return out;
}

describe('Sidebar Navigation UI, Collapsed Tooltips, Mobile Drawer & Theme Contrast', () => {
  beforeEach(() => {
    const storage = createMemoryStorage();
    (globalThis as unknown as { window: Record<string, unknown> }).window = {
      localStorage: storage,
      dispatchEvent: vi.fn(),
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
    };
    mockUseAuth.mockReturnValue({
      user: { id: 'u1', email: 'sastivelan@example.com' },
      isGuest: false,
      signOut: mockSignOut,
    });
    mockUseApp.mockReturnValue(makeAppState({ theme: 'dark', pendingCount: 3 }));
    mockUpdateSettings.mockClear();
    mockSignOut.mockClear();
  });

  afterEach(() => {
    globalThis.window = originalWindow;
  });

  it('renders expanded 248px floating rail with full labels, active highlight, and task count badge', () => {
    const html = renderToStaticMarkup(
      <Sidebar
        active="tasks"
        onNavigate={vi.fn()}
        collapsed={false}
        onToggle={vi.fn()}
      />
    );

    expect(html).toContain('width:var(--sidebar-width)');
    expect(html).toContain('Orbit');
    for (const label of [
      'Home',
      'Tasks',
      'Focus',
      'News',
      'Notes',
      'Vault',
      'Grocery List',
      'Projects',
      'Roadmap',
      'Settings',
    ]) {
      expect(html).toContain(label);
    }
    expect(html).toContain('class="sidebar-nav-item is-active"');
    expect(html).toContain('aria-current="page"');
    expect(html).toContain('<span class="sidebar-count-badge">3</span>');
    expect(html).toContain('aria-expanded="true"');
    expect(html).toContain('title="Collapse sidebar (Ctrl+B)"');
    expect(html.split("<nav")[0]).toContain('class="sidebar-collapse"');
    expect(html).not.toContain('data-tooltip=');
  });

  it('renders collapsed 68px icon rail with accessible tooltips, active state, and compact task mini-badge', () => {
    const html = renderToStaticMarkup(
      <Sidebar
        active="tasks"
        onNavigate={vi.fn()}
        collapsed={true}
        onToggle={vi.fn()}
      />
    );

    expect(html).toContain('width:var(--sidebar-collapsed)');
    expect(html).toContain('is-collapsed');
    expect(html).toContain('class="sidebar-nav-item is-active is-collapsed"');
    expect(html).toContain('aria-current="page"');
    expect(html).toContain('data-tooltip="Tasks (3)"');
    expect(html).toContain('<span class="sidebar-count-mini" aria-hidden="true">3</span>');
    expect(html).toContain('data-tooltip="Home"');
    expect(html).toContain('data-tooltip="Sastivelan (Cloud Active)"');
    expect(html).toContain('data-tooltip="Switch to Light Mode"');
    expect(html).toContain('data-tooltip="Sign Out"');
    expect(html).toContain('data-tooltip="Expand sidebar (Ctrl+B)"');
    expect(html.split("<nav")[0]).toContain('class="sidebar-collapse"');
    expect(html).toContain('aria-expanded="false"');

    // Caps large counts cleanly at 99+
    mockUseApp.mockReturnValue(makeAppState({ theme: 'dark', pendingCount: 142 }));
    const highCountHtml = renderToStaticMarkup(
      <Sidebar active="home" onNavigate={vi.fn()} collapsed={true} onToggle={vi.fn()} />
    );
    expect(highCountHtml).toContain('<span class="sidebar-count-mini" aria-hidden="true">99+</span>');
  });

  it('persists expanded/collapsed rail toggle across button clicks and Ctrl+B in localStorage', () => {
    let collapsed = loadSidebarCollapsed();
    expect(collapsed).toBe(false);

    const toggle = () => {
      collapsed = !collapsed;
      saveSidebarCollapsed(collapsed);
    };

    // Simulated collapse button click
    toggle();
    expect(collapsed).toBe(true);
    expect(window.localStorage.getItem(SIDEBAR_COLLAPSED_STORAGE_KEY)).toBe('true');
    expect(loadSidebarCollapsed()).toBe(true);

    // Simulated Ctrl+B keyboard shortcut outside inputs restores expanded state
    expect(
      shouldToggleSidebarShortcut({ key: 'b', ctrlKey: true, target: { tagName: 'BODY' } as unknown as EventTarget })
    ).toBe(true);
    toggle();
    expect(collapsed).toBe(false);
    expect(window.localStorage.getItem(SIDEBAR_COLLAPSED_STORAGE_KEY)).toBe('false');

    // Ignored when typing inside input/textarea
    expect(
      shouldToggleSidebarShortcut({ key: 'b', ctrlKey: true, target: { tagName: 'INPUT' } as unknown as EventTarget })
    ).toBe(false);
    expect(
      shouldToggleSidebarShortcut({ key: 'b', metaKey: true, target: { tagName: 'TEXTAREA' } as unknown as EventTarget })
    ).toBe(false);
  });

  it('renders mobile hamburger trigger, full-labeled 272px slide-over drawer, and supports backdrop + Escape dismissal', () => {
    const topBarClosedHtml = renderToStaticMarkup(
      <TopBar
        onOpenSearch={vi.fn()}
        onOpenQuickCapture={vi.fn()}
        onNavigate={vi.fn()}
        activeSection="home"
        onOpenMobileMenu={vi.fn()}
        mobileMenuOpen={false}
      />
    );
    expect(topBarClosedHtml).toContain('topbar-hamburger-btn');
    expect(topBarClosedHtml).toContain('aria-label="Open navigation menu"');
    expect(topBarClosedHtml).toContain('aria-controls="mobile-sidebar-drawer"');
    expect(topBarClosedHtml).toContain('aria-expanded="false"');

    // Closed off-canvas state
    const drawerClosedHtml = renderToStaticMarkup(
      <Sidebar
        active="focus"
        onNavigate={vi.fn()}
        collapsed={true}
        onToggle={vi.fn()}
        mobileDrawer
        mobileOpen={false}
        onCloseMobile={vi.fn()}
      />
    );
    expect(drawerClosedHtml).toContain('id="mobile-sidebar-drawer"');
    expect(drawerClosedHtml).toContain('aria-hidden="true"');
    expect(drawerClosedHtml).not.toContain('is-open');

    // Open slide-over state always renders full labels at 272px width
    const drawerOpenHtml = renderToStaticMarkup(
      <Sidebar
        active="focus"
        onNavigate={vi.fn()}
        collapsed={true}
        onToggle={vi.fn()}
        mobileDrawer
        mobileOpen={true}
        onCloseMobile={vi.fn()}
      />
    );
    expect(drawerOpenHtml).toContain('is-mobile-drawer is-open');
    expect(drawerOpenHtml).toContain('role="dialog"');
    expect(drawerOpenHtml).toContain('aria-modal="true"');
    expect(drawerOpenHtml).toContain('width:272px');
    expect(drawerOpenHtml).toContain('aria-label="Close navigation menu"');
    expect(drawerOpenHtml).toContain('Focus');
    expect(drawerOpenHtml).not.toContain('class="sidebar-collapse"');

    // Escape LIFO stack cleanly closes mobile drawer without affecting closed dialogs
    let mobileOpen = true;
    const unsub = registerEscapeHandler(() => {
      mobileOpen = false;
    });
    expect(getActiveEscapeDepth()).toBe(1);
    const handled = handleGlobalEscapeEvent({
      key: 'Escape',
      defaultPrevented: false,
      preventDefault: vi.fn(),
      stopPropagation: vi.fn(),
    });
    expect(handled).toBe(true);
    expect(mobileOpen).toBe(false);
    unsub();
    expect(getActiveEscapeDepth()).toBe(0);

    // Interactive click verification across TopBar hamburger and Sidebar drawer buttons
    const onOpenMobileMenu = vi.fn();
    const topBarTree = TopBar({
      onOpenSearch: vi.fn(),
      onOpenQuickCapture: vi.fn(),
      onNavigate: vi.fn(),
      activeSection: 'home',
      onOpenMobileMenu,
      mobileMenuOpen: false,
    });
    const hamburgerBtn = collectButtons(topBarTree).find(
      (b) => b.props['aria-label'] === 'Open navigation menu'
    );
    expect(hamburgerBtn).toBeDefined();
    (hamburgerBtn!.props.onClick as () => void)();
    expect(onOpenMobileMenu).toHaveBeenCalledTimes(1);

    const onNavigate = vi.fn();
    const onCloseMobile = vi.fn();
    const drawerTree = Sidebar({
      active: 'home',
      onNavigate,
      collapsed: true,
      onToggle: vi.fn(),
      mobileDrawer: true,
      mobileOpen: true,
      onCloseMobile,
    });
    const drawerButtons = collectButtons(drawerTree);
    const closeBtn = drawerButtons.find((b) => b.props['aria-label'] === 'Close navigation menu');
    const tasksBtn = drawerButtons.find((b) => b.props['aria-label'] === 'Tasks (3 pending)');
    expect(closeBtn).toBeDefined();
    expect(tasksBtn).toBeDefined();
    (closeBtn!.props.onClick as () => void)();
    expect(onCloseMobile).toHaveBeenCalledTimes(1);
    (tasksBtn!.props.onClick as () => void)();
    expect(onNavigate).toHaveBeenCalledWith('tasks');
  });

  it('applies Light Mode and Dark Mode contrast classes, tooltip label switches, and active pill glow CSS', () => {
    mockUseApp.mockReturnValue(makeAppState({ theme: 'light', pendingCount: 2 }));
    const lightHtml = renderToStaticMarkup(
      <Sidebar active="home" onNavigate={vi.fn()} collapsed={true} onToggle={vi.fn()} />
    );
    expect(lightHtml).toContain('is-light');
    expect(lightHtml).toContain('data-tooltip="Switch to Dark Mode"');

    mockUseApp.mockReturnValue(makeAppState({ theme: 'dark', pendingCount: 2 }));
    const darkHtml = renderToStaticMarkup(
      <Sidebar active="home" onNavigate={vi.fn()} collapsed={true} onToggle={vi.fn()} />
    );
    expect(darkHtml).not.toContain('is-light');
    expect(darkHtml).toContain('data-tooltip="Switch to Light Mode"');

    const rootDir = path.resolve(import.meta.dirname, '../..');
    const indexCss = fs.readFileSync(path.join(rootDir, 'src/index.css'), 'utf8');
    const tokensCss = fs.readFileSync(path.join(rootDir, 'src/styles/tokens.css'), 'utf8');

    expect(tokensCss).toContain('--bg-card:          #ffffff;');
    expect(tokensCss).toContain('--bg-card:          #111827;');
    expect(indexCss).toContain('.sidebar.is-light .sidebar-nav-item.is-active');
    expect(indexCss).toContain('box-shadow: 0 2px 12px var(--accent-ring);');
    expect(indexCss).toContain('.sidebar-nav-item:focus-visible');
  });

  it('wires dynamic --sidebar-width on app-layout and elevates mobile drawer above floating widgets', () => {
    const rootDir = path.resolve(import.meta.dirname, '../..');
    const appTsx = fs.readFileSync(path.join(rootDir, 'src/App.tsx'), 'utf8');
    const indexCss = fs.readFileSync(path.join(rootDir, 'src/index.css'), 'utf8');
    const mainTsx = fs.readFileSync(path.join(rootDir, 'src/main.tsx'), 'utf8');

    expect(appTsx).toContain("'--sidebar-width': activeSidebarWidth");
    expect(appTsx).toContain("sidebarCollapsed\n      ? '68px'\n      : '248px'");
    expect(appTsx).toContain("window.matchMedia('(max-width: 767px)')");
    expect(indexCss).toContain('width: var(--sidebar-width);');
    expect(indexCss).toContain('z-index: 10010;');
    expect(indexCss).toContain('z-index: 10011;');
    expect(indexCss).toContain('.app-layout.is-drawer-open .nova-floating-trigger');
    expect(mainTsx).toContain('if (import.meta.env.PROD)');
  });
});
