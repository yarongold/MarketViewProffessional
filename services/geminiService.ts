/**
 * @deprecated
 * This file is kept as a compatibility shim only.
 * All functionality has been moved to focused modules:
 *   - services/geoService.ts   – geocoding (Nominatim, free)
 *   - services/marketService.ts – market data + chat (Groq AI, free)
 *   - services/aiService.ts    – cloud-agnostic AI provider
 *   - services/cache.ts        – shared persistent cache
 *
 * Update your imports to use those modules directly.
 */
export {
  geocode,
  reverseGeocode,
  getLocationSuggestions,
} from './geoService';

export {
  fetchMarketData,
  chatAboutArea,
} from './marketService';
