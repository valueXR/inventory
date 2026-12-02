# LedgerStock — Phase 5: Testing, Security & Deployment Guide

---

## 1. Automated Test Suite Matrix (Pest / PHPUnit)

Every critical business rule and authorization boundary is verified by automated feature and unit tests before deployment.

| Test Suite | Target Behavior & Assertions |
| :--- | :--- |
| **`AuthTest`** | Active users can sign in; inactive (`is_active = false`) accounts are blocked with a clear error; password reset flow invalidates old tokens. |
| **`RbacPolicyTest`** | `Sales Staff` receives `403 Forbidden` on `/users`, `/settings`, `/purchases`, and `/stock-adjustments`. `Viewer` receives `403` on all write endpoints (`POST`, `PUT`, `PATCH`, `DELETE`). |
| **`ProductCatalogTest`** | Duplicate `sku` returns `422` validation error. Ordinary product `PUT /products/{id}` ignores or rejects direct `stock_quantity` tampering. |
| **`CategoryGuardTest`** | Deleting a category with `products()->count() > 0` is blocked; deleting an empty category succeeds. |
| **`PurchaseWorkflowTest`** | Creating a `draft` or `ordered` purchase does **not** increment `stock_quantity`. Confirming `received` increments stock once and writes `inventory_movements`; re-submitting `received` is idempotent (no double increment). |
| **`SaleTransactionTest`** | Completing a sale locks product rows (`lockForUpdate()`), computes prices/totals server-side (ignoring client prices), deducts stock, and creates `sale_items` + `payments` + `inventory_movements`. |
| **`InsufficientStockTest`** | Attempting to sell more than `stock_quantity` rolls back the entire `DB::transaction()` and never drops stock below `0`. |
| **`RefundTest`** | Processing a refund keeps the original `sales` record intact, creates `refunds` + `refund_items`, and writes a `customer_return` row in `inventory_movements` when `restock = true`. |
| **`StockAdjustmentTest`** | Manual adjustments require a non-empty `reason`, record `previous_quantity` and `new_quantity`, and append to `audit_logs`. |
| **`LowStockAlertTest`** | When a sale or adjustment brings `stock_quantity <= min_stock_threshold`, `LowStockNotification` is dispatched to `Administrator` and `Inventory Manager` users. |
| **`ProfitReportTest`** | Gross profit equals `SUM(line_total) - SUM(quantity * unit_cost_snapshot)` rather than raw revenue. |

---

## 2. Production `.env.example` & PostgreSQL Configuration

```dotenv
APP_NAME=LedgerStock
APP_ENV=production
APP_KEY=
APP_DEBUG=false
APP_URL=https://inventory.example.ng

DB_CONNECTION=pgsql
DB_HOST=127.0.0.1
DB_PORT=5432
DB_DATABASE=ledgerstock
DB_USERNAME=ledgerstock_app
DB_PASSWORD=

SESSION_DRIVER=database
QUEUE_CONNECTION=database
CACHE_STORE=database

MAIL_MAILER=smtp
MAIL_HOST=smtp.example.ng
MAIL_PORT=587
MAIL_FROM_ADDRESS="alerts@example.ng"
MAIL_FROM_NAME="${APP_NAME}"
```

---

## 3. Demo Accounts (Seeded for Verification)

Run `php artisan migrate --seed` to populate roles, permissions, default business settings (`₦` NGN), sample categories/products/suppliers, and the following demo accounts:

| Role | Email | Access Scope |
| :--- | :--- | :--- |
| **Administrator** | `adebayo@ledgerstock.ng` | Full access, users, settings, audit logs |
| **Inventory Manager** | `chidinma@ledgerstock.ng` | Products, categories, suppliers, purchases, stock adjustments |
| **Sales Staff** | `ibrahim@ledgerstock.ng` | POS terminal, receipts, sales history |
| **Viewer** | `auditor@ledgerstock.ng` | Read-only dashboards and authorized reports |

*(Change all seeded passwords immediately before exposing a staging or production instance.)*

---

## 4. Security & Performance Checklist

- **Backend-Enforced RBAC:** All Livewire actions and controller methods call `$this->authorize(...)` against Laravel Policies; UI hiding is purely cosmetic.
- **Server-Side Totals:** `SaleService` and `PurchaseService` query `Product::findOrFail()` inside `DB::transaction()` and never trust client-submitted unit prices or totals.
- **File Uploads:** Product images and business logos are validated for MIME type (`image/jpeg`, `image/png`, `image/webp`), max size (`2MB`), and stored outside executable paths.
- **Query Optimization:** Dashboard and report queries use eager loading (`with(['category', 'supplier'])`), composite PostgreSQL indexes on `(product_id, created_at)` in `inventory_movements`, and `php artisan config:cache`, `route:cache`, and `view:cache` in production.
- **Background Workers:** Run `php artisan queue:work --tries=3` via Supervisor for email low-stock alerts and large PDF report exports.
