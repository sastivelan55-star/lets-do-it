import React from 'react';
import {
  LayoutDashboard,
  ListTree,
  Timer,
  FileText,
  FolderKanban,
  Rocket,
  Settings,
  ChevronLeft,
  ChevronRight,
  LogOut,
  Sun,
  Moon,
  CloudOff,
  RefreshCw,
  AlertCircle,
  Globe,
  FileBox,
  ShoppingCart,
} from 'lucide-react';
import type { NavSection } from '../../App';
import { useAuth } from '../../context/AuthContext';
import { useApp } from '../../context/AppContext';

interface SidebarProps {
  active: NavSection;
  onNavigate: (section: NavSection) => void;
  collapsed: boolean;
  onToggle: () => void;
}

const NAV_ITEMS: { id: NavSection; label: string; icon: React.ReactNode }[] = [
  { id: 'home',       label: 'Home',         icon: <LayoutDashboard size={17} /> },
  { id: 'tasks',      label: 'Tasks',        icon: <ListTree size={17} /> },
  { id: 'focus',      label: 'Focus',        icon: <Timer size={17} /> },
  { id: 'pulse',      label: 'News',         icon: <Globe size={17} /> },
  { id: 'notes',      label: 'Notes',        icon: <FileText size={17} /> },
  { id: 'vault',      label: 'Vault',        icon: <FileBox size={17} /> },
  { id: 'groceries',  label: 'Grocery List', icon: <ShoppingCart size={17} /> },
  { id: 'projects',   label: 'Projects',     icon: <FolderKanban size={17} /> },
  { id: 'roadmap',    label: 'Roadmap',      icon: <Rocket size={17} /> },
  { id: 'settings',   label: 'Settings',     icon: <Settings size={17} /> },
];

export default function Sidebar({ active, onNavigate, collapsed, onToggle }: SidebarProps) {
  const { user, signOut, isGuest } = useAuth();
  const { syncStatus, tasks, settings, updateSettings } = useApp();

  // Map legacy routes to current items
  const isItemActive = (id: NavSection): boolean => {
    if (active === id) return true;
    if (id === 'pulse' && active === 'explore') return true;
    if (id === 'projects' && active === 'journey') return true;
    if (id === 'notes' && active === 'knowledge') return true;
    if (id === 'vault' && active === 'uploads') return true;
    return false;
  };

  const pendingTasksCount = tasks.filter((t) => !t.isDeleted && t.status !== 'completed').length;
  const showSidebarDeco = settings.personalization?.sidebarDecorationEnabled !== false;
  const displayName = settings.displayName || (user?.email ? user.email.split('@')[0] : 'Workspace');
  const isLight = settings.theme === 'light' || settings.appearance?.theme === 'light';
  const accountSubtitle = user ? 'Cloud Active' : 'Offline Mode';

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

  return (
    <aside
      className={`sidebar flex flex-col${collapsed ? ' is-collapsed' : ''}${isLight ? ' is-light' : ''}`}
      style={{
        width: collapsed ? 'var(--sidebar-collapsed)' : 'var(--sidebar-width)',
        minWidth: collapsed ? 'var(--sidebar-collapsed)' : 'var(--sidebar-width)',
      }}
    >
      {/* Brand Header */}
      <div className={`sidebar-brand-header${collapsed ? ' is-collapsed' : ''}`}>
        <div className="sidebar-brand" aria-hidden="true">
          <svg width="20" height="20" viewBox="0 0 24 24" fill="none">
            <ellipse
              cx="12"
              cy="12"
              rx="9.5"
              ry="4.2"
              transform="rotate(-28 12 12)"
              stroke="#ffffff"
              strokeWidth="1.8"
              strokeOpacity="0.92"
            />
            <circle cx="12" cy="12" r="3.4" fill="#ffffff" />
            <circle cx="18.6" cy="7.4" r="1.7" fill="rgba(255,255,255,0.8)" />
          </svg>
        </div>
        {!collapsed && (
          <div className="sidebar-brand-copy">
            <div className="sidebar-brand-name">Orbit</div>
            <div className="sidebar-brand-sub">Focus · Execute · Grow</div>
          </div>
        )}
      </div>

      {/* Sync Status Strip */}
      {!collapsed && syncStatus !== 'synced' && (
        <div
          className="sidebar-sync-strip"
          style={{
            background: syncStatus === 'error' ? 'var(--danger-soft)' : undefined,
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
            {syncStatus === 'syncing' && <RefreshCw size={13} color="var(--accent)" className="animate-spin" />}
            {syncStatus === 'offline' && <CloudOff size={13} color="var(--warning)" />}
            {syncStatus === 'error' && <AlertCircle size={13} color="var(--danger)" />}
            <span
              style={{
                color:
                  syncStatus === 'syncing'
                    ? 'var(--accent)'
                    : syncStatus === 'error'
                      ? 'var(--danger)'
                      : 'var(--warning)',
              }}
            >
              {syncStatus === 'syncing'
                ? 'Syncing changes…'
                : syncStatus === 'error'
                  ? 'Sync error — offline mode'
                  : 'Offline mode'}
            </span>
          </div>
          {isGuest && (
            <span style={{ color: 'var(--warning)', fontSize: 'var(--text-2xs)', fontWeight: 600 }}>Demo</span>
          )}
        </div>
      )}

      {/* Primary navigation */}
      <nav className={`sidebar-nav${collapsed ? ' is-collapsed' : ''}`} aria-label="Primary navigation">
        {NAV_ITEMS.map((item) => {
          const activeItem = isItemActive(item.id);
          return (
            <button
              key={item.id}
              type="button"
              className={`sidebar-nav-item${activeItem ? ' is-active' : ''}${collapsed ? ' is-collapsed' : ''}`}
              onClick={() => onNavigate(item.id)}
              data-tooltip={
                collapsed
                  ? item.id === 'tasks' && pendingTasksCount > 0
                    ? `${item.label} (${pendingTasksCount})`
                    : item.label
                  : undefined
              }
              aria-label={
                item.id === 'tasks' && pendingTasksCount > 0
                  ? `${item.label} (${pendingTasksCount} pending)`
                  : item.label
              }
              aria-current={activeItem ? 'page' : undefined}
            >
              <span className="sidebar-nav-icon">{item.icon}</span>

              {!collapsed && (
                <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', flex: 1, textAlign: 'left' }}>
                  {item.label}
                </span>
              )}

              {!collapsed && item.id === 'tasks' && pendingTasksCount > 0 && (
                <span className="sidebar-count-badge">{pendingTasksCount}</span>
              )}

              {collapsed && item.id === 'tasks' && pendingTasksCount > 0 && (
                <span className="sidebar-count-mini" aria-hidden="true">
                  {pendingTasksCount > 99 ? '99+' : pendingTasksCount}
                </span>
              )}
            </button>
          );
        })}
      </nav>

      {/* Optional workspace note */}
      {!collapsed && showSidebarDeco && (
        <div className="sidebar-encouragement">
          <div className="sidebar-brand-mark">Stay focused · Make progress</div>
        </div>
      )}

      {/* User profile, Theme Toggle & Sign Out */}
      <div className={`sidebar-account${collapsed ? ' is-collapsed' : ''}`}>
        {!collapsed ? (
          <>
            <button
              type="button"
              onClick={() => onNavigate('settings')}
              title={`${displayName} · Account & Settings`}
              aria-label={`${displayName} (${accountSubtitle})`}
              className="sidebar-profile-trigger"
            >
              <div className="sidebar-avatar">
                {settings.avatarUrl || settings.profileAvatar ? (
                  <img
                    src={settings.avatarUrl || settings.profileAvatar}
                    alt={displayName}
                    style={{ width: '100%', height: '100%', objectFit: 'cover' }}
                  />
                ) : (
                  displayName[0].toUpperCase()
                )}
              </div>
              <div className="sidebar-brand-copy">
                <p
                  style={{
                    margin: 0,
                    fontSize: 'var(--text-xs)',
                    fontWeight: 600,
                    color: 'var(--text-primary)',
                    whiteSpace: 'nowrap',
                    overflow: 'hidden',
                    textOverflow: 'ellipsis',
                  }}
                >
                  {displayName}
                </p>
                <p style={{ margin: 0, fontSize: 'var(--text-2xs)', color: 'var(--text-secondary)' }}>
                  {accountSubtitle}
                </p>
              </div>
            </button>
            <div className="sidebar-footer-actions">
              <button
                type="button"
                onClick={() => void handleToggleTheme()}
                title={isLight ? 'Switch to Dark Mode' : 'Switch to Light Mode'}
                aria-label={isLight ? 'Switch to Dark Mode' : 'Switch to Light Mode'}
                className="sidebar-icon-btn"
              >
                {isLight ? <Moon size={15} /> : <Sun size={15} />}
              </button>
              <button
                type="button"
                onClick={() => signOut()}
                title="Sign Out"
                aria-label="Sign Out"
                className="sidebar-icon-btn"
              >
                <LogOut size={15} />
              </button>
            </div>
          </>
        ) : (
          <>
            <button
              type="button"
              onClick={() => onNavigate('settings')}
              data-tooltip={`${displayName} (${accountSubtitle})`}
              aria-label={`User profile: ${displayName} (${accountSubtitle})`}
              className="sidebar-avatar-btn"
            >
              <span className="sidebar-avatar">
                {settings.avatarUrl || settings.profileAvatar ? (
                  <img
                    src={settings.avatarUrl || settings.profileAvatar}
                    alt={displayName}
                    style={{ width: '100%', height: '100%', objectFit: 'cover' }}
                  />
                ) : (
                  displayName[0].toUpperCase()
                )}
              </span>
            </button>
            <button
              type="button"
              onClick={() => void handleToggleTheme()}
              data-tooltip={isLight ? 'Switch to Dark Mode' : 'Switch to Light Mode'}
              aria-label={isLight ? 'Switch to Dark Mode' : 'Switch to Light Mode'}
              className="sidebar-icon-btn"
            >
              {isLight ? <Moon size={15} /> : <Sun size={15} />}
            </button>
            <button
              type="button"
              onClick={() => signOut()}
              data-tooltip="Sign Out"
              aria-label="Sign Out"
              className="sidebar-icon-btn"
            >
              <LogOut size={15} />
            </button>
          </>
        )}
      </div>

      {/* Collapse toggle */}
      <button
        type="button"
        className="sidebar-collapse"
        onClick={onToggle}
        data-tooltip={collapsed ? 'Expand sidebar (Ctrl+B)' : undefined}
        title={!collapsed ? 'Collapse sidebar (Ctrl+B)' : undefined}
        aria-label={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
        aria-expanded={!collapsed}
      >
        {collapsed ? <ChevronRight size={15} /> : <ChevronLeft size={15} />}
      </button>
    </aside>
  );
}
