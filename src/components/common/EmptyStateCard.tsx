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
  accentColor = '#818cf8',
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
        gap: compact ? '0.65rem' : '0.85rem',
        padding: compact ? '1.5rem 1rem' : '2.5rem 1.25rem',
        borderRadius: '16px',
        background: 'var(--bg-surface-2, rgba(255, 255, 255, 0.03))',
        border: '1px dashed var(--border, rgba(148, 163, 184, 0.25))',
      }}
    >
      <div
        style={{
          width: compact ? '40px' : '46px',
          height: compact ? '40px' : '46px',
          borderRadius: '14px',
          background: `${accentColor}1a`,
          border: `1px solid ${accentColor}33`,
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
          fontSize: compact ? '0.84rem' : '0.92rem',
          fontWeight: 600,
          color: 'var(--text-secondary, #94a3b8)',
        }}
      >
        {message}
      </p>

      {(actionLabel || secondaryAction) && (
        <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', flexWrap: 'wrap', justifyContent: 'center' }}>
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
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: '5px',
              }}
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
