import { HomeDetails, HomeValueEstimate, RenovationAnalysis, MarketStats } from '../types';

const VISION_MODEL = 'llava-v1.5-7b-4096-preview';

// ── Helpers ──────────────────────────────────────────────────────────────────

function fileToDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result as string);
    reader.onerror = reject;
    reader.readAsDataURL(file);
  });
}

function getApiKey(): string {
  return process.env.AI_API_KEY || process.env.GROQ_API_KEY || '';
}

declare const process: { env: Record<string, string | undefined> };

// ── Baseline estimate (pure math, no API call) ────────────────────────────────

export function computeBaseline(
  details: HomeDetails,
  neighborhood: MarketStats,
  area: MarketStats,
): HomeValueEstimate['breakdown'] & { value: number; marketHeat: string } {
  const ppsf = neighborhood.pricePerSqFt || area.pricePerSqFt || 200;
  const sqftValue = Math.round(ppsf * details.sqft);

  // ± $8k per bed above/below 3, ± $5k per bath above/below 2
  const bedroomAdj  = (details.beds  - 3) * 8_000;
  const bathroomAdj = (details.baths - 2) * 5_000;

  // Age: newer = premium, older = discount (capped at ±$60k)
  const ageAdj = details.yearBuilt
    ? Math.max(-60_000, Math.min(60_000, (details.yearBuilt - 2000) * 1_000))
    : 0;

  const absorptionRate = neighborhood.absorptionRate || area.absorptionRate || 4;
  const marketMult =
    absorptionRate < 2 ? 1.08 :
    absorptionRate < 4 ? 1.03 :
    absorptionRate < 6 ? 1.00 : 0.95;

  const marketHeat =
    absorptionRate < 2 ? 'Hot' :
    absorptionRate < 6 ? 'Balanced' : 'Cool';

  const raw = sqftValue + bedroomAdj + bathroomAdj + ageAdj;
  const marketAdj = Math.round(raw * (marketMult - 1));
  const value = Math.round((raw + marketAdj) / 1_000) * 1_000;

  return { sqftValue, bedroomAdj, bathroomAdj, ageAdj, marketAdj, value, marketHeat };
}

export function buildEstimate(
  details: HomeDetails,
  neighborhood: MarketStats,
  area: MarketStats,
  renovation?: RenovationAnalysis,
): HomeValueEstimate {
  const { sqftValue, bedroomAdj, bathroomAdj, ageAdj, marketAdj, value, marketHeat } =
    computeBaseline(details, neighborhood, area);

  const renovationCost = renovation?.totalCost ?? 0;
  const adjustedValue  = Math.max(0, Math.round((value - renovationCost) / 1_000) * 1_000);
  const finalValue     = renovation ? adjustedValue : value;

  return {
    baselineValue: value,
    adjustedValue,
    lowRange:  Math.round(finalValue * 0.92 / 1_000) * 1_000,
    highRange: Math.round(finalValue * 1.08 / 1_000) * 1_000,
    marketHeat,
    breakdown: { sqftValue, bedroomAdj, bathroomAdj, ageAdj, marketAdj },
    renovation,
  };
}

// ── Image analysis via Groq llava ─────────────────────────────────────────────

export async function analyzeHomeImages(files: File[]): Promise<RenovationAnalysis> {
  const apiKey = getApiKey();
  if (!apiKey) throw new Error('No AI API key configured.');

  const dataUrls = await Promise.all(files.map(fileToDataUrl));

  const imageContents = dataUrls.map(url => ({
    type: 'image_url',
    image_url: { url },
  }));

  const prompt =
    'You are a real estate renovation expert. Analyze these home photos and estimate renovation costs.\n' +
    'Output ONLY raw JSON, no markdown, no prose.\n' +
    'Shape: {"overallCondition":"Good","items":[{"area":"Kitchen","condition":"Outdated cabinets","estimatedCost":25000}],"totalCost":0,"notes":"string"}\n' +
    'Rules:\n' +
    '- overallCondition: one of Excellent / Good / Fair / Poor\n' +
    '- items: only areas that visibly need work (Kitchen, Bathrooms, Flooring, Paint, Windows, Roof, HVAC, Landscaping)\n' +
    '- estimatedCost: realistic USD contractor cost\n' +
    '- totalCost: sum of all item costs\n' +
    '- notes: one sentence overall assessment\n' +
    '- If the home looks move-in ready, return items:[] totalCost:0';

  const resp = await fetch('/api/ai/chat/completions', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${apiKey}`,
    },
    body: JSON.stringify({
      model: VISION_MODEL,
      messages: [{ role: 'user', content: [{ type: 'text', text: prompt }, ...imageContents] }],
      temperature: 0.1,
      max_tokens: 800,
    }),
  });

  if (!resp.ok) {
    const err = await resp.text();
    throw new Error(`Vision API error ${resp.status}: ${err}`);
  }

  const data = await resp.json();
  const text: string = data.choices?.[0]?.message?.content ?? '';
  const clean = text.replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/i, '').trim();

  try {
    return JSON.parse(clean) as RenovationAnalysis;
  } catch {
    throw new Error('Vision model returned invalid JSON. Try fewer or clearer photos.');
  }
}
