import { useCallback, useEffect, useState } from 'react';
import { Download, Printer } from 'lucide-react';
import { StatCard, StatusTag } from '../components/ui/StatusTag.tsx';
import { useAuth } from '../context/AuthContext.tsx';
import { apiRequest, downloadCsv } from '../lib/api.ts';
import { formatCurrency, formatDate, formatNumber } from '../shared/calculations.ts';

interface ReportsResponse {
  from: string;
  to: string;
  sales: Array<{
    id: number;
    receipt_number: string;
    customer_name: string;
    cashier_name: string;
    status: string;
    payment_method: string;
    subtotal: number;
    discount_amount: number;
    tax_amount: number;
    total_amount: number;
    sold_at: string;
  }>;
  profit: {
    grossRevenue: number;
    totalRefunds: number;
    netRevenue: number;
    cogs: number;
    grossProfit: number;
    marginPercent: number;
  } | null;
  inventory: Array<{
    id: number;
    name: string;
    sku: string;
    category_name: string;
    stock_quantity: number;
    unit: string;
    cost_price: number;
    selling_price: number;
    cost_valuation: number;
    retail_valuation: number;
  }>;
  purchases: Array<{
    id: number;
    reference_number: string;
    supplier_name: string;
    purchase_date: string;
    status: string;
    payment_status: string;
    total_amount: number;
  }>;
}

export function ReportsPage() {
  const { settings, can } = useAuth();
  const currency = settings?.currency_symbol ?? '₦';

  const [from, setFrom] = useState('2026-01-01');
  const [to, setTo] = useState('2026-12-31');
  const [tab, setTab] = useState<'sales' | 'profit' | 'inventory' | 'purchases'>(
    can('reports.sales') ? 'sales' : 'inventory'
  );
  const [data, setData] = useState<ReportsResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [exportError, setExportError] = useState<string | null>(null);

  const loadReports = useCallback(async () => {
    setLoading(true);
    try {
      const res = await apiRequest<ReportsResponse>(
        `/api/reports/summary?from=${encodeURIComponent(from)}&to=${encodeURIComponent(to)}`
      );
      setData(res);
    } finally {
      setLoading(false);
    }
  }, [from, to]);

  useEffect(() => {
    void loadReports();
  }, [loadReports]);

  const handleExport = async () => {
    setExportError(null);
    const typeParam = tab === 'profit' ? 'sales' : tab;
    try {
      await downloadCsv(
        `/api/reports/export?type=${typeParam}&from=${from}&to=${to}`,
        `ledgerstock-${typeParam}-${from}-to-${to}.csv`
      );
    } catch (err) {
      setExportError(err instanceof Error ? err.message : 'Export failed.');
    }
  };

  const totalCostValuation =
    data?.inventory.reduce((sum, i) => sum + i.cost_valuation, 0) ?? 0;
  const totalRetailValuation =
    data?.inventory.reduce((sum, i) => sum + i.retail_valuation, 0) ?? 0;

  return (
    <div className="space-y-5">
      {/* Controls Bar */}
      <div className="no-print flex flex-col gap-3 rounded-xl border border-[#D9E5E2] bg-white p-4 lg:flex-row lg:items-center lg:justify-between dark:border-[#3E4947] dark:bg-[#181C1C]">
        <div className="flex flex-wrap items-center gap-1 rounded-lg bg-[#F1F4F3] p-1 dark:bg-[#1C2020]">
          {can('reports.sales') && (
            <button
              type="button"
              onClick={() => setTab('sales')}
              className={`rounded-md px-3 py-1.5 text-xs font-medium whitespace-nowrap ${
                tab === 'sales' ? 'bg-white text-[#181C1C] shadow-sm dark:bg-[#262B2A] dark:text-[#E0E3E1]' : 'text-[#3E4947] dark:text-[#BDC9C6]'
              }`}
            >
              Sales Report
            </button>
          )}
          {can('reports.profit') && (
            <button
              type="button"
              onClick={() => setTab('profit')}
              className={`rounded-md px-3 py-1.5 text-xs font-medium whitespace-nowrap ${
                tab === 'profit' ? 'bg-white text-[#181C1C] shadow-sm dark:bg-[#262B2A] dark:text-[#E0E3E1]' : 'text-[#3E4947] dark:text-[#BDC9C6]'
              }`}
            >
              Gross Profit (COGS)
            </button>
          )}
          {can('reports.inventory') && (
            <>
              <button
                type="button"
                onClick={() => setTab('inventory')}
                className={`rounded-md px-3 py-1.5 text-xs font-medium whitespace-nowrap ${
                  tab === 'inventory' ? 'bg-white text-[#181C1C] shadow-sm dark:bg-[#262B2A] dark:text-[#E0E3E1]' : 'text-[#3E4947] dark:text-[#BDC9C6]'
                }`}
              >
                Inventory Valuation
              </button>
              <button
                type="button"
                onClick={() => setTab('purchases')}
                className={`rounded-md px-3 py-1.5 text-xs font-medium whitespace-nowrap ${
                  tab === 'purchases' ? 'bg-white text-[#181C1C] shadow-sm dark:bg-[#262B2A] dark:text-[#E0E3E1]' : 'text-[#3E4947] dark:text-[#BDC9C6]'
                }`}
              >
                Purchases Summary
              </button>
            </>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <input
            type="date"
            aria-label="Report start date"
            value={from}
            onChange={(e) => setFrom(e.target.value)}
            className="rounded-lg border border-[#BDC9C6] bg-white px-2.5 py-1.5 text-xs outline-none dark:border-[#3E4947] dark:bg-[#1C2020]"
          />
          <span className="text-xs text-[#6E7977]">to</span>
          <input
            type="date"
            aria-label="Report end date"
            value={to}
            onChange={(e) => setTo(e.target.value)}
            className="rounded-lg border border-[#BDC9C6] bg-white px-2.5 py-1.5 text-xs outline-none dark:border-[#3E4947] dark:bg-[#1C2020]"
          />
          <button
            type="button"
            onClick={() => void handleExport()}
            className="inline-flex items-center gap-1.5 rounded-lg border border-[#005C55] px-3 py-1.5 text-xs font-medium text-[#005C55] hover:bg-[#F1F4F3] dark:border-[#80D5CB] dark:text-[#80D5CB]"
          >
            <Download className="h-3.5 w-3.5" />
            <span>Export CSV</span>
          </button>
          <button
            type="button"
            onClick={() => window.print()}
            className="inline-flex items-center gap-1.5 rounded-lg bg-[#005C55] px-3 py-1.5 text-xs font-medium text-white hover:bg-[#0F766E] dark:bg-[#80D5CB] dark:text-[#003733]"
          >
            <Printer className="h-3.5 w-3.5" />
            <span>Print</span>
          </button>
        </div>
      </div>

      {exportError && (
        <div role="alert" className="rounded-xl border border-[#BA1A1A]/30 bg-[#FFDAD6] px-4 py-3 text-xs text-[#93000A]">
          {exportError}
        </div>
      )}

      {loading || !data ? (
        <div className="h-64 animate-pulse rounded-xl border border-[#D9E5E2] bg-white dark:border-[#3E4947] dark:bg-[#181C1C]" />
      ) : (
        <>
          {tab === 'profit' && data.profit && (
            <div className="space-y-5">
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
                <StatCard
                  label="Gross Sales Revenue"
                  value={formatCurrency(data.profit.grossRevenue, currency)}
                />
                <StatCard
                  label="Refunds Deducted"
                  value={formatCurrency(data.profit.totalRefunds, currency)}
                  tone={data.profit.totalRefunds > 0 ? 'warning' : 'default'}
                />
                <StatCard
                  label="Cost of Goods Sold (COGS)"
                  value={formatCurrency(data.profit.cogs, currency)}
                />
                <StatCard
                  label="Gross Profit"
                  value={formatCurrency(data.profit.grossProfit, currency)}
                  subtext={`${data.profit.marginPercent}% gross margin`}
                  tone="teal"
                />
              </div>
              <div className="rounded-xl border border-[#D9E5E2] bg-white p-5 text-xs text-[#3E4947] dark:border-[#3E4947] dark:bg-[#181C1C] dark:text-[#BDC9C6]">
                Profit is computed from point-of-sale item cost snapshots (`unit_cost_snapshot`) rather than raw revenue, ensuring historical purchase price changes do not distort past margin reports.
              </div>
            </div>
          )}

          {tab === 'sales' && (
            <div className="overflow-hidden rounded-xl border border-[#D9E5E2] bg-white dark:border-[#3E4947] dark:bg-[#181C1C]">
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs sm:text-sm">
                  <thead className="border-b border-[#D9E5E2] bg-[#F1F4F3] text-xs font-medium text-[#3E4947] dark:border-[#3E4947] dark:bg-[#1C2020] dark:text-[#BDC9C6]">
                    <tr>
                      <th className="px-4 py-3">Receipt</th>
                      <th className="px-4 py-3">Date</th>
                      <th className="px-4 py-3">Customer</th>
                      <th className="px-4 py-3">Method</th>
                      <th className="px-4 py-3">Status</th>
                      <th className="px-4 py-3 text-right">Total</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#EBEFED] dark:divide-[#262B2A]">
                    {data.sales.map((s) => (
                      <tr key={s.id}>
                        <td className="px-4 py-3 font-mono text-xs font-semibold">{s.receipt_number}</td>
                        <td className="px-4 py-3 text-xs tabular-nums">{formatDate(s.sold_at)}</td>
                        <td className="px-4 py-3 text-xs">{s.customer_name}</td>
                        <td className="px-4 py-3 text-xs capitalize">{s.payment_method?.replace(/_/g, ' ') ?? '—'}</td>
                        <td className="px-4 py-3">
                          <StatusTag tone={s.status === 'refunded' ? 'warning' : 'success'} label={s.status} />
                        </td>
                        <td className="px-4 py-3 text-right font-mono text-xs font-semibold tabular-nums">
                          {formatCurrency(s.total_amount, currency)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {tab === 'inventory' && (
            <div className="space-y-4">
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <StatCard
                  label="Total Inventory Cost Value"
                  value={formatCurrency(totalCostValuation, currency)}
                  tone="teal"
                />
                <StatCard
                  label="Potential Retail Value"
                  value={formatCurrency(totalRetailValuation, currency)}
                />
              </div>
              <div className="overflow-hidden rounded-xl border border-[#D9E5E2] bg-white dark:border-[#3E4947] dark:bg-[#181C1C]">
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-xs sm:text-sm">
                    <thead className="border-b border-[#D9E5E2] bg-[#F1F4F3] text-xs font-medium text-[#3E4947] dark:border-[#3E4947] dark:bg-[#1C2020] dark:text-[#BDC9C6]">
                      <tr>
                        <th className="px-4 py-3">SKU & Product</th>
                        <th className="px-4 py-3">Category</th>
                        <th className="px-4 py-3 text-right">Stock</th>
                        <th className="px-4 py-3 text-right">Cost Value</th>
                        <th className="px-4 py-3 text-right">Retail Value</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#EBEFED] dark:divide-[#262B2A]">
                      {data.inventory.map((i) => (
                        <tr key={i.id}>
                          <td className="px-4 py-3">
                            <div className="font-medium text-xs">{i.name}</div>
                            <div className="font-mono text-[11px] text-[#6E7977]">{i.sku}</div>
                          </td>
                          <td className="px-4 py-3 text-xs">{i.category_name}</td>
                          <td className="px-4 py-3 text-right font-mono text-xs tabular-nums">
                            {formatNumber(i.stock_quantity)} {i.unit}
                          </td>
                          <td className="px-4 py-3 text-right font-mono text-xs tabular-nums">
                            {formatCurrency(i.cost_valuation, currency)}
                          </td>
                          <td className="px-4 py-3 text-right font-mono text-xs font-semibold tabular-nums">
                            {formatCurrency(i.retail_valuation, currency)}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            </div>
          )}

          {tab === 'purchases' && (
            <div className="overflow-hidden rounded-xl border border-[#D9E5E2] bg-white dark:border-[#3E4947] dark:bg-[#181C1C]">
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs sm:text-sm">
                  <thead className="border-b border-[#D9E5E2] bg-[#F1F4F3] text-xs font-medium text-[#3E4947] dark:border-[#3E4947] dark:bg-[#1C2020] dark:text-[#BDC9C6]">
                    <tr>
                      <th className="px-4 py-3">Reference</th>
                      <th className="px-4 py-3">Supplier</th>
                      <th className="px-4 py-3">Date</th>
                      <th className="px-4 py-3">Status</th>
                      <th className="px-4 py-3 text-right">Amount</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#EBEFED] dark:divide-[#262B2A]">
                    {data.purchases.map((p) => (
                      <tr key={p.id}>
                        <td className="px-4 py-3 font-mono text-xs font-semibold">{p.reference_number}</td>
                        <td className="px-4 py-3 text-xs">{p.supplier_name}</td>
                        <td className="px-4 py-3 text-xs tabular-nums">{formatDate(p.purchase_date)}</td>
                        <td className="px-4 py-3">
                          <StatusTag tone={p.status === 'received' ? 'success' : 'neutral'} label={p.status} />
                        </td>
                        <td className="px-4 py-3 text-right font-mono text-xs font-semibold tabular-nums">
                          {formatCurrency(p.total_amount, currency)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </>
      )}
    </div>
  );
}
