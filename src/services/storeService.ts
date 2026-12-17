import type {
  AdminUser,
  Category,
  Customer,
  Order,
  OrderItem,
  OrderStatus,
  Payment,
  PaymentMethod,
  PaymentStatus,
  Product,
  StockLog,
} from '../types';

export interface StoreSnapshot {
  categories: Category[];
  products: Product[];
  customers: Customer[];
  orders: Order[];
  payments: Payment[];
  stockLogs: StockLog[];
}

let inMemoryAuthToken: string | null = null;
let snapshotListener: ((snapshot: StoreSnapshot) => void) | null = null;

export function setApiAuthToken(token: string | null): void {
  inMemoryAuthToken = token;
}

export function registerSnapshotListener(
  listener: ((snapshot: StoreSnapshot) => void) | null
): void {
  snapshotListener = listener;
}

async function apiRequest<T>(
  url: string,
  options: RequestInit = {}
): Promise<T> {
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    ...((options.headers as Record<string, string>) || {}),
  };
  if (inMemoryAuthToken) {
    headers.Authorization = `Bearer ${inMemoryAuthToken}`;
  }

  const res = await fetch(url, {
    ...options,
    headers,
  });

  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(data?.error || `Request failed with status ${res.status}`);
  }
  if (data?.snapshot && snapshotListener) {
    snapshotListener(data.snapshot as StoreSnapshot);
  }
  return data as T;
}

export async function fetchAuthStatus(): Promise<{ hasAdmin: boolean }> {
  return apiRequest<{ hasAdmin: boolean }>('/api/auth/status');
}

export async function registerAdminRequest(params: {
  fullName: string;
  email: string;
  password: string;
}): Promise<{ token: string; user: AdminUser }> {
  return apiRequest<{ token: string; user: AdminUser }>('/api/auth/register', {
    method: 'POST',
    body: JSON.stringify(params),
  });
}

export async function loginAdminRequest(params: {
  email: string;
  password: string;
}): Promise<{ token: string; user: AdminUser }> {
  return apiRequest<{ token: string; user: AdminUser }>('/api/auth/login', {
    method: 'POST',
    body: JSON.stringify(params),
  });
}

export async function logoutAdminRequest(): Promise<void> {
  await apiRequest('/api/auth/logout', { method: 'POST' });
}

export async function fetchStoreSnapshot(): Promise<StoreSnapshot> {
  return apiRequest<StoreSnapshot>('/api/store/snapshot');
}

export async function saveCategory(
  _storeId: string,
  data: Omit<Category, 'id' | 'ownerId' | 'createdAt' | 'updatedAt'>,
  existingId?: string
): Promise<string> {
  if (existingId) {
    const res = await apiRequest<{ item: Category }>(`/api/categories/${existingId}`, {
      method: 'PUT',
      body: JSON.stringify(data),
    });
    return res.item.id;
  }
  const res = await apiRequest<{ item: Category }>('/api/categories', {
    method: 'POST',
    body: JSON.stringify(data),
  });
  return res.item.id;
}

export async function removeCategory(
  _storeId: string,
  categoryId: string
): Promise<void> {
  await apiRequest(`/api/categories/${categoryId}`, { method: 'DELETE' });
}

export async function saveProduct(
  _storeId: string,
  data: Omit<Product, 'id' | 'ownerId' | 'createdAt' | 'updatedAt'>,
  existingProduct?: Product
): Promise<string> {
  if (existingProduct) {
    const res = await apiRequest<{ item: Product }>(`/api/products/${existingProduct.id}`, {
      method: 'PUT',
      body: JSON.stringify(data),
    });
    return res.item.id;
  }
  const res = await apiRequest<{ item: Product }>('/api/products', {
    method: 'POST',
    body: JSON.stringify(data),
  });
  return res.item.id;
}

export async function adjustProductStock(
  _storeId: string,
  product: Product,
  newStock: number,
  reason: string
): Promise<void> {
  await apiRequest(`/api/products/${product.id}/stock`, {
    method: 'POST',
    body: JSON.stringify({ newStock, reason }),
  });
}

export async function removeProduct(
  _storeId: string,
  productId: string
): Promise<void> {
  await apiRequest(`/api/products/${productId}`, { method: 'DELETE' });
}

export async function saveCustomer(
  _storeId: string,
  data: Omit<Customer, 'id' | 'ownerId' | 'customerCode' | 'createdAt' | 'updatedAt'>,
  existingCustomer?: Customer,
  _nextCode?: string
): Promise<string> {
  if (existingCustomer) {
    const res = await apiRequest<{ item: Customer }>(`/api/customers/${existingCustomer.id}`, {
      method: 'PUT',
      body: JSON.stringify(data),
    });
    return res.item.id;
  }
  const res = await apiRequest<{ item: Customer }>('/api/customers', {
    method: 'POST',
    body: JSON.stringify(data),
  });
  return res.item.id;
}

export async function removeCustomer(
  _storeId: string,
  customerId: string
): Promise<void> {
  await apiRequest(`/api/customers/${customerId}`, { method: 'DELETE' });
}

export async function createOrderWithInventoryAndPayment(params: {
  storeId: string;
  orderNumber: string;
  customer: Customer;
  items: OrderItem[];
  discountAmount: number;
  status: OrderStatus;
  paymentMethod: PaymentMethod;
  paymentStatus: PaymentStatus;
  orderDate: string;
  notes: string;
  productsMap: Map<string, Product>;
}): Promise<string> {
  const res = await apiRequest<{ item: Order }>('/api/orders', {
    method: 'POST',
    body: JSON.stringify({
      orderNumber: params.orderNumber,
      customerId: params.customer.id,
      items: params.items,
      discountAmount: params.discountAmount,
      status: params.status,
      paymentMethod: params.paymentMethod,
      paymentStatus: params.paymentStatus,
      orderDate: params.orderDate,
      notes: params.notes,
    }),
  });
  return res.item.id;
}

export async function updateOrderDetailsAndStatus(params: {
  storeId: string;
  existingOrder: Order;
  newStatus: OrderStatus;
  newPaymentMethod: PaymentMethod;
  newPaymentStatus: PaymentStatus;
  newDiscountAmount: number;
  newItems: OrderItem[];
  newNotes: string;
  linkedPayment?: Payment;
  productsMap: Map<string, Product>;
}): Promise<void> {
  await apiRequest(`/api/orders/${params.existingOrder.id}`, {
    method: 'PUT',
    body: JSON.stringify({
      status: params.newStatus,
      paymentMethod: params.newPaymentMethod,
      paymentStatus: params.newPaymentStatus,
      discountAmount: params.newDiscountAmount,
      items: params.newItems,
      notes: params.newNotes,
    }),
  });
}

export async function removeOrder(
  _storeId: string,
  orderId: string,
  _linkedPaymentId?: string
): Promise<void> {
  await apiRequest(`/api/orders/${orderId}`, { method: 'DELETE' });
}

export async function updatePaymentRecord(
  _storeId: string,
  payment: Payment,
  updates: { method: PaymentMethod; status: PaymentStatus; referenceNote: string }
): Promise<void> {
  await apiRequest(`/api/payments/${payment.id}`, {
    method: 'PUT',
    body: JSON.stringify(updates),
  });
}
