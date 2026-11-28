'use client';

import { useState, useEffect } from 'react';
import { LineChart, Line, PieChart, Pie, Cell, XAxis, YAxis, CartesianGrid, Tooltip, Legend, ResponsiveContainer } from 'recharts';
import { Users, Eye, RefreshCw, Monitor, Globe } from 'lucide-react';

const COLORS = ['#000000', '#404040', '#737373', '#a3a3a3', '#d4d4d4', '#171717'];

export default function AnalyticsDashboard() {
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);

  const fetchAnalytics = async () => {
    setLoading(true);
    try {
      const res = await fetch('/api/admin/analytics');
      const json = await res.json();
      if (json.success) {
        setData(json.data);
      }
    } catch (error) {
      console.error('Failed to fetch analytics', error);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchAnalytics();
  }, []);

  if (loading && !data) {
    return (
      <div className="flex items-center justify-center h-64">
        <RefreshCw className="w-8 h-8 animate-spin text-black" />
      </div>
    );
  }

  if (!data) return <div className="text-center py-10 text-neutral-500">No data available yet. Ensure database setup is run.</div>;

  return (
    <div className="max-w-7xl mx-auto space-y-6 pb-8">
      <div className="bg-white rounded-2xl p-6 border border-neutral-200 shadow-sm flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <p className="text-[11px] font-bold tracking-[0.16em] uppercase text-neutral-400 mb-1">
            Traffic & Behavior
          </p>
          <h1 className="text-2xl font-black uppercase tracking-wider text-black">Analytics Overview</h1>
          <p className="text-xs text-neutral-500 mt-1">Self-hosted tracking overview (Last 30 Days)</p>
        </div>
        <button
          onClick={fetchAnalytics}
          className="flex items-center gap-2 px-4 py-2.5 bg-black hover:bg-neutral-800 text-white text-xs font-bold uppercase tracking-wider rounded-xl transition-colors self-start sm:self-auto"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
          Refresh
        </button>
      </div>

      {/* Top Cards */}
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white p-6 rounded-2xl border border-neutral-200 hover:border-black transition-all shadow-sm flex items-center gap-4">
          <div className="w-11 h-11 bg-black text-white rounded-xl flex items-center justify-center shrink-0">
            <Eye className="w-5 h-5" />
          </div>
          <div>
            <p className="text-[11px] font-bold uppercase tracking-[0.14em] text-neutral-400">Total Page Views</p>
            <p className="text-2xl font-black text-black mt-0.5">{data.totalViews.toLocaleString()}</p>
          </div>
        </div>
        <div className="bg-white p-6 rounded-2xl border border-neutral-200 hover:border-black transition-all shadow-sm flex items-center gap-4">
          <div className="w-11 h-11 bg-black text-white rounded-xl flex items-center justify-center shrink-0">
            <Users className="w-5 h-5" />
          </div>
          <div>
            <p className="text-[11px] font-bold uppercase tracking-[0.14em] text-neutral-400">Unique Visitors</p>
            <p className="text-2xl font-black text-black mt-0.5">{data.uniqueVisitors.toLocaleString()}</p>
          </div>
        </div>
        <div className="bg-white p-6 rounded-2xl border border-neutral-200 hover:border-black transition-all shadow-sm flex items-center gap-4">
          <div className="w-11 h-11 bg-black text-white rounded-xl flex items-center justify-center shrink-0">
            <Monitor className="w-5 h-5" />
          </div>
          <div>
            <p className="text-[11px] font-bold uppercase tracking-[0.14em] text-neutral-400">Top Device</p>
            <p className="text-xl font-black text-black capitalize mt-0.5">
              {data.devices.length > 0 ? data.devices[0].name : 'N/A'}
            </p>
          </div>
        </div>
        <div className="bg-white p-6 rounded-2xl border border-neutral-200 hover:border-black transition-all shadow-sm flex items-center gap-4">
          <div className="w-11 h-11 bg-black text-white rounded-xl flex items-center justify-center shrink-0">
            <Globe className="w-5 h-5" />
          </div>
          <div>
            <p className="text-[11px] font-bold uppercase tracking-[0.14em] text-neutral-400">Top Browser</p>
            <p className="text-xl font-black text-black capitalize mt-0.5">
              {data.browsers.length > 0 ? data.browsers[0].name : 'N/A'}
            </p>
          </div>
        </div>
      </div>

      {/* Traffic Chart */}
      <div className="bg-white p-6 rounded-2xl border border-neutral-200 shadow-sm">
        <div className="mb-6">
          <h3 className="text-base font-black uppercase tracking-wider text-black">Traffic (Last 7 Days)</h3>
          <p className="text-xs text-neutral-400 uppercase tracking-wider mt-0.5">Page views vs unique sessions</p>
        </div>
        <div className="h-80 w-full">
          <ResponsiveContainer width="100%" height="100%">
            <LineChart data={data.trafficChartData} margin={{ top: 5, right: 20, bottom: 5, left: 0 }}>
              <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#f0f0f0" />
              <XAxis dataKey="date" axisLine={false} tickLine={false} tick={{ fill: '#737373', fontSize: 11 }} dy={10} />
              <YAxis axisLine={false} tickLine={false} tick={{ fill: '#737373', fontSize: 11 }} dx={-10} />
              <Tooltip
                contentStyle={{ borderRadius: '12px', border: '1px solid #e5e5e5', boxShadow: '0 4px 12px rgb(0 0 0 / 0.08)' }}
              />
              <Legend verticalAlign="top" height={36} />
              <Line type="monotone" name="Page Views" dataKey="views" stroke="#000000" strokeWidth={2.5} dot={{ r: 3.5, fill: '#000000' }} activeDot={{ r: 5 }} />
              <Line type="monotone" name="Unique Visitors" dataKey="visitors" stroke="#737373" strokeWidth={2.5} strokeDasharray="5 5" dot={{ r: 3.5, fill: '#737373' }} />
            </LineChart>
          </ResponsiveContainer>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* Top Pages Table */}
        <div className="bg-white p-6 rounded-2xl border border-neutral-200 shadow-sm lg:col-span-2">
          <h3 className="text-base font-black uppercase tracking-wider text-black mb-4">Top Pages Visited</h3>
          <div className="overflow-x-auto">
            <table className="w-full text-left">
              <thead>
                <tr className="border-b border-neutral-200">
                  <th className="pb-3 text-[11px] font-bold text-neutral-400 uppercase tracking-wider">Path</th>
                  <th className="pb-3 text-[11px] font-bold text-neutral-400 uppercase tracking-wider text-right">Views</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-neutral-100">
                {data.topPages.length > 0 ? data.topPages.map((page, idx) => (
                  <tr key={idx} className="hover:bg-neutral-50 transition-colors">
                    <td className="py-3 text-xs text-neutral-800 font-mono font-semibold">{page.path}</td>
                    <td className="py-3 text-xs font-black text-black text-right">{page.views.toLocaleString()}</td>
                  </tr>
                )) : (
                  <tr><td colSpan="2" className="py-4 text-center text-neutral-400 text-xs">No data available</td></tr>
                )}
              </tbody>
            </table>
          </div>
        </div>

        {/* Devices Pie Chart */}
        <div className="bg-white p-6 rounded-2xl border border-neutral-200 shadow-sm flex flex-col">
          <h3 className="text-base font-black uppercase tracking-wider text-black mb-4">Devices</h3>
          <div className="flex-1 h-64 relative">
            {data.devices.length > 0 ? (
              <ResponsiveContainer width="100%" height="100%">
                <PieChart>
                  <Pie
                    data={data.devices}
                    cx="50%"
                    cy="50%"
                    innerRadius={56}
                    outerRadius={82}
                    paddingAngle={4}
                    dataKey="value"
                  >
                    {data.devices.map((entry, index) => (
                      <Cell key={`cell-${index}`} fill={COLORS[index % COLORS.length]} />
                    ))}
                  </Pie>
                  <Tooltip contentStyle={{ borderRadius: '12px', border: '1px solid #e5e5e5' }} />
                  <Legend />
                </PieChart>
              </ResponsiveContainer>
            ) : (
              <div className="absolute inset-0 flex items-center justify-center text-neutral-400 text-xs">No data</div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
