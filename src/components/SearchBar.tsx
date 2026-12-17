import React, { useEffect } from 'react';
import { SearchTermStat } from '../utils/searchHistory';
import { Search, X, Loader2, Flame, Sparkles, SlidersHorizontal } from 'lucide-react';

interface SearchBarProps {
  query: string;
  top: number;
  loading: boolean;
  topTerms: SearchTermStat[];
  inputRef?: React.RefObject<HTMLInputElement | null>;
  onQueryChange: (q: string) => void;
  onTopChange: (top: number) => void;
  onSearch: () => void;
  onClear: () => void;
  onSelectTerm: (term: string) => void;
  onRemoveTerm: (normalized: string) => void;
  onClearHistory: () => void;
}

const STARTER_SUGGESTIONS = ['github', 'aws', 'email', 'server', 'figma'];

export const SearchBar: React.FC<SearchBarProps> = ({
  query,
  top,
  loading,
  topTerms,
  inputRef,
  onQueryChange,
  onTopChange,
  onSearch,
  onClear,
  onSelectTerm,
  onRemoveTerm,
  onClearHistory,
}) => {
  const isMac =
    typeof window !== 'undefined' &&
    navigator.platform.toUpperCase().indexOf('MAC') >= 0;

  const activeNormalized = query.trim().toLowerCase();

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    onSearch();
  };

  useEffect(() => {
    inputRef?.current?.focus();
  }, [inputRef]);

  return (
    <section
      id="search-container"
      className="bg-white border border-slate-200/80 rounded-2xl shadow-[0_1px_2px_rgba(15,23,42,0.04),0_8px_24px_-12px_rgba(15,23,42,0.08)] overflow-hidden"
    >
      {/* Primary Command Search Row */}
      <form
        onSubmit={handleSubmit}
        className="p-3 sm:p-4 flex flex-col sm:flex-row items-stretch sm:items-center gap-2.5"
      >
        {/* Spotlight Input */}
        <div className="relative flex-1">
          <div className="absolute inset-y-0 left-0 pl-4 flex items-center pointer-events-none text-slate-400">
            <Search className="w-4.5 h-4.5" />
          </div>
          <input
            ref={inputRef}
            type="text"
            id="search-query-input"
            autoFocus
            value={query}
            onChange={(e) => onQueryChange(e.target.value)}
            placeholder="Search credentials by name, service, username, or concept..."
            className="w-full pl-11 pr-16 py-3 bg-slate-50/70 hover:bg-slate-50 focus:bg-white border border-slate-200/90 focus:border-indigo-500 rounded-xl text-sm text-slate-900 placeholder-slate-400 focus:outline-none focus:ring-4 focus:ring-indigo-500/10 transition-all"
            aria-label="Search KeyPass entries"
          />
          <div className="absolute inset-y-0 right-0 pr-3 flex items-center gap-1.5">
            {query ? (
              <button
                type="button"
                id="btn-clear-search-query"
                onClick={onClear}
                className="text-slate-400 hover:text-slate-700 hover:bg-slate-200/60 rounded-lg transition-colors p-1 cursor-pointer"
                aria-label="Clear search input"
                title="Clear search"
              >
                <X className="w-4 h-4" />
              </button>
            ) : (
              <kbd className="hidden sm:inline-flex items-center px-2 py-0.5 text-[11px] font-mono font-medium text-slate-400 bg-white border border-slate-200/90 rounded-md shadow-2xs select-none pointer-events-none">
                {isMac ? '⌘K' : 'Ctrl+K'}
              </kbd>
            )}
          </div>
        </div>

        {/* Limit Selector + Search Action */}
        <div className="flex items-center gap-2 shrink-0">
          <div className="relative flex items-center">
            <SlidersHorizontal className="w-3.5 h-3.5 text-slate-400 absolute left-3 pointer-events-none" />
            <select
              id="search-top-select"
              value={top}
              onChange={(e) => onTopChange(Number(e.target.value))}
              className="appearance-none bg-slate-50/80 hover:bg-slate-100/80 border border-slate-200/90 rounded-xl pl-8 pr-8 py-3 text-xs sm:text-sm font-medium text-slate-700 focus:outline-none focus:ring-4 focus:ring-indigo-500/10 focus:border-indigo-500 transition-all cursor-pointer"
              aria-label="Result limit top options"
            >
              <option value={5}>Top 5</option>
              <option value={10}>Top 10</option>
              <option value={20}>Top 20</option>
            </select>
            <svg
              className="w-3.5 h-3.5 text-slate-400 absolute right-2.5 pointer-events-none"
              viewBox="0 0 20 20"
              fill="currentColor"
              aria-hidden="true"
            >
              <path
                fillRule="evenodd"
                d="M5.23 7.21a.75.75 0 011.06.02L10 11.168l3.71-3.938a.75.75 0 111.08 1.04l-4.25 4.5a.75.75 0 01-1.08 0l-4.25-4.5a.75.75 0 01.02-1.06z"
                clipRule="evenodd"
              />
            </svg>
          </div>

          <button
            type="submit"
            id="btn-execute-search"
            disabled={loading || !query.trim()}
            className="flex-1 sm:flex-none inline-flex items-center justify-center gap-2 px-5 py-3 bg-indigo-600 hover:bg-indigo-700 active:bg-indigo-800 disabled:bg-slate-100 disabled:text-slate-400 text-white font-semibold rounded-xl text-sm transition-all shadow-sm shadow-indigo-600/20 disabled:shadow-none focus:outline-none focus:ring-2 focus:ring-indigo-500 focus:ring-offset-2 cursor-pointer disabled:cursor-not-allowed"
          >
            {loading ? (
              <>
                <Loader2 className="w-4 h-4 animate-spin" />
                <span>Searching</span>
              </>
            ) : (
              <>
                <Search className="w-4 h-4" />
                <span>Search</span>
              </>
            )}
          </button>
        </div>
      </form>

      {/* Most Used Search Terms Strip (Top 10) */}
      <div
        id="most-used-search-terms"
        className="px-3.5 sm:px-4 py-2.5 bg-slate-50/60 border-t border-slate-100 flex items-center gap-2 flex-wrap"
      >
        {topTerms.length > 0 ? (
          <>
            <span className="inline-flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-slate-400 mr-0.5 shrink-0">
              <Flame className="w-3.5 h-3.5 text-amber-500" />
              <span>Most used</span>
            </span>

            <div className="flex items-center gap-1.5 flex-wrap flex-1 min-w-0">
              {topTerms.map((item) => {
                const isActive = activeNormalized === item.normalized;
                return (
                  <div
                    key={item.normalized}
                    className={`group inline-flex items-center rounded-full border text-xs transition-all ${
                      isActive
                        ? 'bg-indigo-600 text-white border-indigo-600 shadow-xs shadow-indigo-600/20'
                        : 'bg-white hover:bg-indigo-50/70 text-slate-700 hover:text-indigo-700 border-slate-200/90 hover:border-indigo-200 shadow-2xs'
                    }`}
                  >
                    <button
                      type="button"
                      onClick={() => onSelectTerm(item.term)}
                      disabled={loading}
                      className="inline-flex items-center gap-1.5 pl-2.5 pr-1.5 py-1 font-medium cursor-pointer disabled:opacity-50"
                      title={`Search "${item.term}" (used ${item.count} ${item.count === 1 ? 'time' : 'times'})`}
                    >
                      <span className="max-w-[140px] truncate">{item.term}</span>
                      <span
                        className={`text-[10px] font-mono px-1.5 py-0.2 rounded-full ${
                          isActive
                            ? 'bg-white/20 text-white'
                            : 'bg-slate-100 text-slate-500 group-hover:bg-indigo-100 group-hover:text-indigo-700'
                        }`}
                      >
                        {item.count}
                      </span>
                    </button>
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        onRemoveTerm(item.normalized);
                      }}
                      className={`pr-2 pl-0.5 py-1 rounded-r-full transition-colors cursor-pointer ${
                        isActive
                          ? 'text-indigo-200 hover:text-white'
                          : 'text-slate-300 hover:text-rose-500'
                      }`}
                      aria-label={`Remove "${item.term}" from most used searches`}
                      title={`Remove "${item.term}"`}
                    >
                      <X className="w-3 h-3" />
                    </button>
                  </div>
                );
              })}
            </div>

            <button
              type="button"
              id="btn-clear-search-history"
              onClick={onClearHistory}
              className="text-[11px] font-medium text-slate-400 hover:text-slate-600 transition-colors px-1.5 py-0.5 rounded hover:bg-slate-200/60 shrink-0 cursor-pointer"
              title="Clear saved search terms"
            >
              Clear
            </button>
          </>
        ) : (
          <>
            <span className="inline-flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-slate-400 mr-0.5 shrink-0">
              <Sparkles className="w-3.5 h-3.5 text-indigo-400" />
              <span>Quick search</span>
            </span>
            <div className="flex items-center gap-1.5 flex-wrap">
              {STARTER_SUGGESTIONS.map((term) => (
                <button
                  key={term}
                  type="button"
                  onClick={() => onSelectTerm(term)}
                  disabled={loading}
                  className="px-2.5 py-1 rounded-full bg-white hover:bg-indigo-50/70 text-slate-600 hover:text-indigo-700 border border-slate-200/90 hover:border-indigo-200 text-xs font-medium shadow-2xs transition-all cursor-pointer disabled:opacity-50"
                >
                  {term}
                </button>
              ))}
            </div>
          </>
        )}
      </div>
    </section>
  );
};
