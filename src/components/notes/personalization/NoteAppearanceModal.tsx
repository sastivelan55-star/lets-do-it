import { useRef, useState } from 'react';
import { Image as ImageIcon, RotateCcw, Search, Trash2, Upload, X } from 'lucide-react';
import type { Note, UserUpload } from '../../../types';
import {
  NOTE_ACCENT_PALETTE,
  type NoteAppearanceMeta,
  type NoteColorTreatment,
  type NoteCoverCropMode,
  type NoteCoverMeta,
  type NotePreviewStyle,
} from '../../../types/notesOrganization';
import { classifyAttachmentKind } from '../../../utils/mediaPreviewResolver';
import { storeLocalAttachmentBlob } from '../../../services/noteMediaStorage';
import {
  CURATED_NOTE_EMOJIS,
  CUSTOM_OUTLINE_ICONS,
  getRecentCustomIcons,
  recordRecentCustomIcon,
} from './NoteIconLibrary';

interface NoteAppearanceModalProps {
  note: Note | null;
  vaultUploads: UserUpload[];
  initialTab?: 'style' | 'color' | 'cover' | 'icon';
  onSave: (note: Note, updates: Partial<Note>) => Promise<void> | void;
  onClose: () => void;
}

export default function NoteAppearanceModal({
  note,
  vaultUploads,
  initialTab = 'style',
  onSave,
  onClose,
}: NoteAppearanceModalProps) {
  const [tab, setTab] = useState<'style' | 'color' | 'cover' | 'icon'>(initialTab);
  const [appearance, setAppearance] = useState<NoteAppearanceMeta>(() => ({
    ...(note?.appearance || {}),
  }));
  const [isHiddenPreview, setIsHiddenPreview] = useState<boolean>(Boolean(note?.isHiddenPreview));
  const [iconQuery, setIconQuery] = useState('');
  const [recentIcons, setRecentIcons] = useState(() => getRecentCustomIcons());
  const [saving, setSaving] = useState(false);
  const [coverError, setCoverError] = useState('');
  const coverFileRef = useRef<HTMLInputElement>(null);

  if (!note) return null;

  const imageAttachments = (note.attachments || []).filter(
    (a) => classifyAttachmentKind(a.name, a.type) === 'image'
  );
  const vaultImages = vaultUploads.filter((u) => u.category === 'image');

  const handleCoverUpload = async (file: File | undefined) => {
    if (!file) return;
    setCoverError('');
    try {
      const stored = await storeLocalAttachmentBlob(file, {
        name: `cover_${file.name}`,
        mimeType: file.type,
      });
      setAppearance((prev) => ({
        ...prev,
        previewStyle: 'cover',
        cover: {
          source: 'local',
          localKey: stored.localKey,
          name: file.name,
          cropMode: prev.cover?.cropMode || 'auto',
          positionX: 50,
          positionY: 50,
        },
      }));
    } catch (err) {
      setCoverError(err instanceof Error ? err.message : 'Unable to upload cover image.');
    }
  };

  const selectCoverMeta = (cover: NoteCoverMeta) => {
    setAppearance((prev) => ({
      ...prev,
      previewStyle: 'cover',
      cover: {
        ...cover,
        cropMode: prev.cover?.cropMode || 'auto',
        positionX: prev.cover?.positionX ?? 50,
        positionY: prev.cover?.positionY ?? 50,
      },
    }));
  };

  const handleSelectIcon = (iconType: 'lucide' | 'emoji', iconName: string) => {
    recordRecentCustomIcon(iconType, iconName);
    setRecentIcons(getRecentCustomIcons());
    setAppearance((prev) => ({ ...prev, iconType, iconName }));
  };

  const handleResetAppearance = async () => {
    setSaving(true);
    try {
      await onSave(note, { appearance: {}, isHiddenPreview: false });
      onClose();
    } finally {
      setSaving(false);
    }
  };

  const handleApply = async () => {
    setSaving(true);
    try {
      await onSave(note, {
        appearance,
        isHiddenPreview: isHiddenPreview || appearance.previewStyle === 'hidden',
      });
      onClose();
    } finally {
      setSaving(false);
    }
  };

  const q = iconQuery.trim().toLowerCase();
  const filteredLucide = CUSTOM_OUTLINE_ICONS.filter(
    (item) => !q || item.label.toLowerCase().includes(q) || item.category.toLowerCase().includes(q)
  );
  const filteredEmojis = CURATED_NOTE_EMOJIS.filter(
    (item) => !q || item.label.toLowerCase().includes(q) || item.category.toLowerCase().includes(q)
  );

  return (
    <div className="modal-backdrop" role="dialog" aria-modal="true" aria-label="Customize note appearance" onClick={onClose}>
      <div className="notes-customizer-modal" onClick={(e) => e.stopPropagation()}>
        <div className="notes-drawer-header">
          <div>
            <h2 style={{ margin: 0, fontSize: '0.98rem', fontWeight: 700 }}>Customize Note Appearance</h2>
            <p className="notes-pref-help" style={{ margin: '2px 0 0' }}>
              Changes only how this note card appears; category and content remain untouched.
            </p>
          </div>
          <button type="button" className="btn btn-ghost btn-icon" aria-label="Close appearance customizer" onClick={onClose}>
            <X size={16} />
          </button>
        </div>

        <div className="notes-drawer-tabs" role="tablist">
          {(
            [
              ['style', 'Preview Style'],
              ['color', 'Accent Colour'],
              ['cover', 'Cover Image'],
              ['icon', 'Note Icon'],
            ] as const
          ).map(([id, label]) => (
            <button
              key={id}
              type="button"
              role="tab"
              aria-selected={tab === id}
              className={`notes-drawer-tab${tab === id ? ' is-active' : ''}`}
              onClick={() => setTab(id)}
            >
              {label}
            </button>
          ))}
        </div>

        <div className="notes-drawer-body">
          {tab === 'style' && (
            <div className="notes-pref-group">
              <label htmlFor="note-style-select" className="notes-pref-label">
                Preview Style Override
              </label>
              <select
                id="note-style-select"
                className="input select"
                value={isHiddenPreview ? 'hidden' : appearance.previewStyle || 'automatic'}
                onChange={(e) => {
                  const val = e.target.value as NotePreviewStyle;
                  setIsHiddenPreview(val === 'hidden');
                  setAppearance((prev) => ({ ...prev, previewStyle: val }));
                }}
              >
                <option value="automatic">Automatic (Default)</option>
                <option value="minimal">Minimal (Title &amp; Metadata)</option>
                <option value="text">Text Only (No Media Thumbnails)</option>
                <option value="rich">Rich (All Supported Blocks)</option>
                <option value="cover">Cover Image Layout</option>
                <option value="compact">Compact Height</option>
                <option value="hidden">Hide Preview Visually (Not Encrypted)</option>
              </select>
              {note.isPrivate || note.isLocked ? (
                <p className="notes-pref-help" style={{ color: 'var(--accent)' }}>
                  Privacy/Lock protection overrides custom preview styles when locked or private.
                </p>
              ) : null}
            </div>
          )}

          {tab === 'color' && (
            <div className="notes-pref-group">
              <span className="notes-pref-label">Accent Colour</span>
              <div className="notes-swatch-grid">
                {NOTE_ACCENT_PALETTE.map((sw) => {
                  const active = (appearance.colorId || 'default') === sw.id;
                  return (
                    <button
                      key={sw.id}
                      type="button"
                      className={`notes-swatch-btn${active ? ' is-active' : ''}`}
                      title={sw.label}
                      aria-label={sw.label}
                      onClick={() => setAppearance((prev) => ({ ...prev, colorId: sw.id }))}
                    >
                      <span className="notes-swatch-dot" style={{ backgroundColor: sw.accent }} />
                      <span className="notes-swatch-label">{sw.label}</span>
                    </button>
                  );
                })}
              </div>

              <label className="notes-pref-label" style={{ marginTop: '0.5rem' }}>
                Appearance Treatment
              </label>
              <div className="notes-segmented-row">
                {(
                  [
                    ['dot', 'Accent Dot'],
                    ['border', 'Left Border'],
                    ['tint', 'Soft Tint'],
                    ['icon', 'Icon Accent'],
                  ] as const
                ).map(([tId, label]) => (
                  <button
                    key={tId}
                    type="button"
                    className={`notes-seg-btn${(appearance.colorTreatment || 'border') === tId ? ' is-active' : ''}`}
                    onClick={() => setAppearance((prev) => ({ ...prev, colorTreatment: tId as NoteColorTreatment }))}
                  >
                    {label}
                  </button>
                ))}
              </div>
            </div>
          )}

          {tab === 'cover' && (
            <div className="notes-pref-group">
              <input
                ref={coverFileRef}
                type="file"
                accept="image/*"
                style={{ display: 'none' }}
                onChange={(e) => void handleCoverUpload(e.target.files?.[0])}
              />
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.5rem' }}>
                <button
                  type="button"
                  className="btn btn-secondary btn-xs"
                  onClick={() => coverFileRef.current?.click()}
                >
                  <Upload size={12} aria-hidden="true" />
                  <span>{appearance.cover ? 'Replace Cover Upload' : 'Upload Cover Image'}</span>
                </button>
                {appearance.cover && (
                  <button
                    type="button"
                    className="btn btn-ghost btn-xs"
                    onClick={() =>
                      setAppearance((prev) => ({
                        ...prev,
                        previewStyle: prev.previewStyle === 'cover' ? 'automatic' : prev.previewStyle,
                        cover: undefined,
                      }))
                    }
                  >
                    <Trash2 size={12} aria-hidden="true" />
                    <span>Remove Cover</span>
                  </button>
                )}
              </div>
              {coverError && <p className="note-media-error-hint">{coverError}</p>}

              {imageAttachments.length > 0 && (
                <div className="notes-pref-block">
                  <span className="notes-pref-label">Use Existing Note Attachment</span>
                  <div className="notes-cover-source-list">
                    {imageAttachments.map((att, idx) => (
                      <button
                        key={att.id || idx}
                        type="button"
                        className="btn btn-secondary btn-xs"
                        onClick={() =>
                          selectCoverMeta({
                            source: 'attachment',
                            attachmentId: att.id,
                            localKey: att.localKey,
                            filePath: att.filePath,
                            url: att.url || att.thumbnailUrl,
                            name: att.name,
                          })
                        }
                      >
                        <ImageIcon size={12} /> {att.name}
                      </button>
                    ))}
                  </div>
                </div>
              )}

              {vaultImages.length > 0 && (
                <div className="notes-pref-block">
                  <span className="notes-pref-label">Choose from Vault (linked safely)</span>
                  <div className="notes-cover-source-list">
                    {vaultImages.slice(0, 8).map((u) => (
                      <button
                        key={u.id}
                        type="button"
                        className="btn btn-secondary btn-xs"
                        onClick={() =>
                          selectCoverMeta({
                            source: 'vault',
                            vaultId: u.id,
                            filePath: u.filePath,
                            name: u.fileName,
                          })
                        }
                      >
                        <ImageIcon size={12} /> {u.fileName}
                      </button>
                    ))}
                  </div>
                </div>
              )}

              {appearance.cover && (
                <div className="notes-pref-block">
                  <span className="notes-pref-label">Cover Framing &amp; Crop</span>
                  <div className="notes-segmented-row">
                    {(['auto', 'fit', 'fill'] as const).map((cm) => (
                      <button
                        key={cm}
                        type="button"
                        className={`notes-seg-btn${(appearance.cover?.cropMode || 'auto') === cm ? ' is-active' : ''}`}
                        onClick={() =>
                          setAppearance((prev) =>
                            prev.cover
                              ? { ...prev, cover: { ...prev.cover, cropMode: cm as NoteCoverCropMode } }
                              : prev
                          )
                        }
                      >
                        {cm === 'auto' ? 'Automatic' : cm === 'fit' ? 'Fit Image' : 'Fill Area'}
                      </button>
                    ))}
                  </div>
                  <label className="notes-pref-help" style={{ marginTop: '0.4rem', display: 'block' }}>
                    Vertical Focal Position ({appearance.cover.positionY ?? 50}%)
                    <input
                      type="range"
                      min={0}
                      max={100}
                      value={appearance.cover.positionY ?? 50}
                      onChange={(e) =>
                        setAppearance((prev) =>
                          prev.cover
                            ? { ...prev, cover: { ...prev.cover, positionY: Number(e.target.value) } }
                            : prev
                        )
                      }
                      style={{ width: '100%' }}
                    />
                  </label>
                </div>
              )}
            </div>
          )}

          {tab === 'icon' && (
            <div className="notes-pref-group">
              <div className="notes-search-wrap">
                <Search size={14} className="notes-search-icon" aria-hidden="true" />
                <input
                  type="search"
                  className="notes-search-input"
                  placeholder="Search icons or categories (Study, Travel, Work…)"
                  value={iconQuery}
                  onChange={(e) => setIconQuery(e.target.value)}
                />
              </div>

              {recentIcons.length > 0 && (
                <div className="notes-pref-block">
                  <span className="notes-pref-label">Recently Used</span>
                  <div className="notes-icon-picker-grid">
                    {recentIcons.map((r, i) => {
                      const matched = r.type === 'lucide' ? CUSTOM_OUTLINE_ICONS.find((x) => x.id === r.value) : null;
                      const Comp = matched?.component;
                      return (
                        <button
                          key={`${r.type}-${r.value}-${i}`}
                          type="button"
                          className="notes-icon-pick-btn"
                          onClick={() => handleSelectIcon(r.type, r.value)}
                          title={r.value}
                        >
                          {r.type === 'emoji' ? r.value : Comp ? <Comp size={15} /> : r.value}
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}

              <div className="notes-pref-block">
                <span className="notes-pref-label">Outline Icons</span>
                <div className="notes-icon-picker-grid">
                  {filteredLucide.map((item) => {
                    const Comp = item.component;
                    const selected = appearance.iconType === 'lucide' && appearance.iconName === item.id;
                    return (
                      <button
                        key={item.id}
                        type="button"
                        className={`notes-icon-pick-btn${selected ? ' is-active' : ''}`}
                        title={`${item.label} (${item.category})`}
                        aria-label={`${item.label} icon`}
                        onClick={() => handleSelectIcon('lucide', item.id)}
                      >
                        <Comp size={15} />
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="notes-pref-block">
                <span className="notes-pref-label">Emojis</span>
                <div className="notes-icon-picker-grid">
                  {filteredEmojis.map((em) => {
                    const selected = appearance.iconType === 'emoji' && appearance.iconName === em.emoji;
                    return (
                      <button
                        key={em.emoji}
                        type="button"
                        className={`notes-icon-pick-btn${selected ? ' is-active' : ''}`}
                        title={`${em.label} (${em.category})`}
                        aria-label={`${em.label} emoji`}
                        onClick={() => handleSelectIcon('emoji', em.emoji)}
                      >
                        {em.emoji}
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>
          )}
        </div>

        <div className="notes-drawer-footer">
          <button type="button" className="btn btn-ghost btn-sm" onClick={handleResetAppearance} disabled={saving}>
            <RotateCcw size={13} aria-hidden="true" />
            <span>Reset appearance</span>
          </button>
          <div style={{ display: 'flex', gap: '0.5rem' }}>
            <button type="button" className="btn btn-secondary btn-sm" onClick={onClose}>
              Cancel
            </button>
            <button type="button" className="btn btn-primary btn-sm" onClick={handleApply} disabled={saving}>
              {saving ? 'Saving…' : 'Save'}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
