import React, { useCallback, useEffect, useState } from 'react';
import { SlidersHorizontal } from 'lucide-react';
import { Modal } from '../components/ui/Modal.tsx';
import { EmptyState, StatusTag } from '../components/ui/StatusTag.tsx';
import { useAuth } from '../context/AuthContext.tsx';
import { ApiError, apiRequest } from '../lib/api.ts';
import { formatDateTime, formatNumber } from '../shared/calculations.ts';
import type { AdjustmentType, InventoryMovement, Product } from '../shared/types.ts';

export function InventoryPage() {
  const { can, refreshNotifications } = useAuth();
  const [movements, setMovements] = useState<InventoryMovement[]>([]);
  const [products, setProducts] = useState<Product[]>([]);
  const [typeFilter, setTypeFilter] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [modalOpen, setModalOpen] = useState(false);
  const [productId, setProductId] = useState('');
  const [adjType, setAdjType] = useState<AdjustmentType>('recount');
  const [qtyChange, setQtyChange] = useState('');
  const [reason, setReason] = useState('');
  const [formError, setFormError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const loadData = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const qs = typeFilter ? `?type=${encodeURIComponent(typeFilter)}` : '';
      const [movRes, prodRes] = await Promise.all([
        apiRequest<{ movements: InventoryMovement[] }>(`/api/inventory/movements${qs}`),
        apiRequest<{ products: Product[] }>('/api/products'),
      ]);
      setMovements(movRes.movements);
      setProducts(prodRes.products);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load inventory movements.');
    } finally {
      setLoading(false);
    }
  }, [typeFilter]);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  const openAdjust = () => {
    setProductId(products[0] ? String(products[0].id) : '');
    setAdjType('recount');
    setQtyChange('');
    setReason('');
    setFormError(null);
    setModalOpen(true);
  };

  const handleAdjust = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);
    setSaving(true);
    try {
      await apiRequest('/api/inventory/adjust', {
        method: 'POST',
        body: JSON.stringify({
          product_id: Number(productId),
          adjustment_type: adjType,
          quantity_change: Number(qtyChange),
          reason,
        }),
      });
      setModalOpen(false);
      await Promise.all([loadData(), refreshNotifications()]);
    } catch (err) {
      setFormError(err instanceof ApiError ? err.message : 'Unable to adjust stock.');
    } finally {
      setSaving(false);
    }
  };

  const selectedProduct = products.find((p) => String(p.id) === productId);

  return (
    <div className="space-y-5">
      <div className="flex flex-col gap-3 rounded-xl border border-[#D9E5E2] bg-white p-4 sm:flex-row sm:items-center sm:justify-between dark:border-[#3E4947] dark:bg-[#181C1C]">
        <div className="flex flex-wrap items-center gap-3">
          <div>
            <h2 className="font-display text-base font-semibold text-[#181C1C] dark:text-[#E0E3E1]">
              Immutable Stock Movement Ledger
            </h2>
            <p className="text-xs text-[#6E7977] dark:text-[#889391]">
              Every opening balance, receipt, sale, return, and manual adjustment is permanently recorded.
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <select
            value={typeFilter}
            onChange={(e) => setTypeFilter(e.target.value)}
            aria-label="Filter movement type"
            className="rounded-lg border border-[#BDC9C6] bg-white px-3 py-2 text-sm text-[#181C1C] outline-none focus:border-[#005C55] dark:border-[#3E4947] dark:bg-[#1C2020] dark:text-[#E0E3E1]"
          >
            <option value="">All Movement Types</option>
            <option value="opening_stock">Opening Stock</option>
            <option value="purchase_received">Purchase Received</option>
            <option value="sale_deduction">Sale Deduction</option>
            <option value="customer_return">Customer Return</option>
            <option value="damaged">Damaged</option>
            <option value="lost">Lost</option>
            <option value="manual_adjustment">Manual Recount</option>
          </select>

          {can('stock.adjust') && (
            <button
              type="button"
              onClick={openAdjust}
              className="inline-flex shrink-0 items-center gap-1.5 rounded-lg bg-[#005C55] px-4 py-2 text-sm font-medium text-white whitespace-nowrap hover:bg-[#0F766E] dark:bg-[#80D5CB] dark:text-[#003733]"
            >
              <SlidersHorizontal className="h-4 w-4" />
              <span>Adjust Stock</span>
            </button>
          )}
        </div>
      </div>

      {error && (
        <div role="alert" className="rounded-xl border border-[#BA1A1A]/30 bg-[#FFDAD6] px-4 py-3 text-xs text-[#93000A]">
          {error}
        </div>
      )}

      {loading ? (
        <div className="h-64 animate-pulse rounded-xl border border-[#D9E5E2] bg-white dark:border-[#3E4947] dark:bg-[#181C1C]" />
      ) : movements.length === 0 ? (
        <EmptyState
          title="No inventory movements recorded"
          description="Movements appear automatically whenever stock is purchased, sold, returned, or adjusted."
        />
      ) : (
        <div className="overflow-hidden rounded-xl border border-[#D9E5E2] bg-white dark:border-[#3E4947] dark:bg-[#181C1C]">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs sm:text-sm">
              <thead className="border-b border-[#D9E5E2] bg-[#F1F4F3] text-xs font-medium text-[#3E4947] dark:border-[#3E4947] dark:bg-[#1C2020] dark:text-[#BDC9C6]">
                <tr>
                  <th className="px-4 py-3">Date & User</th>
                  <th className="px-4 py-3">Product</th>
                  <th className="px-4 py-3">Movement Type</th>
                  <th className="px-4 py-3 text-right">Prev</th>
                  <th className="px-4 py-3 text-right">Delta</th>
                  <th className="px-4 py-3 text-right">New Qty</th>
                  <th className="px-4 py-3">Reason / Reference</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#EBEFED] dark:divide-[#262B2A]">
                {movements.map((m) => {
                  const isPositive = m.quantity > 0;
                  return (
                    <tr key={m.id} className="hover:bg-[#F7FAF8] dark:hover:bg-[#1C2020]">
                      <td className="px-4 py-3 text-xs">
                        <div className="tabular-nums text-[#181C1C] dark:text-[#E0E3E1]">
                          {formatDateTime(m.created_at)}
                        </div>
                        <div className="text-[#6E7977]">{m.user_name}</div>
                      </td>
                      <td className="px-4 py-3">
                        <div className="text-xs font-medium text-[#181C1C] dark:text-[#E0E3E1]">
                          {m.product_name}
                        </div>
                        <div className="font-mono text-[11px] text-[#6E7977]">{m.product_sku}</div>
                      </td>
                      <td className="px-4 py-3">
                        <StatusTag
                          tone={
                            m.movement_type === 'damaged' || m.movement_type === 'lost'
                              ? 'error'
                              : m.movement_type === 'purchase_received' || m.movement_type === 'customer_return'
                                ? 'success'
                                : 'neutral'
                          }
                          label={m.movement_type.replace(/_/g, ' ')}
                        />
                      </td>
                      <td className="px-4 py-3 text-right font-mono text-xs text-[#6E7977] tabular-nums">
                        {formatNumber(m.previous_quantity)}
                      </td>
                      <td
                        className={`px-4 py-3 text-right font-mono text-xs font-semibold tabular-nums ${
                          isPositive
                            ? 'text-[#15803D] dark:text-[#86EFAC]'
                            : 'text-[#BA1A1A] dark:text-[#FFB4AB]'
                        }`}
                      >
                        {isPositive ? `+${formatNumber(m.quantity)}` : formatNumber(m.quantity)}
                      </td>
                      <td className="px-4 py-3 text-right font-mono text-xs font-semibold tabular-nums">
                        {formatNumber(m.new_quantity)}
                      </td>
                      <td className="px-4 py-3 text-xs text-[#3E4947] dark:text-[#BDC9C6]">
                        {m.reason || '—'}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}

      <Modal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        title="Record Stock Adjustment"
        subtitle="Adjustments update stock atomically and require an audit reason."
      >
        <form onSubmit={handleAdjust} className="space-y-4">
          {formError && (
            <div role="alert" className="rounded-lg border border-[#BA1A1A]/30 bg-[#FFDAD6] px-3 py-2 text-xs text-[#93000A]">
              {formError}
            </div>
          )}

          <div>
            <label htmlFor="adj-prod" className="block text-xs font-medium text-[#3E4947] dark:text-[#BDC9C6]">
              Product
            </label>
            <select
              id="adj-prod"
              required
              value={productId}
              onChange={(e) => setProductId(e.target.value)}
              className="mt-1 w-full rounded-lg border border-[#BDC9C6] bg-white px-3 py-2 text-sm outline-none focus:border-[#005C55] dark:border-[#3E4947] dark:bg-[#1C2020]"
            >
              {products.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name} ({p.sku}) — Current: {p.stock_quantity} {p.unit}
                </option>
              ))}
            </select>
            {selectedProduct && (
              <div className="mt-1 text-xs text-[#6E7977] tabular-nums">
                Current on-hand stock: {selectedProduct.stock_quantity} {selectedProduct.unit}
              </div>
            )}
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <label htmlFor="adj-type" className="block text-xs font-medium text-[#3E4947] dark:text-[#BDC9C6]">
                Adjustment Type
              </label>
              <select
                id="adj-type"
                value={adjType}
                onChange={(e) => setAdjType(e.target.value as AdjustmentType)}
                className="mt-1 w-full rounded-lg border border-[#BDC9C6] bg-white px-3 py-2 text-sm outline-none focus:border-[#005C55] dark:border-[#3E4947] dark:bg-[#1C2020]"
              >
                <option value="recount">Physical Recount (+/-)</option>
                <option value="damaged">Damaged Goods (-)</option>
                <option value="lost">Lost / Shrinkage (-)</option>
                <option value="opening_stock">Opening Stock (+)</option>
              </select>
            </div>

            <div>
              <label htmlFor="adj-qty" className="block text-xs font-medium text-[#3E4947] dark:text-[#BDC9C6]">
                Quantity Change
              </label>
              <input
                id="adj-qty"
                type="number"
                step="0.001"
                required
                value={qtyChange}
                onChange={(e) => setQtyChange(e.target.value)}
                placeholder="e.g. -2 or 5"
                className="mt-1 w-full rounded-lg border border-[#BDC9C6] bg-white px-3 py-2 font-mono text-sm tabular-nums outline-none focus:border-[#005C55] dark:border-[#3E4947] dark:bg-[#1C2020]"
              />
            </div>
          </div>

          <div>
            <label htmlFor="adj-reason" className="block text-xs font-medium text-[#3E4947] dark:text-[#BDC9C6]">
              Reason (Required)
            </label>
            <textarea
              id="adj-reason"
              rows={3}
              required
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              placeholder="Explain the physical count variance, damage, or shrinkage cause..."
              className="mt-1 w-full rounded-lg border border-[#BDC9C6] bg-white px-3 py-2 text-sm outline-none focus:border-[#005C55] dark:border-[#3E4947] dark:bg-[#1C2020]"
            />
          </div>

          <div className="flex justify-end gap-3 pt-2">
            <button
              type="button"
              onClick={() => setModalOpen(false)}
              className="rounded-lg border border-[#BDC9C6] px-4 py-2 text-sm font-medium text-[#3E4947]"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={saving}
              className="rounded-lg bg-[#005C55] px-4 py-2 text-sm font-medium text-white hover:bg-[#0F766E] dark:bg-[#80D5CB] dark:text-[#003733]"
            >
              {saving ? 'Recording...' : 'Apply Adjustment'}
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
