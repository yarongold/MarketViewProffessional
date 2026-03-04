import { createAIProvider, AIProvider } from './aiService';
import { PersistentCache } from './cache';
import { HierarchicalMarketData, MarketStats } from '../types';

// ── Lean schemas ─────────────────────────────────────────────────────────────
// City and area tabs never render listings — skip them entirely.
// FHFA history chart is removed (nice-to-have, not core UX).
// historicalData reduced to 6 months — enough for trend charts.
// Neighbourhood adds 3 listings for map pins; no description field.

const CITY_SCHEMA =
  '{"locationName":"string","medianSalePrice":0,"pricePerSqFt":0,' +
  '"inventoryCount":0,"daysOnMarket":0,"yoyChange":0,"absorptionRate":0,' +
  '"saleToListPriceRatio":0,"newListings30Days":0,' +
  '"historicalData":[{"month":"YYYY-MM","price":0,"salesCount":0}],' +
  '"fhfaIndexHistory":[{"month":"YYYY-MM","indexValue":0}]}';

const AREA_SCHEMA =
  '{"locationName":"string","medianSalePrice":0,"pricePerSqFt":0,' +
  '"inventoryCount":0,"daysOnMarket":0,"yoyChange":0,"absorptionRate":0,' +
  '"saleToListPriceRatio":0,"newListings30Days":0,' +
  '"historicalData":[{"month":"YYYY-MM","price":0,"salesCount":0}]}';

const NEIGHBORHOOD_SCHEMA =
  '{"locationName":"string","medianSalePrice":0,"pricePerSqFt":0,' +
  '"inventoryCount":0,"daysOnMarket":0,"yoyChange":0,"absorptionRate":0,' +
  '"saleToListPriceRatio":0,"newListings30Days":0,' +
  '"historicalData":[{"month":"YYYY-MM","price":0,"salesCount":0}],' +
  '"neighborhoodInsights":{"amenities":["string"],"schools":[{"name":"string","rating":"string"}],"safety":"string","vibe":"string"},' +
  '"recentSales":[{"address":"string","price":0,"sqft":0,"beds":0,"baths":0,"lat":0,"lng":0,"propertyType":"Single Family","subdivision":"string"}],' +
  '"activeListings":[{"address":"string","price":0,"sqft":0,"beds":0,"baths":0,"daysOnMarket":0,"lat":0,"lng":0,"propertyType":"Single Family","subdivision":"string"}]}';

const SCHEMAS: Record<'city' | 'area' | 'neighborhood', string> = {
  city:         CITY_SCHEMA,
  area:         AREA_SCHEMA,
  neighborhood: NEIGHBORHOOD_SCHEMA,
};

const RULES: Record<'city' | 'area' | 'neighborhood', string> = {
  city:         'historicalData=6 entries. fhfaIndexHistory=6 entries with realistic metro-level index values.',
  area:         'historicalData must have exactly 6 monthly entries.',
  neighborhood: 'historicalData=6 entries. recentSales=3 entries. activeListings=3 entries. All lat/lng must be real coordinates near the location.',
};

const LEVEL_SCOPE: Record<'city' | 'area' | 'neighborhood', string> = {
  city:         'entire city / metro area',
  area:         'zip code or district',
  neighborhood: 'specific neighborhood or subdivision',
};

const isValidCoord = (lat: number, lng: number) =>
  Number.isFinite(lat) && Number.isFinite(lng) && !(lat === 0 && lng === 0);

function normalizeStats(stats: MarketStats): MarketStats {
  stats.recentSales = (stats.recentSales ?? [])
    .map(s => ({ ...s, lat: parseFloat(String(s.lat)), lng: parseFloat(String(s.lng)) }))
    .filter(s => isValidCoord(s.lat, s.lng));
  stats.activeListings = (stats.activeListings ?? [])
    .map(s => ({ ...s, lat: parseFloat(String(s.lat)), lng: parseFloat(String(s.lng)) }))
    .filter(s => isValidCoord(s.lat, s.lng));
  return stats;
}

async function fetchLevel(
  ai: AIProvider,
  query: string,
  level: keyof typeof LEVEL_SCOPE,
): Promise<MarketStats> {
  const prompt =
    `Output ONLY raw JSON, no markdown, no prose.\n` +
    `US real estate stats for "${query}" — scope: ${LEVEL_SCOPE[level]}\n` +
    `Shape: ${SCHEMAS[level]}\n` +
    `Rules: ${RULES[level]}`;

  const t0 = performance.now();
  const raw = await ai.chatJson<Record<string, unknown>>(prompt, { temperature: 0.2, maxTokens: 1200 });
  console.log(`[MarketView] ${level} ← ${(performance.now() - t0).toFixed(0)} ms`);

  const stats = (raw.locationName
    ? raw
    : (Object.values(raw).find(v => v && typeof v === 'object' && !Array.isArray(v) && (v as any).locationName) ?? raw)
  ) as unknown as MarketStats;

  return normalizeStats(stats);
}

// ── Strategy selection ───────────────────────────────────────────────────────
// Local Ollama serialises requests — Promise.all gives zero benefit.
// Use a single combined call instead to eliminate 2 extra round-trips.
// Cloud providers (Groq, DeepSeek, etc.) handle true parallel requests.
declare const process: { env: Record<string, string | undefined> };
const AI_BASE = process.env.AI_BASE_URL ?? '';
const IS_LOCAL = ['localhost', '127.0.0.1', '0.0.0.0'].some(h => AI_BASE.includes(h));

const COMBINED_SCHEMA =
  `{"city":${CITY_SCHEMA},"area":${AREA_SCHEMA},"neighborhood":${NEIGHBORHOOD_SCHEMA}}`;

async function fetchAllLevels(ai: AIProvider, query: string): Promise<{ city: MarketStats; area: MarketStats; neighborhood: MarketStats }> {
  const prompt =
    `Output ONLY raw JSON, no markdown, no prose.\n` +
    `US real estate stats for "${query}" — 3 levels.\n` +
    `Shape: ${COMBINED_SCHEMA}\n` +
    `Rules: Each historicalData=6 entries. city.fhfaIndexHistory=6 entries with realistic metro index values. neighborhood.recentSales=3 entries. neighborhood.activeListings=3 entries. All lat/lng near location.`;

  const t0 = performance.now();
  const raw = await ai.chatJson<Record<string, unknown>>(prompt, { temperature: 0.2, maxTokens: 2000 });
  console.log(`[MarketView] combined (local) ← ${(performance.now() - t0).toFixed(0)} ms`);

  // Unwrap if the model added a container key
  const root = (raw.city && raw.area && raw.neighborhood)
    ? raw
    : ((Object.values(raw).find(v => v && typeof v === 'object' && !Array.isArray(v) && (v as any).city) ?? raw) as Record<string, unknown>);

  return {
    city:         normalizeStats(root.city as MarketStats),
    area:         normalizeStats(root.area as MarketStats),
    neighborhood: normalizeStats(root.neighborhood as MarketStats),
  };
}

/** Synchronous cache-only read — returns null if not cached or expired. */
export function getCachedMarketData(query: string): HierarchicalMarketData | null {
  if (!query) return null;
  const cacheKey = `market_${query.toLowerCase().replace(/[^a-z0-9]/g, '_')}`;
  return PersistentCache.get<HierarchicalMarketData>(cacheKey);
}

export async function fetchMarketData(query: string): Promise<HierarchicalMarketData> {
  const cacheKey = `market_${query.toLowerCase().replace(/[^a-z0-9]/g, '_')}`;
  const cached = PersistentCache.get<HierarchicalMarketData>(cacheKey);
  if (cached) return cached;

  const ai = createAIProvider();
  const t0 = performance.now();

  let city: MarketStats, area: MarketStats, neighborhood: MarketStats;

  if (IS_LOCAL) {
    // Single call — Ollama serialises anyway, and one prompt evaluation is cheaper
    ({ city, area, neighborhood } = await fetchAllLevels(ai, query));
  } else {
    // Cloud: true parallel requests — 3 servers work simultaneously
    ([city, area, neighborhood] = await Promise.all([
      fetchLevel(ai, query, 'city'),
      fetchLevel(ai, query, 'area'),
      fetchLevel(ai, query, 'neighborhood'),
    ]));
  }

  console.log(`[MarketView] total wall time: ${(performance.now() - t0).toFixed(0)} ms`);

  const data: HierarchicalMarketData = {
    city,
    area,
    neighborhood,
    sources: [
      { web: { uri: 'https://www.openstreetmap.org', title: 'OpenStreetMap – Geographic Data' } },
      { web: { uri: 'https://console.groq.com', title: 'AI-Generated Market Estimates' } },
    ],
  };

  PersistentCache.set(cacheKey, data);
  return data;
}

export async function chatAboutArea(locationName: string, userMessage: string): Promise<string> {
  const ai = createAIProvider();
  return ai.chat(
    `You are a real estate assistant for MarketView Pro. Location: "${locationName}".\n` +
    `User: "${userMessage}"\n` +
    `Answer in under 200 words. Use **bold** for key figures.`,
    { temperature: 0.7 },
  );
}
