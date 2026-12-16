import React, { useRef, useState, useCallback, useEffect, useId } from 'react';
import {
  Check,
  CheckCircle2,
  Cloud,
  FileText,
  Film,
  FolderOpen,
  Image as ImageIcon,
  Lock,
  Music,
  RotateCcw,
} from 'lucide-react';
import { SAFE_UPLOAD_ACCEPT, validateUploadFile } from '../../services/uploadService';
import { formatSafeErrorMessage } from '../../utils/errorUtils';
import './AnimatedVaultUploader.css';

export interface RecentVaultItem {
  id: string;
  name: string;
  sizeLabel: string;
  previewUrl?: string;
  mimeType?: string;
  note?: string;
  isNew?: boolean;
}

interface QueueItem {
  id: string;
  file: File;
  previewUrl?: string;
  note?: string;
  status: 'queued' | 'uploading' | 'error' | 'done';
  progress: number;
  errorMsg?: string;
}

export interface AnimatedVaultUploaderProps {
  /** Legacy callback signature used across existing Life OS pages */
  onUpload?: (
    file: File,
    description?: string,
    onProgress?: (percent: number) => void
  ) => Promise<unknown>;
  /** Alternate callback signature */
  onUploadFile?: (
    file: File,
    onProgress: (percent: number) => void,
    note?: string
  ) => Promise<unknown>;
  onUploadComplete?: (uploaded: unknown) => void;
  onUpdateFileNote?: (fileId: string, note: string) => Promise<void> | void;
  recentFiles?: RecentVaultItem[];
  maxFileSizeMB?: number;
  destinationLabel?: string;
  onCompleteBatch?: () => void;
  disabled?: boolean;
  onValidationError?: (message: string) => void;
}

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

function renderTypeIcon(mime?: string) {
  if (mime?.startsWith('image/')) return <ImageIcon size={18} />;
  if (mime?.startsWith('video/')) return <Film size={18} />;
  if (mime?.startsWith('audio/')) return <Music size={18} />;
  return <FileText size={18} />;
}

export const AnimatedVaultUploader: React.FC<AnimatedVaultUploaderProps> = ({
  onUpload,
  onUploadFile,
  onUploadComplete,
  onUpdateFileNote,
  recentFiles = [],
  maxFileSizeMB = 50,
  destinationLabel = 'Digital Vault',
  onCompleteBatch,
  disabled = false,
  onValidationError,
}) => {
  const inputRef = useRef<HTMLInputElement>(null);
  const previewUrlsRef = useRef<Set<string>>(new Set());
  const statusMapRef = useRef<Map<string, QueueItem['status']>>(new Map());
  const batchRecordsRef = useRef<
    Array<{ queueId: string; uploadedId?: string; syncedNote: string }>
  >([]);
  const finishTimerRef = useRef<number | null>(null);
  const noteDebounceTimerRef = useRef<number | null>(null);
  const uid = useId().replace(/:/g, '');

  const [queue, setQueue] = useState<QueueItem[]>([]);
  const [isDragging, setIsDragging] = useState(false);
  const [note, setNote] = useState('');
  const noteRef = useRef(note);
  const [stage, setStage] = useState<'idle' | 'uploading' | 'finishing' | 'done' | 'error'>('idle');
  const [isSavingNote, setIsSavingNote] = useState(false);
  const [newlyAdded, setNewlyAdded] = useState<RecentVaultItem[]>([]);

  useEffect(() => {
    noteRef.current = note;
  }, [note]);

  // Cleanup object URLs and pending timers only on unmount
  useEffect(() => {
    const urls = previewUrlsRef.current;
    return () => {
      urls.forEach((url) => URL.revokeObjectURL(url));
      urls.clear();
      if (finishTimerRef.current !== null) {
        window.clearTimeout(finishTimerRef.current);
      }
      if (noteDebounceTimerRef.current !== null) {
        window.clearTimeout(noteDebounceTimerRef.current);
      }
    };
  }, []);

  const syncBatchStage = useCallback(() => {
    const statuses = Array.from(statusMapRef.current.values());
    if (statuses.length === 0) {
      setStage('idle');
      return;
    }
    if (statuses.some((s) => s === 'uploading' || s === 'queued')) {
      setStage('uploading');
      return;
    }
    if (statuses.some((s) => s === 'error')) {
      setStage('error');
      return;
    }
    setStage('finishing');
    if (finishTimerRef.current !== null) {
      window.clearTimeout(finishTimerRef.current);
    }
    finishTimerRef.current = window.setTimeout(() => {
      finishTimerRef.current = null;
      setStage('done');
      onCompleteBatch?.();
    }, 450);
  }, [onCompleteBatch]);

  const runSingleUpload = useCallback(
    async (item: QueueItem, currentNote: string) => {
      const maxBytes = maxFileSizeMB * 1024 * 1024;
      let validationError: string | undefined;

      if (item.file.size > maxBytes) {
        validationError = `Exceeds ${maxFileSizeMB} MB limit`;
      } else {
        const validation = validateUploadFile(item.file);
        if (!validation.valid) {
          validationError = validation.error || 'Unsupported file type';
        }
      }

      if (validationError) {
        statusMapRef.current.set(item.id, 'error');
        onValidationError?.(validationError);
        setQueue((prev) =>
          prev.map((q) =>
            q.id === item.id
              ? { ...q, status: 'error', progress: 0, errorMsg: validationError }
              : q
          )
        );
        return false;
      }

      statusMapRef.current.set(item.id, 'uploading');
      setQueue((prev) =>
        prev.map((q) =>
          q.id === item.id ? { ...q, status: 'uploading', progress: 6, errorMsg: undefined } : q
        )
      );

      const handleProgress = (pct: number) => {
        const clamped = Math.max(0, Math.min(100, Math.round(pct)));
        setQueue((prev) =>
          prev.map((q) => (q.id === item.id ? { ...q, progress: clamped } : q))
        );
      };

      const trimmedNote = currentNote.trim() || undefined;

      try {
        let uploaded: unknown;
        if (onUploadFile) {
          uploaded = await onUploadFile(item.file, handleProgress, trimmedNote);
        } else if (onUpload) {
          uploaded = await onUpload(item.file, trimmedNote, handleProgress);
        } else {
          throw new Error('Upload handler is not configured.');
        }

        statusMapRef.current.set(item.id, 'done');
        setQueue((prev) =>
          prev.map((q) => (q.id === item.id ? { ...q, status: 'done', progress: 100 } : q))
        );
        onUploadComplete?.(uploaded);

        const uploadedMeta = uploaded as
          | { id?: string; description?: string; notes?: string; note?: string }
          | null
          | undefined;
        const resolvedId = uploadedMeta?.id || item.id;
        const resolvedNote =
          uploadedMeta?.description?.trim() ||
          uploadedMeta?.notes?.trim() ||
          uploadedMeta?.note?.trim() ||
          trimmedNote;

        batchRecordsRef.current.push({
          queueId: item.id,
          uploadedId: uploadedMeta?.id,
          syncedNote: resolvedNote || '',
        });

        setNewlyAdded((prev) => [
          {
            id: resolvedId,
            name: item.file.name,
            sizeLabel: formatBytes(item.file.size),
            previewUrl: item.previewUrl,
            mimeType: item.file.type,
            note: resolvedNote,
            isNew: true,
          },
          ...prev,
        ]);

        // If user edited the note while this file was in flight, sync immediately
        const latestTrimmed = noteRef.current.trim();
        if (uploadedMeta?.id && latestTrimmed && latestTrimmed !== (resolvedNote || '') && onUpdateFileNote) {
          void Promise.resolve(onUpdateFileNote(uploadedMeta.id, latestTrimmed)).then(() => {
            const rec = batchRecordsRef.current.find((r) => r.queueId === item.id);
            if (rec) rec.syncedNote = latestTrimmed;
            setNewlyAdded((prev) =>
              prev.map((n) => (n.id === resolvedId ? { ...n, note: latestTrimmed } : n))
            );
          }).catch(() => {});
        }
        return true;
      } catch (err) {
        const message = formatSafeErrorMessage(err, 'Upload failed');
        statusMapRef.current.set(item.id, 'error');
        setQueue((prev) =>
          prev.map((q) =>
            q.id === item.id ? { ...q, status: 'error', errorMsg: message } : q
          )
        );
        return false;
      }
    },
    [maxFileSizeMB, onUpdateFileNote, onUpload, onUploadComplete, onUploadFile, onValidationError]
  );

  const enqueueFiles = useCallback(
    async (fileList: FileList | File[]) => {
      if (disabled) return;
      const files = Array.from(fileList);
      if (files.length === 0) return;

      if (finishTimerRef.current !== null) {
        window.clearTimeout(finishTimerRef.current);
        finishTimerRef.current = null;
      }

      if (stage === 'done') {
        statusMapRef.current.clear();
        batchRecordsRef.current = [];
      }

      const items: QueueItem[] = files.map((file, idx) => {
        const previewUrl = file.type.startsWith('image/') ? URL.createObjectURL(file) : undefined;
        if (previewUrl) previewUrlsRef.current.add(previewUrl);
        const id = `${Date.now()}-${idx}-${file.name}`;
        statusMapRef.current.set(id, 'queued');
        return {
          id,
          file,
          previewUrl,
          note: noteRef.current,
          status: 'queued',
          progress: 0,
        };
      });

      setQueue((prev) => (stage === 'done' ? items : [...prev, ...items]));
      setStage('uploading');

      for (const item of items) {
        await runSingleUpload(item, noteRef.current);
      }

      syncBatchStage();
    },
    [disabled, runSingleUpload, stage, syncBatchStage]
  );

  const flushBatchNoteUpdates = useCallback(
    async (rawNote: string) => {
      if (noteDebounceTimerRef.current !== null) {
        window.clearTimeout(noteDebounceTimerRef.current);
        noteDebounceTimerRef.current = null;
      }

      const trimmed = rawNote.trim();
      const batch = batchRecordsRef.current;
      if (batch.length === 0) return;

      const batchIds = new Set(
        batch.flatMap((entry) =>
          entry.uploadedId ? [entry.uploadedId, entry.queueId] : [entry.queueId]
        )
      );

      setNewlyAdded((prev) =>
        prev.map((n) =>
          batchIds.has(n.id) ? { ...n, note: trimmed || undefined } : n
        )
      );

      if (!onUpdateFileNote) return;

      const pendingUpdates = batch.filter(
        (entry) => entry.uploadedId && entry.syncedNote !== trimmed
      );
      if (pendingUpdates.length === 0) return;

      setIsSavingNote(true);
      try {
        await Promise.all(
          pendingUpdates.map(async (entry) => {
            if (!entry.uploadedId) return;
            await onUpdateFileNote(entry.uploadedId, trimmed);
            entry.syncedNote = trimmed;
          })
        );
      } finally {
        setIsSavingNote(false);
      }
    },
    [onUpdateFileNote]
  );

  const handleNoteChange = (nextValue: string) => {
    noteRef.current = nextValue;
    setNote(nextValue);

    if (batchRecordsRef.current.length === 0) return;

    const trimmed = nextValue.trim();
    const batchIds = new Set(
      batchRecordsRef.current.flatMap((entry) =>
        entry.uploadedId ? [entry.uploadedId, entry.queueId] : [entry.queueId]
      )
    );
    setNewlyAdded((prev) =>
      prev.map((n) =>
        batchIds.has(n.id) ? { ...n, note: trimmed || undefined } : n
      )
    );

    if (noteDebounceTimerRef.current !== null) {
      window.clearTimeout(noteDebounceTimerRef.current);
    }
    noteDebounceTimerRef.current = window.setTimeout(() => {
      void flushBatchNoteUpdates(noteRef.current);
    }, 350);
  };

  const handleRetry = async (item: QueueItem) => {
    if (disabled) return;
    if (finishTimerRef.current !== null) {
      window.clearTimeout(finishTimerRef.current);
      finishTimerRef.current = null;
    }
    setStage('uploading');
    const retryNote = noteRef.current.trim() ? noteRef.current : (item.note || '');
    await runSingleUpload(item, retryNote);
    syncBatchStage();
  };

  const activeItem = queue.find((q) => q.status === 'uploading');
  const hasError = queue.some((q) => q.status === 'error');
  const completedCount = queue.filter((q) => q.status === 'done').length;
  const overallPct =
    queue.length === 0
      ? 0
      : Math.round(queue.reduce((sum, q) => sum + q.progress, 0) / queue.length);

  const mergedRecent = [
    ...newlyAdded,
    ...recentFiles.filter(
      (r) => !newlyAdded.some((n) => n.id === r.id || n.name === r.name)
    ),
  ].slice(0, 6);

  const handleResetOrBrowse = async () => {
    if (disabled || isSavingNote) return;
    if (stage === 'done') {
      try {
        await flushBatchNoteUpdates(noteRef.current);
      } catch (err) {
        onValidationError?.(formatSafeErrorMessage(err, 'Failed to save file note'));
        return;
      }
      statusMapRef.current.clear();
      batchRecordsRef.current = [];
      setQueue([]);
      noteRef.current = '';
      setNote('');
      setStage('idle');
      return;
    }
    inputRef.current?.click();
  };

  const blueGradId = `avuCloudBlue-${uid}`;
  const greenGradId = `avuCloudGreen-${uid}`;
  const shineGradId = `avuCloudShine-${uid}`;
  const visualStage = stage === 'error' ? 'idle' : stage;

  return (
    <div className="avu-shell">
      <input
        ref={inputRef}
        type="file"
        accept={SAFE_UPLOAD_ACCEPT}
        multiple
        disabled={disabled}
        style={{ display: 'none' }}
        onChange={(e) => {
          if (e.target.files) void enqueueFiles(e.target.files);
          e.target.value = '';
        }}
      />

      {/* LEFT: INTERACTIVE CLOUD DROPZONE */}
      <div
        role="button"
        tabIndex={disabled ? -1 : 0}
        aria-disabled={disabled}
        aria-label={`Upload files to ${destinationLabel}`}
        className={`avu-dropzone ${isDragging ? 'is-dragging' : ''} ${stage === 'done' ? 'is-done' : ''
          } ${disabled ? 'is-disabled' : ''}`}
        onClick={() => {
          if (!disabled) inputRef.current?.click();
        }}
        onKeyDown={(e) => {
          if (!disabled && (e.key === 'Enter' || e.key === ' ')) {
            e.preventDefault();
            inputRef.current?.click();
          }
        }}
        onDragOver={(e) => {
          e.preventDefault();
          if (!disabled) setIsDragging(true);
        }}
        onDragLeave={(e) => {
          if (!e.currentTarget.contains(e.relatedTarget as Node)) {
            setIsDragging(false);
          }
        }}
        onDrop={(e) => {
          e.preventDefault();
          setIsDragging(false);
          if (!disabled && e.dataTransfer.files?.length) void enqueueFiles(e.dataTransfer.files);
        }}
      >
        <div className="avu-top-pill">
          <Cloud size={13} />
          <span>Uploading to {destinationLabel}</span>
        </div>

        <div
          className={`avu-stage ${stage === 'uploading' || stage === 'finishing' ? 'is-uploading' : ''} ${hasError ? 'is-error' : ''
            } ${stage === 'done' ? 'is-done' : ''}`}
        >
          <div className="avu-sonar" />
          <div className="avu-sonar delay" />

          {/* Vertical suction beam + flying active card */}
          {activeItem && (
            <>
              <div className="avu-suction-beam" />
              <div className="avu-flying-card" key={activeItem.id}>
                {activeItem.previewUrl ? (
                  <img src={activeItem.previewUrl} alt={activeItem.file.name} />
                ) : (
                  renderTypeIcon(activeItem.file.type)
                )}
              </div>
            </>
          )}

          {/* Glossy 3D Cloud SVG */}
          <div className="avu-cloud-wrap">
            <svg width="118" height="86" viewBox="0 0 118 86" fill="none">
              <defs>
                <linearGradient id={blueGradId} x1="59" y1="6" x2="59" y2="82" gradientUnits="userSpaceOnUse">
                  <stop stopColor="#60A5FA" />
                  <stop offset="1" stopColor="#2563EB" />
                </linearGradient>
                <linearGradient id={greenGradId} x1="59" y1="6" x2="59" y2="82" gradientUnits="userSpaceOnUse">
                  <stop stopColor="#4ADE80" />
                  <stop offset="1" stopColor="#16A34A" />
                </linearGradient>
                <linearGradient id={shineGradId} x1="59" y1="8" x2="59" y2="48" gradientUnits="userSpaceOnUse">
                  <stop stopColor="#FFFFFF" stopOpacity="0.45" />
                  <stop offset="1" stopColor="#FFFFFF" stopOpacity="0" />
                </linearGradient>
              </defs>

              <path
                d="M31 78H88C101.807 78 113 66.807 113 53C113 40.28 103.49 29.78 91.18 28.21C87.17 15.32 75.15 6 61 6C44.9 6 31.65 18.08 29.76 33.68C17.42 35.14 8 45.65 8 58.35C8 69.2 18.3 78 31 78Z"
                fill={stage === 'done' ? `url(#${greenGradId})` : `url(#${blueGradId})`}
              />
              <path
                d="M34 72H86C96 72 104 64 104 54C104 44 96 36 86 35C83 22 73 12 61 12C48 12 37 22 35 35C24 37 16 45 16 56C16 65 24 72 34 72Z"
                fill={`url(#${shineGradId})`}
              />

              {stage === 'done' ? (
                <path
                  className="avu-check-path"
                  d="M45 50L55.5 60L75 39"
                  stroke="#FFFFFF"
                  strokeWidth="6"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
              ) : (
                <path
                  d="M59 61V37M59 37L49 47M59 37L69 47"
                  stroke="#FFFFFF"
                  strokeWidth="5.5"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
              )}
            </svg>
            {hasError && <span className="avu-error-badge">!</span>}
          </div>

          {(stage === 'idle' || stage === 'error') && (
            <>
              <div className="avu-drop-title">
                {disabled ? 'Sign in to upload files' : 'Drag & drop files here'}
              </div>
              <div className="avu-drop-sub">
                {disabled ? (
                  'Cloud Media Vault requires an account'
                ) : (
                  <>
                    or <span>Browse</span> from your device
                  </>
                )}
              </div>
            </>
          )}
        </div>

        <div className="avu-footer-meta">
          <div className="avu-format-chips">
            <span>PNG</span>
            <span>JPG</span>
            <span>PDF</span>
            <span>MP4</span>
            <span>ZIP</span>
          </div>
          <span>Up to {maxFileSizeMB} MB each</span>
        </div>
      </div>

      {/* RIGHT: LIVE UPLOAD QUEUE */}
      <div className="avu-queue-card">
        <div>
          <div className="avu-queue-header">
            <div>
              <div className="avu-queue-title">
                {stage === 'idle' && 'Upload files'}
                {stage === 'uploading' && 'Uploading files'}
                {stage === 'finishing' && 'Almost there'}
                {stage === 'done' && 'All files uploaded'}
                {stage === 'error' && 'Upload needs attention'}
              </div>
              <div className="avu-queue-sub">
                PNG, JPG, PDF or MP4 · up to {maxFileSizeMB} MB
              </div>
            </div>
            <span className="avu-encrypted-pill">
              <Lock size={11} /> Encrypted
            </span>
          </div>
        </div>

        {queue.length === 0 ? (
          <div className="avu-idle-stack">
            <div className="avu-fan-cards">
              <div className="avu-fan-card left"><FileText size={20} /></div>
              <div className="avu-fan-card center"><ImageIcon size={22} /></div>
              <div className="avu-fan-card right"><Film size={20} /></div>
            </div>
            <div className="avu-row-name">Photos, documents and videos</div>
            <div className="avu-row-meta">Drop multiple files at a time</div>
          </div>
        ) : (
          <div className="avu-queue-list">
            {queue.map((item) => (
              <div
                key={item.id}
                className={`avu-row ${item.status === 'error' ? 'is-error' : ''}`}
              >
                {item.status === 'uploading' && (
                  <div className="avu-row-fill" style={{ width: `${item.progress}%` }} />
                )}

                <div className="avu-row-thumb">
                  {item.previewUrl ? (
                    <img src={item.previewUrl} alt={item.file.name} />
                  ) : (
                    renderTypeIcon(item.file.type)
                  )}
                </div>

                <div className="avu-row-info">
                  <div className="avu-row-name">{item.file.name}</div>
                  <div className={`avu-row-meta ${item.status === 'error' ? 'err' : ''}`}>
                    {item.status === 'error'
                      ? item.errorMsg || 'Upload failed'
                      : `${formatBytes(item.file.size)}${item.status === 'done' ? ' · Uploaded' : ''
                      }`}
                  </div>
                </div>

                <div className="avu-row-right">
                  {item.status === 'uploading' && `${item.progress}%`}
                  {item.status === 'queued' && 'Queued'}
                  {item.status === 'done' && <CheckCircle2 size={18} color="#16a34a" />}
                  {item.status === 'error' && (
                    <button
                      type="button"
                      className="avu-retry-btn"
                      onClick={() => void handleRetry(item)}
                    >
                      <RotateCcw size={11} /> Retry
                    </button>
                  )}
                </div>
              </div>
            ))}
          </div>
        )}

        <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
          <input
            type="text"
            className="avu-note-input"
            placeholder="Add a short note for these files..."
            value={note}
            onChange={(e) => handleNoteChange(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && batchRecordsRef.current.length > 0) {
                e.preventDefault();
                void flushBatchNoteUpdates(noteRef.current);
              }
            }}
            onBlur={() => {
              if (batchRecordsRef.current.length > 0) {
                void flushBatchNoteUpdates(noteRef.current);
              }
            }}
            disabled={disabled}
          />

          <button
            type="button"
            className={`avu-cta-btn is-${visualStage}`}
            onClick={() => void handleResetOrBrowse()}
            disabled={disabled || isSavingNote || stage === 'uploading' || stage === 'finishing'}
          >
            {stage === 'uploading' && (
              <div className="avu-cta-fill" style={{ width: `${overallPct}%` }} />
            )}

            {(stage === 'idle' || stage === 'error') && (
              <span className="avu-cta-label">
                <FolderOpen size={15} /> Browse files
              </span>
            )}

            {stage === 'uploading' && (
              <>
                <span className="avu-cta-label">
                  Uploading {Math.min(completedCount + 1, queue.length)} of {queue.length}
                </span>
                <span className="avu-cta-label">{overallPct}%</span>
              </>
            )}

            {stage === 'finishing' && (
              <span className="avu-cta-label">Finishing up...</span>
            )}

            {stage === 'done' && (
              <span className="avu-cta-label">
                <Check size={16} /> {isSavingNote ? 'Saving note...' : 'Done'}
              </span>
            )}
          </button>
        </div>
      </div>

      {/* BOTTOM: RECENT STRIP WITH SLIDE-IN "NEW" BADGES */}
      {mergedRecent.length > 0 && (
        <div className="avu-recent-wrap">
          <div className="avu-recent-head">
            <span>Recent in {destinationLabel} ({mergedRecent.length})</span>
          </div>
          <div className="avu-recent-grid">
            {mergedRecent.map((item) => (
              <div key={item.id} className={`avu-recent-card ${item.isNew ? 'is-new' : ''}`}>
                {item.isNew && <span className="avu-new-badge">NEW</span>}
                <div className="avu-recent-preview">
                  {item.previewUrl ? (
                    <img src={item.previewUrl} alt={item.name} />
                  ) : (
                    renderTypeIcon(item.mimeType)
                  )}
                </div>
                <div className="avu-row-name" title={item.name}>{item.name}</div>
                <div className="avu-row-meta">{item.sizeLabel}</div>
                {item.note && (
                  <div className="avu-recent-note" title={item.note}>
                    {item.note}
                  </div>
                )}
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
};

export default AnimatedVaultUploader;