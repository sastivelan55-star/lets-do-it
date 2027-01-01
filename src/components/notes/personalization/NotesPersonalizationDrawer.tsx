import { useEffect, useState } from 'react';
import {
  BookOpen,
  Eye,
  Film,
  FolderOpen,
  LayoutTemplate,
  Lock,
  RotateCcw,
  Shield,
  SlidersHorizontal,
  X,
} from 'lucide-react';
import {
  BUILTIN_SMART_COLLECTIONS,
} from '../../../utils/noteOrganization';
import { BUILTIN_NOTE_TEMPLATES } from '../../../utils/noteTemplates';
import {
  DEFAULT_NOTES_ACCOUNT_PREFS,
  DEFAULT_NOTES_DEVICE_PREFS,
  NOTE_ACCENT_PALETTE,
  type NotesAccountPreferences,
  type NotesDevicePreferences,
  type NotePreviewStyle,
} from '../../../types/notesOrganization';

export type PersonalizationSection =
  | 'appearance'
  | 'preview'
  | 'organization'
  | 'reading'
  | 'privacy'
  | 'media';

interface NotesPersonalizationDrawerProps {
  isOpen: boolean;
  devicePrefs: NotesDevicePreferences;
  accountPrefs: NotesAccountPreferences;
  unlockedCount: number;
  categories: string[];
  onPreviewDevicePrefs: (next: NotesDevicePreferences) => void;
  onSavePreferences: (device: NotesDevicePreferences, account: NotesAccountPreferences) => Promise<void> | void;
  onLockAllUnlocked: () => void;
  onClose: () => void;
}

const SECTIONS: { id: PersonalizationSection; label: string; icon: typeof SlidersHorizontal }[] = [
  { id: 'appearance', label: 'Appearance', icon: SlidersHorizontal },
  { id: 'preview', label: 'Previews', icon: Eye },
  { id: 'organization', label: 'Organization', icon: FolderOpen },
  { id: 'reading', label: 'Reading', icon: BookOpen },
  { id: 'privacy', label: 'Privacy', icon: Lock },
  { id: 'media', label: 'Media', icon: Film },
];

export default function NotesPersonalizationDrawer({
  isOpen,
  devicePrefs,
  accountPrefs,
  unlockedCount,
  categories,
  onPreviewDevicePrefs,
  onSavePreferences,
  onLockAllUnlocked,
  onClose,
}: NotesPersonalizationDrawerProps) {
  const [activeSection, setActiveSection] = useState<PersonalizationSection>('appearance');
  const [draftDevice, setDraftDevice] = useState<NotesDevicePreferences>(devicePrefs);
  const [draftAccount, setDraftAccount] = useState<NotesAccountPreferences>(accountPrefs);
  const [initialDeviceSnapshot, setInitialDeviceSnapshot] = useState<NotesDevicePreferences>(devicePrefs);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (isOpen) {
      setDraftDevice(devicePrefs);
      setDraftAccount(accountPrefs);
      setInitialDeviceSnapshot(devicePrefs);
    }
  }, [isOpen, devicePrefs, accountPrefs]);

  useEffect(() => {
    if (!isOpen) return;
    const onEsc = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        onPreviewDevicePrefs(initialDeviceSnapshot);
        onClose();
      }
    };
    window.addEventListener('keydown', onEsc);
    return () => window.removeEventListener('keydown', onEsc);
  }, [isOpen, initialDeviceSnapshot, onPreviewDevicePrefs, onClose]);

  if (!isOpen) return null;

  const updateDevice = <K extends keyof NotesDevicePreferences>(key: K, val: NotesDevicePreferences[K]) => {
    const next = { ...draftDevice, [key]: val };
    setDraftDevice(next);
    onPreviewDevicePrefs(next); // Immediate live feedback
  };

  const handleCancel = () => {
    onPreviewDevicePrefs(initialDeviceSnapshot);
    onClose();
  };

  const handleRestoreDefaults = () => {
    const resetDevice: NotesDevicePreferences = { ...DEFAULT_NOTES_DEVICE_PREFS };
    const resetAccount: NotesAccountPreferences = {
      ...DEFAULT_NOTES_ACCOUNT_PREFS,
      // Keep user's folders, custom collections, custom templates, tags intact!
      folders: draftAccount.folders,
      customSmartCollections: draftAccount.customSmartCollections,
      customTemplates: draftAccount.customTemplates,
      userTags: draftAccount.userTags,
      webAuthnCredentialId: draftAccount.webAuthnCredentialId,
    };
    setDraftDevice(resetDevice);
    setDraftAccount(resetAccount);
    onPreviewDevicePrefs(resetDevice);
  };

  const handleApply = async () => {
    setSaving(true);
    try {
      await onSavePreferences(draftDevice, draftAccount);
      onClose();
    } finally {
      setSaving(false);
    }
  };

  const activeFolders = draftAccount.folders.filter((f) => !f.isDeleted);
  const allTemplates = [...BUILTIN_NOTE_TEMPLATES, ...draftAccount.customTemplates];

  return (
    <div
      className="notes-drawer-backdrop"
      role="dialog"
      aria-modal="true"
      aria-label="Notes Personalization Settings"
      onClick={handleCancel}
    >
      <aside className="notes-drawer-panel" onClick={(e) => e.stopPropagation()}>
        <div className="notes-drawer-header">
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
            <SlidersHorizontal size={16} color="var(--accent)" aria-hidden="true" />
            <h2 style={{ margin: 0, fontSize: '1rem', fontWeight: 700 }}>Customize Notes</h2>
          </div>
          <button type="button" className="btn btn-ghost btn-icon" aria-label="Close settings" onClick={handleCancel}>
            <X size={16} />
          </button>
        </div>

        <nav className="notes-drawer-tabs" aria-label="Customization sections">
          {SECTIONS.map((sec) => {
            const Icon = sec.icon;
            const active = activeSection === sec.id;
            return (
              <button
                key={sec.id}
                type="button"
                className={`notes-drawer-tab${active ? ' is-active' : ''}`}
                aria-selected={active}
                onClick={() => setActiveSection(sec.id)}
              >
                <Icon size={13} aria-hidden="true" />
                <span>{sec.label}</span>
              </button>
            );
          })}
        </nav>

        <div className="notes-drawer-body">
          {activeSection === 'appearance' && (
            <div className="notes-pref-group">
              <div className="notes-pref-block">
                <label className="notes-pref-label">Dashboard Density (this device)</label>
                <p className="notes-pref-help">Adjusts card spacing and preview size cleanly without reloading.</p>
                <div className="notes-segmented-row">
                  {(['compact', 'comfortable', 'spacious'] as const).map((mode) => (
                    <button
                      key={mode}
                      type="button"
                      className={`notes-seg-btn${draftDevice.density === mode ? ' is-active' : ''}`}
                      onClick={() => updateDevice('density', mode)}
                    >
                      {mode.charAt(0).toUpperCase() + mode.slice(1)}
                    </button>
                  ))}
                </div>
              </div>

              <div className="notes-pref-block">
                <label className="notes-pref-label">Default New Note Accent Colour</label>
                <div className="notes-swatch-grid">
                  {NOTE_ACCENT_PALETTE.map((swatch) => {
                    const selected = (draftAccount.defaultAppearance?.colorId || 'default') === swatch.id;
                    return (
                      <button
                        key={swatch.id}
                        type="button"
                        className={`notes-swatch-btn${selected ? ' is-active' : ''}`}
                        title={swatch.label}
                        aria-label={swatch.label}
                        onClick={() =>
                          setDraftAccount((prev) => ({
                            ...prev,
                            defaultAppearance: { ...prev.defaultAppearance, colorId: swatch.id },
                          }))
                        }
                      >
                        <span className="notes-swatch-dot" style={{ backgroundColor: swatch.accent }} />
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>
          )}

          {activeSection === 'preview' && (
            <div className="notes-pref-group">
              <div className="notes-pref-block">
                <label htmlFor="pref-default-preview" className="notes-pref-label">
                  Default Preview Style (account)
                </label>
                <select
                  id="pref-default-preview"
                  className="input select"
                  value={draftAccount.defaultPreviewStyle}
                  onChange={(e) =>
                    setDraftAccount((prev) => ({
                      ...prev,
                      defaultPreviewStyle: e.target.value as NotePreviewStyle,
                    }))
                  }
                >
                  <option value="automatic">Automatic (Content-Aware)</option>
                  <option value="rich">Rich (Media + Structured Blocks)</option>
                  <option value="text">Text Only (Clean Readable Excerpt)</option>
                  <option value="minimal">Minimal (Title + Metadata Only)</option>
                  <option value="compact">Compact (Single-Line Height)</option>
                  <option value="cover">Cover Focused</option>
                  <option value="hidden">Hide Preview Visually (Not Locked)</option>
                </select>
              </div>

              <div className="notes-pref-block">
                <span className="notes-pref-label">Card Metadata Visibility</span>
                {(
                  [
                    ['showContentIcon', 'Show content type icon'],
                    ['showCategory', 'Show category badge'],
                    ['showTimestamp', 'Show last updated date'],
                    ['showAttachmentCount', 'Show attachment counter'],
                    ['showTags', 'Show note tags in footer'],
                  ] as const
                ).map(([key, label]) => (
                  <label key={key} className="notes-toggle-row">
                    <span>{label}</span>
                    <input
                      type="checkbox"
                      checked={draftDevice[key]}
                      onChange={(e) => updateDevice(key, e.target.checked)}
                    />
                  </label>
                ))}
              </div>
            </div>
          )}

          {activeSection === 'organization' && (
            <div className="notes-pref-group">
              <div className="notes-pref-block">
                <label htmlFor="pref-default-folder" className="notes-pref-label">
                  Default Folder for New Notes
                </label>
                <select
                  id="pref-default-folder"
                  className="input select"
                  value={draftAccount.defaultFolderId || ''}
                  onChange={(e) =>
                    setDraftAccount((prev) => ({
                      ...prev,
                      defaultFolderId: e.target.value || null,
                    }))
                  }
                >
                  <option value="">No folder (All notes)</option>
                  {activeFolders.map((f) => (
                    <option key={f.id} value={f.id}>
                      {f.name}
                    </option>
                  ))}
                </select>
              </div>

              <div className="notes-pref-block">
                <label htmlFor="pref-default-category" className="notes-pref-label">
                  Default Category
                </label>
                <select
                  id="pref-default-category"
                  className="input select"
                  value={draftAccount.defaultCategory}
                  onChange={(e) =>
                    setDraftAccount((prev) => ({ ...prev, defaultCategory: e.target.value }))
                  }
                >
                  {Array.from(new Set(['General', 'Personal', 'Work', 'Study', ...categories])).map((c) => (
                    <option key={c} value={c}>
                      {c}
                    </option>
                  ))}
                </select>
              </div>

              <div className="notes-pref-block">
                <label htmlFor="pref-default-template" className="notes-pref-label">
                  <LayoutTemplate size={13} style={{ display: 'inline', marginRight: 6 }} />
                  Default New Note Template
                </label>
                <select
                  id="pref-default-template"
                  className="input select"
                  value={draftAccount.defaultTemplateId}
                  onChange={(e) =>
                    setDraftAccount((prev) => ({ ...prev, defaultTemplateId: e.target.value }))
                  }
                >
                  {allTemplates.map((t) => (
                    <option key={t.id} value={t.id}>
                      {t.name}
                    </option>
                  ))}
                </select>
              </div>

              <div className="notes-pref-block">
                <span className="notes-pref-label">Visible Smart Collections</span>
                <div className="notes-collection-toggle-list">
                  {BUILTIN_SMART_COLLECTIONS.map((col) => {
                    const visible = !draftDevice.hiddenBuiltinCollections.includes(col.id);
                    return (
                      <label key={col.id} className="notes-toggle-row">
                        <span>{col.label}</span>
                        <input
                          type="checkbox"
                          checked={visible}
                          onChange={(e) => {
                            const hidden = e.target.checked
                              ? draftDevice.hiddenBuiltinCollections.filter((x) => x !== col.id)
                              : [...draftDevice.hiddenBuiltinCollections, col.id];
                            updateDevice('hiddenBuiltinCollections', hidden);
                          }}
                        />
                      </label>
                    );
                  })}
                </div>
              </div>
            </div>
          )}

          {activeSection === 'reading' && (
            <div className="notes-pref-group">
              <div className="notes-pref-block">
                <label className="notes-pref-label">Card Font Size</label>
                <div className="notes-segmented-row">
                  {(
                    [
                      ['sm', 'Small'],
                      ['default', 'Default'],
                      ['lg', 'Large'],
                      ['xl', 'Extra Large'],
                    ] as const
                  ).map(([val, label]) => (
                    <button
                      key={val}
                      type="button"
                      className={`notes-seg-btn${draftDevice.fontSize === val ? ' is-active' : ''}`}
                      onClick={() => updateDevice('fontSize', val)}
                    >
                      {label}
                    </button>
                  ))}
                </div>
              </div>

              <div className="notes-pref-block">
                <label className="notes-pref-label">Line Spacing</label>
                <div className="notes-segmented-row">
                  {(['compact', 'normal', 'relaxed'] as const).map((sp) => (
                    <button
                      key={sp}
                      type="button"
                      className={`notes-seg-btn${draftDevice.lineSpacing === sp ? ' is-active' : ''}`}
                      onClick={() => updateDevice('lineSpacing', sp)}
                    >
                      {sp.charAt(0).toUpperCase() + sp.slice(1)}
                    </button>
                  ))}
                </div>
              </div>

              <div className="notes-pref-block">
                <label className="notes-pref-label">Preview Length</label>
                <div className="notes-segmented-row">
                  {(['short', 'standard', 'extended'] as const).map((len) => (
                    <button
                      key={len}
                      type="button"
                      className={`notes-seg-btn${draftDevice.previewLength === len ? ' is-active' : ''}`}
                      onClick={() => updateDevice('previewLength', len)}
                    >
                      {len.charAt(0).toUpperCase() + len.slice(1)}
                    </button>
                  ))}
                </div>
              </div>
            </div>
          )}

          {activeSection === 'privacy' && (
            <div className="notes-pref-group">
              <div className="notes-privacy-legend">
                <Shield size={14} aria-hidden="true" />
                <div>
                  <strong>Privacy Protection Levels:</strong>
                  <p>
                    <b>Hide Preview</b> hides body visuals on cards only. <b>Private</b> omits content from search &amp; smart collections. <b>Locked</b> requires authentication before opening.
                  </p>
                </div>
              </div>

              <div className="notes-pref-block">
                <label className="notes-pref-label">Default Privacy for New Notes</label>
                <div className="notes-segmented-row">
                  {(['normal', 'private'] as const).map((p) => (
                    <button
                      key={p}
                      type="button"
                      className={`notes-seg-btn${draftAccount.defaultPrivacy === p ? ' is-active' : ''}`}
                      onClick={() => setDraftAccount((prev) => ({ ...prev, defaultPrivacy: p }))}
                    >
                      {p === 'normal' ? 'Standard' : 'Private'}
                    </button>
                  ))}
                </div>
              </div>

              <label className="notes-toggle-row">
                <span>Keep title visible on locked notes</span>
                <input
                  type="checkbox"
                  checked={draftAccount.showTitleOnLockedNotes}
                  onChange={(e) =>
                    setDraftAccount((prev) => ({ ...prev, showTitleOnLockedNotes: e.target.checked }))
                  }
                />
              </label>

              <label className="notes-toggle-row">
                <span>Automatically relock when switching tab / app</span>
                <input
                  type="checkbox"
                  checked={draftAccount.relockOnBackground}
                  onChange={(e) =>
                    setDraftAccount((prev) => ({ ...prev, relockOnBackground: e.target.checked }))
                  }
                />
              </label>

              <div className="notes-pref-block">
                <label htmlFor="pref-relock-timeout" className="notes-pref-label">
                  Auto-Relock Inactivity Timeout
                </label>
                <select
                  id="pref-relock-timeout"
                  className="input select"
                  value={draftAccount.autoRelockMinutes}
                  onChange={(e) =>
                    setDraftAccount((prev) => ({
                      ...prev,
                      autoRelockMinutes: Number(e.target.value),
                    }))
                  }
                >
                  <option value={1}>1 minute</option>
                  <option value={5}>5 minutes</option>
                  <option value={15}>15 minutes</option>
                  <option value={30}>30 minutes</option>
                  <option value={0}>Until reload / sign-out</option>
                </select>
              </div>

              <button
                type="button"
                className="btn btn-secondary btn-sm"
                onClick={onLockAllUnlocked}
                disabled={unlockedCount === 0}
              >
                <Lock size={13} aria-hidden="true" />
                <span>Lock all unlocked notes ({unlockedCount})</span>
              </button>
            </div>
          )}

          {activeSection === 'media' && (
            <div className="notes-pref-group">
              <label className="notes-toggle-row">
                <span>Low-data mode (skip remote images &amp; auto docs)</span>
                <input
                  type="checkbox"
                  checked={draftDevice.lowDataMode}
                  onChange={(e) => updateDevice('lowDataMode', e.target.checked)}
                />
              </label>
              <label className="notes-toggle-row">
                <span>Reduce card animations &amp; transitions</span>
                <input
                  type="checkbox"
                  checked={draftDevice.reduceAnimations}
                  onChange={(e) => updateDevice('reduceAnimations', e.target.checked)}
                />
              </label>
              <div className="notes-pref-block">
                <label htmlFor="pref-ext-load" className="notes-pref-label">
                  External Preview Loading
                </label>
                <select
                  id="pref-ext-load"
                  className="input select"
                  value={draftDevice.externalLoadMode}
                  onChange={(e) =>
                    updateDevice('externalLoadMode', e.target.value as NotesDevicePreferences['externalLoadMode'])
                  }
                >
                  <option value="auto">Automatic for public notes</option>
                  <option value="request">Load external previews only on request</option>
                  <option value="off">Disable external preview fetching</option>
                </select>
              </div>
              {(
                [
                  ['showImageThumbnails', 'Show image thumbnails'],
                  ['showWebsitePreviews', 'Show website previews'],
                  ['showDocumentPreviews', 'Show PDF/document previews'],
                  ['showVideoThumbnails', 'Show video thumbnails'],
                  ['showAudioControls', 'Show inline audio players'],
                  ['showAttachmentMetadata', 'Show file sizes & page counts'],
                ] as const
              ).map(([key, label]) => (
                <label key={key} className="notes-toggle-row">
                  <span>{label}</span>
                  <input
                    type="checkbox"
                    checked={draftDevice[key]}
                    onChange={(e) => updateDevice(key, e.target.checked)}
                  />
                </label>
              ))}
            </div>
          )}
        </div>

        <div className="notes-drawer-footer">
          <button type="button" className="btn btn-ghost btn-sm" onClick={handleRestoreDefaults}>
            <RotateCcw size={13} aria-hidden="true" />
            <span>Restore defaults</span>
          </button>
          <div style={{ display: 'flex', gap: '0.5rem' }}>
            <button type="button" className="btn btn-secondary btn-sm" onClick={handleCancel}>
              Cancel
            </button>
            <button type="button" className="btn btn-primary btn-sm" onClick={handleApply} disabled={saving}>
              {saving ? 'Applying…' : 'Apply changes'}
            </button>
          </div>
        </div>
      </aside>
    </div>
  );
}
