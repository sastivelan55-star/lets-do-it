import React, { memo, useEffect, useMemo, useState } from 'react';
import { ArrowDown, ArrowUp, Check, GripVertical, Lock, Paperclip, Pin, Star } from 'lucide-react';
import type { Note } from '../../types';
import {
  getNoteAccentSwatch,
  type NoteFolder,
  type NotesAccountPreferences,
  type NotesDevicePreferences,
} from '../../types/notesOrganization';
import { resolveEffectiveNotePrivacy } from '../../utils/noteOrganization';
import { formatNoteDate, getCategoryAccent, resolveNotePreview } from '../../utils/notePreview';
import { getLocalAttachmentBlob, createManagedObjectUrl, revokeManagedObjectUrl } from '../../services/noteMediaStorage';
import { useNoteMediaContext } from './media/NoteMediaContext';
import NoteCardHeader, { renderNoteKindIcon } from './NoteCardHeader';
import NoteCardPreview from './NoteCardPreview';
import NoteCardFooter from './NoteCardFooter';
import NoteCardActions from './NoteCardActions';

export type NotesViewMode = 'grid' | 'list';

export interface NoteCardProps {
  note: Note;
  viewMode?: NotesViewMode;
  categories?: string[];
  folders?: NoteFolder[];
  devicePrefs?: NotesDevicePreferences;
  accountPrefs?: NotesAccountPreferences;
  selectionMode?: boolean;
  isSelected?: boolean;
  isSessionUnlocked?: boolean;
  manualReorderEnabled?: boolean;
  index?: number;
  totalInList?: number;
  onToggleSelect?: (note: Note, event?: React.MouseEvent | React.ChangeEvent) => void;
  onReorderStep?: (index: number, direction: 'up' | 'down' | 'top' | 'bottom') => void;
  onDragStartNote?: (index: number) => void;
  onDropOnNote?: (targetIndex: number) => void;
  onView: (note: Note) => void;
  onEdit: (note: Note) => void;
  onDelete?: (id: string) => void;
  onTogglePin?: (note: Note) => void;
  onToggleFavourite?: (note: Note) => void;
  onCustomizeAppearance?: (note: Note) => void;
  onMoveToFolder?: (note: Note, folderId?: string) => void;
  onToggleHidePreview?: (note: Note) => void;
  onConfigureLock?: (note: Note) => void;
  onSaveAsTemplate?: (note: Note) => void;
  onUnlockRequested?: (note: Note) => void;
  onDuplicate?: (note: Note) => void;
  onChangeCategory?: (note: Note, category?: string) => void;
  onCopyContent?: (note: Note) => void;
  onArchive?: (note: Note, archived: boolean) => void;
  onMoveToRecycleBin?: (note: Note) => void;
  onRestoreFromBin?: (note: Note) => void;
  onPermanentDelete?: (note: Note) => void;
}

const NoteCard = memo(function NoteCard({
  note,
  viewMode = 'grid',
  categories = [],
  folders = [],
  devicePrefs,
  accountPrefs,
  selectionMode = false,
  isSelected = false,
  isSessionUnlocked = false,
  manualReorderEnabled = false,
  index = 0,
  totalInList = 1,
  onToggleSelect,
  onReorderStep,
  onDragStartNote,
  onDropOnNote,
  onView,
  onEdit,
  onDelete,
  onTogglePin = () => {},
  onToggleFavourite,
  onCustomizeAppearance,
  onMoveToFolder,
  onToggleHidePreview,
  onConfigureLock,
  onSaveAsTemplate,
  onUnlockRequested,
  onDuplicate = () => {},
  onChangeCategory = () => {},
  onCopyContent = () => {},
  onArchive = () => {},
  onMoveToRecycleBin,
  onRestoreFromBin,
  onPermanentDelete,
}: NoteCardProps) {
  const [menuOpen, setMenuOpen] = useState(false);
  const { getDownloadUrl } = useNoteMediaContext();
  const [coverSrc, setCoverSrc] = useState<string | undefined>(note.appearance?.cover?.url);

  const effectivePrivacy = useMemo(
    () => resolveEffectiveNotePrivacy(note, folders),
    [note, folders]
  );

  const preview = useMemo(
    () =>
      resolveNotePreview(note, {
        viewMode,
        globalPreviewStyle: accountPrefs?.defaultPreviewStyle,
        isProtectedFolder: effectivePrivacy.inheritedFromPrivateFolder,
        isSessionUnlocked,
        showTitleOnLockedNotes: accountPrefs?.showTitleOnLockedNotes,
      }),
    [note, viewMode, accountPrefs, effectivePrivacy.inheritedFromPrivateFolder, isSessionUnlocked]
  );

  // Load local or signed cover image URL cleanly without exposing private covers
  const coverMeta = note.appearance?.cover;
  useEffect(() => {
    if (!coverMeta || preview.isPrivate || preview.isHiddenPreview) {
      setCoverSrc(undefined);
      return;
    }
    if (coverMeta.url) {
      setCoverSrc(coverMeta.url);
      return;
    }
    let revokedUrl: string | undefined;
    let active = true;
    (async () => {
      if (coverMeta.localKey) {
        const blob = await getLocalAttachmentBlob(coverMeta.localKey);
        if (blob && active) {
          revokedUrl = createManagedObjectUrl(blob);
          setCoverSrc(revokedUrl);
          return;
        }
      }
      if (coverMeta.filePath && getDownloadUrl) {
        try {
          const signed = await getDownloadUrl(coverMeta.filePath);
          if (active) setCoverSrc(signed);
        } catch {
          // fallback handled cleanly
        }
      }
    })();
    return () => {
      active = false;
      if (revokedUrl) revokeManagedObjectUrl(revokedUrl);
    };
  }, [coverMeta, preview.isPrivate, preview.isHiddenPreview, getDownloadUrl]);

  const handleRecycle = (target: Note) => {
    if (onMoveToRecycleBin) onMoveToRecycleBin(target);
    else if (onDelete) onDelete(target.id);
  };

  const handleCardActivation = (e?: React.MouseEvent | React.KeyboardEvent) => {
    if (selectionMode && onToggleSelect) {
      onToggleSelect(note, e as React.MouseEvent);
      return;
    }
    if ((e as React.MouseEvent)?.ctrlKey || (e as React.MouseEvent)?.metaKey || (e as React.MouseEvent)?.shiftKey) {
      if (onToggleSelect) {
        onToggleSelect(note, e as React.MouseEvent);
        return;
      }
    }
    if (effectivePrivacy.isLocked && !isSessionUnlocked && onUnlockRequested) {
      onUnlockRequested(note);
      return;
    }
    onView(note);
  };

  const handleCardKeyDown = (e: React.KeyboardEvent<HTMLElement>) => {
    if (e.target !== e.currentTarget) return;
    if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      handleCardActivation(e);
    }
  };

  const colorId = note.appearance?.colorId || accountPrefs?.defaultAppearance?.colorId || 'default';
  const swatch = getNoteAccentSwatch(colorId);
  const treatment = note.appearance?.colorTreatment || 'border';
  const cardCustomStyle: React.CSSProperties = {};
  if (colorId !== 'default') {
    if (treatment === 'border') {
      cardCustomStyle.borderLeft = `3.5px solid ${swatch.accent}`;
    } else if (treatment === 'tint') {
      cardCustomStyle.backgroundColor = swatch.tint;
      cardCustomStyle.borderColor = swatch.border;
    }
  }

  const showCover =
    Boolean(coverSrc) &&
    !preview.isPrivate &&
    !preview.isHiddenPreview &&
    preview.effectivePreviewStyle !== 'minimal' &&
    preview.effectivePreviewStyle !== 'text';

  const actionsMenu = (
    <NoteCardActions
      note={note}
      canShare={!effectivePrivacy.isLocked || isSessionUnlocked}
      categories={categories}
      folders={folders}
      onOpen={onView}
      onEdit={onEdit}
      onTogglePin={onTogglePin}
      onToggleFavourite={onToggleFavourite}
      onCustomizeAppearance={onCustomizeAppearance}
      onMoveToFolder={onMoveToFolder}
      onToggleHidePreview={onToggleHidePreview}
      onConfigureLock={onConfigureLock}
      onSaveAsTemplate={onSaveAsTemplate}
      onDuplicate={onDuplicate}
      onChangeCategory={onChangeCategory}
      onCopyContent={onCopyContent}
      onArchive={onArchive}
      onMoveToRecycleBin={handleRecycle}
      onRestoreFromBin={onRestoreFromBin}
      onPermanentDelete={onPermanentDelete || (onDelete ? (n) => onDelete(n.id) : undefined)}
      onMenuOpenChange={setMenuOpen}
    />
  );

  const selectionAndReorderControls = (selectionMode || manualReorderEnabled) && (
    <div
      className="note-card-utility-strip"
      onClick={(e) => e.stopPropagation()}
    >
      {selectionMode && onToggleSelect && (
        <button
          type="button"
          className={`note-select-checkbox${isSelected ? ' is-checked' : ''}`}
          aria-label={isSelected ? `Deselect ${preview.displayTitle}` : `Select ${preview.displayTitle}`}
          aria-pressed={isSelected}
          onClick={(e) => {
            e.stopPropagation();
            onToggleSelect(note, e);
          }}
        >
          {isSelected && <Check size={11} strokeWidth={3} />}
        </button>
      )}
      {manualReorderEnabled && onReorderStep && (
        <div className="note-reorder-controls" aria-label="Reorder controls">
          <GripVertical size={13} className="note-drag-grip" aria-hidden="true" />
          <button
            type="button"
            className="btn btn-ghost btn-xs"
            disabled={index <= 0}
            aria-label="Move note up"
            onClick={() => onReorderStep(index, 'up')}
          >
            <ArrowUp size={11} />
          </button>
          <button
            type="button"
            className="btn btn-ghost btn-xs"
            disabled={index >= totalInList - 1}
            aria-label="Move note down"
            onClick={() => onReorderStep(index, 'down')}
          >
            <ArrowDown size={11} />
          </button>
        </div>
      )}
    </div>
  );

  if (viewMode === 'list') {
    const accent = getCategoryAccent(note.category);
    const updatedLabel = formatNoteDate(note.updatedAt || note.createdAt);

    return (
      <article
        role="button"
        tabIndex={0}
        draggable={manualReorderEnabled}
        onDragStart={() => onDragStartNote?.(index)}
        onDragOver={(e) => {
          if (manualReorderEnabled) e.preventDefault();
        }}
        onDrop={() => onDropOnNote?.(index)}
        aria-label={`Open note: ${preview.displayTitle}`}
        className={`note-card note-card--list${note.isPinned ? ' is-pinned' : ''}${menuOpen ? ' is-menu-open' : ''}${isSelected ? ' is-selected' : ''}`}
        style={cardCustomStyle}
        onClick={(e) => handleCardActivation(e)}
        onKeyDown={handleCardKeyDown}
      >
        <div className="note-card-list-main">
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.65rem', minWidth: 0, flex: '1 1 auto' }}>
            {selectionAndReorderControls}
            {(devicePrefs?.showContentIcon ?? true) && (
              <span className="note-card-type-icon">
                {renderNoteKindIcon(preview.kind, preview.isPrivate, preview.attachmentSummary, preview.secondaryKind, {
                  customIconName: note.appearance?.iconName,
                  customIconType: note.appearance?.iconType,
                  iconColor: treatment === 'icon' || colorId !== 'default' ? swatch.accent : undefined,
                  isHiddenPreview: preview.isHiddenPreview,
                  isLocked: effectivePrivacy.isLocked && !isSessionUnlocked,
                })}
              </span>
            )}
            <div style={{ minWidth: 0, flex: '1 1 auto' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '0.4rem', minWidth: 0 }}>
                <h3 className="note-card-title" style={{ WebkitLineClamp: 1, fontSize: '0.96rem' }}>
                  {preview.displayTitle}
                </h3>
                {note.isFavourite && (
                  <span className="note-card-fav-mark" title="Favourite">
                    <Star size={11} fill="currentColor" />
                  </span>
                )}
                {note.isPinned && (
                  <span className="note-card-pin-mark" title="Pinned" style={{ width: 20, height: 20 }}>
                    <Pin size={11} />
                  </span>
                )}
              </div>
              <NoteCardPreview note={note} preview={preview} compact />
            </div>
          </div>

          <div className="note-card-list-meta">
            {(devicePrefs?.showCategory ?? true) && (
              <span style={{ display: 'inline-flex', alignItems: 'center', gap: '6px', fontSize: '0.78rem', color: 'var(--text-secondary)' }}>
                <span
                  className="note-cat-dot"
                  style={{ backgroundColor: colorId !== 'default' ? swatch.accent : accent.dot }}
                  aria-hidden="true"
                />
                <span style={{ maxWidth: '140px', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                  {accent.name}
                </span>
              </span>
            )}
            {(devicePrefs?.showAttachmentCount ?? true) && preview.attachmentCount > 0 && (
              <span style={{ display: 'inline-flex', alignItems: 'center', gap: '3px', fontSize: '0.76rem', color: 'var(--text-muted)' }}>
                <Paperclip size={11} aria-hidden="true" />
                <span>{preview.attachmentCount}</span>
              </span>
            )}
            {(devicePrefs?.showTimestamp ?? true) && (
              <span className="tabular-nums" style={{ fontSize: '0.76rem', color: 'var(--text-muted)', whiteSpace: 'nowrap' }}>
                {updatedLabel}
              </span>
            )}
            {actionsMenu}
          </div>
        </div>
      </article>
    );
  }

  return (
    <article
      role="button"
      tabIndex={0}
      draggable={manualReorderEnabled}
      onDragStart={() => onDragStartNote?.(index)}
      onDragOver={(e) => {
        if (manualReorderEnabled) e.preventDefault();
      }}
      onDrop={() => onDropOnNote?.(index)}
      aria-label={`Open note: ${preview.displayTitle}`}
      className={`note-card${note.isPinned ? ' is-pinned' : ''}${menuOpen ? ' is-menu-open' : ''}${isSelected ? ' is-selected' : ''}`}
      style={cardCustomStyle}
      onClick={(e) => handleCardActivation(e)}
      onKeyDown={handleCardKeyDown}
    >
      {selectionAndReorderControls}

      {showCover && coverSrc && (
        <div className="note-card-cover-banner">
          <img
            src={coverSrc}
            alt=""
            className="note-card-cover-img"
            style={{
              objectFit: coverMeta?.cropMode === 'fit' ? 'contain' : 'cover',
              objectPosition: `${coverMeta?.positionX ?? 50}% ${coverMeta?.positionY ?? 50}%`,
            }}
          />
        </div>
      )}

      <NoteCardHeader
        title={preview.displayTitle}
        kind={preview.kind}
        secondaryKind={preview.secondaryKind}
        attachmentSummary={preview.attachmentSummary}
        isPinned={note.isPinned}
        isFavourite={note.isFavourite}
        isPrivate={preview.isPrivate}
        isLocked={effectivePrivacy.isLocked && !isSessionUnlocked}
        isHiddenPreview={preview.isHiddenPreview}
        showContentIcon={devicePrefs?.showContentIcon ?? true}
        customIconName={note.appearance?.iconName}
        customIconType={note.appearance?.iconType}
        iconColor={colorId !== 'default' ? swatch.accent : undefined}
        actionsMenu={actionsMenu}
      />

      {effectivePrivacy.isLocked && !isSessionUnlocked ? (
        <div className="note-preview-body">
          <div className="note-preview-private">
            <Lock size={13} aria-hidden="true" />
            <span>Locked note — click to authenticate</span>
          </div>
        </div>
      ) : (
        <NoteCardPreview note={note} preview={preview} />
      )}

      <NoteCardFooter
        category={note.category}
        updatedAt={note.updatedAt}
        createdAt={note.createdAt}
        attachmentCount={preview.attachmentCount}
        tags={preview.isPrivate || preview.isHiddenPreview ? undefined : note.tags}
        accentDotOverride={colorId !== 'default' ? swatch.accent : undefined}
        showCategory={devicePrefs?.showCategory ?? true}
        showTimestamp={devicePrefs?.showTimestamp ?? true}
        showAttachmentCount={devicePrefs?.showAttachmentCount ?? true}
        showTags={devicePrefs?.showTags ?? true}
      />
    </article>
  );
});

export default NoteCard;
