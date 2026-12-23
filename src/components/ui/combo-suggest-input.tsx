'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import { ChevronDown, Plus, Sparkles } from 'lucide-react';
import { cn } from '@/lib/utils/cn';

interface ComboSuggestInputProps {
  value: string;
  onChange: (value: string) => void;
  suggestions: string[];
  placeholder?: string;
  required?: boolean;
  className?: string;
}

export function ComboSuggestInput({
  value,
  onChange,
  suggestions,
  placeholder,
  required,
  className,
}: ComboSuggestInputProps) {
  const [open, setOpen] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    function handleClickOutside(e: MouseEvent) {
      if (
        containerRef.current &&
        !containerRef.current.contains(e.target as Node)
      ) {
        setOpen(false);
      }
    }
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  const uniqueSuggestions = useMemo(() => {
    const seen = new Set<string>();
    const list: string[] = [];
    for (const s of suggestions) {
      const t = s.trim();
      if (!t) continue;
      const key = t.toLowerCase();
      if (!seen.has(key)) {
        seen.add(key);
        list.push(t);
      }
    }
    return list;
  }, [suggestions]);

  const filtered = useMemo(() => {
    const q = value.trim().toLowerCase();
    if (!q) return uniqueSuggestions;
    return uniqueSuggestions.filter((s) => s.toLowerCase().includes(q));
  }, [uniqueSuggestions, value]);

  const exactMatch = useMemo(() => {
    const q = value.trim().toLowerCase();
    return Boolean(q) && uniqueSuggestions.some((s) => s.toLowerCase() === q);
  }, [uniqueSuggestions, value]);

  return (
    <div ref={containerRef} className="relative">
      <div className="relative">
        <input
          type="text"
          required={required}
          value={value}
          placeholder={placeholder}
          onFocus={() => setOpen(true)}
          onChange={(e) => {
            onChange(e.target.value);
            setOpen(true);
          }}
          className={cn(
            'flex h-11 w-full rounded-xl border border-[#E7E2DA] bg-white px-3.5 pr-9 py-2 text-sm text-slate-900 transition-colors placeholder:text-slate-400 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#B85D32]/40 focus-visible:border-[#B85D32]',
            className
          )}
        />
        <button
          type="button"
          tabIndex={-1}
          onClick={() => setOpen((prev) => !prev)}
          aria-label="Toggle suggestions"
          className="absolute right-2.5 top-3 text-slate-400 hover:text-slate-600 cursor-pointer"
        >
          <ChevronDown className="h-4 w-4" />
        </button>
      </div>

      {open && (filtered.length > 0 || (value.trim() && !exactMatch)) && (
        <div className="absolute z-50 mt-1 w-full rounded-xl border border-[#E7E2DA] bg-white shadow-xl max-h-52 overflow-y-auto p-1">
          {filtered.map((item) => (
            <button
              key={item}
              type="button"
              onClick={() => {
                onChange(item);
                setOpen(false);
              }}
              className="flex w-full items-center gap-2 rounded-lg px-2.5 py-2 text-left text-xs text-slate-700 hover:bg-[#FAF8F5] cursor-pointer"
            >
              <Sparkles className="h-3 w-3 text-[#B85D32]/70 shrink-0" />
              <span className="truncate">{item}</span>
            </button>
          ))}
          {value.trim() && !exactMatch && (
            <button
              type="button"
              onClick={() => setOpen(false)}
              className="flex w-full items-center gap-2 rounded-lg px-2.5 py-2 text-left text-xs font-semibold text-[#9F4D27] bg-[#FDF3ED] hover:bg-[#F9E6DA] cursor-pointer mt-0.5"
            >
              <Plus className="h-3.5 w-3.5 shrink-0" />
              <span className="truncate">Create new: &ldquo;{value.trim()}&rdquo;</span>
            </button>
          )}
        </div>
      )}
    </div>
  );
}
