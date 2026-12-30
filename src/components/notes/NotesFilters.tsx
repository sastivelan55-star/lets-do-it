import { useEffect, useRef, useState } from 'react';
import { Archive, Check, ChevronDown, RotateCcw, Trash2 } from 'lucide-react';
import { getCategoryAccent } from '../../utils/notePreview';

export type NotesCollectionScope = 'active' | 'archived' | 'bin';

interface NotesFiltersProps {
  categories: string[];
  hasUncategorized: boolean;
  selectedCategory: string;
  onSelectCategory: (cat: string) => void;
  collectionScope: NotesCollectionScope;
  onSelectScope: (scope: NotesCollectionScope) => void;
  archivedCount: number;
  binCount: number;
  onClearFilters: () => void;
  hasActiveFilters: boolean;
}

const MAX_INLINE_CATEGORIES = 6;

export default function NotesFilters({
  categories,
  hasUncategorized,
  selectedCategory,
  onSelectCategory,
  collectionScope,
  onSelectScope,
  archivedCount,
  binCount,
  onClearFilters,
  hasActiveFilters,
}: NotesFiltersProps) {
  const [moreOpen, setMoreOpen] = useState(false);
  const moreRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!moreOpen) return;
    const handlePointerDown = (e: MouseEvent | TouchEvent) => {
      if (moreRef.current && !moreRef.current.contains(e.target as Node)) {
        setMoreOpen(false);
      }
    };
    const handleEscape = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setMoreOpen(false);
    };
    document.addEventListener('mousedown', handlePointerDown);
    document.addEventListener('touchstart', handlePointerDown);
    document.addEventListener('keydown', handleEscape);
    return () => {
      document.removeEventListener('mousedown', handlePointerDown);
      document.removeEventListener('touchstart', handlePointerDown);
      document.removeEventListener('keydown', handleEscape);
    };
  }, [moreOpen]);

  const allCategoryItems = [
    ...categories,
    ...(hasUncategorized ? ['Uncategorized'] : []),
  ];

  // Keep selected category visible in primary strip if it would otherwise be inside overflow
  let visibleCategories = allCategoryItems.slice(0, MAX_INLINE_CATEGORIES);
  let overflowCategories = allCategoryItems.slice(MAX_INLINE_CATEGORIES);
  if (
    selectedCategory !== 'All' &&
    overflowCategories.includes(selectedCategory)
  ) {
    visibleCategories = [
      ...allCategoryItems.slice(0, MAX_INLINE_CATEGORIES - 1),
      selectedCategory,
    ];
    overflowCategories = allCategoryItems.filter((c) => !visibleCategories.includes(c));
  }

  return (
    <div className="notes-filters-row">
      {/* Dynamic Category Chips */}
      <div className="notes-chips-scroll" role="group" aria-label="Filter notes by category">
        <button
          type="button"
          className={`notes-cat-chip${selectedCategory === 'All' ? ' is-active' : ''}`}
          aria-pressed={selectedCategory === 'All'}
          onClick={() => onSelectCategory('All')}
        >
          <span>All notes</span>
        </button>

        {visibleCategories.map((cat) => {
          const isSelected = selectedCategory === cat;
          const accent = getCategoryAccent(cat);
          return (
            <button
              key={cat}
              type="button"
              className={`notes-cat-chip${isSelected ? ' is-active' : ''}`}
              aria-pressed={isSelected}
              onClick={() => onSelectCategory(isSelected ? 'All' : cat)}
            >
              <span
                className="notes-cat-dot"
                style={{ backgroundColor: accent.dot }}
                aria-hidden="true"
              />
              <span>{cat}</span>
            </button>
          );
        })}

        {overflowCategories.length > 0 && (
          <div ref={moreRef} style={{ position: 'relative', flexShrink: 0 }}>
            <button
              type="button"
              className="notes-cat-chip"
              aria-haspopup="menu"
              aria-expanded={moreOpen}
              onClick={() => setMoreOpen((v) => !v)}
            >
              <span>More categories ({overflowCategories.length})</span>
              <ChevronDown size={12} aria-hidden="true" />
            </button>

            {moreOpen && (
              <div
                role="menu"
                aria-label="More note categories"
                className="notes-dropdown-menu"
                style={{ right: 'auto', left: 0 }}
              >
                {overflowCategories.map((cat) => {
                  const isSelected = selectedCategory === cat;
                  const accent = getCategoryAccent(cat);
                  return (
                    <button
                      key={cat}
                      type="button"
                      role="menuitemradio"
                      aria-checked={isSelected}
                      className={`notes-dropdown-item${isSelected ? ' is-selected' : ''}`}
                      onClick={() => {
                        onSelectCategory(isSelected ? 'All' : cat);
                        setMoreOpen(false);
                      }}
                    >
                      <span style={{ display: 'inline-flex', alignItems: 'center', gap: '8px', minWidth: 0 }}>
                        <span className="note-cat-dot" style={{ backgroundColor: accent.dot }} aria-hidden="true" />
                        <span style={{ overflow: 'hidden', textOverflow: 'ellipsis' }}>{cat}</span>
                      </span>
                      {isSelected && <Check size={13} aria-hidden="true" />}
                    </button>
                  );
                })}
              </div>
            )}
          </div>
        )}

        {hasActiveFilters && (
          <button
            type="button"
            className="notes-cat-chip"
            onClick={onClearFilters}
            style={{ color: 'var(--accent)', borderColor: 'var(--accent-border)' }}
          >
            <RotateCcw size={12} aria-hidden="true" />
            <span>Clear filters</span>
          </button>
        )}
      </div>

      {/* Scope Filters (Active / Archived / Recycle Bin) */}
      {(archivedCount > 0 || binCount > 0 || collectionScope !== 'active') && (
        <div className="notes-status-pills" role="group" aria-label="Note collection status">
          <button
            type="button"
            className={`notes-status-pill${collectionScope === 'active' ? ' is-active' : ''}`}
            aria-pressed={collectionScope === 'active'}
            onClick={() => onSelectScope('active')}
          >
            <span>Active</span>
          </button>

          {(archivedCount > 0 || collectionScope === 'archived') && (
            <button
              type="button"
              className={`notes-status-pill${collectionScope === 'archived' ? ' is-active' : ''}`}
              aria-pressed={collectionScope === 'archived'}
              onClick={() => onSelectScope(collectionScope === 'archived' ? 'active' : 'archived')}
            >
              <Archive size={12} aria-hidden="true" />
              <span>Archived ({archivedCount})</span>
            </button>
          )}

          {(binCount > 0 || collectionScope === 'bin') && (
            <button
              type="button"
              className={`notes-status-pill${collectionScope === 'bin' ? ' is-active' : ''}`}
              aria-pressed={collectionScope === 'bin'}
              onClick={() => onSelectScope(collectionScope === 'bin' ? 'active' : 'bin')}
            >
              <Trash2 size={12} aria-hidden="true" />
              <span>Recycle Bin ({binCount})</span>
            </button>
          )}
        </div>
      )}
    </div>
  );
}
