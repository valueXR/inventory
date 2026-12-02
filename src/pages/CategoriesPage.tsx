import React, { useCallback, useEffect, useState } from 'react';
import { Edit3, Plus, Trash2 } from 'lucide-react';
import { Modal } from '../components/ui/Modal.tsx';
import { EmptyState } from '../components/ui/StatusTag.tsx';
import { useAuth } from '../context/AuthContext.tsx';
import { ApiError, apiRequest } from '../lib/api.ts';
import type { Category } from '../shared/types.ts';

export function CategoriesPage() {
  const { can } = useAuth();
  const [categories, setCategories] = useState<Category[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [modalOpen, setModalOpen] = useState(false);
  const [editingId, setEditingId] = useState<number | null>(null);
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [formError, setFormError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const loadCategories = useCallback(async () => {
    setLoading(true);
    try {
      const res = await apiRequest<{ categories: Category[] }>('/api/categories');
      setCategories(res.categories);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load categories.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadCategories();
  }, [loadCategories]);

  const openCreate = () => {
    setEditingId(null);
    setName('');
    setDescription('');
    setFormError(null);
    setModalOpen(true);
  };

  const openEdit = (c: Category) => {
    setEditingId(c.id);
    setName(c.name);
    setDescription(c.description);
    setFormError(null);
    setModalOpen(true);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);
    setSaving(true);
    try {
      if (editingId) {
        await apiRequest(`/api/categories/${editingId}`, {
          method: 'PUT',
          body: JSON.stringify({ name, description }),
        });
      } else {
        await apiRequest('/api/categories', {
          method: 'POST',
          body: JSON.stringify({ name, description }),
        });
      }
      setModalOpen(false);
      await loadCategories();
    } catch (err) {
      setFormError(err instanceof ApiError ? err.message : 'Unable to save category.');
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async (c: Category) => {
    setError(null);
    try {
      await apiRequest(`/api/categories/${c.id}`, { method: 'DELETE' });
      await loadCategories();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Unable to delete category.');
    }
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[#D9E5E2] bg-white p-4 dark:border-[#3E4947] dark:bg-[#181C1C]">
        <div>
          <h2 className="font-display text-base font-semibold text-[#181C1C] dark:text-[#E0E3E1]">
            Product Categories
          </h2>
          <p className="text-xs text-[#6E7977] dark:text-[#889391]">
            Categories with assigned products are protected from accidental deletion.
          </p>
        </div>
        {can('categories.manage') && (
          <button
            type="button"
            onClick={openCreate}
            className="inline-flex items-center gap-1.5 rounded-lg bg-[#005C55] px-4 py-2 text-sm font-medium text-white hover:bg-[#0F766E] dark:bg-[#80D5CB] dark:text-[#003733]"
          >
            <Plus className="h-4 w-4" />
            <span>Add Category</span>
          </button>
        )}
      </div>

      {error && (
        <div role="alert" className="rounded-xl border border-[#BA1A1A]/30 bg-[#FFDAD6] px-4 py-3 text-xs font-medium text-[#93000A]">
          {error}
        </div>
      )}

      {loading ? (
        <div className="h-48 animate-pulse rounded-xl border border-[#D9E5E2] bg-white dark:border-[#3E4947] dark:bg-[#181C1C]" />
      ) : categories.length === 0 ? (
        <EmptyState
          title="No categories configured"
          description="Create categories to organize your inventory catalog."
          actionLabel={can('categories.manage') ? 'Add Category' : undefined}
          onAction={can('categories.manage') ? openCreate : undefined}
        />
      ) : (
        <div className="overflow-hidden rounded-xl border border-[#D9E5E2] bg-white dark:border-[#3E4947] dark:bg-[#181C1C]">
          <table className="w-full text-left text-sm">
            <thead className="border-b border-[#D9E5E2] bg-[#F1F4F3] text-xs font-medium text-[#3E4947] dark:border-[#3E4947] dark:bg-[#1C2020] dark:text-[#BDC9C6]">
              <tr>
                <th className="px-4 py-3">Category</th>
                <th className="px-4 py-3">Description</th>
                <th className="px-4 py-3 text-right">Assigned Products</th>
                {can('categories.manage') && <th className="px-4 py-3 text-right">Actions</th>}
              </tr>
            </thead>
            <tbody className="divide-y divide-[#EBEFED] dark:divide-[#262B2A]">
              {categories.map((c) => (
                <tr key={c.id} className="hover:bg-[#F7FAF8] dark:hover:bg-[#1C2020]">
                  <td className="px-4 py-3">
                    <div className="font-medium text-[#181C1C] dark:text-[#E0E3E1]">{c.name}</div>
                    <div className="font-mono text-xs text-[#6E7977]">{c.slug}</div>
                  </td>
                  <td className="px-4 py-3 text-xs text-[#3E4947] dark:text-[#BDC9C6]">
                    {c.description || '—'}
                  </td>
                  <td className="px-4 py-3 text-right font-mono text-xs font-semibold tabular-nums">
                    {c.product_count ?? 0}
                  </td>
                  {can('categories.manage') && (
                    <td className="px-4 py-3 text-right">
                      <div className="inline-flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() => openEdit(c)}
                          aria-label={`Edit ${c.name}`}
                          className="rounded p-1.5 text-[#3E4947] hover:bg-[#EBEFED] dark:text-[#BDC9C6] dark:hover:bg-[#262B2A]"
                        >
                          <Edit3 className="h-4 w-4" />
                        </button>
                        <button
                          type="button"
                          onClick={() => void handleDelete(c)}
                          aria-label={`Delete ${c.name}`}
                          className="rounded p-1.5 text-[#6E7977] hover:bg-[#FFDAD6] hover:text-[#93000A]"
                        >
                          <Trash2 className="h-4 w-4" />
                        </button>
                      </div>
                    </td>
                  )}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      <Modal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        title={editingId ? 'Edit Category' : 'Add Category'}
      >
        <form onSubmit={handleSave} className="space-y-4">
          {formError && (
            <div role="alert" className="rounded-lg border border-[#BA1A1A]/30 bg-[#FFDAD6] px-3 py-2 text-xs text-[#93000A]">
              {formError}
            </div>
          )}
          <div>
            <label htmlFor="cat-name" className="block text-xs font-medium text-[#3E4947] dark:text-[#BDC9C6]">
              Category Name
            </label>
            <input
              id="cat-name"
              type="text"
              required
              value={name}
              onChange={(e) => setName(e.target.value)}
              className="mt-1 w-full rounded-lg border border-[#BDC9C6] bg-white px-3 py-2 text-sm outline-none focus:border-[#005C55] dark:border-[#3E4947] dark:bg-[#1C2020]"
            />
          </div>
          <div>
            <label htmlFor="cat-desc" className="block text-xs font-medium text-[#3E4947] dark:text-[#BDC9C6]">
              Description
            </label>
            <textarea
              id="cat-desc"
              rows={3}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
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
              {saving ? 'Saving...' : 'Save Category'}
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
