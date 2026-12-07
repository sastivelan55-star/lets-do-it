import { useState } from 'react';
import { Database, Copy, Check, ExternalLink, ShieldCheck } from 'lucide-react';

export default function SupabaseSetupNotice() {
  const [copied, setCopied] = useState<string | null>(null);

  const copyToClipboard = (text: string, id: string) => {
    navigator.clipboard.writeText(text);
    setCopied(id);
    setTimeout(() => setCopied(null), 2000);
  };

  const envSnippet = `# Add these to your .env.local file:
VITE_SUPABASE_URL=https://<your-project-ref>.supabase.co
VITE_SUPABASE_ANON_KEY=eyJhbGciOiJIUzI1NiIsIn...`;

  return (
    <div
      className="card"
      style={{
        padding: 'clamp(1rem, 3.5vw, 1.5rem)',
        width: '100%',
        maxWidth: '40rem',
        margin: '1.5rem auto',
        borderColor: 'var(--accent-border)',
      }}
    >
      <div style={{ display: 'flex', alignItems: 'center', gap: 'var(--space-3)', marginBottom: 'var(--space-4)' }}>
        <div
          style={{
            width: 40,
            height: 40,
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
          <Database size={20} />
        </div>
        <div>
          <h3 style={{ fontSize: '1.05rem', fontWeight: 700, margin: 0, color: 'var(--text-primary)' }}>
            Cloud Database Setup Required
          </h3>
          <p style={{ margin: 0, fontSize: '0.82rem', color: 'var(--text-muted)' }}>
            Life OS connects directly to your secure Supabase PostgreSQL database.
          </p>
        </div>
      </div>

      <div style={{ fontSize: '0.85rem', color: 'var(--text-secondary)', lineHeight: 1.6, marginBottom: '1.25rem' }}>
        <p style={{ margin: '0 0 0.5rem 0' }}>
          To enable <strong>real cloud sync across multiple devices</strong>:
        </p>
        <ol style={{ paddingLeft: '1.25rem', margin: 0, display: 'flex', flexDirection: 'column', gap: '0.35rem' }}>
          <li>
            Create a free database project at{' '}
            <a
              href="https://supabase.com"
              target="_blank"
              rel="noopener noreferrer"
              style={{ color: 'var(--accent)', textDecoration: 'underline', display: 'inline-flex', alignItems: 'center', gap: '2px' }}
            >
              supabase.com <ExternalLink size={12} />
            </a>
          </li>
          <li>
            Open <strong>SQL Editor</strong> in Supabase and run the migration in{' '}
            <code style={{ background: 'var(--bg-surface-2)', border: '1px solid var(--border)', padding: '2px 6px', borderRadius: 'var(--radius-sm)', fontFamily: 'var(--font-mono)', fontSize: '0.78rem' }}>
              supabase/migrations/20261011000000_create_tasks_table.sql
            </code>
          </li>
          <li>
            Copy your <strong>Project URL</strong> and <strong>anon public key</strong> into your{' '}
            <code style={{ background: 'var(--bg-surface-2)', border: '1px solid var(--border)', padding: '2px 6px', borderRadius: 'var(--radius-sm)', fontFamily: 'var(--font-mono)', fontSize: '0.78rem' }}>.env.local</code>.
          </li>
        </ol>
      </div>

      <div style={{ position: 'relative', marginBottom: '1.25rem' }}>
        <pre
          style={{
            background: 'var(--bg-surface-2)',
            padding: 'var(--space-3-5)',
            borderRadius: 'var(--radius-md)',
            fontSize: '0.78rem',
            fontFamily: 'var(--font-mono)',
            color: 'var(--text-primary)',
            overflowX: 'auto',
            border: '1px solid var(--border)',
            margin: 0,
          }}
        >
          {envSnippet}
        </pre>
        <button
          type="button"
          className="btn btn-secondary btn-xs"
          onClick={() => copyToClipboard(envSnippet, 'env')}
          style={{
            position: 'absolute',
            top: '8px',
            right: '8px',
          }}
        >
          {copied === 'env' ? <Check size={12} /> : <Copy size={12} />}
          {copied === 'env' ? 'Copied' : 'Copy'}
        </button>
      </div>

      <div className="alert alert-success" style={{ alignItems: 'center' }}>
        <ShieldCheck size={18} style={{ flexShrink: 0 }} />
        <span>
          <strong>Zero Trust Security:</strong> Every user row is protected by PostgreSQL Row-Level Security (RLS). Users can never access or modify each other's data.
        </span>
      </div>
    </div>
  );
}
