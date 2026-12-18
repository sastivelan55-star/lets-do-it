import React, { Suspense, useState, useEffect } from 'react';
import {
  FileText,
  BookOpen,
} from 'lucide-react';
import ErrorBoundary from '../components/common/ErrorBoundary';

const NotesPage = React.lazy(() => import('./NotesPage'));

export type KnowledgeTab = 'notes' | 'knowledge';

interface KnowledgePageProps {
  initialTab?: KnowledgeTab;
}

export default function KnowledgePage({ initialTab = 'notes' }: KnowledgePageProps) {
  const [activeTab, setActiveTab] = useState<KnowledgeTab>(initialTab);

  useEffect(() => {
    setActiveTab(initialTab);
  }, [initialTab]);

  const TABS: { id: KnowledgeTab; label: string; icon: React.ReactNode; color: string }[] = [
    { id: 'notes', label: 'Notes', icon: <FileText size={15} />, color: '#c084fc' },
    { id: 'knowledge', label: 'Knowledge Base', icon: <BookOpen size={15} />, color: '#a855f7' },
  ];

  return (
    <div className="composite-page">
      {/* Header with Subtab Navigation */}
      <header className="composite-header">
        <div className="composite-header-top">
          <div>
            <h1 className="composite-title">
              <span
                style={{
                  width: '28px',
                  height: '28px',
                  borderRadius: 'var(--radius-md)',
                  background: 'var(--accent-soft)',
                  border: '1px solid var(--accent-border)',
                  color: 'var(--accent)',
                  display: 'inline-flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  flexShrink: 0,
                }}
              >
                <BookOpen size={15} />
              </span>
              <span>Notes & Knowledge</span>
            </h1>
            <p className="composite-subtitle">
              Personal knowledge management, technical insights & DSA patterns
            </p>
          </div>

          <div className="section-tabs" role="tablist" aria-label="Knowledge sections">
            {TABS.map((tab) => (
              <button
                key={tab.id}
                type="button"
                role="tab"
                aria-selected={activeTab === tab.id}
                className={`section-tab ${activeTab === tab.id ? 'active' : ''}`}
                onClick={() => setActiveTab(tab.id)}
              >
                <span style={{ color: activeTab === tab.id ? tab.color : 'inherit', display: 'flex' }}>
                  {tab.icon}
                </span>
                <span>{tab.label}</span>
              </button>
            ))}
          </div>
        </div>
      </header>

      {/* Content Area */}
      <div className="composite-content">
        <ErrorBoundary resetKey={activeTab} title="Knowledge Section Failed to Load">
          <Suspense
            fallback={
              <div style={{ padding: '3rem 1.5rem', display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 'var(--space-3)', color: 'var(--text-muted)', fontSize: 'var(--text-sm)' }}>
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
            {activeTab === 'notes' && <NotesPage key="notes" mode="all" />}
            {activeTab === 'knowledge' && <NotesPage key="knowledge" mode="knowledge" />}
          </Suspense>
        </ErrorBoundary>
      </div>
    </div>
  );
}
