import React from 'react';
import { ShieldAlert, RotateCcw } from 'lucide-react';

interface State { error: Error | null }

export class ErrorBoundary extends React.Component<{ children: React.ReactNode }, State> {
  state: State = { error: null };

  static getDerivedStateFromError(error: Error): State {
    return { error };
  }

  componentDidCatch(error: Error, info: React.ErrorInfo) {
    console.error('[MarketView] Render error:', error, info.componentStack);
  }

  render() {
    const { error } = this.state;
    if (!error) return this.props.children;

    return (
      <div className="h-screen w-screen bg-slate-950 flex items-center justify-center p-6">
        <div className="max-w-md w-full bg-white rounded-3xl p-8 text-center shadow-2xl">
          <div className="w-14 h-14 bg-rose-100 rounded-2xl flex items-center justify-center mx-auto mb-4">
            <ShieldAlert className="w-7 h-7 text-rose-600" />
          </div>
          <h2 className="text-lg font-black text-slate-800 mb-2">Something went wrong</h2>
          <p className="text-xs text-slate-500 font-mono bg-slate-50 rounded-xl p-3 text-left mb-6 break-all">
            {error.message}
          </p>
          <button
            onClick={() => { this.setState({ error: null }); window.location.reload(); }}
            className="flex items-center gap-2 mx-auto px-5 py-2.5 bg-slate-900 text-white rounded-xl text-sm font-bold"
          >
            <RotateCcw className="w-4 h-4" /> Reload
          </button>
        </div>
      </div>
    );
  }
}
