
import React, { useEffect, useRef, memo } from 'react';
import { Coordinates, MarketStats } from '../types';

interface MarketMapProps {
  coordinates: Coordinates;
  stats: MarketStats | null;
  sidebarOpen: boolean;
  onSelectProperty: (id: string) => void;
  onMapClick: (lat: number, lng: number) => void;
  onInquiry: (type: 'buy' | 'sell', address: string) => void;
  activePropertyId?: string | null;
}

// Stored per marker so we can swap icons without rebuilding
interface MarkerItemData {
  priceStr: string;
  isSale: boolean;
}

const MarketMap: React.FC<MarketMapProps> = memo(({
  coordinates, stats, sidebarOpen,
  onSelectProperty, onInquiry, activePropertyId, onMapClick,
}) => {
  const mapContainerRef = useRef<HTMLDivElement>(null);
  const mapRef = useRef<any>(null);
  const mainMarkerRef = useRef<any>(null);
  const clusterGroupRef = useRef<any>(null);
  const markersRef = useRef<Map<string, any>>(new Map());
  const currentOpenPopupRef = useRef<any>(null);
  // Stores price/type info per marker so we can setIcon without rebuilding
  const itemDataRef = useRef<Map<string, MarkerItemData>>(new Map());
  // Tracks the previously active marker id so we can restore its icon
  const prevActiveIdRef = useRef<string | null>(null);

  const L = (window as any).L;

  const getSafeCoords = (coords: Coordinates | undefined | null): [number, number] => {
    if (coords && Number.isFinite(coords.lat) && Number.isFinite(coords.lng)) {
      return [coords.lat, coords.lng];
    }
    return [37.7749, -122.4194];
  };

  // ── Map initialisation (runs once) ──────────────────────────────────────
  useEffect(() => {
    if (!mapContainerRef.current || mapRef.current || !L) return;

    try {
      const [lat, lng] = getSafeCoords(coordinates);

      mapRef.current = L.map(mapContainerRef.current, {
        zoomControl: false,
        scrollWheelZoom: true,
        fadeAnimation: true,
        markerZoomAnimation: true,
      }).setView([lat, lng], 13);

      L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
        attribution: '&copy; OpenStreetMap',
        maxZoom: 19,
      }).addTo(mapRef.current);

      L.control.zoom({ position: 'bottomright' }).addTo(mapRef.current);

      clusterGroupRef.current = L.markerClusterGroup({
        showCoverageOnHover: false,
        zoomToBoundsOnClick: true,
        maxClusterRadius: 50,
        iconCreateFunction: (cluster: any) => {
          const count = cluster.getChildCount();
          const size = count < 10 ? 'small-cluster' : count < 50 ? 'medium-cluster' : 'large-cluster';
          return L.divIcon({
            html: `<div class="custom-cluster-icon ${size}"><span>${count}</span></div>`,
            className: 'cluster-wrapper',
            iconSize: [40, 40],
          });
        },
      });
      mapRef.current.addLayer(clusterGroupRef.current);

      mapRef.current.on('click', (e: any) => {
        if (!e.latlng) return;
        const target = e.originalEvent.target as HTMLElement;
        if (target.closest('.leaflet-marker-icon') || target.closest('.leaflet-popup') || target.closest('.cluster-wrapper')) {
          onSelectProperty(null);
          return;
        }
        const lat = Number(e.latlng.lat);
        const lng = Number(e.latlng.lng);
        if (Number.isFinite(lat) && Number.isFinite(lng)) onMapClick(lat, lng);
        onSelectProperty(null);
      });

      const handlePopupActions = (e: MouseEvent) => {
        const target = e.target as HTMLElement;
        const id = target.getAttribute('data-id');
        const address = target.getAttribute('data-address');
        if (target.classList.contains('view-details-trigger') && id) onSelectProperty(id);
        else if (target.classList.contains('buy-trigger') && address) onInquiry('buy', address);
        else if (target.classList.contains('sell-trigger') && address) onInquiry('sell', address);
      };

      mapContainerRef.current.addEventListener('click', handlePopupActions);
      return () => mapContainerRef.current?.removeEventListener('click', handlePopupActions);
    } catch (err) {
      console.error('Map startup failed:', err);
    }
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  // ── Resize on sidebar toggle ─────────────────────────────────────────────
  useEffect(() => {
    if (!mapRef.current) return;
    const timer = setTimeout(() => {
      try { mapRef.current.invalidateSize({ animate: true }); } catch {}
    }, 400);
    return () => clearTimeout(timer);
  }, [sidebarOpen]);

  // ── Rebuild markers when data changes (NOT when selection changes) ────────
  useEffect(() => {
    if (!mapRef.current || !clusterGroupRef.current || !L) return;

    markersRef.current.clear();
    itemDataRef.current.clear();
    clusterGroupRef.current.clearLayers();

    try {
      const [lat, lng] = getSafeCoords(coordinates);
      if (Number.isFinite(lat) && Number.isFinite(lng)) {
        mapRef.current.flyTo([lat, lng], mapRef.current.getZoom(), { animate: true, duration: 1.5 });
        if (mainMarkerRef.current) mapRef.current.removeLayer(mainMarkerRef.current);
        mainMarkerRef.current = L.circleMarker([lat, lng], {
          radius: 12, fillColor: '#2563eb', color: '#fff',
          weight: 4, opacity: 1, fillOpacity: 1, className: 'pulse-marker',
        }).addTo(mapRef.current);
      }

      const dataItems = [
        ...(stats?.recentSales || []).map(s => ({ ...s, isSale: true })),
        ...(stats?.activeListings || []).map(l => ({ ...l, isSale: false })),
      ];

      const markers: any[] = [];
      dataItems.forEach(item => {
        const iLat = Number(item.lat);
        const iLng = Number(item.lng);
        if (!Number.isFinite(iLat) || !Number.isFinite(iLng)) {
          console.error(`MarketMap: skipping '${item.address}' — invalid coords`);
          return;
        }

        const id = `${item.isSale ? 'sale' : 'listing'}-${item.address.replace(/\s+/g, '-')}`;
        const priceValue = item.price || 0;
        const priceStr = priceValue >= 1_000_000
          ? (priceValue / 1_000_000).toFixed(1) + 'M'
          : (priceValue / 1_000).toFixed(0) + 'K';

        // Build icon WITHOUT active-tag — selection is handled separately
        const icon = L.divIcon({
          className: 'price-tag-wrapper',
          html: `<div class="price-tag-bubble ${item.isSale ? 'sold' : 'active'}">$${priceStr}</div>`,
          iconSize: [60, 30],
          iconAnchor: [30, 15],
        });

        const formattedPrice = item.price ? `$${item.price.toLocaleString()}` : 'Price N/A';
        const formattedSqft = item.sqft ? `${item.sqft.toLocaleString()}sf` : 'N/A sf';
        const formattedBeds = item.beds ? `${item.beds}b` : 'N/A b';
        const formattedBaths = item.baths ? `${item.baths}ba` : 'N/A ba';

        const soldDate = (item as any).soldDate ? `<span class="text-slate-400 ml-2">Sold ${(item as any).soldDate}</span>` : '';
        const domBadge = !item.isSale && (item as any).daysOnMarket ? `<span class="ml-2">${(item as any).daysOnMarket}d on market</span>` : '';
        const actionBtn = item.isSale
          ? `<button class="sell-trigger flex-1 bg-slate-700 text-white text-[9px] font-black py-2 rounded-xl uppercase hover:bg-slate-900" data-address="${item.address}">List Similar</button>`
          : `<button class="buy-trigger flex-1 bg-blue-600 text-white text-[9px] font-black py-2 rounded-xl uppercase hover:bg-blue-700" data-address="${item.address}">Buy</button>`;

        const content = `
          <div class="p-3 w-64">
            <div class="flex items-center gap-1.5 mb-2">
              <div class="bg-${item.isSale ? 'emerald' : 'blue'}-100 text-${item.isSale ? 'emerald' : 'blue'}-700 text-[9px] font-black uppercase px-2 py-0.5 rounded-full">${item.isSale ? 'Recent Sale' : 'Active Listing'}</div>
            </div>
            <h4 class="font-bold text-slate-800 text-sm mb-1 truncate">${item.address}</h4>
            <p class="text-base font-black text-slate-900 mb-1">${formattedPrice}</p>
            <div class="text-[10px] text-slate-500 font-bold border-t border-slate-100 pt-2 mb-3">
              <span>${formattedBeds} • ${formattedBaths} • ${formattedSqft}</span>${soldDate}${domBadge}
            </div>
            <div class="flex gap-2">
              <button class="view-details-trigger flex-1 bg-slate-100 text-slate-800 text-[9px] font-black py-2 rounded-xl uppercase hover:bg-slate-200" data-id="${id}">Details</button>
              ${actionBtn}
            </div>
          </div>
        `;

        const marker = L.marker([iLat, iLng], { icon });
        marker.bindPopup(L.popup({
          className: 'custom-map-popup',
          closeButton: false,
          offset: [0, -10],
          autoPan: true,
          autoPanPadding: [60, 60],
        }).setContent(content));
        marker.on('click', () => onSelectProperty(id));

        markersRef.current.set(id, marker);
        itemDataRef.current.set(id, { priceStr, isSale: item.isSale });
        markers.push(marker);
      });

      clusterGroupRef.current.addLayers(markers);
    } catch (e) {
      console.error('Marker update error:', e);
    }

    return () => {
      markersRef.current.clear();
      itemDataRef.current.clear();
      if (currentOpenPopupRef.current) {
        currentOpenPopupRef.current.remove();
        currentOpenPopupRef.current = null;
      }
    };
  }, [coordinates, stats]); // activePropertyId intentionally excluded

  // ── Handle selection: swap icon + open popup — NO full marker rebuild ─────
  useEffect(() => {
    if (!mapRef.current || !L) return;

    // Restore previous marker's icon
    if (prevActiveIdRef.current) {
      const prev = markersRef.current.get(prevActiveIdRef.current);
      const data = itemDataRef.current.get(prevActiveIdRef.current);
      if (prev && data) {
        prev.setIcon(L.divIcon({
          className: 'price-tag-wrapper',
          html: `<div class="price-tag-bubble ${data.isSale ? 'sold' : 'active'}">$${data.priceStr}</div>`,
          iconSize: [60, 30], iconAnchor: [30, 15],
        }));
      }
      prevActiveIdRef.current = null;
    }

    if (!activePropertyId) {
      if (currentOpenPopupRef.current) {
        currentOpenPopupRef.current.remove();
        currentOpenPopupRef.current = null;
      }
      return;
    }

    const marker = markersRef.current.get(activePropertyId);
    const data = itemDataRef.current.get(activePropertyId);
    if (marker && data) {
      // Highlight icon
      marker.setIcon(L.divIcon({
        className: 'price-tag-wrapper',
        html: `<div class="price-tag-bubble ${data.isSale ? 'sold' : 'active'} active-tag">$${data.priceStr}</div>`,
        iconSize: [60, 30], iconAnchor: [30, 15],
      }));
      // Open popup
      if (currentOpenPopupRef.current && currentOpenPopupRef.current !== marker.getPopup()) {
        currentOpenPopupRef.current.remove();
      }
      marker.openPopup();
      currentOpenPopupRef.current = marker.getPopup();
      mapRef.current.flyTo(marker.getLatLng(), mapRef.current.getZoom(), { animate: true, duration: 0.5 });
      prevActiveIdRef.current = activePropertyId;
    } else {
      if (currentOpenPopupRef.current) {
        currentOpenPopupRef.current.remove();
        currentOpenPopupRef.current = null;
      }
    }
  }, [activePropertyId]); // stats / coordinates intentionally excluded

  return (
    <div className="w-full h-full relative z-0 group">
      <div ref={mapContainerRef} className="w-full h-full cursor-crosshair" />
      <style>{`
        .pulse-marker { animation: marker-pulse 2s infinite; }
        @keyframes marker-pulse {
          0% { stroke-width: 4; stroke-opacity: 1; r: 12; }
          50% { stroke-width: 15; stroke-opacity: 0.3; r: 12; }
          100% { stroke-width: 4; stroke-opacity: 1; r: 12; }
        }
        .price-tag-bubble {
          font-weight: 800; font-size: 11px; padding: 4px 8px; border-radius: 99px;
          border: 2px solid white; box-shadow: 0 4px 6px -1px rgb(0 0 0 / 0.1);
          text-align: center; white-space: nowrap;
          transition: all 0.2s cubic-bezier(0.4, 0, 0.2, 1); cursor: pointer; color: white;
        }
        .price-tag-bubble.sold { background: #10b981; }
        .price-tag-bubble.active { background: #3b82f6; }
        .price-tag-bubble.active-tag {
          transform: scale(1.2);
          border: 3px solid #fcd34d;
          box-shadow: 0 0 15px rgba(252, 211, 77, 0.8);
          z-index: 1000;
        }
        .price-tag-bubble:hover {
          transform: translateY(-4px) scale(1.1); z-index: 1000;
          filter: brightness(1.05); box-shadow: 0 8px 16px -4px rgba(0,0,0,0.3);
        }
        .custom-cluster-icon {
          width: 36px; height: 36px; color: white; border-radius: 50%;
          display: flex; align-items: center; justify-content: center;
          font-weight: 900; font-size: 13px; border: 3px solid white;
          box-shadow: 0 10px 15px -3px rgb(0 0 0 / 0.3);
          transition: all 0.2s ease-in-out;
        }
        .custom-cluster-icon.small-cluster { background: #2563eb; }
        .custom-cluster-icon.medium-cluster { background: #ea580c; }
        .custom-cluster-icon.large-cluster { background: #dc2626; }
        .custom-map-popup .leaflet-popup-content-wrapper {
          border-radius: 1.25rem; box-shadow: 0 25px 50px -12px rgb(0 0 0 / 0.25);
          padding: 0; border: 1px solid #e2e8f0; pointer-events: auto;
        }
        .custom-map-popup .leaflet-popup-content { margin: 0; }
        .custom-map-popup .leaflet-popup-tip { display: none; }
      `}</style>
    </div>
  );
});

export default MarketMap;
