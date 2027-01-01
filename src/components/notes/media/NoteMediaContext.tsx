import React, { createContext, useContext } from 'react';
import type { Note } from '../../../types';
import type { ResolvedMediaItem } from '../../../utils/mediaPreviewResolver';
import { getExternalLinkPreviewsEnabled } from '../../../utils/mediaPreviewResolver';

export interface MediaLightboxRequest {
  note: Note;
  items: ResolvedMediaItem[];
  initialIndex: number;
}

export interface NoteMediaContextValue {
  getDownloadUrl?: (filePath: string) => Promise<string>;
  externalLinkPreviewsEnabled: boolean;
  onOpenMediaLightbox?: (request: MediaLightboxRequest) => void;
}

const NoteMediaContext = createContext<NoteMediaContextValue>({
  externalLinkPreviewsEnabled: true,
});

export function NoteMediaProvider({
  value,
  children,
}: {
  value: NoteMediaContextValue;
  children: React.ReactNode;
}) {
  return <NoteMediaContext.Provider value={value}>{children}</NoteMediaContext.Provider>;
}

export function useNoteMediaContext(): NoteMediaContextValue {
  const ctx = useContext(NoteMediaContext);
  return {
    getDownloadUrl: ctx.getDownloadUrl,
    externalLinkPreviewsEnabled: ctx.externalLinkPreviewsEnabled ?? getExternalLinkPreviewsEnabled(),
    onOpenMediaLightbox: ctx.onOpenMediaLightbox,
  };
}
