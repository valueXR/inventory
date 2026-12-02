# LedgerStock — Business Inventory Management System
## Proposed Architecture, Database Relationships & Implementation Plan

---

## 1. System Architecture Overview

LedgerStock is built as a modular, monolithic **Laravel 11 (PHP 8.3+)** application backed by **PostgreSQL 16**, using **Blade + Livewire 3 + Alpine.js + Tailwind CSS** for a reactive, low-latency business interface without SPA synchronization overhead.

### Architectural Layers

| Layer | Responsibility | Key Patterns |
| :--- | :--- | :--- |
| **Presentation** | Blade layouts, Livewire 3 reactive components (POS/Sales terminal, Product catalog, Purchase builder, Dashboard), Alpine.js micro-interactions, Chart.js visualizations | Thin components; delegate mutations to Services |
| **Authorization** | Route middleware, Laravel Policies (`ProductPolicy`, `PurchasePolicy`, `SalePolicy`, `StockAdjustmentPolicy`, `UserPolicy`), Gates for reports & settings | Backend-enforced RBAC; zero reliance on UI hiding |
| **Application / Services** | `SaleService`, `PurchaseService`, `InventoryService`, `RefundService`, `ReportService`, `AuditLogService` | `DB::transaction()` with row-level `lockForUpdate()` on stock |
| **Domain / Models** | Eloquent models with strict `$fillable`, casts (`decimal:2`), relationships, scopes, and observers | Immutable `InventoryMovement` ledger |
| **Infrastructure** | PostgreSQL, Laravel Notifications (Database + Mail), DomPDF / Snappy PDF, Queued jobs for alerts & exports | Indexed queries, eager loading, cached dashboard aggregates |

### Core Architectural Principles

1. **Immutable Stock Ledger:** Product `stock_quantity` is never edited directly via product forms. Every stock change—opening stock, purchase receipt, sale deduction, customer return, damage, loss, or manual adjustment—writes an `inventory_movements` row (`previous_quantity`, `quantity_delta`, `new_quantity`, `reference_type`, `reference_id`, `user_id`) inside a database transaction.
2. **Server-Side Financial Integrity:** Unit prices, cost prices, tax rates, discounts, and totals are always computed on the server from database records. Client-submitted prices or totals are ignored.
3. **Concurrency Safety:** Sale completion and purchase confirmation acquire pessimistic row locks (`Product::whereIn('id', $ids)->lockForUpdate()->get()`) inside `DB::transaction()` to prevent negative stock or duplicate stock increments.
4. **Audit Trail:** Sensitive actions (user creation/role changes, manual stock adjustments, sale cancellations, refunds, settings updates) record before/after JSON snapshots in `audit_logs`.

---

## 2. Database Architecture & Relationships (PostgreSQL)

### Core Tables & Constraints

1. **`roles`** — `id`, `name` (unique: `admin`, `inventory_manager`, `sales_staff`, `viewer`), `label`, `description`, `timestamps`
2. **`permissions`** — `id`, `name` (unique, e.g. `products.create`, `stock.adjust`, `sales.refund`), `group`, `timestamps`
3. **`role_permission`** — `role_id` (FK), `permission_id` (FK), composite PK
4. **`users`** — `id`, `role_id` (FK -> `roles`), `name`, `email` (unique), `password`, `is_active` (bool, default true), `last_login_at`, `remember_token`, `timestamps`
5. **`categories`** — `id`, `name` (unique), `slug` (unique), `description`, `timestamps`
6. **`suppliers`** — `id`, `business_name`, `contact_person`, `phone`, `email`, `address`, `notes`, `is_active`, `timestamps`
7. **`products`** — `id`, `category_id` (FK -> `categories`, restrict delete), `supplier_id` (FK -> `suppliers`, nullOnDelete), `name`, `sku` (unique, indexed), `barcode` (nullable, indexed), `description`, `brand`, `cost_price` (`decimal(12,2)`), `selling_price` (`decimal(12,2)`), `stock_quantity` (`decimal(12,3)`, default 0, check `>= 0`), `min_stock_threshold` (`decimal(12,3)`), `unit` (e.g. `pcs`, `kg`, `box`), `image_path`, `status` (`active` | `inactive`), `timestamps`, `softDeletes`
8. **`purchases`** — `id`, `reference_number` (unique), `supplier_id` (FK -> `suppliers`), `created_by` (FK -> `users`), `received_by` (nullable FK -> `users`), `purchase_date`, `status` (`draft` | `ordered` | `received` | `cancelled`), `subtotal` (`decimal(12,2)`), `additional_costs` (`decimal(12,2)`), `discount_amount` (`decimal(12,2)`), `total_amount` (`decimal(12,2)`), `payment_status` (`unpaid` | `partial` | `paid`), `notes`, `received_at`, `timestamps`
9. **`purchase_items`** — `id`, `purchase_id` (FK -> `purchases`, cascade), `product_id` (FK -> `products`, restrict), `quantity` (`decimal(12,3)`), `unit_cost` (`decimal(12,2)`), `line_total` (`decimal(12,2)`), `timestamps`
10. **`sales`** — `id`, `receipt_number` (unique), `cashier_id` (FK -> `users`), `customer_name` (nullable), `status` (`completed` | `pending` | `cancelled` | `refunded`), `subtotal` (`decimal(12,2)`), `discount_amount` (`decimal(12,2)`), `tax_amount` (`decimal(12,2)`), `total_amount` (`decimal(12,2)`), `notes`, `sold_at`, `timestamps`
11. **`sale_items`** — `id`, `sale_id` (FK -> `sales`, cascade), `product_id` (FK -> `products`, restrict), `quantity` (`decimal(12,3)`), `unit_price` (`decimal(12,2)`), `unit_cost_snapshot` (`decimal(12,2)` for accurate COGS/gross profit), `line_total` (`decimal(12,2)`), `timestamps`
12. **`payments`** — `id`, `sale_id` (FK -> `sales`, cascade), `payment_method` (`cash` | `bank_transfer` | `pos` | `other`), `amount` (`decimal(12,2)`), `reference` (nullable), `paid_at`, `recorded_by` (FK -> `users`), `timestamps`
13. **`inventory_movements`** — `id`, `product_id` (FK -> `products`), `user_id` (FK -> `users`), `movement_type` (`opening_stock` | `purchase_received` | `sale_deduction` | `customer_return` | `damaged` | `lost` | `manual_adjustment`), `quantity` (`decimal(12,3)` signed or delta), `previous_quantity` (`decimal(12,3)`), `new_quantity` (`decimal(12,3)`), `reason`, `reference_type` (polymorphic), `reference_id`, `created_at` (immutable)
14. **`stock_adjustments`** — `id`, `product_id` (FK -> `products`), `adjusted_by` (FK -> `users`), `adjustment_type` (`damaged` | `lost` | `recount` | `opening_stock`), `quantity_change` (`decimal(12,3)`), `reason` (required), `adjusted_at`, `timestamps`
15. **`refunds`** — `id`, `sale_id` (FK -> `sales`), `processed_by` (FK -> `users`), `refund_number` (unique), `total_refund_amount` (`decimal(12,2)`), `reason`, `refunded_at`, `timestamps`
16. **`refund_items`** — `id`, `refund_id` (FK -> `refunds`, cascade), `sale_item_id` (FK -> `sale_items`), `product_id` (FK -> `products`), `quantity` (`decimal(12,3)`), `refund_amount` (`decimal(12,2)`), `restock` (bool), `timestamps`
17. **`notifications`** — Laravel standard polymorphic notifications table (`uuid id`, `type`, `notifiable`, `data` jsonb, `read_at`, `timestamps`)
18. **`audit_logs`** — `id`, `user_id` (nullable FK -> `users`), `action`, `auditable_type`, `auditable_id`, `old_values` (jsonb), `new_values` (jsonb), `ip_address`, `user_agent`, `created_at`
19. **`business_settings`** — `id`, `business_name`, `logo_path`, `address`, `phone`, `email`, `currency_code` (default `NGN`), `currency_symbol` (default `₦`), `date_format` (default `d M Y`), `tax_rate` (`decimal(5,2)`), `tax_enabled` (bool), `receipt_footer`, `low_stock_email_enabled` (bool), `timestamps`

---

## 3. Role-Based Access Control (RBAC) Matrix

| Module / Action | Administrator | Inventory Manager | Sales Staff | Viewer |
| :--- | :---: | :---: | :---: | :---: |
| Dashboard & Analytics | Full | Inventory + Ops | Sales Summary | Read-Only |
| Products (View) | Yes | Yes | Active Only | Yes |
| Products (Create / Edit / Archive) | Yes | Yes | No | No |
| Categories & Suppliers | Full | Full | View Only | View Only |
| Purchases (Create / Receive / Cancel) | Yes | Yes | No | No |
| Stock Adjustments (Damaged / Lost / Recount) | Yes | Yes | No | No |
| Sales / POS & Receipts | Yes | View Only | Create + View | View Only |
| Refunds & Returns | Yes | No | Authorized Only | No |
| Reports & CSV/PDF Exports | All | Inventory & Purchase | Sales (Own/Daily) | Authorized Read |
| Users, Settings & Audit Logs | Full | No | No | No |

---

## 4. Phased Implementation Plan

### Phase 1: Foundation *(Current Phase)*
- Laravel 11 + PHP 8.3+ project bootstrap, PostgreSQL configuration, `.env.example`.
- Core migrations: `roles`, `permissions`, `role_permission`, `users`, `business_settings`, `audit_logs`.
- Authentication (login, password reset, active-user check middleware) & RBAC Policies/Gates.
- Responsive SaaS App Shell: persistent sidebar (`Dashboard`, `Products`, `Categories`, `Inventory`, `Purchases`, `Sales`, `Suppliers`, `Reports`, `Users`, `Settings`), top utility bar with role badge & low-stock notification bell, mobile drawer.
- Seeders for the 4 roles, default permissions, business settings (`₦` NGN), and demo accounts.

### Phase 2: Inventory Core
- Migrations & models: `categories`, `suppliers`, `products`, `inventory_movements`, `stock_adjustments`.
- Category CRUD with deletion guard when products exist.
- Product catalog with SKU uniqueness, search/filter/sort/pagination, and read-only stock field on edit.
- `InventoryService` for atomic stock adjustments with mandatory reason and immutable movement ledger.

### Phase 3: Business Operations
- Migrations & models: `purchases`, `purchase_items`, `sales`, `sale_items`, `payments`, `refunds`, `refund_items`.
- Purchase workflow (`Draft` -> `Ordered` -> `Received` -> `Cancelled`) with idempotent stock increment on receipt.
- Fast POS / Sales interface (search/barcode, cart, server-side totals, payment method, stock lock validation, printable PDF receipt).
- Refund workflow creating restock `inventory_movements` without deleting original sales.

### Phase 4: Monitoring & Reporting
- Live database-driven Dashboard KPIs & Chart.js visualizations (sales/purchase trends, inventory valuation, top products, category distribution).
- Laravel Notifications for low-stock & out-of-stock alerts (in-app + configurable email).
- Date-filtered Sales, Inventory, Purchase, and Gross Profit (COGS-based) reports with CSV & PDF exports.

### Phase 5: Production Readiness
- Pest/PHPUnit test suite covering RBAC, duplicate SKU prevention, concurrent stock deductions, purchase idempotency, refunds, and profit math.
- Security audit, N+1 query optimization, deployment guide, and README.
