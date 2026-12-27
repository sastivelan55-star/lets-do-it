import {
  Menu,
  Search,
  Zap,
  WifiOff,
  RefreshCw,
} from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { useApp } from '../../context/AppContext';
import CelestialThemeSwitch from '../ui/CelestialThemeSwitch';
import NotificationCenterBell from '../notifications/NotificationCenterBell';
import type { NavSection } from '../../App';

interface TopBarProps {
  onOpenSearch: () => void;
  onOpenQuickCapture: () => void;
  onNavigate: (section: NavSection) => void;
  activeSection: NavSection;
  onOpenMobileMenu?: () => void;
  mobileMenuOpen?: boolean;
}

const SECTION_LABELS: Partial<Record<NavSection, string>> = {
  tasks: 'Tasks',
  pulse: 'News',
  notes: 'Notes',
  projects: 'Projects',
  events: 'Events',
  roadmap: 'Roadmap',
  settings: 'Settings',
  journey: 'My Journey',
  personal: 'Personal Life',
  knowledge: 'Knowledge',
  explore: 'News',
  vault: 'Digital Vault',
  uploads: 'Media Vault',
  groceries: 'Grocery List',
};

export default function TopBar({
  onOpenSearch,
  onOpenQuickCapture,
  onNavigate,
  activeSection,
  onOpenMobileMenu,
  mobileMenuOpen = false,
}: TopBarProps) {
  const { user } = useAuth();
  const { settings, updateSettings, isOnline, syncStatus } = useApp();

  const isLight = settings.theme === 'light' || settings.appearance?.theme === 'light';

  const handleToggleTheme = async () => {
    const nextTheme = isLight ? 'dark' : 'light';
    const currentPreset = settings.appearance?.themePreset;
    const nextDarkPreset = currentPreset && currentPreset !== 'clean-light' ? currentPreset : 'purple-fantasy';
    await updateSettings({
      theme: nextTheme,
      appearance: {
        ...settings.appearance,
        theme: nextTheme,
        themePreset: nextTheme === 'light' ? 'clean-light' : nextDarkPreset,
      },
    });
  };

  const displayName =
    settings.displayName && settings.displayName.trim().length > 0
      ? settings.displayName.trim()
      : user?.email
        ? user.email.split('@')[0]
        : 'Account';

  const userInitial = displayName[0].toUpperCase();

  return (
    <header className="top-bar app-topbar">
      {/* Left: Mobile Drawer Trigger, Active Section Indicator & Global Search Trigger */}
      <div style={{ display: 'flex', alignItems: 'center', gap: 'var(--space-2)', flex: 1, maxWidth: '520px', minWidth: 0 }}>
        {onOpenMobileMenu && (
          <button
            type="button"
            onClick={onOpenMobileMenu}
            className="topbar-ctrl-btn topbar-hamburger-btn"
            aria-label="Open navigation menu"
            aria-expanded={mobileMenuOpen}
            aria-controls="mobile-sidebar-drawer"
            title="Open navigation menu"
          >
            <Menu size={17} />
          </button>
        )}

        {activeSection !== 'home' && SECTION_LABELS[activeSection] ? (
          <div className="topbar-section-label hidden sm:inline-flex">
            {SECTION_LABELS[activeSection]}
          </div>
        ) : null}

        <button
          type="button"
          onClick={onOpenSearch}
          aria-label="Search anything across Orbit (Ctrl + K)"
          className="topbar-search-btn topbar-search"
        >
          <Search size={14} style={{ flexShrink: 0, color: 'var(--text-muted)' }} />
          <span
            className="hidden md:inline"
            style={{ flex: 1, textAlign: 'left', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}
          >
            Search workspace…
          </span>
          <span
            className="md:hidden"
            style={{ flex: 1, textAlign: 'left', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}
          >
            Search…
          </span>
          <span className="topbar-kbd hidden md:inline-flex">Ctrl+K</span>
        </button>
      </div>

      {/* Right Controls */}
      <div className="topbar-actions">
        {/* Offline / Syncing Status Pill */}
        {!isOnline ? (
          <div
            role="status"
            aria-live="polite"
            data-testid="offline-status-pill"
            title="You are offline. Changes are saved locally and will automatically resync when connection returns."
            className="badge badge-warning"
            style={{ whiteSpace: 'nowrap' }}
          >
            <WifiOff size={12} />
            <span>Offline</span>
            <span className="hidden sm:inline">— saved locally</span>
          </div>
        ) : syncStatus === 'syncing' ? (
          <div
            role="status"
            aria-live="polite"
            data-testid="syncing-status-pill"
            className="badge badge-info"
            style={{ whiteSpace: 'nowrap' }}
          >
            <RefreshCw size={12} className="animate-spin" />
            <span className="hidden sm:inline">Syncing…</span>
          </div>
        ) : null}

        {/* Quick Capture Button */}
        <button
          type="button"
          onClick={onOpenQuickCapture}
          className="btn btn-primary btn-sm topbar-capture-btn"
          aria-label="Quick Capture"
          title="Universal Quick Capture (Task, Note, Project, Idea)"
        >
          <Zap size={13} />
          <span className="hidden sm:inline">Quick Capture</span>
        </button>

        {/* Animated Celestial Light / Dark Mode Switch */}
        <CelestialThemeSwitch
          variant={settings.appearance?.themeSwitchStyle || 'earth'}
          isLight={isLight}
          onToggle={handleToggleTheme}
          size="sm"
        />

        {/* In-App Notification Center Bell */}
        <NotificationCenterBell
          onOpenTask={() => onNavigate('tasks')}
          onRescheduleTask={(taskId) =>
            window.dispatchEvent(new CustomEvent('lifeos:reschedule-task', { detail: { taskId } }))
          }
        />

        {/* User Account Pill */}
        <button
          type="button"
          onClick={() => onNavigate('settings')}
          className="topbar-user-btn"
          title={`Signed in as ${displayName}. Click to open Settings.`}
          aria-label="User Account"
        >
          <div className="topbar-avatar">
            {settings.avatarUrl || settings.profileAvatar ? (
              <img
                src={settings.avatarUrl || settings.profileAvatar}
                alt={displayName}
                style={{ width: '100%', height: '100%', objectFit: 'cover' }}
              />
            ) : (
              userInitial
            )}
          </div>
          <span className="topbar-user-name hidden md:inline">{displayName}</span>
        </button>
      </div>
    </header>
  );
}
