'use client';

import { useState, useEffect } from 'react';
import {
  DollarSign, ShoppingCart, Target,
  BarChart3, Download, ArrowUp, ArrowDown
} from 'lucide-react';

export default function MarketingIntelPage() {
  const [timeRange, setTimeRange] = useState('30');
  const [loading, setLoading] = useState(true);
  const [data, setData] = useState({
    kpiData: {
      revenue: { value: 0, change: 0, trend: 'up' },
      orders: { value: 0, change: 0, trend: 'up' },
      conversionRate: { value: 0, change: 0, trend: 'up' },
      avgOrderValue: { value: 0, change: 0, trend: 'up' },
    },
    campaigns: [],
    channels: [],
    topProducts: []
  });

  useEffect(() => {
    const fetchData = async () => {
      setLoading(true);
      try {
        const res = await fetch(`/api/admin/intelligence/marketing?days=${timeRange}`);
        if (res.ok) {
          const json = await res.json();
          setData(json);
        }
      } catch (error) {
        console.error('Failed to fetch marketing intel data', error);
      } finally {
        setLoading(false);
      }
    };
    fetchData();
  }, [timeRange]);

  const { kpiData, campaigns, channels, topProducts } = data;

  const handleExportCSV = () => {
    const rows = [
      ['Metric', 'Value', 'Change %'],
      ['Total Revenue (BDT)', kpiData.revenue?.value || 0, `${kpiData.revenue?.change || 0}%`],
      ['Total Orders', kpiData.orders?.value || 0, `${kpiData.orders?.change || 0}%`],
      ['Conversion Rate', `${kpiData.conversionRate?.value || 0}%`, `${kpiData.conversionRate?.change || 0}%`],
      ['Avg Order Value (BDT)', kpiData.avgOrderValue?.value || 0, `${kpiData.avgOrderValue?.change || 0}%`],
      [],
      ['Channel', 'Visitors', 'Attributed Revenue (BDT)', 'Share %'],
      ...(channels || []).map((c) => [c.channel, c.visitors, c.revenue, `${c.percentage}%`]),
      [],
      ['Top Product', 'Units Sold', 'Revenue (BDT)'],
      ...(topProducts || []).map((p) => [`"${String(p.name || '').replace(/"/g, '""')}"`, p.sales, p.revenue]),
    ];
    const csv = 'data:text/csv;charset=utf-8,' + rows.map((r) => r.join(',')).join('\n');
    const a = document.createElement('a');
    a.href = encodeURI(csv);
    a.download = `vestro_marketing_intel_${timeRange}d_${new Date().toISOString().slice(0, 10)}.csv`;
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
            Growth & ROI
          </p>
          <h1 className="text-2xl font-black uppercase tracking-wider text-black">Marketing Intelligence</h1>
          <p className="text-xs text-neutral-500 mt-1">Track campaign performance and channel attribution</p>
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

      {/* KPI Cards */}
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
        {[
          { label: 'Total Revenue', val: `৳${kpiData.revenue.value.toLocaleString()}`, meta: kpiData.revenue, Icon: DollarSign },
          { label: 'Total Orders', val: kpiData.orders.value.toLocaleString(), meta: kpiData.orders, Icon: ShoppingCart },
          { label: 'Conversion Rate', val: `${kpiData.conversionRate.value}%`, meta: kpiData.conversionRate, Icon: Target },
          { label: 'Avg Order Value', val: `৳${kpiData.avgOrderValue.value}`, meta: kpiData.avgOrderValue, Icon: BarChart3 },
        ].map(({ label, val, meta, Icon }) => (
          <div key={label} className="bg-white rounded-2xl p-6 border border-neutral-200 hover:border-black transition-all shadow-sm">
            <div className="flex items-center justify-between mb-4">
              <div className="w-11 h-11 bg-black text-white rounded-xl flex items-center justify-center">
                <Icon className="w-5 h-5" />
              </div>
              <span className={`flex items-center text-xs font-bold ${meta.trend === 'up' ? 'text-emerald-600' : 'text-red-600'}`}>
                {meta.trend === 'up' ? <ArrowUp className="w-3.5 h-3.5 mr-0.5" /> : <ArrowDown className="w-3.5 h-3.5 mr-0.5" />}
                {Math.abs(meta.change)}%
              </span>
            </div>
            <p className="text-[11px] font-bold uppercase tracking-[0.14em] text-neutral-400">{label}</p>
            <p className="text-2xl font-black text-black mt-1">{val}</p>
          </div>
        ))}
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Marketing Campaigns */}
        <div className="bg-white rounded-2xl border border-neutral-200 shadow-sm overflow-hidden">
          <div className="p-6 border-b border-neutral-200">
            <h2 className="text-base font-black uppercase tracking-wider text-black">Active Campaigns</h2>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full">
              <thead className="bg-neutral-50 border-b border-neutral-200">
                <tr>
                  <th className="px-6 py-3.5 text-left text-[10px] font-bold text-neutral-500 uppercase tracking-[0.14em]">Campaign</th>
                  <th className="px-6 py-3.5 text-left text-[10px] font-bold text-neutral-500 uppercase tracking-[0.14em]">Status</th>
                  <th className="px-6 py-3.5 text-left text-[10px] font-bold text-neutral-500 uppercase tracking-[0.14em]">Budget</th>
                  <th className="px-6 py-3.5 text-left text-[10px] font-bold text-neutral-500 uppercase tracking-[0.14em]">ROI</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-neutral-100 text-xs">
                {campaigns.map((campaign) => (
                  <tr key={campaign.id} className="hover:bg-neutral-50">
                    <td className="px-6 py-4 font-bold text-black">{campaign.name}</td>
                    <td className="px-6 py-4">
                      <span className={`px-2.5 py-0.5 rounded-full text-[10px] font-bold uppercase tracking-wider border ${
                        campaign.status === 'active' ? 'bg-emerald-50 text-emerald-700 border-emerald-200' :
                        campaign.status === 'paused' ? 'bg-amber-50 text-amber-700 border-amber-200' :
                        'bg-neutral-100 text-neutral-600 border-neutral-200'
                      }`}>
                        {campaign.status}
                      </span>
                    </td>
                    <td className="px-6 py-4">
                      <div className="text-xs font-mono text-neutral-700">৳{campaign.spent.toLocaleString()} / ৳{campaign.budget.toLocaleString()}</div>
                      <div className="w-24 bg-neutral-200 rounded-full h-1.5 mt-1.5 overflow-hidden">
                        <div className="bg-black h-1.5 rounded-full" style={{ width: `${(campaign.spent / campaign.budget) * 100}%` }} />
                      </div>
                    </td>
                    <td className="px-6 py-4">
                      <span className="text-emerald-600 font-bold">{campaign.roi}%</span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>

        {/* Channel Performance */}
        <div className="bg-white rounded-2xl border border-neutral-200 shadow-sm p-6">
          <h2 className="text-base font-black uppercase tracking-wider text-black mb-4">Channel Performance</h2>
          <div className="space-y-4">
            {channels.map((channel, index) => (
              <div key={index}>
                <div className="flex justify-between text-xs mb-1.5">
                  <span className="font-bold text-neutral-800">{channel.channel}</span>
                  <span className="text-neutral-500 font-mono">৳{channel.revenue.toLocaleString()} ({channel.percentage}%)</span>
                </div>
                <div className="w-full bg-neutral-100 rounded-full h-2 overflow-hidden">
                  <div
                    className="bg-black h-2 rounded-full transition-all"
                    style={{ width: `${channel.percentage}%` }}
                  />
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* Top Products */}
      <div className="bg-white rounded-2xl border border-neutral-200 shadow-sm overflow-hidden">
        <div className="p-6 border-b border-neutral-200">
          <h2 className="text-base font-black uppercase tracking-wider text-black">Top Performing Products</h2>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full">
            <thead className="bg-neutral-50 border-b border-neutral-200">
              <tr>
                <th className="px-6 py-3.5 text-left text-[10px] font-bold text-neutral-500 uppercase tracking-[0.14em]">Product</th>
                <th className="px-6 py-3.5 text-left text-[10px] font-bold text-neutral-500 uppercase tracking-[0.14em]">Sales</th>
                <th className="px-6 py-3.5 text-left text-[10px] font-bold text-neutral-500 uppercase tracking-[0.14em]">Revenue</th>
                <th className="px-6 py-3.5 text-left text-[10px] font-bold text-neutral-500 uppercase tracking-[0.14em]">Growth</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-neutral-100 text-xs">
              {topProducts.map((product) => (
                <tr key={product.id} className="hover:bg-neutral-50">
                  <td className="px-6 py-4 font-bold text-black">{product.name}</td>
                  <td className="px-6 py-4 font-mono">{product.sales}</td>
                  <td className="px-6 py-4 font-mono font-bold text-black">৳{product.revenue.toLocaleString()}</td>
                  <td className="px-6 py-4">
                    <span className={`flex items-center font-bold ${product.growth >= 0 ? 'text-emerald-600' : 'text-red-600'}`}>
                      {product.growth >= 0 ? <ArrowUp className="w-3.5 h-3.5 mr-0.5" /> : <ArrowDown className="w-3.5 h-3.5 mr-0.5" />}
                      {Math.abs(product.growth)}%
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
