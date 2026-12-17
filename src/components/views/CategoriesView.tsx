import React, { useMemo, useState } from 'react';
import { Edit3, FolderTree, Plus, Trash2 } from 'lucide-react';
import { useStore } from '../../context/StoreContext';
import { removeCategory, saveCategory } from '../../services/storeService';
import type { Category } from '../../types';
import { toSlug } from '../../utils/formatters';
import { validateCategoryForm } from '../../utils/validation';
import { ConfirmDialog, Modal } from '../ui/Modal';

const COLOR_TOKENS = ['indigo', 'violet', 'sky', 'amber', 'emerald', 'rose'];

export function CategoriesView() {
  const { user, categories, products, pushToast } = useStore();
  const [formOpen, setFormOpen] = useState(false);
  const [editing, setEditing] = useState<Category | null>(null);
  const [deleting, setDeleting] = useState<Category | null>(null);

  const [name, setName] = useState('');
  const [slug, setSlug] = useState('');
  const [description, setDescription] = useState('');
  const [colorToken, setColorToken] = useState('indigo');
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [saving, setSaving] = useState(false);

  const categoryStats = useMemo(() => {
    const map = new Map<string, { productCount: number; stockTotal: number }>();
    for (const p of products) {
      const prev = map.get(p.categoryId) || { productCount: 0, stockTotal: 0 };
      prev.productCount += 1;
      prev.stockTotal += p.stock;
      map.set(p.categoryId, prev);
    }
    return map;
  }, [products]);

  const openAdd = () => {
    setEditing(null);
    setName('');
    setSlug('');
    setDescription('');
    setColorToken('indigo');
    setErrors({});
    setFormOpen(true);
  };

  const openEdit = (cat: Category) => {
    setEditing(cat);
    setName(cat.name);
    setSlug(cat.slug);
    setDescription(cat.description);
    setColorToken(cat.colorToken || 'indigo');
    setErrors({});
    setFormOpen(true);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user) return;
    const computedSlug = slug.trim() || toSlug(name);
    const validationErrors = validateCategoryForm({
      name,
      slug: computedSlug,
      description,
    });
    if (Object.keys(validationErrors).length > 0) {
      setErrors(validationErrors);
      return;
    }

    setSaving(true);
    try {
      await saveCategory(
        user.uid,
        {
          name: name.trim(),
          slug: computedSlug,
          description: description.trim(),
          colorToken,
        },
        editing?.id
      );
      pushToast({
        type: 'success',
        title: editing ? 'Category updated' : 'Category added',
        description: `${name.trim()} saved successfully.`,
      });
      setFormOpen(false);
    } catch (err) {
      pushToast({
        type: 'error',
        title: 'Save failed',
        description: err instanceof Error ? err.message : 'Unable to save category.',
      });
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async () => {
    if (!user || !deleting) return;
    setSaving(true);
    try {
      await removeCategory(user.uid, deleting.id);
      pushToast({
        type: 'success',
        title: 'Category deleted',
        description: `${deleting.name} has been removed.`,
      });
      setDeleting(null);
    } catch (err) {
      pushToast({
        type: 'error',
        title: 'Delete failed',
        description: err instanceof Error ? err.message : 'Unable to delete category.',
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
            Product Categories
          </h1>
          <p className="text-sm text-slate-500 dark:text-slate-400 mt-0.5">
            Organize catalog departments and monitor SKU distribution per category
          </p>
        </div>

        <button
          type="button"
          onClick={openAdd}
          className="inline-flex items-center gap-2 px-4 py-2.5 rounded-lg bg-[#0F1E3D] dark:bg-violet-600 text-white text-xs font-semibold hover:opacity-95 transition-opacity self-start whitespace-nowrap shrink-0"
        >
          <Plus className="w-4 h-4" />
          <span>Add Category</span>
        </button>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
        {categories.map((cat) => {
          const stats = categoryStats.get(cat.id) || { productCount: 0, stockTotal: 0 };
          return (
            <div
              key={cat.id}
              className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 flex flex-col justify-between space-y-4"
            >
              <div className="space-y-2.5">
                <div className="flex items-start justify-between gap-3">
                  <div className="flex items-center gap-2.5 min-w-0">
                    <div className="w-9 h-9 rounded-lg bg-slate-100 dark:bg-slate-800 text-[#0F1E3D] dark:text-violet-300 flex items-center justify-center shrink-0">
                      <FolderTree className="w-4 h-4" />
                    </div>
                    <div className="min-w-0">
                      <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100 truncate">
                        {cat.name}
                      </h2>
                      <p className="text-xs font-mono text-slate-500 dark:text-slate-400 truncate">
                        /{cat.slug}
                      </p>
                    </div>
                  </div>
                </div>
                <p className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
                  {cat.description || 'No description provided.'}
                </p>
              </div>

              <div className="pt-4 border-t border-slate-100 dark:border-slate-800 flex items-center justify-between gap-3">
                <div className="text-xs font-mono tabular-nums text-slate-700 dark:text-slate-300">
                  <span className="font-bold">{stats.productCount}</span> products ·{' '}
                  <span className="text-slate-500">{stats.stockTotal} units</span>
                </div>
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => openEdit(cat)}
                    aria-label={`Edit ${cat.name}`}
                    className="p-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800"
                  >
                    <Edit3 className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => setDeleting(cat)}
                    aria-label={`Delete ${cat.name}`}
                    className="p-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-rose-600 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/40"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            </div>
          );
        })}

        {categories.length === 0 && (
          <div className="md:col-span-2 lg:col-span-3 p-12 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-center text-sm text-slate-500">
            No categories created yet. Add a category to organize your products.
          </div>
        )}
      </div>

      {/* Add / Edit Category Modal */}
      <Modal
        open={formOpen}
        onClose={() => setFormOpen(false)}
        title={editing ? 'Edit Category' : 'Add New Category'}
        size="sm"
      >
        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
              Category Name *
            </label>
            <input
              type="text"
              value={name}
              onChange={(e) => {
                const val = e.target.value;
                setName(val);
                if (!editing) {
                  setSlug(toSlug(val));
                }
              }}
              placeholder="e.g. Smart Home"
              className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100"
            />
            {errors.name && <p className="text-xs text-rose-600 mt-1">{errors.name}</p>}
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
              URL Slug *
            </label>
            <input
              type="text"
              value={slug}
              onChange={(e) => setSlug(toSlug(e.target.value))}
              placeholder="smart-home"
              className="w-full px-3 py-2 text-sm font-mono rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100"
            />
            {errors.slug && <p className="text-xs text-rose-600 mt-1">{errors.slug}</p>}
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
              Description
            </label>
            <textarea
              rows={3}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100"
            />
            {errors.description && (
              <p className="text-xs text-rose-600 mt-1">{errors.description}</p>
            )}
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
              Accent Token
            </label>
            <select
              value={colorToken}
              onChange={(e) => setColorToken(e.target.value)}
              className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 capitalize"
            >
              {COLOR_TOKENS.map((token) => (
                <option key={token} value={token}>
                  {token}
                </option>
              ))}
            </select>
          </div>

          <div className="flex items-center justify-end gap-3 pt-2 border-t border-slate-200 dark:border-slate-800">
            <button
              type="button"
              onClick={() => setFormOpen(false)}
              className="px-4 py-2 text-sm font-medium rounded-lg border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={saving}
              className="px-4 py-2 text-sm font-semibold rounded-lg bg-[#0F1E3D] dark:bg-violet-600 text-white hover:opacity-95 disabled:opacity-60"
            >
              {saving ? 'Saving...' : editing ? 'Update Category' : 'Create Category'}
            </button>
          </div>
        </form>
      </Modal>

      <ConfirmDialog
        open={Boolean(deleting)}
        onClose={() => setDeleting(null)}
        onConfirm={handleDelete}
        loading={saving}
        title="Delete Category"
        message={
          deleting && (categoryStats.get(deleting.id)?.productCount || 0) > 0
            ? `"${deleting.name}" currently has ${
                categoryStats.get(deleting.id)?.productCount
              } assigned products. Are you sure you want to delete this category?`
            : `Are you sure you want to delete the "${deleting?.name}" category?`
        }
        confirmLabel="Delete Category"
      />
    </div>
  );
}
