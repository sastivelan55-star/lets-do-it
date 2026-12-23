import React, { useState } from 'react';
import {
  Map,
  Code2,
  FolderOpen,
  Briefcase,
  Palette,
  Compass,
  ArrowRight,
  Sparkles,
  CheckCircle2,
  Target,
  Layers,
} from 'lucide-react';
import { useApp } from '../context/AppContext';
import RoadmapPage from './RoadmapPage';
import TechnicalPage from './TechnicalPage';
import ProjectsPage from './ProjectsPage';
import CareerPage from './CareerPage';
import CreativityPage from './CreativityPage';
import ErrorBoundary from '../components/common/ErrorBoundary';

export type JourneyTab =
  | 'overview'
  | 'roadmap'
  | 'technical'
  | 'projects'
  | 'career'
  | 'creativity';

interface MyJourneyPageProps {
  initialTab?: JourneyTab;
}

export default function MyJourneyPage({ initialTab = 'overview' }: MyJourneyPageProps) {
  const [activeTab, setActiveTab] = useState<JourneyTab>(initialTab);
  const { milestones, projects, tasks } = useApp();

  // Metrics for overview
  const totalMilestones = milestones?.length || 0;
  const completedMilestones = milestones?.filter((m) => m.status === 'completed')?.length || 0;
  const activeProjects = projects?.filter((p) => p.status === 'in-progress')?.length || 0;
  const totalProjects = projects?.length || 0;
  const techTasks = tasks?.filter((t) => t.lifeArea === 'technical') || [];
  const completedTechTasks = techTasks.filter((t) => t.status === 'completed').length;

  const TABS: { id: JourneyTab; label: string; icon: React.ReactNode; color: string }[] = [
    { id: 'overview', label: 'Overview', icon: <Compass size={15} />, color: '#818cf8' },
    { id: 'roadmap', label: 'Roadmap', icon: <Map size={15} />, color: '#60a5fa' },
    { id: 'technical', label: 'Technical Mastery', icon: <Code2 size={15} />, color: '#6366f1' },
    { id: 'projects', label: 'Projects & Portfolio', icon: <FolderOpen size={15} />, color: '#f97316' },
    { id: 'career', label: 'Career Development', icon: <Briefcase size={15} />, color: '#f59e0b' },
    { id: 'creativity', label: 'Creative Development', icon: <Palette size={15} />, color: '#ec4899' },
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
                  background: 'var(--accent-soft)',
                  border: '1px solid var(--accent-border)',
                  color: 'var(--accent)',
                  display: 'inline-flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  flexShrink: 0,
                }}
              >
                <Compass size={15} />
              </span>
              <span>My Journey</span>
            </h1>
            <p className="composite-subtitle">
              Long-term vision, engineering roadmaps, technical mastery & career progression
            </p>
          </div>

          <div className="section-tabs" role="tablist" aria-label="Journey sections">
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
                borderLeft: '3px solid var(--accent)',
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
                  <Sparkles size={16} style={{ color: 'var(--accent)' }} />
                  <span style={{ fontSize: '0.75rem', textTransform: 'uppercase', letterSpacing: '0.08em', color: 'var(--accent)', fontWeight: 700 }}>
                    Career & Growth Command Center
                  </span>
                </div>
                <h2 style={{ fontSize: 'var(--text-xl)', fontWeight: 700, margin: 0, color: 'var(--text-primary)' }}>
                  Building Enduring Engineering & Creative Capital
                </h2>
                <p style={{ color: 'var(--text-secondary)', fontSize: 'var(--text-sm)', margin: '0.4rem 0 0', maxWidth: '650px' }}>
                  Track your full arc from monthly learning milestones to live client projects, technical drill routines, and internship pipelines.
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
                    {completedMilestones}/{totalMilestones}
                  </div>
                  <div style={{ fontSize: '0.68rem', color: 'var(--text-muted)', textTransform: 'uppercase' }}>
                    Milestones
                  </div>
                </div>
                <div style={{ width: '1px', background: 'var(--border)' }} />
                <div>
                  <div style={{ fontSize: '1.25rem', fontWeight: 700, color: 'var(--warning)' }}>
                    {activeProjects}
                  </div>
                  <div style={{ fontSize: '0.68rem', color: 'var(--text-muted)', textTransform: 'uppercase' }}>
                    In Flight
                  </div>
                </div>
                <div style={{ width: '1px', background: 'var(--border)' }} />
                <div>
                  <div style={{ fontSize: '1.25rem', fontWeight: 700, color: 'var(--success)' }}>
                    {completedTechTasks}/{techTasks.length}
                  </div>
                  <div style={{ fontSize: '0.68rem', color: 'var(--text-muted)', textTransform: 'uppercase' }}>
                    Tech Tasks
                  </div>
                </div>
              </div>
            </div>

            {/* Pillar Grid Cards */}
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 280px), 1fr))', gap: 'var(--space-4)' }}>
              {/* Roadmap Pillar */}
              <div
                className="card"
                role="button"
                tabIndex={0}
                onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); setActiveTab('roadmap'); } }}
                style={{ padding: 'var(--space-5)', cursor: 'pointer' }}
                onClick={() => setActiveTab('roadmap')}
              >
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '0.75rem' }}>
                  <div
                    style={{
                      width: '36px',
                      height: '36px',
                      borderRadius: '10px',
                      background: 'rgba(96,165,250,0.15)',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      color: '#60a5fa',
                    }}
                  >
                    <Map size={18} />
                  </div>
                  <span style={{ fontSize: '0.75rem', color: '#60a5fa', fontWeight: 600, display: 'flex', alignItems: 'center', gap: '4px' }}>
                    Open <ArrowRight size={13} />
                  </span>
                </div>
                <h3 style={{ fontSize: '1.05rem', fontWeight: 700, margin: '0 0 0.25rem', color: 'var(--text-primary)' }}>
                  Learning Roadmap
                </h3>
                <p style={{ fontSize: '0.82rem', color: 'var(--text-secondary)', margin: '0 0 1rem' }}>
                  Structured monthly learning progression, skill milestones, and study sessions.
                </p>
                <div style={{ display: 'flex', alignItems: 'center', gap: '8px', fontSize: '0.75rem', color: 'var(--text-muted)' }}>
                  <Target size={14} color="#60a5fa" />
                  <span>{totalMilestones} Months Scheduled</span>
                </div>
              </div>

              {/* Technical Mastery Pillar */}
              <div
                className="card"
                role="button"
                tabIndex={0}
                onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); setActiveTab('technical'); } }}
                style={{ padding: 'var(--space-5)', cursor: 'pointer' }}
                onClick={() => setActiveTab('technical')}
              >
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '0.75rem' }}>
                  <div
                    style={{
                      width: '36px',
                      height: '36px',
                      borderRadius: '10px',
                      background: 'rgba(99,102,241,0.15)',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      color: '#6366f1',
                    }}
                  >
                    <Code2 size={18} />
                  </div>
                  <span style={{ fontSize: '0.75rem', color: '#6366f1', fontWeight: 600, display: 'flex', alignItems: 'center', gap: '4px' }}>
                    Open <ArrowRight size={13} />
                  </span>
                </div>
                <h3 style={{ fontSize: '1.05rem', fontWeight: 700, margin: '0 0 0.25rem', color: 'var(--text-primary)' }}>
                  Technical Mastery
                </h3>
                <p style={{ fontSize: '0.82rem', color: 'var(--text-secondary)', margin: '0 0 1rem' }}>
                  Daily coding drills, algorithms, system design habits, and technical tasks.
                </p>
                <div style={{ display: 'flex', alignItems: 'center', gap: '8px', fontSize: '0.75rem', color: 'var(--text-muted)' }}>
                  <CheckCircle2 size={14} color="#6366f1" />
                  <span>{techTasks.length} Engineering Tasks</span>
                </div>
              </div>

              {/* Projects Pillar */}
              <div
                className="card"
                role="button"
                tabIndex={0}
                onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); setActiveTab('projects'); } }}
                style={{ padding: 'var(--space-5)', cursor: 'pointer' }}
                onClick={() => setActiveTab('projects')}
              >
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '0.75rem' }}>
                  <div
                    style={{
                      width: '36px',
                      height: '36px',
                      borderRadius: '10px',
                      background: 'rgba(249,115,22,0.15)',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      color: '#f97316',
                    }}
                  >
                    <FolderOpen size={18} />
                  </div>
                  <span style={{ fontSize: '0.75rem', color: '#f97316', fontWeight: 600, display: 'flex', alignItems: 'center', gap: '4px' }}>
                    Open <ArrowRight size={13} />
                  </span>
                </div>
                <h3 style={{ fontSize: '1.05rem', fontWeight: 700, margin: '0 0 0.25rem', color: 'var(--text-primary)' }}>
                  Projects & Portfolio
                </h3>
                <p style={{ fontSize: '0.82rem', color: 'var(--text-secondary)', margin: '0 0 1rem' }}>
                  Production systems, portfolio work, tech stacks, repositories, and deliverables.
                </p>
                <div style={{ display: 'flex', alignItems: 'center', gap: '8px', fontSize: '0.75rem', color: 'var(--text-muted)' }}>
                  <Layers size={14} color="#f97316" />
                  <span>{totalProjects} Tracked Projects</span>
                </div>
              </div>

              {/* Career Pillar */}
              <div
                className="card"
                role="button"
                tabIndex={0}
                onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); setActiveTab('career'); } }}
                style={{ padding: 'var(--space-5)', cursor: 'pointer' }}
                onClick={() => setActiveTab('career')}
              >
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '0.75rem' }}>
                  <div
                    style={{
                      width: '36px',
                      height: '36px',
                      borderRadius: '10px',
                      background: 'rgba(245,158,11,0.15)',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      color: '#f59e0b',
                    }}
                  >
                    <Briefcase size={18} />
                  </div>
                  <span style={{ fontSize: '0.75rem', color: '#f59e0b', fontWeight: 600, display: 'flex', alignItems: 'center', gap: '4px' }}>
                    Open <ArrowRight size={13} />
                  </span>
                </div>
                <h3 style={{ fontSize: '1.05rem', fontWeight: 700, margin: '0 0 0.25rem', color: 'var(--text-primary)' }}>
                  Career Readiness
                </h3>
                <p style={{ fontSize: '0.82rem', color: 'var(--text-secondary)', margin: '0 0 1rem' }}>
                  Resume refinement, interview prep, job hunt routines, and internship application pipeline.
                </p>
                <div style={{ display: 'flex', alignItems: 'center', gap: '8px', fontSize: '0.75rem', color: 'var(--text-muted)' }}>
                  <Sparkles size={14} color="#f59e0b" />
                  <span>Pipeline & Routine Checklist</span>
                </div>
              </div>

              {/* Creative Pillar */}
              <div
                className="card"
                role="button"
                tabIndex={0}
                onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); setActiveTab('creativity'); } }}
                style={{ padding: 'var(--space-5)', cursor: 'pointer' }}
                onClick={() => setActiveTab('creativity')}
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
                    <Palette size={18} />
                  </div>
                  <span style={{ fontSize: '0.75rem', color: '#ec4899', fontWeight: 600, display: 'flex', alignItems: 'center', gap: '4px' }}>
                    Open <ArrowRight size={13} />
                  </span>
                </div>
                <h3 style={{ fontSize: '1.05rem', fontWeight: 700, margin: '0 0 0.25rem', color: 'var(--text-primary)' }}>
                  Creative Development
                </h3>
                <p style={{ fontSize: '0.82rem', color: 'var(--text-secondary)', margin: '0 0 1rem' }}>
                  Content writing, video ideas, technical publishing, brand identity, and content pipelines.
                </p>
                <div style={{ display: 'flex', alignItems: 'center', gap: '8px', fontSize: '0.75rem', color: 'var(--text-muted)' }}>
                  <Sparkles size={14} color="#ec4899" />
                  <span>5 Creative Pillars Tracked</span>
                </div>
              </div>
            </div>
          </div>
        )}

        {/* Preserved Sub-Page Views */}
        <ErrorBoundary resetKey={activeTab} title="Journey Tab Failed to Load">
          {activeTab === 'roadmap' && <RoadmapPage />}
          {activeTab === 'technical' && <TechnicalPage />}
          {activeTab === 'projects' && <ProjectsPage />}
          {activeTab === 'career' && <CareerPage />}
          {activeTab === 'creativity' && <CreativityPage />}
        </ErrorBoundary>
      </div>
    </div>
  );
}
