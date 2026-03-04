import { PersistentCache } from './cache';

const NOMINATIM_BASE = 'https://nominatim.openstreetmap.org';
// Nominatim requires a User-Agent identifying the application
const HEADERS = { 'User-Agent': 'MarketViewPro/1.0 (real-estate-analytics)' };

function buildLocationName(addr: Record<string, string>): string {
  const parts = [
    addr.neighbourhood || addr.suburb || addr.quarter || addr.hamlet || addr.residential,
    addr.city || addr.town || addr.village || addr.county,
    addr.state,
  ].filter(Boolean);
  return parts.join(', ');
}

export async function geocode(address: string): Promise<{ lat: number; lng: number }> {
  const key = `geo_${address.toLowerCase().replace(/[^a-z0-9]/g, '_')}`;
  const cached = PersistentCache.get<{ lat: number; lng: number }>(key);
  if (cached) return cached;

  const url = `${NOMINATIM_BASE}/search?q=${encodeURIComponent(address)}&format=json&limit=1&addressdetails=1&countrycodes=us`;
  const resp = await fetch(url, { headers: HEADERS });
  if (!resp.ok) throw new Error(`Geocoding failed: ${resp.status}`);

  const data = await resp.json();
  if (!data.length) throw new Error(`Location not found: "${address}"`);

  const result = { lat: parseFloat(data[0].lat), lng: parseFloat(data[0].lon) };
  if (!Number.isFinite(result.lat) || !Number.isFinite(result.lng)) {
    throw new Error('Invalid geocoding coordinates returned.');
  }
  PersistentCache.set(key, result);
  return result;
}

export async function reverseGeocode(lat: number, lng: number): Promise<string> {
  const key = `revgeo_${lat.toFixed(3)}_${lng.toFixed(3)}`;
  const cached = PersistentCache.get<string>(key);
  if (cached) return cached;

  const url = `${NOMINATIM_BASE}/reverse?lat=${lat}&lon=${lng}&format=json&addressdetails=1`;
  const resp = await fetch(url, { headers: HEADERS });
  if (!resp.ok) throw new Error(`Reverse geocoding failed: ${resp.status}`);

  const data = await resp.json();
  const addr = data.address ?? {};
  const result =
    buildLocationName(addr) ||
    data.display_name?.split(',').slice(0, 3).join(',').trim() ||
    `${lat.toFixed(4)}, ${lng.toFixed(4)}`;

  PersistentCache.set(key, result);
  return result;
}

export async function getLocationSuggestions(query: string): Promise<string[]> {
  if (query.length < 3) return [];

  const key = `sug_${query.toLowerCase().replace(/[^a-z0-9]/g, '_')}`;
  const cached = PersistentCache.get<string[]>(key);
  if (cached) return cached;

  const url = `${NOMINATIM_BASE}/search?q=${encodeURIComponent(query)}&format=json&limit=6&addressdetails=1&countrycodes=us`;
  const resp = await fetch(url, { headers: HEADERS });
  if (!resp.ok) return [];

  const data = await resp.json();
  const results: string[] = data
    .map((r: any) => {
      const addr = r.address ?? {};
      return buildLocationName(addr) || r.display_name?.split(',').slice(0, 3).join(',').trim();
    })
    .filter(Boolean)
    // deduplicate
    .filter((v: string, i: number, a: string[]) => a.indexOf(v) === i);

  if (results.length > 0) PersistentCache.set(key, results);
  return results;
}
