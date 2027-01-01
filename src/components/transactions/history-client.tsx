'use client';

import { useMemo, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { ArrowUpRight, Download, Printer, Search, X, AlertCircle, CheckCircle2, Edit3 } from 'lucide-react';
import {
  deleteIssueEntryAction,
  toggleIssueCompletionAction,
} from '@/lib/actions/transactions';
import type {
  Employee,
  IssueTransaction,
  PipeWithActiveCalibration,
  ReturnTransaction,
  Site,
} from '@/lib/supabase/types';
import { EditIssueEntryModal } from '@/components/transactions/edit-issue-entry-modal';
import { EditReturnEntryModal } from '@/components/transactions/edit-return-entry-modal';
import {
  BreakdownModal,
  type BreakdownItem,
} from '@/components/ui/breakdown-modal';
import { Card, CardContent, CardHeader } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input, Select } from '@/components/ui/input';
import { Badge } from '@/components/ui/badge';
import { buildCsv, formatDateTimeInTz, formatLengthFt, formatWeightG } from '@/lib/utils/format';

interface HistoryClientProps {
  issues: IssueTransaction[];
  returns: ReturnTransaction[];
  employees?: Employee[];
  pipes?: PipeWithActiveCalibration[];
  sites?: Site[];
  materialTypes?: Record<string, string | null>;
  timezone: string;
  precision: number;
  isAdmin: boolean;
  canTransact?: boolean;
  canIssueMaterial?: boolean;
  canEditIssueEntry?: boolean;
  canEditReturnEntry?: boolean;
  canDeleteIssueEntry?: boolean;
  canToggleIssueCompletion?: boolean;
  onMakeIssue?: () => void;
}

export function HistoryClient({
  issues: initialIssues,
  returns: initialReturns,
  employees = [],
  pipes = [],
  sites = [],
  materialTypes = {},
  timezone,
  precision,
  isAdmin,
  canTransact = false,
  canIssueMaterial,
  canEditIssueEntry,
  canEditReturnEntry,
  canDeleteIssueEntry,
  canToggleIssueCompletion,
  onMakeIssue,
}: HistoryClientProps) {
  const allowEditIssue = canEditIssueEntry ?? isAdmin;
  const allowEditReturn = canEditReturnEntry ?? isAdmin;
  const allowDeleteIssue = canDeleteIssueEntry ?? isAdmin;
  const allowToggleCompletion = canToggleIssueCompletion ?? (canTransact || isAdmin);
  const hasRowActions = allowEditIssue || allowDeleteIssue;
  void canIssueMaterial;
  const router = useRouter();
  const [deletedIds, setDeletedIds] = useState<Set<string>>(new Set());
  const [editedMap, setEditedMap] = useState<Record<string, IssueTransaction>>({});
  const [editingIssue, setEditingIssue] = useState<IssueTransaction | null>(null);
  const [editedReturnMap, setEditedReturnMap] = useState<Record<string, ReturnTransaction>>({});
  const [editingReturn, setEditingReturn] = useState<ReturnTransaction | null>(null);
  const [completionTarget, setCompletionTarget] = useState<{
    id: string;
    txNumber: string;
    nextCompleted: boolean;
  } | null>(null);
  const [completionSaving, setCompletionSaving] = useState(false);
  const [completionError, setCompletionError] = useState<string | null>(null);
  const [breakdown, setBreakdown] = useState<{
    title: string;
    items: BreakdownItem[];
  } | null>(null);

  const issues = useMemo(
    () =>
      initialIssues
        .filter((i) => !deletedIds.has(i.id))
        .map((i) => editedMap[i.id] || i),
    [initialIssues, deletedIds, editedMap]
  );

  const returns = useMemo(
    () =>
      initialReturns
        .filter((r) => !deletedIds.has(r.issue_transaction_id))
        .map((r) => editedReturnMap[r.id] || r),
    [initialReturns, deletedIds, editedReturnMap]
  );
  const [search, setSearch] = useState('');
  const [employeeFilter, setEmployeeFilter] = useState<string>('all');
  const [materialTypeFilter, setMaterialTypeFilter] = useState<string>('all');
  const [materialFilter, setMaterialFilter] = useState<string>('all');
  const [statusFilter, setStatusFilter] = useState<'all' | 'pending' | 'returned' | 'reversed'>('all');
  const [fromDate, setFromDate] = useState('');
  const [toDate, setToDate] = useState('');
  const [page, setPage] = useState(1);
  const pageSize = 25;

  const [deletingTarget, setDeletingTarget] = useState<{
    id: string;
    txNumber: string;
    employeeName: string;
  } | null>(null);
  const [deleteError, setDeleteError] = useState<string | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [toast, setToast] = useState<string | null>(null);

  const employeeOptions = useMemo(() => {
    const map = new Map<string, string>();
    for (const i of issues) {
      const empKey = i.employee_id || '__deleted_employee__';
      if (!map.has(empKey)) {
        map.set(empKey, i.employee_name_snapshot);
      }
    }
    return Array.from(map.entries())
      .map(([id, name]) => ({ id, name }))
      .sort((a, b) => a.name.localeCompare(b.name));
  }, [issues]);

  const materialTypeOptions = useMemo(() => {
    const set = new Set<string>();
    for (const val of Object.values(materialTypes)) {
      const t = (val || '').trim();
      if (t) set.add(t);
    }
    return Array.from(set).sort((a, b) => a.localeCompare(b));
  }, [materialTypes]);

  const materialOptions = useMemo(() => {
    const map = new Map<string, string>();
    for (const i of issues) {
      if (!map.has(i.pipe_specification_id)) {
        map.set(i.pipe_specification_id, `${i.pipe_code_snapshot} · ${i.pipe_name_snapshot}`);
      }
    }
    return Array.from(map.entries())
      .map(([id, label]) => ({ id, label }))
      .sort((a, b) => a.label.localeCompare(b.label));
  }, [issues]);

  const returnsByIssue = useMemo(() => {
    const m = new Map<string, ReturnTransaction[]>();
    for (const r of returns) {
      if (r.status !== 'posted') continue;
      const arr = m.get(r.issue_transaction_id) || [];
      arr.push(r);
      m.set(r.issue_transaction_id, arr);
    }
    return m;
  }, [returns]);

  const rows = useMemo(() => {
    const unified = issues
      .map((i) => {
        const issueReturns = returnsByIssue.get(i.id) || [];
        const returnedWeightG = issueReturns.reduce(
          (sum, r) => sum + Number(r.returned_weight_g),
          0
        );
        const returnedLengthFt = issueReturns.reduce(
          (sum, r) => sum + Number(r.returned_length_ft),
          0
        );
        const returnCount = issueReturns.length;
        const returnTxNumbers = issueReturns.map((r) => r.transaction_number);
        const entryStatus: 'pending' | 'returned' | 'reversed' =
          i.status === 'reversed'
            ? 'reversed'
            : i.is_completed === true
              ? 'returned'
              : i.is_completed === false
                ? 'pending'
                : returnCount === 0
                  ? 'pending'
                  : 'returned';

        return {
          id: i.id,
          txNumber: i.transaction_number,
          employeeId: i.employee_id || '__deleted_employee__',
          employeeName: i.employee_name_snapshot,
          pipeId: i.pipe_specification_id,
          pipeLabel: `${i.pipe_code_snapshot} · ${i.pipe_name_snapshot}`,
          materialType: materialTypes[i.pipe_specification_id] || '—',
          issuedWeightG: Number(i.net_weight_g),
          issuedLengthFt: Number(i.calculated_length_ft),
          returnedWeightG,
          returnedLengthFt,
          returnCount,
          returnTxNumbers,
          gPerFt: i.grams_per_foot_snapshot,
          jobRef: i.job_reference || i.notes || '—',
          status: i.status,
          entryStatus,
          createdAt: i.created_at,
          createdByName: i.created_by_name_snapshot || null,
        };
      })
      .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());

    const q = search.trim().toLowerCase();
    return unified.filter((r) => {
      if (employeeFilter !== 'all' && r.employeeId !== employeeFilter) return false;
      if (materialTypeFilter !== 'all' && r.materialType !== materialTypeFilter) return false;
      if (materialFilter !== 'all' && r.pipeId !== materialFilter) return false;
      if (statusFilter !== 'all' && r.entryStatus !== statusFilter) return false;
      if (fromDate && r.createdAt.slice(0, 10) < fromDate) return false;
      if (toDate && r.createdAt.slice(0, 10) > toDate) return false;
      if (!q) return true;
      return (
        r.txNumber.toLowerCase().includes(q) ||
        r.returnTxNumbers.some((t) => t.toLowerCase().includes(q)) ||
        r.employeeName.toLowerCase().includes(q) ||
        r.pipeLabel.toLowerCase().includes(q) ||
        r.materialType.toLowerCase().includes(q) ||
        r.jobRef.toLowerCase().includes(q)
      );
    });
  }, [issues, returnsByIssue, materialTypes, employeeFilter, materialTypeFilter, materialFilter, statusFilter, fromDate, toDate, search]);

  const summary = useMemo(() => {
    let totalIssuedG = 0;
    let totalIssuedFt = 0;
    let totalReturnedG = 0;
    let totalReturnedFt = 0;
    let pendingCount = 0;

    for (const r of rows) {
      if (r.status === 'reversed') continue;
      totalIssuedG += r.issuedWeightG;
      totalIssuedFt += r.issuedLengthFt;
      totalReturnedG += r.returnedWeightG;
      totalReturnedFt += r.returnedLengthFt;
      if (r.entryStatus === 'pending') pendingCount += 1;
    }

    return {
      count: rows.length,
      pendingCount,
      totalIssuedG,
      totalIssuedFt,
      totalReturnedG,
      totalReturnedFt,
    };
  }, [rows]);

  const totalPages = Math.max(1, Math.ceil(rows.length / pageSize));
  const pagedRows = rows.slice((page - 1) * pageSize, page * pageSize);

  function handleExportCsv() {
    const csv = buildCsv(
      [
        'Date/Time',
        'Issue Tx #',
        'Employee',
        'Material',
        'Type of Material',
        'Issued Weight (g)',
        'Issued Length (ft)',
        'Returned Weight (g)',
        'Returned Length (ft)',
        'Return Tx #',
        'Calibration (g/ft)',
        'Job/Notes',
        'Status',
      ],
      rows.map((r) => [
        formatDateTimeInTz(r.createdAt, timezone),
        r.txNumber,
        r.employeeName,
        r.pipeLabel,
        r.materialType,
        r.issuedWeightG.toFixed(2),
        r.issuedLengthFt.toFixed(precision),
        r.returnCount > 0 ? r.returnedWeightG.toFixed(2) : '0',
        r.returnCount > 0 ? r.returnedLengthFt.toFixed(precision) : '0',
        r.returnTxNumbers.join('; ') || '—',
        r.gPerFt,
        r.jobRef,
        r.entryStatus.toUpperCase(),
      ])
    );
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `umiya-transactions-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  }

  async function handleConfirmDelete() {
    if (!deletingTarget) return;
    setDeleting(true);
    setDeleteError(null);

    const res = await deleteIssueEntryAction(deletingTarget.id);

    setDeleting(false);
    if (!res.ok) {
      setDeleteError(res.error);
      return;
    }

    setDeletedIds((prev) => new Set(prev).add(deletingTarget.id));
    setToast(`Deleted entry ${deletingTarget.txNumber}.`);
    setDeletingTarget(null);
    router.refresh();
  }

  async function handleConfirmCompletionToggle() {
    if (!completionTarget) return;
    setCompletionSaving(true);
    setCompletionError(null);
    const res = await toggleIssueCompletionAction(
      completionTarget.id,
      completionTarget.nextCompleted
    );
    setCompletionSaving(false);
    if (!res.ok) {
      setCompletionError(res.error);
      return;
    }
    setEditedMap((prev) => ({ ...prev, [res.data.id]: res.data }));
    setToast(
      `Entry ${completionTarget.txNumber} marked as ${
        completionTarget.nextCompleted ? 'Complete' : 'Pending'
      }.`
    );
    setCompletionTarget(null);
    router.refresh();
  }

  function openHistoryBreakdown(kind: 'issue' | 'return') {
    const items: BreakdownItem[] = [];
    for (const r of rows) {
      if (r.status === 'reversed') continue;
      const rawIssue = issues.find((i) => i.id === r.id);
      if (kind === 'issue') {
        items.push({
          id: r.id,
          createdAt: r.createdAt,
          txNumber: r.txNumber,
          kind: 'issue',
          employeeName: r.employeeName,
          siteName: rawIssue?.site_name || '—',
          materialLabel: r.pipeLabel,
          weightG: r.issuedWeightG,
          lengthFt: r.issuedLengthFt,
        });
      } else {
        const rets = returnsByIssue.get(r.id) || [];
        for (const ret of rets) {
          items.push({
            id: ret.id,
            createdAt: ret.created_at,
            txNumber: ret.transaction_number,
            kind: 'return',
            employeeName: r.employeeName,
            siteName: rawIssue?.site_name || '—',
            materialLabel: r.pipeLabel,
            weightG: Number(ret.returned_weight_g),
            lengthFt: Number(ret.returned_length_ft),
          });
        }
      }
    }
    items.sort(
      (a, b) =>
        new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()
    );
    setBreakdown({
      title:
        kind === 'issue'
          ? 'Total Issued Breakdown'
          : 'Total Returned Breakdown',
      items,
    });
  }

  return (
    <div className="space-y-4">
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

      {/* Material-wise Summary Strip */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
        <Card>
          <CardContent className="p-3.5">
            <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">
              Total Entries
            </p>
            <p className="font-mono text-lg font-bold text-slate-900 mt-0.5">
              {summary.count}
            </p>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="p-3.5">
            <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">
              Pending Returns
            </p>
            <p className="font-mono text-lg font-bold text-amber-700 mt-0.5">
              {summary.pendingCount}
            </p>
          </CardContent>
        </Card>
        <Card
          onClick={() => openHistoryBreakdown('issue')}
          className="cursor-pointer hover:border-[#B85D32]/60 transition-colors"
        >
          <CardContent className="p-3.5">
            <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">
              Total Issued
            </p>
            <p className="font-mono text-sm font-bold text-slate-900 mt-0.5 underline decoration-[#B85D32]/40 underline-offset-4">
              {formatLengthFt(summary.totalIssuedFt, precision)}
            </p>
            <p className="font-mono text-xs font-semibold text-slate-700">
              {formatWeightG(summary.totalIssuedG)}
            </p>
            <p className="mt-1 text-[10px] text-[#B85D32] font-medium">
              Click for breakdown →
            </p>
          </CardContent>
        </Card>
        <Card
          onClick={() => openHistoryBreakdown('return')}
          className="cursor-pointer hover:border-emerald-500/60 transition-colors"
        >
          <CardContent className="p-3.5">
            <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">
              Total Returned
            </p>
            <p className="font-mono text-sm font-bold text-emerald-700 mt-0.5 underline decoration-emerald-500/40 underline-offset-4">
              {formatLengthFt(summary.totalReturnedFt, precision)}
            </p>
            <p className="font-mono text-xs font-semibold text-emerald-700/80">
              {formatWeightG(summary.totalReturnedG)}
            </p>
            <p className="mt-1 text-[10px] text-emerald-700 font-medium">
              Click for breakdown →
            </p>
          </CardContent>
        </Card>
      </div>

      <Card>
        <CardHeader className="border-b border-[#E7E2DA]">
          <div className="flex flex-wrap items-center justify-between gap-3 no-print">
            <div className="flex flex-wrap items-center gap-2">
              <div className="relative w-52">
                <Search className="h-3.5 w-3.5 text-slate-400 absolute left-3 top-3" />
                <Input
                  placeholder="Search tx, employee, material..."
                  value={search}
                  onChange={(e) => {
                    setSearch(e.target.value);
                    setPage(1);
                  }}
                  className="h-9 pl-8 text-xs"
                />
              </div>
              <Select
                value={employeeFilter}
                onChange={(e) => {
                  setEmployeeFilter(e.target.value);
                  setPage(1);
                }}
                className="h-9 w-44 text-xs"
                aria-label="Filter by employee"
              >
                <option value="all">All Employees</option>
                {employeeOptions.map((emp) => (
                  <option key={emp.id} value={emp.id}>
                    {emp.name}
                  </option>
                ))}
              </Select>
              <Select
                value={materialTypeFilter}
                onChange={(e) => {
                  setMaterialTypeFilter(e.target.value);
                  setPage(1);
                }}
                className="h-9 w-44 text-xs"
                aria-label="Filter by material type"
              >
                <option value="all">All Material Types</option>
                {materialTypeOptions.map((t) => (
                  <option key={t} value={t}>
                    {t}
                  </option>
                ))}
              </Select>
              <Select
                value={materialFilter}
                onChange={(e) => {
                  setMaterialFilter(e.target.value);
                  setPage(1);
                }}
                className="h-9 w-48 text-xs"
                aria-label="Filter by material"
              >
                <option value="all">All Materials (Material-wise)</option>
                {materialOptions.map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.label}
                  </option>
                ))}
              </Select>
              <Select
                value={statusFilter}
                onChange={(e) => {
                  setStatusFilter(
                    e.target.value as 'all' | 'pending' | 'returned' | 'reversed'
                  );
                  setPage(1);
                }}
                className="h-9 w-36 text-xs"
              >
                <option value="all">All Status</option>
                <option value="pending">Pending Return</option>
                <option value="returned">Returned</option>
                <option value="reversed">Reversed</option>
              </Select>
              <Input
                type="date"
                value={fromDate}
                onChange={(e) => {
                  setFromDate(e.target.value);
                  setPage(1);
                }}
                className="h-9 w-36 text-xs"
              />
              <Input
                type="date"
                value={toDate}
                onChange={(e) => {
                  setToDate(e.target.value);
                  setPage(1);
                }}
                className="h-9 w-36 text-xs"
              />
            </div>

            <div className="flex items-center gap-2">
              {canTransact && (
                <Button
                  size="sm"
                  onClick={() => {
                    if (onMakeIssue) {
                      onMakeIssue();
                    } else {
                      router.push('/transactions?type=issue');
                    }
                  }}
                >
                  <ArrowUpRight className="h-4 w-4" />
                  Make Issue Entry
                </Button>
              )}
              <Button variant="outline" size="sm" onClick={handleExportCsv}>
                <Download className="h-4 w-4" />
                CSV
              </Button>
              <Button variant="secondary" size="sm" onClick={() => window.print()}>
                <Printer className="h-4 w-4" />
                Print
              </Button>
            </div>
          </div>
        </CardHeader>

        <CardContent className="p-0">
          {pagedRows.length === 0 ? (
            <div className="p-10 text-center text-sm text-slate-500">
              No transactions match your filters.
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-sm text-left">
                <thead className="bg-[#FAF8F5] text-xs uppercase text-slate-500 border-b border-[#E7E2DA]">
                  <tr>
                    <th className="px-4 py-3 font-semibold">Date/Time</th>
                    <th className="px-4 py-3 font-semibold">Employee</th>
                    <th className="px-4 py-3 font-semibold">Material</th>
                    <th className="px-4 py-3 font-semibold">Type of Material</th>
                    <th className="px-4 py-3 font-semibold text-right">Issue</th>
                    <th className="px-4 py-3 font-semibold text-right">Return</th>
                    <th className="px-4 py-3 font-semibold">Status</th>
                    {hasRowActions && <th className="px-4 py-3 font-semibold text-right no-print">Action</th>}
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#E7E2DA]">
                  {pagedRows.map((row) => (
                    <tr key={row.id} className="hover:bg-[#FAF8F5]/60">
                      <td className="px-4 py-3 text-xs text-slate-500 whitespace-nowrap">
                        <p>{formatDateTimeInTz(row.createdAt, timezone)}</p>
                        {row.createdByName && (
                          <p className="text-[10px] text-slate-400 mt-0.5">
                            by {row.createdByName}
                          </p>
                        )}
                      </td>
                      <td className="px-4 py-3 text-xs font-medium">
                        <Link
                          href={`/employees/${row.employeeId}`}
                          className="hover:text-[#B85D32] hover:underline"
                        >
                          {row.employeeName}
                        </Link>
                      </td>
                      <td className="px-4 py-3 text-xs text-slate-700">{row.pipeLabel}</td>
                      <td className="px-4 py-3 text-xs text-slate-600">{row.materialType}</td>
                      <td className="px-4 py-3 text-right whitespace-nowrap">
                        <p className="font-mono font-semibold text-xs text-slate-900">
                          {formatLengthFt(row.issuedLengthFt, precision)}
                        </p>
                        <p className="font-mono font-semibold text-xs text-slate-600">
                          {formatWeightG(row.issuedWeightG)}
                        </p>
                      </td>
                      <td className="px-4 py-3 text-right whitespace-nowrap">
                        {row.returnCount > 0 ? (
                          <div className="inline-flex items-center gap-1.5 justify-end">
                            <div>
                              <p className="font-mono font-semibold text-xs text-emerald-700">
                                {formatLengthFt(row.returnedLengthFt, precision)}
                              </p>
                              <p className="font-mono font-semibold text-xs text-emerald-700/80">
                                {formatWeightG(row.returnedWeightG)}
                              </p>
                            </div>
                            {allowEditReturn && (returnsByIssue.get(row.id)?.[0] || null) && (
                              <Button
                                variant="ghost"
                                size="sm"
                                title="Edit return entry"
                                aria-label="Edit return entry"
                                onClick={() => {
                                  const firstRet = returnsByIssue.get(row.id)?.[0];
                                  if (firstRet) setEditingReturn(firstRet);
                                }}
                                className="h-6 w-6 p-0 text-slate-400 hover:text-emerald-700 hover:bg-emerald-50 no-print"
                              >
                                <Edit3 className="h-3 w-3" />
                              </Button>
                            )}
                          </div>
                        ) : (
                          <span className="text-xs text-slate-400">—</span>
                        )}
                      </td>
                      <td className="px-4 py-3">
                        {row.entryStatus === 'reversed' ? (
                          <Badge variant="danger">Reversed</Badge>
                        ) : allowToggleCompletion ? (
                          <button
                            type="button"
                            title={
                              row.entryStatus === 'pending'
                                ? 'Click to mark Complete'
                                : 'Click to mark Pending'
                            }
                            onClick={() => {
                              setCompletionError(null);
                              setCompletionTarget({
                                id: row.id,
                                txNumber: row.txNumber,
                                nextCompleted: row.entryStatus === 'pending',
                              });
                            }}
                            className="inline-flex items-center cursor-pointer group"
                          >
                            <Badge
                              variant={
                                row.entryStatus === 'pending'
                                  ? 'warning'
                                  : 'success'
                              }
                              className="group-hover:ring-2 group-hover:ring-[#B85D32]/40 transition-all"
                            >
                              {row.entryStatus === 'pending'
                                ? 'Pending'
                                : 'Complete'}
                            </Badge>
                          </button>
                        ) : row.entryStatus === 'pending' ? (
                          <Badge variant="warning">Pending</Badge>
                        ) : (
                          <Badge variant="success">Complete</Badge>
                        )}
                      </td>
                      {hasRowActions && (
                        <td className="px-4 py-3 text-right no-print whitespace-nowrap">
                          <div className="inline-flex items-center gap-1">
                            {allowEditIssue && row.status !== 'reversed' && (
                              <Button
                                variant="ghost"
                                size="sm"
                                aria-label={`Edit ${row.txNumber}`}
                                title="Edit entry"
                                onClick={() => {
                                  const rawIssue = issues.find((i) => i.id === row.id);
                                  if (rawIssue) setEditingIssue(rawIssue);
                                }}
                                className="h-7 w-7 p-0 text-slate-400 hover:text-[#B85D32] hover:bg-[#FDF3ED]"
                              >
                                <Edit3 className="h-3.5 w-3.5" />
                              </Button>
                            )}
                            {allowDeleteIssue && (
                              <Button
                                variant="ghost"
                                size="sm"
                                aria-label={`Delete ${row.txNumber}`}
                                title="Delete entry"
                                onClick={() => {
                                  setDeleteError(null);
                                  setDeletingTarget({
                                    id: row.id,
                                    txNumber: row.txNumber,
                                    employeeName: row.employeeName,
                                  });
                                }}
                                className="h-7 w-7 p-0 text-slate-400 hover:text-red-600 hover:bg-red-50"
                              >
                                <X className="h-4 w-4" />
                              </Button>
                            )}
                          </div>
                        </td>
                      )}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}

          {totalPages > 1 && (
            <div className="flex items-center justify-between px-4 py-3 border-t border-[#E7E2DA] text-xs text-slate-600 no-print">
              <span>
                Page {page} of {totalPages} ({rows.length} records)
              </span>
              <div className="flex gap-2">
                <Button
                  variant="outline"
                  size="sm"
                  disabled={page <= 1}
                  onClick={() => setPage((p) => p - 1)}
                >
                  Previous
                </Button>
                <Button
                  variant="outline"
                  size="sm"
                  disabled={page >= totalPages}
                  onClick={() => setPage((p) => p + 1)}
                >
                  Next
                </Button>
              </div>
            </div>
          )}
        </CardContent>
      </Card>

      {editingIssue && (
        <EditIssueEntryModal
          issue={editingIssue}
          employees={employees}
          pipes={pipes}
          sites={sites}
          precision={precision}
          onClose={() => setEditingIssue(null)}
          onSaved={(updated) => {
            setEditedMap((prev) => ({ ...prev, [updated.id]: updated }));
            setToast(`Updated entry ${updated.transaction_number}.`);
            setEditingIssue(null);
            router.refresh();
          }}
        />
      )}

      {editingReturn && (
        <EditReturnEntryModal
          ret={editingReturn}
          precision={precision}
          onClose={() => setEditingReturn(null)}
          onSaved={(updated) => {
            setEditedReturnMap((prev) => ({ ...prev, [updated.id]: updated }));
            setToast(`Updated return entry ${updated.transaction_number}.`);
            setEditingReturn(null);
            router.refresh();
          }}
        />
      )}

      {deletingTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
          <div
            className="fixed inset-0 bg-slate-900/40 backdrop-blur-xs"
            onClick={() => !deleting && setDeletingTarget(null)}
          />
          <div className="relative z-10 w-full max-w-md rounded-2xl border border-[#E7E2DA] bg-white p-6 shadow-2xl space-y-4">
            <h3 className="text-lg font-bold text-slate-900">
              Delete {deletingTarget.txNumber}?
            </h3>
            <p className="text-xs text-slate-600">
              Are you sure you want to permanently delete this entry for{' '}
              <span className="font-semibold text-slate-900">
                {deletingTarget.employeeName}
              </span>
              ? Any linked return entries will also be deleted. This action cannot be undone.
            </p>
            {deleteError && (
              <div className="rounded-xl border border-red-200 bg-red-50 p-2.5 text-xs text-red-700 flex items-center gap-2">
                <AlertCircle className="h-4 w-4 shrink-0" />
                <span>{deleteError}</span>
              </div>
            )}
            <div className="flex justify-end gap-2 pt-2">
              <Button
                type="button"
                variant="outline"
                disabled={deleting}
                onClick={() => setDeletingTarget(null)}
              >
                Cancel
              </Button>
              <Button
                type="button"
                variant="danger"
                disabled={deleting}
                onClick={handleConfirmDelete}
              >
                {deleting ? 'Deleting...' : 'Confirm Delete'}
              </Button>
            </div>
          </div>
        </div>
      )}
      {completionTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
          <div
            className="fixed inset-0 bg-slate-900/40 backdrop-blur-xs"
            onClick={() => !completionSaving && setCompletionTarget(null)}
          />
          <div className="relative z-10 w-full max-w-md rounded-2xl border border-[#E7E2DA] bg-white p-6 shadow-2xl space-y-4">
            <div className="flex items-center justify-between pb-3 border-b border-[#E7E2DA]">
              <h2 className="text-lg font-bold text-slate-900">
                {completionTarget.nextCompleted
                  ? 'Mark Entry as Complete?'
                  : 'Mark Entry as Pending?'}
              </h2>
              <button
                type="button"
                disabled={completionSaving}
                onClick={() => setCompletionTarget(null)}
                className="p-1.5 rounded-lg hover:bg-[#F3EFE9] cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <p className="text-xs text-slate-600 leading-relaxed">
              {completionTarget.nextCompleted
                ? `Confirm marking entry "${completionTarget.txNumber}" as Complete?`
                : `Confirm marking entry "${completionTarget.txNumber}" as Pending?`}
            </p>
            {completionError && (
              <div className="rounded-xl border border-red-200 bg-red-50 p-3 text-xs text-red-700 flex items-center gap-2">
                <AlertCircle className="h-4 w-4 shrink-0" />
                <span>{completionError}</span>
              </div>
            )}
            <div className="flex justify-end gap-2 pt-2">
              <Button
                type="button"
                variant="outline"
                disabled={completionSaving}
                onClick={() => setCompletionTarget(null)}
              >
                Cancel
              </Button>
              <Button
                type="button"
                disabled={completionSaving}
                onClick={handleConfirmCompletionToggle}
              >
                {completionSaving
                  ? 'Updating...'
                  : completionTarget.nextCompleted
                    ? 'Confirm Complete'
                    : 'Confirm Pending'}
              </Button>
            </div>
          </div>
        </div>
      )}

      <BreakdownModal
        open={Boolean(breakdown)}
        title={breakdown?.title || ''}
        items={breakdown?.items || []}
        timezone={timezone}
        precision={precision}
        onClose={() => setBreakdown(null)}
      />
    </div>
  );
}
