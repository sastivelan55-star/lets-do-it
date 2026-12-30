import React, { Suspense, useState } from 'react';
import {
  FileText,
  BookOpen,
  Plus,
} from 'lucide-react';
import ErrorBoundary from '../components/common/ErrorBoundary';
import '../components/notes/NotesDashboard.css';

const NotesPage = React.lazy(() => import('./NotesPage'));

export type KnowledgeTab = 'notes' | 'knowledge';

interface KnowledgePageProps {
  initialTab?: KnowledgeTab;
}

export default function KnowledgePage({ initialTab = 'notes' }: KnowledgePageProps) {
  const [activeTab, setActiveTab] = useState<KnowledgeTab>(initialTab);
  const [prevInitialTab, setPrevInitialTab] = useState<KnowledgeTab>(initialTab);
  const [newNoteTrigger, setNewNoteTrigger] = useState(0);

  if (initialTab !== prevInitialTab) {
    setPrevInitialTab(initialTab);
    setActiveTab(initialTab);
  }

  const TABS: { id: KnowledgeTab; label: string; icon: React.ReactNode }[] = [
    { id: 'notes', label: 'Notes', icon: <FileText size={14} aria-hidden="true" /> },
    { id: 'knowledge', label: 'Knowledge Base', icon: <BookOpen size={14} aria-hidden="true" /> },
  ];

  return (
    <div className="composite-page">
      {/* Unified Universal Notes Header */}
      <header className="composite-header" style={{ paddingBottom: '0.85rem' }}>
        <div
          className="notes-header"
          style={{ maxWidth: '1440px', margin: '0 auto', width: '100%' }}
        >
          <div className="notes-header-brand">
            <span className="notes-header-icon" aria-hidden="true">
              {activeTab === 'knowledge' ? <BookOpen size={18} /> : <FileText size={18} />}
            </span>
            <div className="notes-header-copy">
              <h1 className="notes-header-title">My notes</h1>
              <p className="notes-header-subtitle">
                Capture ideas, remember details and keep everything in one place.
              </p>
            </div>
          </div>

          <div className="notes-header-controls">
            <div className="notes-tabs" role="tablist" aria-label="Notes and Knowledge Base">
              {TABS.map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  role="tab"
                  aria-selected={activeTab === tab.id}
                  className={`notes-tab-btn${activeTab === tab.id ? ' is-active' : ''}`}
                  onClick={() => setActiveTab(tab.id)}
                >
                  {tab.icon}
                  <span>{tab.label}</span>
                </button>
              ))}
            </div>

            <button
              type="button"
              className="btn btn-primary notes-new-btn"
              onClick={() => setNewNoteTrigger((c) => c + 1)}
            >
              <Plus size={15} aria-hidden="true" />
              <span>New note</span>
            </button>
          </div>
        </div>
      </header>

      {/* Content Area */}
      <div className="composite-content">
        <ErrorBoundary resetKey={activeTab} title="Notes Section Failed to Load">
          <Suspense
            fallback={
              <div
                role="status"
                aria-live="polite"
                style={{
                  padding: '3rem 1.5rem',
                  display: 'flex',
                  flexDirection: 'column',
                  alignItems: 'center',
                  gap: 'var(--space-3)',
                  color: 'var(--text-muted)',
                  fontSize: 'var(--text-sm)',
                }}
              >
                <div
                  className="animate-spin"
                  style={{
                    width: '22px',
                    height: '22px',
                    borderRadius: 'var(--radius-full)',
                    border: '2px solid var(--border)',
                    borderTopColor: 'var(--accent)',
                  }}
                />
                <span>Loading notes…</span>
              </div>
            }
          >
            {activeTab === 'notes' && (
              <NotesPage
                key="notes"
                mode="all"
                hideHeader
                newNoteTrigger={newNoteTrigger}
              />
            )}
            {activeTab === 'knowledge' && (
              <NotesPage
                key="knowledge"
                mode="knowledge"
                hideHeader
                newNoteTrigger={newNoteTrigger}
              />
            )}
          </Suspense>
        </ErrorBoundary>
      </div>
    </div>
  );
}
