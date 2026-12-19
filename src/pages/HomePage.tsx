import PremiumHomeDashboard from '../components/dashboard/PremiumHomeDashboard';

interface HomePageProps {
  onNavigateSection?: (section: string) => void;
  onOpenQuickCapture?: () => void;
  onOpenSearch?: () => void;
}

export default function HomePage({
  onNavigateSection,
  onOpenQuickCapture,
  onOpenSearch,
}: HomePageProps) {
  return (
    <PremiumHomeDashboard
      onNavigateSection={onNavigateSection}
      onOpenQuickCapture={onOpenQuickCapture}
      onOpenSearch={onOpenSearch}
      onOpenTaskBuilder={() => onNavigateSection && onNavigateSection('tasks')}
    />
  );
}
