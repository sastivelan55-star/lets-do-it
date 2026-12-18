import { useEffect, useState } from 'react';
import { AlertCircle, CheckCircle2, Info, X } from 'lucide-react';
import {
  subscribeAppToasts,
  dismissAppToast,
  type AppToastItem,
} from '../../utils/errorToast';

interface ErrorToastProps {
  isMobile?: boolean;
}

export default function ErrorToast({ isMobile = false }: ErrorToastProps) {
  const [toasts, setToasts] = useState<ReadonlyArray<AppToastItem>>([]);

  useEffect(() => {
    return subscribeAppToasts(setToasts);
  }, []);

  if (toasts.length === 0) return null;

  return (
    <div
      aria-live="polite"
      data-testid="global-error-toast-stack"
      style={{
        position: 'fixed',
        top: isMobile ? '64px' : '70px',
        right: isMobile ? '12px' : '20px',
        zIndex: 'var(--z-toast)',
        display: 'flex',
        flexDirection: 'column',
        gap: '8px',
        maxWidth: 'min(380px, calc(100vw - 24px))',
      }}
    >
      {toasts.map((toast) => {
        const isError = toast.variant === 'error';
        const isSuccess = toast.variant === 'success';
        const borderColor = isError
          ? 'var(--danger-border)'
          : isSuccess
            ? 'var(--success-border)'
            : 'var(--border-strong)';
        const accentColor = isError
          ? 'var(--danger)'
          : isSuccess
            ? 'var(--success)'
            : 'var(--accent)';

        return (
          <div
            key={toast.id}
            role={isError ? 'alert' : 'status'}
            className="toast-enter"
            style={{
              display: 'flex',
              alignItems: 'flex-start',
              gap: 'var(--space-2_5)',
              padding: 'var(--space-2_5) var(--space-3)',
              borderRadius: 'var(--radius-card)',
              background: 'var(--bg-elevated)',
              color: 'var(--text-primary)',
              border: `1px solid ${borderColor}`,
              boxShadow: 'var(--shadow-md)',
            }}
          >
            <span style={{ color: accentColor, flexShrink: 0, marginTop: '2px', display: 'flex' }}>
              {isError ? (
                <AlertCircle size={15} />
              ) : isSuccess ? (
                <CheckCircle2 size={15} />
              ) : (
                <Info size={15} />
              )}
            </span>
            <span
              style={{
                flex: 1,
                fontSize: 'var(--text-xs)',
                fontWeight: 600,
                lineHeight: 1.45,
                wordBreak: 'break-word',
              }}
            >
              {toast.message}
            </span>
            <button
              type="button"
              aria-label="Dismiss notification"
              onClick={() => dismissAppToast(toast.id)}
              className="btn btn-ghost btn-icon"
              style={{ width: '24px', height: '24px', minHeight: '24px', flexShrink: 0 }}
            >
              <X size={13} />
            </button>
          </div>
        );
      })}
    </div>
  );
}
