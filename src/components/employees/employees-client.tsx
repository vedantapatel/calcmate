'use client';

import { useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { motion, AnimatePresence } from 'framer-motion';
import {
  UserPlus,
  Search,
  Edit3,
  Power,
  Eye,
  X,
  AlertCircle,
  CheckCircle2,
  Trash2,
} from 'lucide-react';
import {
  createEmployeeAction,
  deleteEmployeeAction,
  toggleEmployeeStatusAction,
  updateEmployeeAction,
} from '@/lib/actions/employees';
import { linkUserEmployeeAction } from '@/lib/actions/admin';
import type { Employee, UserProfile } from '@/lib/supabase/types';
import { Card, CardContent } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input, Select, Textarea } from '@/components/ui/input';
import { Badge } from '@/components/ui/badge';
import { SearchableSelect } from '@/components/ui/searchable-select';

interface EmployeesClientProps {
  initialEmployees: Employee[];
  canEdit: boolean;
  canAddEmployee?: boolean;
  canEditEmployee?: boolean;
  canToggleEmployeeStatus?: boolean;
  canDeleteEmployee?: boolean;
  isAdmin?: boolean;
  users?: UserProfile[];
  onEmployeesChange?: React.Dispatch<React.SetStateAction<Employee[]>>;
}

export function EmployeesClient({
  initialEmployees,
  canEdit,
  canAddEmployee,
  canEditEmployee,
  canToggleEmployeeStatus,
  canDeleteEmployee,
  isAdmin = false,
  users = [],
  onEmployeesChange,
}: EmployeesClientProps) {
  const allowAdd = canAddEmployee ?? canEdit;
  const allowEdit = canEditEmployee ?? canEdit;
  const allowToggleStatus = canToggleEmployeeStatus ?? canEdit;
  const allowDelete = canDeleteEmployee ?? isAdmin;
  const router = useRouter();
  const [employees, setEmployees] = useState<Employee[]>(initialEmployees);

  useEffect(() => {
    setEmployees(initialEmployees);
  }, [initialEmployees]);

  function updateEmployees(updater: React.SetStateAction<Employee[]>) {
    setEmployees(updater);
    onEmployeesChange?.(updater);
  }

  const [deleteTarget, setDeleteTarget] = useState<Employee | null>(null);
  const [deleteEntryMode, setDeleteEntryMode] = useState<'anonymize' | 'delete_entries'>('anonymize');
  const [deleting, setDeleting] = useState(false);
  const [deleteError, setDeleteError] = useState<string | null>(null);
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | 'active' | 'inactive'>('active');
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<Employee | null>(null);

  const [code, setCode] = useState('');
  const [fullName, setFullName] = useState('');
  const [phone, setPhone] = useState('');
  const [joiningDate, setJoiningDate] = useState('');
  const [notes, setNotes] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [toast, setToast] = useState<string | null>(null);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return employees.filter((e) => {
      if (statusFilter !== 'all' && e.status !== statusFilter) return false;
      if (!q) return true;
      return (
        e.full_name.toLowerCase().includes(q) ||
        e.employee_code.toLowerCase().includes(q) ||
        (e.phone || '').toLowerCase().includes(q)
      );
    });
  }, [employees, search, statusFilter]);

  function openCreate() {
    setEditing(null);
    setCode('');
    setFullName('');
    setPhone('');
    setJoiningDate('');
    setNotes('');
    setError(null);
    setModalOpen(true);
  }

  function openEdit(emp: Employee) {
    setEditing(emp);
    setCode(emp.employee_code);
    setFullName(emp.full_name);
    setPhone(emp.phone || '');
    setJoiningDate(emp.joining_date || '');
    setNotes(emp.notes || '');
    setError(null);
    setModalOpen(true);
  }

  async function handleSave(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    setError(null);

    const payload = {
      employee_code: code,
      full_name: fullName,
      phone,
      joining_date: joiningDate,
      status: editing ? editing.status : 'active',
      notes,
    };

    const res = editing
      ? await updateEmployeeAction(editing.id, payload)
      : await createEmployeeAction(payload);

    setSaving(false);
    if (!res.ok) {
      setError(res.error);
      return;
    }

    if (editing) {
      updateEmployees((prev) => prev.map((item) => (item.id === editing.id ? res.data : item)));
      setToast(`Updated employee ${res.data.full_name}`);
    } else {
      updateEmployees((prev) => [...prev, res.data]);
      setToast(`Added employee ${res.data.full_name}`);
    }
    setModalOpen(false);
  }

  async function handleToggleStatus(emp: Employee) {
    const next = emp.status === 'active' ? 'inactive' : 'active';
    const res = await toggleEmployeeStatusAction(emp.id, next);
    if (!res.ok) {
      setToast(res.error);
      return;
    }
    updateEmployees((prev) => prev.map((item) => (item.id === emp.id ? res.data : item)));
    setToast(
      `${res.data.full_name} marked as ${res.data.status === 'active' ? 'Active' : 'Inactive'}`
    );
  }

  async function handleMatchUser(empId: string, userId: string) {
    if (userId) {
      const res = await linkUserEmployeeAction(userId, empId);
      if (!res.ok) {
        setToast(res.error);
        return;
      }
      updateEmployees((prev) =>
        prev.map((item) => {
          if (item.id === empId) return { ...item, user_id: userId };
          if (item.user_id === userId) return { ...item, user_id: null };
          return item;
        })
      );
      setToast('Matched employee to user account.');
    } else {
      const currentEmp = employees.find((e) => e.id === empId);
      if (currentEmp?.user_id) {
        const res = await linkUserEmployeeAction(currentEmp.user_id, null);
        if (!res.ok) {
          setToast(res.error);
          return;
        }
        updateEmployees((prev) =>
          prev.map((item) =>
            item.id === empId ? { ...item, user_id: null } : item
          )
        );
        setToast('Unlinked user account from employee.');
      }
    }
  }

  async function handleConfirmDeleteEmployee() {
    if (!deleteTarget) return;
    setDeleting(true);
    setDeleteError(null);
    const res = await deleteEmployeeAction(deleteTarget.id, deleteEntryMode);
    setDeleting(false);
    if (!res.ok) {
      setDeleteError(res.error);
      return;
    }
    const deletedName = deleteTarget.full_name;
    updateEmployees((prev) => prev.filter((item) => item.id !== deleteTarget.id));
    setDeleteTarget(null);
    setToast(
      deleteEntryMode === 'delete_entries'
        ? `Permanently deleted ${deletedName} and all their entries.`
        : `Permanently deleted ${deletedName}. Existing entries kept as "Entry by Deleted Employee".`
    );
    router.refresh();
  }

  const userSelectOptions = useMemo(
    () =>
      users.map((u) => ({
        value: u.id,
        label: `${u.display_name} (${u.role})`,
        subLabel: u.email,
      })),
    [users]
  );

  return (
    <div className="space-y-5">
      {toast && (
        <div className="rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-800 flex items-center justify-between">
          <span className="flex items-center gap-2">
            <CheckCircle2 className="h-4 w-4 text-emerald-600" />
            {toast}
          </span>
          <button onClick={() => setToast(null)} className="text-xs font-semibold underline cursor-pointer">
            Dismiss
          </button>
        </div>
      )}

      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-3 flex-1 min-w-[260px]">
          <div className="relative flex-1 max-w-sm">
            <Search className="h-4 w-4 text-slate-400 absolute left-3.5 top-3.5" />
            <Input
              placeholder="Search by code, name, or phone..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className="pl-10"
            />
          </div>
          <Select
            aria-label="Filter status"
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value as 'all' | 'active' | 'inactive')}
            className="w-36"
          >
            <option value="active">Active Only</option>
            <option value="inactive">Inactive</option>
            <option value="all">All Status</option>
          </Select>
        </div>

        {allowAdd && (
          <Button onClick={openCreate}>
            <UserPlus className="h-4 w-4" />
            Add Employee
          </Button>
        )}
      </div>

      <Card>
        <CardContent className="p-0">
          {filtered.length === 0 ? (
            <div className="p-10 text-center text-sm text-slate-500">
              No employees match your filter.
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-sm text-left">
                <thead className="bg-[#FAF8F5] text-xs uppercase text-slate-500 border-b border-[#E7E2DA]">
                  <tr>
                    <th className="px-5 py-3 font-semibold">Code</th>
                    <th className="px-5 py-3 font-semibold">Full Name</th>
                    <th className="px-5 py-3 font-semibold">Phone</th>
                    <th className="px-5 py-3 font-semibold">Joining Date</th>
                    {isAdmin && (
                      <th className="px-5 py-3 font-semibold">Matched User</th>
                    )}
                    <th className="px-5 py-3 font-semibold">Status</th>
                    <th className="px-5 py-3 font-semibold text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#E7E2DA]">
                  {filtered.map((emp) => (
                    <tr key={emp.id} className="hover:bg-[#FAF8F5]/60 transition-colors">
                      <td className="px-5 py-3.5 font-mono text-xs font-semibold text-slate-900">
                        {emp.employee_code}
                      </td>
                      <td className="px-5 py-3.5 font-semibold text-slate-900">
                        <Link
                          href={`/employees/${emp.id}`}
                          className="hover:text-[#B85D32] hover:underline"
                        >
                          {emp.full_name}
                        </Link>
                      </td>
                      <td className="px-5 py-3.5 text-slate-600 font-mono text-xs">
                        {emp.phone || '—'}
                      </td>
                      <td className="px-5 py-3.5 text-slate-600 text-xs">
                        {emp.joining_date || '—'}
                      </td>
                      {isAdmin && (
                        <td className="px-5 py-3.5 min-w-[210px]">
                          <SearchableSelect
                            options={userSelectOptions}
                            value={emp.user_id || ''}
                            onChange={(val) => handleMatchUser(emp.id, val)}
                            placeholder="— Not matched —"
                            emptyOptionLabel="— Not matched —"
                            searchPlaceholder="Search user..."
                            className="w-52"
                          />
                        </td>
                      )}
                      <td className="px-5 py-3.5">
                        <Badge variant={emp.status === 'active' ? 'success' : 'default'}>
                          {emp.status}
                        </Badge>
                      </td>
                      <td className="px-5 py-3.5 text-right">
                        <div className="inline-flex items-center gap-1.5">
                          <Link href={`/employees/${emp.id}`}>
                            <Button variant="ghost" size="sm" title="View Profile & History">
                              <Eye className="h-3.5 w-3.5" />
                              History
                            </Button>
                          </Link>
                          {allowEdit && (
                            <Button
                              variant="ghost"
                              size="sm"
                              onClick={() => openEdit(emp)}
                              title="Edit Employee"
                            >
                              <Edit3 className="h-3.5 w-3.5" />
                            </Button>
                          )}
                          {allowToggleStatus && (
                            <Button
                              variant="ghost"
                              size="sm"
                              onClick={() => handleToggleStatus(emp)}
                              title={emp.status === 'active' ? 'Deactivate' : 'Activate'}
                            >
                              <Power
                                className={
                                  emp.status === 'active'
                                    ? 'h-3.5 w-3.5 text-amber-600'
                                    : 'h-3.5 w-3.5 text-emerald-600'
                                }
                              />
                            </Button>
                          )}
                          {allowDelete && (
                            <Button
                              variant="ghost"
                              size="sm"
                              onClick={() => {
                                setDeleteTarget(emp);
                                setDeleteEntryMode('anonymize');
                                setDeleteError(null);
                              }}
                              title="Permanently Delete Employee"
                            >
                              <Trash2 className="h-3.5 w-3.5 text-red-600" />
                            </Button>
                          )}
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </CardContent>
      </Card>

      <AnimatePresence>
        {modalOpen && (
          <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              onClick={() => setModalOpen(false)}
              className="fixed inset-0 bg-slate-900/40 backdrop-blur-xs"
            />
            <motion.div
              initial={{ opacity: 0, scale: 0.96, y: 8 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.96, y: 8 }}
              className="relative z-10 w-full max-w-lg rounded-2xl border border-[#E7E2DA] bg-white p-6 shadow-2xl"
            >
              <div className="flex items-center justify-between pb-4 border-b border-[#E7E2DA]">
                <h2 className="text-lg font-bold text-slate-900">
                  {editing ? 'Edit Employee' : 'Add New Employee'}
                </h2>
                <button
                  type="button"
                  onClick={() => setModalOpen(false)}
                  className="rounded-lg p-1.5 text-slate-500 hover:bg-[#F3EFE9] cursor-pointer"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>

              <form onSubmit={handleSave} className="mt-4 space-y-4">
                <div className="grid sm:grid-cols-2 gap-4">
                  <div className="space-y-1.5">
                    <label className="text-xs font-semibold text-slate-700">
                      Employee Code *
                    </label>
                    <Input
                      required
                      placeholder="e.g. EMP-001"
                      value={code}
                      onChange={(e) => setCode(e.target.value)}
                      className="font-mono uppercase"
                    />
                  </div>
                  <div className="space-y-1.5">
                    <label className="text-xs font-semibold text-slate-700">
                      Joining Date
                    </label>
                    <Input
                      type="date"
                      value={joiningDate}
                      onChange={(e) => setJoiningDate(e.target.value)}
                    />
                  </div>
                </div>

                <div className="space-y-1.5">
                  <label className="text-xs font-semibold text-slate-700">
                    Full Name *
                  </label>
                  <Input
                    required
                    placeholder="e.g. Sureshbhai Prajapati"
                    value={fullName}
                    onChange={(e) => setFullName(e.target.value)}
                  />
                </div>

                <div className="space-y-1.5">
                  <label className="text-xs font-semibold text-slate-700">
                    Phone Number
                  </label>
                  <Input
                    placeholder="e.g. +91 98765 43210"
                    value={phone}
                    onChange={(e) => setPhone(e.target.value)}
                  />
                </div>

                <div className="space-y-1.5">
                  <label className="text-xs font-semibold text-slate-700">
                    Notes
                  </label>
                  <Textarea
                    placeholder="Role, team, or remarks..."
                    value={notes}
                    onChange={(e) => setNotes(e.target.value)}
                  />
                </div>

                {error && (
                  <div className="rounded-xl border border-red-200 bg-red-50 p-3 text-xs text-red-700 flex items-center gap-2">
                    <AlertCircle className="h-4 w-4 shrink-0" />
                    <span>{error}</span>
                  </div>
                )}

                <div className="flex justify-end gap-2.5 pt-2">
                  <Button type="button" variant="secondary" onClick={() => setModalOpen(false)}>
                    Cancel
                  </Button>
                  <Button type="submit" disabled={saving}>
                    {saving ? 'Saving...' : editing ? 'Save Changes' : 'Create Employee'}
                  </Button>
                </div>
              </form>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {deleteTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4 backdrop-blur-xs">
          <div className="w-full max-w-md rounded-2xl border border-[#E7E2DA] bg-white p-6 shadow-xl space-y-4">
            <div className="flex items-start gap-3">
              <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-red-50 text-red-600 border border-red-200 shrink-0">
                <Trash2 className="h-5 w-5" />
              </div>
              <div>
                <h3 className="text-base font-bold text-slate-900">
                  Permanently Delete Employee
                </h3>
                <p className="text-xs text-slate-600 mt-1">
                  You are about to permanently delete <strong>{deleteTarget.full_name}</strong> ({deleteTarget.employee_code}). This cannot be undone. Choose how to handle their existing issue/return entries:
                </p>
              </div>
            </div>

            <div className="space-y-2.5">
              <label
                className={`flex items-start gap-2.5 rounded-xl border p-3 cursor-pointer transition-colors ${
                  deleteEntryMode === 'anonymize'
                    ? 'border-[#B85D32] bg-[#FDF3ED]/60'
                    : 'border-[#E7E2DA] hover:bg-[#FAF8F5]'
                }`}
              >
                <input
                  type="radio"
                  name="deleteEntryMode"
                  value="anonymize"
                  checked={deleteEntryMode === 'anonymize'}
                  onChange={() => setDeleteEntryMode('anonymize')}
                  className="mt-0.5 accent-[#B85D32]"
                />
                <div className="text-xs">
                  <p className="font-semibold text-slate-900">
                    Keep entries as &ldquo;Entry by Deleted Employee&rdquo;
                  </p>
                  <p className="text-slate-500 mt-0.5">
                    Employee is permanently deleted, but all their past issue &amp; return entries remain in history and reports labeled &ldquo;Entry by Deleted Employee&rdquo;.
                  </p>
                </div>
              </label>

              <label
                className={`flex items-start gap-2.5 rounded-xl border p-3 cursor-pointer transition-colors ${
                  deleteEntryMode === 'delete_entries'
                    ? 'border-red-500 bg-red-50/70'
                    : 'border-[#E7E2DA] hover:bg-[#FAF8F5]'
                }`}
              >
                <input
                  type="radio"
                  name="deleteEntryMode"
                  value="delete_entries"
                  checked={deleteEntryMode === 'delete_entries'}
                  onChange={() => setDeleteEntryMode('delete_entries')}
                  className="mt-0.5 accent-red-600"
                />
                <div className="text-xs">
                  <p className="font-semibold text-red-900">
                    Delete employee &amp; all their entries
                  </p>
                  <p className="text-red-700/80 mt-0.5">
                    Permanently deletes the employee along with every issue &amp; return entry linked to them.
                  </p>
                </div>
              </label>
            </div>

            {deleteError && (
              <div className="rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700 flex items-center gap-2">
                <AlertCircle className="h-4 w-4 shrink-0" />
                <span>{deleteError}</span>
              </div>
            )}

            <div className="flex items-center justify-end gap-2 pt-1">
              <Button
                type="button"
                variant="outline"
                disabled={deleting}
                onClick={() => setDeleteTarget(null)}
              >
                Cancel
              </Button>
              <Button
                type="button"
                variant="danger"
                disabled={deleting}
                onClick={handleConfirmDeleteEmployee}
              >
                {deleting ? 'Deleting...' : 'Delete Permanently'}
              </Button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
