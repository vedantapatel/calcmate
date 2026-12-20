'use client';

import { useState } from 'react';
import { UserPlus, CheckCircle2, AlertCircle, KeyRound, Building2, Copy } from 'lucide-react';
import {
  createUserAccountAction,
  updateJoiningPasswordAction,
  updateUserProfileAction,
} from '@/lib/actions/admin';
import type { Organization, UserProfile, UserRole } from '@/lib/supabase/types';
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input, Select } from '@/components/ui/input';
import { Badge } from '@/components/ui/badge';

export function UsersClient({
  initialUsers,
  currentUserId,
  organization,
  hasServiceRoleKey,
}: {
  initialUsers: UserProfile[];
  currentUserId: string;
  organization: Organization | null;
  hasServiceRoleKey: boolean;
}) {
  const [users, setUsers] = useState(initialUsers);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [displayName, setDisplayName] = useState('');
  const [role, setRole] = useState<UserRole>('employee');
  const [saving, setSaving] = useState(false);

  const [newJoinPass, setNewJoinPass] = useState('');
  const [joinSaving, setJoinSaving] = useState(false);

  const [error, setError] = useState<string | null>(null);
  const [toast, setToast] = useState<string | null>(null);

  async function handleUpdateJoinPassword(e: React.FormEvent) {
    e.preventDefault();
    setJoinSaving(true);
    setError(null);
    setToast(null);
    const res = await updateJoiningPasswordAction(newJoinPass);
    setJoinSaving(false);
    if (!res.ok) {
      setError(res.error);
      return;
    }
    setNewJoinPass('');
    setToast('Organisation joining password updated successfully.');
  }

  async function handleCreateUser(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    setError(null);
    const res = await createUserAccountAction({
      email,
      password,
      display_name: displayName,
      role,
    });
    setSaving(false);
    if (!res.ok) {
      setError(res.error);
      return;
    }
    setToast(`Created user ${email}. Refreshing list...`);
    setEmail('');
    setPassword('');
    setDisplayName('');
    window.location.reload();
  }

  async function handleRoleOrStatusChange(
    u: UserProfile,
    nextRole: UserRole,
    nextStatus: 'active' | 'inactive'
  ) {
    const res = await updateUserProfileAction(u.id, nextRole, nextStatus, u.display_name);
    if (!res.ok) {
      setError(res.error);
      return;
    }
    setUsers((prev) => prev.map((item) => (item.id === u.id ? res.data : item)));
    setToast(`Updated ${u.display_name}`);
  }

  function copyOrgCode() {
    if (!organization?.org_code) return;
    navigator.clipboard.writeText(organization.org_code);
    setToast(`Copied Organisation Code "${organization.org_code}" to clipboard.`);
  }

  return (
    <div className="space-y-6">
      {toast && (
        <div className="rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-800 flex items-center gap-2">
          <CheckCircle2 className="h-4 w-4 text-emerald-600 shrink-0" />
          <span>{toast}</span>
        </div>
      )}
      {error && (
        <div className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700 flex items-center gap-2">
          <AlertCircle className="h-4 w-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {/* Organisation Onboarding Card (Works without Service Role Key) */}
      <Card>
        <CardHeader className="border-b border-[#E7E2DA]">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2.5">
              <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-[#FDF3ED] text-[#B85D32] border border-[#F2D5C4]">
                <Building2 className="h-4 w-4" />
              </div>
              <div>
                <CardTitle>Employee Self-Join Credentials</CardTitle>
                <CardDescription>
                  Employees can join on the Login page using your Organisation Code &amp; Joining Password
                </CardDescription>
              </div>
            </div>
            {organization && (
              <div className="flex items-center gap-2">
                <span className="text-xs text-slate-500">Org Code:</span>
                <Badge variant="navy" className="font-mono text-xs px-3 py-1">
                  {organization.org_code}
                </Badge>
                <Button type="button" variant="outline" size="sm" onClick={copyOrgCode}>
                  <Copy className="h-3.5 w-3.5" />
                  Copy
                </Button>
              </div>
            )}
          </div>
        </CardHeader>
        <CardContent className="p-6">
          {organization ? (
            <form onSubmit={handleUpdateJoinPassword} className="flex flex-wrap items-end gap-3">
              <div className="space-y-1 flex-1 min-w-[220px] max-w-sm">
                <label className="text-xs font-semibold text-slate-700">
                  Update Organisation Joining Password (min 6 chars)
                </label>
                <Input
                  type="password"
                  required
                  minLength={6}
                  placeholder="Enter new joining password..."
                  value={newJoinPass}
                  onChange={(e) => setNewJoinPass(e.target.value)}
                />
              </div>
              <Button type="submit" disabled={joinSaving}>
                <KeyRound className="h-4 w-4" />
                {joinSaving ? 'Updating...' : 'Update Joining Password'}
              </Button>
            </form>
          ) : (
            <p className="text-sm text-slate-600">
              No organisation linked to your admin account yet. Sign out and use{' '}
              <strong>Create Organisation</strong> on the login page to set up your Organisation Code
              and Joining Password.
            </p>
          )}
        </CardContent>
      </Card>

      {hasServiceRoleKey && (
        <Card>
          <CardHeader className="border-b border-[#E7E2DA]">
            <CardTitle>Create New User Account Directly</CardTitle>
          </CardHeader>
          <CardContent className="p-6">
            <form
              onSubmit={handleCreateUser}
              className="grid sm:grid-cols-2 lg:grid-cols-5 gap-3 items-end"
            >
              <div className="space-y-1">
                <label className="text-xs font-semibold">Display Name *</label>
                <Input
                  required
                  placeholder="e.g. Mahesh Shah"
                  value={displayName}
                  onChange={(e) => setDisplayName(e.target.value)}
                />
              </div>
              <div className="space-y-1">
                <label className="text-xs font-semibold">Email *</label>
                <Input
                  type="email"
                  required
                  placeholder="staff@umiyaac.com"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                />
              </div>
              <div className="space-y-1">
                <label className="text-xs font-semibold">Password (min 8) *</label>
                <Input
                  type="password"
                  required
                  minLength={8}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                />
              </div>
              <div className="space-y-1">
                <label className="text-xs font-semibold">Role</label>
                <Select value={role} onChange={(e) => setRole(e.target.value as UserRole)}>
                  <option value="employee">Employee (Calculator + Own History)</option>
                  <option value="operator">Operator</option>
                  <option value="admin">Administrator</option>
                  <option value="viewer">Read-only Viewer</option>
                </Select>
              </div>
              <Button type="submit" disabled={saving} className="h-11">
                <UserPlus className="h-4 w-4" />
                {saving ? 'Creating...' : 'Create User'}
              </Button>
            </form>
          </CardContent>
        </Card>
      )}

      <Card>
        <CardHeader className="border-b border-[#E7E2DA]">
          <CardTitle>
            Registered Users ({users.length})
            {organization ? ` — ${organization.org_name}` : ''}
          </CardTitle>
        </CardHeader>
        <CardContent className="p-0">
          {users.length === 0 ? (
            <div className="p-8 text-center text-sm text-slate-500">
              No registered users found in your organisation yet.
            </div>
          ) : (
            <div className="overflow-x-auto">
            <table className="w-full text-sm text-left">
              <thead className="bg-[#FAF8F5] text-xs uppercase text-slate-500 border-b border-[#E7E2DA]">
                <tr>
                  <th className="px-5 py-3 font-semibold">Name</th>
                  <th className="px-5 py-3 font-semibold">Email</th>
                  <th className="px-5 py-3 font-semibold">Role</th>
                  <th className="px-5 py-3 font-semibold">Status</th>
                  <th className="px-5 py-3 font-semibold text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E7E2DA]">
                {users.map((u) => (
                  <tr key={u.id}>
                    <td className="px-5 py-3.5 font-semibold">{u.display_name}</td>
                    <td className="px-5 py-3.5 text-slate-600">{u.email}</td>
                    <td className="px-5 py-3.5">
                      <Select
                        value={u.role}
                        disabled={u.id === currentUserId}
                        onChange={(e) =>
                          handleRoleOrStatusChange(u, e.target.value as UserRole, u.status)
                        }
                        className="h-8 w-36 text-xs"
                      >
                        <option value="admin">admin</option>
                        <option value="operator">operator</option>
                        <option value="employee">employee</option>
                        <option value="viewer">viewer</option>
                      </Select>
                    </td>
                    <td className="px-5 py-3.5">
                      <Badge variant={u.status === 'active' ? 'success' : 'default'}>
                        {u.status}
                      </Badge>
                    </td>
                    <td className="px-5 py-3.5 text-right">
                      {u.id !== currentUserId && (
                        <Button
                          variant="outline"
                          size="sm"
                          onClick={() =>
                            handleRoleOrStatusChange(
                              u,
                              u.role,
                              u.status === 'active' ? 'inactive' : 'active'
                            )
                          }
                        >
                          {u.status === 'active' ? 'Deactivate' : 'Activate'}
                        </Button>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
