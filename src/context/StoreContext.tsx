import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
} from 'react';
import {
  fetchAuthStatus,
  fetchStoreSnapshot,
  loginAdminRequest,
  logoutAdminRequest,
  registerAdminRequest,
  registerSnapshotListener,
  setApiAuthToken,
  type StoreSnapshot,
} from '../services/storeService';
import type {
  AdminUser,
  Category,
  Customer,
  Order,
  Payment,
  Product,
  StockLog,
  ToastMessage,
} from '../types';

interface StoreContextValue {
  user: AdminUser | null;
  authReady: boolean;
  hasAdminAccount: boolean;
  dataLoading: boolean;
  seedingError: string | null;
  theme: 'light' | 'dark';
  toggleTheme: () => void;
  categories: Category[];
  products: Product[];
  customers: Customer[];
  orders: Order[];
  payments: Payment[];
  stockLogs: StockLog[];
  toasts: ToastMessage[];
  pushToast: (toast: Omit<ToastMessage, 'id'>) => void;
  dismissToast: (id: string) => void;
  loginWithEmail: (email: string, password: string) => Promise<void>;
  registerAdmin: (fullName: string, email: string, password: string) => Promise<void>;
  logout: () => Promise<void>;
}

const StoreContext = createContext<StoreContextValue | null>(null);

export function StoreProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<AdminUser | null>(null);
  const [token, setToken] = useState<string | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [hasAdminAccount, setHasAdminAccount] = useState(true);
  const [dataLoading, setDataLoading] = useState(false);
  const [seedingError, setSeedingError] = useState<string | null>(null);

  const [theme, setTheme] = useState<'light' | 'dark'>(() => {
    const saved = localStorage.getItem('shopsphere_theme');
    return saved === 'dark' ? 'dark' : 'light';
  });

  const [categories, setCategories] = useState<Category[]>([]);
  const [products, setProducts] = useState<Product[]>([]);
  const [customers, setCustomers] = useState<Customer[]>([]);
  const [orders, setOrders] = useState<Order[]>([]);
  const [payments, setPayments] = useState<Payment[]>([]);
  const [stockLogs, setStockLogs] = useState<StockLog[]>([]);
  const [toasts, setToasts] = useState<ToastMessage[]>([]);

  const applySnapshot = useCallback((snapshot: StoreSnapshot) => {
    setCategories(snapshot.categories);
    setProducts(snapshot.products);
    setCustomers(snapshot.customers);
    setOrders(snapshot.orders);
    setPayments(snapshot.payments);
    setStockLogs(snapshot.stockLogs);
  }, []);

  useEffect(() => {
    registerSnapshotListener(applySnapshot);
    return () => registerSnapshotListener(null);
  }, [applySnapshot]);

  useEffect(() => {
    const root = document.documentElement;
    if (theme === 'dark') {
      root.classList.add('dark');
    } else {
      root.classList.remove('dark');
    }
    localStorage.setItem('shopsphere_theme', theme);
  }, [theme]);

  const toggleTheme = useCallback(() => {
    setTheme((prev) => (prev === 'light' ? 'dark' : 'light'));
  }, []);

  const pushToast = useCallback((toast: Omit<ToastMessage, 'id'>) => {
    const id = `toast_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
    setToasts((prev) => [...prev.slice(-3), { ...toast, id }]);
    window.setTimeout(() => {
      setToasts((prev) => prev.filter((item) => item.id !== id));
    }, 4200);
  }, []);

  const dismissToast = useCallback((id: string) => {
    setToasts((prev) => prev.filter((item) => item.id !== id));
  }, []);

  useEffect(() => {
    let active = true;
    fetchAuthStatus()
      .then((res) => {
        if (active) setHasAdminAccount(res.hasAdmin);
      })
      .catch(() => {
        if (active) setHasAdminAccount(false);
      })
      .finally(() => {
        if (active) setAuthReady(true);
      });
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    setApiAuthToken(token);
    if (!token || !user) {
      setCategories([]);
      setProducts([]);
      setCustomers([]);
      setOrders([]);
      setPayments([]);
      setStockLogs([]);
      setDataLoading(false);
      return;
    }

    let cancelled = false;
    setDataLoading(true);
    setSeedingError(null);
    fetchStoreSnapshot()
      .then((snapshot) => {
        if (!cancelled) {
          applySnapshot(snapshot);
        }
      })
      .catch((err) => {
        if (!cancelled) {
          setSeedingError(
            err instanceof Error ? err.message : 'Failed to load store data.'
          );
        }
      })
      .finally(() => {
        if (!cancelled) setDataLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [token, user, applySnapshot]);

  const loginWithEmail = useCallback(async (email: string, password: string) => {
    const res = await loginAdminRequest({ email, password });
    setApiAuthToken(res.token);
    setToken(res.token);
    setUser(res.user);
    setHasAdminAccount(true);
  }, []);

  const registerAdmin = useCallback(
    async (fullName: string, email: string, password: string) => {
      const res = await registerAdminRequest({ fullName, email, password });
      setApiAuthToken(res.token);
      setToken(res.token);
      setUser(res.user);
      setHasAdminAccount(true);
    },
    []
  );

  const logout = useCallback(async () => {
    try {
      await logoutAdminRequest();
    } catch {
      // Clear client session regardless
    }
    setApiAuthToken(null);
    setToken(null);
    setUser(null);
  }, []);

  const value = useMemo<StoreContextValue>(
    () => ({
      user,
      authReady,
      hasAdminAccount,
      dataLoading,
      seedingError,
      theme,
      toggleTheme,
      categories,
      products,
      customers,
      orders,
      payments,
      stockLogs,
      toasts,
      pushToast,
      dismissToast,
      loginWithEmail,
      registerAdmin,
      logout,
    }),
    [
      user,
      authReady,
      hasAdminAccount,
      dataLoading,
      seedingError,
      theme,
      toggleTheme,
      categories,
      products,
      customers,
      orders,
      payments,
      stockLogs,
      toasts,
      pushToast,
      dismissToast,
      loginWithEmail,
      registerAdmin,
      logout,
    ]
  );

  return <StoreContext.Provider value={value}>{children}</StoreContext.Provider>;
}

export function useStore(): StoreContextValue {
  const ctx = useContext(StoreContext);
  if (!ctx) {
    throw new Error('useStore must be used inside StoreProvider.');
  }
  return ctx;
}
