
import { GoogleGenAI, Type, GenerateContentResponse } from "@google/genai";
import { HierarchicalMarketData, MarketStats } from "../types";

// Cache Configuration
const CACHE_PREFIX = 'marketview_cache_v2_';
const ONE_WEEK_MS = 7 * 24 * 60 * 60 * 1000;

const PersistentCache = {
  get: <T>(key: string): T | null => {
    try {
      const raw = localStorage.getItem(CACHE_PREFIX + key);
      if (!raw) return null;
      const { data, timestamp } = JSON.parse(raw);
      const age = Date.now() - timestamp;
      if (age > ONE_WEEK_MS) {
        localStorage.removeItem(CACHE_PREFIX + key);
        return null;
      }
      return data as T;
    } catch (e) {
      console.warn("Cache read error:", e);
      return null;
    }
  },
  set: <T>(key: string, data: T): void => {
    try {
      const entry = { data, timestamp: Date.now() };
      localStorage.setItem(CACHE_PREFIX + key, JSON.stringify(entry));
    } catch (e) {
      console.warn("Cache write error (likely storage full):", e);
    }
  }
};

/**
 * Enhanced retry logic specifically tuned for Gemini API error codes.
 * Terminal errors like 429 (Quota) and 400 (Expired/Invalid) throw immediately to trigger UI recovery.
 */
async function withRetry<T>(fn: () => Promise<T>, maxRetries = 3): Promise<T> {
  let lastError: any;
  for (let i = 0; i < maxRetries; i++) {
    try {
      return await fn();
    } catch (e: any) {
      lastError = e;
      
      // Attempt to extract status from various possible nesting levels (Standard, fetch, or SDK wrapper)
      const rawStatus = e?.status || e?.error?.code || (e?.response?.status) || (e?.status);
      const status = rawStatus ? parseInt(String(rawStatus), 10) : null;
      const errorMessage = String(e?.message || e?.error?.message || "").toUpperCase();
      
      console.debug(`API Call failed (Attempt ${i + 1}/${maxRetries}): status=${status}, msg=${errorMessage}`);

      // terminal errors: 429 (Quota), 400 (Invalid Arg/Key/Expired), 401/403 (Auth/Forbidden)
      const isTerminal = 
        status === 429 || 
        status === 400 || 
        status === 401 ||
        status === 403 ||
        errorMessage.includes('QUOTA') || 
        errorMessage.includes('EXHAUSTED') || 
        errorMessage.includes('API KEY') ||
        errorMessage.includes('EXPIRED') ||
        errorMessage.includes('INVALID_ARGUMENT') ||
        errorMessage.includes('NOT FOUND');

      if (isTerminal) {
        // Ensure the error object carried forward has the status code for the UI handler
        const terminalError = e || new Error(errorMessage);
        if (status && !terminalError.status) terminalError.status = status;
        throw terminalError;
      }

      const isRetryable = status === 500 || status === 503 || status === 504 || 
                         errorMessage.includes('500') || errorMessage.includes('503') || 
                         errorMessage.includes('INTERNAL') || errorMessage.includes('TIMEOUT');
                         
      if (isRetryable && i < maxRetries - 1) {
        const delay = Math.pow(2, i) * 2000; 
        await new Promise(resolve => setTimeout(resolve, delay));
        continue;
      }
      throw e;
    }
  }
  throw lastError;
}

const statsSchemaProperties = {
  locationName: { type: Type.STRING },
  medianSalePrice: { type: Type.NUMBER },
  pricePerSqFt: { type: Type.NUMBER },
  inventoryCount: { type: Type.NUMBER },
  daysOnMarket: { type: Type.NUMBER },
  yoyChange: { type: Type.NUMBER },
  absorptionRate: { type: Type.NUMBER },
  saleToListPriceRatio: { type: Type.NUMBER },
  newListings30Days: { type: Type.NUMBER },
  fhfaIndexSummary: { type: Type.STRING, description: "A summary of the current FHFA index trend for the area." },
  fhfaIndexHistory: {
    type: Type.ARRAY,
    description: "Exactly 12 months of FHFA house price index values.",
    items: {
      type: Type.OBJECT,
      properties: {
        month: { type: Type.STRING },
        indexValue: { type: Type.NUMBER }
      },
      required: ["month", "indexValue"]
    }
  },
  summary: { type: Type.STRING },
  historicalData: {
    type: Type.ARRAY,
    description: "Exactly 12 months of data.",
    items: {
      type: Type.OBJECT,
      properties: {
        month: { type: Type.STRING },
        price: { type: Type.NUMBER },
        salesCount: { type: Type.NUMBER },
        inventoryCount: { type: Type.NUMBER }
      },
      required: ["month", "price", "salesCount", "inventoryCount"]
    }
  },
  neighborhoodInsights: {
    type: Type.OBJECT,
    properties: {
      amenities: { type: Type.ARRAY, items: { type: Type.STRING } },
      schools: {
        type: Type.ARRAY,
        items: {
          type: Type.OBJECT,
          properties: { name: { type: Type.STRING }, rating: { type: Type.STRING } },
          required: ["name", "rating"]
        }
      },
      safety: { type: Type.STRING },
      vibe: { type: Type.STRING }
    },
    required: ["amenities", "schools", "safety", "vibe"]
  },
  recentSales: {
    type: Type.ARRAY,
    items: {
      type: Type.OBJECT,
      properties: {
        address: { type: Type.STRING }, price: { type: Type.NUMBER }, 
        sqft: { type: Type.NUMBER }, beds: { type: Type.NUMBER }, baths: { type: Type.NUMBER }, 
        lat: { type: Type.NUMBER }, lng: { type: Type.NUMBER }, propertyType: { type: Type.STRING },
        subdivision: { type: Type.STRING, description: "The specific name of the subdivision, community, or condo complex." },
        description: { type: Type.STRING, description: "A brief description of the property." },
        imageUrl: { type: Type.STRING, description: "A URL for an image of the property, or a generic placeholder if unavailable." }
      },
      required: ["address", "price", "lat", "lng"]
    }
  },
  activeListings: {
    type: Type.ARRAY,
    items: {
      type: Type.OBJECT,
      properties: {
        address: { type: Type.STRING }, price: { type: Type.NUMBER }, 
        sqft: { type: Type.NUMBER }, beds: { type: Type.NUMBER }, baths: { type: Type.NUMBER }, 
        daysOnMarket: { type: Type.NUMBER }, lat: { type: Type.NUMBER }, lng: { type: Type.NUMBER }, 
        propertyType: { type: Type.STRING },
        subdivision: { type: Type.STRING, description: "The specific name of the subdivision, community, or condo complex." },
        description: { type: Type.STRING, description: "A brief description of the property." },
        imageUrl: { type: Type.STRING, description: "A URL for an image of the property, or a generic placeholder if unavailable." }
      },
      required: ["address", "price", "lat", "lng"]
    }
  }
};

const statsRequiredFields = [
  "locationName", "medianSalePrice", "pricePerSqFt", "inventoryCount", 
  "daysOnMarket", "yoyChange", "fhfaIndexSummary", "fhfaIndexHistory", "summary", 
  "historicalData", "recentSales", "activeListings", "absorptionRate", 
  "saleToListPriceRatio", "newListings30Days"
];

export async function fetchMarketData(query: string): Promise<HierarchicalMarketData> {
  const cacheKey = `market_${query.toLowerCase().replace(/[^a-z0-9]/g, '_')}`;
  const cached = PersistentCache.get<HierarchicalMarketData>(cacheKey);
  if (cached) return cached;

  const ai = new GoogleGenAI({ apiKey: process.env.API_KEY });
  const model = "gemini-3-flash-preview";
  const prompt = `
    Analyze real estate for: "${query}". 
    Provide hierarchical JSON for City, Area/Zip, and Neighborhood levels.
    
    For each property in recentSales and activeListings, ensure the following details are included:
    - a brief 'description' of the property.
    - a 'imageUrl' (use a generic placeholder like 'https://via.placeholder.com/150' if a specific image cannot be found via grounding).
    
    IMPORTANT CONSTRAINTS:
    - Use search grounding to identify the specific subdivision or condo complex for every marker.
    - Each coordinate (lat/lng) MUST be a valid, precise number.
    - Historical data must cover exactly the last 12 months.
    - Return ONLY the JSON object.
  `;

  const response = (await withRetry(() => ai.models.generateContent({
    model,
    contents: prompt,
    config: {
      tools: [{ googleSearch: {} }],
      responseMimeType: "application/json",
      responseSchema: {
        type: Type.OBJECT,
        properties: {
          city: { type: Type.OBJECT, properties: statsSchemaProperties, required: statsRequiredFields },
          area: { type: Type.OBJECT, properties: statsSchemaProperties, required: statsRequiredFields },
          neighborhood: { type: Type.OBJECT, properties: statsSchemaProperties, required: statsRequiredFields }
        },
        required: ["city", "area", "neighborhood"]
      }
    }
  }))) as GenerateContentResponse;

  const text = response.text?.trim();
  if (!text) throw new Error("Empty analysis result.");

  const data = JSON.parse(text) as HierarchicalMarketData;
  const normalizeStats = (stats: MarketStats) => {
    stats.recentSales = (stats.recentSales || [])
      .map(s => ({ ...s, lat: parseFloat(String(s.lat)), lng: parseFloat(String(s.lng)) }))
      .filter(s => Number.isFinite(s.lat) && Number.isFinite(s.lng));
      
    stats.activeListings = (stats.activeListings || [])
      .map(s => ({ ...s, lat: parseFloat(String(s.lat)), lng: parseFloat(String(s.lng)) }))
      .filter(s => Number.isFinite(s.lat) && Number.isFinite(s.lng));
      
    return stats;
  };

  data.city = normalizeStats(data.city);
  data.area = normalizeStats(data.area);
  data.neighborhood = normalizeStats(data.neighborhood);

  data.sources = (response.candidates?.[0]?.groundingMetadata?.groundingChunks || [])
    .filter(chunk => chunk.web && chunk.web.uri && chunk.web.title)
    .map(chunk => ({
      web: { uri: chunk.web!.uri as string, title: chunk.web!.title as string }
    }));
  
  PersistentCache.set(cacheKey, data);
  return data;
}

export async function reverseGeocode(lat: number, lng: number): Promise<string> {
  const cacheKey = `revgeo_${lat.toFixed(3)}_${lng.toFixed(3)}`;
  const cached = PersistentCache.get<string>(cacheKey);
  if (cached) return cached;

  const ai = new GoogleGenAI({ apiKey: process.env.API_KEY });
  const model = "gemini-3-flash-preview";
  const response = (await withRetry(() => ai.models.generateContent({
    model,
    contents: `Coordinates: ${lat}, ${lng} (USA). Return "Subdivision, City, State".`,
    config: { thinkingConfig: { thinkingBudget: 0 } }
  }))) as GenerateContentResponse;
  
  const result = (response.text || "").trim();
  if (result) PersistentCache.set(cacheKey, result);
  return result;
}

export async function geocode(address: string): Promise<{ lat: number; lng: number }> {
  const cacheKey = `geo_${address.toLowerCase().replace(/[^a-z0-9]/g, '_')}`;
  const cached = PersistentCache.get<{ lat: number; lng: number }>(cacheKey);
  if (cached) return cached;

  const ai = new GoogleGenAI({ apiKey: process.env.API_KEY });
  const model = "gemini-3-flash-preview";
  const response = (await withRetry(() => ai.models.generateContent({
    model,
    contents: `JSON coordinates for "${address}". Format: {"lat": <number>, "lng": <number>}`,
    config: {
      responseMimeType: "application/json",
      responseSchema: {
        type: Type.OBJECT,
        properties: { lat: { type: Type.NUMBER }, lng: { type: Type.NUMBER } },
        required: ["lat", "lng"]
      }
    }
  }))) as GenerateContentResponse;
  
  const result = JSON.parse(response.text || "{}");
  const lat = parseFloat(String(result.lat));
  const lng = parseFloat(String(result.lng));
  
  if (!Number.isFinite(lat) || !Number.isFinite(lng)) throw new Error("Invalid geocoding result.");
  const output = { lat, lng };
  PersistentCache.set(cacheKey, output);
  return output;
}

export async function getLocationSuggestions(query: string): Promise<string[]> {
  if (query.length < 3) return [];
  const cacheKey = `sug_${query.toLowerCase().replace(/[^a-z0-9]/g, '_')}`;
  const cached = PersistentCache.get<string[]>(cacheKey);
  if (cached) return cached;

  const ai = new GoogleGenAI({ apiKey: process.env.API_KEY });
  const model = "gemini-3-flash-preview";
  const response = (await withRetry(() => ai.models.generateContent({
    model,
    contents: `List 5 common US subdivisions starting with "${query}". JSON string array.`,
    config: {
      responseMimeType: "application/json",
      responseSchema: { type: Type.ARRAY, items: { type: Type.STRING } }
    }
  }))) as GenerateContentResponse;
  
  try { 
    const results = JSON.parse(response.text || "[]"); 
    if (results.length > 0) PersistentCache.set(cacheKey, results);
    return results;
  } catch { return []; }
}

export async function chatAboutArea(locationName: string, userMessage: string): Promise<string> {
  const ai = new GoogleGenAI({ apiKey: process.env.API_KEY });
  const model = "gemini-3-flash-preview";
  const prompt = `You are an AI assistant for MarketView Pro. Help users with info about ${locationName}. User: "${userMessage}"`;
  const response = (await withRetry(() => ai.models.generateContent({
    model,
    contents: [{ text: prompt }],
    config: { tools: [{ googleSearch: {} }], temperature: 0.7 },
  }))) as GenerateContentResponse;
  return response.text || "I'm sorry, I couldn't process that request.";
}
    