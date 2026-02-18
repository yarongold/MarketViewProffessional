
import React, { useEffect, useRef, useState } from 'react';
import { HierarchicalMarketData, MarketStats, RecentSale, ActiveListing } from '../types';
import { 
  XAxis, 
  YAxis, 
  CartesianGrid, 
  Tooltip, 
  ResponsiveContainer, 
  AreaChart, 
  Area,
  BarChart,
  Bar,
  Cell,
  LineChart,
  Line
} from 'recharts';
import { 
  TrendingUp, 
  TrendingDown, 
  Home, 
  Clock, 
  Layers, 
  Zap, 
  Activity, 
  Filter, 
  Building, 
  Building2, 
  Globe, 
  Calendar, 
  MapPin, 
  Coffee, 
  Sparkles, 
  BarChart3, 
  Box,
  LayoutGrid,
  Map as MapIcon,
  Navigation,
  Scale,
  ArrowUpRight,
  ArrowDownRight,
  ChevronDown,
  ChevronUp,
  Info,
  HeartPulse,
  ThermometerSun,
  HandCoins,
  ShieldCheck,
  GraduationCap,
  X // Added X icon for closing
} from 'lucide-react';

interface StatsSidebarProps {
  data: HierarchicalMarketData | null;
  loading: boolean;
  selectedType: string;
  onTypeChange: (type: string) => void;
  activePropertyId?: string | null;
  onClose: () => void; // New prop for closing the sidebar
  // Add onSelectProperty to allow selecting properties from the sidebar list
  onSelectProperty: (id: string | null) => void;
}

type TabKey = 'city' | 'area' | 'neighborhood';

const CollapsibleSection: React.FC<{ 
  title: string; 
  icon: React.ReactNode; 
  children: React.ReactNode; 
  defaultOpen?: boolean;
  badge?: string;
}> = ({ title, icon, children, defaultOpen = true, badge }) => {
  const [isOpen, setIsOpen] = useState(defaultOpen);

  return (
    <div className="border-b border-slate-100 last:border-b-0">
      <button 
        onClick={() => setIsOpen(!isOpen)}
        className="w-full flex items-center justify-between py-5 text-left transition-colors hover:bg-slate-50/50 px-6 group"
      >
        <div className="flex items-center gap-3">
          <div className="p-2 rounded-xl bg-slate-100 text-slate-500 group-hover:bg-blue-50 group-hover:text-blue-600 transition-colors">
            {icon}
          </div>
          <div>
            <h3 className="text-xs font-black text-slate-800 uppercase tracking-widest flex items-center gap-2">
              {title}
              {badge && (
                <span className="px-1.5 py-0.5 bg-blue-100 text-blue-700 rounded text-[9px] font-black">
                  {badge}
                </span>
              )}
            </h3>
          </div>
        </div>
        {isOpen ? <ChevronUp className="w-4 h-4 text-slate-400" /> : <ChevronDown className="w-4 h-4 text-slate-400" />}
      </button>
      <div className={`overflow-hidden transition-all duration-300 ease-in-out ${isOpen ? 'max-h-[9999px] opacity-100' : 'max-h-0 opacity-0'}`}>
        <div className="px-6 pb-6 pt-1">
          {children}
        </div>
      </div>
    </div>
  );
};

const StatsSidebar: React.FC<StatsSidebarProps> = ({ data, loading, selectedType, onTypeChange, activePropertyId, onClose, onSelectProperty }) => {
  const sidebarRef = useRef<HTMLDivElement>(null);
  const [activeTab, setActiveTab] = useState<TabKey>('neighborhood');
  const [expandedPropertyId, setExpandedPropertyId] = useState<string | null>(null); // New state for expanded property details

  useEffect(() => {
    if (activePropertyId) {
      const element = document.getElementById(activePropertyId);
      if (element) {
        element.scrollIntoView({ behavior: 'smooth', block: 'center' });
      }
      setExpandedPropertyId(activePropertyId); // Expand details for the active property
    } else {
      setExpandedPropertyId(null); // Collapse details if no property is active
    }
  }, [activePropertyId]);

  if (loading) {
    return (
      <div className="p-6 h-full overflow-hidden space-y-6 bg-white">
        <div className="h-8 bg-slate-100 animate-pulse rounded w-3/4"></div>
        <div className="flex gap-2">
           {[1, 2, 3].map(i => <div key={i} className="h-10 flex-1 bg-slate-50 animate-pulse rounded-lg"></div>)}
        </div>
        <div className="space-y-4">
          {[1, 2, 3].map(i => <div key={i} className="h-32 bg-slate-50 animate-pulse rounded-2xl"></div>)}
        </div>
      </div>
    );
  }

  if (!data) {
    return (
      <div className="flex flex-col items-center justify-center h-full text-center p-8 text-slate-400 bg-white">
        <Home className="w-16 h-16 mb-4 opacity-20" />
        <h3 className="text-lg font-medium text-slate-600">No Market Selected</h3>
        <p className="text-sm">Search for an address or area to view data.</p>
      </div>
    );
  }

  // Determine display location name (Local subdivision awareness)
  const stats = data[activeTab];
  
  // NOTE: This block was here previously and is now being reverted.
  // if (!stats || !stats.locationName) {
  //   return (
  //     <div className="flex flex-col items-center justify-center h-full text-center p-8 text-slate-400 bg-white">
  //       <BarChart4 className="w-16 h-16 mb-4 opacity-20" />
  //       <h3 className="text-lg font-medium text-slate-600">No Detailed Data for this View</h3>
  //       <p className="text-sm">The AI could not generate comprehensive data for the "{activeTab}" level. Try a different view (City, Area, Local) or refine your search query.</p>
  //     </div>
  //   );
  // }

  let displayLocation = stats.locationName;
  
  if (activeTab === 'neighborhood' && activePropertyId) {
    const activeObj = [...stats.recentSales, ...stats.activeListings]
      .find(p => `listing-${p.address.replace(/\s+/g, '-')}` === activePropertyId || `sale-${p.address.replace(/\s+/g, '-')}` === activePropertyId);
    
    if (activeObj?.subdivision) {
      displayLocation = activeObj.subdivision;
    }
  }

  const isGrowth = stats.yoyChange > 0;
  const currentMonthYear = new Intl.DateTimeFormat('en-US', { month: 'short', year: 'numeric' }).format(new Date());

  const monthFormatter = (month: string) => {
    if (!month) return '';
    const match = month.match(/[a-zA-Z]+/);
    if (match) return match[0].substring(0, 3);
    return month;
  };

  const totalSales12m = (stats.historicalData || []).reduce((acc, curr) => acc + (curr.salesCount || 0), 0);
  
  const getMarketStatus = (months: number) => {
    if (months < 3) return { label: "Sellers Market", color: "text-rose-600", bg: "bg-rose-50", border: "border-rose-100", icon: <ThermometerSun className="w-5 h-5" />, desc: "High demand, low supply." };
    if (months <= 6) return { label: "Balanced Market", color: "text-blue-600", bg: "bg-blue-50", border: "border-blue-100", icon: <ShieldCheck className="w-5 h-5" />, desc: "Steady conditions for all." };
    return { label: "Buyers Market", color: "text-emerald-600", bg: "bg-emerald-50", border: "border-emerald-100", icon: <HandCoins className="w-5 h-5" />, desc: "High supply, more leverage." };
  };

  const status = getMarketStatus(stats.absorptionRate);
  const lastMonth = stats.historicalData && stats.historicalData.length > 0 ? stats.historicalData[stats.historicalData.length - 1] : null;
  const prevMonth = stats.historicalData && stats.historicalData.length > 1 ? stats.historicalData[stats.historicalData.length - 2] : null;

  const salesTrend = lastMonth && prevMonth ? lastMonth.salesCount >= prevMonth.salesCount : true;
  const priceTrend = lastMonth && prevMonth ? lastMonth.price >= prevMonth.price : true;
  const velocityTrend = stats.daysOnMarket < 45;

  const tabs: { key: TabKey; label: string; icon: React.ReactNode }[] = [
    { key: 'city', label: 'City', icon: <Globe className="w-4 h-4" /> },
    { key: 'area', label: 'Area', icon: <MapIcon className="w-4 h-4" /> },
    { key: 'neighborhood', label: 'Local', icon: <Navigation className="w-4 h-4" /> },
  ];

  const propertyTypes = [
    { id: 'All', label: 'All', icon: <LayoutGrid className="w-3.5 h-3.5" /> },
    { id: 'Single Family', label: 'Single Family', icon: <Home className="w-3.5 h-3.5" /> },
    { id: 'Condo', label: 'Condo', icon: <Building2 className="w-3.5 h-3.5" /> },
    { id: 'Townhouse', label: 'Townhouse', icon: <Building className="w-3.5 h-3.5" /> },
  ];

  return (
    <div ref={sidebarRef} className="h-full flex flex-col bg-white">
      <div className="sticky top-0 z-[100] bg-white/95 backdrop-blur-md border-b border-slate-100">
        <div className="px-6 py-4 flex items-center justify-between">
          <div className="flex-1 min-w-0">
            <h2 className="text-xl font-black text-slate-800 leading-tight truncate">{displayLocation}</h2>
            <div className={`flex items-center text-[10px] font-black uppercase mt-0.5 ${isGrowth ? 'text-emerald-600' : 'text-rose-600'}`}>
              {isGrowth ? <TrendingUp className="w-3 h-3 mr-1" /> : <TrendingDown className="w-3 h-3 mr-1" />}
              {Math.abs(stats.yoyChange)}% YoY Change
            </div>
          </div>
          {/* X button to close the sidebar */}
          <button onClick={onClose} className="p-2 hover:bg-slate-100 rounded-lg text-slate-600">
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="px-6 pb-4">
          <div className="flex p-1 bg-slate-100 rounded-xl">
            {tabs.map((tab) => (
              <button
                key={tab.key}
                onClick={() => setActiveTab(tab.key)}
                className={`flex-1 flex items-center justify-center gap-2 py-2 rounded-lg text-[10px] font-black transition-all uppercase tracking-tight ${
                  activeTab === tab.key
                    ? 'bg-white text-blue-600 shadow-sm ring-1 ring-slate-200'
                    : 'text-slate-500 hover:text-slate-700'
                }`}
              >
                {tab.icon}
                <span className="hidden xs:inline">{tab.label}</span>
              </button>
            ))}
          </div>
        </div>
      </div>

      <div className="flex-1 min-h-0"> {/* Removed overflow-y-auto and overflow-x-hidden */}
        <div className="px-6 py-6 space-y-6">
          <div className={`p-4 rounded-[1.5rem] border-2 ${status.bg} ${status.border} space-y-3`}>
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <div className={`p-2 rounded-xl bg-white shadow-sm ${status.color}`}>
                  {status.icon}
                </div>
                <h3 className={`text-sm font-black uppercase tracking-tight ${status.color}`}>{status.label}</h3>
              </div>
            </div>
            <p className="text-[11px] font-bold text-slate-600 leading-relaxed pt-1">
              Analysis for {displayLocation} shows {stats.absorptionRate} months of supply.
            </p>
            <div className="grid grid-cols-3 gap-2 pt-1">
              <TrendIndicator label="Sales" value={salesTrend ? 'Rising' : 'Cooling'} active={salesTrend} />
              <TrendIndicator label="Speed" value={velocityTrend ? 'Fast' : 'Steady'} active={velocityTrend} />
              <TrendIndicator label="Price" value={priceTrend ? 'Upward' : 'Steady'} active={priceTrend} />
            </div>
          </div>

          <div className="space-y-3">
            <h3 className="text-[9px] font-black text-slate-400 uppercase tracking-widest flex items-center gap-2">
              <Filter className="w-3 h-3" /> Filter by Type
            </h3>
            <div className="flex flex-wrap gap-2">
              {propertyTypes.map((type) => (
                <button
                  key={type.id}
                  onClick={() => onTypeChange(type.id)}
                  className={`flex items-center gap-2 px-3 py-1.5 rounded-lg text-[10px] font-black uppercase tracking-tight transition-all border ${
                    selectedType === type.id
                      ? 'bg-blue-600 border-blue-600 text-white shadow-md'
                      : 'bg-white border-slate-200 text-slate-500 hover:border-slate-300'
                  }`}
                >
                  {type.icon}
                  {type.label}
                </button>
              ))}
            </div>
          </div>
        </div >

        <CollapsibleSection title="12-Month Sales Demand" icon={<BarChart3 className="w-4 h-4" />} badge="One Year">
           <div className="space-y-4">
             <div className="flex justify-between items-end">
                <div>
                  <div className="text-[9px] font-black text-slate-400 uppercase tracking-tight">12mo Sales Vol.</div>
                  <div className="text-xl font-black text-slate-900">{totalSales12m.toLocaleString()}</div>
                </div>
                <div className="text-right">
                   <div className="text-[9px] font-black text-blue-600 uppercase tracking-tight">Current Median</div>
                   <div className="text-base font-black text-slate-700">${(stats.medianSalePrice / 1000).toFixed(0)}k</div>
                </div>
             </div>
             <div className="h-[180px] w-full bg-slate-50/50 rounded-2xl p-2">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={stats.historicalData || []}>
                    <XAxis 
                      dataKey="month" 
                      axisLine={false} tickLine={false} 
                      tick={{fontSize: 8, fontWeight: 900, fill: '#94a3b8'}}
                      interval={2} tickFormatter={monthFormatter}
                    />
                    <Tooltip 
                      cursor={{fill: 'rgba(37, 99, 235, 0.05)'}}
                      contentStyle={{ borderRadius: '12px', border: 'none', boxShadow: '0 4px 12px -2px rgba(0,0,0,0.1)', fontSize: '10px' }}
                    />
                    <Bar dataKey="salesCount" radius={[4, 4, 0, 0]}>
                      {(stats.historicalData || []).map((_, index) => (
                        <Cell key={`cell-${index}`} fill={index === stats.historicalData.length - 1 ? '#2563eb' : '#cbd5e1'} />
                      ))}
                    </Bar>
                  </BarChart>
                </ResponsiveContainer>
             </div>
           </div>
        </CollapsibleSection>

        <CollapsibleSection title="12-Month Price Trend" icon={<TrendingUp className="w-4 h-4" />} defaultOpen={true} badge="One Year">
           <div className="space-y-4">
             <div className="h-[180px] w-full bg-slate-50/50 rounded-2xl p-2">
                <ResponsiveContainer width="100%" height="100%">
                  <AreaChart data={stats.historicalData || []}>
                    <defs>
                      <linearGradient id="colorPrice" x1="0" y1="0" x2="0" y2="1">
                        <stop offset="5%" stopColor="#2563eb" stopOpacity={0.15}/>
                        <stop offset="95%" stopColor="#2563eb" stopOpacity={0}/>
                      </linearGradient>
                    </defs>
                    <XAxis 
                      dataKey="month" 
                      axisLine={false} tickLine={false} 
                      tick={{fontSize: 8, fontWeight: 900, fill: '#94a3b8'}}
                      interval={2} tickFormatter={monthFormatter}
                    />
                    <YAxis hide domain={['auto', 'auto']} />
                    <Tooltip 
                      formatter={(val: number) => `$${val.toLocaleString()}`}
                      contentStyle={{ borderRadius: '12px', border: 'none', fontSize: '10px' }} 
                    />
                    <Area type="monotone" dataKey="price" stroke="#2563eb" strokeWidth={3} fill="url(#colorPrice)" />
                  </AreaChart>
                </ResponsiveContainer>
             </div>
           </div>
        </CollapsibleSection>

        <CollapsibleSection title="Key Metrics" icon={<Activity className="w-4 h-4" />} defaultOpen={true}>
           <div className="grid grid-cols-2 gap-3">
             <MiniStat label="Price/SF" value={`$${stats.pricePerSqFt}`} icon={<Layers className="w-4 h-4" />} color="blue" />
             <MiniStat label="Avg DOM" value={`${stats.daysOnMarket}d`} icon={<Clock className="w-4 h-4" />} color="orange" />
             <MiniStat label="New Lists" value={stats.newListings30Days.toString()} icon={<Zap className="w-4 h-4" />} color="indigo" />
             <MiniStat label="List/Sale" value={`${stats.saleToListPriceRatio}%`} icon={<Scale className="w-4 h-4" />} color="slate" />
           </div>
        </CollapsibleSection>

        <CollapsibleSection title="FHFA Index Trend" icon={<Scale className="w-4 h-4" />} defaultOpen={true} badge="National Avg.">
          {stats.fhfaIndexHistory && stats.fhfaIndexHistory.length > 0 ? (
            <div className="space-y-4">
              <div className="h-[180px] w-full bg-slate-50/50 rounded-2xl p-2">
                <ResponsiveContainer width="100%" height="100%">
                  <LineChart data={stats.fhfaIndexHistory}>
                    <XAxis 
                      dataKey="month" 
                      axisLine={false} tickLine={false} 
                      tick={{fontSize: 8, fontWeight: 900, fill: '#94a3b8'}}
                      interval={2} tickFormatter={monthFormatter}
                    />
                    <YAxis hide domain={['auto', 'auto']} />
                    <Tooltip 
                      formatter={(val: number) => `Index: ${val.toFixed(2)}`}
                      contentStyle={{ borderRadius: '12px', border: 'none', fontSize: '10px' }} 
                    />
                    <Line type="monotone" dataKey="indexValue" stroke="#6b7280" strokeWidth={2} dot={false} />
                  </LineChart>
                </ResponsiveContainer>
              </div>
              <p className="text-[11px] font-bold text-slate-600 leading-relaxed mt-1">
                The FHFA House Price Index (HPI) measures average price changes in repeat sales or refinancing of the same properties. 
                It's a key indicator of house price appreciation, reflecting national and regional trends in residential real estate.
              </p>
              <p className="text-[11px] font-bold text-slate-600 leading-relaxed pt-1">
                {stats.fhfaIndexSummary}
              </p>
            </div>
          ) : (
            <div className="text-center py-4 bg-slate-50 rounded-2xl border border-dashed border-slate-200">
              <p className="text-[10px] font-black text-slate-400 uppercase">FHFA index data not available.</p>
            </div>
          )}
        </CollapsibleSection>
        
        {activeTab === 'neighborhood' && (
          <CollapsibleSection title="Local Listings" icon={<MapPin className="w-4 h-4" />} badge={stats.activeListings.length.toString()}>
            <div className="space-y-3">
              {stats.activeListings.length > 0 ? (
                stats.activeListings.map((listing) => {
                  const id = `listing-${listing.address.replace(/\s+/g, '-')}`;
                  const isActive = activePropertyId === id;
                  const isExpanded = expandedPropertyId === id;

                  return (
                    <div 
                      key={id} 
                      id={id} 
                      className={`p-4 rounded-xl border transition-all duration-500 cursor-pointer 
                                  ${isActive ? 'border-blue-500 bg-blue-50 shadow-md ring-2 ring-blue-100' : 'border-slate-100 bg-slate-50 hover:bg-slate-100'}`}
                      onClick={() => {
                        onSelectProperty(id); // Keep map highlighting logic
                        setExpandedPropertyId(isExpanded ? null : id); // Toggle expanded state
                      }}
                    >
                      <div className="flex justify-between items-start gap-2 mb-1">
                        <span className="text-[10px] font-black text-slate-800 truncate leading-tight">{listing.address}</span>
                        <span className="text-[10px] font-black text-blue-600 shrink-0 tracking-tighter">${listing.price.toLocaleString()}</span>
                      </div>
                      {listing.subdivision && <div className="text-[9px] font-black text-blue-400 uppercase mb-1">{listing.subdivision}</div>}
                      <div className="flex items-center justify-between text-[9px] font-bold text-slate-500 uppercase tracking-tight">
                        <span>{listing.beds}b • {listing.baths}ba • {listing.sqft}sf</span>
                        <span className="text-slate-400">{listing.daysOnMarket}d DOM</span>
                      </div>

                      {/* Expanded Details Section */}
                      {isExpanded && (
                        <div className="mt-4 pt-4 border-t border-slate-100 space-y-3 animate-in fade-in slide-in-from-top-2 duration-300">
                          {listing.imageUrl ? (
                            <img 
                              src={listing.imageUrl} 
                              alt={listing.address} 
                              className="w-full h-40 object-cover rounded-lg mb-3 shadow-sm" 
                              onError={(e) => (e.currentTarget.src = 'https://via.placeholder.com/400x200?text=Image+Not+Available')}
                            />
                          ) : (
                            <div className="w-full h-40 bg-slate-100 rounded-lg flex items-center justify-center text-slate-400 text-sm italic mb-3">
                              No Image Available
                            </div>
                          )}
                          <p className="text-xs text-slate-700 font-medium leading-relaxed">{listing.description || "No detailed description available for this property."}</p>
                          <div className="grid grid-cols-2 gap-x-4 gap-y-2 text-[10px] font-bold text-slate-600">
                            <div>Price: <span className="text-slate-800">${listing.price?.toLocaleString() || 'N/A'}</span></div>
                            <div>Beds: <span className="text-slate-800">{listing.beds || 'N/A'}</span></div>
                            <div>Baths: <span className="text-slate-800">{listing.baths || 'N/A'}</span></div>
                            <div>Sq.Ft.: <span className="text-slate-800">{listing.sqft?.toLocaleString() || 'N/A'}</span></div>
                            <div>Property Type: <span className="text-slate-800">{listing.propertyType || 'N/A'}</span></div>
                            <div>Days on Market: <span className="text-slate-800">{listing.daysOnMarket || 'N/A'}</span></div>
                            {listing.subdivision && <div>Subdivision: <span className="text-slate-800">{listing.subdivision}</span></div>}
                          </div>
                        </div>
                      )}
                    </div>
                  );
                })
              ) : (
                <div className="text-center py-8 bg-slate-50 rounded-2xl border border-dashed border-slate-200">
                  <p className="text-[10px] font-black text-slate-400 uppercase">No active matches found</p>
                </div>
              )}
            </div>
          </CollapsibleSection>
        )}

        <div className="p-6 border-t border-slate-50 bg-slate-50/30">
          <div className="flex items-center gap-2 mb-3">
             <Info className="w-3 h-3 text-slate-400" />
             <span className="text-[9px] font-black text-slate-400 uppercase tracking-widest">Grounding Sources</span>
          </div>
          <div className="flex flex-wrap gap-2">
            {data.sources.map((source, i) => (
              <a 
                key={i} 
                href={source.web.uri} 
                target="_blank" 
                rel="noreferrer"
                className="text-[9px] font-black text-blue-500 hover:text-blue-700 underline truncate max-w-[150px]"
              >
                {source.web.title}
              </a>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
};

const TrendIndicator: React.FC<{ label: string; value: string; active: boolean }> = ({ label, value, active }) => (
  <div className="bg-white p-2 rounded-xl border border-white/50 flex flex-col items-center text-center shadow-sm">
    <span className="text-[8px] font-black text-slate-400 uppercase tracking-tighter mb-0.5">{label}</span>
    <span className={`text-[9px] font-black uppercase ${active ? 'text-slate-800' : 'text-slate-500'}`}>{value}</span>
  </div>
);

const MiniStat: React.FC<{ label: string; value: string; icon: React.ReactNode, color: 'blue' | 'orange' | 'indigo' | 'slate' }> = ({ label, value, icon, color }) => {
  const styles = {
    blue: 'bg-blue-50 text-blue-600 border-blue-100/50',
    orange: 'bg-orange-50 text-orange-600 border-orange-100/50',
    indigo: 'bg-indigo-50 text-indigo-600 border-indigo-100/50',
    slate: 'bg-slate-50 text-slate-600 border-slate-100/50'
  };
  return (
    <div className={`p-3 rounded-2xl border ${styles[color]} flex flex-col gap-1.5`}>
      <div className="opacity-70">{icon}</div>
      <div>
        <div className="text-[8px] font-black uppercase tracking-tight opacity-60 mb-0.5">{label}</div>
        <div className="text-xs font-black truncate">{value}</div>
      </div>
    </div>
  );
};

export default StatsSidebar;