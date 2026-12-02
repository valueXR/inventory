import React, { useCallback, useEffect, useState } from 'react';
import { Plus, Shield } from 'lucide-react';
import { Modal } from '../components/ui/Modal.tsx';
import { StatusTag } from '../components/ui/StatusTag.tsx';
import { useAuth } from '../context/AuthContext.tsx';
import { ApiError, apiRequest } from '../lib/api.ts';
import { formatDateTime } from '../shared/calculations.ts';
import type { AuditLog, Role, User } from '../shared/types.ts';

export function UsersAuditPage() {
  const { user: currentUser, can } = useAuth();
  const [tab, setTab] = useState<'users' | 'audit'>('users');
  const [users, setUsers] = useState<User[]>([]);
  const [roles, setRoles] = useState<Role[]>([]);
  const [logs, setLogs] = useState<AuditLog[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [createOpen, setCreateOpen] = useState(false);
  const [newName, setNewName] = useState('');
  const [newEmail, setNewEmail] = useState('');
  const [newRoleId, setNewRoleId] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [formError, setFormError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const loadData = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [uRes, rRes, lRes] = await Promise.all([
        apiRequest<{ users: User[] }>('/api/users'),
        apiRequest<{ roles: Role[] }>('/api/roles'),
        can('audit.view') ? apiRequest<{ logs: AuditLog[] }>('/api/audit-logs') : Promise.resolve({ logs: [] }),
      ]);
      setUsers(uRes.users);
      setRoles(rRes.roles);
      setLogs(lRes.logs);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load user records.');
    } finally {
      setLoading(false);
    }
  }, [can]);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  const openCreate = () => {
    setNewName('');
    setNewEmail('');
    setNewRoleId(roles[2] ? String(roles[2].id) : roles[0] ? String(roles[0].id) : '');
    setNewPassword('');
    setFormError(null);
    setCreateOpen(true);
  };

  const handleCreateUser = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);
    setSaving(true);
    try {
      await apiRequest('/api/users', {
        method: 'POST',
        body: JSON.stringify({
          name: newName,
          email: newEmail,
          role_id: Number(newRoleId),
          password: newPassword,
        }),
      });
      setCreateOpen(false);
      await loadData();
    } catch (err) {
      setFormError(err instanceof ApiError ? err.message : 'Unable to create user.');
    } finally {
      setSaving(false);
    }
  };

  const handleUpdateUser = async (u: User, patch: { role_id?: number; is_active?: boolean }) => {
    setError(null);
    try {
      await apiRequest(`/api/users/${u.id}`, {
        method: 'PATCH',
        body: JSON.stringify(patch),
      });
      await loadData();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Unable to update user.');
    }
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[#D9E5E2] bg-white p-3 dark:border-[#3E4947] dark:bg-[#181C1C]">
        <div className="flex items-center gap-1 rounded-lg bg-[#F1F4F3] p-1 dark:bg-[#1C2020]">
          <button
            type="button"
            onClick={() => setTab('users')}
            className={`rounded-md px-3.5 py-1.5 text-xs font-medium whitespace-nowrap ${
              tab === 'users' ? 'bg-white text-[#181C1C] shadow-sm dark:bg-[#262B2A] dark:text-[#E0E3E1]' : 'text-[#3E4947] dark:text-[#BDC9C6]'
            }`}
          >
            Staff & Roles
          </button>
          <button
            type="button"
            onClick={() => setTab('audit')}
            className={`rounded-md px-3.5 py-1.5 text-xs font-medium whitespace-nowrap ${
              tab === 'audit' ? 'bg-white text-[#181C1C] shadow-sm dark:bg-[#262B2A] dark:text-[#E0E3E1]' : 'text-[#3E4947] dark:text-[#BDC9C6]'
            }`}
          >
            Audit Logs
          </button>
        </div>

        {tab === 'users' && (
          <button
            type="button"
            onClick={openCreate}
            className="inline-flex items-center gap-1.5 rounded-lg bg-[#005C55] px-4 py-2 text-xs font-medium text-white hover:bg-[#0F766E] dark:bg-[#80D5CB] dark:text-[#003733]"
          >
            <Plus className="h-4 w-4" />
            <span>Add User</span>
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
      ) : tab === 'users' ? (
        <div className="overflow-hidden rounded-xl border border-[#D9E5E2] bg-white dark:border-[#3E4947] dark:bg-[#181C1C]">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs sm:text-sm">
              <thead className="border-b border-[#D9E5E2] bg-[#F1F4F3] text-xs font-medium text-[#3E4947] dark:border-[#3E4947] dark:bg-[#1C2020] dark:text-[#BDC9C6]">
                <tr>
                  <th className="px-4 py-3">Staff Member</th>
                  <th className="px-4 py-3">Role</th>
                  <th className="px-4 py-3">Last Login</th>
                  <th className="px-4 py-3">Account Status</th>
                  <th className="px-4 py-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#EBEFED] dark:divide-[#262B2A]">
                {users.map((u) => (
                  <tr key={u.id} className="hover:bg-[#F7FAF8] dark:hover:bg-[#1C2020]">
                    <td className="px-4 py-3">
                      <div className="font-medium text-[#181C1C] dark:text-[#E0E3E1]">{u.name}</div>
                      <div className="text-xs text-[#6E7977]">{u.email}</div>
                    </td>
                    <td className="px-4 py-3">
                      <select
                        aria-label={`Role for ${u.name}`}
                        value={u.role_id}
                        disabled={u.id === currentUser?.id}
                        onChange={(e) => void handleUpdateUser(u, { role_id: Number(e.target.value) })}
                        className="rounded-lg border border-[#BDC9C6] bg-white px-2.5 py-1.5 text-xs outline-none disabled:opacity-60 dark:border-[#3E4947] dark:bg-[#1C2020]"
                      >
                        {roles.map((r) => (
                          <option key={r.id} value={r.id}>
                            {r.label}
                          </option>
                        ))}
                      </select>
                    </td>
                    <td className="px-4 py-3 text-xs tabular-nums text-[#6E7977]">
                      {formatDateTime(u.last_login_at)}
                    </td>
                    <td className="px-4 py-3">
                      <StatusTag
                        withIcon
                        tone={u.is_active ? 'success' : 'error'}
                        label={u.is_active ? 'Active' : 'Inactive'}
                      />
                    </td>
                    <td className="px-4 py-3 text-right">
                      {u.id !== currentUser?.id ? (
                        <button
                          type="button"
                          onClick={() => void handleUpdateUser(u, { is_active: !u.is_active })}
                          className="rounded-lg border border-[#D9E5E2] px-2.5 py-1 text-xs font-medium text-[#3E4947] hover:bg-[#F1F4F3] dark:border-[#3E4947] dark:text-[#BDC9C6]"
                        >
                          {u.is_active ? 'Deactivate' : 'Activate'}
                        </button>
                      ) : (
                        <span className="inline-flex items-center gap-1 text-xs text-[#6E7977]">
                          <Shield className="h-3.5 w-3.5" /> Current user
                        </span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      ) : (
        <div className="overflow-hidden rounded-xl border border-[#D9E5E2] bg-white dark:border-[#3E4947] dark:bg-[#181C1C]">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-[#D9E5E2] bg-[#F1F4F3] font-medium text-[#3E4947] dark:border-[#3E4947] dark:bg-[#1C2020] dark:text-[#BDC9C6]">
                <tr>
                  <th className="px-4 py-3">Timestamp</th>
                  <th className="px-4 py-3">Actor</th>
                  <th className="px-4 py-3">Action</th>
                  <th className="px-4 py-3">Entity</th>
                  <th className="px-4 py-3">Before / After Snapshot</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#EBEFED] dark:divide-[#262B2A]">
                {logs.map((log) => (
                  <tr key={log.id} className="align-top hover:bg-[#F7FAF8] dark:hover:bg-[#1C2020]">
                    <td className="px-4 py-3 whitespace-nowrap tabular-nums text-[#6E7977]">
                      {formatDateTime(log.created_at)}
                    </td>
                    <td className="px-4 py-3 font-medium">{log.user_name ?? 'System'}</td>
                    <td className="px-4 py-3 font-mono text-[#005C55] dark:text-[#80D5CB]">{log.action}</td>
                    <td className="px-4 py-3">
                      {log.auditable_type} #{log.auditable_id}
                    </td>
                    <td className="px-4 py-3 font-mono text-[11px] text-[#3E4947] dark:text-[#BDC9C6]">
                      {log.new_values ? JSON.stringify(log.new_values) : '—'}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      <Modal open={createOpen} onClose={() => setCreateOpen(false)} title="Create Staff Account">
        <form onSubmit={handleCreateUser} className="space-y-4">
          {formError && (
            <div role="alert" className="rounded-lg border border-[#BA1A1A]/30 bg-[#FFDAD6] px-3 py-2 text-xs text-[#93000A]">
              {formError}
            </div>
          )}
          <div>
            <label htmlFor="usr-name" className="block text-xs font-medium text-[#3E4947] dark:text-[#BDC9C6]">
              Full Name
            </label>
            <input
              id="usr-name"
              type="text"
              required
              value={newName}
              onChange={(e) => setNewName(e.target.value)}
              className="mt-1 w-full rounded-lg border border-[#BDC9C6] bg-white px-3 py-2 text-sm outline-none focus:border-[#005C55] dark:border-[#3E4947] dark:bg-[#1C2020]"
            />
          </div>
          <div>
            <label htmlFor="usr-email" className="block text-xs font-medium text-[#3E4947] dark:text-[#BDC9C6]">
              Email Address
            </label>
            <input
              id="usr-email"
              type="email"
              required
              value={newEmail}
              onChange={(e) => setNewEmail(e.target.value)}
              className="mt-1 w-full rounded-lg border border-[#BDC9C6] bg-white px-3 py-2 text-sm outline-none focus:border-[#005C55] dark:border-[#3E4947] dark:bg-[#1C2020]"
            />
          </div>
          <div>
            <label htmlFor="usr-role" className="block text-xs font-medium text-[#3E4947] dark:text-[#BDC9C6]">
              Assigned Role
            </label>
            <select
              id="usr-role"
              required
              value={newRoleId}
              onChange={(e) => setNewRoleId(e.target.value)}
              className="mt-1 w-full rounded-lg border border-[#BDC9C6] bg-white px-3 py-2 text-sm outline-none focus:border-[#005C55] dark:border-[#3E4947] dark:bg-[#1C2020]"
            >
              {roles.map((r) => (
                <option key={r.id} value={r.id}>
                  {r.label}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label htmlFor="usr-pass" className="block text-xs font-medium text-[#3E4947] dark:text-[#BDC9C6]">
              Initial Password (min 8 chars)
            </label>
            <input
              id="usr-pass"
              type="password"
              required
              minLength={8}
              value={newPassword}
              onChange={(e) => setNewPassword(e.target.value)}
              className="mt-1 w-full rounded-lg border border-[#BDC9C6] bg-white px-3 py-2 text-sm outline-none focus:border-[#005C55] dark:border-[#3E4947] dark:bg-[#1C2020]"
            />
          </div>
          <div className="flex justify-end gap-3 pt-2">
            <button
              type="button"
              onClick={() => setCreateOpen(false)}
              className="rounded-lg border border-[#BDC9C6] px-4 py-2 text-sm font-medium text-[#3E4947]"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={saving}
              className="rounded-lg bg-[#005C55] px-4 py-2 text-sm font-medium text-white hover:bg-[#0F766E] dark:bg-[#80D5CB] dark:text-[#003733]"
            >
              {saving ? 'Creating...' : 'Create User'}
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
