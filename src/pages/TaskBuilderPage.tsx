import { useState } from 'react';
import { useApp } from '../context/AppContext';
import ModernTaskManager from '../components/tasks/ModernTaskManager';
import TaskRecycleBinModal from '../components/taskBuilder/TaskRecycleBinModal';

interface TaskBuilderPageProps {
  onNavigateSection?: (section: string) => void;
}

/**
 * Clean Tasks route rendering the Classic List task manager directly alongside
 * the Recycle Bin modal without sub-tab view switching or legacy RPG views.
 */
export default function TaskBuilderPage({ onNavigateSection: _onNavigateSection }: TaskBuilderPageProps = {}) {
  const { deletedTasks, restoreTask, permanentDeleteTask, emptyRecycleBin } = useApp();
  const [isRecycleBinOpen, setIsRecycleBinOpen] = useState(false);

  return (
    <div
      className="task-builder-page-scroll"
      style={{
        flex: 1,
        minHeight: 0,
        height: '100%',
        position: 'relative',
        overflowY: 'auto',
      }}
    >
      <div
        className="task-builder-manager-shell"
        style={{ maxWidth: '1600px', margin: '0 auto', padding: '1rem 1.25rem' }}
      >
        <ModernTaskManager
          onOpenRecycleBin={() => setIsRecycleBinOpen(true)}
          deletedCount={deletedTasks.length}
        />
      </div>

      <TaskRecycleBinModal
        isOpen={isRecycleBinOpen}
        onClose={() => setIsRecycleBinOpen(false)}
        deletedTasks={deletedTasks}
        onRestore={restoreTask}
        onPermanentDelete={permanentDeleteTask}
        onEmptyRecycleBin={emptyRecycleBin}
      />
    </div>
  );
}
