import React, { memo, useMemo, useState } from 'react';
import {
  CheckSquare,
  Code2,
  FileText,
  Link2,
  List,
  Lock,
  Paperclip,
  Pin,
  Sigma,
  Table2,
} from 'lucide-react';
import type { Note } from '../../types';
import { formatNoteDate, getCategoryAccent, resolveNotePreview } from '../../utils/notePreview';
import NoteCardHeader from './NoteCardHeader';
import NoteCardPreview from './NoteCardPreview';
import NoteCardFooter from './NoteCardFooter';
import NoteCardActions from './NoteCardActions';

export type NotesViewMode = 'grid' | 'list';

export interface NoteCardProps {
  note: Note;
  viewMode?: NotesViewMode;
  categories?: string[];
  onView: (note: Note) => void;
  onEdit: (note: Note) => void;
  onDelete?: (id: string) => void;
  onTogglePin?: (note: Note) => void;
  onDuplicate?: (note: Note) => void;
  onChangeCategory?: (note: Note, category?: string) => void;
  onCopyContent?: (note: Note) => void;
  onArchive?: (note: Note, archived: boolean) => void;
  onMoveToRecycleBin?: (note: Note) => void;
  onRestoreFromBin?: (note: Note) => void;
  onPermanentDelete?: (note: Note) => void;
}

function getKindIconSmall(kind: string, isPrivate?: boolean) {
  if (isPrivate) return <Lock size={14} aria-hidden="true" />;
  switch (kind) {
    case 'checklist':
      return <CheckSquare size={14} aria-hidden="true" />;
    case 'list':
      return <List size={14} aria-hidden="true" />;
    case 'table':
      return <Table2 size={14} aria-hidden="true" />;
    case 'code':
      return <Code2 size={14} aria-hidden="true" />;
    case 'link':
      return <Link2 size={14} aria-hidden="true" />;
    case 'attachment':
      return <Paperclip size={14} aria-hidden="true" />;
    case 'math':
      return <Sigma size={14} aria-hidden="true" />;
    default:
      return <FileText size={14} aria-hidden="true" />;
  }
}

const NoteCard = memo(function NoteCard({
  note,
  viewMode = 'grid',
  categories = [],
  onView,
  onEdit,
  onDelete,
  onTogglePin = () => {},
  onDuplicate = () => {},
  onChangeCategory = () => {},
  onCopyContent = () => {},
  onArchive = () => {},
  onMoveToRecycleBin,
  onRestoreFromBin,
  onPermanentDelete,
}: NoteCardProps) {
  const [menuOpen, setMenuOpen] = useState(false);

  const preview = useMemo(() => resolveNotePreview(note), [note]);

  const handleRecycle = (target: Note) => {
    if (onMoveToRecycleBin) {
      onMoveToRecycleBin(target);
    } else if (onDelete) {
      onDelete(target.id);
    }
  };

  const handleCardKeyDown = (e: React.KeyboardEvent<HTMLElement>) => {
    if (e.target !== e.currentTarget) return;
    if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      onView(note);
    }
  };

  const actionsMenu = (
    <NoteCardActions
      note={note}
      categories={categories}
      onOpen={onView}
      onEdit={onEdit}
      onTogglePin={onTogglePin}
      onDuplicate={onDuplicate}
      onChangeCategory={onChangeCategory}
      onCopyContent={onCopyContent}
      onArchive={onArchive}
      onMoveToRecycleBin={handleRecycle}
      onRestoreFromBin={onRestoreFromBin}
      onPermanentDelete={onPermanentDelete || (onDelete ? (n) => onDelete(n.id) : undefined)}
      onMenuOpenChange={setMenuOpen}
    />
  );

  if (viewMode === 'list') {
    const accent = getCategoryAccent(note.category);
    const updatedLabel = formatNoteDate(note.updatedAt || note.createdAt);

    return (
      <article
        role="button"
        tabIndex={0}
        aria-label={`Open note: ${preview.displayTitle}`}
        className={`note-card note-card--list${note.isPinned ? ' is-pinned' : ''}${menuOpen ? ' is-menu-open' : ''}`}
        onClick={() => onView(note)}
        onKeyDown={handleCardKeyDown}
      >
        <div className="note-card-list-main">
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.65rem', minWidth: 0, flex: '1 1 auto' }}>
            <span className="note-card-type-icon">{getKindIconSmall(preview.kind, note.isPrivate)}</span>
            <div style={{ minWidth: 0, flex: '1 1 auto' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '0.4rem', minWidth: 0 }}>
                <h3 className="note-card-title" style={{ WebkitLineClamp: 1, fontSize: '0.96rem' }}>
                  {preview.displayTitle}
                </h3>
                {note.isPinned && (
                  <span className="note-card-pin-mark" title="Pinned" style={{ width: 20, height: 20 }}>
                    <Pin size={11} />
                  </span>
                )}
              </div>
              <NoteCardPreview preview={preview} compact />
            </div>
          </div>

          <div className="note-card-list-meta">
            <span style={{ display: 'inline-flex', alignItems: 'center', gap: '6px', fontSize: '0.78rem', color: 'var(--text-secondary)' }}>
              <span className="note-cat-dot" style={{ backgroundColor: accent.dot }} aria-hidden="true" />
              <span style={{ maxWidth: '140px', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                {accent.name}
              </span>
            </span>
            {preview.attachmentCount > 0 && (
              <span style={{ display: 'inline-flex', alignItems: 'center', gap: '3px', fontSize: '0.76rem', color: 'var(--text-muted)' }}>
                <Paperclip size={11} aria-hidden="true" />
                <span>{preview.attachmentCount}</span>
              </span>
            )}
            <span className="tabular-nums" style={{ fontSize: '0.76rem', color: 'var(--text-muted)', whiteSpace: 'nowrap' }}>
              {updatedLabel}
            </span>
            {actionsMenu}
          </div>
        </div>
      </article>
    );
  }

  return (
    <article
      role="button"
      tabIndex={0}
      aria-label={`Open note: ${preview.displayTitle}`}
      className={`note-card${note.isPinned ? ' is-pinned' : ''}${menuOpen ? ' is-menu-open' : ''}`}
      onClick={() => onView(note)}
      onKeyDown={handleCardKeyDown}
    >
      <NoteCardHeader
        title={preview.displayTitle}
        kind={preview.kind}
        isPinned={note.isPinned}
        isPrivate={note.isPrivate}
        actionsMenu={actionsMenu}
      />

      <NoteCardPreview preview={preview} />

      <NoteCardFooter
        category={note.category}
        updatedAt={note.updatedAt}
        createdAt={note.createdAt}
        attachmentCount={preview.attachmentCount}
      />
    </article>
  );
});

export default NoteCard;
