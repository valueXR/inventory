import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Minus, Plus, Printer, Receipt, RotateCcw, Search, ShoppingCart, Trash2 } from 'lucide-react';
import { Modal } from '../components/ui/Modal.tsx';
import { EmptyState, StatusTag } from '../components/ui/StatusTag.tsx';
import { useAuth } from '../context/AuthContext.tsx';
import { ApiError, apiRequest } from '../lib/api.ts';
import {
  calculateSaleTotals,
  formatCurrency,
  formatDateTime,
  formatNumber,
} from '../shared/calculations.ts';
import type { PaymentMethod, Product, Sale } from '../shared/types.ts';

interface CartItem {
  product: Product;
  quantity: number;
}

export function SalesPosPage() {
  const { settings, can, refreshNotifications } = useAuth();
  const currency = settings?.currency_symbol ?? '₦';
  const canCreateSale = can('sales.create');
  const canRefund = can('sales.refund');

  const [activeTab, setActiveTab] = useState<'pos' | 'history'>(canCreateSale ? 'pos' : 'history');
  const [products, setProducts] = useState<Product[]>([]);
  const [sales, setSales] = useState<Sale[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // POS state
  const [search, setSearch] = useState('');
  const [cart, setCart] = useState<CartItem[]>([]);
  const [customerName, setCustomerName] = useState('');
  const [discountInput, setDiscountInput] = useState('0');
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod>('pos');
  const [paymentRef, setPaymentRef] = useState('');
  const [completing, setCompleting] = useState(false);

  // Receipt modal
  const [receiptSale, setReceiptSale] = useState<Sale | null>(null);

  // Refund modal
  const [refundTarget, setRefundTarget] = useState<Sale | null>(null);
  const [refundQtys, setRefundQtys] = useState<Record<number, string>>({});
  const [refundRestock, setRefundRestock] = useState(true);
  const [refundReason, setRefundReason] = useState('');
  const [refundError, setRefundError] = useState<string | null>(null);
  const [refunding, setRefunding] = useState(false);

  const loadData = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [prodRes, saleRes] = await Promise.all([
        apiRequest<{ products: Product[] }>('/api/products?status=active'),
        apiRequest<{ sales: Sale[] }>('/api/sales'),
      ]);
      setProducts(prodRes.products.filter((p) => p.status === 'active'));
      setSales(saleRes.sales);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load sales workspace.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  const filteredProducts = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return products;
    return products.filter((p) =>
      `${p.name} ${p.sku} ${p.barcode ?? ''}`.toLowerCase().includes(q)
    );
  }, [products, search]);

  const addToCart = (product: Product) => {
    setError(null);
    if (product.stock_quantity <= 0) {
      setError(`${product.name} is out of stock.`);
      return;
    }
    setCart((prev) => {
      const existing = prev.find((c) => c.product.id === product.id);
      if (existing) {
        if (existing.quantity + 1 > product.stock_quantity) {
          setError(`Only ${product.stock_quantity} ${product.unit} available for ${product.name}.`);
          return prev;
        }
        return prev.map((c) =>
          c.product.id === product.id ? { ...c, quantity: c.quantity + 1 } : c
        );
      }
      return [...prev, { product, quantity: 1 }];
    });
  };

  const updateCartQty = (productId: number, delta: number) => {
    setCart((prev) =>
      prev
        .map((c) => {
          if (c.product.id !== productId) return c;
          const next = c.quantity + delta;
          if (next <= 0) return null;
          if (next > c.product.stock_quantity) {
            setError(`Cannot exceed available stock (${c.product.stock_quantity}).`);
            return c;
          }
          return { ...c, quantity: next };
        })
        .filter((x): x is CartItem => x !== null)
    );
  };

  const totals = calculateSaleTotals(
    cart.map((c) => ({ quantity: c.quantity, unitPrice: c.product.selling_price })),
    Number(discountInput || 0),
    Boolean(settings?.tax_enabled),
    Number(settings?.tax_rate ?? 0)
  );

  const handleCheckout = async (e: React.FormEvent) => {
    e.preventDefault();
    if (cart.length === 0) return;
    setCompleting(true);
    setError(null);
    try {
      const res = await apiRequest<{ sale: Sale }>('/api/sales', {
        method: 'POST',
        body: JSON.stringify({
          customer_name: customerName.trim() || 'Walk-in Customer',
          discount_amount: Number(discountInput || 0),
          payment_method: paymentMethod,
          payment_reference: paymentRef,
          items: cart.map((c) => ({
            product_id: c.product.id,
            quantity: c.quantity,
          })),
        }),
      });
      setCart([]);
      setCustomerName('');
      setDiscountInput('0');
      setPaymentRef('');
      setReceiptSale(res.sale);
      await Promise.all([loadData(), refreshNotifications()]);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Unable to complete sale.');
    } finally {
      setCompleting(false);
    }
  };

  const openRefundModal = (sale: Sale) => {
    const initial: Record<number, string> = {};
    sale.items?.forEach((it) => {
      const rem = Math.max(0, it.quantity - (it.refunded_quantity ?? 0));
      initial[it.id] = rem > 0 ? String(rem) : '0';
    });
    setRefundQtys(initial);
    setRefundRestock(true);
    setRefundReason('');
    setRefundError(null);
    setRefundTarget(sale);
  };

  const handleProcessRefund = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!refundTarget) return;
    setRefundError(null);
    setRefunding(true);
    try {
      const items = Object.entries(refundQtys)
        .map(([itemId, qtyStr]) => ({
          sale_item_id: Number(itemId),
          quantity: Number(qtyStr || 0),
          restock: refundRestock,
        }))
        .filter((i) => i.quantity > 0);

      await apiRequest(`/api/sales/${refundTarget.id}/refund`, {
        method: 'POST',
        body: JSON.stringify({ reason: refundReason, items }),
      });
      setRefundTarget(null);
      await Promise.all([loadData(), refreshNotifications()]);
    } catch (err) {
      setRefundError(err instanceof ApiError ? err.message : 'Unable to process refund.');
    } finally {
      setRefunding(false);
    }
  };

  return (
    <div className="space-y-5">
      {/* Mode Switcher */}
      <div className="no-print flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[#D9E5E2] bg-white p-3 dark:border-[#3E4947] dark:bg-[#181C1C]">
        <div className="flex items-center gap-1 rounded-lg bg-[#F1F4F3] p-1 dark:bg-[#1C2020]">
          {canCreateSale && (
            <button
              type="button"
              onClick={() => setActiveTab('pos')}
              className={`rounded-md px-3.5 py-1.5 text-xs font-medium whitespace-nowrap transition-colors ${
                activeTab === 'pos'
                  ? 'bg-white text-[#181C1C] shadow-sm dark:bg-[#262B2A] dark:text-[#E0E3E1]'
                  : 'text-[#3E4947] hover:text-[#181C1C] dark:text-[#BDC9C6]'
              }`}
            >
              POS Register
            </button>
          )}
          <button
            type="button"
            onClick={() => setActiveTab('history')}
            className={`rounded-md px-3.5 py-1.5 text-xs font-medium whitespace-nowrap transition-colors ${
              activeTab === 'history'
                ? 'bg-white text-[#181C1C] shadow-sm dark:bg-[#262B2A] dark:text-[#E0E3E1]'
                : 'text-[#3E4947] hover:text-[#181C1C] dark:text-[#BDC9C6]'
            }`}
          >
            Sales History & Refunds
          </button>
        </div>

        <div className="text-xs text-[#6E7977] tabular-nums">
          {settings?.tax_enabled
            ? `VAT Enabled: ${settings.tax_rate}%`
            : 'Tax Disabled'}
        </div>
      </div>

      {error && (
        <div role="alert" className="no-print rounded-xl border border-[#BA1A1A]/30 bg-[#FFDAD6] px-4 py-3 text-xs font-medium text-[#93000A]">
          {error}
        </div>
      )}

      {activeTab === 'pos' && canCreateSale ? (
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
          {/* Left: Product Picker */}
          <div className="space-y-4 lg:col-span-7">
            <div className="relative">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#6E7977]" />
              <input
                type="search"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && search.trim()) {
                    const exact = products.find(
                      (p) =>
                        p.sku.toLowerCase() === search.trim().toLowerCase() ||
                        (p.barcode && p.barcode.toLowerCase() === search.trim().toLowerCase())
                    );
                    if (exact) {
                      addToCart(exact);
                      setSearch('');
                    }
                  }
                }}
                placeholder="Search product name, SKU, or scan barcode (Enter to add)..."
                aria-label="Search or scan product"
                className="w-full rounded-xl border border-[#D9E5E2] bg-white py-2.5 pl-9 pr-4 text-sm outline-none focus:border-[#005C55] dark:border-[#3E4947] dark:bg-[#181C1C]"
              />
            </div>

            {loading ? (
              <div className="h-64 animate-pulse rounded-xl border border-[#D9E5E2] bg-white dark:border-[#3E4947] dark:bg-[#181C1C]" />
            ) : (
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                {filteredProducts.map((p) => {
                  const out = p.stock_quantity <= 0;
                  return (
                    <button
                      key={p.id}
                      type="button"
                      disabled={out}
                      onClick={() => addToCart(p)}
                      className={`flex flex-col justify-between rounded-xl border p-4 text-left transition-colors ${
                        out
                          ? 'cursor-not-allowed border-[#EBEFED] bg-[#F1F4F3] opacity-60 dark:border-[#262B2A] dark:bg-[#1C2020]'
                          : 'border-[#D9E5E2] bg-white hover:border-[#005C55] dark:border-[#3E4947] dark:bg-[#181C1C] dark:hover:border-[#80D5CB]'
                      }`}
                    >
                      <div>
                        <div className="font-medium text-sm text-[#181C1C] dark:text-[#E0E3E1]">{p.name}</div>
                        <div className="mt-0.5 font-mono text-xs text-[#6E7977]">{p.sku}</div>
                      </div>
                      <div className="mt-3 flex items-baseline justify-between gap-2">
                        <span className="font-mono text-sm font-bold text-[#005C55] tabular-nums dark:text-[#80D5CB]">
                          {formatCurrency(p.selling_price, currency)}
                        </span>
                        <span
                          className={`text-xs tabular-nums ${
                            out
                              ? 'font-medium text-[#BA1A1A]'
                              : p.stock_quantity <= p.min_stock_threshold
                                ? 'font-medium text-[#B45309]'
                                : 'text-[#6E7977]'
                          }`}
                        >
                          {formatNumber(p.stock_quantity)} {p.unit} left
                        </span>
                      </div>
                    </button>
                  );
                })}
              </div>
            )}
          </div>

          {/* Right: Checkout Cart */}
          <form
            onSubmit={handleCheckout}
            className="rounded-xl border border-[#D9E5E2] bg-white p-5 lg:col-span-5 lg:sticky lg:top-20 lg:self-start dark:border-[#3E4947] dark:bg-[#181C1C]"
          >
            <div>
              <div className="flex items-center justify-between border-b border-[#EBEFED] pb-3 dark:border-[#262B2A]">
                <div className="flex items-center gap-2 font-display text-base font-semibold">
                  <ShoppingCart className="h-4 w-4 text-[#005C55] dark:text-[#80D5CB]" />
                  <span>Current Sale</span>
                </div>
                <span className="text-xs text-[#6E7977] tabular-nums">{cart.length} item(s)</span>
              </div>

              {cart.length === 0 ? (
                <div className="py-10 text-center text-xs text-[#6E7977]">
                  Select products on the left to build a customer receipt.
                </div>
              ) : (
                <div className="mt-3 max-h-72 divide-y divide-[#EBEFED] overflow-y-auto dark:divide-[#262B2A]">
                  {cart.map((c) => (
                    <div key={c.product.id} className="flex items-center justify-between gap-2 py-2.5 text-xs">
                      <div className="min-w-0 flex-1">
                        <div className="truncate font-medium text-[#181C1C] dark:text-[#E0E3E1]">
                          {c.product.name}
                        </div>
                        <div className="font-mono text-[11px] text-[#6E7977] tabular-nums">
                          {formatCurrency(c.product.selling_price, currency)} each
                        </div>
                      </div>
                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => updateCartQty(c.product.id, -1)}
                          aria-label={`Decrease ${c.product.name} quantity`}
                          className="rounded border border-[#D9E5E2] p-1 hover:bg-[#F1F4F3] dark:border-[#3E4947]"
                        >
                          <Minus className="h-3 w-3" />
                        </button>
                        <span className="w-7 text-center font-mono font-semibold tabular-nums">
                          {c.quantity}
                        </span>
                        <button
                          type="button"
                          onClick={() => updateCartQty(c.product.id, 1)}
                          aria-label={`Increase ${c.product.name} quantity`}
                          className="rounded border border-[#D9E5E2] p-1 hover:bg-[#F1F4F3] dark:border-[#3E4947]"
                        >
                          <Plus className="h-3 w-3" />
                        </button>
                        <button
                          type="button"
                          onClick={() => updateCartQty(c.product.id, -c.quantity)}
                          aria-label={`Remove ${c.product.name} from cart`}
                          className="ml-1 rounded p-1 text-[#6E7977] hover:text-[#BA1A1A]"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}

              <div className="mt-4 space-y-3 border-t border-[#EBEFED] pt-4 dark:border-[#262B2A]">
                <div>
                  <label htmlFor="pos-cust" className="block text-xs font-medium text-[#3E4947] dark:text-[#BDC9C6]">
                    Customer Name (Optional)
                  </label>
                  <input
                    id="pos-cust"
                    type="text"
                    value={customerName}
                    onChange={(e) => setCustomerName(e.target.value)}
                    placeholder="Walk-in Customer"
                    className="mt-1 w-full rounded-lg border border-[#BDC9C6] bg-white px-3 py-2 text-xs outline-none focus:border-[#005C55] dark:border-[#3E4947] dark:bg-[#1C2020]"
                  />
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label htmlFor="pos-pay" className="block text-xs font-medium text-[#3E4947] dark:text-[#BDC9C6]">
                      Payment Method
                    </label>
                    <select
                      id="pos-pay"
                      value={paymentMethod}
                      onChange={(e) => setPaymentMethod(e.target.value as PaymentMethod)}
                      className="mt-1 w-full rounded-lg border border-[#BDC9C6] bg-white px-2.5 py-2 text-xs outline-none focus:border-[#005C55] dark:border-[#3E4947] dark:bg-[#1C2020]"
                    >
                      <option value="pos">POS Card</option>
                      <option value="cash">Cash</option>
                      <option value="bank_transfer">Bank Transfer</option>
                      <option value="other">Other</option>
                    </select>
                  </div>

                  <div>
                    <label htmlFor="pos-disc" className="block text-xs font-medium text-[#3E4947] dark:text-[#BDC9C6]">
                      Discount ({currency})
                    </label>
                    <input
                      id="pos-disc"
                      type="number"
                      min="0"
                      step="0.01"
                      value={discountInput}
                      onChange={(e) => setDiscountInput(e.target.value)}
                      className="mt-1 w-full rounded-lg border border-[#BDC9C6] bg-white px-2.5 py-2 font-mono text-xs tabular-nums outline-none focus:border-[#005C55] dark:border-[#3E4947] dark:bg-[#1C2020]"
                    />
                  </div>
                </div>
              </div>
            </div>

            <div className="mt-5 space-y-2 border-t border-[#EBEFED] pt-4 text-xs tabular-nums dark:border-[#262B2A]">
              <div className="flex justify-between text-[#3E4947] dark:text-[#BDC9C6]">
                <span>Subtotal</span>
                <span className="font-mono">{formatCurrency(totals.subtotal, currency)}</span>
              </div>
              <div className="flex justify-between text-[#3E4947] dark:text-[#BDC9C6]">
                <span>Discount</span>
                <span className="font-mono">-{formatCurrency(totals.discountAmount, currency)}</span>
              </div>
              {settings?.tax_enabled && (
                <div className="flex justify-between text-[#3E4947] dark:text-[#BDC9C6]">
                  <span>VAT ({settings.tax_rate}%)</span>
                  <span className="font-mono">{formatCurrency(totals.taxAmount, currency)}</span>
                </div>
              )}
              <div className="flex justify-between border-t border-[#EBEFED] pt-2 font-display text-base font-bold text-[#181C1C] dark:border-[#262B2A] dark:text-[#E0E3E1]">
                <span>Total Due</span>
                <span className="font-mono text-[#005C55] dark:text-[#80D5CB]">
                  {formatCurrency(totals.totalAmount, currency)}
                </span>
              </div>

              <button
                type="submit"
                disabled={cart.length === 0 || completing}
                className="mt-3 w-full rounded-lg bg-[#005C55] px-4 py-2.5 text-sm font-medium text-white transition-colors hover:bg-[#0F766E] disabled:opacity-50 dark:bg-[#80D5CB] dark:text-[#003733]"
              >
                {completing ? 'Processing Sale...' : 'Complete Sale & Print Receipt'}
              </button>
            </div>
          </form>
        </div>
      ) : (
        /* Sales History & Refunds */
        <div>
          {loading ? (
            <div className="h-64 animate-pulse rounded-xl border border-[#D9E5E2] bg-white dark:border-[#3E4947] dark:bg-[#181C1C]" />
          ) : sales.length === 0 ? (
            <EmptyState
              title="No sales recorded yet"
              description="Complete a transaction in the POS register to view receipts here."
            />
          ) : (
            <div className="overflow-hidden rounded-xl border border-[#D9E5E2] bg-white dark:border-[#3E4947] dark:bg-[#181C1C]">
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs sm:text-sm">
                  <thead className="border-b border-[#D9E5E2] bg-[#F1F4F3] text-xs font-medium text-[#3E4947] dark:border-[#3E4947] dark:bg-[#1C2020] dark:text-[#BDC9C6]">
                    <tr>
                      <th className="px-4 py-3">Receipt</th>
                      <th className="px-4 py-3">Customer & Cashier</th>
                      <th className="px-4 py-3">Method</th>
                      <th className="px-4 py-3">Status</th>
                      <th className="px-4 py-3 text-right">Total</th>
                      <th className="px-4 py-3 text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#EBEFED] dark:divide-[#262B2A]">
                    {sales.map((s) => (
                      <tr key={s.id} className="hover:bg-[#F7FAF8] dark:hover:bg-[#1C2020]">
                        <td className="px-4 py-3">
                          <div className="font-mono text-xs font-semibold">{s.receipt_number}</div>
                          <div className="text-[11px] text-[#6E7977] tabular-nums">
                            {formatDateTime(s.sold_at)}
                          </div>
                        </td>
                        <td className="px-4 py-3 text-xs">
                          <div className="font-medium">{s.customer_name || 'Walk-in Customer'}</div>
                          <div className="text-[#6E7977]">Cashier: {s.cashier_name}</div>
                        </td>
                        <td className="px-4 py-3 text-xs capitalize text-[#3E4947] dark:text-[#BDC9C6]">
                          {s.payments?.[0]?.payment_method.replace(/_/g, ' ') ?? '—'}
                        </td>
                        <td className="px-4 py-3">
                          <StatusTag
                            withIcon
                            tone={
                              s.status === 'refunded'
                                ? 'warning'
                                : s.status === 'cancelled'
                                  ? 'error'
                                  : 'success'
                            }
                            label={
                              s.refunds && s.refunds.length > 0 && s.status === 'completed'
                                ? 'partial refund'
                                : s.status
                            }
                          />
                        </td>
                        <td className="px-4 py-3 text-right font-mono text-xs font-semibold tabular-nums">
                          {formatCurrency(s.total_amount, currency)}
                        </td>
                        <td className="px-4 py-3 text-right">
                          <div className="inline-flex items-center gap-1.5">
                            <button
                              type="button"
                              onClick={() => setReceiptSale(s)}
                              className="inline-flex items-center gap-1 rounded border border-[#D9E5E2] px-2.5 py-1 text-xs font-medium text-[#3E4947] hover:bg-[#F1F4F3] dark:border-[#3E4947] dark:text-[#BDC9C6]"
                            >
                              <Receipt className="h-3.5 w-3.5" />
                              <span>Receipt</span>
                            </button>
                            {canRefund && s.status !== 'refunded' && s.status !== 'cancelled' && (
                              <button
                                type="button"
                                onClick={() => openRefundModal(s)}
                                className="inline-flex items-center gap-1 rounded border border-[#BA1A1A]/30 px-2.5 py-1 text-xs font-medium text-[#BA1A1A] hover:bg-[#FFDAD6]"
                              >
                                <RotateCcw className="h-3.5 w-3.5" />
                                <span>Refund</span>
                              </button>
                            )}
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </div>
      )}

      {/* Printable Receipt Modal */}
      <Modal
        open={Boolean(receiptSale)}
        onClose={() => setReceiptSale(null)}
        title={receiptSale ? `Receipt ${receiptSale.receipt_number}` : ''}
      >
        {receiptSale && (
          <div className="space-y-4 text-xs">
            <div className="border-b border-dashed border-[#BDC9C6] pb-3 text-center">
              <div className="font-display text-base font-bold text-[#181C1C] dark:text-[#E0E3E1]">
                {settings?.business_name}
              </div>
              <div className="text-[#6E7977]">{settings?.address}</div>
              <div className="text-[#6E7977]">{settings?.phone}</div>
            </div>

            <div className="flex justify-between text-[#3E4947] dark:text-[#BDC9C6]">
              <span>Customer: {receiptSale.customer_name}</span>
              <span className="tabular-nums">{formatDateTime(receiptSale.sold_at)}</span>
            </div>

            <div className="divide-y divide-[#EBEFED] border-y border-[#EBEFED] dark:divide-[#262B2A] dark:border-[#262B2A]">
              {receiptSale.items?.map((it) => (
                <div key={it.id} className="flex justify-between py-2">
                  <div>
                    <div className="font-medium text-[#181C1C] dark:text-[#E0E3E1]">{it.product_name}</div>
                    <div className="font-mono text-[11px] text-[#6E7977] tabular-nums">
                      {it.quantity} x {formatCurrency(it.unit_price, currency)}
                    </div>
                  </div>
                  <div className="font-mono font-semibold tabular-nums">
                    {formatCurrency(it.line_total, currency)}
                  </div>
                </div>
              ))}
            </div>

            <div className="space-y-1 text-right tabular-nums">
              <div>Subtotal: {formatCurrency(receiptSale.subtotal, currency)}</div>
              {receiptSale.discount_amount > 0 && (
                <div>Discount: -{formatCurrency(receiptSale.discount_amount, currency)}</div>
              )}
              {receiptSale.tax_amount > 0 && (
                <div>Tax: {formatCurrency(receiptSale.tax_amount, currency)}</div>
              )}
              <div className="font-display text-base font-bold text-[#005C55] dark:text-[#80D5CB]">
                Total Paid: {formatCurrency(receiptSale.total_amount, currency)}
              </div>
            </div>

            {receiptSale.refunds && receiptSale.refunds.length > 0 && (
              <div className="rounded-lg bg-[#FEF3C7] p-3 text-[#78350F]">
                <div className="font-semibold">Recorded Refunds</div>
                {receiptSale.refunds.map((r) => (
                  <div key={r.id} className="mt-1 flex justify-between tabular-nums">
                    <span>
                      {r.refund_number} · {r.reason}
                    </span>
                    <span className="font-mono font-semibold">
                      -{formatCurrency(r.total_refund_amount, currency)}
                    </span>
                  </div>
                ))}
              </div>
            )}

            <p className="border-t border-dashed border-[#BDC9C6] pt-3 text-center text-[11px] text-[#6E7977]">
              {settings?.receipt_footer}
            </p>

            <div className="no-print flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => window.print()}
                className="inline-flex items-center gap-1.5 rounded-lg bg-[#005C55] px-4 py-2 text-xs font-medium text-white hover:bg-[#0F766E] dark:bg-[#80D5CB] dark:text-[#003733]"
              >
                <Printer className="h-3.5 w-3.5" />
                <span>Print Receipt</span>
              </button>
            </div>
          </div>
        )}
      </Modal>

      {/* Process Refund Modal */}
      <Modal
        open={Boolean(refundTarget)}
        onClose={() => setRefundTarget(null)}
        title={refundTarget ? `Process Refund · ${refundTarget.receipt_number}` : ''}
        subtitle="Original sale stays in audit history. Restocked items create a customer_return movement."
        size="lg"
      >
        {refundTarget && (
          <form onSubmit={handleProcessRefund} className="space-y-4">
            {refundError && (
              <div role="alert" className="rounded-lg border border-[#BA1A1A]/30 bg-[#FFDAD6] px-3 py-2 text-xs text-[#93000A]">
                {refundError}
              </div>
            )}

            <div className="space-y-2">
              {refundTarget.items?.map((it) => {
                const maxQty = Math.max(0, it.quantity - (it.refunded_quantity ?? 0));
                return (
                  <div
                    key={it.id}
                    className="flex items-center justify-between gap-3 rounded-lg border border-[#D9E5E2] p-3 text-xs dark:border-[#3E4947]"
                  >
                    <div>
                      <div className="font-medium">{it.product_name}</div>
                      <div className="text-[#6E7977] tabular-nums">
                        Sold: {it.quantity} · Already refunded: {it.refunded_quantity ?? 0} · Refundable: {maxQty}
                      </div>
                    </div>
                    <input
                      type="number"
                      min="0"
                      max={maxQty}
                      step="0.001"
                      disabled={maxQty <= 0}
                      aria-label={`Refund quantity for ${it.product_name}`}
                      value={refundQtys[it.id] ?? '0'}
                      onChange={(e) =>
                        setRefundQtys((prev) => ({ ...prev, [it.id]: e.target.value }))
                      }
                      className="w-24 rounded-lg border border-[#BDC9C6] bg-white px-2.5 py-1.5 text-right font-mono tabular-nums outline-none dark:border-[#3E4947] dark:bg-[#1C2020]"
                    />
                  </div>
                );
              })}
            </div>

            <label className="flex items-center gap-2 text-xs font-medium text-[#181C1C] dark:text-[#E0E3E1]">
              <input
                type="checkbox"
                checked={refundRestock}
                onChange={(e) => setRefundRestock(e.target.checked)}
                className="h-4 w-4 accent-[#005C55]"
              />
              <span>Restock returned items into available inventory</span>
            </label>

            <div>
              <label htmlFor="ref-reason" className="block text-xs font-medium text-[#3E4947] dark:text-[#BDC9C6]">
                Refund Reason (Required)
              </label>
              <textarea
                id="ref-reason"
                rows={2}
                required
                value={refundReason}
                onChange={(e) => setRefundReason(e.target.value)}
                placeholder="Reason for customer return or refund..."
                className="mt-1 w-full rounded-lg border border-[#BDC9C6] bg-white px-3 py-2 text-sm outline-none focus:border-[#005C55] dark:border-[#3E4947] dark:bg-[#1C2020]"
              />
            </div>

            <div className="flex justify-end gap-3 pt-2">
              <button
                type="button"
                onClick={() => setRefundTarget(null)}
                className="rounded-lg border border-[#BDC9C6] px-4 py-2 text-sm font-medium text-[#3E4947]"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={refunding}
                className="rounded-lg bg-[#BA1A1A] px-4 py-2 text-sm font-medium text-white hover:bg-[#93000A] disabled:opacity-60"
              >
                {refunding ? 'Processing...' : 'Confirm Refund'}
              </button>
            </div>
          </form>
        )}
      </Modal>
    </div>
  );
}
