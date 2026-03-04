import { useState, useCallback, useRef } from 'react';
import { fetchMarketData } from '../services/marketService';
import { geocode, reverseGeocode } from '../services/geoService';
import { AreaData, Coordinates } from '../types';

export type LoadingStage = 'idle' | 'geocoding' | 'searching' | 'analyzing' | 'structuring';

function isCoordinateString(str: string): boolean {
  return /^[-+]?([1-8]?\d(\.\d+)?|90(\.0+)?),\s*[-+]?(180(\.0+)?|((1[0-7]\d)|([1-9]?\d))(\.\d+)?)$/.test(
    str.trim(),
  );
}

export function useMarketData() {
  const [currentArea, setCurrentArea] = useState<AreaData | null>(null);
  const [loading, setLoading] = useState(false);
  const [loadingStage, setLoadingStage] = useState<LoadingStage>('idle');
  const [error, setError] = useState<string | null>(null);
  const lastSearchRef = useRef<(() => Promise<void>) | null>(null);

  const getLoadingMessage = useCallback((): string => {
    switch (loadingStage) {
      case 'geocoding':   return 'Resolving coordinates...';
      case 'searching':   return 'Fetching market records...';
      case 'analyzing':   return 'Crunching trends...';
      case 'structuring': return 'Structuring data...';
      default:            return 'Analyzing Market...';
    }
  }, [loadingStage]);

  const handleError = useCallback((err: unknown) => {
    console.error('[MarketView] Analysis error:', err);
    const msg = String((err as any)?.message ?? '').toLowerCase();
    if (msg.includes('groq_api_key') || msg.includes('not set') || msg.includes('environment') || msg.includes('ai_api_key')) {
      setError('AI API key not configured. Add AI_API_KEY to your .env file and restart the dev server.');
    } else if (msg.includes('401') || msg.includes('unauthorized') || msg.includes('invalid api key')) {
      setError('Invalid AI API key. Check AI_API_KEY in your .env file and restart.');
    } else if (msg.includes('402') || msg.includes('insufficient')) {
      setError('AI account balance too low. Top up your DeepSeek/Groq account.');
    } else if (msg.includes('429') || msg.includes('rate limit')) {
      setError('Rate limit reached. Please wait a moment and try again.');
    } else if (msg.includes('failed to fetch') || msg.includes('load failed') || msg.includes('networkerror') || msg.includes('network request')) {
      setError('Network error — restart the dev server (npm run dev) and try again.');
    } else if (msg.includes('location not found') || msg.includes('not found')) {
      setError('Location not found. Try a more specific address, neighborhood, or city name.');
    } else {
      setError(`Analysis failed: ${(err as any)?.message ?? 'Unknown error'}. Check the browser console for details.`);
    }
    setLoading(false);
    setLoadingStage('idle');
  }, []);

  const performSearch = useCallback(async (
    query: string,
    initialCoords?: Coordinates,
    onSuccess?: (displayQuery: string, coords: Coordinates) => void,
    onGeocode?: (coords: Coordinates, displayQuery: string) => void,
  ) => {
    if (!query.trim()) return;

    setLoading(true);
    setLoadingStage('geocoding');
    setError(null);

    const run = async () => {
      // 1. Resolve coordinates
      let resolvedCoords: Coordinates;
      if (initialCoords) {
        resolvedCoords = initialCoords;
      } else if (isCoordinateString(query)) {
        const [lat, lng] = query.split(',').map(s => parseFloat(s.trim()));
        resolvedCoords = { lat, lng };
      } else {
        resolvedCoords = await geocode(query);
      }

      // 2. Resolve a human-readable name when only coords are given
      let displayQuery = query;
      if (isCoordinateString(query) || query.startsWith('Current Location')) {
        displayQuery = (await reverseGeocode(resolvedCoords.lat, resolvedCoords.lng)) || query;
      }

      // Move the map immediately — before the slow AI call starts
      onGeocode?.(resolvedCoords, displayQuery);

      // 3. Fetch market data
      setLoadingStage('searching');
      const stats = await fetchMarketData(displayQuery);

      setCurrentArea({ stats, coordinates: resolvedCoords });
      onSuccess?.(displayQuery, resolvedCoords);
    };

    // Store so callers can retry on error
    lastSearchRef.current = () => performSearch(query, initialCoords, onSuccess, onGeocode);

    try {
      await run();
    } catch (err) {
      handleError(err);
    } finally {
      setLoading(false);
      setLoadingStage('idle');
    }
  }, [handleError]);

  /** Instantly populate the area from a cache hit — no loading state, no AI call. */
  const restoreArea = useCallback((data: HierarchicalMarketData, coords: Coordinates) => {
    setCurrentArea({ stats: data, coordinates: coords });
  }, []);

  const stopAnalysis = useCallback(() => {
    setLoading(false);
    setLoadingStage('idle');
    setError(null);
    lastSearchRef.current = null;
  }, []);

  const retryLast = useCallback(() => {
    lastSearchRef.current?.();
  }, []);

  return {
    currentArea,
    loading,
    loadingStage,
    error,
    getLoadingMessage,
    performSearch,
    restoreArea,
    stopAnalysis,
    retryLast,
  };
}
