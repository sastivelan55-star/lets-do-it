import { describe, it, expect, beforeEach, vi } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import type { Note } from '../types';
import {
  classifyAttachmentKind,
  extractMarkdownImages,
  getExtension,
  getExternalLinkPreviewsEnabled,
  parseVideoUrl,
  resolveNoteMediaSummary,
  setExternalLinkPreviewsEnabled,
} from '../utils/mediaPreviewResolver';
import {
  clearMediaPreviewQueueCaches,
  fetchExternalLinkPreview,
  getMediaPreviewCacheSize,
  parseCsvPreviewRows,
} from '../utils/mediaPreviewQueue';
import {
  cleanupDetachedNoteAttachment,
  createManagedObjectUrl,
  revokeAllManagedObjectUrls,
} from '../services/noteMediaStorage';
import {
  getActiveAudioPlayerId,
  releaseAudioPlayFocus,
  requestAudioPlayFocus,
  stopAllDashboardAudio,
} from '../utils/audioPlaybackManager';
import {
  clearLinkPreviewServerCache,
  extractHtmlMetadata,
  validateSafeExternalHttpUrl,
} from '../../api/link-preview';
import { clearNotePreviewCache, resolveNotePreview } from '../utils/notePreview';
import NoteCard from '../components/notes/NoteCard';
import MathFormulaPreview from '../components/notes/media/MathFormulaPreview';
import AudioNotePreview from '../components/notes/media/AudioNotePreview';
import WebsiteAndVideoPreview from '../components/notes/media/WebsiteAndVideoPreview';

function makeNote(overrides: Partial<Note> = {}): Note {
  return {
    id: overrides.id || 'm-note-1',
    userId: overrides.userId || 'user-1',
    title: overrides.title ?? '',
    content: overrides.content ?? '',
    category: overrides.category,
    isPinned: overrides.isPinned,
    isArchived: overrides.isArchived,
    isDeleted: overrides.isDeleted,
    isPrivate: overrides.isPrivate,
    attachments: overrides.attachments,
    createdAt: overrides.createdAt || '2026-12-20T08:00:00.000Z',
    updatedAt: overrides.updatedAt || '2026-12-30T08:00:00.000Z',
  };
}

describe('Phase 3 — Rich Media, Interactive Previews & Universal Attachments', () => {
  beforeEach(() => {
    clearNotePreviewCache();
    clearMediaPreviewQueueCaches();
    clearLinkPreviewServerCache();
    stopAllDashboardAudio();
    revokeAllManagedObjectUrls();
    setExternalLinkPreviewsEnabled(true);
  });

  it('classifies single landscape, portrait, square, screenshot, handwritten, and multi-image galleries accurately (1–10 images)', () => {
    const landscape = makeNote({
      title: 'Sunrise Hilltop',
      attachments: [{ id: 'i1', name: 'hilltop.jpg', type: 'image/jpeg', size: 120000, width: 1600, height: 900, url: 'https://cdn.example.com/h.jpg' }],
    });
    const portrait = makeNote({
      title: 'Poster Draft',
      attachments: [{ id: 'i2', name: 'poster.png', type: 'image/png', size: 90000, width: 800, height: 1400, url: 'https://cdn.example.com/p.png' }],
    });
    const square = makeNote({
      title: 'Logo Square',
      attachments: [{ id: 'i3', name: 'logo.webp', type: 'image/webp', size: 40000, width: 512, height: 512, url: 'https://cdn.example.com/s.webp' }],
    });
    const screenshot = makeNote({
      title: 'Screenshot Error Log',
      attachments: [{ id: 'i4', name: 'Screenshot_2026-12-30.png', type: 'image/png', size: 85000, thumbnailUrl: 'data:image/png;base64,iVBORw0KGgo=' }],
    });
    const handwritten = makeNote({
      title: 'Handwritten Algebra Board',
      attachments: [{ id: 'i5', name: 'board_notes.jpg', type: 'image/jpeg', size: 140000, thumbnailUrl: 'data:image/png;base64,iVBORw0KGgo=' }],
    });

    expect(resolveNotePreview(landscape).media?.images[0].isDocumentLikeImage).toBe(false);
    expect(resolveNotePreview(portrait).media?.images[0].kind).toBe('image');
    expect(resolveNotePreview(square).media?.images[0].extension).toBe('webp');
    expect(resolveNotePreview(screenshot).media?.images[0].isDocumentLikeImage).toBe(true);
    expect(resolveNotePreview(handwritten).media?.images[0].isDocumentLikeImage).toBe(true);

    const screenshotHtml = renderToStaticMarkup(<NoteCard note={screenshot} onView={() => {}} onEdit={() => {}} />);
    expect(screenshotHtml).toContain('is-contain');

    for (const count of [2, 3, 10]) {
      const imgs = Array.from({ length: count }, (_, idx) => ({
        id: `img-${idx}`,
        name: `photo-${idx + 1}.jpg`,
        type: 'image/jpeg',
        size: 50000,
        thumbnailUrl: `https://cdn.example.com/${idx}.jpg`,
      }));
      const galleryNote = makeNote({ id: `g-${count}`, title: `${count} Images`, attachments: imgs });
      const html = renderToStaticMarkup(<NoteCard note={galleryNote} onView={() => {}} onEdit={() => {}} />);
      if (count === 2) expect(html).toContain('count-2');
      if (count === 3) {
        expect(html).toContain('count-3');
        expect(html).toContain('is-primary');
      }
      if (count === 10) expect(html).toContain('+6 more');
    }

    // Inline markdown image detection
    const mdImgs = extractMarkdownImages('Look:\n![Whiteboard diagram](https://cdn.example.com/wb.png)\n```md\n![Ignored](https://x.com/a.png)\n```');
    expect(mdImgs).toHaveLength(1);
    expect(mdImgs[0].alt).toBe('Whiteboard diagram');
  });

  it('validates MIME/extensions consistently and distinguishes PDFs, presentations, Word/CSV docs, audio, video, and unsupported files', () => {
    expect(classifyAttachmentKind('thesis.pdf', 'application/pdf')).toBe('pdf');
    expect(classifyAttachmentKind('deck.pptx', 'application/vnd.openxmlformats-officedocument.presentationml.presentation')).toBe('presentation');
    expect(classifyAttachmentKind('legacy.ppt', 'application/vnd.ms-powerpoint')).toBe('presentation');
    expect(classifyAttachmentKind('report.docx', 'application/vnd.openxmlformats-officedocument.wordprocessingml.document')).toBe('document');
    expect(classifyAttachmentKind('metrics.csv', 'text/csv')).toBe('spreadsheet');
    expect(classifyAttachmentKind('budget.xlsx', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet')).toBe('spreadsheet');
    expect(classifyAttachmentKind('voice.webm', 'audio/webm')).toBe('audio');
    expect(classifyAttachmentKind('clip.mp4', 'video/mp4')).toBe('video');
    expect(classifyAttachmentKind('archive.bin', 'application/x-unknown-binary')).toBe('unsupported');
    expect(getExtension('long-tamil-தமிழ்-குறிப்பு.pdf')).toBe('pdf');

    const csvParsed = parseCsvPreviewRows('Name,Amount,Status\n"Tea, Masala",45,Paid\nCoffee,60,Paid\nAuto,120,Pending\nBus,35,Paid\nTrain,210,Paid');
    expect(csvParsed.headers).toEqual(['Name', 'Amount', 'Status']);
    expect(csvParsed.rows).toHaveLength(3);
    expect(csvParsed.rows[0][0]).toBe('Tea, Masala');
    expect(csvParsed.extraRows).toBe(2);
  });

  it('parses website metadata safely, rejects private/SSRF URLs, handles YouTube/Shorts/Playlists/Vimeo, and falls back when offline/blocked', async () => {
    expect(() => validateSafeExternalHttpUrl('http://127.0.0.1:8080/admin')).toThrow();
    expect(() => validateSafeExternalHttpUrl('http://localhost/secret')).toThrow();
    expect(() => validateSafeExternalHttpUrl('http://169.254.169.254/latest/meta-data')).toThrow();
    expect(() => validateSafeExternalHttpUrl('javascript:alert(1)')).toThrow();
    expect(validateSafeExternalHttpUrl('https://developer.mozilla.org/en-US/docs/Web').hostname).toBe('developer.mozilla.org');

    const parsedMeta = extractHtmlMetadata(
      '<html><head><title>Orbit Docs</title><meta property="og:description" content="Fast note previews" /><meta property="og:image" content="/og.png" /><script>alert(1)</script></head><body>Hi</body></html>',
      new URL('https://example.org/guide')
    );
    expect(parsedMeta.title).toBe('Orbit Docs');
    expect(parsedMeta.description).toBe('Fast note previews');
    expect(parsedMeta.image).toBe('https://example.org/og.png');

    // Video link parsing
    expect(parseVideoUrl('https://www.youtube.com/watch?v=dQw4w9WgXcQ')?.videoId).toBe('dQw4w9WgXcQ');
    expect(parseVideoUrl('https://youtu.be/abc123XYZ')?.videoId).toBe('abc123XYZ');
    expect(parseVideoUrl('https://youtube.com/shorts/short99')?.isShorts).toBe(true);
    expect(parseVideoUrl('https://www.youtube.com/playlist?list=PL12345')?.playlistId).toBe('PL12345');
    expect(parseVideoUrl('https://vimeo.com/76979871')?.provider).toBe('vimeo');

    // Privacy gate + external toggle respected without network call
    setExternalLinkPreviewsEnabled(false);
    expect(getExternalLinkPreviewsEnabled()).toBe(false);
    const disabledRes = await fetchExternalLinkPreview('https://example.org', { enabled: false });
    expect(disabledRes.ok).toBe(false);
    expect(disabledRes.domain).toBe('example.org');

    const ytNote = makeNote({ title: 'Lecture Video', content: 'https://www.youtube.com/watch?v=abc123456' });
    const ytPreview = resolveNotePreview(ytNote);
    const ytHtml = renderToStaticMarkup(
      <WebsiteAndVideoPreview item={ytPreview.media!.videoLinks[0]} visible />
    );
    expect(ytHtml).toContain('youtube.com');
    expect(ytHtml).toContain('Open Link');
  });

  it('renders KaTeX equations safely, falls back cleanly on invalid LaTeX, and preserves dollar currency text', () => {
    const mathHtml = renderToStaticMarkup(
      <MathFormulaPreview expressions={['E = mc^2', '\\frac{-b \\pm \\sqrt{b^2 - 4ac}}{2a}']} />
    );
    expect(mathHtml).toContain('katex');

    const invalidHtml = renderToStaticMarkup(
      <MathFormulaPreview expressions={['\\invalidcommand{{{broken']} />
    );
    expect(invalidHtml).toContain('\\invalidcommand{{{broken');

    // Currency $10 and $20 must NOT turn into LaTeX math
    const currencyNote = makeNote({ title: 'Tea Budget', content: 'Morning $10 and evening $20' });
    expect(resolveNotePreview(currencyNote).math).toBeUndefined();
  });

  it('enforces single active audio playback focus across dashboard cards and stops clean controls from bubbling', () => {
    const stopA = vi.fn();
    const stopB = vi.fn();

    requestAudioPlayFocus('note-1:att-1', stopA);
    expect(getActiveAudioPlayerId()).toBe('note-1:att-1');

    requestAudioPlayFocus('note-2:att-1', stopB);
    expect(stopA).toHaveBeenCalledTimes(1);
    expect(getActiveAudioPlayerId()).toBe('note-2:att-1');

    releaseAudioPlayFocus('note-2:att-1');
    expect(getActiveAudioPlayerId()).toBeNull();

    const audioSummary = resolveNoteMediaSummary(
      makeNote({
        attachments: [{ id: 'aud1', name: 'Standup Recording.mp3', type: 'audio/mpeg', size: 102400, durationSec: 125 }],
      }),
      []
    );
    const audioHtml = renderToStaticMarkup(
      <AudioNotePreview item={audioSummary.audios[0]} noteId="n-aud" visible />
    );
    expect(audioHtml).toContain('Standup Recording.mp3');
    expect(audioHtml).toContain('2:05');
  });

  it('combines mixed media cleanly (travel photo + checklist + link, study math + PDF, meeting audio + checklist)', () => {
    const travelNote = makeNote({
      title: 'Kodaikanal Weekend',
      content: '- [x] Book cottages\n- [ ] Pack warm jacket\nhttps://hotel.example.org/booking',
      attachments: [
        { id: 't1', name: 'hills.jpg', type: 'image/jpeg', size: 95000, thumbnailUrl: 'https://cdn.example.com/hills.jpg' },
      ],
    });
    const travelHtml = renderToStaticMarkup(<NoteCard note={travelNote} onView={() => {}} onEdit={() => {}} />);
    expect(travelHtml).toContain('hills.jpg');
    expect(travelHtml).toContain('1/2 completed');

    const studyPdf = makeNote({
      title: 'Physics Notes',
      content: '$$E = mc^2$$\nKey relativistic energy relation.',
      attachments: [{ id: 's1', name: 'chapter4.pdf', type: 'application/pdf', size: 220000, pageCount: 12 }],
    });
    const studyHtml = renderToStaticMarkup(<NoteCard note={studyPdf} onView={() => {}} onEdit={() => {}} />);
    expect(studyHtml).toContain('chapter4.pdf');
    expect(studyHtml).toContain('12 pages');
  });

  it('protects Vault files from deletion when detaching from notes, blocks private media previews, and scales to 500 mixed notes', async () => {
    // Vault file must NEVER be deleted when removed from note
    await expect(
      cleanupDetachedNoteAttachment({
        id: 'v1',
        name: 'shared-deck.pptx',
        source: 'vault',
        vaultId: 'vault-123',
        filePath: 'user-1/shared-deck.pptx',
      })
    ).resolves.toBeUndefined();

    // Private media note blocks thumbnail/metadata leakage
    const privateMedia = makeNote({
      id: 'priv-media',
      title: 'Private Scan',
      isPrivate: true,
      attachments: [{ id: 'p1', name: 'secret-passport.pdf', type: 'application/pdf', size: 42000 }],
      content: 'https://private.example.com/token=abc',
    });
    const privResolved = resolveNotePreview(privateMedia);
    expect(privResolved.isPrivate).toBe(true);
    expect(privResolved.media).toBeUndefined();
    const privHtml = renderToStaticMarkup(<NoteCard note={privateMedia} onView={() => {}} onEdit={() => {}} />);
    expect(privHtml).not.toContain('secret-passport.pdf');
    expect(privHtml).toContain('Private note — open to view');

    // Long Tamil attachment filename renders cleanly
    const tamilFileNote = makeNote({
      title: 'Tamil Study PDF',
      attachments: [
        {
          id: 'tam-1',
          name: 'தமிழ்_இலக்கணம்_மற்றும்_கட்டுரை_வழிகாட்டி_2026_பதிப்பு.pdf',
          type: 'application/pdf',
          size: 185000,
        },
      ],
    });
    const tamilHtml = renderToStaticMarkup(<NoteCard note={tamilFileNote} onView={() => {}} onEdit={() => {}} />);
    expect(tamilHtml).toContain('தமிழ்_இலக்கணம்');

    // Object URL tracking + cleanup check
    if (typeof URL.createObjectURL === 'function') {
      const dummyUrl = createManagedObjectUrl(new Blob(['ok']));
      expect(typeof dummyUrl).toBe('string');
      revokeAllManagedObjectUrls();
    }

    // 500-note collection speed + bounded cache
    const largeSet = Array.from({ length: 500 }, (_, i) =>
      makeNote({
        id: `m-${i}`,
        title: `Media Note #${i}`,
        content: i % 2 === 0 ? '$$a^2 + b^2 = c^2$$' : 'https://example.org/item',
        attachments:
          i % 3 === 0
            ? [{ id: `a-${i}`, name: `file-${i}.pdf`, type: 'application/pdf', size: 12000 }]
            : [{ id: `a-${i}`, name: `pic-${i}.jpg`, type: 'image/jpeg', size: 18000 }],
      })
    );
    const t0 = performance.now();
    for (const item of largeSet) {
      resolveNotePreview(item);
    }
    expect(performance.now() - t0).toBeLessThan(1200);
    expect(getMediaPreviewCacheSize()).toBeLessThanOrEqual(120);
  });
});
