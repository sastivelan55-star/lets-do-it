import { useEffect, useState } from 'react';
import { Image as ImageIcon, RefreshCw } from 'lucide-react';
import type { Note } from '../../../types';
import type { ResolvedMediaItem } from '../../../utils/mediaPreviewResolver';
import { processMediaItemPreview, type GeneratedMediaPreview } from '../../../utils/mediaPreviewQueue';
import { useNoteMediaContext } from './NoteMediaContext';

interface ImageTileProps {
  item: ResolvedMediaItem;
  visible: boolean;
  isPrimary?: boolean;
  overlayCount?: number;
  compact?: boolean;
  onOpen: () => void;
}

function ImageTile({ item, visible, isPrimary, overlayCount, compact, onOpen }: ImageTileProps) {
  const { getDownloadUrl } = useNoteMediaContext();
  const [state, setState] = useState<GeneratedMediaPreview | null>(() =>
    item.thumbnailUrl ? { status: 'ready', objectUrl: item.thumbnailUrl } : null
  );
  const [imgBroken, setImgBroken] = useState(false);
  const [retryNonce, setRetryNonce] = useState(0);

  useEffect(() => {
    if (!visible) return;
    if (item.thumbnailUrl && retryNonce === 0) {
      setState({ status: 'ready', objectUrl: item.thumbnailUrl });
      return;
    }
    const controller = new AbortController();
    let active = true;
    processMediaItemPreview(item, {
      getDownloadUrl,
      signal: controller.signal,
      forceRetry: retryNonce > 0,
    }).then((res) => {
      if (active) {
        setImgBroken(false);
        setState(res);
      }
    });
    return () => {
      active = false;
      controller.abort();
    };
  }, [item, visible, retryNonce, getDownloadUrl]);

  const src = state?.objectUrl;
  const isError = imgBroken || state?.status === 'error';
  const fitClass = item.isDocumentLikeImage ? 'is-contain' : 'is-cover';

  return (
    <div
      className={`note-media-tile${isPrimary ? ' is-primary' : ''}${compact ? ' is-compact' : ''}`}
      onClick={(e) => {
        e.stopPropagation();
        onOpen();
      }}
      role="button"
      tabIndex={0}
      aria-label={`Preview image ${item.name}`}
      onKeyDown={(e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          e.stopPropagation();
          onOpen();
        }
      }}
    >
      {!state && !isError && <div className="note-media-shimmer" aria-hidden="true" />}

      {src && !isError && (
        <img
          src={src}
          alt={item.name}
          loading="lazy"
          decoding="async"
          className={`note-media-img ${fitClass}`}
          onError={() => setImgBroken(true)}
        />
      )}

      {isError && (
        <div className="note-media-fallback-tile">
          <ImageIcon size={16} aria-hidden="true" />
          <span className="note-media-fallback-name">{item.name}</span>
          <button
            type="button"
            className="note-media-retry-btn"
            onClick={(e) => {
              e.stopPropagation();
              setImgBroken(false);
              setRetryNonce((n) => n + 1);
            }}
          >
            <RefreshCw size={10} aria-hidden="true" />
            <span>Retry</span>
          </button>
        </div>
      )}

      {overlayCount !== undefined && overlayCount > 0 && (
        <div className="note-media-more-overlay">+{overlayCount} more</div>
      )}
    </div>
  );
}

interface ImageGalleryPreviewProps {
  note: Note;
  images: ResolvedMediaItem[];
  visible: boolean;
  compact?: boolean;
}

export default function ImageGalleryPreview({
  note,
  images,
  visible,
  compact = false,
}: ImageGalleryPreviewProps) {
  const { onOpenMediaLightbox } = useNoteMediaContext();

  if (images.length === 0) return null;

  const openAt = (index: number) => {
    onOpenMediaLightbox?.({ note, items: images, initialIndex: index });
  };

  if (compact) {
    return (
      <div className="note-media-compact-thumb-row">
        <ImageTile item={images[0]} visible={visible} compact onOpen={() => openAt(0)} />
        {images.length > 1 && (
          <span className="note-preview-more">+{images.length - 1} more images</span>
        )}
      </div>
    );
  }

  const displayed = images.slice(0, 4);
  const remaining = Math.max(0, images.length - 4);
  const countClass =
    displayed.length === 1
      ? 'count-1'
      : displayed.length === 2
        ? 'count-2'
        : displayed.length === 3
          ? 'count-3'
          : 'count-4';

  return (
    <div className={`note-media-gallery ${countClass}`} aria-label={`Gallery with ${images.length} images`}>
      {displayed.map((img, idx) => (
        <ImageTile
          key={img.id}
          item={img}
          visible={visible}
          isPrimary={displayed.length === 3 && idx === 0}
          overlayCount={idx === 3 && remaining > 0 ? remaining : undefined}
          onOpen={() => openAt(idx)}
        />
      ))}
    </div>
  );
}
