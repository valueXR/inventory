import type { NavSection, PermissionName, RoleName } from './types.ts';

export const ROLE_PERMISSIONS: Record<RoleName, PermissionName[]> = {
  admin: [
    'dashboard.view',
    'products.view',
    'products.create',
    'products.edit',
    'products.archive',
    'categories.view',
    'categories.manage',
    'suppliers.view',
    'suppliers.manage',
    'purchases.view',
    'purchases.manage',
    'inventory.view',
    'stock.adjust',
    'sales.view',
    'sales.create',
    'sales.refund',
    'reports.view',
    'reports.inventory',
    'reports.sales',
    'reports.profit',
    'users.manage',
    'settings.manage',
    'audit.view',
  ],
  inventory_manager: [
    'dashboard.view',
    'products.view',
    'products.create',
    'products.edit',
    'products.archive',
    'categories.view',
    'categories.manage',
    'suppliers.view',
    'suppliers.manage',
    'purchases.view',
    'purchases.manage',
    'inventory.view',
    'stock.adjust',
    'sales.view',
    'reports.view',
    'reports.inventory',
  ],
  sales_staff: [
    'dashboard.view',
    'products.view',
    'categories.view',
    'suppliers.view',
    'sales.view',
    'sales.create',
    'sales.refund',
    'reports.view',
    'reports.sales',
  ],
  viewer: [
    'dashboard.view',
    'products.view',
    'categories.view',
    'suppliers.view',
    'purchases.view',
    'inventory.view',
    'sales.view',
    'reports.view',
    'reports.inventory',
    'reports.sales',
  ],
};

export function hasPermission(role: RoleName | undefined | null, permission: PermissionName): boolean {
  if (!role) return false;
  return ROLE_PERMISSIONS[role]?.includes(permission) ?? false;
}

export const NAV_SECTION_PERMISSIONS: Record<NavSection, PermissionName> = {
  dashboard: 'dashboard.view',
  products: 'products.view',
  categories: 'categories.view',
  inventory: 'inventory.view',
  purchases: 'purchases.view',
  sales: 'sales.view',
  suppliers: 'suppliers.view',
  reports: 'reports.view',
  users: 'users.manage',
  settings: 'settings.manage',
};

export function canAccessSection(role: RoleName | undefined | null, section: NavSection): boolean {
  const perm = NAV_SECTION_PERMISSIONS[section];
  return hasPermission(role, perm);
}
