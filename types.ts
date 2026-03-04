
export interface RecentSale {
  address: string;
  price: number;
  sqft: number;
  beds: number;
  baths: number;
  soldDate: string;
  lat: number;
  lng: number;
  propertyType: string;
  subdivision?: string; // New field for community/complex name
  description?: string; // New field for property description
  imageUrl?: string;    // New field for property image URL
}

export interface ActiveListing {
  address: string;
  price: number;
  sqft: number;
  beds: number;
  baths: number;
  daysOnMarket: number;
  lat: number;
  lng: number;
  propertyType: string;
  subdivision?: string; // New field for community/complex name
  description?: string; // New field for property description
  imageUrl?: string;    // New field for property image URL
}

export interface NeighborhoodInsights {
  amenities: string[];
  schools: Array<{ name: string; rating: string }>;
  safety: string;
  vibe: string;
}

export interface MarketStats {
  locationName: string;
  medianSalePrice: number;
  pricePerSqFt: number;
  inventoryCount: number;
  daysOnMarket: number;
  yoyChange: number;
  fhfaIndexSummary?: string;
  fhfaIndexHistory?: Array<{ month: string; indexValue: number }>;
  summary?: string;
  historicalData: Array<{ month: string; price: number; salesCount: number; inventoryCount: number }>;
  recentSales: RecentSale[];
  activeListings: ActiveListing[];
  absorptionRate: number;
  saleToListPriceRatio: number;
  newListings30Days: number;
  neighborhoodInsights?: NeighborhoodInsights;
}

export interface HierarchicalMarketData {
  city: MarketStats;
  area: MarketStats;
  neighborhood: MarketStats;
  sources?: Array<{ web: { uri: string; title: string } }>;
}

export interface Coordinates {
  lat: number;
  lng: number;
}

export interface AreaData {
  stats: HierarchicalMarketData;
  coordinates: Coordinates;
}

// ── Home Value Estimator ─────────────────────────────────────────────────────

export interface HomeDetails {
  address: string;
  beds: number;
  baths: number;
  sqft: number;
  yearBuilt: number | null;
  propertyType: string;
}

export interface RenovationItem {
  area: string;
  condition: string;
  estimatedCost: number;
}

export interface RenovationAnalysis {
  overallCondition: string;
  items: RenovationItem[];
  totalCost: number;
  notes: string;
}

export interface HomeValueEstimate {
  baselineValue: number;
  adjustedValue: number;
  lowRange: number;
  highRange: number;
  marketHeat: string;
  breakdown: {
    sqftValue: number;
    bedroomAdj: number;
    bathroomAdj: number;
    ageAdj: number;
    marketAdj: number;
  };
  renovation?: RenovationAnalysis;
}
    