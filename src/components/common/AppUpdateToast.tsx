import { useEffect, useState } from 'react';
import { RefreshCw, Sparkles, X } from 'lucide-react';
import { useApp } from '../../context/AppContext';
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
  const { settings } = useApp();
  const [updateAvailable, setUpdateAvailable] = useState(() => getSwUpdateState().available);

  useEffect(() => {
    return subscribeSwUpdate((state) => {
      setUpdateAvailable(state.available);
    });
  }, []);

  if (!updateAvailable) return null;

  const isLight =
    settings.theme === 'light' ||
    settings.appearance?.theme === 'light' ||
    settings.appearance?.themePreset === 'clean-light';

  return (
    <div
      role="status"
      aria-live="polite"
      data-testid="app-update-toast"
      style={{
        position: 'fixed',
        bottom: isMobile ? '130px' : '78px',
        right: isMobile ? '12px' : '20px',
        zIndex: 99980,
        maxWidth: 'calc(100vw - 24px)',
        display: 'flex',
        alignItems: 'center',
        gap: '10px',
        padding: '9px 10px 9px 12px',
        borderRadius: '12px',
        background: isLight ? 'rgba(255, 255, 255, 0.96)' : 'rgba(18, 13, 36, 0.95)',
        color: isLight ? '#0f172a' : '#f8fafc',
        border: isLight
          ? '1px solid rgba(99, 102, 241, 0.35)'
          : '1px solid rgba(129, 140, 248, 0.45)',
        boxShadow: isLight
          ? '0 10px 28px rgba(15, 23, 42, 0.14)'
          : '0 12px 32px rgba(0, 0, 0, 0.5), 0 0 18px rgba(99, 102, 241, 0.2)',
        backdropFilter: 'blur(14px)',
        WebkitBackdropFilter: 'blur(14px)',
      }}
    >
      <span
        style={{
          width: '26px',
          height: '26px',
          borderRadius: '8px',
          background: isLight ? 'rgba(99, 102, 241, 0.12)' : 'rgba(99, 102, 241, 0.2)',
          color: '#818cf8',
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
          fontSize: '0.82rem',
          fontWeight: 600,
          whiteSpace: 'nowrap',
        }}
      >
        New version available
      </span>

      <button
        type="button"
        onClick={() => applyServiceWorkerUpdate()}
        style={{
          display: 'inline-flex',
          alignItems: 'center',
          gap: '5px',
          padding: '5px 10px',
          borderRadius: '8px',
          border: 'none',
          background: 'linear-gradient(135deg, #6366f1, #8b5cf6)',
          color: '#ffffff',
          fontSize: '0.78rem',
          fontWeight: 700,
          cursor: 'pointer',
          whiteSpace: 'nowrap',
        }}
      >
        <RefreshCw size={12} />
        Refresh
      </button>

      <button
        type="button"
        onClick={dismissSwUpdate}
        aria-label="Dismiss update notification"
        style={{
          display: 'inline-flex',
          alignItems: 'center',
          justifyContent: 'center',
          padding: '4px',
          borderRadius: '6px',
          border: 'none',
          background: 'transparent',
          color: isLight ? '#64748b' : '#94a3b8',
          cursor: 'pointer',
        }}
      >
        <X size={14} />
      </button>
    </div>
  );
}
