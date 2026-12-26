'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import { ArrowDown01, ArrowDownAZ, ArrowUp01, ArrowUpZA, CalendarArrowDown, CalendarArrowUp, Check, ChevronDown, Search } from 'lucide-react';
import { cn } from '@/lib/utils/cn';

export interface SearchableSelectOption {
  value: string;
  label: string;
  subLabel?: string;
  sortDate?: string | null;
  sortRemaining?: number | null;
}

interface SearchableSelectProps {
  options: SearchableSelectOption[];
  value: string;
  onChange: (value: string) => void;
  placeholder?: string;
  searchPlaceholder?: string;
  emptyOptionLabel?: string;
  sortable?: boolean;
  dateSortable?: boolean;
  remainingSortable?: boolean;
  defaultSortOrder?: 'asc' | 'desc';
  disabled?: boolean;
  className?: string;
  id?: string;
}

export function SearchableSelect({
  options,
  value,
  onChange,
  placeholder = 'Select...',
  searchPlaceholder = 'Search...',
  emptyOptionLabel,
  sortable = false,
  dateSortable = false,
  remainingSortable = false,
  defaultSortOrder = 'asc',
  disabled = false,
  className,
  id,
}: SearchableSelectProps) {
  const [open, setOpen] = useState(false);
  const [search, setSearch] = useState('');
  const [sortBy, setSortBy] = useState<'name' | 'date' | 'remaining'>('name');
  const [sortOrder, setSortOrder] = useState<'asc' | 'desc'>(defaultSortOrder);
  const containerRef = useRef<HTMLDivElement>(null);
  const searchInputRef = useRef<HTMLInputElement>(null);

  function closeDropdown() {
    setOpen(false);
    setSearch('');
  }

  useEffect(() => {
    function handleClickOutside(e: MouseEvent) {
      if (
        containerRef.current &&
        !containerRef.current.contains(e.target as Node)
      ) {
        closeDropdown();
      }
    }
    function handleKeyDown(e: KeyboardEvent) {
      if (e.key === 'Escape') {
        closeDropdown();
      }
    }
    document.addEventListener('mousedown', handleClickOutside);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, []);

  useEffect(() => {
    if (open) {
      setTimeout(() => searchInputRef.current?.focus(), 0);
    }
  }, [open]);

  const selectedOption = useMemo(
    () => options.find((o) => o.value === value) || null,
    [options, value]
  );

  const displayedOptions = useMemo(() => {
    const q = search.trim().toLowerCase();
    const filtered = q
      ? options.filter(
          (o) =>
            o.label.toLowerCase().includes(q) ||
            (o.subLabel || '').toLowerCase().includes(q)
        )
      : [...options];

    if (sortable || dateSortable || remainingSortable) {
      filtered.sort((a, b) => {
        if (dateSortable && sortBy === 'date') {
          const da = a.sortDate ? new Date(a.sortDate).getTime() : 0;
          const db = b.sortDate ? new Date(b.sortDate).getTime() : 0;
          const diff = da - db;
          if (diff !== 0) {
            return sortOrder === 'asc' ? diff : -diff;
          }
        }
        if (remainingSortable && sortBy === 'remaining') {
          const ra = a.sortRemaining ?? 0;
          const rb = b.sortRemaining ?? 0;
          const diff = ra - rb;
          if (diff !== 0) {
            return sortOrder === 'asc' ? diff : -diff;
          }
        }
        const cmp = a.label.localeCompare(b.label, undefined, {
          numeric: true,
          sensitivity: 'base',
        });
        return sortOrder === 'asc' ? cmp : -cmp;
      });
    }
    return filtered;
  }, [options, search, sortable, dateSortable, remainingSortable, sortBy, sortOrder]);

  return (
    <div ref={containerRef} className={cn('relative', className)}>
      <button
        id={id}
        type="button"
        disabled={disabled}
        onClick={() => {
          if (open) {
            closeDropdown();
          } else {
            setOpen(true);
          }
        }}
        className={cn(
          'flex h-11 w-full items-center justify-between gap-2 rounded-xl border border-[#E7E2DA] bg-white px-3.5 py-2 text-left text-sm text-slate-900 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#B85D32]/40 focus-visible:border-[#B85D32] disabled:cursor-not-allowed disabled:bg-slate-50 disabled:opacity-60 cursor-pointer',
          !selectedOption && !emptyOptionLabel && 'text-slate-400'
        )}
      >
        <span className="truncate">
          {selectedOption
            ? selectedOption.label
            : value === '' && emptyOptionLabel
              ? emptyOptionLabel
              : placeholder}
        </span>
        <ChevronDown className="h-4 w-4 shrink-0 text-slate-400" />
      </button>

      {open && (
        <div className="absolute z-50 mt-1.5 w-full rounded-xl border border-[#E7E2DA] bg-white shadow-xl overflow-hidden">
          <div className="p-2 border-b border-[#E7E2DA] bg-[#FAF8F5] flex items-center gap-1.5">
            <div className="relative flex-1">
              <Search className="h-3.5 w-3.5 text-slate-400 absolute left-2.5 top-2.5" />
              <input
                ref={searchInputRef}
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder={searchPlaceholder}
                className="h-8 w-full rounded-lg border border-[#E7E2DA] bg-white pl-8 pr-2.5 text-xs text-slate-900 placeholder:text-slate-400 focus:outline-none focus:border-[#B85D32]"
              />
            </div>
            {sortable && (
              <button
                type="button"
                onClick={() => {
                  if (sortBy !== 'name') {
                    setSortBy('name');
                    setSortOrder('asc');
                  } else {
                    setSortOrder((prev) => (prev === 'asc' ? 'desc' : 'asc'));
                  }
                }}
                title={
                  sortBy === 'name' && sortOrder === 'asc'
                    ? 'Sorted A–Z — click for Z–A'
                    : 'Sorted Z–A — click for A–Z'
                }
                className={cn(
                  'inline-flex h-8 items-center gap-1 rounded-lg border px-2 text-[11px] font-semibold cursor-pointer shrink-0',
                  sortBy === 'name'
                    ? 'border-[#B85D32]/50 bg-[#FDF3ED] text-[#9A4A24]'
                    : 'border-[#E7E2DA] bg-white text-slate-700 hover:bg-[#F3EFE9]'
                )}
              >
                {sortBy === 'name' && sortOrder === 'desc' ? (
                  <>
                    <ArrowUpZA className="h-3.5 w-3.5 text-[#B85D32]" />
                    Z-A
                  </>
                ) : (
                  <>
                    <ArrowDownAZ className="h-3.5 w-3.5 text-[#B85D32]" />
                    A-Z
                  </>
                )}
              </button>
            )}
            {dateSortable && (
              <button
                type="button"
                onClick={() => {
                  if (sortBy !== 'date') {
                    setSortBy('date');
                    setSortOrder('desc');
                  } else {
                    setSortOrder((prev) => (prev === 'desc' ? 'asc' : 'desc'));
                  }
                }}
                title={
                  sortBy === 'date' && sortOrder === 'desc'
                    ? 'Sorted by Date (Newest first) — click for Oldest first'
                    : 'Sorted by Date (Oldest first) — click for Newest first'
                }
                className={cn(
                  'inline-flex h-8 items-center gap-1 rounded-lg border px-2 text-[11px] font-semibold cursor-pointer shrink-0',
                  sortBy === 'date'
                    ? 'border-[#B85D32]/50 bg-[#FDF3ED] text-[#9A4A24]'
                    : 'border-[#E7E2DA] bg-white text-slate-700 hover:bg-[#F3EFE9]'
                )}
              >
                {sortBy === 'date' && sortOrder === 'asc' ? (
                  <>
                    <CalendarArrowUp className="h-3.5 w-3.5 text-[#B85D32]" />
                    Old
                  </>
                ) : (
                  <>
                    <CalendarArrowDown className="h-3.5 w-3.5 text-[#B85D32]" />
                    New
                  </>
                )}
              </button>
            )}
            {remainingSortable && (
              <button
                type="button"
                onClick={() => {
                  if (sortBy !== 'remaining') {
                    setSortBy('remaining');
                    setSortOrder('asc');
                  } else {
                    setSortOrder((prev) => (prev === 'asc' ? 'desc' : 'asc'));
                  }
                }}
                title={
                  sortBy === 'remaining' && sortOrder === 'asc'
                    ? 'Remaining Ascending (Low to High) — click for Descending'
                    : 'Remaining Descending (High to Low) — click for Ascending'
                }
                className={cn(
                  'inline-flex h-8 items-center gap-1 rounded-lg border px-2 text-[11px] font-semibold cursor-pointer shrink-0',
                  sortBy === 'remaining'
                    ? 'border-[#B85D32]/50 bg-[#FDF3ED] text-[#9A4A24]'
                    : 'border-[#E7E2DA] bg-white text-slate-700 hover:bg-[#F3EFE9]'
                )}
              >
                {sortBy === 'remaining' && sortOrder === 'desc' ? (
                  <>
                    <ArrowUp01 className="h-3.5 w-3.5 text-[#B85D32]" />
                    Rem ↓
                  </>
                ) : (
                  <>
                    <ArrowDown01 className="h-3.5 w-3.5 text-[#B85D32]" />
                    Rem ↑
                  </>
                )}
              </button>
            )}
          </div>

          <div className="max-h-60 overflow-y-auto p-1">
            {emptyOptionLabel && (
              <button
                type="button"
                onClick={() => {
                  onChange('');
                  closeDropdown();
                }}
                className={cn(
                  'flex w-full items-center justify-between gap-2 rounded-lg px-2.5 py-2 text-left text-xs transition-colors cursor-pointer',
                  value === ''
                    ? 'bg-[#FDF3ED] text-[#9F4D27] font-semibold'
                    : 'text-slate-700 hover:bg-[#FAF8F5]'
                )}
              >
                <span>{emptyOptionLabel}</span>
                {value === '' && <Check className="h-3.5 w-3.5 shrink-0" />}
              </button>
            )}

            {displayedOptions.length === 0 ? (
              <p className="px-3 py-4 text-center text-xs text-slate-500">
                No matching options found.
              </p>
            ) : (
              displayedOptions.map((opt) => {
                const isSelected = opt.value === value;
                return (
                  <button
                    key={opt.value}
                    type="button"
                    onClick={() => {
                      onChange(opt.value);
                      closeDropdown();
                    }}
                    className={cn(
                      'flex w-full items-center justify-between gap-2 rounded-lg px-2.5 py-2 text-left text-xs transition-colors cursor-pointer',
                      isSelected
                        ? 'bg-[#FDF3ED] text-[#9F4D27] font-semibold'
                        : 'text-slate-700 hover:bg-[#FAF8F5]'
                    )}
                  >
                    <div className="min-w-0">
                      <p className="truncate">{opt.label}</p>
                      {opt.subLabel && (
                        <p className="truncate text-[11px] font-mono text-slate-500">
                          {opt.subLabel}
                        </p>
                      )}
                    </div>
                    {isSelected && <Check className="h-3.5 w-3.5 shrink-0" />}
                  </button>
                );
              })
            )}
          </div>
        </div>
      )}
    </div>
  );
}
