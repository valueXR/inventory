import test from 'node:test';
import assert from 'node:assert/strict';
import { createDatabase } from './db.ts';
import {
  adjustStockService,
  createCategoryService,
  createProductService,
  createPurchaseService,
  createSaleService,
  deleteCategoryService,
  DomainError,
  processRefundService,
  transitionPurchaseStatusService,
  updateProductService,
} from './services.ts';

test('duplicate SKU is rejected and ordinary product update never mutates stock_quantity', () => {
  const db = createDatabase(':memory:');
  const cat = db.prepare('SELECT id FROM categories LIMIT 1').get() as { id: number };
  const admin = db.prepare("SELECT id FROM users WHERE email = 'adebayo@ledgerstock.ng'").get() as { id: number };

  const p1 = createProductService(db, admin.id, {
    category_id: cat.id,
    name: 'Test Inverter 2kVA',
    sku: 'TEST-INV-2000',
    cost_price: 120000,
    selling_price: 155000,
    opening_stock: 10,
    min_stock_threshold: 3,
    unit: 'pcs',
  });

  assert.equal(p1.stock_quantity, 10);

  assert.throws(
    () =>
      createProductService(db, admin.id, {
        category_id: cat.id,
        name: 'Duplicate SKU Product',
        sku: 'test-inv-2000',
        cost_price: 1000,
        selling_price: 2000,
        opening_stock: 5,
        min_stock_threshold: 1,
        unit: 'pcs',
      }),
    (err: unknown) => err instanceof DomainError && err.status === 422
  );

  // Even if extra fields were passed at runtime, updateProductService preserves stock_quantity = 10
  const updated = updateProductService(db, admin.id, p1.id, {
    category_id: cat.id,
    name: 'Test Inverter 2kVA Pro',
    sku: 'TEST-INV-2000',
    cost_price: 125000,
    selling_price: 160000,
    min_stock_threshold: 4,
    unit: 'pcs',
  });
  assert.equal(updated.stock_quantity, 10);
});

test('category deletion is blocked when products exist and allowed when empty', () => {
  const db = createDatabase(':memory:');
  const admin = db.prepare("SELECT id FROM users WHERE email = 'adebayo@ledgerstock.ng'").get() as { id: number };
  const usedCat = db.prepare('SELECT id FROM categories LIMIT 1').get() as { id: number };

  assert.throws(
    () => deleteCategoryService(db, admin.id, usedCat.id),
    (err: unknown) => err instanceof DomainError && err.status === 409
  );

  const emptyCat = createCategoryService(db, admin.id, { name: 'Temporary Empty Category' }) as { id: number };
  deleteCategoryService(db, admin.id, emptyCat.id);
  const check = db.prepare('SELECT id FROM categories WHERE id = ?').get(emptyCat.id);
  assert.equal(check, undefined);
});

test('purchase workflow does not increment stock on draft/ordered and receiving is idempotent', () => {
  const db = createDatabase(':memory:');
  const inv = db.prepare("SELECT id FROM users WHERE email = 'chidinma@ledgerstock.ng'").get() as { id: number };
  const sup = db.prepare('SELECT id FROM suppliers LIMIT 1').get() as { id: number };
  const prod = db.prepare("SELECT id, stock_quantity FROM products WHERE sku = 'ELC-UPS-1100'").get() as {
    id: number;
    stock_quantity: number;
  };

  const po = createPurchaseService(db, inv.id, {
    supplier_id: sup.id,
    purchase_date: '2026-12-02',
    status: 'draft',
    items: [{ product_id: prod.id, quantity: 6, unit_cost: 81000 }],
  }) as { id: number; status: string };

  assert.equal(po.status, 'draft');
  const afterDraft = db.prepare('SELECT stock_quantity FROM products WHERE id = ?').get(prod.id) as { stock_quantity: number };
  assert.equal(afterDraft.stock_quantity, prod.stock_quantity);

  transitionPurchaseStatusService(db, inv.id, po.id, 'ordered');
  const afterOrdered = db.prepare('SELECT stock_quantity FROM products WHERE id = ?').get(prod.id) as { stock_quantity: number };
  assert.equal(afterOrdered.stock_quantity, prod.stock_quantity);

  transitionPurchaseStatusService(db, inv.id, po.id, 'received');
  const afterReceived = db.prepare('SELECT stock_quantity FROM products WHERE id = ?').get(prod.id) as { stock_quantity: number };
  assert.equal(afterReceived.stock_quantity, prod.stock_quantity + 6);

  // Re-submitting received must fail with 409 and NOT double-increment
  assert.throws(
    () => transitionPurchaseStatusService(db, inv.id, po.id, 'received'),
    (err: unknown) => err instanceof DomainError && err.status === 409
  );
  const afterRetry = db.prepare('SELECT stock_quantity FROM products WHERE id = ?').get(prod.id) as { stock_quantity: number };
  assert.equal(afterRetry.stock_quantity, prod.stock_quantity + 6);
});

test('sale transaction validates stock atomically, uses server prices, and refund restocks without deleting sale', () => {
  const db = createDatabase(':memory:');
  const cashier = db.prepare("SELECT id FROM users WHERE email = 'ibrahim@ledgerstock.ng'").get() as { id: number };
  const prod = db.prepare('SELECT id, stock_quantity, selling_price FROM products WHERE sku = ?').get('NET-RTR-AX55') as {
    id: number;
    stock_quantity: number;
    selling_price: number;
  };

  // Insufficient stock must fail and roll back
  assert.throws(
    () =>
      createSaleService(db, cashier.id, {
        payment_method: 'pos',
        items: [{ product_id: prod.id, quantity: prod.stock_quantity + 10 }],
      }),
    (err: unknown) => err instanceof DomainError && err.status === 422
  );
  const unchanged = db.prepare('SELECT stock_quantity FROM products WHERE id = ?').get(prod.id) as { stock_quantity: number };
  assert.equal(unchanged.stock_quantity, prod.stock_quantity);

  // Valid sale of 2 units
  const sale = createSaleService(db, cashier.id, {
    customer_name: 'Unit Test Buyer',
    payment_method: 'pos',
    items: [{ product_id: prod.id, quantity: 2 }],
  }) as unknown as { id: number; subtotal: number; status: string; items: Array<{ id: number }> };

  assert.equal(sale.subtotal, prod.selling_price * 2);
  const afterSale = db.prepare('SELECT stock_quantity FROM products WHERE id = ?').get(prod.id) as { stock_quantity: number };
  assert.equal(afterSale.stock_quantity, prod.stock_quantity - 2);

  // Refund 1 unit with restock = true
  const refundedSale = processRefundService(db, cashier.id, {
    sale_id: sale.id,
    reason: 'Customer changed mind',
    items: [{ sale_item_id: sale.items[0].id, quantity: 1, restock: true }],
  }) as unknown as { id: number; status: string; refunds: Array<{ total_refund_amount: number }> };

  assert.equal(refundedSale.refunds.length, 1);
  const afterRefund = db.prepare('SELECT stock_quantity FROM products WHERE id = ?').get(prod.id) as { stock_quantity: number };
  assert.equal(afterRefund.stock_quantity, prod.stock_quantity - 1);
});

test('stock adjustment requires reason, creates audit log, and dispatches low-stock notification', () => {
  const db = createDatabase(':memory:');
  const inv = db.prepare("SELECT id FROM users WHERE email = 'chidinma@ledgerstock.ng'").get() as { id: number };
  const prod = db.prepare("SELECT id, stock_quantity, min_stock_threshold FROM products WHERE sku = 'NET-SWT-008'").get() as {
    id: number;
    stock_quantity: number;
    min_stock_threshold: number;
  };

  assert.throws(
    () =>
      adjustStockService(db, inv.id, {
        product_id: prod.id,
        adjustment_type: 'damaged',
        quantity_change: -1,
        reason: '   ',
      }),
    (err: unknown) => err instanceof DomainError && err.status === 422
  );

  // Drop stock below threshold (9 -> 3, threshold 4)
  const res = adjustStockService(db, inv.id, {
    product_id: prod.id,
    adjustment_type: 'damaged',
    quantity_change: -6,
    reason: 'Water leak in warehouse aisle B',
  });
  assert.equal(res.new_quantity, 3);

  const notif = db.prepare("SELECT * FROM notifications WHERE product_id = ? AND type = 'low_stock'").get(prod.id);
  assert.ok(notif);

  const audit = db.prepare("SELECT * FROM audit_logs WHERE action = 'stock.adjusted' AND auditable_id = ?").get(prod.id);
  assert.ok(audit);
});
