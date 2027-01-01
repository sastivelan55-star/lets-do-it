import React from 'react';
import {
  Check,
  ExternalLink,
  Lock,
  Paperclip,
} from 'lucide-react';
import type { Note } from '../../types';
import type {
  InlineSegment,
  NotePreviewBlockType,
  NotePreviewModel,
} from '../../utils/notePreview';
import MathFormulaPreview from './media/MathFormulaPreview';
import NoteMediaRenderer from './media/NoteMediaRenderer';

interface NoteCardPreviewProps {
  note?: Note;
  preview: NotePreviewModel;
  compact?: boolean;
}

function renderInlineSegments(segments: InlineSegment[]) {
  return segments.map((seg, idx) => {
    switch (seg.type) {
      case 'bold':
        return <strong key={idx}>{seg.text}</strong>;
      case 'italic':
        return <em key={idx}>{seg.text}</em>;
      case 'code':
        return (
          <code key={idx} className="note-inline-code">
            {seg.text}
          </code>
        );
      case 'math':
        return (
          <code key={idx} className="note-inline-math">
            {seg.text}
          </code>
        );
      case 'strike':
        return <s key={idx}>{seg.text}</s>;
      case 'link':
        return (
          <a
            key={idx}
            href={seg.href}
            target="_blank"
            rel="noopener noreferrer"
            className="note-inline-link"
            onClick={(e) => e.stopPropagation()}
          >
            {seg.text}
          </a>
        );
      default:
        return <React.Fragment key={idx}>{seg.text}</React.Fragment>;
    }
  });
}

function buildFallbackNote(preview: NotePreviewModel): Note {
  return {
    id: 'preview-note',
    title: preview.displayTitle,
    content: preview.plainSummary,
    attachments: preview.attachments,
    isPrivate: preview.isPrivate,
    createdAt: '',
    updatedAt: '',
  };
}

function renderBlock(
  blockType: NotePreviewBlockType,
  preview: NotePreviewModel,
  note: Note,
  keyPrefix: string,
  renderedMediaOnce: { current: boolean }
) {
  switch (blockType) {
    case 'checklist': {
      const checklist = preview.checklist;
      if (!checklist) return null;
      const pct = checklist.total > 0 ? Math.round((checklist.completed / checklist.total) * 100) : 0;
      return (
        <div key={keyPrefix} className="note-preview-block">
          <div className="note-preview-progress-row">
            <span>
              {checklist.completed}/{checklist.total} completed
            </span>
            <span>{pct}%</span>
          </div>
          <div className="note-preview-progress-track" aria-hidden="true">
            <div className="note-preview-progress-fill" style={{ width: `${pct}%` }} />
          </div>
          {checklist.items.map((item, idx) => (
            <div
              key={idx}
              className={`note-preview-check-item${item.checked ? ' is-checked' : ''}`}
              style={item.indent ? { paddingLeft: `${item.indent * 12}px` } : undefined}
            >
              <span className={`note-preview-checkbox${item.checked ? ' is-checked' : ''}`} aria-hidden="true">
                {item.checked && <Check size={9} strokeWidth={3} />}
              </span>
              <span className="note-preview-check-text">{item.text}</span>
            </div>
          ))}
          {typeof checklist.extraItems === 'number' && checklist.extraItems > 0 && (
            <span className="note-preview-more">+{checklist.extraItems} more items</span>
          )}
        </div>
      );
    }

    case 'table': {
      const table = preview.table;
      if (!table) return null;
      return (
        <div key={keyPrefix} className="note-preview-block">
          {table.displayMode === 'stacked' ? (
            <div className="note-preview-table-stacked">
              {table.rows.slice(0, 2).map((row, rIdx) => (
                <div key={rIdx} className="note-preview-stacked-row">
                  {table.headers.map((header, cIdx) => (
                    <div key={cIdx} className="note-preview-stacked-pair">
                      <span className="note-preview-stacked-key">{header}</span>
                      <span className="note-preview-stacked-val">{row[cIdx] ?? ''}</span>
                    </div>
                  ))}
                </div>
              ))}
            </div>
          ) : (
            <div className="note-preview-table-wrap">
              <table className="note-preview-table">
                <thead>
                  <tr>
                    {table.headers.map((header, idx) => (
                      <th key={idx}>{header}</th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {table.rows.map((row, rIdx) => (
                    <tr key={rIdx}>
                      {table.headers.map((_, cIdx) => (
                        <td key={cIdx}>{row[cIdx] ?? ''}</td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
          <div className="note-preview-meta-strip">
            {table.extraRows > 0 && <span className="note-preview-more">+{table.extraRows} more rows</span>}
            {table.extraCols > 0 && <span className="note-preview-more">+{table.extraCols} cols</span>}
            {table.tableCount > 1 && (
              <span className="note-preview-more">
                +{table.tableCount - 1} more {table.tableCount - 1 === 1 ? 'table' : 'tables'}
              </span>
            )}
          </div>
        </div>
      );
    }

    case 'code': {
      const code = preview.code;
      if (!code) return null;
      return (
        <div key={keyPrefix} className="note-preview-block">
          <div className="note-preview-code-header">
            <span className="note-preview-code-lang">{code.language || 'code'}</span>
            {code.totalLines > 4 && (
              <span className="note-preview-more">{code.totalLines} lines</span>
            )}
          </div>
          <pre className="note-preview-code">
            <code>
              {code.tokenizedLines && code.tokenizedLines.length > 0
                ? code.tokenizedLines.map((lineTokens, lIdx) => (
                    <div key={lIdx} className="note-preview-code-line">
                      {lineTokens.length > 0
                        ? lineTokens.map((tok, tIdx) => (
                            <span key={tIdx} className={`note-tok-${tok.type}`}>
                              {tok.text}
                            </span>
                          ))
                        : ' '}
                    </div>
                  ))
                : code.lines.join('\n')}
            </code>
          </pre>
        </div>
      );
    }

    case 'quote': {
      const quote = preview.quote;
      if (!quote) return null;
      return (
        <div key={keyPrefix} className="note-preview-quote">
          <p className="note-preview-quote-text">{quote.text}</p>
          {quote.attribution && <cite className="note-preview-quote-author">— {quote.attribution}</cite>}
        </div>
      );
    }

    case 'expense': {
      const expense = preview.expense;
      if (!expense) return null;
      return (
        <div key={keyPrefix} className="note-preview-block">
          <div className="note-preview-expense-rows">
            {expense.items.map((item, idx) => (
              <div key={idx} className="note-preview-expense-row">
                <span className="note-preview-expense-label">{item.label}</span>
                <span className="note-preview-expense-amount tabular-nums">{item.amountFormatted}</span>
              </div>
            ))}
          </div>
          <div className="note-preview-meta-strip">
            {expense.calculatedTotalFormatted && (
              <span className="note-preview-expense-total tabular-nums">
                Total: {expense.calculatedTotalFormatted}
              </span>
            )}
            {expense.extraItems > 0 && <span className="note-preview-more">+{expense.extraItems} more items</span>}
          </div>
        </div>
      );
    }

    case 'recipe': {
      const recipe = preview.recipe;
      if (!recipe) return null;
      return (
        <div key={keyPrefix} className="note-preview-block">
          <div className="note-preview-meta-strip">
            {recipe.prepTime && <span className="note-preview-chip">Time: {recipe.prepTime}</span>}
            {recipe.stepCount > 0 && <span className="note-preview-chip">{recipe.stepCount} steps</span>}
          </div>
          <ul className="note-preview-list">
            {recipe.ingredients.map((item, idx) => (
              <li key={idx}>{item}</li>
            ))}
          </ul>
          {recipe.extraIngredients > 0 && (
            <span className="note-preview-more">+{recipe.extraIngredients} more ingredients</span>
          )}
        </div>
      );
    }

    case 'meeting': {
      const meeting = preview.meeting;
      if (!meeting) return null;
      return (
        <div key={keyPrefix} className="note-preview-block">
          <div className="note-preview-meta-strip">
            {meeting.dateLabel && <span className="note-preview-chip">{meeting.dateLabel}</span>}
            {meeting.participantsCount && (
              <span className="note-preview-chip">{meeting.participantsCount} attendees</span>
            )}
            {meeting.actionItemsCount > 0 && (
              <span className="note-preview-chip">
                {meeting.openActionCount}/{meeting.actionItemsCount} actions
              </span>
            )}
          </div>
          {meeting.agendaOrHighlights.length > 0 && (
            <ul className="note-preview-list">
              {meeting.agendaOrHighlights.map((item, idx) => (
                <li key={idx}>{item}</li>
              ))}
            </ul>
          )}
        </div>
      );
    }

    case 'itinerary': {
      const itinerary = preview.itinerary;
      if (!itinerary) return null;
      return (
        <div key={keyPrefix} className="note-preview-block">
          <div className="note-preview-itinerary">
            {itinerary.days.map((day, idx) => (
              <div key={idx} className="note-preview-itinerary-row">
                <span className="note-preview-chip">{day.dayLabel}</span>
                {day.highlights.length > 0 && (
                  <span className="note-preview-itinerary-text">{day.highlights.join(' · ')}</span>
                )}
              </div>
            ))}
          </div>
          {itinerary.extraDays > 0 && <span className="note-preview-more">+{itinerary.extraDays} more days</span>}
        </div>
      );
    }

    case 'shopping': {
      const shopping = preview.shopping;
      if (!shopping) return null;
      return (
        <div key={keyPrefix} className="note-preview-block">
          <ul className="note-preview-list">
            {shopping.items.map((item, idx) => (
              <li key={idx}>{item}</li>
            ))}
          </ul>
          {shopping.extraItems > 0 && <span className="note-preview-more">+{shopping.extraItems} more items</span>}
        </div>
      );
    }

    case 'list': {
      const list = preview.list;
      if (!list) return null;
      const ListTag = list.ordered ? 'ol' : 'ul';
      return (
        <div key={keyPrefix} className="note-preview-block">
          <ListTag className="note-preview-list">
            {list.items.map((item, idx) => {
              const indent = list.indents?.[idx] ?? 0;
              return (
                <li key={idx} style={indent > 0 ? { marginLeft: `${indent * 12}px` } : undefined}>
                  {item}
                </li>
              );
            })}
          </ListTag>
          {list.extraItems > 0 && <span className="note-preview-more">+{list.extraItems} more items</span>}
        </div>
      );
    }

    case 'study': {
      const study = preview.study;
      if (!study) return null;
      return (
        <div key={keyPrefix} className="note-preview-block">
          {study.headings.length > 0 && (
            <div className="note-preview-meta-strip">
              {study.headings.map((h, idx) => (
                <span key={idx} className="note-preview-chip">
                  {h}
                </span>
              ))}
            </div>
          )}
          {study.mathExpressions.length > 0 && (
            <MathFormulaPreview expressions={study.mathExpressions.slice(0, 1)} />
          )}
          {study.keyPoints.length > 0 ? (
            <ul className="note-preview-list">
              {study.keyPoints.map((pt, idx) => (
                <li key={idx}>{pt}</li>
              ))}
            </ul>
          ) : (
            preview.excerptLines.slice(0, 3).map((line, idx) => (
              <p key={idx} className="note-preview-text">
                {renderInlineSegments(line)}
              </p>
            ))
          )}
        </div>
      );
    }

    case 'journal': {
      const journal = preview.journal;
      if (!journal) return null;
      return (
        <div key={keyPrefix} className="note-preview-block">
          {journal.entryDateLabel && <span className="note-preview-chip">{journal.entryDateLabel}</span>}
          {journal.paragraphs.map((line, idx) => (
            <p key={idx} className="note-preview-text">
              {renderInlineSegments(line)}
            </p>
          ))}
        </div>
      );
    }

    case 'math': {
      const math = preview.math;
      if (!math) return null;
      return (
        <MathFormulaPreview
          key={keyPrefix}
          expressions={math.expressions}
          extraExpressions={math.extraExpressions}
        />
      );
    }

    case 'prose': {
      if (preview.excerptLines.length === 0) return null;
      return (
        <div key={keyPrefix} className="note-preview-block">
          {preview.excerptLines.slice(0, 3).map((line, idx) => (
            <p key={idx} className="note-preview-text">
              {renderInlineSegments(line)}
            </p>
          ))}
        </div>
      );
    }

    case 'link': {
      if (preview.media && preview.media.totalMediaCount > 0) {
        if (renderedMediaOnce.current) return null;
        renderedMediaOnce.current = true;
        return (
          <NoteMediaRenderer
            key={keyPrefix}
            note={note}
            media={preview.media}
            extraLinksCount={preview.extraLinksCount}
          />
        );
      }
      const link = preview.links[0];
      if (!link) return null;
      return (
        <div key={keyPrefix} className="note-preview-meta-strip">
          <a
            href={link.url}
            target="_blank"
            rel="noopener noreferrer"
            className="note-preview-link-chip"
            onClick={(e) => e.stopPropagation()}
            title={link.url}
          >
            <ExternalLink size={11} aria-hidden="true" style={{ flexShrink: 0 }} />
            <span className="note-preview-link-domain">{link.label || link.domain}</span>
          </a>
          {preview.extraLinksCount > 0 && (
            <span className="note-preview-more">+{preview.extraLinksCount} more links</span>
          )}
        </div>
      );
    }

    case 'attachment': {
      if (preview.media && preview.media.totalMediaCount > 0) {
        if (renderedMediaOnce.current) return null;
        renderedMediaOnce.current = true;
        return (
          <NoteMediaRenderer
            key={keyPrefix}
            note={note}
            media={preview.media}
            extraLinksCount={preview.extraLinksCount}
          />
        );
      }
      const summary = preview.attachmentSummary;
      if (!summary && preview.attachmentCount === 0) return null;
      return (
        <div key={keyPrefix} className="note-preview-thumb-strip">
          {summary?.primaryThumbnailUrl && (
            <img
              src={summary.primaryThumbnailUrl}
              alt=""
              className="note-preview-thumb"
              loading="lazy"
            />
          )}
          <div className="note-preview-meta-strip">
            {summary?.primaryName && (
              <span className="note-preview-chip" title={summary.primaryName}>
                <Paperclip size={11} aria-hidden="true" />
                <span className="note-preview-link-domain">{summary.primaryName}</span>
              </span>
            )}
          </div>
        </div>
      );
    }

    default:
      return null;
  }
}

export default function NoteCardPreview({ note, preview, compact = false }: NoteCardPreviewProps) {
  const effectiveNote = note || buildFallbackNote(preview);

  if (preview.isPrivate) {
    return (
      <div className="note-preview-body">
        <div className="note-preview-private">
          <Lock size={13} aria-hidden="true" />
          <span>Private note — open to view</span>
        </div>
      </div>
    );
  }

  if (preview.isEmpty) {
    return (
      <div className="note-preview-body">
        <p className="note-preview-empty">Empty note</p>
      </div>
    );
  }

  if (compact) {
    if (preview.media && preview.media.totalMediaCount > 0) {
      return (
        <div className="note-preview-body" style={{ gap: '0.25rem' }}>
          <NoteMediaRenderer note={effectiveNote} media={preview.media} compact />
        </div>
      );
    }
    if (preview.checklist) {
      return (
        <div className="note-preview-body" style={{ gap: '0.25rem' }}>
          <span className="note-preview-more" style={{ fontStyle: 'normal', color: 'var(--text-secondary)' }}>
            {preview.checklist.completed}/{preview.checklist.total} completed
            {preview.checklist.items[0] ? ` · ${preview.checklist.items[0].text}` : ''}
          </span>
        </div>
      );
    }
    if (preview.expense?.calculatedTotalFormatted) {
      return (
        <div className="note-preview-body">
          <span className="note-preview-more" style={{ fontStyle: 'normal', color: 'var(--text-secondary)' }}>
            {preview.expense.items.length} expenses · Total {preview.expense.calculatedTotalFormatted}
          </span>
        </div>
      );
    }
    if (preview.plainSummary) {
      return (
        <div className="note-preview-body">
          <p className="note-preview-text" style={{ WebkitLineClamp: 1 }}>
            {preview.plainSummary}
          </p>
        </div>
      );
    }
    if (preview.links[0]) {
      return (
        <div className="note-preview-body">
          <span className="note-preview-link-domain" style={{ fontSize: '0.8rem', color: 'var(--accent)' }}>
            {preview.links[0].domain}
          </span>
        </div>
      );
    }
  }

  // Decide up to 2 blocks to display cleanly without clutter.
  // When attachments/images exist alongside structured text, surface primary media + 1 supporting block.
  const hasRichAttachmentMedia = Boolean(
    preview.media &&
      (preview.media.images.length > 0 ||
        preview.media.pdfs.length > 0 ||
        preview.media.presentations.length > 0 ||
        preview.media.spreadsheets.length > 0 ||
        preview.media.documents.length > 0 ||
        preview.media.audios.length > 0 ||
        preview.media.videos.length > 0 ||
        preview.media.videoLinks.length > 0 ||
        preview.media.unsupported.length > 0)
  );

  const blocksToRender: NotePreviewBlockType[] = [];
  if (hasRichAttachmentMedia && preview.orderedBlocks.includes('attachment')) {
    blocksToRender.push('attachment');
    for (const b of preview.orderedBlocks) {
      if (blocksToRender.length >= 2) break;
      if (b === 'attachment' || b === 'link') continue;
      blocksToRender.push(b);
    }
  } else {
    for (const b of preview.orderedBlocks) {
      if (blocksToRender.length >= 2) break;
      if (
        b === 'prose' &&
        blocksToRender.some((existing) =>
          ['recipe', 'meeting', 'itinerary', 'expense', 'study', 'journal'].includes(existing)
        )
      ) {
        continue;
      }
      blocksToRender.push(b);
    }

    if (
      preview.links.length > 0 &&
      !blocksToRender.includes('link') &&
      blocksToRender.length === 1 &&
      preview.kind !== 'link'
    ) {
      blocksToRender.push('link');
    }
  }

  const remainingSections = Math.max(0, preview.orderedBlocks.length - blocksToRender.length);
  const renderedMediaOnce = { current: false };

  return (
    <div className="note-preview-body">
      {blocksToRender.map((blockType, idx) =>
        renderBlock(blockType, preview, effectiveNote, `${blockType}-${idx}`, renderedMediaOnce)
      )}

      {remainingSections > 0 && (
        <span className="note-preview-more">
          +{remainingSections} additional {remainingSections === 1 ? 'section' : 'sections'}
        </span>
      )}
    </div>
  );
}
