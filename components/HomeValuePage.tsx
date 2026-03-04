import React, { useState, useRef, useCallback, useEffect } from 'react';
import {
  ArrowLeft, Home, Upload, X, Loader2, AlertTriangle,
  TrendingUp, TrendingDown, DollarSign, Wrench, CheckCircle, Info, MapPin,
} from 'lucide-react';
import { HierarchicalMarketData, HomeDetails, HomeValueEstimate } from '../types';
import { buildEstimate, analyzeHomeImages } from '../services/homeValueService';
import { getLocationSuggestions } from '../services/geoService';

interface Props {
  marketData: HierarchicalMarketData | null;
  locationName: string;
  onBack: () => void;
}

const MAX_IMAGES = 5;
const MAX_MB = 8;

const fmt = (n: number) => `$${n.toLocaleString()}`;
const fmtK = (n: number) => `$${(n / 1000).toFixed(0)}k`;

const AdjRow: React.FC<{ label: string; value: number }> = ({ label, value }) => {
  if (value === 0) return null;
  const pos = value > 0;
  return (
    <div className="flex justify-between items-center text-[11px]">
      <span className="text-slate-500">{label}</span>
      <span className={`font-black ${pos ? 'text-emerald-600' : 'text-rose-500'}`}>
        {pos ? '+' : ''}{fmt(value)}
      </span>
    </div>
  );
};

const HomeValuePage: React.FC<Props> = ({ marketData, locationName, onBack }) => {
  const neighborhood = marketData?.neighborhood ?? null;
  const area         = marketData?.area         ?? null;

  const [details, setDetails] = useState<HomeDetails>({
    address:      locationName,
    beds:         3,
    baths:        2,
    sqft:         1800,
    yearBuilt:    2005,
    propertyType: 'Single Family',
  });

  const [images,        setImages]        = useState<File[]>([]);
  const [previews,      setPreviews]      = useState<string[]>([]);
  const [disclaimerOk,  setDisclaimerOk]  = useState(false);
  const [estimate,      setEstimate]      = useState<HomeValueEstimate | null>(null);
  const [loading,       setLoading]       = useState(false);
  const [visionLoading, setVisionLoading] = useState(false);
  const [error,         setError]         = useState<string | null>(null);
  const [dragOver,         setDragOver]        = useState(false);
  const [addrSuggestions,  setAddrSuggestions] = useState<string[]>([]);
  const [showAddrDrop,     setShowAddrDrop]    = useState(false);
  const fileInputRef  = useRef<HTMLInputElement>(null);
  const addrDebounce  = useRef<ReturnType<typeof setTimeout> | null>(null);
  const addrBoxRef    = useRef<HTMLDivElement>(null);

  // Close dropdown on outside click
  useEffect(() => {
    const handler = (e: MouseEvent) => {
      if (addrBoxRef.current && !addrBoxRef.current.contains(e.target as Node)) {
        setShowAddrDrop(false);
      }
    };
    document.addEventListener('mousedown', handler);
    return () => document.removeEventListener('mousedown', handler);
  }, []);

  const handleAddressChange = useCallback((value: string) => {
    setDetails(d => ({ ...d, address: value }));
    setShowAddrDrop(true);
    if (addrDebounce.current) clearTimeout(addrDebounce.current);
    if (value.length > 2) {
      addrDebounce.current = setTimeout(async () => {
        try {
          const results = await getLocationSuggestions(value);
          setAddrSuggestions(results);
        } catch { setAddrSuggestions([]); }
      }, 400);
    } else {
      setAddrSuggestions([]);
    }
  }, []);

  const addFiles = useCallback((files: FileList | null) => {
    if (!files) return;
    const valid = Array.from(files).filter(f => {
      if (!f.type.startsWith('image/')) return false;
      if (f.size > MAX_MB * 1024 * 1024) { setError(`"${f.name}" exceeds ${MAX_MB}MB`); return false; }
      return true;
    });
    setImages(prev => {
      const combined = [...prev, ...valid].slice(0, MAX_IMAGES);
      setPreviews(combined.map(f => URL.createObjectURL(f)));
      return combined;
    });
  }, []);

  const removeImage = (idx: number) => {
    setImages(prev => {
      const next = prev.filter((_, i) => i !== idx);
      setPreviews(next.map(f => URL.createObjectURL(f)));
      return next;
    });
  };

  const handleEstimate = async () => {
    if (!neighborhood || !area) return;
    setError(null);
    setLoading(true);
    setEstimate(null);

    try {
      if (images.length > 0 && disclaimerOk) {
        setVisionLoading(true);
        const renovation = await analyzeHomeImages(images);
        setVisionLoading(false);
        setEstimate(buildEstimate(details, neighborhood, area, renovation));
      } else {
        setEstimate(buildEstimate(details, neighborhood, area));
      }
    } catch (e: any) {
      setError(e.message ?? 'Estimation failed. Check your connection.');
      setVisionLoading(false);
    } finally {
      setLoading(false);
    }
  };

  const marketHeatColor =
    estimate?.marketHeat === 'Hot'      ? 'text-rose-600'    :
    estimate?.marketHeat === 'Balanced' ? 'text-blue-600'    : 'text-emerald-600';

  return (
    <div className="h-screen bg-slate-50 flex flex-col overflow-hidden">

      {/* Header */}
      <div className="bg-white border-b border-slate-100 px-6 py-4 flex items-center gap-4 sticky top-0 z-10">
        <button onClick={onBack} className="p-2 hover:bg-slate-100 rounded-xl text-slate-500 transition-colors">
          <ArrowLeft className="w-5 h-5" />
        </button>
        <div className="flex items-center gap-2">
          <div className="w-8 h-8 bg-blue-600 rounded-xl flex items-center justify-center">
            <Home className="w-4 h-4 text-white" />
          </div>
          <div>
            <h1 className="text-base font-black text-slate-800">Home Value Estimator</h1>
            <p className="text-[10px] text-slate-400 font-bold uppercase">{locationName}</p>
          </div>
        </div>
      </div>

      {!neighborhood ? (
        <div className="flex-1 flex items-center justify-center p-8">
          <div className="text-center space-y-3">
            <AlertTriangle className="w-12 h-12 text-amber-400 mx-auto" />
            <p className="font-black text-slate-700">Search for a location first</p>
            <p className="text-sm text-slate-400">Market data is needed to compute your estimate.</p>
            <button onClick={onBack} className="mt-2 px-6 py-2 bg-blue-600 text-white text-sm font-black rounded-xl">
              Go back to map
            </button>
          </div>
        </div>
      ) : (
        <div className="flex-1 overflow-y-auto">
        <div className="max-w-5xl mx-auto w-full p-6 grid grid-cols-1 lg:grid-cols-2 gap-6">

          {/* ── LEFT: Form ───────────────────────────────────────────────── */}
          <div className="space-y-5">

            {/* Home Details */}
            <div className="bg-white rounded-2xl p-5 shadow-sm border border-slate-100 space-y-4">
              <h2 className="text-sm font-black text-slate-700 uppercase tracking-tight">Your Home Details</h2>

              <div ref={addrBoxRef} className="relative">
                <label className="text-[10px] font-black text-slate-400 uppercase">Address or Zip Code</label>
                <input
                  className="mt-1 w-full px-3 py-2 rounded-xl border border-slate-200 text-sm font-bold text-slate-700 focus:outline-none focus:ring-2 focus:ring-blue-500"
                  value={details.address}
                  onChange={e => handleAddressChange(e.target.value)}
                  onFocus={() => addrSuggestions.length > 0 && setShowAddrDrop(true)}
                  placeholder="123 Main St, Atlanta GA  or  30024"
                  autoComplete="off"
                />
                {showAddrDrop && addrSuggestions.length > 0 && (
                  <div className="absolute z-50 top-full left-0 right-0 mt-1 bg-white rounded-xl shadow-lg border border-slate-100 overflow-hidden">
                    {addrSuggestions.map((s, i) => (
                      <button
                        key={i}
                        type="button"
                        onMouseDown={() => {
                          setDetails(d => ({ ...d, address: s }));
                          setAddrSuggestions([]);
                          setShowAddrDrop(false);
                        }}
                        className="w-full flex items-center gap-2 px-3 py-2 text-left text-[11px] font-bold text-slate-700 hover:bg-blue-50 hover:text-blue-700 transition-colors"
                      >
                        <MapPin className="w-3 h-3 text-slate-400 flex-shrink-0" />
                        {s}
                      </button>
                    ))}
                  </div>
                )}
              </div>

              <div className="grid grid-cols-2 gap-3">
                {([
                  { label: 'Bedrooms',  key: 'beds',  min: 1, max: 10 },
                  { label: 'Bathrooms', key: 'baths', min: 1, max: 10 },
                  { label: 'Sq. Ft.',   key: 'sqft',  min: 200, max: 20000 },
                  { label: 'Year Built',key: 'yearBuilt', min: 1900, max: 2025 },
                ] as const).map(({ label, key, min, max }) => (
                  <div key={key}>
                    <label className="text-[10px] font-black text-slate-400 uppercase">{label}</label>
                    <input
                      type="number" min={min} max={max}
                      className="mt-1 w-full px-3 py-2 rounded-xl border border-slate-200 text-sm font-bold text-slate-700 focus:outline-none focus:ring-2 focus:ring-blue-500"
                      value={details[key] ?? ''}
                      onChange={e => setDetails(d => ({ ...d, [key]: parseInt(e.target.value) || 0 }))}
                    />
                  </div>
                ))}
              </div>

              <div>
                <label className="text-[10px] font-black text-slate-400 uppercase">Property Type</label>
                <select
                  className="mt-1 w-full px-3 py-2 rounded-xl border border-slate-200 text-sm font-bold text-slate-700 bg-white focus:outline-none focus:ring-2 focus:ring-blue-500"
                  value={details.propertyType}
                  onChange={e => setDetails(d => ({ ...d, propertyType: e.target.value }))}
                >
                  {['Single Family', 'Condo', 'Townhouse', 'Multi-Family'].map(t => (
                    <option key={t}>{t}</option>
                  ))}
                </select>
              </div>
            </div>

            {/* Image Upload */}
            <div className="bg-white rounded-2xl p-5 shadow-sm border border-slate-100 space-y-4">
              <div className="flex items-center justify-between">
                <h2 className="text-sm font-black text-slate-700 uppercase tracking-tight">
                  Photos <span className="text-slate-400 font-bold normal-case">(optional)</span>
                </h2>
                <span className="text-[10px] font-black text-slate-400">{images.length}/{MAX_IMAGES}</span>
              </div>

              {/* Disclaimer */}
              <div className="flex gap-3 p-3 bg-amber-50 rounded-xl border border-amber-100">
                <Info className="w-4 h-4 text-amber-500 flex-shrink-0 mt-0.5" />
                <div className="space-y-1">
                  <p className="text-[10px] font-black text-amber-700 uppercase">Privacy Notice</p>
                  <p className="text-[10px] text-amber-600 leading-relaxed">
                    Photos are sent to an AI vision model (Groq) for analysis. Do not upload images with personal information.
                  </p>
                  <label className="flex items-center gap-2 mt-2 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={disclaimerOk}
                      onChange={e => setDisclaimerOk(e.target.checked)}
                      className="rounded"
                    />
                    <span className="text-[10px] font-black text-amber-700">I understand and agree</span>
                  </label>
                </div>
              </div>

              {/* Drop zone */}
              {images.length < MAX_IMAGES && disclaimerOk && (
                <div
                  onDragOver={e => { e.preventDefault(); setDragOver(true); }}
                  onDragLeave={() => setDragOver(false)}
                  onDrop={e => { e.preventDefault(); setDragOver(false); addFiles(e.dataTransfer.files); }}
                  onClick={() => fileInputRef.current?.click()}
                  className={`border-2 border-dashed rounded-xl p-6 text-center cursor-pointer transition-colors ${
                    dragOver ? 'border-blue-400 bg-blue-50' : 'border-slate-200 hover:border-blue-300 hover:bg-slate-50'
                  }`}
                >
                  <Upload className="w-6 h-6 text-slate-400 mx-auto mb-2" />
                  <p className="text-[11px] font-black text-slate-500">Drop photos here or click to browse</p>
                  <p className="text-[10px] text-slate-400 mt-1">JPG, PNG · max {MAX_MB}MB each</p>
                  <input
                    ref={fileInputRef} type="file" accept="image/*" multiple hidden
                    onChange={e => addFiles(e.target.files)}
                  />
                </div>
              )}

              {!disclaimerOk && images.length === 0 && (
                <p className="text-[10px] text-slate-400 text-center">Accept the privacy notice above to upload photos.</p>
              )}

              {/* Previews */}
              {previews.length > 0 && (
                <div className="grid grid-cols-3 gap-2">
                  {previews.map((src, i) => (
                    <div key={i} className="relative group">
                      <img src={src} alt="" className="w-full h-20 object-cover rounded-xl" />
                      <button
                        onClick={() => removeImage(i)}
                        className="absolute top-1 right-1 bg-black/60 text-white rounded-full p-0.5 opacity-0 group-hover:opacity-100 transition-opacity"
                      >
                        <X className="w-3 h-3" />
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>

            {error && (
              <div className="flex gap-2 p-3 bg-rose-50 rounded-xl border border-rose-100 text-rose-700 text-[11px] font-bold">
                <AlertTriangle className="w-4 h-4 flex-shrink-0" />
                {error}
              </div>
            )}

            <button
              onClick={handleEstimate}
              disabled={loading || !details.sqft}
              className="w-full py-3 bg-blue-600 hover:bg-blue-700 disabled:opacity-50 text-white font-black rounded-xl text-sm uppercase tracking-tight transition-colors flex items-center justify-center gap-2"
            >
              {loading ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" />
                  {visionLoading ? 'Analyzing photos…' : 'Computing estimate…'}
                </>
              ) : (
                <><DollarSign className="w-4 h-4" /> Estimate My Home Value</>
              )}
            </button>
          </div>

          {/* ── RIGHT: Results ───────────────────────────────────────────── */}
          <div className="space-y-5">

            {/* Market context card (always visible) */}
            <div className="bg-white rounded-2xl p-5 shadow-sm border border-slate-100 space-y-3">
              <h2 className="text-sm font-black text-slate-700 uppercase tracking-tight">Local Market Context</h2>
              <div className="grid grid-cols-2 gap-3">
                {[
                  { label: 'Median Price',   value: fmtK(neighborhood.medianSalePrice) },
                  { label: 'Price / Sq.Ft.', value: `$${neighborhood.pricePerSqFt}` },
                  { label: 'Avg Days on Mkt',value: `${neighborhood.daysOnMarket}d` },
                  { label: 'YoY Change',     value: `${neighborhood.yoyChange ?? 0}%` },
                ].map(({ label, value }) => (
                  <div key={label} className="bg-slate-50 rounded-xl p-3">
                    <div className="text-[9px] font-black text-slate-400 uppercase">{label}</div>
                    <div className="text-sm font-black text-slate-800 mt-0.5">{value}</div>
                  </div>
                ))}
              </div>
            </div>

            {/* Estimate results */}
            {estimate ? (
              <>
                {/* Main value card */}
                <div className="bg-gradient-to-br from-blue-600 to-blue-700 rounded-2xl p-5 text-white space-y-2">
                  <div className="flex items-center justify-between">
                    <p className="text-[10px] font-black uppercase opacity-80">Estimated Value</p>
                    <span className={`text-[10px] font-black px-2 py-0.5 rounded-full bg-white/20 ${marketHeatColor} !text-white`}>
                      {estimate.marketHeat} Market
                    </span>
                  </div>
                  <div className="text-4xl font-black">{fmt(estimate.adjustedValue)}</div>
                  <div className="text-[11px] opacity-70 font-bold">
                    Range: {fmtK(estimate.lowRange)} – {fmtK(estimate.highRange)}
                  </div>
                  {estimate.renovation && (
                    <div className="text-[10px] opacity-80 font-bold border-t border-white/20 pt-2">
                      Baseline {fmtK(estimate.baselineValue)} · Renovation deduction {fmtK(estimate.renovation.totalCost)}
                    </div>
                  )}
                </div>

                {/* Breakdown */}
                <div className="bg-white rounded-2xl p-5 shadow-sm border border-slate-100 space-y-3">
                  <h2 className="text-sm font-black text-slate-700 uppercase tracking-tight">Value Breakdown</h2>
                  <div className="space-y-2">
                    <div className="flex justify-between items-center text-[11px]">
                      <span className="text-slate-500">Sq.Ft. Base ({details.sqft} sf)</span>
                      <span className="font-black text-slate-700">{fmt(estimate.breakdown.sqftValue)}</span>
                    </div>
                    <AdjRow label={`Bedrooms (${details.beds}bd)`}  value={estimate.breakdown.bedroomAdj} />
                    <AdjRow label={`Bathrooms (${details.baths}ba)`} value={estimate.breakdown.bathroomAdj} />
                    <AdjRow label={`Year built (${details.yearBuilt})`} value={estimate.breakdown.ageAdj} />
                    <AdjRow label="Market conditions" value={estimate.breakdown.marketAdj} />
                    <div className="border-t border-slate-100 pt-2 flex justify-between items-center text-[12px]">
                      <span className="font-black text-slate-700">Baseline</span>
                      <span className="font-black text-blue-600">{fmt(estimate.baselineValue)}</span>
                    </div>
                  </div>
                </div>

                {/* Renovation analysis */}
                {estimate.renovation && (
                  <div className="bg-white rounded-2xl p-5 shadow-sm border border-slate-100 space-y-3">
                    <div className="flex items-center justify-between">
                      <h2 className="text-sm font-black text-slate-700 uppercase tracking-tight flex items-center gap-2">
                        <Wrench className="w-4 h-4" /> Renovation Analysis
                      </h2>
                      <span className={`text-[10px] font-black px-2 py-0.5 rounded-full ${
                        estimate.renovation.overallCondition === 'Excellent' ? 'bg-emerald-100 text-emerald-700' :
                        estimate.renovation.overallCondition === 'Good'      ? 'bg-blue-100 text-blue-700'     :
                        estimate.renovation.overallCondition === 'Fair'      ? 'bg-amber-100 text-amber-700'   :
                                                                                'bg-rose-100 text-rose-700'
                      }`}>
                        {estimate.renovation.overallCondition}
                      </span>
                    </div>

                    {estimate.renovation.notes && (
                      <p className="text-[11px] text-slate-500 italic">{estimate.renovation.notes}</p>
                    )}

                    {estimate.renovation.items.length === 0 ? (
                      <div className="flex items-center gap-2 text-emerald-600 text-[11px] font-bold">
                        <CheckCircle className="w-4 h-4" /> Move-in ready — no significant renovation needed
                      </div>
                    ) : (
                      <div className="space-y-2">
                        {estimate.renovation.items.map((item, i) => (
                          <div key={i} className="flex items-center justify-between p-2 bg-slate-50 rounded-xl">
                            <div>
                              <div className="text-[11px] font-black text-slate-700">{item.area}</div>
                              <div className="text-[10px] text-slate-400">{item.condition}</div>
                            </div>
                            <div className="text-[11px] font-black text-rose-500">
                              -{fmt(item.estimatedCost)}
                            </div>
                          </div>
                        ))}
                        <div className="flex justify-between items-center pt-2 border-t border-slate-100 text-[12px]">
                          <span className="font-black text-slate-700">Total Renovation</span>
                          <span className="font-black text-rose-600">-{fmt(estimate.renovation.totalCost)}</span>
                        </div>
                      </div>
                    )}
                  </div>
                )}

                <div className="flex items-center gap-2 p-3 bg-slate-50 rounded-xl border border-slate-100">
                  <Info className="w-3.5 h-3.5 text-slate-400 flex-shrink-0" />
                  <p className="text-[10px] text-slate-400 leading-relaxed">
                    Estimate based on local market data. For a precise valuation, consult a licensed appraiser.
                  </p>
                </div>
              </>
            ) : (
              <div className="bg-white rounded-2xl p-8 shadow-sm border border-slate-100 flex flex-col items-center justify-center text-center gap-3">
                {estimate === null && !loading ? (
                  <>
                    <div className="w-12 h-12 bg-blue-50 rounded-2xl flex items-center justify-center">
                      <TrendingUp className="w-6 h-6 text-blue-400" />
                    </div>
                    <p className="font-black text-slate-600 text-sm">Fill in your home details</p>
                    <p className="text-[11px] text-slate-400">Optionally add photos for a renovation-adjusted estimate</p>
                  </>
                ) : (
                  <Loader2 className="w-8 h-8 text-blue-400 animate-spin" />
                )}
              </div>
            )}
          </div>
        </div>
        </div>
      )}
    </div>
  );
};

export default HomeValuePage;
