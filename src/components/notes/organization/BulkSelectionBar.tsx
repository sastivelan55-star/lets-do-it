import { useState } from 'react';
import { Archive, FolderInput, Pin, Star, Tag, Trash2, X } from 'lucide-react';
import type { NoteFolder } from '../../../types/notesOrganization';

interface BulkSelectionBarProps {
  selectedCount: number;
  visibleCount: number;
  folders: NoteFolder[];
  categories: string[];
  isArchivedScope: boolean;
  onSelectAllVisible: () => void;
  onClearSelection: () => void;
  onBulkMoveFolder: (folderId?: string) => Promise<void>;
  onBulkApplyTag: (tag: string) => Promise<void>;
  onBulkChangeCategory: (category?: string) => Promise<void>;
  onBulkPin: (pinned: boolean) => Promise<void>;
  onBulkFavourite: (fav: boolean) => Promise<void>;
  onBulkArchive: (archived: boolean) => Promise<void>;
  onBulkRecycle: () => Promise<void>;
}

export default function BulkSelectionBar({
  selectedCount,
  visibleCount,
  folders,
  categories,
  isArchivedScope,
  onSelectAllVisible,
  onClearSelection,
  onBulkMoveFolder,
  onBulkApplyTag,
  onBulkChangeCategory,
  onBulkPin,
  onBulkFavourite,
  onBulkArchive,
  onBulkRecycle,
}: BulkSelectionBarProps) {
  const [tagDraft, setTagDraft] = useState('');
  const [confirmRecycle, setConfirmRecycle] = useState(false);

  if (selectedCount === 0) return null;

  return (
    <div className="notes-bulk-bar" role="region" aria-label="Bulk selection actions">
      <div className="notes-bulk-left">
        <strong className="tabular-nums">{selectedCount} selected</strong>
        <button type="button" className="btn btn-ghost btn-xs" onClick={onSelectAllVisible}>
          Select all visible ({visibleCount})
        </button>
        <button type="button" className="btn btn-ghost btn-xs" onClick={onClearSelection}>
          <X size={12} /> Clear
        </button>
      </div>

      <div className="notes-bulk-actions">
        <label className="notes-bulk-select-wrap">
          <FolderInput size={12} aria-hidden="true" />
          <select
            aria-label="Bulk move to folder"
            className="notes-org-select"
            value=""
            onChange={(e) => {
              const val = e.target.value;
              if (val === '__none__') void onBulkMoveFolder(undefined);
              else if (val) void onBulkMoveFolder(val);
            }}
          >
            <option value="">Move to folder…</option>
            <option value="__none__">No folder</option>
            {folders.map((f) => (
              <option key={f.id} value={f.id}>
                {f.name}
              </option>
            ))}
          </select>
        </label>

        <select
          aria-label="Bulk change category"
          className="notes-org-select"
          value=""
          onChange={(e) => {
            const val = e.target.value;
            if (val === '__none__') void onBulkChangeCategory(undefined);
            else if (val) void onBulkChangeCategory(val);
          }}
        >
          <option value="">Category…</option>
          {categories.map((c) => (
            <option key={c} value={c}>
              {c}
            </option>
          ))}
          <option value="__none__">Uncategorized</option>
        </select>

        <div className="notes-bulk-tag-inline">
          <Tag size={12} aria-hidden="true" />
          <input
            type="text"
            className="notes-bulk-tag-input"
            placeholder="Tag…"
            aria-label="Bulk apply tag"
            value={tagDraft}
            onChange={(e) => setTagDraft(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && tagDraft.trim()) {
                e.preventDefault();
                void onBulkApplyTag(tagDraft.trim());
                setTagDraft('');
              }
            }}
          />
          <button
            type="button"
            className="btn btn-secondary btn-xs"
            disabled={!tagDraft.trim()}
            onClick={() => {
              if (tagDraft.trim()) {
                void onBulkApplyTag(tagDraft.trim());
                setTagDraft('');
              }
            }}
          >
            Apply
          </button>
        </div>

        <button type="button" className="btn btn-secondary btn-xs" onClick={() => void onBulkPin(true)}>
          <Pin size={12} /> Pin
        </button>
        <button type="button" className="btn btn-secondary btn-xs" onClick={() => void onBulkFavourite(true)}>
          <Star size={12} /> Favourite
        </button>
        <button
          type="button"
          className="btn btn-secondary btn-xs"
          onClick={() => void onBulkArchive(!isArchivedScope)}
        >
          <Archive size={12} /> {isArchivedScope ? 'Restore' : 'Archive'}
        </button>

        {confirmRecycle ? (
          <div style={{ display: 'inline-flex', gap: '4px', alignItems: 'center' }}>
            <button
              type="button"
              className="btn btn-danger btn-xs"
              onClick={() => {
                void onBulkRecycle();
                setConfirmRecycle(false);
              }}
            >
              Move {selectedCount} to bin?
            </button>
            <button type="button" className="btn btn-ghost btn-xs" onClick={() => setConfirmRecycle(false)}>
              Cancel
            </button>
          </div>
        ) : (
          <button type="button" className="btn btn-danger btn-xs" onClick={() => setConfirmRecycle(true)}>
            <Trash2 size={12} /> Trash
          </button>
        )}
      </div>
    </div>
  );
}
