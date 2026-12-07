import { useState } from 'react';
import { ArrowLeft } from 'lucide-react';
import PremiumHomeDashboard from '../components/dashboard/PremiumHomeDashboard';
import DailyTimetable from '../components/timetable/DailyTimetable';

export type HomeTab = 'dashboard' | 'timeline';

interface HomePageProps {
  initialTab?: HomeTab;
  onNavigateSection?: (section: string) => void;
  onOpenQuickCapture?: () => void;
  onOpenSearch?: () => void;
}

export default function HomePage({
  initialTab = 'dashboard',
  onNavigateSection,
  onOpenQuickCapture,
  onOpenSearch,
}: HomePageProps) {
  const [activeTab, setActiveTab] = useState<HomeTab>(initialTab === 'timeline' ? 'timeline' : 'dashboard');

  if (activeTab === 'timeline') {
    return (
      <div className="page-container" style={{ maxWidth: '1680px' }}>
        <div style={{ marginBottom: 'var(--space-3)' }}>
          <button
            type="button"
            className="btn btn-secondary btn-sm"
            onClick={() => setActiveTab('dashboard')}
          >
            <ArrowLeft size={14} />
            <span>Back to Dashboard</span>
          </button>
        </div>
        <DailyTimetable onNavigateSection={onNavigateSection} />
      </div>
    );
  }

  return (
    <PremiumHomeDashboard
      onNavigateSection={onNavigateSection}
      onOpenQuickCapture={onOpenQuickCapture}
      onOpenSearch={onOpenSearch}
      onOpenTimetable={() => setActiveTab('timeline')}
      onOpenTaskBuilder={() => onNavigateSection && onNavigateSection('tasks')}
    />
  );
}
