'use client';

import { useEffect, useMemo, useState } from 'react';
import { useRouter } from 'next/navigation';
import {
  UserPlus,
  CheckCircle2,
  AlertCircle,
  KeyRound,
  Building2,
  Copy,
  Search,
  Trash2,
  Edit3,
} from 'lucide-react';
import {
  createUserAccountAction,
  deleteUserAccountAction,
  linkUserEmployeeAction,
  updateJoiningPasswordAction,
  updateUserAccountDetailsAction,
  updateUserProfileAction,
} from '@/lib/actions/admin';
import type { Employee, Organization, UserProfile, UserRole } from '@/lib/supabase/types';
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input, Select } from '@/components/ui/input';
import { Badge } from '@/components/ui/badge';
import { SearchableSelect } from '@/components/ui/searchable-select';

export function UsersClient({
  initialUsers,
  initialEmployees = [],
  currentUserId,
  organization,
  onUsersChange,
  onEmployeesChange,
}: {
  initialUsers: UserProfile[];
  initialEmployees?: Employee[];
  currentUserId: string;
  organization: Organization | null;
  hasServiceRoleKey: boolean;
  onUsersChange?: React.Dispatch<React.SetStateAction<UserProfile[]>>;
  onEmployeesChange?: React.Dispatch<React.SetStateAction<Employee[]>>;
}) {
  const router = useRouter();
  const [users, setUsers] = useState(initialUsers);
  const [employees, setEmployees] = useState(initialEmployees);
  const [userSearch, setUserSearch] = useState('');

  useEffect(() => {
    setUsers(initialUsers);
  }, [initialUsers]);

  useEffect(() => {
    setEmployees(initialEmployees);
  }, [initialEmployees]);

  function updateUsers(updater: React.SetStateAction<UserProfile[]>) {
    setUsers(updater);
    onUsersChange?.(updater);
  }

  function updateEmployees(updater: React.SetStateAction<Employee[]>) {
    setEmployees(updater);
    onEmployeesChange?.(updater);
  }
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [displayName, setDisplayName] = useState('');
  const [role, setRole] = useState<UserRole>('employee');
  const [createEmployeeId, setCreateEmployeeId] = useState('');
  const [saving, setSaving] = useState(false);

  const sortedUsers = useMemo(() => {
    const order: Record<UserRole, number> = {
      admin: 1,
      operator: 2,
      employee: 3,
      viewer: 4,
    };
    return [...users].sort((a, b) => {
      const rDiff = (order[a.role] ?? 99) - (order[b.role] ?? 99);
      if (rDiff !== 0) return rDiff;
      return a.display_name.localeCompare(b.display_name);
    });
  }, [users]);

  const employeeByUserId = useMemo(() => {
    const map = new Map<string, Employee>();
    for (const emp of employees) {
      if (emp.user_id) map.set(emp.user_id, emp);
    }
    return map;
  }, [employees]);

  const activeEmployeeOptions = useMemo(
    () =>
      employees
        .filter((emp) => emp.status === 'active')
        .map((emp) => ({
          value: emp.id,
          label: `${emp.full_name} (${emp.employee_code})`,
          subLabel: emp.phone || undefined,
        })),
    [employees]
  );

  const filteredUsers = useMemo(() => {
    const q = userSearch.trim().toLowerCase();
    if (!q) return sortedUsers;
    return sortedUsers.filter((u) => {
      const matched = employeeByUserId.get(u.id);
      return (
        u.display_name.toLowerCase().includes(q) ||
        u.email.toLowerCase().includes(q) ||
        u.role.toLowerCase().includes(q) ||
        (matched &&
          (matched.full_name.toLowerCase().includes(q) ||
            matched.employee_code.toLowerCase().includes(q)))
      );
    });
  }, [sortedUsers, userSearch, employeeByUserId]);

  const [newJoinPass, setNewJoinPass] = useState('');
  const [joinSaving, setJoinSaving] = useState(false);

  const [error, setError] = useState<string | null>(null);
  const [toast, setToast] = useState<string | null>(null);

  type PendingPrivilegedAction =
    | {
        kind: 'role_change';
        user: UserProfile;
        nextRole: UserRole;
        nextStatus: 'active' | 'inactive';
      }
    | {
        kind: 'create_user';
        email: string;
        password: string;
        display_name: string;
        role: UserRole;
        employee_id?: string;
      };

  const [pendingAction, setPendingAction] = useState<PendingPrivilegedAction | null>(null);
  const [orgPassInput, setOrgPassInput] = useState('');
  const [orgPassError, setOrgPassError] = useState<string | null>(null);
  const [orgPassSubmitting, setOrgPassSubmitting] = useState(false);

  const [deleteUserTarget, setDeleteUserTarget] = useState<UserProfile | null>(null);
  const [deletingUser, setDeletingUser] = useState(false);
  const [deleteUserError, setDeleteUserError] = useState<string | null>(null);

  const [editUserTarget, setEditUserTarget] = useState<UserProfile | null>(null);
  const [editName, setEditName] = useState('');
  const [editEmail, setEditEmail] = useState('');
  const [editRole, setEditRole] = useState<UserRole>('employee');
  const [editStatus, setEditStatus] = useState<'active' | 'inactive'>('active');
  const [editPassword, setEditPassword] = useState('');
  const [editOrgPassword, setEditOrgPassword] = useState('');
  const [editSaving, setEditSaving] = useState(false);
  const [editError, setEditError] = useState<string | null>(null);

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

  async function submitCreateUser(
    payload: {
      email: string;
      password: string;
      display_name: string;
      role: UserRole;
      employee_id?: string;
      org_password?: string;
    }
  ): Promise<{ ok: boolean; error?: string }> {
    setSaving(true);
    setError(null);
    setToast(null);
    const res = await createUserAccountAction(payload);
    setSaving(false);
    if (!res.ok) {
      return { ok: false, error: res.error };
    }
    updateUsers((prev) => [...prev.filter((u) => u.id !== res.data.id), res.data]);
    if (payload.employee_id) {
      updateEmployees((prev) =>
        prev.map((emp) =>
          emp.id === payload.employee_id ? { ...emp, user_id: res.data.id } : emp
        )
      );
    }
    setToast(`Created user ${res.data.email}.`);
    setEmail('');
    setPassword('');
    setDisplayName('');
    setCreateEmployeeId('');
    router.refresh();
    return { ok: true };
  }

  async function handleCreateUser(e: React.FormEvent) {
    e.preventDefault();
    if (role === 'operator' || role === 'admin') {
      setOrgPassInput('');
      setOrgPassError(null);
      setPendingAction({
        kind: 'create_user',
        email,
        password,
        display_name: displayName,
        role,
        employee_id: createEmployeeId || undefined,
      });
      return;
    }
    const result = await submitCreateUser({
      email,
      password,
      display_name: displayName,
      role,
      employee_id: createEmployeeId || undefined,
    });
    if (!result.ok && result.error) {
      setError(result.error);
    }
  }

  async function handleMatchEmployee(userId: string, employeeId: string) {
    setError(null);
    const res = await linkUserEmployeeAction(userId, employeeId || null);
    if (!res.ok) {
      setError(res.error);
      return;
    }
    updateEmployees((prev) =>
      prev.map((emp) => {
        if (emp.user_id === userId && emp.id !== employeeId) {
          return { ...emp, user_id: null };
        }
        if (emp.id === employeeId) {
          return { ...emp, user_id: userId };
        }
        return emp;
      })
    );
    setToast('Updated user-employee match.');
  }

  async function handleRoleOrStatusChange(
    u: UserProfile,
    nextRole: UserRole,
    nextStatus: 'active' | 'inactive'
  ) {
    if (nextRole !== u.role && (nextRole === 'operator' || nextRole === 'admin')) {
      setOrgPassInput('');
      setOrgPassError(null);
      setPendingAction({
        kind: 'role_change',
        user: u,
        nextRole,
        nextStatus,
      });
      return;
    }
    const res = await updateUserProfileAction(u.id, nextRole, nextStatus, u.display_name);
    if (!res.ok) {
      setError(res.error);
      return;
    }
    updateUsers((prev) => prev.map((item) => (item.id === u.id ? res.data : item)));
    setToast(`Updated ${u.display_name}`);
  }

  async function handleConfirmOrgPassword(e: React.FormEvent) {
    e.preventDefault();
    if (!pendingAction) return;
    if (!orgPassInput.trim()) {
      setOrgPassError('Organisation password is required.');
      return;
    }

    setOrgPassSubmitting(true);
    setOrgPassError(null);

    if (pendingAction.kind === 'role_change') {
      const { user, nextRole, nextStatus } = pendingAction;
      const res = await updateUserProfileAction(
        user.id,
        nextRole,
        nextStatus,
        user.display_name,
        orgPassInput
      );
      setOrgPassSubmitting(false);
      if (!res.ok) {
        setOrgPassError(res.error);
        return;
      }
      updateUsers((prev) => prev.map((item) => (item.id === user.id ? res.data : item)));
      setToast(`Updated ${user.display_name} to ${nextRole}.`);
      setPendingAction(null);
      setOrgPassInput('');
      router.refresh();
      return;
    }

    const result = await submitCreateUser({
      email: pendingAction.email,
      password: pendingAction.password,
      display_name: pendingAction.display_name,
      role: pendingAction.role,
      employee_id: pendingAction.employee_id,
      org_password: orgPassInput,
    });
    setOrgPassSubmitting(false);
    if (!result.ok) {
      setOrgPassError(result.error || 'Failed to create user.');
      return;
    }
    setPendingAction(null);
    setOrgPassInput('');
  }

  async function handleConfirmDeleteUser() {
    if (!deleteUserTarget) return;
    setDeletingUser(true);
    setDeleteUserError(null);
    const res = await deleteUserAccountAction(deleteUserTarget.id);
    setDeletingUser(false);
    if (!res.ok) {
      setDeleteUserError(res.error);
      return;
    }
    const deletedId = deleteUserTarget.id;
    const deletedName = deleteUserTarget.display_name;
    updateUsers((prev) => prev.filter((u) => u.id !== deletedId));
    updateEmployees((prev) =>
      prev.map((emp) => (emp.user_id === deletedId ? { ...emp, user_id: null } : emp))
    );
    setDeleteUserTarget(null);
    setToast(`Permanently deleted user account "${deletedName}".`);
    router.refresh();
  }

  function openEditUserModal(u: UserProfile) {
    setEditUserTarget(u);
    setEditName(u.display_name);
    setEditEmail(u.email);
    setEditRole(u.role);
    setEditStatus(u.status);
    setEditPassword('');
    setEditOrgPassword('');
    setEditError(null);
  }

  async function handleSaveEditUser(e: React.FormEvent) {
    e.preventDefault();
    if (!editUserTarget) return;
    setEditSaving(true);
    setEditError(null);
    const res = await updateUserAccountDetailsAction({
      targetUserId: editUserTarget.id,
      display_name: editName,
      email: editEmail,
      role: editRole,
      status: editStatus,
      new_password: editPassword || undefined,
      org_password: editOrgPassword || undefined,
    });
    setEditSaving(false);
    if (!res.ok) {
      setEditError(res.error);
      return;
    }
    updateUsers((prev) => prev.map((item) => (item.id === res.data.id ? res.data : item)));
    setToast(`Updated user "${res.data.display_name}"${editPassword.trim() ? ' (including password)' : ''}.`);
    setEditUserTarget(null);
    setEditPassword('');
    setEditOrgPassword('');
    router.refresh();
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

      <Card>
        <CardHeader className="border-b border-[#E7E2DA]">
          <CardTitle>Create New User Account</CardTitle>
        </CardHeader>
        <CardContent className="p-6">
          <form
            onSubmit={handleCreateUser}
            className="grid sm:grid-cols-2 lg:grid-cols-6 gap-3 items-end"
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
            <div className="space-y-1">
              <label className="text-xs font-semibold">Match Employee (Optional)</label>
              <SearchableSelect
                options={activeEmployeeOptions}
                value={createEmployeeId}
                onChange={setCreateEmployeeId}
                placeholder="No employee matched"
                emptyOptionLabel="No employee matched"
                searchPlaceholder="Search employee..."
              />
            </div>
            <Button type="submit" disabled={saving} className="h-11">
              <UserPlus className="h-4 w-4" />
              {saving ? 'Creating...' : 'Create User'}
            </Button>
          </form>
        </CardContent>
      </Card>

      <Card>
        <CardHeader className="border-b border-[#E7E2DA]">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <CardTitle>
              Registered Users ({filteredUsers.length}
              {userSearch.trim() ? ` of ${users.length}` : ''})
              {organization ? ` — ${organization.org_name}` : ''}
            </CardTitle>
            <div className="relative w-full sm:w-72">
              <Search className="h-4 w-4 text-slate-400 absolute left-3 top-3" />
              <Input
                placeholder="Search user by name, email, role..."
                value={userSearch}
                onChange={(e) => setUserSearch(e.target.value)}
                className="pl-9 h-10 text-xs"
              />
            </div>
          </div>
        </CardHeader>
        <CardContent className="p-0">
          {filteredUsers.length === 0 ? (
            <div className="p-8 text-center text-sm text-slate-500">
              {users.length === 0
                ? 'No registered users found in your organisation yet.'
                : 'No users match your search.'}
            </div>
          ) : (
            <div className="overflow-x-auto">
            <table className="w-full text-sm text-left">
              <thead className="bg-[#FAF8F5] text-xs uppercase text-slate-500 border-b border-[#E7E2DA]">
                <tr>
                  <th className="px-5 py-3 font-semibold">Name</th>
                  <th className="px-5 py-3 font-semibold">Email</th>
                  <th className="px-5 py-3 font-semibold">Role</th>
                  <th className="px-5 py-3 font-semibold">Matched Employee</th>
                  <th className="px-5 py-3 font-semibold">Status</th>
                  <th className="px-5 py-3 font-semibold text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E7E2DA]">
                {filteredUsers.map((u) => {
                  const matchedEmp = employeeByUserId.get(u.id);
                  return (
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
                    <td className="px-5 py-3.5 min-w-[210px]">
                      <SearchableSelect
                        options={activeEmployeeOptions}
                        value={matchedEmp?.id || ''}
                        onChange={(val) => handleMatchEmployee(u.id, val)}
                        placeholder="— Not matched —"
                        emptyOptionLabel="— Not matched —"
                        searchPlaceholder="Search employee..."
                        className="w-52"
                      />
                    </td>
                    <td className="px-5 py-3.5">
                      <Badge variant={u.status === 'active' ? 'success' : 'default'}>
                        {u.status}
                      </Badge>
                    </td>
                    <td className="px-5 py-3.5 text-right">
                      <div className="inline-flex items-center gap-1.5">
                        <Button
                          variant="ghost"
                          size="sm"
                          onClick={() => openEditUserModal(u)}
                          title="Edit User Details & Password"
                        >
                          <Edit3 className="h-3.5 w-3.5 text-slate-600" />
                        </Button>
                        {u.id !== currentUserId && (
                          <>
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
                            <Button
                              variant="ghost"
                              size="sm"
                              onClick={() => {
                                setDeleteUserTarget(u);
                                setDeleteUserError(null);
                              }}
                              title="Delete User Account"
                            >
                              <Trash2 className="h-3.5 w-3.5 text-red-600" />
                            </Button>
                          </>
                        )}
                      </div>
                    </td>
                  </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          )}
        </CardContent>
      </Card>

      {pendingAction && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4 backdrop-blur-xs">
          <div className="w-full max-w-md rounded-2xl border border-[#E7E2DA] bg-white p-6 shadow-xl space-y-4">
            <div className="flex items-start gap-3">
              <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-[#FDF3ED] text-[#B85D32] border border-[#F2D5C4] shrink-0">
                <KeyRound className="h-5 w-5" />
              </div>
              <div>
                <h3 className="text-base font-bold text-slate-900">
                  Organisation Password Required
                </h3>
                <p className="text-xs text-slate-600 mt-1">
                  {pendingAction.kind === 'role_change'
                    ? `Enter your Organisation Password to assign the "${pendingAction.nextRole}" role to ${pendingAction.user.display_name}.`
                    : `Enter your Organisation Password to create "${pendingAction.display_name}" with the "${pendingAction.role}" role.`}
                </p>
              </div>
            </div>

            {orgPassError && (
              <div className="rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700 flex items-center gap-2">
                <AlertCircle className="h-4 w-4 shrink-0" />
                <span>{orgPassError}</span>
              </div>
            )}

            <form onSubmit={handleConfirmOrgPassword} className="space-y-4">
              <div className="space-y-1">
                <label className="text-xs font-semibold text-slate-700">
                  Organisation Password *
                </label>
                <Input
                  type="password"
                  required
                  autoFocus
                  placeholder="Enter organisation password..."
                  value={orgPassInput}
                  onChange={(e) => setOrgPassInput(e.target.value)}
                />
              </div>
              <div className="flex items-center justify-end gap-2">
                <Button
                  type="button"
                  variant="outline"
                  disabled={orgPassSubmitting}
                  onClick={() => {
                    setPendingAction(null);
                    setOrgPassInput('');
                    setOrgPassError(null);
                  }}
                >
                  Cancel
                </Button>
                <Button type="submit" disabled={orgPassSubmitting}>
                  {orgPassSubmitting ? 'Verifying...' : 'Confirm & Apply'}
                </Button>
              </div>
            </form>
          </div>
        </div>
      )}
      {deleteUserTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4 backdrop-blur-xs">
          <div className="w-full max-w-md rounded-2xl border border-[#E7E2DA] bg-white p-6 shadow-xl space-y-4">
            <div className="flex items-start gap-3">
              <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-red-50 text-red-600 border border-red-200 shrink-0">
                <Trash2 className="h-5 w-5" />
              </div>
              <div>
                <h3 className="text-base font-bold text-slate-900">
                  Delete User Account
                </h3>
                <p className="text-xs text-slate-600 mt-1">
                  Are you sure you want to permanently delete <strong>{deleteUserTarget.display_name}</strong> ({deleteUserTarget.email})? They will no longer be able to sign in, and any linked employee will be unlinked.
                </p>
              </div>
            </div>

            {deleteUserError && (
              <div className="rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700 flex items-center gap-2">
                <AlertCircle className="h-4 w-4 shrink-0" />
                <span>{deleteUserError}</span>
              </div>
            )}

            <div className="flex items-center justify-end gap-2">
              <Button
                type="button"
                variant="outline"
                disabled={deletingUser}
                onClick={() => setDeleteUserTarget(null)}
              >
                Cancel
              </Button>
              <Button
                type="button"
                variant="danger"
                disabled={deletingUser}
                onClick={handleConfirmDeleteUser}
              >
                {deletingUser ? 'Deleting...' : 'Delete User'}
              </Button>
            </div>
          </div>
        </div>
      )}
      {editUserTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4 backdrop-blur-xs">
          <div className="w-full max-w-md rounded-2xl border border-[#E7E2DA] bg-white p-6 shadow-xl space-y-4">
            <div className="flex items-start gap-3">
              <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-[#FDF3ED] text-[#B85D32] border border-[#F2D5C4] shrink-0">
                <Edit3 className="h-5 w-5" />
              </div>
              <div>
                <h3 className="text-base font-bold text-slate-900">
                  Edit User Details &amp; Password
                </h3>
                <p className="text-xs text-slate-600 mt-0.5">
                  Update profile details or set a new password for {editUserTarget.display_name}.
                </p>
              </div>
            </div>

            {editError && (
              <div className="rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700 flex items-center gap-2">
                <AlertCircle className="h-4 w-4 shrink-0" />
                <span>{editError}</span>
              </div>
            )}

            <form onSubmit={handleSaveEditUser} className="space-y-3">
              <div className="space-y-1">
                <label className="text-xs font-semibold text-slate-700">Display Name *</label>
                <Input
                  required
                  value={editName}
                  onChange={(e) => setEditName(e.target.value)}
                />
              </div>

              <div className="space-y-1">
                <label className="text-xs font-semibold text-slate-700">Email *</label>
                <Input
                  type="email"
                  required
                  value={editEmail}
                  onChange={(e) => setEditEmail(e.target.value)}
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-1">
                  <label className="text-xs font-semibold text-slate-700">Role</label>
                  <Select
                    value={editRole}
                    disabled={editUserTarget.id === currentUserId}
                    onChange={(e) => setEditRole(e.target.value as UserRole)}
                  >
                    <option value="employee">employee</option>
                    <option value="operator">operator</option>
                    <option value="admin">admin</option>
                    <option value="viewer">viewer</option>
                  </Select>
                </div>
                <div className="space-y-1">
                  <label className="text-xs font-semibold text-slate-700">Status</label>
                  <Select
                    value={editStatus}
                    disabled={editUserTarget.id === currentUserId}
                    onChange={(e) => setEditStatus(e.target.value as 'active' | 'inactive')}
                  >
                    <option value="active">active</option>
                    <option value="inactive">inactive</option>
                  </Select>
                </div>
              </div>

              {editRole !== editUserTarget.role &&
                (editRole === 'operator' || editRole === 'admin') && (
                  <div className="space-y-1">
                    <label className="text-xs font-semibold text-[#B85D32]">
                      Organisation Password (required for {editRole}) *
                    </label>
                    <Input
                      type="password"
                      required
                      placeholder="Enter organisation password..."
                      value={editOrgPassword}
                      onChange={(e) => setEditOrgPassword(e.target.value)}
                    />
                  </div>
                )}

              <div className="space-y-1">
                <label className="text-xs font-semibold text-slate-700">
                  New Password (optional, min 8 chars)
                </label>
                <Input
                  type="password"
                  minLength={8}
                  placeholder="Leave blank to keep current password"
                  value={editPassword}
                  onChange={(e) => setEditPassword(e.target.value)}
                />
              </div>

              <div className="flex items-center justify-end gap-2 pt-2">
                <Button
                  type="button"
                  variant="outline"
                  disabled={editSaving}
                  onClick={() => setEditUserTarget(null)}
                >
                  Cancel
                </Button>
                <Button type="submit" disabled={editSaving}>
                  {editSaving ? 'Saving...' : 'Save Changes'}
                </Button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
