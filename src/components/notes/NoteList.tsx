import type { Note } from '../../types';
import NoteCard from './NoteCard';

interface NoteListProps {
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

export default function NoteList({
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
}: NoteListProps) {
  return (
    <div className="notes-list">
      {notes.map((note) => (
        <NoteCard
          key={note.id}
          note={note}
          viewMode="list"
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
