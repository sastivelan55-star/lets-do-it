import React from 'react';
import { Check, ExternalLink, File, Lock } from 'lucide-react';
import type { InlineSegment, NotePreviewModel } from '../../utils/notePreview';
import { sanitizeExternalUrl } from '../../utils/urlSanitizer';

interface NoteCardPreviewProps {
  preview: NotePreviewModel;
  compact?: boolean;
}

function renderInlineSegments(segments: InlineSegment[]): React.ReactNode {
  return segments.map((seg, idx) => {
    if (seg.type === 'bold') {
      return <strong key={idx} style={{ color: 'var(--text-primary)', fontWeight: 600 }}>{seg.text}</strong>;
    }
    if (seg.type === 'italic') {
      return <em key={idx}>{seg.text}</em>;
    }
    if (seg.type === 'code') {
      return (
        <code key={idx} className="note-preview-inline-code">
          {seg.text}
        </code>
      );
    }
    if (seg.type === 'strike') {
      return <del key={idx}>{seg.text}</del>;
    }
    if (seg.type === 'link') {
      return (
        <span key={idx} style={{ color: 'var(--accent)', fontWeight: 500 }}>
          {seg.text}
        </span>
      );
    }
    return <React.Fragment key={idx}>{seg.text}</React.Fragment>;
  });
}

export default function NoteCardPreview({ preview, compact = false }: NoteCardPreviewProps) {
  if (preview.isPrivate) {
    return (
      <div className="note-card-preview">
        <p className="note-preview-empty" style={{ display: 'inline-flex', alignItems: 'center', gap: '6px' }}>
          <Lock size={12} aria-hidden="true" />
          <span>Private note — open to view</span>
        </p>
      </div>
    );
  }

  if (preview.isEmpty) {
    return (
      <div className="note-card-preview">
        <p className="note-preview-empty">Empty note</p>
      </div>
    );
  }

  if (compact) {
    const compactText = preview.plainSummary
      || (preview.checklist
        ? `${preview.checklist.completed}/${preview.checklist.total} checklist items · ${preview.checklist.items[0]?.text ?? ''}`
        : preview.table
          ? `${preview.table.headers.join(' · ')}`
          : preview.code
            ? preview.code.lines[0] || preview.code.language
            : preview.list
              ? preview.list.items.join(' · ')
              : preview.links[0]?.domain || `${preview.attachmentCount} attachment${preview.attachmentCount === 1 ? '' : 's'}`);

    return (
      <p className="note-preview-prose" style={{ WebkitLineClamp: 1 }}>
        {compactText}
      </p>
    );
  }

  const imageAttachment = preview.attachments.find(
    (att) => att.thumbnailUrl && sanitizeExternalUrl(att.thumbnailUrl)
  );
  const safeThumbUrl = imageAttachment?.thumbnailUrl
    ? sanitizeExternalUrl(imageAttachment.thumbnailUrl)
    : null;

  return (
    <div className="note-card-preview">
      {safeThumbUrl && imageAttachment && (
        <div className="note-preview-thumb-strip">
          <img
            src={safeThumbUrl}
            alt={imageAttachment.name || 'Attachment preview'}
            loading="lazy"
            className="note-preview-thumb"
          />
          <span
            style={{
              fontSize: '0.78rem',
              color: 'var(--text-secondary)',
              overflow: 'hidden',
              textOverflow: 'ellipsis',
              whiteSpace: 'nowrap',
            }}
          >
            {imageAttachment.name}
          </span>
        </div>
      )}

      {preview.checklist && (
        <div className="note-preview-checklist" aria-label="Checklist preview">
          {preview.checklist.items.slice(0, 3).map((item, idx) => (
            <div key={idx} className={`note-preview-check-item${item.checked ? ' is-done' : ''}`}>
              <span
                aria-hidden="true"
                style={{
                  width: '14px',
                  height: '14px',
                  borderRadius: '4px',
                  border: `1.5px solid ${item.checked ? 'var(--accent)' : 'var(--border-strong)'}`,
                  background: item.checked ? 'var(--accent-soft)' : 'transparent',
                  color: 'var(--accent)',
                  display: 'inline-flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  flexShrink: 0,
                }}
              >
                {item.checked && <Check size={10} />}
              </span>
              <span className="note-preview-check-label">{item.text}</span>
            </div>
          ))}
          <div className="note-preview-check-progress">
            {preview.checklist.completed}/{preview.checklist.total} completed
          </div>
        </div>
      )}

      {preview.table && !preview.checklist && (
        <div className="note-preview-table-wrap">
          <table className="note-preview-table">
            <thead>
              <tr>
                {preview.table.headers.map((header, idx) => (
                  <th key={idx}>{header}</th>
                ))}
              </tr>
            </thead>
            {preview.table.rows.length > 0 && (
              <tbody>
                {preview.table.rows.map((row, rIdx) => (
                  <tr key={rIdx}>
                    {preview.table!.headers.map((_, cIdx) => (
                      <td key={cIdx}>{row[cIdx] || '—'}</td>
                    ))}
                  </tr>
                ))}
              </tbody>
            )}
          </table>
        </div>
      )}

      {preview.code && !preview.checklist && !preview.table && (
        <pre className="note-preview-code">
          <code>{preview.code.lines.join('\n')}</code>
        </pre>
      )}

      {preview.list && !preview.checklist && !preview.table && !preview.code && (
        preview.list.ordered ? (
          <ol className="note-preview-list">
            {preview.list.items.slice(0, 3).map((item, idx) => (
              <li key={idx}>{item}</li>
            ))}
          </ol>
        ) : (
          <ul className="note-preview-list">
            {preview.list.items.slice(0, 3).map((item, idx) => (
              <li key={idx}>{item}</li>
            ))}
          </ul>
        )
      )}

      {!preview.checklist && !preview.table && !preview.code && !preview.list && preview.excerptLines.length > 0 && (
        <p className="note-preview-prose">
          {preview.excerptLines.slice(0, 3).map((segments, lineIdx) => (
            <React.Fragment key={lineIdx}>
              {lineIdx > 0 && <br />}
              {renderInlineSegments(segments)}
            </React.Fragment>
          ))}
        </p>
      )}

      {preview.links.length > 0 && (preview.kind === 'link' || preview.excerptLines.length <= 1) && (
        <div className="note-preview-link-chip" title={preview.links[0].url}>
          <ExternalLink size={12} style={{ flexShrink: 0 }} aria-hidden="true" />
          <span className="note-preview-link-domain">
            {preview.links[0].label !== preview.links[0].domain
              ? `${preview.links[0].label} · ${preview.links[0].domain}`
              : preview.links[0].domain}
          </span>
        </div>
      )}

      {preview.attachmentCount > 0 && !safeThumbUrl && (
        <div style={{ display: 'inline-flex', alignItems: 'center', gap: '6px', fontSize: '0.78rem', color: 'var(--text-secondary)' }}>
          <File size={12} aria-hidden="true" />
          <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
            {preview.attachments[0]?.name || `${preview.attachmentCount} attachment${preview.attachmentCount === 1 ? '' : 's'}`}
          </span>
        </div>
      )}
    </div>
  );
}
