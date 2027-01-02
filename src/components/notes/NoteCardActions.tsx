import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  Archive,
  ArchiveRestore,
  Check,
  ChevronRight,
  Copy,
  CopyPlus,
  Edit3,
  Eye,
  EyeOff,
  FolderInput,
  FolderOpen,
  LayoutTemplate,
  Lock,
  MoreVertical,
  Palette,
  Pin,
  PinOff,
  RotateCcw,
  Star,
  Trash2,
} from 'lucide-react';
import type { Note } from '../../types';
import type { NoteFolder } from '../../types/notesOrganization';
import { getCategoryAccent } from '../../utils/notePreview';
import { shareText } from '../../utils/share';

interface NoteCardActionsProps {
  note: Note;
  categories: string[];
  folders?: NoteFolder[];
  onOpen: (note: Note) => void;
  onEdit: (note: Note) => void;
  onTogglePin: (note: Note) => void;
  onToggleFavourite?: (note: Note) => void;
  onCustomizeAppearance?: (note: Note) => void;
  onMoveToFolder?: (note: Note, folderId?: string) => void;
  onToggleHidePreview?: (note: Note) => void;
  onConfigureLock?: (note: Note) => void;
  onSaveAsTemplate?: (note: Note) => void;
  onDuplicate: (note: Note) => void;
  onChangeCategory: (note: Note, category?: string) => void;
  onCopyContent: (note: Note) => void;
  onArchive: (note: Note, archived: boolean) => void;
  onMoveToRecycleBin: (note: Note) => void;
  onRestoreFromBin?: (note: Note) => void;
  onPermanentDelete?: (note: Note) => void;
  onMenuOpenChange?: (open: boolean) => void;
  canShare?: boolean;
}

export default function NoteCardActions({
  note,
  categories,
  folders = [],
  onOpen,
  onEdit,
  onTogglePin,
  onToggleFavourite,
  onCustomizeAppearance,
  onMoveToFolder,
  onToggleHidePreview,
  onConfigureLock,
  onSaveAsTemplate,
  onDuplicate,
  onChangeCategory,
  onCopyContent,
  onArchive,
  onMoveToRecycleBin,
  onRestoreFromBin,
  onPermanentDelete,
  onMenuOpenChange,
  canShare = false,
}: NoteCardActionsProps) {
  const [open, setOpen] = useState(false);
  const [openUpward, setOpenUpward] = useState(false);
  const [showCategoryPicker, setShowCategoryPicker] = useState(false);
  const [showFolderPicker, setShowFolderPicker] = useState(false);
  const [confirmPermanent, setConfirmPermanent] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);

  const setMenuState = useCallback(
    (next: boolean) => {
      setOpen(next);
      if (!next) {
        setShowCategoryPicker(false);
        setShowFolderPicker(false);
        setConfirmPermanent(false);
      }
      onMenuOpenChange?.(next);
    },
    [onMenuOpenChange]
  );

  useEffect(() => {
    if (!open) return;

    // Position upward if close to bottom of viewport
    if (triggerRef.current && typeof window !== 'undefined') {
      const rect = triggerRef.current.getBoundingClientRect();
      const spaceBelow = window.innerHeight - rect.bottom;
      setOpenUpward(spaceBelow < 320 && rect.top > 320);
    }

    const handlePointerDown = (e: MouseEvent | TouchEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setMenuState(false);
      }
    };
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        setMenuState(false);
        triggerRef.current?.focus();
      }
    };

    document.addEventListener('mousedown', handlePointerDown);
    document.addEventListener('touchstart', handlePointerDown);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handlePointerDown);
      document.removeEventListener('touchstart', handlePointerDown);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [open, setMenuState]);

  const handleMenuKeyNav = (e: React.KeyboardEvent<HTMLDivElement>) => {
    const items = Array.from(
      menuRef.current?.querySelectorAll<HTMLButtonElement>('[role="menuitem"]') ?? []
    );
    if (items.length === 0) return;
    const currentIndex = items.indexOf(document.activeElement as HTMLButtonElement);
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      items[(currentIndex + 1) % items.length]?.focus();
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      items[(currentIndex - 1 + items.length) % items.length]?.focus();
    } else if (e.key === 'Home') {
      e.preventDefault();
      items[0]?.focus();
    } else if (e.key === 'End') {
      e.preventDefault();
      items[items.length - 1]?.focus();
    }
  };

  const handleTriggerClick = (e: React.MouseEvent) => {
    e.stopPropagation();
    setMenuState(!open);
  };

  const runAction = (e: React.MouseEvent, fn: () => void) => {
    e.stopPropagation();
    setMenuState(false);
    fn();
  };

  const selectableCategories = Array.from(
    new Set([
      ...categories.filter((c) => c !== 'All' && c !== 'All notes' && c !== 'Uncategorized'),
      'General',
      'Personal',
      'Work',
      'Study',
      'Projects & Ideas',
    ])
  );

  return (
    <div
      ref={containerRef}
      style={{ position: 'relative' }}
      onClick={(e) => e.stopPropagation()}
    >
      <button
        ref={triggerRef}
        type="button"
        className="note-card-menu-btn"
        aria-label="Note actions"
        aria-haspopup="menu"
        aria-expanded={open}
        title="Note actions"
        onClick={handleTriggerClick}
      >
        <MoreVertical size={15} aria-hidden="true" />
      </button>

      {open && (
        <div
          ref={menuRef}
          role="menu"
          aria-label="Note contextual menu"
          className={`notes-dropdown-menu${openUpward ? ' is-up' : ''}`}
          onKeyDown={handleMenuKeyNav}
        >
          {note.isDeleted ? (
            <>
              {onRestoreFromBin && (
                <button
                  type="button"
                  role="menuitem"
                  className="notes-dropdown-item"
                  onClick={(e) => runAction(e, () => onRestoreFromBin(note))}
                >
                  <span style={{ display: 'inline-flex', alignItems: 'center', gap: '8px' }}>
                    <RotateCcw size={14} aria-hidden="true" /> Restore note
                  </span>
                </button>
              )}
              {onPermanentDelete && (
                confirmPermanent ? (
                  <div style={{ padding: '0.35rem 0.5rem', display: 'flex', flexDirection: 'column', gap: '6px' }}>
                    <span style={{ fontSize: '0.75rem', color: 'var(--text-secondary)' }}>
                      Delete permanently?
                    </span>
                    <div style={{ display: 'flex', gap: '6px' }}>
                      <button
                        type="button"
                        className="btn btn-xs btn-danger"
                        onClick={(e) => runAction(e, () => onPermanentDelete(note))}
                      >
                        Delete forever
                      </button>
                      <button
                        type="button"
                        className="btn btn-xs btn-ghost"
                        onClick={(e) => {
                          e.stopPropagation();
                          setConfirmPermanent(false);
                        }}
                      >
                        Cancel
                      </button>
                    </div>
                  </div>
                ) : (
                  <button
                    type="button"
                    role="menuitem"
                    className="notes-dropdown-item is-danger"
                    onClick={(e) => {
                      e.stopPropagation();
                      setConfirmPermanent(true);
                    }}
                  >
                    <span style={{ display: 'inline-flex', alignItems: 'center', gap: '8px' }}>
                      <Trash2 size={14} aria-hidden="true" /> Delete permanently
                    </span>
                  </button>
                )
              )}
            </>
          ) : showFolderPicker && onMoveToFolder ? (
            <div style={{ display: 'flex', flexDirection: 'column', gap: '2px' }}>
              <button
                type="button"
                role="menuitem"
                className="notes-dropdown-item"
                style={{ fontSize: '0.75rem', color: 'var(--text-muted)' }}
                onClick={(e) => {
                  e.stopPropagation();
                  setShowFolderPicker(false);
                }}
              >
                ← Back to actions
              </button>
              <div style={{ maxHeight: '220px', overflowY: 'auto' }}>
                <button
                  type="button"
                  role="menuitem"
                  className={`notes-dropdown-item${!note.folderId ? ' is-selected' : ''}`}
                  onClick={(e) => runAction(e, () => onMoveToFolder(note, undefined))}
                >
                  <span>No folder</span>
                  {!note.folderId && <Check size={13} aria-hidden="true" />}
                </button>
                {folders.filter((f) => !f.isDeleted).map((f) => (
                  <button
                    key={f.id}
                    type="button"
                    role="menuitem"
                    className={`notes-dropdown-item${note.folderId === f.id ? ' is-selected' : ''}`}
                    onClick={(e) => runAction(e, () => onMoveToFolder(note, f.id))}
                  >
                    <span style={{ overflow: 'hidden', textOverflow: 'ellipsis' }}>
                      {f.name}{f.isPrivate ? ' 🔒' : ''}
                    </span>
                    {note.folderId === f.id && <Check size={13} aria-hidden="true" />}
                  </button>
                ))}
              </div>
            </div>
          ) : showCategoryPicker ? (
            <div style={{ display: 'flex', flexDirection: 'column', gap: '2px' }}>
              <button
                type="button"
                role="menuitem"
                className="notes-dropdown-item"
                style={{ fontSize: '0.75rem', color: 'var(--text-muted)' }}
                onClick={(e) => {
                  e.stopPropagation();
                  setShowCategoryPicker(false);
                }}
              >
                ← Back to actions
              </button>
              <div style={{ maxHeight: '220px', overflowY: 'auto' }}>
                {selectableCategories.map((cat) => {
                  const isCurrent = (note.category || '').toLowerCase() === cat.toLowerCase();
                  const accent = getCategoryAccent(cat);
                  return (
                    <button
                      key={cat}
                      type="button"
                      role="menuitem"
                      className={`notes-dropdown-item${isCurrent ? ' is-selected' : ''}`}
                      onClick={(e) => runAction(e, () => onChangeCategory(note, cat))}
                    >
                      <span style={{ display: 'inline-flex', alignItems: 'center', gap: '8px', minWidth: 0 }}>
                        <span className="note-cat-dot" style={{ backgroundColor: accent.dot }} aria-hidden="true" />
                        <span style={{ overflow: 'hidden', textOverflow: 'ellipsis' }}>{cat}</span>
                      </span>
                      {isCurrent && <Check size={13} aria-hidden="true" />}
                    </button>
                  );
                })}
                <button
                  type="button"
                  role="menuitem"
                  className={`notes-dropdown-item${!note.category ? ' is-selected' : ''}`}
                  onClick={(e) => runAction(e, () => onChangeCategory(note, undefined))}
                >
                  <span style={{ display: 'inline-flex', alignItems: 'center', gap: '8px' }}>
                    <span className="note-cat-dot" style={{ backgroundColor: '#94a3b8' }} aria-hidden="true" />
                    <span>Uncategorized</span>
                  </span>
                  {!note.category && <Check size={13} aria-hidden="true" />}
                </button>
              </div>
            </div>
          ) : (
            <>
              <button
                type="button"
                role="menuitem"
                className="notes-dropdown-item"
                onClick={(e) => runAction(e, () => onOpen(note))}
              >
                <span style={{ display: 'inline-flex', alignItems: 'center', gap: '8px' }}>
                  <Eye size={14} aria-hidden="true" /> Open note
                </span>
              </button>

              <button
                type="button"
                role="menuitem"
                className="notes-dropdown-item"
                onClick={(e) => runAction(e, () => onEdit(note))}
              >
                <span style={{ display: 'inline-flex', alignItems: 'center', gap: '8px' }}>
                  <Edit3 size={14} aria-hidden="true" /> Edit note
                </span>
              </button>

              {!note.isArchived && (
                <button
                  type="button"
                  role="menuitem"
                  className="notes-dropdown-item"
                  onClick={(e) => runAction(e, () => onTogglePin(note))}
                >
                  <span style={{ display: 'inline-flex', alignItems: 'center', gap: '8px' }}>
                    {note.isPinned ? <PinOff size={14} aria-hidden="true" /> : <Pin size={14} aria-hidden="true" />}
                    {note.isPinned ? 'Unpin' : 'Pin note'}
                  </span>
                </button>
              )}

              {onToggleFavourite && (
                <button
                  type="button"
                  role="menuitem"
                  className="notes-dropdown-item"
                  onClick={(e) => runAction(e, () => onToggleFavourite(note))}
                >
                  <span style={{ display: 'inline-flex', alignItems: 'center', gap: '8px' }}>
                    <Star size={14} aria-hidden="true" />
                    {note.isFavourite ? 'Remove favourite' : 'Add favourite'}
                  </span>
                </button>
              )}

              {onCustomizeAppearance && (
                <button
                  type="button"
                  role="menuitem"
                  className="notes-dropdown-item"
                  onClick={(e) => runAction(e, () => onCustomizeAppearance(note))}
                >
                  <span style={{ display: 'inline-flex', alignItems: 'center', gap: '8px' }}>
                    <Palette size={14} aria-hidden="true" /> Customize appearance
                  </span>
                </button>
              )}

              {onMoveToFolder && folders.some((f) => !f.isDeleted) && (
                <button
                  type="button"
                  role="menuitem"
                  className="notes-dropdown-item"
                  onClick={(e) => {
                    e.stopPropagation();
                    setShowFolderPicker(true);
                  }}
                >
                  <span style={{ display: 'inline-flex', alignItems: 'center', gap: '8px' }}>
                    <FolderInput size={14} aria-hidden="true" /> Move to folder
                  </span>
                  <ChevronRight size={13} aria-hidden="true" />
                </button>
              )}

              {onSaveAsTemplate && !note.isPrivate && !note.isLocked && (
                <button
                  type="button"
                  role="menuitem"
                  className="notes-dropdown-item"
                  onClick={(e) => runAction(e, () => onSaveAsTemplate(note))}
                >
                  <span style={{ display: 'inline-flex', alignItems: 'center', gap: '8px' }}>
                    <LayoutTemplate size={14} aria-hidden="true" /> Save as template
                  </span>
                </button>
              )}

              {onToggleHidePreview && (
                <button
                  type="button"
                  role="menuitem"
                  className="notes-dropdown-item"
                  onClick={(e) => runAction(e, () => onToggleHidePreview(note))}
                >
                  <span style={{ display: 'inline-flex', alignItems: 'center', gap: '8px' }}>
                    {note.isHiddenPreview ? <Eye size={14} aria-hidden="true" /> : <EyeOff size={14} aria-hidden="true" />}
                    {note.isHiddenPreview ? 'Show preview' : 'Hide preview (visual)'}
                  </span>
                </button>
              )}

              {onConfigureLock && (
                <button
                  type="button"
                  role="menuitem"
                  className="notes-dropdown-item"
                  onClick={(e) => runAction(e, () => onConfigureLock(note))}
                >
                  <span style={{ display: 'inline-flex', alignItems: 'center', gap: '8px' }}>
                    <Lock size={14} aria-hidden="true" />
                    {note.isLocked ? 'Manage / remove lock' : 'Lock note'}
                  </span>
                </button>
              )}

              <button
                type="button"
                role="menuitem"
                className="notes-dropdown-item"
                onClick={(e) => runAction(e, () => onDuplicate(note))}
              >
                <span style={{ display: 'inline-flex', alignItems: 'center', gap: '8px' }}>
                  <CopyPlus size={14} aria-hidden="true" /> Duplicate
                </span>
              </button>

              <button
                type="button"
                role="menuitem"
                className="notes-dropdown-item"
                onClick={(e) => {
                  e.stopPropagation();
                  setShowCategoryPicker(true);
                }}
              >
                <span style={{ display: 'inline-flex', alignItems: 'center', gap: '8px' }}>
                  <FolderOpen size={14} aria-hidden="true" /> Change category
                </span>
                <ChevronRight size={13} aria-hidden="true" />
              </button>

              {canShare && <button type="button" role="menuitem" className="notes-dropdown-item" onClick={(e) => runAction(e, () => { void shareText(note.title, [note.title, note.content].filter(Boolean).join('\n\n')).then((result) => { if (result === 'copied') alert('Note copied to clipboard.'); }).catch(() => alert('Unable to share note.')); })}>Share note</button>}
              {!note.isPrivate && (
                <button
                  type="button"
                  role="menuitem"
                  className="notes-dropdown-item"
                  onClick={(e) => runAction(e, () => onCopyContent(note))}
                >
                  <span style={{ display: 'inline-flex', alignItems: 'center', gap: '8px' }}>
                    <Copy size={14} aria-hidden="true" /> Copy content
                  </span>
                </button>
              )}

              <button
                type="button"
                role="menuitem"
                className="notes-dropdown-item"
                onClick={(e) => runAction(e, () => onArchive(note, !note.isArchived))}
              >
                <span style={{ display: 'inline-flex', alignItems: 'center', gap: '8px' }}>
                  {note.isArchived ? (
                    <>
                      <ArchiveRestore size={14} aria-hidden="true" /> Restore from archive
                    </>
                  ) : (
                    <>
                      <Archive size={14} aria-hidden="true" /> Archive
                    </>
                  )}
                </span>
              </button>

              <button
                type="button"
                role="menuitem"
                className="notes-dropdown-item is-danger"
                onClick={(e) => runAction(e, () => onMoveToRecycleBin(note))}
              >
                <span style={{ display: 'inline-flex', alignItems: 'center', gap: '8px' }}>
                  <Trash2 size={14} aria-hidden="true" /> Move to recycle bin
                </span>
              </button>
            </>
          )}
        </div>
      )}
    </div>
  );
}
