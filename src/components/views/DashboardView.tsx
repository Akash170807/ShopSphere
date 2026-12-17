import { useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  Clock,
  IndianRupee,
  Package,
  Plus,
  ShoppingCart,
  Users,
} from 'lucide-react';
import { useStore } from '../../context/StoreContext';
import type { NavSection } from '../../types';
import { formatDateShort, formatINR } from '../../utils/formatters';
import { BarChart, LineChart, PieChart } from '../ui/Charts';
import { ProductImage } from '../ui/ProductImage';

interface DashboardViewProps {
  onNavigate: (section: NavSection, searchQuery?: string) => void;
}

export function DashboardView({ onNavigate }: DashboardViewProps) {
  const { products, customers, orders, categories, dataLoading } = useStore();
  const [chartType, setChartType] = useState<'bar' | 'line'>('bar');

  const stats = useMemo(() => {
    const activeOrders = orders.filter((o) => o.status !== 'Cancelled');
    const totalRevenue = activeOrders.reduce((sum, o) => sum + o.finalAmount, 0);
    const pendingOrders = orders.filter((o) => o.status === 'Pending').length;
    const lowStockProducts = products.filter((p) => p.stock <= p.lowStockThreshold);

    return {
      totalProducts: products.length,
      totalCustomers: customers.length,
      totalOrders: orders.length,
      totalRevenue,
      pendingOrders,
      lowStockCount: lowStockProducts.length,
      lowStockProducts,
    };
  }, [products, customers, orders]);

  const monthlySalesData = useMemo(() => {
    const monthBuckets = new Map<string, { label: string; value: number; count: number }>();
    const activeOrders = orders.filter((o) => o.status !== 'Cancelled');

    for (const ord of activeOrders) {
      const date = new Date(ord.orderDate);
      if (Number.isNaN(date.getTime())) continue;
      const key = `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}`;
      const label = date.toLocaleDateString('en-IN', { month: 'short', year: '2-digit' });
      const prev = monthBuckets.get(key) || { label, value: 0, count: 0 };
      prev.value += ord.finalAmount;
      prev.count += 1;
      monthBuckets.set(key, prev);
    }

    return Array.from(monthBuckets.entries())
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([, v]) => ({
        label: v.label,
        value: v.value,
        secondaryValue: v.count,
      }));
  }, [orders]);

  const categoryRevenueData = useMemo(() => {
    const prodToCat = new Map<string, string>();
    for (const p of products) {
      prodToCat.set(p.id, p.categoryName);
    }
    const catTotals = new Map<string, number>();
    for (const cat of categories) {
      catTotals.set(cat.name, 0);
    }
    for (const ord of orders) {
      if (ord.status === 'Cancelled') continue;
      for (const item of ord.items) {
        const catName = prodToCat.get(item.productId) || 'Other';
        catTotals.set(catName, (catTotals.get(catName) || 0) + item.lineTotal);
      }
    }
    return Array.from(catTotals.entries())
      .filter(([, val]) => val > 0)
      .map(([label, value]) => ({ label, value }));
  }, [products, categories, orders]);

  const bestSellingProducts = useMemo(() => {
    const salesMap = new Map<string, { qty: number; revenue: number }>();
    for (const ord of orders) {
      if (ord.status === 'Cancelled') continue;
      for (const item of ord.items) {
        const prev = salesMap.get(item.productId) || { qty: 0, revenue: 0 };
        prev.qty += item.quantity;
        prev.revenue += item.lineTotal;
        salesMap.set(item.productId, prev);
      }
    }

    return [...products]
      .map((p) => {
        const fromOrders = salesMap.get(p.id);
        return {
          product: p,
          unitsSold: fromOrders ? fromOrders.qty : p.soldCount,
          revenue: fromOrders
            ? fromOrders.revenue
            : p.soldCount * (p.discountPrice > 0 ? p.discountPrice : p.price),
        };
      })
      .sort((a, b) => b.unitsSold - a.unitsSold)
      .slice(0, 5);
  }, [products, orders]);

  const recentOrders = useMemo(() => orders.slice(0, 6), [orders]);

  if (dataLoading && products.length === 0) {
    return (
      <div className="space-y-6">
        <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-4">
          {Array.from({ length: 6 }).map((_, i) => (
            <div
              key={i}
              className="h-28 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 animate-pulse"
            />
          ))}
        </div>
        <div className="h-80 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 animate-pulse" />
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-slate-900 dark:text-slate-100 text-balance">
            Store Operations Overview
          </h1>
          <p className="text-sm text-slate-500 dark:text-slate-400 mt-0.5">
            Live metrics computed from your ShopSphere catalog, orders, and inventory ledger
          </p>
        </div>
        <div className="flex items-center gap-2.5 shrink-0">
          <button
            type="button"
            onClick={() => onNavigate('products')}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors whitespace-nowrap shrink-0"
          >
            <Plus className="w-4 h-4" />
            <span>Manage Products</span>
          </button>
          <button
            type="button"
            onClick={() => onNavigate('orders')}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-[#0F1E3D] dark:bg-violet-600 text-white text-xs font-semibold hover:opacity-95 transition-opacity whitespace-nowrap shrink-0"
          >
            <ShoppingCart className="w-4 h-4" />
            <span>Create Order</span>
          </button>
        </div>
      </div>

      {/* 6 KPI Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-6 gap-4">
        <button
          type="button"
          onClick={() => onNavigate('reports')}
          className="text-left p-5 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 hover:border-violet-300 dark:hover:border-violet-700 transition-colors"
        >
          <div className="flex items-center justify-between text-slate-500 dark:text-slate-400">
            <span className="text-xs font-medium">Total Revenue</span>
            <IndianRupee className="w-4 h-4 text-violet-600 dark:text-violet-400" />
          </div>
          <p className="text-xl font-bold font-mono tabular-nums text-slate-900 dark:text-slate-100 mt-2">
            {formatINR(stats.totalRevenue)}
          </p>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">Excludes cancelled</p>
        </button>

        <button
          type="button"
          onClick={() => onNavigate('orders')}
          className="text-left p-5 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 hover:border-violet-300 dark:hover:border-violet-700 transition-colors"
        >
          <div className="flex items-center justify-between text-slate-500 dark:text-slate-400">
            <span className="text-xs font-medium">Total Orders</span>
            <ShoppingCart className="w-4 h-4 text-[#0F1E3D] dark:text-sky-400" />
          </div>
          <p className="text-xl font-bold font-mono tabular-nums text-slate-900 dark:text-slate-100 mt-2">
            {stats.totalOrders}
          </p>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">All lifecycle stages</p>
        </button>

        <button
          type="button"
          onClick={() => onNavigate('orders')}
          className="text-left p-5 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 hover:border-violet-300 dark:hover:border-violet-700 transition-colors"
        >
          <div className="flex items-center justify-between text-slate-500 dark:text-slate-400">
            <span className="text-xs font-medium">Pending Orders</span>
            <Clock className="w-4 h-4 text-amber-600 dark:text-amber-400" />
          </div>
          <p className="text-xl font-bold font-mono tabular-nums text-slate-900 dark:text-slate-100 mt-2">
            {stats.pendingOrders}
          </p>
          <p className="text-xs text-amber-600 dark:text-amber-400 mt-1">
            {stats.pendingOrders > 0 ? 'Awaiting confirmation' : 'All caught up'}
          </p>
        </button>

        <button
          type="button"
          onClick={() => onNavigate('products')}
          className="text-left p-5 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 hover:border-violet-300 dark:hover:border-violet-700 transition-colors"
        >
          <div className="flex items-center justify-between text-slate-500 dark:text-slate-400">
            <span className="text-xs font-medium">Total Products</span>
            <Package className="w-4 h-4 text-[#0F1E3D] dark:text-indigo-400" />
          </div>
          <p className="text-xl font-bold font-mono tabular-nums text-slate-900 dark:text-slate-100 mt-2">
            {stats.totalProducts}
          </p>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
            Across {categories.length} categories
          </p>
        </button>

        <button
          type="button"
          onClick={() => onNavigate('customers')}
          className="text-left p-5 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 hover:border-violet-300 dark:hover:border-violet-700 transition-colors"
        >
          <div className="flex items-center justify-between text-slate-500 dark:text-slate-400">
            <span className="text-xs font-medium">Total Customers</span>
            <Users className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
          </div>
          <p className="text-xl font-bold font-mono tabular-nums text-slate-900 dark:text-slate-100 mt-2">
            {stats.totalCustomers}
          </p>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">Registered profiles</p>
        </button>

        <button
          type="button"
          onClick={() => onNavigate('inventory')}
          className="text-left p-5 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 hover:border-rose-300 dark:hover:border-rose-700 transition-colors"
        >
          <div className="flex items-center justify-between text-slate-500 dark:text-slate-400">
            <span className="text-xs font-medium">Low Stock SKUs</span>
            <AlertTriangle className="w-4 h-4 text-rose-600 dark:text-rose-400" />
          </div>
          <p className="text-xl font-bold font-mono tabular-nums text-slate-900 dark:text-slate-100 mt-2">
            {stats.lowStockCount}
          </p>
          <p className="text-xs text-rose-600 dark:text-rose-400 mt-1">
            {stats.lowStockCount > 0 ? 'Needs restocking' : 'Stock healthy'}
          </p>
        </button>
      </div>

      {/* Charts Row */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <section className="lg:col-span-7 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                Monthly Sales Overview
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Revenue progression in ₹ INR across active orders
              </p>
            </div>
            <div className="flex items-center gap-1 p-1 bg-slate-100 dark:bg-slate-800 rounded-lg">
              <button
                type="button"
                onClick={() => setChartType('bar')}
                className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                  chartType === 'bar'
                    ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-sm'
                    : 'text-slate-600 dark:text-slate-400'
                }`}
              >
                Bar View
              </button>
              <button
                type="button"
                onClick={() => setChartType('line')}
                className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                  chartType === 'line'
                    ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-sm'
                    : 'text-slate-600 dark:text-slate-400'
                }`}
              >
                Line Trend
              </button>
            </div>
          </div>

          {chartType === 'bar' ? (
            <BarChart data={monthlySalesData} valueFormatter={formatINR} />
          ) : (
            <LineChart data={monthlySalesData} valueFormatter={formatINR} />
          )}
        </section>

        <section className="lg:col-span-5 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 space-y-4">
          <div>
            <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
              Sales Analytics by Category
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Revenue contribution across product categories
            </p>
          </div>
          <PieChart data={categoryRevenueData} valueFormatter={formatINR} />
        </section>
      </div>

      {/* Recent Orders & Best-Selling Products */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <section className="lg:col-span-7 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
          <div className="px-6 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-4">
            <div>
              <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                Recent Orders
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Latest customer transactions and fulfillment status
              </p>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('orders')}
              className="inline-flex items-center gap-1 text-xs font-semibold text-violet-700 dark:text-violet-400 hover:underline whitespace-nowrap shrink-0"
            >
              <span>View All</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 dark:border-slate-800 text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                  <th className="py-3 px-6">Order ID</th>
                  <th className="py-3 px-4">Customer</th>
                  <th className="py-3 px-4">Date</th>
                  <th className="py-3 px-4">Status</th>
                  <th className="py-3 px-6 text-right">Amount</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800 text-sm">
                {recentOrders.map((ord) => (
                  <tr
                    key={ord.id}
                    onClick={() => onNavigate('orders', ord.orderNumber)}
                    className="hover:bg-slate-50 dark:hover:bg-slate-800/60 cursor-pointer transition-colors"
                  >
                    <td className="py-3 px-6 font-mono text-xs font-semibold text-[#0F1E3D] dark:text-violet-300 whitespace-nowrap">
                      {ord.orderNumber}
                    </td>
                    <td className="py-3 px-4">
                      <p className="text-xs font-medium text-slate-900 dark:text-slate-100 truncate max-w-[160px]">
                        {ord.customerName}
                      </p>
                      <p className="text-[11px] text-slate-500 dark:text-slate-400">
                        {ord.customerCity} · {ord.paymentMethod}
                      </p>
                    </td>
                    <td className="py-3 px-4 text-xs text-slate-500 dark:text-slate-400 whitespace-nowrap tabular-nums">
                      {formatDateShort(ord.orderDate)}
                    </td>
                    <td className="py-3 px-4 text-xs font-medium whitespace-nowrap">
                      <span
                        className={
                          ord.status === 'Delivered'
                            ? 'text-emerald-700 dark:text-emerald-400'
                            : ord.status === 'Cancelled'
                            ? 'text-rose-600 dark:text-rose-400'
                            : ord.status === 'Pending'
                            ? 'text-amber-700 dark:text-amber-400'
                            : 'text-violet-700 dark:text-violet-400'
                        }
                      >
                        {ord.status}
                      </span>
                    </td>
                    <td className="py-3 px-6 text-right font-mono text-xs font-semibold tabular-nums text-slate-900 dark:text-slate-100 whitespace-nowrap">
                      {formatINR(ord.finalAmount)}
                    </td>
                  </tr>
                ))}
                {recentOrders.length === 0 && (
                  <tr>
                    <td colSpan={5} className="py-8 text-center text-xs text-slate-500">
                      No orders placed yet.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </section>

        <section className="lg:col-span-5 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
          <div className="px-6 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-4">
            <div>
              <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                Best-Selling Products
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Top performers ranked by units sold
              </p>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('products')}
              className="inline-flex items-center gap-1 text-xs font-semibold text-violet-700 dark:text-violet-400 hover:underline whitespace-nowrap shrink-0"
            >
              <span>Catalog</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
          </div>

          <div className="divide-y divide-slate-100 dark:divide-slate-800">
            {bestSellingProducts.map(({ product, unitsSold, revenue }) => (
              <div
                key={product.id}
                onClick={() => onNavigate('products', product.sku)}
                className="px-6 py-3.5 flex items-center justify-between gap-3 hover:bg-slate-50 dark:hover:bg-slate-800/60 cursor-pointer transition-colors"
              >
                <div className="flex items-center gap-3 min-w-0">
                  <div className="w-11 h-9 rounded-lg overflow-hidden border border-slate-200 dark:border-slate-700 shrink-0">
                    <ProductImage
                      src={product.imageUrl}
                      alt={product.name}
                      categoryName={product.categoryName}
                    />
                  </div>
                  <div className="min-w-0">
                    <p className="text-xs font-semibold text-slate-900 dark:text-slate-100 truncate">
                      {product.name}
                    </p>
                    <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                      {product.categoryName} · {product.stock} in stock
                    </p>
                  </div>
                </div>
                <div className="text-right shrink-0">
                  <p className="text-xs font-mono font-semibold tabular-nums text-slate-900 dark:text-slate-100">
                    {formatINR(revenue)}
                  </p>
                  <p className="text-[11px] font-mono tabular-nums text-slate-500 dark:text-slate-400">
                    {unitsSold} sold
                  </p>
                </div>
              </div>
            ))}
          </div>
        </section>
      </div>
    </div>
  );
}
