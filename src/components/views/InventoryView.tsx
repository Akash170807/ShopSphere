import { useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowDownRight,
  ArrowUpRight,
  History,
  PackageCheck,
  Search,
  SlidersHorizontal,
  XCircle,
} from 'lucide-react';
import { useStore } from '../../context/StoreContext';
import { adjustProductStock } from '../../services/storeService';
import type { Product } from '../../types';
import { formatDateTime } from '../../utils/formatters';
import { Modal } from '../ui/Modal';
import { ProductImage } from '../ui/ProductImage';

export function InventoryView() {
  const { user, products, stockLogs, pushToast } = useStore();
  const [filterTab, setFilterTab] = useState<'all' | 'low' | 'out'>('all');
  const [search, setSearch] = useState('');
  const [activeSubView, setActiveSubView] = useState<'levels' | 'history'>('levels');

  const [editingProduct, setEditingProduct] = useState<Product | null>(null);
  const [newStockValue, setNewStockValue] = useState<string>('0');
  const [stockReason, setStockReason] = useState('Manual Restock');
  const [saving, setSaving] = useState(false);

  const summary = useMemo(() => {
    const totalUnits = products.reduce((sum, p) => sum + p.stock, 0);
    const lowStock = products.filter((p) => p.stock > 0 && p.stock <= p.lowStockThreshold);
    const outOfStock = products.filter((p) => p.stock === 0);
    return { totalUnits, lowStock, outOfStock };
  }, [products]);

  const filteredProducts = useMemo(() => {
    const q = search.trim().toLowerCase();
    return products
      .filter((p) => {
        if (filterTab === 'low' && !(p.stock > 0 && p.stock <= p.lowStockThreshold)) {
          return false;
        }
        if (filterTab === 'out' && p.stock !== 0) {
          return false;
        }
        if (!q) return true;
        return (
          p.name.toLowerCase().includes(q) ||
          p.sku.toLowerCase().includes(q) ||
          p.categoryName.toLowerCase().includes(q)
        );
      })
      .sort((a, b) => a.stock - b.stock);
  }, [products, filterTab, search]);

  const openStockModal = (product: Product) => {
    setEditingProduct(product);
    setNewStockValue(String(product.stock));
    setStockReason('Warehouse Restock');
  };

  const handleSaveStock = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user || !editingProduct) return;
    const parsed = Math.floor(Number(newStockValue));
    if (!Number.isFinite(parsed) || parsed < 0) {
      pushToast({
        type: 'error',
        title: 'Invalid stock quantity',
        description: 'Stock must be 0 or a positive whole number.',
      });
      return;
    }
    setSaving(true);
    try {
      await adjustProductStock(user.uid, editingProduct, parsed, stockReason);
      pushToast({
        type: 'success',
        title: 'Inventory updated',
        description: `${editingProduct.name} stock set to ${parsed} units.`,
      });
      setEditingProduct(null);
    } catch (err) {
      pushToast({
        type: 'error',
        title: 'Failed to update stock',
        description: err instanceof Error ? err.message : 'Try again.',
      });
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-slate-900 dark:text-slate-100">
            Inventory &amp; Stock Control
          </h1>
          <p className="text-sm text-slate-500 dark:text-slate-400 mt-0.5">
            Track live stock, respond to low-stock alerts, and audit every order deduction
          </p>
        </div>

        <div className="flex items-center gap-1 p-1 bg-slate-100 dark:bg-slate-800 rounded-lg self-start">
          <button
            type="button"
            onClick={() => setActiveSubView('levels')}
            className={`px-3.5 py-2 text-xs font-semibold rounded-md transition-colors whitespace-nowrap ${
              activeSubView === 'levels'
                ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-sm'
                : 'text-slate-600 dark:text-slate-400'
            }`}
          >
            Stock Levels
          </button>
          <button
            type="button"
            onClick={() => setActiveSubView('history')}
            className={`inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold rounded-md transition-colors whitespace-nowrap ${
              activeSubView === 'history'
                ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-sm'
                : 'text-slate-600 dark:text-slate-400'
            }`}
          >
            <History className="w-3.5 h-3.5" />
            <span>Stock History ({stockLogs.length})</span>
          </button>
        </div>
      </div>

      {/* Alert Summary Strip */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        <div className="p-5 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800">
          <div className="flex items-center justify-between text-slate-500 dark:text-slate-400">
            <span className="text-xs font-medium">Total Units on Hand</span>
            <PackageCheck className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
          </div>
          <p className="text-2xl font-bold font-mono tabular-nums text-slate-900 dark:text-slate-100 mt-2">
            {summary.totalUnits}
          </p>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
            Across {products.length} catalog SKUs
          </p>
        </div>

        <button
          type="button"
          onClick={() => {
            setActiveSubView('levels');
            setFilterTab('low');
          }}
          className="text-left p-5 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 hover:border-amber-300 dark:hover:border-amber-700 transition-colors"
        >
          <div className="flex items-center justify-between text-amber-700 dark:text-amber-400">
            <span className="text-xs font-medium">Low Stock Alerts</span>
            <AlertTriangle className="w-4 h-4" />
          </div>
          <p className="text-2xl font-bold font-mono tabular-nums text-slate-900 dark:text-slate-100 mt-2">
            {summary.lowStock.length}
          </p>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
            At or below threshold level
          </p>
        </button>

        <button
          type="button"
          onClick={() => {
            setActiveSubView('levels');
            setFilterTab('out');
          }}
          className="text-left p-5 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 hover:border-rose-300 dark:hover:border-rose-700 transition-colors"
        >
          <div className="flex items-center justify-between text-rose-600 dark:text-rose-400">
            <span className="text-xs font-medium">Out-of-Stock Notifications</span>
            <XCircle className="w-4 h-4" />
          </div>
          <p className="text-2xl font-bold font-mono tabular-nums text-slate-900 dark:text-slate-100 mt-2">
            {summary.outOfStock.length}
          </p>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
            Blocked from new order confirmations
          </p>
        </button>
      </div>

      {activeSubView === 'levels' ? (
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
          <div className="p-4 border-b border-slate-200 dark:border-slate-800 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="flex items-center gap-1 p-1 bg-slate-100 dark:bg-slate-800 rounded-lg self-start">
              {(
                [
                  { id: 'all', label: `All (${products.length})` },
                  { id: 'low', label: `Low Stock (${summary.lowStock.length})` },
                  { id: 'out', label: `Out of Stock (${summary.outOfStock.length})` },
                ] as const
              ).map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setFilterTab(tab.id)}
                  className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                    filterTab === tab.id
                      ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-sm'
                      : 'text-slate-600 dark:text-slate-400'
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>

            <div className="relative w-full sm:w-64">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="search"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Filter by product or SKU..."
                className="w-full pl-9 pr-3 py-2 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-violet-500"
              />
            </div>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 dark:border-slate-800 text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                  <th className="py-3 px-6">Product</th>
                  <th className="py-3 px-4">SKU</th>
                  <th className="py-3 px-4">Category</th>
                  <th className="py-3 px-4 text-right">Available</th>
                  <th className="py-3 px-4 text-right">Threshold</th>
                  <th className="py-3 px-4">Inventory State</th>
                  <th className="py-3 px-6 text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800 text-sm">
                {filteredProducts.map((prod) => {
                  const isOut = prod.stock === 0;
                  const isLow = prod.stock > 0 && prod.stock <= prod.lowStockThreshold;
                  return (
                    <tr
                      key={prod.id}
                      className="hover:bg-slate-50 dark:hover:bg-slate-800/50 transition-colors"
                    >
                      <td className="py-3 px-6">
                        <div className="flex items-center gap-3">
                          <div className="w-10 h-8 rounded-md overflow-hidden border border-slate-200 dark:border-slate-700 shrink-0">
                            <ProductImage
                              src={prod.imageUrl}
                              alt={prod.name}
                              categoryName={prod.categoryName}
                            />
                          </div>
                          <span className="text-xs font-semibold text-slate-900 dark:text-slate-100 max-w-[220px] truncate">
                            {prod.name}
                          </span>
                        </div>
                      </td>
                      <td className="py-3 px-4 font-mono text-xs text-slate-600 dark:text-slate-300 whitespace-nowrap">
                        {prod.sku}
                      </td>
                      <td className="py-3 px-4 text-xs text-slate-500 dark:text-slate-400 whitespace-nowrap">
                        {prod.categoryName}
                      </td>
                      <td className="py-3 px-4 text-right font-mono text-xs font-bold tabular-nums text-slate-900 dark:text-slate-100">
                        {prod.stock}
                      </td>
                      <td className="py-3 px-4 text-right font-mono text-xs tabular-nums text-slate-500 dark:text-slate-400">
                        {prod.lowStockThreshold}
                      </td>
                      <td className="py-3 px-4 text-xs font-medium whitespace-nowrap">
                        {isOut ? (
                          <span className="inline-flex items-center gap-1 text-rose-600 dark:text-rose-400">
                            <XCircle className="w-3.5 h-3.5" />
                            Out of Stock
                          </span>
                        ) : isLow ? (
                          <span className="inline-flex items-center gap-1 text-amber-700 dark:text-amber-400">
                            <AlertTriangle className="w-3.5 h-3.5" />
                            Low Stock
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1 text-emerald-700 dark:text-emerald-400">
                            <PackageCheck className="w-3.5 h-3.5" />
                            In Stock
                          </span>
                        )}
                      </td>
                      <td className="py-3 px-6 text-right">
                        <button
                          type="button"
                          onClick={() => openStockModal(prod)}
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors whitespace-nowrap"
                        >
                          <SlidersHorizontal className="w-3.5 h-3.5" />
                          <span>Update Stock</span>
                        </button>
                      </td>
                    </tr>
                  );
                })}
                {filteredProducts.length === 0 && (
                  <tr>
                    <td colSpan={7} className="py-10 text-center text-xs text-slate-500">
                      No products match this inventory filter.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </div>
      ) : (
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
          <div className="px-6 py-4 border-b border-slate-200 dark:border-slate-800">
            <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
              Stock Movement Audit Trail
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Immutable ledger of manual restocks and automated order deductions/restorations
            </p>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 dark:border-slate-800 text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                  <th className="py-3 px-6">Timestamp</th>
                  <th className="py-3 px-4">Product</th>
                  <th className="py-3 px-4">SKU</th>
                  <th className="py-3 px-4 text-right">Change</th>
                  <th className="py-3 px-4 text-right">Previous</th>
                  <th className="py-3 px-4 text-right">New Stock</th>
                  <th className="py-3 px-6">Reason</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800 text-sm">
                {stockLogs.map((log) => (
                  <tr key={log.id} className="hover:bg-slate-50 dark:hover:bg-slate-800/50">
                    <td className="py-3 px-6 text-xs text-slate-500 dark:text-slate-400 whitespace-nowrap tabular-nums">
                      {formatDateTime(log.loggedAt)}
                    </td>
                    <td className="py-3 px-4 text-xs font-semibold text-slate-900 dark:text-slate-100 max-w-[200px] truncate">
                      {log.productName}
                    </td>
                    <td className="py-3 px-4 font-mono text-xs text-slate-500 dark:text-slate-400">
                      {log.sku}
                    </td>
                    <td className="py-3 px-4 text-right font-mono text-xs font-bold tabular-nums whitespace-nowrap">
                      {log.changeAmount >= 0 ? (
                        <span className="inline-flex items-center gap-0.5 text-emerald-600 dark:text-emerald-400">
                          <ArrowUpRight className="w-3.5 h-3.5" />+{log.changeAmount}
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-0.5 text-rose-600 dark:text-rose-400">
                          <ArrowDownRight className="w-3.5 h-3.5" />
                          {log.changeAmount}
                        </span>
                      )}
                    </td>
                    <td className="py-3 px-4 text-right font-mono text-xs tabular-nums text-slate-500">
                      {log.previousStock}
                    </td>
                    <td className="py-3 px-4 text-right font-mono text-xs font-semibold tabular-nums text-slate-900 dark:text-slate-100">
                      {log.newStock}
                    </td>
                    <td className="py-3 px-6 text-xs text-slate-600 dark:text-slate-300">
                      {log.reason}
                    </td>
                  </tr>
                ))}
                {stockLogs.length === 0 && (
                  <tr>
                    <td colSpan={7} className="py-10 text-center text-xs text-slate-500">
                      No stock history logged yet.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Update Stock Modal */}
      <Modal
        open={Boolean(editingProduct)}
        onClose={() => setEditingProduct(null)}
        title="Update Product Stock"
        subtitle={editingProduct ? `${editingProduct.name} (${editingProduct.sku})` : ''}
        size="sm"
      >
        {editingProduct && (
          <form onSubmit={handleSaveStock} className="space-y-4">
            <div className="p-3.5 rounded-lg bg-slate-50 dark:bg-slate-800/70 flex items-center justify-between text-xs">
              <span className="text-slate-500 dark:text-slate-400">Current Available Stock</span>
              <span className="font-mono font-bold tabular-nums text-slate-900 dark:text-slate-100">
                {editingProduct.stock} units
              </span>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                New Stock Quantity
              </label>
              <input
                type="number"
                min={0}
                step={1}
                required
                value={newStockValue}
                onChange={(e) => setNewStockValue(e.target.value)}
                className="w-full px-3 py-2 text-sm font-mono tabular-nums rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-violet-500"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                Adjustment Reason
              </label>
              <input
                type="text"
                required
                maxLength={160}
                value={stockReason}
                onChange={(e) => setStockReason(e.target.value)}
                placeholder="e.g. Warehouse Restock Batch #12"
                className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-violet-500"
              />
            </div>
            <div className="flex items-center justify-end gap-3 pt-2 border-t border-slate-200 dark:border-slate-800">
              <button
                type="button"
                onClick={() => setEditingProduct(null)}
                className="px-4 py-2 text-sm font-medium rounded-lg border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={saving}
                className="px-4 py-2 text-sm font-semibold rounded-lg bg-[#0F1E3D] dark:bg-violet-600 text-white hover:opacity-95 disabled:opacity-60"
              >
                {saving ? 'Updating...' : 'Save Stock'}
              </button>
            </div>
          </form>
        )}
      </Modal>
    </div>
  );
}
