import type React from 'react';
import type { Note } from '../../types';
import type {
  NoteFolder,
  NotesAccountPreferences,
  NotesDevicePreferences,
} from '../../types/notesOrganization';
import NoteCard from './NoteCard';

interface NoteListProps {
  notes: Note[];
  categories: string[];
  folders?: NoteFolder[];
  devicePrefs?: NotesDevicePreferences;
  accountPrefs?: NotesAccountPreferences;
  selectionMode?: boolean;
  selectedNoteIds?: Set<string>;
  unlockedNoteIds?: Set<string>;
  manualReorderEnabled?: boolean;
  onToggleSelect?: (note: Note, event?: React.MouseEvent | React.ChangeEvent) => void;
  onReorderStep?: (index: number, direction: 'up' | 'down' | 'top' | 'bottom') => void;
  onDragStartNote?: (index: number) => void;
  onDropOnNote?: (targetIndex: number) => void;
  onView: (note: Note) => void;
  onEdit: (note: Note) => void;
  onTogglePin: (note: Note) => void;
  onToggleFavourite?: (note: Note) => void;
  onCustomizeAppearance?: (note: Note) => void;
  onMoveToFolder?: (note: Note, folderId?: string) => void;
  onToggleHidePreview?: (note: Note) => void;
  onConfigureLock?: (note: Note) => void;
  onSaveAsTemplate?: (note: Note) => void;
  onUnlockRequested?: (note: Note) => void;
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
  folders,
  devicePrefs,
  accountPrefs,
  selectionMode,
  selectedNoteIds,
  unlockedNoteIds,
  manualReorderEnabled,
  onToggleSelect,
  onReorderStep,
  onDragStartNote,
  onDropOnNote,
  onView,
  onEdit,
  onTogglePin,
  onToggleFavourite,
  onCustomizeAppearance,
  onMoveToFolder,
  onToggleHidePreview,
  onConfigureLock,
  onSaveAsTemplate,
  onUnlockRequested,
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
      {notes.map((note, idx) => (
        <NoteCard
          key={note.id}
          note={note}
          viewMode="list"
          categories={categories}
          folders={folders}
          devicePrefs={devicePrefs}
          accountPrefs={accountPrefs}
          selectionMode={selectionMode}
          isSelected={Boolean(selectedNoteIds?.has(note.id))}
          isSessionUnlocked={Boolean(unlockedNoteIds?.has(note.id))}
          manualReorderEnabled={manualReorderEnabled}
          index={idx}
          totalInList={notes.length}
          onToggleSelect={onToggleSelect}
          onReorderStep={onReorderStep}
          onDragStartNote={onDragStartNote}
          onDropOnNote={onDropOnNote}
          onView={onView}
          onEdit={onEdit}
          onTogglePin={onTogglePin}
          onToggleFavourite={onToggleFavourite}
          onCustomizeAppearance={onCustomizeAppearance}
          onMoveToFolder={onMoveToFolder}
          onToggleHidePreview={onToggleHidePreview}
          onConfigureLock={onConfigureLock}
          onSaveAsTemplate={onSaveAsTemplate}
          onUnlockRequested={onUnlockRequested}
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
