import { useMemo, useState } from 'react';
import { Download } from 'lucide-react';
import { useStore } from '../../context/StoreContext';
import { downloadCSV, formatDateShort, formatINR } from '../../utils/formatters';
import { BarChart, LineChart, PieChart } from '../ui/Charts';

type ReportGranularity = 'daily' | 'weekly' | 'monthly';

export function ReportsView() {
  const { products, customers, orders, categories, payments } = useStore();
  const [granularity, setGranularity] = useState<ReportGranularity>('monthly');

  const activeOrders = useMemo(
    () => orders.filter((o) => o.status !== 'Cancelled'),
    [orders]
  );

  const summary = useMemo(() => {
    const totalRevenue = activeOrders.reduce((sum, o) => sum + o.finalAmount, 0);
    const avgOrder = activeOrders.length > 0 ? totalRevenue / activeOrders.length : 0;
    const totalStockUnits = products.reduce((sum, p) => sum + p.stock, 0);
    const inventoryValuation = products.reduce(
      (sum, p) => sum + p.stock * (p.discountPrice > 0 ? p.discountPrice : p.price),
      0
    );
    const lowStockCount = products.filter(
      (p) => p.stock > 0 && p.stock <= p.lowStockThreshold
    ).length;
    const outOfStockCount = products.filter((p) => p.stock === 0).length;

    return {
      totalRevenue,
      totalOrders: orders.length,
      activeOrderCount: activeOrders.length,
      avgOrder,
      totalStockUnits,
      inventoryValuation,
      lowStockCount,
      outOfStockCount,
    };
  }, [activeOrders, orders.length, products]);

  const timeSeriesData = useMemo(() => {
    const buckets = new Map<string, { label: string; value: number; count: number }>();

    for (const ord of activeOrders) {
      const date = new Date(ord.orderDate);
      if (Number.isNaN(date.getTime())) continue;

      let key = '';
      let label = '';

      if (granularity === 'daily') {
        key = ord.orderDate.slice(0, 10);
        label = formatDateShort(ord.orderDate);
      } else if (granularity === 'weekly') {
        const d = new Date(date);
        const day = d.getDay();
        const diff = d.getDate() - day + (day === 0 ? -6 : 1);
        d.setDate(diff);
        key = d.toISOString().slice(0, 10);
        label = `Wk ${d.toLocaleDateString('en-IN', { day: '2-digit', month: 'short' })}`;
      } else {
        key = `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}`;
        label = date.toLocaleDateString('en-IN', { month: 'short', year: '2-digit' });
      }

      const prev = buckets.get(key) || { label, value: 0, count: 0 };
      prev.value += ord.finalAmount;
      prev.count += 1;
      buckets.set(key, prev);
    }

    return Array.from(buckets.entries())
      .sort(([a], [b]) => a.localeCompare(b))
      .slice(-10)
      .map(([, v]) => ({
        label: v.label,
        value: v.value,
        secondaryValue: v.count,
      }));
  }, [activeOrders, granularity]);

  const categoryPerformance = useMemo(() => {
    const prodToCat = new Map<string, string>();
    for (const p of products) {
      prodToCat.set(p.id, p.categoryName);
    }
    const map = new Map<string, { revenue: number; units: number }>();
    for (const cat of categories) {
      map.set(cat.name, { revenue: 0, units: 0 });
    }
    for (const ord of activeOrders) {
      for (const item of ord.items) {
        const cat = prodToCat.get(item.productId) || 'Other';
        const prev = map.get(cat) || { revenue: 0, units: 0 };
        prev.revenue += item.lineTotal;
        prev.units += item.quantity;
        map.set(cat, prev);
      }
    }
    return Array.from(map.entries()).map(([label, val]) => ({
      label,
      value: val.revenue,
      secondaryValue: val.units,
    }));
  }, [products, categories, activeOrders]);

  const paymentMethodBreakdown = useMemo(() => {
    const map = new Map<string, number>();
    for (const pay of payments) {
      if (pay.status === 'Refunded' || pay.status === 'Failed') continue;
      map.set(pay.method, (map.get(pay.method) || 0) + pay.amount);
    }
    return Array.from(map.entries()).map(([label, value]) => ({ label, value }));
  }, [payments]);

  const bestSellingProducts = useMemo(() => {
    const map = new Map<string, { units: number; revenue: number }>();
    for (const ord of activeOrders) {
      for (const item of ord.items) {
        const prev = map.get(item.productId) || { units: 0, revenue: 0 };
        prev.units += item.quantity;
        prev.revenue += item.lineTotal;
        map.set(item.productId, prev);
      }
    }
    return products
      .map((p) => {
        const stats = map.get(p.id) || { units: 0, revenue: 0 };
        return {
          product: p,
          orderUnits: stats.units,
          lifetimeSold: p.soldCount,
          orderRevenue: stats.revenue,
        };
      })
      .sort((a, b) => b.orderRevenue - a.orderRevenue || b.lifetimeSold - a.lifetimeSold)
      .slice(0, 6);
  }, [products, activeOrders]);

  const topCustomers = useMemo(() => {
    const map = new Map<string, { orders: number; totalSpent: number }>();
    for (const ord of activeOrders) {
      const prev = map.get(ord.customerId) || { orders: 0, totalSpent: 0 };
      prev.orders += 1;
      prev.totalSpent += ord.finalAmount;
      map.set(ord.customerId, prev);
    }
    return customers
      .map((c) => {
        const stats = map.get(c.id) || { orders: 0, totalSpent: 0 };
        return { customer: c, ...stats };
      })
      .sort((a, b) => b.totalSpent - a.totalSpent)
      .slice(0, 6);
  }, [customers, activeOrders]);

  const handleExportReport = () => {
    downloadCSV(
      `shopsphere-${granularity}-sales-report.csv`,
      ['Period', 'Revenue (INR)', 'Order Count'],
      timeSeriesData.map((row) => [row.label, row.value, row.secondaryValue || 0])
    );
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-slate-900 dark:text-slate-100">
            Reports &amp; Sales Analytics
          </h1>
          <p className="text-sm text-slate-500 dark:text-slate-400 mt-0.5">
            Daily, weekly, and monthly revenue intelligence computed from live records
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <div className="flex items-center gap-1 p-1 bg-slate-100 dark:bg-slate-800 rounded-lg">
            {(['daily', 'weekly', 'monthly'] as const).map((period) => (
              <button
                key={period}
                type="button"
                onClick={() => setGranularity(period)}
                className={`px-3 py-1.5 text-xs font-semibold rounded-md capitalize transition-colors whitespace-nowrap ${
                  granularity === period
                    ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-sm'
                    : 'text-slate-600 dark:text-slate-400'
                }`}
              >
                {period} Report
              </button>
            ))}
          </div>

          <button
            type="button"
            onClick={handleExportReport}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-[#0F1E3D] dark:bg-violet-600 text-white text-xs font-semibold hover:opacity-95 transition-opacity whitespace-nowrap"
          >
            <Download className="w-4 h-4" />
            <span>Export CSV</span>
          </button>
        </div>
      </div>

      {/* KPI Summary */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="p-5 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800">
          <p className="text-xs font-medium text-slate-500 dark:text-slate-400">Total Revenue</p>
          <p className="text-2xl font-bold font-mono tabular-nums text-slate-900 dark:text-slate-100 mt-1.5">
            {formatINR(summary.totalRevenue)}
          </p>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
            {summary.activeOrderCount} active orders
          </p>
        </div>

        <div className="p-5 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800">
          <p className="text-xs font-medium text-slate-500 dark:text-slate-400">Total Orders</p>
          <p className="text-2xl font-bold font-mono tabular-nums text-slate-900 dark:text-slate-100 mt-1.5">
            {summary.totalOrders}
          </p>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
            Avg value {formatINR(summary.avgOrder)}
          </p>
        </div>

        <div className="p-5 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800">
          <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
            Inventory Valuation
          </p>
          <p className="text-2xl font-bold font-mono tabular-nums text-slate-900 dark:text-slate-100 mt-1.5">
            {formatINR(summary.inventoryValuation)}
          </p>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
            {summary.totalStockUnits} total units
          </p>
        </div>

        <div className="p-5 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800">
          <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
            Inventory Alert Status
          </p>
          <p className="text-2xl font-bold font-mono tabular-nums text-slate-900 dark:text-slate-100 mt-1.5">
            {summary.lowStockCount + summary.outOfStockCount} SKUs
          </p>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
            {summary.lowStockCount} low · {summary.outOfStockCount} out of stock
          </p>
        </div>
      </div>

      {/* Line & Bar Charts */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <section className="lg:col-span-7 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 space-y-4">
          <div>
            <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100 capitalize">
              {granularity} Sales Revenue Trend
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Interactive line plot across recent {granularity} intervals
            </p>
          </div>
          <LineChart data={timeSeriesData} valueFormatter={formatINR} />
        </section>

        <section className="lg:col-span-5 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 space-y-4">
          <div>
            <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
              Payment Method Distribution
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Share of transaction volume by simulated payment mode
            </p>
          </div>
          <PieChart data={paymentMethodBreakdown} valueFormatter={formatINR} />
        </section>
      </div>

      {/* Category Performance Bar Chart */}
      <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 space-y-4">
        <div>
          <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
            Product Category Performance
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Revenue generated per category from confirmed and delivered orders
          </p>
        </div>
        <BarChart data={categoryPerformance} valueFormatter={formatINR} />
      </section>

      {/* Best-Selling Products & Top Customers */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
          <div className="px-6 py-4 border-b border-slate-200 dark:border-slate-800">
            <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
              Best-Selling Products
            </h2>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 dark:border-slate-800 text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                  <th className="py-3 px-6">Product</th>
                  <th className="py-3 px-4 text-right">Order Units</th>
                  <th className="py-3 px-4 text-right">Stock</th>
                  <th className="py-3 px-6 text-right">Revenue</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800 text-xs">
                {bestSellingProducts.map(({ product, orderUnits, orderRevenue }) => (
                  <tr key={product.id}>
                    <td className="py-3 px-6">
                      <p className="font-semibold text-slate-900 dark:text-slate-100 truncate max-w-[200px]">
                        {product.name}
                      </p>
                      <p className="text-[11px] text-slate-500">{product.categoryName}</p>
                    </td>
                    <td className="py-3 px-4 text-right font-mono tabular-nums text-slate-700 dark:text-slate-300">
                      {orderUnits}
                    </td>
                    <td className="py-3 px-4 text-right font-mono tabular-nums text-slate-500">
                      {product.stock}
                    </td>
                    <td className="py-3 px-6 text-right font-mono font-semibold tabular-nums text-slate-900 dark:text-slate-100">
                      {formatINR(orderRevenue)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>

        <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
          <div className="px-6 py-4 border-b border-slate-200 dark:border-slate-800">
            <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
              Top Customers
            </h2>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 dark:border-slate-800 text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                  <th className="py-3 px-6">Customer</th>
                  <th className="py-3 px-4">City</th>
                  <th className="py-3 px-4 text-right">Orders</th>
                  <th className="py-3 px-6 text-right">Total Spend</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800 text-xs">
                {topCustomers.map(({ customer, orders: ordCount, totalSpent }) => (
                  <tr key={customer.id}>
                    <td className="py-3 px-6">
                      <p className="font-semibold text-slate-900 dark:text-slate-100">
                        {customer.fullName}
                      </p>
                      <p className="text-[11px] text-slate-500">{customer.customerCode}</p>
                    </td>
                    <td className="py-3 px-4 text-slate-600 dark:text-slate-300">
                      {customer.city}
                    </td>
                    <td className="py-3 px-4 text-right font-mono tabular-nums text-slate-700 dark:text-slate-300">
                      {ordCount}
                    </td>
                    <td className="py-3 px-6 text-right font-mono font-semibold tabular-nums text-slate-900 dark:text-slate-100">
                      {formatINR(totalSpent)}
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
