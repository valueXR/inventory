import React, { useState } from 'react';
import { Boxes, Lock, Mail, ArrowRight } from 'lucide-react';
import { useAuth } from '../context/AuthContext.tsx';
import { ApiError } from '../lib/api.ts';

const DEMO_ROLES = [
  {
    name: 'Adebayo Ogunleye',
    role: 'Administrator',
    email: 'adebayo@ledgerstock.ng',
    scope: 'Full access, users, settings, audit logs',
  },
  {
    name: 'Chidinma Okafor',
    role: 'Inventory Manager',
    email: 'chidinma@ledgerstock.ng',
    scope: 'Catalog, suppliers, purchases, stock adjustments',
  },
  {
    name: 'Ibrahim Musa',
    role: 'Sales Staff',
    email: 'ibrahim@ledgerstock.ng',
    scope: 'POS register, receipts, sales history, refunds',
  },
  {
    name: 'Tunde Bakare',
    role: 'Viewer',
    email: 'auditor@ledgerstock.ng',
    scope: 'Read-only dashboards and authorized reports',
  },
];

export function LoginPage() {
  const { loginWithPassword, loginWithDemo } = useAuth();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setLoading(true);
    try {
      await loginWithPassword(email, password);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Unable to sign in.');
    } finally {
      setLoading(false);
    }
  };

  const handleDemo = async (demoEmail: string) => {
    setError(null);
    setLoading(true);
    try {
      await loginWithDemo(demoEmail);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Unable to sign in with demo role.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="flex min-h-screen flex-col justify-center bg-[#F7FAF8] px-4 py-10 dark:bg-[#101414]">
      <div className="mx-auto grid w-full max-w-4xl grid-cols-1 gap-8 lg:grid-cols-12 lg:items-stretch">
        {/* Left: Standard Email/Password Form */}
        <div className="rounded-xl border border-[#D9E5E2] bg-white p-6 sm:p-8 lg:col-span-6 dark:border-[#3E4947] dark:bg-[#181C1C]">
          <div className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-[#005C55] text-white dark:bg-[#80D5CB] dark:text-[#003733]">
              <Boxes className="h-5 w-5" />
            </div>
            <div>
              <div className="font-display text-lg font-bold tracking-tight text-[#181C1C] dark:text-[#E0E3E1]">
                LedgerStock
              </div>
            </div>
          </div>

          <h1 className="mt-6 font-display text-2xl font-semibold text-[#181C1C] dark:text-[#E0E3E1]">
            Sign in to your workspace
          </h1>
          <p className="mt-1.5 text-sm text-[#6E7977] dark:text-[#889391]">
            Enter your staff credentials to access inventory, purchasing, and POS operations.
          </p>

          {error && (
            <div
              role="alert"
              className="mt-4 rounded-lg border border-[#BA1A1A]/30 bg-[#FFDAD6] px-3.5 py-2.5 text-xs font-medium text-[#93000A] dark:bg-[#93000A]/30 dark:text-[#FFB4AB]"
            >
              {error}
            </div>
          )}

          <form onSubmit={handleSubmit} className="mt-6 space-y-4">
            <div>
              <label
                htmlFor="login-email"
                className="block text-xs font-medium text-[#3E4947] dark:text-[#BDC9C6]"
              >
                Email address
              </label>
              <div className="relative mt-1.5">
                <Mail className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#6E7977]" />
                <input
                  id="login-email"
                  type="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="name@ledgerstock.ng"
                  className="w-full rounded-lg border border-[#BDC9C6] bg-white py-2.5 pl-9 pr-3 text-sm text-[#181C1C] outline-none transition-colors focus:border-[#005C55] dark:border-[#3E4947] dark:bg-[#1C2020] dark:text-[#E0E3E1] dark:focus:border-[#80D5CB]"
                />
              </div>
            </div>

            <div>
              <label
                htmlFor="login-password"
                className="block text-xs font-medium text-[#3E4947] dark:text-[#BDC9C6]"
              >
                Password
              </label>
              <div className="relative mt-1.5">
                <Lock className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#6E7977]" />
                <input
                  id="login-password"
                  type="password"
                  required
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="Enter your password"
                  className="w-full rounded-lg border border-[#BDC9C6] bg-white py-2.5 pl-9 pr-3 text-sm text-[#181C1C] outline-none transition-colors focus:border-[#005C55] dark:border-[#3E4947] dark:bg-[#1C2020] dark:text-[#E0E3E1] dark:focus:border-[#80D5CB]"
                />
              </div>
            </div>

            <button
              type="submit"
              disabled={loading}
              className="flex w-full items-center justify-center gap-2 rounded-lg bg-[#005C55] px-4 py-2.5 text-sm font-medium text-white transition-colors hover:bg-[#0F766E] disabled:opacity-60 dark:bg-[#80D5CB] dark:text-[#003733]"
            >
              <span>{loading ? 'Signing in...' : 'Sign in'}</span>
              <ArrowRight className="h-4 w-4" />
            </button>
          </form>
        </div>

        {/* Right: Demo Role Switcher for Immediate Verification */}
        <div className="flex flex-col justify-between rounded-xl border border-[#D9E5E2] bg-white p-6 sm:p-8 lg:col-span-6 dark:border-[#3E4947] dark:bg-[#181C1C]">
          <div>
            <h2 className="font-display text-base font-semibold text-[#181C1C] dark:text-[#E0E3E1]">
              Demo Role Access
            </h2>
            <p className="mt-1 text-xs text-[#6E7977] dark:text-[#889391]">
              Select a seeded staff profile to inspect role-based permissions across the workspace.
            </p>

            <div className="mt-5 space-y-2.5">
              {DEMO_ROLES.map((demo) => (
                <button
                  key={demo.email}
                  type="button"
                  disabled={loading}
                  onClick={() => void handleDemo(demo.email)}
                  className="flex w-full items-center justify-between gap-3 rounded-lg border border-[#D9E5E2] bg-[#F7FAF8] px-4 py-3 text-left transition-colors hover:border-[#005C55] hover:bg-[#F1F4F3] disabled:opacity-60 dark:border-[#3E4947] dark:bg-[#1C2020] dark:hover:border-[#80D5CB]"
                >
                  <div className="min-w-0">
                    <div className="flex items-center gap-2 text-sm font-semibold text-[#181C1C] dark:text-[#E0E3E1]">
                      <span>{demo.role}</span>
                      <span className="text-xs font-normal text-[#6E7977]">· {demo.name}</span>
                    </div>
                    <div className="mt-0.5 truncate text-xs text-[#6E7977] dark:text-[#889391]">
                      {demo.scope}
                    </div>
                  </div>
                  <ArrowRight className="h-4 w-4 shrink-0 text-[#005C55] dark:text-[#80D5CB]" />
                </button>
              ))}
            </div>
          </div>

          <div className="mt-6 border-t border-[#EBEFED] pt-4 text-xs text-[#6E7977] dark:border-[#262B2A] dark:text-[#889391]">
            All prices, stock deductions, and RBAC rules are validated server-side.
          </div>
        </div>
      </div>
    </div>
  );
}
