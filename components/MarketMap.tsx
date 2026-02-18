
import React, { useEffect, useRef } from 'react';
import { Coordinates, MarketStats, RecentSale, ActiveListing } from '../types';

interface MarketMapProps {
  coordinates: Coordinates;
  stats: MarketStats | null;
  sidebarOpen: boolean;
  onSelectProperty: (id: string) => void;
  onMapClick: (lat: number, lng: number) => void;
  onInquiry: (type: 'buy' | 'sell', address: string) => void;
  activePropertyId?: string | null; // Renamed from highlightedPropertyId
}

const MarketMap: React.FC<MarketMapProps> = ({ coordinates, stats, sidebarOpen, onSelectProperty, onInquiry, activePropertyId, onMapClick }) => {
  const mapContainerRef = useRef<HTMLDivElement>(null);
  const mapRef = useRef<any>(null);
  const mainMarkerRef = useRef<any>(null);
  const clusterGroupRef = useRef<any>(null);
  const markersRef = useRef<Map<string, any>>(new Map()); // Map to store marker instances by ID
  const currentOpenPopupRef = useRef<any>(null); // Reference to the currently open popup

  const L = (window as any).L;

  // Helper to ensure coordinates are finite numbers or return a default
  const getSafeCoords = (coords: Coordinates | undefined | null): [number, number] => {
    if (coords && Number.isFinite(coords.lat) && Number.isFinite(coords.lng)) {
      return [coords.lat, coords.lng];
    }
    return [37.7749, -122.4194]; // Default to SF if invalid
  };

  useEffect(() => {
    if (!mapContainerRef.current || mapRef.current || !L) return;

    try {
      const [lat, lng] = getSafeCoords(coordinates);

      mapRef.current = L.map(mapContainerRef.current, {
        zoomControl: false,
        scrollWheelZoom: true,
        fadeAnimation: true,
        markerZoomAnimation: true
      }).setView([lat, lng], 13);
      
      L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
        attribution: '&copy; OpenStreetMap',
        maxZoom: 19
      }).addTo(mapRef.current);

      L.control.zoom({ position: 'bottomright' }).addTo(mapRef.current);

      clusterGroupRef.current = L.markerClusterGroup({
        showCoverageOnHover: false,
        zoomToBoundsOnClick: true,
        maxClusterRadius: 50,
        iconCreateFunction: (cluster: any) => {
          const count = cluster.getChildCount();
          let className = 'custom-cluster-icon';
          if (count < 10) {
            className += ' small-cluster';
          } else if (count < 50) {
            className += ' medium-cluster';
          } else {
            className += ' large-cluster';
          }

          return L.divIcon({
            html: `<div class="${className}"><span>${count}</span></div>`,
            className: 'cluster-wrapper',
            iconSize: [40, 40]
          });
        }
      });
      mapRef.current.addLayer(clusterGroupRef.current);

      mapRef.current.on('click', (e: any) => {
        if (!e.latlng) return;
        const target = e.originalEvent.target as HTMLElement;
        // If clicked on a marker or popup, let marker's click handler or popup actions handle it
        if (target.closest('.leaflet-marker-icon') || target.closest('.leaflet-popup') || target.closest('.cluster-wrapper')) {
          onSelectProperty(null); // Clear active property if user clicks another marker/cluster
          return;
        }
        
        const lat = Number(e.latlng.lat);
        const lng = Number(e.latlng.lng);
        if (Number.isFinite(lat) && Number.isFinite(lng)) {
          onMapClick(lat, lng);
        }
        onSelectProperty(null); // Clear active property if map background is clicked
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
      console.error("Map startup failed:", err);
    }
  }, []);

  useEffect(() => {
    if (mapRef.current) {
      const timer = setTimeout(() => {
        try { mapRef.current.invalidateSize({ animate: true }); } catch (e) {}
      }, 400); 
      return () => clearTimeout(timer);
    }
  }, [sidebarOpen]); // Added sidebarOpen to dependencies

  useEffect(() => {
    if (!mapRef.current || !clusterGroupRef.current || !L) return;

    markersRef.current.clear(); // Clear old markers from ref map
    clusterGroupRef.current.clearLayers(); // Clear all existing layers

    try {
      const [lat, lng] = getSafeCoords(coordinates);

      // Main map center and pulsing marker
      if (Number.isFinite(lat) && Number.isFinite(lng)) {
        mapRef.current.flyTo([lat, lng], mapRef.current.getZoom(), { animate: true, duration: 1.5 });

        if (mainMarkerRef.current) mapRef.current.removeLayer(mainMarkerRef.current);
        
        mainMarkerRef.current = L.circleMarker([lat, lng], {
          radius: 12,
          fillColor: "#2563eb",
          color: "#fff",
          weight: 4,
          opacity: 1,
          fillOpacity: 1,
          className: 'pulse-marker'
        }).addTo(mapRef.current);
      }

      const markers: any[] = [];
      const dataItems = [
        ...(stats?.recentSales || []).map(s => ({ ...s, isSale: true })),
        ...(stats?.activeListings || []).map(l => ({ ...l, isSale: false }))
      ];

      dataItems.forEach(item => {
        const iLat = Number(item.lat);
        const iLng = Number(item.lng);
        
        // Robust check for valid coordinates before creating a marker
        if (!Number.isFinite(iLat) || !Number.isFinite(iLng)) {
          console.error(`MarketMap: Skipping marker for address '${item.address || 'N/A'}' due to invalid (NaN/Infinity) coordinates: lat=${item.lat}, lng=${item.lng}`);
          return; // Skip this problematic marker
        }

        const id = `${item.isSale ? 'sale' : 'listing'}-${item.address.replace(/\s+/g, '-')}`;
        
        const priceValue = item.price || 0; // Default to 0 if price is undefined/null
        const priceStr = priceValue >= 1000000 
          ? (priceValue / 1000000).toFixed(1) + 'M' 
          : (priceValue / 1000).toFixed(0) + 'K';

        const iconHtml = `<div class="price-tag-bubble ${item.isSale ? 'sold' : 'active'} ${id === activePropertyId ? 'active-tag' : ''}">$${priceStr}</div>`;
        const icon = L.divIcon({
          className: 'price-tag-wrapper',
          html: iconHtml,
          iconSize: [60, 30],
          iconAnchor: [30, 15]
        });

        // Safely format values for popup content
        const formattedPrice = item.price ? `$${item.price.toLocaleString()}` : 'Price N/A';
        const formattedSqft = item.sqft ? `${item.sqft.toLocaleString()}sf` : 'N/A sf';
        const formattedBeds = item.beds ? `${item.beds}b` : 'N/A b';
        const formattedBaths = item.baths ? `${item.baths}ba` : 'N/A ba';

        const content = `
          <div class="p-3 w-64">
            <div class="bg-${item.isSale ? 'emerald' : 'blue'}-100 text-${item.isSale ? 'emerald' : 'blue'}-700 text-[9px] font-black uppercase px-2 py-0.5 rounded-full w-fit mb-2">${item.isSale ? 'Recent Sale' : 'Active Listing'}</div>
            <h4 class="font-bold text-slate-800 text-sm mb-1 truncate">${item.address}</h4>
            <p class="text-xs font-black text-blue-600 mb-2 font-mono">${formattedPrice}</p>
            <div class="text-[10px] text-slate-500 font-bold border-t pt-2 mb-3">
               <span>${formattedBeds} • ${formattedBaths} • ${formattedSqft}</span>
            </div>
            <div class="flex gap-2">
              <button class="view-details-trigger flex-1 bg-slate-100 text-slate-800 text-[9px] font-black py-2 rounded-xl uppercase hover:bg-slate-200" data-id="${id}">Details</button>
              <button class="${item.isSale ? 'sell-trigger bg-emerald-600' : 'buy-trigger bg-blue-600'} flex-1 text-white text-[9px] font-black py-2 rounded-xl uppercase" data-address="${item.address}">${item.isSale ? 'Sell' : 'Buy'}</button>
            </div>
          </div>
        `;

        const marker = L.marker([iLat, iLng], { icon, id: id }); // Store id in marker options
        const popup = L.popup({ className: 'custom-map-popup', closeButton: false, offset: [0, -10] }).setContent(content);
        marker.bindPopup(popup);

        marker.on('click', () => {
          onSelectProperty(id);
        });
        
        markersRef.current.set(id, marker); // Add marker to ref map
        markers.push(marker);
      });
      
      clusterGroupRef.current.addLayers(markers);

    } catch (e) {
      console.error("Marker update error:", e);
    }

    return () => {
      // Cleanup for markersRef if component unmounts or re-renders
      markersRef.current.clear();
      if (currentOpenPopupRef.current) {
        currentOpenPopupRef.current.remove();
        currentOpenPopupRef.current = null;
      }
    };
  }, [coordinates, stats, activePropertyId]);

  // Effect to manage active property popup
  useEffect(() => {
    if (!mapRef.current || !activePropertyId) {
      // If no active property, close any open popup
      if (currentOpenPopupRef.current) {
        currentOpenPopupRef.current.remove();
        currentOpenPopupRef.current = null;
      }
      return;
    }

    const activeMarker = markersRef.current.get(activePropertyId);
    if (activeMarker) { // ONLY proceed if activeMarker is found in the ref map
      // Close previous popup if it's different
      if (currentOpenPopupRef.current && currentOpenPopupRef.current !== activeMarker.getPopup()) {
        currentOpenPopupRef.current.remove();
      }
      activeMarker.openPopup();
      currentOpenPopupRef.current = activeMarker.getPopup();
      
      mapRef.current.flyTo(activeMarker.getLatLng(), mapRef.current.getZoom(), { animate: true, duration: 0.5 });
    } else {
      // If activePropertyId is set but marker not found (e.g. filtered out or skipped due to bad coords), close popup
      if (currentOpenPopupRef.current) {
        currentOpenPopupRef.current.remove();
        currentOpenPopupRef.current = null;
      }
    }
  }, [activePropertyId, stats, coordinates]);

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
          font-weight: 800; font-size: 11px; padding: 4px 8px; border-radius: 99px; border: 2px solid white; box-shadow: 0 4px 6px -1px rgb(0 0 0 / 0.1); text-align: center; white-space: nowrap; transition: all 0.2s cubic-bezier(0.4, 0, 0.2, 1); cursor: pointer; color: white;
        }
        .price-tag-bubble.sold { background: #10b981; }
        .price-tag-bubble.active { background: #3b82f6; }
        .price-tag-bubble.active-tag { 
          transform: scale(1.2); 
          border: 3px solid #fcd34d; /* Yellow border for active tag */
          box-shadow: 0 0 15px rgba(252, 211, 77, 0.8); /* Glow effect */
          z-index: 1000;
        }
        .price-tag-bubble:hover {
          transform: translateY(-4px) scale(1.1);
          z-index: 1000;
          filter: brightness(1.05);
          box-shadow: 0 8px 16px -4px rgba(0, 0, 0, 0.3); /* Added subtle shadow */
        }
        .custom-cluster-icon {
          width: 36px; height: 36px; color: white; border-radius: 50%; display: flex; align-items: center; justify-content: center; font-weight: 900; font-size: 13px; border: 3px solid white; box-shadow: 0 10px 15px -3px rgb(0 0 0 / 0.3);
          transition: all 0.2s ease-in-out;
        }
        .custom-cluster-icon.small-cluster { background: #2563eb; } /* Blue for small clusters */
        .custom-cluster-icon.medium-cluster { background: #ea580c; } /* Orange for medium clusters */
        .custom-cluster-icon.large-cluster { background: #dc2626; } /* Red for large clusters */

        .custom-map-popup .leaflet-popup-content-wrapper { border-radius: 1.25rem; box-shadow: 0 25px 50px -12px rgb(0 0 0 / 0.25); padding: 0; border: 1px solid #e2e8f0; pointer-events: auto; }
        .custom-map-popup .leaflet-popup-content { margin: 0; }
        .custom-map-popup .leaflet-popup-tip { display: none; }
      `}</style>
    </div>
  );
};

export default MarketMap;
    