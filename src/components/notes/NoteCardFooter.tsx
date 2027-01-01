import { Paperclip } from 'lucide-react';
import { formatNoteDate, getCategoryAccent } from '../../utils/notePreview';

interface NoteCardFooterProps {
  category?: string;
  updatedAt?: string;
  createdAt?: string;
  attachmentCount?: number;
  tags?: string[];
  accentDotOverride?: string;
  showCategory?: boolean;
  showTimestamp?: boolean;
  showAttachmentCount?: boolean;
  showTags?: boolean;
}

export default function NoteCardFooter({
  category,
  updatedAt,
  createdAt,
  attachmentCount = 0,
  tags,
  accentDotOverride,
  showCategory = true,
  showTimestamp = true,
  showAttachmentCount = true,
  showTags = true,
}: NoteCardFooterProps) {
  const accent = getCategoryAccent(category);
  const formattedDate = formatNoteDate(updatedAt || createdAt);
  const visibleTags = showTags && Array.isArray(tags) ? tags.slice(0, 2) : [];
  const extraTags = showTags && Array.isArray(tags) ? Math.max(0, tags.length - 2) : 0;

  if (!showCategory && !showTimestamp && (!showAttachmentCount || attachmentCount === 0) && visibleTags.length === 0) {
    return null;
  }

  return (
    <div className="note-card-footer">
      <div className="note-card-footer-left">
        {showCategory && (
          <span className="note-card-category" title={accent.name}>
            <span
              className="note-cat-dot"
              aria-hidden="true"
              style={{ backgroundColor: accentDotOverride || accent.dot }}
            />
            <span className="note-card-category-name">{accent.name}</span>
          </span>
        )}

        {visibleTags.length > 0 && (
          <span className="note-card-tags-strip">
            {visibleTags.map((tag) => (
              <span key={tag} className="note-card-tag-pill" title={`#${tag}`}>
                #{tag}
              </span>
            ))}
            {extraTags > 0 && <span className="note-card-tag-more">+{extraTags}</span>}
          </span>
        )}
      </div>

      <span className="note-card-footer-meta">
        {showAttachmentCount && attachmentCount > 0 && (
          <span
            style={{ display: 'inline-flex', alignItems: 'center', gap: '3px' }}
            title={`${attachmentCount} attachment${attachmentCount === 1 ? '' : 's'}`}
          >
            <Paperclip size={11} aria-hidden="true" />
            <span>{attachmentCount}</span>
          </span>
        )}
        {showTimestamp && <span>{formattedDate}</span>}
      </span>
    </div>
  );
}
