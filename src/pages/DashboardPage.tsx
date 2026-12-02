import { useCallback, useEffect, useState } from 'react';
import { ArrowRight } from 'lucide-react';
import { StatCard, StatusTag } from '../components/ui/StatusTag.tsx';
import { useAuth } from '../context/AuthContext.tsx';
import { apiRequest } from '../lib/api.ts';
import { computeStockStatus, formatCurrency, formatDateTime, formatNumber } from '../shared/calculations.ts';
import type { DashboardSummary, NavSection } from '../shared/types.ts';

export function DashboardPage({ onNavigate }: { onNavigate: (section: NavSection) => void }) {
  const { settings, can } = useAuth();
  const currency = settings?.currency_symbol ?? '₦';
  const [data, setData] = useState<DashboardSummary | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const loadDashboard = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await apiRequest<DashboardSummary>('/api/dashboard');
      setData(res);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load dashboard.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadDashboard();
  }, [loadDashboard]);

  if (loading) {
    return (
      <div className="space-y-6">
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {[1, 2, 3, 4].map((i) => (
            <div key={i} className="h-28 animate-pulse rounded-xl border border-[#D9E5E2] bg-white dark:border-[#3E4947] dark:bg-[#181C1C]" />
          ))}
        </div>
        <div className="h-72 animate-pulse rounded-xl border border-[#D9E5E2] bg-white dark:border-[#3E4947] dark:bg-[#181C1C]" />
      </div>
    );
  }

  if (error || !data) {
    return (
      <div className="rounded-xl border border-[#BA1A1A]/30 bg-[#FFDAD6] p-6 text-sm text-[#93000A]">
        {error ?? 'Dashboard data unavailable.'}
      </div>
    );
  }

  const maxTrend = Math.max(
    1000,
    ...data.trend.map((t) => Math.max(t.sales, t.purchases))
  );
  const maxCatVal = Math.max(1, ...data.categoryValuation.map((c) => c.valuation));

  return (
    <div className="space-y-6">
      {/* KPI Row */}
      <section className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4" aria-label="Key business metrics">
        <StatCard
          label="Net Sales Revenue"
          value={formatCurrency(data.kpis.totalRevenue, currency)}
          subtext={`${formatNumber(data.kpis.salesCount)} completed orders`}
          tone="teal"
        />
        {can('reports.profit') ? (
          <StatCard
            label="Gross Profit (COGS)"
            value={formatCurrency(data.kpis.grossProfit, currency)}
            subtext="Net revenue minus unit cost"
            tone="default"
          />
        ) : (
          <StatCard
            label="Active Products"
            value={formatNumber(data.kpis.totalProducts)}
            subtext="Catalog items tracked"
            tone="default"
          />
        )}
        <StatCard
          label="Inventory Cost Valuation"
          value={formatCurrency(data.kpis.inventoryValuation, currency)}
          subtext={`${formatNumber(data.kpis.totalProducts)} active SKUs`}
        />
        <StatCard
          label="Stock Alerts"
          value={`${data.kpis.lowStockCount + data.kpis.outOfStockCount}`}
          subtext={`${data.kpis.lowStockCount} low stock · ${data.kpis.outOfStockCount} out of stock`}
          tone={data.kpis.outOfStockCount > 0 ? 'error' : data.kpis.lowStockCount > 0 ? 'warning' : 'default'}
        />
      </section>

      {/* Charts Row */}
      <section className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        {/* 7-Day Sales vs Purchases Chart */}
        <div className="rounded-xl border border-[#D9E5E2] bg-white p-5 lg:col-span-7 dark:border-[#3E4947] dark:bg-[#181C1C]">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="font-display text-base font-semibold text-[#181C1C] dark:text-[#E0E3E1]">
                7-Day Sales & Purchases
              </h2>
              <p className="text-xs text-[#6E7977] dark:text-[#889391]">
                Daily revenue vs received supplier restocks
              </p>
            </div>
            <div className="flex items-center gap-4 text-xs text-[#3E4947] dark:text-[#BDC9C6]">
              <span className="flex items-center gap-1.5">
                <span className="inline-block h-2.5 w-2.5 rounded-sm bg-[#005C55] dark:bg-[#80D5CB]" />
                Sales
              </span>
              <span className="flex items-center gap-1.5">
                <span className="inline-block h-2.5 w-2.5 rounded-sm bg-[#7F4025] dark:bg-[#FFB598]" />
                Purchases
              </span>
            </div>
          </div>

          <div className="mt-5">
            <div className="relative h-52 border-b border-[#EBEFED] pb-2 dark:border-[#262B2A]">
              {/* Subtle reference lines */}
              <div className="pointer-events-none absolute inset-0 bottom-2 flex flex-col justify-between text-[10px] font-mono text-[#6E7977] tabular-nums dark:text-[#889391]">
                <div className="flex items-center gap-2 border-b border-dashed border-[#EBEFED] pb-0.5 dark:border-[#262B2A]">
                  <span>{formatCurrency(maxTrend, currency)}</span>
                </div>
                <div className="flex items-center gap-2 border-b border-dashed border-[#EBEFED] pb-0.5 dark:border-[#262B2A]">
                  <span>{formatCurrency(Math.round(maxTrend / 2), currency)}</span>
                </div>
                <div />
              </div>

              <div className="relative z-10 grid h-full grid-cols-7 items-end gap-3 pl-16 sm:pl-20">
                {data.trend.map((day) => {
                  const salesHeight = Math.max(day.sales > 0 ? 6 : 0, Math.round((day.sales / maxTrend) * 100));
                  const purHeight = Math.max(day.purchases > 0 ? 6 : 0, Math.round((day.purchases / maxTrend) * 100));
                  return (
                    <div key={day.date} className="flex h-full flex-col items-center justify-end gap-1">
                      <div className="flex h-full w-full items-end justify-center gap-1.5">
                        <div
                          title={`Sales ${day.label}: ${formatCurrency(day.sales, currency)}`}
                          style={{ height: `${salesHeight}%` }}
                          className="w-3.5 rounded-t bg-[#005C55] transition-all sm:w-4 dark:bg-[#80D5CB]"
                        />
                        <div
                          title={`Purchases ${day.label}: ${formatCurrency(day.purchases, currency)}`}
                          style={{ height: `${purHeight}%` }}
                          className="w-3.5 rounded-t bg-[#7F4025]/80 transition-all sm:w-4 dark:bg-[#FFB598]"
                        />
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
            <div className="mt-2 grid grid-cols-7 gap-3 pl-16 text-center text-[11px] text-[#6E7977] tabular-nums sm:pl-20 dark:text-[#889391]">
              {data.trend.map((day) => (
                <span key={day.date}>{day.label}</span>
              ))}
            </div>
          </div>
        </div>

        {/* Category Valuation Breakdown */}
        <div className="rounded-xl border border-[#D9E5E2] bg-white p-5 lg:col-span-5 dark:border-[#3E4947] dark:bg-[#181C1C]">
          <h2 className="font-display text-base font-semibold text-[#181C1C] dark:text-[#E0E3E1]">
            Stock Valuation by Category
          </h2>
          <p className="text-xs text-[#6E7977] dark:text-[#889391]">
            Current cost value distributed across product categories
          </p>

          <div className="mt-5 space-y-4">
            {data.categoryValuation.map((cat) => {
              const pct = Math.max(2, Math.round((cat.valuation / maxCatVal) * 100));
              return (
                <div key={cat.categoryName}>
                  <div className="flex items-baseline justify-between gap-2 text-xs">
                    <span className="truncate font-medium text-[#181C1C] dark:text-[#E0E3E1]">
                      {cat.categoryName}
                    </span>
                    <span className="shrink-0 font-mono text-[#3E4947] tabular-nums dark:text-[#BDC9C6]">
                      {formatCurrency(cat.valuation, currency)}
                    </span>
                  </div>
                  <div className="mt-1.5 h-2 w-full overflow-hidden rounded-full bg-[#EBEFED] dark:bg-[#262B2A]">
                    <div
                      style={{ width: `${pct}%` }}
                      className="h-full rounded-full bg-[#005C55] dark:bg-[#80D5CB]"
                    />
                  </div>
                  <div className="mt-1 text-[11px] text-[#6E7977] tabular-nums dark:text-[#889391]">
                    {cat.productCount} {cat.productCount === 1 ? 'SKU' : 'SKUs'} · {formatNumber(cat.totalUnits)} units
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      </section>

      {/* Bottom Operational Grids */}
      <section className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        {/* Low Stock Watchlist */}
        <div className="rounded-xl border border-[#D9E5E2] bg-white lg:col-span-6 dark:border-[#3E4947] dark:bg-[#181C1C]">
          <div className="flex items-center justify-between border-b border-[#EBEFED] px-5 py-4 dark:border-[#262B2A]">
            <div>
              <h2 className="font-display text-base font-semibold text-[#181C1C] dark:text-[#E0E3E1]">
                Low & Out-of-Stock Watchlist
              </h2>
            </div>
            {can('products.view') && (
              <button
                type="button"
                onClick={() => onNavigate('products')}
                className="inline-flex items-center gap-1 text-xs font-medium text-[#005C55] hover:underline dark:text-[#80D5CB]"
              >
                <span>View catalog</span>
                <ArrowRight className="h-3.5 w-3.5" />
              </button>
            )}
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-[#F1F4F3] text-[#3E4947] dark:bg-[#1C2020] dark:text-[#BDC9C6]">
                <tr>
                  <th className="px-4 py-2.5 font-medium">Product</th>
                  <th className="px-4 py-2.5 font-medium text-right">Stock</th>
                  <th className="px-4 py-2.5 font-medium text-right">Min</th>
                  <th className="px-4 py-2.5 font-medium">Health</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#EBEFED] dark:divide-[#262B2A]">
                {data.lowStockProducts.length === 0 ? (
                  <tr>
                    <td colSpan={4} className="px-4 py-8 text-center text-[#6E7977]">
                      All active products are above minimum stock thresholds.
                    </td>
                  </tr>
                ) : (
                  data.lowStockProducts.map((p) => {
                    const health = computeStockStatus(p.stock_quantity, p.min_stock_threshold);
                    return (
                      <tr key={p.id} className="hover:bg-[#F7FAF8] dark:hover:bg-[#1C2020]">
                        <td className="px-4 py-3">
                          <div className="font-medium text-[#181C1C] dark:text-[#E0E3E1]">{p.name}</div>
                          <div className="font-mono text-[11px] text-[#6E7977]">{p.sku}</div>
                        </td>
                        <td className="px-4 py-3 text-right font-mono font-semibold tabular-nums">
                          {formatNumber(p.stock_quantity)} {p.unit}
                        </td>
                        <td className="px-4 py-3 text-right font-mono text-[#6E7977] tabular-nums">
                          {formatNumber(p.min_stock_threshold)}
                        </td>
                        <td className="px-4 py-3">
                          <StatusTag
                            withIcon
                            tone={health === 'out_of_stock' ? 'error' : 'warning'}
                            label={health === 'out_of_stock' ? 'Out of Stock' : 'Low Stock'}
                          />
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        </div>

        {/* Recent Inventory Movements */}
        <div className="rounded-xl border border-[#D9E5E2] bg-white lg:col-span-6 dark:border-[#3E4947] dark:bg-[#181C1C]">
          <div className="flex items-center justify-between border-b border-[#EBEFED] px-5 py-4 dark:border-[#262B2A]">
            <h2 className="font-display text-base font-semibold text-[#181C1C] dark:text-[#E0E3E1]">
              Recent Stock Movements
            </h2>
            {can('inventory.view') && (
              <button
                type="button"
                onClick={() => onNavigate('inventory')}
                className="inline-flex items-center gap-1 text-xs font-medium text-[#005C55] hover:underline dark:text-[#80D5CB]"
              >
                <span>Full ledger</span>
                <ArrowRight className="h-3.5 w-3.5" />
              </button>
            )}
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-[#F1F4F3] text-[#3E4947] dark:bg-[#1C2020] dark:text-[#BDC9C6]">
                <tr>
                  <th className="px-4 py-2.5 font-medium">Product</th>
                  <th className="px-4 py-2.5 font-medium">Type</th>
                  <th className="px-4 py-2.5 font-medium text-right">Delta</th>
                  <th className="px-4 py-2.5 font-medium text-right">New Qty</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#EBEFED] dark:divide-[#262B2A]">
                {data.recentMovements.length === 0 ? (
                  <tr>
                    <td colSpan={4} className="px-4 py-8 text-center text-[#6E7977]">
                      No movements logged yet.
                    </td>
                  </tr>
                ) : (
                  data.recentMovements.map((m) => (
                    <tr key={m.id} className="hover:bg-[#F7FAF8] dark:hover:bg-[#1C2020]">
                      <td className="px-4 py-3">
                        <div className="font-medium text-[#181C1C] dark:text-[#E0E3E1]">{m.product_name}</div>
                        <div className="text-[11px] text-[#6E7977] tabular-nums">
                          {m.user_name} · {formatDateTime(m.created_at)}
                        </div>
                      </td>
                      <td className="px-4 py-3 text-[#3E4947] capitalize dark:text-[#BDC9C6]">
                        {m.movement_type.replace(/_/g, ' ')}
                      </td>
                      <td
                        className={`px-4 py-3 text-right font-mono font-semibold tabular-nums ${
                          m.quantity > 0
                            ? 'text-[#15803D] dark:text-[#86EFAC]'
                            : 'text-[#BA1A1A] dark:text-[#FFB4AB]'
                        }`}
                      >
                        {m.quantity > 0 ? `+${m.quantity}` : m.quantity}
                      </td>
                      <td className="px-4 py-3 text-right font-mono tabular-nums">{m.new_quantity}</td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      </section>
    </div>
  );
}
