import type { ReactNode } from 'react';
import { Plus } from 'lucide-react';

interface EmptyStateCardProps {
  icon: ReactNode;
  message: string;
  actionLabel?: string;
  onAction?: () => void;
  accentColor?: string;
  compact?: boolean;
  secondaryAction?: {
    label: string;
    onClick: () => void;
  };
}

export default function EmptyStateCard({
  icon,
  message,
  actionLabel,
  onAction,
  accentColor = 'var(--accent)',
  compact = false,
  secondaryAction,
}: EmptyStateCardProps) {
  return (
    <div
      style={{
        display: 'flex',
        flexDirection: 'column',
        alignItems: 'center',
        justifyContent: 'center',
        textAlign: 'center',
        gap: compact ? 'var(--space-2_5)' : 'var(--space-3)',
        padding: compact ? 'var(--space-5) var(--space-4)' : 'var(--space-8) var(--space-5)',
        borderRadius: 'var(--radius-card)',
        background: 'var(--bg-surface)',
        border: '1px solid var(--border)',
      }}
    >
      <div
        style={{
          width: compact ? '38px' : '42px',
          height: compact ? '38px' : '42px',
          borderRadius: 'var(--radius-lg)',
          background: accentColor === 'var(--accent)' ? 'var(--accent-soft)' : `${accentColor}16`,
          border: accentColor === 'var(--accent)' ? '1px solid var(--accent-border)' : `1px solid ${accentColor}30`,
          color: accentColor,
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
        }}
      >
        {icon}
      </div>

      <p
        style={{
          margin: 0,
          fontSize: compact ? 'var(--text-sm)' : 'var(--text-base)',
          fontWeight: 500,
          color: 'var(--text-secondary)',
          maxWidth: '340px',
          lineHeight: 'var(--leading-normal)',
        }}
      >
        {message}
      </p>

      {(actionLabel || secondaryAction) && (
        <div style={{ display: 'flex', alignItems: 'center', gap: 'var(--space-2)', flexWrap: 'wrap', justifyContent: 'center', marginTop: 'var(--space-1)' }}>
          {secondaryAction && (
            <button
              type="button"
              className="btn btn-secondary btn-sm"
              onClick={secondaryAction.onClick}
            >
              {secondaryAction.label}
            </button>
          )}
          {actionLabel && onAction && (
            <button
              type="button"
              className="btn btn-primary btn-sm"
              onClick={onAction}
            >
              <Plus size={14} />
              <span>{actionLabel}</span>
            </button>
          )}
        </div>
      )}
    </div>
  );
}
