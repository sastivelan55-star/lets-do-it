import type { ResolvedMediaItem } from './mediaPreviewResolver';
import type { LinkPreviewResponse } from '../../api/link-preview';
import {
  createManagedObjectUrl,
  getCachedThumbnailRecord,
  getLocalAttachmentBlob,
  revokeManagedObjectUrl,
  saveCachedThumbnailRecord,
} from '../services/noteMediaStorage';
import { sanitizeExternalUrl } from './urlSanitizer';

export interface GeneratedMediaPreview {
  status: 'ready' | 'error' | 'password_required' | 'unsupported';
  objectUrl?: string;
  sourceBlobUrl?: string;
  width?: number;
  height?: number;
  pageCount?: number;
  slideCount?: number;
  sheetName?: string;
  sheetCount?: number;
  headers?: string[];
  rows?: string[][];
  extraRows?: number;
  textSnippet?: string;
  durationSec?: number;
  waveformPeaks?: number[];
  errorMessage?: string;
}

const MAX_MEMORY_ENTRIES = 120;
const MAX_CONCURRENCY = 2;
const MAX_SAFE_DECODE_BYTES = 35 * 1024 * 1024;
const MAX_AUDIO_WAVEFORM_BYTES = 15 * 1024 * 1024;

const memoryPreviewCache = new Map<string, GeneratedMediaPreview>();
const linkMetadataCache = new Map<string, LinkPreviewResponse>();
const inflightTasks = new Map<string, Promise<GeneratedMediaPreview>>();
const inflightLinkRequests = new Map<string, Promise<LinkPreviewResponse>>();

let activeWorkers = 0;
const pendingQueue: Array<() => void> = [];

function enqueueTask<T>(runner: () => Promise<T>): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const start = () => {
      activeWorkers++;
      runner()
        .then(resolve, reject)
        .finally(() => {
          activeWorkers--;
          const next = pendingQueue.shift();
          if (next) next();
        });
    };
    if (activeWorkers < MAX_CONCURRENCY) {
      start();
    } else {
      pendingQueue.push(start);
    }
  });
}

function saveToMemoryCache(key: string, value: GeneratedMediaPreview): void {
  if (memoryPreviewCache.size >= MAX_MEMORY_ENTRIES) {
    const firstKey = memoryPreviewCache.keys().next().value;
    if (firstKey !== undefined) {
      const evicted = memoryPreviewCache.get(firstKey);
      if (evicted?.objectUrl) revokeManagedObjectUrl(evicted.objectUrl);
      if (evicted?.sourceBlobUrl) revokeManagedObjectUrl(evicted.sourceBlobUrl);
      memoryPreviewCache.delete(firstKey);
    }
  }
  memoryPreviewCache.set(key, value);
}

export function clearMediaPreviewQueueCaches(): void {
  for (const val of memoryPreviewCache.values()) {
    if (val.objectUrl) revokeManagedObjectUrl(val.objectUrl);
    if (val.sourceBlobUrl) revokeManagedObjectUrl(val.sourceBlobUrl);
  }
  memoryPreviewCache.clear();
  linkMetadataCache.clear();
  inflightTasks.clear();
  inflightLinkRequests.clear();
}

export function getMediaPreviewCacheSize(): number {
  return memoryPreviewCache.size;
}

if (typeof window !== 'undefined') {
  window.addEventListener('lifeos:clear-note-cache', () => {
    clearMediaPreviewQueueCaches();
  });
}

export async function resolveItemBlob(
  item: ResolvedMediaItem,
  getDownloadUrl?: (filePath: string) => Promise<string>,
  signal?: AbortSignal
): Promise<{ blob: Blob | null; directUrl?: string; offlineUnavailable?: boolean; expiredOrError?: string }> {
  if (item.localKey) {
    const localBlob = await getLocalAttachmentBlob(item.localKey);
    if (localBlob) {
      return { blob: localBlob };
    }
  }

  if (item.filePath && getDownloadUrl) {
    if (typeof navigator !== 'undefined' && navigator.onLine === false) {
      return { blob: null, offlineUnavailable: true };
    }
    try {
      const signed = await getDownloadUrl(item.filePath);
      const res = await fetch(signed, { signal, cache: 'no-store' });
      if (!res.ok) {
        return { blob: null, expiredOrError: 'Cloud file link expired or inaccessible.' };
      }
      const blob = await res.blob();
      return { blob, directUrl: signed };
    } catch {
      return { blob: null, expiredOrError: 'Unable to load cloud attachment.' };
    }
  }

  if (item.url) {
    if (item.url.startsWith('data:') || item.url.startsWith('blob:')) {
      try {
        const res = await fetch(item.url, { signal });
        return { blob: await res.blob(), directUrl: item.url };
      } catch {
        return { blob: null, directUrl: item.url };
      }
    }
    const safe = sanitizeExternalUrl(item.url);
    if (safe) {
      return { blob: null, directUrl: safe };
    }
  }

  return { blob: null };
}

export async function renderPdfFirstPageThumbnail(
  blob: Blob,
  signal?: AbortSignal
): Promise<GeneratedMediaPreview & { thumbBlob?: Blob }> {
  if (blob.size > MAX_SAFE_DECODE_BYTES) {
    return { status: 'error', errorMessage: 'PDF is large; open viewer to inspect.' };
  }
  const pdf = await import('pdfjs-dist');
  pdf.GlobalWorkerOptions.workerSrc = '/orbit-ocr/pdf.worker.min.mjs';

  const bytes = await blob.arrayBuffer();
  signal?.throwIfAborted();
  const task = pdf.getDocument({
    data: bytes,
    maxImageSize: 12_000_000,
    stopAtErrors: true,
  });

  const onAbort = () => void task.destroy();
  signal?.addEventListener('abort', onAbort, { once: true });

  try {
    const doc = await task.promise;
    const pageCount = doc.numPages;
    const page = await doc.getPage(1);
    const base = page.getViewport({ scale: 1 });
    const targetScale = Math.min(1.5, 480 / Math.max(base.width, base.height, 1));
    const viewport = page.getViewport({ scale: Math.max(0.4, targetScale) });

    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.round(viewport.width));
    canvas.height = Math.max(1, Math.round(viewport.height));
    await page.render({ canvas, viewport }).promise;
    page.cleanup();

    const thumbBlob = await new Promise<Blob | null>((resolve) =>
      canvas.toBlob((b) => resolve(b), 'image/jpeg', 0.86)
    );
    if (!thumbBlob) {
      return { status: 'error', pageCount, errorMessage: 'Could not render PDF page thumbnail.' };
    }
    return {
      status: 'ready',
      objectUrl: createManagedObjectUrl(thumbBlob),
      thumbBlob,
      pageCount,
      width: canvas.width,
      height: canvas.height,
    };
  } catch (err: unknown) {
    const name = err && typeof err === 'object' ? String((err as { name?: string }).name || '') : '';
    const msg = err instanceof Error ? err.message : '';
    if (name === 'PasswordException' || /password/i.test(msg)) {
      return { status: 'password_required', errorMessage: 'Password-protected PDF' };
    }
    return { status: 'error', errorMessage: 'Corrupted or unreadable PDF' };
  } finally {
    signal?.removeEventListener('abort', onAbort);
    await task.destroy().catch(() => {});
  }
}

export async function extractPptxPreview(
  blob: Blob
): Promise<GeneratedMediaPreview & { thumbBlob?: Blob }> {
  try {
    const z = await import('@zip.js/zip.js');
    const reader = new z.ZipReader(new z.BlobReader(blob), {
      useWebWorkers: false,
      useCompressionStream: true,
    });
    try {
      const entries = await reader.getEntries();
      const presEntry = entries.find((e) => e.filename === 'ppt/presentation.xml');
      if (!presEntry || presEntry.directory) {
        return { status: 'unsupported', errorMessage: 'No slide metadata found.' };
      }
      const xml = await (await presEntry.getData!(new z.BlobWriter())).text();
      const doc = new DOMParser().parseFromString(xml, 'application/xml');
      const slideCount = doc.getElementsByTagNameNS('*', 'sldId').length || entries.filter((e) => /^ppt\/slides\/slide\d+\.xml$/.test(e.filename)).length;

      const thumbEntry =
        entries.find((e) => e.filename === 'docProps/thumbnail.jpeg') ||
        entries.find((e) => e.filename === 'docProps/thumbnail.png');
      let thumbBlob: Blob | undefined;
      if (thumbEntry && !thumbEntry.directory && thumbEntry.uncompressedSize <= 3_000_000) {
        thumbBlob = await thumbEntry.getData!(new z.BlobWriter());
      }

      return {
        status: 'ready',
        slideCount,
        thumbBlob,
        objectUrl: thumbBlob ? createManagedObjectUrl(thumbBlob) : undefined,
      };
    } finally {
      await reader.close();
    }
  } catch {
    return { status: 'unsupported', errorMessage: 'Presentation preview unavailable.' };
  }
}

export function parseCsvPreviewRows(csvText: string): {
  headers: string[];
  rows: string[][];
  extraRows: number;
} {
  const lines = csvText
    .slice(0, 32_768)
    .replace(/\r\n/g, '\n')
    .split('\n')
    .filter((l) => l.trim().length > 0);
  if (lines.length === 0) return { headers: [], rows: [], extraRows: 0 };

  const splitRow = (line: string): string[] => {
    const cells: string[] = [];
    let current = '';
    let inQuotes = false;
    for (let i = 0; i < line.length; i++) {
      const ch = line[i];
      if (ch === '"') {
        if (inQuotes && line[i + 1] === '"') {
          current += '"';
          i++;
        } else {
          inQuotes = !inQuotes;
        }
      } else if (ch === ',' && !inQuotes) {
        cells.push(current.trim());
        current = '';
      } else {
        current += ch;
      }
    }
    cells.push(current.trim());
    return cells.slice(0, 5);
  };

  const headers = splitRow(lines[0]);
  const dataLines = lines.slice(1);
  const rows = dataLines.slice(0, 3).map(splitRow);
  return {
    headers,
    rows,
    extraRows: Math.max(0, dataLines.length - 3),
  };
}

export async function extractDocumentOrSheetPreview(
  blob: Blob,
  kind: 'document' | 'spreadsheet',
  extension: string
): Promise<GeneratedMediaPreview> {
  if (kind === 'spreadsheet' && (extension === 'csv' || extension === 'tsv')) {
    const text = await blob.slice(0, 32_768).text();
    const parsed = parseCsvPreviewRows(text);
    return {
      status: 'ready',
      sheetName: extension.toUpperCase(),
      sheetCount: 1,
      headers: parsed.headers,
      rows: parsed.rows,
      extraRows: parsed.extraRows,
    };
  }

  if (kind === 'document' && (extension === 'txt' || extension === 'md' || extension === 'json')) {
    const snippet = (await blob.slice(0, 4096).text()).trim().slice(0, 220);
    return { status: 'ready', textSnippet: snippet };
  }

  if (extension === 'docx' || extension === 'xlsx') {
    try {
      const z = await import('@zip.js/zip.js');
      const reader = new z.ZipReader(new z.BlobReader(blob), {
        useWebWorkers: false,
        useCompressionStream: true,
      });
      try {
        const entries = await reader.getEntries();
        if (extension === 'docx') {
          const docEntry = entries.find((e) => e.filename === 'word/document.xml');
          if (!docEntry || docEntry.directory || docEntry.uncompressedSize > 4_000_000) {
            return { status: 'unsupported' };
          }
          const xml = await (await docEntry.getData!(new z.BlobWriter())).text();
          const parsed = new DOMParser().parseFromString(xml, 'application/xml');
          const textNodes = Array.from(parsed.getElementsByTagNameNS('*', 't'))
            .map((n) => n.textContent || '')
            .join(' ')
            .replace(/\s+/g, ' ')
            .trim();
          return { status: 'ready', textSnippet: textNodes.slice(0, 240) };
        }

        // XLSX safe XML extraction (never evaluates formulas or macros)
        const wbEntry = entries.find((e) => e.filename === 'xl/workbook.xml');
        const wsEntry = entries.find((e) => e.filename === 'xl/worksheets/sheet1.xml');
        if (!wsEntry || wsEntry.directory || wsEntry.uncompressedSize > 4_000_000) {
          return { status: 'unsupported' };
        }
        let sheetName = 'Sheet1';
        let sheetCount = 1;
        if (wbEntry && !wbEntry.directory) {
          const wbXml = await (await wbEntry.getData!(new z.BlobWriter())).text();
          const wbDoc = new DOMParser().parseFromString(wbXml, 'application/xml');
          const sheetEls = Array.from(wbDoc.getElementsByTagNameNS('*', 'sheet'));
          sheetCount = sheetEls.length || 1;
          sheetName = sheetEls[0]?.getAttribute('name') || 'Sheet1';
        }
        const sharedStrings: string[] = [];
        const ssEntry = entries.find((e) => e.filename === 'xl/sharedStrings.xml');
        if (ssEntry && !ssEntry.directory && ssEntry.uncompressedSize <= 2_000_000) {
          const ssXml = await (await ssEntry.getData!(new z.BlobWriter())).text();
          const ssDoc = new DOMParser().parseFromString(ssXml, 'application/xml');
          for (const si of Array.from(ssDoc.getElementsByTagNameNS('*', 'si')).slice(0, 500)) {
            sharedStrings.push(si.textContent?.trim() || '');
          }
        }
        const wsXml = await (await wsEntry.getData!(new z.BlobWriter())).text();
        const wsDoc = new DOMParser().parseFromString(wsXml, 'application/xml');
        const rowEls = Array.from(wsDoc.getElementsByTagNameNS('*', 'row'));
        const extractedRows: string[][] = [];
        for (const rowEl of rowEls.slice(0, 4)) {
          const vals: string[] = [];
          for (const cell of Array.from(rowEl.getElementsByTagNameNS('*', 'c')).slice(0, 5)) {
            const type = cell.getAttribute('t');
            const vEl = cell.getElementsByTagNameNS('*', 'v')[0];
            const isEl = cell.getElementsByTagNameNS('*', 't')[0];
            let val = vEl?.textContent || isEl?.textContent || '';
            if (type === 's') {
              const idx = Number(val);
              if (Number.isInteger(idx) && sharedStrings[idx] !== undefined) {
                val = sharedStrings[idx];
              }
            }
            vals.push(val.slice(0, 40));
          }
          if (vals.some(Boolean)) extractedRows.push(vals);
        }
        const headers = extractedRows[0] || [];
        const rows = extractedRows.slice(1);
        return {
          status: 'ready',
          sheetName,
          sheetCount,
          headers,
          rows,
          extraRows: Math.max(0, rowEls.length - 4),
        };
      } finally {
        await reader.close();
      }
    } catch {
      return { status: 'unsupported' };
    }
  }

  return { status: 'unsupported' };
}

export async function extractAudioWaveformFromBlob(blob: Blob): Promise<{
  durationSec?: number;
  waveformPeaks?: number[];
}> {
  if (blob.size > MAX_AUDIO_WAVEFORM_BYTES || typeof AudioContext === 'undefined') {
    return {};
  }
  let ctx: AudioContext | null = null;
  try {
    const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    ctx = new AudioCtx();
    const buffer = await ctx.decodeAudioData(await blob.slice(0).arrayBuffer());
    const durationSec = buffer.duration;
    const data = buffer.getChannelData(0);
    const barCount = 36;
    const step = Math.max(1, Math.floor(data.length / barCount));
    const peaks: number[] = [];
    for (let i = 0; i < barCount; i++) {
      const start = i * step;
      const end = Math.min(data.length, start + step);
      let sumSq = 0;
      for (let j = start; j < end; j += Math.max(1, Math.floor((end - start) / 48))) {
        sumSq += data[j] * data[j];
      }
      const rms = Math.sqrt(sumSq / Math.max(1, Math.min(48, end - start)));
      peaks.push(Math.min(1, Math.max(0.1, Number((rms * 2.4).toFixed(2)))));
    }
    return { durationSec, waveformPeaks: peaks };
  } catch {
    return {};
  } finally {
    if (ctx) {
      await ctx.close().catch(() => {});
    }
  }
}

export async function extractVideoPosterFrame(
  blob: Blob,
  signal?: AbortSignal
): Promise<GeneratedMediaPreview & { thumbBlob?: Blob }> {
  if (typeof document === 'undefined') return { status: 'unsupported' };
  const videoUrl = createManagedObjectUrl(blob);
  const video = document.createElement('video');
  video.muted = true;
  video.playsInline = true;
  video.preload = 'metadata';

  return new Promise((resolve) => {
    let settled = false;
    const cleanup = () => {
      video.pause();
      video.removeAttribute('src');
      video.load();
      revokeManagedObjectUrl(videoUrl);
    };
    const finish = (result: GeneratedMediaPreview & { thumbBlob?: Blob }) => {
      if (settled) return;
      settled = true;
      cleanup();
      resolve(result);
    };

    const timeout = window.setTimeout(() => finish({ status: 'error', errorMessage: 'Video preview timeout' }), 6000);
    signal?.addEventListener('abort', () => {
      window.clearTimeout(timeout);
      finish({ status: 'error' });
    }, { once: true });

    video.onerror = () => {
      window.clearTimeout(timeout);
      finish({ status: 'error', errorMessage: 'Unsupported video codec or corrupted file' });
    };

    video.onloadedmetadata = () => {
      const targetTime = Number.isFinite(video.duration) && video.duration > 0
        ? Math.min(0.8, Math.max(0.05, video.duration * 0.15))
        : 0.1;
      try {
        video.currentTime = targetTime;
      } catch {
        video.currentTime = 0;
      }
    };

    video.onseeked = () => {
      window.clearTimeout(timeout);
      try {
        const w = video.videoWidth || 320;
        const h = video.videoHeight || 180;
        const scale = Math.min(1, 480 / Math.max(w, h));
        const canvas = document.createElement('canvas');
        canvas.width = Math.max(1, Math.round(w * scale));
        canvas.height = Math.max(1, Math.round(h * scale));
        const ctx = canvas.getContext('2d');
        ctx?.drawImage(video, 0, 0, canvas.width, canvas.height);
        canvas.toBlob((thumbBlob) => {
          if (!thumbBlob) {
            finish({ status: 'ready', durationSec: video.duration, width: w, height: h });
            return;
          }
          finish({
            status: 'ready',
            objectUrl: createManagedObjectUrl(thumbBlob),
            thumbBlob,
            durationSec: video.duration,
            width: w,
            height: h,
          });
        }, 'image/jpeg', 0.85);
      } catch {
        finish({ status: 'ready', durationSec: video.duration });
      }
    };

    video.src = videoUrl;
  });
}

export async function processMediaItemPreview(
  item: ResolvedMediaItem,
  options?: {
    getDownloadUrl?: (filePath: string) => Promise<string>;
    signal?: AbortSignal;
    forceRetry?: boolean;
  }
): Promise<GeneratedMediaPreview> {
  if (!options?.forceRetry) {
    const mem = memoryPreviewCache.get(item.revisionKey);
    if (mem && mem.status !== 'error') {
      memoryPreviewCache.delete(item.revisionKey);
      memoryPreviewCache.set(item.revisionKey, mem);
      return mem;
    }
  }

  const existingInflight = inflightTasks.get(item.revisionKey);
  if (existingInflight && !options?.forceRetry) {
    return existingInflight;
  }

  const task = enqueueTask<GeneratedMediaPreview>(async () => {
    // 1. Check persisted IndexedDB thumbnail cache first
    if (!options?.forceRetry) {
      const dbCached = await getCachedThumbnailRecord(item.id, item.revisionKey);
      if (dbCached) {
        const ready: GeneratedMediaPreview = {
          status: 'ready',
          objectUrl: createManagedObjectUrl(dbCached.blob),
          width: dbCached.width,
          height: dbCached.height,
          pageCount: dbCached.pageCount,
          slideCount: dbCached.slideCount,
          sheetCount: dbCached.sheetCount,
          durationSec: dbCached.durationSec,
        };
        saveToMemoryCache(item.revisionKey, ready);
        return ready;
      }
    }

    const resolved = await resolveItemBlob(item, options?.getDownloadUrl, options?.signal);
    if (resolved.offlineUnavailable) {
      return { status: 'error', errorMessage: 'Offline — cloud file unavailable locally' };
    }
    if (resolved.expiredOrError) {
      return { status: 'error', errorMessage: resolved.expiredOrError };
    }

    const blob = resolved.blob;
    let out: GeneratedMediaPreview = { status: 'ready' };

    if (item.kind === 'image') {
      const url = blob ? createManagedObjectUrl(blob) : resolved.directUrl;
      if (!url) return { status: 'error', errorMessage: 'Image source unavailable' };
      out = { status: 'ready', objectUrl: url, width: item.width, height: item.height };
    } else if (item.kind === 'pdf' && blob) {
      const pdfRes = await renderPdfFirstPageThumbnail(blob, options?.signal);
      if (pdfRes.thumbBlob) {
        void saveCachedThumbnailRecord({
          key: item.id,
          revision: item.revisionKey,
          blob: pdfRes.thumbBlob,
          width: pdfRes.width,
          height: pdfRes.height,
          pageCount: pdfRes.pageCount,
          createdAt: Date.now(),
        });
      }
      out = pdfRes;
    } else if (item.kind === 'presentation' && blob && item.extension === 'pptx') {
      const pptRes = await extractPptxPreview(blob);
      if (pptRes.thumbBlob) {
        void saveCachedThumbnailRecord({
          key: item.id,
          revision: item.revisionKey,
          blob: pptRes.thumbBlob,
          slideCount: pptRes.slideCount,
          createdAt: Date.now(),
        });
      }
      out = pptRes;
    } else if ((item.kind === 'document' || item.kind === 'spreadsheet') && blob) {
      out = await extractDocumentOrSheetPreview(blob, item.kind, item.extension);
    } else if (item.kind === 'audio' && blob) {
      const wave = await extractAudioWaveformFromBlob(blob);
      out = {
        status: 'ready',
        sourceBlobUrl: createManagedObjectUrl(blob),
        durationSec: wave.durationSec ?? item.durationSec,
        waveformPeaks: wave.waveformPeaks,
      };
    } else if (item.kind === 'video' && blob) {
      const vidRes = await extractVideoPosterFrame(blob, options?.signal);
      if (vidRes.thumbBlob) {
        void saveCachedThumbnailRecord({
          key: item.id,
          revision: item.revisionKey,
          blob: vidRes.thumbBlob,
          durationSec: vidRes.durationSec,
          width: vidRes.width,
          height: vidRes.height,
          createdAt: Date.now(),
        });
      }
      out = {
        ...vidRes,
        sourceBlobUrl: resolved.directUrl || createManagedObjectUrl(blob),
      };
    } else if (item.kind === 'audio' || item.kind === 'video') {
      out = { status: 'ready', sourceBlobUrl: resolved.directUrl, durationSec: item.durationSec };
    } else if (item.kind === 'unsupported') {
      out = { status: 'unsupported', errorMessage: 'Preview unavailable for this format' };
    }

    if (out.status === 'ready') {
      saveToMemoryCache(item.revisionKey, out);
    }
    return out;
  }).finally(() => {
    inflightTasks.delete(item.revisionKey);
  });

  inflightTasks.set(item.revisionKey, task);
  return task;
}

export async function fetchExternalLinkPreview(
  url: string,
  options?: { isPrivate?: boolean; enabled?: boolean; signal?: AbortSignal }
): Promise<LinkPreviewResponse> {
  const safe = sanitizeExternalUrl(url);
  let domain = url;
  try {
    domain = new URL(safe || url).hostname.replace(/^www\./, '');
  } catch {
    // keep raw domain
  }

  if (!safe || options?.isPrivate || options?.enabled === false) {
    return { ok: false, fallback: true, url: safe || url, domain };
  }

  if (typeof navigator !== 'undefined' && navigator.onLine === false) {
    return { ok: false, fallback: true, url: safe, domain };
  }

  const cached = linkMetadataCache.get(safe);
  if (cached) return cached;

  const inflight = inflightLinkRequests.get(safe);
  if (inflight) return inflight;

  const req = fetch(`/api/link-preview?url=${encodeURIComponent(safe)}`, {
    signal: options?.signal,
  })
    .then(async (res) => {
      if (!res.ok) {
        return { ok: false, fallback: true, url: safe, domain } as LinkPreviewResponse;
      }
      const json = (await res.json()) as LinkPreviewResponse;
      if (linkMetadataCache.size > 150) {
        const first = linkMetadataCache.keys().next().value;
        if (first) linkMetadataCache.delete(first);
      }
      linkMetadataCache.set(safe, json);
      return json;
    })
    .catch(() => ({ ok: false, fallback: true, url: safe, domain }) as LinkPreviewResponse)
    .finally(() => {
      inflightLinkRequests.delete(safe);
    });

  inflightLinkRequests.set(safe, req);
  return req;
}

export async function runLocalImageOcr(
  imageSource: Blob | string,
  onProgress?: (statusText: string) => void
): Promise<{ text: string; confidence: number }> {
  const { createWorker, PSM } = await import('tesseract.js');
  onProgress?.('Loading local English + Tamil OCR engine…');
  const worker = await createWorker(['eng', 'tam'], 1, {
    workerPath: '/orbit-ocr/worker.min.js',
    workerBlobURL: false,
    corePath: '/orbit-ocr/tesseract-core-lstm.wasm.js',
    langPath: '/orbit-ocr',
    errorHandler: () => {},
  });
  try {
    await worker.setParameters({ tessedit_pageseg_mode: PSM.SPARSE_TEXT });
    onProgress?.('Extracting text locally…');
    const result = await worker.recognize(imageSource);
    return {
      text: (result.data.text || '').trim(),
      confidence: Math.round(result.data.confidence || 0),
    };
  } finally {
    await worker.terminate();
  }
}
