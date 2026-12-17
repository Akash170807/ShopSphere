import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import {
  createUserWithEmailAndPassword,
  GoogleAuthProvider,
  onAuthStateChanged,
  reload,
  sendEmailVerification,
  signInWithEmailAndPassword,
  signInWithPopup,
  signOut,
  updateProfile,
  type User,
} from 'firebase/auth';
import {
  collection,
  limit,
  onSnapshot,
  query,
  where,
} from 'firebase/firestore';
import { auth, db, handleFirestoreError, OperationType } from '../lib/firebase';
import { ensureAdminAndSeedWorkspace } from '../services/storeService';
import type {
  Category,
  Customer,
  Order,
  Payment,
  Product,
  StockLog,
  ToastMessage,
} from '../types';

interface StoreContextValue {
  user: User | null;
  authReady: boolean;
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
  loginWithGoogle: () => Promise<void>;
  loginWithEmail: (email: string, password: string) => Promise<void>;
  registerAdmin: (fullName: string, email: string, password: string) => Promise<void>;
  resendVerificationEmail: () => Promise<void>;
  refreshAuthUser: () => Promise<void>;
  logout: () => Promise<void>;
}

const StoreContext = createContext<StoreContextValue | null>(null);

export function StoreProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [dataLoading, setDataLoading] = useState(true);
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

  const seededUidRef = useRef<string | null>(null);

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
    const unsubscribe = onAuthStateChanged(auth, (firebaseUser) => {
      setUser(firebaseUser);
      setAuthReady(true);
      if (!firebaseUser) {
        seededUidRef.current = null;
        setCategories([]);
        setProducts([]);
        setCustomers([]);
        setOrders([]);
        setPayments([]);
        setStockLogs([]);
        setDataLoading(false);
      }
    });
    return unsubscribe;
  }, []);

  const uid = user?.uid ?? null;
  const isVerified = Boolean(user?.emailVerified);

  useEffect(() => {
    if (!authReady || !uid || !isVerified) {
      if (authReady && (!uid || !isVerified)) {
        setDataLoading(false);
      }
      return;
    }

    let cancelled = false;
    setDataLoading(true);
    setSeedingError(null);

    const runInit = async () => {
      if (seededUidRef.current !== uid) {
        seededUidRef.current = uid;
        try {
          await ensureAdminAndSeedWorkspace({
            uid,
            email: user?.email || 'admin@shopsphere.local',
            fullName: user?.displayName || user?.email?.split('@')[0] || 'Store Admin',
            photoURL: user?.photoURL,
          });
        } catch (err) {
          if (!cancelled) {
            setSeedingError(err instanceof Error ? err.message : 'Failed to initialize store data.');
          }
        }
      }
    };

    runInit();

    const catPath = `stores/${uid}/categories`;
    const prodPath = `stores/${uid}/products`;
    const custPath = `stores/${uid}/customers`;
    const ordPath = `stores/${uid}/orders`;
    const payPath = `stores/${uid}/payments`;
    const logPath = `stores/${uid}/stockLogs`;

    const unsubCats = onSnapshot(
      query(collection(db, 'stores', uid, 'categories'), where('ownerId', '==', uid), limit(100)),
      (snap) => {
        if (!cancelled) {
          setCategories(snap.docs.map((d) => d.data() as Category));
        }
      },
      (error) => handleFirestoreError(error, OperationType.LIST, catPath)
    );

    const unsubProds = onSnapshot(
      query(collection(db, 'stores', uid, 'products'), where('ownerId', '==', uid), limit(250)),
      (snap) => {
        if (!cancelled) {
          setProducts(snap.docs.map((d) => d.data() as Product));
          setDataLoading(false);
        }
      },
      (error) => handleFirestoreError(error, OperationType.LIST, prodPath)
    );

    const unsubCusts = onSnapshot(
      query(collection(db, 'stores', uid, 'customers'), where('ownerId', '==', uid), limit(250)),
      (snap) => {
        if (!cancelled) {
          setCustomers(snap.docs.map((d) => d.data() as Customer));
        }
      },
      (error) => handleFirestoreError(error, OperationType.LIST, custPath)
    );

    const unsubOrds = onSnapshot(
      query(collection(db, 'stores', uid, 'orders'), where('ownerId', '==', uid), limit(250)),
      (snap) => {
        if (!cancelled) {
          const list = snap.docs.map((d) => d.data() as Order);
          list.sort((a, b) => b.orderDate.localeCompare(a.orderDate));
          setOrders(list);
        }
      },
      (error) => handleFirestoreError(error, OperationType.LIST, ordPath)
    );

    const unsubPays = onSnapshot(
      query(collection(db, 'stores', uid, 'payments'), where('ownerId', '==', uid), limit(250)),
      (snap) => {
        if (!cancelled) {
          const list = snap.docs.map((d) => d.data() as Payment);
          list.sort((a, b) => b.paymentDate.localeCompare(a.paymentDate));
          setPayments(list);
        }
      },
      (error) => handleFirestoreError(error, OperationType.LIST, payPath)
    );

    const unsubLogs = onSnapshot(
      query(collection(db, 'stores', uid, 'stockLogs'), where('ownerId', '==', uid), limit(200)),
      (snap) => {
        if (!cancelled) {
          const list = snap.docs.map((d) => d.data() as StockLog);
          list.sort((a, b) => b.loggedAt.localeCompare(a.loggedAt));
          setStockLogs(list);
        }
      },
      (error) => handleFirestoreError(error, OperationType.LIST, logPath)
    );

    return () => {
      cancelled = true;
      unsubCats();
      unsubProds();
      unsubCusts();
      unsubOrds();
      unsubPays();
      unsubLogs();
    };
  }, [authReady, uid, isVerified, user?.email, user?.displayName, user?.photoURL]);

  const loginWithGoogle = useCallback(async () => {
    const provider = new GoogleAuthProvider();
    await signInWithPopup(auth, provider);
  }, []);

  const loginWithEmail = useCallback(async (email: string, password: string) => {
    await signInWithEmailAndPassword(auth, email.trim(), password);
  }, []);

  const registerAdmin = useCallback(async (fullName: string, email: string, password: string) => {
    const cred = await createUserWithEmailAndPassword(auth, email.trim(), password);
    await updateProfile(cred.user, { displayName: fullName.trim() });
    await sendEmailVerification(cred.user);
    setUser({ ...cred.user });
  }, []);

  const resendVerificationEmail = useCallback(async () => {
    if (auth.currentUser) {
      await sendEmailVerification(auth.currentUser);
      pushToast({
        type: 'info',
        title: 'Verification email sent',
        description: `Check ${auth.currentUser.email} to verify your admin account.`,
      });
    }
  }, [pushToast]);

  const refreshAuthUser = useCallback(async () => {
    if (auth.currentUser) {
      await reload(auth.currentUser);
      setUser(auth.currentUser ? ({ ...auth.currentUser } as User) : null);
    }
  }, []);

  const logout = useCallback(async () => {
    await signOut(auth);
  }, []);

  const value = useMemo<StoreContextValue>(
    () => ({
      user,
      authReady,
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
      loginWithGoogle,
      loginWithEmail,
      registerAdmin,
      resendVerificationEmail,
      refreshAuthUser,
      logout,
    }),
    [
      user,
      authReady,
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
      loginWithGoogle,
      loginWithEmail,
      registerAdmin,
      resendVerificationEmail,
      refreshAuthUser,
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
