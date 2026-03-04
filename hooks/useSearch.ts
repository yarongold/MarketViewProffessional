import { useState, useEffect, useRef, useCallback } from 'react';
import { getLocationSuggestions } from '../services/geoService';

const HISTORY_KEY = 'marketview_search_history';
const LAST_QUERY_KEY = 'marketview_last_query';
const MAX_HISTORY = 6;

export function useSearch() {
  const [searchQuery, setSearchQuery] = useState('');
  const [suggestions, setSuggestions] = useState<string[]>([]);
  const [searchHistory, setSearchHistory] = useState<string[]>([]);
  const [showDropdown, setShowDropdown] = useState(false);
  const debounceTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const loadHistory = useCallback(() => {
    try {
      const raw = localStorage.getItem(HISTORY_KEY);
      if (raw) setSearchHistory(JSON.parse(raw));
    } catch {}
  }, []);

  const getLastQuery = useCallback((): string | null => {
    return localStorage.getItem(LAST_QUERY_KEY);
  }, []);

  const saveToHistory = useCallback((query: string) => {
    if (!query || query === 'Analyzing location...') return;
    localStorage.setItem(LAST_QUERY_KEY, query);
    setSearchHistory(prev => {
      const filtered = prev.filter(item => item.toLowerCase() !== query.toLowerCase());
      const updated = [query, ...filtered].slice(0, MAX_HISTORY);
      localStorage.setItem(HISTORY_KEY, JSON.stringify(updated));
      return updated;
    });
  }, []);

  // Debounced suggestion fetch whenever searchQuery changes
  useEffect(() => {
    if (searchQuery.length > 2) {
      if (debounceTimer.current) clearTimeout(debounceTimer.current);
      debounceTimer.current = setTimeout(async () => {
        try {
          const results = await getLocationSuggestions(searchQuery);
          setSuggestions(results);
        } catch {
          // suggestions are non-critical
        }
      }, 500);
    } else {
      setSuggestions([]);
    }
    return () => {
      if (debounceTimer.current) clearTimeout(debounceTimer.current);
    };
  }, [searchQuery]);

  return {
    searchQuery,
    setSearchQuery,
    suggestions,
    searchHistory,
    showDropdown,
    setShowDropdown,
    loadHistory,
    getLastQuery,
    saveToHistory,
  };
}
