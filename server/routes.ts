import express from 'express';
import type { Request, Response } from 'express';
import type { DatabaseSync } from 'node:sqlite';
import {
  calculateGrossProfit,
  roundMoney,
  slugify,
} from '../src/shared/calculations.ts';
import { hasPermission } from '../src/shared/rbac.ts';
import type { RoleName } from '../src/shared/types.ts';
import {
  createAuthMiddleware,
  hashPassword,
  requirePermission,
  signSessionToken,
  verifyPassword,
  type AuthedRequest,
} from './auth.ts';
import { DEMO_EMAILS } from './db.ts';
import {
  adjustStockService,
  createCategoryService,
  createProductService,
  createPurchaseService,
  createSaleService,
  deleteCategoryService,
  DomainError,
  getSaleDetails,
  processRefundService,
  transitionPurchaseStatusService,
  updateProductService,
} from './services.ts';

function csvEscape(val: unknown): string {
  let str = val === null || val === undefined ? '' : String(val);
  // Neutralize spreadsheet formula injection
  if (/^[=+\-@\t\r]/.test(str)) {
    str = `'${str}`;
  }
  if (/[",\n\r]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

function handleError(res: Response, err: unknown): void {
  if (err instanceof DomainError) {
    res.status(err.status).json({ error: err.message });
    return;
  }
  console.error('API Error:', err);
  res.status(500).json({ error: 'An unexpected server error occurred.' });
}

function getPublicSettings(db: DatabaseSync) {
  const row = db.prepare('SELECT * FROM business_settings WHERE id = 1').get() as Record<string, unknown>;
  return {
    ...row,
    tax_enabled: Boolean(row.tax_enabled),
    low_stock_email_enabled: Boolean(row.low_stock_email_enabled),
  };
}

export function createApiRouter(db: DatabaseSync) {
  const router = express.Router();
  const requireAuth = createAuthMiddleware(db);

  router.get('/health', (_req, res) => {
    res.json({ status: 'ok' });
  });

  // --- Authentication ---
  router.post('/auth/login', (req: Request, res: Response) => {
    try {
      const email = String(req.body?.email ?? '').trim().toLowerCase();
      const password = String(req.body?.password ?? '');
      if (!email || !password) {
        res.status(422).json({ error: 'Email and password are required.' });
        return;
      }

      const row = db
        .prepare(
          `SELECT u.*, r.name as role_name, r.label as role_label
           FROM users u
           JOIN roles r ON r.id = u.role_id
           WHERE LOWER(u.email) = ?`
        )
        .get(email) as
        | {
            id: number;
            role_id: number;
            role_name: RoleName;
            role_label: string;
            name: string;
            email: string;
            password_hash: string;
            is_active: number;
            last_login_at: string | null;
            created_at: string;
          }
        | undefined;

      if (!row || !verifyPassword(password, row.password_hash)) {
        res.status(401).json({ error: 'Invalid email or password.' });
        return;
      }
      if (!row.is_active) {
        res.status(403).json({ error: 'This account is inactive. Contact an administrator.' });
        return;
      }

      db.prepare(`UPDATE users SET last_login_at = datetime('now') WHERE id = ?`).run(row.id);
      const token = signSessionToken(row.id, row.role_name);

      res.json({
        token,
        user: {
          id: row.id,
          role_id: row.role_id,
          role_name: row.role_name,
          role_label: row.role_label,
          name: row.name,
          email: row.email,
          is_active: Boolean(row.is_active),
          last_login_at: new Date().toISOString(),
          created_at: row.created_at,
        },
        settings: getPublicSettings(db),
      });
    } catch (err) {
      handleError(res, err);
    }
  });

  router.post('/auth/demo-login', (req: Request, res: Response) => {
    try {
      if (process.env.DISABLE_DEMO_LOGIN === 'true') {
        res.status(403).json({ error: 'Demo login is disabled.' });
        return;
      }
      const email = String(req.body?.email ?? '').trim().toLowerCase();
      if (!DEMO_EMAILS.includes(email)) {
        res.status(400).json({ error: 'Unknown demo account.' });
        return;
      }

      const row = db
        .prepare(
          `SELECT u.*, r.name as role_name, r.label as role_label
           FROM users u
           JOIN roles r ON r.id = u.role_id
           WHERE LOWER(u.email) = ? AND u.is_demo = 1`
        )
        .get(email) as
        | {
            id: number;
            role_id: number;
            role_name: RoleName;
            role_label: string;
            name: string;
            email: string;
            is_active: number;
            last_login_at: string | null;
            created_at: string;
          }
        | undefined;

      if (!row) {
        res.status(404).json({ error: 'Demo account unavailable. Use email and password sign in.' });
        return;
      }
      if (!row.is_active) {
        res.status(403).json({ error: 'This demo account has been deactivated.' });
        return;
      }

      db.prepare(`UPDATE users SET last_login_at = datetime('now') WHERE id = ?`).run(row.id);
      const token = signSessionToken(row.id, row.role_name);

      res.json({
        token,
        user: {
          id: row.id,
          role_id: row.role_id,
          role_name: row.role_name,
          role_label: row.role_label,
          name: row.name,
          email: row.email,
          is_active: Boolean(row.is_active),
          last_login_at: new Date().toISOString(),
          created_at: row.created_at,
        },
        settings: getPublicSettings(db),
      });
    } catch (err) {
      handleError(res, err);
    }
  });

  router.get('/auth/me', requireAuth, (req: AuthedRequest, res: Response) => {
    res.json({
      user: req.authUser,
      settings: getPublicSettings(db),
    });
  });

  // --- Dashboard ---
  router.get('/dashboard', requireAuth, requirePermission('dashboard.view'), (req: AuthedRequest, res: Response) => {
    try {
      const salesRow = db
        .prepare(
          `SELECT COUNT(*) as sales_count, COALESCE(SUM(total_amount), 0) as total_revenue
           FROM sales WHERE status != 'cancelled'`
        )
        .get() as { sales_count: number; total_revenue: number };

      const saleItems = db
        .prepare(
          `SELECT si.quantity, si.line_total, si.unit_cost_snapshot
           FROM sale_items si
           JOIN sales s ON s.id = si.sale_id
           WHERE s.status != 'cancelled'`
        )
        .all() as Array<{ quantity: number; line_total: number; unit_cost_snapshot: number }>;

      const refundTotals = db
        .prepare(
          `SELECT COALESCE(SUM(r.total_refund_amount), 0) as total_refunds,
                  COALESCE(SUM(ri.quantity * si.unit_cost_snapshot), 0) as refunded_cogs
           FROM refunds r
           LEFT JOIN refund_items ri ON ri.refund_id = r.id
           LEFT JOIN sale_items si ON si.id = ri.sale_item_id`
        )
        .get() as { total_refunds: number; refunded_cogs: number };

      const profit = calculateGrossProfit(
        saleItems.map((i) => ({
          quantity: i.quantity,
          lineTotal: i.line_total,
          unitCostSnapshot: i.unit_cost_snapshot,
        })),
        refundTotals.total_refunds,
        refundTotals.refunded_cogs
      );

      const invStats = db
        .prepare(
          `SELECT COUNT(*) as total_products,
                  COALESCE(SUM(stock_quantity * cost_price), 0) as inventory_valuation,
                  SUM(CASE WHEN stock_quantity > 0 AND stock_quantity <= min_stock_threshold THEN 1 ELSE 0 END) as low_stock_count,
                  SUM(CASE WHEN stock_quantity <= 0 THEN 1 ELSE 0 END) as out_of_stock_count
           FROM products WHERE deleted_at IS NULL AND status = 'active'`
        )
        .get() as {
        total_products: number;
        inventory_valuation: number;
        low_stock_count: number;
        out_of_stock_count: number;
      };

      const purchasesTotal = (
        db
          .prepare(`SELECT COALESCE(SUM(total_amount), 0) as total FROM purchases WHERE status = 'received'`)
          .get() as { total: number }
      ).total;

      // 7-day trend
      const trendRows = db
        .prepare(
          `SELECT date(sold_at) as d, COALESCE(SUM(total_amount), 0) as total
           FROM sales
           WHERE status != 'cancelled' AND date(sold_at) >= date('now', '-6 days')
           GROUP BY date(sold_at)`
        )
        .all() as Array<{ d: string; total: number }>;
      const purTrendRows = db
        .prepare(
          `SELECT purchase_date as d, COALESCE(SUM(total_amount), 0) as total
           FROM purchases
           WHERE status = 'received' AND purchase_date >= date('now', '-6 days')
           GROUP BY purchase_date`
        )
        .all() as Array<{ d: string; total: number }>;

      const salesMap = new Map(trendRows.map((r) => [r.d, roundMoney(r.total)]));
      const purMap = new Map(purTrendRows.map((r) => [r.d, roundMoney(r.total)]));
      const trend: Array<{ date: string; label: string; sales: number; purchases: number }> = [];
      for (let offset = 6; offset >= 0; offset--) {
        const dt = db.prepare(`SELECT date('now', ?) as d`).get(`-${offset} days`) as { d: string };
        const parsed = new Date(`${dt.d}T00:00:00Z`);
        const label = parsed.toLocaleDateString('en-US', { month: 'short', day: 'numeric', timeZone: 'UTC' });
        trend.push({
          date: dt.d,
          label,
          sales: salesMap.get(dt.d) ?? 0,
          purchases: purMap.get(dt.d) ?? 0,
        });
      }

      const categoryValuation = db
        .prepare(
          `SELECT c.name as categoryName,
                  COUNT(p.id) as productCount,
                  COALESCE(SUM(p.stock_quantity), 0) as totalUnits,
                  COALESCE(SUM(p.stock_quantity * p.cost_price), 0) as valuation
           FROM categories c
           LEFT JOIN products p ON p.category_id = c.id AND p.deleted_at IS NULL
           GROUP BY c.id
           ORDER BY valuation DESC`
        )
        .all();

      const topProducts = db
        .prepare(
          `SELECT p.id as productId, p.name, p.sku,
                  COALESCE(SUM(si.quantity), 0) as unitsSold,
                  COALESCE(SUM(si.line_total), 0) as revenue
           FROM sale_items si
           JOIN sales s ON s.id = si.sale_id AND s.status != 'cancelled'
           JOIN products p ON p.id = si.product_id
           GROUP BY p.id
           ORDER BY revenue DESC
           LIMIT 5`
        )
        .all();

      const lowStockProducts = db
        .prepare(
          `SELECT p.*, c.name as category_name, s.business_name as supplier_name
           FROM products p
           JOIN categories c ON c.id = p.category_id
           LEFT JOIN suppliers s ON s.id = p.supplier_id
           WHERE p.deleted_at IS NULL AND p.status = 'active' AND p.stock_quantity <= p.min_stock_threshold
           ORDER BY p.stock_quantity ASC
           LIMIT 8`
        )
        .all();

      const recentMovements = db
        .prepare(
          `SELECT m.*, p.name as product_name, p.sku as product_sku, u.name as user_name
           FROM inventory_movements m
           JOIN products p ON p.id = m.product_id
           JOIN users u ON u.id = m.user_id
           ORDER BY m.id DESC
           LIMIT 8`
        )
        .all();

      const canSeeProfit = hasPermission(req.authUser?.role_name, 'reports.profit');

      res.json({
        kpis: {
          totalRevenue: roundMoney(salesRow.total_revenue - refundTotals.total_refunds),
          grossProfit: canSeeProfit ? profit.grossProfit : 0,
          inventoryValuation: roundMoney(invStats.inventory_valuation),
          lowStockCount: invStats.low_stock_count ?? 0,
          outOfStockCount: invStats.out_of_stock_count ?? 0,
          totalProducts: invStats.total_products ?? 0,
          salesCount: salesRow.sales_count ?? 0,
          purchasesTotal: roundMoney(purchasesTotal),
        },
        trend,
        categoryValuation,
        topProducts,
        lowStockProducts,
        recentMovements,
      });
    } catch (err) {
      handleError(res, err);
    }
  });

  // --- Products ---
  router.get('/products', requireAuth, requirePermission('products.view'), (req: AuthedRequest, res: Response) => {
    try {
      const search = String(req.query.search ?? '').trim();
      const categoryId = req.query.category_id ? Number(req.query.category_id) : null;
      const statusFilter = String(req.query.status ?? '').trim();

      const clauses: string[] = ['p.deleted_at IS NULL'];
      const params: Array<string | number> = [];

      // Sales Staff can view active products only
      if (req.authUser?.role_name === 'sales_staff') {
        clauses.push(`p.status = 'active'`);
      } else if (statusFilter === 'active' || statusFilter === 'inactive') {
        clauses.push('p.status = ?');
        params.push(statusFilter);
      }

      if (categoryId) {
        clauses.push('p.category_id = ?');
        params.push(categoryId);
      }

      if (search) {
        clauses.push('(LOWER(p.name) LIKE ? OR LOWER(p.sku) LIKE ? OR LOWER(COALESCE(p.barcode, \'\')) LIKE ? OR LOWER(p.brand) LIKE ?)');
        const q = `%${search.toLowerCase()}%`;
        params.push(q, q, q, q);
      }

      const rows = db
        .prepare(
          `SELECT p.*, c.name as category_name, s.business_name as supplier_name
           FROM products p
           JOIN categories c ON c.id = p.category_id
           LEFT JOIN suppliers s ON s.id = p.supplier_id
           WHERE ${clauses.join(' AND ')}
           ORDER BY p.name ASC`
        )
        .all(...params);

      res.json({ products: rows });
    } catch (err) {
      handleError(res, err);
    }
  });

  router.post('/products', requireAuth, requirePermission('products.create'), (req: AuthedRequest, res: Response) => {
    try {
      const created = createProductService(db, req.authUser!.id, {
        category_id: Number(req.body.category_id),
        supplier_id: req.body.supplier_id ? Number(req.body.supplier_id) : null,
        name: String(req.body.name ?? ''),
        sku: String(req.body.sku ?? ''),
        barcode: req.body.barcode ? String(req.body.barcode) : null,
        description: String(req.body.description ?? ''),
        brand: String(req.body.brand ?? ''),
        cost_price: Number(req.body.cost_price),
        selling_price: Number(req.body.selling_price),
        opening_stock: Number(req.body.opening_stock ?? 0),
        min_stock_threshold: Number(req.body.min_stock_threshold ?? 0),
        unit: String(req.body.unit ?? 'pcs'),
        status: req.body.status === 'inactive' ? 'inactive' : 'active',
      });
      res.status(201).json({ product: created });
    } catch (err) {
      handleError(res, err);
    }
  });

  router.put('/products/:id', requireAuth, requirePermission('products.edit'), (req: AuthedRequest, res: Response) => {
    try {
      const productId = Number(req.params.id);
      const updated = updateProductService(db, req.authUser!.id, productId, {
        category_id: Number(req.body.category_id),
        supplier_id: req.body.supplier_id ? Number(req.body.supplier_id) : null,
        name: String(req.body.name ?? ''),
        sku: String(req.body.sku ?? ''),
        barcode: req.body.barcode ? String(req.body.barcode) : null,
        description: String(req.body.description ?? ''),
        brand: String(req.body.brand ?? ''),
        cost_price: Number(req.body.cost_price),
        selling_price: Number(req.body.selling_price),
        min_stock_threshold: Number(req.body.min_stock_threshold ?? 0),
        unit: String(req.body.unit ?? 'pcs'),
        status: req.body.status === 'inactive' ? 'inactive' : 'active',
      });
      res.json({ product: updated });
    } catch (err) {
      handleError(res, err);
    }
  });

  router.delete('/products/:id', requireAuth, requirePermission('products.archive'), (req: AuthedRequest, res: Response) => {
    try {
      const productId = Number(req.params.id);
      const existing = db.prepare('SELECT id, name, sku FROM products WHERE id = ? AND deleted_at IS NULL').get(productId);
      if (!existing) {
        res.status(404).json({ error: 'Product not found.' });
        return;
      }
      db.prepare(`UPDATE products SET deleted_at = datetime('now'), status = 'inactive' WHERE id = ?`).run(productId);
      db.prepare(
        `INSERT INTO audit_logs (user_id, action, auditable_type, auditable_id, old_values) VALUES (?, 'product.archived', 'Product', ?, ?)`
      ).run(req.authUser!.id, productId, JSON.stringify(existing));
      res.json({ archived: true });
    } catch (err) {
      handleError(res, err);
    }
  });

  // --- Categories ---
  router.get('/categories', requireAuth, requirePermission('categories.view'), (_req, res: Response) => {
    try {
      const categories = db
        .prepare(
          `SELECT c.*, COUNT(p.id) as product_count
           FROM categories c
           LEFT JOIN products p ON p.category_id = c.id AND p.deleted_at IS NULL
           GROUP BY c.id
           ORDER BY c.name ASC`
        )
        .all();
      res.json({ categories });
    } catch (err) {
      handleError(res, err);
    }
  });

  router.post('/categories', requireAuth, requirePermission('categories.manage'), (req: AuthedRequest, res: Response) => {
    try {
      const category = createCategoryService(db, req.authUser!.id, {
        name: String(req.body.name ?? ''),
        description: String(req.body.description ?? ''),
      });
      res.status(201).json({ category });
    } catch (err) {
      handleError(res, err);
    }
  });

  router.put('/categories/:id', requireAuth, requirePermission('categories.manage'), (req: AuthedRequest, res: Response) => {
    try {
      const id = Number(req.params.id);
      const name = String(req.body.name ?? '').trim();
      const description = String(req.body.description ?? '').trim();
      if (!name) throw new DomainError('Category name is required.', 422);
      const slug = slugify(name);
      const dup = db.prepare('SELECT id FROM categories WHERE (LOWER(name) = LOWER(?) OR slug = ?) AND id != ?').get(name, slug, id);
      if (dup) throw new DomainError('Another category with this name already exists.', 422);
      const existing = db.prepare('SELECT * FROM categories WHERE id = ?').get(id);
      if (!existing) throw new DomainError('Category not found.', 404);
      db.prepare('UPDATE categories SET name = ?, slug = ?, description = ? WHERE id = ?').run(name, slug, description, id);
      const updated = db.prepare('SELECT * FROM categories WHERE id = ?').get(id);
      res.json({ category: updated });
    } catch (err) {
      handleError(res, err);
    }
  });

  router.delete('/categories/:id', requireAuth, requirePermission('categories.manage'), (req: AuthedRequest, res: Response) => {
    try {
      deleteCategoryService(db, req.authUser!.id, Number(req.params.id));
      res.json({ deleted: true });
    } catch (err) {
      handleError(res, err);
    }
  });

  // --- Suppliers ---
  router.get('/suppliers', requireAuth, requirePermission('suppliers.view'), (_req, res: Response) => {
    try {
      const suppliers = db
        .prepare('SELECT * FROM suppliers ORDER BY business_name ASC')
        .all()
        .map((s: Record<string, unknown>) => ({ ...s, is_active: Boolean(s.is_active) }));
      res.json({ suppliers });
    } catch (err) {
      handleError(res, err);
    }
  });

  router.post('/suppliers', requireAuth, requirePermission('suppliers.manage'), (req: AuthedRequest, res: Response) => {
    try {
      const business_name = String(req.body.business_name ?? '').trim();
      if (!business_name) throw new DomainError('Supplier business name is required.', 422);
      const info = db
        .prepare(
          `INSERT INTO suppliers (business_name, contact_person, phone, email, address, notes, is_active)
           VALUES (?, ?, ?, ?, ?, ?, ?)`
        )
        .run(
          business_name,
          String(req.body.contact_person ?? '').trim(),
          String(req.body.phone ?? '').trim(),
          String(req.body.email ?? '').trim(),
          String(req.body.address ?? '').trim(),
          String(req.body.notes ?? '').trim(),
          req.body.is_active === false ? 0 : 1
        );
      const supplier = db.prepare('SELECT * FROM suppliers WHERE id = ?').get(Number(info.lastInsertRowid)) as Record<string, unknown>;
      res.status(201).json({ supplier: { ...supplier, is_active: Boolean(supplier.is_active) } });
    } catch (err) {
      handleError(res, err);
    }
  });

  router.put('/suppliers/:id', requireAuth, requirePermission('suppliers.manage'), (req: AuthedRequest, res: Response) => {
    try {
      const id = Number(req.params.id);
      const existing = db.prepare('SELECT * FROM suppliers WHERE id = ?').get(id);
      if (!existing) throw new DomainError('Supplier not found.', 404);
      const business_name = String(req.body.business_name ?? '').trim();
      if (!business_name) throw new DomainError('Supplier business name is required.', 422);

      db.prepare(
        `UPDATE suppliers SET business_name = ?, contact_person = ?, phone = ?, email = ?, address = ?, notes = ?, is_active = ? WHERE id = ?`
      ).run(
        business_name,
        String(req.body.contact_person ?? '').trim(),
        String(req.body.phone ?? '').trim(),
        String(req.body.email ?? '').trim(),
        String(req.body.address ?? '').trim(),
        String(req.body.notes ?? '').trim(),
        req.body.is_active === false ? 0 : 1,
        id
      );
      const updated = db.prepare('SELECT * FROM suppliers WHERE id = ?').get(id) as Record<string, unknown>;
      res.json({ supplier: { ...updated, is_active: Boolean(updated.is_active) } });
    } catch (err) {
      handleError(res, err);
    }
  });

  // --- Inventory Movements & Adjustments ---
  router.get('/inventory/movements', requireAuth, requirePermission('inventory.view'), (req: Request, res: Response) => {
    try {
      const productId = req.query.product_id ? Number(req.query.product_id) : null;
      const typeFilter = String(req.query.type ?? '').trim();
      const clauses: string[] = ['1=1'];
      const params: Array<string | number> = [];

      if (productId) {
        clauses.push('m.product_id = ?');
        params.push(productId);
      }
      if (typeFilter) {
        clauses.push('m.movement_type = ?');
        params.push(typeFilter);
      }

      const movements = db
        .prepare(
          `SELECT m.*, p.name as product_name, p.sku as product_sku, u.name as user_name
           FROM inventory_movements m
           JOIN products p ON p.id = m.product_id
           JOIN users u ON u.id = m.user_id
           WHERE ${clauses.join(' AND ')}
           ORDER BY m.id DESC
           LIMIT 200`
        )
        .all(...params);
      res.json({ movements });
    } catch (err) {
      handleError(res, err);
    }
  });

  router.post('/inventory/adjust', requireAuth, requirePermission('stock.adjust'), (req: AuthedRequest, res: Response) => {
    try {
      const result = adjustStockService(db, req.authUser!.id, {
        product_id: Number(req.body.product_id),
        adjustment_type: req.body.adjustment_type,
        quantity_change: Number(req.body.quantity_change),
        reason: String(req.body.reason ?? ''),
      });
      res.status(201).json(result);
    } catch (err) {
      handleError(res, err);
    }
  });

  // --- Purchases ---
  router.get('/purchases', requireAuth, requirePermission('purchases.view'), (_req, res: Response) => {
    try {
      const purchases = db
        .prepare(
          `SELECT pu.*, s.business_name as supplier_name, cu.name as created_by_name, ru.name as received_by_name
           FROM purchases pu
           JOIN suppliers s ON s.id = pu.supplier_id
           JOIN users cu ON cu.id = pu.created_by
           LEFT JOIN users ru ON ru.id = pu.received_by
           ORDER BY pu.id DESC`
        )
        .all();

      const itemsStmt = db.prepare(
        `SELECT pi.*, p.name as product_name, p.sku as product_sku
         FROM purchase_items pi
         JOIN products p ON p.id = pi.product_id
         WHERE pi.purchase_id = ?`
      );
      const hydrated = (purchases as Array<Record<string, unknown>>).map((po) => ({
        ...po,
        items: itemsStmt.all(Number(po.id)),
      }));
      res.json({ purchases: hydrated });
    } catch (err) {
      handleError(res, err);
    }
  });

  router.post('/purchases', requireAuth, requirePermission('purchases.manage'), (req: AuthedRequest, res: Response) => {
    try {
      const created = createPurchaseService(db, req.authUser!.id, {
        supplier_id: Number(req.body.supplier_id),
        purchase_date: String(req.body.purchase_date ?? ''),
        status: req.body.status === 'ordered' ? 'ordered' : 'draft',
        additional_costs: Number(req.body.additional_costs ?? 0),
        discount_amount: Number(req.body.discount_amount ?? 0),
        payment_status: req.body.payment_status,
        notes: String(req.body.notes ?? ''),
        items: Array.isArray(req.body.items) ? req.body.items : [],
      });
      res.status(201).json({ purchase: created });
    } catch (err) {
      handleError(res, err);
    }
  });

  router.patch('/purchases/:id/status', requireAuth, requirePermission('purchases.manage'), (req: AuthedRequest, res: Response) => {
    try {
      const updated = transitionPurchaseStatusService(
        db,
        req.authUser!.id,
        Number(req.params.id),
        req.body.status,
        req.body.payment_status
      );
      res.json({ purchase: updated });
    } catch (err) {
      handleError(res, err);
    }
  });

  // --- Sales & Refunds ---
  router.get('/sales', requireAuth, requirePermission('sales.view'), (_req, res: Response) => {
    try {
      const sales = db
        .prepare(
          `SELECT s.*, u.name as cashier_name
           FROM sales s
           JOIN users u ON u.id = s.cashier_id
           ORDER BY s.id DESC
           LIMIT 200`
        )
        .all() as Array<Record<string, unknown>>;

      const itemsStmt = db.prepare(
        `SELECT si.*, p.name as product_name, p.sku as product_sku,
                COALESCE((SELECT SUM(ri.quantity) FROM refund_items ri WHERE ri.sale_item_id = si.id), 0) as refunded_quantity
         FROM sale_items si
         JOIN products p ON p.id = si.product_id
         WHERE si.sale_id = ?`
      );
      const payStmt = db.prepare('SELECT * FROM payments WHERE sale_id = ?');
      const refStmt = db.prepare(
        `SELECT r.*, u.name as processed_by_name
         FROM refunds r
         JOIN users u ON u.id = r.processed_by
         WHERE r.sale_id = ?`
      );

      const hydrated = sales.map((s) => ({
        ...s,
        items: itemsStmt.all(Number(s.id)),
        payments: payStmt.all(Number(s.id)),
        refunds: refStmt.all(Number(s.id)),
      }));
      res.json({ sales: hydrated });
    } catch (err) {
      handleError(res, err);
    }
  });

  router.get('/sales/:id', requireAuth, requirePermission('sales.view'), (req: Request, res: Response) => {
    try {
      const sale = getSaleDetails(db, Number(req.params.id));
      res.json({ sale });
    } catch (err) {
      handleError(res, err);
    }
  });

  router.post('/sales', requireAuth, requirePermission('sales.create'), (req: AuthedRequest, res: Response) => {
    try {
      const sale = createSaleService(db, req.authUser!.id, {
        customer_name: req.body.customer_name,
        discount_amount: Number(req.body.discount_amount ?? 0),
        payment_method: req.body.payment_method,
        payment_reference: req.body.payment_reference,
        notes: req.body.notes,
        items: Array.isArray(req.body.items) ? req.body.items : [],
      });
      res.status(201).json({ sale });
    } catch (err) {
      handleError(res, err);
    }
  });

  router.post('/sales/:id/refund', requireAuth, requirePermission('sales.refund'), (req: AuthedRequest, res: Response) => {
    try {
      const sale = processRefundService(db, req.authUser!.id, {
        sale_id: Number(req.params.id),
        reason: String(req.body.reason ?? ''),
        items: Array.isArray(req.body.items) ? req.body.items : [],
      });
      res.status(201).json({ sale });
    } catch (err) {
      handleError(res, err);
    }
  });

  // --- Reports & CSV Exports ---
  router.get('/reports/summary', requireAuth, requirePermission('reports.view'), (req: AuthedRequest, res: Response) => {
    try {
      const from = String(req.query.from ?? '2000-01-01').slice(0, 10);
      const to = String(req.query.to ?? '2099-12-31').slice(0, 10);

      const sales = db
        .prepare(
          `SELECT s.id, s.receipt_number, s.customer_name, s.status, s.subtotal, s.discount_amount, s.tax_amount, s.total_amount, s.sold_at,
                  u.name as cashier_name,
                  (SELECT p.payment_method FROM payments p WHERE p.sale_id = s.id LIMIT 1) as payment_method
           FROM sales s
           JOIN users u ON u.id = s.cashier_id
           WHERE s.status != 'cancelled' AND date(s.sold_at) BETWEEN ? AND ?
           ORDER BY s.sold_at DESC`
        )
        .all(from, to);

      const saleItemsForProfit = db
        .prepare(
          `SELECT si.quantity, si.line_total, si.unit_cost_snapshot
           FROM sale_items si
           JOIN sales s ON s.id = si.sale_id
           WHERE s.status != 'cancelled' AND date(s.sold_at) BETWEEN ? AND ?`
        )
        .all(from, to) as Array<{ quantity: number; line_total: number; unit_cost_snapshot: number }>;

      const refundSums = db
        .prepare(
          `SELECT COALESCE(SUM(r.total_refund_amount), 0) as total_refunds,
                  COALESCE(SUM(ri.quantity * si.unit_cost_snapshot), 0) as refunded_cogs
           FROM refunds r
           LEFT JOIN refund_items ri ON ri.refund_id = r.id
           LEFT JOIN sale_items si ON si.id = ri.sale_item_id
           WHERE date(r.refunded_at) BETWEEN ? AND ?`
        )
        .get(from, to) as { total_refunds: number; refunded_cogs: number };

      const profit = calculateGrossProfit(
        saleItemsForProfit.map((i) => ({
          quantity: i.quantity,
          lineTotal: i.line_total,
          unitCostSnapshot: i.unit_cost_snapshot,
        })),
        refundSums.total_refunds,
        refundSums.refunded_cogs
      );

      const inventoryItems = db
        .prepare(
          `SELECT p.id, p.name, p.sku, c.name as category_name, p.stock_quantity, p.min_stock_threshold,
                  p.cost_price, p.selling_price, p.unit,
                  (p.stock_quantity * p.cost_price) as cost_valuation,
                  (p.stock_quantity * p.selling_price) as retail_valuation
           FROM products p
           JOIN categories c ON c.id = p.category_id
           WHERE p.deleted_at IS NULL
           ORDER BY cost_valuation DESC`
        )
        .all();

      const purchases = db
        .prepare(
          `SELECT pu.id, pu.reference_number, s.business_name as supplier_name, pu.purchase_date, pu.status, pu.payment_status, pu.total_amount
           FROM purchases pu
           JOIN suppliers s ON s.id = pu.supplier_id
           WHERE pu.purchase_date BETWEEN ? AND ?
           ORDER BY pu.purchase_date DESC`
        )
        .all(from, to);

      const canProfit = hasPermission(req.authUser?.role_name, 'reports.profit');
      const canInventory = hasPermission(req.authUser?.role_name, 'reports.inventory');

      res.json({
        from,
        to,
        sales,
        profit: canProfit ? profit : null,
        inventory: canInventory ? inventoryItems : [],
        purchases: canInventory ? purchases : [],
      });
    } catch (err) {
      handleError(res, err);
    }
  });

  router.get('/reports/export', requireAuth, requirePermission('reports.view'), (req: AuthedRequest, res: Response) => {
    try {
      const type = String(req.query.type ?? 'sales');
      const from = String(req.query.from ?? '2000-01-01').slice(0, 10);
      const to = String(req.query.to ?? '2099-12-31').slice(0, 10);

      let headers: string[] = [];
      let rows: unknown[][] = [];

      if (type === 'inventory') {
        if (!hasPermission(req.authUser?.role_name, 'reports.inventory')) {
          res.status(403).json({ error: 'Forbidden.' });
          return;
        }
        headers = ['SKU', 'Product Name', 'Category', 'Stock Qty', 'Unit', 'Cost Price', 'Selling Price', 'Cost Valuation'];
        const data = db
          .prepare(
            `SELECT p.sku, p.name, c.name as category_name, p.stock_quantity, p.unit, p.cost_price, p.selling_price, (p.stock_quantity * p.cost_price) as val
             FROM products p JOIN categories c ON c.id = p.category_id WHERE p.deleted_at IS NULL ORDER BY p.name`
          )
          .all() as Array<Record<string, unknown>>;
        rows = data.map((r) => [r.sku, r.name, r.category_name, r.stock_quantity, r.unit, r.cost_price, r.selling_price, r.val]);
      } else if (type === 'purchases') {
        if (!hasPermission(req.authUser?.role_name, 'reports.inventory')) {
          res.status(403).json({ error: 'Forbidden.' });
          return;
        }
        headers = ['Reference', 'Supplier', 'Purchase Date', 'Status', 'Payment Status', 'Total Amount'];
        const data = db
          .prepare(
            `SELECT pu.reference_number, s.business_name, pu.purchase_date, pu.status, pu.payment_status, pu.total_amount
             FROM purchases pu JOIN suppliers s ON s.id = pu.supplier_id WHERE pu.purchase_date BETWEEN ? AND ? ORDER BY pu.purchase_date DESC`
          )
          .all(from, to) as Array<Record<string, unknown>>;
        rows = data.map((r) => [r.reference_number, r.business_name, r.purchase_date, r.status, r.payment_status, r.total_amount]);
      } else {
        headers = ['Receipt Number', 'Customer', 'Cashier', 'Status', 'Subtotal', 'Discount', 'Tax', 'Total Amount', 'Sold At'];
        const data = db
          .prepare(
            `SELECT s.receipt_number, s.customer_name, u.name as cashier_name, s.status, s.subtotal, s.discount_amount, s.tax_amount, s.total_amount, s.sold_at
             FROM sales s JOIN users u ON u.id = s.cashier_id WHERE date(s.sold_at) BETWEEN ? AND ? ORDER BY s.sold_at DESC`
          )
          .all(from, to) as Array<Record<string, unknown>>;
        rows = data.map((r) => [
          r.receipt_number,
          r.customer_name,
          r.cashier_name,
          r.status,
          r.subtotal,
          r.discount_amount,
          r.tax_amount,
          r.total_amount,
          r.sold_at,
        ]);
      }

      const csv = [headers, ...rows].map((line) => line.map(csvEscape).join(',')).join('\n');
      res.setHeader('Content-Type', 'text/csv; charset=utf-8');
      res.setHeader('Content-Disposition', `attachment; filename="ledgerstock-${type}-${from}-to-${to}.csv"`);
      res.send(csv);
    } catch (err) {
      handleError(res, err);
    }
  });

  // --- Notifications ---
  router.get('/notifications', requireAuth, (_req, res: Response) => {
    try {
      const notifications = db
        .prepare('SELECT * FROM notifications ORDER BY read_at IS NOT NULL ASC, created_at DESC LIMIT 30')
        .all();
      res.json({ notifications });
    } catch (err) {
      handleError(res, err);
    }
  });

  router.post('/notifications/:id/read', requireAuth, (req: Request, res: Response) => {
    try {
      db.prepare(`UPDATE notifications SET read_at = datetime('now') WHERE id = ?`).run(req.params.id);
      res.json({ ok: true });
    } catch (err) {
      handleError(res, err);
    }
  });

  router.post('/notifications/read-all', requireAuth, (_req: Request, res: Response) => {
    try {
      db.prepare(`UPDATE notifications SET read_at = datetime('now') WHERE read_at IS NULL`).run();
      res.json({ ok: true });
    } catch (err) {
      handleError(res, err);
    }
  });

  // --- Users & Roles ---
  router.get('/roles', requireAuth, requirePermission('users.manage'), (_req, res: Response) => {
    res.json({ roles: db.prepare('SELECT * FROM roles ORDER BY id ASC').all() });
  });

  router.get('/users', requireAuth, requirePermission('users.manage'), (_req, res: Response) => {
    try {
      const users = db
        .prepare(
          `SELECT u.id, u.role_id, r.name as role_name, r.label as role_label, u.name, u.email, u.is_active, u.last_login_at, u.created_at
           FROM users u
           JOIN roles r ON r.id = u.role_id
           ORDER BY u.id ASC`
        )
        .all()
        .map((u: Record<string, unknown>) => ({ ...u, is_active: Boolean(u.is_active) }));
      res.json({ users });
    } catch (err) {
      handleError(res, err);
    }
  });

  router.post('/users', requireAuth, requirePermission('users.manage'), (req: AuthedRequest, res: Response) => {
    try {
      const name = String(req.body.name ?? '').trim();
      const email = String(req.body.email ?? '').trim().toLowerCase();
      const password = String(req.body.password ?? '');
      const roleId = Number(req.body.role_id);

      if (!name || !email || password.length < 8) {
        throw new DomainError('Name, valid email, and a password of at least 8 characters are required.', 422);
      }
      const dup = db.prepare('SELECT id FROM users WHERE LOWER(email) = ?').get(email);
      if (dup) throw new DomainError('A user with this email already exists.', 422);
      const role = db.prepare('SELECT id, name, label FROM roles WHERE id = ?').get(roleId) as
        | { id: number; name: string; label: string }
        | undefined;
      if (!role) throw new DomainError('Selected role does not exist.', 422);

      const info = db
        .prepare(
          `INSERT INTO users (role_id, name, email, password_hash, is_active, is_demo) VALUES (?, ?, ?, ?, 1, 0)`
        )
        .run(roleId, name, email, hashPassword(password));
      const newId = Number(info.lastInsertRowid);
      const created = db
        .prepare(
          `SELECT u.id, u.role_id, r.name as role_name, r.label as role_label, u.name, u.email, u.is_active, u.last_login_at, u.created_at
           FROM users u JOIN roles r ON r.id = u.role_id WHERE u.id = ?`
        )
        .get(newId) as Record<string, unknown>;

      db.prepare(
        `INSERT INTO audit_logs (user_id, action, auditable_type, auditable_id, new_values) VALUES (?, 'user.created', 'User', ?, ?)`
      ).run(req.authUser!.id, newId, JSON.stringify({ name, email, role: role.name }));

      res.status(201).json({ user: { ...created, is_active: Boolean(created.is_active) } });
    } catch (err) {
      handleError(res, err);
    }
  });

  router.patch('/users/:id', requireAuth, requirePermission('users.manage'), (req: AuthedRequest, res: Response) => {
    try {
      const targetId = Number(req.params.id);
      const existing = db.prepare('SELECT * FROM users WHERE id = ?').get(targetId) as
        | { id: number; role_id: number; name: string; email: string; is_active: number }
        | undefined;
      if (!existing) throw new DomainError('User not found.', 404);

      if (targetId === req.authUser!.id && req.body.is_active === false) {
        throw new DomainError('You cannot deactivate your own active administrator account.', 422);
      }

      const nextRoleId = req.body.role_id ? Number(req.body.role_id) : existing.role_id;
      const nextActive = typeof req.body.is_active === 'boolean' ? (req.body.is_active ? 1 : 0) : existing.is_active;
      const nextName = req.body.name ? String(req.body.name).trim() : existing.name;

      db.prepare('UPDATE users SET role_id = ?, is_active = ?, name = ? WHERE id = ?').run(
        nextRoleId,
        nextActive,
        nextName,
        targetId
      );

      if (typeof req.body.password === 'string' && req.body.password.length >= 8) {
        db.prepare('UPDATE users SET password_hash = ?, is_demo = 0 WHERE id = ?').run(
          hashPassword(req.body.password),
          targetId
        );
      }

      db.prepare(
        `INSERT INTO audit_logs (user_id, action, auditable_type, auditable_id, old_values, new_values) VALUES (?, 'user.updated', 'User', ?, ?, ?)`
      ).run(
        req.authUser!.id,
        targetId,
        JSON.stringify({ role_id: existing.role_id, is_active: Boolean(existing.is_active) }),
        JSON.stringify({ role_id: nextRoleId, is_active: Boolean(nextActive) })
      );

      const updated = db
        .prepare(
          `SELECT u.id, u.role_id, r.name as role_name, r.label as role_label, u.name, u.email, u.is_active, u.last_login_at, u.created_at
           FROM users u JOIN roles r ON r.id = u.role_id WHERE u.id = ?`
        )
        .get(targetId) as Record<string, unknown>;
      res.json({ user: { ...updated, is_active: Boolean(updated.is_active) } });
    } catch (err) {
      handleError(res, err);
    }
  });

  // --- Audit Logs ---
  router.get('/audit-logs', requireAuth, requirePermission('audit.view'), (_req, res: Response) => {
    try {
      const logs = db
        .prepare(
          `SELECT a.*, u.name as user_name
           FROM audit_logs a
           LEFT JOIN users u ON u.id = a.user_id
           ORDER BY a.id DESC
           LIMIT 150`
        )
        .all()
        .map((row: Record<string, unknown>) => ({
          ...row,
          old_values: row.old_values ? JSON.parse(String(row.old_values)) : null,
          new_values: row.new_values ? JSON.parse(String(row.new_values)) : null,
        }));
      res.json({ logs });
    } catch (err) {
      handleError(res, err);
    }
  });

  // --- Business Settings ---
  router.get('/settings', requireAuth, (_req, res: Response) => {
    try {
      res.json({ settings: getPublicSettings(db) });
    } catch (err) {
      handleError(res, err);
    }
  });

  router.put('/settings', requireAuth, requirePermission('settings.manage'), (req: AuthedRequest, res: Response) => {
    try {
      const prev = getPublicSettings(db);
      const businessName = String(req.body.business_name ?? '').trim();
      if (!businessName) throw new DomainError('Business name is required.', 422);
      const taxRate = Number(req.body.tax_rate ?? 0);
      if (!Number.isFinite(taxRate) || taxRate < 0 || taxRate > 100) {
        throw new DomainError('Tax rate must be between 0 and 100%.', 422);
      }

      db.prepare(
        `UPDATE business_settings
         SET business_name = ?, address = ?, phone = ?, email = ?, currency_code = ?, currency_symbol = ?,
             date_format = ?, tax_rate = ?, tax_enabled = ?, receipt_footer = ?, low_stock_email_enabled = ?,
             updated_at = datetime('now')
         WHERE id = 1`
      ).run(
        businessName,
        String(req.body.address ?? '').trim(),
        String(req.body.phone ?? '').trim(),
        String(req.body.email ?? '').trim(),
        String(req.body.currency_code ?? 'NGN').trim() || 'NGN',
        String(req.body.currency_symbol ?? '₦').trim() || '₦',
        String(req.body.date_format ?? 'd M Y').trim() || 'd M Y',
        roundMoney(taxRate),
        req.body.tax_enabled ? 1 : 0,
        String(req.body.receipt_footer ?? '').trim(),
        req.body.low_stock_email_enabled ? 1 : 0
      );

      const next = getPublicSettings(db);
      db.prepare(
        `INSERT INTO audit_logs (user_id, action, auditable_type, auditable_id, old_values, new_values) VALUES (?, 'settings.updated', 'BusinessSettings', 1, ?, ?)`
      ).run(req.authUser!.id, JSON.stringify(prev), JSON.stringify(next));

      res.json({ settings: next });
    } catch (err) {
      handleError(res, err);
    }
  });

  return router;
}
