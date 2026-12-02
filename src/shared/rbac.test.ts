import test from 'node:test';
import assert from 'node:assert/strict';
import { canAccessSection, hasPermission } from './rbac.ts';

test('admin has full access including users, settings, audit, and refunds', () => {
  assert.equal(hasPermission('admin', 'users.manage'), true);
  assert.equal(hasPermission('admin', 'settings.manage'), true);
  assert.equal(hasPermission('admin', 'audit.view'), true);
  assert.equal(hasPermission('admin', 'sales.refund'), true);
  assert.equal(canAccessSection('admin', 'users'), true);
});

test('inventory_manager can manage products and purchases but not users, settings, or refunds', () => {
  assert.equal(hasPermission('inventory_manager', 'products.create'), true);
  assert.equal(hasPermission('inventory_manager', 'purchases.manage'), true);
  assert.equal(hasPermission('inventory_manager', 'stock.adjust'), true);
  assert.equal(hasPermission('inventory_manager', 'sales.create'), false);
  assert.equal(hasPermission('inventory_manager', 'sales.refund'), false);
  assert.equal(hasPermission('inventory_manager', 'users.manage'), false);
  assert.equal(hasPermission('inventory_manager', 'settings.manage'), false);
});

test('sales_staff can create sales and view sales reports but cannot adjust stock or manage users', () => {
  assert.equal(hasPermission('sales_staff', 'sales.create'), true);
  assert.equal(hasPermission('sales_staff', 'reports.sales'), true);
  assert.equal(hasPermission('sales_staff', 'stock.adjust'), false);
  assert.equal(hasPermission('sales_staff', 'purchases.manage'), false);
  assert.equal(hasPermission('sales_staff', 'users.manage'), false);
  assert.equal(canAccessSection('sales_staff', 'purchases'), false);
});

test('viewer is strictly read-only across all modules', () => {
  assert.equal(hasPermission('viewer', 'dashboard.view'), true);
  assert.equal(hasPermission('viewer', 'products.view'), true);
  assert.equal(hasPermission('viewer', 'products.create'), false);
  assert.equal(hasPermission('viewer', 'sales.create'), false);
  assert.equal(hasPermission('viewer', 'purchases.manage'), false);
  assert.equal(hasPermission('viewer', 'stock.adjust'), false);
  assert.equal(hasPermission('viewer', 'users.manage'), false);
});
