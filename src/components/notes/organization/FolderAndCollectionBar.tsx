import { useMemo, useState } from 'react';
import {
  ChevronRight,
  Folder,
  FolderPlus,
  Lock,
  Pencil,
  Plus,
  RotateCcw,
  Sparkles,
  Tag,
  Trash2,
  X,
} from 'lucide-react';
import type { Note } from '../../../types';
import type {
  NoteFolder,
  NoteSmartRule,
  NotesDevicePreferences,
  SmartRuleCondition,
  SmartRuleField,
} from '../../../types/notesOrganization';
import {
  BUILTIN_SMART_COLLECTIONS,
  type BuiltinSmartCollectionId,
  extractAllKnownTags,
  getFolderBreadcrumbs,
  matchesSmartRule,
  normalizeTagName,
  wouldCreateFolderCycle,
} from '../../../utils/noteOrganization';

export type ActiveCollectionFilter =
  | { kind: 'all' }
  | { kind: 'builtin'; id: BuiltinSmartCollectionId }
  | { kind: 'custom'; id: string };

interface FolderAndCollectionBarProps {
  notes: Note[];
  folders: NoteFolder[];
  deletedFolders: NoteFolder[];
  selectedFolderId: string | null;
  onSelectFolder: (folderId: string | null) => void;
  activeCollection: ActiveCollectionFilter;
  onSelectCollection: (col: ActiveCollectionFilter) => void;
  customCollections: NoteSmartRule[];
  devicePrefs: NotesDevicePreferences;
  userTags: string[];
  selectedTags: string[];
  onToggleTagFilter: (tag: string) => void;
  onCreateFolder: (folder: Omit<NoteFolder, 'id' | 'createdAt' | 'updatedAt'>) => void;
  onUpdateFolder: (folder: NoteFolder) => void;
  onDeleteFolder: (folderId: string, strategy: 'move_to_folder' | 'keep_unfiled', targetFolderId?: string) => void;
  onRestoreFolder: (folderId: string) => void;
  onSaveSmartRule: (rule: NoteSmartRule) => void;
  onDeleteSmartRule: (ruleId: string) => void;
  onRenameOrMergeTag: (fromTag: string, toTag?: string) => Promise<void> | void;
  onCreateUserTag: (tag: string) => void;
}

export default function FolderAndCollectionBar({
  notes,
  folders,
  deletedFolders,
  selectedFolderId,
  onSelectFolder,
  activeCollection,
  onSelectCollection,
  customCollections,
  devicePrefs,
  userTags,
  selectedTags,
  onToggleTagFilter,
  onCreateFolder,
  onUpdateFolder,
  onDeleteFolder,
  onRestoreFolder,
  onSaveSmartRule,
  onDeleteSmartRule,
  onRenameOrMergeTag,
  onCreateUserTag,
}: FolderAndCollectionBarProps) {
  const [folderModalOpen, setFolderModalOpen] = useState(false);
  const [newFolderName, setNewFolderName] = useState('');
  const [newFolderParentId, setNewFolderParentId] = useState<string>('');
  const [newFolderPrivate, setNewFolderPrivate] = useState(false);
  const [editingFolder, setEditingFolder] = useState<NoteFolder | null>(null);
  const [folderError, setFolderError] = useState('');
  const [deletingFolderTarget, setDeletingFolderTarget] = useState<NoteFolder | null>(null);
  const [deleteStrategy, setDeleteStrategy] = useState<'keep_unfiled' | 'move_to_folder'>('keep_unfiled');
  const [deleteTargetFolderId, setDeleteTargetFolderId] = useState<string>('');

  const [ruleModalOpen, setRuleModalOpen] = useState(false);
  const [editingRuleId, setEditingRuleId] = useState<string | null>(null);
  const [ruleName, setRuleName] = useState('');
  const [ruleMatchMode, setRuleMatchMode] = useState<'all' | 'any'>('all');
  const [ruleConditions, setRuleConditions] = useState<SmartRuleCondition[]>([
    { id: 'c1', field: 'contentKind', operator: 'equals', value: 'checklist' },
  ]);

  const [tagModalOpen, setTagModalOpen] = useState(false);
  const [newTagInput, setNewTagInput] = useState('');
  const [editingTagName, setEditingTagName] = useState<string | null>(null);
  const [renameTagValue, setRenameTagValue] = useState('');

  const breadcrumbs = useMemo(
    () => getFolderBreadcrumbs(folders, selectedFolderId),
    [folders, selectedFolderId]
  );

  const visibleBuiltinCollections = useMemo(
    () => BUILTIN_SMART_COLLECTIONS.filter((c) => !devicePrefs.hiddenBuiltinCollections.includes(c.id)),
    [devicePrefs.hiddenBuiltinCollections]
  );

  const allTags = useMemo(() => extractAllKnownTags(notes, userTags), [notes, userTags]);

  const rulePreviewMatches = useMemo(() => {
    if (!ruleModalOpen) return 0;
    const tempRule: NoteSmartRule = {
      id: editingRuleId || 'preview',
      name: ruleName || 'Preview',
      matchMode: ruleMatchMode,
      conditions: ruleConditions,
      createdAt: '',
      updatedAt: '',
    };
    return notes.filter((n) => matchesSmartRule(n, tempRule, folders)).length;
  }, [ruleModalOpen, editingRuleId, ruleName, ruleMatchMode, ruleConditions, notes, folders]);

  const handleSaveFolderForm = () => {
    const clean = newFolderName.trim();
    if (!clean) {
      setFolderError('Folder name is required');
      return;
    }
    if (editingFolder) {
      if (wouldCreateFolderCycle(folders, editingFolder.id, newFolderParentId || null)) {
        setFolderError('Cannot move a folder inside itself or its descendant subfolder.');
        return;
      }
      onUpdateFolder({
        ...editingFolder,
        name: clean,
        parentId: newFolderParentId || null,
        isPrivate: newFolderPrivate,
        updatedAt: new Date().toISOString(),
      });
      setEditingFolder(null);
    } else {
      onCreateFolder({
        name: clean,
        parentId: newFolderParentId || null,
        isPrivate: newFolderPrivate,
      });
    }
    setNewFolderName('');
    setNewFolderParentId('');
    setNewFolderPrivate(false);
    setFolderError('');
  };

  const handleConfirmDeleteFolder = () => {
    if (!deletingFolderTarget) return;
    onDeleteFolder(
      deletingFolderTarget.id,
      deleteStrategy,
      deleteStrategy === 'move_to_folder' ? deleteTargetFolderId || undefined : undefined
    );
    setDeletingFolderTarget(null);
  };

  const openNewRuleModal = () => {
    setEditingRuleId(null);
    setRuleName('');
    setRuleMatchMode('all');
    setRuleConditions([{ id: `c_${Date.now()}`, field: 'category', operator: 'equals', value: 'Projects' }]);
    setRuleModalOpen(true);
  };

  const openEditRuleModal = (rule: NoteSmartRule) => {
    setEditingRuleId(rule.id);
    setRuleName(rule.name);
    setRuleMatchMode(rule.matchMode);
    setRuleConditions(rule.conditions.map((c) => ({ ...c })));
    setRuleModalOpen(true);
  };

  const handleSaveRuleForm = () => {
    const clean = ruleName.trim();
    if (!clean || ruleConditions.length === 0) return;
    const now = new Date().toISOString();
    onSaveSmartRule({
      id: editingRuleId || `sc_${crypto.randomUUID()}`,
      name: clean,
      matchMode: ruleMatchMode,
      conditions: ruleConditions,
      createdAt: now,
      updatedAt: now,
    });
    setRuleModalOpen(false);
  };

  return (
    <div className="notes-org-bar">
      <div className="notes-org-controls">
        {/* Compact Folder Dropdown & Manager Trigger */}
        <div className="notes-org-pill-group">
          <Folder size={13} aria-hidden="true" style={{ color: 'var(--accent)', flexShrink: 0 }} />
          <select
            aria-label="Filter by folder"
            className="notes-org-select"
            value={selectedFolderId || ''}
            onChange={(e) => onSelectFolder(e.target.value || null)}
          >
            <option value="">All folders</option>
            {folders.map((f) => {
              const depth = getFolderBreadcrumbs(folders, f.id).length - 1;
              return (
                <option key={f.id} value={f.id}>
                  {'— '.repeat(Math.max(0, depth))}
                  {f.name}
                  {f.isPrivate ? ' 🔒' : ''}
                </option>
              );
            })}
          </select>
          <button
            type="button"
            className="btn btn-ghost btn-xs"
            onClick={() => setFolderModalOpen(true)}
            title="Manage folders & subfolders"
          >
            <FolderPlus size={12} aria-hidden="true" />
            <span>Folders</span>
          </button>
        </div>

        {/* Compact Smart Collections Selector */}
        <div className="notes-org-pill-group">
          <Sparkles size={13} aria-hidden="true" style={{ color: 'var(--accent)', flexShrink: 0 }} />
          <select
            aria-label="Smart collections"
            className="notes-org-select"
            value={
              activeCollection.kind === 'all'
                ? 'all'
                : activeCollection.kind === 'builtin'
                  ? `b:${activeCollection.id}`
                  : `c:${activeCollection.id}`
            }
            onChange={(e) => {
              const val = e.target.value;
              if (val === 'all') onSelectCollection({ kind: 'all' });
              else if (val.startsWith('b:')) {
                onSelectCollection({ kind: 'builtin', id: val.slice(2) as BuiltinSmartCollectionId });
              } else if (val.startsWith('c:')) {
                onSelectCollection({ kind: 'custom', id: val.slice(2) });
              }
            }}
          >
            <option value="all">Smart Collections: None</option>
            {visibleBuiltinCollections.map((c) => (
              <option key={c.id} value={`b:${c.id}`}>
                {c.label}
              </option>
            ))}
            {customCollections.length > 0 && (
              <optgroup label="Custom Rules">
                {customCollections.map((r) => (
                  <option key={r.id} value={`c:${r.id}`}>
                    {r.name}
                  </option>
                ))}
              </optgroup>
            )}
          </select>
          <button
            type="button"
            className="btn btn-ghost btn-xs"
            onClick={openNewRuleModal}
            title="Create custom smart collection"
          >
            <Plus size={12} aria-hidden="true" />
            <span>Rule</span>
          </button>
        </div>

        {/* Compact Tag Filter & Manager Trigger */}
        <div className="notes-org-pill-group">
          <Tag size={13} aria-hidden="true" style={{ color: 'var(--accent)', flexShrink: 0 }} />
          <button
            type="button"
            className="btn btn-ghost btn-xs"
            onClick={() => setTagModalOpen(true)}
            title="Filter and manage tags"
          >
            <span>Tags{selectedTags.length > 0 ? ` (${selectedTags.length})` : ''}</span>
          </button>
        </div>
      </div>

      {/* Folder Breadcrumbs */}
      {breadcrumbs.length > 0 && (
        <nav className="notes-breadcrumbs" aria-label="Folder breadcrumbs">
          <button type="button" className="notes-crumb-btn" onClick={() => onSelectFolder(null)}>
            Notes
          </button>
          {breadcrumbs.map((f, idx) => (
            <span key={f.id} className="notes-crumb-item">
              <ChevronRight size={12} aria-hidden="true" />
              <button
                type="button"
                className={`notes-crumb-btn${idx === breadcrumbs.length - 1 ? ' is-current' : ''}`}
                title={f.name}
                onClick={() => onSelectFolder(f.id)}
              >
                {f.name}
              </button>
            </span>
          ))}
        </nav>
      )}

      {/* Active Tag Filter Chips */}
      {selectedTags.length > 0 && (
        <div className="notes-active-tags-strip">
          {selectedTags.map((tag) => (
            <button
              key={tag}
              type="button"
              className="notes-cat-chip is-active"
              onClick={() => onToggleTagFilter(tag)}
              title={`Remove #${tag} filter`}
            >
              <span>#{tag}</span>
              <X size={11} />
            </button>
          ))}
        </div>
      )}

      {/* Folder Manager Modal */}
      {folderModalOpen && (
        <div className="modal-backdrop" role="dialog" aria-modal="true" aria-label="Manage folders" onClick={() => setFolderModalOpen(false)}>
          <div className="notes-customizer-modal" onClick={(e) => e.stopPropagation()}>
            <div className="notes-drawer-header">
              <h2 style={{ margin: 0, fontSize: '0.98rem', fontWeight: 700 }}>Manage Folders</h2>
              <button type="button" className="btn btn-ghost btn-icon" aria-label="Close folder manager" onClick={() => setFolderModalOpen(false)}>
                <X size={16} />
              </button>
            </div>

            <div className="notes-drawer-body">
              <div className="notes-pref-group">
                <label className="notes-pref-label">{editingFolder ? 'Edit Folder' : 'Create Folder'}</label>
                {folderError && <p className="note-media-error-hint">{folderError}</p>}
                <input
                  type="text"
                  className="input"
                  placeholder="Folder name (e.g. College, Semester 2, குடும்பம்)"
                  value={newFolderName}
                  onChange={(e) => setNewFolderName(e.target.value)}
                />
                <select
                  aria-label="Parent folder"
                  className="input select"
                  value={newFolderParentId}
                  onChange={(e) => setNewFolderParentId(e.target.value)}
                >
                  <option value="">Top-level folder</option>
                  {folders
                    .filter((f) => f.id !== editingFolder?.id)
                    .map((f) => (
                      <option key={f.id} value={f.id}>
                        Inside: {f.name}
                      </option>
                    ))}
                </select>
                <label className="notes-toggle-row">
                  <span>Private protected folder (inherits protection to child notes)</span>
                  <input
                    type="checkbox"
                    checked={newFolderPrivate}
                    onChange={(e) => setNewFolderPrivate(e.target.checked)}
                  />
                </label>
                <div style={{ display: 'flex', gap: '0.5rem' }}>
                  <button type="button" className="btn btn-primary btn-xs" onClick={handleSaveFolderForm}>
                    {editingFolder ? 'Save Folder' : 'Create Folder'}
                  </button>
                  {editingFolder && (
                    <button
                      type="button"
                      className="btn btn-ghost btn-xs"
                      onClick={() => {
                        setEditingFolder(null);
                        setNewFolderName('');
                        setNewFolderParentId('');
                        setNewFolderPrivate(false);
                      }}
                    >
                      Cancel Edit
                    </button>
                  )}
                </div>
              </div>

              {folders.length > 0 && (
                <div className="notes-pref-group" style={{ marginTop: '1rem' }}>
                  <span className="notes-pref-label">Existing Folders ({folders.length})</span>
                  {folders.map((f) => {
                    const count = notes.filter((n) => !n.isDeleted && n.folderId === f.id).length;
                    const trail = getFolderBreadcrumbs(folders, f.id).map((x) => x.name).join(' / ');
                    return (
                      <div key={f.id} className="notes-manager-row">
                        <div style={{ minWidth: 0, flex: '1 1 auto' }}>
                          <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                            {f.isPrivate && <Lock size={12} color="var(--accent)" aria-hidden="true" />}
                            <span style={{ fontWeight: 600, fontSize: '0.84rem' }} title={trail}>
                              {trail}
                            </span>
                            <span className="note-preview-more">({count})</span>
                          </div>
                        </div>
                        <div style={{ display: 'flex', gap: '4px' }}>
                          <button
                            type="button"
                            className="btn btn-ghost btn-xs"
                            aria-label={`Edit ${f.name}`}
                            onClick={() => {
                              setEditingFolder(f);
                              setNewFolderName(f.name);
                              setNewFolderParentId(f.parentId || '');
                              setNewFolderPrivate(Boolean(f.isPrivate));
                              setFolderError('');
                            }}
                          >
                            <Pencil size={12} />
                          </button>
                          <button
                            type="button"
                            className="btn btn-ghost btn-xs"
                            aria-label={`Delete ${f.name}`}
                            onClick={() => {
                              if (count === 0) {
                                onDeleteFolder(f.id, 'keep_unfiled');
                              } else {
                                setDeletingFolderTarget(f);
                              }
                            }}
                          >
                            <Trash2 size={12} />
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}

              {deletedFolders.length > 0 && (
                <div className="notes-pref-group" style={{ marginTop: '1rem' }}>
                  <span className="notes-pref-label">Deleted Folders</span>
                  {deletedFolders.map((f) => (
                    <div key={f.id} className="notes-manager-row">
                      <span style={{ fontSize: '0.82rem' }}>{f.name}</span>
                      <button type="button" className="btn btn-secondary btn-xs" onClick={() => onRestoreFolder(f.id)}>
                        <RotateCcw size={11} /> Restore
                      </button>
                    </div>
                  ))}
                </div>
              )}

              {deletingFolderTarget && (
                <div className="notes-danger-confirm">
                  <p style={{ margin: 0, fontSize: '0.82rem' }}>
                    <strong>{deletingFolderTarget.name}</strong> contains notes. Underlying notes will{' '}
                    <strong>never</strong> be deleted. Choose where to place them:
                  </p>
                  <select
                    className="input select"
                    value={deleteStrategy}
                    onChange={(e) => setDeleteStrategy(e.target.value as 'keep_unfiled' | 'move_to_folder')}
                  >
                    <option value="keep_unfiled">Keep notes without a folder</option>
                    {folders.some((x) => x.id !== deletingFolderTarget.id) && (
                      <option value="move_to_folder">Move notes into another folder</option>
                    )}
                  </select>
                  {deleteStrategy === 'move_to_folder' && (
                    <select
                      className="input select"
                      value={deleteTargetFolderId}
                      onChange={(e) => setDeleteTargetFolderId(e.target.value)}
                    >
                      <option value="">Select destination folder…</option>
                      {folders
                        .filter((x) => x.id !== deletingFolderTarget.id)
                        .map((x) => (
                          <option key={x.id} value={x.id}>
                            {x.name}
                          </option>
                        ))}
                    </select>
                  )}
                  <div style={{ display: 'flex', gap: '0.5rem' }}>
                    <button type="button" className="btn btn-danger btn-xs" onClick={handleConfirmDeleteFolder}>
                      Confirm Delete Folder
                    </button>
                    <button type="button" className="btn btn-ghost btn-xs" onClick={() => setDeletingFolderTarget(null)}>
                      Cancel
                    </button>
                  </div>
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Custom Smart Collection Rule Modal */}
      {ruleModalOpen && (
        <div className="modal-backdrop" role="dialog" aria-modal="true" aria-label="Custom Smart Collection" onClick={() => setRuleModalOpen(false)}>
          <div className="notes-customizer-modal" onClick={(e) => e.stopPropagation()}>
            <div className="notes-drawer-header">
              <h2 style={{ margin: 0, fontSize: '0.98rem', fontWeight: 700 }}>
                {editingRuleId ? 'Edit Smart Collection' : 'New Smart Collection'}
              </h2>
              <button type="button" className="btn btn-ghost btn-icon" aria-label="Close rule modal" onClick={() => setRuleModalOpen(false)}>
                <X size={16} />
              </button>
            </div>
            <div className="notes-drawer-body">
              <div className="notes-pref-group">
                <input
                  type="text"
                  className="input"
                  placeholder="Collection name (e.g. Project preparation)"
                  value={ruleName}
                  onChange={(e) => setRuleName(e.target.value)}
                />
                <div className="notes-segmented-row">
                  <button
                    type="button"
                    className={`notes-seg-btn${ruleMatchMode === 'all' ? ' is-active' : ''}`}
                    onClick={() => setRuleMatchMode('all')}
                  >
                    Match All Conditions
                  </button>
                  <button
                    type="button"
                    className={`notes-seg-btn${ruleMatchMode === 'any' ? ' is-active' : ''}`}
                    onClick={() => setRuleMatchMode('any')}
                  >
                    Match Any Condition
                  </button>
                </div>

                {ruleConditions.map((cond, idx) => (
                  <div key={cond.id} className="notes-rule-row">
                    <select
                      className="input select"
                      value={cond.field}
                      onChange={(e) => {
                        const field = e.target.value as SmartRuleField;
                        setRuleConditions((prev) =>
                          prev.map((c, i) => (i === idx ? { ...c, field } : c))
                        );
                      }}
                    >
                      <option value="category">Category</option>
                      <option value="folder">Folder ID</option>
                      <option value="tag">Tag</option>
                      <option value="contentKind">Content type</option>
                      <option value="checklistState">Checklist status</option>
                      <option value="updatedDays">Updated within days</option>
                      <option value="createdDays">Created within days</option>
                      <option value="hasAttachments">Has attachments</option>
                      <option value="isPinned">Pinned</option>
                      <option value="isFavourite">Favourite</option>
                    </select>
                    <input
                      type="text"
                      className="input"
                      placeholder="Value (e.g. Work, checklist, 30, true)"
                      value={cond.value}
                      onChange={(e) =>
                        setRuleConditions((prev) =>
                          prev.map((c, i) => (i === idx ? { ...c, value: e.target.value } : c))
                        )
                      }
                    />
                    {ruleConditions.length > 1 && (
                      <button
                        type="button"
                        className="btn btn-ghost btn-xs"
                        onClick={() => setRuleConditions((prev) => prev.filter((_, i) => i !== idx))}
                      >
                        <X size={12} />
                      </button>
                    )}
                  </div>
                ))}

                <button
                  type="button"
                  className="btn btn-secondary btn-xs"
                  onClick={() =>
                    setRuleConditions((prev) => [
                      ...prev,
                      { id: `c_${Date.now()}`, field: 'updatedDays', operator: 'within_days', value: '30' },
                    ])
                  }
                >
                  <Plus size={12} /> Add condition
                </button>

                <p className="notes-pref-help" style={{ marginTop: '0.25rem' }}>
                  Preview matches <strong>{rulePreviewMatches}</strong> active notes without copying notes.
                </p>

                {customCollections.length > 0 && (
                  <div className="notes-pref-block">
                    <span className="notes-pref-label">Saved Smart Collections</span>
                    {customCollections.map((r) => (
                      <div key={r.id} className="notes-manager-row">
                        <span style={{ fontSize: '0.82rem' }}>{r.name}</span>
                        <div style={{ display: 'flex', gap: '4px' }}>
                          <button type="button" className="btn btn-ghost btn-xs" onClick={() => openEditRuleModal(r)}>
                            Edit
                          </button>
                          <button
                            type="button"
                            className="btn btn-ghost btn-xs"
                            onClick={() => onDeleteSmartRule(r.id)}
                          >
                            <Trash2 size={12} />
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
            <div className="notes-drawer-footer">
              <button type="button" className="btn btn-secondary btn-sm" onClick={() => setRuleModalOpen(false)}>
                Cancel
              </button>
              <button type="button" className="btn btn-primary btn-sm" onClick={handleSaveRuleForm}>
                Save Collection
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Tag Manager Modal */}
      {tagModalOpen && (
        <div className="modal-backdrop" role="dialog" aria-modal="true" aria-label="Manage tags" onClick={() => setTagModalOpen(false)}>
          <div className="notes-customizer-modal" onClick={(e) => e.stopPropagation()}>
            <div className="notes-drawer-header">
              <h2 style={{ margin: 0, fontSize: '0.98rem', fontWeight: 700 }}>Tags &amp; Filters</h2>
              <button type="button" className="btn btn-ghost btn-icon" aria-label="Close tag manager" onClick={() => setTagModalOpen(false)}>
                <X size={16} />
              </button>
            </div>
            <div className="notes-drawer-body">
              <div className="notes-pref-group">
                <div style={{ display: 'flex', gap: '0.5rem' }}>
                  <input
                    type="text"
                    className="input"
                    placeholder="Create tag (e.g. college, தமிழ், exam)"
                    value={newTagInput}
                    onChange={(e) => setNewTagInput(e.target.value)}
                  />
                  <button
                    type="button"
                    className="btn btn-primary btn-xs"
                    onClick={() => {
                      const clean = normalizeTagName(newTagInput);
                      if (clean) onCreateUserTag(clean);
                      setNewTagInput('');
                    }}
                  >
                    Add
                  </button>
                </div>

                {allTags.map((entry) => {
                  const isActive = selectedTags.includes(entry.tag);
                  return (
                    <div key={entry.tag} className="notes-manager-row">
                      {editingTagName === entry.tag ? (
                        <div style={{ display: 'flex', gap: '0.4rem', flex: 1 }}>
                          <input
                            type="text"
                            className="input"
                            value={renameTagValue}
                            onChange={(e) => setRenameTagValue(e.target.value)}
                          />
                          <button
                            type="button"
                            className="btn btn-primary btn-xs"
                            onClick={async () => {
                              await onRenameOrMergeTag(entry.tag, renameTagValue);
                              setEditingTagName(null);
                            }}
                          >
                            Apply
                          </button>
                        </div>
                      ) : (
                        <>
                          <button
                            type="button"
                            className={`notes-cat-chip${isActive ? ' is-active' : ''}`}
                            onClick={() => onToggleTagFilter(entry.tag)}
                          >
                            #{entry.tag} ({entry.count})
                          </button>
                          <div style={{ display: 'flex', gap: '4px' }}>
                            <button
                              type="button"
                              className="btn btn-ghost btn-xs"
                              title="Rename or merge duplicate tag"
                              onClick={() => {
                                setEditingTagName(entry.tag);
                                setRenameTagValue(entry.tag);
                              }}
                            >
                              <Pencil size={12} />
                            </button>
                            <button
                              type="button"
                              className="btn btn-ghost btn-xs"
                              title="Remove tag across notes"
                              onClick={() => void onRenameOrMergeTag(entry.tag, undefined)}
                            >
                              <Trash2 size={12} />
                            </button>
                          </div>
                        </>
                      )}
                    </div>
                  );
                })}
                {allTags.length === 0 && (
                  <p className="notes-pref-help">No tags created yet. Add one above or select notes to bulk tag.</p>
                )}
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
