import { useEffect, useRef, useState } from 'react';
import {
  ChevronLeft,
  ChevronRight,
  Download,
  ExternalLink,
  FileText,
  Lock,
  Maximize2,
  Minimize2,
  ScanText,
  X,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import type { ResolvedMediaItem } from '../../../utils/mediaPreviewResolver';
import {
  extractPptxPreview,
  processMediaItemPreview,
  resolveItemBlob,
  runLocalImageOcr,
} from '../../../utils/mediaPreviewQueue';
import { createManagedObjectUrl, revokeManagedObjectUrl, triggerBlobDownload } from '../../../services/noteMediaStorage';
import type { MediaLightboxRequest } from './NoteMediaContext';

interface MediaLightboxModalProps {
  request: MediaLightboxRequest | null;
  getDownloadUrl?: (filePath: string) => Promise<string>;
  onClose: () => void;
}

export default function MediaLightboxModal({
  request,
  getDownloadUrl,
  onClose,
}: MediaLightboxModalProps) {
  const [index, setIndex] = useState(request?.initialIndex ?? 0);
  const [zoom, setZoom] = useState(1);
  const [isFullscreen, setIsFullscreen] = useState(false);

  const [objectUrl, setObjectUrl] = useState<string | undefined>(undefined);
  const [rawBlob, setRawBlob] = useState<Blob | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);

  // PDF multi-page state
  const pdfCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const [pdfPage, setPdfPage] = useState(1);
  const [pdfPageCount, setPdfPageCount] = useState(1);

  // PPTX / Text state
  const [slideCount, setSlideCount] = useState<number | undefined>(undefined);
  const [textContent, setTextContent] = useState<string | undefined>(undefined);

  // Optional local OCR state (user-triggered only)
  const [ocrStatus, setOcrStatus] = useState<string>('');
  const [ocrResult, setOcrResult] = useState<{ text: string; confidence: number } | null>(null);
  const [isOcrRunning, setIsOcrRunning] = useState(false);

  const shellRef = useRef<HTMLDivElement | null>(null);
  const touchStartXRef = useRef<number | null>(null);

  const items = request?.items ?? [];
  const current: ResolvedMediaItem | undefined = items[index];

  useEffect(() => {
    setIndex(request?.initialIndex ?? 0);
    setZoom(1);
    setPdfPage(1);
    setOcrResult(null);
    setOcrStatus('');
  }, [request]);

  // Keyboard navigation & Escape close
  useEffect(() => {
    if (!request) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        onClose();
      } else if (e.key === 'ArrowLeft') {
        if (current?.kind === 'pdf') {
          setPdfPage((p) => Math.max(1, p - 1));
        } else if (items.length > 1) {
          setIndex((i) => Math.max(0, i - 1));
          setZoom(1);
          setOcrResult(null);
        }
      } else if (e.key === 'ArrowRight') {
        if (current?.kind === 'pdf') {
          setPdfPage((p) => Math.min(pdfPageCount, p + 1));
        } else if (items.length > 1) {
          setIndex((i) => Math.min(items.length - 1, i + 1));
          setZoom(1);
          setOcrResult(null);
        }
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [request, onClose, items.length, current?.kind, pdfPageCount]);

  // Load media item content
  useEffect(() => {
    if (!current || request?.note.isPrivate) return;
    const controller = new AbortController();
    let createdUrl: string | undefined;
    let active = true;

    setLoadError(null);
    setTextContent(undefined);
    setSlideCount(undefined);
    setPdfPage(1);

    (async () => {
      const resolved = await resolveItemBlob(current, getDownloadUrl, controller.signal);
      if (!active) return;

      if (resolved.offlineUnavailable) {
        setLoadError('Offline — original cloud file cannot be fetched right now.');
        return;
      }
      if (resolved.expiredOrError) {
        setLoadError(resolved.expiredOrError);
        return;
      }

      if (resolved.blob) {
        setRawBlob(resolved.blob);
        if (current.kind === 'image' || current.kind === 'video' || current.kind === 'audio') {
          createdUrl = createManagedObjectUrl(resolved.blob);
          setObjectUrl(createdUrl);
        } else if (current.kind === 'presentation' && current.extension === 'pptx') {
          const ppt = await extractPptxPreview(resolved.blob);
          if (!active) return;
          setSlideCount(ppt.slideCount);
          setObjectUrl(ppt.objectUrl);
        } else if (current.kind === 'document' && (current.extension === 'txt' || current.extension === 'md')) {
          setTextContent((await resolved.blob.slice(0, 80_000).text()).trim());
        } else {
          const proc = await processMediaItemPreview(current, { getDownloadUrl, signal: controller.signal });
          if (active && proc.objectUrl) setObjectUrl(proc.objectUrl);
        }
      } else if (resolved.directUrl) {
        setRawBlob(null);
        setObjectUrl(resolved.directUrl);
      } else {
        setLoadError('Attachment source unavailable.');
      }
    })();

    return () => {
      active = false;
      controller.abort();
      if (createdUrl) revokeManagedObjectUrl(createdUrl);
    };
  }, [current, getDownloadUrl, request?.note.isPrivate]);

  // Render active PDF page onto canvas
  useEffect(() => {
    if (!current || current.kind !== 'pdf' || !rawBlob) return;
    let cancelled = false;
    let task: { destroy: () => Promise<void> } | null = null;

    (async () => {
      try {
        const pdfjs = await import('pdfjs-dist');
        pdfjs.GlobalWorkerOptions.workerSrc = '/orbit-ocr/pdf.worker.min.mjs';
        const loadingTask = pdfjs.getDocument({
          data: await rawBlob.arrayBuffer(),
          maxImageSize: 20_000_000,
          stopAtErrors: true,
        });
        task = loadingTask;
        const doc = await loadingTask.promise;
        if (cancelled) return;
        setPdfPageCount(doc.numPages);
        const targetPage = Math.max(1, Math.min(doc.numPages, pdfPage));
        const page = await doc.getPage(targetPage);
        if (cancelled) return;

        const base = page.getViewport({ scale: 1 });
        const viewport = page.getViewport({
          scale: Math.min(3, (1200 * zoom) / Math.max(base.width, base.height, 1)),
        });
        const canvas = pdfCanvasRef.current;
        if (!canvas) return;
        canvas.width = Math.round(viewport.width);
        canvas.height = Math.round(viewport.height);
        await page.render({ canvas, viewport }).promise;
        page.cleanup();
      } catch (err: unknown) {
        if (cancelled) return;
        const name = err && typeof err === 'object' ? String((err as { name?: string }).name || '') : '';
        const msg = err instanceof Error ? err.message : '';
        setLoadError(
          name === 'PasswordException' || /password/i.test(msg)
            ? 'This PDF is password-protected.'
            : 'Unable to render PDF pages.'
        );
      } finally {
        await task?.destroy().catch(() => {});
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [current, rawBlob, pdfPage, zoom]);

  if (!request || !current) return null;

  const toggleFullscreen = async () => {
    try {
      if (document.fullscreenElement) {
        await document.exitFullscreen();
        setIsFullscreen(false);
      } else if (shellRef.current?.requestFullscreen) {
        await shellRef.current.requestFullscreen();
        setIsFullscreen(true);
      }
    } catch {
      // Fullscreen unsupported in headless/constrained contexts
    }
  };

  const handleDownload = () => {
    if (rawBlob) {
      triggerBlobDownload(rawBlob, current.name);
    } else if (current.url) {
      window.open(current.url, '_blank', 'noopener,noreferrer');
    }
  };

  const handleRunOcr = async () => {
    if (isOcrRunning) return;
    const target = rawBlob || objectUrl;
    if (!target) return;
    setIsOcrRunning(true);
    setOcrStatus('Starting local OCR…');
    try {
      const res = await runLocalImageOcr(target, setOcrStatus);
      setOcrResult(res);
      setOcrStatus(res.confidence < 55 ? `Low confidence (${res.confidence}%)` : `Extracted (${res.confidence}% confidence)`);
    } catch {
      setOcrStatus('Local OCR unavailable for this image.');
    } finally {
      setIsOcrRunning(false);
    }
  };

  return (
    <div
      className="note-lightbox-backdrop"
      role="dialog"
      aria-modal="true"
      aria-label={`Media viewer: ${current.name}`}
      onClick={onClose}
    >
      <div
        ref={shellRef}
        className="note-lightbox-shell"
        onClick={(e) => e.stopPropagation()}
        onTouchStart={(e) => {
          touchStartXRef.current = e.touches[0]?.clientX ?? null;
        }}
        onTouchEnd={(e) => {
          if (touchStartXRef.current === null || items.length <= 1) return;
          const endX = e.changedTouches[0]?.clientX ?? touchStartXRef.current;
          const delta = endX - touchStartXRef.current;
          touchStartXRef.current = null;
          if (Math.abs(delta) > 48) {
            if (delta < 0) setIndex((i) => Math.min(items.length - 1, i + 1));
            else setIndex((i) => Math.max(0, i - 1));
            setZoom(1);
          }
        }}
      >
        <div className="note-lightbox-header">
          <div className="note-lightbox-title-wrap">
            <FileText size={15} aria-hidden="true" />
            <span className="note-lightbox-title" title={current.name}>
              {current.name}
            </span>
            {items.length > 1 && (
              <span className="note-preview-chip">
                {index + 1} / {items.length}
              </span>
            )}
            {current.kind === 'pdf' && !loadError && (
              <span className="note-preview-chip">
                Page {pdfPage} / {pdfPageCount}
              </span>
            )}
            {slideCount !== undefined && (
              <span className="note-preview-chip">{slideCount} slides</span>
            )}
          </div>

          <div className="note-lightbox-toolbar">
            {(current.kind === 'image' || current.kind === 'pdf') && (
              <>
                <button
                  type="button"
                  className="btn btn-secondary btn-xs"
                  aria-label="Zoom out"
                  onClick={() => setZoom((z) => Math.max(0.5, Number((z - 0.25).toFixed(2))))}
                >
                  <ZoomOut size={13} />
                </button>
                <span className="note-preview-chip tabular-nums">{Math.round(zoom * 100)}%</span>
                <button
                  type="button"
                  className="btn btn-secondary btn-xs"
                  aria-label="Zoom in"
                  onClick={() => setZoom((z) => Math.min(4, Number((z + 0.25).toFixed(2))))}
                >
                  <ZoomIn size={13} />
                </button>
                <button
                  type="button"
                  className="btn btn-secondary btn-xs"
                  onClick={() => setZoom(1)}
                >
                  Fit
                </button>
              </>
            )}

            {current.kind === 'image' && (
              <button
                type="button"
                className="btn btn-secondary btn-xs"
                onClick={handleRunOcr}
                disabled={isOcrRunning}
                title="Extract English & Tamil text locally"
              >
                <ScanText size={13} />
                <span>{isOcrRunning ? 'Reading…' : 'Extract Text'}</span>
              </button>
            )}

            <button type="button" className="btn btn-secondary btn-xs" onClick={handleDownload}>
              <Download size={13} />
              <span>Download</span>
            </button>

            {current.url && (
              <a
                href={current.url}
                target="_blank"
                rel="noopener noreferrer"
                className="btn btn-secondary btn-xs"
              >
                <ExternalLink size={13} />
                <span>Open</span>
              </a>
            )}

            <button
              type="button"
              className="btn btn-secondary btn-xs"
              aria-label="Toggle fullscreen"
              onClick={toggleFullscreen}
            >
              {isFullscreen ? <Minimize2 size={13} /> : <Maximize2 size={13} />}
            </button>

            <button type="button" className="btn btn-primary btn-xs" onClick={onClose} aria-label="Close viewer">
              <X size={14} />
              <span>Close</span>
            </button>
          </div>
        </div>

        <div className="note-lightbox-stage">
          {request.note.isPrivate ? (
            <div className="note-media-fallback-tile">
              <Lock size={22} />
              <span>Private note media is protected</span>
            </div>
          ) : loadError ? (
            <div className="note-media-fallback-tile">
              <FileText size={24} />
              <span>{loadError}</span>
            </div>
          ) : current.kind === 'image' && objectUrl ? (
            <img
              src={objectUrl}
              alt={current.name}
              className="note-lightbox-img"
              style={{ transform: `scale(${zoom})` }}
            />
          ) : current.kind === 'pdf' && rawBlob ? (
            <canvas ref={pdfCanvasRef} className="note-lightbox-pdf-canvas" />
          ) : current.kind === 'video' && objectUrl ? (
            <video src={objectUrl} controls className="note-lightbox-video" />
          ) : current.kind === 'presentation' && objectUrl ? (
            <div className="note-lightbox-ppt">
              <img src={objectUrl} alt={current.name} className="note-lightbox-img" />
              <p className="note-preview-more">Embedded first-slide preview. Download to view all slides.</p>
            </div>
          ) : textContent !== undefined ? (
            <pre className="note-lightbox-text">{textContent}</pre>
          ) : (
            <div className="note-media-fallback-tile">
              <FileText size={24} />
              <span>Preview unavailable in browser. Use Download to open original file.</span>
            </div>
          )}
        </div>

        {(items.length > 1 || (current.kind === 'pdf' && pdfPageCount > 1)) && (
          <div className="note-lightbox-nav">
            {current.kind === 'pdf' ? (
              <>
                <button
                  type="button"
                  className="btn btn-secondary btn-xs"
                  disabled={pdfPage <= 1}
                  onClick={() => setPdfPage((p) => Math.max(1, p - 1))}
                >
                  <ChevronLeft size={14} /> Previous Page
                </button>
                <button
                  type="button"
                  className="btn btn-secondary btn-xs"
                  disabled={pdfPage >= pdfPageCount}
                  onClick={() => setPdfPage((p) => Math.min(pdfPageCount, p + 1))}
                >
                  Next Page <ChevronRight size={14} />
                </button>
              </>
            ) : (
              <>
                <button
                  type="button"
                  className="btn btn-secondary btn-xs"
                  disabled={index <= 0}
                  onClick={() => {
                    setIndex((i) => Math.max(0, i - 1));
                    setZoom(1);
                    setOcrResult(null);
                  }}
                >
                  <ChevronLeft size={14} /> Previous
                </button>
                <button
                  type="button"
                  className="btn btn-secondary btn-xs"
                  disabled={index >= items.length - 1}
                  onClick={() => {
                    setIndex((i) => Math.min(items.length - 1, i + 1));
                    setZoom(1);
                    setOcrResult(null);
                  }}
                >
                  Next <ChevronRight size={14} />
                </button>
              </>
            )}
          </div>
        )}

        {(ocrStatus || ocrResult) && (
          <div className="note-lightbox-ocr-panel">
            <div className="note-lightbox-ocr-head">
              <strong>Extracted Text (Local OCR)</strong>
              <span className="note-preview-more">{ocrStatus}</span>
            </div>
            {ocrResult && (
              <pre className="note-lightbox-ocr-body">
                {ocrResult.text || '(No legible text detected)'}
              </pre>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
