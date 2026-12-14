import { useEffect, useMemo, useRef, useState, type ChangeEvent, type DragEvent } from 'react';
import {
  CheckCircle2,
  File as FileIcon,
  FileText,
  Film,
  Image as ImageIcon,
  Music,
  RotateCcw,
  UploadCloud,
  X,
} from 'lucide-react';
import { formatFileSize, SAFE_UPLOAD_ACCEPT, validateUploadFile } from '../../services/uploadService';
import { formatSafeErrorMessage } from '../../utils/errorUtils';

export interface AnimatedVaultUploaderProps {
  onUpload: (file: File, description?: string, onProgress?: (percent: number) => void) => Promise<unknown>;
  onUploadComplete?: (uploaded: unknown) => void;
  disabled?: boolean;
  onValidationError?: (message: string) => void;
}

export interface QueuedUploadItem {
  id: string;
  file: File;
  previewUrl?: string;
  status: 'pending' | 'uploading' | 'success' | 'error';
  progress: number;
  errorMessage?: string;
}

function getFileTypeIcon(mime: string) {
  if (mime.startsWith('image/')) return <ImageIcon size={16} style={{ color: '#38bdf8' }} />;
  if (mime.startsWith('video/')) return <Film size={16} style={{ color: '#a855f7' }} />;
  if (mime.startsWith('audio/')) return <Music size={16} style={{ color: '#f472b6' }} />;
  if (mime.includes('pdf') || mime.startsWith('text/')) return <FileText size={16} style={{ color: '#34d399' }} />;
  return <FileIcon size={16} style={{ color: 'var(--text-muted)' }} />;
}

export default function AnimatedVaultUploader({
  onUpload,
  onUploadComplete,
  disabled = false,
  onValidationError,
}: AnimatedVaultUploaderProps) {
  const [queue, setQueue] = useState<QueuedUploadItem[]>([]);
  const [description, setDescription] = useState('');
  const [isDragging, setIsDragging] = useState(false);
  const [inlineError, setInlineError] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const processingRef = useRef(false);
  const descriptionRef = useRef(description);

  useEffect(() => {
    descriptionRef.current = description;
  }, [description]);

  // Revoke object URLs on unmount
  useEffect(() => {
    return () => {
      queue.forEach((item) => {
        if (item.previewUrl) URL.revokeObjectURL(item.previewUrl);
      });
    };
  }, [queue]);

  const uploadSingleItem = async (item: QueuedUploadItem) => {
    setQueue((prev) =>
      prev.map((q) =>
        q.id === item.id ? { ...q, status: 'uploading', progress: 5, errorMessage: undefined } : q
      )
    );
    try {
      const result = await onUpload(
        item.file,
        descriptionRef.current.trim() || undefined,
        (pct) => {
          setQueue((prev) =>
            prev.map((q) => (q.id === item.id ? { ...q, progress: Math.max(5, Math.min(99, pct)) } : q))
          );
        }
      );
      setQueue((prev) =>
        prev.map((q) => (q.id === item.id ? { ...q, status: 'success', progress: 100 } : q))
      );
      onUploadComplete?.(result);
    } catch (err) {
      const msg = formatSafeErrorMessage(err, 'Upload failed.');
      setQueue((prev) =>
        prev.map((q) => (q.id === item.id ? { ...q, status: 'error', errorMessage: msg } : q))
      );
    }
  };

  const runQueue = async (itemsToRun: QueuedUploadItem[]) => {
    if (processingRef.current || itemsToRun.length === 0) return;
    processingRef.current = true;
    try {
      for (const item of itemsToRun) {
        await uploadSingleItem(item);
      }
    } finally {
      processingRef.current = false;
    }
  };

  const enqueueFiles = (files: File[]) => {
    const accepted: QueuedUploadItem[] = [];
    const rejected: string[] = [];

    for (const file of files) {
      const check = validateUploadFile(file);
      if (!check.valid) {
        rejected.push(`"${file.name}": ${check.error || 'Exceeds 50 MB limit or unsupported format.'}`);
        continue;
      }
      accepted.push({
        id: `${file.name}-${file.size}-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
        file,
        previewUrl: file.type.startsWith('image/') ? URL.createObjectURL(file) : undefined,
        status: 'pending',
        progress: 0,
      });
    }

    if (rejected.length > 0) {
      const errText =
        rejected.length === 1 ? rejected[0] : `${rejected.length} files rejected — ${rejected[0]}`;
      setInlineError(errText);
      onValidationError?.(errText);
    } else {
      setInlineError(null);
    }

    if (accepted.length > 0) {
      setQueue((prev) => [...prev, ...accepted]);
      void runQueue(accepted);
    }
  };

  const handleDrop = (e: DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setIsDragging(false);
    if (disabled || !e.dataTransfer.files?.length) return;
    enqueueFiles(Array.from(e.dataTransfer.files));
  };

  const handleFileInput = (e: ChangeEvent<HTMLInputElement>) => {
    if (!e.target.files?.length) return;
    enqueueFiles(Array.from(e.target.files));
    if (fileInputRef.current) fileInputRef.current.value = '';
  };

  const handleRetryOne = (item: QueuedUploadItem) => {
    if (disabled || item.status === 'uploading') return;
    void uploadSingleItem(item);
  };

  const handleRemoveItem = (id: string) => {
    setQueue((prev) => {
      const target = prev.find((i) => i.id === id);
      if (target?.previewUrl) URL.revokeObjectURL(target.previewUrl);
      return prev.filter((i) => i.id !== id);
    });
  };

  const stats = useMemo(() => {
    const total = queue.length;
    const uploading = queue.filter((q) => q.status === 'uploading' || q.status === 'pending').length;
    const succeeded = queue.filter((q) => q.status === 'success').length;
    const failed = queue.filter((q) => q.status === 'error').length;
    const overallPct =
      total > 0 ? Math.round(queue.reduce((sum, item) => sum + item.progress, 0) / total) : 0;
    const allDone = total > 0 && uploading === 0 && failed === 0 && succeeded === total;
    return { total, uploading, succeeded, failed, overallPct, allDone };
  }, [queue]);

  const primaryButtonLabel = useMemo(() => {
    if (stats.uploading > 0) {
      if (stats.overallPct >= 95) return 'Finishing up…';
      const currentIdx = Math.min(stats.total, stats.succeeded + stats.failed + 1);
      return `Uploading ${currentIdx} of ${stats.total} (${stats.overallPct}%)`;
    }
    if (stats.allDone) return 'Done';
    return 'Browse Files';
  }, [stats]);

  const handlePrimaryClick = () => {
    if (stats.allDone) {
      queue.forEach((item) => {
        if (item.previewUrl) URL.revokeObjectURL(item.previewUrl);
      });
      setQueue([]);
      setDescription('');
      return;
    }
    fileInputRef.current?.click();
  };

  return (
    <div
      style={{
        display: 'grid',
        gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 290px), 1fr))',
        gap: '1rem',
        padding: '1rem',
        borderRadius: '18px',
        background: 'var(--bg-card)',
        border: '1px solid var(--border)',
      }}
    >
      {/* LEFT PANEL: Animated Cloud Dropzone */}
      <div
        onDragOver={(e) => {
          e.preventDefault();
          if (!disabled) setIsDragging(true);
        }}
        onDragLeave={(e) => {
          e.preventDefault();
          setIsDragging(false);
        }}
        onDrop={handleDrop}
        onClick={() => !disabled && fileInputRef.current?.click()}
        role="button"
        tabIndex={0}
        aria-label="Drop files here or browse from device"
        onKeyDown={(e) => {
          if ((e.key === 'Enter' || e.key === ' ') && !disabled) {
            e.preventDefault();
            fileInputRef.current?.click();
          }
        }}
        style={{
          position: 'relative',
          minHeight: '220px',
          borderRadius: '14px',
          border: `2px dashed ${
            isDragging
              ? 'var(--accent)'
              : stats.allDone
                ? 'var(--success, #10b981)'
                : 'var(--border)'
          }`,
          background: isDragging
            ? 'var(--accent-soft)'
            : stats.allDone
              ? 'rgba(16, 185, 129, 0.08)'
              : 'var(--bg-surface)',
          display: 'flex',
          flexDirection: 'column',
          alignItems: 'center',
          justifyContent: 'center',
          textAlign: 'center',
          padding: '1.5rem',
          cursor: disabled ? 'not-allowed' : 'pointer',
          transition: 'all 0.2s ease',
          overflow: 'hidden',
        }}
      >
        <input
          ref={fileInputRef}
          type="file"
          multiple
          accept={SAFE_UPLOAD_ACCEPT}
          onChange={handleFileInput}
          disabled={disabled}
          style={{ display: 'none' }}
        />

        {/* Animated Cloud / Success State */}
        <div
          style={{
            width: '64px',
            height: '64px',
            borderRadius: '50%',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            background: stats.allDone
              ? 'rgba(16, 185, 129, 0.16)'
              : 'var(--accent-soft)',
            color: stats.allDone ? '#10b981' : 'var(--accent)',
            boxShadow:
              stats.uploading > 0
                ? '0 0 24px rgba(139, 92, 246, 0.45)'
                : stats.allDone
                  ? '0 0 20px rgba(16, 185, 129, 0.3)'
                  : 'none',
            transition: 'all 0.25s ease',
            marginBottom: '0.85rem',
          }}
          className={stats.uploading > 0 ? 'animate-pulse' : ''}
        >
          {stats.allDone ? <CheckCircle2 size={30} /> : <UploadCloud size={30} />}
        </div>

        {/* Moving file chips animation when uploading */}
        {stats.uploading > 0 && (
          <div style={{ display: 'flex', gap: '6px', marginBottom: '0.6rem', flexWrap: 'wrap', justifyContent: 'center' }}>
            {queue
              .filter((q) => q.status === 'uploading')
              .slice(0, 3)
              .map((q) => (
                <span
                  key={q.id}
                  className="animate-bounce"
                  style={{
                    fontSize: '10px',
                    fontWeight: 600,
                    padding: '2px 8px',
                    borderRadius: '999px',
                    background: 'var(--accent-soft)',
                    color: 'var(--accent)',
                    border: '1px solid var(--accent-border)',
                  }}
                >
                  ↑ {q.file.name.slice(0, 14)}
                </span>
              ))}
          </div>
        )}

        <div style={{ fontSize: '0.92rem', fontWeight: 700, color: 'var(--text-primary)' }}>
          {stats.allDone
            ? 'All files uploaded safely'
            : stats.uploading > 0
              ? 'Syncing files to Cloud Vault…'
              : 'Drag & drop files here or Browse from your device'}
        </div>
        <div style={{ fontSize: '0.76rem', color: 'var(--text-muted)', marginTop: '4px' }}>
          Up to 50 MB per file · Images, video, audio, PDF &amp; documents
        </div>

        {inlineError && (
          <div style={{ marginTop: '0.65rem', fontSize: '0.74rem', color: 'var(--danger, #f87171)', fontWeight: 600 }}>
            {inlineError}
          </div>
        )}
      </div>

      {/* RIGHT PANEL: Live Upload Queue */}
      <div
        style={{
          display: 'flex',
          flexDirection: 'column',
          justifyContent: 'space-between',
          gap: '0.75rem',
          padding: '0.85rem',
          borderRadius: '14px',
          background: 'var(--bg-surface)',
          border: '1px solid var(--border)',
          minHeight: '220px',
        }}
      >
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
          <span style={{ fontSize: '0.82rem', fontWeight: 700, color: 'var(--text-primary)' }}>
            Upload Queue ({queue.length})
          </span>
          {stats.total > 0 && (
            <span className="tabular-nums" style={{ fontSize: '0.72rem', color: 'var(--text-muted)' }}>
              {stats.succeeded}/{stats.total} completed
            </span>
          )}
        </div>

        <div style={{ flex: 1, maxHeight: '190px', overflowY: 'auto', display: 'flex', flexDirection: 'column', gap: '8px' }}>
          {queue.length === 0 ? (
            <div style={{ margin: 'auto', textAlign: 'center', fontSize: '0.78rem', color: 'var(--text-muted)', padding: '1rem 0' }}>
              Queued files with live progress will appear here.
            </div>
          ) : (
            queue.map((item) => (
              <div
                key={item.id}
                style={{
                  display: 'flex',
                  flexDirection: 'column',
                  gap: '5px',
                  padding: '8px 10px',
                  borderRadius: '10px',
                  background: 'var(--bg-card)',
                  border:
                    item.status === 'error'
                      ? '1px solid rgba(239, 68, 68, 0.45)'
                      : '1px solid var(--border)',
                }}
              >
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '8px' }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '8px', minWidth: 0, flex: 1 }}>
                    {item.previewUrl ? (
                      <img
                        src={item.previewUrl}
                        alt=""
                        style={{ width: '28px', height: '28px', borderRadius: '6px', objectFit: 'cover', flexShrink: 0 }}
                      />
                    ) : (
                      getFileTypeIcon(item.file.type)
                    )}
                    <div style={{ minWidth: 0, flex: 1 }}>
                      <div
                        style={{
                          fontSize: '0.78rem',
                          fontWeight: 600,
                          color: 'var(--text-primary)',
                          whiteSpace: 'nowrap',
                          overflow: 'hidden',
                          textOverflow: 'ellipsis',
                        }}
                        title={item.file.name}
                      >
                        {item.file.name}
                      </div>
                      <div style={{ fontSize: '0.68rem', color: 'var(--text-muted)' }}>
                        {formatFileSize(item.file.size)} ·{' '}
                        {item.status === 'success'
                          ? 'Uploaded'
                          : item.status === 'error'
                            ? item.errorMessage || 'Failed'
                            : `${item.progress}%`}
                      </div>
                    </div>
                  </div>

                  <div style={{ display: 'flex', alignItems: 'center', gap: '4px', flexShrink: 0 }}>
                    {item.status === 'error' && (
                      <button
                        type="button"
                        onClick={() => handleRetryOne(item)}
                        className="btn btn-danger btn-xs"
                        style={{ fontSize: '0.68rem', padding: '3px 8px' }}
                      >
                        <RotateCcw size={11} />
                        <span>Retry</span>
                      </button>
                    )}
                    {item.status !== 'uploading' && (
                      <button
                        type="button"
                        onClick={() => handleRemoveItem(item.id)}
                        aria-label={`Remove ${item.file.name}`}
                        style={{ background: 'none', border: 'none', color: 'var(--text-muted)', cursor: 'pointer', padding: '2px' }}
                      >
                        <X size={14} />
                      </button>
                    )}
                  </div>
                </div>

                {/* Real-time progress bar */}
                <div style={{ height: '4px', borderRadius: '999px', background: 'rgba(255,255,255,0.08)', overflow: 'hidden' }}>
                  <div
                    style={{
                      width: `${item.progress}%`,
                      height: '100%',
                      background:
                        item.status === 'error'
                          ? '#ef4444'
                          : item.status === 'success'
                            ? '#10b981'
                            : 'var(--accent)',
                      transition: 'width 0.15s ease',
                    }}
                  />
                </div>
              </div>
            ))
          )}
        </div>

        <input
          type="text"
          className="input"
          value={description}
          onChange={(e) => setDescription(e.target.value)}
          placeholder="Optional note / description for uploaded files…"
          style={{ fontSize: '0.78rem' }}
        />

        <button
          type="button"
          disabled={disabled || stats.uploading > 0}
          onClick={handlePrimaryClick}
          className="btn btn-primary btn-sm"
          style={{ width: '100%', justifyContent: 'center' }}
        >
          {primaryButtonLabel}
        </button>
      </div>
    </div>
  );
}
