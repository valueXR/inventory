import React, { useCallback, useEffect, useState } from 'react';
import { CheckCircle2, Eye, Plus, Trash2 } from 'lucide-react';
import { Modal } from '../components/ui/Modal.tsx';
import { EmptyState, StatusTag } from '../components/ui/StatusTag.tsx';
import { useAuth } from '../context/AuthContext.tsx';
import { ApiError, apiRequest } from '../lib/api.ts';
import { calculatePurchaseTotals, formatCurrency, formatDate, formatNumber } from '../shared/calculations.ts';
import type { Product, Purchase, PurchaseStatus, Supplier } from '../shared/types.ts';

interface DraftLine {
  product_id: string;
  quantity: string;
  unit_cost: string;
}

export function PurchasesPage() {
  const { settings, can, refreshNotifications } = useAuth();
  const currency = settings?.currency_symbol ?? '₦';

  const [purchases, setPurchases] = useState<Purchase[]>([]);
  const [suppliers, setSuppliers] = useState<Supplier[]>([]);
  const [products, setProducts] = useState<Product[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [createOpen, setCreateOpen] = useState(false);
  const [supplierId, setSupplierId] = useState('');
  const [purchaseDate, setPurchaseDate] = useState(new Date().toISOString().slice(0, 10));
  const [initialStatus, setInitialStatus] = useState<'draft' | 'ordered'>('ordered');
  const [additionalCosts, setAdditionalCosts] = useState('0');
  const [discountAmount, setDiscountAmount] = useState('0');
  const [notes, setNotes] = useState('');
  const [lines, setLines] = useState<DraftLine[]>([]);
  const [formError, setFormError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const [selectedPo, setSelectedPo] = useState<Purchase | null>(null);
  const [actionBusy, setActionBusy] = useState(false);

  const loadAll = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [poRes, supRes, prodRes] = await Promise.all([
        apiRequest<{ purchases: Purchase[] }>('/api/purchases'),
        apiRequest<{ suppliers: Supplier[] }>('/api/suppliers'),
        apiRequest<{ products: Product[] }>('/api/products'),
      ]);
      setPurchases(poRes.purchases);
      setSuppliers(supRes.suppliers);
      setProducts(prodRes.products);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load purchases.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadAll();
  }, [loadAll]);

  const openCreateModal = () => {
    const firstProd = products[0];
    setSupplierId(suppliers[0] ? String(suppliers[0].id) : '');
    setPurchaseDate(new Date().toISOString().slice(0, 10));
    setInitialStatus('ordered');
    setAdditionalCosts('0');
    setDiscountAmount('0');
    setNotes('');
    setLines(
      firstProd
        ? [{ product_id: String(firstProd.id), quantity: '5', unit_cost: String(firstProd.cost_price) }]
        : []
    );
    setFormError(null);
    setCreateOpen(true);
  };

  const addLine = () => {
    const firstProd = products[0];
    if (!firstProd) return;
    setLines((prev) => [
      ...prev,
      { product_id: String(firstProd.id), quantity: '1', unit_cost: String(firstProd.cost_price) },
    ]);
  };

  const updateLine = (idx: number, patch: Partial<DraftLine>) => {
    setLines((prev) =>
      prev.map((line, i) => {
        if (i !== idx) return line;
        const updated = { ...line, ...patch };
        if (patch.product_id) {
          const p = products.find((x) => String(x.id) === patch.product_id);
          if (p) updated.unit_cost = String(p.cost_price);
        }
        return updated;
      })
    );
  };

  const removeLine = (idx: number) => {
    setLines((prev) => prev.filter((_, i) => i !== idx));
  };

  const draftTotals = calculatePurchaseTotals(
    lines.map((l) => ({
      quantity: Number(l.quantity || 0),
      unitCost: Number(l.unit_cost || 0),
    })),
    Number(additionalCosts || 0),
    Number(discountAmount || 0)
  );

  const handleCreatePurchase = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);
    setSaving(true);
    try {
      await apiRequest('/api/purchases', {
        method: 'POST',
        body: JSON.stringify({
          supplier_id: Number(supplierId),
          purchase_date: purchaseDate,
          status: initialStatus,
          additional_costs: Number(additionalCosts || 0),
          discount_amount: Number(discountAmount || 0),
          notes,
          items: lines.map((l) => ({
            product_id: Number(l.product_id),
            quantity: Number(l.quantity),
            unit_cost: Number(l.unit_cost),
          })),
        }),
      });
      setCreateOpen(false);
      await loadAll();
    } catch (err) {
      setFormError(err instanceof ApiError ? err.message : 'Unable to create purchase order.');
    } finally {
      setSaving(false);
    }
  };

  const handleStatusChange = async (
    po: Purchase,
    nextStatus: PurchaseStatus,
    paymentStatus?: 'unpaid' | 'partial' | 'paid'
  ) => {
    setActionBusy(true);
    setError(null);
    try {
      await apiRequest(`/api/purchases/${po.id}/status`, {
        method: 'PATCH',
        body: JSON.stringify({ status: nextStatus, payment_status: paymentStatus }),
      });
      await Promise.all([loadAll(), refreshNotifications()]);
      setSelectedPo(null);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Unable to update purchase order.');
    } finally {
      setActionBusy(false);
    }
  };

  const statusTone = (status: PurchaseStatus) => {
    if (status === 'received') return 'success';
    if (status === 'ordered') return 'teal';
    if (status === 'cancelled') return 'error';
    return 'neutral';
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[#D9E5E2] bg-white p-4 dark:border-[#3E4947] dark:bg-[#181C1C]">
        <div>
          <h2 className="font-display text-base font-semibold text-[#181C1C] dark:text-[#E0E3E1]">
            Purchase Orders & Receiving
          </h2>
          <p className="text-xs text-[#6E7977] dark:text-[#889391]">
            Stock increments only when a purchase is confirmed as Received.
          </p>
        </div>
        {can('purchases.manage') && (
          <button
            type="button"
            onClick={openCreateModal}
            className="inline-flex items-center gap-1.5 rounded-lg bg-[#005C55] px-4 py-2 text-sm font-medium text-white hover:bg-[#0F766E] dark:bg-[#80D5CB] dark:text-[#003733]"
          >
            <Plus className="h-4 w-4" />
            <span>New Purchase Order</span>
          </button>
        )}
      </div>

      {error && (
        <div role="alert" className="rounded-xl border border-[#BA1A1A]/30 bg-[#FFDAD6] px-4 py-3 text-xs font-medium text-[#93000A]">
          {error}
        </div>
      )}

      {loading ? (
        <div className="h-64 animate-pulse rounded-xl border border-[#D9E5E2] bg-white dark:border-[#3E4947] dark:bg-[#181C1C]" />
      ) : purchases.length === 0 ? (
        <EmptyState
          title="No purchase orders yet"
          description="Create a purchase order to replenish stock from your suppliers."
          actionLabel={can('purchases.manage') ? 'New Purchase Order' : undefined}
          onAction={can('purchases.manage') ? openCreateModal : undefined}
        />
      ) : (
        <div className="overflow-hidden rounded-xl border border-[#D9E5E2] bg-white dark:border-[#3E4947] dark:bg-[#181C1C]">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs sm:text-sm">
              <thead className="border-b border-[#D9E5E2] bg-[#F1F4F3] text-xs font-medium text-[#3E4947] dark:border-[#3E4947] dark:bg-[#1C2020] dark:text-[#BDC9C6]">
                <tr>
                  <th className="px-4 py-3">Reference</th>
                  <th className="px-4 py-3">Supplier</th>
                  <th className="px-4 py-3">Date</th>
                  <th className="px-4 py-3">Status</th>
                  <th className="px-4 py-3">Payment</th>
                  <th className="px-4 py-3 text-right">Total</th>
                  <th className="px-4 py-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#EBEFED] dark:divide-[#262B2A]">
                {purchases.map((po) => (
                  <tr key={po.id} className="hover:bg-[#F7FAF8] dark:hover:bg-[#1C2020]">
                    <td className="px-4 py-3 font-mono text-xs font-semibold text-[#181C1C] dark:text-[#E0E3E1]">
                      {po.reference_number}
                    </td>
                    <td className="px-4 py-3 text-xs">
                      <div className="font-medium">{po.supplier_name}</div>
                      <div className="text-[#6E7977]">{po.items?.length ?? 0} line items</div>
                    </td>
                    <td className="px-4 py-3 text-xs tabular-nums text-[#3E4947] dark:text-[#BDC9C6]">
                      {formatDate(po.purchase_date)}
                    </td>
                    <td className="px-4 py-3">
                      <StatusTag withIcon tone={statusTone(po.status)} label={po.status} />
                    </td>
                    <td className="px-4 py-3">
                      <StatusTag
                        tone={
                          po.payment_status === 'paid'
                            ? 'success'
                            : po.payment_status === 'partial'
                              ? 'warning'
                              : 'neutral'
                        }
                        label={po.payment_status}
                      />
                    </td>
                    <td className="px-4 py-3 text-right font-mono text-xs font-semibold tabular-nums">
                      {formatCurrency(po.total_amount, currency)}
                    </td>
                    <td className="px-4 py-3 text-right">
                      <div className="inline-flex items-center gap-1.5">
                        {can('purchases.manage') && (po.status === 'draft' || po.status === 'ordered') && (
                          <button
                            type="button"
                            disabled={actionBusy}
                            onClick={() => void handleStatusChange(po, 'received', 'paid')}
                            className="inline-flex items-center gap-1 rounded bg-[#005C55] px-2.5 py-1 text-xs font-medium text-white hover:bg-[#0F766E] dark:bg-[#80D5CB] dark:text-[#003733]"
                          >
                            <CheckCircle2 className="h-3.5 w-3.5" />
                            <span>Receive</span>
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => setSelectedPo(po)}
                          aria-label={`Inspect ${po.reference_number}`}
                          className="rounded p-1.5 text-[#3E4947] hover:bg-[#EBEFED] dark:text-[#BDC9C6] dark:hover:bg-[#262B2A]"
                        >
                          <Eye className="h-4 w-4" />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* New Purchase Builder Modal */}
      <Modal
        open={createOpen}
        onClose={() => setCreateOpen(false)}
        title="New Purchase Order"
        subtitle="Draft and Ordered POs do not alter stock until marked as Received."
        size="xl"
      >
        <form onSubmit={handleCreatePurchase} className="space-y-4">
          {formError && (
            <div role="alert" className="rounded-lg border border-[#BA1A1A]/30 bg-[#FFDAD6] px-3 py-2 text-xs text-[#93000A]">
              {formError}
            </div>
          )}

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
            <div>
              <label htmlFor="po-sup" className="block text-xs font-medium text-[#3E4947] dark:text-[#BDC9C6]">
                Supplier
              </label>
              <select
                id="po-sup"
                required
                value={supplierId}
                onChange={(e) => setSupplierId(e.target.value)}
                className="mt-1 w-full rounded-lg border border-[#BDC9C6] bg-white px-3 py-2 text-sm outline-none focus:border-[#005C55] dark:border-[#3E4947] dark:bg-[#1C2020]"
              >
                {suppliers.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.business_name}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label htmlFor="po-date" className="block text-xs font-medium text-[#3E4947] dark:text-[#BDC9C6]">
                Order Date
              </label>
              <input
                id="po-date"
                type="date"
                required
                value={purchaseDate}
                onChange={(e) => setPurchaseDate(e.target.value)}
                className="mt-1 w-full rounded-lg border border-[#BDC9C6] bg-white px-3 py-2 text-sm outline-none focus:border-[#005C55] dark:border-[#3E4947] dark:bg-[#1C2020]"
              />
            </div>
            <div>
              <label htmlFor="po-status" className="block text-xs font-medium text-[#3E4947] dark:text-[#BDC9C6]">
                Initial Stage
              </label>
              <select
                id="po-status"
                value={initialStatus}
                onChange={(e) => setInitialStatus(e.target.value as 'draft' | 'ordered')}
                className="mt-1 w-full rounded-lg border border-[#BDC9C6] bg-white px-3 py-2 text-sm outline-none focus:border-[#005C55] dark:border-[#3E4947] dark:bg-[#1C2020]"
              >
                <option value="draft">Draft</option>
                <option value="ordered">Ordered</option>
              </select>
            </div>
          </div>

          {/* Line Items */}
          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold text-[#181C1C] dark:text-[#E0E3E1]">Line Items</span>
              <button
                type="button"
                onClick={addLine}
                className="inline-flex items-center gap-1 text-xs font-medium text-[#005C55] hover:underline dark:text-[#80D5CB]"
              >
                <Plus className="h-3.5 w-3.5" />
                <span>Add item</span>
              </button>
            </div>
            <div className="space-y-2">
              {lines.map((line, idx) => (
                <div key={idx} className="grid grid-cols-12 items-center gap-2">
                  <div className="col-span-6">
                    <select
                      aria-label={`Line ${idx + 1} product`}
                      value={line.product_id}
                      onChange={(e) => updateLine(idx, { product_id: e.target.value })}
                      className="w-full rounded-lg border border-[#BDC9C6] bg-white px-2.5 py-2 text-xs outline-none dark:border-[#3E4947] dark:bg-[#1C2020]"
                    >
                      {products.map((p) => (
                        <option key={p.id} value={p.id}>
                          {p.name} ({p.sku})
                        </option>
                      ))}
                    </select>
                  </div>
                  <div className="col-span-2">
                    <input
                      type="number"
                      min="0.001"
                      step="0.001"
                      aria-label={`Line ${idx + 1} quantity`}
                      value={line.quantity}
                      onChange={(e) => updateLine(idx, { quantity: e.target.value })}
                      placeholder="Qty"
                      className="w-full rounded-lg border border-[#BDC9C6] bg-white px-2.5 py-2 font-mono text-xs tabular-nums outline-none dark:border-[#3E4947] dark:bg-[#1C2020]"
                    />
                  </div>
                  <div className="col-span-3">
                    <input
                      type="number"
                      min="0"
                      step="0.01"
                      aria-label={`Line ${idx + 1} unit cost`}
                      value={line.unit_cost}
                      onChange={(e) => updateLine(idx, { unit_cost: e.target.value })}
                      placeholder="Unit Cost"
                      className="w-full rounded-lg border border-[#BDC9C6] bg-white px-2.5 py-2 font-mono text-xs tabular-nums outline-none dark:border-[#3E4947] dark:bg-[#1C2020]"
                    />
                  </div>
                  <div className="col-span-1 text-right">
                    {lines.length > 1 && (
                      <button
                        type="button"
                        onClick={() => removeLine(idx)}
                        aria-label={`Remove line ${idx + 1}`}
                        className="rounded p-1.5 text-[#6E7977] hover:bg-[#FFDAD6] hover:text-[#93000A]"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    )}
                  </div>
                </div>
              ))}
            </div>
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
            <div>
              <label htmlFor="po-ship" className="block text-xs font-medium text-[#3E4947] dark:text-[#BDC9C6]">
                Shipping / Additional Costs ({currency})
              </label>
              <input
                id="po-ship"
                type="number"
                min="0"
                step="0.01"
                value={additionalCosts}
                onChange={(e) => setAdditionalCosts(e.target.value)}
                className="mt-1 w-full rounded-lg border border-[#BDC9C6] bg-white px-3 py-2 font-mono text-sm tabular-nums outline-none dark:border-[#3E4947] dark:bg-[#1C2020]"
              />
            </div>
            <div>
              <label htmlFor="po-disc" className="block text-xs font-medium text-[#3E4947] dark:text-[#BDC9C6]">
                Supplier Discount ({currency})
              </label>
              <input
                id="po-disc"
                type="number"
                min="0"
                step="0.01"
                value={discountAmount}
                onChange={(e) => setDiscountAmount(e.target.value)}
                className="mt-1 w-full rounded-lg border border-[#BDC9C6] bg-white px-3 py-2 font-mono text-sm tabular-nums outline-none dark:border-[#3E4947] dark:bg-[#1C2020]"
              />
            </div>
            <div className="flex flex-col justify-end rounded-lg bg-[#F1F4F3] px-4 py-2 dark:bg-[#1C2020]">
              <span className="text-[11px] text-[#6E7977]">Calculated Order Total</span>
              <span className="font-mono text-base font-bold text-[#005C55] tabular-nums dark:text-[#80D5CB]">
                {formatCurrency(draftTotals.totalAmount, currency)}
              </span>
            </div>
          </div>

          <div>
            <label htmlFor="po-notes" className="block text-xs font-medium text-[#3E4947] dark:text-[#BDC9C6]">
              Notes
            </label>
            <input
              id="po-notes"
              type="text"
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              className="mt-1 w-full rounded-lg border border-[#BDC9C6] bg-white px-3 py-2 text-sm outline-none dark:border-[#3E4947] dark:bg-[#1C2020]"
            />
          </div>

          <div className="flex justify-end gap-3 border-t border-[#EBEFED] pt-4 dark:border-[#262B2A]">
            <button
              type="button"
              onClick={() => setCreateOpen(false)}
              className="rounded-lg border border-[#BDC9C6] px-4 py-2 text-sm font-medium text-[#3E4947]"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={saving || lines.length === 0}
              className="rounded-lg bg-[#005C55] px-4 py-2 text-sm font-medium text-white hover:bg-[#0F766E] disabled:opacity-60 dark:bg-[#80D5CB] dark:text-[#003733]"
            >
              {saving ? 'Creating...' : 'Create Purchase Order'}
            </button>
          </div>
        </form>
      </Modal>

      {/* Purchase Detail Modal */}
      <Modal
        open={Boolean(selectedPo)}
        onClose={() => setSelectedPo(null)}
        title={selectedPo ? `Purchase Order ${selectedPo.reference_number}` : ''}
        subtitle={selectedPo ? `${selectedPo.supplier_name} · ${formatDate(selectedPo.purchase_date)}` : ''}
        size="lg"
      >
        {selectedPo && (
          <div className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
              <div className="flex items-center gap-2">
                <span>Status:</span>
                <StatusTag withIcon tone={statusTone(selectedPo.status)} label={selectedPo.status} />
                <span>Payment:</span>
                <StatusTag label={selectedPo.payment_status} />
              </div>
              <div className="text-[#6E7977]">Created by {selectedPo.created_by_name}</div>
            </div>

            <div className="overflow-hidden rounded-lg border border-[#D9E5E2] dark:border-[#3E4947]">
              <table className="w-full text-left text-xs">
                <thead className="bg-[#F1F4F3] dark:bg-[#1C2020]">
                  <tr>
                    <th className="px-3 py-2 font-medium">Product</th>
                    <th className="px-3 py-2 font-medium text-right">Qty</th>
                    <th className="px-3 py-2 font-medium text-right">Unit Cost</th>
                    <th className="px-3 py-2 font-medium text-right">Line Total</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#EBEFED] dark:divide-[#262B2A]">
                  {selectedPo.items?.map((it) => (
                    <tr key={it.id}>
                      <td className="px-3 py-2">
                        <div className="font-medium">{it.product_name}</div>
                        <div className="font-mono text-[11px] text-[#6E7977]">{it.product_sku}</div>
                      </td>
                      <td className="px-3 py-2 text-right font-mono tabular-nums">{formatNumber(it.quantity)}</td>
                      <td className="px-3 py-2 text-right font-mono tabular-nums">
                        {formatCurrency(it.unit_cost, currency)}
                      </td>
                      <td className="px-3 py-2 text-right font-mono font-semibold tabular-nums">
                        {formatCurrency(it.line_total, currency)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            <div className="flex flex-col items-end space-y-1 text-xs tabular-nums">
              <div>Subtotal: {formatCurrency(selectedPo.subtotal, currency)}</div>
              <div>Additional Costs: {formatCurrency(selectedPo.additional_costs, currency)}</div>
              <div>Discount: -{formatCurrency(selectedPo.discount_amount, currency)}</div>
              <div className="font-display text-base font-bold text-[#005C55] dark:text-[#80D5CB]">
                Total: {formatCurrency(selectedPo.total_amount, currency)}
              </div>
            </div>

            {can('purchases.manage') && (
              <div className="flex flex-wrap justify-end gap-2 border-t border-[#EBEFED] pt-4 dark:border-[#262B2A]">
                {selectedPo.status === 'draft' && (
                  <button
                    type="button"
                    disabled={actionBusy}
                    onClick={() => void handleStatusChange(selectedPo, 'ordered')}
                    className="rounded-lg border border-[#005C55] px-3 py-1.5 text-xs font-medium text-[#005C55] hover:bg-[#F1F4F3]"
                  >
                    Mark Ordered
                  </button>
                )}
                {(selectedPo.status === 'draft' || selectedPo.status === 'ordered') && (
                  <>
                    <button
                      type="button"
                      disabled={actionBusy}
                      onClick={() => void handleStatusChange(selectedPo, 'cancelled')}
                      className="rounded-lg border border-[#BA1A1A]/40 px-3 py-1.5 text-xs font-medium text-[#BA1A1A] hover:bg-[#FFDAD6]"
                    >
                      Cancel PO
                    </button>
                    <button
                      type="button"
                      disabled={actionBusy}
                      onClick={() => void handleStatusChange(selectedPo, 'received', 'paid')}
                      className="rounded-lg bg-[#005C55] px-4 py-1.5 text-xs font-medium text-white hover:bg-[#0F766E] dark:bg-[#80D5CB] dark:text-[#003733]"
                    >
                      Confirm & Receive Stock
                    </button>
                  </>
                )}
              </div>
            )}
          </div>
        )}
      </Modal>
    </div>
  );
}
