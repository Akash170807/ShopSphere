import React, { useMemo, useRef, useState, useEffect } from 'react';
import {
  BarChart3,
  Bell,
  Boxes,
  ChevronDown,
  CreditCard,
  FolderTree,
  LayoutDashboard,
  LogOut,
  Menu,
  Moon,
  Package,
  Search,
  ShoppingBag,
  ShoppingCart,
  Sun,
  Users,
  X,
} from 'lucide-react';
import { useStore } from '../../context/StoreContext';
import { ADMIN_AVATAR_PATH } from '../../data/seedData';
import type { NavSection } from '../../types';
import { formatINR } from '../../utils/formatters';

interface AdminLayoutProps {
  activeSection: NavSection;
  onNavigate: (section: NavSection, searchQuery?: string) => void;
  children: React.ReactNode;
}

const NAV_ITEMS: { id: NavSection; label: string; icon: React.ComponentType<{ className?: string }> }[] = [
  { id: 'dashboard', label: 'Dashboard', icon: LayoutDashboard },
  { id: 'products', label: 'Products', icon: Package },
  { id: 'categories', label: 'Categories', icon: FolderTree },
  { id: 'customers', label: 'Customers', icon: Users },
  { id: 'orders', label: 'Orders', icon: ShoppingCart },
  { id: 'inventory', label: 'Inventory', icon: Boxes },
  { id: 'payments', label: 'Payments', icon: CreditCard },
  { id: 'reports', label: 'Reports & Analytics', icon: BarChart3 },
];

export function AdminLayout({ activeSection, onNavigate, children }: AdminLayoutProps) {
  const { user, theme, toggleTheme, logout, products, orders, customers } = useStore();
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [globalQuery, setGlobalQuery] = useState('');
  const [searchFocused, setSearchFocused] = useState(false);
  const [notifOpen, setNotifOpen] = useState(false);
  const [profileOpen, setProfileOpen] = useState(false);

  const searchRef = useRef<HTMLDivElement>(null);
  const notifRef = useRef<HTMLDivElement>(null);
  const profileRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const handleClickOutside = (e: MouseEvent) => {
      if (searchRef.current && !searchRef.current.contains(e.target as Node)) {
        setSearchFocused(false);
      }
      if (notifRef.current && !notifRef.current.contains(e.target as Node)) {
        setNotifOpen(false);
      }
      if (profileRef.current && !profileRef.current.contains(e.target as Node)) {
        setProfileOpen(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  const alerts = useMemo(() => {
    const outOfStock = products.filter((p) => p.stock === 0);
    const lowStock = products.filter((p) => p.stock > 0 && p.stock <= p.lowStockThreshold);
    const pendingOrders = orders.filter((o) => o.status === 'Pending');
    return {
      outOfStock,
      lowStock,
      pendingOrders,
      totalCount: outOfStock.length + lowStock.length + pendingOrders.length,
    };
  }, [products, orders]);

  const searchResults = useMemo(() => {
    const q = globalQuery.trim().toLowerCase();
    if (!q) return { prods: [], ords: [], custs: [] };
    return {
      prods: products
        .filter(
          (p) =>
            p.name.toLowerCase().includes(q) ||
            p.sku.toLowerCase().includes(q) ||
            p.brand.toLowerCase().includes(q)
        )
        .slice(0, 4),
      ords: orders
        .filter(
          (o) =>
            o.orderNumber.toLowerCase().includes(q) ||
            o.customerName.toLowerCase().includes(q)
        )
        .slice(0, 4),
      custs: customers
        .filter(
          (c) =>
            c.fullName.toLowerCase().includes(q) ||
            c.city.toLowerCase().includes(q) ||
            c.email.toLowerCase().includes(q)
        )
        .slice(0, 4),
    };
  }, [globalQuery, products, orders, customers]);

  const activeNav = NAV_ITEMS.find((n) => n.id === activeSection);
  const displayName = user?.displayName || user?.email?.split('@')[0] || 'Store Admin';

  return (
    <div className="min-h-screen flex bg-[#F8FAFC] dark:bg-[#0B1120] text-slate-900 dark:text-slate-100">
      {/* Mobile Sidebar Overlay */}
      {sidebarOpen && (
        <div
          className="fixed inset-0 z-40 bg-slate-950/50 lg:hidden"
          onClick={() => setSidebarOpen(false)}
        />
      )}

      {/* Sidebar */}
      <aside
        className={`fixed inset-y-0 left-0 z-50 w-64 bg-[#0F1E3D] text-slate-100 flex flex-col border-r border-[#1E335F] transition-transform duration-200 lg:static lg:translate-x-0 ${
          sidebarOpen ? 'translate-x-0' : '-translate-x-full'
        }`}
      >
        <div className="h-16 px-5 flex items-center justify-between border-b border-white/10 shrink-0">
          <button
            type="button"
            onClick={() => {
              onNavigate('dashboard');
              setSidebarOpen(false);
            }}
            className="flex items-center gap-2.5 text-left whitespace-nowrap shrink-0"
          >
            <div className="w-8 h-8 rounded-lg bg-violet-600 text-white flex items-center justify-center">
              <ShoppingBag className="w-4 h-4" />
            </div>
            <span className="text-lg font-bold tracking-tight text-white">ShopSphere</span>
          </button>
          <button
            type="button"
            onClick={() => setSidebarOpen(false)}
            aria-label="Close sidebar"
            className="lg:hidden p-1.5 rounded-lg text-slate-300 hover:text-white hover:bg-white/10"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <nav className="flex-1 px-3 py-5 space-y-1 overflow-y-auto" aria-label="Primary Navigation">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const isActive = activeSection === item.id;
            const badgeCount =
              item.id === 'inventory'
                ? alerts.outOfStock.length + alerts.lowStock.length
                : item.id === 'orders'
                ? alerts.pendingOrders.length
                : 0;

            return (
              <button
                key={item.id}
                type="button"
                onClick={() => {
                  onNavigate(item.id);
                  setSidebarOpen(false);
                }}
                className={`w-full flex items-center justify-between gap-3 px-3.5 py-2.5 rounded-lg text-sm font-medium transition-colors whitespace-nowrap ${
                  isActive
                    ? 'bg-violet-600 text-white'
                    : 'text-slate-300 hover:text-white hover:bg-white/10'
                }`}
              >
                <span className="flex items-center gap-3 min-w-0">
                  <Icon className="w-4 h-4 shrink-0" />
                  <span className="truncate">{item.label}</span>
                </span>
                {badgeCount > 0 && (
                  <span
                    className={`text-xs font-mono tabular-nums px-1.5 py-0.5 rounded ${
                      isActive ? 'bg-white/20 text-white' : 'bg-white/10 text-violet-200'
                    }`}
                  >
                    {badgeCount}
                  </span>
                )}
              </button>
            );
          })}
        </nav>

        <div className="p-4 border-t border-white/10 space-y-3 shrink-0">
          <div className="px-3 py-2.5 rounded-lg bg-white/5 text-xs text-slate-300 space-y-0.5">
            <p className="font-semibold text-white truncate">ShopSphere India</p>
            <p className="text-slate-400 truncate">Currency: INR (₹)</p>
          </div>
          <button
            type="button"
            onClick={logout}
            className="w-full flex items-center gap-2.5 px-3.5 py-2 rounded-lg text-xs font-medium text-slate-300 hover:text-white hover:bg-white/10 transition-colors"
          >
            <LogOut className="w-4 h-4 shrink-0" />
            <span>Sign Out</span>
          </button>
        </div>
      </aside>

      {/* Main Column */}
      <div className="flex-1 flex flex-col min-w-0">
        {/* Top Bar */}
        <header className="h-16 bg-white dark:bg-slate-900 border-b border-slate-200 dark:border-slate-800 px-4 lg:px-8 flex items-center justify-between gap-4 sticky top-0 z-30 shrink-0">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setSidebarOpen(true)}
              aria-label="Open menu"
              className="lg:hidden p-2 rounded-lg text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800"
            >
              <Menu className="w-5 h-5" />
            </button>
            <div className="hidden sm:flex items-center gap-2 text-sm text-slate-500 dark:text-slate-400 whitespace-nowrap">
              <span>ShopSphere</span>
              <span aria-hidden="true">/</span>
              <span className="font-semibold text-slate-900 dark:text-slate-100">
                {activeNav?.label}
              </span>
            </div>
          </div>

          {/* Global Search */}
          <div ref={searchRef} className="relative flex-1 max-w-md">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="search"
              value={globalQuery}
              onFocus={() => setSearchFocused(true)}
              onChange={(e) => {
                setGlobalQuery(e.target.value);
                setSearchFocused(true);
              }}
              placeholder="Search products, SKUs, orders, customers..."
              className="w-full pl-9 pr-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-violet-500"
            />

            {searchFocused && globalQuery.trim().length > 0 && (
              <div className="absolute left-0 right-0 mt-2 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-xl shadow-xl overflow-hidden z-40 max-h-96 overflow-y-auto">
                {searchResults.prods.length === 0 &&
                searchResults.ords.length === 0 &&
                searchResults.custs.length === 0 ? (
                  <div className="p-4 text-xs text-slate-500 dark:text-slate-400 text-center">
                    No matching products, orders, or customers found.
                  </div>
                ) : (
                  <div className="divide-y divide-slate-100 dark:divide-slate-800">
                    {searchResults.prods.length > 0 && (
                      <div className="p-2">
                        <p className="px-2 py-1 text-[11px] font-semibold text-slate-400">
                          Products
                        </p>
                        {searchResults.prods.map((p) => (
                          <button
                            key={p.id}
                            type="button"
                            onClick={() => {
                              onNavigate('products', p.sku);
                              setSearchFocused(false);
                            }}
                            className="w-full flex items-center justify-between gap-2 px-2.5 py-2 rounded-lg text-left hover:bg-slate-50 dark:hover:bg-slate-800 text-xs"
                          >
                            <span className="truncate font-medium text-slate-900 dark:text-slate-100">
                              {p.name}
                            </span>
                            <span className="font-mono tabular-nums text-slate-500 shrink-0">
                              {formatINR(p.discountPrice > 0 ? p.discountPrice : p.price)}
                            </span>
                          </button>
                        ))}
                      </div>
                    )}
                    {searchResults.ords.length > 0 && (
                      <div className="p-2">
                        <p className="px-2 py-1 text-[11px] font-semibold text-slate-400">
                          Orders
                        </p>
                        {searchResults.ords.map((o) => (
                          <button
                            key={o.id}
                            type="button"
                            onClick={() => {
                              onNavigate('orders', o.orderNumber);
                              setSearchFocused(false);
                            }}
                            className="w-full flex items-center justify-between gap-2 px-2.5 py-2 rounded-lg text-left hover:bg-slate-50 dark:hover:bg-slate-800 text-xs"
                          >
                            <span className="truncate font-medium text-slate-900 dark:text-slate-100">
                              {o.orderNumber} · {o.customerName}
                            </span>
                            <span className="font-mono tabular-nums text-slate-500 shrink-0">
                              {o.status}
                            </span>
                          </button>
                        ))}
                      </div>
                    )}
                    {searchResults.custs.length > 0 && (
                      <div className="p-2">
                        <p className="px-2 py-1 text-[11px] font-semibold text-slate-400">
                          Customers
                        </p>
                        {searchResults.custs.map((c) => (
                          <button
                            key={c.id}
                            type="button"
                            onClick={() => {
                              onNavigate('customers', c.fullName);
                              setSearchFocused(false);
                            }}
                            className="w-full flex items-center justify-between gap-2 px-2.5 py-2 rounded-lg text-left hover:bg-slate-50 dark:hover:bg-slate-800 text-xs"
                          >
                            <span className="truncate font-medium text-slate-900 dark:text-slate-100">
                              {c.fullName}
                            </span>
                            <span className="text-slate-500 shrink-0">{c.city}</span>
                          </button>
                        ))}
                      </div>
                    )}
                  </div>
                )}
              </div>
            )}
          </div>

          {/* Right Action Controls */}
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={toggleTheme}
              aria-label="Toggle Light and Dark Mode"
              className="p-2 rounded-lg border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors"
            >
              {theme === 'dark' ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
            </button>

            {/* Notifications */}
            <div ref={notifRef} className="relative">
              <button
                type="button"
                onClick={() => setNotifOpen((prev) => !prev)}
                aria-label="View alerts and notifications"
                className="relative p-2 rounded-lg border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors"
              >
                <Bell className="w-4 h-4" />
                {alerts.totalCount > 0 && (
                  <span className="absolute -top-1.5 -right-1.5 min-w-[18px] h-[18px] px-1 rounded-md bg-violet-600 text-white text-[10px] font-mono font-semibold tabular-nums flex items-center justify-center">
                    {alerts.totalCount}
                  </span>
                )}
              </button>

              {notifOpen && (
                <div className="absolute right-0 mt-2 w-80 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-xl shadow-xl overflow-hidden z-40">
                  <div className="px-4 py-3 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
                    <span className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                      Store Alerts
                    </span>
                    <span className="text-xs font-mono tabular-nums text-slate-500">
                      {alerts.totalCount} active
                    </span>
                  </div>
                  <div className="max-h-80 overflow-y-auto divide-y divide-slate-100 dark:divide-slate-800">
                    {alerts.outOfStock.map((p) => (
                      <button
                        key={p.id}
                        type="button"
                        onClick={() => {
                          onNavigate('inventory');
                          setNotifOpen(false);
                        }}
                        className="w-full px-4 py-2.5 text-left hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors"
                      >
                        <p className="text-xs font-semibold text-rose-600 dark:text-rose-400">
                          Out of Stock · {p.sku}
                        </p>
                        <p className="text-xs text-slate-700 dark:text-slate-300 truncate mt-0.5">
                          {p.name}
                        </p>
                      </button>
                    ))}
                    {alerts.lowStock.map((p) => (
                      <button
                        key={p.id}
                        type="button"
                        onClick={() => {
                          onNavigate('inventory');
                          setNotifOpen(false);
                        }}
                        className="w-full px-4 py-2.5 text-left hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors"
                      >
                        <p className="text-xs font-semibold text-amber-600 dark:text-amber-400">
                          Low Stock ({p.stock} left) · {p.sku}
                        </p>
                        <p className="text-xs text-slate-700 dark:text-slate-300 truncate mt-0.5">
                          {p.name}
                        </p>
                      </button>
                    ))}
                    {alerts.pendingOrders.map((o) => (
                      <button
                        key={o.id}
                        type="button"
                        onClick={() => {
                          onNavigate('orders', o.orderNumber);
                          setNotifOpen(false);
                        }}
                        className="w-full px-4 py-2.5 text-left hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors"
                      >
                        <p className="text-xs font-semibold text-violet-600 dark:text-violet-400">
                          Pending Order · {o.orderNumber}
                        </p>
                        <p className="text-xs text-slate-700 dark:text-slate-300 truncate mt-0.5">
                          {o.customerName} · {formatINR(o.finalAmount)}
                        </p>
                      </button>
                    ))}
                    {alerts.totalCount === 0 && (
                      <div className="p-6 text-center text-xs text-slate-500">
                        All inventory levels and pending orders are clear.
                      </div>
                    )}
                  </div>
                </div>
              )}
            </div>

            {/* Admin Profile */}
            <div ref={profileRef} className="relative">
              <button
                type="button"
                onClick={() => setProfileOpen((prev) => !prev)}
                className="flex items-center gap-2 pl-1.5 pr-2.5 py-1 rounded-lg border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors whitespace-nowrap"
              >
                <img
                  src={user?.photoURL || ADMIN_AVATAR_PATH}
                  alt={displayName}
                  referrerPolicy="no-referrer"
                  className="w-7 h-7 rounded-md object-cover bg-slate-200 dark:bg-slate-700"
                />
                <span className="hidden md:inline text-xs font-medium text-slate-700 dark:text-slate-200 max-w-[120px] truncate">
                  {displayName}
                </span>
                <ChevronDown className="w-3.5 h-3.5 text-slate-400" />
              </button>

              {profileOpen && (
                <div className="absolute right-0 mt-2 w-60 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-xl shadow-xl overflow-hidden z-40">
                  <div className="px-4 py-3 border-b border-slate-200 dark:border-slate-800">
                    <p className="text-sm font-semibold text-slate-900 dark:text-slate-100 truncate">
                      {displayName}
                    </p>
                    <p className="text-xs text-slate-500 dark:text-slate-400 truncate">
                      {user?.email}
                    </p>
                  </div>
                  <div className="p-1.5">
                    <button
                      type="button"
                      onClick={() => {
                        setProfileOpen(false);
                        logout();
                      }}
                      className="w-full flex items-center gap-2 px-3 py-2 rounded-lg text-xs font-medium text-rose-600 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/40 transition-colors"
                    >
                      <LogOut className="w-4 h-4" />
                      <span>Sign Out</span>
                    </button>
                  </div>
                </div>
              )}
            </div>
          </div>
        </header>

        <main className="flex-1 p-4 lg:p-8 max-w-[1440px] w-full mx-auto">{children}</main>
      </div>
    </div>
  );
}
