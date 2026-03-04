import React, { useState, useMemo, useCallback, useEffect } from 'react';
import {
  BarChart3, Menu, ShieldAlert, MessageSquare,
  LogOut, Mail, RotateCcw, Loader2, Home,
} from 'lucide-react';

import MarketMap from './components/MarketMap';
import StatsSidebar from './components/StatsSidebar';
import ChatWidget from './components/ChatWidget';
import SearchBar from './components/SearchBar';
import LoadingOverlay from './components/LoadingOverlay';
import HomeValuePage from './components/HomeValuePage';

import { useSearch } from './hooks/useSearch';
import { useMarketData } from './hooks/useMarketData';
import { reverseGeocode } from './services/geoService';
import { getCachedMarketData } from './services/marketService';
import { Coordinates, HierarchicalMarketData } from './types';

const AUTH_KEY = 'marketview_auth_token';
const LAST_LOCATION_KEY = 'marketview_last_location';

const App: React.FC = () => {
  // ── Auth ─────────────────────────────────────────────────────────────────
  const [isAuthenticated, setIsAuthenticated] = useState(false);
  const [isAuthLoading, setIsAuthLoading] = useState(true);
  const [keepSignedIn, setKeepSignedIn] = useState(true);
  const [authSpinner, setAuthSpinner] = useState(false);

  useEffect(() => {
    const token = localStorage.getItem(AUTH_KEY) || sessionStorage.getItem(AUTH_KEY);
    if (token) setIsAuthenticated(true);
    setIsAuthLoading(false);
  }, []);

  const handleLogin = (_method: string) => {
    setAuthSpinner(true);
    setTimeout(() => {
      const token = 'mvp_session_' + Math.random().toString(36).slice(2, 11);
      if (keepSignedIn) localStorage.setItem(AUTH_KEY, token);
      else sessionStorage.setItem(AUTH_KEY, token);
      setIsAuthenticated(true);
      setAuthSpinner(false);
    }, 1000);
  };

  const handleLogout = () => {
    localStorage.removeItem(AUTH_KEY);
    sessionStorage.removeItem(AUTH_KEY);
    setIsAuthenticated(false);
    setCurrentAreaNull();
  };

  // ── Search hook ───────────────────────────────────────────────────────────
  const {
    searchQuery, setSearchQuery,
    suggestions, searchHistory,
    showDropdown, setShowDropdown,
    loadHistory, saveToHistory,
  } = useSearch();

  // ── Market data hook ──────────────────────────────────────────────────────
  const {
    currentArea, loading, error,
    getLoadingMessage, performSearch, restoreArea, stopAnalysis, retryLast,
  } = useMarketData();

  // helper to satisfy TS (currentArea setter lives inside the hook)
  const setCurrentAreaNull = useCallback(() => {
    // trigger a search with empty state – hook handles null internally
    // we just reset local UI state
    setSidebarOpen(false);
  }, []);

  // ── UI state ──────────────────────────────────────────────────────────────
  const [sidebarOpen, setSidebarOpen] = useState(true);
  const [isInitializing, setIsInitializing] = useState(true); // show skeleton until first data arrives
  const [propertyTypeFilter, setPropertyTypeFilter] = useState('All');
  const [activePropertyId, setActivePropertyId] = useState<string | null>(null);
  const [isChatOpen, setIsChatOpen] = useState(false);
  const [mapCenter, setMapCenter] = useState<Coordinates>({ lat: 37.7749, lng: -122.4194 });
  const [page, setPage] = useState<'map' | 'home-value'>('map');

  // ── Init on auth ──────────────────────────────────────────────────────────
  useEffect(() => {
    if (!isAuthenticated) return;
    loadHistory();

    // Try instant restore from cache (synchronous — no loading flash)
    try {
      const raw = localStorage.getItem(LAST_LOCATION_KEY);
      if (raw) {
        const { query, coords } = JSON.parse(raw) as { query: string; coords: Coordinates };
        const cached = getCachedMarketData(query);
        if (cached) {
          restoreArea(cached, coords);
          setSearchQuery(query);
          setMapCenter(coords);
          setIsInitializing(false);
          return; // data is ready — no search needed
        }
        // Cache expired — run full search (sidebar shows skeleton)
        setIsInitializing(false);
        doSearch(query, coords);
        return;
      }
    } catch {}

    // No saved location — try geolocation
    setIsInitializing(false);
    useMyLocation();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isAuthenticated]);

  // ── Stable sidebar/chat callbacks so children don't re-render needlessly ──
  const handleSidebarClose   = useCallback(() => setSidebarOpen(false), []);
  const handleSelectProperty = useCallback((id: string | null) => setActivePropertyId(id), []);
  const handleChatClose      = useCallback(() => setIsChatOpen(false), []);

  // ── Search helpers ────────────────────────────────────────────────────────
  const doSearch = useCallback((query: string, coords?: Coordinates) => {
    setActivePropertyId(null);
    setShowDropdown(false);
    performSearch(
      query,
      coords,
      // onSuccess — fires after AI analysis; opens sidebar with data
      (displayQuery: string, resolvedCoords: Coordinates) => {
        setSearchQuery(displayQuery);
        setMapCenter(resolvedCoords);
        saveToHistory(displayQuery);
        setSidebarOpen(true);
        // Persist location so next session restores instantly from cache
        try {
          localStorage.setItem(LAST_LOCATION_KEY, JSON.stringify({ query: displayQuery, coords: resolvedCoords }));
        } catch {}
      },
      // onGeocode — fires immediately after geocoding (~100 ms); moves map right away
      (resolvedCoords: Coordinates, displayQuery: string) => {
        setMapCenter(resolvedCoords);
        setSearchQuery(displayQuery);
      },
    );
  }, [performSearch, saveToHistory, setSearchQuery, setShowDropdown]);

  const useMyLocation = useCallback(() => {
    if (!('geolocation' in navigator)) return;
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        const coords = { lat: pos.coords.latitude, lng: pos.coords.longitude };
        // get a display name then search
        reverseGeocode(coords.lat, coords.lng)
          .then(name => doSearch(name || 'Current Location', coords))
          .catch(() => doSearch('Current Location', coords));
      },
      () => { /* silently ignore if denied */ },
    );
  }, [doSearch]);

  const handleMapClick = useCallback((lat: number, lng: number) => {
    if (!Number.isFinite(lat) || !Number.isFinite(lng)) return;
    doSearch(`${lat.toFixed(6)}, ${lng.toFixed(6)}`, { lat, lng });
  }, [doSearch]);

  // ── Filtered data for property-type filter ────────────────────────────────
  const filteredData = useMemo((): HierarchicalMarketData | null => {
    if (!currentArea) return null;
    if (propertyTypeFilter === 'All') return currentArea.stats;
    const filter = (list: any[]) => list.filter(p => p.propertyType === propertyTypeFilter);
    return {
      ...currentArea.stats,
      neighborhood: {
        ...currentArea.stats.neighborhood,
        recentSales: filter(currentArea.stats.neighborhood.recentSales),
        activeListings: filter(currentArea.stats.neighborhood.activeListings),
      },
    } as HierarchicalMarketData;
  }, [currentArea, propertyTypeFilter]);

  // ── Render guards ─────────────────────────────────────────────────────────
  if (isAuthLoading) {
    return (
      <div className="h-screen w-screen bg-slate-900 flex items-center justify-center">
        <Loader2 className="w-12 h-12 text-blue-500 animate-spin" />
      </div>
    );
  }

  if (!isAuthenticated) {
    return (
      <div className="h-screen w-screen bg-slate-950 flex items-center justify-center p-4 relative overflow-hidden">
        <div className="absolute top-[-10%] left-[-10%] w-[40%] h-[40%] bg-blue-600/20 rounded-full blur-[120px]" />
        <div className="max-w-md w-full relative z-10">
          <div className="bg-white/10 backdrop-blur-2xl border border-white/10 rounded-[2.5rem] p-10 text-center">
            <div className="w-20 h-20 bg-blue-600 rounded-3xl mx-auto flex items-center justify-center text-white mb-6">
              <BarChart3 className="w-10 h-10" />
            </div>
            <h1 className="text-3xl font-black text-white mb-2">
              MarketView <span className="text-blue-500">Pro</span>
            </h1>
            <p className="text-slate-400 mb-8">Intelligence-driven real estate analytics.</p>
            <div className="space-y-4">
              <button
                onClick={() => handleLogin('Google')}
                disabled={authSpinner}
                className="w-full h-14 bg-white text-slate-900 rounded-2xl font-bold flex items-center justify-center gap-3 disabled:opacity-60"
              >
                {authSpinner
                  ? <Loader2 className="w-5 h-5 animate-spin" />
                  : <img src="https://www.gstatic.com/images/branding/product/1x/gsa_512dp.png" className="w-6 h-6" alt="" />
                }
                Continue with Google
              </button>
              <button
                onClick={() => handleLogin('Email')}
                disabled={authSpinner}
                className="w-full h-14 bg-slate-800 text-white rounded-2xl font-bold flex items-center justify-center gap-3 disabled:opacity-60"
              >
                <Mail className="w-5 h-5" /> Continue with Email
              </button>
              <label className="flex items-center justify-center gap-2 text-sm text-slate-400 cursor-pointer">
                <input
                  type="checkbox"
                  checked={keepSignedIn}
                  onChange={(e: React.ChangeEvent<HTMLInputElement>) => setKeepSignedIn(e.target.checked)}
                  className="w-4 h-4 accent-blue-600"
                />
                Keep me signed in
              </label>
            </div>
          </div>
        </div>
      </div>
    );
  }

  // ── Main app ──────────────────────────────────────────────────────────────
  return (
    <div className="flex flex-col h-screen bg-slate-50 overflow-hidden relative">
      {/* Header */}
      <header className="h-16 bg-white border-b border-slate-200 flex items-center px-4 gap-4 z-[2000]">
        {/* Logo */}
        <div className="flex items-center gap-2 flex-shrink-0">
          <div className="w-10 h-10 bg-blue-600 rounded-xl flex items-center justify-center text-white">
            <BarChart3 className="w-6 h-6" />
          </div>
          <h1 className="text-xl font-black text-slate-800 hidden sm:block">MarketView</h1>
        </div>

        {/* Search */}
        <SearchBar
          searchQuery={searchQuery}
          onQueryChange={setSearchQuery}
          onSearch={doSearch}
          onLocate={useMyLocation}
          suggestions={suggestions}
          searchHistory={searchHistory}
          showDropdown={showDropdown}
          setShowDropdown={setShowDropdown}
        />

        {/* Actions */}
        <div className="flex items-center gap-1 flex-shrink-0 ml-auto">
          <button
            onClick={() => setPage('home-value')}
            className="flex items-center gap-1.5 px-3 py-1.5 bg-blue-600 hover:bg-blue-700 text-white text-[11px] font-black rounded-lg transition-colors uppercase tracking-tight"
            title="Home Value Estimator"
          >
            <Home className="w-3.5 h-3.5" />
            <span className="hidden sm:inline">My Home Value</span>
          </button>
          <button
            onClick={() => setIsChatOpen((v: boolean) => !v)}
            className="p-2 hover:bg-slate-100 rounded-lg"
            title="Area Chat"
          >
            <MessageSquare className="w-5 h-5" />
          </button>
          <button
            onClick={() => setSidebarOpen(true)}
            className="p-2 hover:bg-slate-100 rounded-lg text-slate-600"
            title="Open sidebar"
          >
            <Menu className="w-5 h-5" />
          </button>
          <button
            onClick={handleLogout}
            className="p-2 hover:bg-rose-50 text-slate-400 hover:text-rose-600 rounded-lg"
            title="Sign out"
          >
            <LogOut className="w-5 h-5" />
          </button>
        </div>
      </header>

      {/* Body */}
      <main className="flex-1 flex flex-col md:flex-row relative overflow-hidden">
        {/* Map */}
        <div className={`relative ${sidebarOpen ? 'h-1/2' : 'h-full'} md:h-full flex-1`}>
          <MarketMap
            coordinates={mapCenter}
            stats={filteredData?.neighborhood ?? null}
            sidebarOpen={sidebarOpen}
            onSelectProperty={setActivePropertyId}
            onMapClick={handleMapClick}
            onInquiry={() => {}}
            activePropertyId={activePropertyId}
          />

          {loading && (
            <LoadingOverlay message={getLoadingMessage()} onStop={stopAnalysis} />
          )}

          {error && (
            <div className="absolute bottom-4 left-1/2 -translate-x-1/2 z-[3000] bg-white border border-rose-100 shadow-xl rounded-2xl p-4 flex items-center gap-4 max-w-sm">
              <ShieldAlert className="w-5 h-5 text-rose-500 flex-shrink-0" />
              <p className="text-xs font-bold text-slate-700 flex-1">{error}</p>
              <button onClick={retryLast} className="p-2 bg-slate-900 text-white rounded-lg flex-shrink-0" title="Retry">
                <RotateCcw className="w-3.5 h-3.5" />
              </button>
            </div>
          )}
        </div>

        {/* Sidebar */}
        <aside
          className={[
            'relative overflow-y-auto transition-all duration-300 ease-in-out z-[100] bg-white border-slate-200 flex-shrink-0',
            sidebarOpen ? 'h-1/2 border-t md:w-[440px] md:border-l md:border-t-0 md:h-full' : 'h-0 md:w-0 md:h-full',
          ].join(' ')}
        >
          <StatsSidebar
            data={filteredData}
            loading={loading || isInitializing}
            selectedType={propertyTypeFilter}
            onTypeChange={setPropertyTypeFilter}
            activePropertyId={activePropertyId}
            onClose={handleSidebarClose}
            onSelectProperty={handleSelectProperty}
          />
        </aside>
      </main>

      {/* Chat overlay */}
      {isChatOpen && (
        <ChatWidget
          onClose={handleChatClose}
          locationName={currentArea?.stats.neighborhood.locationName ?? null}
        />
      )}

      {/* Home Value page — overlay keeps the map mounted so it never goes blank */}
      {page === 'home-value' && (
        <div className="absolute inset-0 z-[3000]">
          <HomeValuePage
            marketData={currentArea?.stats ?? null}
            locationName={searchQuery || 'Your Location'}
            onBack={() => setPage('map')}
          />
        </div>
      )}
    </div>
  );
};

export default App;
