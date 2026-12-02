import React, { useState } from 'react';
import { Check } from 'lucide-react';
import { useAuth } from '../context/AuthContext.tsx';
import { ApiError, apiRequest } from '../lib/api.ts';
import type { BusinessSettings } from '../shared/types.ts';

export function SettingsPage() {
  const { settings, updateSettingsState } = useAuth();
  const [form, setForm] = useState({
    business_name: settings?.business_name ?? '',
    address: settings?.address ?? '',
    phone: settings?.phone ?? '',
    email: settings?.email ?? '',
    currency_code: settings?.currency_code ?? 'NGN',
    currency_symbol: settings?.currency_symbol ?? '₦',
    date_format: settings?.date_format ?? 'd M Y',
    tax_rate: String(settings?.tax_rate ?? 7.5),
    tax_enabled: Boolean(settings?.tax_enabled),
    receipt_footer: settings?.receipt_footer ?? '',
    low_stock_email_enabled: Boolean(settings?.low_stock_email_enabled),
  });
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [savedNotice, setSavedNotice] = useState(false);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setError(null);
    setSavedNotice(false);
    try {
      const res = await apiRequest<{ settings: BusinessSettings }>('/api/settings', {
        method: 'PUT',
        body: JSON.stringify({
          ...form,
          tax_rate: Number(form.tax_rate),
        }),
      });
      updateSettingsState(res.settings);
      setSavedNotice(true);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Unable to update settings.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <form
      onSubmit={handleSave}
      className="max-w-3xl space-y-6 rounded-xl border border-[#D9E5E2] bg-white p-6 dark:border-[#3E4947] dark:bg-[#181C1C]"
    >
      <div>
        <h2 className="font-display text-base font-semibold text-[#181C1C] dark:text-[#E0E3E1]">
          Business & Tax Configuration
        </h2>
        <p className="mt-1 text-xs text-[#6E7977] dark:text-[#889391]">
          Configure company identity, currency formatting, POS VAT rate, and receipt messaging.
        </p>
      </div>

      {error && (
        <div role="alert" className="rounded-lg border border-[#BA1A1A]/30 bg-[#FFDAD6] px-3 py-2 text-xs text-[#93000A]">
          {error}
        </div>
      )}
      {savedNotice && (
        <div className="flex items-center gap-2 rounded-lg bg-[#DCFCE7] px-3 py-2 text-xs font-medium text-[#14532D]">
          <Check className="h-4 w-4" />
          <span>Settings saved and audit log recorded.</span>
        </div>
      )}

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <div className="sm:col-span-2">
          <label htmlFor="set-biz" className="block text-xs font-medium text-[#3E4947] dark:text-[#BDC9C6]">
            Business Name
          </label>
          <input
            id="set-biz"
            type="text"
            required
            value={form.business_name}
            onChange={(e) => setForm({ ...form, business_name: e.target.value })}
            className="mt-1 w-full rounded-lg border border-[#BDC9C6] bg-white px-3 py-2 text-sm outline-none focus:border-[#005C55] dark:border-[#3E4947] dark:bg-[#1C2020]"
          />
        </div>

        <div className="sm:col-span-2">
          <label htmlFor="set-addr" className="block text-xs font-medium text-[#3E4947] dark:text-[#BDC9C6]">
            Business Address
          </label>
          <input
            id="set-addr"
            type="text"
            value={form.address}
            onChange={(e) => setForm({ ...form, address: e.target.value })}
            className="mt-1 w-full rounded-lg border border-[#BDC9C6] bg-white px-3 py-2 text-sm outline-none focus:border-[#005C55] dark:border-[#3E4947] dark:bg-[#1C2020]"
          />
        </div>

        <div>
          <label htmlFor="set-phone" className="block text-xs font-medium text-[#3E4947] dark:text-[#BDC9C6]">
            Phone
          </label>
          <input
            id="set-phone"
            type="text"
            value={form.phone}
            onChange={(e) => setForm({ ...form, phone: e.target.value })}
            className="mt-1 w-full rounded-lg border border-[#BDC9C6] bg-white px-3 py-2 text-sm outline-none focus:border-[#005C55] dark:border-[#3E4947] dark:bg-[#1C2020]"
          />
        </div>

        <div>
          <label htmlFor="set-email" className="block text-xs font-medium text-[#3E4947] dark:text-[#BDC9C6]">
            Contact Email
          </label>
          <input
            id="set-email"
            type="email"
            value={form.email}
            onChange={(e) => setForm({ ...form, email: e.target.value })}
            className="mt-1 w-full rounded-lg border border-[#BDC9C6] bg-white px-3 py-2 text-sm outline-none focus:border-[#005C55] dark:border-[#3E4947] dark:bg-[#1C2020]"
          />
        </div>

        <div>
          <label htmlFor="set-cur-code" className="block text-xs font-medium text-[#3E4947] dark:text-[#BDC9C6]">
            Currency Code
          </label>
          <input
            id="set-cur-code"
            type="text"
            required
            value={form.currency_code}
            onChange={(e) => setForm({ ...form, currency_code: e.target.value })}
            className="mt-1 w-full rounded-lg border border-[#BDC9C6] bg-white px-3 py-2 font-mono text-sm outline-none focus:border-[#005C55] dark:border-[#3E4947] dark:bg-[#1C2020]"
          />
        </div>

        <div>
          <label htmlFor="set-cur-sym" className="block text-xs font-medium text-[#3E4947] dark:text-[#BDC9C6]">
            Currency Symbol
          </label>
          <input
            id="set-cur-sym"
            type="text"
            required
            value={form.currency_symbol}
            onChange={(e) => setForm({ ...form, currency_symbol: e.target.value })}
            className="mt-1 w-full rounded-lg border border-[#BDC9C6] bg-white px-3 py-2 font-mono text-sm outline-none focus:border-[#005C55] dark:border-[#3E4947] dark:bg-[#1C2020]"
          />
        </div>

        <div>
          <label htmlFor="set-tax" className="block text-xs font-medium text-[#3E4947] dark:text-[#BDC9C6]">
            VAT / Tax Rate (%)
          </label>
          <input
            id="set-tax"
            type="number"
            min="0"
            max="100"
            step="0.01"
            value={form.tax_rate}
            onChange={(e) => setForm({ ...form, tax_rate: e.target.value })}
            className="mt-1 w-full rounded-lg border border-[#BDC9C6] bg-white px-3 py-2 font-mono text-sm tabular-nums outline-none focus:border-[#005C55] dark:border-[#3E4947] dark:bg-[#1C2020]"
          />
        </div>

        <div className="flex flex-col justify-end space-y-2 pb-1">
          <label className="flex items-center gap-2 text-xs font-medium text-[#181C1C] dark:text-[#E0E3E1]">
            <input
              type="checkbox"
              checked={form.tax_enabled}
              onChange={(e) => setForm({ ...form, tax_enabled: e.target.checked })}
              className="h-4 w-4 accent-[#005C55]"
            />
            <span>Apply tax automatically on POS sales</span>
          </label>
          <label className="flex items-center gap-2 text-xs font-medium text-[#181C1C] dark:text-[#E0E3E1]">
            <input
              type="checkbox"
              checked={form.low_stock_email_enabled}
              onChange={(e) => setForm({ ...form, low_stock_email_enabled: e.target.checked })}
              className="h-4 w-4 accent-[#005C55]"
            />
            <span>Dispatch low-stock alerts to managers</span>
          </label>
        </div>

        <div className="sm:col-span-2">
          <label htmlFor="set-footer" className="block text-xs font-medium text-[#3E4947] dark:text-[#BDC9C6]">
            Receipt Footer Message
          </label>
          <textarea
            id="set-footer"
            rows={2}
            value={form.receipt_footer}
            onChange={(e) => setForm({ ...form, receipt_footer: e.target.value })}
            className="mt-1 w-full rounded-lg border border-[#BDC9C6] bg-white px-3 py-2 text-sm outline-none focus:border-[#005C55] dark:border-[#3E4947] dark:bg-[#1C2020]"
          />
        </div>
      </div>

      <div className="flex justify-end border-t border-[#EBEFED] pt-4 dark:border-[#262B2A]">
        <button
          type="submit"
          disabled={saving}
          className="rounded-lg bg-[#005C55] px-5 py-2 text-sm font-medium text-white hover:bg-[#0F766E] disabled:opacity-60 dark:bg-[#80D5CB] dark:text-[#003733]"
        >
          {saving ? 'Saving...' : 'Save Settings'}
        </button>
      </div>
    </form>
  );
}
