import { useState } from 'react';
import { Database, Check, Copy, ChevronDown, ChevronUp, ExternalLink, X } from 'lucide-react';
import { TASK_HIERARCHY_SETUP_SQL, copyHierarchySqlToClipboard } from '../../services/taskHierarchySetupSql';

interface MigrationGuideBannerProps {
  onDismiss?: () => void;
}

export default function MigrationGuideBanner({ onDismiss }: MigrationGuideBannerProps) {
  const [copied, setCopied] = useState(false);
  const [showSql, setShowSql] = useState(false);

  const handleCopy = async () => {
    const ok = await copyHierarchySqlToClipboard();
    if (ok) {
      setCopied(true);
      setTimeout(() => setCopied(false), 3000);
    }
  };

  return (
    <div
      className="card"
      style={{
        borderLeft: '3px solid var(--accent)',
        padding: 'var(--space-4)',
        marginBottom: 'var(--space-5)',
      }}
      role="region"
      aria-label="Supabase hierarchy migration information"
    >
      <div style={{ display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', gap: 'var(--space-3)', flexWrap: 'wrap' }}>
        <div style={{ display: 'flex', gap: 'var(--space-3)', minWidth: '240px', flex: 1 }}>
          <div
            style={{
              width: '36px',
              height: '36px',
              borderRadius: 'var(--radius-md)',
              background: 'var(--accent-soft)',
              border: '1px solid var(--accent-border)',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              color: 'var(--accent)',
              flexShrink: 0,
            }}
          >
            <Database size={18} />
          </div>
          <div>
            <h4 style={{ margin: 0, fontSize: '0.92rem', fontWeight: 700, color: 'var(--text-primary)' }}>
              Database Setup: Task Hierarchy Migration
            </h4>
            <p style={{ margin: '0.25rem 0 0', fontSize: 'var(--text-xs)', color: 'var(--text-secondary)', lineHeight: 1.45 }}>
              To persist unlimited recursive subtasks and custom sibling ordering in Supabase PostgreSQL, execute the additive migration in your Supabase SQL Editor. Local/offline demo mode works automatically.
            </p>
          </div>
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: 'var(--space-2)', flexWrap: 'wrap' }}>
          <button
            type="button"
            onClick={handleCopy}
            className="btn btn-sm btn-primary"
          >
            {copied ? <Check size={14} /> : <Copy size={14} />}
            {copied ? 'SQL Copied!' : 'Copy SQL Script'}
          </button>

          <button
            type="button"
            onClick={() => setShowSql((v) => !v)}
            className="btn btn-sm btn-secondary"
          >
            {showSql ? <ChevronUp size={14} /> : <ChevronDown size={14} />}
            {showSql ? 'Hide SQL' : 'View SQL'}
          </button>

          {onDismiss && (
            <button
              type="button"
              onClick={onDismiss}
              className="btn btn-sm btn-ghost"
              style={{ color: 'var(--text-muted)' }}
              title="Dismiss banner"
              aria-label="Dismiss migration banner"
            >
              <X size={14} />
            </button>
          )}
        </div>
      </div>

      {showSql && (
        <div style={{ marginTop: 'var(--space-3)', paddingTop: 'var(--space-3)', borderTop: '1px solid var(--border)' }}>
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '0.35rem', flexWrap: 'wrap', gap: 'var(--space-2)' }}>
            <span style={{ fontSize: '0.75rem', color: 'var(--text-muted)', fontFamily: 'var(--font-mono)' }}>
              supabase/migrations/20261023000000_add_task_hierarchy_and_order.sql
            </span>
            <a
              href="https://supabase.com/dashboard"
              target="_blank"
              rel="noopener noreferrer"
              style={{ fontSize: '0.75rem', color: 'var(--accent)', display: 'inline-flex', alignItems: 'center', gap: '3px', textDecoration: 'none' }}
            >
              Supabase Dashboard <ExternalLink size={11} />
            </a>
          </div>
          <pre
            style={{
              background: 'var(--bg-surface-2)',
              border: '1px solid var(--border)',
              padding: 'var(--space-3)',
              borderRadius: 'var(--radius-md)',
              fontSize: '0.75rem',
              color: 'var(--text-secondary)',
              overflowX: 'auto',
              maxHeight: '160px',
              margin: 0,
              fontFamily: 'var(--font-mono)',
            }}
          >
            {TASK_HIERARCHY_SETUP_SQL.trim()}
          </pre>
        </div>
      )}
    </div>
  );
}
