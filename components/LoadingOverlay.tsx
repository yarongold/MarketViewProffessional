import React from 'react';
import { Loader2, StopCircle } from 'lucide-react';

interface LoadingOverlayProps {
  message: string;
  onStop: () => void;
}

// Compact bottom-bar — map stays fully visible and interactive while loading
const LoadingOverlay: React.FC<LoadingOverlayProps> = ({ message, onStop }) => (
  <div className="absolute bottom-6 left-1/2 -translate-x-1/2 z-[2500] flex items-center gap-3 bg-white border border-slate-200 shadow-2xl rounded-2xl px-5 py-3">
    <Loader2 className="w-4 h-4 text-blue-600 animate-spin flex-shrink-0" />
    <span className="text-xs font-black uppercase tracking-widest text-blue-600 whitespace-nowrap">{message}</span>
    <button
      onClick={onStop}
      className="ml-2 px-3 py-1.5 bg-rose-600 text-white rounded-lg text-xs font-bold flex items-center gap-1.5 hover:bg-rose-700 transition-colors"
      title="Stop analysis"
    >
      <StopCircle className="w-3.5 h-3.5" />
      Stop
    </button>
  </div>
);

export default LoadingOverlay;
