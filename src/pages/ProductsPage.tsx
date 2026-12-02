import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Archive, Edit3, Plus, Search } from 'lucide-react';
import { Modal } from '../components/ui/Modal.tsx';
import { EmptyState, StatusTag } from '../components/ui/StatusTag.tsx';
import { useAuth } from '../context/AuthContext.tsx';
import { ApiError, apiRequest } from '../lib/api.ts';
import { computeStockStatus, formatCurrency, formatNumber } from '../shared/calculations.ts';
import type { Category, Product, Supplier } from '../shared/types.ts';

interface ProductFormState {
  id?: number;
  name: string;
  sku: string;
  barcode: string;
  brand: string;
  category_id: string;
  supplier_id: string;
  cost_price: string;
  selling_price: string;
  opening_stock: string;
  min_stock_threshold: string;
  unit: string;
  status: 'active' | 'inactive';
  description: string;
  current_stock?: number;
}

const INITIAL_FORM: ProductFormState = {
  name: '',
  sku: '',
  barcode: '',
  brand: '',
  category_id: '',
  supplier_id: '',
  cost_price: '',
  selling_price: '',
  opening_stock: '0',
  min_stock_threshold: '5',
  unit: 'pcs',
  status: 'active',
  description: '',
};

export function ProductsPage() {
  const { settings, can, refreshNotifications } = useAuth();
  const currency = settings?.currency_symbol ?? '₦';

  const [products, setProducts] = useState<Product[]>([]);
  const [categories, setCategories] = useState<Category[]>([]);
  const [suppliers, setSuppliers] = useState<Supplier[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [search, setSearch] = useState('');
  const [categoryFilter, setCategoryFilter] = useState('');
  const [statusFilter, setStatusFilter] = useState('');
  const [sortBy, setSortBy] = useState<'name' | 'stock' | 'price'>('name');

  const [modalOpen, setModalOpen] = useState(false);
  const [form, setForm] = useState<ProductFormState>(INITIAL_FORM);
  const [formError, setFormError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const loadAll = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [prodRes, catRes, supRes] = await Promise.all([
        apiRequest<{ products: Product[] }>('/api/products'),
        apiRequest<{ categories: Category[] }>('/api/categories'),
        apiRequest<{ suppliers: Supplier[] }>('/api/suppliers'),
      ]);
      setProducts(prodRes.products);
      setCategories(catRes.categories);
      setSuppliers(supRes.suppliers);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load products.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadAll();
  }, [loadAll]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return products
      .filter((p) => {
        if (categoryFilter && String(p.category_id) !== categoryFilter) return false;
        if (statusFilter === 'low_stock') {
          if (computeStockStatus(p.stock_quantity, p.min_stock_threshold) === 'in_stock') return false;
        } else if (statusFilter && p.status !== statusFilter) {
          return false;
        }
        if (q) {
          const hay = `${p.name} ${p.sku} ${p.barcode ?? ''} ${p.brand}`.toLowerCase();
          if (!hay.includes(q)) return false;
        }
        return true;
      })
      .sort((a, b) => {
        if (sortBy === 'stock') return a.stock_quantity - b.stock_quantity;
        if (sortBy === 'price') return b.selling_price - a.selling_price;
        return a.name.localeCompare(b.name);
      });
  }, [products, search, categoryFilter, statusFilter, sortBy]);

  const openCreate = () => {
    setForm({
      ...INITIAL_FORM,
      category_id: categories[0] ? String(categories[0].id) : '',
    });
    setFormError(null);
    setModalOpen(true);
  };

  const openEdit = (p: Product) => {
    setForm({
      id: p.id,
      name: p.name,
      sku: p.sku,
      barcode: p.barcode ?? '',
      brand: p.brand,
      category_id: String(p.category_id),
      supplier_id: p.supplier_id ? String(p.supplier_id) : '',
      cost_price: String(p.cost_price),
      selling_price: String(p.selling_price),
      opening_stock: String(p.stock_quantity),
      current_stock: p.stock_quantity,
      min_stock_threshold: String(p.min_stock_threshold),
      unit: p.unit,
      status: p.status,
      description: p.description,
    });
    setFormError(null);
    setModalOpen(true);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);
    setSaving(true);
    try {
      const payload = {
        category_id: Number(form.category_id),
        supplier_id: form.supplier_id ? Number(form.supplier_id) : null,
        name: form.name,
        sku: form.sku,
        barcode: form.barcode || null,
        brand: form.brand,
        cost_price: Number(form.cost_price),
        selling_price: Number(form.selling_price),
        opening_stock: form.id ? undefined : Number(form.opening_stock || 0),
        min_stock_threshold: Number(form.min_stock_threshold || 0),
        unit: form.unit,
        status: form.status,
        description: form.description,
      };
      if (form.id) {
        await apiRequest(`/api/products/${form.id}`, {
          method: 'PUT',
          body: JSON.stringify(payload),
        });
      } else {
        await apiRequest('/api/products', {
          method: 'POST',
          body: JSON.stringify(payload),
        });
      }
      setModalOpen(false);
      await Promise.all([loadAll(), refreshNotifications()]);
    } catch (err) {
      setFormError(err instanceof ApiError ? err.message : 'Unable to save product.');
    } finally {
      setSaving(false);
    }
  };

  const handleArchive = async (p: Product) => {
    try {
      await apiRequest(`/api/products/${p.id}`, { method: 'DELETE' });
      await loadAll();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Unable to archive product.');
    }
  };

  return (
    <div className="space-y-5">
      {/* Toolbar */}
      <div className="flex flex-col gap-3 rounded-xl border border-[#D9E5E2] bg-white p-4 lg:flex-row lg:items-center lg:justify-between dark:border-[#3E4947] dark:bg-[#181C1C]">
        <div className="grid flex-1 grid-cols-1 gap-2.5 sm:flex sm:flex-wrap sm:items-center">
          <div className="relative sm:min-w-[220px] sm:flex-1 sm:max-w-xs">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#6E7977]" />
            <input
              type="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search name, SKU, barcode..."
              aria-label="Search products"
              className="w-full rounded-lg border border-[#BDC9C6] bg-white py-2 pl-9 pr-3 text-sm text-[#181C1C] outline-none focus:border-[#005C55] dark:border-[#3E4947] dark:bg-[#1C2020] dark:text-[#E0E3E1]"
            />
          </div>

          <select
            value={categoryFilter}
            onChange={(e) => setCategoryFilter(e.target.value)}
            aria-label="Filter by category"
            className="w-full rounded-lg border border-[#BDC9C6] bg-white px-3 py-2 text-sm text-[#181C1C] outline-none focus:border-[#005C55] sm:w-auto dark:border-[#3E4947] dark:bg-[#1C2020] dark:text-[#E0E3E1]"
          >
            <option value="">All Categories</option>
            {categories.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </select>

          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            aria-label="Filter by status"
            className="w-full rounded-lg border border-[#BDC9C6] bg-white px-3 py-2 text-sm text-[#181C1C] outline-none focus:border-[#005C55] sm:w-auto dark:border-[#3E4947] dark:bg-[#1C2020] dark:text-[#E0E3E1]"
          >
            <option value="">All Status</option>
            <option value="active">Active</option>
            <option value="inactive">Inactive</option>
            <option value="low_stock">Low / Out of Stock</option>
          </select>

          <select
            value={sortBy}
            onChange={(e) => setSortBy(e.target.value as 'name' | 'stock' | 'price')}
            aria-label="Sort products"
            className="w-full rounded-lg border border-[#BDC9C6] bg-white px-3 py-2 text-sm text-[#181C1C] outline-none focus:border-[#005C55] sm:w-auto dark:border-[#3E4947] dark:bg-[#1C2020] dark:text-[#E0E3E1]"
          >
            <option value="name">Sort: Name</option>
            <option value="stock">Sort: Lowest Stock</option>
            <option value="price">Sort: Highest Price</option>
          </select>
        </div>

        {can('products.create') && (
          <button
            type="button"
            onClick={openCreate}
            className="inline-flex shrink-0 items-center justify-center gap-1.5 rounded-lg bg-[#005C55] px-4 py-2 text-sm font-medium text-white whitespace-nowrap transition-colors hover:bg-[#0F766E] dark:bg-[#80D5CB] dark:text-[#003733]"
          >
            <Plus className="h-4 w-4" />
            <span>Add Product</span>
          </button>
        )}
      </div>

      {error && (
        <div role="alert" className="rounded-xl border border-[#BA1A1A]/30 bg-[#FFDAD6] px-4 py-3 text-xs text-[#93000A]">
          {error}
        </div>
      )}

      {loading ? (
        <div className="h-64 animate-pulse rounded-xl border border-[#D9E5E2] bg-white dark:border-[#3E4947] dark:bg-[#181C1C]" />
      ) : filtered.length === 0 ? (
        <EmptyState
          title="No matching products"
          description="Try clearing your search filters or add a new SKU to the catalog."
          actionLabel={can('products.create') ? 'Add Product' : undefined}
          onAction={can('products.create') ? openCreate : undefined}
        />
      ) : (
        <div className="overflow-hidden rounded-xl border border-[#D9E5E2] bg-white dark:border-[#3E4947] dark:bg-[#181C1C]">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs sm:text-sm">
              <thead className="border-b border-[#D9E5E2] bg-[#F1F4F3] text-xs font-medium text-[#3E4947] dark:border-[#3E4947] dark:bg-[#1C2020] dark:text-[#BDC9C6]">
                <tr>
                  <th className="min-w-[220px] px-4 py-3">Product & SKU</th>
                  <th className="min-w-[140px] px-4 py-3">Category</th>
                  <th className="whitespace-nowrap px-4 py-3 text-right">Cost</th>
                  <th className="whitespace-nowrap px-4 py-3 text-right">Selling Price</th>
                  <th className="whitespace-nowrap px-4 py-3 text-right">Stock</th>
                  <th className="whitespace-nowrap px-4 py-3">Health</th>
                  {(can('products.edit') || can('products.archive')) && (
                    <th className="whitespace-nowrap px-4 py-3 text-right">Actions</th>
                  )}
                </tr>
              </thead>
              <tbody className="divide-y divide-[#EBEFED] dark:divide-[#262B2A]">
                {filtered.map((p) => {
                  const health = computeStockStatus(p.stock_quantity, p.min_stock_threshold);
                  return (
                    <tr key={p.id} className="hover:bg-[#F7FAF8] dark:hover:bg-[#1C2020]">
                      <td className="px-4 py-3">
                        <div className="font-medium text-[#181C1C] dark:text-[#E0E3E1]">{p.name}</div>
                        <div className="mt-0.5 text-xs text-[#6E7977]">
                          <span className="font-mono">{p.sku}</span>
                          {p.brand ? ` · ${p.brand}` : ''}
                          {p.status === 'inactive' ? ' · Inactive' : ''}
                        </div>
                      </td>
                      <td className="px-4 py-3 text-xs text-[#3E4947] dark:text-[#BDC9C6]">
                        {p.category_name}
                      </td>
                      <td className="px-4 py-3 text-right font-mono text-xs tabular-nums">
                        {formatCurrency(p.cost_price, currency)}
                      </td>
                      <td className="px-4 py-3 text-right font-mono text-xs font-semibold tabular-nums">
                        {formatCurrency(p.selling_price, currency)}
                      </td>
                      <td className="px-4 py-3 text-right font-mono text-xs tabular-nums">
                        <span className="font-semibold">{formatNumber(p.stock_quantity)}</span>{' '}
                        <span className="text-[#6E7977]">{p.unit}</span>
                      </td>
                      <td className="px-4 py-3">
                        <StatusTag
                          withIcon
                          tone={
                            health === 'out_of_stock'
                              ? 'error'
                              : health === 'low_stock'
                                ? 'warning'
                                : 'success'
                          }
                          label={
                            health === 'out_of_stock'
                              ? 'Out of Stock'
                              : health === 'low_stock'
                                ? 'Low Stock'
                                : 'In Stock'
                          }
                        />
                      </td>
                      {(can('products.edit') || can('products.archive')) && (
                        <td className="px-4 py-3 text-right">
                          <div className="inline-flex items-center gap-1">
                            {can('products.edit') && (
                              <button
                                type="button"
                                onClick={() => openEdit(p)}
                                aria-label={`Edit ${p.name}`}
                                className="rounded p-1.5 text-[#3E4947] hover:bg-[#EBEFED] hover:text-[#181C1C] dark:text-[#BDC9C6] dark:hover:bg-[#262B2A]"
                              >
                                <Edit3 className="h-4 w-4" />
                              </button>
                            )}
                            {can('products.archive') && (
                              <button
                                type="button"
                                onClick={() => void handleArchive(p)}
                                aria-label={`Archive ${p.name}`}
                                className="rounded p-1.5 text-[#6E7977] hover:bg-[#FFDAD6] hover:text-[#93000A] dark:hover:bg-[#93000A]/30"
                              >
                                <Archive className="h-4 w-4" />
                              </button>
                            )}
                          </div>
                        </td>
                      )}
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Create / Edit Modal */}
      <Modal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        title={form.id ? 'Edit Product' : 'Add New Product'}
        subtitle={
          form.id
            ? 'Stock quantity is read-only here. Use Inventory Adjustments or Purchases to change stock.'
            : 'All catalog entries enforce unique SKUs and track stock via immutable ledger movements.'
        }
        size="lg"
      >
        <form onSubmit={handleSave} className="space-y-4">
          {formError && (
            <div role="alert" className="rounded-lg border border-[#BA1A1A]/30 bg-[#FFDAD6] px-3 py-2 text-xs text-[#93000A]">
              {formError}
            </div>
          )}

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div className="sm:col-span-2">
              <label htmlFor="prod-name" className="block text-xs font-medium text-[#3E4947] dark:text-[#BDC9C6]">
                Product Name
              </label>
              <input
                id="prod-name"
                type="text"
                required
                value={form.name}
                onChange={(e) => setForm({ ...form, name: e.target.value })}
                className="mt-1 w-full rounded-lg border border-[#BDC9C6] bg-white px-3 py-2 text-sm outline-none focus:border-[#005C55] dark:border-[#3E4947] dark:bg-[#1C2020]"
              />
            </div>

            <div>
              <label htmlFor="prod-sku" className="block text-xs font-medium text-[#3E4947] dark:text-[#BDC9C6]">
                SKU (Unique)
              </label>
              <input
                id="prod-sku"
                type="text"
                required
                value={form.sku}
                onChange={(e) => setForm({ ...form, sku: e.target.value.toUpperCase() })}
                className="mt-1 w-full rounded-lg border border-[#BDC9C6] bg-white px-3 py-2 font-mono text-sm uppercase outline-none focus:border-[#005C55] dark:border-[#3E4947] dark:bg-[#1C2020]"
              />
            </div>

            <div>
              <label htmlFor="prod-barcode" className="block text-xs font-medium text-[#3E4947] dark:text-[#BDC9C6]">
                Barcode (Optional)
              </label>
              <input
                id="prod-barcode"
                type="text"
                value={form.barcode}
                onChange={(e) => setForm({ ...form, barcode: e.target.value })}
                className="mt-1 w-full rounded-lg border border-[#BDC9C6] bg-white px-3 py-2 font-mono text-sm outline-none focus:border-[#005C55] dark:border-[#3E4947] dark:bg-[#1C2020]"
              />
            </div>

            <div>
              <label htmlFor="prod-cat" className="block text-xs font-medium text-[#3E4947] dark:text-[#BDC9C6]">
                Category
              </label>
              <select
                id="prod-cat"
                required
                value={form.category_id}
                onChange={(e) => setForm({ ...form, category_id: e.target.value })}
                className="mt-1 w-full rounded-lg border border-[#BDC9C6] bg-white px-3 py-2 text-sm outline-none focus:border-[#005C55] dark:border-[#3E4947] dark:bg-[#1C2020]"
              >
                <option value="">Select category...</option>
                {categories.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label htmlFor="prod-sup" className="block text-xs font-medium text-[#3E4947] dark:text-[#BDC9C6]">
                Primary Supplier
              </label>
              <select
                id="prod-sup"
                value={form.supplier_id}
                onChange={(e) => setForm({ ...form, supplier_id: e.target.value })}
                className="mt-1 w-full rounded-lg border border-[#BDC9C6] bg-white px-3 py-2 text-sm outline-none focus:border-[#005C55] dark:border-[#3E4947] dark:bg-[#1C2020]"
              >
                <option value="">None assigned</option>
                {suppliers.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.business_name}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label htmlFor="prod-cost" className="block text-xs font-medium text-[#3E4947] dark:text-[#BDC9C6]">
                Cost Price ({currency})
              </label>
              <input
                id="prod-cost"
                type="number"
                step="0.01"
                min="0"
                required
                value={form.cost_price}
                onChange={(e) => setForm({ ...form, cost_price: e.target.value })}
                className="mt-1 w-full rounded-lg border border-[#BDC9C6] bg-white px-3 py-2 font-mono text-sm tabular-nums outline-none focus:border-[#005C55] dark:border-[#3E4947] dark:bg-[#1C2020]"
              />
            </div>

            <div>
              <label htmlFor="prod-sell" className="block text-xs font-medium text-[#3E4947] dark:text-[#BDC9C6]">
                Selling Price ({currency})
              </label>
              <input
                id="prod-sell"
                type="number"
                step="0.01"
                min="0"
                required
                value={form.selling_price}
                onChange={(e) => setForm({ ...form, selling_price: e.target.value })}
                className="mt-1 w-full rounded-lg border border-[#BDC9C6] bg-white px-3 py-2 font-mono text-sm tabular-nums outline-none focus:border-[#005C55] dark:border-[#3E4947] dark:bg-[#1C2020]"
              />
            </div>

            {form.id ? (
              <div>
                <label htmlFor="prod-stock-ro" className="block text-xs font-medium text-[#3E4947] dark:text-[#BDC9C6]">
                  Current Stock (Read-Only)
                </label>
                <input
                  id="prod-stock-ro"
                  type="text"
                  readOnly
                  disabled
                  value={`${form.current_stock ?? 0} ${form.unit}`}
                  className="mt-1 w-full cursor-not-allowed rounded-lg border border-[#D9E5E2] bg-[#F1F4F3] px-3 py-2 font-mono text-sm text-[#6E7977] dark:border-[#3E4947] dark:bg-[#262B2A]"
                />
              </div>
            ) : (
              <div>
                <label htmlFor="prod-open-stock" className="block text-xs font-medium text-[#3E4947] dark:text-[#BDC9C6]">
                  Opening Stock
                </label>
                <input
                  id="prod-open-stock"
                  type="number"
                  step="0.001"
                  min="0"
                  value={form.opening_stock}
                  onChange={(e) => setForm({ ...form, opening_stock: e.target.value })}
                  className="mt-1 w-full rounded-lg border border-[#BDC9C6] bg-white px-3 py-2 font-mono text-sm tabular-nums outline-none focus:border-[#005C55] dark:border-[#3E4947] dark:bg-[#1C2020]"
                />
              </div>
            )}

            <div>
              <label htmlFor="prod-min" className="block text-xs font-medium text-[#3E4947] dark:text-[#BDC9C6]">
                Min Stock Alert Threshold
              </label>
              <input
                id="prod-min"
                type="number"
                step="0.001"
                min="0"
                required
                value={form.min_stock_threshold}
                onChange={(e) => setForm({ ...form, min_stock_threshold: e.target.value })}
                className="mt-1 w-full rounded-lg border border-[#BDC9C6] bg-white px-3 py-2 font-mono text-sm tabular-nums outline-none focus:border-[#005C55] dark:border-[#3E4947] dark:bg-[#1C2020]"
              />
            </div>

            <div>
              <label htmlFor="prod-unit" className="block text-xs font-medium text-[#3E4947] dark:text-[#BDC9C6]">
                Unit
              </label>
              <input
                id="prod-unit"
                type="text"
                required
                value={form.unit}
                onChange={(e) => setForm({ ...form, unit: e.target.value })}
                placeholder="pcs, box, kg, pack"
                className="mt-1 w-full rounded-lg border border-[#BDC9C6] bg-white px-3 py-2 text-sm outline-none focus:border-[#005C55] dark:border-[#3E4947] dark:bg-[#1C2020]"
              />
            </div>

            <div>
              <label htmlFor="prod-status" className="block text-xs font-medium text-[#3E4947] dark:text-[#BDC9C6]">
                Status
              </label>
              <select
                id="prod-status"
                value={form.status}
                onChange={(e) => setForm({ ...form, status: e.target.value as 'active' | 'inactive' })}
                className="mt-1 w-full rounded-lg border border-[#BDC9C6] bg-white px-3 py-2 text-sm outline-none focus:border-[#005C55] dark:border-[#3E4947] dark:bg-[#1C2020]"
              >
                <option value="active">Active</option>
                <option value="inactive">Inactive</option>
              </select>
            </div>
          </div>

          <div className="flex justify-end gap-3 border-t border-[#EBEFED] pt-4 dark:border-[#262B2A]">
            <button
              type="button"
              onClick={() => setModalOpen(false)}
              className="rounded-lg border border-[#BDC9C6] px-4 py-2 text-sm font-medium text-[#3E4947] hover:bg-[#F1F4F3] dark:border-[#3E4947] dark:text-[#BDC9C6]"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={saving}
              className="rounded-lg bg-[#005C55] px-4 py-2 text-sm font-medium text-white hover:bg-[#0F766E] disabled:opacity-60 dark:bg-[#80D5CB] dark:text-[#003733]"
            >
              {saving ? 'Saving...' : form.id ? 'Save Changes' : 'Create Product'}
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
