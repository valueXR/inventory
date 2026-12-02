import crypto from 'node:crypto';
import type { DatabaseSync } from 'node:sqlite';
import {
  calculateLineTotal,
  calculatePurchaseTotals,
  calculateSaleTotals,
  roundMoney,
  roundQty,
  slugify,
} from '../src/shared/calculations.ts';
import type {
  AdjustmentType,
  BusinessSettings,
  PaymentMethod,
  PurchaseStatus,
} from '../src/shared/types.ts';

export class DomainError extends Error {
  status: number;
  constructor(message: string, status = 400) {
    super(message);
    this.status = status;
  }
}

export function withTransaction<T>(db: DatabaseSync, fn: () => T): T {
  db.exec('BEGIN IMMEDIATE;');
  try {
    const result = fn();
    db.exec('COMMIT;');
    return result;
  } catch (err) {
    try {
      db.exec('ROLLBACK;');
    } catch {
      // ignore rollback failure if already rolled back
    }
    throw err;
  }
}

function getSettings(db: DatabaseSync): BusinessSettings {
  const row = db.prepare('SELECT * FROM business_settings WHERE id = 1').get() as
    | (Omit<BusinessSettings, 'tax_enabled' | 'low_stock_email_enabled'> & {
        tax_enabled: number;
        low_stock_email_enabled: number;
      })
    | undefined;
  if (!row) {
    throw new DomainError('Business settings not initialized.', 500);
  }
  return {
    ...row,
    tax_enabled: Boolean(row.tax_enabled),
    low_stock_email_enabled: Boolean(row.low_stock_email_enabled),
  };
}

function writeAuditLog(
  db: DatabaseSync,
  userId: number | null,
  action: string,
  auditableType: string,
  auditableId: number,
  oldValues: unknown,
  newValues: unknown,
  ipAddress: string | null = null
): void {
  db.prepare(
    `INSERT INTO audit_logs (user_id, action, auditable_type, auditable_id, old_values, new_values, ip_address)
     VALUES (?, ?, ?, ?, ?, ?, ?)`
  ).run(
    userId,
    action,
    auditableType,
    auditableId,
    oldValues ? JSON.stringify(oldValues) : null,
    newValues ? JSON.stringify(newValues) : null,
    ipAddress
  );
}

function maybeNotifyLowStock(
  db: DatabaseSync,
  product: { id: number; name: string; sku: string; stock_quantity: number; min_stock_threshold: number }
): void {
  if (product.stock_quantity > product.min_stock_threshold) return;
  const type = product.stock_quantity <= 0 ? 'out_of_stock' : 'low_stock';
  const message =
    type === 'out_of_stock'
      ? `Out of stock: ${product.name} (${product.sku}) has 0 remaining.`
      : `Low stock: ${product.name} (${product.sku}) has ${product.stock_quantity} remaining (threshold: ${product.min_stock_threshold}).`;

  const existingUnread = db
    .prepare('SELECT id FROM notifications WHERE product_id = ? AND type = ? AND read_at IS NULL')
    .get(product.id, type) as { id: string } | undefined;

  if (existingUnread) {
    db.prepare(
      'UPDATE notifications SET stock_quantity = ?, min_stock_threshold = ?, message = ? WHERE id = ?'
    ).run(product.stock_quantity, product.min_stock_threshold, message, existingUnread.id);
  } else {
    db.prepare(
      `INSERT INTO notifications (id, type, product_id, product_name, sku, stock_quantity, min_stock_threshold, message)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
    ).run(
      crypto.randomUUID(),
      type,
      product.id,
      product.name,
      product.sku,
      product.stock_quantity,
      product.min_stock_threshold,
      message
    );
  }
}

export interface CreateCategoryInput {
  name: string;
  description?: string;
}

export function createCategoryService(db: DatabaseSync, userId: number, input: CreateCategoryInput) {
  const name = input.name?.trim();
  if (!name) throw new DomainError('Category name is required.', 422);
  const slug = slugify(name);
  const exists = db.prepare('SELECT id FROM categories WHERE LOWER(name) = LOWER(?) OR slug = ?').get(name, slug);
  if (exists) throw new DomainError('A category with this name already exists.', 422);

  return withTransaction(db, () => {
    const info = db
      .prepare('INSERT INTO categories (name, slug, description) VALUES (?, ?, ?)')
      .run(name, slug, (input.description ?? '').trim());
    const id = Number(info.lastInsertRowid);
    const created = db.prepare('SELECT * FROM categories WHERE id = ?').get(id);
    writeAuditLog(db, userId, 'category.created', 'Category', id, null, created);
    return created;
  });
}

export function deleteCategoryService(db: DatabaseSync, userId: number, categoryId: number): void {
  const cat = db.prepare('SELECT * FROM categories WHERE id = ?').get(categoryId);
  if (!cat) throw new DomainError('Category not found.', 404);

  const countRow = db
    .prepare('SELECT COUNT(*) as cnt FROM products WHERE category_id = ? AND deleted_at IS NULL')
    .get(categoryId) as { cnt: number };
  if (countRow.cnt > 0) {
    throw new DomainError(
      `Cannot delete category while ${countRow.cnt} product(s) are assigned to it.`,
      409
    );
  }

  withTransaction(db, () => {
    db.prepare('DELETE FROM categories WHERE id = ?').run(categoryId);
    writeAuditLog(db, userId, 'category.deleted', 'Category', categoryId, cat, null);
  });
}

export interface ProductInput {
  category_id: number;
  supplier_id?: number | null;
  name: string;
  sku: string;
  barcode?: string | null;
  description?: string;
  brand?: string;
  cost_price: number;
  selling_price: number;
  opening_stock?: number;
  min_stock_threshold: number;
  unit: string;
  status?: 'active' | 'inactive';
}

export function createProductService(db: DatabaseSync, userId: number, input: ProductInput) {
  const name = input.name?.trim();
  const sku = input.sku?.trim().toUpperCase();
  const unit = (input.unit ?? 'pcs').trim() || 'pcs';
  if (!name || !sku) throw new DomainError('Product name and SKU are required.', 422);
  if (input.cost_price < 0 || input.selling_price < 0 || input.min_stock_threshold < 0) {
    throw new DomainError('Prices and thresholds cannot be negative.', 422);
  }
  const openingStock = roundQty(Math.max(0, Number(input.opening_stock ?? 0)));

  const skuExists = db.prepare('SELECT id FROM products WHERE UPPER(sku) = ?').get(sku);
  if (skuExists) throw new DomainError(`SKU "${sku}" is already assigned to another product.`, 422);

  const catExists = db.prepare('SELECT id FROM categories WHERE id = ?').get(input.category_id);
  if (!catExists) throw new DomainError('Selected category does not exist.', 422);

  return withTransaction(db, () => {
    const info = db
      .prepare(
        `INSERT INTO products (category_id, supplier_id, name, sku, barcode, description, brand, cost_price, selling_price, stock_quantity, min_stock_threshold, unit, status)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      )
      .run(
        input.category_id,
        input.supplier_id || null,
        name,
        sku,
        input.barcode?.trim() || null,
        (input.description ?? '').trim(),
        (input.brand ?? '').trim(),
        roundMoney(input.cost_price),
        roundMoney(input.selling_price),
        openingStock,
        roundQty(input.min_stock_threshold),
        unit,
        input.status === 'inactive' ? 'inactive' : 'active'
      );
    const id = Number(info.lastInsertRowid);

    if (openingStock > 0) {
      db.prepare(
        `INSERT INTO inventory_movements (product_id, user_id, movement_type, quantity, previous_quantity, new_quantity, reason, reference_type, reference_id)
         VALUES (?, ?, 'opening_stock', ?, 0, ?, 'Opening stock at product creation', 'Product', ?)`
      ).run(id, userId, openingStock, openingStock, id);
    }

    const created = db.prepare('SELECT * FROM products WHERE id = ?').get(id) as {
      id: number;
      name: string;
      sku: string;
      stock_quantity: number;
      min_stock_threshold: number;
    };
    maybeNotifyLowStock(db, created);
    writeAuditLog(db, userId, 'product.created', 'Product', id, null, created);
    return created;
  });
}

export function updateProductService(
  db: DatabaseSync,
  userId: number,
  productId: number,
  input: Omit<ProductInput, 'opening_stock'>
) {
  const existing = db.prepare('SELECT * FROM products WHERE id = ? AND deleted_at IS NULL').get(productId) as
    | Record<string, unknown>
    | undefined;
  if (!existing) throw new DomainError('Product not found.', 404);

  const name = input.name?.trim();
  const sku = input.sku?.trim().toUpperCase();
  if (!name || !sku) throw new DomainError('Product name and SKU are required.', 422);
  if (input.cost_price < 0 || input.selling_price < 0 || input.min_stock_threshold < 0) {
    throw new DomainError('Prices and thresholds cannot be negative.', 422);
  }

  const skuDup = db.prepare('SELECT id FROM products WHERE UPPER(sku) = ? AND id != ?').get(sku, productId);
  if (skuDup) throw new DomainError(`SKU "${sku}" is already used by another product.`, 422);

  // NOTE: stock_quantity is intentionally NOT updated by product edit forms (Immutable Stock Ledger principle).
  return withTransaction(db, () => {
    db.prepare(
      `UPDATE products
       SET category_id = ?, supplier_id = ?, name = ?, sku = ?, barcode = ?, description = ?, brand = ?,
           cost_price = ?, selling_price = ?, min_stock_threshold = ?, unit = ?, status = ?, updated_at = datetime('now')
       WHERE id = ?`
    ).run(
      input.category_id,
      input.supplier_id || null,
      name,
      sku,
      input.barcode?.trim() || null,
      (input.description ?? '').trim(),
      (input.brand ?? '').trim(),
      roundMoney(input.cost_price),
      roundMoney(input.selling_price),
      roundQty(input.min_stock_threshold),
      (input.unit ?? 'pcs').trim() || 'pcs',
      input.status === 'inactive' ? 'inactive' : 'active',
      productId
    );
    const updated = db.prepare('SELECT * FROM products WHERE id = ?').get(productId) as {
      id: number;
      name: string;
      sku: string;
      stock_quantity: number;
      min_stock_threshold: number;
    };
    maybeNotifyLowStock(db, updated);
    writeAuditLog(db, userId, 'product.updated', 'Product', productId, existing, updated);
    return updated;
  });
}

export interface AdjustStockInput {
  product_id: number;
  adjustment_type: AdjustmentType;
  quantity_change: number;
  reason: string;
}

export function adjustStockService(db: DatabaseSync, userId: number, input: AdjustStockInput) {
  const reason = input.reason?.trim();
  if (!reason) throw new DomainError('A reason is required for every stock adjustment.', 422);
  const delta = roundQty(Number(input.quantity_change));
  if (!Number.isFinite(delta) || delta === 0) {
    throw new DomainError('Quantity adjustment must be a non-zero number.', 422);
  }
  if ((input.adjustment_type === 'damaged' || input.adjustment_type === 'lost') && delta > 0) {
    throw new DomainError('Damaged or lost adjustments must deduct stock (negative quantity).', 422);
  }

  return withTransaction(db, () => {
    const product = db
      .prepare('SELECT * FROM products WHERE id = ? AND deleted_at IS NULL')
      .get(input.product_id) as
      | { id: number; name: string; sku: string; stock_quantity: number; min_stock_threshold: number }
      | undefined;

    if (!product) throw new DomainError('Product not found.', 404);
    const prevQty = roundQty(product.stock_quantity);
    const newQty = roundQty(prevQty + delta);
    if (newQty < 0) {
      throw new DomainError(
        `Adjustment would drop stock below zero (current: ${prevQty}, requested change: ${delta}).`,
        422
      );
    }

    const adjInfo = db
      .prepare(
        `INSERT INTO stock_adjustments (product_id, adjusted_by, adjustment_type, quantity_change, reason)
         VALUES (?, ?, ?, ?, ?)`
      )
      .run(product.id, userId, input.adjustment_type, delta, reason);
    const adjId = Number(adjInfo.lastInsertRowid);

    const movementType =
      input.adjustment_type === 'damaged'
        ? 'damaged'
        : input.adjustment_type === 'lost'
          ? 'lost'
          : input.adjustment_type === 'opening_stock'
            ? 'opening_stock'
            : 'manual_adjustment';

    db.prepare(
      `INSERT INTO inventory_movements (product_id, user_id, movement_type, quantity, previous_quantity, new_quantity, reason, reference_type, reference_id)
       VALUES (?, ?, ?, ?, ?, ?, ?, 'StockAdjustment', ?)`
    ).run(product.id, userId, movementType, delta, prevQty, newQty, reason, adjId);

    db.prepare(`UPDATE products SET stock_quantity = ?, updated_at = datetime('now') WHERE id = ?`).run(
      newQty,
      product.id
    );

    const updatedProduct = { ...product, stock_quantity: newQty };
    maybeNotifyLowStock(db, updatedProduct);
    writeAuditLog(
      db,
      userId,
      'stock.adjusted',
      'Product',
      product.id,
      { stock_quantity: prevQty },
      { stock_quantity: newQty, adjustment_type: input.adjustment_type, reason }
    );

    return {
      adjustment_id: adjId,
      product_id: product.id,
      previous_quantity: prevQty,
      new_quantity: newQty,
    };
  });
}

export interface CreatePurchaseInput {
  supplier_id: number;
  purchase_date: string;
  status?: 'draft' | 'ordered';
  additional_costs?: number;
  discount_amount?: number;
  payment_status?: 'unpaid' | 'partial' | 'paid';
  notes?: string;
  items: Array<{ product_id: number; quantity: number; unit_cost: number }>;
}

export function createPurchaseService(db: DatabaseSync, userId: number, input: CreatePurchaseInput) {
  if (!input.items || input.items.length === 0) {
    throw new DomainError('Purchase order must contain at least one item.', 422);
  }
  const supplier = db.prepare('SELECT id FROM suppliers WHERE id = ?').get(input.supplier_id);
  if (!supplier) throw new DomainError('Selected supplier does not exist.', 422);

  for (const item of input.items) {
    if (!Number.isFinite(item.quantity) || item.quantity <= 0) {
      throw new DomainError('All purchase line quantities must be greater than zero.', 422);
    }
    if (!Number.isFinite(item.unit_cost) || item.unit_cost < 0) {
      throw new DomainError('Unit cost cannot be negative.', 422);
    }
    const prod = db.prepare('SELECT id FROM products WHERE id = ? AND deleted_at IS NULL').get(item.product_id);
    if (!prod) throw new DomainError(`Product #${item.product_id} does not exist.`, 422);
  }

  const totals = calculatePurchaseTotals(
    input.items.map((i) => ({ quantity: i.quantity, unitCost: i.unit_cost })),
    input.additional_costs ?? 0,
    input.discount_amount ?? 0
  );

  const refNum = `PO-${new Date().getFullYear()}-${String(Date.now()).slice(-6)}`;
  const initialStatus = input.status === 'ordered' ? 'ordered' : 'draft';

  return withTransaction(db, () => {
    const info = db
      .prepare(
        `INSERT INTO purchases (reference_number, supplier_id, created_by, purchase_date, status, subtotal, additional_costs, discount_amount, total_amount, payment_status, notes)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      )
      .run(
        refNum,
        input.supplier_id,
        userId,
        input.purchase_date || new Date().toISOString().slice(0, 10),
        initialStatus,
        totals.subtotal,
        totals.additionalCosts,
        totals.discountAmount,
        totals.totalAmount,
        input.payment_status ?? 'unpaid',
        (input.notes ?? '').trim()
      );
    const purchaseId = Number(info.lastInsertRowid);

    const insertItem = db.prepare(
      'INSERT INTO purchase_items (purchase_id, product_id, quantity, unit_cost, line_total) VALUES (?, ?, ?, ?, ?)'
    );
    for (const item of input.items) {
      const lineTotal = calculateLineTotal(item.quantity, item.unit_cost);
      insertItem.run(purchaseId, item.product_id, roundQty(item.quantity), roundMoney(item.unit_cost), lineTotal);
    }

    const created = db.prepare('SELECT * FROM purchases WHERE id = ?').get(purchaseId);
    writeAuditLog(db, userId, 'purchase.created', 'Purchase', purchaseId, null, created);
    return created;
  });
}

export function transitionPurchaseStatusService(
  db: DatabaseSync,
  userId: number,
  purchaseId: number,
  targetStatus: PurchaseStatus,
  paymentStatus?: 'unpaid' | 'partial' | 'paid'
) {
  return withTransaction(db, () => {
    const purchase = db.prepare('SELECT * FROM purchases WHERE id = ?').get(purchaseId) as
      | { id: number; reference_number: string; status: PurchaseStatus; payment_status: string }
      | undefined;
    if (!purchase) throw new DomainError('Purchase order not found.', 404);

    if (paymentStatus && paymentStatus !== purchase.payment_status && targetStatus === purchase.status) {
      db.prepare('UPDATE purchases SET payment_status = ? WHERE id = ?').run(paymentStatus, purchaseId);
      return db.prepare('SELECT * FROM purchases WHERE id = ?').get(purchaseId);
    }

    if (purchase.status === 'received') {
      if (paymentStatus) {
        db.prepare('UPDATE purchases SET payment_status = ? WHERE id = ?').run(paymentStatus, purchaseId);
        return db.prepare('SELECT * FROM purchases WHERE id = ?').get(purchaseId);
      }
      throw new DomainError('Purchase has already been received and cannot be re-processed.', 409);
    }
    if (purchase.status === 'cancelled') {
      throw new DomainError('Cancelled purchases cannot change status.', 409);
    }

    if (targetStatus === 'ordered') {
      db.prepare('UPDATE purchases SET status = ? WHERE id = ?').run('ordered', purchaseId);
      writeAuditLog(db, userId, 'purchase.ordered', 'Purchase', purchaseId, { status: purchase.status }, { status: 'ordered' });
      return db.prepare('SELECT * FROM purchases WHERE id = ?').get(purchaseId);
    }

    if (targetStatus === 'cancelled') {
      db.prepare('UPDATE purchases SET status = ? WHERE id = ?').run('cancelled', purchaseId);
      writeAuditLog(db, userId, 'purchase.cancelled', 'Purchase', purchaseId, { status: purchase.status }, { status: 'cancelled' });
      return db.prepare('SELECT * FROM purchases WHERE id = ?').get(purchaseId);
    }

    if (targetStatus === 'received') {
      const items = db
        .prepare('SELECT * FROM purchase_items WHERE purchase_id = ?')
        .all(purchaseId) as Array<{ product_id: number; quantity: number; unit_cost: number }>;

      for (const item of items) {
        const prod = db.prepare('SELECT * FROM products WHERE id = ?').get(item.product_id) as {
          id: number;
          stock_quantity: number;
        };
        const prevQty = roundQty(prod.stock_quantity);
        const newQty = roundQty(prevQty + item.quantity);

        db.prepare(
          `UPDATE products SET stock_quantity = ?, cost_price = ?, updated_at = datetime('now') WHERE id = ?`
        ).run(newQty, roundMoney(item.unit_cost), item.product_id);

        db.prepare(
          `INSERT INTO inventory_movements (product_id, user_id, movement_type, quantity, previous_quantity, new_quantity, reason, reference_type, reference_id)
           VALUES (?, ?, 'purchase_received', ?, ?, ?, ?, 'Purchase', ?)`
        ).run(
          item.product_id,
          userId,
          roundQty(item.quantity),
          prevQty,
          newQty,
          `Stock received via ${purchase.reference_number}`,
          purchaseId
        );
      }

      db.prepare(
        `UPDATE purchases SET status = 'received', received_by = ?, received_at = datetime('now'), payment_status = COALESCE(?, payment_status) WHERE id = ?`
      ).run(userId, paymentStatus ?? null, purchaseId);

      writeAuditLog(db, userId, 'purchase.received', 'Purchase', purchaseId, { status: purchase.status }, { status: 'received' });
      return db.prepare('SELECT * FROM purchases WHERE id = ?').get(purchaseId);
    }

    throw new DomainError('Invalid purchase status transition.', 422);
  });
}

export interface CreateSaleInput {
  customer_name?: string;
  discount_amount?: number;
  payment_method: PaymentMethod;
  payment_reference?: string;
  notes?: string;
  items: Array<{ product_id: number; quantity: number }>;
}

export function createSaleService(db: DatabaseSync, userId: number, input: CreateSaleInput) {
  if (!input.items || input.items.length === 0) {
    throw new DomainError('Cart is empty. Add at least one product before completing the sale.', 422);
  }

  return withTransaction(db, () => {
    const settings = getSettings(db);
    // Combine duplicate product lines if client sent same product twice
    const mergedMap = new Map<number, number>();
    for (const item of input.items) {
      const qty = roundQty(Number(item.quantity));
      if (!Number.isFinite(qty) || qty <= 0) {
        throw new DomainError('All item quantities must be greater than zero.', 422);
      }
      mergedMap.set(item.product_id, roundQty((mergedMap.get(item.product_id) ?? 0) + qty));
    }

    const resolvedItems: Array<{
      product_id: number;
      name: string;
      sku: string;
      quantity: number;
      unit_price: number;
      cost_price: number;
      previous_quantity: number;
      new_quantity: number;
      min_stock_threshold: number;
      line_total: number;
    }> = [];

    for (const [productId, qty] of mergedMap.entries()) {
      const prod = db
        .prepare('SELECT * FROM products WHERE id = ? AND deleted_at IS NULL')
        .get(productId) as
        | {
            id: number;
            name: string;
            sku: string;
            status: string;
            selling_price: number;
            cost_price: number;
            stock_quantity: number;
            min_stock_threshold: number;
          }
        | undefined;

      if (!prod) throw new DomainError(`Product #${productId} was not found.`, 404);
      if (prod.status !== 'active') {
        throw new DomainError(`${prod.name} is inactive and cannot be sold.`, 422);
      }
      if (prod.stock_quantity < qty) {
        throw new DomainError(
          `Insufficient stock for ${prod.name}: requested ${qty}, available ${prod.stock_quantity}.`,
          422
        );
      }

      const unitPrice = roundMoney(prod.selling_price);
      const lineTotal = calculateLineTotal(qty, unitPrice);
      resolvedItems.push({
        product_id: prod.id,
        name: prod.name,
        sku: prod.sku,
        quantity: qty,
        unit_price: unitPrice,
        cost_price: roundMoney(prod.cost_price),
        previous_quantity: roundQty(prod.stock_quantity),
        new_quantity: roundQty(prod.stock_quantity - qty),
        min_stock_threshold: roundQty(prod.min_stock_threshold),
        line_total: lineTotal,
      });
    }

    const totals = calculateSaleTotals(
      resolvedItems.map((i) => ({ quantity: i.quantity, unitPrice: i.unit_price })),
      Number(input.discount_amount ?? 0),
      settings.tax_enabled,
      settings.tax_rate
    );

    const receiptNumber = `RCP-${new Date().getFullYear()}-${String(Date.now()).slice(-6)}`;

    const saleInfo = db
      .prepare(
        `INSERT INTO sales (receipt_number, cashier_id, customer_name, status, subtotal, discount_amount, tax_amount, total_amount, notes)
         VALUES (?, ?, ?, 'completed', ?, ?, ?, ?, ?)`
      )
      .run(
        receiptNumber,
        userId,
        input.customer_name?.trim() || 'Walk-in Customer',
        totals.subtotal,
        totals.discountAmount,
        totals.taxAmount,
        totals.totalAmount,
        (input.notes ?? '').trim()
      );
    const saleId = Number(saleInfo.lastInsertRowid);

    const insertSaleItem = db.prepare(
      `INSERT INTO sale_items (sale_id, product_id, quantity, unit_price, unit_cost_snapshot, line_total)
       VALUES (?, ?, ?, ?, ?, ?)`
    );
    const updateProdStock = db.prepare(
      `UPDATE products SET stock_quantity = ?, updated_at = datetime('now') WHERE id = ?`
    );
    const insertMovement = db.prepare(
      `INSERT INTO inventory_movements (product_id, user_id, movement_type, quantity, previous_quantity, new_quantity, reason, reference_type, reference_id)
       VALUES (?, ?, 'sale_deduction', ?, ?, ?, ?, 'Sale', ?)`
    );

    for (const item of resolvedItems) {
      insertSaleItem.run(
        saleId,
        item.product_id,
        item.quantity,
        item.unit_price,
        item.cost_price,
        item.line_total
      );
      updateProdStock.run(item.new_quantity, item.product_id);
      insertMovement.run(
        item.product_id,
        userId,
        -item.quantity,
        item.previous_quantity,
        item.new_quantity,
        `Sold on receipt ${receiptNumber}`,
        saleId
      );
      maybeNotifyLowStock(db, {
        id: item.product_id,
        name: item.name,
        sku: item.sku,
        stock_quantity: item.new_quantity,
        min_stock_threshold: item.min_stock_threshold,
      });
    }

    db.prepare(
      `INSERT INTO payments (sale_id, payment_method, amount, reference, recorded_by)
       VALUES (?, ?, ?, ?, ?)`
    ).run(
      saleId,
      input.payment_method || 'cash',
      totals.totalAmount,
      input.payment_reference?.trim() || `PAY-${receiptNumber}`,
      userId
    );

    writeAuditLog(db, userId, 'sale.completed', 'Sale', saleId, null, {
      receipt_number: receiptNumber,
      total_amount: totals.totalAmount,
      item_count: resolvedItems.length,
    });

    return getSaleDetails(db, saleId);
  });
}

export function getSaleDetails(db: DatabaseSync, saleId: number) {
  const sale = db
    .prepare(
      `SELECT s.*, u.name as cashier_name
       FROM sales s
       JOIN users u ON u.id = s.cashier_id
       WHERE s.id = ?`
    )
    .get(saleId) as Record<string, unknown> | undefined;
  if (!sale) throw new DomainError('Sale record not found.', 404);

  const items = db
    .prepare(
      `SELECT si.*, p.name as product_name, p.sku as product_sku,
              COALESCE((SELECT SUM(ri.quantity) FROM refund_items ri WHERE ri.sale_item_id = si.id), 0) as refunded_quantity
       FROM sale_items si
       JOIN products p ON p.id = si.product_id
       WHERE si.sale_id = ?`
    )
    .all(saleId);

  const payments = db.prepare('SELECT * FROM payments WHERE sale_id = ?').all(saleId);
  const refunds = db
    .prepare(
      `SELECT r.*, u.name as processed_by_name
       FROM refunds r
       JOIN users u ON u.id = r.processed_by
       WHERE r.sale_id = ?
       ORDER BY r.id DESC`
    )
    .all(saleId);

  return { ...sale, items, payments, refunds };
}

export interface ProcessRefundInput {
  sale_id: number;
  reason: string;
  items: Array<{ sale_item_id: number; quantity: number; restock: boolean }>;
}

export function processRefundService(db: DatabaseSync, userId: number, input: ProcessRefundInput) {
  const reason = input.reason?.trim();
  if (!reason) throw new DomainError('A refund reason is required.', 422);
  if (!input.items || input.items.length === 0) {
    throw new DomainError('Select at least one item to refund.', 422);
  }

  return withTransaction(db, () => {
    const sale = db.prepare('SELECT * FROM sales WHERE id = ?').get(input.sale_id) as
      | { id: number; receipt_number: string; status: string; subtotal: number; tax_amount: number; discount_amount: number; total_amount: number }
      | undefined;
    if (!sale) throw new DomainError('Sale not found.', 404);
    if (sale.status === 'cancelled') {
      throw new DomainError('Cancelled sales cannot be refunded.', 409);
    }

    const saleItems = db
      .prepare(
        `SELECT si.*, COALESCE((SELECT SUM(ri.quantity) FROM refund_items ri WHERE ri.sale_item_id = si.id), 0) as already_refunded
         FROM sale_items si
         WHERE si.sale_id = ?`
      )
      .all(sale.id) as Array<{
      id: number;
      product_id: number;
      quantity: number;
      unit_price: number;
      line_total: number;
      already_refunded: number;
    }>;

    const saleItemMap = new Map(saleItems.map((si) => [si.id, si]));
    let totalRefundAmount = 0;

    const validatedLines: Array<{
      sale_item_id: number;
      product_id: number;
      quantity: number;
      refund_amount: number;
      restock: boolean;
    }> = [];

    for (const reqItem of input.items) {
      const qty = roundQty(Number(reqItem.quantity));
      if (!Number.isFinite(qty) || qty <= 0) continue;
      const si = saleItemMap.get(reqItem.sale_item_id);
      if (!si) throw new DomainError('Invalid sale line item selected for refund.', 422);
      const remaining = roundQty(si.quantity - si.already_refunded);
      if (qty > remaining) {
        throw new DomainError(`Cannot refund ${qty} units; only ${remaining} unit(s) remain refundable.`, 422);
      }
      // Proportional share of sale net total per line item
      const ratio = sale.subtotal > 0 ? sale.total_amount / sale.subtotal : 1;
      const refundAmount = roundMoney(qty * si.unit_price * ratio);
      totalRefundAmount = roundMoney(totalRefundAmount + refundAmount);
      validatedLines.push({
        sale_item_id: si.id,
        product_id: si.product_id,
        quantity: qty,
        refund_amount: refundAmount,
        restock: Boolean(reqItem.restock),
      });
    }

    if (validatedLines.length === 0) {
      throw new DomainError('Enter a refund quantity greater than zero.', 422);
    }

    const refundNumber = `RFD-${new Date().getFullYear()}-${String(Date.now()).slice(-6)}`;
    const refundInfo = db
      .prepare(
        `INSERT INTO refunds (sale_id, processed_by, refund_number, total_refund_amount, reason)
         VALUES (?, ?, ?, ?, ?)`
      )
      .run(sale.id, userId, refundNumber, totalRefundAmount, reason);
    const refundId = Number(refundInfo.lastInsertRowid);

    const insertRefundItem = db.prepare(
      `INSERT INTO refund_items (refund_id, sale_item_id, product_id, quantity, refund_amount, restock)
       VALUES (?, ?, ?, ?, ?, ?)`
    );

    for (const line of validatedLines) {
      insertRefundItem.run(
        refundId,
        line.sale_item_id,
        line.product_id,
        line.quantity,
        line.refund_amount,
        line.restock ? 1 : 0
      );

      if (line.restock) {
        const prod = db.prepare('SELECT stock_quantity FROM products WHERE id = ?').get(line.product_id) as {
          stock_quantity: number;
        };
        const prevQty = roundQty(prod.stock_quantity);
        const newQty = roundQty(prevQty + line.quantity);
        db.prepare(`UPDATE products SET stock_quantity = ?, updated_at = datetime('now') WHERE id = ?`).run(
          newQty,
          line.product_id
        );
        db.prepare(
          `INSERT INTO inventory_movements (product_id, user_id, movement_type, quantity, previous_quantity, new_quantity, reason, reference_type, reference_id)
           VALUES (?, ?, 'customer_return', ?, ?, ?, ?, 'Refund', ?)`
        ).run(
          line.product_id,
          userId,
          line.quantity,
          prevQty,
          newQty,
          `Customer return (${refundNumber}): ${reason}`,
          refundId
        );
      }
    }

    // Check if all items on this sale are now completely refunded
    const remainingCheck = db
      .prepare(
        `SELECT SUM(si.quantity - COALESCE((SELECT SUM(ri.quantity) FROM refund_items ri WHERE ri.sale_item_id = si.id), 0)) as rem
         FROM sale_items si
         WHERE si.sale_id = ?`
      )
      .get(sale.id) as { rem: number };

    if (roundQty(remainingCheck.rem) <= 0) {
      db.prepare(`UPDATE sales SET status = 'refunded' WHERE id = ?`).run(sale.id);
    }

    writeAuditLog(db, userId, 'sale.refunded', 'Sale', sale.id, { status: sale.status }, {
      refund_number: refundNumber,
      total_refund_amount: totalRefundAmount,
      reason,
    });

    return getSaleDetails(db, sale.id);
  });
}
