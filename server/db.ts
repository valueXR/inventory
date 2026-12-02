import fs from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { ROLE_PERMISSIONS } from '../src/shared/rbac.ts';
import { slugify } from '../src/shared/calculations.ts';
import type { RoleName } from '../src/shared/types.ts';
import { hashPassword } from './auth.ts';

export const DEMO_EMAILS: readonly string[] = [
  'adebayo@ledgerstock.ng',
  'chidinma@ledgerstock.ng',
  'ibrahim@ledgerstock.ng',
  'auditor@ledgerstock.ng',
];

export function createDatabase(dbPath?: string): DatabaseSync {
  const targetPath = dbPath ?? path.resolve(process.cwd(), 'data/ledgerstock.db');
  if (targetPath !== ':memory:') {
    fs.mkdirSync(path.dirname(targetPath), { recursive: true });
  }

  const db = new DatabaseSync(targetPath);
  db.exec('PRAGMA foreign_keys = ON;');
  if (targetPath !== ':memory:') {
    db.exec('PRAGMA journal_mode = WAL;');
  }

  initSchema(db);
  seedInitialData(db);
  return db;
}

function initSchema(db: DatabaseSync): void {
  db.exec(`
    CREATE TABLE IF NOT EXISTS roles (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT NOT NULL UNIQUE,
      label TEXT NOT NULL,
      description TEXT NOT NULL DEFAULT '',
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS permissions (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT NOT NULL UNIQUE,
      group_name TEXT NOT NULL,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS role_permission (
      role_id INTEGER NOT NULL,
      permission_id INTEGER NOT NULL,
      PRIMARY KEY (role_id, permission_id),
      FOREIGN KEY (role_id) REFERENCES roles(id) ON DELETE CASCADE,
      FOREIGN KEY (permission_id) REFERENCES permissions(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS users (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      role_id INTEGER NOT NULL,
      name TEXT NOT NULL,
      email TEXT NOT NULL UNIQUE,
      password_hash TEXT NOT NULL,
      is_active INTEGER NOT NULL DEFAULT 1,
      is_demo INTEGER NOT NULL DEFAULT 0,
      last_login_at TEXT,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      FOREIGN KEY (role_id) REFERENCES roles(id)
    );

    CREATE TABLE IF NOT EXISTS categories (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT NOT NULL UNIQUE,
      slug TEXT NOT NULL UNIQUE,
      description TEXT NOT NULL DEFAULT '',
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS suppliers (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      business_name TEXT NOT NULL,
      contact_person TEXT NOT NULL DEFAULT '',
      phone TEXT NOT NULL DEFAULT '',
      email TEXT NOT NULL DEFAULT '',
      address TEXT NOT NULL DEFAULT '',
      notes TEXT NOT NULL DEFAULT '',
      is_active INTEGER NOT NULL DEFAULT 1,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS products (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      category_id INTEGER NOT NULL,
      supplier_id INTEGER,
      name TEXT NOT NULL,
      sku TEXT NOT NULL UNIQUE,
      barcode TEXT,
      description TEXT NOT NULL DEFAULT '',
      brand TEXT NOT NULL DEFAULT '',
      cost_price REAL NOT NULL DEFAULT 0 CHECK (cost_price >= 0),
      selling_price REAL NOT NULL DEFAULT 0 CHECK (selling_price >= 0),
      stock_quantity REAL NOT NULL DEFAULT 0 CHECK (stock_quantity >= 0),
      min_stock_threshold REAL NOT NULL DEFAULT 0 CHECK (min_stock_threshold >= 0),
      unit TEXT NOT NULL DEFAULT 'pcs',
      status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'inactive')),
      deleted_at TEXT,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now')),
      FOREIGN KEY (category_id) REFERENCES categories(id) ON DELETE RESTRICT,
      FOREIGN KEY (supplier_id) REFERENCES suppliers(id) ON DELETE SET NULL
    );

    CREATE INDEX IF NOT EXISTS idx_products_sku ON products(sku);
    CREATE INDEX IF NOT EXISTS idx_products_barcode ON products(barcode);

    CREATE TABLE IF NOT EXISTS purchases (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      reference_number TEXT NOT NULL UNIQUE,
      supplier_id INTEGER NOT NULL,
      created_by INTEGER NOT NULL,
      received_by INTEGER,
      purchase_date TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'draft' CHECK (status IN ('draft', 'ordered', 'received', 'cancelled')),
      subtotal REAL NOT NULL DEFAULT 0,
      additional_costs REAL NOT NULL DEFAULT 0,
      discount_amount REAL NOT NULL DEFAULT 0,
      total_amount REAL NOT NULL DEFAULT 0,
      payment_status TEXT NOT NULL DEFAULT 'unpaid' CHECK (payment_status IN ('unpaid', 'partial', 'paid')),
      notes TEXT NOT NULL DEFAULT '',
      received_at TEXT,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      FOREIGN KEY (supplier_id) REFERENCES suppliers(id),
      FOREIGN KEY (created_by) REFERENCES users(id),
      FOREIGN KEY (received_by) REFERENCES users(id)
    );

    CREATE TABLE IF NOT EXISTS purchase_items (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      purchase_id INTEGER NOT NULL,
      product_id INTEGER NOT NULL,
      quantity REAL NOT NULL CHECK (quantity > 0),
      unit_cost REAL NOT NULL CHECK (unit_cost >= 0),
      line_total REAL NOT NULL CHECK (line_total >= 0),
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      FOREIGN KEY (purchase_id) REFERENCES purchases(id) ON DELETE CASCADE,
      FOREIGN KEY (product_id) REFERENCES products(id) ON DELETE RESTRICT
    );

    CREATE TABLE IF NOT EXISTS sales (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      receipt_number TEXT NOT NULL UNIQUE,
      cashier_id INTEGER NOT NULL,
      customer_name TEXT,
      status TEXT NOT NULL DEFAULT 'completed' CHECK (status IN ('completed', 'pending', 'cancelled', 'refunded')),
      subtotal REAL NOT NULL DEFAULT 0,
      discount_amount REAL NOT NULL DEFAULT 0,
      tax_amount REAL NOT NULL DEFAULT 0,
      total_amount REAL NOT NULL DEFAULT 0,
      notes TEXT NOT NULL DEFAULT '',
      sold_at TEXT NOT NULL DEFAULT (datetime('now')),
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      FOREIGN KEY (cashier_id) REFERENCES users(id)
    );

    CREATE TABLE IF NOT EXISTS sale_items (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      sale_id INTEGER NOT NULL,
      product_id INTEGER NOT NULL,
      quantity REAL NOT NULL CHECK (quantity > 0),
      unit_price REAL NOT NULL CHECK (unit_price >= 0),
      unit_cost_snapshot REAL NOT NULL CHECK (unit_cost_snapshot >= 0),
      line_total REAL NOT NULL CHECK (line_total >= 0),
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      FOREIGN KEY (sale_id) REFERENCES sales(id) ON DELETE CASCADE,
      FOREIGN KEY (product_id) REFERENCES products(id) ON DELETE RESTRICT
    );

    CREATE TABLE IF NOT EXISTS payments (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      sale_id INTEGER NOT NULL,
      payment_method TEXT NOT NULL CHECK (payment_method IN ('cash', 'bank_transfer', 'pos', 'other')),
      amount REAL NOT NULL CHECK (amount >= 0),
      reference TEXT,
      paid_at TEXT NOT NULL DEFAULT (datetime('now')),
      recorded_by INTEGER NOT NULL,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      FOREIGN KEY (sale_id) REFERENCES sales(id) ON DELETE CASCADE,
      FOREIGN KEY (recorded_by) REFERENCES users(id)
    );

    CREATE TABLE IF NOT EXISTS inventory_movements (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      product_id INTEGER NOT NULL,
      user_id INTEGER NOT NULL,
      movement_type TEXT NOT NULL CHECK (movement_type IN (
        'opening_stock', 'purchase_received', 'sale_deduction', 'customer_return', 'damaged', 'lost', 'manual_adjustment'
      )),
      quantity REAL NOT NULL,
      previous_quantity REAL NOT NULL,
      new_quantity REAL NOT NULL CHECK (new_quantity >= 0),
      reason TEXT NOT NULL DEFAULT '',
      reference_type TEXT,
      reference_id INTEGER,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      FOREIGN KEY (product_id) REFERENCES products(id),
      FOREIGN KEY (user_id) REFERENCES users(id)
    );

    CREATE INDEX IF NOT EXISTS idx_inv_movements_prod_date ON inventory_movements(product_id, created_at);

    CREATE TABLE IF NOT EXISTS stock_adjustments (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      product_id INTEGER NOT NULL,
      adjusted_by INTEGER NOT NULL,
      adjustment_type TEXT NOT NULL CHECK (adjustment_type IN ('damaged', 'lost', 'recount', 'opening_stock')),
      quantity_change REAL NOT NULL,
      reason TEXT NOT NULL,
      adjusted_at TEXT NOT NULL DEFAULT (datetime('now')),
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      FOREIGN KEY (product_id) REFERENCES products(id),
      FOREIGN KEY (adjusted_by) REFERENCES users(id)
    );

    CREATE TABLE IF NOT EXISTS refunds (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      sale_id INTEGER NOT NULL,
      processed_by INTEGER NOT NULL,
      refund_number TEXT NOT NULL UNIQUE,
      total_refund_amount REAL NOT NULL CHECK (total_refund_amount >= 0),
      reason TEXT NOT NULL,
      refunded_at TEXT NOT NULL DEFAULT (datetime('now')),
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      FOREIGN KEY (sale_id) REFERENCES sales(id),
      FOREIGN KEY (processed_by) REFERENCES users(id)
    );

    CREATE TABLE IF NOT EXISTS refund_items (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      refund_id INTEGER NOT NULL,
      sale_item_id INTEGER NOT NULL,
      product_id INTEGER NOT NULL,
      quantity REAL NOT NULL CHECK (quantity > 0),
      refund_amount REAL NOT NULL CHECK (refund_amount >= 0),
      restock INTEGER NOT NULL DEFAULT 1,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      FOREIGN KEY (refund_id) REFERENCES refunds(id) ON DELETE CASCADE,
      FOREIGN KEY (sale_item_id) REFERENCES sale_items(id),
      FOREIGN KEY (product_id) REFERENCES products(id)
    );

    CREATE TABLE IF NOT EXISTS notifications (
      id TEXT PRIMARY KEY,
      type TEXT NOT NULL CHECK (type IN ('low_stock', 'out_of_stock')),
      product_id INTEGER NOT NULL,
      product_name TEXT NOT NULL,
      sku TEXT NOT NULL,
      stock_quantity REAL NOT NULL,
      min_stock_threshold REAL NOT NULL,
      message TEXT NOT NULL,
      read_at TEXT,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      FOREIGN KEY (product_id) REFERENCES products(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS audit_logs (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER,
      action TEXT NOT NULL,
      auditable_type TEXT NOT NULL,
      auditable_id INTEGER NOT NULL,
      old_values TEXT,
      new_values TEXT,
      ip_address TEXT,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE SET NULL
    );

    CREATE TABLE IF NOT EXISTS business_settings (
      id INTEGER PRIMARY KEY CHECK (id = 1),
      business_name TEXT NOT NULL,
      address TEXT NOT NULL DEFAULT '',
      phone TEXT NOT NULL DEFAULT '',
      email TEXT NOT NULL DEFAULT '',
      currency_code TEXT NOT NULL DEFAULT 'NGN',
      currency_symbol TEXT NOT NULL DEFAULT '₦',
      date_format TEXT NOT NULL DEFAULT 'd M Y',
      tax_rate REAL NOT NULL DEFAULT 7.5,
      tax_enabled INTEGER NOT NULL DEFAULT 1,
      receipt_footer TEXT NOT NULL DEFAULT '',
      low_stock_email_enabled INTEGER NOT NULL DEFAULT 1,
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );
  `);
}

function seedInitialData(db: DatabaseSync): void {
  const roleCount = (db.prepare('SELECT COUNT(*) as cnt FROM roles').get() as { cnt: number }).cnt;
  if (roleCount > 0) return;

  const insertRole = db.prepare('INSERT INTO roles (name, label, description) VALUES (?, ?, ?)');
  const rolesMeta: Array<{ name: RoleName; label: string; desc: string }> = [
    { name: 'admin', label: 'Administrator', desc: 'Full system access, users, settings, and audit logs' },
    { name: 'inventory_manager', label: 'Inventory Manager', desc: 'Products, categories, suppliers, purchases, and stock adjustments' },
    { name: 'sales_staff', label: 'Sales Staff', desc: 'POS terminal, receipts, sales history, and authorized refunds' },
    { name: 'viewer', label: 'Viewer', desc: 'Read-only dashboards and authorized reports' },
  ];

  const roleIds = new Map<RoleName, number>();
  for (const r of rolesMeta) {
    const info = insertRole.run(r.name, r.label, r.desc);
    roleIds.set(r.name, Number(info.lastInsertRowid));
  }

  const allPerms = Array.from(new Set(Object.values(ROLE_PERMISSIONS).flat()));
  const insertPerm = db.prepare('INSERT INTO permissions (name, group_name) VALUES (?, ?)');
  const permIds = new Map<string, number>();
  for (const perm of allPerms) {
    const group = perm.split('.')[0] ?? 'general';
    const info = insertPerm.run(perm, group);
    permIds.set(perm, Number(info.lastInsertRowid));
  }

  const insertRolePerm = db.prepare('INSERT INTO role_permission (role_id, permission_id) VALUES (?, ?)');
  for (const [roleName, perms] of Object.entries(ROLE_PERMISSIONS) as Array<[RoleName, string[]]>) {
    const rId = roleIds.get(roleName)!;
    for (const p of perms) {
      insertRolePerm.run(rId, permIds.get(p)!);
    }
  }

  db.prepare(
    `INSERT INTO business_settings (id, business_name, address, phone, email, currency_code, currency_symbol, date_format, tax_rate, tax_enabled, receipt_footer, low_stock_email_enabled)
     VALUES (1, ?, ?, ?, ?, 'NGN', '₦', 'd M Y', 7.5, 1, ?, 1)`
  ).run(
    'LedgerStock Enterprises Ltd',
    '14 Adeola Odeku Street, Victoria Island, Lagos',
    '+234 800 533 4377',
    'ops@ledgerstock.ng',
    'Thank you for choosing LedgerStock Enterprises. Retain this receipt for returns within 7 days.'
  );

  // Seed 4 demo accounts with per-user salted scrypt hashes of a runtime password or demo access flag
  const seedPass = process.env.DEMO_ACCOUNT_PASSWORD || 'LedgerStock#2026';
  const insertUser = db.prepare(
    'INSERT INTO users (role_id, name, email, password_hash, is_active, is_demo) VALUES (?, ?, ?, ?, 1, 1)'
  );
  const adminId = Number(insertUser.run(roleIds.get('admin')!, 'Adebayo Ogunleye', 'adebayo@ledgerstock.ng', hashPassword(seedPass)).lastInsertRowid);
  const invId = Number(insertUser.run(roleIds.get('inventory_manager')!, 'Chidinma Okafor', 'chidinma@ledgerstock.ng', hashPassword(seedPass)).lastInsertRowid);
  const salesId = Number(insertUser.run(roleIds.get('sales_staff')!, 'Ibrahim Musa', 'ibrahim@ledgerstock.ng', hashPassword(seedPass)).lastInsertRowid);
  insertUser.run(roleIds.get('viewer')!, 'Tunde Bakare', 'auditor@ledgerstock.ng', hashPassword(seedPass));

  // Categories
  const insertCat = db.prepare('INSERT INTO categories (name, slug, description) VALUES (?, ?, ?)');
  const catElec = Number(insertCat.run('Electronics & Power', slugify('Electronics & Power'), 'Inverters, stabilizers, surge protectors, and power accessories').lastInsertRowid);
  const catNet = Number(insertCat.run('Networking & IT', slugify('Networking & IT'), 'Routers, switches, Ethernet cables, and peripherals').lastInsertRowid);
  const catOffice = Number(insertCat.run('Office & Stationery', slugify('Office & Stationery'), 'Printer paper, toners, thermal rolls, and binders').lastInsertRowid);
  const catPack = Number(insertCat.run('Packaging & Logistics', slugify('Packaging & Logistics'), 'Corrugated cartons, stretch wrap, and shipping labels').lastInsertRowid);
  const catBev = Number(insertCat.run('Pantry & Refreshments', slugify('Pantry & Refreshments'), 'Bottled water, coffee packs, and breakroom supplies').lastInsertRowid);

  // Suppliers
  const insertSup = db.prepare(
    'INSERT INTO suppliers (business_name, contact_person, phone, email, address, notes, is_active) VALUES (?, ?, ?, ?, ?, ?, 1)'
  );
  const supZinox = Number(insertSup.run('Zinox Distribution Ltd', 'Kelechi Nwosu', '+234 803 441 9200', 'wholesale@zinox.ng', '13 Idowu Taylor St, VI, Lagos', 'Net-15 commercial terms').lastInsertRowid);
  const supAfritech = Number(insertSup.run('Afritech Supply Co.', 'Funke Adeyemi', '+234 809 210 3311', 'orders@afritech.ng', 'Plot 22 Ikeja Industrial Estate, Lagos', 'Primary office consumables partner').lastInsertRowid);
  const supLagosPack = Number(insertSup.run('LagosPack Solutions', 'Emeka Eze', '+234 802 775 8810', 'sales@lagospack.ng', 'Apapa Oshodi Expressway, Lagos', 'Bulk carton & wrap supplier').lastInsertRowid);

  // Products
  const insertProd = db.prepare(
    `INSERT INTO products (category_id, supplier_id, name, sku, barcode, description, brand, cost_price, selling_price, stock_quantity, min_stock_threshold, unit, status)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
  );

  const productsSeed: Array<[number, number, string, string, string, string, string, number, number, number, number, string, 'active' | 'inactive']> = [
    [catElec, supZinox, 'APC Back-UPS 1100VA Stabilizer', 'ELC-UPS-1100', '615000100101', 'Line-interactive UPS with AVR and surge protection', 'APC', 82000, 108500, 14, 5, 'pcs', 'active'],
    [catElec, supZinox, 'Mercury 6-Way Surge Extension', 'ELC-SRG-006', '615000100102', 'Heavy-duty 3-meter surge protected power strip', 'Mercury', 6500, 9800, 42, 12, 'pcs', 'active'],
    [catNet, supZinox, 'TP-Link Archer AX55 Wi-Fi 6 Router', 'NET-RTR-AX55', '615000200201', 'Dual-band Gigabit AX3000 wireless router', 'TP-Link', 54000, 74500, 4, 6, 'pcs', 'active'],
    [catNet, supZinox, 'Ubiquiti UniFi 8-Port PoE Switch', 'NET-SWT-008', '615000200202', 'Managed Gigabit switch with 4 PoE+ ports', 'Ubiquiti', 95000, 129000, 9, 4, 'pcs', 'active'],
    [catNet, supAfritech, 'Cat6 UTP Patch Cord 5m (Blue)', 'NET-CBL-005', '615000200203', 'Pure copper Gigabit Ethernet patch cable', 'D-Link', 1800, 3200, 65, 20, 'pcs', 'active'],
    [catOffice, supAfritech, 'Double A A4 Copy Paper 80gsm (Box of 5)', 'OFF-PPR-A4B', '615000300301', '5 reams x 500 sheets bright white laser paper', 'Double A', 24500, 32000, 28, 10, 'box', 'active'],
    [catOffice, supAfritech, 'HP 85A Black LaserJet Toner Cartridge', 'OFF-TNR-085', '615000300302', 'Original CE285A monochrome toner cartridge', 'HP', 38000, 49500, 3, 5, 'pcs', 'active'],
    [catOffice, supAfritech, 'Thermal POS Receipt Rolls 80mm (Pack of 10)', 'OFF-THM-080', '615000300303', 'BPA-free 80x80mm thermal paper rolls', 'PosPrint', 5200, 8000, 0, 8, 'pack', 'active'],
    [catPack, supLagosPack, 'Heavy-Duty Corrugated Shipping Box (Medium)', 'PCK-BOX-MED', '615000400401', 'Double-wall 40x30x30cm kraft shipping carton', 'LagosPack', 950, 1650, 180, 40, 'pcs', 'active'],
    [catPack, supLagosPack, 'Industrial Pallet Stretch Film 500mm', 'PCK-WRP-500', '615000400402', 'Clear 23-micron hand-wrap film roll', 'LagosPack', 7800, 11500, 16, 6, 'roll', 'active'],
    [catBev, supAfritech, 'Eva Bottled Table Water 75cl (Pack of 12)', 'BEV-WTR-075', '615000500501', '12 x 750ml sealed spring water pack', 'Eva', 2100, 3000, 50, 15, 'pack', 'active'],
    [catElec, supZinox, 'Logitech MK270 Wireless Keyboard & Mouse', 'ELC-KBM-270', '615000100109', 'Legacy combo model archived for clearance', 'Logitech', 21000, 29000, 2, 2, 'pcs', 'inactive'],
  ];

  const prodIds: number[] = [];
  const insertMove = db.prepare(
    `INSERT INTO inventory_movements (product_id, user_id, movement_type, quantity, previous_quantity, new_quantity, reason, reference_type, reference_id, created_at)
     VALUES (?, ?, 'opening_stock', ?, 0, ?, 'Initial catalog opening stock', 'Product', ?, datetime('now', '-10 days'))`
  );

  for (const p of productsSeed) {
    const info = insertProd.run(...p);
    const pid = Number(info.lastInsertRowid);
    prodIds.push(pid);
    if (p[9] > 0) {
      insertMove.run(pid, invId, p[9], p[9], pid);
    }
  }

  // Create low/out-of-stock notifications for seeded thresholds
  const notifStmt = db.prepare(
    `INSERT INTO notifications (id, type, product_id, product_name, sku, stock_quantity, min_stock_threshold, message, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, datetime('now', '-2 hours'))`
  );
  // TP-Link Router (4 <= 6), HP Toner (3 <= 5), Thermal Rolls (0 <= 8)
  notifStmt.run('notif-seed-1', 'low_stock', prodIds[2], 'TP-Link Archer AX55 Wi-Fi 6 Router', 'NET-RTR-AX55', 4, 6, 'Low stock: TP-Link Archer AX55 Wi-Fi 6 Router has 4 pcs remaining (threshold: 6).');
  notifStmt.run('notif-seed-2', 'low_stock', prodIds[6], 'HP 85A Black LaserJet Toner Cartridge', 'OFF-TNR-085', 3, 5, 'Low stock: HP 85A Black LaserJet Toner Cartridge has 3 pcs remaining (threshold: 5).');
  notifStmt.run('notif-seed-3', 'out_of_stock', prodIds[7], 'Thermal POS Receipt Rolls 80mm (Pack of 10)', 'OFF-THM-080', 0, 8, 'Out of stock: Thermal POS Receipt Rolls 80mm (Pack of 10) has 0 pack remaining.');

  // Seed Purchases (1 received, 1 ordered, 1 draft)
  const insertPurchase = db.prepare(
    `INSERT INTO purchases (reference_number, supplier_id, created_by, received_by, purchase_date, status, subtotal, additional_costs, discount_amount, total_amount, payment_status, notes, received_at, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
  );
  const insertPurItem = db.prepare(
    `INSERT INTO purchase_items (purchase_id, product_id, quantity, unit_cost, line_total) VALUES (?, ?, ?, ?, ?)`
  );

  const po1 = Number(
    insertPurchase.run(
      'PO-2026-1001', supZinox, invId, invId, '2026-11-26', 'received', 518000, 12000, 5000, 525000, 'paid',
      'Q4 power backup & networking replenishment', '2026-11-27 11:20:00', '2026-11-26 09:00:00'
    ).lastInsertRowid
  );
  insertPurItem.run(po1, prodIds[0], 4, 82000, 328000);
  insertPurItem.run(po1, prodIds[3], 2, 95000, 190000);

  const po2 = Number(
    insertPurchase.run(
      'PO-2026-1002', supAfritech, invId, null, '2026-12-01', 'ordered', 242000, 4000, 0, 246000, 'unpaid',
      'Restock HP 85A toners and thermal receipt rolls', null, '2026-12-01 14:15:00'
    ).lastInsertRowid
  );
  insertPurItem.run(po2, prodIds[6], 5, 38000, 190000);
  insertPurItem.run(po2, prodIds[7], 10, 5200, 52000);

  const po3 = Number(
    insertPurchase.run(
      'PO-2026-1003', supLagosPack, adminId, null, '2026-12-02', 'draft', 173000, 0, 0, 173000, 'unpaid',
      'Draft packaging restock pending approval', null, '2026-12-02 08:30:00'
    ).lastInsertRowid
  );
  insertPurItem.run(po3, prodIds[8], 100, 950, 95000);
  insertPurItem.run(po3, prodIds[9], 10, 7800, 78000);

  // Seed Sales across recent days so Dashboard chart & Gross Profit have real data
  const insertSale = db.prepare(
    `INSERT INTO sales (receipt_number, cashier_id, customer_name, status, subtotal, discount_amount, tax_amount, total_amount, notes, sold_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
  );
  const insertSaleItem = db.prepare(
    `INSERT INTO sale_items (sale_id, product_id, quantity, unit_price, unit_cost_snapshot, line_total)
     VALUES (?, ?, ?, ?, ?, ?)`
  );
  const insertPayment = db.prepare(
    `INSERT INTO payments (sale_id, payment_method, amount, reference, paid_at, recorded_by)
     VALUES (?, ?, ?, ?, ?, ?)`
  );

  const seededSales: Array<{
    receipt: string;
    cashier: number;
    customer: string;
    daysAgo: number;
    method: 'pos' | 'bank_transfer' | 'cash';
    items: Array<{ idx: number; qty: number; price: number; cost: number }>;
    discount: number;
  }> = [
    {
      receipt: 'RCP-2026-8001', cashier: salesId, customer: 'Vanguard Logistics Ltd', daysAgo: 5, method: 'bank_transfer', discount: 0,
      items: [
        { idx: 0, qty: 2, price: 108500, cost: 82000 },
        { idx: 5, qty: 4, price: 32000, cost: 24500 },
      ],
    },
    {
      receipt: 'RCP-2026-8002', cashier: salesId, customer: 'Walk-in Customer', daysAgo: 4, method: 'pos', discount: 1000,
      items: [
        { idx: 1, qty: 5, price: 9800, cost: 6500 },
        { idx: 4, qty: 6, price: 3200, cost: 1800 },
      ],
    },
    {
      receipt: 'RCP-2026-8003', cashier: adminId, customer: 'Crestview Clinic', daysAgo: 3, method: 'bank_transfer', discount: 0,
      items: [
        { idx: 3, qty: 2, price: 129000, cost: 95000 },
        { idx: 2, qty: 2, price: 74500, cost: 54000 },
      ],
    },
    {
      receipt: 'RCP-2026-8004', cashier: salesId, customer: 'Lekki Mart Hub', daysAgo: 1, method: 'cash', discount: 0,
      items: [
        { idx: 8, qty: 30, price: 1650, cost: 950 },
        { idx: 9, qty: 3, price: 11500, cost: 7800 },
        { idx: 10, qty: 6, price: 3000, cost: 2100 },
      ],
    },
    {
      receipt: 'RCP-2026-8005', cashier: salesId, customer: 'Apex Accounting Partners', daysAgo: 0, method: 'pos', discount: 2500,
      items: [
        { idx: 6, qty: 2, price: 49500, cost: 38000 },
        { idx: 5, qty: 3, price: 32000, cost: 24500 },
      ],
    },
  ];

  for (const s of seededSales) {
    const subtotal = s.items.reduce((acc, it) => acc + it.qty * it.price, 0);
    const taxable = Math.max(0, subtotal - s.discount);
    const tax = Math.round(taxable * 0.075 * 100) / 100;
    const total = Math.round((taxable + tax) * 100) / 100;
    const soldAtRow = db.prepare(`SELECT datetime('now', ?) as dt`).get(`-${s.daysAgo} days`) as { dt: string };

    const sId = Number(
      insertSale.run(s.receipt, s.cashier, s.customer, 'completed', subtotal, s.discount, tax, total, '', soldAtRow.dt).lastInsertRowid
    );
    for (const it of s.items) {
      insertSaleItem.run(sId, prodIds[it.idx], it.qty, it.price, it.cost, it.qty * it.price);
    }
    insertPayment.run(sId, s.method, total, `PAY-${s.receipt}`, soldAtRow.dt, s.cashier);
  }

  // Seed Audit Logs
  db.prepare(
    `INSERT INTO audit_logs (user_id, action, auditable_type, auditable_id, old_values, new_values, ip_address, created_at)
     VALUES (?, 'settings.initialized', 'BusinessSettings', 1, NULL, ?, '127.0.0.1', datetime('now', '-10 days'))`
  ).run(adminId, JSON.stringify({ business_name: 'LedgerStock Enterprises Ltd', currency_code: 'NGN', tax_rate: 7.5 }));
}
