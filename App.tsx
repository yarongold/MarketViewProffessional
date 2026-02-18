
import React, { useState, useMemo, useCallback, useEffect, useRef } from 'react';
import { Search, BarChart3, Menu, X, LocateFixed, ShieldAlert, Globe, MapPin, CheckCircle2, RotateCcw, Clock, Star, Loader2, LogOut, Lock, ShieldCheck, Mail, MessageSquare, Info, Key, StopCircle } from 'lucide-react';
import MarketMap from './components/MarketMap';
import StatsSidebar from './components/StatsSidebar';
import ChatWidget from './components/ChatWidget';
import { fetchMarketData, geocode, getLocationSuggestions, reverseGeocode } from './services/geminiService';
import { AreaData, Coordinates, HierarchicalMarketData } from './types';

const HISTORY_KEY = 'marketview_search_history';
const SAVED_KEY = 'marketview_saved_searches';
const LAST_QUERY_KEY = 'marketview_last_query';
const AUTH_KEY = 'marketview_auth_token';
const MAX_HISTORY = 6;

type LoadingStage = 'idle' | 'geocoding' | 'searching' | 'analyzing' | 'structuring' | 'verifying_api_key';

const App: React.FC = () => {
  const [isAuthenticated, setIsAuthenticated] = useState<boolean>(false);
  const [isAuthLoading, setIsAuthLoading] = useState<boolean>(true);
  const [keepSignedIn, setKeepSignedIn] = useState<boolean>(true);

  const [searchQuery, setSearchQuery] = useState('');
  const [suggestions, setSuggestions] = useState<string[]>([]);
  const [searchHistory, setSearchHistory] = useState<string[]>([]);
  const [savedSearches, setSavedSearches] = useState<string[]>([]);
  const [showDropdown, setShowDropdown] = useState(false);
  const [currentArea, setCurrentArea] = useState<AreaData | null>(null);
  const [loading, setLoading] = useState(false);
  const [loadingStage, setLoadingStage] = useState<LoadingStage>('idle');
  const [error, setError] = useState<string | null>(null);
  const [sidebarOpen, setSidebarOpen] = useState(true); // Default to OPEN (true)
  const [propertyTypeFilter, setPropertyTypeFilter] = useState('All');
  const [activePropertyId, setActivePropertyId] = useState<string | null>(null);
  const [toast, setToast] = useState<{ message: string; type: 'success' | 'info' } | null>(null);
  const [isChatOpen, setIsChatOpen] = useState(false);
  const [showApiKeyPrompt, setShowApiKeyPrompt] = useState(false);

  const [mapCenter, setMapCenter] = useState<Coordinates>({ lat: 37.7749, lng: -122.4194 });
  const searchRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const debounceTimer = useRef<any>(null);
  const lastApiCallFunctionRef = useRef<(() => Promise<void>) | null>(null);

  // Removed useEffect for initial sidebar state based on screen size, as per new requirements.
  // Sidebar is now true by default and controlled by buttons.

  useEffect(() => {
    const token = localStorage.getItem(AUTH_KEY) || sessionStorage.getItem(AUTH_KEY);
    if (token) setIsAuthenticated(true);
    setIsAuthLoading(false);
  }, []);

  const handleLogin = (method: string) => {
    setLoading(true);
    setTimeout(() => {
      const dummyToken = 'mvp_session_' + Math.random().toString(36).substr(2, 9);
      if (keepSignedIn) localStorage.setItem(AUTH_KEY, dummyToken);
      else sessionStorage.setItem(AUTH_KEY, dummyToken);
      setIsAuthenticated(true);
      setLoading(false);
      setToast({ message: `Successfully signed in via ${method}`, type: 'success' });
      setTimeout(() => setToast(null), 3000);
    }, 1200);
  };

  const handleLogout = () => {
    localStorage.removeItem(AUTH_KEY);
    sessionStorage.removeItem(AUTH_KEY);
    setIsAuthenticated(false);
    setCurrentArea(null);
  };

  const isCoordinateString = (str: string) => {
    return /^[-+]?([1-8]?\d(\.\d+)?|90(\.0+)?),\s*[-+]?(180(\.0+)?|((1[0-7]\d)|([1-9]?\d))(\.\d+)?)$/.test(str.trim());
  };

  const getLoadingMessage = () => {
    switch (loadingStage) {
      case 'geocoding': return "Resolving coordinates...";
      case 'searching': return "Fetching market records...";
      case 'analyzing': return "Crunching trends...";
      case 'structuring': return "Structuring data...";
      case 'verifying_api_key': return "Checking access...";
      default: return "Analyzing Market...";
    }
  };

  const handleApiError = useCallback((err: any) => {
    console.error("API Error Captured:", JSON.stringify(err, null, 2));
    
    // Normalize detection logic for terminal errors
    const msg = String(err?.message || err?.error?.message || "").toUpperCase();
    const rawStatus = err?.status || err?.error?.code || (err?.response?.status);
    const status = rawStatus ? parseInt(String(rawStatus), 10) : null;

    // Detect terminal Quota or Key errors from structure provided in logs
    const isQuotaExhausted = status === 429 || msg.includes('RESOURCE_EXHAUSTED') || msg.includes('QUOTA');
    const isKeyTerminal = status === 400 || status === 401 || status === 403 || 
                         msg.includes('API KEY EXPIRED') || 
                         msg.includes('INVALID_ARGUMENT') || 
                         msg.includes('EXPIRED') ||
                         msg.includes('REQUESTED ENTITY WAS NOT FOUND') || 
                         msg.includes('NOT FOUND') ||
                         msg.includes('API_KEY_INVALID');

    if (isQuotaExhausted) {
      setError("Quota limit reached. Please switch to a paid API key.");
      setShowApiKeyPrompt(true);
      setLoading(false);
      return;
    } 
    
    if (isKeyTerminal) {
      setError("API Key issue (expired or invalid). Please renew your selection.");
      setShowApiKeyPrompt(true);
      setLoading(false);
      return;
    }

    setError("Analysis failed. Try checking your connection or re-entering the location.");
    setLoading(false);
  }, []);

  const saveToHistory = useCallback((query: string) => {
    if (isCoordinateString(query) || query === 'Analyzing location...') return;
    localStorage.setItem(LAST_QUERY_KEY, query);
    setSearchHistory(prev => {
      const filtered = prev.filter(item => item.toLowerCase() !== query.toLowerCase());
      const updated = [query, ...filtered].slice(0, MAX_HISTORY);
      localStorage.setItem(HISTORY_KEY, JSON.stringify(updated));
      return updated;
    });
  }, []);

  const performSearch = useCallback(async (query: string, initialCoords?: Coordinates) => {
    if (!query.trim()) return;
    setActivePropertyId(null);
    setShowDropdown(false);
    setLoading(true);
    setLoadingStage('geocoding');
    setError(null);
    lastApiCallFunctionRef.current = () => performSearch(query, initialCoords);

    try {
      // Check initially for a key
      if (window.aistudio && !(await window.aistudio.hasSelectedApiKey())) {
        setShowApiKeyPrompt(true);
        setLoading(false);
        return; 
      }

      let resolvedCoords: Coordinates;
      if (initialCoords) {
        resolvedCoords = initialCoords;
      } else if (isCoordinateString(query)) {
        const parts = query.split(',').map(s => parseFloat(s.trim()));
        resolvedCoords = { lat: parts[0], lng: parts[1] };
      } else {
        resolvedCoords = await geocode(query);
      }

      let displayQuery = query;
      if (isCoordinateString(query) || query.startsWith('Current Location')) {
        displayQuery = await reverseGeocode(resolvedCoords.lat, resolvedCoords.lng) || query;
      }

      setMapCenter(resolvedCoords);
      setSearchQuery(displayQuery);
      
      setLoadingStage('searching');
      const stats = await fetchMarketData(displayQuery);
      const areaData = { stats, coordinates: resolvedCoords };
      
      setCurrentArea(areaData);
      saveToHistory(displayQuery);
      setSidebarOpen(true); // Ensure sidebar is open after a successful search
    } catch (err: any) {
      handleApiError(err);
    } finally {
      setLoading(false);
      setLoadingStage('idle');
    }
  }, [saveToHistory, handleApiError]);

  const handleMapClick = useCallback(async (lat: number, lng: number) => {
    if (!Number.isFinite(lat) || !Number.isFinite(lng)) return;
    performSearch(`${lat.toFixed(6)}, ${lng.toFixed(6)}`, { lat, lng }); 
  }, [performSearch]);

  const useMyLocation = useCallback(async () => {
    if ("geolocation" in navigator) {
      setLoading(true);
      setLoadingStage('geocoding');
      try {
        if (window.aistudio && !(await window.aistudio.hasSelectedApiKey())) {
          setShowApiKeyPrompt(true);
          setLoading(false);
          return;
        }
        navigator.geolocation.getCurrentPosition(async (pos) => {
          performSearch(`Current Location`, { lat: pos.coords.latitude, lng: pos.coords.longitude });
        }, () => {
          setLoading(false);
          setError("Location access denied.");
        });
      } catch (err: any) {
        handleApiError(err);
      }
    }
  }, [performSearch, handleApiError]);

  const handleStopAnalysis = useCallback(() => {
    setLoading(false);
    setLoadingStage('idle');
    setError(null);
    lastApiCallFunctionRef.current = null; // Clear any pending retry
    if (debounceTimer.current) {
      clearTimeout(debounceTimer.current); // Clear any pending search suggestions
      debounceTimer.current = null;
    }
  }, []);

  useEffect(() => {
    if (!isAuthenticated) return;
    const hist = localStorage.getItem(HISTORY_KEY);
    const saved = localStorage.getItem(SAVED_KEY);
    const last = localStorage.getItem(LAST_QUERY_KEY);
    if (hist) try { setSearchHistory(JSON.parse(hist)); } catch {}
    if (saved) try { setSavedSearches(JSON.parse(saved)); } catch {}
    if (last) performSearch(last);
    else useMyLocation();
  }, [isAuthenticated, performSearch, useMyLocation]); // Added performSearch and useMyLocation to dependencies

  useEffect(() => {
    if (searchQuery.length > 2 && !loading) {
      if (debounceTimer.current) clearTimeout(debounceTimer.current);
      debounceTimer.current = setTimeout(async () => {
        try {
          const results = await getLocationSuggestions(searchQuery);
          setSuggestions(results);
        } catch (err: any) {
          // Failure here is non-critical for suggestions
        }
      }, 500);
    } else {
      setSuggestions([]);
    }
  }, [searchQuery, loading]);

  useEffect(() => {
    const handleClick = (e: MouseEvent) => {
      if (searchRef.current && !searchRef.current.contains(e.target as Node)) setShowDropdown(false);
    };
    document.addEventListener('mousedown', handleClick);
    return () => document.removeEventListener('mousedown', handleClick);
  }, []);

  const filteredData = useMemo(() => {
    if (!currentArea) return null;
    if (propertyTypeFilter === 'All') return currentArea.stats;
    const stats = currentArea.stats;
    const filter = (list: any[]) => list.filter(s => s.propertyType === propertyTypeFilter);
    return {
      ...stats,
      neighborhood: {
        ...stats.neighborhood,
        recentSales: filter(stats.neighborhood.recentSales),
        activeListings: filter(stats.neighborhood.activeListings)
      }
    } as HierarchicalMarketData;
  }, [currentArea, propertyTypeFilter]);

  const handleApiKeySelection = async () => {
    if (window.aistudio) {
      setLoading(true);
      try {
        await window.aistudio.openSelectKey();
        setShowApiKeyPrompt(false);
        setError(null);
        // resume operation immediately assuming selection was successful per guidelines
        if (lastApiCallFunctionRef.current) lastApiCallFunctionRef.current();
        else useMyLocation();
      } catch (e) {
        setError("Key selection update failed.");
      } finally {
        setLoading(false);
      }
    }
  };

  if (isAuthLoading) return <div className="h-screen w-screen bg-slate-900 flex items-center justify-center"><Loader2 className="w-12 h-12 text-blue-500 animate-spin" /></div>;

  if (!isAuthenticated) return (
    <div className="h-screen w-screen bg-slate-950 flex items-center justify-center p-4 relative overflow-hidden">
      <div className="absolute top-[-10%] left-[-10%] w-[40%] h-[40%] bg-blue-600/20 rounded-full blur-[120px]"></div>
      <div className="max-w-md w-full relative z-10">
        <div className="bg-white/10 backdrop-blur-2xl border border-white/10 rounded-[2.5rem] p-10 text-center">
          <div className="w-20 h-20 bg-blue-600 rounded-3xl mx-auto flex items-center justify-center text-white mb-6"><BarChart3 className="w-10 h-10" /></div>
          <h1 className="text-3xl font-black text-white mb-2">MarketView <span className="text-blue-500">Pro</span></h1>
          <p className="text-slate-400 mb-8">Intelligence-driven real estate analytics.</p>
          <div className="space-y-4">
            <button onClick={() => handleLogin('Google')} className="w-full h-14 bg-white text-slate-900 rounded-2xl font-bold flex items-center justify-center gap-3"><img src="https://www.gstatic.com/images/branding/product/1x/gsa_512dp.png" className="w-6 h-6" alt="G" />Continue with Google</button>
            <button onClick={() => handleLogin('Microsoft')} className="w-full h-14 bg-slate-800 text-white rounded-2xl font-bold flex items-center justify-center gap-3"><Mail className="w-5 h-5" />Continue with Email</button>
          </div>
        </div>
      </div>
    </div>
  );

  return (
    <div className="flex flex-col h-screen bg-slate-50 overflow-hidden">
      <header className="h-16 bg-white border-b border-slate-200 flex items-center px-4 z-[2000]">
        <div className="flex items-center gap-2 mr-6"><div className="w-10 h-10 bg-blue-600 rounded-xl flex items-center justify-center text-white"><BarChart3 className="w-6 h-6" /></div><h1 className="text-xl font-black text-slate-800 hidden sm:block">MarketView</h1></div>
        <div ref={searchRef} className="flex-1 max-w-2xl relative">
          <form onSubmit={(e) => { e.preventDefault(); performSearch(searchQuery); }} className="relative">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400" />
            <input type="text" placeholder="Location..." className="w-full pl-9 pr-24 py-2 bg-slate-100 border-transparent rounded-xl outline-none text-sm" value={searchQuery} onFocus={() => setShowDropdown(true)} onChange={(e) => setSearchQuery(e.target.value)} />
            <div className="absolute right-2 top-1/2 -translate-y-1/2 flex gap-1"><button type="button" onClick={useMyLocation} className="p-1.5 text-slate-400 hover:text-blue-600"><LocateFixed className="w-4 h-4" /></button></div>
          </form>
          {showDropdown && (suggestions.length > 0 || searchHistory.length > 0) && (
            <div className="absolute top-full left-0 right-0 mt-2 bg-white rounded-2xl shadow-2xl border p-2 z-[3000]">
              {suggestions.map((s, i) => <button key={i} onClick={() => performSearch(s)} className="w-full text-left px-3 py-2 hover:bg-blue-50 flex items-center gap-3 rounded-xl transition-colors"><MapPin className="w-3.5 h-3.5 text-blue-400" /><span className="text-sm font-bold">{s}</span></button>)}
              {searchHistory.map((s, i) => <button key={i} onClick={() => performSearch(s)} className="w-full text-left px-3 py-2 hover:bg-slate-50 flex items-center gap-3 rounded-xl text-slate-400"><Clock className="w-3.5 h-3.5" /><span className="text-sm">{s}</span></button>)}
            </div>
          )}
        </div>
        <div className="flex items-center gap-2 ml-4">
          <button onClick={() => setShowApiKeyPrompt(true)} className="p-2 hover:bg-slate-100 rounded-lg text-blue-600" title="Switch API Key">
            <Key className="w-5 h-5" />
          </button>
          <button onClick={() => setIsChatOpen(!isChatOpen)} className="p-2 hover:bg-slate-100 rounded-lg"><MessageSquare className="w-5 h-5" /></button>
          {/* Menu button to reopen sidebar, always visible in header */}
          <button onClick={() => setSidebarOpen(true)} className="p-2 hover:bg-slate-100 rounded-lg text-slate-600">
            <Menu className="w-5 h-5" />
          </button>
          <button onClick={handleLogout} className="p-2 hover:bg-rose-50 text-slate-400 hover:text-rose-600 rounded-lg"><LogOut className="w-5 h-5" /></button>
        </div>
      </header>

      <main className="flex-1 flex flex-col md:flex-row relative"> {/* Stack vertically on mobile, side-by-side on desktop */}
        {/* Map takes 1/2 height or full height on mobile based on sidebar, full height on desktop */}
        <div className={`relative ${sidebarOpen ? 'h-1/2' : 'h-full'} md:h-full flex-1`}> 
          <MarketMap coordinates={mapCenter} stats={filteredData?.neighborhood || null} sidebarOpen={sidebarOpen} onSelectProperty={setActivePropertyId} onMapClick={handleMapClick} onInquiry={() => {}} activePropertyId={activePropertyId} />
          {loading && (
            <div className="absolute inset-0 bg-white/40 backdrop-blur-[2px] z-[2500] flex items-center justify-center p-4">
              <div className="bg-white p-8 rounded-[2rem] shadow-2xl flex flex-col items-center gap-4 text-center">
                <Loader2 className="w-12 h-12 text-blue-600 animate-spin" />
                <h3 className="text-xs font-black uppercase tracking-widest text-blue-600">{getLoadingMessage()}</h3>
                <button 
                  onClick={handleStopAnalysis} 
                  className="mt-4 px-6 py-3 bg-rose-600 text-white rounded-xl font-bold flex items-center justify-center gap-2 hover:bg-rose-700 transition-colors shadow-md"
                >
                  <StopCircle className="w-5 h-5" />
                  Stop Analysis
                </button>
              </div>
            </div>
          )}
          {error && !showApiKeyPrompt && (
            <div className="absolute bottom-4 left-1/2 -translate-x-1/2 z-[3000] bg-white border border-rose-100 shadow-xl rounded-2xl p-4 flex items-center gap-4">
              <ShieldAlert className="w-5 h-5 text-rose-500" />
              <p className="text-xs font-bold text-slate-700">{error}</p>
              <button onClick={() => lastApiCallFunctionRef.current?.()} className="p-2 bg-slate-900 text-white rounded-lg"><RotateCcw className="w-3.5 h-3.5" /></button>
            </div>
          )}
        </div>
        
        {/* Stats Sidebar */}
        <aside className={`
          relative overflow-y-auto transition-all duration-300 ease-in-out z-[100]
          ${sidebarOpen ? 'h-1/2 border-t' : 'h-0'} /* Mobile: 1/2 height when open, 0 when closed */
          md:${sidebarOpen ? 'w-[440px] border-l h-full' : 'w-0 h-full'} /* Desktop: 440px width when open, 0 when closed */
          bg-white border-slate-200 flex-shrink-0
        `}>
          <StatsSidebar 
            data={filteredData} 
            loading={loading} 
            selectedType={propertyTypeFilter} 
            onTypeChange={setPropertyTypeFilter} 
            activePropertyId={activePropertyId} 
            onClose={() => setSidebarOpen(false)} 
            onSelectProperty={setActivePropertyId} // Pass setActivePropertyId to StatsSidebar
          />
        </aside>
      </main>

      {isChatOpen && <ChatWidget onClose={() => setIsChatOpen(false)} locationName={currentArea?.stats.neighborhood.locationName || null} />}

      {showApiKeyPrompt && (
        <div className="fixed inset-0 bg-black/60 z-[6000] flex items-center justify-center p-4">
          <div className="bg-white rounded-3xl p-8 max-w-md w-full text-center space-y-6 animate-in zoom-in duration-300">
            <Info className="w-12 h-12 text-blue-600 mx-auto" />
            <h3 className="text-xl font-black text-slate-800">API Access Required</h3>
            <p className="text-sm text-slate-600">Your current API Key has encountered a terminal issue (Quota exceeded or Expired). Please select a key from a <strong>paid</strong> Google Cloud Project to continue using analytics.</p>
            <button onClick={handleApiKeySelection} className="w-full bg-blue-600 hover:bg-blue-700 text-white font-bold py-3 rounded-xl transition-all shadow-lg flex items-center justify-center gap-2">
              <Key className="w-4 h-4" />
              Select Paid API Key
            </button>
            <a href="https://ai.google.dev/gemini-api/docs/billing" target="_blank" rel="noreferrer" className="text-xs font-black text-blue-500 hover:underline uppercase tracking-widest block">Billing Help</a>
            <button onClick={() => { setShowApiKeyPrompt(false); setLoading(false); }} className="text-xs font-bold text-slate-500">Cancel</button>
          </div>
        </div>
      )}
    </div>
  );
};

export default App;
    