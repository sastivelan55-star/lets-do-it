import { RotateCcw, Trash2, X } from 'lucide-react';
import { useApp } from '../../context/AppContext';

interface RecycleBinUndoToastProps {
  isMobile?: boolean;
}

export default function RecycleBinUndoToast({ isMobile = false }: RecycleBinUndoToastProps) {
  const { recycleUndoToast, undoRecycleUndoToast, dismissRecycleUndoToast } = useApp();

  if (!recycleUndoToast) return null;

  return (
    <div
      role="status"
      aria-live="polite"
      data-testid="recycle-bin-undo-toast"
      style={{
        position: 'fixed',
        bottom: isMobile ? '84px' : '24px',
        left: '50%',
        transform: 'translateX(-50%)',
        zIndex: 'var(--z-toast)',
        maxWidth: 'calc(100vw - 24px)',
        width: 'max-content',
        minWidth: isMobile ? '280px' : '320px',
        background: 'var(--bg-elevated)',
        color: 'var(--text-primary)',
        border: '1px solid var(--border-strong)',
        borderRadius: 'var(--radius-card)',
        boxShadow: 'var(--shadow-lg)',
        overflow: 'hidden',
        animation: 'undoToastSlideUp var(--duration-base) var(--ease-standard)',
      }}
    >
      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: 'var(--space-3)',
          padding: 'var(--space-2_5) var(--space-3)',
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: 'var(--space-2)', minWidth: 0 }}>
          <span
            style={{
              width: '28px',
              height: '28px',
              borderRadius: 'var(--radius-md)',
              background: 'var(--danger-soft)',
              color: 'var(--danger)',
              display: 'inline-flex',
              alignItems: 'center',
              justifyContent: 'center',
              flexShrink: 0,
            }}
          >
            <Trash2 size={14} />
          </span>

          <div style={{ display: 'flex', flexDirection: 'column', minWidth: 0 }}>
            <span
              style={{
                fontSize: 'var(--text-sm)',
                fontWeight: 600,
                lineHeight: 1.25,
                whiteSpace: 'nowrap',
              }}
            >
              Task moved to Recycle Bin —
            </span>
            {recycleUndoToast.title && (
              <span
                title={recycleUndoToast.title}
                style={{
                  fontSize: 'var(--text-xs)',
                  color: 'var(--text-secondary)',
                  overflow: 'hidden',
                  textOverflow: 'ellipsis',
                  whiteSpace: 'nowrap',
                  maxWidth: isMobile ? '150px' : '240px',
                }}
              >
                {recycleUndoToast.title}
              </span>
            )}
          </div>
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: 'var(--space-1_5)', flexShrink: 0 }}>
          <button
            type="button"
            onClick={() => {
              void undoRecycleUndoToast();
            }}
            className="btn btn-primary btn-sm"
          >
            <RotateCcw size={13} />
            <span>Undo</span>
          </button>

          <button
            type="button"
            onClick={dismissRecycleUndoToast}
            aria-label="Dismiss undo notification"
            className="btn btn-ghost btn-icon"
            style={{ width: '28px', height: '28px', minHeight: '28px' }}
          >
            <X size={14} />
          </button>
        </div>
      </div>

      {/* 4-second countdown indicator bar */}
      <div
        key={recycleUndoToast.key}
        style={{
          height: '2px',
          width: '100%',
          background: 'var(--accent)',
          transformOrigin: 'left center',
          animation: 'undoToastProgress 4s linear forwards',
        }}
      />
    </div>
  );
}
