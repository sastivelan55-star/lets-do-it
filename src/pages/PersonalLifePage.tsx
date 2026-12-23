import React, { useState } from 'react';
import {
  Heart,
  MessageSquare,
  CalendarCheck,
  Activity,
  Sparkles,
  BookOpen,
  Users,
  ArrowRight,
  Clock,
  Compass,
} from 'lucide-react';
import { useApp } from '../context/AppContext';
import CommunicationPage from './CommunicationPage';
import HealthPage from './HealthPage';
import ErrorBoundary from '../components/common/ErrorBoundary';

export type PersonalTab =
  | 'overview'
  | 'communication'
  | 'attendance'
  | 'health'
  | 'reflection'
  | 'relationships';

interface PersonalLifePageProps {
  initialTab?: PersonalTab;
}

export default function PersonalLifePage({ initialTab = 'overview' }: PersonalLifePageProps) {
  const [activeTab, setActiveTab] = useState<PersonalTab>(initialTab);
  const { communicationSessions } = useApp();

  // Metrics
  const totalSessions = communicationSessions?.length || 0;
  const totalMinutes = communicationSessions?.reduce((acc, s) => acc + (s.durationMinutes || 0), 0) || 0;
  const totalHours = (totalMinutes / 60).toFixed(1);

  const TABS: { id: PersonalTab; label: string; icon: React.ReactNode; color: string }[] = [
    { id: 'overview', label: 'Overview', icon: <Compass size={15} />, color: '#10b981' },
    { id: 'communication', label: 'Communication Practice', icon: <MessageSquare size={15} />, color: '#06b6d4' },
    { id: 'attendance', label: 'Attendance & Sessions', icon: <CalendarCheck size={15} />, color: '#38bdf8' },
    { id: 'health', label: 'Health & Habits', icon: <Activity size={15} />, color: '#10b981' },
    { id: 'reflection', label: 'Daily Reflection', icon: <BookOpen size={15} />, color: '#8b5cf6' },
    { id: 'relationships', label: 'Relationships', icon: <Users size={15} />, color: '#ec4899' },
  ];

  return (
    <div className="composite-page">
      {/* Header with Subtab Navigation */}
      <header className="composite-header">
        <div className="composite-header-top">
          <div>
            <h1 className="composite-title">
              <span
                style={{
                  width: '28px',
                  height: '28px',
                  borderRadius: 'var(--radius-md)',
                  background: 'var(--success-soft)',
                  border: '1px solid var(--success-border)',
                  color: 'var(--success)',
                  display: 'inline-flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  flexShrink: 0,
                }}
              >
                <Heart size={15} />
              </span>
              <span>Personal Life</span>
            </h1>
            <p className="composite-subtitle">
              Communication fluency, attendance, habits, holistic wellness & daily reflection
            </p>
          </div>

          <div className="section-tabs" role="tablist" aria-label="Personal life sections">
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
        {activeTab === 'overview' && (
          <div className="page-container" style={{ paddingTop: '1.25rem' }}>
            {/* Mission Hero Banner */}
            <div
              className="card"
              style={{
                borderLeft: '3px solid var(--success)',
                padding: 'var(--space-6)',
                marginBottom: 'var(--space-6)',
                display: 'flex',
                flexWrap: 'wrap',
                alignItems: 'center',
                justifyContent: 'space-between',
                gap: 'var(--space-4)',
              }}
            >
              <div>
                <div style={{ display: 'flex', alignItems: 'center', gap: '8px', marginBottom: '0.4rem' }}>
                  <Heart size={16} style={{ color: 'var(--success)' }} />
                  <span style={{ fontSize: '0.75rem', textTransform: 'uppercase', letterSpacing: '0.08em', color: 'var(--success)', fontWeight: 700 }}>
                    Wellness & Interpersonal Command Center
                  </span>
                </div>
                <h2 style={{ fontSize: 'var(--text-xl)', fontWeight: 700, margin: 0, color: 'var(--text-primary)' }}>
                  Sustaining Energy, Clarity & Connection
                </h2>
                <p style={{ color: 'var(--text-secondary)', fontSize: 'var(--text-sm)', margin: '0.4rem 0 0', maxWidth: '650px' }}>
                  Cultivate high-impact communication routines, consistent attendance habits, restorative physical health, and thoughtful daily journaling.
                </p>
              </div>

              {/* Quick Stat Pill */}
              <div
                className="tabular-nums"
                style={{
                  display: 'flex',
                  gap: 'var(--space-5)',
                  background: 'var(--bg-surface-2)',
                  padding: 'var(--space-3) var(--space-5)',
                  borderRadius: 'var(--radius-md)',
                  border: '1px solid var(--border)',
                }}
              >
                <div>
                  <div style={{ fontSize: '1.25rem', fontWeight: 700, color: 'var(--info)' }}>
                    {totalSessions}
                  </div>
                  <div style={{ fontSize: '0.68rem', color: 'var(--text-muted)', textTransform: 'uppercase' }}>
                    Sessions
                  </div>
                </div>
                <div style={{ width: '1px', background: 'var(--border)' }} />
                <div>
                  <div style={{ fontSize: '1.25rem', fontWeight: 700, color: 'var(--success)' }}>
                    {totalHours} hrs
                  </div>
                  <div style={{ fontSize: '0.68rem', color: 'var(--text-muted)', textTransform: 'uppercase' }}>
                    Practice
                  </div>
                </div>
                <div style={{ width: '1px', background: 'var(--border)' }} />
                <div>
                  <div style={{ fontSize: '1.25rem', fontWeight: 700, color: 'var(--accent)' }}>
                    Active
                  </div>
                  <div style={{ fontSize: '0.68rem', color: 'var(--text-muted)', textTransform: 'uppercase' }}>
                    Habits
                  </div>
                </div>
              </div>
            </div>

            {/* Pillar Grid Cards */}
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 280px), 1fr))', gap: 'var(--space-4)' }}>
              {/* Communication Practice */}
              <div
                className="card"
                role="button"
                tabIndex={0}
                onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); setActiveTab('communication'); } }}
                style={{ padding: 'var(--space-5)', cursor: 'pointer' }}
                onClick={() => setActiveTab('communication')}
              >
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '0.75rem' }}>
                  <div
                    style={{
                      width: '36px',
                      height: '36px',
                      borderRadius: '10px',
                      background: 'rgba(6,182,212,0.15)',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      color: '#06b6d4',
                    }}
                  >
                    <MessageSquare size={18} />
                  </div>
                  <span style={{ fontSize: '0.75rem', color: '#06b6d4', fontWeight: 600, display: 'flex', alignItems: 'center', gap: '4px' }}>
                    Open <ArrowRight size={13} />
                  </span>
                </div>
                <h3 style={{ fontSize: '1.05rem', fontWeight: 700, margin: '0 0 0.25rem', color: 'var(--text-primary)' }}>
                  Communication Practice
                </h3>
                <p style={{ fontSize: '0.82rem', color: 'var(--text-secondary)', margin: '0 0 1rem' }}>
                  Log speech practice, mock interviews, technical discussions, and professional fluency drills.
                </p>
                <div style={{ display: 'flex', alignItems: 'center', gap: '8px', fontSize: '0.75rem', color: 'var(--text-muted)' }}>
                  <Clock size={14} color="#06b6d4" />
                  <span>{totalHours} Total Practice Hours</span>
                </div>
              </div>

              {/* Attendance & Sessions */}
              <div
                className="card"
                role="button"
                tabIndex={0}
                onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); setActiveTab('attendance'); } }}
                style={{ padding: 'var(--space-5)', cursor: 'pointer' }}
                onClick={() => setActiveTab('attendance')}
              >
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '0.75rem' }}>
                  <div
                    style={{
                      width: '36px',
                      height: '36px',
                      borderRadius: '10px',
                      background: 'rgba(56,189,248,0.15)',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      color: '#38bdf8',
                    }}
                  >
                    <CalendarCheck size={18} />
                  </div>
                  <span style={{ fontSize: '0.75rem', color: '#38bdf8', fontWeight: 600, display: 'flex', alignItems: 'center', gap: '4px' }}>
                    Open <ArrowRight size={13} />
                  </span>
                </div>
                <h3 style={{ fontSize: '1.05rem', fontWeight: 700, margin: '0 0 0.25rem', color: 'var(--text-primary)' }}>
                  Attendance & Sessions
                </h3>
                <p style={{ fontSize: '0.82rem', color: 'var(--text-secondary)', margin: '0 0 1rem' }}>
                  Track presence, consistency rates, session punctuality, and notes for every scheduled encounter.
                </p>
                <div style={{ display: 'flex', alignItems: 'center', gap: '8px', fontSize: '0.75rem', color: 'var(--text-muted)' }}>
                  <Sparkles size={14} color="#38bdf8" />
                  <span>{totalSessions} Sessions Logged</span>
                </div>
              </div>

              {/* Health & Habits */}
              <div
                className="card"
                role="button"
                tabIndex={0}
                onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); setActiveTab('health'); } }}
                style={{ padding: 'var(--space-5)', cursor: 'pointer' }}
                onClick={() => setActiveTab('health')}
              >
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '0.75rem' }}>
                  <div
                    style={{
                      width: '36px',
                      height: '36px',
                      borderRadius: '10px',
                      background: 'rgba(16,185,129,0.15)',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      color: '#10b981',
                    }}
                  >
                    <Activity size={18} />
                  </div>
                  <span style={{ fontSize: '0.75rem', color: '#10b981', fontWeight: 600, display: 'flex', alignItems: 'center', gap: '4px' }}>
                    Open <ArrowRight size={13} />
                  </span>
                </div>
                <h3 style={{ fontSize: '1.05rem', fontWeight: 700, margin: '0 0 0.25rem', color: 'var(--text-primary)' }}>
                  Health & Habits
                </h3>
                <p style={{ fontSize: '0.82rem', color: 'var(--text-secondary)', margin: '0 0 1rem' }}>
                  Daily sleep tracking, physical energy notes, movement routines, and habit checklist.
                </p>
                <div style={{ display: 'flex', alignItems: 'center', gap: '8px', fontSize: '0.75rem', color: 'var(--text-muted)' }}>
                  <Heart size={14} color="#10b981" />
                  <span>Daily Health Logs & Streaks</span>
                </div>
              </div>

              {/* Daily Reflection */}
              <div
                className="card"
                role="button"
                tabIndex={0}
                onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); setActiveTab('reflection'); } }}
                style={{ padding: 'var(--space-5)', cursor: 'pointer' }}
                onClick={() => setActiveTab('reflection')}
              >
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '0.75rem' }}>
                  <div
                    style={{
                      width: '36px',
                      height: '36px',
                      borderRadius: '10px',
                      background: 'rgba(139,92,246,0.15)',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      color: '#8b5cf6',
                    }}
                  >
                    <BookOpen size={18} />
                  </div>
                  <span style={{ fontSize: '0.75rem', color: '#8b5cf6', fontWeight: 600, display: 'flex', alignItems: 'center', gap: '4px' }}>
                    Open <ArrowRight size={13} />
                  </span>
                </div>
                <h3 style={{ fontSize: '1.05rem', fontWeight: 700, margin: '0 0 0.25rem', color: 'var(--text-primary)' }}>
                  Daily Reflection
                </h3>
                <p style={{ fontSize: '0.82rem', color: 'var(--text-secondary)', margin: '0 0 1rem' }}>
                  Evening prompts, mindfulness check-ins, gratitude journaling, and mental clarity logs.
                </p>
                <div style={{ display: 'flex', alignItems: 'center', gap: '8px', fontSize: '0.75rem', color: 'var(--text-muted)' }}>
                  <Sparkles size={14} color="#8b5cf6" />
                  <span>Configurable Reflection Prompts</span>
                </div>
              </div>

              {/* Relationships */}
              <div
                className="card"
                role="button"
                tabIndex={0}
                onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); setActiveTab('relationships'); } }}
                style={{ padding: 'var(--space-5)', cursor: 'pointer' }}
                onClick={() => setActiveTab('relationships')}
              >
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '0.75rem' }}>
                  <div
                    style={{
                      width: '36px',
                      height: '36px',
                      borderRadius: '10px',
                      background: 'rgba(236,72,153,0.15)',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      color: '#ec4899',
                    }}
                  >
                    <Users size={18} />
                  </div>
                  <span style={{ fontSize: '0.75rem', color: '#ec4899', fontWeight: 600, display: 'flex', alignItems: 'center', gap: '4px' }}>
                    Open <ArrowRight size={13} />
                  </span>
                </div>
                <h3 style={{ fontSize: '1.05rem', fontWeight: 700, margin: '0 0 0.25rem', color: 'var(--text-primary)' }}>
                  Relationships & Boundaries
                </h3>
                <p style={{ fontSize: '0.82rem', color: 'var(--text-secondary)', margin: '0 0 1rem' }}>
                  Track relationship habits, interpersonal boundaries, check-ins with peers and mentors.
                </p>
                <div style={{ display: 'flex', alignItems: 'center', gap: '8px', fontSize: '0.75rem', color: 'var(--text-muted)' }}>
                  <Users size={14} color="#ec4899" />
                  <span>Boundary & Habit Tracking</span>
                </div>
              </div>
            </div>
          </div>
        )}

        {/* Preserved Sub-Page Views with Deep-Linked Subtab Views */}
        <ErrorBoundary resetKey={activeTab} title="Personal Life Tab Failed to Load">
          {activeTab === 'communication' && <CommunicationPage key="comm" initialView="communication" />}
          {activeTab === 'attendance' && <CommunicationPage key="attend" initialView="attendance" />}
          {activeTab === 'health' && <HealthPage key="health" initialFocus="health" />}
          {activeTab === 'reflection' && <HealthPage key="refl" initialFocus="reflection" />}
          {activeTab === 'relationships' && <HealthPage key="relat" initialFocus="relationships" />}
        </ErrorBoundary>
      </div>
    </div>
  );
}
