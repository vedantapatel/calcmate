'use client';

import { useMemo, useState } from 'react';
import Link from 'next/link';
import Decimal from 'decimal.js';
import { ArrowLeft, Download, Printer, Search } from 'lucide-react';
import type { Employee, IssueTransaction, ReturnTransaction } from '@/lib/supabase/types';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input, Select } from '@/components/ui/input';
import { Badge } from '@/components/ui/badge';
import { buildCsv, formatDateTimeInTz, formatLengthFt, formatWeightG } from '@/lib/utils/format';

interface EmployeeHistoryClientProps {
  employee: Employee;
  issues: IssueTransaction[];
  returns: ReturnTransaction[];
  timezone: string;
  precision: number;
  hideBackButton?: boolean;
}

export function EmployeeHistoryClient({
  employee,
  issues,
  returns,
  timezone,
  precision,
  hideBackButton = false,
}: EmployeeHistoryClientProps) {
  const [search, setSearch] = useState('');
  const [typeFilter, setTypeFilter] = useState<'all' | 'issue' | 'return'>('all');
  const [fromDate, setFromDate] = useState('');
  const [toDate, setToDate] = useState('');

  const issueMap = useMemo(() => {
    const map = new Map<string, IssueTransaction>();
    issues.forEach((i) => map.set(i.id, i));
    return map;
  }, [issues]);

  const summary = useMemo(() => {
    let issuedW = new Decimal(0);
    let issuedL = new Decimal(0);
    let returnedW = new Decimal(0);
    let returnedL = new Decimal(0);
    let postedIssueCount = 0;

    for (const i of issues) {
      if (i.status === 'posted') {
        postedIssueCount++;
        issuedW = issuedW.plus(i.net_weight_g);
        issuedL = issuedL.plus(i.calculated_length_ft);
      }
    }
    for (const r of returns) {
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
  }, [issues, returns]);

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

    for (const i of issues) {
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

    for (const r of returns) {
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
  }, [issues, returns, issueMap]);

  const ledgerRows = useMemo(() => {
    const combined = [
      ...issues.map((i) => ({
        id: i.id,
        type: 'issue' as const,
        txNumber: i.transaction_number,
        pipeLabel: `${i.pipe_code_snapshot} · ${i.pipe_name_snapshot}`,
        weightG: i.net_weight_g,
        lengthFt: i.calculated_length_ft,
        gPerFt: i.grams_per_foot_snapshot,
        jobRef: i.job_reference || '—',
        status: i.status,
        createdAt: i.created_at,
      })),
      ...returns.map((r) => {
        const parent = issueMap.get(r.issue_transaction_id);
        return {
          id: r.id,
          type: 'return' as const,
          txNumber: r.transaction_number,
          pipeLabel: parent
            ? `${parent.pipe_code_snapshot} · ${parent.pipe_name_snapshot} (vs ${parent.transaction_number})`
            : 'Return',
          weightG: r.returned_weight_g,
          lengthFt: r.returned_length_ft,
          gPerFt: r.grams_per_foot_snapshot,
          jobRef: r.notes || '—',
          status: r.status,
          createdAt: r.created_at,
        };
      }),
    ].sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());

    const q = search.trim().toLowerCase();
    return combined.filter((row) => {
      if (typeFilter !== 'all' && row.type !== typeFilter) return false;
      if (fromDate && row.createdAt.slice(0, 10) < fromDate) return false;
      if (toDate && row.createdAt.slice(0, 10) > toDate) return false;
      if (!q) return true;
      return (
        row.txNumber.toLowerCase().includes(q) ||
        row.pipeLabel.toLowerCase().includes(q) ||
        row.jobRef.toLowerCase().includes(q)
      );
    });
  }, [issues, returns, issueMap, typeFilter, fromDate, toDate, search]);

  function handleExportCsv() {
    const csv = buildCsv(
      ['Date/Time', 'Tx #', 'Type', 'Pipe', 'Weight (g)', 'Length (ft)', 'Calibration (g/ft)', 'Job/Notes', 'Status'],
      ledgerRows.map((r) => [
        formatDateTimeInTz(r.createdAt, timezone),
        r.txNumber,
        r.type.toUpperCase(),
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
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <Card>
          <CardContent className="p-4">
            <p className="text-xs font-bold uppercase text-slate-500">Total Issues</p>
            <p className="mt-1 font-mono text-2xl font-bold">{summary.postedIssueCount}</p>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="p-4">
            <p className="text-xs font-bold uppercase text-slate-500">Issued Total</p>
            <p className="mt-1 font-mono text-xl font-bold text-slate-900">
              {formatLengthFt(summary.issuedL, precision)}
            </p>
            <p className="mt-0.5 font-mono text-sm font-semibold text-slate-700">
              {formatWeightG(summary.issuedW)}
            </p>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="p-4">
            <p className="text-xs font-bold uppercase text-slate-500">Returned Total</p>
            <p className="mt-1 font-mono text-xl font-bold text-emerald-700">
              {formatLengthFt(summary.returnedL, precision)}
            </p>
            <p className="mt-0.5 font-mono text-sm font-semibold text-emerald-700/80">
              {formatWeightG(summary.returnedW)}
            </p>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="p-4">
            <p className="text-xs font-bold uppercase text-slate-500">Net Consumption</p>
            <p className="mt-1 font-mono text-xl font-bold text-[#B85D32]">
              {formatLengthFt(summary.netL, precision)}
            </p>
            <p className="mt-0.5 font-mono text-sm font-semibold text-[#9F4D27]">
              {formatWeightG(summary.netW)}
            </p>
          </CardContent>
        </Card>
      </div>

      <Card>
        <CardHeader className="border-b border-[#E7E2DA]">
          <CardTitle>Material-Wise Usage Breakdown</CardTitle>
        </CardHeader>
        <CardContent className="p-0">
          {byMaterial.length === 0 ? (
            <div className="p-8 text-center text-sm text-slate-500">
              No posted material usage for this employee yet.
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
                        <p className="font-semibold text-slate-900">
                          {formatLengthFt(m.issL.toFixed(4), precision)}
                        </p>
                        <p className="text-xs font-medium text-slate-600">
                          {formatWeightG(m.issW.toFixed(4))}
                        </p>
                      </td>
                      <td className="px-4 py-3 text-right font-mono whitespace-nowrap">
                        <p className="font-semibold text-emerald-700">
                          {formatLengthFt(m.retL.toFixed(4), precision)}
                        </p>
                        <p className="text-xs font-medium text-emerald-700/80">
                          {formatWeightG(m.retW.toFixed(4))}
                        </p>
                      </td>
                      <td className="px-4 py-3 text-right font-mono whitespace-nowrap">
                        <p className="font-bold text-[#B85D32]">
                          {formatLengthFt(m.netL.toFixed(4), precision)}
                        </p>
                        <p className="text-xs font-semibold text-[#9F4D27]">
                          {formatWeightG(m.netW.toFixed(4))}
                        </p>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </CardContent>
      </Card>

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
              <Input
                type="date"
                value={fromDate}
                onChange={(e) => setFromDate(e.target.value)}
                className="h-9 w-36 text-xs"
              />
              <Input
                type="date"
                value={toDate}
                onChange={(e) => setToDate(e.target.value)}
                className="h-9 w-36 text-xs"
              />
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
                        {formatDateTimeInTz(row.createdAt, timezone)}
                      </td>
                      <td className="px-4 py-3">
                        <Badge variant={row.type === 'issue' ? 'copper' : 'success'}>
                          {row.type === 'issue' ? 'ISSUE' : 'RETURN'}
                        </Badge>
                      </td>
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
    </div>
  );
}
