import React, { Suspense, useState, useEffect, useMemo } from 'react';
import { AuthProvider, useAuth } from './context/AuthContext';
import { AppProvider, useApp } from './context/AppContext';
import AuthPage from './components/auth/AuthPage';
import Sidebar from './components/layout/Sidebar';
import MobileNav from './components/layout/MobileNav';
import HomePage from './pages/HomePage';
import TaskBuilderPage from './pages/TaskBuilderPage';
import TopBar from './components/layout/TopBar';
import UniversalSearchModal from './components/search/UniversalSearchModal';
import QuickCaptureModal from './components/quickCapture/QuickCaptureModal';
import FloatingAiAssistant from './components/ai/FloatingAiAssistant';
import RecycleBinUndoToast from './components/common/RecycleBinUndoToast';
import AppUpdateToast from './components/common/AppUpdateToast';
import ErrorBoundary from './components/common/ErrorBoundary';
import { getDocumentTitle } from './utils/documentTitle';

// Lazy-loaded secondary tabs to keep initial JS bundle fast & lean
const PulseFlowPage = React.lazy(() => import('./pages/PulseFlowPage'));
const VaultPage = React.lazy(() => import('./pages/VaultPage'));
const GroceryPage = React.lazy(() => import('./pages/GroceryPage'));
const ProjectsPage = React.lazy(() => import('./pages/ProjectsPage'));
const RoadmapPage = React.lazy(() => import('./pages/RoadmapPage'));
const KnowledgePage = React.lazy(() => import('./pages/KnowledgePage'));
const ReviewSettingsPage = React.lazy(() => import('./pages/ReviewSettingsPage'));
const MyJourneyPage = React.lazy(() => import('./pages/MyJourneyPage'));
const PersonalLifePage = React.lazy(() => import('./pages/PersonalLifePage'));

function RouteLoadingFallback() {
  return (
    <div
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
  | 'pulse'
  | 'notes'
  | 'vault'
  | 'groceries'
  | 'projects'
  | 'roadmap'
  | 'settings'
  | 'journey'
  | 'personal'
  | 'knowledge'
  | 'explore'
  | 'uploads';

function LoadingScreen() {
  return (
    <div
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
      `}</style>
    </div>
  );
}

function AppContent() {
  const { tasks } = useApp();
  const [section, setSection] = useState<NavSection>(() => {
    if (typeof window !== 'undefined') {
      if (window.location.hash.includes('groceries')) {
        return 'groceries';
      }
      if (window.location.hash.includes('section=')) {
        const s = window.location.hash.split('section=')[1] as NavSection;
        if (s) return s;
      }
    }
    return 'home';
  });
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const [isMobile, setIsMobile] = useState(window.innerWidth < 768);
  const [isSearchOpen, setIsSearchOpen] = useState(false);
  const [isQuickCaptureOpen, setIsQuickCaptureOpen] = useState(false);

  const pendingTasksCount = useMemo(
    () => tasks.filter((t) => !t.isDeleted && t.status !== 'completed').length,
    [tasks]
  );

  useEffect(() => {
    if (typeof document !== 'undefined') {
      document.title = getDocumentTitle(section, pendingTasksCount);
    }
  }, [section, pendingTasksCount]);

  useEffect(() => {
    const handler = () => setIsMobile(window.innerWidth < 768);
    window.addEventListener('resize', handler);
    return () => window.removeEventListener('resize', handler);
  }, []);

  // Global event listeners for search command palette, quick capture, and navigation
  useEffect(() => {
    const handleOpenSearch = () => setIsSearchOpen(true);
    const handleOpenCapture = () => setIsQuickCaptureOpen(true);
    const handleNavigate = (e: Event) => {
      const custom = e as CustomEvent<string>;
      if (custom.detail) {
        setSection(custom.detail as NavSection);
      }
    };

    window.addEventListener('lifeos:open-search', handleOpenSearch);
    window.addEventListener('lifeos:open-quick-capture', handleOpenCapture);
    window.addEventListener('lifeos:navigate', handleNavigate as EventListener);

    const handleKeyDown = (e: KeyboardEvent) => {
      // Ctrl+K or Cmd+K: toggle command palette
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setIsSearchOpen((prev) => !prev);
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => {
      window.removeEventListener('lifeos:open-search', handleOpenSearch);
      window.removeEventListener('lifeos:open-quick-capture', handleOpenCapture);
      window.removeEventListener('lifeos:navigate', handleNavigate as EventListener);
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, []);

  const PAGE_MAP: Record<NavSection, React.ReactNode> = {
    home: (
      <HomePage
        onNavigateSection={(sec) => setSection(sec as NavSection)}
        onOpenQuickCapture={() => setIsQuickCaptureOpen(true)}
        onOpenSearch={() => setIsSearchOpen(true)}
      />
    ),
    tasks: <TaskBuilderPage onNavigateSection={(sec) => setSection(sec as NavSection)} />,
    pulse: <PulseFlowPage />,
    notes: <KnowledgePage initialTab="notes" />,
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

  return (
    <div className="app-layout" style={{ maxWidth: '100vw', overflowX: 'hidden', boxSizing: 'border-box', width: '100%' }}>
      <a className="skip-link" href="#main-content">Skip to main content</a>
      {/* Sidebar — desktop only (exact 7 destinations) */}
      {!isMobile && (
        <Sidebar
          active={section}
          onNavigate={setSection}
          collapsed={sidebarCollapsed}
          onToggle={() => setSidebarCollapsed((v) => !v)}
        />
      )}

      {/* Main content */}
      <main
        className="main-content"
        id="main-content"
        role="main"
        style={{ maxWidth: '100vw', overflowX: 'hidden', boxSizing: 'border-box', width: '100%' }}
      >
        <TopBar
          onOpenSearch={() => setIsSearchOpen(true)}
          onOpenQuickCapture={() => setIsQuickCaptureOpen(true)}
          onNavigate={setSection}
          activeSection={section}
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
      <UniversalSearchModal
        isOpen={isSearchOpen}
        onClose={() => setIsSearchOpen(false)}
        onNavigate={(target) => {
          setSection(target);
          setIsSearchOpen(false);
        }}
      />

      {/* Global Quick Capture Modal */}
      <QuickCaptureModal
        isOpen={isQuickCaptureOpen}
        onClose={() => setIsQuickCaptureOpen(false)}
        onSuccessNavigate={(target) => {
          if (target && target in PAGE_MAP) {
            setSection(target as NavSection);
          }
        }}
      />

      {/* Global Floating AI Assistant */}
      <FloatingAiAssistant onNavigate={setSection} />

      {/* Global 4s Recycle Bin Undo Toast */}
      <RecycleBinUndoToast isMobile={isMobile} />

      {/* Minimal non-intrusive Service Worker Update Toast */}
      <AppUpdateToast isMobile={isMobile} />
    </div>
  );
}

function MainRouter() {
  const { user, isGuest, isLoading } = useAuth();

  useEffect(() => {
    if (typeof document === 'undefined') return;
    if (isLoading) {
      document.title = 'Life OS';
    } else if (!user && !isGuest) {
      document.title = 'Sign In — Life OS';
    }
  }, [user, isGuest, isLoading]);

  if (isLoading) {
    return <LoadingScreen />;
  }

  // Not authenticated and not continuing as guest
  if (!user && !isGuest) {
    return <AuthPage />;
  }

  return <AppContent />;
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
