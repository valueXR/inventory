import type { StockHealth } from './types.ts';

export function roundMoney(value: number): number {
  if (!Number.isFinite(value)) return 0;
  const normalized = Number(value.toFixed(6));
  return Math.round(normalized * 100) / 100;
}

export function roundQty(value: number): number {
  return Math.round((value + Number.EPSILON) * 1000) / 1000;
}

export function calculateLineTotal(quantity: number, unitAmount: number): number {
  if (!Number.isFinite(quantity) || !Number.isFinite(unitAmount)) return 0;
  return roundMoney(quantity * unitAmount);
}

export interface SaleCalculationInputItem {
  quantity: number;
  unitPrice: number;
}

export interface SaleCalculationResult {
  subtotal: number;
  discountAmount: number;
  taxAmount: number;
  totalAmount: number;
}

export function calculateSaleTotals(
  items: SaleCalculationInputItem[],
  requestedDiscount: number,
  taxEnabled: boolean,
  taxRatePercent: number
): SaleCalculationResult {
  const subtotal = roundMoney(
    items.reduce((sum, item) => sum + calculateLineTotal(item.quantity, item.unitPrice), 0)
  );
  const clampedDiscount = roundMoney(Math.max(0, Math.min(requestedDiscount || 0, subtotal)));
  const taxableBase = roundMoney(Math.max(0, subtotal - clampedDiscount));
  const taxAmount = taxEnabled && taxRatePercent > 0
    ? roundMoney(taxableBase * (taxRatePercent / 100))
    : 0;
  const totalAmount = roundMoney(taxableBase + taxAmount);

  return {
    subtotal,
    discountAmount: clampedDiscount,
    taxAmount,
    totalAmount,
  };
}

export interface PurchaseCalculationInputItem {
  quantity: number;
  unitCost: number;
}

export interface PurchaseCalculationResult {
  subtotal: number;
  additionalCosts: number;
  discountAmount: number;
  totalAmount: number;
}

export function calculatePurchaseTotals(
  items: PurchaseCalculationInputItem[],
  additionalCosts: number,
  discountAmount: number
): PurchaseCalculationResult {
  const subtotal = roundMoney(
    items.reduce((sum, item) => sum + calculateLineTotal(item.quantity, item.unitCost), 0)
  );
  const safeAdditional = roundMoney(Math.max(0, additionalCosts || 0));
  const maxDiscount = roundMoney(subtotal + safeAdditional);
  const safeDiscount = roundMoney(Math.max(0, Math.min(discountAmount || 0, maxDiscount)));
  const totalAmount = roundMoney(subtotal + safeAdditional - safeDiscount);

  return {
    subtotal,
    additionalCosts: safeAdditional,
    discountAmount: safeDiscount,
    totalAmount,
  };
}

export interface ProfitSummaryInputItem {
  quantity: number;
  lineTotal: number;
  unitCostSnapshot: number;
}

export interface ProfitSummaryResult {
  grossRevenue: number;
  totalRefunds: number;
  netRevenue: number;
  cogs: number;
  grossProfit: number;
  marginPercent: number;
}

export function calculateGrossProfit(
  saleItems: ProfitSummaryInputItem[],
  totalRefundAmount: number,
  refundedCogsAmount = 0
): ProfitSummaryResult {
  const grossRevenue = roundMoney(saleItems.reduce((sum, item) => sum + item.lineTotal, 0));
  const rawCogs = roundMoney(
    saleItems.reduce((sum, item) => sum + roundMoney(item.quantity * item.unitCostSnapshot), 0)
  );
  const safeRefunds = roundMoney(Math.max(0, totalRefundAmount));
  const netRevenue = roundMoney(Math.max(0, grossRevenue - safeRefunds));
  const netCogs = roundMoney(Math.max(0, rawCogs - Math.max(0, refundedCogsAmount)));
  const grossProfit = roundMoney(netRevenue - netCogs);
  const marginPercent = netRevenue > 0 ? roundMoney((grossProfit / netRevenue) * 100) : 0;

  return {
    grossRevenue,
    totalRefunds: safeRefunds,
    netRevenue,
    cogs: netCogs,
    grossProfit,
    marginPercent,
  };
}

export function computeStockStatus(stockQuantity: number, minStockThreshold: number): StockHealth {
  if (stockQuantity <= 0) return 'out_of_stock';
  if (stockQuantity <= minStockThreshold) return 'low_stock';
  return 'in_stock';
}

export function formatCurrency(amount: number, symbol = '₦'): string {
  const safe = Number.isFinite(amount) ? amount : 0;
  const formatted = new Intl.NumberFormat('en-NG', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(Math.abs(safe));
  return `${safe < 0 ? '-' : ''}${symbol}${formatted}`;
}

export function formatNumber(value: number, maxFractionDigits = 2): string {
  const safe = Number.isFinite(value) ? value : 0;
  return new Intl.NumberFormat('en-NG', {
    minimumFractionDigits: 0,
    maximumFractionDigits: maxFractionDigits,
  }).format(safe);
}

const MONTHS_SHORT = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

export function formatDate(isoOrDate: string | null | undefined): string {
  if (!isoOrDate) return '—';
  const d = new Date(isoOrDate);
  if (Number.isNaN(d.getTime())) return isoOrDate;
  const day = String(d.getDate()).padStart(2, '0');
  const month = MONTHS_SHORT[d.getMonth()];
  const year = d.getFullYear();
  return `${day} ${month} ${year}`;
}

export function formatDateTime(isoOrDate: string | null | undefined): string {
  if (!isoOrDate) return '—';
  const d = new Date(isoOrDate);
  if (Number.isNaN(d.getTime())) return isoOrDate;
  const day = String(d.getDate()).padStart(2, '0');
  const month = MONTHS_SHORT[d.getMonth()];
  const year = d.getFullYear();
  const hours = String(d.getHours()).padStart(2, '0');
  const mins = String(d.getMinutes()).padStart(2, '0');
  return `${day} ${month} ${year}, ${hours}:${mins}`;
}

export function slugify(text: string): string {
  return text
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
}
