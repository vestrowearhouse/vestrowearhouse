'use client';

import { useState } from 'react';
import { Trash2, Globe, RefreshCw, CheckCircle2 } from 'lucide-react';

export default function CachePage() {
  const [loadingType, setLoadingType] = useState(null);
  const [message, setMessage] = useState({ text: '', type: '' });

  const handleClearCache = async (action, path = '') => {
    setLoadingType(action);
    setMessage({ text: '', type: '' });

    try {
      const res = await fetch('/api/admin/cache', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action, path }),
      });

      const data = await res.json();

      if (res.ok) {
        setMessage({ text: data.message, type: 'success' });
      } else {
        setMessage({ text: data.error || 'Failed to clear cache.', type: 'error' });
      }
    } catch (error) {
      setMessage({ text: 'Network error occurred.', type: 'error' });
    } finally {
      setLoadingType(null);
      setTimeout(() => setMessage({ text: '', type: '' }), 5000);
    }
  };

  return (
    <div className="max-w-7xl mx-auto space-y-6 pb-8">
      <div className="bg-white rounded-2xl p-6 border border-neutral-200 shadow-sm">
        <p className="text-[11px] font-bold tracking-[0.16em] uppercase text-neutral-400 mb-1">
          Edge Performance
        </p>
        <h1 className="text-2xl font-black uppercase tracking-wider text-black">Cache & Performance</h1>
        <p className="text-xs text-neutral-500 mt-1">Manage your application cache to ensure users see the latest updates.</p>
      </div>

      {message.text && (
        <div className={`p-4 rounded-2xl flex items-center gap-3 text-xs font-bold border ${
          message.type === 'success'
            ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
            : 'bg-red-50 text-red-700 border-red-200'
        }`}>
          <CheckCircle2 className="w-4 h-4 shrink-0" />
          <span>{message.text}</span>
        </div>
      )}

      <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
        {/* Clear All Cache */}
        <div className="bg-white p-6 rounded-2xl shadow-sm border border-neutral-200 hover:border-black transition-all flex flex-col justify-between">
          <div className="flex items-start gap-4 mb-6">
            <div className="w-11 h-11 bg-black text-white rounded-xl flex items-center justify-center shrink-0">
              <Trash2 className="w-5 h-5" />
            </div>
            <div>
              <h3 className="font-black uppercase tracking-wider text-black text-sm">Clear Entire Site Cache</h3>
              <p className="text-xs text-neutral-500 mt-1">Purges everything. Useful after massive product or settings updates.</p>
            </div>
          </div>
          <button
            onClick={() => handleClearCache('clear_all')}
            disabled={loadingType === 'clear_all'}
            className="w-full py-2.5 px-4 bg-black hover:bg-neutral-800 text-white font-bold uppercase tracking-wider text-xs rounded-xl flex justify-center items-center gap-2 disabled:opacity-60 transition-colors"
          >
            {loadingType === 'clear_all' ? <RefreshCw className="w-4 h-4 animate-spin" /> : 'Purge All Cache'}
          </button>
        </div>

        {/* Clear Products/Home Cache */}
        <div className="bg-white p-6 rounded-2xl shadow-sm border border-neutral-200 hover:border-black transition-all flex flex-col justify-between">
          <div className="flex items-start gap-4 mb-6">
            <div className="w-11 h-11 bg-neutral-100 text-black border border-neutral-200 rounded-xl flex items-center justify-center shrink-0">
              <Globe className="w-5 h-5" />
            </div>
            <div>
              <h3 className="font-black uppercase tracking-wider text-black text-sm">Clear Homepage Cache</h3>
              <p className="text-xs text-neutral-500 mt-1">Clears the main homepage only. Use after changing banners or featured items.</p>
            </div>
          </div>
          <button
            onClick={() => handleClearCache('clear_path', '/')}
            disabled={loadingType === 'clear_path'}
            className="w-full py-2.5 px-4 bg-white border border-black text-black hover:bg-black hover:text-white font-bold uppercase tracking-wider text-xs rounded-xl flex justify-center items-center gap-2 disabled:opacity-60 transition-colors"
          >
            {loadingType === 'clear_path' ? <RefreshCw className="w-4 h-4 animate-spin" /> : 'Refresh Homepage'}
          </button>
        </div>
      </div>
    </div>
  );
}
