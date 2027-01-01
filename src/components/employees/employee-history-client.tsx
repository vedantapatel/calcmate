'use client';

import { useMemo, useState } from 'react';
import Link from 'next/link';
import Decimal from 'decimal.js';
import { ArrowLeft, Download, Printer, Search } from 'lucide-react';
import type {
  Employee,
  EmployeeHistoryViewMode,
  IssueTransaction,
  ReturnTransaction,
} from '@/lib/supabase/types';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input, Select } from '@/components/ui/input';
import { Badge } from '@/components/ui/badge';
import {
  BreakdownModal,
  type BreakdownItem,
} from '@/components/ui/breakdown-modal';
import { buildCsv, formatDateTimeInTz, formatLengthFt, formatWeightG } from '@/lib/utils/format';

interface EmployeeHistoryClientProps {
  employee: Employee;
  issues: IssueTransaction[];
  returns: ReturnTransaction[];
  timezone: string;
  precision: number;
  hideBackButton?: boolean;
  maxHistoryDays?: number;
  allowedViewMode?: EmployeeHistoryViewMode;
  showSummaryCards?: boolean;
  showFilters?: boolean;
  canExport?: boolean;
}

export function EmployeeHistoryClient({
  employee,
  issues,
  returns,
  timezone,
  precision,
  hideBackButton = false,
  maxHistoryDays = 0,
  allowedViewMode = 'both',
  showSummaryCards = true,
  showFilters = true,
  canExport = true,
}: EmployeeHistoryClientProps) {
  const [search, setSearch] = useState('');
  const [typeFilter, setTypeFilter] = useState<'all' | 'issue' | 'return'>('all');
  const [siteFilter, setSiteFilter] = useState<string>('all');
  const [viewMode, setViewMode] = useState<EmployeeHistoryViewMode>(allowedViewMode);
  const [durationPreset, setDurationPreset] = useState<
    'max' | '1' | '7' | '15' | '30' | '90' | 'custom'
  >('max');
  const [fromDate, setFromDate] = useState('');
  const [toDate, setToDate] = useState('');
  const [breakdown, setBreakdown] = useState<{
    title: string;
    items: BreakdownItem[];
  } | null>(null);

  const effectiveViewMode: EmployeeHistoryViewMode =
    allowedViewMode === 'both' ? viewMode : allowedViewMode;

  const minAllowedDate = useMemo(() => {
    if (!maxHistoryDays || maxHistoryDays <= 0) return '';
    const d = new Date();
    d.setDate(d.getDate() - (maxHistoryDays - 1));
    return d.toISOString().slice(0, 10);
  }, [maxHistoryDays]);

  const allowedPresets = useMemo(() => {
    const all = [
      { value: '1' as const, days: 1, label: 'Today (1 Day)' },
      { value: '7' as const, days: 7, label: 'Last 7 Days' },
      { value: '15' as const, days: 15, label: 'Last 15 Days' },
      { value: '30' as const, days: 30, label: 'Last 30 Days' },
      { value: '90' as const, days: 90, label: 'Last 90 Days' },
    ];
    if (!maxHistoryDays || maxHistoryDays <= 0) return all;
    return all.filter((p) => p.days <= maxHistoryDays);
  }, [maxHistoryDays]);

  const { durationStartDate, durationEndDate } = useMemo(() => {
    let start = minAllowedDate;
    let end = '';
    if (durationPreset === 'custom') {
      if (fromDate && (!minAllowedDate || fromDate >= minAllowedDate)) {
        start = fromDate;
      }
      if (toDate) end = toDate;
    } else if (durationPreset !== 'max') {
      const days = Number(durationPreset);
      const d = new Date();
      d.setDate(d.getDate() - (days - 1));
      const pStart = d.toISOString().slice(0, 10);
      start = !minAllowedDate || pStart >= minAllowedDate ? pStart : minAllowedDate;
    }
    return { durationStartDate: start, durationEndDate: end };
  }, [durationPreset, fromDate, toDate, minAllowedDate]);

  const issueMap = useMemo(() => {
    const map = new Map<string, IssueTransaction>();
    issues.forEach((i) => map.set(i.id, i));
    return map;
  }, [issues]);

  const durationFilteredIssues = useMemo(() => {
    return issues.filter((i) => {
      const day = i.created_at.slice(0, 10);
      if (durationStartDate && day < durationStartDate) return false;
      if (durationEndDate && day > durationEndDate) return false;
      return true;
    });
  }, [issues, durationStartDate, durationEndDate]);

  const durationFilteredReturns = useMemo(() => {
    return returns.filter((r) => {
      const day = r.created_at.slice(0, 10);
      if (durationStartDate && day < durationStartDate) return false;
      if (durationEndDate && day > durationEndDate) return false;
      return true;
    });
  }, [returns, durationStartDate, durationEndDate]);

  const summary = useMemo(() => {
    let issuedW = new Decimal(0);
    let issuedL = new Decimal(0);
    let returnedW = new Decimal(0);
    let returnedL = new Decimal(0);
    let postedIssueCount = 0;

    for (const i of durationFilteredIssues) {
      if (i.status === 'posted') {
        postedIssueCount++;
        issuedW = issuedW.plus(i.net_weight_g);
        issuedL = issuedL.plus(i.calculated_length_ft);
      }
    }
    for (const r of durationFilteredReturns) {
      if (r.status === 'posted') {
        returnedW = returnedW.plus(r.returned_weight_g);
        returnedL = returnedL.plus(r.returned_length_ft);
      }
    }

    return {
      postedIssueCount,
      issuedW: issuedW.toFixed(4),
      issuedL: issuedL.toFixed(4),
      returnedW: returnedW.toFixed(4),
      returnedL: returnedL.toFixed(4),
      netW: Decimal.max(0, issuedW.minus(returnedW)).toFixed(4),
      netL: Decimal.max(0, issuedL.minus(returnedL)).toFixed(4),
    };
  }, [durationFilteredIssues, durationFilteredReturns]);

  const byMaterial = useMemo(() => {
    const map = new Map<
      string,
      {
        code: string;
        name: string;
        issuesCount: number;
        issW: Decimal;
        issL: Decimal;
        retW: Decimal;
        retL: Decimal;
      }
    >();

    for (const i of durationFilteredIssues) {
      if (i.status !== 'posted') continue;
      const cur = map.get(i.pipe_specification_id) || {
        code: i.pipe_code_snapshot,
        name: i.pipe_name_snapshot,
        issuesCount: 0,
        issW: new Decimal(0),
        issL: new Decimal(0),
        retW: new Decimal(0),
        retL: new Decimal(0),
      };
      cur.issuesCount += 1;
      cur.issW = cur.issW.plus(i.net_weight_g);
      cur.issL = cur.issL.plus(i.calculated_length_ft);
      map.set(i.pipe_specification_id, cur);
    }

    for (const r of durationFilteredReturns) {
      if (r.status !== 'posted') continue;
      const parent = issueMap.get(r.issue_transaction_id);
      if (!parent) continue;
      const cur = map.get(parent.pipe_specification_id);
      if (!cur) continue;
      cur.retW = cur.retW.plus(r.returned_weight_g);
      cur.retL = cur.retL.plus(r.returned_length_ft);
    }

    return Array.from(map.entries()).map(([id, v]) => ({
      id,
      ...v,
      netW: Decimal.max(0, v.issW.minus(v.retW)),
      netL: Decimal.max(0, v.issL.minus(v.retL)),
    }));
  }, [durationFilteredIssues, durationFilteredReturns, issueMap]);

  const bySite = useMemo(() => {
    const map = new Map<
      string,
      {
        siteName: string;
        issuesCount: number;
        issW: Decimal;
        issL: Decimal;
        retW: Decimal;
        retL: Decimal;
      }
    >();

    for (const i of durationFilteredIssues) {
      if (i.status !== 'posted') continue;
      const sName = i.site_name || 'Unassigned Site';
      const cur = map.get(sName) || {
        siteName: sName,
        issuesCount: 0,
        issW: new Decimal(0),
        issL: new Decimal(0),
        retW: new Decimal(0),
        retL: new Decimal(0),
      };
      cur.issuesCount += 1;
      cur.issW = cur.issW.plus(i.net_weight_g);
      cur.issL = cur.issL.plus(i.calculated_length_ft);
      map.set(sName, cur);
    }

    for (const r of durationFilteredReturns) {
      if (r.status !== 'posted') continue;
      const parent = issueMap.get(r.issue_transaction_id);
      if (!parent) continue;
      const sName = parent.site_name || 'Unassigned Site';
      const cur = map.get(sName);
      if (!cur) continue;
      cur.retW = cur.retW.plus(r.returned_weight_g);
      cur.retL = cur.retL.plus(r.returned_length_ft);
    }

    return Array.from(map.values())
      .map((v) => ({
        ...v,
        netW: Decimal.max(0, v.issW.minus(v.retW)),
        netL: Decimal.max(0, v.issL.minus(v.retL)),
      }))
      .sort((a, b) => a.siteName.localeCompare(b.siteName));
  }, [durationFilteredIssues, durationFilteredReturns, issueMap]);

  const siteOptions = useMemo(
    () => bySite.map((s) => s.siteName),
    [bySite]
  );

  const ledgerRows = useMemo(() => {
    const combined = [
      ...durationFilteredIssues.map((i) => ({
        id: i.id,
        type: 'issue' as const,
        txNumber: i.transaction_number,
        siteName: i.site_name || '—',
        pipeLabel: `${i.pipe_code_snapshot} · ${i.pipe_name_snapshot}`,
        weightG: i.net_weight_g,
        lengthFt: i.calculated_length_ft,
        gPerFt: i.grams_per_foot_snapshot,
        jobRef: i.job_reference || '—',
        status: i.status,
        createdAt: i.created_at,
        createdByName: i.created_by_name_snapshot || null,
      })),
      ...durationFilteredReturns.map((r) => {
        const parent = issueMap.get(r.issue_transaction_id);
        return {
          id: r.id,
          type: 'return' as const,
          txNumber: r.transaction_number,
          siteName: parent?.site_name || '—',
          pipeLabel: parent
            ? `${parent.pipe_code_snapshot} · ${parent.pipe_name_snapshot} (vs ${parent.transaction_number})`
            : 'Return',
          weightG: r.returned_weight_g,
          lengthFt: r.returned_length_ft,
          gPerFt: r.grams_per_foot_snapshot,
          jobRef: r.notes || '—',
          status: r.status,
          createdAt: r.created_at,
          createdByName: r.created_by_name_snapshot || null,
        };
      }),
    ].sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());

    const q = search.trim().toLowerCase();
    return combined.filter((row) => {
      if (typeFilter !== 'all' && row.type !== typeFilter) return false;
      if (siteFilter !== 'all' && row.siteName !== siteFilter) return false;
      if (!q) return true;
      return (
        row.txNumber.toLowerCase().includes(q) ||
        row.siteName.toLowerCase().includes(q) ||
        row.pipeLabel.toLowerCase().includes(q) ||
        row.jobRef.toLowerCase().includes(q)
      );
    });
  }, [durationFilteredIssues, durationFilteredReturns, issueMap, typeFilter, siteFilter, search]);

  function handleExportCsv() {
    const csv = buildCsv(
      ['Date/Time', 'Tx #', 'Type', 'Site', 'Pipe', 'Weight (g)', 'Length (ft)', 'Calibration (g/ft)', 'Job/Notes', 'Status'],
      ledgerRows.map((r) => [
        formatDateTimeInTz(r.createdAt, timezone),
        r.txNumber,
        r.type.toUpperCase(),
        r.siteName,
        r.pipeLabel,
        r.weightG,
        r.lengthFt,
        r.gPerFt,
        r.jobRef,
        r.status,
      ])
    );
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${employee.employee_code}-history.csv`;
    a.click();
    URL.revokeObjectURL(url);
  }

  function openEmpBreakdown(opts: {
    title: string;
    kind: 'issue' | 'return' | 'all';
    siteName?: string;
    pipeId?: string;
  }) {
    const items: BreakdownItem[] = [];
    if (opts.kind === 'all' || opts.kind === 'issue') {
      for (const i of durationFilteredIssues) {
        if (i.status !== 'posted') continue;
        if (opts.siteName && (i.site_name || 'Unassigned Site') !== opts.siteName) continue;
        if (opts.pipeId && i.pipe_specification_id !== opts.pipeId) continue;
        items.push({
          id: i.id,
          createdAt: i.created_at,
          txNumber: i.transaction_number,
          kind: 'issue',
          employeeName: employee.full_name,
          siteName: i.site_name || '—',
          materialLabel: `${i.pipe_code_snapshot} · ${i.pipe_name_snapshot}`,
          weightG: Number(i.net_weight_g),
          lengthFt: Number(i.calculated_length_ft),
        });
      }
    }
    if (opts.kind === 'all' || opts.kind === 'return') {
      for (const r of durationFilteredReturns) {
        if (r.status !== 'posted') continue;
        const parent = issueMap.get(r.issue_transaction_id);
        if (!parent) continue;
        if (opts.siteName && (parent.site_name || 'Unassigned Site') !== opts.siteName) continue;
        if (opts.pipeId && parent.pipe_specification_id !== opts.pipeId) continue;
        items.push({
          id: r.id,
          createdAt: r.created_at,
          txNumber: r.transaction_number,
          kind: 'return',
          employeeName: employee.full_name,
          siteName: parent.site_name || '—',
          materialLabel: `${parent.pipe_code_snapshot} · ${parent.pipe_name_snapshot}`,
          weightG: Number(r.returned_weight_g),
          lengthFt: Number(r.returned_length_ft),
        });
      }
    }
    items.sort(
      (a, b) =>
        new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()
    );
    setBreakdown({ title: opts.title, items });
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          {!hideBackButton && (
            <Link href="/employees" className="no-print">
              <Button variant="outline" size="icon">
                <ArrowLeft className="h-4 w-4" />
              </Button>
            </Link>
          )}
          <div>
            <div className="flex items-center gap-2.5">
              <h1 className="text-2xl font-extrabold tracking-tight text-slate-900">
                {employee.full_name}
              </h1>
              <Badge variant={employee.status === 'active' ? 'success' : 'default'}>
                {employee.status}
              </Badge>
            </div>
            {employee.phone && (
              <p className="text-xs font-mono text-slate-500 mt-0.5">
                {employee.phone}
              </p>
            )}
          </div>
        </div>

        {canExport && (
          <div className="flex items-center gap-2 no-print">
            <Button variant="outline" size="sm" onClick={handleExportCsv}>
              <Download className="h-4 w-4" />
              Export CSV
            </Button>
            <Button variant="secondary" size="sm" onClick={() => window.print()}>
              <Printer className="h-4 w-4" />
              Print
            </Button>
          </div>
        )}
      </div>

      {/* Sub-duration & History View Controls */}
      {showFilters && (
      <Card className="no-print">
        <CardContent className="p-4 flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-xs font-bold uppercase tracking-wider text-slate-500">
              Duration:
            </span>
            <Select
              aria-label="Select history duration"
              value={durationPreset}
              onChange={(e) =>
                setDurationPreset(
                  e.target.value as 'max' | '1' | '7' | '15' | '30' | '90' | 'custom'
                )
              }
              className="h-9 w-44 text-xs font-semibold"
            >
              <option value="max">
                {maxHistoryDays > 0
                  ? `Allowed (${maxHistoryDays} Days)`
                  : 'All Time'}
              </option>
              {allowedPresets.map((p) => (
                <option key={p.value} value={p.value}>
                  {p.label}
                </option>
              ))}
              {maxHistoryDays !== 1 && (
                <option value="custom">Custom Range</option>
              )}
            </Select>
            {durationPreset === 'custom' && (
              <>
                <Input
                  type="date"
                  min={minAllowedDate || undefined}
                  value={fromDate}
                  onChange={(e) => setFromDate(e.target.value)}
                  className="h-9 w-36 text-xs"
                />
                <Input
                  type="date"
                  min={minAllowedDate || undefined}
                  value={toDate}
                  onChange={(e) => setToDate(e.target.value)}
                  className="h-9 w-36 text-xs"
                />
              </>
            )}
          </div>

          {allowedViewMode === 'both' && (
            <div className="flex items-center gap-1 rounded-xl bg-[#F3EFE9] p-1 border border-[#E7E2DA]">
              {(
                [
                  { id: 'both', label: 'Both Views' },
                  { id: 'site_wise', label: 'Site-wise' },
                  { id: 'material_wise', label: 'Material-wise' },
                ] as const
              ).map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setViewMode(tab.id)}
                  className={`rounded-lg px-3 py-1.5 text-xs font-semibold cursor-pointer transition-colors ${
                    effectiveViewMode === tab.id
                      ? 'bg-white text-slate-900 shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>
          )}
        </CardContent>
      </Card>
      )}

      {showSummaryCards && (
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <Card>
          <CardContent className="p-4">
            <p className="text-xs font-bold uppercase text-slate-500">Total Issues</p>
            <p className="mt-1 font-mono text-2xl font-bold">{summary.postedIssueCount}</p>
          </CardContent>
        </Card>
        <Card
          onClick={() =>
            openEmpBreakdown({
              title: `${employee.full_name} — Issued Total Breakdown`,
              kind: 'issue',
            })
          }
          className="cursor-pointer hover:border-[#B85D32]/60 transition-colors"
        >
          <CardContent className="p-4">
            <p className="text-xs font-bold uppercase text-slate-500">Issued Total</p>
            <p className="mt-1 font-mono text-xl font-bold text-slate-900 underline decoration-[#B85D32]/40 underline-offset-4">
              {formatLengthFt(summary.issuedL, precision)}
            </p>
            <p className="mt-0.5 font-mono text-sm font-semibold text-slate-700">
              {formatWeightG(summary.issuedW)}
            </p>
            <p className="mt-1 text-[10px] text-[#B85D32] font-medium">
              Click for breakdown →
            </p>
          </CardContent>
        </Card>
        <Card
          onClick={() =>
            openEmpBreakdown({
              title: `${employee.full_name} — Returned Total Breakdown`,
              kind: 'return',
            })
          }
          className="cursor-pointer hover:border-emerald-500/60 transition-colors"
        >
          <CardContent className="p-4">
            <p className="text-xs font-bold uppercase text-slate-500">Returned Total</p>
            <p className="mt-1 font-mono text-xl font-bold text-emerald-700 underline decoration-emerald-500/40 underline-offset-4">
              {formatLengthFt(summary.returnedL, precision)}
            </p>
            <p className="mt-0.5 font-mono text-sm font-semibold text-emerald-700/80">
              {formatWeightG(summary.returnedW)}
            </p>
            <p className="mt-1 text-[10px] text-emerald-700 font-medium">
              Click for breakdown →
            </p>
          </CardContent>
        </Card>
        <Card
          onClick={() =>
            openEmpBreakdown({
              title: `${employee.full_name} — Net Consumption Breakdown`,
              kind: 'all',
            })
          }
          className="cursor-pointer hover:border-[#B85D32]/60 transition-colors"
        >
          <CardContent className="p-4">
            <p className="text-xs font-bold uppercase text-slate-500">Net Consumption</p>
            <p className="mt-1 font-mono text-xl font-bold text-[#B85D32] underline decoration-[#B85D32]/40 underline-offset-4">
              {formatLengthFt(summary.netL, precision)}
            </p>
            <p className="mt-0.5 font-mono text-sm font-semibold text-[#9F4D27]">
              {formatWeightG(summary.netW)}
            </p>
            <p className="mt-1 text-[10px] text-[#B85D32] font-medium">
              Click for breakdown →
            </p>
          </CardContent>
        </Card>
      </div>
      )}

      {(effectiveViewMode === 'both' || effectiveViewMode === 'site_wise') && (
        <Card>
          <CardHeader className="border-b border-[#E7E2DA]">
            <CardTitle>Site-Wise Usage Breakdown</CardTitle>
          </CardHeader>
          <CardContent className="p-0">
            {bySite.length === 0 ? (
              <div className="p-8 text-center text-sm text-slate-500">
                No posted site usage in the selected duration.
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-sm text-left">
                  <thead className="bg-[#FAF8F5] text-xs uppercase text-slate-500 border-b border-[#E7E2DA]">
                    <tr>
                      <th className="px-4 py-3 font-semibold">Site Name</th>
                      <th className="px-4 py-3 font-semibold text-right">Issues</th>
                      <th className="px-4 py-3 font-semibold text-right">Issued</th>
                      <th className="px-4 py-3 font-semibold text-right">Returned</th>
                      <th className="px-4 py-3 font-semibold text-right">Net Consumption</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#E7E2DA]">
                    {bySite.map((s) => (
                      <tr key={s.siteName} className="hover:bg-[#FAF8F5]/60">
                        <td className="px-4 py-3 font-semibold text-slate-800">
                          {s.siteName}
                        </td>
                        <td className="px-4 py-3 text-right font-mono">{s.issuesCount}</td>
                        <td className="px-4 py-3 text-right font-mono whitespace-nowrap">
                          <button
                            type="button"
                            onClick={() =>
                              openEmpBreakdown({
                                title: `${s.siteName} — Issued Breakdown`,
                                kind: 'issue',
                                siteName: s.siteName,
                              })
                            }
                            className="text-right cursor-pointer hover:underline text-slate-900"
                          >
                            <p className="font-semibold">
                              {formatLengthFt(s.issL.toFixed(4), precision)}
                            </p>
                            <p className="text-xs font-medium text-slate-600">
                              {formatWeightG(s.issW.toFixed(4))}
                            </p>
                          </button>
                        </td>
                        <td className="px-4 py-3 text-right font-mono whitespace-nowrap">
                          <button
                            type="button"
                            onClick={() =>
                              openEmpBreakdown({
                                title: `${s.siteName} — Returned Breakdown`,
                                kind: 'return',
                                siteName: s.siteName,
                              })
                            }
                            className="text-right cursor-pointer hover:underline text-emerald-700"
                          >
                            <p className="font-semibold">
                              {formatLengthFt(s.retL.toFixed(4), precision)}
                            </p>
                            <p className="text-xs font-medium text-emerald-700/80">
                              {formatWeightG(s.retW.toFixed(4))}
                            </p>
                          </button>
                        </td>
                        <td className="px-4 py-3 text-right font-mono whitespace-nowrap">
                          <button
                            type="button"
                            onClick={() =>
                              openEmpBreakdown({
                                title: `${s.siteName} — Net Consumption Breakdown`,
                                kind: 'all',
                                siteName: s.siteName,
                              })
                            }
                            className="text-right cursor-pointer hover:underline text-[#B85D32]"
                          >
                            <p className="font-bold">
                              {formatLengthFt(s.netL.toFixed(4), precision)}
                            </p>
                            <p className="text-xs font-semibold text-[#9F4D27]">
                              {formatWeightG(s.netW.toFixed(4))}
                            </p>
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </CardContent>
        </Card>
      )}

      {(effectiveViewMode === 'both' || effectiveViewMode === 'material_wise') && (
        <Card>
          <CardHeader className="border-b border-[#E7E2DA]">
            <CardTitle>Material-Wise Usage Breakdown</CardTitle>
          </CardHeader>
          <CardContent className="p-0">
            {byMaterial.length === 0 ? (
              <div className="p-8 text-center text-sm text-slate-500">
                No posted material usage in the selected duration.
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-sm text-left">
                  <thead className="bg-[#FAF8F5] text-xs uppercase text-slate-500 border-b border-[#E7E2DA]">
                    <tr>
                      <th className="px-4 py-3 font-semibold">Material</th>
                      <th className="px-4 py-3 font-semibold text-right">Issues</th>
                      <th className="px-4 py-3 font-semibold text-right">Issued</th>
                      <th className="px-4 py-3 font-semibold text-right">Returned</th>
                      <th className="px-4 py-3 font-semibold text-right">Net Consumption</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#E7E2DA]">
                    {byMaterial.map((m) => (
                      <tr key={m.id} className="hover:bg-[#FAF8F5]/60">
                        <td className="px-4 py-3 font-semibold text-slate-800">
                          <span className="font-mono text-xs text-slate-500 mr-2">{m.code}</span>
                          {m.name}
                        </td>
                        <td className="px-4 py-3 text-right font-mono">{m.issuesCount}</td>
                        <td className="px-4 py-3 text-right font-mono whitespace-nowrap">
                          <button
                            type="button"
                            onClick={() =>
                              openEmpBreakdown({
                                title: `${m.code} ${m.name} — Issued Breakdown`,
                                kind: 'issue',
                                pipeId: m.id,
                              })
                            }
                            className="text-right cursor-pointer hover:underline text-slate-900"
                          >
                            <p className="font-semibold">
                              {formatLengthFt(m.issL.toFixed(4), precision)}
                            </p>
                            <p className="text-xs font-medium text-slate-600">
                              {formatWeightG(m.issW.toFixed(4))}
                            </p>
                          </button>
                        </td>
                        <td className="px-4 py-3 text-right font-mono whitespace-nowrap">
                          <button
                            type="button"
                            onClick={() =>
                              openEmpBreakdown({
                                title: `${m.code} ${m.name} — Returned Breakdown`,
                                kind: 'return',
                                pipeId: m.id,
                              })
                            }
                            className="text-right cursor-pointer hover:underline text-emerald-700"
                          >
                            <p className="font-semibold">
                              {formatLengthFt(m.retL.toFixed(4), precision)}
                            </p>
                            <p className="text-xs font-medium text-emerald-700/80">
                              {formatWeightG(m.retW.toFixed(4))}
                            </p>
                          </button>
                        </td>
                        <td className="px-4 py-3 text-right font-mono whitespace-nowrap">
                          <button
                            type="button"
                            onClick={() =>
                              openEmpBreakdown({
                                title: `${m.code} ${m.name} — Net Consumption Breakdown`,
                                kind: 'all',
                                pipeId: m.id,
                              })
                            }
                            className="text-right cursor-pointer hover:underline text-[#B85D32]"
                          >
                            <p className="font-bold">
                              {formatLengthFt(m.netL.toFixed(4), precision)}
                            </p>
                            <p className="text-xs font-semibold text-[#9F4D27]">
                              {formatWeightG(m.netW.toFixed(4))}
                            </p>
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </CardContent>
        </Card>
      )}

      <Card>
        <CardHeader className="border-b border-[#E7E2DA]">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <CardTitle>Transaction Ledger</CardTitle>
            <div className="flex flex-wrap items-center gap-2 no-print">
              <div className="relative w-52">
                <Search className="h-3.5 w-3.5 text-slate-400 absolute left-3 top-3" />
                <Input
                  placeholder="Search tx or material..."
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  className="h-9 pl-8 text-xs"
                />
              </div>
              <Select
                value={typeFilter}
                onChange={(e) => setTypeFilter(e.target.value as 'all' | 'issue' | 'return')}
                className="h-9 w-32 text-xs"
              >
                <option value="all">All Types</option>
                <option value="issue">Issues Only</option>
                <option value="return">Returns Only</option>
              </Select>
              <Select
                value={siteFilter}
                onChange={(e) => setSiteFilter(e.target.value)}
                className="h-9 w-40 text-xs"
              >
                <option value="all">All Sites</option>
                {siteOptions.map((s) => (
                  <option key={s} value={s}>
                    {s}
                  </option>
                ))}
              </Select>
            </div>
          </div>
        </CardHeader>
        <CardContent className="p-0">
          {ledgerRows.length === 0 ? (
            <div className="p-10 text-center text-sm text-slate-500">
              No transactions found for this employee.
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-sm text-left">
                <thead className="bg-[#FAF8F5] text-xs uppercase text-slate-500 border-b border-[#E7E2DA]">
                  <tr>
                    <th className="px-4 py-3 font-semibold">Date/Time</th>
                    <th className="px-4 py-3 font-semibold">Type</th>
                    <th className="px-4 py-3 font-semibold">Site</th>
                    <th className="px-4 py-3 font-semibold">Material Specification</th>
                    <th className="px-4 py-3 font-semibold text-right">Weight</th>
                    <th className="px-4 py-3 font-semibold text-right">Length</th>
                    <th className="px-4 py-3 font-semibold">Job / Notes</th>
                    <th className="px-4 py-3 font-semibold">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#E7E2DA]">
                  {ledgerRows.map((row) => (
                    <tr key={`${row.type}-${row.id}`} className="hover:bg-[#FAF8F5]/60">
                      <td className="px-4 py-3 text-xs text-slate-500 whitespace-nowrap">
                        <p>{formatDateTimeInTz(row.createdAt, timezone)}</p>
                        {row.createdByName && (
                          <p className="text-[10px] text-slate-400 mt-0.5">
                            by {row.createdByName}
                          </p>
                        )}
                      </td>
                      <td className="px-4 py-3">
                        <Badge variant={row.type === 'issue' ? 'copper' : 'success'}>
                          {row.type === 'issue' ? 'ISSUE' : 'RETURN'}
                        </Badge>
                      </td>
                      <td className="px-4 py-3 text-xs font-medium text-slate-800">{row.siteName}</td>
                      <td className="px-4 py-3 text-xs text-slate-700">{row.pipeLabel}</td>
                      <td className="px-4 py-3 text-right font-mono text-xs">
                        {formatWeightG(row.weightG)}
                      </td>
                      <td className="px-4 py-3 text-right font-mono font-semibold text-xs">
                        {formatLengthFt(row.lengthFt, precision)}
                      </td>
                      <td className="px-4 py-3 text-xs text-slate-600">{row.jobRef}</td>
                      <td className="px-4 py-3">
                        <Badge variant={row.status === 'posted' ? 'default' : 'danger'}>
                          {row.status}
                        </Badge>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </CardContent>
      </Card>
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
