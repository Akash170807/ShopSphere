import React, { useMemo, useRef, useState } from 'react';
import {
  ArrowUpDown,
  Edit3,
  Eye,
  LayoutGrid,
  List,
  Plus,
  Search,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import type { Category, Product, ProductStatus, StockHistoryEntry } from '../types.ts';
import { api } from '../lib/api.ts';
import {
  formatDateTime,
  formatINR,
  getDiscountPercent,
  getProductStatusClass,
} from '../lib/format.ts';
import {
  ConfirmDialog,
  DrawerShell,
  EmptyState,
  ModalShell,
  ProductVisual,
  StatusTag,
} from './ui/Primitives.tsx';

type SortKey = 'newest' | 'name_asc' | 'name_desc' | 'price_asc' | 'price_desc' | 'stock_asc' | 'stock_desc';

interface ProductFormState {
  sku: string;
  name: string;
  categoryId: string;
  brand: string;
  description: string;
  price: string;
  discountPrice: string;
  stock: string;
  lowStockThreshold: string;
  status: ProductStatus;
  imageUrl: string;
}

export function ProductsView({
  products,
  categories,
  stockHistory,
  initialCategoryFilter,
  initialSelectedId,
  openNewSignal,
  onClearSignals,
  onProductsChanged,
  onNotify,
}: {
  products: Product[];
  categories: Category[];
  stockHistory: StockHistoryEntry[];
  initialCategoryFilter: string | null;
  initialSelectedId: string | null;
  openNewSignal: number;
  onClearSignals: () => void;
  onProductsChanged: () => Promise<void>;
  onNotify: (type: 'success' | 'error' | 'info', message: string) => void;
}) {
  const [viewMode, setViewMode] = useState<'grid' | 'table'>('grid');
  const [search, setSearch] = useState('');
  const [categoryFilter, setCategoryFilter] = useState(initialCategoryFilter || 'all');
  const [statusFilter, setStatusFilter] = useState<'all' | ProductStatus>('all');
  const [sortBy, setSortBy] = useState<SortKey>('newest');

  const [modalOpen, setModalOpen] = useState(false);
  const [editingProduct, setEditingProduct] = useState<Product | null>(null);
  const [selectedProductId, setSelectedProductId] = useState<string | null>(initialSelectedId);
  const [deleteTarget, setDeleteTarget] = useState<Product | null>(null);

  const [saving, setSaving] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [formError, setFormError] = useState('');
  const lastSignalRef = useRef(0);

  const emptyForm = (): ProductFormState => ({
    sku: `SS-PR-${Math.floor(1000 + Math.random() * 9000)}`,
    name: '',
    categoryId: categories[0]?.id || '',
    brand: '',
    description: '',
    price: '',
    discountPrice: '',
    stock: '0',
    lowStockThreshold: '10',
    status: 'Active',
    imageUrl: '',
  });

  const [form, setForm] = useState<ProductFormState>(emptyForm);
  const fileInputRef = useRef<HTMLInputElement>(null);

  React.useEffect(() => {
    if (initialCategoryFilter) {
      setCategoryFilter(initialCategoryFilter);
      onClearSignals();
    }
  }, [initialCategoryFilter, onClearSignals]);

  React.useEffect(() => {
    if (initialSelectedId) {
      setSelectedProductId(initialSelectedId);
      onClearSignals();
    }
  }, [initialSelectedId, onClearSignals]);

  React.useEffect(() => {
    if (openNewSignal > 0 && openNewSignal !== lastSignalRef.current) {
      lastSignalRef.current = openNewSignal;
      setEditingProduct(null);
      setForm(emptyForm());
      setFormError('');
      setModalOpen(true);
    }
  });

  const categoryMap = useMemo(
    () => new Map(categories.map((c) => [c.id, c])),
    [categories]
  );

  const filteredProducts = useMemo(() => {
    const q = search.trim().toLowerCase();
    const list = products.filter((p) => {
      if (categoryFilter !== 'all' && p.categoryId !== categoryFilter) return false;
      if (statusFilter !== 'all' && p.status !== statusFilter) return false;
      if (q) {
        const catName = categoryMap.get(p.categoryId)?.name.toLowerCase() || '';
        return (
          p.name.toLowerCase().includes(q) ||
          p.sku.toLowerCase().includes(q) ||
          p.brand.toLowerCase().includes(q) ||
          catName.includes(q)
        );
      }
      return true;
    });

    const sorted = [...list];
    sorted.sort((a, b) => {
      switch (sortBy) {
        case 'name_asc':
          return a.name.localeCompare(b.name);
        case 'name_desc':
          return b.name.localeCompare(a.name);
        case 'price_asc':
          return (a.discountPrice ?? a.price) - (b.discountPrice ?? b.price);
        case 'price_desc':
          return (b.discountPrice ?? b.price) - (a.discountPrice ?? a.price);
        case 'stock_asc':
          return a.stock - b.stock;
        case 'stock_desc':
          return b.stock - a.stock;
        default:
          return b.createdAt.localeCompare(a.createdAt);
      }
    });
    return sorted;
  }, [products, search, categoryFilter, statusFilter, sortBy, categoryMap]);

  const selectedProduct = useMemo(
    () => products.find((p) => p.id === selectedProductId) || null,
    [products, selectedProductId]
  );

  const productHistory = useMemo(
    () =>
      selectedProduct
        ? stockHistory.filter((h) => h.productId === selectedProduct.id).slice(0, 8)
        : [],
    [selectedProduct, stockHistory]
  );

  const openCreateModal = () => {
    setEditingProduct(null);
    setForm(emptyForm());
    setFormError('');
    setModalOpen(true);
  };

  const openEditModal = (product: Product) => {
    setEditingProduct(product);
    setForm({
      sku: product.sku,
      name: product.name,
      categoryId: product.categoryId,
      brand: product.brand,
      description: product.description,
      price: String(product.price),
      discountPrice: product.discountPrice !== null ? String(product.discountPrice) : '',
      stock: String(product.stock),
      lowStockThreshold: String(product.lowStockThreshold),
      status: product.status,
      imageUrl: product.imageUrl,
    });
    setFormError('');
    setModalOpen(true);
  };

  const handleFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (!['image/png', 'image/jpeg', 'image/webp'].includes(file.type)) {
      setFormError('Please select a PNG, JPEG, or WebP image.');
      return;
    }
    if (file.size > 2 * 1024 * 1024) {
      setFormError('Image size must be under 2 MB.');
      return;
    }
    setUploading(true);
    setFormError('');
    try {
      const dataUrl = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(String(reader.result));
        reader.onerror = () => reject(new Error('Unable to read image file.'));
        reader.readAsDataURL(file);
      });
      const { url } = await api.uploadImage(dataUrl);
      setForm((prev) => ({ ...prev, imageUrl: url }));
      onNotify('success', 'Product image uploaded.');
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Image upload failed.');
    } finally {
      setUploading(false);
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError('');

    const price = Number(form.price);
    const discountPrice = form.discountPrice.trim() ? Number(form.discountPrice) : null;
    const stock = Number(form.stock);
    const lowStockThreshold = Number(form.lowStockThreshold);

    if (form.name.trim().length < 2) {
      setFormError('Product name is required.');
      return;
    }
    if (form.sku.trim().length < 2) {
      setFormError('Product SKU is required.');
      return;
    }
    if (!form.categoryId) {
      setFormError('Please select a category.');
      return;
    }
    if (form.brand.trim().length < 1) {
      setFormError('Brand name is required.');
      return;
    }
    if (!Number.isFinite(price) || price <= 0) {
      setFormError('Regular price must be greater than ₹0.');
      return;
    }
    if (discountPrice !== null && (!Number.isFinite(discountPrice) || discountPrice <= 0 || discountPrice >= price)) {
      setFormError('Discount price must be greater than ₹0 and lower than regular price.');
      return;
    }
    if (!Number.isInteger(stock) || stock < 0) {
      setFormError('Stock quantity must be a whole number (0 or higher).');
      return;
    }
    if (!Number.isInteger(lowStockThreshold) || lowStockThreshold < 1) {
      setFormError('Low stock threshold must be at least 1.');
      return;
    }

    setSaving(true);
    try {
      const payload = {
        sku: form.sku.trim(),
        name: form.name.trim(),
        categoryId: form.categoryId,
        brand: form.brand.trim(),
        description: form.description.trim(),
        price,
        discountPrice,
        stock,
        lowStockThreshold,
        status: form.status,
        imageUrl: form.imageUrl.trim(),
      };
      if (editingProduct) {
        await api.products.update(editingProduct.id, payload);
        onNotify('success', `Updated "${payload.name}".`);
      } else {
        await api.products.create(payload);
        onNotify('success', `Added "${payload.name}" to the catalog.`);
      }
      setModalOpen(false);
      await onProductsChanged();
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Unable to save product.');
    } finally {
      setSaving(false);
    }
  };

  const confirmDelete = async () => {
    if (!deleteTarget) return;
    setDeleting(true);
    try {
      await api.products.delete(deleteTarget.id);
      onNotify('success', `Deleted "${deleteTarget.name}".`);
      if (selectedProductId === deleteTarget.id) setSelectedProductId(null);
      setDeleteTarget(null);
      await onProductsChanged();
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Could not delete product.');
    } finally {
      setDeleting(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-slate-900 dark:text-white tracking-tight">
            Products
          </h1>
          <p className="text-sm text-slate-500 dark:text-slate-400 mt-1">
            {products.length} total items · {products.filter((p) => p.status === 'Active').length} active
          </p>
        </div>
        <button
          type="button"
          onClick={openCreateModal}
          className="inline-flex items-center justify-center gap-2 px-4 py-2 text-sm font-medium rounded-lg bg-[#6D5CE7] hover:bg-[#5B48D8] text-white transition-colors whitespace-nowrap shrink-0"
        >
          <Plus className="w-4 h-4" />
          <span>Add Product</span>
        </button>
      </div>

      {/* Filters Toolbar */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4 flex flex-col lg:flex-row lg:items-center gap-3">
        <div className="relative flex-1 min-w-[200px]">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search by product name, SKU, brand, or category…"
            className="w-full pl-9 pr-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-white placeholder:text-slate-400 focus:outline-none focus:bg-white dark:focus:bg-slate-900 focus:ring-2 focus:ring-[#6D5CE7]/30 focus:border-[#6D5CE7]"
          />
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <select
            value={categoryFilter}
            onChange={(e) => setCategoryFilter(e.target.value)}
            className="px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-700 dark:text-slate-200 focus:outline-none focus:border-[#6D5CE7]"
            aria-label="Filter by category"
          >
            <option value="all">All Categories</option>
            {categories.map((cat) => (
              <option key={cat.id} value={cat.id}>
                {cat.name}
              </option>
            ))}
          </select>

          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value as 'all' | ProductStatus)}
            className="px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-700 dark:text-slate-200 focus:outline-none focus:border-[#6D5CE7]"
            aria-label="Filter by status"
          >
            <option value="all">All Statuses</option>
            <option value="Active">Active</option>
            <option value="Inactive">Inactive</option>
          </select>

          <div className="flex items-center gap-1.5 border border-slate-200 dark:border-slate-700 rounded-lg px-2.5 bg-white dark:bg-slate-950">
            <ArrowUpDown className="w-3.5 h-3.5 text-slate-400 shrink-0" />
            <select
              value={sortBy}
              onChange={(e) => setSortBy(e.target.value as SortKey)}
              className="py-2 text-sm bg-transparent text-slate-700 dark:text-slate-200 focus:outline-none"
              aria-label="Sort products"
            >
              <option value="newest">Newest</option>
              <option value="name_asc">Name (A–Z)</option>
              <option value="name_desc">Name (Z–A)</option>
              <option value="price_asc">Price (Low–High)</option>
              <option value="price_desc">Price (High–Low)</option>
              <option value="stock_asc">Stock (Low–High)</option>
              <option value="stock_desc">Stock (High–Low)</option>
            </select>
          </div>

          <div className="inline-flex p-1 bg-slate-100 dark:bg-slate-800 rounded-lg shrink-0">
            <button
              type="button"
              onClick={() => setViewMode('grid')}
              className={`p-1.5 rounded-md transition-colors ${
                viewMode === 'grid'
                  ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-sm'
                  : 'text-slate-500 hover:text-slate-800 dark:hover:text-slate-200'
              }`}
              aria-label="Card grid view"
            >
              <LayoutGrid className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={() => setViewMode('table')}
              className={`p-1.5 rounded-md transition-colors ${
                viewMode === 'table'
                  ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-sm'
                  : 'text-slate-500 hover:text-slate-800 dark:hover:text-slate-200'
              }`}
              aria-label="Table view"
            >
              <List className="w-4 h-4" />
            </button>
          </div>
        </div>
      </div>

      {/* Product Display */}
      {filteredProducts.length === 0 ? (
        <EmptyState
          title="No products match your filters"
          description="Try clearing your search or filter criteria, or add a new product to the catalog."
          actionLabel="Add Product"
          onAction={openCreateModal}
        />
      ) : viewMode === 'grid' ? (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-5">
          {filteredProducts.map((product) => {
            const categoryName = categoryMap.get(product.categoryId)?.name || 'Uncategorized';
            const discountPct = getDiscountPercent(product.price, product.discountPrice);
            return (
              <article
                key={product.id}
                className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden flex flex-col hover:border-[#6D5CE7]/45 transition-colors"
              >
                <button
                  type="button"
                  onClick={() => setSelectedProductId(product.id)}
                  className="text-left block w-full focus:outline-none"
                >
                  <ProductVisual
                    imageUrl={product.imageUrl}
                    name={product.name}
                    categoryName={categoryName}
                    className="w-full h-44"
                  />
                </button>

                <div className="p-4 flex-1 flex flex-col">
                  <div className="flex items-center gap-1.5 text-[11px] text-slate-500 dark:text-slate-400">
                    <span className="truncate">{categoryName}</span>
                    <span aria-hidden="true">·</span>
                    <span className="font-mono shrink-0">{product.sku}</span>
                  </div>

                  <button
                    type="button"
                    onClick={() => setSelectedProductId(product.id)}
                    className="text-left mt-1 text-sm font-semibold text-slate-900 dark:text-white hover:text-[#6D5CE7] line-clamp-1"
                  >
                    {product.name}
                  </button>
                  <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5 truncate">
                    {product.brand}
                  </p>

                  <div className="mt-3 flex items-baseline gap-2">
                    <span className="text-base font-bold font-mono tabular-nums text-slate-900 dark:text-white">
                      {formatINR(product.discountPrice ?? product.price)}
                    </span>
                    {discountPct > 0 && (
                      <>
                        <span className="text-xs font-mono tabular-nums text-slate-400 line-through">
                          {formatINR(product.price)}
                        </span>
                        <span className="text-[11px] font-medium text-emerald-600 dark:text-emerald-400">
                          {discountPct}% off
                        </span>
                      </>
                    )}
                  </div>

                  <div className="mt-3 pt-3 border-t border-slate-100 dark:border-slate-800 flex items-center justify-between gap-2 text-xs">
                    <span
                      className={`font-medium tabular-nums ${
                        product.stock === 0
                          ? 'text-rose-600 dark:text-rose-400'
                          : product.stock <= product.lowStockThreshold
                          ? 'text-amber-600 dark:text-amber-400'
                          : 'text-slate-600 dark:text-slate-300'
                      }`}
                    >
                      {product.stock === 0 ? 'Out of stock' : `${product.stock} in stock`}
                    </span>
                    <StatusTag label={product.status} className={getProductStatusClass(product.status)} />
                  </div>

                  <div className="mt-3 flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => setSelectedProductId(product.id)}
                      className="flex-1 inline-flex items-center justify-center gap-1.5 py-1.5 px-2.5 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors"
                    >
                      <Eye className="w-3.5 h-3.5" />
                      <span>Details</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => openEditModal(product)}
                      className="p-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors"
                      aria-label={`Edit ${product.name}`}
                    >
                      <Edit3 className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => setDeleteTarget(product)}
                      className="p-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-rose-600 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/50 transition-colors"
                      aria-label={`Delete ${product.name}`}
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              </article>
            );
          })}
        </div>
      ) : (
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="text-left text-xs font-medium text-slate-500 dark:text-slate-400 border-b border-slate-100 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-800/40">
                  <th className="py-3 px-4">Product</th>
                  <th className="py-3 px-3">SKU</th>
                  <th className="py-3 px-3">Category</th>
                  <th className="py-3 px-3 text-right">Price</th>
                  <th className="py-3 px-3 text-right">Stock</th>
                  <th className="py-3 px-3">Status</th>
                  <th className="py-3 px-4 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {filteredProducts.map((product) => {
                  const categoryName = categoryMap.get(product.categoryId)?.name || 'Uncategorized';
                  return (
                    <tr key={product.id} className="hover:bg-slate-50 dark:hover:bg-slate-800/40">
                      <td className="py-3 px-4">
                        <div className="flex items-center gap-3 min-w-[200px]">
                          <ProductVisual
                            imageUrl={product.imageUrl}
                            name={product.name}
                            categoryName={categoryName}
                            className="w-10 h-10 rounded-lg shrink-0"
                          />
                          <div className="min-w-0">
                            <p className="font-medium text-slate-900 dark:text-white truncate">
                              {product.name}
                            </p>
                            <p className="text-xs text-slate-500 truncate">{product.brand}</p>
                          </div>
                        </div>
                      </td>
                      <td className="py-3 px-3 font-mono text-xs text-slate-600 dark:text-slate-300 whitespace-nowrap">
                        {product.sku}
                      </td>
                      <td className="py-3 px-3 text-xs text-slate-600 dark:text-slate-300 whitespace-nowrap">
                        {categoryName}
                      </td>
                      <td className="py-3 px-3 text-right font-mono tabular-nums whitespace-nowrap">
                        <span className="font-semibold text-slate-900 dark:text-white">
                          {formatINR(product.discountPrice ?? product.price)}
                        </span>
                        {product.discountPrice !== null && (
                          <span className="block text-[11px] text-slate-400 line-through">
                            {formatINR(product.price)}
                          </span>
                        )}
                      </td>
                      <td
                        className={`py-3 px-3 text-right font-mono tabular-nums font-medium whitespace-nowrap ${
                          product.stock === 0
                            ? 'text-rose-600 dark:text-rose-400'
                            : product.stock <= product.lowStockThreshold
                            ? 'text-amber-600 dark:text-amber-400'
                            : 'text-slate-900 dark:text-white'
                        }`}
                      >
                        {product.stock}
                      </td>
                      <td className="py-3 px-3">
                        <StatusTag label={product.status} className={getProductStatusClass(product.status)} />
                      </td>
                      <td className="py-3 px-4 text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => setSelectedProductId(product.id)}
                            className="p-1.5 rounded-md text-slate-500 hover:text-slate-900 hover:bg-slate-100 dark:hover:text-white dark:hover:bg-slate-800"
                            aria-label={`View ${product.name}`}
                          >
                            <Eye className="w-4 h-4" />
                          </button>
                          <button
                            type="button"
                            onClick={() => openEditModal(product)}
                            className="p-1.5 rounded-md text-slate-500 hover:text-slate-900 hover:bg-slate-100 dark:hover:text-white dark:hover:bg-slate-800"
                            aria-label={`Edit ${product.name}`}
                          >
                            <Edit3 className="w-4 h-4" />
                          </button>
                          <button
                            type="button"
                            onClick={() => setDeleteTarget(product)}
                            className="p-1.5 rounded-md text-rose-500 hover:text-rose-700 hover:bg-rose-50 dark:hover:bg-rose-950/40"
                            aria-label={`Delete ${product.name}`}
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Add / Edit Product Modal */}
      <ModalShell
        open={modalOpen}
        title={editingProduct ? 'Edit Product' : 'Add New Product'}
        subtitle="Manage SKU, pricing in INR, stock threshold, and product image."
        onClose={() => setModalOpen(false)}
      >
        <form onSubmit={handleSubmit} className="space-y-4" noValidate>
          {formError && (
            <div className="px-3.5 py-2.5 rounded-lg bg-rose-50 dark:bg-rose-950/50 border border-rose-200 dark:border-rose-900 text-sm text-rose-700 dark:text-rose-300">
              {formError}
            </div>
          )}

          {/* Image Upload Preview */}
          <div className="flex flex-col sm:flex-row gap-4 items-start sm:items-center p-4 rounded-xl bg-slate-50 dark:bg-slate-800/50 border border-slate-200 dark:border-slate-700">
            <ProductVisual
              imageUrl={form.imageUrl}
              name={form.name || 'Preview'}
              categoryName={categoryMap.get(form.categoryId)?.name || 'Product'}
              className="w-28 h-20 rounded-lg shrink-0"
            />
            <div className="flex-1 space-y-2 w-full">
              <div className="flex flex-wrap items-center gap-2">
                <input
                  ref={fileInputRef}
                  type="file"
                  accept="image/png,image/jpeg,image/webp"
                  onChange={handleFileUpload}
                  className="hidden"
                />
                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  disabled={uploading}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 disabled:opacity-60"
                >
                  <Upload className="w-3.5 h-3.5" />
                  <span>{uploading ? 'Uploading…' : 'Upload Image'}</span>
                </button>
                {form.imageUrl && (
                  <button
                    type="button"
                    onClick={() => setForm((prev) => ({ ...prev, imageUrl: '' }))}
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-rose-600 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/40 rounded-lg"
                  >
                    <X className="w-3.5 h-3.5" />
                    <span>Remove</span>
                  </button>
                )}
              </div>
              <p className="text-[11px] text-slate-500 dark:text-slate-400">
                Upload PNG, JPEG, or WebP (max 2 MB), or leave empty to use a clean category thumbnail.
              </p>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div className="sm:col-span-2">
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                Product Name *
              </label>
              <input
                type="text"
                value={form.name}
                onChange={(e) => setForm((prev) => ({ ...prev, name: e.target.value }))}
                placeholder="e.g. AeroQuiet ANC Headphones"
                className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-white focus:outline-none focus:border-[#6D5CE7]"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                SKU / Product ID *
              </label>
              <input
                type="text"
                value={form.sku}
                onChange={(e) => setForm((prev) => ({ ...prev, sku: e.target.value }))}
                placeholder="SS-EL-1099"
                className="w-full px-3 py-2 text-sm font-mono rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-white focus:outline-none focus:border-[#6D5CE7]"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                Category *
              </label>
              <select
                value={form.categoryId}
                onChange={(e) => setForm((prev) => ({ ...prev, categoryId: e.target.value }))}
                className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-white focus:outline-none focus:border-[#6D5CE7]"
              >
                {categories.map((cat) => (
                  <option key={cat.id} value={cat.id}>
                    {cat.name}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                Brand Name *
              </label>
              <input
                type="text"
                value={form.brand}
                onChange={(e) => setForm((prev) => ({ ...prev, brand: e.target.value }))}
                placeholder="e.g. SoundCraft"
                className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-white focus:outline-none focus:border-[#6D5CE7]"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                Status *
              </label>
              <select
                value={form.status}
                onChange={(e) => setForm((prev) => ({ ...prev, status: e.target.value as ProductStatus }))}
                className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-white focus:outline-none focus:border-[#6D5CE7]"
              >
                <option value="Active">Active</option>
                <option value="Inactive">Inactive</option>
              </select>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                Price (₹) *
              </label>
              <input
                type="number"
                min="1"
                step="1"
                value={form.price}
                onChange={(e) => setForm((prev) => ({ ...prev, price: e.target.value }))}
                placeholder="4999"
                className="w-full px-3 py-2 text-sm font-mono tabular-nums rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-white focus:outline-none focus:border-[#6D5CE7]"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                Discount Price (₹) <span className="text-slate-400 font-normal">(optional)</span>
              </label>
              <input
                type="number"
                min="1"
                step="1"
                value={form.discountPrice}
                onChange={(e) => setForm((prev) => ({ ...prev, discountPrice: e.target.value }))}
                placeholder="3999"
                className="w-full px-3 py-2 text-sm font-mono tabular-nums rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-white focus:outline-none focus:border-[#6D5CE7]"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                Available Stock *
              </label>
              <input
                type="number"
                min="0"
                step="1"
                value={form.stock}
                onChange={(e) => setForm((prev) => ({ ...prev, stock: e.target.value }))}
                className="w-full px-3 py-2 text-sm font-mono tabular-nums rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-white focus:outline-none focus:border-[#6D5CE7]"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                Low Stock Alert Threshold *
              </label>
              <input
                type="number"
                min="1"
                step="1"
                value={form.lowStockThreshold}
                onChange={(e) => setForm((prev) => ({ ...prev, lowStockThreshold: e.target.value }))}
                className="w-full px-3 py-2 text-sm font-mono tabular-nums rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-white focus:outline-none focus:border-[#6D5CE7]"
              />
            </div>

            <div className="sm:col-span-2">
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                Description
              </label>
              <textarea
                rows={3}
                value={form.description}
                onChange={(e) => setForm((prev) => ({ ...prev, description: e.target.value }))}
                placeholder="Key specifications, materials, and highlights…"
                className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-white focus:outline-none focus:border-[#6D5CE7]"
              />
            </div>
          </div>

          <div className="pt-4 border-t border-slate-200 dark:border-slate-800 flex items-center justify-end gap-3">
            <button
              type="button"
              onClick={() => setModalOpen(false)}
              className="px-4 py-2 text-sm font-medium rounded-lg border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={saving || uploading}
              className="px-5 py-2 text-sm font-medium rounded-lg bg-[#6D5CE7] hover:bg-[#5B48D8] text-white disabled:opacity-60"
            >
              {saving ? 'Saving…' : editingProduct ? 'Save Changes' : 'Create Product'}
            </button>
          </div>
        </form>
      </ModalShell>

      {/* Product Detail Drawer */}
      <DrawerShell
        open={Boolean(selectedProduct)}
        title={selectedProduct?.name || ''}
        subtitle={
          selectedProduct
            ? `${selectedProduct.sku} · ${categoryMap.get(selectedProduct.categoryId)?.name || 'Category'}`
            : ''
        }
        onClose={() => setSelectedProductId(null)}
      >
        {selectedProduct && (
          <div className="space-y-6">
            <ProductVisual
              imageUrl={selectedProduct.imageUrl}
              name={selectedProduct.name}
              categoryName={categoryMap.get(selectedProduct.categoryId)?.name || 'Product'}
              className="w-full h-56 rounded-xl"
            />

            <div className="flex items-start justify-between gap-4">
              <div>
                <p className="text-xs text-slate-500 dark:text-slate-400">{selectedProduct.brand}</p>
                <div className="flex items-baseline gap-2.5 mt-1">
                  <span className="text-2xl font-bold font-mono tabular-nums text-slate-900 dark:text-white">
                    {formatINR(selectedProduct.discountPrice ?? selectedProduct.price)}
                  </span>
                  {selectedProduct.discountPrice !== null && (
                    <span className="text-sm font-mono tabular-nums text-slate-400 line-through">
                      {formatINR(selectedProduct.price)}
                    </span>
                  )}
                </div>
              </div>
              <StatusTag
                label={selectedProduct.status}
                className={getProductStatusClass(selectedProduct.status)}
              />
            </div>

            <p className="text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
              {selectedProduct.description || 'No description added yet.'}
            </p>

            <div className="grid grid-cols-2 gap-4 py-4 border-y border-slate-200 dark:border-slate-800 text-sm">
              <div>
                <p className="text-xs text-slate-500 dark:text-slate-400">Available Stock</p>
                <p className="font-mono tabular-nums font-semibold text-slate-900 dark:text-white mt-0.5">
                  {selectedProduct.stock} units
                </p>
              </div>
              <div>
                <p className="text-xs text-slate-500 dark:text-slate-400">Alert Threshold</p>
                <p className="font-mono tabular-nums font-semibold text-slate-900 dark:text-white mt-0.5">
                  {selectedProduct.lowStockThreshold} units
                </p>
              </div>
              <div>
                <p className="text-xs text-slate-500 dark:text-slate-400">Inventory Value</p>
                <p className="font-mono tabular-nums font-semibold text-slate-900 dark:text-white mt-0.5">
                  {formatINR((selectedProduct.discountPrice ?? selectedProduct.price) * selectedProduct.stock)}
                </p>
              </div>
              <div>
                <p className="text-xs text-slate-500 dark:text-slate-400">Last Updated</p>
                <p className="text-xs text-slate-900 dark:text-white mt-1">
                  {formatDateTime(selectedProduct.updatedAt)}
                </p>
              </div>
            </div>

            <div>
              <h3 className="text-sm font-semibold text-slate-900 dark:text-white mb-3">
                Recent Stock Activity
              </h3>
              {productHistory.length === 0 ? (
                <p className="text-xs text-slate-500">No stock events recorded for this item.</p>
              ) : (
                <div className="space-y-2.5">
                  {productHistory.map((h) => (
                    <div
                      key={h.id}
                      className="flex items-start justify-between gap-3 text-xs py-2 border-b border-slate-100 dark:border-slate-800 last:border-0"
                    >
                      <div className="min-w-0">
                        <p className="font-medium text-slate-800 dark:text-slate-200">{h.reason}</p>
                        <p className="text-slate-500 mt-0.5">
                          {h.actor} · {formatDateTime(h.createdAt)}
                        </p>
                      </div>
                      <span
                        className={`font-mono tabular-nums font-semibold shrink-0 ${
                          h.delta >= 0
                            ? 'text-emerald-600 dark:text-emerald-400'
                            : 'text-rose-600 dark:text-rose-400'
                        }`}
                      >
                        {h.delta >= 0 ? `+${h.delta}` : h.delta}
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </div>

            <div className="flex items-center gap-3 pt-2">
              <button
                type="button"
                onClick={() => openEditModal(selectedProduct)}
                className="flex-1 inline-flex items-center justify-center gap-2 px-4 py-2 text-sm font-medium rounded-lg bg-[#6D5CE7] hover:bg-[#5B48D8] text-white"
              >
                <Edit3 className="w-4 h-4" />
                <span>Edit Product</span>
              </button>
              <button
                type="button"
                onClick={() => setDeleteTarget(selectedProduct)}
                className="px-4 py-2 text-sm font-medium rounded-lg border border-rose-200 dark:border-rose-900 text-rose-600 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/40"
              >
                Delete
              </button>
            </div>
          </div>
        )}
      </DrawerShell>

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        title="Delete Product"
        message={
          deleteTarget
            ? `Are you sure you want to permanently remove "${deleteTarget.name}" (${deleteTarget.sku}) from your catalog?`
            : ''
        }
        confirmLabel="Delete Product"
        busy={deleting}
        onConfirm={confirmDelete}
        onCancel={() => setDeleteTarget(null)}
      />
    </div>
  );
}
