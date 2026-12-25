import React, { useMemo, useState } from 'react';
import {
  Area,
  AreaChart,
  CartesianGrid,
  Cell,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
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
import type {
  AdminUser,
  AppSection,
  Category,
  Customer,
  Order,
  OrderStatus,
  Product,
} from '../types.ts';
import {
  formatCompactINR,
  formatDate,
  formatINR,
  getOrderStatusClass,
} from '../lib/format.ts';
import { ProductVisual, StatusTag } from './ui/Primitives.tsx';

const STATUS_COLORS: Record<OrderStatus, string> = {
  Pending: '#D97706',
  Confirmed: '#7C3AED',
  Processing: '#4F46E5',
  Shipped: '#0284C7',
  Delivered: '#059669',
  Cancelled: '#DC2626',
};

function getGreeting(): string {
  const hour = new Date().getHours();
  if (hour < 12) return 'Good morning';
  if (hour < 17) return 'Good afternoon';
  return 'Good evening';
}

export function DashboardView({
  user,
  products,
  categories,
  customers,
  orders,
  theme,
  onNavigate,
  onOpenOrder,
  onOpenProduct,
  onOpenNewOrder,
  onOpenNewProduct,
}: {
  user: AdminUser;
  products: Product[];
  categories: Category[];
  customers: Customer[];
  orders: Order[];
  theme: 'light' | 'dark';
  onNavigate: (section: AppSection) => void;
  onOpenOrder: (orderId: string) => void;
  onOpenProduct: (productId: string) => void;
  onOpenNewOrder: () => void;
  onOpenNewProduct: () => void;
}) {
  const [chartMetric, setChartMetric] = useState<'revenue' | 'orders'>('revenue');

  const categoryNameMap = useMemo(
    () => new Map(categories.map((c) => [c.id, c.name])),
    [categories]
  );

  const metrics = useMemo(() => {
    const validOrders = orders.filter((o) => o.status !== 'Cancelled');
    const totalRevenue = validOrders.reduce((sum, o) => sum + o.finalAmount, 0);
    const pendingOrders = orders.filter((o) => o.status === 'Pending').length;
    const deliveredOrders = orders.filter((o) => o.status === 'Delivered').length;
    const lowStockProducts = products.filter((p) => p.stock <= p.lowStockThreshold).length;
    const outOfStockCount = products.filter((p) => p.stock === 0).length;
    const avgOrderValue = validOrders.length > 0 ? totalRevenue / validOrders.length : 0;
    return {
      totalProducts: products.length,
      totalCustomers: customers.length,
      totalOrders: orders.length,
      totalRevenue,
      pendingOrders,
      deliveredOrders,
      lowStockProducts,
      outOfStockCount,
      avgOrderValue,
    };
  }, [products, customers, orders]);

  const monthlySeries = useMemo(() => {
    const now = new Date();
    const buckets: Array<{ key: string; label: string; revenue: number; orders: number }> = [];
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
    for (const order of orders) {
      if (order.status === 'Cancelled') continue;
      const d = new Date(order.orderDate);
      if (Number.isNaN(d.getTime())) continue;
      const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
      const bucket = map.get(key);
      if (bucket) {
        bucket.revenue += order.finalAmount;
        bucket.orders += 1;
      }
    }
    return buckets;
  }, [orders]);

  const statusBreakdown = useMemo(() => {
    const counts = new Map<OrderStatus, number>();
    for (const o of orders) {
      counts.set(o.status, (counts.get(o.status) || 0) + 1);
    }
    return Array.from(counts.entries()).map(([status, value]) => ({
      name: status,
      value,
      color: STATUS_COLORS[status],
    }));
  }, [orders]);

  const bestSellers = useMemo(() => {
    const totals = new Map<
      string,
      { productId: string; name: string; sku: string; units: number; revenue: number }
    >();
    for (const order of orders) {
      if (order.status === 'Cancelled') continue;
      for (const item of order.items) {
        const existing = totals.get(item.productId) || {
          productId: item.productId,
          name: item.productName,
          sku: item.sku,
          units: 0,
          revenue: 0,
        };
        existing.units += item.quantity;
        existing.revenue += item.lineTotal;
        totals.set(item.productId, existing);
      }
    }
    const productMap = new Map(products.map((p) => [p.id, p]));
    return Array.from(totals.values())
      .sort((a, b) => b.revenue - a.revenue)
      .slice(0, 5)
      .map((entry) => ({
        ...entry,
        product: productMap.get(entry.productId) || null,
      }));
  }, [orders, products]);

  const featuredProducts = useMemo(
    () => products.filter((p) => Boolean(p.imageUrl)).slice(0, 5),
    [products]
  );

  const recentOrders = useMemo(() => orders.slice(0, 6), [orders]);

  const lowStockList = useMemo(
    () =>
      products
        .filter((p) => p.stock <= p.lowStockThreshold)
        .sort((a, b) => a.stock - b.stock)
        .slice(0, 5),
    [products]
  );

  const topSpotlight = bestSellers[0] || null;
  const firstName = user.name.trim().split(' ')[0] || 'Admin';

  const axisColor = theme === 'dark' ? '#94A3B8' : '#64748B';
  const gridColor = theme === 'dark' ? '#1E293B' : '#E2E8F0';
  const tooltipBg = theme === 'dark' ? '#0F172A' : '#FFFFFF';
  const tooltipBorder = theme === 'dark' ? '#334155' : '#E2E8F0';

  const kpiCards = [
    {
      label: 'Total Revenue',
      value: formatINR(metrics.totalRevenue),
      meta: `Avg order ${formatCompactINR(metrics.avgOrderValue)}`,
      icon: IndianRupee,
      iconBg: 'bg-indigo-50 text-[#6D5CE7] dark:bg-indigo-950/70 dark:text-indigo-300',
      action: () => onNavigate('reports'),
    },
    {
      label: 'Total Orders',
      value: String(metrics.totalOrders),
      meta: `${metrics.deliveredOrders} delivered`,
      icon: ShoppingCart,
      iconBg: 'bg-blue-50 text-[#1D3773] dark:bg-blue-950/70 dark:text-blue-300',
      action: () => onNavigate('orders'),
    },
    {
      label: 'Pending Orders',
      value: String(metrics.pendingOrders),
      meta: 'Awaiting confirmation',
      icon: Clock,
      iconBg: 'bg-amber-50 text-amber-700 dark:bg-amber-950/70 dark:text-amber-300',
      action: () => onNavigate('orders'),
    },
    {
      label: 'Total Products',
      value: String(metrics.totalProducts),
      meta: `${products.filter((p) => p.status === 'Active').length} active SKUs`,
      icon: Package,
      iconBg: 'bg-violet-50 text-violet-700 dark:bg-violet-950/70 dark:text-violet-300',
      action: () => onNavigate('products'),
    },
    {
      label: 'Total Customers',
      value: String(metrics.totalCustomers),
      meta: 'Fictional sample base',
      icon: Users,
      iconBg: 'bg-teal-50 text-teal-700 dark:bg-teal-950/70 dark:text-teal-300',
      action: () => onNavigate('customers'),
    },
    {
      label: 'Low Stock Alerts',
      value: String(metrics.lowStockProducts),
      meta: `${metrics.outOfStockCount} out of stock`,
      icon: AlertTriangle,
      iconBg:
        metrics.lowStockProducts > 0
          ? 'bg-rose-50 text-rose-700 dark:bg-rose-950/70 dark:text-rose-300'
          : 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950/70 dark:text-emerald-300',
      action: () => onNavigate('inventory'),
    },
  ];

  return (
    <div className="space-y-6">
      {/* Stylish Executive Welcome Hero Banner */}
      <section className="relative overflow-hidden rounded-2xl bg-gradient-to-br from-[#0D1B3E] via-[#132959] to-[#231D5C] text-white p-6 sm:p-8 shadow-sm">
        <div
          className="absolute -top-24 -right-16 w-80 h-80 rounded-full bg-[#6D5CE7]/30 blur-3xl pointer-events-none"
          aria-hidden="true"
        />
        <div
          className="absolute -bottom-24 left-1/3 w-72 h-72 rounded-full bg-sky-400/15 blur-3xl pointer-events-none"
          aria-hidden="true"
        />

        <div className="relative flex flex-col lg:flex-row lg:items-center justify-between gap-6">
          <div className="max-w-2xl">
            <p className="text-xs font-medium tracking-wide text-indigo-200/90">
              {new Date().toLocaleDateString('en-IN', {
                weekday: 'long',
                day: '2-digit',
                month: 'long',
                year: 'numeric',
              })}
            </p>
            <h1 className="text-2xl sm:text-3xl font-bold tracking-tight mt-1.5 text-white">
              {getGreeting()}, {firstName}.
            </h1>
            <p className="text-sm text-slate-200/90 mt-2 leading-relaxed max-w-xl">
              Your store has generated{' '}
              <span className="font-mono tabular-nums font-semibold text-white">
                {formatINR(metrics.totalRevenue)}
              </span>{' '}
              across {metrics.totalOrders} orders, with{' '}
              <span className="font-semibold text-white">{metrics.pendingOrders}</span> pending
              confirmation and{' '}
              <span className="font-semibold text-white">{metrics.lowStockProducts}</span> items
              needing restock attention.
            </p>

            <div className="mt-5 flex flex-wrap items-center gap-3">
              <button
                type="button"
                onClick={onOpenNewOrder}
                className="inline-flex items-center gap-2 px-4 py-2.5 text-sm font-medium rounded-lg bg-[#6D5CE7] hover:bg-[#5B48D8] text-white transition-colors shadow-sm whitespace-nowrap shrink-0"
              >
                <Plus className="w-4 h-4" />
                <span>Create Order</span>
              </button>
              <button
                type="button"
                onClick={onOpenNewProduct}
                className="inline-flex items-center gap-2 px-4 py-2.5 text-sm font-medium rounded-lg bg-white/10 hover:bg-white/20 text-white border border-white/15 transition-colors whitespace-nowrap shrink-0"
              >
                <span>Add Product</span>
              </button>
              <button
                type="button"
                onClick={() => onNavigate('reports')}
                className="inline-flex items-center gap-1.5 px-3 py-2.5 text-sm font-medium text-indigo-100 hover:text-white transition-colors whitespace-nowrap shrink-0"
              >
                <span>View Analytics</span>
                <ArrowRight className="w-4 h-4" />
              </button>
            </div>
          </div>

          {topSpotlight?.product && (
            <button
              type="button"
              onClick={() => onOpenProduct(topSpotlight.product!.id)}
              className="hidden sm:flex items-center gap-4 p-3.5 rounded-xl bg-white/10 hover:bg-white/15 border border-white/15 backdrop-blur-sm transition-colors text-left lg:w-80 shrink-0"
            >
              <ProductVisual
                imageUrl={topSpotlight.product.imageUrl}
                name={topSpotlight.name}
                categoryName={categoryNameMap.get(topSpotlight.product.categoryId) || 'Product'}
                className="w-20 h-20 rounded-lg shrink-0"
              />
              <div className="min-w-0">
                <p className="text-[11px] font-medium text-indigo-200">Top-selling item</p>
                <p className="text-sm font-semibold text-white truncate mt-0.5">
                  {topSpotlight.name}
                </p>
                <p className="text-xs text-slate-200 mt-1 font-mono tabular-nums">
                  {formatINR(topSpotlight.revenue)} · {topSpotlight.units} sold
                </p>
              </div>
            </button>
          )}
        </div>
      </section>

      {/* 6 Dynamic KPI Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-6 gap-4">
        {kpiCards.map((card) => {
          const Icon = card.icon;
          return (
            <button
              key={card.label}
              type="button"
              onClick={card.action}
              className="text-left p-4 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 hover:border-[#6D5CE7]/50 dark:hover:border-[#6D5CE7]/60 hover:-translate-y-0.5 transition-all duration-150 group"
            >
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-medium text-slate-500 dark:text-slate-400 truncate">
                  {card.label}
                </span>
                <span
                  className={`w-8 h-8 rounded-lg flex items-center justify-center shrink-0 ${card.iconBg}`}
                >
                  <Icon className="w-4 h-4" />
                </span>
              </div>
              <p className="text-2xl font-bold text-slate-900 dark:text-white tabular-nums mt-3 tracking-tight truncate">
                {card.value}
              </p>
              <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-1 truncate">
                {card.meta}
              </p>
            </button>
          );
        })}
      </div>

      {/* Flagship Studio Collection Strip */}
      {featuredProducts.length > 0 && (
        <section className="space-y-3">
          <div className="flex items-center justify-between">
            <div>
              <h2 className="text-base font-semibold text-slate-900 dark:text-white">
                Featured Collection
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Highlights across your five store categories
              </p>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('products')}
              className="text-xs font-medium text-[#6D5CE7] hover:underline flex items-center gap-1 whitespace-nowrap"
            >
              <span>All products</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
          </div>
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-4">
            {featuredProducts.map((product) => {
              const catName = categoryNameMap.get(product.categoryId) || 'Category';
              return (
                <button
                  key={product.id}
                  type="button"
                  onClick={() => onOpenProduct(product.id)}
                  className="group text-left bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden hover:border-[#6D5CE7]/50 hover:-translate-y-0.5 transition-all duration-150"
                >
                  <div className="overflow-hidden">
                    <ProductVisual
                      imageUrl={product.imageUrl}
                      name={product.name}
                      categoryName={catName}
                      className="w-full h-32 group-hover:scale-[1.03] transition-transform duration-200"
                    />
                  </div>
                  <div className="p-3">
                    <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                      {catName}
                    </p>
                    <p className="text-xs font-semibold text-slate-900 dark:text-white truncate mt-0.5">
                      {product.name}
                    </p>
                    <div className="flex items-center justify-between gap-2 mt-2">
                      <span className="text-xs font-mono tabular-nums font-bold text-[#0D1B3E] dark:text-indigo-300">
                        {formatINR(product.discountPrice ?? product.price)}
                      </span>
                      <span className="text-[11px] text-slate-500 tabular-nums">
                        {product.stock} left
                      </span>
                    </div>
                  </div>
                </button>
              );
            })}
          </div>
        </section>
      )}

      {/* Analytics Row */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <section className="lg:col-span-2 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 flex flex-col">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 mb-5">
            <div>
              <h2 className="text-base font-semibold text-slate-900 dark:text-white">
                Monthly Sales Overview
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                Trailing 6-month trend calculated from active order records
              </p>
            </div>
            <div className="inline-flex p-1 bg-slate-100 dark:bg-slate-800 rounded-lg shrink-0 self-start sm:self-auto">
              <button
                type="button"
                onClick={() => setChartMetric('revenue')}
                className={`px-3 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                  chartMetric === 'revenue'
                    ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-sm'
                    : 'text-slate-600 dark:text-slate-400'
                }`}
              >
                Revenue (₹)
              </button>
              <button
                type="button"
                onClick={() => setChartMetric('orders')}
                className={`px-3 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                  chartMetric === 'orders'
                    ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-sm'
                    : 'text-slate-600 dark:text-slate-400'
                }`}
              >
                Orders
              </button>
            </div>
          </div>

          <div className="h-64 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={monthlySeries} margin={{ top: 8, right: 12, left: 0, bottom: 0 }}>
                <defs>
                  <linearGradient id="shopSphereArea" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor="#6D5CE7" stopOpacity={0.32} />
                    <stop offset="95%" stopColor="#6D5CE7" stopOpacity={0.02} />
                  </linearGradient>
                </defs>
                <CartesianGrid strokeDasharray="3 3" stroke={gridColor} vertical={false} />
                <XAxis
                  dataKey="label"
                  tick={{ fill: axisColor, fontSize: 12 }}
                  axisLine={false}
                  tickLine={false}
                />
                <YAxis
                  tick={{ fill: axisColor, fontSize: 12 }}
                  axisLine={false}
                  tickLine={false}
                  tickFormatter={(v) =>
                    chartMetric === 'revenue' ? formatCompactINR(Number(v)) : String(v)
                  }
                  width={62}
                />
                <Tooltip
                  contentStyle={{
                    backgroundColor: tooltipBg,
                    borderColor: tooltipBorder,
                    borderRadius: '8px',
                    fontSize: '12px',
                  }}
                  formatter={(value: unknown) => {
                    const num = Number(value) || 0;
                    return chartMetric === 'revenue'
                      ? [formatINR(num), 'Revenue']
                      : [num, 'Orders'];
                  }}
                />
                <Area
                  type="monotone"
                  dataKey={chartMetric}
                  stroke="#6D5CE7"
                  strokeWidth={2.4}
                  fill="url(#shopSphereArea)"
                />
              </AreaChart>
            </ResponsiveContainer>
          </div>
        </section>

        <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 flex flex-col">
          <div className="mb-3">
            <h2 className="text-base font-semibold text-slate-900 dark:text-white">
              Order Status Breakdown
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              Distribution across all {orders.length} orders
            </p>
          </div>

          <div className="h-44 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <PieChart>
                <Pie
                  data={statusBreakdown}
                  dataKey="value"
                  nameKey="name"
                  innerRadius={48}
                  outerRadius={72}
                  paddingAngle={2}
                >
                  {statusBreakdown.map((entry) => (
                    <Cell key={entry.name} fill={entry.color} stroke="none" />
                  ))}
                </Pie>
                <Tooltip
                  contentStyle={{
                    backgroundColor: tooltipBg,
                    borderColor: tooltipBorder,
                    borderRadius: '8px',
                    fontSize: '12px',
                  }}
                />
              </PieChart>
            </ResponsiveContainer>
          </div>

          <div className="grid grid-cols-2 gap-x-4 gap-y-2 mt-2 pt-3 border-t border-slate-100 dark:border-slate-800">
            {statusBreakdown.map((item) => (
              <div key={item.name} className="flex items-center justify-between text-xs gap-2">
                <span className="flex items-center gap-1.5 text-slate-600 dark:text-slate-300 truncate">
                  <span
                    className="w-2.5 h-2.5 rounded-sm shrink-0"
                    style={{ backgroundColor: item.color }}
                    aria-hidden="true"
                  />
                  <span className="truncate">{item.name}</span>
                </span>
                <span className="font-mono tabular-nums font-medium text-slate-900 dark:text-white">
                  {item.value}
                </span>
              </div>
            ))}
          </div>
        </section>
      </div>

      {/* Bottom Data Grid */}
      <div className="grid grid-cols-1 xl:grid-cols-3 gap-6">
        <section className="xl:col-span-2 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden flex flex-col">
          <div className="px-5 py-4 border-b border-slate-100 dark:border-slate-800 flex items-center justify-between">
            <h2 className="text-base font-semibold text-slate-900 dark:text-white">Recent Orders</h2>
            <button
              type="button"
              onClick={() => onNavigate('orders')}
              className="text-xs font-medium text-[#6D5CE7] hover:underline flex items-center gap-1 whitespace-nowrap"
            >
              <span>Manage orders</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="text-left text-xs font-medium text-slate-500 dark:text-slate-400 border-b border-slate-100 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-800/40">
                  <th className="py-2.5 px-5">Order</th>
                  <th className="py-2.5 px-4">Customer</th>
                  <th className="py-2.5 px-4 hidden sm:table-cell">Date</th>
                  <th className="py-2.5 px-4">Status</th>
                  <th className="py-2.5 px-5 text-right">Amount</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {recentOrders.map((order) => (
                  <tr
                    key={order.id}
                    onClick={() => onOpenOrder(order.id)}
                    className="hover:bg-slate-50 dark:hover:bg-slate-800/50 cursor-pointer transition-colors"
                  >
                    <td className="py-3 px-5 font-mono text-xs font-medium text-[#0D1B3E] dark:text-indigo-300 whitespace-nowrap">
                      {order.orderNumber}
                    </td>
                    <td className="py-3 px-4 text-slate-900 dark:text-white font-medium truncate max-w-[180px]">
                      {order.customerName}
                    </td>
                    <td className="py-3 px-4 text-xs text-slate-500 dark:text-slate-400 whitespace-nowrap hidden sm:table-cell">
                      {formatDate(order.orderDate)}
                    </td>
                    <td className="py-3 px-4">
                      <StatusTag label={order.status} className={getOrderStatusClass(order.status)} />
                    </td>
                    <td className="py-3 px-5 text-right font-mono tabular-nums font-medium text-slate-900 dark:text-white whitespace-nowrap">
                      {formatINR(order.finalAmount)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>

        <div className="space-y-6">
          <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-100 dark:border-slate-800 flex items-center justify-between">
              <h2 className="text-base font-semibold text-slate-900 dark:text-white">
                Best-Selling Products
              </h2>
              <button
                type="button"
                onClick={() => onNavigate('reports')}
                className="text-xs font-medium text-[#6D5CE7] hover:underline whitespace-nowrap"
              >
                Full report
              </button>
            </div>
            <div className="divide-y divide-slate-100 dark:divide-slate-800">
              {bestSellers.length === 0 ? (
                <p className="p-5 text-sm text-slate-500">No sales recorded yet.</p>
              ) : (
                bestSellers.map((item) => (
                  <button
                    key={item.productId}
                    type="button"
                    onClick={() => item.product && onOpenProduct(item.product.id)}
                    className="w-full px-5 py-3 flex items-center gap-3 text-left hover:bg-slate-50 dark:hover:bg-slate-800/50 transition-colors"
                  >
                    <ProductVisual
                      imageUrl={item.product?.imageUrl || ''}
                      name={item.name}
                      categoryName={
                        item.product
                          ? categoryNameMap.get(item.product.categoryId) || 'Product'
                          : 'Product'
                      }
                      className="w-11 h-11 rounded-lg shrink-0"
                    />
                    <div className="min-w-0 flex-1">
                      <p className="text-sm font-medium text-slate-900 dark:text-white truncate">
                        {item.name}
                      </p>
                      <p className="text-xs text-slate-500 dark:text-slate-400">
                        {item.units} units sold
                      </p>
                    </div>
                    <span className="text-xs font-mono tabular-nums font-semibold text-slate-900 dark:text-white shrink-0">
                      {formatINR(item.revenue)}
                    </span>
                  </button>
                ))
              )}
            </div>
          </section>

          <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-100 dark:border-slate-800 flex items-center justify-between">
              <h2 className="text-base font-semibold text-slate-900 dark:text-white">
                Low Stock Watchlist
              </h2>
              <button
                type="button"
                onClick={() => onNavigate('inventory')}
                className="text-xs font-medium text-[#6D5CE7] hover:underline whitespace-nowrap"
              >
                Restock
              </button>
            </div>
            <div className="divide-y divide-slate-100 dark:divide-slate-800">
              {lowStockList.length === 0 ? (
                <p className="p-5 text-sm text-slate-500">
                  Every product is stocked above its reorder threshold.
                </p>
              ) : (
                lowStockList.map((p) => (
                  <div
                    key={p.id}
                    className="px-5 py-3 flex items-center justify-between gap-3"
                  >
                    <div className="min-w-0">
                      <p className="text-sm font-medium text-slate-900 dark:text-white truncate">
                        {p.name}
                      </p>
                      <p className="text-[11px] font-mono text-slate-500 dark:text-slate-400">
                        {p.sku} · Alert at {p.lowStockThreshold}
                      </p>
                    </div>
                    <StatusTag
                      label={p.stock === 0 ? 'Out of Stock' : `${p.stock} left`}
                      className={
                        p.stock === 0
                          ? 'bg-rose-50 text-rose-700 border-rose-200 dark:bg-rose-950/60 dark:text-rose-300 dark:border-rose-900'
                          : 'bg-amber-50 text-amber-700 border-amber-200 dark:bg-amber-950/60 dark:text-amber-300 dark:border-amber-900'
                      }
                    />
                  </div>
                ))
              )}
            </div>
          </section>
        </div>
      </div>
    </div>
  );
}
