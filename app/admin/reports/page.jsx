'use client';

import { useState, useEffect } from 'react';
import {
  Download,
  FileText,
  BarChart3,
  PieChart,
  TrendingUp,
  Calendar,
  Loader2
} from 'lucide-react';

export default function ReportsPage() {
  const [dateRange, setDateRange] = useState('30');
  const [stats, setStats] = useState({
    totalRevenue: 0,
    totalOrders: 0,
    averageOrderValue: 0,
    conversionRate: 0,
    orders: []
  });
  const [loading, setLoading] = useState(true);

  const reportTypes = [
    { id: 'sales', name: 'Sales Report', icon: TrendingUp, description: 'Track sales performance and revenue' },
    { id: 'products', name: 'Product Report', icon: BarChart3, description: 'Product performance and inventory' },
    { id: 'customers', name: 'Customer Report', icon: FileText, description: 'Customer acquisition and retention' },
    { id: 'categories', name: 'Category Report', icon: PieChart, description: 'Category-wise performance' },
  ];

  useEffect(() => {
    fetchReportData();
  }, [dateRange]);

  const fetchReportData = async () => {
    setLoading(true);
    try {
      const res = await fetch(`/api/admin/reports?days=${dateRange === 'custom' ? 30 : dateRange}`);
      if (res.ok) {
        const json = await res.json();
        if (json.success) {
          setStats(json.data);
        }
      }
    } catch (error) {
      console.error('Error fetching reports:', error);
    } finally {
      setLoading(false);
    }
  };

  const generatePDF = async (type) => {
    const jspdfMod = await import('jspdf');
    const JsPDF = jspdfMod?.jsPDF || jspdfMod?.default?.jsPDF || jspdfMod?.default;
    const autoTableMod = await import('jspdf-autotable');
    const autoTable = autoTableMod?.default?.default || autoTableMod?.default || autoTableMod?.autoTable;

    const doc = new JsPDF();

    doc.setFontSize(20);
    doc.text('Vestro Wear House Admin Report', 14, 22);

    doc.setFontSize(12);
    doc.text(`Report Type: ${type.toUpperCase()}`, 14, 32);
    doc.text(`Date Range: Last ${dateRange} days`, 14, 40);
    doc.text(`Generated At: ${new Date().toLocaleString()}`, 14, 48);

    if (type === 'sales') {
      doc.text(`Total Revenue: Tk ${Number(stats.totalRevenue || 0).toFixed(2)}`, 14, 60);
      doc.text(`Total Orders: ${stats.totalOrders || 0}`, 14, 68);
      doc.text(`Average Order Value: Tk ${Number(stats.averageOrderValue || 0).toFixed(2)}`, 14, 76);
      doc.text(`Conversion Rate: ${stats.conversionRate || 0}%`, 14, 84);

      if (stats.orders && stats.orders.length > 0) {
        const tableOpts = {
          startY: 95,
          head: [['Order ID', 'Date', 'Status', 'Amount (Tk)']],
          body: stats.orders.slice(0, 50).map((o) => [
            String(o.order_number || o.id || '').substring(0, 14),
            o.created_at ? new Date(o.created_at).toLocaleDateString() : 'N/A',
            o.status || 'Completed',
            Number(o.total ?? o.total_amount ?? 0).toFixed(2),
          ]),
        };
        if (typeof autoTable === 'function') {
          autoTable(doc, tableOpts);
        } else if (typeof doc.autoTable === 'function') {
          doc.autoTable(tableOpts);
        }
      }
    } else {
      doc.text('Detailed data for this report type is under development.', 14, 60);
    }

    doc.save(`VestroWearHouse_${type}_Report.pdf`);
  };

  return (
    <div className="max-w-7xl mx-auto space-y-6 pb-8">
      <div className="bg-white rounded-2xl p-6 border border-neutral-200 shadow-sm flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <p className="text-[11px] font-bold tracking-[0.16em] uppercase text-neutral-400 mb-1">
            Export Center
          </p>
          <h1 className="text-2xl font-black uppercase tracking-wider text-black">Reports</h1>
          <p className="text-xs text-neutral-500 mt-1">Generate and download business performance reports</p>
        </div>

        <div className="flex items-center gap-2">
          <Calendar className="w-4 h-4 text-neutral-500" />
          <select
            value={dateRange}
            onChange={(e) => setDateRange(e.target.value)}
            className="px-4 py-2 bg-white border border-neutral-200 rounded-xl text-xs font-bold uppercase tracking-wider text-black focus:outline-none focus:border-black"
          >
            <option value="7">Last 7 days</option>
            <option value="30">Last 30 days</option>
            <option value="90">Last 90 days</option>
            <option value="365">Last year</option>
          </select>
        </div>
      </div>

      {/* Report Types */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
        {reportTypes.map((report) => (
          <div key={report.id} className="bg-white rounded-2xl border border-neutral-200 hover:border-black transition-all shadow-sm p-6">
            <div className="flex items-start gap-4">
              <div className="w-11 h-11 bg-black text-white rounded-xl flex items-center justify-center shrink-0">
                <report.icon className="w-5 h-5" />
              </div>
              <div className="flex-1">
                <div className="flex items-center justify-between mb-1">
                  <h3 className="font-black uppercase tracking-wider text-sm text-black">{report.name}</h3>
                  {report.id !== 'sales' && (
                    <span className="text-[10px] bg-amber-50 text-amber-700 px-2.5 py-0.5 rounded-full font-bold uppercase tracking-wider border border-amber-200">
                      Under Development
                    </span>
                  )}
                </div>
                <p className="text-neutral-500 text-xs mb-4">{report.description}</p>
                <div className="flex gap-2">
                  {report.id === 'sales' ? (
                    <button
                      onClick={() => generatePDF(report.id)}
                      className="px-4 py-2 bg-black text-white rounded-xl hover:bg-neutral-800 flex items-center gap-2 text-xs font-bold uppercase tracking-wider transition-colors"
                    >
                      <Download className="w-3.5 h-3.5" />
                      Download PDF
                    </button>
                  ) : (
                    <button
                      disabled
                      className="px-4 py-2 bg-neutral-100 text-neutral-400 rounded-xl cursor-not-allowed flex items-center gap-2 text-xs font-bold uppercase tracking-wider border border-neutral-200"
                    >
                      <Download className="w-3.5 h-3.5" />
                      Under Development
                    </button>
                  )}
                </div>
              </div>
            </div>
          </div>
        ))}
      </div>

      {/* Quick Stats */}
      <div className="bg-white rounded-2xl border border-neutral-200 shadow-sm p-6 relative">
        {loading && (
          <div className="absolute inset-0 bg-white/70 flex items-center justify-center z-10 rounded-2xl">
            <Loader2 className="w-7 h-7 animate-spin text-black" />
          </div>
        )}
        <h2 className="text-base font-black uppercase tracking-wider text-black mb-4">Quick Summary (Last {dateRange} days)</h2>
        <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
          <div className="p-4 bg-neutral-50 rounded-xl border border-neutral-200">
            <p className="text-[11px] font-bold uppercase tracking-wider text-neutral-400">Total Revenue</p>
            <p className="text-2xl font-black text-black mt-1">৳{stats.totalRevenue.toLocaleString(undefined, { minimumFractionDigits: 2 })}</p>
          </div>
          <div className="p-4 bg-neutral-50 rounded-xl border border-neutral-200">
            <p className="text-[11px] font-bold uppercase tracking-wider text-neutral-400">Total Orders</p>
            <p className="text-2xl font-black text-black mt-1">{stats.totalOrders}</p>
          </div>
          <div className="p-4 bg-neutral-50 rounded-xl border border-neutral-200">
            <p className="text-[11px] font-bold uppercase tracking-wider text-neutral-400">Average Order Value</p>
            <p className="text-2xl font-black text-black mt-1">৳{stats.averageOrderValue.toLocaleString(undefined, { minimumFractionDigits: 2 })}</p>
          </div>
          <div className="p-4 bg-neutral-50 rounded-xl border border-neutral-200">
            <p className="text-[11px] font-bold uppercase tracking-wider text-neutral-400">Conversion Rate</p>
            <p className="text-2xl font-black text-black mt-1">{stats.conversionRate}%</p>
          </div>
        </div>
      </div>
    </div>
  );
}
