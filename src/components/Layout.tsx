import React, { useEffect, useRef, useState } from 'react';
import {
  ArrowLeftRight,
  BarChart3,
  Bell,
  Boxes,
  FolderTree,
  LayoutDashboard,
  LogOut,
  Menu,
  Moon,
  Package,
  Receipt,
  Settings,
  ShoppingBag,
  Sun,
  Truck,
  Users,
  X,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext.tsx';
import { canAccessSection } from '../shared/rbac.ts';
import type { NavSection } from '../shared/types.ts';
import { formatDateTime } from '../shared/calculations.ts';

interface NavItem {
  id: NavSection;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
}

const NAV_ITEMS: NavItem[] = [
  { id: 'dashboard', label: 'Dashboard', icon: LayoutDashboard },
  { id: 'products', label: 'Products', icon: Package },
  { id: 'categories', label: 'Categories', icon: FolderTree },
  { id: 'inventory', label: 'Inventory', icon: ArrowLeftRight },
  { id: 'purchases', label: 'Purchases', icon: ShoppingBag },
  { id: 'sales', label: 'Sales & POS', icon: Receipt },
  { id: 'suppliers', label: 'Suppliers', icon: Truck },
  { id: 'reports', label: 'Reports', icon: BarChart3 },
  { id: 'users', label: 'Users & Audit', icon: Users },
  { id: 'settings', label: 'Settings', icon: Settings },
];

export function Layout({
  activeSection,
  onNavigate,
  children,
}: {
  activeSection: NavSection;
  onNavigate: (section: NavSection) => void;
  children: React.ReactNode;
}) {
  const {
    user,
    settings,
    notifications,
    unreadCount,
    theme,
    toggleTheme,
    logout,
    markNotificationRead,
    markAllNotificationsRead,
  } = useAuth();
  const [mobileOpen, setMobileOpen] = useState(false);
  const [notifOpen, setNotifOpen] = useState(false);
  const notifRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const handleClickOutside = (e: MouseEvent) => {
      if (notifRef.current && !notifRef.current.contains(e.target as Node)) {
        setNotifOpen(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  const visibleNav = NAV_ITEMS.filter((item) => canAccessSection(user?.role_name, item.id));
  const currentTitle = visibleNav.find((n) => n.id === activeSection)?.label ?? 'Dashboard';

  const handleSelectNav = (id: NavSection) => {
    onNavigate(id);
    setMobileOpen(false);
  };

  const sidebarContent = (
    <div className="flex h-full flex-col justify-between bg-white dark:bg-[#181C1C]">
      <div>
        <div className="flex h-16 items-center gap-2.5 border-b border-[#D9E5E2] px-5 dark:border-[#3E4947]">
          <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-[#005C55] text-white dark:bg-[#80D5CB] dark:text-[#003733]">
            <Boxes className="h-4 w-4" />
          </div>
          <div className="min-w-0">
            <div className="truncate font-display text-base font-bold tracking-tight text-[#181C1C] dark:text-[#E0E3E1]">
              LedgerStock
            </div>
          </div>
        </div>

        <nav className="space-y-1 p-3" aria-label="Main navigation">
          {visibleNav.map((item) => {
            const Icon = item.icon;
            const active = activeSection === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => handleSelectNav(item.id)}
                aria-current={active ? 'page' : undefined}
                className={`flex w-full items-center gap-3 rounded-lg px-3 py-2.5 text-sm font-medium whitespace-nowrap transition-colors ${
                  active
                    ? 'bg-[#005C55] text-white dark:bg-[#80D5CB] dark:text-[#003733]'
                    : 'text-[#3E4947] hover:bg-[#F1F4F3] hover:text-[#181C1C] dark:text-[#BDC9C6] dark:hover:bg-[#262B2A] dark:hover:text-[#E0E3E1]'
                }`}
              >
                <Icon className="h-4 w-4 shrink-0" />
                <span className="truncate">{item.label}</span>
              </button>
            );
          })}
        </nav>
      </div>

      <div className="border-t border-[#D9E5E2] p-4 dark:border-[#3E4947]">
        <div className="text-xs font-medium text-[#181C1C] truncate dark:text-[#E0E3E1]">
          {settings?.business_name ?? 'LedgerStock Enterprises'}
        </div>
        <div className="mt-0.5 text-xs text-[#6E7977] dark:text-[#889391]">
          Currency: {settings?.currency_code ?? 'NGN'} ({settings?.currency_symbol ?? '₦'})
        </div>
      </div>
    </div>
  );

  return (
    <div className="min-h-screen bg-[#F7FAF8] text-[#181C1C] dark:bg-[#101414] dark:text-[#E0E3E1]">
      {/* Desktop persistent 256px sidebar */}
      <aside className="no-print fixed inset-y-0 left-0 z-30 hidden w-64 border-r border-[#D9E5E2] lg:block dark:border-[#3E4947]">
        {sidebarContent}
      </aside>

      {/* Mobile slide-over drawer */}
      {mobileOpen && (
        <div className="no-print fixed inset-0 z-40 flex lg:hidden">
          <div
            className="fixed inset-0 bg-[#181C1C]/40"
            onClick={() => setMobileOpen(false)}
            aria-hidden="true"
          />
          <aside className="relative z-50 w-64 border-r border-[#D9E5E2] bg-white dark:border-[#3E4947] dark:bg-[#181C1C]">
            <button
              type="button"
              onClick={() => setMobileOpen(false)}
              aria-label="Close navigation menu"
              className="absolute right-3 top-4 rounded-lg p-1.5 text-[#6E7977] hover:bg-[#F1F4F3] dark:text-[#BDC9C6]"
            >
              <X className="h-4 w-4" />
            </button>
            {sidebarContent}
          </aside>
        </div>
      )}

      <div className="lg:pl-64">
        {/* Top Utility Bar */}
        <header className="no-print sticky top-0 z-20 flex h-16 items-center justify-between gap-4 border-b border-[#D9E5E2] bg-white px-4 sm:px-6 dark:border-[#3E4947] dark:bg-[#181C1C]">
          <div className="flex min-w-0 items-center gap-3">
            <button
              type="button"
              onClick={() => setMobileOpen(true)}
              aria-label="Open navigation menu"
              className="rounded-lg p-2 text-[#3E4947] hover:bg-[#F1F4F3] lg:hidden dark:text-[#BDC9C6] dark:hover:bg-[#262B2A]"
            >
              <Menu className="h-5 w-5" />
            </button>
            <h1 className="truncate font-display text-lg font-semibold text-[#181C1C] dark:text-[#E0E3E1]">
              {currentTitle}
            </h1>
          </div>

          <div className="flex shrink-0 items-center gap-2 sm:gap-3">
            {/* Low-Stock Notification Bell */}
            <div className="relative" ref={notifRef}>
              <button
                type="button"
                onClick={() => setNotifOpen((v) => !v)}
                aria-label={`Notifications (${unreadCount} unread)`}
                className="relative rounded-lg border border-[#D9E5E2] bg-white p-2 text-[#3E4947] transition-colors hover:bg-[#F1F4F3] dark:border-[#3E4947] dark:bg-[#1C2020] dark:text-[#BDC9C6] dark:hover:bg-[#262B2A]"
              >
                <Bell className="h-4 w-4" />
                {unreadCount > 0 && (
                  <span className="absolute -right-1 -top-1 flex h-4 min-w-[16px] items-center justify-center rounded-full bg-[#BA1A1A] px-1 text-[10px] font-semibold text-white tabular-nums">
                    {unreadCount}
                  </span>
                )}
              </button>

              {notifOpen && (
                <div className="absolute right-0 mt-2 w-80 sm:w-96 rounded-xl border border-[#BDC9C6] bg-white shadow-lg dark:border-[#3E4947] dark:bg-[#181C1C]">
                  <div className="flex items-center justify-between border-b border-[#D9E5E2] px-4 py-3 dark:border-[#3E4947]">
                    <span className="font-display text-sm font-semibold">Stock Alerts</span>
                    {unreadCount > 0 && (
                      <button
                        type="button"
                        onClick={() => void markAllNotificationsRead()}
                        className="text-xs font-medium text-[#005C55] hover:underline dark:text-[#80D5CB]"
                      >
                        Mark all read
                      </button>
                    )}
                  </div>
                  <div className="max-h-80 divide-y divide-[#EBEFED] overflow-y-auto dark:divide-[#262B2A]">
                    {notifications.length === 0 ? (
                      <div className="px-4 py-6 text-center text-xs text-[#6E7977]">
                        No stock alerts recorded.
                      </div>
                    ) : (
                      notifications.slice(0, 10).map((n) => (
                        <div
                          key={n.id}
                          className={`px-4 py-3 text-xs ${
                            n.read_at ? 'opacity-65' : 'bg-[#F7FAF8] dark:bg-[#1C2020]'
                          }`}
                        >
                          <div className="flex items-start justify-between gap-2">
                            <span
                              className={`font-medium ${
                                n.type === 'out_of_stock'
                                  ? 'text-[#BA1A1A] dark:text-[#FFB4AB]'
                                  : 'text-[#B45309] dark:text-[#FCD34D]'
                              }`}
                            >
                              {n.type === 'out_of_stock' ? 'Out of stock' : 'Low stock'} · {n.sku}
                            </span>
                            {!n.read_at && (
                              <button
                                type="button"
                                onClick={() => void markNotificationRead(n.id)}
                                className="shrink-0 text-[11px] font-medium text-[#005C55] hover:underline dark:text-[#80D5CB]"
                              >
                                Dismiss
                              </button>
                            )}
                          </div>
                          <p className="mt-1 text-[#181C1C] dark:text-[#E0E3E1]">{n.message}</p>
                          <div className="mt-1 text-[11px] text-[#6E7977] tabular-nums">
                            {formatDateTime(n.created_at)}
                          </div>
                        </div>
                      ))
                    )}
                  </div>
                </div>
              )}
            </div>

            <button
              type="button"
              onClick={toggleTheme}
              aria-label={theme === 'dark' ? 'Switch to light theme' : 'Switch to dark theme'}
              className="rounded-lg border border-[#D9E5E2] bg-white p-2 text-[#3E4947] transition-colors hover:bg-[#F1F4F3] dark:border-[#3E4947] dark:bg-[#1C2020] dark:text-[#BDC9C6] dark:hover:bg-[#262B2A]"
            >
              {theme === 'dark' ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
            </button>

            <div className="hidden border-l border-[#D9E5E2] pl-3 sm:block dark:border-[#3E4947]">
              <div className="text-xs font-semibold text-[#181C1C] whitespace-nowrap dark:text-[#E0E3E1]">
                {user?.name}
              </div>
              <div className="text-[11px] text-[#6E7977] whitespace-nowrap dark:text-[#889391]">
                {user?.role_label}
              </div>
            </div>

            <button
              type="button"
              onClick={logout}
              aria-label="Sign out"
              className="inline-flex items-center gap-1.5 rounded-lg border border-[#D9E5E2] bg-white px-3 py-2 text-xs font-medium text-[#3E4947] whitespace-nowrap transition-colors hover:bg-[#F1F4F3] hover:text-[#181C1C] dark:border-[#3E4947] dark:bg-[#1C2020] dark:text-[#BDC9C6] dark:hover:bg-[#262B2A]"
            >
              <LogOut className="h-3.5 w-3.5 shrink-0" />
              <span className="hidden sm:inline">Sign out</span>
            </button>
          </div>
        </header>

        <main className="mx-auto max-w-7xl px-4 py-6 sm:px-6">{children}</main>
      </div>
    </div>
  );
}
