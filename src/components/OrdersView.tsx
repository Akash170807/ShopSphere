import React, { useMemo, useRef, useState } from 'react';
import {
  ArrowRight,
  Ban,
  CheckCircle2,
  Edit3,
  Eye,
  Plus,
  Search,
  Trash2,
  X,
} from 'lucide-react';
import {
  ORDER_STATUS_SEQUENCE,
  PAYMENT_METHODS,
  type Customer,
  type DiscountType,
  type Order,
  type OrderStatus,
  type PaymentMethod,
  type PaymentStatus,
  type Product,
} from '../types.ts';
import { api } from '../lib/api.ts';
import {
  formatDate,
  formatDateTime,
  formatINR,
  getEffectivePrice,
  getNextOrderStatus,
  getOrderStatusClass,
} from '../lib/format.ts';
import {
  ConfirmDialog,
  DrawerShell,
  EmptyState,
  ModalShell,
  StatusTag,
} from './ui/Primitives.tsx';

interface DraftLineItem {
  productId: string;
  quantity: number;
}

const ALL_STATUSES: Array<'all' | OrderStatus> = [
  'all',
  'Pending',
  'Confirmed',
  'Processing',
  'Shipped',
  'Delivered',
  'Cancelled',
];

export function OrdersView({
  orders,
  customers,
  products,
  initialSelectedId,
  openNewSignal,
  onClearSignals,
  onChanged,
  onNotify,
}: {
  orders: Order[];
  customers: Customer[];
  products: Product[];
  initialSelectedId: string | null;
  openNewSignal: number;
  onClearSignals: () => void;
  onChanged: () => Promise<void>;
  onNotify: (type: 'success' | 'error' | 'info', message: string) => void;
}) {
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | OrderStatus>('all');
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');

  const [modalOpen, setModalOpen] = useState(false);
  const [editingOrder, setEditingOrder] = useState<Order | null>(null);
  const [selectedOrderId, setSelectedOrderId] = useState<string | null>(initialSelectedId);
  const [cancelTarget, setCancelTarget] = useState<Order | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<Order | null>(null);

  const [customerId, setCustomerId] = useState('');
  const [draftItems, setDraftItems] = useState<DraftLineItem[]>([]);
  const [discountType, setDiscountType] = useState<DiscountType>('flat');
  const [discountValue, setDiscountValue] = useState('0');
  const [orderStatus, setOrderStatus] = useState<OrderStatus>('Pending');
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod>('UPI');
  const [paymentStatus, setPaymentStatus] = useState<PaymentStatus>('Pending');
  const [shippingAddress, setShippingAddress] = useState('');
  const [notes, setNotes] = useState('');
  const [formError, setFormError] = useState('');
  const [saving, setSaving] = useState(false);
  const [statusBusy, setStatusBusy] = useState(false);
  const lastSignalRef = useRef(0);

  const productMap = useMemo(
    () => new Map(products.map((p) => [p.id, p])),
    [products]
  );

  const customerMap = useMemo(
    () => new Map(customers.map((c) => [c.id, c])),
    [customers]
  );

  const openCreateModal = () => {
    const firstCustomer = customers[0];
    const firstInStock = products.find((p) => p.stock > 0 && p.status === 'Active') || products[0];
    setEditingOrder(null);
    setCustomerId(firstCustomer?.id || '');
    setShippingAddress(firstCustomer?.address || '');
    setDraftItems(firstInStock && firstInStock.stock > 0 ? [{ productId: firstInStock.id, quantity: 1 }] : []);
    setDiscountType('flat');
    setDiscountValue('0');
    setOrderStatus('Pending');
    setPaymentMethod('UPI');
    setPaymentStatus('Pending');
    setNotes('');
    setFormError('');
    setModalOpen(true);
  };

  React.useEffect(() => {
    if (initialSelectedId) {
      setSelectedOrderId(initialSelectedId);
      onClearSignals();
    }
  }, [initialSelectedId, onClearSignals]);

  React.useEffect(() => {
    if (openNewSignal > 0 && openNewSignal !== lastSignalRef.current) {
      lastSignalRef.current = openNewSignal;
      openCreateModal();
    }
  });

  const openEditModal = (order: Order) => {
    setEditingOrder(order);
    setCustomerId(order.customerId);
    setShippingAddress(order.shippingAddress);
    setDraftItems(order.items.map((item) => ({ productId: item.productId, quantity: item.quantity })));
    setDiscountType(order.discountType);
    setDiscountValue(String(order.discountValue));
    setOrderStatus(order.status);
    setPaymentMethod(order.paymentMethod);
    setPaymentStatus('Pending');
    setNotes(order.notes);
    setFormError('');
    setModalOpen(true);
  };

  // Compute max available stock per product accounting for existing items when editing a deducted order
  const getMaxAllowedStock = (productId: string): number => {
    const prod = productMap.get(productId);
    const currentStock = prod?.stock ?? 0;
    if (editingOrder && editingOrder.stockDeducted) {
      const reservedQty = editingOrder.items
        .filter((i) => i.productId === productId)
        .reduce((s, i) => s + i.quantity, 0);
      return currentStock + reservedQty;
    }
    return currentStock;
  };

  const calculatedTotals = useMemo(() => {
    const subtotal = draftItems.reduce((sum, line) => {
      const prod = productMap.get(line.productId);
      if (!prod) return sum;
      const unit = getEffectivePrice(prod.price, prod.discountPrice);
      return sum + unit * line.quantity;
    }, 0);
    const rawDiscount = Math.max(0, Number(discountValue) || 0);
    const discountAmount =
      discountType === 'percent'
        ? Math.round((subtotal * Math.min(rawDiscount, 100)) / 100)
        : Math.min(Math.round(rawDiscount), subtotal);
    const finalAmount = Math.max(0, subtotal - discountAmount);
    return { subtotal, discountAmount, finalAmount };
  }, [draftItems, discountType, discountValue, productMap]);

  const filteredOrders = useMemo(() => {
    const q = search.trim().toLowerCase();
    return orders.filter((o) => {
      if (statusFilter !== 'all' && o.status !== statusFilter) return false;
      if (dateFrom) {
        const fromMs = new Date(dateFrom).setHours(0, 0, 0, 0);
        if (new Date(o.orderDate).getTime() < fromMs) return false;
      }
      if (dateTo) {
        const toMs = new Date(dateTo).setHours(23, 59, 59, 999);
        if (new Date(o.orderDate).getTime() > toMs) return false;
      }
      if (q) {
        return (
          o.orderNumber.toLowerCase().includes(q) ||
          o.customerName.toLowerCase().includes(q)
        );
      }
      return true;
    });
  }, [orders, search, statusFilter, dateFrom, dateTo]);

  const selectedOrder = useMemo(
    () => orders.find((o) => o.id === selectedOrderId) || null,
    [orders, selectedOrderId]
  );

  const canEditItems = (order: Order) =>
    order.status === 'Pending' || order.status === 'Confirmed';

  const handleAddLineItem = () => {
    const usedIds = new Set(draftItems.map((d) => d.productId));
    const nextProd = products.find((p) => !usedIds.has(p.id) && p.stock > 0) || products[0];
    if (!nextProd) return;
    setDraftItems((prev) => [...prev, { productId: nextProd.id, quantity: 1 }]);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError('');

    if (!customerId) {
      setFormError('Please select a customer.');
      return;
    }
    if (draftItems.length === 0) {
      setFormError('Add at least one product to the order.');
      return;
    }
    const totalsByProd = new Map<string, number>();
    for (const item of draftItems) {
      if (!item.productId || !Number.isInteger(item.quantity) || item.quantity < 1) {
        setFormError('Each line item must have a valid product and quantity of at least 1.');
        return;
      }
      totalsByProd.set(item.productId, (totalsByProd.get(item.productId) || 0) + item.quantity);
    }
    for (const [pid, qty] of totalsByProd.entries()) {
      const maxStock = getMaxAllowedStock(pid);
      if (qty > maxStock && orderStatus !== 'Cancelled') {
        const prodName = productMap.get(pid)?.name || 'product';
        setFormError(`Quantity for ${prodName} exceeds available inventory (${maxStock} left).`);
        return;
      }
    }

    const parsedDiscount = Math.max(0, Number(discountValue) || 0);
    if (discountType === 'percent' && parsedDiscount > 100) {
      setFormError('Percentage discount cannot exceed 100%.');
      return;
    }

    setSaving(true);
    try {
      if (editingOrder) {
        const allowItems = canEditItems(editingOrder);
        await api.orders.update(editingOrder.id, {
          customerId,
          ...(allowItems ? { items: draftItems } : {}),
          discountType,
          discountValue: parsedDiscount,
          status: orderStatus,
          paymentMethod,
          shippingAddress: shippingAddress.trim(),
          notes: notes.trim(),
        });
        onNotify('success', `Updated order ${editingOrder.orderNumber}.`);
      } else {
        const { order } = await api.orders.create({
          customerId,
          items: draftItems,
          discountType,
          discountValue: parsedDiscount,
          status: orderStatus,
          paymentMethod,
          paymentStatus,
          shippingAddress: shippingAddress.trim(),
          notes: notes.trim(),
        });
        onNotify('success', `Created order ${order.orderNumber}.`);
        setSelectedOrderId(order.id);
      }
      setModalOpen(false);
      await onChanged();
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Unable to save order.');
    } finally {
      setSaving(false);
    }
  };

  const handleAdvanceStatus = async (order: Order, nextStatus: OrderStatus) => {
    setStatusBusy(true);
    try {
      await api.orders.update(order.id, { status: nextStatus });
      onNotify(
        'success',
        `Order ${order.orderNumber} moved to ${nextStatus}${
          nextStatus === 'Confirmed' && !order.stockDeducted ? ' and inventory updated' : ''
        }.`
      );
      await onChanged();
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Could not update order status.');
    } finally {
      setStatusBusy(false);
    }
  };

  const confirmCancelOrder = async () => {
    if (!cancelTarget) return;
    setStatusBusy(true);
    try {
      await api.orders.update(cancelTarget.id, { status: 'Cancelled' });
      onNotify(
        'success',
        cancelTarget.stockDeducted
          ? `Order ${cancelTarget.orderNumber} cancelled and reserved stock restored.`
          : `Order ${cancelTarget.orderNumber} cancelled.`
      );
      setCancelTarget(null);
      await onChanged();
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Could not cancel order.');
    } finally {
      setStatusBusy(false);
    }
  };

  const confirmDeleteOrder = async () => {
    if (!deleteTarget) return;
    setStatusBusy(true);
    try {
      await api.orders.delete(deleteTarget.id);
      onNotify('success', `Deleted order ${deleteTarget.orderNumber}.`);
      if (selectedOrderId === deleteTarget.id) setSelectedOrderId(null);
      setDeleteTarget(null);
      await onChanged();
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Could not delete order.');
    } finally {
      setStatusBusy(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-slate-900 dark:text-white tracking-tight">
            Orders
          </h1>
          <p className="text-sm text-slate-500 dark:text-slate-400 mt-1">
            {orders.length} total orders · Stock deducts automatically upon confirmation.
          </p>
        </div>
        <button
          type="button"
          onClick={openCreateModal}
          className="inline-flex items-center justify-center gap-2 px-4 py-2 text-sm font-medium rounded-lg bg-[#6D5CE7] hover:bg-[#5B48D8] text-white transition-colors whitespace-nowrap shrink-0"
        >
          <Plus className="w-4 h-4" />
          <span>Create Order</span>
        </button>
      </div>

      {/* Filters */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4 space-y-3">
        <div className="flex flex-col lg:flex-row gap-3">
          <div className="relative flex-1">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search by Order ID or customer name…"
              className="w-full pl-9 pr-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-white placeholder:text-slate-400 focus:outline-none focus:bg-white dark:focus:bg-slate-900 focus:border-[#6D5CE7]"
            />
          </div>
          <div className="flex flex-wrap items-center gap-2.5">
            <input
              type="date"
              value={dateFrom}
              onChange={(e) => setDateFrom(e.target.value)}
              className="px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-700 dark:text-slate-200"
              aria-label="Filter from date"
            />
            <span className="text-xs text-slate-400">to</span>
            <input
              type="date"
              value={dateTo}
              onChange={(e) => setDateTo(e.target.value)}
              className="px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-700 dark:text-slate-200"
              aria-label="Filter to date"
            />
            {(dateFrom || dateTo || search || statusFilter !== 'all') && (
              <button
                type="button"
                onClick={() => {
                  setSearch('');
                  setDateFrom('');
                  setDateTo('');
                  setStatusFilter('all');
                }}
                className="px-2.5 py-2 text-xs font-medium text-[#6D5CE7] hover:underline whitespace-nowrap"
              >
                Clear
              </button>
            )}
          </div>
        </div>

        <div className="flex items-center gap-1.5 overflow-x-auto pb-0.5">
          {ALL_STATUSES.map((s) => {
            const count = s === 'all' ? orders.length : orders.filter((o) => o.status === s).length;
            const active = statusFilter === s;
            return (
              <button
                key={s}
                type="button"
                onClick={() => setStatusFilter(s)}
                className={`px-3 py-1.5 text-xs font-medium rounded-lg transition-colors whitespace-nowrap shrink-0 ${
                  active
                    ? 'bg-[#0D1B3E] text-white dark:bg-[#6D5CE7]'
                    : 'bg-slate-100 text-slate-600 hover:text-slate-900 dark:bg-slate-800 dark:text-slate-300 dark:hover:text-white'
                }`}
              >
                {s === 'all' ? 'All' : s}{' '}
                <span className="font-mono tabular-nums opacity-75">({count})</span>
              </button>
            );
          })}
        </div>
      </div>

      {/* Orders Table */}
      {filteredOrders.length === 0 ? (
        <EmptyState
          title="No orders found"
          description="Try clearing your filters or create a new customer order."
          actionLabel="Create Order"
          onAction={openCreateModal}
        />
      ) : (
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="text-left text-xs font-medium text-slate-500 dark:text-slate-400 border-b border-slate-100 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-800/40">
                  <th className="py-3 px-4">Order ID</th>
                  <th className="py-3 px-3">Customer</th>
                  <th className="py-3 px-3 hidden md:table-cell">Date</th>
                  <th className="py-3 px-3 hidden sm:table-cell">Items</th>
                  <th className="py-3 px-3 hidden lg:table-cell">Payment</th>
                  <th className="py-3 px-3">Status</th>
                  <th className="py-3 px-3 text-right">Final Amount</th>
                  <th className="py-3 px-4 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {filteredOrders.map((order) => (
                  <tr
                    key={order.id}
                    className="hover:bg-slate-50 dark:hover:bg-slate-800/40 transition-colors"
                  >
                    <td className="py-3 px-4">
                      <button
                        type="button"
                        onClick={() => setSelectedOrderId(order.id)}
                        className="font-mono text-xs font-semibold text-[#0D1B3E] dark:text-indigo-300 hover:underline whitespace-nowrap"
                      >
                        {order.orderNumber}
                      </button>
                    </td>
                    <td className="py-3 px-3 font-medium text-slate-900 dark:text-white truncate max-w-[180px]">
                      {order.customerName}
                    </td>
                    <td className="py-3 px-3 text-xs text-slate-500 whitespace-nowrap hidden md:table-cell">
                      {formatDate(order.orderDate)}
                    </td>
                    <td className="py-3 px-3 text-xs text-slate-600 dark:text-slate-300 tabular-nums hidden sm:table-cell whitespace-nowrap">
                      {order.items.reduce((s, i) => s + i.quantity, 0)} unit
                      {order.items.reduce((s, i) => s + i.quantity, 0) === 1 ? '' : 's'}
                    </td>
                    <td className="py-3 px-3 text-xs text-slate-600 dark:text-slate-300 hidden lg:table-cell whitespace-nowrap">
                      {order.paymentMethod}
                    </td>
                    <td className="py-3 px-3">
                      <StatusTag label={order.status} className={getOrderStatusClass(order.status)} />
                    </td>
                    <td className="py-3 px-3 text-right font-mono tabular-nums font-semibold text-slate-900 dark:text-white whitespace-nowrap">
                      {formatINR(order.finalAmount)}
                    </td>
                    <td className="py-3 px-4 text-right whitespace-nowrap">
                      <div className="inline-flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() => setSelectedOrderId(order.id)}
                          className="p-1.5 rounded-md text-slate-500 hover:text-slate-900 hover:bg-slate-100 dark:hover:text-white dark:hover:bg-slate-800"
                          aria-label={`View ${order.orderNumber}`}
                        >
                          <Eye className="w-4 h-4" />
                        </button>
                        {order.status !== 'Delivered' && order.status !== 'Cancelled' && (
                          <button
                            type="button"
                            onClick={() => openEditModal(order)}
                            className="p-1.5 rounded-md text-slate-500 hover:text-slate-900 hover:bg-slate-100 dark:hover:text-white dark:hover:bg-slate-800"
                            aria-label={`Edit ${order.orderNumber}`}
                          >
                            <Edit3 className="w-4 h-4" />
                          </button>
                        )}
                        {order.status !== 'Cancelled' && order.status !== 'Delivered' && (
                          <button
                            type="button"
                            onClick={() => setCancelTarget(order)}
                            className="p-1.5 rounded-md text-amber-600 hover:bg-amber-50 dark:text-amber-400 dark:hover:bg-amber-950/40"
                            aria-label={`Cancel ${order.orderNumber}`}
                          >
                            <Ban className="w-4 h-4" />
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => setDeleteTarget(order)}
                          className="p-1.5 rounded-md text-rose-500 hover:bg-rose-50 dark:hover:bg-rose-950/40"
                          aria-label={`Delete ${order.orderNumber}`}
                        >
                          <Trash2 className="w-4 h-4" />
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

      {/* Create / Edit Order Modal */}
      <ModalShell
        open={modalOpen}
        title={editingOrder ? `Edit ${editingOrder.orderNumber}` : 'Create New Order'}
        subtitle="Order totals recalculate automatically and stock availability is verified live."
        maxWidthClass="max-w-3xl"
        onClose={() => setModalOpen(false)}
      >
        <form onSubmit={handleSubmit} className="space-y-5" noValidate>
          {formError && (
            <div className="px-3.5 py-2.5 rounded-lg bg-rose-50 dark:bg-rose-950/50 border border-rose-200 dark:border-rose-900 text-sm text-rose-700 dark:text-rose-300">
              {formError}
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                Customer *
              </label>
              <select
                value={customerId}
                onChange={(e) => {
                  const id = e.target.value;
                  setCustomerId(id);
                  const cust = customerMap.get(id);
                  if (cust && !editingOrder) setShippingAddress(cust.address);
                }}
                className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-white"
              >
                {customers.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.fullName} ({c.city})
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                Order Status
              </label>
              <select
                value={orderStatus}
                onChange={(e) => setOrderStatus(e.target.value as OrderStatus)}
                className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-white"
              >
                {ORDER_STATUS_SEQUENCE.map((s) => (
                  <option key={s} value={s}>
                    {s}
                  </option>
                ))}
                {editingOrder && <option value="Cancelled">Cancelled</option>}
              </select>
            </div>
          </div>

          {/* Multi-Product Builder */}
          <div>
            <div className="flex items-center justify-between mb-2">
              <label className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                Order Line Items *
              </label>
              {(!editingOrder || canEditItems(editingOrder)) && (
                <button
                  type="button"
                  onClick={handleAddLineItem}
                  className="inline-flex items-center gap-1 text-xs font-medium text-[#6D5CE7] hover:underline"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>Add Product</span>
                </button>
              )}
            </div>

            {editingOrder && !canEditItems(editingOrder) && (
              <p className="text-xs text-amber-700 dark:text-amber-300 mb-2">
                Line items are locked once an order reaches {editingOrder.status}. You can still update status or notes.
              </p>
            )}

            <div className="space-y-2.5">
              {draftItems.map((line, index) => {
                const prod = productMap.get(line.productId);
                const maxStock = getMaxAllowedStock(line.productId);
                const unitPrice = prod ? getEffectivePrice(prod.price, prod.discountPrice) : 0;
                const locked = Boolean(editingOrder && !canEditItems(editingOrder));
                return (
                  <div
                    key={`${index}-${line.productId}`}
                    className="grid grid-cols-12 gap-2.5 items-center p-3 rounded-lg bg-slate-50 dark:bg-slate-800/50 border border-slate-200 dark:border-slate-700"
                  >
                    <div className="col-span-12 sm:col-span-6">
                      <select
                        disabled={locked}
                        value={line.productId}
                        onChange={(e) => {
                          const newId = e.target.value;
                          setDraftItems((prev) =>
                            prev.map((item, i) =>
                              i === index ? { productId: newId, quantity: 1 } : item
                            )
                          );
                        }}
                        className="w-full px-2.5 py-1.5 text-sm rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-white disabled:opacity-60"
                      >
                        {products.map((p) => (
                          <option key={p.id} value={p.id} disabled={p.stock === 0 && getMaxAllowedStock(p.id) === 0}>
                            {p.name} — {formatINR(getEffectivePrice(p.price, p.discountPrice))} (Stock: {getMaxAllowedStock(p.id)})
                          </option>
                        ))}
                      </select>
                    </div>
                    <div className="col-span-4 sm:col-span-2">
                      <input
                        disabled={locked}
                        type="number"
                        min={1}
                        max={Math.max(1, maxStock)}
                        value={line.quantity}
                        onChange={(e) => {
                          const val = Math.max(1, parseInt(e.target.value, 10) || 1);
                          setDraftItems((prev) =>
                            prev.map((item, i) => (i === index ? { ...item, quantity: val } : item))
                          );
                        }}
                        className="w-full px-2.5 py-1.5 text-sm font-mono tabular-nums rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-white disabled:opacity-60"
                        aria-label="Quantity"
                      />
                    </div>
                    <div className="col-span-6 sm:col-span-3 text-right">
                      <p className="text-sm font-mono tabular-nums font-semibold text-slate-900 dark:text-white">
                        {formatINR(unitPrice * line.quantity)}
                      </p>
                      <p className="text-[11px] text-slate-500">
                        {maxStock} available
                      </p>
                    </div>
                    <div className="col-span-2 sm:col-span-1 flex justify-end">
                      {!locked && (
                        <button
                          type="button"
                          onClick={() =>
                            setDraftItems((prev) => prev.filter((_, i) => i !== index))
                          }
                          className="p-1 text-slate-400 hover:text-rose-600"
                          aria-label="Remove item"
                        >
                          <X className="w-4 h-4" />
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                Discount Type
              </label>
              <select
                value={discountType}
                onChange={(e) => setDiscountType(e.target.value as DiscountType)}
                className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-white"
              >
                <option value="flat">Flat Amount (₹)</option>
                <option value="percent">Percentage (%)</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                Discount Value
              </label>
              <input
                type="number"
                min={0}
                max={discountType === 'percent' ? 100 : undefined}
                value={discountValue}
                onChange={(e) => setDiscountValue(e.target.value)}
                className="w-full px-3 py-2 text-sm font-mono tabular-nums rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-white"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                Payment Method (Simulated)
              </label>
              <select
                value={paymentMethod}
                onChange={(e) => setPaymentMethod(e.target.value as PaymentMethod)}
                className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-white"
              >
                {PAYMENT_METHODS.map((m) => (
                  <option key={m} value={m}>
                    {m}
                  </option>
                ))}
              </select>
            </div>
          </div>

          {!editingOrder && (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                  Initial Payment Status
                </label>
                <select
                  value={paymentStatus}
                  onChange={(e) => setPaymentStatus(e.target.value as PaymentStatus)}
                  className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-white"
                >
                  <option value="Pending">Pending</option>
                  <option value="Paid">Paid (Simulated)</option>
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                  Shipping Address
                </label>
                <input
                  type="text"
                  value={shippingAddress}
                  onChange={(e) => setShippingAddress(e.target.value)}
                  className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-white"
                />
              </div>
            </div>
          )}

          <div>
            <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
              Order Notes
            </label>
            <input
              type="text"
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="Delivery instructions or internal remarks…"
              className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-white"
            />
          </div>

          {/* Live Summary */}
          <div className="p-4 rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 space-y-1.5 text-sm">
            <div className="flex justify-between text-slate-600 dark:text-slate-300">
              <span>Subtotal</span>
              <span className="font-mono tabular-nums">{formatINR(calculatedTotals.subtotal)}</span>
            </div>
            <div className="flex justify-between text-slate-600 dark:text-slate-300">
              <span>Discount</span>
              <span className="font-mono tabular-nums text-emerald-600 dark:text-emerald-400">
                −{formatINR(calculatedTotals.discountAmount)}
              </span>
            </div>
            <div className="flex justify-between font-bold text-base text-slate-900 dark:text-white pt-2 border-t border-slate-200 dark:border-slate-700">
              <span>Final Amount</span>
              <span className="font-mono tabular-nums">{formatINR(calculatedTotals.finalAmount)}</span>
            </div>
          </div>

          <div className="pt-2 flex items-center justify-end gap-3">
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
              {saving ? 'Saving…' : editingOrder ? 'Save Order' : 'Place Order'}
            </button>
          </div>
        </form>
      </ModalShell>

      {/* Order Detail Drawer + Tracking Timeline */}
      <DrawerShell
        open={Boolean(selectedOrder)}
        title={selectedOrder ? `Order ${selectedOrder.orderNumber}` : ''}
        subtitle={
          selectedOrder
            ? `${selectedOrder.customerName} · ${formatDateTime(selectedOrder.orderDate)}`
            : ''
        }
        onClose={() => setSelectedOrderId(null)}
      >
        {selectedOrder && (() => {
          const nextStatus = getNextOrderStatus(selectedOrder.status);
          const currentIdx = ORDER_STATUS_SEQUENCE.indexOf(selectedOrder.status);
          return (
            <div className="space-y-6">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <StatusTag
                  label={selectedOrder.status}
                  className={getOrderStatusClass(selectedOrder.status)}
                />
                <div className="flex items-center gap-2">
                  {nextStatus && (
                    <button
                      type="button"
                      disabled={statusBusy}
                      onClick={() => handleAdvanceStatus(selectedOrder, nextStatus)}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg bg-[#6D5CE7] hover:bg-[#5B48D8] text-white disabled:opacity-60"
                    >
                      <span>Mark {nextStatus}</span>
                      <ArrowRight className="w-3.5 h-3.5" />
                    </button>
                  )}
                  {selectedOrder.status !== 'Delivered' && selectedOrder.status !== 'Cancelled' && (
                    <button
                      type="button"
                      onClick={() => openEditModal(selectedOrder)}
                      className="px-3 py-1.5 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800"
                    >
                      Edit
                    </button>
                  )}
                </div>
              </div>

              {/* Visual Tracking Stepper */}
              <div className="p-4 rounded-xl bg-slate-50 dark:bg-slate-800/50 border border-slate-200 dark:border-slate-700">
                <h3 className="text-xs font-semibold text-slate-700 dark:text-slate-300 mb-4">
                  Order Tracking Timeline
                </h3>
                {selectedOrder.status === 'Cancelled' ? (
                  <p className="text-sm text-rose-600 dark:text-rose-400 font-medium">
                    This order was cancelled. Reserved inventory has been restored.
                  </p>
                ) : (
                  <div className="flex items-center justify-between gap-1 mb-5">
                    {ORDER_STATUS_SEQUENCE.map((step, idx) => {
                      const done = idx <= currentIdx;
                      return (
                        <div key={step} className="flex-1 flex flex-col items-center text-center">
                          <div
                            className={`w-6 h-6 rounded-full flex items-center justify-center text-[10px] font-bold ${
                              done
                                ? 'bg-[#6D5CE7] text-white'
                                : 'bg-slate-200 dark:bg-slate-700 text-slate-500'
                            }`}
                          >
                            {done ? <CheckCircle2 className="w-3.5 h-3.5" /> : idx + 1}
                          </div>
                          <span
                            className={`text-[10px] mt-1.5 font-medium truncate max-w-full ${
                              done ? 'text-slate-900 dark:text-white' : 'text-slate-400'
                            }`}
                          >
                            {step}
                          </span>
                        </div>
                      );
                    })}
                  </div>
                )}

                <div className="space-y-3 border-t border-slate-200 dark:border-slate-700 pt-3">
                  {selectedOrder.timeline.map((event, i) => (
                    <div key={i} className="flex items-start justify-between gap-3 text-xs">
                      <div>
                        <p className="font-semibold text-slate-900 dark:text-white">{event.status}</p>
                        <p className="text-slate-500 dark:text-slate-400">{event.note}</p>
                      </div>
                      <span className="text-[11px] font-mono text-slate-400 whitespace-nowrap">
                        {formatDate(event.timestamp)}
                      </span>
                    </div>
                  ))}
                </div>
              </div>

              {/* Items */}
              <div>
                <h3 className="text-sm font-semibold text-slate-900 dark:text-white mb-2.5">
                  Items Ordered
                </h3>
                <div className="border border-slate-200 dark:border-slate-800 rounded-xl divide-y divide-slate-100 dark:divide-slate-800">
                  {selectedOrder.items.map((item) => (
                    <div
                      key={item.productId}
                      className="px-4 py-3 flex items-center justify-between gap-3 text-sm"
                    >
                      <div className="min-w-0">
                        <p className="font-medium text-slate-900 dark:text-white truncate">
                          {item.productName}
                        </p>
                        <p className="text-xs text-slate-500 font-mono">
                          {item.sku} · {item.quantity} × {formatINR(item.unitPrice)}
                        </p>
                      </div>
                      <span className="font-mono tabular-nums font-semibold text-slate-900 dark:text-white shrink-0">
                        {formatINR(item.lineTotal)}
                      </span>
                    </div>
                  ))}
                </div>
              </div>

              {/* Totals & Details */}
              <div className="space-y-2 text-sm border-t border-slate-200 dark:border-slate-800 pt-4">
                <div className="flex justify-between text-slate-600 dark:text-slate-400">
                  <span>Subtotal</span>
                  <span className="font-mono tabular-nums">{formatINR(selectedOrder.subtotal)}</span>
                </div>
                <div className="flex justify-between text-slate-600 dark:text-slate-400">
                  <span>
                    Discount (
                    {selectedOrder.discountType === 'percent'
                      ? `${selectedOrder.discountValue}%`
                      : 'Flat'}
                    )
                  </span>
                  <span className="font-mono tabular-nums text-emerald-600 dark:text-emerald-400">
                    −{formatINR(selectedOrder.discountAmount)}
                  </span>
                </div>
                <div className="flex justify-between text-base font-bold text-slate-900 dark:text-white pt-2 border-t border-slate-100 dark:border-slate-800">
                  <span>Final Amount</span>
                  <span className="font-mono tabular-nums">
                    {formatINR(selectedOrder.finalAmount)}
                  </span>
                </div>
              </div>

              <div className="text-xs text-slate-600 dark:text-slate-300 space-y-1.5 border-t border-slate-200 dark:border-slate-800 pt-4">
                <p>
                  <strong>Payment Method:</strong> {selectedOrder.paymentMethod} (Simulated)
                </p>
                <p>
                  <strong>Inventory Reserved:</strong> {selectedOrder.stockDeducted ? 'Yes' : 'Not yet'}
                </p>
                <p>
                  <strong>Shipping Address:</strong> {selectedOrder.shippingAddress}
                </p>
                {selectedOrder.notes && (
                  <p>
                    <strong>Notes:</strong> {selectedOrder.notes}
                  </p>
                )}
              </div>

              {selectedOrder.status !== 'Cancelled' && selectedOrder.status !== 'Delivered' && (
                <button
                  type="button"
                  onClick={() => setCancelTarget(selectedOrder)}
                  className="w-full py-2 text-sm font-medium rounded-lg border border-rose-200 dark:border-rose-900 text-rose-600 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/40"
                >
                  Cancel Order
                </button>
              )}
            </div>
          );
        })()}
      </DrawerShell>

      <ConfirmDialog
        open={Boolean(cancelTarget)}
        title="Cancel Order"
        message={
          cancelTarget
            ? `Cancel order ${cancelTarget.orderNumber}?${
                cancelTarget.stockDeducted
                  ? ' Reserved inventory will automatically be restored to stock.'
                  : ''
              }`
            : ''
        }
        confirmLabel="Cancel Order"
        busy={statusBusy}
        onConfirm={confirmCancelOrder}
        onCancel={() => setCancelTarget(null)}
      />

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        title="Delete Order"
        message={
          deleteTarget
            ? `Permanently delete order ${deleteTarget.orderNumber} and its linked payment record?`
            : ''
        }
        confirmLabel="Delete Order"
        busy={statusBusy}
        onConfirm={confirmDeleteOrder}
        onCancel={() => setDeleteTarget(null)}
      />
    </div>
  );
}
