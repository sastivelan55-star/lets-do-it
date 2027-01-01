import { useEffect, useState } from 'react';
import { ExternalLink, Globe, Play, Video } from 'lucide-react';
import type { ResolvedMediaItem } from '../../../utils/mediaPreviewResolver';
import { fetchExternalLinkPreview } from '../../../utils/mediaPreviewQueue';
import type { LinkPreviewResponse } from '../../../../api/link-preview';
import { useNoteMediaContext } from './NoteMediaContext';

interface WebsiteAndVideoPreviewProps {
  item: ResolvedMediaItem;
  isPrivate?: boolean;
  visible: boolean;
  extraLinksCount?: number;
  compact?: boolean;
}

export default function WebsiteAndVideoPreview({
  item,
  isPrivate,
  visible,
  extraLinksCount = 0,
  compact = false,
}: WebsiteAndVideoPreviewProps) {
  const { externalLinkPreviewsEnabled } = useNoteMediaContext();
  const [meta, setMeta] = useState<LinkPreviewResponse | null>(null);
  const [playerActive, setPlayerActive] = useState(false);

  const safeUrl = item.url || '';
  const domain = item.domain || item.name;

  useEffect(() => {
    if (!visible || !safeUrl || isPrivate || !externalLinkPreviewsEnabled) return;
    if (compact) return;

    const controller = new AbortController();
    let active = true;
    fetchExternalLinkPreview(safeUrl, {
      isPrivate,
      enabled: externalLinkPreviewsEnabled,
      signal: controller.signal,
    }).then((res) => {
      if (active) setMeta(res);
    });
    return () => {
      active = false;
      controller.abort();
    };
  }, [visible, safeUrl, isPrivate, externalLinkPreviewsEnabled, compact]);

  if (compact) {
    return (
      <div className="note-preview-meta-strip">
        <a
          href={safeUrl}
          target="_blank"
          rel="noopener noreferrer"
          className="note-preview-link-chip"
          onClick={(e) => e.stopPropagation()}
        >
          <ExternalLink size={11} aria-hidden="true" />
          <span className="note-preview-link-domain">{meta?.title || domain}</span>
        </a>
      </div>
    );
  }

  // Video link card (YouTube / Shorts / Playlist / Vimeo)
  if (item.kind === 'video-link') {
    const thumb = meta?.image || item.thumbnailUrl;
    const title = meta?.title || item.name || 'External Video';
    const embedUrl =
      item.provider === 'youtube' && item.videoId
        ? `https://www.youtube-nocookie.com/embed/${encodeURIComponent(item.videoId)}?rel=0&autoplay=1`
        : undefined;

    return (
      <div className="note-link-rich-card" onClick={(e) => e.stopPropagation()}>
        {playerActive && embedUrl ? (
          <div className="note-video-embed-wrap">
            <iframe
              src={embedUrl}
              title={title}
              className="note-video-embed-frame"
              allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
              allowFullScreen
            />
          </div>
        ) : (
          thumb &&
          externalLinkPreviewsEnabled &&
          !isPrivate && (
            <div
              className="note-video-poster-wrap"
              role={embedUrl ? 'button' : undefined}
              tabIndex={embedUrl ? 0 : undefined}
              aria-label={embedUrl ? `Play ${title}` : undefined}
              onClick={(e) => {
                e.stopPropagation();
                if (embedUrl) {
                  setPlayerActive(true);
                } else if (safeUrl) {
                  window.open(safeUrl, '_blank', 'noopener,noreferrer');
                }
              }}
              onKeyDown={(e) => {
                if ((e.key === 'Enter' || e.key === ' ') && embedUrl) {
                  e.preventDefault();
                  e.stopPropagation();
                  setPlayerActive(true);
                }
              }}
            >
              <img src={thumb} alt={title} className="note-media-img is-cover" loading="lazy" />
              <span className="note-video-play-badge" aria-hidden="true">
                <Play size={14} fill="currentColor" />
              </span>
              {item.isShorts && <span className="note-doc-kind-badge">SHORTS</span>}
              {item.playlistId && !item.videoId && <span className="note-doc-kind-badge">PLAYLIST</span>}
            </div>
          )
        )}

        <div className="note-link-rich-body">
          <div className="note-link-domain-row">
            <Video size={12} aria-hidden="true" />
            <span className="note-preview-link-domain">{domain}</span>
            {meta?.authorName && <span className="note-preview-more">· {meta.authorName}</span>}
          </div>
          <div className="note-link-title">{title}</div>
          <div className="note-link-actions-row">
            {embedUrl && !playerActive && (
              <button
                type="button"
                className="note-media-mini-action"
                onClick={(e) => {
                  e.stopPropagation();
                  setPlayerActive(true);
                }}
              >
                <Play size={11} aria-hidden="true" />
                <span>Play</span>
              </button>
            )}
            <a
              href={safeUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="note-preview-link-chip"
              onClick={(e) => e.stopPropagation()}
            >
              <ExternalLink size={11} aria-hidden="true" />
              <span>Open Link</span>
            </a>
          </div>
        </div>
      </div>
    );
  }

  // Standard Website Rich Link Card with safe fallback
  const hasRichMeta = Boolean(meta?.ok && (meta.title || meta.description || meta.image));
  return (
    <div className="note-link-rich-card" onClick={(e) => e.stopPropagation()}>
      {hasRichMeta && meta?.image && externalLinkPreviewsEnabled && !isPrivate && (
        <div className="note-link-hero-wrap">
          <img src={meta.image} alt="" className="note-media-img is-cover" loading="lazy" />
        </div>
      )}
      <div className="note-link-rich-body">
        <div className="note-link-domain-row">
          {meta?.favicon && externalLinkPreviewsEnabled && !isPrivate ? (
            <img src={meta.favicon} alt="" className="note-link-favicon" loading="lazy" />
          ) : (
            <Globe size={12} aria-hidden="true" />
          )}
          <span className="note-preview-link-domain">{meta?.siteName || domain}</span>
        </div>
        {(meta?.title || item.name !== domain) && (
          <div className="note-link-title">{meta?.title || item.name}</div>
        )}
        {meta?.description && <p className="note-link-desc">{meta.description}</p>}
        <div className="note-link-actions-row">
          <a
            href={safeUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="note-preview-link-chip"
            onClick={(e) => e.stopPropagation()}
            title={safeUrl}
          >
            <ExternalLink size={11} aria-hidden="true" style={{ flexShrink: 0 }} />
            <span className="note-preview-link-domain">{domain}</span>
          </a>
          {extraLinksCount > 0 && (
            <span className="note-preview-more">+{extraLinksCount} more links</span>
          )}
        </div>
      </div>
    </div>
  );
}
