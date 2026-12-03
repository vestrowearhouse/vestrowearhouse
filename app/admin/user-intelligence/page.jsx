'use client';

import { useState, useEffect } from 'react';
import {
  Users, TrendingUp, TrendingDown, Eye, Clock, MapPin, Smartphone,
  Download, AlertCircle
} from 'lucide-react';

export default function UserIntelligencePage() {
  const [timeRange, setTimeRange] = useState('30');
  const [loading, setLoading] = useState(true);
  const [data, setData] = useState({
    stats: { totalUsers: 0, newUsers: 0, activeUsers: 0, bounceRate: 0, avgSessionDuration: '0' },
    topUsers: [],
    userLocations: [],
    userDevices: [],
    userBehavior: []
  });

  useEffect(() => {
    const fetchData = async () => {
      setLoading(true);
      try {
        const res = await fetch(`/api/admin/intelligence/users?days=${timeRange}`);
        if (res.ok) {
          const json = await res.json();
          setData(json);
        }
      } catch (error) {
        console.error('Failed to fetch user intelligence data', error);
      } finally {
        setLoading(false);
      }
    };
    fetchData();
  }, [timeRange]);

  const { stats, topUsers, userLocations, userDevices, userBehavior } = data;

  const handleExportCSV = () => {
    const rows = [
      ['Metric', 'Value'],
      ['Registered Users', stats.totalUsers || 0],
      ['New Users', stats.newUsers || 0],
      ['Active Users', stats.activeUsers || 0],
      ['Bounce Rate', stats.bounceRate ?? 'N/A'],
      ['Avg Session Duration', stats.avgSessionDuration || 'N/A'],
      [],
      ['Location / Country', 'Visitors', 'Share %'],
      ...(userLocations || []).map((l) => [`"${String(l.country || '').replace(/"/g, '""')}"`, l.count || l.visitors || 0, `${l.percentage || 0}%`]),
      [],
      ['Device', 'Count', 'Share %'],
      ...(userDevices || []).map((d) => [d.device || d.name || '', d.count || d.value || 0, `${d.percentage || 0}%`]),
    ];
    const csv = 'data:text/csv;charset=utf-8,' + rows.map((r) => r.join(',')).join('\n');
    const a = document.createElement('a');
    a.href = encodeURI(csv);
    a.download = `vestro_user_intel_${timeRange}d_${new Date().toISOString().slice(0, 10)}.csv`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
  };

  if (loading) {
    return (
      <div className="max-w-7xl mx-auto animate-pulse space-y-6">
        <div className="h-20 bg-white border border-neutral-200 rounded-2xl" />
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
          {[1, 2, 3, 4].map(i => <div key={i} className="h-32 bg-white border border-neutral-200 rounded-2xl" />)}
        </div>
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          <div className="h-64 bg-white border border-neutral-200 rounded-2xl" />
          <div className="h-64 bg-white border border-neutral-200 rounded-2xl" />
        </div>
      </div>
    );
  }

  return (
    <div className="max-w-7xl mx-auto space-y-6 pb-8">
      <div className="bg-white rounded-2xl p-6 border border-neutral-200 shadow-sm flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <p className="text-[11px] font-bold tracking-[0.16em] uppercase text-neutral-400 mb-1">
            Customer Telemetry
          </p>
          <h1 className="text-2xl font-black uppercase tracking-wider text-black">User Intelligence</h1>
          <p className="text-xs text-neutral-500 mt-1">Understand your users behavior and demographics</p>
        </div>
        <div className="flex gap-2">
          <select
            value={timeRange}
            onChange={(e) => setTimeRange(e.target.value)}
            className="px-4 py-2 bg-white border border-neutral-200 rounded-xl text-xs font-bold uppercase tracking-wider text-black focus:outline-none focus:border-black"
          >
            <option value="7">Last 7 days</option>
            <option value="30">Last 30 days</option>
            <option value="90">Last 90 days</option>
          </select>
          <button
            type="button"
            onClick={handleExportCSV}
            className="px-4 py-2 bg-black hover:bg-neutral-800 text-white rounded-xl text-xs font-bold uppercase tracking-wider flex items-center gap-2 transition-colors cursor-pointer"
          >
            <Download className="w-3.5 h-3.5" />
            Export
          </button>
        </div>
      </div>

      {/* Stats Grid */}
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white rounded-2xl p-6 border border-neutral-200 hover:border-black transition-all shadow-sm">
          <div className="flex items-center justify-between mb-4">
            <div className="w-11 h-11 bg-black text-white rounded-xl flex items-center justify-center">
              <Users className="w-5 h-5" />
            </div>
            {stats.deltas?.totalUsers !== null && stats.deltas?.totalUsers !== undefined ? (
              <span className={`flex items-center text-xs font-bold ${stats.deltas.totalUsers >= 0 ? 'text-emerald-600' : 'text-red-600'}`}>
                {stats.deltas.totalUsers >= 0 ? <TrendingUp className="w-3.5 h-3.5 mr-1" /> : <TrendingDown className="w-3.5 h-3.5 mr-1" />}
                {stats.deltas.totalUsers >= 0 ? '+' : ''}{stats.deltas.totalUsers}%
              </span>
            ) : null}
          </div>
          <p className="text-[11px] font-bold uppercase tracking-[0.14em] text-neutral-400">Registered Users</p>
          <p className="text-2xl font-black text-black mt-1">{(stats.totalUsers || 0).toLocaleString()}</p>
        </div>

        <div className="bg-white rounded-2xl p-6 border border-neutral-200 hover:border-black transition-all shadow-sm">
          <div className="flex items-center justify-between mb-4">
            <div className="w-11 h-11 bg-black text-white rounded-xl flex items-center justify-center">
              <Eye className="w-5 h-5" />
            </div>
          </div>
          <p className="text-[11px] font-bold uppercase tracking-[0.14em] text-neutral-400">Unique Visitors</p>
          <p className="text-2xl font-black text-black mt-1">{(stats.uniqueVisitors || 0).toLocaleString()}</p>
        </div>

        <div className="bg-white rounded-2xl p-6 border border-neutral-200 hover:border-black transition-all shadow-sm">
          <div className="flex items-center justify-between mb-4">
            <div className="w-11 h-11 bg-black text-white rounded-xl flex items-center justify-center">
              <Clock className="w-5 h-5" />
            </div>
          </div>
          <p className="text-[11px] font-bold uppercase tracking-[0.14em] text-neutral-400">Avg Session Duration</p>
          <p className="text-2xl font-black text-black mt-1">{stats.avgSessionDuration || 'N/A'}</p>
        </div>

        <div className="bg-white rounded-2xl p-6 border border-neutral-200 hover:border-black transition-all shadow-sm">
          <div className="flex items-center justify-between mb-4">
            <div className="w-11 h-11 bg-black text-white rounded-xl flex items-center justify-center">
              <AlertCircle className="w-5 h-5" />
            </div>
          </div>
          <p className="text-[11px] font-bold uppercase tracking-[0.14em] text-neutral-400">Bounce Rate</p>
          <p className="text-2xl font-black text-black mt-1">{stats.bounceRate !== undefined ? `${stats.bounceRate}%` : 'N/A'}</p>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* User Locations */}
        <div className="bg-white rounded-2xl border border-neutral-200 shadow-sm p-6">
          <h2 className="text-base font-black uppercase tracking-wider text-black mb-4">User Locations</h2>
          <div className="space-y-3.5">
            {userLocations.map((location, index) => (
              <div key={index}>
                <div className="flex justify-between text-xs mb-1.5">
                  <span className="flex items-center gap-2 font-semibold text-neutral-800">
                    <MapPin className="w-3.5 h-3.5 text-neutral-400" />
                    {location.country}
                  </span>
                  <span className="text-neutral-500 font-mono">{location.users} users ({location.percentage}%)</span>
                </div>
                <div className="w-full bg-neutral-100 rounded-full h-2 overflow-hidden">
                  <div
                    className="bg-black h-2 rounded-full transition-all"
                    style={{ width: `${location.percentage}%` }}
                  />
                </div>
              </div>
            ))}
          </div>
        </div>

        {/* User Devices */}
        <div className="bg-white rounded-2xl border border-neutral-200 shadow-sm p-6">
          <h2 className="text-base font-black uppercase tracking-wider text-black mb-4">Device Usage</h2>
          <div className="space-y-3.5">
            {userDevices.map((device, index) => (
              <div key={index}>
                <div className="flex justify-between text-xs mb-1.5">
                  <span className="flex items-center gap-2 font-semibold text-neutral-800">
                    <Smartphone className="w-3.5 h-3.5 text-neutral-400" />
                    {device.device}
                  </span>
                  <span className="text-neutral-500 font-mono">{device.users} users ({device.percentage}%)</span>
                </div>
                <div className="w-full bg-neutral-100 rounded-full h-2 overflow-hidden">
                  <div
                    className="bg-neutral-800 h-2 rounded-full transition-all"
                    style={{ width: `${device.percentage}%` }}
                  />
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* User Behavior Funnel */}
      <div className="bg-white rounded-2xl border border-neutral-200 shadow-sm p-6">
        <h2 className="text-base font-black uppercase tracking-wider text-black mb-4">User Behavior Funnel</h2>
        <div className="space-y-3">
          {userBehavior.map((behavior, index) => (
            <div key={index} className="flex items-center gap-4">
              <div className="w-36 text-xs font-semibold text-neutral-700">{behavior.action}</div>
              <div className="flex-1">
                <div className="w-full bg-neutral-100 rounded-full h-6 overflow-hidden">
                  <div
                    className="bg-black h-6 rounded-full flex items-center justify-end pr-2.5"
                    style={{ width: `${Math.max(behavior.percentage, 8)}%` }}
                  >
                    <span className="text-white text-[11px] font-bold">{behavior.percentage}%</span>
                  </div>
                </div>
              </div>
              <div className="w-20 text-xs font-mono font-bold text-black text-right">{behavior.count.toLocaleString()}</div>
            </div>
          ))}
        </div>
      </div>

      {/* Top Users */}
      <div className="bg-white rounded-2xl border border-neutral-200 shadow-sm overflow-hidden">
        <div className="p-6 border-b border-neutral-200">
          <h2 className="text-base font-black uppercase tracking-wider text-black">Top Active Users</h2>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full">
            <thead className="bg-neutral-50 border-b border-neutral-200">
              <tr>
                <th className="px-6 py-3.5 text-left text-[10px] font-bold text-neutral-500 uppercase tracking-[0.14em]">User</th>
                <th className="px-6 py-3.5 text-left text-[10px] font-bold text-neutral-500 uppercase tracking-[0.14em]">Visits</th>
                <th className="px-6 py-3.5 text-left text-[10px] font-bold text-neutral-500 uppercase tracking-[0.14em]">Last Active</th>
                <th className="px-6 py-3.5 text-left text-[10px] font-bold text-neutral-500 uppercase tracking-[0.14em]">Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-neutral-100 text-xs">
              {topUsers.map((user) => (
                <tr key={user.id} className="hover:bg-neutral-50 transition-colors">
                  <td className="px-6 py-4">
                    <div>
                      <p className="font-bold text-black">{user.name}</p>
                      <p className="text-[11px] text-neutral-500">{user.email}</p>
                    </div>
                  </td>
                  <td className="px-6 py-4 font-mono font-bold text-black">{user.visits}</td>
                  <td className="px-6 py-4 text-neutral-500">{user.lastActive}</td>
                  <td className="px-6 py-4">
                    <span className={`px-2.5 py-0.5 rounded-full text-[10px] font-bold uppercase tracking-wider border ${
                      user.status === 'active'
                        ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                        : 'bg-neutral-100 text-neutral-600 border-neutral-200'
                    }`}>
                      {user.status}
                    </span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
