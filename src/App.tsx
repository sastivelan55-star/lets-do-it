import {EventRoot} from './events/EventsContext';
import React, { Suspense, useState, useEffect, useMemo } from 'react';
import { AuthProvider, useAuth } from './context/AuthContext';
import { AppProvider, useApp } from './context/AppContext';
import Sidebar from './components/layout/Sidebar';
import MobileNav from './components/layout/MobileNav';
import TopBar from './components/layout/TopBar';
import RecycleBinUndoToast from './components/common/RecycleBinUndoToast';
import AppUpdateToast from './components/common/AppUpdateToast';
import ErrorToast from './components/common/ErrorToast';
import ErrorBoundary from './components/common/ErrorBoundary';
import QuickCaptureModal from './components/quickCapture/QuickCaptureModal';
import { useEscapeKey } from './hooks/useEscapeKey';
import { getDocumentTitle } from './utils/documentTitle';
import {
  loadSidebarCollapsed,
  saveSidebarCollapsed,
  shouldToggleSidebarShortcut,
} from './utils/sidebarUtils';

// Lazy-loaded routes & global overlays to keep initial JS bundle fast & lean
const AuthPage = React.lazy(() => import('./components/auth/AuthPage'));
const NotFound = React.lazy(() => import('./pages/NotFound'));
const RescheduleSheetModal = React.lazy(() => import('./components/notifications/RescheduleSheetModal'));
const KeyboardShortcutsModal = React.lazy(() => import('./components/common/KeyboardShortcutsModal'));
const HomePage = React.lazy(() => import('./pages/HomePage'));
const TaskBuilderPage = React.lazy(() => import('./pages/TaskBuilderPage'));
const FocusTimerSection = React.lazy(() => import('./components/focus/FocusTimerSection'));
const UniversalSearchModal = React.lazy(() => import('./components/search/UniversalSearchModal'));
const NovaChat = React.lazy(() => import('./components/ai/NovaChat'));
const PulseFlowPage = React.lazy(() => import('./pages/PulseFlowPage'));
const VaultPage = React.lazy(() => import('./pages/VaultPage'));
const GroceryPage = React.lazy(() => import('./pages/GroceryPage'));
const EventsPage=React.lazy(()=>import('./pages/EventsPage'));
const ProjectsPage = React.lazy(() => import('./pages/ProjectsPage'));
const RoadmapPage = React.lazy(() => import('./pages/RoadmapPage'));
const KnowledgePage = React.lazy(() => import('./pages/KnowledgePage'));
const ReviewSettingsPage = React.lazy(() => import('./pages/ReviewSettingsPage'));
const MyJourneyPage = React.lazy(() => import('./pages/MyJourneyPage'));
const PersonalLifePage = React.lazy(() => import('./pages/PersonalLifePage'));

function RouteLoadingFallback() {
  return (
    <div
      role="status"
      aria-live="polite"
      style={{
        display: 'flex',
        flexDirection: 'column',
        alignItems: 'center',
        justifyContent: 'center',
        minHeight: '50vh',
        gap: 'var(--space-3)',
        color: 'var(--text-muted)',
      }}
    >
      <div
        aria-hidden="true"
        className="animate-spin"
        style={{
          width: '24px',
          height: '24px',
          borderRadius: 'var(--radius-full)',
          border: '2px solid var(--border)',
          borderTopColor: 'var(--accent)',
        }}
      />
      <span style={{ fontSize: 'var(--text-sm)', fontWeight: 500 }}>Loading workspace…</span>
    </div>
  );
}

export type NavSection =
  | 'home'
  | 'tasks'
  | 'focus'
  | 'pulse'
  | 'notes'
  | 'vault'
  | 'groceries'
  | 'projects'
  | 'events'
  | 'roadmap'
  | 'settings'
  | 'journey'
  | 'personal'
  | 'knowledge'
  | 'explore'
  | 'uploads';

const VALID_SECTIONS: ReadonlySet<NavSection> = new Set([
  'home',
  'tasks',
  'focus',
  'pulse',
  'notes',
  'vault',
  'groceries',
  'projects',
  'events',
  'roadmap',
  'settings',
  'journey',
  'personal',
  'knowledge',
  'explore',
  'uploads',
]);

function parseValidSection(raw: string | undefined | null): NavSection | null {
  if (!raw) return null;
  const normalized = raw.split('&')[0].trim() as NavSection;
  return VALID_SECTIONS.has(normalized) ? normalized : null;
}

const QUICK_CAPTURE_OPEN_EVENT = 'lifeos:open-quick-capture';

function openQuickCapture(): void {
  window.dispatchEvent(new Event(QUICK_CAPTURE_OPEN_EVENT));
}

/**
 * Keeps Quick Capture's state out of AppContent so opening or closing it does
 * not cause the active workspace page tree to render again.
 */
const QuickCaptureController = React.memo(function QuickCaptureController({
  onNavigate,
}: {
  onNavigate: (section: NavSection) => void;
}) {
  const [isOpen, setIsOpen] = useState(false);

  useEffect(() => {
    const handleOpen = () => setIsOpen(true);
    window.addEventListener(QUICK_CAPTURE_OPEN_EVENT, handleOpen);
    return () => window.removeEventListener(QUICK_CAPTURE_OPEN_EVENT, handleOpen);
  }, []);

  if (!isOpen) return null;

  return (
    <ErrorBoundary resetKey="capture" title="Quick Capture Unavailable">
      <QuickCaptureModal
        isOpen
        onClose={() => setIsOpen(false)}
        onSuccessNavigate={(target) => {
          const parsed = parseValidSection(target);
          if (parsed) onNavigate(parsed);
        }}
      />
    </ErrorBoundary>
  );
});

function LoadingScreen() {
  return (
    <div
      role="status"
      aria-live="polite"
      aria-label="Loading workspace"
      style={{
        position: 'fixed',
        inset: 0,
        background: 'var(--bg-base)',
        display: 'flex',
        flexDirection: 'column',
        alignItems: 'center',
        justifyContent: 'center',
        gap: 'var(--space-4)',
        zIndex: 9999,
      }}
    >
      <div
        style={{
          width: 48,
          height: 48,
          borderRadius: 'var(--radius-xl)',
          background: 'var(--accent-fill)',
          border: '1px solid rgba(255, 255, 255, 0.16)',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          boxShadow: 'var(--shadow-md)',
        }}
      >
        <svg width="24" height="24" viewBox="0 0 24 24" fill="none" aria-hidden="true">
          <ellipse
            cx="12"
            cy="12"
            rx="9.5"
            ry="4.2"
            transform="rotate(-28 12 12)"
            stroke="#ffffff"
            strokeWidth="1.8"
            strokeOpacity="0.92"
          />
          <circle cx="12" cy="12" r="3.4" fill="#ffffff" />
          <circle cx="18.6" cy="7.4" r="1.7" fill="rgba(255,255,255,0.8)" />
        </svg>
      </div>
      <div style={{ textAlign: 'center' }}>
        <h1
          style={{
            fontFamily: 'var(--font-display)',
            fontWeight: 700,
            fontSize: 'var(--text-xl)',
            letterSpacing: 'var(--tracking-tight)',
            color: 'var(--text-primary)',
          }}
        >
          Orbit
        </h1>
        <p style={{ color: 'var(--text-muted)', fontSize: 'var(--text-xs)', marginTop: '4px' }}>
          Personal Command & Execution System
        </p>
      </div>
      <div
        style={{
          width: 160,
          height: 2,
          background: 'var(--border)',
          borderRadius: 'var(--radius-full)',
          overflow: 'hidden',
        }}
      >
        <div
          className="orbit-loading-bar"
          style={{
            height: '100%',
            background: 'var(--accent)',
            borderRadius: 'var(--radius-full)',
            animation: 'loading-bar 1.4s ease infinite',
          }}
        />
      </div>
      <style>{`
        @keyframes loading-bar {
          0% { width: 0%; margin-left: 0%; }
          50% { width: 55%; margin-left: 22%; }
          100% { width: 0%; margin-left: 100%; }
        }
        @media (prefers-reduced-motion: reduce) {
          .orbit-loading-bar { animation: none !important; width: 45% !important; margin-left: 27.5% !important; }
        }
      `}</style>
    </div>
  );
}

function AppContent() {
  const { tasks } = useApp();
  const [section, changeSection] = useState<NavSection>(() => {
    if (typeof window !== 'undefined') {
      if (window.location.pathname.startsWith('/events'))return 'events';
      if (window.location.hash.includes('groceries')) {
        return 'groceries';
      }
      if (window.location.hash.includes('section=')) {
        const parsed = parseValidSection(window.location.hash.split('section=')[1]);
        if (parsed) return parsed;
      }
    }
    return 'home';
  });
  const [route,routeTo]=useState(()=>window.location.pathname+window.location.search);
  const setSection=React.useCallback((next:NavSection)=>{
    const path=next==='events'?'/events':'/#section='+next;
    if(location.pathname+location.search+location.hash!==path)history.pushState(null,'',path);
    routeTo(location.pathname+location.search);
    changeSection(next);
  },[]);
  useEffect(()=>{
    const back=()=>{
      routeTo(location.pathname+location.search);
      changeSection(location.pathname.startsWith('/events')?'events':parseValidSection(new URLSearchParams(location.hash.slice(1)).get('section'))||'home');
    };
    window.addEventListener('popstate',back);
    return ()=>window.removeEventListener('popstate',back);
  },[]);
  const [sidebarCollapsed, setSidebarCollapsed] = useState<boolean>(() => loadSidebarCollapsed());
  const toggleSidebar = React.useCallback(() => {
    setSidebarCollapsed((prev) => {
      const next = !prev;
      saveSidebarCollapsed(next);
      return next;
    });
  }, []);
  const [isMobile, setIsMobile] = useState(() => {
    if (typeof window === 'undefined') return false;
    if (typeof window.matchMedia === 'function') {
      return window.matchMedia('(max-width: 767px)').matches;
    }
    return window.innerWidth < 768;
  });
  const [mobileDrawerOpen, setMobileDrawerOpen] = useState(false);
  const [isSearchOpen, setIsSearchOpen] = useState(false);
  const [isShortcutsOpen, setIsShortcutsOpen] = useState(false);
  const gChordTimerRef = React.useRef<number | null>(null);
  const gChordActiveRef = React.useRef(false);
  const [rescheduleTaskId, setRescheduleTaskId] = useState<string | null>(() => {
    if (typeof window === 'undefined') return null;
    return new URLSearchParams(window.location.search).get('rescheduleTask');
  });

  useEffect(() => {
    const onReschedule = (e: Event) => {
      const detail = (e as CustomEvent<{ taskId?: string }>).detail;
      if (detail?.taskId) setRescheduleTaskId(detail.taskId);
    };
    window.addEventListener('lifeos:reschedule-task', onReschedule);
    return () => window.removeEventListener('lifeos:reschedule-task', onReschedule);
  }, []);

  const pendingTasksCount = useMemo(
    () => tasks.filter((t) => !t.isDeleted && t.status !== 'completed').length,
    [tasks]
  );

  useEffect(() => {
    if (typeof document !== 'undefined') {
      document.title = getDocumentTitle(section, pendingTasksCount);
    }
  }, [section, pendingTasksCount]);

  useEscapeKey(isMobile && mobileDrawerOpen, () => setMobileDrawerOpen(false));

  useEffect(() => {
    const mediaQuery =
      typeof window.matchMedia === 'function'
        ? window.matchMedia('(max-width: 767px)')
        : null;
    const syncViewport = () => {
      const small = mediaQuery ? mediaQuery.matches : window.innerWidth < 768;
      setIsMobile(small);
      if (!small) {
        setMobileDrawerOpen(false);
      }
    };
    syncViewport();
    window.addEventListener('resize', syncViewport);
    if (mediaQuery && typeof mediaQuery.addEventListener === 'function') {
      mediaQuery.addEventListener('change', syncViewport);
    }
    return () => {
      window.removeEventListener('resize', syncViewport);
      if (mediaQuery && typeof mediaQuery.removeEventListener === 'function') {
        mediaQuery.removeEventListener('change', syncViewport);
      }
    };
  }, []);

  // Lock background page scrolling while the mobile slide-over drawer is open
  useEffect(() => {
    if (!isMobile || !mobileDrawerOpen || typeof document === 'undefined') return;
    const prevBodyOverflow = document.body.style.overflow;
    const prevHtmlOverflow = document.documentElement.style.overflow;
    document.body.style.overflow = 'hidden';
    document.documentElement.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = prevBodyOverflow;
      document.documentElement.style.overflow = prevHtmlOverflow;
    };
  }, [isMobile, mobileDrawerOpen]);

  // Global event listeners for search command palette, quick capture, and navigation
  useEffect(() => {
    const handleOpenSearch = () => setIsSearchOpen(true);
    const handleNavigate = (e: Event) => {
      const custom = e as CustomEvent<string>;
      const parsed = parseValidSection(custom.detail);
      if (parsed) {
        setSection(parsed);
        setMobileDrawerOpen(false);
      }
    };

    window.addEventListener('lifeos:open-search', handleOpenSearch);
    window.addEventListener('lifeos:navigate', handleNavigate as EventListener);

    const handleKeyDown = (e: KeyboardEvent) => {
      // Ctrl+K or Cmd+K: toggle command palette
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setIsSearchOpen((prev) => !prev);
        return;
      }

      // Ctrl+B or Cmd+B: toggle sidebar rail (ignored when typing inside fields/editors)
      if (shouldToggleSidebarShortcut(e)) {
        e.preventDefault();
        toggleSidebar();
        return;
      }

      const target = e.target as HTMLElement | null;
      const isTyping =
        Boolean(target) &&
        (target!.tagName === 'INPUT' ||
          target!.tagName === 'TEXTAREA' ||
          target!.tagName === 'SELECT' ||
          target!.isContentEditable);
      if (isTyping || e.ctrlKey || e.metaKey || e.altKey) return;

      if (e.key === '?') {
        e.preventDefault();
        setIsShortcutsOpen((prev) => !prev);
        return;
      }

      if (e.key === 'Escape' && isShortcutsOpen) {
        setIsShortcutsOpen(false);
        return;
      }

      const lower = e.key.toLowerCase();
      if (gChordActiveRef.current) {
        gChordActiveRef.current = false;
        if (gChordTimerRef.current) window.clearTimeout(gChordTimerRef.current);
        const chordMap: Record<string, NavSection> = {
          h: 'home',
          t: 'tasks',
          f: 'focus',
          n: 'pulse',
          v: 'vault',
          p: 'projects',
          r: 'roadmap',
        };
        if (chordMap[lower]) {
          e.preventDefault();
          setSection(chordMap[lower]);
        }
        return;
      }

      if (lower === 'g') {
        gChordActiveRef.current = true;
        if (gChordTimerRef.current) window.clearTimeout(gChordTimerRef.current);
        gChordTimerRef.current = window.setTimeout(() => {
          gChordActiveRef.current = false;
        }, 900);
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => {
      window.removeEventListener('lifeos:open-search', handleOpenSearch);
      window.removeEventListener('lifeos:navigate', handleNavigate as EventListener);
      window.removeEventListener('keydown', handleKeyDown);
      if (gChordTimerRef.current) window.clearTimeout(gChordTimerRef.current);
    };
  }, [isShortcutsOpen, toggleSidebar]);

  const PAGE_MAP: Record<NavSection, React.ReactNode> = {
    home: (
      <HomePage
        onNavigateSection={(sec) => setSection(sec as NavSection)}
        onOpenQuickCapture={openQuickCapture}
        onOpenSearch={() => setIsSearchOpen(true)}
      />
    ),
    tasks: <TaskBuilderPage onNavigateSection={(sec) => setSection(sec as NavSection)} />,
    focus: (
      <div className="page-container" style={{ maxWidth: '1680px' }}>
        <FocusTimerSection onNavigateSection={(sec) => setSection(sec as NavSection)} />
      </div>
    ),
    pulse: <PulseFlowPage />,
    notes: <KnowledgePage initialTab="notes" />,
    events: <EventsPage key={route} />,
    projects: <ProjectsPage />,
    roadmap: <RoadmapPage />,
    settings: <ReviewSettingsPage initialTab="areas" />,
    journey: <MyJourneyPage />,
    personal: <PersonalLifePage />,
    knowledge: <KnowledgePage initialTab="knowledge" />,
    explore: <PulseFlowPage />,
    vault: <VaultPage initialTab="uploads" />,
    uploads: <VaultPage initialTab="uploads" />,
    groceries: <GroceryPage />,
  };

  const activeSidebarWidth = isMobile
    ? '0px'
    : sidebarCollapsed
      ? '68px'
      : '248px';

  return (
    <div
      className={`app-layout${!isMobile && sidebarCollapsed ? ' is-sidebar-collapsed' : ''}${isMobile && mobileDrawerOpen ? ' is-drawer-open' : ''}`}
      data-sidebar-collapsed={String(!isMobile && sidebarCollapsed)}
      style={{
        '--sidebar-width': activeSidebarWidth,
        maxWidth: '100vw',
        overflowX: 'hidden',
        boxSizing: 'border-box',
        width: '100%',
      } as React.CSSProperties}
    >
      <a className="skip-link" href="#main-content">Skip to main content</a>
      {/* Desktop floating rail (>= 768px) */}
      {!isMobile && (
        <Sidebar
          active={section}
          onNavigate={setSection}
          collapsed={sidebarCollapsed}
          onToggle={toggleSidebar}
        />
      )}

      {/* Mobile slide-over overlay drawer (< 768px) */}
      {isMobile && (
        <>
          <div
            className={`mobile-sidebar-backdrop${mobileDrawerOpen ? ' is-open' : ''}`}
            onClick={() => setMobileDrawerOpen(false)}
            aria-hidden="true"
          />
          <Sidebar
            active={section}
            onNavigate={(next) => {
              setSection(next);
              setMobileDrawerOpen(false);
            }}
            collapsed={false}
            onToggle={() => setMobileDrawerOpen(false)}
            mobileDrawer
            mobileOpen={mobileDrawerOpen}
            onCloseMobile={() => setMobileDrawerOpen(false)}
          />
        </>
      )}

      {/* Main content */}
      <main
        className="main-content"
        id="main-content"
        role="main"
        tabIndex={-1}
        style={{ maxWidth: '100%', overflowX: 'hidden', boxSizing: 'border-box' }}
      >
        <TopBar
          onOpenSearch={() => setIsSearchOpen(true)}
        onOpenQuickCapture={openQuickCapture}
          onNavigate={setSection}
          activeSection={section}
          onOpenMobileMenu={isMobile ? () => setMobileDrawerOpen(true) : undefined}
          mobileMenuOpen={mobileDrawerOpen}
        />
        <div className="route-transition" key={section}>
          <ErrorBoundary resetKey={section}>
            <Suspense fallback={<RouteLoadingFallback />}>
              {PAGE_MAP[section]}
            </Suspense>
          </ErrorBoundary>
        </div>
      </main>

      {/* Mobile bottom nav */}
      {isMobile && (
        <MobileNav active={section} onNavigate={setSection} />
      )}

      {/* Global Universal Search Command Palette */}
      {isSearchOpen && (
        <ErrorBoundary resetKey="search" title="Search Palette Unavailable">
          <Suspense fallback={null}>
            <UniversalSearchModal
              isOpen={isSearchOpen}
              onClose={() => setIsSearchOpen(false)}
              onNavigate={(target) => {
                setSection(target);
                setIsSearchOpen(false);
              }}
            />
          </Suspense>
        </ErrorBoundary>
      )}

      <QuickCaptureController onNavigate={setSection} />

      {/* Global Floating AI Assistant */}
      <ErrorBoundary resetKey="ai-assistant" title="Nova AI Unavailable">
        <Suspense fallback={null}>
          <NovaChat onNavigate={setSection} />
        </Suspense>
      </ErrorBoundary>

      {/* Notification Reschedule & Snooze Modal */}
      {rescheduleTaskId && (
        <ErrorBoundary resetKey={rescheduleTaskId} title="Reschedule Dialog Unavailable">
          <Suspense fallback={null}>
            <RescheduleSheetModal
              taskId={rescheduleTaskId}
              onClose={() => {
                setRescheduleTaskId(null);
                if (typeof window !== 'undefined' && window.location.search.includes('rescheduleTask')) {
                  window.history.replaceState({}, '', window.location.pathname);
                }
              }}
            />
          </Suspense>
        </ErrorBoundary>
      )}

      {/* Keyboard Shortcuts Cheatsheet (?) */}
      {isShortcutsOpen && (
        <Suspense fallback={null}>
          <KeyboardShortcutsModal
            isOpen={isShortcutsOpen}
            onClose={() => setIsShortcutsOpen(false)}
          />
        </Suspense>
      )}

      {/* Global User-Facing Error & Status Toasts */}
      <ErrorToast isMobile={isMobile} />

      {/* Global 4s Recycle Bin Undo Toast */}
      <RecycleBinUndoToast isMobile={isMobile} />

      {/* Minimal non-intrusive Service Worker Update Toast */}
      <AppUpdateToast isMobile={isMobile} />
    </div>
  );
}

function MainRouter() {
  const { user, isGuest, isLoading } = useAuth();
  const pathname = typeof window !== 'undefined' ? window.location.pathname : '/';
  const isKnownRoute = pathname === '/' || pathname === '/index.html' || /^\/events(?:\/[a-zA-Z0-9-]+(?:\/(?:overview|submissions|team|event-kit|outcome|edit))?)?\/?$/.test(pathname);

  useEffect(() => {
    if (typeof document === 'undefined') return;
    if (!isKnownRoute) {
      document.title = '404 · Lost at Sea';
      return;
    }
    if (isLoading) {
      document.title = 'Life OS';
    } else if (!user && !isGuest) {
      document.title = 'Sign In — Life OS';
    }
  }, [user, isGuest, isLoading, isKnownRoute]);

  if (!isKnownRoute) {
    return (
      <Suspense fallback={<LoadingScreen />}>
        <NotFound />
      </Suspense>
    );
  }

  if (isLoading) {
    return <LoadingScreen />;
  }

  // Not authenticated and not continuing as guest
  if (!user && !isGuest) {
    return (
      <Suspense fallback={<LoadingScreen />}>
        <AuthPage />
      </Suspense>
    );
  }

  return <EventRoot><AppContent /></EventRoot>;
}

export default function App() {
  return (
    <ErrorBoundary fullScreen>
      <AuthProvider>
        <AppProvider>
          <MainRouter />
        </AppProvider>
      </AuthProvider>
    </ErrorBoundary>
  );
}
