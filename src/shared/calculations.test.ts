import test from 'node:test';
import assert from 'node:assert/strict';
import {
  calculateGrossProfit,
  calculateLineTotal,
  calculatePurchaseTotals,
  calculateSaleTotals,
  computeStockStatus,
  formatCurrency,
  formatDate,
} from './calculations.ts';

test('calculateLineTotal rounds accurately to 2 decimal places', () => {
  assert.equal(calculateLineTotal(3, 1250.5), 3751.5);
  assert.equal(calculateLineTotal(1.5, 99.99), 149.99);
});

test('calculateSaleTotals computes subtotal, clamped discount, VAT, and grand total', () => {
  const result = calculateSaleTotals(
    [
      { quantity: 2, unitPrice: 5000 },
      { quantity: 1, unitPrice: 2500 },
    ],
    500,
    true,
    7.5
  );

  assert.equal(result.subtotal, 12500);
  assert.equal(result.discountAmount, 500);
  // 12000 * 7.5% = 900
  assert.equal(result.taxAmount, 900);
  assert.equal(result.totalAmount, 12900);
});

test('calculateSaleTotals clamps discount at subtotal and skips tax when disabled', () => {
  const result = calculateSaleTotals([{ quantity: 1, unitPrice: 1000 }], 5000, false, 7.5);
  assert.equal(result.subtotal, 1000);
  assert.equal(result.discountAmount, 1000);
  assert.equal(result.taxAmount, 0);
  assert.equal(result.totalAmount, 0);
});

test('calculatePurchaseTotals accounts for additional costs and discount', () => {
  const result = calculatePurchaseTotals(
    [
      { quantity: 10, unitCost: 3200 },
      { quantity: 5, unitCost: 1400 },
    ],
    2500,
    1000
  );
  assert.equal(result.subtotal, 39000);
  assert.equal(result.additionalCosts, 2500);
  assert.equal(result.discountAmount, 1000);
  assert.equal(result.totalAmount, 40500);
});

test('calculateGrossProfit computes COGS-based profit rather than raw revenue', () => {
  const profit = calculateGrossProfit(
    [
      { quantity: 4, lineTotal: 40000, unitCostSnapshot: 6500 }, // COGS 26000
      { quantity: 2, lineTotal: 15000, unitCostSnapshot: 5000 }, // COGS 10000
    ],
    5000,
    2500
  );

  assert.equal(profit.grossRevenue, 55000);
  assert.equal(profit.totalRefunds, 5000);
  assert.equal(profit.netRevenue, 50000);
  assert.equal(profit.cogs, 33500);
  assert.equal(profit.grossProfit, 16500);
  assert.equal(profit.marginPercent, 33);
});

test('computeStockStatus detects out of stock, low stock, and healthy stock', () => {
  assert.equal(computeStockStatus(0, 5), 'out_of_stock');
  assert.equal(computeStockStatus(5, 5), 'low_stock');
  assert.equal(computeStockStatus(6, 5), 'in_stock');
});

test('formatCurrency and formatDate follow LedgerStock design system defaults', () => {
  assert.equal(formatCurrency(1450200, '₦'), '₦1,450,200.00');
  assert.equal(formatCurrency(-500, '₦'), '-₦500.00');
  assert.equal(formatDate('2026-12-02T09:30:00Z').endsWith('2026'), true);
});
