import type { Note, NoteAttachmentMeta, NoteAttachmentSource } from '../types';
import { sanitizeExternalUrl } from './urlSanitizer';

export type ResolvedMediaKind =
  | 'image'
  | 'pdf'
  | 'presentation'
  | 'spreadsheet'
  | 'document'
  | 'audio'
  | 'video'
  | 'video-link'
  | 'website'
  | 'unsupported';

export interface ResolvedMediaItem {
  id: string;
  name: string;
  kind: ResolvedMediaKind;
  source: NoteAttachmentSource;
  mimeType: string;
  extension: string;
  size?: number;
  url?: string;
  thumbnailUrl?: string;
  vaultId?: string;
  filePath?: string;
  localKey?: string;
  durationSec?: number;
  pageCount?: number;
  slideCount?: number;
  sheetCount?: number;
  width?: number;
  height?: number;
  isDocumentLikeImage?: boolean;
  provider?: 'youtube' | 'vimeo' | 'website';
  videoId?: string;
  playlistId?: string;
  isShorts?: boolean;
  domain?: string;
  revisionKey: string;
}

export interface NoteMediaSummary {
  items: ResolvedMediaItem[];
  images: ResolvedMediaItem[];
  videos: ResolvedMediaItem[];
  videoLinks: ResolvedMediaItem[];
  pdfs: ResolvedMediaItem[];
  presentations: ResolvedMediaItem[];
  spreadsheets: ResolvedMediaItem[];
  documents: ResolvedMediaItem[];
  audios: ResolvedMediaItem[];
  websites: ResolvedMediaItem[];
  unsupported: ResolvedMediaItem[];
  totalMediaCount: number;
}

const EXTERNAL_PREVIEW_PREF_KEY = 'lifeos.notes.external_link_previews.v1';
let memoryExternalLinkPreviewsEnabled = true;

export function getExternalLinkPreviewsEnabled(): boolean {
  if (typeof window === 'undefined' || !('localStorage' in window)) {
    return memoryExternalLinkPreviewsEnabled;
  }
  try {
    const raw = window.localStorage.getItem(EXTERNAL_PREVIEW_PREF_KEY);
    return raw === null ? memoryExternalLinkPreviewsEnabled : raw !== 'false';
  } catch {
    return memoryExternalLinkPreviewsEnabled;
  }
}

export function setExternalLinkPreviewsEnabled(enabled: boolean): void {
  memoryExternalLinkPreviewsEnabled = enabled;
  if (typeof window === 'undefined' || !('localStorage' in window)) return;
  try {
    window.localStorage.setItem(EXTERNAL_PREVIEW_PREF_KEY, enabled ? 'true' : 'false');
    window.dispatchEvent(new CustomEvent('lifeos:external-preview-pref', { detail: { enabled } }));
  } catch {
    // ignore preference storage error
  }
}

const DOCUMENT_IMAGE_HINT_REGEX =
  /\b(screenshot|screen[\s_-]?shot|img_\d{4}.*scan|scan|receipt|invoice|bill|whiteboard|board|handwritten|handwriting|notebook|notes|certificate|form|exam|abstract|slide|doc|paper)\b/i;

const IMAGE_MIMES = new Set([
  'image/jpeg',
  'image/jpg',
  'image/png',
  'image/webp',
  'image/gif',
  'image/avif',
  'image/heic',
  'image/heif',
  'image/bmp',
  'image/svg+xml',
]);

const IMAGE_EXTS = new Set(['jpg', 'jpeg', 'png', 'webp', 'gif', 'avif', 'heic', 'heif', 'bmp']);
const AUDIO_EXTS = new Set(['mp3', 'wav', 'm4a', 'ogg', 'webm', 'aac', 'flac', 'opus']);
const VIDEO_EXTS = new Set(['mp4', 'webm', 'mov', 'm4v', 'ogv', 'mkv', 'avi']);
const PRESENTATION_EXTS = new Set(['ppt', 'pptx', 'odp', 'key']);
const SPREADSHEET_EXTS = new Set(['csv', 'xlsx', 'xls', 'ods', 'tsv']);
const DOCUMENT_EXTS = new Set(['doc', 'docx', 'txt', 'md', 'rtf', 'odt', 'json']);

export function getExtension(name: string): string {
  const clean = (name || '').split('?')[0].split('#')[0];
  const dot = clean.lastIndexOf('.');
  return dot >= 0 ? clean.slice(dot + 1).toLowerCase() : '';
}

export async function inspectBlobMagicMime(blob: Blob): Promise<string | null> {
  try {
    const headBuf = await blob.slice(0, 16).arrayBuffer();
    const bytes = new Uint8Array(headBuf);
    const ascii = String.fromCharCode(...bytes);
    if (ascii.startsWith('%PDF-')) return 'application/pdf';
    if (bytes[0] === 0x89 && bytes[1] === 0x50 && bytes[2] === 0x4e && bytes[3] === 0x47) return 'image/png';
    if (bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) return 'image/jpeg';
    if (ascii.startsWith('GIF87a') || ascii.startsWith('GIF89a')) return 'image/gif';
    if (ascii.startsWith('RIFF') && ascii.slice(8, 12) === 'WEBP') return 'image/webp';
    if (ascii.startsWith('RIFF') && ascii.slice(8, 12) === 'WAVE') return 'audio/wav';
    if (ascii.startsWith('OggS')) return 'audio/ogg';
    if (ascii.startsWith('ID3') || (bytes[0] === 0xff && (bytes[1] & 0xe0) === 0xe0)) return 'audio/mpeg';
    if (bytes[0] === 0x1a && bytes[1] === 0x45 && bytes[2] === 0xdf && bytes[3] === 0xa3) {
      return blob.type?.startsWith('audio/') ? 'audio/webm' : 'video/webm';
    }
    if (ascii.slice(4, 8) === 'ftyp') {
      return blob.type?.startsWith('audio/') ? 'audio/mp4' : 'video/mp4';
    }
    return null;
  } catch {
    return null;
  }
}

export function classifyAttachmentKind(name: string, mimeType?: string): ResolvedMediaKind {
  const mime = (mimeType || '').split(';')[0].trim().toLowerCase();
  const ext = getExtension(name);

  if (mime === 'application/pdf' || ext === 'pdf') return 'pdf';
  if (IMAGE_MIMES.has(mime) || mime.startsWith('image/')) return 'image';
  if (mime === 'audio/webm' || (ext === 'webm' && mime.startsWith('audio/'))) return 'audio';
  if (mime.startsWith('audio/')) return 'audio';
  if (mime.startsWith('video/')) return 'video';
  if (
    mime.includes('presentation') ||
    mime === 'application/vnd.ms-powerpoint' ||
    PRESENTATION_EXTS.has(ext)
  ) {
    return 'presentation';
  }
  if (
    mime.includes('spreadsheet') ||
    mime.includes('excel') ||
    mime === 'text/csv' ||
    SPREADSHEET_EXTS.has(ext)
  ) {
    return 'spreadsheet';
  }
  if (
    mime.includes('wordprocessingml') ||
    mime === 'application/msword' ||
    mime === 'application/rtf' ||
    mime.startsWith('text/') ||
    DOCUMENT_EXTS.has(ext)
  ) {
    return 'document';
  }

  // Fallback to extension only when MIME is absent or generic octet-stream
  if (!mime || mime === 'application/octet-stream') {
    if (IMAGE_EXTS.has(ext)) return 'image';
    if (AUDIO_EXTS.has(ext)) return 'audio';
    if (VIDEO_EXTS.has(ext)) return 'video';
  }

  return 'unsupported';
}

export function parseVideoUrl(rawUrl: string): {
  provider: 'youtube' | 'vimeo';
  videoId?: string;
  playlistId?: string;
  isShorts?: boolean;
  canonicalUrl: string;
} | null {
  const safe = sanitizeExternalUrl(rawUrl);
  if (!safe) return null;
  try {
    const parsed = new URL(safe);
    const host = parsed.hostname.toLowerCase().replace(/^www\./, '');
    if (host === 'youtube.com' || host === 'm.youtube.com' || host === 'youtube-nocookie.com' || host === 'youtu.be') {
      const playlistId = parsed.searchParams.get('list') || undefined;
      if (host === 'youtu.be') {
        const videoId = parsed.pathname.split('/').filter(Boolean)[0];
        if (videoId) {
          return { provider: 'youtube', videoId, playlistId, canonicalUrl: safe };
        }
      }
      const v = parsed.searchParams.get('v') || undefined;
      const parts = parsed.pathname.split('/').filter(Boolean);
      const isShorts = parts[0] === 'shorts';
      if (isShorts && parts[1]) {
        return { provider: 'youtube', videoId: parts[1], playlistId, isShorts: true, canonicalUrl: safe };
      }
      if ((parts[0] === 'embed' || parts[0] === 'live') && parts[1]) {
        return { provider: 'youtube', videoId: parts[1], playlistId, canonicalUrl: safe };
      }
      if (parts[0] === 'playlist' && playlistId) {
        return { provider: 'youtube', playlistId, canonicalUrl: safe };
      }
      if (v) {
        return { provider: 'youtube', videoId: v, playlistId, canonicalUrl: safe };
      }
    }
    if (host === 'vimeo.com' || host === 'player.vimeo.com') {
      const id = parsed.pathname.split('/').filter(Boolean).find((s) => /^\d+$/.test(s));
      if (id) return { provider: 'vimeo', videoId: id, canonicalUrl: safe };
    }
    return null;
  } catch {
    return null;
  }
}

export function extractMarkdownImages(content: string): { alt: string; url: string }[] {
  if (!content || !content.includes('![')) return [];
  const withoutCode = content.replace(/```[\s\S]*?```/g, '').replace(/~~~[\s\S]*?~~~/g, '');
  const imgs: { alt: string; url: string }[] = [];
  const regex = /!\[([^\]]*)\]\(([^)\s]+)\)/g;
  let m: RegExpExecArray | null;
  while ((m = regex.exec(withoutCode)) !== null) {
    const raw = m[2].trim();
    const safe =
      raw.startsWith('data:image/')
        ? raw
        : sanitizeExternalUrl(raw);
    if (safe) {
      imgs.push({ alt: (m[1] || 'Embedded image').trim(), url: safe });
    }
    if (imgs.length >= 12) break;
  }
  return imgs;
}

export function resolveAttachmentSource(att: NoteAttachmentMeta): NoteAttachmentSource {
  if (att.source) return att.source;
  if (att.vaultId || att.filePath) return att.vaultId ? 'vault' : 'cloud';
  if (att.localKey) return 'local';
  if (att.url && sanitizeExternalUrl(att.url)) return 'external';
  return 'local';
}

export function resolveNoteMediaSummary(
  note: Note,
  extractedLinks: { label: string; domain: string; url: string }[]
): NoteMediaSummary {
  const empty: NoteMediaSummary = {
    items: [],
    images: [],
    videos: [],
    videoLinks: [],
    pdfs: [],
    presentations: [],
    spreadsheets: [],
    documents: [],
    audios: [],
    websites: [],
    unsupported: [],
    totalMediaCount: 0,
  };

  // Strictly block media extraction for private notes
  if (note.isPrivate) return empty;

  const seenKeys = new Set<string>();
  const items: ResolvedMediaItem[] = [];

  const rawAttachments = Array.isArray(note.attachments) ? note.attachments : [];
  rawAttachments.forEach((att, idx) => {
    const source = resolveAttachmentSource(att);
    const ext = getExtension(att.name);
    const kind = classifyAttachmentKind(att.name, att.type);
    const safeUrl =
      att.url && (att.url.startsWith('data:') || att.url.startsWith('blob:'))
        ? att.url
        : att.url
          ? sanitizeExternalUrl(att.url) || undefined
          : undefined;
    const safeThumb =
      att.thumbnailUrl && (att.thumbnailUrl.startsWith('data:image/') || att.thumbnailUrl.startsWith('blob:'))
        ? att.thumbnailUrl
        : att.thumbnailUrl
          ? sanitizeExternalUrl(att.thumbnailUrl) || undefined
          : undefined;

    const id = att.id || `att-${idx}-${att.name}`;
    const revisionKey = `${att.vaultId || att.localKey || att.filePath || safeUrl || id}:${att.size || 0}:${note.updatedAt}`;
    if (seenKeys.has(revisionKey)) return;
    seenKeys.add(revisionKey);

    items.push({
      id,
      name: att.name || 'Attachment',
      kind,
      source,
      mimeType: att.type || '',
      extension: ext,
      size: att.size,
      url: safeUrl,
      thumbnailUrl: safeThumb,
      vaultId: att.vaultId,
      filePath: att.filePath,
      localKey: att.localKey,
      durationSec: att.durationSec,
      pageCount: att.pageCount,
      slideCount: att.slideCount,
      sheetCount: att.sheetCount,
      width: att.width,
      height: att.height,
      isDocumentLikeImage:
        kind === 'image' && DOCUMENT_IMAGE_HINT_REGEX.test(`${att.name} ${note.title}`),
      revisionKey,
    });
  });

  // Markdown inline images `![alt](url)`
  const mdImages = extractMarkdownImages(note.content || '');
  mdImages.forEach((img, idx) => {
    const revisionKey = `mdimg:${img.url}`;
    if (seenKeys.has(revisionKey)) return;
    seenKeys.add(revisionKey);
    const nameFromUrl = img.alt || img.url.split('/').pop() || `Image ${idx + 1}`;
    items.push({
      id: `mdimg-${idx}`,
      name: nameFromUrl,
      kind: 'image',
      source: img.url.startsWith('data:') ? 'local' : 'external',
      mimeType: 'image/*',
      extension: getExtension(img.url),
      url: img.url,
      thumbnailUrl: img.url,
      isDocumentLikeImage: DOCUMENT_IMAGE_HINT_REGEX.test(`${img.alt} ${note.title}`),
      revisionKey,
    });
  });

  // External website / video links
  extractedLinks.forEach((link, idx) => {
    const videoInfo = parseVideoUrl(link.url);
    if (videoInfo) {
      const revisionKey = `vlink:${videoInfo.provider}:${videoInfo.videoId || videoInfo.playlistId || link.url}`;
      if (seenKeys.has(revisionKey)) return;
      seenKeys.add(revisionKey);
      items.push({
        id: `vlink-${idx}`,
        name: link.label || link.domain,
        kind: 'video-link',
        source: 'external',
        mimeType: 'text/html',
        extension: '',
        url: videoInfo.canonicalUrl,
        provider: videoInfo.provider,
        videoId: videoInfo.videoId,
        playlistId: videoInfo.playlistId,
        isShorts: videoInfo.isShorts,
        domain: link.domain,
        thumbnailUrl:
          videoInfo.provider === 'youtube' && videoInfo.videoId
            ? `https://i.ytimg.com/vi/${videoInfo.videoId}/hqdefault.jpg`
            : undefined,
        revisionKey,
      });
    } else {
      const revisionKey = `web:${link.url}`;
      if (seenKeys.has(revisionKey)) return;
      seenKeys.add(revisionKey);
      items.push({
        id: `web-${idx}`,
        name: link.label || link.domain,
        kind: 'website',
        source: 'external',
        mimeType: 'text/html',
        extension: '',
        url: link.url,
        domain: link.domain,
        revisionKey,
      });
    }
  });

  for (const item of items) {
    switch (item.kind) {
      case 'image':
        empty.images.push(item);
        break;
      case 'video':
        empty.videos.push(item);
        break;
      case 'video-link':
        empty.videoLinks.push(item);
        break;
      case 'pdf':
        empty.pdfs.push(item);
        break;
      case 'presentation':
        empty.presentations.push(item);
        break;
      case 'spreadsheet':
        empty.spreadsheets.push(item);
        break;
      case 'document':
        empty.documents.push(item);
        break;
      case 'audio':
        empty.audios.push(item);
        break;
      case 'website':
        empty.websites.push(item);
        break;
      default:
        empty.unsupported.push(item);
        break;
    }
  }

  empty.items = items;
  empty.totalMediaCount = items.length;
  return empty;
}
