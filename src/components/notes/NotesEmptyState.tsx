import { Archive, FileText, Plus, Search, Trash2 } from 'lucide-react';
import type { NotesCollectionScope } from './NotesFilters';

interface NotesEmptyStateProps {
  kind: 'first-time' | 'no-matches' | 'scope-empty';
  collectionScope?: NotesCollectionScope;
  hasSearch?: boolean;
  onCreateFirstNote?: () => void;
  onClearSearch?: () => void;
  onResetFilters?: () => void;
  onBackToActive?: () => void;
}

export default function NotesEmptyState({
  kind,
  collectionScope = 'active',
  hasSearch = false,
  onCreateFirstNote,
  onClearSearch,
  onResetFilters,
  onBackToActive,
}: NotesEmptyStateProps) {
  if (kind === 'no-matches') {
    return (
      <div
        role="status"
        style={{
          display: 'flex',
          flexDirection: 'column',
          alignItems: 'center',
          justifyContent: 'center',
          textAlign: 'center',
          gap: '0.7rem',
          padding: '2.5rem 1.25rem',
          borderRadius: '14px',
          background: 'var(--bg-surface)',
          border: '1px solid var(--border)',
        }}
      >
        <div
          style={{
            width: '42px',
            height: '42px',
            borderRadius: '11px',
            background: 'var(--accent-soft)',
            border: '1px solid var(--accent-border)',
            color: 'var(--accent)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
          }}
        >
          <Search size={19} aria-hidden="true" />
        </div>

        <h3 style={{ margin: 0, fontSize: '1.05rem', color: 'var(--text-primary)' }}>
          No notes found for your search.
        </h3>
        <p style={{ margin: 0, fontSize: '0.875rem', color: 'var(--text-secondary)', maxWidth: '360px' }}>
          Try a different keyword or reset your active filters to see your notes again.
        </p>

        <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', flexWrap: 'wrap', justifyContent: 'center', marginTop: '0.25rem' }}>
          {hasSearch && onClearSearch && (
            <button type="button" className="btn btn-secondary btn-sm" onClick={onClearSearch}>
              Clear search
            </button>
          )}
          {onResetFilters && (
            <button type="button" className="btn btn-primary btn-sm" onClick={onResetFilters}>
              Reset filters
            </button>
          )}
        </div>
      </div>
    );
  }

  if (kind === 'scope-empty') {
    const isBin = collectionScope === 'bin';
    return (
      <div
        role="status"
        style={{
          display: 'flex',
          flexDirection: 'column',
          alignItems: 'center',
          justifyContent: 'center',
          textAlign: 'center',
          gap: '0.7rem',
          padding: '2.5rem 1.25rem',
          borderRadius: '14px',
          background: 'var(--bg-surface)',
          border: '1px solid var(--border)',
        }}
      >
        <div
          style={{
            width: '42px',
            height: '42px',
            borderRadius: '11px',
            background: 'var(--bg-surface-2)',
            border: '1px solid var(--border)',
            color: 'var(--text-muted)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
          }}
        >
          {isBin ? <Trash2 size={19} aria-hidden="true" /> : <Archive size={19} aria-hidden="true" />}
        </div>

        <h3 style={{ margin: 0, fontSize: '1.05rem', color: 'var(--text-primary)' }}>
          {isBin ? 'Recycle bin is empty.' : 'No archived notes yet.'}
        </h3>
        <p style={{ margin: 0, fontSize: '0.875rem', color: 'var(--text-secondary)', maxWidth: '360px' }}>
          {isBin
            ? 'Notes you move to the recycle bin appear here so you can restore them anytime.'
            : 'Archived notes stay out of your main view while remaining easy to restore.'}
        </p>

        {onBackToActive && (
          <button type="button" className="btn btn-secondary btn-sm" onClick={onBackToActive}>
            Back to active notes
          </button>
        )}
      </div>
    );
  }

  return (
    <div
      style={{
        display: 'flex',
        flexDirection: 'column',
        alignItems: 'center',
        justifyContent: 'center',
        textAlign: 'center',
        gap: '0.75rem',
        padding: '3rem 1.5rem',
        borderRadius: '16px',
        background: 'var(--bg-surface)',
        border: '1px solid var(--border)',
      }}
    >
      <div
        style={{
          width: '46px',
          height: '46px',
          borderRadius: '12px',
          background: 'var(--accent-soft)',
          border: '1px solid var(--accent-border)',
          color: 'var(--accent)',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
        }}
      >
        <FileText size={22} aria-hidden="true" />
      </div>

      <h3 style={{ margin: 0, fontSize: '1.125rem', color: 'var(--text-primary)' }}>
        Your notes start here.
      </h3>
      <p style={{ margin: 0, fontSize: '0.9rem', color: 'var(--text-secondary)', maxWidth: '380px', lineHeight: 1.5 }}>
        Save a thought, a list or anything you want to remember.
      </p>

      {onCreateFirstNote && (
        <button
          type="button"
          className="btn btn-primary"
          onClick={onCreateFirstNote}
          style={{ marginTop: '0.35rem' }}
        >
          <Plus size={15} aria-hidden="true" />
          <span>Create your first note</span>
        </button>
      )}
    </div>
  );
}
