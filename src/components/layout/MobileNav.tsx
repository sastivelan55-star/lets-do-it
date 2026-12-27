import React, { useState } from 'react';
import {
  LayoutDashboard,
  ListTree,
  Timer,
  FolderKanban,
  FileText,
  Trophy,
  Rocket,
  Settings,
  MoreHorizontal,
  X,
  LogOut,
  User,
  Globe,
  FileBox,
  ShoppingCart,
} from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { useApp } from '../../context/AppContext';
import { useEscapeKey } from '../../hooks/useEscapeKey';
import type { NavSection } from '../../App';

interface MobileNavProps {
  active: NavSection;
  onNavigate: (section: NavSection) => void;
}

// 4 primary tabs always shown in the mobile bottom bar alongside 'More'
const PRIMARY_NAV: { id: NavSection; label: string; icon: React.ReactNode }[] = [
  { id: 'home',     label: 'Home',     icon: <LayoutDashboard size={20} /> },
  { id: 'tasks',    label: 'Tasks',    icon: <ListTree size={20} /> },
  { id: 'pulse',    label: 'News',     icon: <Globe size={20} /> },
  { id: 'projects', label: 'Projects', icon: <FolderKanban size={20} /> },
];

// Sections accessible from the "More" drawer
const MORE_NAV: { id: NavSection; label: string; icon: React.ReactNode }[] = [
  { id: 'focus',     label: 'Focus Timer',     icon: <Timer size={19} /> },
  { id: 'notes',     label: 'Notes',           icon: <FileText size={19} /> },
  { id: 'vault',     label: 'Digital Vault',   icon: <FileBox size={19} /> },
  { id: 'groceries', label: 'Grocery List',    icon: <ShoppingCart size={19} /> },
  { id: 'events', label: 'Events', icon: <Trophy size={19} /> },
  { id: 'roadmap',   label: 'Roadmap & Goals', icon: <Rocket size={19} /> },
  { id: 'settings',  label: 'Settings',        icon: <Settings size={19} /> },
];

const MORE_SECTION_IDS: NavSection[] = [
  'focus',
  'notes',
  'vault',
  'groceries',
  'uploads',
  'events',
  'roadmap',
  'settings',
  'knowledge',
  'explore',
  'journey',
  'personal',
];

export default function MobileNav({ active, onNavigate }: MobileNavProps) {
  const [drawerOpen, setDrawerOpen] = useState(false);
  const { user, isGuest, signOut } = useAuth();
  const { settings } = useApp();
  const isLight = settings.theme === 'light' || settings.appearance?.theme === 'light';
  const moreIsActive = MORE_SECTION_IDS.includes(active);

  useEscapeKey(drawerOpen, () => setDrawerOpen(false));

  const handleNavigate = (id: NavSection) => {
    onNavigate(id);
    setDrawerOpen(false);
  };

  return (
    <>
      {/* Bottom Navigation Bar */}
      <nav
        className={`mobile-nav${isLight ? ' is-light' : ''}`}
        aria-label="Mobile navigation"
      >
        {PRIMARY_NAV.map((item) => {
          const isActive = active === item.id;
          return (
            <button
              key={item.id}
              type="button"
              className={`mobile-nav-btn${isActive ? ' active' : ''}`}
              onClick={() => handleNavigate(item.id)}
              aria-label={item.label}
              aria-current={isActive ? 'page' : undefined}
            >
              <span className="mobile-nav-indicator" />
              {item.icon}
              <span>{item.label}</span>
            </button>
          );
        })}

        {/* More button */}
        <button
          type="button"
          className={`mobile-nav-btn${moreIsActive || drawerOpen ? ' active' : ''}`}
          onClick={() => setDrawerOpen((v) => !v)}
          aria-label="More destinations"
          aria-expanded={drawerOpen}
          aria-haspopup="dialog"
        >
          <span className="mobile-nav-indicator" />
          {drawerOpen ? <X size={20} /> : <MoreHorizontal size={20} />}
          <span>More</span>
        </button>
      </nav>

      {/* Drawer for remaining destinations */}
      {drawerOpen && (
        <>
          <div
            className="mobile-drawer-backdrop"
            onClick={() => setDrawerOpen(false)}
            aria-hidden="true"
          />
          <div className="mobile-drawer" role="dialog" aria-modal="true" aria-label="More navigation">
            <p
              style={{
                fontSize: 'var(--text-2xs)',
                color: 'var(--text-secondary)',
                fontWeight: 600,
                textTransform: 'uppercase',
                letterSpacing: 'var(--tracking-caps)',
                marginBottom: 'var(--space-3)',
                textAlign: 'center',
              }}
            >
              Workspace & Account
            </p>
            <div className="mobile-drawer-grid">
              {MORE_NAV.map((item) => {
                const isActive = active === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    className={`mobile-drawer-item${isActive ? ' active' : ''}`}
                    onClick={() => handleNavigate(item.id)}
                    aria-label={item.label}
                    aria-current={isActive ? 'page' : undefined}
                  >
                    <span style={{ color: isActive ? 'var(--accent)' : undefined }}>
                      {item.icon}
                    </span>
                    <span>{item.label}</span>
                  </button>
                );
              })}
            </div>

            {/* Account & Sign out bar */}
            <div
              style={{
                marginTop: 'var(--space-4)',
                paddingTop: 'var(--space-3)',
                borderTop: '1px solid var(--border)',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                gap: 'var(--space-3)',
              }}
            >
              <div style={{ display: 'flex', alignItems: 'center', gap: 'var(--space-2)', minWidth: 0, overflow: 'hidden' }}>
                <div className="sidebar-avatar">
                  <User size={14} />
                </div>
                <div style={{ minWidth: 0, overflow: 'hidden' }}>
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
                    {user?.email ?? (isGuest ? 'Guest Demo' : 'Account')}
                  </p>
                  <p style={{ margin: 0, fontSize: 'var(--text-2xs)', color: 'var(--text-secondary)' }}>
                    {user ? 'Cloud Active' : 'Offline Mode'}
                  </p>
                </div>
              </div>
              <button
                type="button"
                className="btn btn-danger btn-sm"
                onClick={() => {
                  setDrawerOpen(false);
                  signOut();
                }}
                id="mobile-signout-btn"
              >
                <LogOut size={13} />
                <span>Sign Out</span>
              </button>
            </div>
          </div>
        </>
      )}
    </>
  );
}
