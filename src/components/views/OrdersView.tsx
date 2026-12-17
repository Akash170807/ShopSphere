import React, { useEffect, useMemo, useState } from 'react';
import {
  Ban,
  CheckCircle2,
  Clock,
  Edit3,
  Eye,
  Minus,
  Package,
  Plus,
  Search,
  Trash2,
  Truck,
} from 'lucide-react';
import { useStore } from '../../context/StoreContext';
import {
  createOrderWithInventoryAndPayment,
  removeOrder,
  updateOrderDetailsAndStatus,
} from '../../services/storeService';
import type {
  Order,
  OrderItem,
  OrderStatus,
  PaymentMethod,
  PaymentStatus,
  Product,
} from '../../types';
import { formatDateShort, formatDateTime, formatINR } from '../../utils/formatters';
import { ConfirmDialog, Modal } from '../ui/Modal';

const ORDER_STATUSES: OrderStatus[] = [
  'Pending',
  'Confirmed',
  'Processing',
  'Shipped',
  'Delivered',
  'Cancelled',
];

const PAYMENT_METHODS: PaymentMethod[] = [
  'UPI',
  'Cash on Delivery',
  'Credit Card',
  'Debit Card',
  'Net Banking',
];

const PAYMENT_STATUSES: PaymentStatus[] = ['Paid', 'Pending', 'Refunded', 'Failed'];

const TIMELINE_FLOW: OrderStatus[] = [
  'Pending',
  'Confirmed',
  'Processing',
  'Shipped',
  'Delivered',
];

export function OrdersView({ initialSearch = '' }: { initialSearch?: string }) {
  const { user, orders, customers, products, payments, pushToast } = useStore();
  const [search, setSearch] = useState(initialSearch);
  const [statusFilter, setStatusFilter] = useState<string>('ALL');
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');

  const [formOpen, setFormOpen] = useState(false);
  const [editingOrder, setEditingOrder] = useState<Order | null>(null);
  const [viewingOrder, setViewingOrder] = useState<Order | null>(null);
  const [cancellingOrder, setCancellingOrder] = useState<Order | null>(null);
  const [deletingOrder, setDeletingOrder] = useState<Order | null>(null);

  // Order Builder State
  const [orderNumber, setOrderNumber] = useState('');
  const [customerId, setCustomerId] = useState('');
  const [items, setItems] = useState<OrderItem[]>([]);
  const [selectedProdId, setSelectedProdId] = useState('');
  const [discountAmount, setDiscountAmount] = useState('0');
  const [orderStatus, setOrderStatus] = useState<OrderStatus>('Confirmed');
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod>('UPI');
  const [paymentStatus, setPaymentStatus] = useState<PaymentStatus>('Paid');
  const [orderDate, setOrderDate] = useState(new Date().toISOString().slice(0, 10));
  const [notes, setNotes] = useState('');
  const [formError, setFormError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (initialSearch) setSearch(initialSearch);
  }, [initialSearch]);

  const productsMap = useMemo(() => {
    const map = new Map<string, Product>();
    for (const p of products) map.set(p.id, p);
    return map;
  }, [products]);

  const paymentsByOrderId = useMemo(() => {
    const map = new Map<string, (typeof payments)[number]>();
    for (const pay of payments) map.set(pay.orderId, pay);
    return map;
  }, [payments]);

  const filteredOrders = useMemo(() => {
    const q = search.trim().toLowerCase();
    return orders.filter((o) => {
      if (statusFilter !== 'ALL' && o.status !== statusFilter) return false;
      if (dateFrom && o.orderDate.slice(0, 10) < dateFrom) return false;
      if (dateTo && o.orderDate.slice(0, 10) > dateTo) return false;
      if (!q) return true;
      return (
        o.orderNumber.toLowerCase().includes(q) ||
        o.customerName.toLowerCase().includes(q) ||
        o.customerCity.toLowerCase().includes(q)
      );
    });
  }, [orders, search, statusFilter, dateFrom, dateTo]);

  const subtotal = useMemo(
    () => items.reduce((sum, item) => sum + item.lineTotal, 0),
    [items]
  );
  const numericDiscount = Math.min(Math.max(0, Number(discountAmount) || 0), subtotal);
  const finalAmount = Math.max(0, subtotal - numericDiscount);

  const openNewOrder = () => {
    const nextNum = 1001 + orders.length + Math.floor(Math.random() * 50);
    setEditingOrder(null);
    setOrderNumber(`ORD-2026-${nextNum}`);
    setCustomerId(customers[0]?.id || '');
    setItems([]);
    setSelectedProdId(products.find((p) => p.stock > 0 && p.status === 'Active')?.id || '');
    setDiscountAmount('0');
    setOrderStatus('Confirmed');
    setPaymentMethod('UPI');
    setPaymentStatus('Paid');
    setOrderDate(new Date().toISOString().slice(0, 10));
    setNotes('');
    setFormError(null);
    setFormOpen(true);
  };

  const openEditOrder = (order: Order) => {
    setEditingOrder(order);
    setOrderNumber(order.orderNumber);
    setCustomerId(order.customerId);
    setItems(order.items.map((i) => ({ ...i })));
    setSelectedProdId(products.find((p) => p.stock > 0)?.id || '');
    setDiscountAmount(String(order.discountAmount));
    setOrderStatus(order.status);
    setPaymentMethod(order.paymentMethod);
    setPaymentStatus(order.paymentStatus);
    setOrderDate(order.orderDate.slice(0, 10));
    setNotes(order.notes);
    setFormError(null);
    setFormOpen(true);
  };

  const getMaxAllowedForProduct = (productId: string): number => {
    const prod = productsMap.get(productId);
    if (!prod) return 0;
    const previouslyReserved =
      editingOrder && editingOrder.stockDeducted
        ? editingOrder.items.find((i) => i.productId === productId)?.quantity || 0
        : 0;
    return prod.stock + previouslyReserved;
  };

  const handleAddItem = () => {
    setFormError(null);
    if (!selectedProdId) return;
    const prod = productsMap.get(selectedProdId);
    if (!prod) return;

    const maxAllowed = getMaxAllowedForProduct(prod.id);
    const existing = items.find((i) => i.productId === prod.id);
    const nextQty = (existing?.quantity || 0) + 1;

    if (nextQty > maxAllowed) {
      setFormError(
        `Cannot exceed available inventory for ${prod.name} (${maxAllowed} units available).`
      );
      return;
    }

    const unitPrice = prod.discountPrice > 0 ? prod.discountPrice : prod.price;
    if (existing) {
      setItems((prev) =>
        prev.map((i) =>
          i.productId === prod.id
            ? { ...i, quantity: nextQty, lineTotal: nextQty * i.unitPrice }
            : i
        )
      );
    } else {
      setItems((prev) => [
        ...prev,
        {
          productId: prod.id,
          productName: prod.name,
          sku: prod.sku,
          quantity: 1,
          unitPrice,
          lineTotal: unitPrice,
        },
      ]);
    }
  };

  const updateItemQty = (productId: string, delta: number) => {
    setFormError(null);
    const current = items.find((i) => i.productId === productId);
    if (!current) return;
    const nextQty = current.quantity + delta;
    if (nextQty <= 0) {
      setItems((prev) => prev.filter((i) => i.productId !== productId));
      return;
    }
    const maxAllowed = getMaxAllowedForProduct(productId);
    if (nextQty > maxAllowed) {
      setFormError(
        `Insufficient stock for ${current.productName}: maximum ${maxAllowed} units.`
      );
      return;
    }
    setItems((prev) =>
      prev.map((i) =>
        i.productId === productId
          ? { ...i, quantity: nextQty, lineTotal: nextQty * i.unitPrice }
          : i
      )
    );
  };

  const handleSaveOrder = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user) return;
    setFormError(null);

    if (!customerId) {
      setFormError('Please select a customer.');
      return;
    }
    if (items.length === 0) {
      setFormError('Add at least one product to this order.');
      return;
    }
    const customer = customers.find((c) => c.id === customerId);
    if (!customer) {
      setFormError('Selected customer was not found.');
      return;
    }

    setSaving(true);
    try {
      if (editingOrder) {
        await updateOrderDetailsAndStatus({
          storeId: user.uid,
          existingOrder: editingOrder,
          newStatus: orderStatus,
          newPaymentMethod: paymentMethod,
          newPaymentStatus: paymentStatus,
          newDiscountAmount: numericDiscount,
          newItems: items,
          newNotes: notes,
          linkedPayment: paymentsByOrderId.get(editingOrder.id),
          productsMap,
        });
        pushToast({
          type: 'success',
          title: 'Order updated',
          description: `${editingOrder.orderNumber} updated and inventory synced.`,
        });
      } else {
        await createOrderWithInventoryAndPayment({
          storeId: user.uid,
          orderNumber,
          customer,
          items,
          discountAmount: numericDiscount,
          status: orderStatus,
          paymentMethod,
          paymentStatus,
          orderDate,
          notes,
          productsMap,
        });
        pushToast({
          type: 'success',
          title: 'Order created',
          description: `${orderNumber} placed for ${customer.fullName}.`,
        });
      }
      setFormOpen(false);
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Unable to save order.');
    } finally {
      setSaving(false);
    }
  };

  const handleConfirmCancelOrder = async () => {
    if (!user || !cancellingOrder) return;
    setSaving(true);
    try {
      await updateOrderDetailsAndStatus({
        storeId: user.uid,
        existingOrder: cancellingOrder,
        newStatus: 'Cancelled',
        newPaymentMethod: cancellingOrder.paymentMethod,
        newPaymentStatus:
          cancellingOrder.paymentStatus === 'Paid' ? 'Refunded' : 'Failed',
        newDiscountAmount: cancellingOrder.discountAmount,
        newItems: cancellingOrder.items,
        newNotes: cancellingOrder.notes,
        linkedPayment: paymentsByOrderId.get(cancellingOrder.id),
        productsMap,
      });
      pushToast({
        type: 'info',
        title: 'Order cancelled',
        description: `${cancellingOrder.orderNumber} cancelled and reserved stock restored.`,
      });
      setCancellingOrder(null);
    } catch (err) {
      pushToast({
        type: 'error',
        title: 'Cancel failed',
        description: err instanceof Error ? err.message : 'Could not cancel order.',
      });
    } finally {
      setSaving(false);
    }
  };

  const handleDeleteOrder = async () => {
    if (!user || !deletingOrder) return;
    setSaving(true);
    try {
      await removeOrder(
        user.uid,
        deletingOrder.id,
        paymentsByOrderId.get(deletingOrder.id)?.id
      );
      pushToast({
        type: 'success',
        title: 'Order deleted',
        description: `${deletingOrder.orderNumber} removed.`,
      });
      setDeletingOrder(null);
    } catch (err) {
      pushToast({
        type: 'error',
        title: 'Delete failed',
        description: err instanceof Error ? err.message : 'Unable to delete order.',
      });
    } finally {
      setSaving(false);
    }
  };

  const isOrderEditable = (o: Order) =>
    o.status !== 'Delivered' && o.status !== 'Cancelled';

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-slate-900 dark:text-slate-100">
            Order Management
          </h1>
          <p className="text-sm text-slate-500 dark:text-slate-400 mt-0.5">
            Create multi-item orders, calculate totals, track delivery stages, and sync inventory
          </p>
        </div>

        <button
          type="button"
          onClick={openNewOrder}
          className="inline-flex items-center gap-2 px-4 py-2.5 rounded-lg bg-[#0F1E3D] dark:bg-violet-600 text-white text-xs font-semibold hover:opacity-95 transition-opacity self-start whitespace-nowrap shrink-0"
        >
          <Plus className="w-4 h-4" />
          <span>Create Order</span>
        </button>
      </div>

      {/* Filters */}
      <div className="p-4 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 flex flex-col xl:flex-row xl:items-center justify-between gap-3">
        <div className="relative flex-1 max-w-sm">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search Order ID or Customer Name..."
            className="w-full pl-9 pr-3 py-2 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-violet-500"
          />
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            aria-label="Filter by order status"
            className="px-3 py-2 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-700 dark:text-slate-200"
          >
            <option value="ALL">All Statuses</option>
            {ORDER_STATUSES.map((st) => (
              <option key={st} value={st}>
                {st}
              </option>
            ))}
          </select>

          <div className="flex items-center gap-1.5 text-xs text-slate-500">
            <input
              type="date"
              value={dateFrom}
              onChange={(e) => setDateFrom(e.target.value)}
              aria-label="From date"
              className="px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-700 dark:text-slate-200"
            />
            <span>to</span>
            <input
              type="date"
              value={dateTo}
              onChange={(e) => setDateTo(e.target.value)}
              aria-label="To date"
              className="px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-700 dark:text-slate-200"
            />
            {(dateFrom || dateTo || statusFilter !== 'ALL' || search) && (
              <button
                type="button"
                onClick={() => {
                  setSearch('');
                  setStatusFilter('ALL');
                  setDateFrom('');
                  setDateTo('');
                }}
                className="px-2.5 py-1.5 text-xs font-medium text-violet-700 dark:text-violet-400 hover:underline"
              >
                Reset
              </button>
            )}
          </div>
        </div>
      </div>

      {/* Orders Table */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-slate-200 dark:border-slate-800 text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                <th className="py-3 px-6">Order ID</th>
                <th className="py-3 px-4">Customer</th>
                <th className="py-3 px-4">Date</th>
                <th className="py-3 px-4">Items</th>
                <th className="py-3 px-4">Payment</th>
                <th className="py-3 px-4">Status</th>
                <th className="py-3 px-4 text-right">Final Total</th>
                <th className="py-3 px-6 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800 text-xs">
              {filteredOrders.map((ord) => {
                const totalQty = ord.items.reduce((sum, i) => sum + i.quantity, 0);
                const editable = isOrderEditable(ord);

                return (
                  <tr key={ord.id} className="hover:bg-slate-50 dark:hover:bg-slate-800/50">
                    <td className="py-3 px-6 font-mono font-semibold text-[#0F1E3D] dark:text-violet-300 whitespace-nowrap">
                      {ord.orderNumber}
                    </td>
                    <td className="py-3 px-4">
                      <p className="font-semibold text-slate-900 dark:text-slate-100">
                        {ord.customerName}
                      </p>
                      <p className="text-[11px] text-slate-500">{ord.customerCity}</p>
                    </td>
                    <td className="py-3 px-4 tabular-nums text-slate-500 whitespace-nowrap">
                      {formatDateShort(ord.orderDate)}
                    </td>
                    <td className="py-3 px-4 font-mono tabular-nums text-slate-700 dark:text-slate-300 whitespace-nowrap">
                      {totalQty} {totalQty === 1 ? 'unit' : 'units'}
                    </td>
                    <td className="py-3 px-4 whitespace-nowrap">
                      <p className="text-slate-700 dark:text-slate-300">{ord.paymentMethod}</p>
                      <p className="text-[11px] text-slate-500">{ord.paymentStatus}</p>
                    </td>
                    <td className="py-3 px-4 font-semibold whitespace-nowrap">
                      <span
                        className={
                          ord.status === 'Delivered'
                            ? 'text-emerald-700 dark:text-emerald-400'
                            : ord.status === 'Cancelled'
                            ? 'text-rose-600 dark:text-rose-400'
                            : ord.status === 'Pending'
                            ? 'text-amber-700 dark:text-amber-400'
                            : 'text-violet-700 dark:text-violet-400'
                        }
                      >
                        {ord.status}
                      </span>
                    </td>
                    <td className="py-3 px-4 text-right font-mono font-bold tabular-nums text-slate-900 dark:text-slate-100 whitespace-nowrap">
                      {formatINR(ord.finalAmount)}
                    </td>
                    <td className="py-3 px-6 text-right whitespace-nowrap">
                      <div className="inline-flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => setViewingOrder(ord)}
                          aria-label={`View ${ord.orderNumber}`}
                          className="p-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800"
                        >
                          <Eye className="w-3.5 h-3.5" />
                        </button>
                        {editable && (
                          <>
                            <button
                              type="button"
                              onClick={() => openEditOrder(ord)}
                              aria-label={`Edit ${ord.orderNumber}`}
                              className="p-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800"
                            >
                              <Edit3 className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => setCancellingOrder(ord)}
                              aria-label={`Cancel ${ord.orderNumber}`}
                              className="p-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-amber-700 dark:text-amber-400 hover:bg-amber-50 dark:hover:bg-amber-950/40"
                            >
                              <Ban className="w-3.5 h-3.5" />
                            </button>
                          </>
                        )}
                        <button
                          type="button"
                          onClick={() => setDeletingOrder(ord)}
                          aria-label={`Delete ${ord.orderNumber}`}
                          className="p-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-rose-600 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/40"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </td>
                  </tr>
                );
              })}
              {filteredOrders.length === 0 && (
                <tr>
                  <td colSpan={8} className="py-10 text-center text-xs text-slate-500">
                    No orders match your filters.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Create / Edit Order Modal */}
      <Modal
        open={formOpen}
        onClose={() => setFormOpen(false)}
        title={editingOrder ? `Edit Order ${editingOrder.orderNumber}` : 'Create New Order'}
        subtitle="Inventory validates automatically and deducts when order is confirmed"
        size="lg"
      >
        <form onSubmit={handleSaveOrder} className="space-y-5">
          {formError && (
            <div className="p-3 rounded-lg bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800 text-xs text-rose-700 dark:text-rose-300">
              {formError}
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                Order ID
              </label>
              <input
                type="text"
                readOnly
                value={orderNumber}
                className="w-full px-3 py-2 text-sm font-mono rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-700 dark:text-slate-300"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                Customer *
              </label>
              <select
                value={customerId}
                disabled={Boolean(editingOrder)}
                onChange={(e) => setCustomerId(e.target.value)}
                className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 disabled:opacity-60"
              >
                <option value="">Select customer</option>
                {customers.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.fullName} ({c.city})
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                Order Date
              </label>
              <input
                type="date"
                value={orderDate}
                disabled={Boolean(editingOrder)}
                onChange={(e) => setOrderDate(e.target.value)}
                className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 disabled:opacity-60"
              />
            </div>
          </div>

          {/* Add Products */}
          <div className="p-4 rounded-xl border border-slate-200 dark:border-slate-800 space-y-3">
            <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300">
              Add Products to Order
            </label>
            <div className="flex flex-col sm:flex-row gap-2.5">
              <select
                value={selectedProdId}
                onChange={(e) => setSelectedProdId(e.target.value)}
                className="flex-1 px-3 py-2 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100"
              >
                <option value="">Select a product...</option>
                {products.map((p) => {
                  const unitPrice = p.discountPrice > 0 ? p.discountPrice : p.price;
                  const maxStock = getMaxAllowedForProduct(p.id);
                  return (
                    <option key={p.id} value={p.id} disabled={maxStock === 0}>
                      {p.name} · {formatINR(unitPrice)} ({maxStock} in stock)
                    </option>
                  );
                })}
              </select>
              <button
                type="button"
                onClick={handleAddItem}
                className="inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-lg bg-[#0F1E3D] dark:bg-violet-600 text-white text-xs font-semibold whitespace-nowrap shrink-0"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>Add Item</span>
              </button>
            </div>

            {items.length > 0 ? (
              <div className="divide-y divide-slate-100 dark:divide-slate-800 border-t border-slate-100 dark:border-slate-800 pt-2">
                {items.map((item) => (
                  <div
                    key={item.productId}
                    className="py-2.5 flex flex-wrap items-center justify-between gap-3 text-xs"
                  >
                    <div className="min-w-0 flex-1">
                      <p className="font-semibold text-slate-900 dark:text-slate-100 truncate">
                        {item.productName}
                      </p>
                      <p className="font-mono text-[11px] text-slate-500">
                        {item.sku} · {formatINR(item.unitPrice)} each
                      </p>
                    </div>
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => updateItemQty(item.productId, -1)}
                        aria-label="Decrease quantity"
                        className="p-1.5 rounded-md border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800"
                      >
                        <Minus className="w-3.5 h-3.5" />
                      </button>
                      <span className="w-8 text-center font-mono font-semibold tabular-nums">
                        {item.quantity}
                      </span>
                      <button
                        type="button"
                        onClick={() => updateItemQty(item.productId, 1)}
                        aria-label="Increase quantity"
                        className="p-1.5 rounded-md border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800"
                      >
                        <Plus className="w-3.5 h-3.5" />
                      </button>
                    </div>
                    <span className="w-24 text-right font-mono font-semibold tabular-nums text-slate-900 dark:text-slate-100">
                      {formatINR(item.lineTotal)}
                    </span>
                  </div>
                ))}
              </div>
            ) : (
              <p className="text-xs text-slate-500 pt-2">
                No products added yet. Select a product above and click Add Item.
              </p>
            )}
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                Order Status
              </label>
              <select
                value={orderStatus}
                onChange={(e) => setOrderStatus(e.target.value as OrderStatus)}
                className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100"
              >
                {ORDER_STATUSES.map((st) => (
                  <option key={st} value={st}>
                    {st}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                Payment Method
              </label>
              <select
                value={paymentMethod}
                onChange={(e) => setPaymentMethod(e.target.value as PaymentMethod)}
                className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100"
              >
                {PAYMENT_METHODS.map((pm) => (
                  <option key={pm} value={pm}>
                    {pm}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                Payment Status
              </label>
              <select
                value={paymentStatus}
                onChange={(e) => setPaymentStatus(e.target.value as PaymentStatus)}
                className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100"
              >
                {PAYMENT_STATUSES.map((ps) => (
                  <option key={ps} value={ps}>
                    {ps}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                Discount Amount (₹)
              </label>
              <input
                type="number"
                min={0}
                max={subtotal}
                value={discountAmount}
                onChange={(e) => setDiscountAmount(e.target.value)}
                className="w-full px-3 py-2 text-sm font-mono tabular-nums rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
              Order Notes
            </label>
            <input
              type="text"
              maxLength={400}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="Delivery instructions or order remarks..."
              className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100"
            />
          </div>

          {/* Totals Summary */}
          <div className="p-4 rounded-xl bg-slate-50 dark:bg-slate-800/70 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="text-xs text-slate-600 dark:text-slate-300 space-y-0.5">
              <p>
                Subtotal:{' '}
                <span className="font-mono font-semibold tabular-nums">
                  {formatINR(subtotal)}
                </span>{' '}
                · Discount:{' '}
                <span className="font-mono font-semibold tabular-nums text-violet-700 dark:text-violet-300">
                  -{formatINR(numericDiscount)}
                </span>
              </p>
              <p className="text-[11px] text-slate-500">
                {orderStatus !== 'Pending' && orderStatus !== 'Cancelled'
                  ? 'Stock will be reserved & deducted upon saving.'
                  : 'Stock remains unreserved while Pending or Cancelled.'}
              </p>
            </div>
            <div className="text-right">
              <p className="text-[11px] text-slate-500">Final Payable Amount</p>
              <p className="text-xl font-bold font-mono tabular-nums text-[#0F1E3D] dark:text-white">
                {formatINR(finalAmount)}
              </p>
            </div>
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
              className="px-5 py-2 text-sm font-semibold rounded-lg bg-[#0F1E3D] dark:bg-violet-600 text-white hover:opacity-95 disabled:opacity-60"
            >
              {saving
                ? 'Processing...'
                : editingOrder
                ? 'Save Order Changes'
                : 'Place Order'}
            </button>
          </div>
        </form>
      </Modal>

      {/* Order Details + Tracking Timeline Modal */}
      <Modal
        open={Boolean(viewingOrder)}
        onClose={() => setViewingOrder(null)}
        title={viewingOrder ? `Order ${viewingOrder.orderNumber}` : 'Order Details'}
        subtitle={
          viewingOrder
            ? `${viewingOrder.customerName} (${viewingOrder.customerCity}) · Placed ${formatDateShort(
                viewingOrder.orderDate
              )}`
            : ''
        }
        size="lg"
      >
        {viewingOrder && (
          <div className="space-y-6">
            {/* Tracking Stepper */}
            <div className="p-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/50">
              <p className="text-xs font-semibold text-slate-700 dark:text-slate-300 mb-4">
                Order Tracking Progress
              </p>
              {viewingOrder.status === 'Cancelled' ? (
                <div className="flex items-center gap-2.5 text-rose-600 dark:text-rose-400 text-sm font-semibold">
                  <Ban className="w-5 h-5" />
                  <span>Order Cancelled</span>
                </div>
              ) : (
                <div className="grid grid-cols-5 gap-2">
                  {TIMELINE_FLOW.map((stage, idx) => {
                    const currentIdx = TIMELINE_FLOW.indexOf(viewingOrder.status);
                    const reached = idx <= currentIdx;
                    return (
                      <div key={stage} className="flex flex-col items-center text-center gap-1.5">
                        <div
                          className={`w-8 h-8 rounded-full flex items-center justify-center text-xs font-semibold ${
                            reached
                              ? 'bg-[#0F1E3D] dark:bg-violet-600 text-white'
                              : 'bg-slate-200 dark:bg-slate-800 text-slate-500'
                          }`}
                        >
                          {stage === 'Pending' && <Clock className="w-4 h-4" />}
                          {stage === 'Confirmed' && <CheckCircle2 className="w-4 h-4" />}
                          {stage === 'Processing' && <Package className="w-4 h-4" />}
                          {stage === 'Shipped' && <Truck className="w-4 h-4" />}
                          {stage === 'Delivered' && <CheckCircle2 className="w-4 h-4" />}
                        </div>
                        <span
                          className={`text-[11px] font-medium ${
                            reached
                              ? 'text-slate-900 dark:text-slate-100'
                              : 'text-slate-400'
                          }`}
                        >
                          {stage}
                        </span>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>

            {/* Line Items */}
            <div className="border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-800/60 text-slate-500">
                    <th className="py-2.5 px-4">Product</th>
                    <th className="py-2.5 px-4 text-right">Qty</th>
                    <th className="py-2.5 px-4 text-right">Unit Price</th>
                    <th className="py-2.5 px-4 text-right">Line Total</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {viewingOrder.items.map((item) => (
                    <tr key={item.productId}>
                      <td className="py-2.5 px-4">
                        <p className="font-semibold text-slate-900 dark:text-slate-100">
                          {item.productName}
                        </p>
                        <p className="font-mono text-[11px] text-slate-500">{item.sku}</p>
                      </td>
                      <td className="py-2.5 px-4 text-right font-mono tabular-nums">
                        {item.quantity}
                      </td>
                      <td className="py-2.5 px-4 text-right font-mono tabular-nums">
                        {formatINR(item.unitPrice)}
                      </td>
                      <td className="py-2.5 px-4 text-right font-mono font-semibold tabular-nums">
                        {formatINR(item.lineTotal)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
              <div className="p-4 bg-slate-50 dark:bg-slate-800/40 border-t border-slate-200 dark:border-slate-800 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs">
                <div className="space-y-0.5 text-slate-600 dark:text-slate-300">
                  <p>
                    Payment: <strong>{viewingOrder.paymentMethod}</strong> ({viewingOrder.paymentStatus})
                  </p>
                  {viewingOrder.notes && <p>Notes: {viewingOrder.notes}</p>}
                </div>
                <div className="text-right space-y-0.5 font-mono tabular-nums">
                  <p className="text-slate-500">Subtotal: {formatINR(viewingOrder.subtotal)}</p>
                  <p className="text-violet-700 dark:text-violet-300">
                    Discount: -{formatINR(viewingOrder.discountAmount)}
                  </p>
                  <p className="text-base font-bold text-slate-900 dark:text-slate-100">
                    Total: {formatINR(viewingOrder.finalAmount)}
                  </p>
                </div>
              </div>
            </div>

            {/* Event Log */}
            <div>
              <h3 className="text-xs font-semibold text-slate-700 dark:text-slate-300 mb-2">
                Timeline History
              </h3>
              <div className="space-y-2">
                {viewingOrder.timeline.map((evt, idx) => (
                  <div
                    key={`${evt.status}_${idx}`}
                    className="flex items-start justify-between gap-3 px-3.5 py-2.5 rounded-lg bg-slate-50 dark:bg-slate-800/50 text-xs"
                  >
                    <div>
                      <span className="font-semibold text-slate-900 dark:text-slate-100">
                        {evt.status}
                      </span>
                      <p className="text-slate-600 dark:text-slate-400 mt-0.5">{evt.note}</p>
                    </div>
                    <span className="font-mono text-[11px] text-slate-500 whitespace-nowrap tabular-nums">
                      {formatDateTime(evt.timestamp)}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          </div>
        )}
      </Modal>

      <ConfirmDialog
        open={Boolean(cancellingOrder)}
        onClose={() => setCancellingOrder(null)}
        onConfirm={handleConfirmCancelOrder}
        loading={saving}
        title="Cancel Order"
        message={`Cancel order ${cancellingOrder?.orderNumber} for ${cancellingOrder?.customerName}? Any reserved product stock will be automatically restored.`}
        confirmLabel="Cancel Order"
      />

      <ConfirmDialog
        open={Boolean(deletingOrder)}
        onClose={() => setDeletingOrder(null)}
        onConfirm={handleDeleteOrder}
        loading={saving}
        title="Delete Order Record"
        message={`Permanently delete order ${deletingOrder?.orderNumber} and its linked payment record?`}
        confirmLabel="Delete Order"
      />
    </div>
  );
}
