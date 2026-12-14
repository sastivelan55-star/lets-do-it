import { useState } from 'react';
import { Pin, Edit3, Trash2, Calendar } from 'lucide-react';
import type { Note } from '../../types';

import { format, parseISO } from 'date-fns';
import { stripMarkdownToSummary } from '../../utils/htmlToMarkdown';

interface NoteCardProps {
  note: Note;
  onEdit: (note: Note) => void;
  onDelete: (id: string) => void;
  onView: (note: Note) => void;
}

export default function NoteCard({ note, onEdit, onDelete, onView }: NoteCardProps) {
  const [confirmDelete, setConfirmDelete] = useState(false);

  let formattedDate = '';
  try {
    formattedDate = format(parseISO(note.updatedAt || note.createdAt), 'MMM d, yyyy');
  } catch {
    formattedDate = note.updatedAt?.slice(0, 10) || '';
  }

  return (
    <div
      className="card"
      style={{
        display: 'flex',
        flexDirection: 'column',
        justifyContent: 'space-between',
        borderColor: note.isPinned ? 'var(--accent-border)' : undefined,
        cursor: 'pointer',
      }}
      onClick={() => onView(note)}
    >
      <div>
        {/* Top meta row */}
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            marginBottom: 'var(--space-2_5)',
            gap: 'var(--space-2)',
          }}
        >
          <span
            className="badge"
            style={{
              background: 'var(--accent-soft)',
              color: 'var(--accent)',
            }}
          >
            {note.category || 'General'}
          </span>

          <div style={{ display: 'flex', alignItems: 'center', gap: 'var(--space-1)' }}>
            {note.isPinned && (
              <span
                title="Pinned Note"
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  color: 'var(--accent)',
                  padding: '3px 5px',
                  borderRadius: 'var(--radius-xs)',
                  background: 'var(--accent-soft)',
                }}
              >
                <Pin size={12} />
              </span>
            )}

            <div
              onClick={(e) => e.stopPropagation()}
              style={{ display: 'flex', gap: '2px', alignItems: 'center' }}
            >
              <button
                type="button"
                className="btn btn-ghost btn-icon"
                onClick={() => onEdit(note)}
                title="Edit Note"
                aria-label="Edit Note"
                style={{ width: '28px', height: '28px', minHeight: '28px' }}
              >
                <Edit3 size={13} />
              </button>

              {confirmDelete ? (
                <div style={{ display: 'flex', gap: '4px' }}>
                  <button
                    type="button"
                    className="btn btn-xs btn-danger"
                    onClick={() => onDelete(note.id)}
                  >
                    Delete
                  </button>
                  <button
                    type="button"
                    className="btn btn-xs btn-ghost"
                    onClick={() => setConfirmDelete(false)}
                  >
                    Cancel
                  </button>
                </div>
              ) : (
                <button
                  type="button"
                  className="btn btn-ghost btn-icon"
                  style={{ width: '28px', height: '28px', minHeight: '28px', color: 'var(--danger)' }}
                  onClick={() => setConfirmDelete(true)}
                  title="Delete Note"
                  aria-label="Delete Note"
                >
                  <Trash2 size={13} />
                </button>
              )}
            </div>
          </div>
        </div>

        {/* Title */}
        <h3
          className="task-title"
          style={{
            fontWeight: 600,
            fontSize: 'var(--text-md)',
            margin: '0 0 var(--space-1_5) 0',
            color: 'var(--text-primary)',
            overflowWrap: 'anywhere',
          }}
        >
          {note.title}
        </h3>

        {/* Excerpt */}
        {note.content ? (
          <p
            style={{
              fontSize: 'var(--text-sm)',
              color: 'var(--text-secondary)',
              lineHeight: 'var(--leading-normal)',
              margin: '0 0 var(--space-3) 0',
              display: '-webkit-box',
              WebkitLineClamp: 3,
              WebkitBoxOrient: 'vertical',
              overflow: 'hidden',
              whiteSpace: 'pre-wrap',
            }}
          >
            {stripMarkdownToSummary(note.content) || note.content}
          </p>
        ) : (
          <p
            style={{
              fontSize: 'var(--text-sm)',
              color: 'var(--text-muted)',
              fontStyle: 'italic',
              margin: '0 0 var(--space-3) 0',
            }}
          >
            Empty note content…
          </p>
        )}
      </div>

      {/* Date footer */}
      <div
        className="tabular-nums"
        style={{
          display: 'flex',
          alignItems: 'center',
          gap: '4px',
          fontSize: 'var(--text-xs)',
          color: 'var(--text-muted)',
          borderTop: '1px solid var(--border-subtle)',
          paddingTop: 'var(--space-2)',
          marginTop: 'auto',
        }}
      >
        <Calendar size={11} />
        <span>Updated {formattedDate}</span>
      </div>
    </div>
  );
}
