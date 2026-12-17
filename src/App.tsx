import { useState } from 'react';
import { ShoppingBag } from 'lucide-react';
import { ErrorBoundary } from './components/ErrorBoundary';
import { AuthScreen } from './components/auth/AuthScreen';
import { AdminLayout } from './components/layout/AdminLayout';
import { ToastContainer } from './components/ui/ToastContainer';
import { CategoriesView } from './components/views/CategoriesView';
import { CustomersView } from './components/views/CustomersView';
import { DashboardView } from './components/views/DashboardView';
import { InventoryView } from './components/views/InventoryView';
import { OrdersView } from './components/views/OrdersView';
import { PaymentsView } from './components/views/PaymentsView';
import { ProductsView } from './components/views/ProductsView';
import { ReportsView } from './components/views/ReportsView';
import { StoreProvider, useStore } from './context/StoreContext';
import type { NavSection } from './types';

function ShopSphereShell() {
  const { user, authReady, seedingError } = useStore();
  const [activeSection, setActiveSection] = useState<NavSection>('dashboard');
  const [sectionSearch, setSectionSearch] = useState<string>('');

  const handleNavigate = (section: NavSection, searchQuery = '') => {
    setActiveSection(section);
    setSectionSearch(searchQuery);
  };

  if (!authReady) {
    return (
      <div className="min-h-screen flex flex-col items-center justify-center bg-[#F8FAFC] dark:bg-[#0B1120] gap-3">
        <div className="w-10 h-10 rounded-xl bg-[#0F1E3D] dark:bg-violet-600 text-white flex items-center justify-center">
          <ShoppingBag className="w-5 h-5" />
        </div>
        <p className="text-sm font-medium text-slate-600 dark:text-slate-300">
          Loading ShopSphere workspace...
        </p>
      </div>
    );
  }

  if (!user || !user.emailVerified) {
    return <AuthScreen />;
  }

  return (
    <AdminLayout activeSection={activeSection} onNavigate={handleNavigate}>
      {seedingError && (
        <div className="mb-6 p-4 rounded-xl bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800 text-xs text-rose-700 dark:text-rose-300">
          Workspace initialization warning: {seedingError}
        </div>
      )}

      {activeSection === 'dashboard' && <DashboardView onNavigate={handleNavigate} />}
      {activeSection === 'products' && <ProductsView initialSearch={sectionSearch} />}
      {activeSection === 'categories' && <CategoriesView />}
      {activeSection === 'customers' && <CustomersView initialSearch={sectionSearch} />}
      {activeSection === 'orders' && <OrdersView initialSearch={sectionSearch} />}
      {activeSection === 'inventory' && <InventoryView />}
      {activeSection === 'payments' && <PaymentsView />}
      {activeSection === 'reports' && <ReportsView />}
    </AdminLayout>
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <StoreProvider>
        <ShopSphereShell />
        <ToastContainer />
      </StoreProvider>
    </ErrorBoundary>
  );
}
