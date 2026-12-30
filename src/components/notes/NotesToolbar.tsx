import { LayoutGrid, List, Search, X } from 'lucide-react';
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
