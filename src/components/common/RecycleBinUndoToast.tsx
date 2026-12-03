import { RotateCcw, Trash2, X } from 'lucide-react';
import { useApp } from '../../context/AppContext';

interface RecycleBinUndoToastProps {
  isMobile?: boolean;
}

export default function RecycleBinUndoToast({ isMobile = false }: RecycleBinUndoToastProps) {
  const { recycleUndoToast, undoRecycleUndoToast, dismissRecycleUndoToast, settings } = useApp();

  if (!recycleUndoToast) return null;

  const isLight =
    settings.theme === 'light' ||
    settings.appearance?.theme === 'light' ||
    settings.appearance?.themePreset === 'clean-light';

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
        zIndex: 999999,
        maxWidth: 'calc(100vw - 24px)',
        width: 'max-content',
        minWidth: isMobile ? '280px' : '320px',
        background: isLight ? 'rgba(255, 255, 255, 0.98)' : 'rgba(18, 13, 36, 0.96)',
        color: isLight ? '#0f172a' : '#f8fafc',
        border: isLight ? '1px solid rgba(148, 163, 184, 0.42)' : '1px solid rgba(168, 85, 247, 0.45)',
        borderRadius: '14px',
        boxShadow: isLight
          ? '0 14px 36px rgba(15, 23, 42, 0.16)'
          : '0 16px 42px rgba(0, 0, 0, 0.6), 0 0 24px rgba(139, 92, 246, 0.22)',
        backdropFilter: 'blur(18px)',
        WebkitBackdropFilter: 'blur(18px)',
        overflow: 'hidden',
        animation: 'undoToastSlideUp 0.22s cubic-bezier(0.16, 1, 0.3, 1)',
      }}
    >
      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: '12px',
          padding: '10px 12px 10px 14px',
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: '9px', minWidth: 0 }}>
          <span
            style={{
              width: '28px',
              height: '28px',
              borderRadius: '8px',
              background: isLight ? 'rgba(244, 63, 94, 0.1)' : 'rgba(244, 63, 94, 0.16)',
              color: '#f43f5e',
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
                fontSize: '0.84rem',
                fontWeight: 700,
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
                  fontSize: '0.73rem',
                  color: isLight ? '#64748b' : '#94a3b8',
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

        <div style={{ display: 'flex', alignItems: 'center', gap: '6px', flexShrink: 0 }}>
          <button
            type="button"
            onClick={() => {
              void undoRecycleUndoToast();
            }}
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: '5px',
              padding: '6px 12px',
              minHeight: '32px',
              borderRadius: '9px',
              border: 'none',
              background: 'linear-gradient(135deg, #6366f1, #8b5cf6)',
              color: '#ffffff',
              fontSize: '0.8rem',
              fontWeight: 800,
              cursor: 'pointer',
              boxShadow: '0 4px 14px rgba(99, 102, 241, 0.35)',
              letterSpacing: '0.01em',
            }}
          >
            <RotateCcw size={13} />
            <span>Undo</span>
          </button>

          <button
            type="button"
            onClick={dismissRecycleUndoToast}
            aria-label="Dismiss undo notification"
            style={{
              background: 'transparent',
              border: 'none',
              color: isLight ? '#64748b' : '#94a3b8',
              cursor: 'pointer',
              padding: '4px',
              display: 'inline-flex',
              alignItems: 'center',
              justifyContent: 'center',
              borderRadius: '6px',
            }}
          >
            <X size={14} />
          </button>
        </div>
      </div>

      {/* 4-second countdown indicator bar */}
      <div
        key={recycleUndoToast.key}
        style={{
          height: '3px',
          width: '100%',
          background: 'linear-gradient(90deg, #6366f1, #38bdf8)',
          transformOrigin: 'left center',
          animation: 'undoToastProgress 4s linear forwards',
        }}
      />
    </div>
  );
}
