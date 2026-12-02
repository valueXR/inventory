import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import { apiRequest, setAuthToken } from '../lib/api.ts';
import { hasPermission } from '../shared/rbac.ts';
import type { AppNotification, BusinessSettings, PermissionName, User } from '../shared/types.ts';

interface AuthContextValue {
  user: User | null;
  settings: BusinessSettings | null;
  notifications: AppNotification[];
  unreadCount: number;
  theme: 'light' | 'dark';
  toggleTheme: () => void;
  loginWithPassword: (email: string, password: string) => Promise<void>;
  loginWithDemo: (email: string) => Promise<void>;
  logout: () => void;
  can: (perm: PermissionName) => boolean;
  refreshNotifications: () => Promise<void>;
  markNotificationRead: (id: string) => Promise<void>;
  markAllNotificationsRead: () => Promise<void>;
  updateSettingsState: (next: BusinessSettings) => void;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [settings, setSettings] = useState<BusinessSettings | null>(null);
  const [notifications, setNotifications] = useState<AppNotification[]>([]);
  const [theme, setTheme] = useState<'light' | 'dark'>('light');

  useEffect(() => {
    const root = document.documentElement;
    if (theme === 'dark') {
      root.classList.add('dark');
    } else {
      root.classList.remove('dark');
    }
  }, [theme]);

  const toggleTheme = useCallback(() => {
    setTheme((prev) => (prev === 'light' ? 'dark' : 'light'));
  }, []);

  const refreshNotifications = useCallback(async () => {
    try {
      const res = await apiRequest<{ notifications: AppNotification[] }>('/api/notifications');
      setNotifications(res.notifications);
    } catch {
      // ignore if signed out
    }
  }, []);

  const loginWithPassword = useCallback(
    async (email: string, password: string) => {
      const res = await apiRequest<{ token: string; user: User; settings: BusinessSettings }>('/api/auth/login', {
        method: 'POST',
        body: JSON.stringify({ email, password }),
      });
      setAuthToken(res.token);
      setUser(res.user);
      setSettings(res.settings);
      await refreshNotifications();
    },
    [refreshNotifications]
  );

  const loginWithDemo = useCallback(
    async (email: string) => {
      const res = await apiRequest<{ token: string; user: User; settings: BusinessSettings }>('/api/auth/demo-login', {
        method: 'POST',
        body: JSON.stringify({ email }),
      });
      setAuthToken(res.token);
      setUser(res.user);
      setSettings(res.settings);
      await refreshNotifications();
    },
    [refreshNotifications]
  );

  const logout = useCallback(() => {
    setAuthToken(null);
    setUser(null);
    setNotifications([]);
  }, []);

  const can = useCallback(
    (perm: PermissionName) => hasPermission(user?.role_name, perm),
    [user?.role_name]
  );

  const markNotificationRead = useCallback(async (id: string) => {
    await apiRequest(`/api/notifications/${encodeURIComponent(id)}/read`, { method: 'POST' });
    setNotifications((prev) =>
      prev.map((n) => (n.id === id ? { ...n, read_at: new Date().toISOString() } : n))
    );
  }, []);

  const markAllNotificationsRead = useCallback(async () => {
    await apiRequest('/api/notifications/read-all', { method: 'POST' });
    const now = new Date().toISOString();
    setNotifications((prev) => prev.map((n) => (n.read_at ? n : { ...n, read_at: now })));
  }, []);

  const unreadCount = notifications.filter((n) => !n.read_at).length;

  return (
    <AuthContext.Provider
      value={{
        user,
        settings,
        notifications,
        unreadCount,
        theme,
        toggleTheme,
        loginWithPassword,
        loginWithDemo,
        logout,
        can,
        refreshNotifications,
        markNotificationRead,
        markAllNotificationsRead,
        updateSettingsState: setSettings,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used inside AuthProvider');
  return ctx;
}
