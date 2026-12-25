import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowDownRight,
  ArrowUpRight,
  Boxes,
  CheckCircle2,
  History,
  PackageX,
  Search,
  SlidersHorizontal,
} from 'lucide-react';
import type { Category, Product, StockHistoryEntry } from '../types.ts';
import { api } from '../lib/api.ts';
import { formatDateTime, formatINR } from '../lib/format.ts';
import { ModalShell, StatusTag } from './ui/Primitives.tsx';

type StockFilter = 'all' | 'alerts' | 'low' | 'out' | 'healthy';

export function InventoryView({
  products,
  categories,
  stockHistory,
  initialFilter,
  onClearSignals,
  onChanged,
  onNotify,
}: {
  products: Product[];
  categories: Category[];
  stockHistory: StockHistoryEntry[];
  initialFilter: StockFilter | null;
  onClearSignals: () => void;
  onChanged: () => Promise<void>;
  onNotify: (type: 'success' | 'error' | 'info', message: string) => void;
}) {
  const [filter, setFilter] = useState<StockFilter>(initialFilter || 'all');
  const [search, setSearch] = useState('');
  const [tab, setTab] = useState<'levels' | 'history'>('levels');

  const [adjustTarget, setAdjustTarget] = useState<Product | null>(null);
  const [mode, setMode] = useState<'delta' | 'set'>('delta');
  const [adjType, setAdjType] = useState<'restock' | 'adjustment' | 'damage'>('restock');
  const [valueStr, setValueStr] = useState('10');
  const [reason, setReason] = useState('');
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);

  React.useEffect(() => {
    if (initialFilter) {
      setFilter(initialFilter);
      setTab('levels');
      onClearSignals();
    }
  }, [initialFilter, onClearSignals]);

  const categoryMap = useMemo(
    () => new Map(categories.map((c) => [c.id, c.name])),
    [categories]
  );

  const summary = useMemo(() => {
    const out = products.filter((p) => p.stock === 0).length;
    const low = products.filter((p) => p.stock > 0 && p.stock <= p.lowStockThreshold).length;
    const healthy = products.filter((p) => p.stock > p.lowStockThreshold).length;
    const totalValue = products.reduce(
      (sum, p) => sum + (p.discountPrice ?? p.price) * p.stock,
      0
    );
    return { total: products.length, out, low, healthy, totalValue };
  }, [products]);

  const filteredProducts = useMemo(() => {
    const q = search.trim().toLowerCase();
    return products
      .filter((p) => {
        if (filter === 'alerts' && p.stock > p.lowStockThreshold) return false;
        if (filter === 'out' && p.stock !== 0) return false;
        if (filter === 'low' && !(p.stock > 0 && p.stock <= p.lowStockThreshold)) return false;
        if (filter === 'healthy' && p.stock <= p.lowStockThreshold) return false;
        if (!q) return true;
        return p.name.toLowerCase().includes(q) || p.sku.toLowerCase().includes(q);
      })
      .sort((a, b) => a.stock - b.stock);
  }, [products, filter, search]);

  const filteredHistory = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return stockHistory;
    return stockHistory.filter(
      (h) =>
        h.productName.toLowerCase().includes(q) ||
        h.sku.toLowerCase().includes(q) ||
        h.reason.toLowerCase().includes(q) ||
        (h.referenceOrderNumber || '').toLowerCase().includes(q)
    );
  }, [stockHistory, search]);

  const openAdjust = (product: Product) => {
    setAdjustTarget(product);
    setMode('delta');
    setAdjType('restock');
    setValueStr('10');
    setReason('');
    setError('');
  };

  const handleAdjustSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!adjustTarget) return;
    setError('');
    const num = parseInt(valueStr, 10);
    if (Number.isNaN(num)) {
      setError('Enter a valid whole number.');
      return;
    }
    const resulting = mode === 'set' ? num : adjustTarget.stock + num;
    if (resulting < 0) {
      setError('Resulting stock cannot be negative.');
      return;
    }
    if (reason.trim().length < 2) {
      setError('Please enter a short reason for this stock update.');
      return;
    }

    setSaving(true);
    try {
      await api.inventory.adjust({
        productId: adjustTarget.id,
        mode,
        value: num,
        type: adjType,
        reason: reason.trim(),
      });
      onNotify('success', `Updated stock for ${adjustTarget.name} to ${resulting} units.`);
      setAdjustTarget(null);
      await onChanged();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to adjust stock.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-slate-900 dark:text-white tracking-tight">
            Inventory
          </h1>
          <p className="text-sm text-slate-500 dark:text-slate-400 mt-1">
            Monitor available stock, resolve low-stock alerts, and audit every movement.
          </p>
        </div>

        <div className="inline-flex p-1 bg-slate-100 dark:bg-slate-800 rounded-lg self-start sm:self-auto">
          <button
            type="button"
            onClick={() => setTab('levels')}
            className={`inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
              tab === 'levels'
                ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-sm'
                : 'text-slate-600 dark:text-slate-400'
            }`}
          >
            <Boxes className="w-3.5 h-3.5" />
            <span>Stock Levels</span>
          </button>
          <button
            type="button"
            onClick={() => setTab('history')}
            className={`inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
              tab === 'history'
                ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-sm'
                : 'text-slate-600 dark:text-slate-400'
            }`}
          >
            <History className="w-3.5 h-3.5" />
            <span>Stock History</span>
          </button>
        </div>
      </div>

      {/* KPI Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4">
          <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
            <span>Inventory Value</span>
            <Boxes className="w-4 h-4 text-slate-400" />
          </div>
          <p className="text-2xl font-bold font-mono tabular-nums text-slate-900 dark:text-white mt-2">
            {formatINR(summary.totalValue)}
          </p>
        </div>

        <button
          type="button"
          onClick={() => { setFilter('healthy'); setTab('levels'); }}
          className="text-left bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 hover:border-emerald-400 rounded-xl p-4 transition-colors"
        >
          <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
            <span>Healthy Stock</span>
            <CheckCircle2 className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
          </div>
          <p className="text-2xl font-bold font-mono tabular-nums text-slate-900 dark:text-white mt-2">
            {summary.healthy}
          </p>
        </button>

        <button
          type="button"
          onClick={() => { setFilter('low'); setTab('levels'); }}
          className="text-left bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 hover:border-amber-400 rounded-xl p-4 transition-colors"
        >
          <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
            <span>Low Stock Alerts</span>
            <AlertTriangle className="w-4 h-4 text-amber-600 dark:text-amber-400" />
          </div>
          <p className="text-2xl font-bold font-mono tabular-nums text-amber-600 dark:text-amber-400 mt-2">
            {summary.low}
          </p>
        </button>

        <button
          type="button"
          onClick={() => { setFilter('out'); setTab('levels'); }}
          className="text-left bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 hover:border-rose-400 rounded-xl p-4 transition-colors"
        >
          <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
            <span>Out of Stock</span>
            <PackageX className="w-4 h-4 text-rose-600 dark:text-rose-400" />
          </div>
          <p className="text-2xl font-bold font-mono tabular-nums text-rose-600 dark:text-rose-400 mt-2">
            {summary.out}
          </p>
        </button>
      </div>

      {/* Search & Filter */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4 flex flex-col sm:flex-row gap-3 sm:items-center justify-between">
        <div className="relative flex-1 max-w-md">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder={tab === 'levels' ? 'Search products or SKUs…' : 'Search product, SKU, or order…'}
            className="w-full pl-9 pr-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-white placeholder:text-slate-400 focus:outline-none focus:bg-white dark:focus:bg-slate-900 focus:border-[#6D5CE7]"
          />
        </div>
        {tab === 'levels' && (
          <div className="flex items-center gap-1.5 flex-wrap">
            {([
              { id: 'all', label: 'All' },
              { id: 'alerts', label: 'All Alerts' },
              { id: 'out', label: 'Out of Stock' },
              { id: 'low', label: 'Low Stock' },
              { id: 'healthy', label: 'Healthy' },
            ] as const).map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={() => setFilter(item.id)}
                className={`px-3 py-1.5 text-xs font-medium rounded-lg transition-colors whitespace-nowrap ${
                  filter === item.id
                    ? 'bg-[#0D1B3E] text-white dark:bg-[#6D5CE7]'
                    : 'bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300'
                }`}
              >
                {item.label}
              </button>
            ))}
          </div>
        )}
      </div>

      {tab === 'levels' ? (
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="text-left text-xs font-medium text-slate-500 dark:text-slate-400 border-b border-slate-100 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-800/40">
                  <th className="py-3 px-4">Product</th>
                  <th className="py-3 px-3">SKU</th>
                  <th className="py-3 px-3 hidden md:table-cell">Category</th>
                  <th className="py-3 px-3 text-right">Available</th>
                  <th className="py-3 px-3 text-right hidden sm:table-cell">Threshold</th>
                  <th className="py-3 px-3">Health</th>
                  <th className="py-3 px-4 text-right">Update</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {filteredProducts.map((p) => {
                  const isOut = p.stock === 0;
                  const isLow = !isOut && p.stock <= p.lowStockThreshold;
                  return (
                    <tr key={p.id} className="hover:bg-slate-50 dark:hover:bg-slate-800/40">
                      <td className="py-3 px-4 font-medium text-slate-900 dark:text-white max-w-[240px] truncate">
                        {p.name}
                      </td>
                      <td className="py-3 px-3 font-mono text-xs text-slate-600 dark:text-slate-300 whitespace-nowrap">
                        {p.sku}
                      </td>
                      <td className="py-3 px-3 text-xs text-slate-500 hidden md:table-cell whitespace-nowrap">
                        {categoryMap.get(p.categoryId) || '—'}
                      </td>
                      <td
                        className={`py-3 px-3 text-right font-mono tabular-nums font-bold ${
                          isOut
                            ? 'text-rose-600 dark:text-rose-400'
                            : isLow
                            ? 'text-amber-600 dark:text-amber-400'
                            : 'text-slate-900 dark:text-white'
                        }`}
                      >
                        {p.stock}
                      </td>
                      <td className="py-3 px-3 text-right font-mono tabular-nums text-xs text-slate-500 hidden sm:table-cell">
                        {p.lowStockThreshold}
                      </td>
                      <td className="py-3 px-3">
                        <StatusTag
                          label={isOut ? 'Out of Stock' : isLow ? 'Low Stock' : 'In Stock'}
                          className={
                            isOut
                              ? 'bg-rose-50 text-rose-700 border-rose-200 dark:bg-rose-950/60 dark:text-rose-300 dark:border-rose-900'
                              : isLow
                              ? 'bg-amber-50 text-amber-700 border-amber-200 dark:bg-amber-950/60 dark:text-amber-300 dark:border-amber-900'
                              : 'bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-950/60 dark:text-emerald-300 dark:border-emerald-900'
                          }
                        />
                      </td>
                      <td className="py-3 px-4 text-right whitespace-nowrap">
                        <button
                          type="button"
                          onClick={() => openAdjust(p)}
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800"
                        >
                          <SlidersHorizontal className="w-3.5 h-3.5" />
                          <span>Adjust</span>
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      ) : (
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="text-left text-xs font-medium text-slate-500 dark:text-slate-400 border-b border-slate-100 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-800/40">
                  <th className="py-3 px-4">Date</th>
                  <th className="py-3 px-3">Product</th>
                  <th className="py-3 px-3 hidden sm:table-cell">Event</th>
                  <th className="py-3 px-3">Reason</th>
                  <th className="py-3 px-3 text-right">Change</th>
                  <th className="py-3 px-4 text-right">New Stock</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {filteredHistory.map((h) => (
                  <tr key={h.id} className="hover:bg-slate-50 dark:hover:bg-slate-800/40">
                    <td className="py-3 px-4 text-xs text-slate-500 whitespace-nowrap">
                      {formatDateTime(h.createdAt)}
                    </td>
                    <td className="py-3 px-3">
                      <p className="font-medium text-slate-900 dark:text-white truncate max-w-[200px]">
                        {h.productName}
                      </p>
                      <p className="text-[11px] font-mono text-slate-500">{h.sku}</p>
                    </td>
                    <td className="py-3 px-3 text-xs capitalize text-slate-600 dark:text-slate-300 hidden sm:table-cell whitespace-nowrap">
                      {h.type.replace('_', ' ')}
                    </td>
                    <td className="py-3 px-3 text-xs text-slate-600 dark:text-slate-300 max-w-[240px]">
                      {h.reason}
                    </td>
                    <td className="py-3 px-3 text-right whitespace-nowrap">
                      <span
                        className={`inline-flex items-center gap-0.5 font-mono tabular-nums font-semibold text-xs ${
                          h.delta >= 0
                            ? 'text-emerald-600 dark:text-emerald-400'
                            : 'text-rose-600 dark:text-rose-400'
                        }`}
                      >
                        {h.delta >= 0 ? (
                          <ArrowUpRight className="w-3.5 h-3.5" />
                        ) : (
                          <ArrowDownRight className="w-3.5 h-3.5" />
                        )}
                        {h.delta >= 0 ? `+${h.delta}` : h.delta}
                      </span>
                    </td>
                    <td className="py-3 px-4 text-right font-mono tabular-nums text-xs text-slate-700 dark:text-slate-200 whitespace-nowrap">
                      <span className="text-slate-400">{h.previousStock} →</span> {h.newStock}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Adjust Stock Modal */}
      <ModalShell
        open={Boolean(adjustTarget)}
        title="Adjust Product Stock"
        subtitle={
          adjustTarget ? `${adjustTarget.name} (${adjustTarget.sku}) · Current: ${adjustTarget.stock} units` : ''
        }
        maxWidthClass="max-w-md"
        onClose={() => setAdjustTarget(null)}
      >
        {adjustTarget && (
          <form onSubmit={handleAdjustSubmit} className="space-y-4" noValidate>
            {error && (
              <div className="px-3.5 py-2.5 rounded-lg bg-rose-50 dark:bg-rose-950/50 border border-rose-200 dark:border-rose-900 text-sm text-rose-700 dark:text-rose-300">
                {error}
              </div>
            )}

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                  Mode
                </label>
                <select
                  value={mode}
                  onChange={(e) => setMode(e.target.value as 'delta' | 'set')}
                  className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-white"
                >
                  <option value="delta">Add / Subtract</option>
                  <option value="set">Set Exact Count</option>
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                  Reason Type
                </label>
                <select
                  value={adjType}
                  onChange={(e) => setAdjType(e.target.value as 'restock' | 'adjustment' | 'damage')}
                  className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-white"
                >
                  <option value="restock">Restock</option>
                  <option value="adjustment">Manual Count</option>
                  <option value="damage">Damage / Write-off</option>
                </select>
              </div>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                {mode === 'delta' ? 'Quantity Change (use negative to subtract)' : 'New Stock Level'}
              </label>
              <input
                type="number"
                value={valueStr}
                onChange={(e) => setValueStr(e.target.value)}
                className="w-full px-3 py-2 text-sm font-mono tabular-nums rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-white"
              />
              <p className="text-[11px] text-slate-500 mt-1">
                Resulting stock:{' '}
                <strong className="font-mono">
                  {mode === 'set'
                    ? parseInt(valueStr, 10) || 0
                    : adjustTarget.stock + (parseInt(valueStr, 10) || 0)}
                </strong>{' '}
                units
              </p>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                Note / Reason *
              </label>
              <input
                type="text"
                value={reason}
                onChange={(e) => setReason(e.target.value)}
                placeholder="e.g. Supplier shipment #14 received"
                className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-white"
              />
            </div>

            <div className="pt-3 border-t border-slate-200 dark:border-slate-800 flex items-center justify-end gap-3">
              <button
                type="button"
                onClick={() => setAdjustTarget(null)}
                className="px-4 py-2 text-sm font-medium rounded-lg border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={saving}
                className="px-4 py-2 text-sm font-medium rounded-lg bg-[#6D5CE7] hover:bg-[#5B48D8] text-white disabled:opacity-60"
              >
                {saving ? 'Updating…' : 'Update Stock'}
              </button>
            </div>
          </form>
        )}
      </ModalShell>
    </div>
  );
}
