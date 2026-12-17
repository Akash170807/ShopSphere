import React, { useEffect, useMemo, useState } from 'react';
import {
  Edit3,
  Eye,
  LayoutGrid,
  List,
  Plus,
  Search,
  Trash2,
  Upload,
} from 'lucide-react';
import { useStore } from '../../context/StoreContext';
import { CATEGORY_IMAGE_MAP } from '../../data/seedData';
import { removeProduct, saveProduct } from '../../services/storeService';
import type { Product, ProductStatus } from '../../types';
import { compressImageFile, formatINR } from '../../utils/formatters';
import { validateProductForm } from '../../utils/validation';
import { ConfirmDialog, Modal } from '../ui/Modal';
import { ProductImage } from '../ui/ProductImage';

type SortOption = 'name_asc' | 'price_asc' | 'price_desc' | 'stock_asc' | 'stock_desc';

interface ProductFormState {
  name: string;
  sku: string;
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

export function ProductsView({ initialSearch = '' }: { initialSearch?: string }) {
  const { user, products, categories, pushToast } = useStore();
  const [viewMode, setViewMode] = useState<'grid' | 'table'>('grid');
  const [search, setSearch] = useState(initialSearch);
  const [categoryFilter, setCategoryFilter] = useState('ALL');
  const [statusFilter, setStatusFilter] = useState<'ALL' | ProductStatus>('ALL');
  const [sortBy, setSortBy] = useState<SortOption>('name_asc');

  const [formOpen, setFormOpen] = useState(false);
  const [editingProduct, setEditingProduct] = useState<Product | null>(null);
  const [viewingProduct, setViewingProduct] = useState<Product | null>(null);
  const [deletingProduct, setDeletingProduct] = useState<Product | null>(null);

  const [form, setForm] = useState<ProductFormState>({
    name: '',
    sku: '',
    categoryId: '',
    brand: '',
    description: '',
    price: '',
    discountPrice: '0',
    stock: '0',
    lowStockThreshold: '10',
    status: 'Active',
    imageUrl: '',
  });
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [saving, setSaving] = useState(false);
  const [uploadingImg, setUploadingImg] = useState(false);

  useEffect(() => {
    if (initialSearch) setSearch(initialSearch);
  }, [initialSearch]);

  const filteredProducts = useMemo(() => {
    const q = search.trim().toLowerCase();
    const list = products.filter((p) => {
      if (categoryFilter !== 'ALL' && p.categoryId !== categoryFilter) return false;
      if (statusFilter !== 'ALL' && p.status !== statusFilter) return false;
      if (!q) return true;
      return (
        p.name.toLowerCase().includes(q) ||
        p.sku.toLowerCase().includes(q) ||
        p.brand.toLowerCase().includes(q) ||
        p.categoryName.toLowerCase().includes(q)
      );
    });

    const effectivePrice = (p: Product) => (p.discountPrice > 0 ? p.discountPrice : p.price);

    return [...list].sort((a, b) => {
      switch (sortBy) {
        case 'price_asc':
          return effectivePrice(a) - effectivePrice(b);
        case 'price_desc':
          return effectivePrice(b) - effectivePrice(a);
        case 'stock_asc':
          return a.stock - b.stock;
        case 'stock_desc':
          return b.stock - a.stock;
        case 'name_asc':
        default:
          return a.name.localeCompare(b.name);
      }
    });
  }, [products, search, categoryFilter, statusFilter, sortBy]);

  const openAddModal = () => {
    const defaultCat = categories[0];
    setEditingProduct(null);
    setForm({
      name: '',
      sku: `SKU-${Math.floor(1000 + Math.random() * 9000)}`,
      categoryId: defaultCat?.id || '',
      brand: '',
      description: '',
      price: '',
      discountPrice: '0',
      stock: '20',
      lowStockThreshold: '10',
      status: 'Active',
      imageUrl: defaultCat ? CATEGORY_IMAGE_MAP[defaultCat.id] || '' : '',
    });
    setErrors({});
    setFormOpen(true);
  };

  const openEditModal = (product: Product) => {
    setEditingProduct(product);
    setForm({
      name: product.name,
      sku: product.sku,
      categoryId: product.categoryId,
      brand: product.brand,
      description: product.description,
      price: String(product.price),
      discountPrice: String(product.discountPrice),
      stock: String(product.stock),
      lowStockThreshold: String(product.lowStockThreshold),
      status: product.status,
      imageUrl: product.imageUrl,
    });
    setErrors({});
    setFormOpen(true);
  };

  const handleImageUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploadingImg(true);
    try {
      const compressed = await compressImageFile(file);
      setForm((prev) => ({ ...prev, imageUrl: compressed }));
      setErrors((prev) => ({ ...prev, imageUrl: '' }));
    } catch (err) {
      pushToast({
        type: 'error',
        title: 'Image upload failed',
        description: err instanceof Error ? err.message : 'Choose a valid image file.',
      });
    } finally {
      setUploadingImg(false);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user) return;

    const priceNum = Number(form.price);
    const discountNum = form.discountPrice === '' ? 0 : Number(form.discountPrice);
    const stockNum = Number(form.stock);
    const thresholdNum = Number(form.lowStockThreshold);

    const validationErrors = validateProductForm({
      name: form.name,
      sku: form.sku,
      categoryId: form.categoryId,
      brand: form.brand,
      description: form.description,
      price: priceNum,
      discountPrice: discountNum,
      stock: stockNum,
      lowStockThreshold: thresholdNum,
      imageUrl: form.imageUrl,
    });

    if (Object.keys(validationErrors).length > 0) {
      setErrors(validationErrors);
      return;
    }

    const cat = categories.find((c) => c.id === form.categoryId);
    setSaving(true);
    try {
      await saveProduct(
        user.uid,
        {
          sku: form.sku.trim(),
          name: form.name.trim(),
          categoryId: form.categoryId,
          categoryName: cat?.name || 'Uncategorized',
          brand: form.brand.trim(),
          description: form.description.trim(),
          price: priceNum,
          discountPrice: discountNum,
          stock: stockNum,
          lowStockThreshold: thresholdNum,
          status: form.status,
          imageUrl:
            form.imageUrl.trim() ||
            CATEGORY_IMAGE_MAP[form.categoryId] ||
            '',
          soldCount: editingProduct?.soldCount || 0,
        },
        editingProduct || undefined
      );
      pushToast({
        type: 'success',
        title: editingProduct ? 'Product updated' : 'Product added',
        description: `${form.name.trim()} saved to your catalog.`,
      });
      setFormOpen(false);
    } catch (err) {
      pushToast({
        type: 'error',
        title: 'Could not save product',
        description: err instanceof Error ? err.message : 'Please check your input.',
      });
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async () => {
    if (!user || !deletingProduct) return;
    setSaving(true);
    try {
      await removeProduct(user.uid, deletingProduct.id);
      pushToast({
        type: 'success',
        title: 'Product deleted',
        description: `${deletingProduct.name} removed from catalog.`,
      });
      setDeletingProduct(null);
    } catch (err) {
      pushToast({
        type: 'error',
        title: 'Delete failed',
        description: err instanceof Error ? err.message : 'Could not delete product.',
      });
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-slate-900 dark:text-slate-100">
            Product Catalog
          </h1>
          <p className="text-sm text-slate-500 dark:text-slate-400 mt-0.5">
            {products.length} products configured with INR pricing, discounts, and SKU inventory
          </p>
        </div>

        <button
          type="button"
          onClick={openAddModal}
          className="inline-flex items-center gap-2 px-4 py-2.5 rounded-lg bg-[#0F1E3D] dark:bg-violet-600 text-white text-xs font-semibold hover:opacity-95 transition-opacity self-start whitespace-nowrap shrink-0"
        >
          <Plus className="w-4 h-4" />
          <span>Add Product</span>
        </button>
      </div>

      {/* Search, Filters & Sort Toolbar */}
      <div className="p-4 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div className="relative flex-1 max-w-md">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search by product name, SKU, or brand..."
            className="w-full pl-9 pr-3 py-2 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-violet-500"
          />
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <select
            value={categoryFilter}
            onChange={(e) => setCategoryFilter(e.target.value)}
            aria-label="Filter by category"
            className="px-3 py-2 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-700 dark:text-slate-200"
          >
            <option value="ALL">All Categories</option>
            {categories.map((cat) => (
              <option key={cat.id} value={cat.id}>
                {cat.name}
              </option>
            ))}
          </select>

          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value as 'ALL' | ProductStatus)}
            aria-label="Filter by status"
            className="px-3 py-2 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-700 dark:text-slate-200"
          >
            <option value="ALL">All Statuses</option>
            <option value="Active">Active</option>
            <option value="Inactive">Inactive</option>
          </select>

          <select
            value={sortBy}
            onChange={(e) => setSortBy(e.target.value as SortOption)}
            aria-label="Sort products"
            className="px-3 py-2 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-700 dark:text-slate-200"
          >
            <option value="name_asc">Sort: Name (A–Z)</option>
            <option value="price_asc">Sort: Price (Low–High)</option>
            <option value="price_desc">Sort: Price (High–Low)</option>
            <option value="stock_asc">Sort: Stock (Low–High)</option>
            <option value="stock_desc">Sort: Stock (High–Low)</option>
          </select>

          <div className="flex items-center p-1 bg-slate-100 dark:bg-slate-800 rounded-lg">
            <button
              type="button"
              onClick={() => setViewMode('grid')}
              aria-label="Grid view"
              className={`p-1.5 rounded-md transition-colors ${
                viewMode === 'grid'
                  ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-sm'
                  : 'text-slate-500'
              }`}
            >
              <LayoutGrid className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={() => setViewMode('table')}
              aria-label="Table view"
              className={`p-1.5 rounded-md transition-colors ${
                viewMode === 'table'
                  ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-sm'
                  : 'text-slate-500'
              }`}
            >
              <List className="w-4 h-4" />
            </button>
          </div>
        </div>
      </div>

      {/* Product Grid or Table */}
      {filteredProducts.length === 0 ? (
        <div className="p-12 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-center space-y-3">
          <p className="text-sm font-medium text-slate-700 dark:text-slate-300">
            No products matched your current search or filter criteria.
          </p>
          <button
            type="button"
            onClick={() => {
              setSearch('');
              setCategoryFilter('ALL');
              setStatusFilter('ALL');
            }}
            className="px-4 py-2 text-xs font-semibold rounded-lg border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800"
          >
            Reset Filters
          </button>
        </div>
      ) : viewMode === 'grid' ? (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-5">
          {filteredProducts.map((product) => {
            const hasDiscount = product.discountPrice > 0 && product.discountPrice < product.price;
            return (
              <article
                key={product.id}
                className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden flex flex-col justify-between hover:border-violet-300 dark:hover:border-violet-700 transition-colors"
              >
                <div>
                  <div
                    onClick={() => setViewingProduct(product)}
                    className="aspect-[4/3] w-full bg-slate-100 dark:bg-slate-800 overflow-hidden cursor-pointer"
                  >
                    <ProductImage
                      src={product.imageUrl}
                      alt={product.name}
                      categoryName={product.categoryName}
                      className="w-full h-full object-cover hover:scale-[1.03] transition-transform duration-200"
                    />
                  </div>
                  <div className="p-4 space-y-2">
                    <div className="flex items-center justify-between gap-2 text-[11px] text-slate-500 dark:text-slate-400">
                      <span className="truncate">
                        {product.categoryName} · {product.brand}
                      </span>
                      <span
                        className={`font-semibold shrink-0 ${
                          product.status === 'Active'
                            ? 'text-emerald-700 dark:text-emerald-400'
                            : 'text-slate-400'
                        }`}
                      >
                        {product.status}
                      </span>
                    </div>

                    <h3
                      onClick={() => setViewingProduct(product)}
                      className="text-sm font-semibold text-slate-900 dark:text-slate-100 line-clamp-2 cursor-pointer hover:text-violet-700 dark:hover:text-violet-300"
                    >
                      {product.name}
                    </h3>

                    <p className="font-mono text-[11px] text-slate-500 dark:text-slate-400">
                      SKU: {product.sku}
                    </p>

                    <div className="flex items-baseline justify-between gap-2 pt-1">
                      <div className="flex items-baseline gap-2 font-mono tabular-nums">
                        <span className="text-base font-bold text-[#0F1E3D] dark:text-white">
                          {formatINR(hasDiscount ? product.discountPrice : product.price)}
                        </span>
                        {hasDiscount && (
                          <span className="text-xs text-slate-400 line-through">
                            {formatINR(product.price)}
                          </span>
                        )}
                      </div>
                      <span
                        className={`text-xs font-mono tabular-nums font-medium ${
                          product.stock === 0
                            ? 'text-rose-600 dark:text-rose-400'
                            : product.stock <= product.lowStockThreshold
                            ? 'text-amber-700 dark:text-amber-400'
                            : 'text-slate-600 dark:text-slate-300'
                        }`}
                      >
                        {product.stock === 0 ? 'Out of stock' : `${product.stock} in stock`}
                      </span>
                    </div>
                  </div>
                </div>

                <div className="px-4 py-3 border-t border-slate-100 dark:border-slate-800 flex items-center justify-between gap-2">
                  <button
                    type="button"
                    onClick={() => setViewingProduct(product)}
                    className="inline-flex items-center gap-1 text-xs font-medium text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white"
                  >
                    <Eye className="w-3.5 h-3.5" />
                    <span>Details</span>
                  </button>
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => openEditModal(product)}
                      aria-label={`Edit ${product.name}`}
                      className="p-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800"
                    >
                      <Edit3 className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => setDeletingProduct(product)}
                      aria-label={`Delete ${product.name}`}
                      className="p-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-rose-600 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/40"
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
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 dark:border-slate-800 text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                  <th className="py-3 px-6">Product</th>
                  <th className="py-3 px-4">SKU</th>
                  <th className="py-3 px-4">Category</th>
                  <th className="py-3 px-4 text-right">Price</th>
                  <th className="py-3 px-4 text-right">Discount</th>
                  <th className="py-3 px-4 text-right">Stock</th>
                  <th className="py-3 px-4">Status</th>
                  <th className="py-3 px-6 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800 text-xs">
                {filteredProducts.map((p) => (
                  <tr key={p.id} className="hover:bg-slate-50 dark:hover:bg-slate-800/50">
                    <td className="py-3 px-6">
                      <div className="flex items-center gap-3">
                        <div className="w-10 h-8 rounded-md overflow-hidden border border-slate-200 dark:border-slate-700 shrink-0">
                          <ProductImage
                            src={p.imageUrl}
                            alt={p.name}
                            categoryName={p.categoryName}
                          />
                        </div>
                        <div className="min-w-0">
                          <p className="font-semibold text-slate-900 dark:text-slate-100 truncate max-w-[200px]">
                            {p.name}
                          </p>
                          <p className="text-[11px] text-slate-500">{p.brand}</p>
                        </div>
                      </div>
                    </td>
                    <td className="py-3 px-4 font-mono text-slate-600 dark:text-slate-300 whitespace-nowrap">
                      {p.sku}
                    </td>
                    <td className="py-3 px-4 text-slate-600 dark:text-slate-300 whitespace-nowrap">
                      {p.categoryName}
                    </td>
                    <td className="py-3 px-4 text-right font-mono tabular-nums text-slate-900 dark:text-slate-100 whitespace-nowrap">
                      {formatINR(p.price)}
                    </td>
                    <td className="py-3 px-4 text-right font-mono tabular-nums text-violet-700 dark:text-violet-300 whitespace-nowrap">
                      {p.discountPrice > 0 ? formatINR(p.discountPrice) : '—'}
                    </td>
                    <td className="py-3 px-4 text-right font-mono tabular-nums whitespace-nowrap">
                      <span
                        className={
                          p.stock === 0
                            ? 'text-rose-600 dark:text-rose-400 font-semibold'
                            : p.stock <= p.lowStockThreshold
                            ? 'text-amber-700 dark:text-amber-400 font-semibold'
                            : 'text-slate-700 dark:text-slate-200'
                        }
                      >
                        {p.stock}
                      </span>
                    </td>
                    <td className="py-3 px-4 font-medium whitespace-nowrap">
                      <span
                        className={
                          p.status === 'Active'
                            ? 'text-emerald-700 dark:text-emerald-400'
                            : 'text-slate-400'
                        }
                      >
                        {p.status}
                      </span>
                    </td>
                    <td className="py-3 px-6 text-right whitespace-nowrap">
                      <div className="inline-flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => setViewingProduct(p)}
                          aria-label={`View ${p.name}`}
                          className="p-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800"
                        >
                          <Eye className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => openEditModal(p)}
                          aria-label={`Edit ${p.name}`}
                          className="p-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800"
                        >
                          <Edit3 className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => setDeletingProduct(p)}
                          aria-label={`Delete ${p.name}`}
                          className="p-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-rose-600 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/40"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Add / Edit Product Modal */}
      <Modal
        open={formOpen}
        onClose={() => setFormOpen(false)}
        title={editingProduct ? 'Edit Product' : 'Add New Product'}
        subtitle="Complete SKU, pricing (₹ INR), inventory, and image details"
        size="lg"
      >
        <form onSubmit={handleSubmit} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                Product Name *
              </label>
              <input
                type="text"
                value={form.name}
                onChange={(e) => setForm({ ...form, name: e.target.value })}
                className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100"
              />
              {errors.name && <p className="text-xs text-rose-600 mt-1">{errors.name}</p>}
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                Product ID / SKU *
              </label>
              <input
                type="text"
                value={form.sku}
                onChange={(e) => setForm({ ...form, sku: e.target.value })}
                className="w-full px-3 py-2 text-sm font-mono rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100"
              />
              {errors.sku && <p className="text-xs text-rose-600 mt-1">{errors.sku}</p>}
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                Category *
              </label>
              <select
                value={form.categoryId}
                onChange={(e) => {
                  const nextCat = e.target.value;
                  setForm((prev) => ({
                    ...prev,
                    categoryId: nextCat,
                    imageUrl:
                      prev.imageUrl && !prev.imageUrl.startsWith('/src/assets/images/')
                        ? prev.imageUrl
                        : CATEGORY_IMAGE_MAP[nextCat] || prev.imageUrl,
                  }));
                }}
                className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100"
              >
                <option value="">Select category</option>
                {categories.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </select>
              {errors.categoryId && (
                <p className="text-xs text-rose-600 mt-1">{errors.categoryId}</p>
              )}
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                Brand Name *
              </label>
              <input
                type="text"
                value={form.brand}
                onChange={(e) => setForm({ ...form, brand: e.target.value })}
                className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100"
              />
              {errors.brand && <p className="text-xs text-rose-600 mt-1">{errors.brand}</p>}
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                Regular Price (₹) *
              </label>
              <input
                type="number"
                min={0}
                step="1"
                value={form.price}
                onChange={(e) => setForm({ ...form, price: e.target.value })}
                className="w-full px-3 py-2 text-sm font-mono tabular-nums rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100"
              />
              {errors.price && <p className="text-xs text-rose-600 mt-1">{errors.price}</p>}
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                Discount Price (₹, 0 if none)
              </label>
              <input
                type="number"
                min={0}
                step="1"
                value={form.discountPrice}
                onChange={(e) => setForm({ ...form, discountPrice: e.target.value })}
                className="w-full px-3 py-2 text-sm font-mono tabular-nums rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100"
              />
              {errors.discountPrice && (
                <p className="text-xs text-rose-600 mt-1">{errors.discountPrice}</p>
              )}
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                Available Stock *
              </label>
              <input
                type="number"
                min={0}
                step="1"
                value={form.stock}
                onChange={(e) => setForm({ ...form, stock: e.target.value })}
                className="w-full px-3 py-2 text-sm font-mono tabular-nums rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100"
              />
              {errors.stock && <p className="text-xs text-rose-600 mt-1">{errors.stock}</p>}
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                  Low Stock Alert
                </label>
                <input
                  type="number"
                  min={0}
                  step="1"
                  value={form.lowStockThreshold}
                  onChange={(e) =>
                    setForm({ ...form, lowStockThreshold: e.target.value })
                  }
                  className="w-full px-3 py-2 text-sm font-mono tabular-nums rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                  Status
                </label>
                <select
                  value={form.status}
                  onChange={(e) =>
                    setForm({ ...form, status: e.target.value as ProductStatus })
                  }
                  className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100"
                >
                  <option value="Active">Active</option>
                  <option value="Inactive">Inactive</option>
                </select>
              </div>
            </div>
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
              Product Description
            </label>
            <textarea
              rows={3}
              value={form.description}
              onChange={(e) => setForm({ ...form, description: e.target.value })}
              className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100"
            />
            {errors.description && (
              <p className="text-xs text-rose-600 mt-1">{errors.description}</p>
            )}
          </div>

          {/* Image Upload & Preview */}
          <div className="p-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/50 flex flex-col sm:flex-row items-start sm:items-center gap-4">
            <div className="w-24 h-18 rounded-lg overflow-hidden border border-slate-200 dark:border-slate-700 shrink-0">
              <ProductImage src={form.imageUrl} alt={form.name || 'Preview'} />
            </div>
            <div className="flex-1 space-y-2 w-full">
              <div className="flex flex-wrap items-center gap-2">
                <label className="inline-flex items-center gap-2 px-3 py-1.5 rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer">
                  <Upload className="w-3.5 h-3.5" />
                  <span>{uploadingImg ? 'Processing...' : 'Upload Product Image'}</span>
                  <input
                    type="file"
                    accept="image/*"
                    onChange={handleImageUpload}
                    className="hidden"
                  />
                </label>
                <span className="text-[11px] text-slate-500 dark:text-slate-400">
                  PNG, JPG or WebP (auto-optimized)
                </span>
              </div>
              <input
                type="text"
                value={form.imageUrl.startsWith('data:') ? '' : form.imageUrl}
                onChange={(e) => setForm({ ...form, imageUrl: e.target.value })}
                placeholder="Or paste an image URL..."
                className="w-full px-3 py-1.5 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100"
              />
              {errors.imageUrl && (
                <p className="text-xs text-rose-600">{errors.imageUrl}</p>
              )}
            </div>
          </div>

          <div className="flex items-center justify-end gap-3 pt-3 border-t border-slate-200 dark:border-slate-800">
            <button
              type="button"
              onClick={() => setFormOpen(false)}
              className="px-4 py-2 text-sm font-medium rounded-lg border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={saving || uploadingImg}
              className="px-5 py-2 text-sm font-semibold rounded-lg bg-[#0F1E3D] dark:bg-violet-600 text-white hover:opacity-95 disabled:opacity-60"
            >
              {saving ? 'Saving...' : editingProduct ? 'Update Product' : 'Create Product'}
            </button>
          </div>
        </form>
      </Modal>

      {/* Product Detail Modal */}
      <Modal
        open={Boolean(viewingProduct)}
        onClose={() => setViewingProduct(null)}
        title={viewingProduct?.name || 'Product Details'}
        subtitle={viewingProduct ? `SKU: ${viewingProduct.sku} · ${viewingProduct.brand}` : ''}
        size="md"
      >
        {viewingProduct && (
          <div className="space-y-5">
            <div className="aspect-[16/10] w-full rounded-xl overflow-hidden border border-slate-200 dark:border-slate-800">
              <ProductImage
                src={viewingProduct.imageUrl}
                alt={viewingProduct.name}
                categoryName={viewingProduct.categoryName}
              />
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
              <div className="p-3 rounded-lg bg-slate-50 dark:bg-slate-800/70">
                <p className="text-[11px] text-slate-500">Regular Price</p>
                <p className="text-sm font-bold font-mono tabular-nums text-slate-900 dark:text-slate-100 mt-0.5">
                  {formatINR(viewingProduct.price)}
                </p>
              </div>
              <div className="p-3 rounded-lg bg-slate-50 dark:bg-slate-800/70">
                <p className="text-[11px] text-slate-500">Offer Price</p>
                <p className="text-sm font-bold font-mono tabular-nums text-violet-700 dark:text-violet-300 mt-0.5">
                  {viewingProduct.discountPrice > 0
                    ? formatINR(viewingProduct.discountPrice)
                    : 'No Discount'}
                </p>
              </div>
              <div className="p-3 rounded-lg bg-slate-50 dark:bg-slate-800/70">
                <p className="text-[11px] text-slate-500">Available Stock</p>
                <p className="text-sm font-bold font-mono tabular-nums text-slate-900 dark:text-slate-100 mt-0.5">
                  {viewingProduct.stock} units
                </p>
              </div>
              <div className="p-3 rounded-lg bg-slate-50 dark:bg-slate-800/70">
                <p className="text-[11px] text-slate-500">Total Sold</p>
                <p className="text-sm font-bold font-mono tabular-nums text-slate-900 dark:text-slate-100 mt-0.5">
                  {viewingProduct.soldCount}
                </p>
              </div>
            </div>

            <div className="space-y-1.5">
              <p className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                Description
              </p>
              <p className="text-sm text-slate-600 dark:text-slate-400 leading-relaxed">
                {viewingProduct.description || 'No description provided.'}
              </p>
            </div>

            <div className="flex items-center justify-end gap-3 pt-3 border-t border-slate-200 dark:border-slate-800">
              <button
                type="button"
                onClick={() => {
                  const target = viewingProduct;
                  setViewingProduct(null);
                  openEditModal(target);
                }}
                className="px-4 py-2 text-sm font-semibold rounded-lg bg-[#0F1E3D] dark:bg-violet-600 text-white"
              >
                Edit Product
              </button>
            </div>
          </div>
        )}
      </Modal>

      <ConfirmDialog
        open={Boolean(deletingProduct)}
        onClose={() => setDeletingProduct(null)}
        onConfirm={handleDelete}
        loading={saving}
        title="Delete Product"
        message={`Are you sure you want to permanently remove "${deletingProduct?.name}" (${deletingProduct?.sku}) from your catalog?`}
        confirmLabel="Delete Product"
      />
    </div>
  );
}
