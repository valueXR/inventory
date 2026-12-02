export type RoleName = 'admin' | 'inventory_manager' | 'sales_staff' | 'viewer';

export type PermissionName =
  | 'dashboard.view'
  | 'products.view'
  | 'products.create'
  | 'products.edit'
  | 'products.archive'
  | 'categories.view'
  | 'categories.manage'
  | 'suppliers.view'
  | 'suppliers.manage'
  | 'purchases.view'
  | 'purchases.manage'
  | 'inventory.view'
  | 'stock.adjust'
  | 'sales.view'
  | 'sales.create'
  | 'sales.refund'
  | 'reports.view'
  | 'reports.inventory'
  | 'reports.sales'
  | 'reports.profit'
  | 'users.manage'
  | 'settings.manage'
  | 'audit.view';

export type NavSection =
  | 'dashboard'
  | 'products'
  | 'categories'
  | 'inventory'
  | 'purchases'
  | 'sales'
  | 'suppliers'
  | 'reports'
  | 'users'
  | 'settings';

export type ProductStatus = 'active' | 'inactive';
export type StockHealth = 'in_stock' | 'low_stock' | 'out_of_stock';
export type PurchaseStatus = 'draft' | 'ordered' | 'received' | 'cancelled';
export type PurchasePaymentStatus = 'unpaid' | 'partial' | 'paid';
export type SaleStatus = 'completed' | 'pending' | 'cancelled' | 'refunded';
export type PaymentMethod = 'cash' | 'bank_transfer' | 'pos' | 'other';
export type MovementType =
  | 'opening_stock'
  | 'purchase_received'
  | 'sale_deduction'
  | 'customer_return'
  | 'damaged'
  | 'lost'
  | 'manual_adjustment';
export type AdjustmentType = 'damaged' | 'lost' | 'recount' | 'opening_stock';

export interface Role {
  id: number;
  name: RoleName;
  label: string;
  description: string;
}

export interface User {
  id: number;
  role_id: number;
  role_name: RoleName;
  role_label: string;
  name: string;
  email: string;
  is_active: boolean;
  last_login_at: string | null;
  created_at: string;
}

export interface Category {
  id: number;
  name: string;
  slug: string;
  description: string;
  product_count?: number;
  created_at: string;
}

export interface Supplier {
  id: number;
  business_name: string;
  contact_person: string;
  phone: string;
  email: string;
  address: string;
  notes: string;
  is_active: boolean;
  created_at: string;
}

export interface Product {
  id: number;
  category_id: number;
  category_name?: string;
  supplier_id: number | null;
  supplier_name?: string | null;
  name: string;
  sku: string;
  barcode: string | null;
  description: string;
  brand: string;
  cost_price: number;
  selling_price: number;
  stock_quantity: number;
  min_stock_threshold: number;
  unit: string;
  status: ProductStatus;
  created_at: string;
  updated_at: string;
}

export interface PurchaseItem {
  id: number;
  purchase_id: number;
  product_id: number;
  product_name?: string;
  product_sku?: string;
  quantity: number;
  unit_cost: number;
  line_total: number;
}

export interface Purchase {
  id: number;
  reference_number: string;
  supplier_id: number;
  supplier_name?: string;
  created_by: number;
  created_by_name?: string;
  received_by: number | null;
  received_by_name?: string | null;
  purchase_date: string;
  status: PurchaseStatus;
  subtotal: number;
  additional_costs: number;
  discount_amount: number;
  total_amount: number;
  payment_status: PurchasePaymentStatus;
  notes: string;
  received_at: string | null;
  created_at: string;
  items?: PurchaseItem[];
}

export interface SaleItem {
  id: number;
  sale_id: number;
  product_id: number;
  product_name?: string;
  product_sku?: string;
  quantity: number;
  unit_price: number;
  unit_cost_snapshot: number;
  line_total: number;
  refunded_quantity?: number;
}

export interface Payment {
  id: number;
  sale_id: number;
  payment_method: PaymentMethod;
  amount: number;
  reference: string | null;
  paid_at: string;
  recorded_by: number;
}

export interface RefundItem {
  id: number;
  refund_id: number;
  sale_item_id: number;
  product_id: number;
  product_name?: string;
  quantity: number;
  refund_amount: number;
  restock: boolean;
}

export interface Refund {
  id: number;
  sale_id: number;
  processed_by: number;
  processed_by_name?: string;
  refund_number: string;
  total_refund_amount: number;
  reason: string;
  refunded_at: string;
  items?: RefundItem[];
}

export interface Sale {
  id: number;
  receipt_number: string;
  cashier_id: number;
  cashier_name?: string;
  customer_name: string | null;
  status: SaleStatus;
  subtotal: number;
  discount_amount: number;
  tax_amount: number;
  total_amount: number;
  notes: string;
  sold_at: string;
  items?: SaleItem[];
  payments?: Payment[];
  refunds?: Refund[];
}

export interface InventoryMovement {
  id: number;
  product_id: number;
  product_name?: string;
  product_sku?: string;
  user_id: number;
  user_name?: string;
  movement_type: MovementType;
  quantity: number;
  previous_quantity: number;
  new_quantity: number;
  reason: string;
  reference_type: string | null;
  reference_id: number | null;
  created_at: string;
}

export interface AppNotification {
  id: string;
  type: 'low_stock' | 'out_of_stock';
  product_id: number;
  product_name: string;
  sku: string;
  stock_quantity: number;
  min_stock_threshold: number;
  message: string;
  read_at: string | null;
  created_at: string;
}

export interface AuditLog {
  id: number;
  user_id: number | null;
  user_name?: string | null;
  action: string;
  auditable_type: string;
  auditable_id: number;
  old_values: Record<string, unknown> | null;
  new_values: Record<string, unknown> | null;
  ip_address: string | null;
  created_at: string;
}

export interface BusinessSettings {
  id: number;
  business_name: string;
  address: string;
  phone: string;
  email: string;
  currency_code: string;
  currency_symbol: string;
  date_format: string;
  tax_rate: number;
  tax_enabled: boolean;
  receipt_footer: string;
  low_stock_email_enabled: boolean;
  updated_at: string;
}

export interface DashboardSummary {
  kpis: {
    totalRevenue: number;
    grossProfit: number;
    inventoryValuation: number;
    lowStockCount: number;
    outOfStockCount: number;
    totalProducts: number;
    salesCount: number;
    purchasesTotal: number;
  };
  trend: Array<{
    date: string;
    label: string;
    sales: number;
    purchases: number;
  }>;
  categoryValuation: Array<{
    categoryName: string;
    productCount: number;
    totalUnits: number;
    valuation: number;
  }>;
  topProducts: Array<{
    productId: number;
    name: string;
    sku: string;
    unitsSold: number;
    revenue: number;
  }>;
  lowStockProducts: Product[];
  recentMovements: InventoryMovement[];
}
