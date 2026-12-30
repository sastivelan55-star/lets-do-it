import { Paperclip } from 'lucide-react';
import { formatNoteDate, getCategoryAccent } from '../../utils/notePreview';

interface NoteCardFooterProps {
  category?: string;
  updatedAt?: string;
  createdAt?: string;
  attachmentCount?: number;
}

export default function NoteCardFooter({
  category,
  updatedAt,
  createdAt,
  attachmentCount = 0,
}: NoteCardFooterProps) {
  const accent = getCategoryAccent(category);
  const formattedDate = formatNoteDate(updatedAt || createdAt);

  return (
    <div className="note-card-footer">
      <span className="note-card-category" title={accent.name}>
        <span
          className="note-cat-dot"
          aria-hidden="true"
          style={{ backgroundColor: accent.dot }}
        />
        <span className="note-card-category-name">{accent.name}</span>
      </span>

      <span className="note-card-footer-meta">
        {attachmentCount > 0 && (
          <span
            style={{ display: 'inline-flex', alignItems: 'center', gap: '3px' }}
            title={`${attachmentCount} attachment${attachmentCount === 1 ? '' : 's'}`}
          >
            <Paperclip size={11} aria-hidden="true" />
            <span>{attachmentCount}</span>
          </span>
        )}
        <span>{formattedDate}</span>
      </span>
    </div>
  );
}
