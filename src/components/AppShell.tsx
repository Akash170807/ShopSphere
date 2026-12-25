import React, { useMemo, useRef, useState, useEffect } from 'react';
import {
  BarChart3,
  Bell,
  Boxes,
  Camera,
  CreditCard,
  FolderKanban,
  LayoutDashboard,
  LogOut,
  Menu,
  Moon,
  Package,
  RotateCcw,
  Search,
  ShoppingBag,
  ShoppingCart,
  Sun,
  UserCog,
  Users,
  X,
} from 'lucide-react';
import type {
  AdminUser,
  AppSection,
  Customer,
  Order,
  Product,
} from '../types.ts';
import { api } from '../lib/api.ts';
import { formatINR } from '../lib/format.ts';
import { ModalShell } from './ui/Primitives.tsx';

interface NavItem {
  id: AppSection;
  label: string;
  icon: React.ComponentType<{ className?: string; strokeWidth?: number }>;
}

const NAV_ITEMS: NavItem[] = [
  { id: 'dashboard', label: 'Dashboard', icon: LayoutDashboard },
  { id: 'products', label: 'Products', icon: Package },
  { id: 'categories', label: 'Categories', icon: FolderKanban },
  { id: 'customers', label: 'Customers', icon: Users },
  { id: 'orders', label: 'Orders', icon: ShoppingCart },
  { id: 'inventory', label: 'Inventory', icon: Boxes },
  { id: 'payments', label: 'Payments', icon: CreditCard },
  { id: 'reports', label: 'Reports', icon: BarChart3 },
];

export function AppShell({
  user,
  activeSection,
  onSelectSection,
  theme,
  onToggleTheme,
  products,
  customers,
  orders,
  onQuickNavigateProduct,
  onQuickNavigateCustomer,
  onQuickNavigateOrder,
  onOpenLowStock,
  onRequestResetSample,
  onUserUpdated,
  onNotify,
  onLogout,
  children,
}: {
  user: AdminUser;
  activeSection: AppSection;
  onSelectSection: (section: AppSection) => void;
  theme: 'light' | 'dark';
  onToggleTheme: () => void;
  products: Product[];
  customers: Customer[];
  orders: Order[];
  onQuickNavigateProduct: (productId: string) => void;
  onQuickNavigateCustomer: (customerId: string) => void;
  onQuickNavigateOrder: (orderId: string) => void;
  onOpenLowStock: () => void;
  onRequestResetSample: () => void;
  onUserUpdated: (user: AdminUser) => void;
  onNotify: (type: 'success' | 'error' | 'info', message: string) => void;
  onLogout: () => void;
  children: React.ReactNode;
}) {
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [searchFocused, setSearchFocused] = useState(false);
  const [notifOpen, setNotifOpen] = useState(false);
  const [profileOpen, setProfileOpen] = useState(false);
  const [avatarError, setAvatarError] = useState(false);

  const [editProfileOpen, setEditProfileOpen] = useState(false);
  const [profileName, setProfileName] = useState(user.name);
  const [profileAvatarUrl, setProfileAvatarUrl] = useState(user.avatarUrl || '');
  const [profilePreviewError, setProfilePreviewError] = useState(false);
  const [profileUploading, setProfileUploading] = useState(false);
  const [profileSaving, setProfileSaving] = useState(false);
  const [profileError, setProfileError] = useState('');
  const avatarFileInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    setAvatarError(false);
  }, [user.avatarUrl]);

  useEffect(() => {
    setProfilePreviewError(false);
  }, [profileAvatarUrl]);

  const openEditProfile = () => {
    setProfileName(user.name);
    setProfileAvatarUrl(user.avatarUrl || '');
    setProfileError('');
    setProfileOpen(false);
    setEditProfileOpen(true);
  };

  const handleAvatarUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (!['image/png', 'image/jpeg', 'image/webp'].includes(file.type)) {
      setProfileError('Please select a PNG, JPEG, or WebP image.');
      return;
    }
    if (file.size > 2 * 1024 * 1024) {
      setProfileError('Image size must be under 2 MB.');
      return;
    }
    setProfileUploading(true);
    setProfileError('');
    try {
      const dataUrl = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(String(reader.result));
        reader.onerror = () => reject(new Error('Unable to read image file.'));
        reader.readAsDataURL(file);
      });
      const { url } = await api.uploadImage(dataUrl);
      setProfileAvatarUrl(url);
      onNotify('success', 'Photo ready. Click Save Profile to apply.');
    } catch (err) {
      setProfileError(err instanceof Error ? err.message : 'Unable to upload photo.');
    } finally {
      setProfileUploading(false);
      if (avatarFileInputRef.current) avatarFileInputRef.current.value = '';
    }
  };

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    setProfileError('');
    if (profileName.trim().length < 2) {
      setProfileError('Name must be at least 2 characters.');
      return;
    }
    setProfileSaving(true);
    try {
      const updated = await api.auth.updateProfile({
        name: profileName.trim(),
        avatarUrl: profileAvatarUrl.trim(),
      });
      onUserUpdated(updated);
      setEditProfileOpen(false);
      onNotify('success', 'Admin profile updated.');
    } catch (err) {
      setProfileError(err instanceof Error ? err.message : 'Could not update profile.');
    } finally {
      setProfileSaving(false);
    }
  };

  const searchRef = useRef<HTMLDivElement>(null);
  const notifRef = useRef<HTMLDivElement>(null);
  const profileRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const handleOutside = (e: MouseEvent) => {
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
    document.addEventListener('mousedown', handleOutside);
    return () => document.removeEventListener('mousedown', handleOutside);
  }, []);

  const stockAlerts = useMemo(
    () =>
      products
        .filter((p) => p.stock <= p.lowStockThreshold)
        .sort((a, b) => a.stock - b.stock),
    [products]
  );

  const searchResults = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return null;
    return {
      products: products
        .filter(
          (p) =>
            p.name.toLowerCase().includes(q) ||
            p.sku.toLowerCase().includes(q) ||
            p.brand.toLowerCase().includes(q)
        )
        .slice(0, 4),
      orders: orders
        .filter(
          (o) =>
            o.orderNumber.toLowerCase().includes(q) ||
            o.customerName.toLowerCase().includes(q)
        )
        .slice(0, 4),
      customers: customers
        .filter(
          (c) =>
            c.fullName.toLowerCase().includes(q) ||
            c.city.toLowerCase().includes(q) ||
            c.email.toLowerCase().includes(q)
        )
        .slice(0, 4),
    };
  }, [searchQuery, products, orders, customers]);

  const activeLabel = NAV_ITEMS.find((item) => item.id === activeSection)?.label || 'Dashboard';

  const totalMatches = searchResults
    ? searchResults.products.length + searchResults.orders.length + searchResults.customers.length
    : 0;

  return (
    <div className="min-h-screen flex bg-[#F6F8FC] dark:bg-[#0B1120] text-slate-900 dark:text-slate-100">
      {/* Mobile Sidebar Backdrop */}
      {sidebarOpen && (
        <div
          className="fixed inset-0 z-40 bg-slate-950/60 lg:hidden"
          onClick={() => setSidebarOpen(false)}
          aria-hidden="true"
        />
      )}

      {/* Navy Sidebar */}
      <aside
        className={`fixed inset-y-0 left-0 z-50 w-64 bg-[#0D1B3E] dark:bg-[#081126] text-slate-100 flex flex-col border-r border-white/10 transition-transform duration-200 lg:translate-x-0 lg:sticky lg:top-0 lg:h-screen shrink-0 ${
          sidebarOpen ? 'translate-x-0' : '-translate-x-full'
        }`}
      >
        <div className="h-16 px-6 flex items-center justify-between border-b border-white/10 shrink-0">
          <button
            type="button"
            onClick={() => {
              onSelectSection('dashboard');
              setSidebarOpen(false);
            }}
            className="flex items-center gap-3 text-left"
          >
            <div className="w-8 h-8 rounded-lg bg-[#6D5CE7] flex items-center justify-center shrink-0">
              <ShoppingBag className="w-4 h-4 text-white" strokeWidth={2.2} />
            </div>
            <span className="text-lg font-bold font-display tracking-tight text-white whitespace-nowrap">
              ShopSphere
            </span>
          </button>
          <button
            type="button"
            onClick={() => setSidebarOpen(false)}
            className="lg:hidden p-1.5 text-slate-300 hover:text-white rounded-md"
            aria-label="Close navigation menu"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <nav className="flex-1 overflow-y-auto px-3 py-5 space-y-1" aria-label="Primary navigation">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const isActive = activeSection === item.id;
            const badge =
              item.id === 'inventory' && stockAlerts.length > 0
                ? stockAlerts.length
                : item.id === 'orders'
                ? orders.filter((o) => o.status === 'Pending').length
                : 0;

            return (
              <button
                key={item.id}
                type="button"
                onClick={() => {
                  onSelectSection(item.id);
                  setSidebarOpen(false);
                }}
                className={`w-full flex items-center justify-between px-3.5 py-2.5 rounded-lg text-sm font-medium transition-colors whitespace-nowrap ${
                  isActive
                    ? 'bg-[#6D5CE7] text-white shadow-sm'
                    : 'text-slate-300 hover:text-white hover:bg-white/10'
                }`}
              >
                <span className="flex items-center gap-3">
                  <Icon className="w-4 h-4 shrink-0" strokeWidth={isActive ? 2.2 : 1.8} />
                  <span>{item.label}</span>
                </span>
                {badge > 0 && (
                  <span
                    className={`text-[11px] font-mono tabular-nums px-1.5 py-0.5 rounded ${
                      isActive ? 'bg-white/20 text-white' : 'bg-white/10 text-slate-200'
                    }`}
                  >
                    {badge}
                  </span>
                )}
              </button>
            );
          })}
        </nav>

        <div className="p-4 border-t border-white/10 shrink-0 space-y-2">
          <button
            type="button"
            onClick={onRequestResetSample}
            className="w-full flex items-center gap-2.5 px-3 py-2 text-xs font-medium text-slate-300 hover:text-white hover:bg-white/10 rounded-lg transition-colors whitespace-nowrap"
          >
            <RotateCcw className="w-3.5 h-3.5 shrink-0" />
            <span>Reset Sample Data</span>
          </button>
          <button
            type="button"
            onClick={onLogout}
            className="w-full flex items-center gap-2.5 px-3 py-2 text-xs font-medium text-slate-300 hover:text-white hover:bg-white/10 rounded-lg transition-colors whitespace-nowrap"
          >
            <LogOut className="w-3.5 h-3.5 shrink-0" />
            <span>Sign Out</span>
          </button>
        </div>
      </aside>

      {/* Main Content Area */}
      <div className="flex-1 flex flex-col min-w-0">
        {/* Top Bar */}
        <header className="sticky top-0 z-30 h-16 bg-white/95 dark:bg-slate-900/95 backdrop-blur border-b border-slate-200 dark:border-slate-800 px-4 sm:px-6 flex items-center justify-between gap-4 shrink-0">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setSidebarOpen(true)}
              className="lg:hidden p-2 -ml-1 rounded-lg text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800"
              aria-label="Open navigation menu"
            >
              <Menu className="w-5 h-5" />
            </button>
            <div className="flex items-center gap-2 text-sm min-w-0">
              <span className="hidden sm:inline text-slate-400 dark:text-slate-500">ShopSphere</span>
              <span className="hidden sm:inline text-slate-300 dark:text-slate-700">/</span>
              <span className="font-semibold text-slate-900 dark:text-white truncate">
                {activeLabel}
              </span>
            </div>
          </div>

          {/* Global Search */}
          <div ref={searchRef} className="relative flex-1 max-w-md hidden md:block">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="search"
              value={searchQuery}
              onFocus={() => setSearchFocused(true)}
              onChange={(e) => {
                setSearchQuery(e.target.value);
                setSearchFocused(true);
              }}
              placeholder="Search products, SKUs, orders, or customers…"
              className="w-full pl-9 pr-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-white placeholder:text-slate-400 focus:outline-none focus:bg-white dark:focus:bg-slate-900 focus:ring-2 focus:ring-[#6D5CE7]/30 focus:border-[#6D5CE7]"
            />
            {searchFocused && searchResults && (
              <div className="absolute left-0 right-0 top-full mt-2 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-xl shadow-xl overflow-hidden z-50 max-h-96 overflow-y-auto">
                {totalMatches === 0 ? (
                  <p className="p-4 text-sm text-slate-500 dark:text-slate-400 text-center">
                    No matching records for &ldquo;{searchQuery}&rdquo;.
                  </p>
                ) : (
                  <div className="divide-y divide-slate-100 dark:divide-slate-800">
                    {searchResults.products.length > 0 && (
                      <div className="p-2">
                        <p className="px-2.5 py-1 text-[11px] font-medium text-slate-400">
                          Products
                        </p>
                        {searchResults.products.map((p) => (
                          <button
                            key={p.id}
                            type="button"
                            onClick={() => {
                              onQuickNavigateProduct(p.id);
                              setSearchFocused(false);
                              setSearchQuery('');
                            }}
                            className="w-full px-2.5 py-2 rounded-lg text-left hover:bg-slate-50 dark:hover:bg-slate-800 flex items-center justify-between gap-3"
                          >
                            <div className="min-w-0">
                              <p className="text-sm font-medium text-slate-900 dark:text-white truncate">
                                {p.name}
                              </p>
                              <p className="text-xs text-slate-500 font-mono">{p.sku}</p>
                            </div>
                            <span className="text-xs font-mono tabular-nums text-slate-600 dark:text-slate-300 shrink-0">
                              {formatINR(p.discountPrice ?? p.price)}
                            </span>
                          </button>
                        ))}
                      </div>
                    )}
                    {searchResults.orders.length > 0 && (
                      <div className="p-2">
                        <p className="px-2.5 py-1 text-[11px] font-medium text-slate-400">Orders</p>
                        {searchResults.orders.map((o) => (
                          <button
                            key={o.id}
                            type="button"
                            onClick={() => {
                              onQuickNavigateOrder(o.id);
                              setSearchFocused(false);
                              setSearchQuery('');
                            }}
                            className="w-full px-2.5 py-2 rounded-lg text-left hover:bg-slate-50 dark:hover:bg-slate-800 flex items-center justify-between gap-3"
                          >
                            <div className="min-w-0">
                              <p className="text-sm font-medium text-slate-900 dark:text-white truncate">
                                {o.orderNumber} · {o.customerName}
                              </p>
                              <p className="text-xs text-slate-500">{o.status}</p>
                            </div>
                            <span className="text-xs font-mono tabular-nums text-slate-600 dark:text-slate-300 shrink-0">
                              {formatINR(o.finalAmount)}
                            </span>
                          </button>
                        ))}
                      </div>
                    )}
                    {searchResults.customers.length > 0 && (
                      <div className="p-2">
                        <p className="px-2.5 py-1 text-[11px] font-medium text-slate-400">
                          Customers
                        </p>
                        {searchResults.customers.map((c) => (
                          <button
                            key={c.id}
                            type="button"
                            onClick={() => {
                              onQuickNavigateCustomer(c.id);
                              setSearchFocused(false);
                              setSearchQuery('');
                            }}
                            className="w-full px-2.5 py-2 rounded-lg text-left hover:bg-slate-50 dark:hover:bg-slate-800 flex items-center justify-between gap-3"
                          >
                            <div className="min-w-0">
                              <p className="text-sm font-medium text-slate-900 dark:text-white truncate">
                                {c.fullName}
                              </p>
                              <p className="text-xs text-slate-500">
                                {c.city}, {c.state}
                              </p>
                            </div>
                            <span className="text-xs font-mono text-slate-500 shrink-0">
                              {c.customerCode}
                            </span>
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
              onClick={onToggleTheme}
              className="p-2 rounded-lg text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
              aria-label={theme === 'light' ? 'Switch to dark mode' : 'Switch to light mode'}
            >
              {theme === 'light' ? <Moon className="w-4 h-4" /> : <Sun className="w-4 h-4" />}
            </button>

            {/* Stock Notifications */}
            <div ref={notifRef} className="relative">
              <button
                type="button"
                onClick={() => setNotifOpen((prev) => !prev)}
                className="relative p-2 rounded-lg text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
                aria-label="Stock alerts"
              >
                <Bell className="w-4 h-4" />
                {stockAlerts.length > 0 && (
                  <span className="absolute -top-0.5 -right-0.5 min-w-[18px] h-[18px] px-1 rounded-full bg-rose-600 text-white text-[10px] font-mono tabular-nums font-semibold flex items-center justify-center">
                    {stockAlerts.length}
                  </span>
                )}
              </button>

              {notifOpen && (
                <div className="absolute right-0 top-full mt-2 w-80 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-xl shadow-xl overflow-hidden z-50">
                  <div className="px-4 py-3 border-b border-slate-100 dark:border-slate-800 flex items-center justify-between">
                    <span className="text-sm font-semibold text-slate-900 dark:text-white">
                      Inventory Alerts
                    </span>
                    <button
                      type="button"
                      onClick={() => {
                        setNotifOpen(false);
                        onOpenLowStock();
                      }}
                      className="text-xs font-medium text-[#6D5CE7] hover:underline whitespace-nowrap"
                    >
                      View all
                    </button>
                  </div>
                  <div className="max-h-72 overflow-y-auto divide-y divide-slate-100 dark:divide-slate-800">
                    {stockAlerts.length === 0 ? (
                      <p className="p-4 text-xs text-slate-500 text-center">
                        All products are currently stocked above alert thresholds.
                      </p>
                    ) : (
                      stockAlerts.map((p) => (
                        <button
                          key={p.id}
                          type="button"
                          onClick={() => {
                            setNotifOpen(false);
                            onOpenLowStock();
                          }}
                          className="w-full px-4 py-3 text-left hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors flex items-center justify-between gap-3"
                        >
                          <div className="min-w-0">
                            <p className="text-xs font-medium text-slate-900 dark:text-white truncate">
                              {p.name}
                            </p>
                            <p className="text-[11px] text-slate-500 font-mono">{p.sku}</p>
                          </div>
                          <span
                            className={`text-[11px] font-medium px-2 py-0.5 rounded border whitespace-nowrap shrink-0 ${
                              p.stock === 0
                                ? 'bg-rose-50 text-rose-700 border-rose-200 dark:bg-rose-950/60 dark:text-rose-300 dark:border-rose-900'
                                : 'bg-amber-50 text-amber-700 border-amber-200 dark:bg-amber-950/60 dark:text-amber-300 dark:border-amber-900'
                            }`}
                          >
                            {p.stock === 0 ? 'Out of stock' : `${p.stock} left`}
                          </span>
                        </button>
                      ))
                    )}
                  </div>
                </div>
              )}
            </div>

            {/* Profile Menu */}
            <div ref={profileRef} className="relative pl-1 border-l border-slate-200 dark:border-slate-800">
              <button
                type="button"
                onClick={() => setProfileOpen((prev) => !prev)}
                className="flex items-center gap-2.5 pl-2 pr-1 py-1 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
              >
                {user.avatarUrl && !avatarError ? (
                  <img
                    src={user.avatarUrl}
                    alt={user.name}
                    referrerPolicy="no-referrer"
                    onError={() => setAvatarError(true)}
                    className="w-8 h-8 rounded-full object-cover border border-slate-200 dark:border-slate-700 shrink-0"
                  />
                ) : (
                  <div className="w-8 h-8 rounded-full bg-[#0D1B3E] text-white text-xs font-semibold flex items-center justify-center shrink-0">
                    {user.name
                      .split(' ')
                      .map((part) => part[0])
                      .join('')
                      .slice(0, 2)
                      .toUpperCase()}
                  </div>
                )}
                <div className="hidden sm:block text-left leading-tight">
                  <p className="text-xs font-semibold text-slate-900 dark:text-white max-w-[120px] truncate">
                    {user.name}
                  </p>
                  <p className="text-[11px] text-slate-500 dark:text-slate-400">{user.role}</p>
                </div>
              </button>

              {profileOpen && (
                <div className="absolute right-0 top-full mt-2 w-56 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-xl shadow-xl overflow-hidden z-50">
                  <div className="px-4 py-3 border-b border-slate-100 dark:border-slate-800">
                    <p className="text-sm font-semibold text-slate-900 dark:text-white truncate">
                      {user.name}
                    </p>
                    <p className="text-xs text-slate-500 dark:text-slate-400 truncate">{user.email}</p>
                  </div>
                  <div className="p-1.5">
                    <button
                      type="button"
                      onClick={openEditProfile}
                      className="w-full flex items-center gap-2.5 px-3 py-2 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 rounded-lg"
                    >
                      <UserCog className="w-3.5 h-3.5" />
                      <span>Edit Profile &amp; Photo</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setProfileOpen(false);
                        onRequestResetSample();
                      }}
                      className="w-full flex items-center gap-2.5 px-3 py-2 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 rounded-lg"
                    >
                      <RotateCcw className="w-3.5 h-3.5" />
                      <span>Reset Sample Data</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setProfileOpen(false);
                        onLogout();
                      }}
                      className="w-full flex items-center gap-2.5 px-3 py-2 text-xs font-medium text-rose-600 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/40 rounded-lg"
                    >
                      <LogOut className="w-3.5 h-3.5" />
                      <span>Sign Out</span>
                    </button>
                  </div>
                </div>
              )}
            </div>
          </div>
        </header>

        {/* Page Container */}
        <main className="flex-1 p-4 sm:p-6 lg:p-8 max-w-[1600px] w-full mx-auto">
          {children}
        </main>
      </div>

      {/* Edit Admin Profile & Avatar Modal */}
      <ModalShell
        open={editProfileOpen}
        title="Edit Admin Profile"
        subtitle="Update your display name and profile picture."
        maxWidthClass="max-w-md"
        onClose={() => setEditProfileOpen(false)}
      >
        <form onSubmit={handleSaveProfile} className="space-y-5" noValidate>
          {profileError && (
            <div className="px-3.5 py-2.5 rounded-lg bg-rose-50 dark:bg-rose-950/50 border border-rose-200 dark:border-rose-900 text-sm text-rose-700 dark:text-rose-300">
              {profileError}
            </div>
          )}

          <div className="flex flex-col items-center gap-3 py-2">
            <div className="relative group">
              {profileAvatarUrl && !profilePreviewError ? (
                <img
                  src={profileAvatarUrl}
                  alt={profileName || 'Admin profile preview'}
                  referrerPolicy="no-referrer"
                  onError={() => setProfilePreviewError(true)}
                  className="w-24 h-24 rounded-full object-cover border-2 border-slate-200 dark:border-slate-700 shadow-sm"
                />
              ) : (
                <div className="w-24 h-24 rounded-full bg-[#0D1B3E] text-white text-2xl font-semibold flex items-center justify-center border-2 border-slate-200 dark:border-slate-700">
                  {(profileName || user.name)
                    .split(' ')
                    .map((part) => part[0])
                    .join('')
                    .slice(0, 2)
                    .toUpperCase()}
                </div>
              )}
              <button
                type="button"
                onClick={() => avatarFileInputRef.current?.click()}
                disabled={profileUploading}
                className="absolute bottom-0 right-0 w-8 h-8 rounded-full bg-[#6D5CE7] hover:bg-[#5B48D8] text-white flex items-center justify-center shadow-md border-2 border-white dark:border-slate-900 transition-colors disabled:opacity-60"
                aria-label="Upload profile photo"
              >
                <Camera className="w-4 h-4" />
              </button>
            </div>

            <input
              ref={avatarFileInputRef}
              type="file"
              accept="image/png,image/jpeg,image/webp"
              onChange={handleAvatarUpload}
              className="hidden"
            />

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => avatarFileInputRef.current?.click()}
                disabled={profileUploading}
                className="px-3 py-1.5 text-xs font-medium rounded-lg border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors disabled:opacity-60"
              >
                {profileUploading ? 'Uploading…' : 'Change Photo'}
              </button>
              {profileAvatarUrl && (
                <button
                  type="button"
                  onClick={() => setProfileAvatarUrl('')}
                  className="px-3 py-1.5 text-xs font-medium rounded-lg text-rose-600 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/40 transition-colors"
                >
                  Remove Photo
                </button>
              )}
            </div>
            <p className="text-[11px] text-slate-500 dark:text-slate-400">
              PNG, JPEG, or WebP up to 2 MB.
            </p>
          </div>

          <div>
            <label
              htmlFor="profile-name-input"
              className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1"
            >
              Display Name *
            </label>
            <input
              id="profile-name-input"
              type="text"
              value={profileName}
              onChange={(e) => setProfileName(e.target.value)}
              className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-white focus:outline-none focus:border-[#6D5CE7]"
            />
          </div>

          <div>
            <label
              htmlFor="profile-url-input"
              className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1"
            >
              Image URL <span className="text-slate-400 font-normal">(optional)</span>
            </label>
            <input
              id="profile-url-input"
              type="url"
              value={profileAvatarUrl}
              onChange={(e) => setProfileAvatarUrl(e.target.value)}
              placeholder="https://example.com/photo.jpg"
              className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-white focus:outline-none focus:border-[#6D5CE7]"
            />
          </div>

          <div className="pt-3 border-t border-slate-200 dark:border-slate-800 flex items-center justify-end gap-3">
            <button
              type="button"
              onClick={() => setEditProfileOpen(false)}
              className="px-4 py-2 text-sm font-medium rounded-lg border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={profileSaving || profileUploading}
              className="px-4 py-2 text-sm font-medium rounded-lg bg-[#6D5CE7] hover:bg-[#5B48D8] text-white transition-colors disabled:opacity-60"
            >
              {profileSaving ? 'Saving…' : 'Save Profile'}
            </button>
          </div>
        </form>
      </ModalShell>
    </div>
  );
}
