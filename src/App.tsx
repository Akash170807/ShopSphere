/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useCallback, useEffect, useState } from 'react';
import { api } from './lib/api.ts';
import type { AdminUser, AppSection, StoreBootstrapData } from './types.ts';
import { AuthView } from './components/AuthView.tsx';
import { AppShell } from './components/AppShell.tsx';
import { DashboardView } from './components/DashboardView.tsx';
import { ProductsView } from './components/ProductsView.tsx';
import { CategoriesView } from './components/CategoriesView.tsx';
import { CustomersView } from './components/CustomersView.tsx';
import { OrdersView } from './components/OrdersView.tsx';
import { InventoryView } from './components/InventoryView.tsx';
import { PaymentsView } from './components/PaymentsView.tsx';
import { ReportsView } from './components/ReportsView.tsx';
import {
  ConfirmDialog,
  LoadingDashboardSkeleton,
  ToastContainer,
  type ToastItem,
} from './components/ui/Primitives.tsx';

const THEME_STORAGE_KEY = 'shopsphere-theme';

function readInitialTheme(): 'light' | 'dark' {
  try {
    const saved = window.localStorage.getItem(THEME_STORAGE_KEY);
    if (saved === 'dark' || saved === 'light') return saved;
  } catch {
    // Ignore storage access errors
  }
  return 'light';
}

export default function App() {
  const [theme, setTheme] = useState<'light' | 'dark'>(readInitialTheme);
  const [authLoading, setAuthLoading] = useState(true);
  const [hasAdmin, setHasAdmin] = useState(true);
  const [user, setUser] = useState<AdminUser | null>(null);

  const [dataLoading, setDataLoading] = useState(false);
  const [store, setStore] = useState<StoreBootstrapData>({
    categories: [],
    products: [],
    customers: [],
    orders: [],
    payments: [],
    stockHistory: [],
  });

  const [activeSection, setActiveSection] = useState<AppSection>('dashboard');
  const [toasts, setToasts] = useState<ToastItem[]>([]);
  const [resetConfirmOpen, setResetConfirmOpen] = useState(false);
  const [resetBusy, setResetBusy] = useState(false);

  // Cross-module navigation signals
  const [productCategoryFilter, setProductCategoryFilter] = useState<string | null>(null);
  const [selectedProductId, setSelectedProductId] = useState<string | null>(null);
  const [selectedCustomerId, setSelectedCustomerId] = useState<string | null>(null);
  const [selectedOrderId, setSelectedOrderId] = useState<string | null>(null);
  const [inventoryFilter, setInventoryFilter] = useState<
    'all' | 'alerts' | 'low' | 'out' | 'healthy' | null
  >(null);
  const [newProductSignal, setNewProductSignal] = useState(0);
  const [newOrderSignal, setNewOrderSignal] = useState(0);

  // Sync theme class on <html>
  useEffect(() => {
    const root = document.documentElement;
    if (theme === 'dark') {
      root.classList.add('dark');
    } else {
      root.classList.remove('dark');
    }
    try {
      window.localStorage.setItem(THEME_STORAGE_KEY, theme);
    } catch {
      // Ignore storage access errors
    }
  }, [theme]);

  const notify = useCallback((type: ToastItem['type'], message: string) => {
    const id = `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
    setToasts((prev) => [...prev.slice(-3), { id, type, message }]);
    window.setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== id));
    }, 4200);
  }, []);

  const dismissToast = useCallback((id: string) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  }, []);

  const refreshStore = useCallback(async () => {
    const next = await api.bootstrap();
    setStore(next);
  }, []);

  // Boot: check auth status & active session
  useEffect(() => {
    let active = true;
    async function init() {
      try {
        const status = await api.auth.status();
        if (!active) return;
        setHasAdmin(status.hasAdmin);
        if (status.hasAdmin) {
          try {
            const { user: currentUser } = await api.auth.me();
            if (!active) return;
            setUser(currentUser);
            setDataLoading(true);
            const data = await api.bootstrap();
            if (!active) return;
            setStore(data);
          } catch {
            if (!active) return;
            setUser(null);
          }
        }
      } catch {
        if (!active) return;
        setHasAdmin(false);
      } finally {
        if (active) {
          setAuthLoading(false);
          setDataLoading(false);
        }
      }
    }
    init();
    return () => {
      active = false;
    };
  }, []);

  const handleAuthenticated = async (loggedInUser: AdminUser) => {
    setUser(loggedInUser);
    setHasAdmin(true);
    setActiveSection('dashboard');
    setDataLoading(true);
    try {
      await refreshStore();
      notify('success', `Welcome back, ${loggedInUser.name}.`);
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Unable to load store data.');
    } finally {
      setDataLoading(false);
    }
  };

  const handleLogout = async () => {
    await api.auth.logout();
    setUser(null);
    setActiveSection('dashboard');
    notify('info', 'Signed out of ShopSphere.');
  };

  const handleResetSampleData = async () => {
    setResetBusy(true);
    try {
      const fresh = await api.resetSampleData();
      setStore(fresh);
      setResetConfirmOpen(false);
      notify('success', 'Sample catalog, customers, orders, and payments restored.');
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Failed to reset sample data.');
    } finally {
      setResetBusy(false);
    }
  };

  const clearProductSignals = useCallback(() => {
    setProductCategoryFilter(null);
    setSelectedProductId(null);
  }, []);

  const clearCustomerSignals = useCallback(() => {
    setSelectedCustomerId(null);
  }, []);

  const clearOrderSignals = useCallback(() => {
    setSelectedOrderId(null);
  }, []);

  const clearInventorySignals = useCallback(() => {
    setInventoryFilter(null);
  }, []);

  const toggleTheme = () => setTheme((prev) => (prev === 'light' ? 'dark' : 'light'));

  if (authLoading) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-[#F6F8FC] dark:bg-[#0B1120]">
        <div className="flex flex-col items-center gap-3">
          <div className="w-8 h-8 border-2 border-[#6D5CE7] border-t-transparent rounded-full animate-spin" />
          <p className="text-sm text-slate-500 dark:text-slate-400">Loading ShopSphere…</p>
        </div>
      </div>
    );
  }

  if (!user) {
    return (
      <>
        <AuthView
          hasAdmin={hasAdmin}
          theme={theme}
          onToggleTheme={toggleTheme}
          onAuthenticated={handleAuthenticated}
        />
        <ToastContainer toasts={toasts} onDismiss={dismissToast} />
      </>
    );
  }

  return (
    <>
      <AppShell
        user={user}
        activeSection={activeSection}
        onSelectSection={setActiveSection}
        theme={theme}
        onToggleTheme={toggleTheme}
        products={store.products}
        customers={store.customers}
        orders={store.orders}
        onQuickNavigateProduct={(id) => {
          setSelectedProductId(id);
          setActiveSection('products');
        }}
        onQuickNavigateCustomer={(id) => {
          setSelectedCustomerId(id);
          setActiveSection('customers');
        }}
        onQuickNavigateOrder={(id) => {
          setSelectedOrderId(id);
          setActiveSection('orders');
        }}
        onOpenLowStock={() => {
          setInventoryFilter('alerts');
          setActiveSection('inventory');
        }}
        onRequestResetSample={() => setResetConfirmOpen(true)}
        onUserUpdated={setUser}
        onNotify={notify}
        onLogout={handleLogout}
      >
        {dataLoading ? (
          <LoadingDashboardSkeleton />
        ) : (
          <>
            {activeSection === 'dashboard' && (
              <DashboardView
                user={user}
                products={store.products}
                categories={store.categories}
                customers={store.customers}
                orders={store.orders}
                theme={theme}
                onNavigate={setActiveSection}
                onOpenOrder={(id) => {
                  setSelectedOrderId(id);
                  setActiveSection('orders');
                }}
                onOpenProduct={(id) => {
                  setSelectedProductId(id);
                  setActiveSection('products');
                }}
                onOpenNewOrder={() => {
                  setNewOrderSignal((n) => n + 1);
                  setActiveSection('orders');
                }}
                onOpenNewProduct={() => {
                  setNewProductSignal((n) => n + 1);
                  setActiveSection('products');
                }}
              />
            )}

            {activeSection === 'products' && (
              <ProductsView
                products={store.products}
                categories={store.categories}
                stockHistory={store.stockHistory}
                initialCategoryFilter={productCategoryFilter}
                initialSelectedId={selectedProductId}
                openNewSignal={newProductSignal}
                onClearSignals={clearProductSignals}
                onProductsChanged={refreshStore}
                onNotify={notify}
              />
            )}

            {activeSection === 'categories' && (
              <CategoriesView
                categories={store.categories}
                products={store.products}
                onChanged={refreshStore}
                onViewProductsInCategory={(categoryId) => {
                  setProductCategoryFilter(categoryId);
                  setActiveSection('products');
                }}
                onNotify={notify}
              />
            )}

            {activeSection === 'customers' && (
              <CustomersView
                customers={store.customers}
                orders={store.orders}
                initialSelectedId={selectedCustomerId}
                onClearSignals={clearCustomerSignals}
                onChanged={refreshStore}
                onOpenOrder={(orderId) => {
                  setSelectedOrderId(orderId);
                  setActiveSection('orders');
                }}
                onNotify={notify}
              />
            )}

            {activeSection === 'orders' && (
              <OrdersView
                orders={store.orders}
                customers={store.customers}
                products={store.products}
                initialSelectedId={selectedOrderId}
                openNewSignal={newOrderSignal}
                onClearSignals={clearOrderSignals}
                onChanged={refreshStore}
                onNotify={notify}
              />
            )}

            {activeSection === 'inventory' && (
              <InventoryView
                products={store.products}
                categories={store.categories}
                stockHistory={store.stockHistory}
                initialFilter={inventoryFilter}
                onClearSignals={clearInventorySignals}
                onChanged={refreshStore}
                onNotify={notify}
              />
            )}

            {activeSection === 'payments' && (
              <PaymentsView
                payments={store.payments}
                orders={store.orders}
                onChanged={refreshStore}
                onOpenOrder={(orderId) => {
                  setSelectedOrderId(orderId);
                  setActiveSection('orders');
                }}
                onNotify={notify}
              />
            )}

            {activeSection === 'reports' && (
              <ReportsView
                products={store.products}
                categories={store.categories}
                customers={store.customers}
                orders={store.orders}
                theme={theme}
              />
            )}
          </>
        )}
      </AppShell>

      <ConfirmDialog
        open={resetConfirmOpen}
        title="Reset Sample Data"
        message="This will replace all current products, categories, customers, orders, payments, and inventory history with the original ShopSphere sample dataset. Your admin account will stay intact."
        confirmLabel="Reset Data"
        destructive
        busy={resetBusy}
        onConfirm={handleResetSampleData}
        onCancel={() => setResetConfirmOpen(false)}
      />

      <ToastContainer toasts={toasts} onDismiss={dismissToast} />
    </>
  );
}
