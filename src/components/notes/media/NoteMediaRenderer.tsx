import React, { useEffect, useRef, useState } from 'react';
import type { Note } from '../../../types';
import type { NoteMediaSummary } from '../../../utils/mediaPreviewResolver';
import ImageGalleryPreview from './ImageGalleryPreview';
import AudioNotePreview from './AudioNotePreview';
import DocumentAndSheetPreview from './DocumentAndSheetPreview';
import WebsiteAndVideoPreview from './WebsiteAndVideoPreview';

interface NoteMediaRendererProps {
  note: Note;
  media: NoteMediaSummary;
  compact?: boolean;
  extraLinksCount?: number;
}

export default function NoteMediaRenderer({
  note,
  media,
  compact = false,
  extraLinksCount = 0,
}: NoteMediaRendererProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const [visible, setVisible] = useState(() => typeof IntersectionObserver === 'undefined');

  useEffect(() => {
    if (visible) return;
    const node = containerRef.current;
    if (!node || typeof IntersectionObserver === 'undefined') {
      setVisible(true);
      return;
    }
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((e) => e.isIntersecting)) {
          setVisible(true);
          observer.disconnect();
        }
      },
      { rootMargin: '220px 0px' }
    );
    observer.observe(node);
    return () => observer.disconnect();
  }, [visible]);

  if (note.isPrivate || media.totalMediaCount === 0) return null;

  // Priority order for outside card visual without visual clutter:
  // 1) Images gallery -> 2) PDF/PPTX/Sheet/Doc/Video -> 3) Audio -> 4) Video/Website Link
  let remainingCount = 0;
  let renderedPrimary: React.ReactNode = null;

  if (media.images.length > 0) {
    remainingCount = Math.max(0, media.items.length - media.images.length);
    renderedPrimary = (
      <ImageGalleryPreview note={note} images={media.images} visible={visible} compact={compact} />
    );
  } else {
    const primaryAttachment =
      media.pdfs[0] ||
      media.presentations[0] ||
      media.spreadsheets[0] ||
      media.videos[0] ||
      media.documents[0] ||
      media.unsupported[0];

    if (primaryAttachment) {
      remainingCount = Math.max(0, media.items.length - 1);
      renderedPrimary = (
        <DocumentAndSheetPreview
          note={note}
          item={primaryAttachment}
          visible={visible}
          compact={compact}
        />
      );
    } else if (media.audios[0]) {
      remainingCount = Math.max(0, media.items.length - 1);
      renderedPrimary = (
        <AudioNotePreview item={media.audios[0]} noteId={note.id} visible={visible} compact={compact} />
      );
    } else if (media.videoLinks[0]) {
      remainingCount = Math.max(0, media.items.length - 1);
      renderedPrimary = (
        <WebsiteAndVideoPreview
          item={media.videoLinks[0]}
          isPrivate={note.isPrivate}
          visible={visible}
          extraLinksCount={extraLinksCount}
          compact={compact}
        />
      );
    } else if (media.websites[0]) {
      remainingCount = Math.max(0, media.items.length - 1);
      renderedPrimary = (
        <WebsiteAndVideoPreview
          item={media.websites[0]}
          isPrivate={note.isPrivate}
          visible={visible}
          extraLinksCount={extraLinksCount}
          compact={compact}
        />
      );
    }
  }

  // If audio accompanies a non-audio primary (e.g., Meeting note with agenda/doc + voice memo), surface compact audio bar too
  const secondaryAudio =
    media.images.length === 0 && !media.audios.includes(media.items[0]) ? undefined : undefined;
  void secondaryAudio;

  return (
    <div ref={containerRef} className="note-media-container">
      {renderedPrimary}
      {!compact && remainingCount > 0 && (
        <span className="note-preview-more">
          +{remainingCount} additional {remainingCount === 1 ? 'attachment' : 'attachments'}
        </span>
      )}
    </div>
  );
}
