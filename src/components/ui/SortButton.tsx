import { useEffect, useRef, useState } from 'react';
import { ArrowDown, ArrowUp, ArrowUpDown, Check, ChevronDown } from 'lucide-react';
import type { SortOptionItem } from '../../utils/sortUtils';

export interface SortButtonProps<T extends string> {
  value: T;
  options: readonly SortOptionItem<T>[];
  onChange: (next: T) => void;
  className?: string;
  label?: string;
}

export default function SortButton<T extends string>({
  value,
  options,
  onChange,
  className = '',
  label = 'Sort',
}: SortButtonProps<T>) {
  const [open, setOpen] = useState(false);
  const containerRef = useRef<HTMLDivElement | null>(null);
  const selected = options.find((opt) => opt.value === value) ?? options[0];

  useEffect(() => {
    if (!open) return;
    const handlePointerDown = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setOpen(false);
      }
    };
    document.addEventListener('mousedown', handlePointerDown);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handlePointerDown);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [open]);

  return (
    <div ref={containerRef} className={`relative inline-block ${className}`}>
      <button
        type="button"
        aria-haspopup="menu"
        aria-expanded={open}
        aria-label={`${label}: ${selected?.label ?? ''}`}
        onClick={() => setOpen((prev) => !prev)}
        className="inline-flex items-center gap-2 rounded-xl border border-purple-500/25 bg-[var(--bg-elevated,rgba(15,23,42,0.85))] px-3 py-2 text-xs font-semibold text-[var(--text-primary,#f8fafc)] shadow-sm transition-all duration-150 hover:border-purple-400/50 hover:bg-purple-500/10 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-purple-500/60 active:scale-[0.98]"
      >
        <ArrowUpDown className="h-3.5 w-3.5 text-purple-400" aria-hidden="true" />
        <span>{label}</span>
        {selected && (
          <span className="hidden max-w-[140px] truncate text-[11px] font-medium text-[var(--text-secondary,#94a3b8)] sm:inline">
            · {selected.label}
          </span>
        )}
        <ChevronDown
          className={`h-3.5 w-3.5 text-[var(--text-secondary,#94a3b8)] transition-transform duration-150 ${
            open ? 'rotate-180' : ''
          }`}
          aria-hidden="true"
        />
      </button>

      {open && (
        <div
          role="menu"
          aria-label={`${label} options`}
          className="absolute right-0 z-50 mt-2 w-64 max-w-[calc(100vw-2rem)] origin-top-right animate-in fade-in zoom-in-95 rounded-2xl border border-purple-500/25 bg-[var(--bg-surface,#0f172a)] p-1.5 shadow-2xl backdrop-blur-xl"
        >
          {options.map((opt) => {
            const isSelected = opt.value === value;
            return (
              <button
                key={opt.value}
                type="button"
                role="menuitemradio"
                aria-checked={isSelected}
                onClick={() => {
                  onChange(opt.value);
                  setOpen(false);
                }}
                className={`flex w-full items-center justify-between gap-2 rounded-xl px-3 py-2 text-left text-xs font-medium transition-colors ${
                  isSelected
                    ? 'bg-purple-500/20 text-purple-300'
                    : 'text-[var(--text-primary,#e2e8f0)] hover:bg-white/5'
                }`}
              >
                <span className="flex items-center gap-2 truncate">
                  {opt.direction === 'asc' ? (
                    <ArrowUp className="h-3.5 w-3.5 shrink-0 text-purple-400/80" aria-hidden="true" />
                  ) : (
                    <ArrowDown className="h-3.5 w-3.5 shrink-0 text-purple-400/80" aria-hidden="true" />
                  )}
                  <span className="truncate">{opt.label}</span>
                </span>
                {isSelected && <Check className="h-3.5 w-3.5 shrink-0 text-purple-400" aria-hidden="true" />}
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}
