import React, { memo, useEffect, useRef } from 'react';
import { Search, LocateFixed, MapPin, Clock } from 'lucide-react';

interface SearchBarProps {
  searchQuery: string;
  onQueryChange: (q: string) => void;
  onSearch: (q: string) => void;
  onLocate: () => void;
  suggestions: string[];
  searchHistory: string[];
  showDropdown: boolean;
  setShowDropdown: (v: boolean) => void;
}

const SearchBar: React.FC<SearchBarProps> = memo(({
  searchQuery,
  onQueryChange,
  onSearch,
  onLocate,
  suggestions,
  searchHistory,
  showDropdown,
  setShowDropdown,
}) => {
  const containerRef = useRef<HTMLDivElement>(null);

  // Close dropdown on outside click
  useEffect(() => {
    const handleClick = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setShowDropdown(false);
      }
    };
    document.addEventListener('mousedown', handleClick);
    return () => document.removeEventListener('mousedown', handleClick);
  }, [setShowDropdown]);

  const selectSuggestion = (value: string) => {
    onSearch(value);
    setShowDropdown(false);
  };

  const hasDropdownItems = suggestions.length > 0 || searchHistory.length > 0;

  return (
    <div ref={containerRef} className="flex-1 max-w-2xl relative">
      <form
        onSubmit={(e) => { e.preventDefault(); onSearch(searchQuery); }}
        className="relative"
      >
        <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400" />
        <input
          type="text"
          placeholder="Search neighborhood, area, or city..."
          className="w-full pl-9 pr-10 py-2 bg-slate-100 border-transparent rounded-xl outline-none text-sm"
          value={searchQuery}
          onFocus={() => setShowDropdown(true)}
          onChange={(e) => onQueryChange(e.target.value)}
        />
        <button
          type="button"
          onClick={onLocate}
          className="absolute right-2 top-1/2 -translate-y-1/2 p-1.5 text-slate-400 hover:text-blue-600"
          title="Use my location"
        >
          <LocateFixed className="w-4 h-4" />
        </button>
      </form>

      {showDropdown && hasDropdownItems && (
        <div className="absolute top-full left-0 right-0 mt-2 bg-white rounded-2xl shadow-2xl border p-2 z-[3000]">
          {suggestions.map((s, i) => (
            <button
              key={`sug-${i}`}
              onClick={() => selectSuggestion(s)}
              className="w-full text-left px-3 py-2 hover:bg-blue-50 flex items-center gap-3 rounded-xl transition-colors"
            >
              <MapPin className="w-3.5 h-3.5 text-blue-400 flex-shrink-0" />
              <span className="text-sm font-bold truncate">{s}</span>
            </button>
          ))}
          {searchHistory.map((s, i) => (
            <button
              key={`hist-${i}`}
              onClick={() => selectSuggestion(s)}
              className="w-full text-left px-3 py-2 hover:bg-slate-50 flex items-center gap-3 rounded-xl text-slate-400"
            >
              <Clock className="w-3.5 h-3.5 flex-shrink-0" />
              <span className="text-sm truncate">{s}</span>
            </button>
          ))}
        </div>
      )}
    </div>
  );
});

export default SearchBar;
