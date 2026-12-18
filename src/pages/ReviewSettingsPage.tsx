import React, { useState } from 'react';
import {
  FileClock,
  Sliders,
  Palette,
  Bot,
  User,
  Trash2,
  Database,
} from 'lucide-react';
import SettingsPage, { type SettingsTab } from './SettingsPage';
import ErrorBoundary from '../components/common/ErrorBoundary';

export type ReviewTab =
  | 'areas'
  | 'appearance'
  | 'reports'
  | 'ai'
  | 'account'
  | 'recycle-bin'
  | 'data';

interface ReviewSettingsPageProps {
  initialTab?: ReviewTab;
}

export default function ReviewSettingsPage({ initialTab = 'areas' }: ReviewSettingsPageProps) {
  const [activeTab, setActiveTab] = useState<ReviewTab>(initialTab);

  const TABS: { id: ReviewTab; label: string; icon: React.ReactNode; color: string }[] = [
    { id: 'areas',       label: 'Life Areas',        icon: <Sliders size={15} />,   color: '#818cf8' },
    { id: 'appearance',  label: 'Appearance',        icon: <Palette size={15} />,   color: '#f43f5e' },
    { id: 'reports',     label: 'Reports & History', icon: <FileClock size={15} />, color: '#38bdf8' },
    { id: 'ai',          label: 'AI Execution',      icon: <Bot size={15} />,       color: '#a855f7' },
    { id: 'account',     label: 'Profile & Account', icon: <User size={15} />,      color: '#10b981' },
    { id: 'recycle-bin', label: 'Recycle Bin',       icon: <Trash2 size={15} />,    color: '#f43f5e' },
    { id: 'data',        label: 'Data Management',   icon: <Database size={15} />,  color: '#f59e0b' },
  ];

  // Map subtabs to SettingsTab
  const getSettingsInitialTab = (tab: ReviewTab): SettingsTab => {
    switch (tab) {
      case 'reports':
        return 'reports';
      case 'areas':
        return 'areas';
      case 'appearance':
        return 'appearance';
      case 'ai':
        return 'ai';
      case 'account':
        return 'account';
      case 'recycle-bin':
        return 'recycle-bin';
      case 'data':
        return 'data';
      default:
        return 'areas';
    }
  };

  return (
    <div className="composite-page">
      {/* Header with Single Subtab Navigation */}
      <header className="composite-header">
        <div className="composite-header-top">
          <div>
            <h1 className="composite-title">
              <span
                style={{
                  width: '28px',
                  height: '28px',
                  borderRadius: 'var(--radius-md)',
                  background: 'var(--accent-soft)',
                  border: '1px solid var(--accent-border)',
                  color: 'var(--accent)',
                  display: 'inline-flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  flexShrink: 0,
                }}
              >
                <Sliders size={15} />
              </span>
              <span>Settings & Preferences</span>
            </h1>
            <p className="composite-subtitle">
              Configure life areas, visual appearance, system preferences & account settings
            </p>
          </div>

          <div
            className="section-tabs"
            role="tablist"
            aria-label="Review and settings sections"
          >
            {TABS.map((tab) => (
              <button
                key={tab.id}
                type="button"
                role="tab"
                aria-selected={activeTab === tab.id}
                className={`section-tab ${activeTab === tab.id ? 'active' : ''}`}
                onClick={() => setActiveTab(tab.id)}
              >
                <span style={{ color: activeTab === tab.id ? tab.color : 'inherit', display: 'flex' }}>
                  {tab.icon}
                </span>
                <span>{tab.label}</span>
              </button>
            ))}
          </div>
        </div>
      </header>

      {/* Content Area */}
      <div className="composite-content">
        <ErrorBoundary resetKey={activeTab} title="Settings Tab Failed to Load">
          <SettingsPage
            key={activeTab}
            initialTab={getSettingsInitialTab(activeTab)}
            hideHeader={true}
            hideTabs={true}
          />
        </ErrorBoundary>
      </div>
    </div>
  );
}
