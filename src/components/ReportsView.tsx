import React, { useMemo, useState } from 'react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Line,
  LineChart,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { Download } from 'lucide-react';
import type { Category, Customer, Order, Product } from '../types.ts';
import { downloadCsv, formatCompactINR, formatINR } from '../lib/format.ts';

type ReportGranularity = 'daily' | 'weekly' | 'monthly';

export function ReportsView({
  products,
  categories,
  customers,
  orders,
  theme,
}: {
  products: Product[];
  categories: Category[];
  customers: Customer[];
  orders: Order[];
  theme: 'light' | 'dark';
}) {
  const [granularity, setGranularity] = useState<ReportGranularity>('monthly');

  const activeOrders = useMemo(
    () => orders.filter((o) => o.status !== 'Cancelled'),
    [orders]
  );

  const summary = useMemo(() => {
    const totalRevenue = activeOrders.reduce((s, o) => s + o.finalAmount, 0);
    const totalOrders = activeOrders.length;
    const avgOrder = totalOrders > 0 ? totalRevenue / totalOrders : 0;
    const unitsSold = activeOrders.reduce(
      (s, o) => s + o.items.reduce((is, item) => is + item.quantity, 0),
      0
    );
    return { totalRevenue, totalOrders, avgOrder, unitsSold };
  }, [activeOrders]);

  const timeSeries = useMemo(() => {
    const now = new Date();
    const buckets: Array<{ key: string; label: string; revenue: number; orders: number }> = [];

    if (granularity === 'daily') {
      for (let i = 13; i >= 0; i--) {
        const d = new Date(now);
        d.setDate(now.getDate() - i);
        const key = d.toISOString().slice(0, 10);
        buckets.push({
          key,
          label: d.toLocaleDateString('en-IN', { day: '2-digit', month: 'short' }),
          revenue: 0,
          orders: 0,
        });
      }
      const map = new Map(buckets.map((b) => [b.key, b]));
      for (const o of activeOrders) {
        const key = new Date(o.orderDate).toISOString().slice(0, 10);
        const b = map.get(key);
        if (b) {
          b.revenue += o.finalAmount;
          b.orders += 1;
        }
      }
    } else if (granularity === 'weekly') {
      for (let i = 7; i >= 0; i--) {
        const end = new Date(now);
        end.setDate(now.getDate() - i * 7);
        end.setHours(23, 59, 59, 999);
        const start = new Date(end);
        start.setDate(end.getDate() - 6);
        start.setHours(0, 0, 0, 0);
        buckets.push({
          key: `${start.getTime()}_${end.getTime()}`,
          label: `${start.toLocaleDateString('en-IN', { day: '2-digit', month: 'short' })}`,
          revenue: 0,
          orders: 0,
        });
      }
      for (const o of activeOrders) {
        const ms = new Date(o.orderDate).getTime();
        for (const b of buckets) {
          const [s, e] = b.key.split('_').map(Number);
          if (ms >= s && ms <= e) {
            b.revenue += o.finalAmount;
            b.orders += 1;
            break;
          }
        }
      }
    } else {
      for (let i = 5; i >= 0; i--) {
        const d = new Date(now.getFullYear(), now.getMonth() - i, 1);
        const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
        buckets.push({
          key,
          label: d.toLocaleDateString('en-IN', { month: 'short', year: '2-digit' }),
          revenue: 0,
          orders: 0,
        });
      }
      const map = new Map(buckets.map((b) => [b.key, b]));
      for (const o of activeOrders) {
        const d = new Date(o.orderDate);
        const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
        const b = map.get(key);
        if (b) {
          b.revenue += o.finalAmount;
          b.orders += 1;
        }
      }
    }

    return buckets;
  }, [activeOrders, granularity]);

  const categoryPerformance = useMemo(() => {
    const productMap = new Map(products.map((p) => [p.id, p]));
    const catMap = new Map(
      categories.map((c) => [
        c.id,
        { id: c.id, name: c.name, color: c.colorHex, revenue: 0, units: 0, productCount: 0, stockValue: 0 },
      ])
    );

    for (const p of products) {
      const entry = catMap.get(p.categoryId);
      if (entry) {
        entry.productCount += 1;
        entry.stockValue += (p.discountPrice ?? p.price) * p.stock;
      }
    }
    for (const o of activeOrders) {
      for (const item of o.items) {
        const prod = productMap.get(item.productId);
        if (!prod) continue;
        const entry = catMap.get(prod.categoryId);
        if (entry) {
          entry.revenue += item.lineTotal;
          entry.units += item.quantity;
        }
      }
    }
    return Array.from(catMap.values()).sort((a, b) => b.revenue - a.revenue);
  }, [products, categories, activeOrders]);

  const bestSellingProducts = useMemo(() => {
    const map = new Map<string, { name: string; sku: string; units: number; revenue: number }>();
    for (const o of activeOrders) {
      for (const item of o.items) {
        const entry = map.get(item.productId) || {
          name: item.productName,
          sku: item.sku,
          units: 0,
          revenue: 0,
        };
        entry.units += item.quantity;
        entry.revenue += item.lineTotal;
        map.set(item.productId, entry);
      }
    }
    return Array.from(map.values())
      .sort((a, b) => b.revenue - a.revenue)
      .slice(0, 7);
  }, [activeOrders]);

  const topCustomers = useMemo(() => {
    const custMap = new Map(customers.map((c) => [c.id, c]));
    const totals = new Map<string, { name: string; city: string; orders: number; spent: number }>();
    for (const o of activeOrders) {
      const cust = custMap.get(o.customerId);
      const entry = totals.get(o.customerId) || {
        name: cust?.fullName || o.customerName,
        city: cust?.city || '—',
        orders: 0,
        spent: 0,
      };
      entry.orders += 1;
      entry.spent += o.finalAmount;
      totals.set(o.customerId, entry);
    }
    return Array.from(totals.values())
      .sort((a, b) => b.spent - a.spent)
      .slice(0, 6);
  }, [customers, activeOrders]);

  const inventoryReport = useMemo(() => {
    const totalStockUnits = products.reduce((s, p) => s + p.stock, 0);
    const totalValue = products.reduce((s, p) => s + (p.discountPrice ?? p.price) * p.stock, 0);
    const lowStock = products.filter((p) => p.stock > 0 && p.stock <= p.lowStockThreshold).length;
    const outOfStock = products.filter((p) => p.stock === 0).length;
    return { totalStockUnits, totalValue, lowStock, outOfStock };
  }, [products]);

  const axisColor = theme === 'dark' ? '#94A3B8' : '#64748B';
  const gridColor = theme === 'dark' ? '#1E293B' : '#E2E8F0';
  const tooltipBg = theme === 'dark' ? '#0F172A' : '#FFFFFF';
  const tooltipBorder = theme === 'dark' ? '#334155' : '#E2E8F0';

  const handleExportCsv = () => {
    downloadCsv(
      `shopsphere-${granularity}-sales-report.csv`,
      ['Period', 'Orders', 'Revenue (INR)'],
      timeSeries.map((row) => [row.label, row.orders, Math.round(row.revenue)])
    );
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-slate-900 dark:text-white tracking-tight">
            Reports &amp; Analytics
          </h1>
          <p className="text-sm text-slate-500 dark:text-slate-400 mt-1">
            Interactive charts generated directly from live ShopSphere orders, customers, and stock data.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <div className="inline-flex p-1 bg-slate-100 dark:bg-slate-800 rounded-lg">
            {(['daily', 'weekly', 'monthly'] as const).map((g) => (
              <button
                key={g}
                type="button"
                onClick={() => setGranularity(g)}
                className={`px-3 py-1.5 text-xs font-medium capitalize rounded-md transition-colors whitespace-nowrap ${
                  granularity === g
                    ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-sm'
                    : 'text-slate-600 dark:text-slate-400'
                }`}
              >
                {g}
              </button>
            ))}
          </div>
          <button
            type="button"
            onClick={handleExportCsv}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 whitespace-nowrap"
          >
            <Download className="w-3.5 h-3.5" />
            <span>Export CSV</span>
          </button>
        </div>
      </div>

      {/* KPI Summary */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4">
          <p className="text-xs text-slate-500 dark:text-slate-400">Total Revenue</p>
          <p className="text-2xl font-bold font-mono tabular-nums text-slate-900 dark:text-white mt-1.5">
            {formatINR(summary.totalRevenue)}
          </p>
        </div>
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4">
          <p className="text-xs text-slate-500 dark:text-slate-400">Active Orders</p>
          <p className="text-2xl font-bold font-mono tabular-nums text-slate-900 dark:text-white mt-1.5">
            {summary.totalOrders}
          </p>
        </div>
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4">
          <p className="text-xs text-slate-500 dark:text-slate-400">Average Order Value</p>
          <p className="text-2xl font-bold font-mono tabular-nums text-slate-900 dark:text-white mt-1.5">
            {formatINR(summary.avgOrder)}
          </p>
        </div>
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4">
          <p className="text-xs text-slate-500 dark:text-slate-400">Total Units Sold</p>
          <p className="text-2xl font-bold font-mono tabular-nums text-slate-900 dark:text-white mt-1.5">
            {summary.unitsSold}
          </p>
        </div>
      </div>

      {/* Line & Bar Charts */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5">
          <h2 className="text-base font-semibold text-slate-900 dark:text-white mb-1 capitalize">
            {granularity} Revenue Trend
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-400 mb-4">
            Line chart of non-cancelled order totals in INR
          </p>
          <div className="h-64 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <LineChart data={timeSeries} margin={{ top: 8, right: 16, left: 0, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke={gridColor} vertical={false} />
                <XAxis dataKey="label" tick={{ fill: axisColor, fontSize: 11 }} axisLine={false} tickLine={false} />
                <YAxis
                  tick={{ fill: axisColor, fontSize: 11 }}
                  axisLine={false}
                  tickLine={false}
                  tickFormatter={(v) => formatCompactINR(Number(v))}
                  width={60}
                />
                <Tooltip
                  contentStyle={{ backgroundColor: tooltipBg, borderColor: tooltipBorder, borderRadius: '8px', fontSize: '12px' }}
                  formatter={(val: unknown) => [formatINR(Number(val) || 0), 'Revenue']}
                />
                <Line type="monotone" dataKey="revenue" stroke="#6D5CE7" strokeWidth={2.5} dot={{ r: 3, fill: '#6D5CE7' }} />
              </LineChart>
            </ResponsiveContainer>
          </div>
        </section>

        <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5">
          <h2 className="text-base font-semibold text-slate-900 dark:text-white mb-1 capitalize">
            {granularity} Order Volume
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-400 mb-4">
            Bar chart comparing completed and active orders
          </p>
          <div className="h-64 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={timeSeries} margin={{ top: 8, right: 16, left: 0, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke={gridColor} vertical={false} />
                <XAxis dataKey="label" tick={{ fill: axisColor, fontSize: 11 }} axisLine={false} tickLine={false} />
                <YAxis allowDecimals={false} tick={{ fill: axisColor, fontSize: 11 }} axisLine={false} tickLine={false} width={32} />
                <Tooltip
                  contentStyle={{ backgroundColor: tooltipBg, borderColor: tooltipBorder, borderRadius: '8px', fontSize: '12px' }}
                />
                <Bar dataKey="orders" name="Orders" fill="#1D3773" radius={[5, 5, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </section>
      </div>

      {/* Category Pie + Best-Selling Horizontal Bar */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5">
          <h2 className="text-base font-semibold text-slate-900 dark:text-white mb-1">
            Product Category Share
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-400 mb-4">
            Revenue distribution across store categories
          </p>
          <div className="h-60 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <PieChart>
                <Pie
                  data={categoryPerformance.filter((c) => c.revenue > 0)}
                  dataKey="revenue"
                  nameKey="name"
                  innerRadius={52}
                  outerRadius={88}
                  paddingAngle={2}
                >
                  {categoryPerformance
                    .filter((c) => c.revenue > 0)
                    .map((c) => (
                      <Cell key={c.id} fill={c.color} stroke="none" />
                    ))}
                </Pie>
                <Tooltip
                  contentStyle={{ backgroundColor: tooltipBg, borderColor: tooltipBorder, borderRadius: '8px', fontSize: '12px' }}
                  formatter={(val: unknown) => [formatINR(Number(val) || 0), 'Revenue']}
                />
              </PieChart>
            </ResponsiveContainer>
          </div>
          <div className="grid grid-cols-2 sm:grid-cols-3 gap-2 mt-2 pt-3 border-t border-slate-100 dark:border-slate-800 text-xs">
            {categoryPerformance.map((c) => (
              <div key={c.id} className="flex items-center justify-between gap-2">
                <span className="flex items-center gap-1.5 truncate text-slate-600 dark:text-slate-300">
                  <span className="w-2.5 h-2.5 rounded-sm shrink-0" style={{ backgroundColor: c.color }} />
                  <span className="truncate">{c.name}</span>
                </span>
                <span className="font-mono tabular-nums font-medium text-slate-900 dark:text-white shrink-0">
                  {formatCompactINR(c.revenue)}
                </span>
              </div>
            ))}
          </div>
        </section>

        <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5">
          <h2 className="text-base font-semibold text-slate-900 dark:text-white mb-1">
            Best-Selling Products
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-400 mb-4">
            Top revenue-generating SKUs
          </p>
          <div className="h-72 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart
                data={bestSellingProducts}
                layout="vertical"
                margin={{ top: 4, right: 20, left: 8, bottom: 4 }}
              >
                <CartesianGrid strokeDasharray="3 3" stroke={gridColor} horizontal={false} />
                <XAxis
                  type="number"
                  tick={{ fill: axisColor, fontSize: 11 }}
                  axisLine={false}
                  tickLine={false}
                  tickFormatter={(v) => formatCompactINR(Number(v))}
                />
                <YAxis
                  type="category"
                  dataKey="name"
                  width={130}
                  tick={{ fill: axisColor, fontSize: 11 }}
                  axisLine={false}
                  tickLine={false}
                />
                <Tooltip
                  contentStyle={{ backgroundColor: tooltipBg, borderColor: tooltipBorder, borderRadius: '8px', fontSize: '12px' }}
                  formatter={(val: unknown) => [formatINR(Number(val) || 0), 'Revenue']}
                />
                <Bar dataKey="revenue" fill="#6D5CE7" radius={[0, 5, 5, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </section>
      </div>

      {/* Tables Row */}
      <div className="grid grid-cols-1 xl:grid-cols-2 gap-6">
        <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
          <div className="px-5 py-4 border-b border-slate-100 dark:border-slate-800">
            <h2 className="text-base font-semibold text-slate-900 dark:text-white">Top Customers</h2>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="text-left text-xs font-medium text-slate-500 dark:text-slate-400 border-b border-slate-100 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-800/40">
                  <th className="py-2.5 px-5">Customer</th>
                  <th className="py-2.5 px-3">City</th>
                  <th className="py-2.5 px-3 text-right">Orders</th>
                  <th className="py-2.5 px-5 text-right">Revenue</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {topCustomers.map((c) => (
                  <tr key={`${c.name}-${c.city}`}>
                    <td className="py-2.5 px-5 font-medium text-slate-900 dark:text-white">{c.name}</td>
                    <td className="py-2.5 px-3 text-xs text-slate-500">{c.city}</td>
                    <td className="py-2.5 px-3 text-right font-mono tabular-nums">{c.orders}</td>
                    <td className="py-2.5 px-5 text-right font-mono tabular-nums font-semibold text-slate-900 dark:text-white">
                      {formatINR(c.spent)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>

        <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
          <div className="px-5 py-4 border-b border-slate-100 dark:border-slate-800 flex items-center justify-between gap-3">
            <h2 className="text-base font-semibold text-slate-900 dark:text-white">
              Category &amp; Inventory Report
            </h2>
            <span className="text-xs font-mono tabular-nums text-slate-500">
              {inventoryReport.totalStockUnits} units · {formatINR(inventoryReport.totalValue)}
            </span>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="text-left text-xs font-medium text-slate-500 dark:text-slate-400 border-b border-slate-100 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-800/40">
                  <th className="py-2.5 px-5">Category</th>
                  <th className="py-2.5 px-3 text-right">SKUs</th>
                  <th className="py-2.5 px-3 text-right">Units Sold</th>
                  <th className="py-2.5 px-5 text-right">Stock Value</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {categoryPerformance.map((cat) => (
                  <tr key={cat.id}>
                    <td className="py-2.5 px-5 font-medium text-slate-900 dark:text-white">{cat.name}</td>
                    <td className="py-2.5 px-3 text-right font-mono tabular-nums">{cat.productCount}</td>
                    <td className="py-2.5 px-3 text-right font-mono tabular-nums">{cat.units}</td>
                    <td className="py-2.5 px-5 text-right font-mono tabular-nums font-semibold text-slate-900 dark:text-white">
                      {formatINR(cat.stockValue)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      </div>
    </div>
  );
}
