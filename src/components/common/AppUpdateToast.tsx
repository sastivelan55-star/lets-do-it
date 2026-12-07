import { useEffect, useState } from 'react';
import { RefreshCw, Sparkles, X } from 'lucide-react';
import {
  subscribeSwUpdate,
  getSwUpdateState,
  applyServiceWorkerUpdate,
  dismissSwUpdate,
} from '../../utils/swUpdate';

interface AppUpdateToastProps {
  isMobile?: boolean;
}

export default function AppUpdateToast({ isMobile = false }: AppUpdateToastProps) {
  const [updateAvailable, setUpdateAvailable] = useState(() => getSwUpdateState().available);

  useEffect(() => {
    return subscribeSwUpdate((state) => {
      setUpdateAvailable(state.available);
    });
  }, []);

  if (!updateAvailable) return null;

  return (
    <div
      role="status"
      aria-live="polite"
      data-testid="app-update-toast"
      className="toast-enter"
      style={{
        position: 'fixed',
        bottom: isMobile ? '130px' : '78px',
        right: isMobile ? '12px' : '20px',
        zIndex: 'var(--z-toast)',
        maxWidth: 'calc(100vw - 24px)',
        display: 'flex',
        alignItems: 'center',
        gap: 'var(--space-2_5)',
        padding: 'var(--space-2) var(--space-2_5) var(--space-2) var(--space-3)',
        borderRadius: 'var(--radius-card)',
        background: 'var(--bg-elevated)',
        color: 'var(--text-primary)',
        border: '1px solid var(--border-strong)',
        boxShadow: 'var(--shadow-md)',
      }}
    >
      <span
        style={{
          width: '26px',
          height: '26px',
          borderRadius: 'var(--radius-md)',
          background: 'var(--accent-soft)',
          color: 'var(--accent)',
          display: 'inline-flex',
          alignItems: 'center',
          justifyContent: 'center',
          flexShrink: 0,
        }}
      >
        <Sparkles size={14} />
      </span>

      <span
        style={{
          fontSize: 'var(--text-sm)',
          fontWeight: 600,
          whiteSpace: 'nowrap',
          minWidth: 0,
          overflow: 'hidden',
          textOverflow: 'ellipsis',
        }}
      >
        New version available
      </span>

      <button
        type="button"
        onClick={() => applyServiceWorkerUpdate()}
        className="btn btn-primary btn-sm"
      >
        <RefreshCw size={12} />
        <span>Refresh</span>
      </button>

      <button
        type="button"
        onClick={dismissSwUpdate}
        aria-label="Dismiss update notification"
        className="btn btn-ghost btn-icon"
        style={{ width: '28px', height: '28px', minHeight: '28px' }}
      >
        <X size={14} />
      </button>
    </div>
  );
}
