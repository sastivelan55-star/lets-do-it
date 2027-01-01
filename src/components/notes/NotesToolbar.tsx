import { CheckSquare, Globe, LayoutGrid, LayoutTemplate, List, Search, SlidersHorizontal, X } from 'lucide-react';
import type { NoteSortOption } from '../../utils/sortUtils';
import type { NotesViewMode } from './NoteCard';
import NotesSortMenu from './NotesSortMenu';
import NotesFilters, { type NotesCollectionScope } from './NotesFilters';

interface NotesToolbarProps {
  searchQuery: string;
  onSearchChange: (next: string) => void;
  sortBy: NoteSortOption;
  onSortChange: (next: NoteSortOption) => void;
  viewMode: NotesViewMode;
  onViewModeChange: (next: NotesViewMode) => void;
  externalLinkPreviewsEnabled?: boolean;
  onToggleExternalLinkPreviews?: () => void;
  selectionMode?: boolean;
  onToggleSelectionMode?: () => void;
  onOpenTemplates?: () => void;
  onOpenPersonalization?: () => void;
  categories: string[];
  hasUncategorized: boolean;
  selectedCategory: string;
  onSelectCategory: (cat: string) => void;
  collectionScope: NotesCollectionScope;
  onSelectScope: (scope: NotesCollectionScope) => void;
  archivedCount: number;
  binCount: number;
  filteredCount: number;
  totalCount: number;
  onClearFilters: () => void;
  hasActiveFilters: boolean;
}

export default function NotesToolbar({
  searchQuery,
  onSearchChange,
  sortBy,
  onSortChange,
  viewMode,
  onViewModeChange,
  externalLinkPreviewsEnabled = true,
  onToggleExternalLinkPreviews,
  selectionMode = false,
  onToggleSelectionMode,
  onOpenTemplates,
  onOpenPersonalization,
  categories,
  hasUncategorized,
  selectedCategory,
  onSelectCategory,
  collectionScope,
  onSelectScope,
  archivedCount,
  binCount,
  filteredCount,
  totalCount,
  onClearFilters,
  hasActiveFilters,
}: NotesToolbarProps) {
  return (
    <section className="notes-toolbar" aria-label="Search and organize notes">
      <div className="notes-toolbar-top">
        <div className="notes-search-wrap">
          <Search size={15} className="notes-search-icon" aria-hidden="true" />
          <input
            type="search"
            className="notes-search-input"
            aria-label="Search notes"
            placeholder="Search notes, categories, links, or keywords…"
            value={searchQuery}
            onChange={(e) => onSearchChange(e.target.value)}
          />
          {searchQuery && (
            <button
              type="button"
              className="notes-search-clear"
              aria-label="Clear search"
              title="Clear search"
              onClick={() => onSearchChange('')}
            >
              <X size={14} />
            </button>
          )}
        </div>

        <div className="notes-toolbar-right">
          <span
            className="tabular-nums"
            style={{ fontSize: '0.78rem', color: 'var(--text-muted)', whiteSpace: 'nowrap' }}
          >
            {filteredCount === totalCount ? `${totalCount} notes` : `${filteredCount} of ${totalCount}`}
          </span>

          <NotesSortMenu value={sortBy} onChange={onSortChange} />

          {onToggleSelectionMode && (
            <button
              type="button"
              className={`btn btn-xs ${selectionMode ? 'btn-primary' : 'btn-secondary'}`}
              aria-pressed={selectionMode}
              title="Select multiple notes"
              onClick={onToggleSelectionMode}
            >
              <CheckSquare size={13} aria-hidden="true" />
              <span className="notes-hide-xs">Select</span>
            </button>
          )}

          {onOpenTemplates && (
            <button
              type="button"
              className="btn btn-xs btn-secondary"
              title="Create note from template or manage templates"
              onClick={onOpenTemplates}
            >
              <LayoutTemplate size={13} aria-hidden="true" />
              <span className="notes-hide-xs">Templates</span>
            </button>
          )}

          {onToggleExternalLinkPreviews && (
            <button
              type="button"
              className={`btn btn-xs ${externalLinkPreviewsEnabled ? 'btn-secondary' : 'btn-ghost'}`}
              aria-pressed={externalLinkPreviewsEnabled}
              title={
                externalLinkPreviewsEnabled
                  ? 'External website link previews enabled'
                  : 'External website link previews paused'
              }
              onClick={onToggleExternalLinkPreviews}
            >
              <Globe size={13} aria-hidden="true" />
              <span className="notes-hide-xs">Link Previews</span>
            </button>
          )}

          {onOpenPersonalization && (
            <button
              type="button"
              className="btn btn-xs btn-secondary"
              aria-label="Customize notes"
              title="Customize Notes dashboard, density, privacy & media"
              onClick={onOpenPersonalization}
            >
              <SlidersHorizontal size={13} aria-hidden="true" />
              <span className="notes-hide-xs">Customize</span>
            </button>
          )}

          <div className="notes-view-toggle" role="group" aria-label="Notes layout view">
            <button
              type="button"
              className={`notes-view-btn${viewMode === 'grid' ? ' is-active' : ''}`}
              aria-label="Grid view"
              aria-pressed={viewMode === 'grid'}
              title="Grid view"
              onClick={() => onViewModeChange('grid')}
            >
              <LayoutGrid size={15} />
            </button>
            <button
              type="button"
              className={`notes-view-btn${viewMode === 'list' ? ' is-active' : ''}`}
              aria-label="List view"
              aria-pressed={viewMode === 'list'}
              title="List view"
              onClick={() => onViewModeChange('list')}
            >
              <List size={15} />
            </button>
          </div>
        </div>
      </div>

      <NotesFilters
        categories={categories}
        hasUncategorized={hasUncategorized}
        selectedCategory={selectedCategory}
        onSelectCategory={onSelectCategory}
        collectionScope={collectionScope}
        onSelectScope={onSelectScope}
        archivedCount={archivedCount}
        binCount={binCount}
        onClearFilters={onClearFilters}
        hasActiveFilters={hasActiveFilters}
      />
    </section>
  );
}
