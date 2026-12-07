import { useState, useRef, useEffect, useCallback } from 'react';
import {
  UploadCloud,
  FileBox,
  AlertCircle,
  X,
} from 'lucide-react';
import { useApp } from '../context/AppContext';
import { VaultProvider, useVault } from '../context/VaultContext';
import { validateUploadFile, formatFileSize, MAX_FILE_SIZE_BYTES } from '../services/uploadService';
import UploadsPage from './UploadsPage';
import VaultHeader from '../components/vault/VaultHeader';
import VaultCollectionsBar from '../components/vault/VaultCollectionsBar';
import VaultFilterBar from '../components/vault/VaultFilterBar';
import VaultResourceCard from '../components/vault/VaultResourceCard';
import VaultAddModal from '../components/vault/VaultAddModal';
import VaultDetailModal from '../components/vault/VaultDetailModal';
import VaultCollectionModal from '../components/vault/VaultCollectionModal';
import VaultEmptyState from '../components/vault/VaultEmptyState';

export type VaultTab = 'uploads' | 'resources';

interface VaultPageProps {
  initialTab?: VaultTab;
}

function VaultResourcesContent({
  onValidationError,
}: {
  onValidationError?: (message: string) => void;
}) {
  const {
    filteredResources,
    resources,
    isLoading,
    viewMode,
    isAddModalOpen,
    setIsAddModalOpen,
    searchQuery,
    selectedType,
    selectedTag,
    activeCollectionId,
  } = useVault();

  const [quickInitialUrl, setQuickInitialUrl] = useState<string | undefined>(undefined);

  const handleQuickUrlSubmit = (url: string) => {
    setQuickInitialUrl(url);
    setIsAddModalOpen(true);
  };

  const hasAnyFilterActive =
    Boolean(searchQuery) ||
    selectedType !== 'all' ||
    Boolean(selectedTag) ||
    Boolean(activeCollectionId);

  return (
    <>
      {/* Header with Welcome, Quick Save Bar, & Stats */}
      <VaultHeader onQuickUrlSubmit={handleQuickUrlSubmit} />

      {/* Collections Carousel / Bar */}
      <VaultCollectionsBar />

      {/* Filter and Search Bar */}
      <VaultFilterBar />

      {/* Resources Display Area */}
      {isLoading ? (
        <div
          style={{
            display: 'grid',
            gridTemplateColumns: 'repeat(auto-fill, minmax(min(100%, 230px), 1fr))',
            gap: '1rem',
            marginTop: '0.75rem',
          }}
        >
          {[1, 2, 3, 4, 5, 6, 7, 8].map((i) => (
            <div
              key={i}
              style={{
                height: '220px',
                borderRadius: 'var(--radius-lg)',
                background: 'var(--bg-surface-2)',
                border: '1px solid var(--border)',
                animation: 'pulse 1.8s ease infinite',
              }}
            />
          ))}
        </div>
      ) : filteredResources.length === 0 ? (
        <VaultEmptyState isFiltered={hasAnyFilterActive || resources.length > 0} />
      ) : viewMode === 'compact' ? (
        <div style={{ display: 'flex', flexDirection: 'column' }}>
          {filteredResources.map((res) => (
            <VaultResourceCard key={res.id} resource={res} viewMode="compact" />
          ))}
        </div>
      ) : viewMode === 'masonry' ? (
        <div
          style={{
            columns: 'auto 230px',
            columnGap: '1rem',
          }}
        >
          {filteredResources.map((res) => (
            <div
              key={res.id}
              style={{
                breakInside: 'avoid',
                marginBottom: '1rem',
              }}
            >
              <VaultResourceCard resource={res} viewMode="masonry" />
            </div>
          ))}
        </div>
      ) : (
        <div
          style={{
            display: 'grid',
            gridTemplateColumns: 'repeat(auto-fill, minmax(min(100%, 230px), 1fr))',
            gap: '1rem',
          }}
        >
          {filteredResources.map((res) => (
            <VaultResourceCard key={res.id} resource={res} viewMode="grid" />
          ))}
        </div>
      )}

      {/* Add / Edit Resource Modal */}
      <VaultAddModal
        isOpen={isAddModalOpen}
        onClose={() => {
          setIsAddModalOpen(false);
          setQuickInitialUrl(undefined);
        }}
        initialUrl={quickInitialUrl}
        onValidationError={onValidationError}
      />

      {/* Full Resource Detail Modal */}
      <VaultDetailModal />

      {/* Collection Create / Edit Modal */}
      <VaultCollectionModal />
    </>
  );
}

export default function VaultPage({ initialTab = 'uploads' }: VaultPageProps) {
  const [activeTab, setActiveTab] = useState<VaultTab>(initialTab);
  const { uploads } = useApp();
  const [uploadErrorToast, setUploadErrorToast] = useState<string | null>(null);
  const toastTimerRef = useRef<number | null>(null);

  useEffect(() => {
    return () => {
      if (toastTimerRef.current !== null) {
        window.clearTimeout(toastTimerRef.current);
      }
    };
  }, []);

  const showUploadErrorToast = useCallback((message: string) => {
    if (toastTimerRef.current !== null) {
      window.clearTimeout(toastTimerRef.current);
    }
    setUploadErrorToast(message);
    toastTimerRef.current = window.setTimeout(() => {
      setUploadErrorToast(null);
      toastTimerRef.current = null;
    }, 5500);
  }, []);

  const dismissUploadErrorToast = useCallback(() => {
    if (toastTimerRef.current !== null) {
      window.clearTimeout(toastTimerRef.current);
      toastTimerRef.current = null;
    }
    setUploadErrorToast(null);
  }, []);

  // Expose helper so dropzones and modals validate against the same 50 MB / safe-type rules
  const validateFileBeforeUpload = useCallback(
    (file: File): boolean => {
      const check = validateUploadFile(file);
      if (!check.valid) {
        showUploadErrorToast(
          check.error ||
            `File exceeds ${formatFileSize(MAX_FILE_SIZE_BYTES)} max limit or uses an unsupported format.`
        );
        return false;
      }
      return true;
    },
    [showUploadErrorToast]
  );

  const TABS: { id: VaultTab; label: string; icon: React.ReactNode; color: string; count?: number }[] = [
    {
      id: 'uploads',
      label: 'Media Vault',
      icon: <UploadCloud size={14} />,
      color: '#38bdf8',
      count: uploads.length,
    },
    {
      id: 'resources',
      label: 'Digital Library',
      icon: <FileBox size={14} />,
      color: '#c084fc',
    },
  ];

  return (
    <div
      className="composite-page"
      style={{
        maxWidth: '100vw',
        overflowX: 'hidden',
        boxSizing: 'border-box',
        width: '100%',
        height: '100%',
      }}
    >
      {/* Top Header with Tab Switcher */}
      <header className="composite-header">
        <div className="composite-header-top">
          <div>
            <h1 className="composite-title">
              <span
                style={{
                  width: '28px',
                  height: '28px',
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
                <FileBox size={15} />
              </span>
              <span>Personal Digital Vault</span>
            </h1>
            <p className="composite-subtitle">
              Encrypted cloud files, media storage, bookmarks, and digital resource library
            </p>
          </div>

          {/* Subtab Switcher */}
          <div className="section-tabs" role="tablist" aria-label="Vault sections">
            {TABS.map((tab) => (
              <button
                key={tab.id}
                type="button"
                role="tab"
                aria-selected={activeTab === tab.id}
                className={`section-tab ${activeTab === tab.id ? 'active' : ''}`}
                onClick={() => setActiveTab(tab.id)}
              >
                <span style={{ color: activeTab === tab.id ? tab.color : 'inherit', display: 'flex' }}>
                  {tab.icon}
                </span>
                <span>{tab.label}</span>
                {typeof tab.count === 'number' && (
                  <span
                    className="badge tabular-nums"
                    style={{
                      marginLeft: '0.15rem',
                      padding: '1px 6px',
                      fontSize: '0.7rem',
                    }}
                  >
                    {tab.count}
                  </span>
                )}
              </button>
            ))}
          </div>
        </div>
      </header>

      {/* Scrollable Content Area */}
      <div
        className="composite-content"
        style={{
          padding: 'clamp(0.75rem, 2vw, 1.5rem)',
          paddingBottom: '6rem',
          maxWidth: '1440px',
          width: '100%',
          margin: '0 auto',
          boxSizing: 'border-box',
        }}
      >
        {uploadErrorToast && (
          <div
            className="alert alert-error"
            role="alert"
            style={{
              alignItems: 'center',
              justifyContent: 'space-between',
              marginBottom: 'var(--space-4)',
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', gap: 'var(--space-2)', minWidth: 0 }}>
              <AlertCircle size={17} style={{ flexShrink: 0 }} />
              <span>{uploadErrorToast}</span>
            </div>
            <button
              type="button"
              onClick={dismissUploadErrorToast}
              aria-label="Dismiss upload error"
              className="btn-icon"
              style={{
                width: '26px',
                height: '26px',
                border: 'none',
                background: 'transparent',
                color: 'var(--danger)',
              }}
            >
              <X size={15} />
            </button>
          </div>
        )}

        {activeTab === 'uploads' ? (
          <UploadsPage
            hideTitle
            onValidationError={showUploadErrorToast}
            validateFile={validateFileBeforeUpload}
          />
        ) : (
          <VaultProvider>
            <VaultResourcesContent onValidationError={showUploadErrorToast} />
          </VaultProvider>
        )}
      </div>
    </div>
  );
}
