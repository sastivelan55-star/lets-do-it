import { useState, useEffect } from 'react';
import {
  Image,
  Video,
  Music,
  FileText,
  File,
  Download,
  Trash2,
  Edit2,
  Eye,
  Loader2,
  Share2,
} from 'lucide-react';
import type { UserUpload, UploadCategory } from '../../types';
import { formatFileSize } from '../../services/uploadService';
import { useApp } from '../../context/AppContext';
import { formatSafeErrorMessage } from '../../utils/errorUtils';

interface UploadCardProps {
  upload: UserUpload;
  onPreview: (upload: UserUpload, signedUrl: string) => void;
  onEdit: (upload: UserUpload) => void;
  onDelete: (upload: UserUpload) => void;
}

const CATEGORY_ICONS: Record<UploadCategory, React.ReactNode> = {
  image: <Image size={20} color="var(--info)" />,
  video: <Video size={20} color="var(--danger)" />,
  audio: <Music size={20} color="var(--accent)" />,
  document: <FileText size={20} color="var(--success)" />,
  other: <File size={20} color="var(--text-muted)" />,
};

const CATEGORY_TOKENS: Record<UploadCategory, { fg: string; bg: string; border: string }> = {
  image: { fg: 'var(--info)', bg: 'var(--info-soft)', border: 'var(--info-border)' },
  video: { fg: 'var(--danger)', bg: 'var(--danger-soft)', border: 'var(--danger-border)' },
  audio: { fg: 'var(--accent)', bg: 'var(--accent-soft)', border: 'var(--accent-border)' },
  document: { fg: 'var(--success)', bg: 'var(--success-soft)', border: 'var(--success-border)' },
  other: { fg: 'var(--text-secondary)', bg: 'var(--bg-surface)', border: 'var(--border)' },
};

export default function UploadCard({
  upload,
  onPreview,
  onEdit,
  onDelete,
}: UploadCardProps) {
  const { getDownloadUrl, updateUpload } = useApp();
  const [signedUrl, setSignedUrl] = useState<string | undefined>(upload.signedUrl);
  const [isLoadingUrl, setIsLoadingUrl] = useState(false);
  const [isDownloading, setIsDownloading] = useState(false);
  const [shareFile, setShareFile] = useState<File>();
  const [sharing, setSharing] = useState(false);
  const [shareMessage, setShareMessage] = useState('');

  const handleShare = async () => {
    if (sharing) return;
    if (shareFile && navigator.share && navigator.canShare?.({ files: [shareFile] })) {
      try { await navigator.share({ files: [shareFile], title: upload.fileName }); setShareMessage(''); }
      catch (error) { if (!(error instanceof Error && error.name === 'AbortError')) setShareMessage('Sharing failed. Please try again.'); }
      return;
    }
    setSharing(true); setShareMessage('Preparing file…');
    try {
      const response = await fetch(await getDownloadUrl(upload.filePath));
      if (!response.ok) throw new Error('File unavailable');
      const file = new window.File([await response.blob()], upload.fileName, { type: upload.mimeType });
      if (!navigator.share || !navigator.canShare?.({ files: [file] })) { setShareMessage('File sharing is unavailable here. Use Download instead.'); return; }
      setShareFile(file); setShareMessage('File ready. Tap Share again.');
    } catch { setShareMessage('Could not prepare file. Please retry.'); }
    finally { setSharing(false); }
  };
  const [isEditingNote, setIsEditingNote] = useState(false);
  const [noteDraft, setNoteDraft] = useState('');
  const [isSavingNote, setIsSavingNote] = useState(false);

  const handleSaveInlineNote = async (e?: React.SyntheticEvent) => {
    e?.preventDefault();
    if (isSavingNote) return;
    setIsSavingNote(true);
    try {
      await updateUpload(upload.id, { description: noteDraft.trim() });
      setIsEditingNote(false);
    } finally {
      setIsSavingNote(false);
    }
  };

  // Lazy-load thumbnail URL for images
  useEffect(() => {
    let isMounted = true;
    if (upload.category === 'image' && !signedUrl) {
      getDownloadUrl(upload.filePath)
        .then((url) => {
          if (isMounted) setSignedUrl(url);
        })
        .catch(() => {
          // Graceful fallback: card displays standard Image icon
        });
    }
    return () => {
      isMounted = false;
    };
  }, [upload.category, upload.filePath, signedUrl, getDownloadUrl]);

  const handlePreviewClick = async () => {
    if (signedUrl) {
      onPreview(upload, signedUrl);
      return;
    }
    setIsLoadingUrl(true);
    try {
      const url = await getDownloadUrl(upload.filePath);
      setSignedUrl(url);
      onPreview(upload, url);
    } catch (err: unknown) {
      alert(`Could not generate preview link: ${formatSafeErrorMessage(err)}`);
    } finally {
      setIsLoadingUrl(false);
    }
  };

  const handleDownloadClick = async () => {
    setIsDownloading(true);
    try {
      const url = signedUrl || (await getDownloadUrl(upload.filePath));
      const a = document.createElement('a');
      a.href = url;
      a.download = upload.fileName;
      a.target = '_blank';
      a.rel = 'noopener noreferrer';
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
    } catch (err: unknown) {
      alert(`Download failed: ${formatSafeErrorMessage(err)}`);
    } finally {
      setIsDownloading(false);
    }
  };

  const formattedDate = new Date(upload.createdAt).toLocaleDateString(undefined, {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
  });

  return (
    <div
      className="card"
      style={{
        display: 'flex',
        flexDirection: 'column',
        justifyContent: 'space-between',
        padding: 'var(--space-3)',
        gap: 'var(--space-2_5)',
        minWidth: 0,
      }}
    >
      {/* Top Media / Thumbnail Area */}
      <div
        onClick={handlePreviewClick}
        style={{
          width: '100%',
          height: '130px',
          borderRadius: 'var(--radius-md)',
          background: 'var(--bg-surface-2)',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          overflow: 'hidden',
          cursor: 'pointer',
          position: 'relative',
          border: '1px solid var(--border-subtle)',
        }}
      >
        {upload.category === 'image' && signedUrl ? (
          <img
            src={signedUrl}
            alt={upload.fileName}
            loading="lazy"
            style={{
              width: '100%',
              height: '100%',
              objectFit: 'cover',
            }}
          />
        ) : (
          <div
            style={{
              width: '44px',
              height: '44px',
              borderRadius: 'var(--radius-lg)',
              background: CATEGORY_TOKENS[upload.category].bg,
              border: `1px solid ${CATEGORY_TOKENS[upload.category].border}`,
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
            }}
          >
            {CATEGORY_ICONS[upload.category]}
          </div>
        )}

        {/* Category Pill Tag */}
        <span
          className="badge"
          style={{
            position: 'absolute',
            top: '8px',
            right: '8px',
            background: 'var(--bg-elevated)',
            borderColor: CATEGORY_TOKENS[upload.category].border,
            color: CATEGORY_TOKENS[upload.category].fg,
            fontSize: 'var(--text-2xs)',
            textTransform: 'uppercase',
            letterSpacing: 'var(--tracking-wide)',
          }}
        >
          {upload.category}
        </span>
      </div>

      {/* File Info */}
      <div style={{ minWidth: 0, flex: 1 }}>
        <p
          title={upload.fileName}
          style={{
            fontWeight: 600,
            fontSize: 'var(--text-base)',
            color: 'var(--text-primary)',
            margin: '0 0 4px 0',
            whiteSpace: 'nowrap',
            overflow: 'hidden',
            textOverflow: 'ellipsis',
          }}
        >
          {upload.fileName}
        </p>

        <div className="tabular-nums" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', fontSize: 'var(--text-xs)', color: 'var(--text-muted)' }}>
          <span>{formatFileSize(upload.fileSize)}</span>
          <span>{formattedDate}</span>
        </div>

        {isEditingNote ? (
          <form onSubmit={handleSaveInlineNote} style={{ display: 'flex', flexDirection: 'column', gap: '6px', marginTop: '6px' }}>
            <input
              type="text"
              className="input"
              value={noteDraft}
              onChange={(e) => setNoteDraft(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Escape') {
                  setIsEditingNote(false);
                }
              }}
              placeholder="Add a short note..."
              autoFocus
              disabled={isSavingNote}
              style={{ fontSize: 'var(--text-xs)', padding: '5px 8px', minHeight: '30px' }}
            />
            <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
              <button
                type="submit"
                disabled={isSavingNote}
                className="btn btn-primary btn-xs"
                style={{ fontSize: '0.7rem', padding: '3px 9px' }}
              >
                {isSavingNote ? 'Saving…' : 'Save'}
              </button>
              <button
                type="button"
                onClick={() => setIsEditingNote(false)}
                className="btn btn-secondary btn-xs"
                style={{ fontSize: '0.7rem', padding: '3px 9px' }}
              >
                Cancel
              </button>
            </div>
          </form>
        ) : (
          <div style={{ marginTop: '6px' }}>
            {upload.description && (
              <p
                title={upload.description}
                style={{
                  fontSize: 'var(--text-xs)',
                  color: 'var(--text-secondary)',
                  margin: '0 0 4px 0',
                  lineHeight: 1.35,
                  overflow: 'hidden',
                  textOverflow: 'ellipsis',
                  display: '-webkit-box',
                  WebkitLineClamp: 2,
                  WebkitBoxOrient: 'vertical',
                  wordBreak: 'break-word',
                }}
              >
                {upload.description}
              </p>
            )}
            <button
              type="button"
              onClick={() => {
                setNoteDraft(upload.description || '');
                setIsEditingNote(true);
              }}
              style={{
                background: 'transparent',
                border: 'none',
                padding: 0,
                fontSize: '0.71rem',
                fontWeight: 600,
                color: 'var(--accent)',
                cursor: 'pointer',
                display: 'inline-flex',
                alignItems: 'center',
                gap: '4px',
              }}
            >
              <Edit2 size={10} />
              <span>{upload.description ? 'Edit note' : '+ Add note'}</span>
            </button>
          </div>
        )}
      </div>

      {shareMessage && <small role="status">{shareMessage}</small>}
      {/* Action Bar */}
      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          borderTop: '1px solid var(--border-subtle)',
          paddingTop: 'var(--space-2)',
          gap: '4px',
        }}
      >
        <button
          type="button"
          className="btn btn-secondary btn-sm"
          onClick={handlePreviewClick}
          disabled={isLoadingUrl}
          style={{ flex: 1 }}
        >
          {isLoadingUrl ? <Loader2 size={13} className="animate-spin" /> : <Eye size={13} />}
          <span>Preview</span>
        </button>

        <button
          type="button"
          className="btn btn-ghost btn-icon"
          onClick={handleShare}
          disabled={sharing}
          title="Share file"
          aria-label="Share file"
          style={{ width: '30px', height: '30px', minHeight: '30px' }}
        >
          <Share2 size={14} />
        </button>
        <button
          type="button"
          className="btn btn-ghost btn-icon"
          onClick={handleDownloadClick}
          disabled={isDownloading}
          title="Download file"
          aria-label="Download file"
          style={{ width: '30px', height: '30px', minHeight: '30px' }}
        >
          {isDownloading ? <Loader2 size={14} className="animate-spin" /> : <Download size={14} />}
        </button>

        <button
          type="button"
          className="btn btn-ghost btn-icon"
          onClick={() => onEdit(upload)}
          title="Edit description or name"
          aria-label="Edit file metadata"
          style={{ width: '30px', height: '30px', minHeight: '30px' }}
        >
          <Edit2 size={14} />
        </button>

        <button
          type="button"
          className="btn btn-ghost btn-icon"
          onClick={() => onDelete(upload)}
          title="Delete file"
          aria-label="Delete file"
          style={{ width: '30px', height: '30px', minHeight: '30px', color: 'var(--danger)' }}
        >
          <Trash2 size={14} />
        </button>
      </div>
    </div>
  );
}
