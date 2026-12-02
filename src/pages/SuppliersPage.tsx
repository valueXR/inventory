import React, { useCallback, useEffect, useState } from 'react';
import { Edit3, Plus } from 'lucide-react';
import { Modal } from '../components/ui/Modal.tsx';
import { EmptyState, StatusTag } from '../components/ui/StatusTag.tsx';
import { useAuth } from '../context/AuthContext.tsx';
import { ApiError, apiRequest } from '../lib/api.ts';
import type { Supplier } from '../shared/types.ts';

interface SupplierForm {
  id?: number;
  business_name: string;
  contact_person: string;
  phone: string;
  email: string;
  address: string;
  notes: string;
  is_active: boolean;
}

const EMPTY_SUP: SupplierForm = {
  business_name: '',
  contact_person: '',
  phone: '',
  email: '',
  address: '',
  notes: '',
  is_active: true,
};

export function SuppliersPage() {
  const { can } = useAuth();
  const [suppliers, setSuppliers] = useState<Supplier[]>([]);
  const [loading, setLoading] = useState(true);
  const [modalOpen, setModalOpen] = useState(false);
  const [form, setForm] = useState<SupplierForm>(EMPTY_SUP);
  const [formError, setFormError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const loadSuppliers = useCallback(async () => {
    setLoading(true);
    try {
      const res = await apiRequest<{ suppliers: Supplier[] }>('/api/suppliers');
      setSuppliers(res.suppliers);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadSuppliers();
  }, [loadSuppliers]);

  const openCreate = () => {
    setForm(EMPTY_SUP);
    setFormError(null);
    setModalOpen(true);
  };

  const openEdit = (s: Supplier) => {
    setForm({
      id: s.id,
      business_name: s.business_name,
      contact_person: s.contact_person,
      phone: s.phone,
      email: s.email,
      address: s.address,
      notes: s.notes,
      is_active: s.is_active,
    });
    setFormError(null);
    setModalOpen(true);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);
    setSaving(true);
    try {
      if (form.id) {
        await apiRequest(`/api/suppliers/${form.id}`, {
          method: 'PUT',
          body: JSON.stringify(form),
        });
      } else {
        await apiRequest('/api/suppliers', {
          method: 'POST',
          body: JSON.stringify(form),
        });
      }
      setModalOpen(false);
      await loadSuppliers();
    } catch (err) {
      setFormError(err instanceof ApiError ? err.message : 'Unable to save supplier.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[#D9E5E2] bg-white p-4 dark:border-[#3E4947] dark:bg-[#181C1C]">
        <div>
          <h2 className="font-display text-base font-semibold text-[#181C1C] dark:text-[#E0E3E1]">
            Supplier Directory
          </h2>
          <p className="text-xs text-[#6E7977] dark:text-[#889391]">
            Manage vendors for purchase orders and catalog sourcing.
          </p>
        </div>
        {can('suppliers.manage') && (
          <button
            type="button"
            onClick={openCreate}
            className="inline-flex items-center gap-1.5 rounded-lg bg-[#005C55] px-4 py-2 text-sm font-medium text-white hover:bg-[#0F766E] dark:bg-[#80D5CB] dark:text-[#003733]"
          >
            <Plus className="h-4 w-4" />
            <span>Add Supplier</span>
          </button>
        )}
      </div>

      {loading ? (
        <div className="h-48 animate-pulse rounded-xl border border-[#D9E5E2] bg-white dark:border-[#3E4947] dark:bg-[#181C1C]" />
      ) : suppliers.length === 0 ? (
        <EmptyState
          title="No suppliers recorded"
          description="Add your wholesale vendors to create purchase orders."
          actionLabel={can('suppliers.manage') ? 'Add Supplier' : undefined}
          onAction={can('suppliers.manage') ? openCreate : undefined}
        />
      ) : (
        <div className="overflow-hidden rounded-xl border border-[#D9E5E2] bg-white dark:border-[#3E4947] dark:bg-[#181C1C]">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs sm:text-sm">
              <thead className="border-b border-[#D9E5E2] bg-[#F1F4F3] text-xs font-medium text-[#3E4947] dark:border-[#3E4947] dark:bg-[#1C2020] dark:text-[#BDC9C6]">
                <tr>
                  <th className="px-4 py-3">Business Name</th>
                  <th className="px-4 py-3">Contact</th>
                  <th className="px-4 py-3">Address</th>
                  <th className="px-4 py-3">Status</th>
                  {can('suppliers.manage') && <th className="px-4 py-3 text-right">Actions</th>}
                </tr>
              </thead>
              <tbody className="divide-y divide-[#EBEFED] dark:divide-[#262B2A]">
                {suppliers.map((s) => (
                  <tr key={s.id} className="hover:bg-[#F7FAF8] dark:hover:bg-[#1C2020]">
                    <td className="px-4 py-3">
                      <div className="font-medium text-[#181C1C] dark:text-[#E0E3E1]">{s.business_name}</div>
                      {s.notes && <div className="text-xs text-[#6E7977]">{s.notes}</div>}
                    </td>
                    <td className="px-4 py-3 text-xs">
                      <div className="font-medium">{s.contact_person || '—'}</div>
                      <div className="text-[#6E7977]">
                        {s.phone} {s.email ? `· ${s.email}` : ''}
                      </div>
                    </td>
                    <td className="px-4 py-3 text-xs text-[#3E4947] dark:text-[#BDC9C6]">
                      {s.address || '—'}
                    </td>
                    <td className="px-4 py-3">
                      <StatusTag
                        tone={s.is_active ? 'success' : 'neutral'}
                        label={s.is_active ? 'Active' : 'Inactive'}
                      />
                    </td>
                    {can('suppliers.manage') && (
                      <td className="px-4 py-3 text-right">
                        <button
                          type="button"
                          onClick={() => openEdit(s)}
                          aria-label={`Edit ${s.business_name}`}
                          className="rounded p-1.5 text-[#3E4947] hover:bg-[#EBEFED] dark:text-[#BDC9C6] dark:hover:bg-[#262B2A]"
                        >
                          <Edit3 className="h-4 w-4" />
                        </button>
                      </td>
                    )}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      <Modal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        title={form.id ? 'Edit Supplier' : 'Add Supplier'}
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
              <label htmlFor="sup-name" className="block text-xs font-medium text-[#3E4947] dark:text-[#BDC9C6]">
                Business Name
              </label>
              <input
                id="sup-name"
                type="text"
                required
                value={form.business_name}
                onChange={(e) => setForm({ ...form, business_name: e.target.value })}
                className="mt-1 w-full rounded-lg border border-[#BDC9C6] bg-white px-3 py-2 text-sm outline-none focus:border-[#005C55] dark:border-[#3E4947] dark:bg-[#1C2020]"
              />
            </div>
            <div>
              <label htmlFor="sup-contact" className="block text-xs font-medium text-[#3E4947] dark:text-[#BDC9C6]">
                Contact Person
              </label>
              <input
                id="sup-contact"
                type="text"
                value={form.contact_person}
                onChange={(e) => setForm({ ...form, contact_person: e.target.value })}
                className="mt-1 w-full rounded-lg border border-[#BDC9C6] bg-white px-3 py-2 text-sm outline-none focus:border-[#005C55] dark:border-[#3E4947] dark:bg-[#1C2020]"
              />
            </div>
            <div>
              <label htmlFor="sup-phone" className="block text-xs font-medium text-[#3E4947] dark:text-[#BDC9C6]">
                Phone
              </label>
              <input
                id="sup-phone"
                type="text"
                value={form.phone}
                onChange={(e) => setForm({ ...form, phone: e.target.value })}
                className="mt-1 w-full rounded-lg border border-[#BDC9C6] bg-white px-3 py-2 text-sm outline-none focus:border-[#005C55] dark:border-[#3E4947] dark:bg-[#1C2020]"
              />
            </div>
            <div>
              <label htmlFor="sup-email" className="block text-xs font-medium text-[#3E4947] dark:text-[#BDC9C6]">
                Email
              </label>
              <input
                id="sup-email"
                type="email"
                value={form.email}
                onChange={(e) => setForm({ ...form, email: e.target.value })}
                className="mt-1 w-full rounded-lg border border-[#BDC9C6] bg-white px-3 py-2 text-sm outline-none focus:border-[#005C55] dark:border-[#3E4947] dark:bg-[#1C2020]"
              />
            </div>
            <div>
              <label htmlFor="sup-status" className="block text-xs font-medium text-[#3E4947] dark:text-[#BDC9C6]">
                Status
              </label>
              <select
                id="sup-status"
                value={form.is_active ? 'active' : 'inactive'}
                onChange={(e) => setForm({ ...form, is_active: e.target.value === 'active' })}
                className="mt-1 w-full rounded-lg border border-[#BDC9C6] bg-white px-3 py-2 text-sm outline-none focus:border-[#005C55] dark:border-[#3E4947] dark:bg-[#1C2020]"
              >
                <option value="active">Active</option>
                <option value="inactive">Inactive</option>
              </select>
            </div>
            <div className="sm:col-span-2">
              <label htmlFor="sup-addr" className="block text-xs font-medium text-[#3E4947] dark:text-[#BDC9C6]">
                Address
              </label>
              <input
                id="sup-addr"
                type="text"
                value={form.address}
                onChange={(e) => setForm({ ...form, address: e.target.value })}
                className="mt-1 w-full rounded-lg border border-[#BDC9C6] bg-white px-3 py-2 text-sm outline-none focus:border-[#005C55] dark:border-[#3E4947] dark:bg-[#1C2020]"
              />
            </div>
            <div className="sm:col-span-2">
              <label htmlFor="sup-notes" className="block text-xs font-medium text-[#3E4947] dark:text-[#BDC9C6]">
                Notes / Terms
              </label>
              <input
                id="sup-notes"
                type="text"
                value={form.notes}
                onChange={(e) => setForm({ ...form, notes: e.target.value })}
                className="mt-1 w-full rounded-lg border border-[#BDC9C6] bg-white px-3 py-2 text-sm outline-none focus:border-[#005C55] dark:border-[#3E4947] dark:bg-[#1C2020]"
              />
            </div>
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
              {saving ? 'Saving...' : 'Save Supplier'}
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
