import React, { useEffect, useRef, useState } from 'react';
import { ArrowDown, ArrowUp, ArrowUpDown, Check, ChevronDown } from 'lucide-react';
import { MANUAL_NOTE_SORT_OPTION, NOTE_SORT_OPTIONS, type NoteSortOption } from '../../utils/sortUtils';

interface NotesSortMenuProps {
  value: NoteSortOption;
  onChange: (next: NoteSortOption) => void;
}

export default function NotesSortMenu({ value, onChange }: NotesSortMenuProps) {
  const [open, setOpen] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);

  const allSortOptions = [...NOTE_SORT_OPTIONS, MANUAL_NOTE_SORT_OPTION];
  const selected = allSortOptions.find((opt) => opt.value === value) ?? NOTE_SORT_OPTIONS[0];

  useEffect(() => {
    if (!open) return;
    const handlePointerDown = (e: MouseEvent | TouchEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setOpen(false);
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
  }, [open]);

  const handleMenuKeyDown = (e: React.KeyboardEvent<HTMLDivElement>) => {
    const items = Array.from(
      menuRef.current?.querySelectorAll<HTMLButtonElement>('[role="menuitemradio"]') ?? []
    );
    if (items.length === 0) return;
    const index = items.indexOf(document.activeElement as HTMLButtonElement);
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      items[(index + 1) % items.length]?.focus();
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      items[(index - 1 + items.length) % items.length]?.focus();
    } else if (e.key === 'Home') {
      e.preventDefault();
      items[0]?.focus();
    } else if (e.key === 'End') {
      e.preventDefault();
      items[items.length - 1]?.focus();
    }
  };

  return (
    <div ref={containerRef} style={{ position: 'relative', display: 'inline-block' }}>
      <button
        ref={triggerRef}
        type="button"
        aria-haspopup="menu"
        aria-expanded={open}
        aria-label={`Sort notes: ${selected.label}`}
        onClick={() => setOpen((prev) => !prev)}
        className="btn btn-secondary btn-sm"
        style={{
          minHeight: '38px',
          borderRadius: '10px',
          gap: '6px',
          padding: '0 0.75rem',
        }}
      >
        <ArrowUpDown size={14} style={{ color: 'var(--accent)' }} aria-hidden="true" />
        <span className="hidden sm:inline">{selected.label}</span>
        <span className="sm:hidden">Sort</span>
        <ChevronDown
          size={14}
          aria-hidden="true"
          style={{
            color: 'var(--text-muted)',
            transform: open ? 'rotate(180deg)' : undefined,
            transition: 'transform 140ms ease',
          }}
        />
      </button>

      {open && (
        <div
          ref={menuRef}
          role="menu"
          aria-label="Sort notes options"
          className="notes-dropdown-menu"
          onKeyDown={handleMenuKeyDown}
        >
          {allSortOptions.map((opt) => {
            const isSelected = opt.value === value;
            return (
              <button
                key={opt.value}
                type="button"
                role="menuitemradio"
                aria-checked={isSelected}
                className={`notes-dropdown-item${isSelected ? ' is-selected' : ''}`}
                onClick={() => {
                  onChange(opt.value);
                  setOpen(false);
                }}
              >
                <span style={{ display: 'inline-flex', alignItems: 'center', gap: '8px', minWidth: 0 }}>
                  {opt.direction === 'asc' ? (
                    <ArrowUp size={13} style={{ color: 'var(--accent)', opacity: 0.85 }} aria-hidden="true" />
                  ) : (
                    <ArrowDown size={13} style={{ color: 'var(--accent)', opacity: 0.85 }} aria-hidden="true" />
                  )}
                  <span style={{ overflow: 'hidden', textOverflow: 'ellipsis' }}>{opt.label}</span>
                </span>
                {isSelected && <Check size={14} style={{ color: 'var(--accent)' }} aria-hidden="true" />}
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}
