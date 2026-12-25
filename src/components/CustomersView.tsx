import React, { useMemo, useState } from 'react';
import {
  Edit3,
  Eye,
  Info,
  Mail,
  MapPin,
  Phone,
  Plus,
  Search,
  Trash2,
} from 'lucide-react';
import type { Customer, Order } from '../types.ts';
import { api } from '../lib/api.ts';
import { formatDate, formatINR, getOrderStatusClass } from '../lib/format.ts';
import {
  ConfirmDialog,
  DrawerShell,
  EmptyState,
  ModalShell,
  StatusTag,
} from './ui/Primitives.tsx';

interface CustomerFormState {
  fullName: string;
  email: string;
  phone: string;
  city: string;
  state: string;
  address: string;
  isFictional: boolean;
}

const emptyCustomerForm = (): CustomerFormState => ({
  fullName: '',
  email: '',
  phone: '',
  city: '',
  state: '',
  address: '',
  isFictional: false,
});

export function CustomersView({
  customers,
  orders,
  initialSelectedId,
  onClearSignals,
  onChanged,
  onOpenOrder,
  onNotify,
}: {
  customers: Customer[];
  orders: Order[];
  initialSelectedId: string | null;
  onClearSignals: () => void;
  onChanged: () => Promise<void>;
  onOpenOrder: (orderId: string) => void;
  onNotify: (type: 'success' | 'error' | 'info', message: string) => void;
}) {
  const [search, setSearch] = useState('');
  const [cityFilter, setCityFilter] = useState('all');
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<Customer | null>(null);
  const [selectedId, setSelectedId] = useState<string | null>(initialSelectedId);
  const [deleteTarget, setDeleteTarget] = useState<Customer | null>(null);
  const [form, setForm] = useState<CustomerFormState>(emptyCustomerForm);
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);
  const [deleting, setDeleting] = useState(false);

  React.useEffect(() => {
    if (initialSelectedId) {
      setSelectedId(initialSelectedId);
      onClearSignals();
    }
  }, [initialSelectedId, onClearSignals]);

  const orderStatsByCustomer = useMemo(() => {
    const map = new Map<string, { totalOrders: number; totalSpent: number; orders: Order[] }>();
    for (const order of orders) {
      const entry = map.get(order.customerId) || { totalOrders: 0, totalSpent: 0, orders: [] };
      entry.totalOrders += 1;
      if (order.status !== 'Cancelled') entry.totalSpent += order.finalAmount;
      entry.orders.push(order);
      map.set(order.customerId, entry);
    }
    return map;
  }, [orders]);

  const cities = useMemo(
    () => Array.from(new Set(customers.map((c) => c.city))).sort(),
    [customers]
  );

  const filteredCustomers = useMemo(() => {
    const q = search.trim().toLowerCase();
    return customers.filter((c) => {
      if (cityFilter !== 'all' && c.city !== cityFilter) return false;
      if (!q) return true;
      return (
        c.fullName.toLowerCase().includes(q) ||
        c.email.toLowerCase().includes(q) ||
        c.customerCode.toLowerCase().includes(q) ||
        c.city.toLowerCase().includes(q) ||
        c.phone.toLowerCase().includes(q)
      );
    });
  }, [customers, search, cityFilter]);

  const selectedCustomer = useMemo(
    () => customers.find((c) => c.id === selectedId) || null,
    [customers, selectedId]
  );

  const openCreate = () => {
    setEditing(null);
    setForm(emptyCustomerForm());
    setError('');
    setModalOpen(true);
  };

  const openEdit = (customer: Customer) => {
    setEditing(customer);
    setForm({
      fullName: customer.fullName,
      email: customer.email,
      phone: customer.phone,
      city: customer.city,
      state: customer.state,
      address: customer.address,
      isFictional: customer.isFictional,
    });
    setError('');
    setModalOpen(true);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    if (form.fullName.trim().length < 2) {
      setError('Full name is required.');
      return;
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(form.email.trim())) {
      setError('Enter a valid email address.');
      return;
    }
    if (form.phone.trim().length < 7) {
      setError('Enter a valid phone number.');
      return;
    }
    if (!form.city.trim() || !form.state.trim() || form.address.trim().length < 5) {
      setError('City, state, and full address are required.');
      return;
    }

    setSaving(true);
    try {
      const payload = {
        fullName: form.fullName.trim(),
        email: form.email.trim(),
        phone: form.phone.trim(),
        city: form.city.trim(),
        state: form.state.trim(),
        address: form.address.trim(),
        isFictional: form.isFictional,
      };
      if (editing) {
        await api.customers.update(editing.id, payload);
        onNotify('success', `Updated customer "${payload.fullName}".`);
      } else {
        await api.customers.create(payload);
        onNotify('success', `Added customer "${payload.fullName}".`);
      }
      setModalOpen(false);
      await onChanged();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to save customer.');
    } finally {
      setSaving(false);
    }
  };

  const confirmDelete = async () => {
    if (!deleteTarget) return;
    setDeleting(true);
    try {
      await api.customers.delete(deleteTarget.id);
      onNotify('success', `Deleted customer "${deleteTarget.fullName}".`);
      if (selectedId === deleteTarget.id) setSelectedId(null);
      setDeleteTarget(null);
      await onChanged();
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Could not delete customer.');
    } finally {
      setDeleting(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-slate-900 dark:text-white tracking-tight">
            Customers
          </h1>
          <p className="text-sm text-slate-500 dark:text-slate-400 mt-1">
            {customers.length} customer profiles across {cities.length} cities.
          </p>
        </div>
        <button
          type="button"
          onClick={openCreate}
          className="inline-flex items-center justify-center gap-2 px-4 py-2 text-sm font-medium rounded-lg bg-[#6D5CE7] hover:bg-[#5B48D8] text-white transition-colors whitespace-nowrap shrink-0"
        >
          <Plus className="w-4 h-4" />
          <span>Add Customer</span>
        </button>
      </div>

      {/* Clear Fictional Sample Notice */}
      <div className="flex items-start gap-2.5 px-4 py-3 rounded-xl bg-slate-100/80 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 text-xs text-slate-600 dark:text-slate-300">
        <Info className="w-4 h-4 text-[#6D5CE7] shrink-0 mt-0.5" />
        <p>
          Pre-loaded Indian customer profiles (marked <strong>Fictional sample</strong>) use entirely
          invented names, addresses, and <span className="font-mono">@example.in</span> emails for demonstration purposes only.
        </p>
      </div>

      {/* Search & Filter */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4 flex flex-col sm:flex-row gap-3">
        <div className="relative flex-1">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search by name, ID, email, phone, or city…"
            className="w-full pl-9 pr-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-white placeholder:text-slate-400 focus:outline-none focus:bg-white dark:focus:bg-slate-900 focus:border-[#6D5CE7]"
          />
        </div>
        <select
          value={cityFilter}
          onChange={(e) => setCityFilter(e.target.value)}
          className="px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-700 dark:text-slate-200 focus:outline-none focus:border-[#6D5CE7]"
          aria-label="Filter by city"
        >
          <option value="all">All Cities</option>
          {cities.map((city) => (
            <option key={city} value={city}>
              {city}
            </option>
          ))}
        </select>
      </div>

      {filteredCustomers.length === 0 ? (
        <EmptyState
          title="No matching customers"
          description="Try another search query or add a new customer profile."
          actionLabel="Add Customer"
          onAction={openCreate}
        />
      ) : (
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="text-left text-xs font-medium text-slate-500 dark:text-slate-400 border-b border-slate-100 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-800/40">
                  <th className="py-3 px-4">Customer</th>
                  <th className="py-3 px-3">ID</th>
                  <th className="py-3 px-3 hidden md:table-cell">Contact</th>
                  <th className="py-3 px-3">City</th>
                  <th className="py-3 px-3 hidden lg:table-cell">Registered</th>
                  <th className="py-3 px-3 text-right">Orders</th>
                  <th className="py-3 px-3 text-right">Total Spend</th>
                  <th className="py-3 px-4 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {filteredCustomers.map((customer) => {
                  const stat = orderStatsByCustomer.get(customer.id) || {
                    totalOrders: 0,
                    totalSpent: 0,
                    orders: [],
                  };
                  return (
                    <tr
                      key={customer.id}
                      className="hover:bg-slate-50 dark:hover:bg-slate-800/40 transition-colors"
                    >
                      <td className="py-3 px-4">
                        <button
                          type="button"
                          onClick={() => setSelectedId(customer.id)}
                          className="text-left group"
                        >
                          <p className="font-medium text-slate-900 dark:text-white group-hover:text-[#6D5CE7]">
                            {customer.fullName}
                          </p>
                          <p className="text-[11px] text-slate-500 dark:text-slate-400">
                            {customer.isFictional ? 'Fictional sample' : 'Verified entry'}
                          </p>
                        </button>
                      </td>
                      <td className="py-3 px-3 font-mono text-xs text-slate-600 dark:text-slate-300 whitespace-nowrap">
                        {customer.customerCode}
                      </td>
                      <td className="py-3 px-3 hidden md:table-cell">
                        <p className="text-xs text-slate-700 dark:text-slate-300 truncate max-w-[190px]">
                          {customer.email}
                        </p>
                        <p className="text-[11px] font-mono text-slate-500">{customer.phone}</p>
                      </td>
                      <td className="py-3 px-3 text-xs text-slate-700 dark:text-slate-300 whitespace-nowrap">
                        {customer.city}, {customer.state}
                      </td>
                      <td className="py-3 px-3 text-xs text-slate-500 whitespace-nowrap hidden lg:table-cell">
                        {formatDate(customer.registrationDate)}
                      </td>
                      <td className="py-3 px-3 text-right font-mono tabular-nums text-slate-900 dark:text-white">
                        {stat.totalOrders}
                      </td>
                      <td className="py-3 px-3 text-right font-mono tabular-nums font-semibold text-slate-900 dark:text-white whitespace-nowrap">
                        {formatINR(stat.totalSpent)}
                      </td>
                      <td className="py-3 px-4 text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => setSelectedId(customer.id)}
                            className="p-1.5 rounded-md text-slate-500 hover:text-slate-900 hover:bg-slate-100 dark:hover:text-white dark:hover:bg-slate-800"
                            aria-label={`View ${customer.fullName}`}
                          >
                            <Eye className="w-4 h-4" />
                          </button>
                          <button
                            type="button"
                            onClick={() => openEdit(customer)}
                            className="p-1.5 rounded-md text-slate-500 hover:text-slate-900 hover:bg-slate-100 dark:hover:text-white dark:hover:bg-slate-800"
                            aria-label={`Edit ${customer.fullName}`}
                          >
                            <Edit3 className="w-4 h-4" />
                          </button>
                          <button
                            type="button"
                            onClick={() => setDeleteTarget(customer)}
                            className="p-1.5 rounded-md text-rose-500 hover:text-rose-700 hover:bg-rose-50 dark:hover:bg-rose-950/40"
                            aria-label={`Delete ${customer.fullName}`}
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

      {/* Add / Edit Modal */}
      <ModalShell
        open={modalOpen}
        title={editing ? 'Edit Customer' : 'Add New Customer'}
        onClose={() => setModalOpen(false)}
      >
        <form onSubmit={handleSubmit} className="space-y-4" noValidate>
          {error && (
            <div className="px-3.5 py-2.5 rounded-lg bg-rose-50 dark:bg-rose-950/50 border border-rose-200 dark:border-rose-900 text-sm text-rose-700 dark:text-rose-300">
              {error}
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div className="sm:col-span-2">
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                Full Name *
              </label>
              <input
                type="text"
                value={form.fullName}
                onChange={(e) => setForm((prev) => ({ ...prev, fullName: e.target.value }))}
                placeholder="e.g. Aarav Kulkarni"
                className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-white focus:outline-none focus:border-[#6D5CE7]"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                Email Address *
              </label>
              <input
                type="email"
                value={form.email}
                onChange={(e) => setForm((prev) => ({ ...prev, email: e.target.value }))}
                placeholder="name@example.in"
                className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-white focus:outline-none focus:border-[#6D5CE7]"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                Phone Number *
              </label>
              <input
                type="text"
                value={form.phone}
                onChange={(e) => setForm((prev) => ({ ...prev, phone: e.target.value }))}
                placeholder="+91 90000 10000"
                className="w-full px-3 py-2 text-sm font-mono rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-white focus:outline-none focus:border-[#6D5CE7]"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                City *
              </label>
              <input
                type="text"
                value={form.city}
                onChange={(e) => setForm((prev) => ({ ...prev, city: e.target.value }))}
                placeholder="Bengaluru"
                className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-white focus:outline-none focus:border-[#6D5CE7]"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                State *
              </label>
              <input
                type="text"
                value={form.state}
                onChange={(e) => setForm((prev) => ({ ...prev, state: e.target.value }))}
                placeholder="Karnataka"
                className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-white focus:outline-none focus:border-[#6D5CE7]"
              />
            </div>

            <div className="sm:col-span-2">
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                Full Address *
              </label>
              <textarea
                rows={2}
                value={form.address}
                onChange={(e) => setForm((prev) => ({ ...prev, address: e.target.value }))}
                placeholder="Street, area, landmark, and PIN code"
                className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-white focus:outline-none focus:border-[#6D5CE7]"
              />
            </div>

            <label className="sm:col-span-2 inline-flex items-center gap-2 text-xs text-slate-600 dark:text-slate-300">
              <input
                type="checkbox"
                checked={form.isFictional}
                onChange={(e) => setForm((prev) => ({ ...prev, isFictional: e.target.checked }))}
                className="rounded border-slate-300 text-[#6D5CE7] focus:ring-[#6D5CE7]"
              />
              <span>Mark as fictional sample profile</span>
            </label>
          </div>

          <div className="pt-4 border-t border-slate-200 dark:border-slate-800 flex items-center justify-end gap-3">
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
              className="px-5 py-2 text-sm font-medium rounded-lg bg-[#6D5CE7] hover:bg-[#5B48D8] text-white disabled:opacity-60"
            >
              {saving ? 'Saving…' : editing ? 'Save Changes' : 'Create Customer'}
            </button>
          </div>
        </form>
      </ModalShell>

      {/* Customer Profile Drawer */}
      <DrawerShell
        open={Boolean(selectedCustomer)}
        title={selectedCustomer?.fullName || ''}
        subtitle={
          selectedCustomer
            ? `${selectedCustomer.customerCode} · Registered ${formatDate(selectedCustomer.registrationDate)}`
            : ''
        }
        onClose={() => setSelectedId(null)}
      >
        {selectedCustomer && (() => {
          const stat = orderStatsByCustomer.get(selectedCustomer.id) || {
            totalOrders: 0,
            totalSpent: 0,
            orders: [],
          };
          return (
            <div className="space-y-6">
              {selectedCustomer.isFictional && (
                <div className="px-3.5 py-2 rounded-lg bg-slate-100 dark:bg-slate-800 text-xs text-slate-600 dark:text-slate-300">
                  Fictional sample customer profile created for demonstration.
                </div>
              )}

              <div className="grid grid-cols-2 gap-4 p-4 rounded-xl bg-slate-50 dark:bg-slate-800/50 border border-slate-200 dark:border-slate-700">
                <div>
                  <p className="text-xs text-slate-500 dark:text-slate-400">Total Orders</p>
                  <p className="text-2xl font-bold font-mono tabular-nums text-slate-900 dark:text-white mt-0.5">
                    {stat.totalOrders}
                  </p>
                </div>
                <div>
                  <p className="text-xs text-slate-500 dark:text-slate-400">Total Purchase</p>
                  <p className="text-2xl font-bold font-mono tabular-nums text-slate-900 dark:text-white mt-0.5">
                    {formatINR(stat.totalSpent)}
                  </p>
                </div>
              </div>

              <div className="space-y-3 text-sm border-b border-slate-200 dark:border-slate-800 pb-5">
                <div className="flex items-start gap-2.5">
                  <Mail className="w-4 h-4 text-slate-400 mt-0.5 shrink-0" />
                  <span className="text-slate-700 dark:text-slate-200 break-all">
                    {selectedCustomer.email}
                  </span>
                </div>
                <div className="flex items-start gap-2.5">
                  <Phone className="w-4 h-4 text-slate-400 mt-0.5 shrink-0" />
                  <span className="font-mono text-slate-700 dark:text-slate-200">
                    {selectedCustomer.phone}
                  </span>
                </div>
                <div className="flex items-start gap-2.5">
                  <MapPin className="w-4 h-4 text-slate-400 mt-0.5 shrink-0" />
                  <span className="text-slate-700 dark:text-slate-200">
                    {selectedCustomer.address} ({selectedCustomer.city}, {selectedCustomer.state})
                  </span>
                </div>
              </div>

              <div>
                <h3 className="text-sm font-semibold text-slate-900 dark:text-white mb-3">
                  Order History
                </h3>
                {stat.orders.length === 0 ? (
                  <p className="text-xs text-slate-500">No orders placed by this customer yet.</p>
                ) : (
                  <div className="space-y-2.5">
                    {stat.orders.map((order) => (
                      <button
                        key={order.id}
                        type="button"
                        onClick={() => {
                          setSelectedId(null);
                          onOpenOrder(order.id);
                        }}
                        className="w-full p-3 rounded-lg border border-slate-200 dark:border-slate-800 hover:border-[#6D5CE7]/50 text-left flex items-center justify-between gap-3 transition-colors"
                      >
                        <div>
                          <p className="text-xs font-mono font-semibold text-[#0D1B3E] dark:text-indigo-300">
                            {order.orderNumber}
                          </p>
                          <p className="text-[11px] text-slate-500 mt-0.5">
                            {formatDate(order.orderDate)} · {order.items.length} item
                            {order.items.length === 1 ? '' : 's'}
                          </p>
                        </div>
                        <div className="text-right space-y-1">
                          <p className="text-xs font-mono tabular-nums font-semibold text-slate-900 dark:text-white">
                            {formatINR(order.finalAmount)}
                          </p>
                          <StatusTag label={order.status} className={getOrderStatusClass(order.status)} />
                        </div>
                      </button>
                    ))}
                  </div>
                )}
              </div>

              <div className="flex items-center gap-3 pt-2">
                <button
                  type="button"
                  onClick={() => openEdit(selectedCustomer)}
                  className="flex-1 inline-flex items-center justify-center gap-2 px-4 py-2 text-sm font-medium rounded-lg bg-[#6D5CE7] hover:bg-[#5B48D8] text-white"
                >
                  <Edit3 className="w-4 h-4" />
                  <span>Edit Profile</span>
                </button>
                <button
                  type="button"
                  onClick={() => setDeleteTarget(selectedCustomer)}
                  className="px-4 py-2 text-sm font-medium rounded-lg border border-rose-200 dark:border-rose-900 text-rose-600 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/40"
                >
                  Delete
                </button>
              </div>
            </div>
          );
        })()}
      </DrawerShell>

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        title="Delete Customer"
        message={
          deleteTarget
            ? `Remove "${deleteTarget.fullName}" (${deleteTarget.customerCode})? Customers with open orders must be fulfilled or cancelled first.`
            : ''
        }
        confirmLabel="Delete Customer"
        busy={deleting}
        onConfirm={confirmDelete}
        onCancel={() => setDeleteTarget(null)}
      />
    </div>
  );
}
