import { useState, useMemo } from 'react';
import {
  UploadCloud,
  Search,
  X,
  AlertCircle,
  HardDrive,
  Trash2,
  FolderOpen,
  Database,
  Copy,
  Check,
  Zap,
} from 'lucide-react';
import { useApp } from '../context/AppContext';
import { useAuth } from '../context/AuthContext';
import AnimatedVaultUploader from '../components/vault/AnimatedVaultUploader';
import UploadCard from '../components/uploads/UploadCard';
import MediaPreviewModal from '../components/uploads/MediaPreviewModal';
import EditUploadModal from '../components/uploads/EditUploadModal';
import Modal from '../components/ui/Modal';
import EmptyStateCard from '../components/common/EmptyStateCard';
import type { UserUpload } from '../types';
import { formatFileSize, validateUploadFile } from '../services/uploadService';
import { MEDIA_VAULT_SETUP_SQL, copySetupSqlToClipboard } from '../services/uploadSetupSql';
import { formatSafeErrorMessage } from '../utils/errorUtils';

type SortOption = 'newest' | 'oldest' | 'largest' | 'smallest' | 'name';

interface UploadsPageProps {
  hideTitle?: boolean;
  onValidationError?: (message: string) => void;
  validateFile?: (file: File) => boolean;
}

export default function UploadsPage({
  hideTitle = false,
  onValidationError,
  validateFile,
}: UploadsPageProps) {
  const { uploads, uploadFile, removeUpload, updateUpload, error } = useApp();
  const { user, isGuest } = useAuth();
  const displayError = error ? (typeof error === 'string' && error !== '[object Object]' ? error : formatSafeErrorMessage(error)) : null;

  const [searchQuery, setSearchQuery] = useState('');
  const [selectedCategory, setSelectedCategory] = useState<string>('all');
  const [sortOption, setSortOption] = useState<SortOption>('newest');
  const [showUploadZone, setShowUploadZone] = useState(true);
  const [newlyUploadedIds, setNewlyUploadedIds] = useState<Set<string>>(() => new Set());
  const [showSetupModal, setShowSetupModal] = useState(false);
  const [copiedSql, setCopiedSql] = useState(false);

  // Modals state
  const [previewUpload, setPreviewUpload] = useState<UserUpload | null>(null);
  const [previewSignedUrl, setPreviewSignedUrl] = useState<string | null>(null);
  const [editingUpload, setEditingUpload] = useState<UserUpload | null>(null);
  const [deletingUpload, setDeletingUpload] = useState<UserUpload | null>(null);
  const [isDeleting, setIsDeleting] = useState(false);

  // Compute metrics
  const totalSizeBytes = useMemo(() => {
    return uploads.reduce((sum, u) => sum + (u.fileSize || 0), 0);
  }, [uploads]);

  const recentVaultFiles = useMemo(
    () =>
      uploads.slice(0, 6).map((u) => ({
        id: u.id,
        name: u.fileName,
        sizeLabel: formatFileSize(u.fileSize),
        previewUrl: u.category === 'image' ? u.signedUrl : undefined,
        mimeType: u.mimeType,
        note: u.description,
      })),
    [uploads]
  );

  const categoryCounts = useMemo(() => {
    const counts: Record<string, number> = {
      all: uploads.length,
      image: 0,
      video: 0,
      audio: 0,
      document: 0,
      other: 0,
    };
    for (const u of uploads) {
      if (counts[u.category] !== undefined) {
        counts[u.category]++;
      } else {
        counts.other++;
      }
    }
    return counts;
  }, [uploads]);

  // Filter and sort uploads
  const filteredUploads = useMemo(() => {
    const q = searchQuery.toLowerCase().trim();
    return uploads
      .filter((u) => {
        const matchesCategory =
          selectedCategory === 'all' || u.category === selectedCategory;
        const matchesQuery =
          !q ||
          u.fileName.toLowerCase().includes(q) ||
          (u.description && u.description.toLowerCase().includes(q));

        return matchesCategory && matchesQuery;
      })
      .sort((a, b) => {
        if (sortOption === 'newest') return b.createdAt.localeCompare(a.createdAt);
        if (sortOption === 'oldest') return a.createdAt.localeCompare(b.createdAt);
        if (sortOption === 'largest') return (b.fileSize || 0) - (a.fileSize || 0);
        if (sortOption === 'smallest') return (a.fileSize || 0) - (b.fileSize || 0);
        if (sortOption === 'name') return a.fileName.localeCompare(b.fileName);
        return 0;
      });
  }, [uploads, searchQuery, selectedCategory, sortOption]);

  const handleUploadSubmit = async (
    file: File,
    description?: string,
    onProgress?: (percent: number) => void
  ) => {
    const check = validateUploadFile(file);
    if (!check.valid || (validateFile && !validateFile(file))) {
      const msg = check.error || 'File exceeds 50 MB limit or is an unsupported file type.';
      onValidationError?.(msg);
      throw new Error(msg);
    }
    return await uploadFile(file, description, onProgress);
  };

  const handleCopySql = async () => {
    const ok = await copySetupSqlToClipboard();
    if (ok) {
      setCopiedSql(true);
      setTimeout(() => setCopiedSql(false), 3000);
    }
  };

  const handleConfirmDelete = async () => {
    if (!deletingUpload) return;
    setIsDeleting(true);
    try {
      await removeUpload(deletingUpload);
      setDeletingUpload(null);
    } finally {
      setIsDeleting(false);
    }
  };

  const CATEGORIES: { id: string; label: string }[] = [
    { id: 'all', label: `All (${categoryCounts.all})` },
    { id: 'image', label: `Photos (${categoryCounts.image})` },
    { id: 'video', label: `Videos (${categoryCounts.video})` },
    { id: 'audio', label: `Audio (${categoryCounts.audio})` },
    { id: 'document', label: `Docs (${categoryCounts.document})` },
  ];

  return (
    <div
      className="page-container pb-safe"
      style={{
        padding: hideTitle ? '0.25rem 0' : undefined,
        overflowY: hideTitle ? 'visible' : undefined,
        height: hideTitle ? 'auto' : undefined,
        minHeight: hideTitle ? 'auto' : undefined,
        maxHeight: hideTitle ? 'none' : undefined,
      }}
    >
      <style>{`
        .uploads-cat-scroll::-webkit-scrollbar {
          display: none;
          height: 0px;
        }
      `}</style>
      {/* Header */}
      <div
        style={{
          display: 'flex',
          justifyContent: hideTitle ? 'flex-end' : 'space-between',
          alignItems: 'center',
          marginBottom: '1rem',
          flexWrap: 'wrap',
          gap: '0.75rem',
        }}
      >
        {!hideTitle && (
          <div>
            <h1 className="page-title">
              <span
                style={{
                  width: '30px',
                  height: '30px',
                  borderRadius: 'var(--radius-md)',
                  background: 'var(--accent-soft)',
                  border: '1px solid var(--accent-border)',
                  color: 'var(--accent)',
                  display: 'inline-flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  flexShrink: 0,
                }}
              >
                <FolderOpen size={16} />
              </span>
              <span>Media Vault &amp; Uploads</span>
            </h1>
            <p className="page-subtitle">
              Encrypted personal progress storage: project attachments, study notes, audio memos, and recordings.
            </p>
          </div>
        )}

        <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
          <button
            type="button"
            className="btn btn-secondary"
            onClick={() => setShowSetupModal(true)}
            id="open-setup-sql-btn"
            title="View Supabase Storage & Database Setup SQL"
          >
            <Database size={15} />
            Setup SQL
          </button>
          <button
            type="button"
            className="btn btn-primary"
            onClick={() => setShowUploadZone((v) => !v)}
            id="toggle-upload-btn"
          >
            <UploadCloud size={16} />
            {showUploadZone ? 'Hide Uploader' : 'Upload Files'}
          </button>
        </div>
      </div>

      {/* Guest Mode Warning Banner */}
      {isGuest && (
        <div className="alert alert-warning" style={{ alignItems: 'center', marginBottom: 'var(--space-5)' }}>
          <AlertCircle size={18} style={{ flexShrink: 0 }} />
          <div>
            <strong>Guest Demo Mode: </strong>
            Cloud Media Vault requires an authenticated Supabase account to store and stream files securely. Please sign in or create an account to upload files.
          </div>
        </div>
      )}

      {/* System Error Banner */}
      {displayError && (
        <div className="alert alert-error" role="alert" style={{ marginBottom: 'var(--space-5)' }}>
          <AlertCircle size={18} style={{ flexShrink: 0, marginTop: '2px' }} />
          <div style={{ flex: 1, display: 'flex', flexDirection: 'column', gap: '6px' }}>
            <span>{displayError}</span>
            {(displayError.includes('media-vault') || displayError.includes('user_uploads') || displayError.includes('SQL migration')) && (
              <div style={{ display: 'flex', alignItems: 'center', gap: '8px', marginTop: '4px', flexWrap: 'wrap' }}>
                <button
                  type="button"
                  className="btn btn-primary btn-sm"
                  onClick={handleCopySql}
                >
                  {copiedSql ? <Check size={14} /> : <Copy size={14} />}
                  {copiedSql ? 'Copied to Clipboard!' : 'Copy Supabase SQL Migration'}
                </button>
                <button
                  type="button"
                  className="btn btn-secondary btn-sm"
                  onClick={() => setShowSetupModal(true)}
                >
                  View Setup Guide
                </button>
              </div>
            )}
          </div>
        </div>
      )}

      {/* Vault Storage Summary Cards */}
      <div
        className="stats-grid"
        style={{ marginBottom: 'var(--space-5)' }}
      >
        <div className="card" style={{ padding: 'var(--space-4)' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '8px', color: 'var(--text-muted)', fontSize: 'var(--text-xs)', fontWeight: 600 }}>
            <HardDrive size={14} style={{ color: 'var(--accent)' }} /> Total Files
          </div>
          <div className="tabular-nums" style={{ fontSize: '1.4rem', fontWeight: 700, marginTop: '4px', color: 'var(--text-primary)' }}>
            {uploads.length}
          </div>
        </div>

        <div className="card" style={{ padding: 'var(--space-4)' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '8px', color: 'var(--text-muted)', fontSize: 'var(--text-xs)', fontWeight: 600 }}>
            <FolderOpen size={14} style={{ color: 'var(--success)' }} /> Storage Used
          </div>
          <div className="tabular-nums" style={{ fontSize: '1.4rem', fontWeight: 700, marginTop: '4px', color: 'var(--text-primary)' }}>
            {formatFileSize(totalSizeBytes)}
          </div>
        </div>

        <div className="card" style={{ padding: 'var(--space-4)' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '8px', color: 'var(--text-muted)', fontSize: 'var(--text-xs)', fontWeight: 600 }}>
            <Zap size={14} style={{ color: 'var(--info)' }} /> Max File Size
          </div>
          <div className="tabular-nums" style={{ fontSize: '1.4rem', fontWeight: 700, marginTop: '4px', color: 'var(--text-primary)', display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
            <span>50 MB</span>
            <span className="badge badge-info">
              TUS Resumable
            </span>
          </div>
        </div>
      </div>

      {/* Animated Cloud Dropzone & Live Upload Queue */}
      {showUploadZone && (
        <div style={{ marginBottom: 'var(--space-6)' }}>
          <AnimatedVaultUploader
            onUpload={handleUploadSubmit}
            onUploadComplete={(uploaded) => {
              const id = (uploaded as { id?: string } | null)?.id;
              if (id) {
                setNewlyUploadedIds((prev) => new Set(prev).add(id));
              }
            }}
            onUpdateFileNote={async (fileId, note) => {
              await updateUpload(fileId, { description: note });
            }}
            recentFiles={recentVaultFiles}
            destinationLabel="Digital Vault"
            disabled={!user}
            onValidationError={onValidationError}
          />
        </div>
      )}

      {/* Search, Filter & Sort Controls */}
      <div
        style={{
          display: 'flex',
          flexDirection: 'column',
          gap: '0.75rem',
          marginBottom: '1.25rem',
        }}
      >
        <div style={{ display: 'flex', gap: '0.75rem', flexWrap: 'wrap' }}>
          {/* Search bar */}
          <div style={{ flex: '1 1 240px', position: 'relative' }}>
            <Search
              size={16}
              style={{
                position: 'absolute',
                left: '0.85rem',
                top: '50%',
                transform: 'translateY(-50%)',
                color: 'var(--text-muted)',
              }}
            />
            <input
              type="text"
              className="input"
              placeholder="Search files by name or description…"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              style={{ paddingLeft: '2.4rem', paddingRight: searchQuery ? '2.4rem' : '0.9rem' }}
            />
            {searchQuery && (
              <button
                type="button"
                className="btn btn-ghost btn-icon"
                onClick={() => setSearchQuery('')}
                aria-label="Clear search"
                style={{
                  position: 'absolute',
                  right: '0.35rem',
                  top: '50%',
                  transform: 'translateY(-50%)',
                  width: '24px',
                  height: '24px',
                }}
              >
                <X size={14} />
              </button>
            )}
          </div>

          {/* Sort dropdown */}
          <div style={{ flexShrink: 0 }}>
            <select
              className="input select"
              value={sortOption}
              onChange={(e) => setSortOption(e.target.value as SortOption)}
              style={{ minWidth: '150px' }}
              aria-label="Sort files"
            >
              <option value="newest">Newest First</option>
              <option value="oldest">Oldest First</option>
              <option value="largest">Largest Size</option>
              <option value="smallest">Smallest Size</option>
              <option value="name">Name (A-Z)</option>
            </select>
          </div>
        </div>

        {/* Category Pills */}
        <div
          className="uploads-cat-scroll"
          style={{
            display: 'flex',
            gap: '0.5rem',
            overflowX: 'auto',
            paddingBottom: '4px',
            WebkitOverflowScrolling: 'touch',
            scrollbarWidth: 'none',
            msOverflowStyle: 'none',
          }}
        >
          {CATEGORIES.map((cat) => (
            <button
              key={cat.id}
              type="button"
              className={`btn btn-sm ${selectedCategory === cat.id ? 'btn-primary' : 'btn-secondary'}`}
              onClick={() => setSelectedCategory(cat.id)}
              style={{ flexShrink: 0, fontSize: '0.78rem' }}
            >
              {cat.label}
            </button>
          ))}
        </div>
      </div>

      {/* Uploads Grid */}
      {filteredUploads.length > 0 ? (
        <div
          style={{
            display: 'grid',
            gridTemplateColumns: 'repeat(auto-fill, minmax(min(100%, 220px), 1fr))',
            gap: '1rem',
          }}
        >
          {filteredUploads.map((upload) => (
            <div key={upload.id} style={{ position: 'relative' }}>
              {newlyUploadedIds.has(upload.id) && (
                <span
                  style={{
                    position: 'absolute',
                    top: '8px',
                    left: '8px',
                    zIndex: 4,
                    padding: '2px 7px',
                    borderRadius: '999px',
                    background: '#10b981',
                    color: '#022c22',
                    fontSize: '10px',
                    fontWeight: 800,
                    letterSpacing: '0.04em',
                    boxShadow: '0 2px 8px rgba(16, 185, 129, 0.35)',
                  }}
                >
                  NEW
                </span>
              )}
              <UploadCard
                upload={upload}
                onPreview={(u, url) => {
                  setPreviewUpload(u);
                  setPreviewSignedUrl(url);
                }}
                onEdit={(u) => setEditingUpload(u)}
                onDelete={(u) => setDeletingUpload(u)}
              />
            </div>
          ))}
        </div>
      ) : (
        /* Empty State */
        <EmptyStateCard
          icon={<FolderOpen size={24} />}
          message={
            searchQuery || selectedCategory !== 'all'
              ? 'No matching files found for your current filter.'
              : 'No files in your vault yet. Keep screenshots, audio memos, and PDFs stored safely.'
          }
          actionLabel={searchQuery || selectedCategory !== 'all' ? 'Clear Filters' : 'Upload First File'}
          onAction={() => {
            if (searchQuery || selectedCategory !== 'all') {
              setSearchQuery('');
              setSelectedCategory('all');
            } else {
              setShowUploadZone(true);
            }
          }}
        />
      )}

      {/* Media Preview Modal */}
      <MediaPreviewModal
        upload={previewUpload}
        signedUrl={previewSignedUrl}
        isOpen={Boolean(previewUpload && previewSignedUrl)}
        onClose={() => {
          setPreviewUpload(null);
          setPreviewSignedUrl(null);
        }}
      />

      {/* Edit Metadata Modal */}
      {editingUpload && (
        <EditUploadModal
          key={editingUpload.id}
          upload={editingUpload}
          isOpen={Boolean(editingUpload)}
          onClose={() => setEditingUpload(null)}
          onSave={async (id, updates) => {
            await updateUpload(id, updates);
          }}
        />
      )}

      {/* Delete Confirmation Modal */}
      {deletingUpload && (
        <Modal
          isOpen={Boolean(deletingUpload)}
          onClose={() => setDeletingUpload(null)}
          title="Delete File from Vault"
          maxWidth="440px"
        >
          <div style={{ display: 'flex', flexDirection: 'column', gap: '1rem' }}>
            <p style={{ color: 'var(--text-secondary)', fontSize: '0.88rem', margin: 0 }}>
              Are you sure you want to permanently delete <strong>{deletingUpload.fileName}</strong>?
            </p>
            <div className="alert alert-error" role="alert">
              <AlertCircle size={16} style={{ flexShrink: 0, marginTop: '1px' }} />
              <span>
                This will remove both the actual file object from Supabase Storage and its metadata. This action cannot be undone.
              </span>
            </div>

            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '0.75rem', marginTop: '0.5rem' }}>
              <button
                type="button"
                className="btn btn-secondary"
                onClick={() => setDeletingUpload(null)}
                disabled={isDeleting}
              >
                Cancel
              </button>
              <button
                type="button"
                className="btn btn-danger"
                onClick={handleConfirmDelete}
                disabled={isDeleting}
              >
                <Trash2 size={14} />
                {isDeleting ? 'Deleting…' : 'Delete Permanently'}
              </button>
            </div>
          </div>
        </Modal>
      )}

      {/* Supabase Storage & Database Setup Modal */}
      {showSetupModal && (
        <Modal
          isOpen={showSetupModal}
          onClose={() => setShowSetupModal(false)}
          title="Supabase Storage & Database Setup"
          maxWidth="680px"
        >
          <div style={{ display: 'flex', flexDirection: 'column', gap: '1rem' }}>
            <p style={{ color: 'var(--text-secondary)', fontSize: '0.86rem', margin: 0, lineHeight: 1.5 }}>
              To enable private, encrypted file uploads up to <strong>50 MB</strong> with TUS resumable chunks and Row Level Security, run this idempotent SQL migration once in your Supabase project.
            </p>

            <div className="alert alert-info" style={{ alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap' }}>
              <div style={{ fontSize: '0.8rem', color: 'var(--text-primary)' }}>
                <strong>Step 1:</strong> Copy SQL script &nbsp;→&nbsp; <strong>Step 2:</strong> Go to Supabase Dashboard &nbsp;→&nbsp; <strong>Step 3:</strong> Paste in <strong>SQL Editor</strong> & click <strong>Run</strong>.
              </div>
              <button
                type="button"
                className="btn btn-primary btn-sm"
                onClick={handleCopySql}
                style={{ flexShrink: 0 }}
              >
                {copiedSql ? <Check size={14} /> : <Copy size={14} />}
                {copiedSql ? 'Copied!' : 'Copy SQL'}
              </button>
            </div>

            <div style={{ position: 'relative' }}>
              <pre
                style={{
                  background: 'var(--bg-surface-2)',
                  border: '1px solid var(--border)',
                  borderRadius: 'var(--radius-md)',
                  padding: '1rem',
                  fontSize: '0.75rem',
                  maxHeight: '260px',
                  overflowY: 'auto',
                  fontFamily: 'var(--font-mono)',
                  color: 'var(--text-primary)',
                  margin: 0,
                  whiteSpace: 'pre-wrap',
                }}
              >
                {MEDIA_VAULT_SETUP_SQL.trim()}
              </pre>
            </div>

            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '0.75rem' }}>
              <button
                type="button"
                className="btn btn-secondary"
                onClick={() => setShowSetupModal(false)}
              >
                Close
              </button>
              <button
                type="button"
                className="btn btn-primary"
                onClick={handleCopySql}
              >
                {copiedSql ? <Check size={14} /> : <Copy size={14} />}
                {copiedSql ? 'Copied to Clipboard!' : 'Copy Migration SQL'}
              </button>
            </div>
          </div>
        </Modal>
      )}
    </div>
  );
}
