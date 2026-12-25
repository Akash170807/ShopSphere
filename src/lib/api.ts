import type {
  AdminUser,
  Category,
  Customer,
  DiscountType,
  Order,
  OrderStatus,
  Payment,
  PaymentMethod,
  PaymentStatus,
  Product,
  ProductStatus,
  StockHistoryEntry,
  StoreBootstrapData,
} from '../types.ts';

// Token stays strictly in JS memory (never written to localStorage/sessionStorage).
let memoryToken: string | null = null;

export function setAuthToken(token: string | null): void {
  memoryToken = token;
}

class ApiError extends Error {
  status: number;
  constructor(message: string, status: number) {
    super(message);
    this.status = status;
  }
}

async function request<T>(path: string, options: RequestInit = {}): Promise<T> {
  const headers: Record<string, string> = {
    'X-Requested-With': 'ShopSphere',
    ...(options.headers as Record<string, string> | undefined),
  };
  if (options.body && !headers['Content-Type']) {
    headers['Content-Type'] = 'application/json';
  }
  if (memoryToken) {
    headers.Authorization = `Bearer ${memoryToken}`;
  }

  const response = await fetch(path, {
    ...options,
    headers,
    credentials: 'include',
  });

  if (response.status === 204) {
    return undefined as T;
  }

  let data: unknown = null;
  const contentType = response.headers.get('content-type') || '';
  if (contentType.includes('application/json')) {
    data = await response.json();
  }

  if (!response.ok) {
    const message =
      data && typeof data === 'object' && 'error' in data && typeof (data as { error: unknown }).error === 'string'
        ? (data as { error: string }).error
        : `Request failed (${response.status}).`;
    throw new ApiError(message, response.status);
  }

  return data as T;
}

export const api = {
  auth: {
    status: () => request<{ hasAdmin: boolean; adminCount: number }>('/api/auth/status'),
    me: () => request<{ user: AdminUser }>('/api/auth/me'),
    updateProfile: async (payload: { name: string; avatarUrl: string }) => {
      const res = await request<{ user: AdminUser }>('/api/auth/profile', {
        method: 'PUT',
        body: JSON.stringify(payload),
      });
      return res.user;
    },
    register: async (payload: {
      name: string;
      email: string;
      password: string;
      role?: 'Administrator' | 'Store Manager';
    }) => {
      const res = await request<{ user: AdminUser; token: string }>('/api/auth/register', {
        method: 'POST',
        body: JSON.stringify(payload),
      });
      setAuthToken(res.token);
      return res.user;
    },
    login: async (payload: { email: string; password: string }) => {
      const res = await request<{ user: AdminUser; token: string }>('/api/auth/login', {
        method: 'POST',
        body: JSON.stringify(payload),
      });
      setAuthToken(res.token);
      return res.user;
    },
    logout: async () => {
      try {
        await request<{ ok: boolean }>('/api/auth/logout', { method: 'POST' });
      } finally {
        setAuthToken(null);
      }
    },
  },

  bootstrap: () => request<StoreBootstrapData>('/api/bootstrap'),

  resetSampleData: () =>
    request<StoreBootstrapData>('/api/admin/reset-sample-data', { method: 'POST' }),

  uploadImage: (dataUrl: string) =>
    request<{ url: string }>('/api/uploads', {
      method: 'POST',
      body: JSON.stringify({ dataUrl }),
    }),

  categories: {
    create: (payload: { name: string; description: string; colorHex: string }) =>
      request<Category>('/api/categories', { method: 'POST', body: JSON.stringify(payload) }),
    update: (id: string, payload: { name: string; description: string; colorHex: string }) =>
      request<Category>(`/api/categories/${id}`, { method: 'PUT', body: JSON.stringify(payload) }),
    delete: (id: string) => request<{ ok: boolean }>(`/api/categories/${id}`, { method: 'DELETE' }),
  },

  products: {
    create: (payload: {
      sku: string;
      name: string;
      categoryId: string;
      brand: string;
      description: string;
      price: number;
      discountPrice: number | null;
      stock: number;
      lowStockThreshold: number;
      status: ProductStatus;
      imageUrl: string;
    }) => request<Product>('/api/products', { method: 'POST', body: JSON.stringify(payload) }),
    update: (
      id: string,
      payload: {
        sku: string;
        name: string;
        categoryId: string;
        brand: string;
        description: string;
        price: number;
        discountPrice: number | null;
        stock: number;
        lowStockThreshold: number;
        status: ProductStatus;
        imageUrl: string;
      }
    ) => request<Product>(`/api/products/${id}`, { method: 'PUT', body: JSON.stringify(payload) }),
    delete: (id: string) => request<{ ok: boolean }>(`/api/products/${id}`, { method: 'DELETE' }),
  },

  customers: {
    create: (payload: {
      fullName: string;
      email: string;
      phone: string;
      city: string;
      state: string;
      address: string;
      isFictional: boolean;
    }) => request<Customer>('/api/customers', { method: 'POST', body: JSON.stringify(payload) }),
    update: (
      id: string,
      payload: {
        fullName: string;
        email: string;
        phone: string;
        city: string;
        state: string;
        address: string;
        isFictional: boolean;
      }
    ) => request<Customer>(`/api/customers/${id}`, { method: 'PUT', body: JSON.stringify(payload) }),
    delete: (id: string) => request<{ ok: boolean }>(`/api/customers/${id}`, { method: 'DELETE' }),
  },

  orders: {
    create: (payload: {
      customerId: string;
      items: Array<{ productId: string; quantity: number }>;
      discountType: DiscountType;
      discountValue: number;
      status: OrderStatus;
      paymentMethod: PaymentMethod;
      paymentStatus: PaymentStatus;
      shippingAddress?: string;
      notes: string;
    }) =>
      request<{ order: Order; payment: Payment }>('/api/orders', {
        method: 'POST',
        body: JSON.stringify(payload),
      }),
    update: (
      id: string,
      payload: {
        customerId?: string;
        items?: Array<{ productId: string; quantity: number }>;
        discountType?: DiscountType;
        discountValue?: number;
        status?: OrderStatus;
        paymentMethod?: PaymentMethod;
        shippingAddress?: string;
        notes?: string;
      }
    ) =>
      request<{ order: Order; payment: Payment | null }>(`/api/orders/${id}`, {
        method: 'PUT',
        body: JSON.stringify(payload),
      }),
    delete: (id: string) => request<{ ok: boolean }>(`/api/orders/${id}`, { method: 'DELETE' }),
  },

  inventory: {
    adjust: (payload: {
      productId: string;
      mode: 'set' | 'delta';
      value: number;
      type: 'restock' | 'adjustment' | 'damage';
      reason: string;
    }) =>
      request<{ product: Product; historyEntry: StockHistoryEntry }>('/api/inventory/adjust', {
        method: 'POST',
        body: JSON.stringify(payload),
      }),
  },

  payments: {
    create: (payload: {
      orderId: string;
      method: PaymentMethod;
      status: PaymentStatus;
      referenceNote: string;
    }) => request<Payment>('/api/payments', { method: 'POST', body: JSON.stringify(payload) }),
    update: (
      id: string,
      payload: {
        method?: PaymentMethod;
        status?: PaymentStatus;
        referenceNote?: string;
      }
    ) => request<Payment>(`/api/payments/${id}`, { method: 'PUT', body: JSON.stringify(payload) }),
    delete: (id: string) => request<{ ok: boolean }>(`/api/payments/${id}`, { method: 'DELETE' }),
  },
};

export { ApiError };
