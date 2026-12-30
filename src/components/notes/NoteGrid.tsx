import type { Note } from '../../types';
import NoteCard from './NoteCard';

interface NoteGridProps {
  notes: Note[];
  categories: string[];
  onView: (note: Note) => void;
  onEdit: (note: Note) => void;
  onTogglePin: (note: Note) => void;
  onDuplicate: (note: Note) => void;
  onChangeCategory: (note: Note, category?: string) => void;
  onCopyContent: (note: Note) => void;
  onArchive: (note: Note, archived: boolean) => void;
  onMoveToRecycleBin: (note: Note) => void;
  onRestoreFromBin: (note: Note) => void;
  onPermanentDelete: (note: Note) => void;
}

export default function NoteGrid({
  notes,
  categories,
  onView,
  onEdit,
  onTogglePin,
  onDuplicate,
  onChangeCategory,
  onCopyContent,
  onArchive,
  onMoveToRecycleBin,
  onRestoreFromBin,
  onPermanentDelete,
}: NoteGridProps) {
  return (
    <div className="notes-grid">
      {notes.map((note) => (
        <NoteCard
          key={note.id}
          note={note}
          viewMode="grid"
          categories={categories}
          onView={onView}
          onEdit={onEdit}
          onTogglePin={onTogglePin}
          onDuplicate={onDuplicate}
          onChangeCategory={onChangeCategory}
          onCopyContent={onCopyContent}
          onArchive={onArchive}
          onMoveToRecycleBin={onMoveToRecycleBin}
          onRestoreFromBin={onRestoreFromBin}
          onPermanentDelete={onPermanentDelete}
        />
      ))}
    </div>
  );
}
