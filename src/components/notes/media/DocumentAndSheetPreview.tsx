import React, { useEffect, useState } from 'react';
import {
  Download,
  File,
  FileSpreadsheet,
  FileText,
  Film,
  Lock,
  Play,
  Presentation,
  RefreshCw,
} from 'lucide-react';
import type { Note } from '../../../types';
import type { ResolvedMediaItem } from '../../../utils/mediaPreviewResolver';
import {
  processMediaItemPreview,
  resolveItemBlob,
  type GeneratedMediaPreview,
} from '../../../utils/mediaPreviewQueue';
import { formatFileSize } from '../../../services/uploadService';
import { triggerBlobDownload } from '../../../services/noteMediaStorage';
import { useNoteMediaContext } from './NoteMediaContext';

interface DocumentAndSheetPreviewProps {
  note: Note;
  item: ResolvedMediaItem;
  visible: boolean;
  compact?: boolean;
}

function formatDuration(sec?: number): string {
  if (sec === undefined || !Number.isFinite(sec) || sec <= 0) return '';
  const total = Math.floor(sec);
  const mins = Math.floor(total / 60);
  const secs = total % 60;
  return `${mins}:${String(secs).padStart(2, '0')}`;
}

export default function DocumentAndSheetPreview({
  note,
  item,
  visible,
  compact = false,
}: DocumentAndSheetPreviewProps) {
  const { getDownloadUrl, onOpenMediaLightbox } = useNoteMediaContext();
  const [preview, setPreview] = useState<GeneratedMediaPreview | null>(() =>
    item.thumbnailUrl ? { status: 'ready', objectUrl: item.thumbnailUrl } : null
  );
  const [retryNonce, setRetryNonce] = useState(0);

  useEffect(() => {
    if (!visible) return;
    const needsProcessing =
      item.kind === 'pdf' ||
      item.kind === 'presentation' ||
      item.kind === 'spreadsheet' ||
      item.kind === 'document' ||
      item.kind === 'video';
    if (!needsProcessing) return;

    const controller = new AbortController();
    let active = true;
    processMediaItemPreview(item, {
      getDownloadUrl,
      signal: controller.signal,
      forceRetry: retryNonce > 0,
    }).then((res) => {
      if (active) setPreview(res);
    });
    return () => {
      active = false;
      controller.abort();
    };
  }, [item, visible, retryNonce, getDownloadUrl]);

  const handleOpen = (e: React.MouseEvent) => {
    e.stopPropagation();
    onOpenMediaLightbox?.({ note, items: [item], initialIndex: 0 });
  };

  const handleDownload = async (e: React.MouseEvent) => {
    e.stopPropagation();
    const res = await resolveItemBlob(item, getDownloadUrl);
    if (res.blob) {
      triggerBlobDownload(res.blob, item.name);
    } else if (res.directUrl) {
      window.open(res.directUrl, '_blank', 'noopener,noreferrer');
    }
  };

  const sizeLabel = item.size ? formatFileSize(item.size) : undefined;
  const pagesLabel =
    (preview?.pageCount ?? item.pageCount)
      ? `${preview?.pageCount ?? item.pageCount} pages`
      : undefined;
  const slidesLabel =
    (preview?.slideCount ?? item.slideCount)
      ? `${preview?.slideCount ?? item.slideCount} slides`
      : undefined;

  if (compact) {
    return (
      <div
        className="note-doc-compact-row"
        onClick={handleOpen}
        role="button"
        tabIndex={0}
        onKeyDown={(e) => {
          if (e.key === 'Enter' || e.key === ' ') {
            e.preventDefault();
            e.stopPropagation();
            onOpenMediaLightbox?.({ note, items: [item], initialIndex: 0 });
          }
        }}
      >
        <span className="note-doc-compact-icon">
          {item.kind === 'video' ? (
            <Film size={13} aria-hidden="true" />
          ) : item.kind === 'spreadsheet' ? (
            <FileSpreadsheet size={13} aria-hidden="true" />
          ) : item.kind === 'presentation' ? (
            <Presentation size={13} aria-hidden="true" />
          ) : (
            <FileText size={13} aria-hidden="true" />
          )}
        </span>
        <span className="note-doc-compact-name">{item.name}</span>
        {pagesLabel && <span className="note-preview-chip">{pagesLabel}</span>}
        {slidesLabel && <span className="note-preview-chip">{slidesLabel}</span>}
      </div>
    );
  }

  // Local Video Attachment Card
  if (item.kind === 'video') {
    const dur = formatDuration(preview?.durationSec ?? item.durationSec);
    return (
      <div className="note-video-card" onClick={handleOpen} role="button" tabIndex={0}>
        <div className="note-video-poster-wrap">
          {preview?.objectUrl ? (
            <img
              src={preview.objectUrl}
              alt={item.name}
              className="note-media-img is-cover"
              loading="lazy"
            />
          ) : (
            <div className="note-video-placeholder">
              <Film size={22} aria-hidden="true" />
              {preview?.status === 'error' && (
                <span className="note-media-error-hint">{preview.errorMessage || 'Video preview unavailable'}</span>
              )}
            </div>
          )}
          <span className="note-video-play-badge" aria-hidden="true">
            <Play size={14} fill="currentColor" />
          </span>
          {dur && <span className="note-video-duration tabular-nums">{dur}</span>}
        </div>
        <div className="note-doc-footer-bar">
          <span className="note-doc-filename" title={item.name}>
            {item.name}
          </span>
          <div className="note-doc-meta-right">
            {item.extension && <span className="note-preview-chip">{item.extension.toUpperCase()}</span>}
            {sizeLabel && <span className="note-preview-more">{sizeLabel}</span>}
          </div>
        </div>
      </div>
    );
  }

  // Spreadsheet Preview (CSV / XLSX)
  if (item.kind === 'spreadsheet') {
    return (
      <div className="note-doc-card" onClick={handleOpen} role="button" tabIndex={0}>
        <div className="note-doc-header-bar">
          <div className="note-doc-title-row">
            <FileSpreadsheet size={14} aria-hidden="true" />
            <span className="note-doc-filename" title={item.name}>
              {item.name}
            </span>
          </div>
          <div className="note-doc-meta-right">
            {preview?.sheetName && <span className="note-preview-chip">{preview.sheetName}</span>}
            {preview?.sheetCount && preview.sheetCount > 1 && (
              <span className="note-preview-chip">{preview.sheetCount} sheets</span>
            )}
          </div>
        </div>

        {preview?.headers && preview.headers.length > 0 && (
          <div className="note-preview-table-wrap">
            <table className="note-preview-table">
              <thead>
                <tr>
                  {preview.headers.map((h, i) => (
                    <th key={i}>{h || `Col ${i + 1}`}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {(preview.rows || []).map((row, rIdx) => (
                  <tr key={rIdx}>
                    {preview.headers!.map((_, cIdx) => (
                      <td key={cIdx}>{row[cIdx] ?? ''}</td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        <div className="note-doc-footer-bar">
          {preview?.extraRows && preview.extraRows > 0 ? (
            <span className="note-preview-more">+{preview.extraRows} more rows</span>
          ) : (
            <span className="note-preview-more">{sizeLabel || 'Spreadsheet'}</span>
          )}
          <button
            type="button"
            className="note-media-mini-action"
            onClick={handleDownload}
            aria-label={`Download ${item.name}`}
          >
            <Download size={12} aria-hidden="true" />
            <span>Download</span>
          </button>
        </div>
      </div>
    );
  }

  // PDF, Presentation (PPT/PPTX), Document (DOCX/TXT/MD/RTF), Unsupported
  return (
    <div className="note-doc-card" onClick={handleOpen} role="button" tabIndex={0}>
      {preview?.objectUrl && (
        <div className="note-doc-thumb-wrap">
          <img
            src={preview.objectUrl}
            alt={`Preview of ${item.name}`}
            className="note-media-img is-contain"
            loading="lazy"
          />
          {item.kind === 'pdf' && <span className="note-doc-kind-badge">PDF</span>}
          {item.kind === 'presentation' && (
            <span className="note-doc-kind-badge">{item.extension?.toUpperCase() || 'PPT'}</span>
          )}
        </div>
      )}

      <div className="note-doc-header-bar">
        <div className="note-doc-title-row">
          {preview?.status === 'password_required' ? (
            <Lock size={14} aria-hidden="true" />
          ) : item.kind === 'presentation' ? (
            <Presentation size={14} aria-hidden="true" />
          ) : item.kind === 'document' ? (
            <FileText size={14} aria-hidden="true" />
          ) : (
            <File size={14} aria-hidden="true" />
          )}
          <span className="note-doc-filename" title={item.name}>
            {item.name}
          </span>
        </div>

        <button
          type="button"
          className="note-media-mini-action"
          onClick={handleDownload}
          aria-label={`Download ${item.name}`}
        >
          <Download size={12} aria-hidden="true" />
        </button>
      </div>

      {preview?.textSnippet && (
        <p className="note-doc-snippet">{preview.textSnippet}</p>
      )}

      {preview?.status === 'error' && (
        <div className="note-media-inline-error">
          <span>{preview.errorMessage}</span>
          <button
            type="button"
            className="note-media-retry-btn"
            onClick={(e) => {
              e.stopPropagation();
              setRetryNonce((n) => n + 1);
            }}
          >
            <RefreshCw size={10} aria-hidden="true" />
            <span>Retry</span>
          </button>
        </div>
      )}

      <div className="note-doc-footer-bar">
        <div className="note-doc-meta-right">
          <span className="note-preview-chip">
            {item.extension ? item.extension.toUpperCase() : item.kind.toUpperCase()}
          </span>
          {pagesLabel && <span className="note-preview-chip">{pagesLabel}</span>}
          {slidesLabel && <span className="note-preview-chip">{slidesLabel}</span>}
          {sizeLabel && <span className="note-preview-more">{sizeLabel}</span>}
        </div>
        {preview?.status === 'password_required' && (
          <span className="note-preview-more">Protected</span>
        )}
      </div>
    </div>
  );
}
