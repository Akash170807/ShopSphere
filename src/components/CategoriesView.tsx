import React, { useMemo, useState } from 'react';
import { ArrowRight, Edit3, FolderKanban, Plus, Trash2 } from 'lucide-react';
import type { Category, Product } from '../types.ts';
import { api } from '../lib/api.ts';
import { formatINR } from '../lib/format.ts';
import { ConfirmDialog, EmptyState, ModalShell } from './ui/Primitives.tsx';

const COLOR_OPTIONS = [
  '#1D3773',
  '#6D5CE7',
  '#0F766E',
  '#334155',
  '#7C3AED',
  '#0284C7',
  '#B45309',
  '#BE123C',
];

export function CategoriesView({
  categories,
  products,
  onChanged,
  onViewProductsInCategory,
  onNotify,
}: {
  categories: Category[];
  products: Product[];
  onChanged: () => Promise<void>;
  onViewProductsInCategory: (categoryId: string) => void;
  onNotify: (type: 'success' | 'error' | 'info', message: string) => void;
}) {
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<Category | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<Category | null>(null);
  const [saving, setSaving] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [error, setError] = useState('');

  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [colorHex, setColorHex] = useState('#1D3773');

  const statsMap = useMemo(() => {
    const map = new Map<string, { count: number; active: number; stockUnits: number; value: number }>();
    for (const cat of categories) {
      map.set(cat.id, { count: 0, active: 0, stockUnits: 0, value: 0 });
    }
    for (const prod of products) {
      const entry = map.get(prod.categoryId) || { count: 0, active: 0, stockUnits: 0, value: 0 };
      entry.count += 1;
      if (prod.status === 'Active') entry.active += 1;
      entry.stockUnits += prod.stock;
      entry.value += (prod.discountPrice ?? prod.price) * prod.stock;
      map.set(prod.categoryId, entry);
    }
    return map;
  }, [categories, products]);

  const openCreate = () => {
    setEditing(null);
    setName('');
    setDescription('');
    setColorHex('#1D3773');
    setError('');
    setModalOpen(true);
  };

  const openEdit = (cat: Category) => {
    setEditing(cat);
    setName(cat.name);
    setDescription(cat.description);
    setColorHex(cat.colorHex);
    setError('');
    setModalOpen(true);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    if (name.trim().length < 2) {
      setError('Category name must be at least 2 characters.');
      return;
    }
    setSaving(true);
    try {
      const payload = {
        name: name.trim(),
        description: description.trim(),
        colorHex,
      };
      if (editing) {
        await api.categories.update(editing.id, payload);
        onNotify('success', `Updated category "${payload.name}".`);
      } else {
        await api.categories.create(payload);
        onNotify('success', `Created category "${payload.name}".`);
      }
      setModalOpen(false);
      await onChanged();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to save category.');
    } finally {
      setSaving(false);
    }
  };

  const confirmDelete = async () => {
    if (!deleteTarget) return;
    setDeleting(true);
    try {
      await api.categories.delete(deleteTarget.id);
      onNotify('success', `Deleted category "${deleteTarget.name}".`);
      setDeleteTarget(null);
      await onChanged();
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Unable to delete category.');
    } finally {
      setDeleting(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-slate-900 dark:text-white tracking-tight">
            Categories
          </h1>
          <p className="text-sm text-slate-500 dark:text-slate-400 mt-1">
            {categories.length} product categories organizing {products.length} catalog items.
          </p>
        </div>
        <button
          type="button"
          onClick={openCreate}
          className="inline-flex items-center justify-center gap-2 px-4 py-2 text-sm font-medium rounded-lg bg-[#6D5CE7] hover:bg-[#5B48D8] text-white transition-colors whitespace-nowrap shrink-0"
        >
          <Plus className="w-4 h-4" />
          <span>Add Category</span>
        </button>
      </div>

      {categories.length === 0 ? (
        <EmptyState
          title="No categories yet"
          description="Create categories to organize products and power category performance reports."
          actionLabel="Add Category"
          onAction={openCreate}
        />
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-5">
          {categories.map((cat) => {
            const stat = statsMap.get(cat.id) || { count: 0, active: 0, stockUnits: 0, value: 0 };
            return (
              <article
                key={cat.id}
                className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 flex flex-col justify-between gap-4"
              >
                <div>
                  <div className="flex items-start justify-between gap-3">
                    <div className="flex items-center gap-3 min-w-0">
                      <div
                        className="w-10 h-10 rounded-lg flex items-center justify-center text-white shrink-0"
                        style={{ backgroundColor: cat.colorHex }}
                      >
                        <FolderKanban className="w-5 h-5" />
                      </div>
                      <div className="min-w-0">
                        <h2 className="text-base font-semibold text-slate-900 dark:text-white truncate">
                          {cat.name}
                        </h2>
                        <p className="text-xs font-mono text-slate-400">/{cat.slug}</p>
                      </div>
                    </div>
                    <div className="flex items-center gap-1 shrink-0">
                      <button
                        type="button"
                        onClick={() => openEdit(cat)}
                        className="p-1.5 rounded-md text-slate-500 hover:text-slate-900 hover:bg-slate-100 dark:hover:text-white dark:hover:bg-slate-800"
                        aria-label={`Edit ${cat.name}`}
                      >
                        <Edit3 className="w-4 h-4" />
                      </button>
                      <button
                        type="button"
                        onClick={() => setDeleteTarget(cat)}
                        className="p-1.5 rounded-md text-rose-500 hover:text-rose-700 hover:bg-rose-50 dark:hover:bg-rose-950/40"
                        aria-label={`Delete ${cat.name}`}
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  </div>
                  <p className="text-sm text-slate-600 dark:text-slate-400 mt-3 leading-relaxed line-clamp-2">
                    {cat.description || 'No description provided.'}
                  </p>
                </div>

                <div className="space-y-3 pt-3 border-t border-slate-100 dark:border-slate-800">
                  <div className="grid grid-cols-3 gap-2 text-xs">
                    <div>
                      <p className="text-slate-500 dark:text-slate-400">Products</p>
                      <p className="font-mono tabular-nums font-semibold text-slate-900 dark:text-white mt-0.5 text-sm">
                        {stat.count}
                      </p>
                    </div>
                    <div>
                      <p className="text-slate-500 dark:text-slate-400">Stock Units</p>
                      <p className="font-mono tabular-nums font-semibold text-slate-900 dark:text-white mt-0.5 text-sm">
                        {stat.stockUnits}
                      </p>
                    </div>
                    <div>
                      <p className="text-slate-500 dark:text-slate-400">Stock Value</p>
                      <p className="font-mono tabular-nums font-semibold text-slate-900 dark:text-white mt-0.5 text-sm truncate">
                        {formatINR(stat.value)}
                      </p>
                    </div>
                  </div>

                  <button
                    type="button"
                    onClick={() => onViewProductsInCategory(cat.id)}
                    className="w-full inline-flex items-center justify-center gap-1.5 py-2 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors"
                  >
                    <span>Browse {stat.count} product{stat.count === 1 ? '' : 's'}</span>
                    <ArrowRight className="w-3.5 h-3.5" />
                  </button>
                </div>
              </article>
            );
          })}
        </div>
      )}

      <ModalShell
        open={modalOpen}
        title={editing ? 'Edit Category' : 'Add New Category'}
        maxWidthClass="max-w-md"
        onClose={() => setModalOpen(false)}
      >
        <form onSubmit={handleSubmit} className="space-y-4" noValidate>
          {error && (
            <div className="px-3.5 py-2.5 rounded-lg bg-rose-50 dark:bg-rose-950/50 border border-rose-200 dark:border-rose-900 text-sm text-rose-700 dark:text-rose-300">
              {error}
            </div>
          )}
          <div>
            <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
              Category Name *
            </label>
            <input
              type="text"
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="e.g. Sports & Fitness"
              className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-white focus:outline-none focus:border-[#6D5CE7]"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
              Description
            </label>
            <textarea
              rows={3}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Short summary of items in this category…"
              className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-white focus:outline-none focus:border-[#6D5CE7]"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-2">
              Category Accent Color
            </label>
            <div className="flex flex-wrap gap-2">
              {COLOR_OPTIONS.map((hex) => (
                <button
                  key={hex}
                  type="button"
                  onClick={() => setColorHex(hex)}
                  className={`w-7 h-7 rounded-md transition-transform ${
                    colorHex === hex ? 'ring-2 ring-offset-2 ring-[#6D5CE7] scale-105' : ''
                  }`}
                  style={{ backgroundColor: hex }}
                  aria-label={`Select color ${hex}`}
                />
              ))}
            </div>
          </div>
          <div className="pt-3 border-t border-slate-200 dark:border-slate-800 flex items-center justify-end gap-3">
            <button
              type="button"
              onClick={() => setModalOpen(false)}
              className="px-4 py-2 text-sm font-medium rounded-lg border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={saving}
              className="px-4 py-2 text-sm font-medium rounded-lg bg-[#6D5CE7] hover:bg-[#5B48D8] text-white disabled:opacity-60"
            >
              {saving ? 'Saving…' : editing ? 'Save Changes' : 'Create Category'}
            </button>
          </div>
        </form>
      </ModalShell>

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        title="Delete Category"
        message={
          deleteTarget
            ? `Delete category "${deleteTarget.name}"? Categories with assigned products cannot be deleted until products are reassigned.`
            : ''
        }
        confirmLabel="Delete Category"
        busy={deleting}
        onConfirm={confirmDelete}
        onCancel={() => setDeleteTarget(null)}
      />
    </div>
  );
}
