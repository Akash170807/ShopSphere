import React, { useEffect, useMemo, useState } from 'react';
import { Edit3, Eye, Info, Plus, Search, Trash2 } from 'lucide-react';
import { useStore } from '../../context/StoreContext';
import { removeCustomer, saveCustomer } from '../../services/storeService';
import type { Customer } from '../../types';
import { formatDateShort, formatINR } from '../../utils/formatters';
import { validateCustomerForm } from '../../utils/validation';
import { ConfirmDialog, Modal } from '../ui/Modal';

interface CustomerFormState {
  fullName: string;
  email: string;
  phone: string;
  city: string;
  state: string;
  address: string;
  registrationDate: string;
}

export function CustomersView({ initialSearch = '' }: { initialSearch?: string }) {
  const { user, customers, orders, pushToast } = useStore();
  const [search, setSearch] = useState(initialSearch);
  const [cityFilter, setCityFilter] = useState('ALL');

  const [formOpen, setFormOpen] = useState(false);
  const [editing, setEditing] = useState<Customer | null>(null);
  const [viewing, setViewing] = useState<Customer | null>(null);
  const [deleting, setDeleting] = useState<Customer | null>(null);

  const [form, setForm] = useState<CustomerFormState>({
    fullName: '',
    email: '',
    phone: '',
    city: '',
    state: '',
    address: '',
    registrationDate: new Date().toISOString().slice(0, 10),
  });
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (initialSearch) setSearch(initialSearch);
  }, [initialSearch]);

  const customerOrderStats = useMemo(() => {
    const map = new Map<string, { totalOrders: number; totalAmount: number }>();
    for (const ord of orders) {
      const prev = map.get(ord.customerId) || { totalOrders: 0, totalAmount: 0 };
      prev.totalOrders += 1;
      if (ord.status !== 'Cancelled') {
        prev.totalAmount += ord.finalAmount;
      }
      map.set(ord.customerId, prev);
    }
    return map;
  }, [orders]);

  const cities = useMemo(() => {
    const set = new Set<string>();
    for (const c of customers) set.add(c.city);
    return Array.from(set).sort();
  }, [customers]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return customers
      .filter((c) => {
        if (cityFilter !== 'ALL' && c.city !== cityFilter) return false;
        if (!q) return true;
        return (
          c.fullName.toLowerCase().includes(q) ||
          c.email.toLowerCase().includes(q) ||
          c.phone.toLowerCase().includes(q) ||
          c.city.toLowerCase().includes(q) ||
          c.customerCode.toLowerCase().includes(q)
        );
      })
      .sort((a, b) => a.customerCode.localeCompare(b.customerCode));
  }, [customers, search, cityFilter]);

  const openAdd = () => {
    setEditing(null);
    setForm({
      fullName: '',
      email: '',
      phone: '+91 ',
      city: '',
      state: '',
      address: '',
      registrationDate: new Date().toISOString().slice(0, 10),
    });
    setErrors({});
    setFormOpen(true);
  };

  const openEdit = (c: Customer) => {
    setEditing(c);
    setForm({
      fullName: c.fullName,
      email: c.email,
      phone: c.phone,
      city: c.city,
      state: c.state,
      address: c.address,
      registrationDate: c.registrationDate,
    });
    setErrors({});
    setFormOpen(true);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user) return;
    const validationErrors = validateCustomerForm(form);
    if (Object.keys(validationErrors).length > 0) {
      setErrors(validationErrors);
      return;
    }

    setSaving(true);
    try {
      const nextCode = `CUST-${1001 + customers.length}`;
      await saveCustomer(
        user.uid,
        {
          ...form,
          isFictionalSample: editing ? editing.isFictionalSample : false,
        },
        editing || undefined,
        nextCode
      );
      pushToast({
        type: 'success',
        title: editing ? 'Customer updated' : 'Customer added',
        description: `${form.fullName.trim()} saved successfully.`,
      });
      setFormOpen(false);
    } catch (err) {
      pushToast({
        type: 'error',
        title: 'Save failed',
        description: err instanceof Error ? err.message : 'Unable to save customer.',
      });
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async () => {
    if (!user || !deleting) return;
    setSaving(true);
    try {
      await removeCustomer(user.uid, deleting.id);
      pushToast({
        type: 'success',
        title: 'Customer deleted',
        description: `${deleting.fullName} has been removed.`,
      });
      setDeleting(null);
    } catch (err) {
      pushToast({
        type: 'error',
        title: 'Delete failed',
        description: err instanceof Error ? err.message : 'Unable to delete customer.',
      });
    } finally {
      setSaving(false);
    }
  };

  const viewingOrders = useMemo(
    () => (viewing ? orders.filter((o) => o.customerId === viewing.id) : []),
    [orders, viewing]
  );

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-slate-900 dark:text-slate-100">
            Customer Directory
          </h1>
          <p className="text-sm text-slate-500 dark:text-slate-400 mt-0.5">
            Manage customer profiles, Indian shipping cities, and live purchase totals
          </p>
        </div>

        <button
          type="button"
          onClick={openAdd}
          className="inline-flex items-center gap-2 px-4 py-2.5 rounded-lg bg-[#0F1E3D] dark:bg-violet-600 text-white text-xs font-semibold hover:opacity-95 transition-opacity self-start whitespace-nowrap shrink-0"
        >
          <Plus className="w-4 h-4" />
          <span>Add Customer</span>
        </button>
      </div>

      {/* Clear Fictional Sample Data Notice */}
      <div className="px-4 py-3 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 flex items-center gap-3 text-xs text-slate-600 dark:text-slate-300">
        <Info className="w-4 h-4 text-violet-600 dark:text-violet-400 shrink-0" />
        <span>
          Pre-loaded customer profiles marked as <strong>Sample (Fictional)</strong> use entirely fictional Indian names, `@example.in` emails, and synthetic addresses for demonstration. You can edit or delete any record.
        </span>
      </div>

      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
        <div className="p-4 border-b border-slate-200 dark:border-slate-800 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="relative flex-1 max-w-sm">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search name, email, phone, or customer ID..."
              className="w-full pl-9 pr-3 py-2 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-violet-500"
            />
          </div>

          <select
            value={cityFilter}
            onChange={(e) => setCityFilter(e.target.value)}
            aria-label="Filter by city"
            className="px-3 py-2 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-700 dark:text-slate-200"
          >
            <option value="ALL">All Cities ({customers.length})</option>
            {cities.map((city) => (
              <option key={city} value={city}>
                {city}
              </option>
            ))}
          </select>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-slate-200 dark:border-slate-800 text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                <th className="py-3 px-6">Customer ID</th>
                <th className="py-3 px-4">Full Name</th>
                <th className="py-3 px-4">Contact</th>
                <th className="py-3 px-4">City &amp; State</th>
                <th className="py-3 px-4">Registered</th>
                <th className="py-3 px-4 text-right">Orders</th>
                <th className="py-3 px-4 text-right">Total Spend</th>
                <th className="py-3 px-6 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800 text-xs">
              {filtered.map((c) => {
                const stats = customerOrderStats.get(c.id) || {
                  totalOrders: 0,
                  totalAmount: 0,
                };
                return (
                  <tr key={c.id} className="hover:bg-slate-50 dark:hover:bg-slate-800/50">
                    <td className="py-3 px-6 font-mono font-semibold text-[#0F1E3D] dark:text-violet-300 whitespace-nowrap">
                      {c.customerCode}
                    </td>
                    <td className="py-3 px-4">
                      <p className="font-semibold text-slate-900 dark:text-slate-100">
                        {c.fullName}
                      </p>
                      <p className="text-[11px] text-slate-500 dark:text-slate-400">
                        {c.isFictionalSample ? 'Sample (Fictional)' : 'Added Admin Record'}
                      </p>
                    </td>
                    <td className="py-3 px-4">
                      <p className="text-slate-700 dark:text-slate-300">{c.email}</p>
                      <p className="font-mono text-[11px] text-slate-500">{c.phone}</p>
                    </td>
                    <td className="py-3 px-4 whitespace-nowrap text-slate-600 dark:text-slate-300">
                      {c.city}, {c.state}
                    </td>
                    <td className="py-3 px-4 whitespace-nowrap tabular-nums text-slate-500">
                      {formatDateShort(c.registrationDate)}
                    </td>
                    <td className="py-3 px-4 text-right font-mono tabular-nums text-slate-800 dark:text-slate-200">
                      {stats.totalOrders}
                    </td>
                    <td className="py-3 px-4 text-right font-mono font-semibold tabular-nums text-slate-900 dark:text-slate-100 whitespace-nowrap">
                      {formatINR(stats.totalAmount)}
                    </td>
                    <td className="py-3 px-6 text-right whitespace-nowrap">
                      <div className="inline-flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => setViewing(c)}
                          aria-label={`View profile of ${c.fullName}`}
                          className="p-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800"
                        >
                          <Eye className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => openEdit(c)}
                          aria-label={`Edit ${c.fullName}`}
                          className="p-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800"
                        >
                          <Edit3 className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => setDeleting(c)}
                          aria-label={`Delete ${c.fullName}`}
                          className="p-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-rose-600 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/40"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </td>
                  </tr>
                );
              })}
              {filtered.length === 0 && (
                <tr>
                  <td colSpan={8} className="py-10 text-center text-xs text-slate-500">
                    No customers match your search or city filter.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Add / Edit Customer Modal */}
      <Modal
        open={formOpen}
        onClose={() => setFormOpen(false)}
        title={editing ? 'Edit Customer' : 'Add New Customer'}
        size="md"
      >
        <form onSubmit={handleSubmit} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                Full Name *
              </label>
              <input
                type="text"
                value={form.fullName}
                onChange={(e) => setForm({ ...form, fullName: e.target.value })}
                className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100"
              />
              {errors.fullName && (
                <p className="text-xs text-rose-600 mt-1">{errors.fullName}</p>
              )}
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                Email Address *
              </label>
              <input
                type="email"
                value={form.email}
                onChange={(e) => setForm({ ...form, email: e.target.value })}
                className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100"
              />
              {errors.email && <p className="text-xs text-rose-600 mt-1">{errors.email}</p>}
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                Phone Number *
              </label>
              <input
                type="text"
                value={form.phone}
                onChange={(e) => setForm({ ...form, phone: e.target.value })}
                className="w-full px-3 py-2 text-sm font-mono rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100"
              />
              {errors.phone && <p className="text-xs text-rose-600 mt-1">{errors.phone}</p>}
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                Registration Date
              </label>
              <input
                type="date"
                value={form.registrationDate}
                onChange={(e) =>
                  setForm({ ...form, registrationDate: e.target.value })
                }
                className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                City *
              </label>
              <input
                type="text"
                value={form.city}
                onChange={(e) => setForm({ ...form, city: e.target.value })}
                className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100"
              />
              {errors.city && <p className="text-xs text-rose-600 mt-1">{errors.city}</p>}
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                State *
              </label>
              <input
                type="text"
                value={form.state}
                onChange={(e) => setForm({ ...form, state: e.target.value })}
                className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100"
              />
              {errors.state && <p className="text-xs text-rose-600 mt-1">{errors.state}</p>}
            </div>
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
              Street Address *
            </label>
            <textarea
              rows={2}
              value={form.address}
              onChange={(e) => setForm({ ...form, address: e.target.value })}
              className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100"
            />
            {errors.address && (
              <p className="text-xs text-rose-600 mt-1">{errors.address}</p>
            )}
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
              disabled={saving}
              className="px-5 py-2 text-sm font-semibold rounded-lg bg-[#0F1E3D] dark:bg-violet-600 text-white hover:opacity-95 disabled:opacity-60"
            >
              {saving ? 'Saving...' : editing ? 'Update Customer' : 'Add Customer'}
            </button>
          </div>
        </form>
      </Modal>

      {/* Customer Profile Modal */}
      <Modal
        open={Boolean(viewing)}
        onClose={() => setViewing(null)}
        title={viewing?.fullName || 'Customer Profile'}
        subtitle={
          viewing
            ? `${viewing.customerCode} · Registered ${formatDateShort(viewing.registrationDate)}`
            : ''
        }
        size="md"
      >
        {viewing && (
          <div className="space-y-5">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
              <div className="p-3.5 rounded-lg bg-slate-50 dark:bg-slate-800/70 space-y-1">
                <p className="text-slate-500">Email &amp; Phone</p>
                <p className="font-medium text-slate-900 dark:text-slate-100">
                  {viewing.email}
                </p>
                <p className="font-mono text-slate-700 dark:text-slate-300">
                  {viewing.phone}
                </p>
              </div>
              <div className="p-3.5 rounded-lg bg-slate-50 dark:bg-slate-800/70 space-y-1">
                <p className="text-slate-500">Location</p>
                <p className="font-medium text-slate-900 dark:text-slate-100">
                  {viewing.city}, {viewing.state}
                </p>
                <p className="text-slate-600 dark:text-slate-300">{viewing.address}</p>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div className="p-3.5 rounded-lg border border-slate-200 dark:border-slate-800">
                <p className="text-xs text-slate-500">Total Orders</p>
                <p className="text-xl font-bold font-mono tabular-nums text-slate-900 dark:text-slate-100 mt-1">
                  {customerOrderStats.get(viewing.id)?.totalOrders || 0}
                </p>
              </div>
              <div className="p-3.5 rounded-lg border border-slate-200 dark:border-slate-800">
                <p className="text-xs text-slate-500">Total Purchase Amount</p>
                <p className="text-xl font-bold font-mono tabular-nums text-[#0F1E3D] dark:text-violet-300 mt-1">
                  {formatINR(customerOrderStats.get(viewing.id)?.totalAmount || 0)}
                </p>
              </div>
            </div>

            <div>
              <h3 className="text-xs font-semibold text-slate-700 dark:text-slate-300 mb-2">
                Order History
              </h3>
              {viewingOrders.length === 0 ? (
                <p className="text-xs text-slate-500 py-3">
                  No orders recorded for this customer yet.
                </p>
              ) : (
                <div className="divide-y divide-slate-100 dark:divide-slate-800 border border-slate-200 dark:border-slate-800 rounded-lg">
                  {viewingOrders.map((ord) => (
                    <div
                      key={ord.id}
                      className="px-4 py-2.5 flex items-center justify-between text-xs"
                    >
                      <div>
                        <span className="font-mono font-semibold text-slate-900 dark:text-slate-100">
                          {ord.orderNumber}
                        </span>
                        <span className="text-slate-500 ml-2">
                          {formatDateShort(ord.orderDate)} · {ord.status}
                        </span>
                      </div>
                      <span className="font-mono font-semibold tabular-nums text-slate-900 dark:text-slate-100">
                        {formatINR(ord.finalAmount)}
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        )}
      </Modal>

      <ConfirmDialog
        open={Boolean(deleting)}
        onClose={() => setDeleting(null)}
        onConfirm={handleDelete}
        loading={saving}
        title="Delete Customer"
        message={`Are you sure you want to delete customer "${deleting?.fullName}" (${deleting?.customerCode})?`}
        confirmLabel="Delete Customer"
      />
    </div>
  );
}
