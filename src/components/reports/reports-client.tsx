'use client';

import { useMemo, useState } from 'react';
import Decimal from 'decimal.js';
import { Download, Printer } from 'lucide-react';
import type { IssueTransaction, ReturnTransaction } from '@/lib/supabase/types';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input, Select } from '@/components/ui/input';
import { buildCsv, formatLengthFt, formatWeightG } from '@/lib/utils/format';

interface ReportsClientProps {
  issues: IssueTransaction[];
  returns: ReturnTransaction[];
  precision: number;
}

export function ReportsClient({
  issues,
  returns,
  precision,
}: ReportsClientProps) {
  const [period, setPeriod] = useState<'all' | 'today' | '7d' | '30d' | 'custom'>('all');
  const [selectedEmployeeId, setSelectedEmployeeId] = useState<string>('all');
  const [fromDate, setFromDate] = useState('');
  const [toDate, setToDate] = useState('');

  const employeeOptions = useMemo(() => {
    const map = new Map<string, string>();
    for (const i of issues) {
      if (i.status === 'posted' && !map.has(i.employee_id)) {
        map.set(i.employee_id, i.employee_name_snapshot);
      }
    }
    return Array.from(map.entries())
      .map(([id, name]) => ({ id, name }))
      .sort((a, b) => a.name.localeCompare(b.name));
  }, [issues]);

  const issueMap = useMemo(() => {
    const m = new Map<string, IssueTransaction>();
    issues.forEach((i) => m.set(i.id, i));
    return m;
  }, [issues]);

  const { filteredIssues, filteredReturns } = useMemo(() => {
    const now = new Date();
    let startStr = '';
    let endStr = '';

    if (period === 'today') {
      startStr = now.toISOString().slice(0, 10);
      endStr = startStr;
    } else if (period === '7d') {
      const d = new Date(now);
      d.setDate(d.getDate() - 7);
      startStr = d.toISOString().slice(0, 10);
    } else if (period === '30d') {
      const d = new Date(now);
      d.setDate(d.getDate() - 30);
      startStr = d.toISOString().slice(0, 10);
    } else if (period === 'custom') {
      startStr = fromDate;
      endStr = toDate;
    }

    const fi = issues.filter((i) => {
      if (i.status !== 'posted') return false;
      if (selectedEmployeeId !== 'all' && i.employee_id !== selectedEmployeeId) {
        return false;
      }
      const day = i.created_at.slice(0, 10);
      if (startStr && day < startStr) return false;
      if (endStr && day > endStr) return false;
      return true;
    });

    const fr = returns.filter((r) => {
      if (r.status !== 'posted') return false;
      if (selectedEmployeeId !== 'all') {
        const parent = issueMap.get(r.issue_transaction_id);
        if (!parent || parent.employee_id !== selectedEmployeeId) return false;
      }
      const day = r.created_at.slice(0, 10);
      if (startStr && day < startStr) return false;
      if (endStr && day > endStr) return false;
      return true;
    });

    return { filteredIssues: fi, filteredReturns: fr };
  }, [issues, returns, issueMap, period, selectedEmployeeId, fromDate, toDate]);

  const totals = useMemo(() => {
    let issW = new Decimal(0);
    let issL = new Decimal(0);
    let retW = new Decimal(0);
    let retL = new Decimal(0);
    filteredIssues.forEach((i) => {
      issW = issW.plus(i.net_weight_g);
      issL = issL.plus(i.calculated_length_ft);
    });
    filteredReturns.forEach((r) => {
      retW = retW.plus(r.returned_weight_g);
      retL = retL.plus(r.returned_length_ft);
    });
    return {
      issW: issW.toFixed(4),
      issL: issL.toFixed(4),
      retW: retW.toFixed(4),
      retL: retL.toFixed(4),
      netW: Decimal.max(0, issW.minus(retW)).toFixed(4),
      netL: Decimal.max(0, issL.minus(retL)).toFixed(4),
    };
  }, [filteredIssues, filteredReturns]);

  const byEmployee = useMemo(() => {
    const map = new Map<
      string,
      {
        name: string;
        issuesCount: number;
        issW: Decimal;
        issL: Decimal;
        retW: Decimal;
        retL: Decimal;
      }
    >();

    for (const i of filteredIssues) {
      const cur = map.get(i.employee_id) || {
        name: i.employee_name_snapshot,
        issuesCount: 0,
        issW: new Decimal(0),
        issL: new Decimal(0),
        retW: new Decimal(0),
        retL: new Decimal(0),
      };
      cur.issuesCount++;
      cur.issW = cur.issW.plus(i.net_weight_g);
      cur.issL = cur.issL.plus(i.calculated_length_ft);
      map.set(i.employee_id, cur);
    }

    for (const r of filteredReturns) {
      const parent = issueMap.get(r.issue_transaction_id);
      const cur = map.get(r.employee_id) || {
        name: parent?.employee_name_snapshot || 'Employee',
        issuesCount: 0,
        issW: new Decimal(0),
        issL: new Decimal(0),
        retW: new Decimal(0),
        retL: new Decimal(0),
      };
      cur.retW = cur.retW.plus(r.returned_weight_g);
      cur.retL = cur.retL.plus(r.returned_length_ft);
      map.set(r.employee_id, cur);
    }

    return Array.from(map.entries()).map(([id, v]) => ({
      id,
      ...v,
      netW: Decimal.max(0, v.issW.minus(v.retW)),
      netL: Decimal.max(0, v.issL.minus(v.retL)),
    }));
  }, [filteredIssues, filteredReturns, issueMap]);

  const byPipe = useMemo(() => {
    const map = new Map<
      string,
      {
        code: string;
        name: string;
        issW: Decimal;
        issL: Decimal;
        retW: Decimal;
        retL: Decimal;
      }
    >();

    for (const i of filteredIssues) {
      const cur = map.get(i.pipe_specification_id) || {
        code: i.pipe_code_snapshot,
        name: i.pipe_name_snapshot,
        issW: new Decimal(0),
        issL: new Decimal(0),
        retW: new Decimal(0),
        retL: new Decimal(0),
      };
      cur.issW = cur.issW.plus(i.net_weight_g);
      cur.issL = cur.issL.plus(i.calculated_length_ft);
      map.set(i.pipe_specification_id, cur);
    }

    for (const r of filteredReturns) {
      const parent = issueMap.get(r.issue_transaction_id);
      if (!parent) continue;
      const cur = map.get(parent.pipe_specification_id) || {
        code: parent.pipe_code_snapshot,
        name: parent.pipe_name_snapshot,
        issW: new Decimal(0),
        issL: new Decimal(0),
        retW: new Decimal(0),
        retL: new Decimal(0),
      };
      cur.retW = cur.retW.plus(r.returned_weight_g);
      cur.retL = cur.retL.plus(r.returned_length_ft);
      map.set(parent.pipe_specification_id, cur);
    }

    return Array.from(map.entries()).map(([id, v]) => ({
      id,
      ...v,
      netW: Decimal.max(0, v.issW.minus(v.retW)),
      netL: Decimal.max(0, v.issL.minus(v.retL)),
    }));
  }, [filteredIssues, filteredReturns, issueMap]);

  function exportSummaryCsv() {
    const csv = buildCsv(
      [
        'Section',
        'Name / Pipe',
        'Issued Weight (g)',
        'Issued Length (ft)',
        'Returned Weight (g)',
        'Returned Length (ft)',
        'Net Weight (g)',
        'Net Length (ft)',
      ],
      [
        ...byEmployee.map((e) => [
          'Employee',
          e.name,
          e.issW.toFixed(4),
          e.issL.toFixed(4),
          e.retW.toFixed(4),
          e.retL.toFixed(4),
          e.netW.toFixed(4),
          e.netL.toFixed(4),
        ]),
        ...byPipe.map((p) => [
          'Pipe',
          `${p.code} - ${p.name}`,
          p.issW.toFixed(4),
          p.issL.toFixed(4),
          p.retW.toFixed(4),
          p.retL.toFixed(4),
          p.netW.toFixed(4),
          p.netL.toFixed(4),
        ]),
      ]
    );
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `umiya-report-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3 no-print">
        <div className="flex flex-wrap items-center gap-2">
          <Select
            value={period}
            onChange={(e) => setPeriod(e.target.value as typeof period)}
            className="w-44 h-9 text-xs"
          >
            <option value="all">All Time</option>
            <option value="today">Today</option>
            <option value="7d">Last 7 Days</option>
            <option value="30d">Last 30 Days</option>
            <option value="custom">Custom Range</option>
          </Select>
          <Select
            aria-label="Filter by employee"
            value={selectedEmployeeId}
            onChange={(e) => setSelectedEmployeeId(e.target.value)}
            className="w-52 h-9 text-xs font-semibold"
          >
            <option value="all">All Employees</option>
            {employeeOptions.map((emp) => (
              <option key={emp.id} value={emp.id}>
                {emp.name}
              </option>
            ))}
          </Select>
          {period === 'custom' && (
            <>
              <Input
                type="date"
                value={fromDate}
                onChange={(e) => setFromDate(e.target.value)}
                className="w-36 h-9 text-xs"
              />
              <Input
                type="date"
                value={toDate}
                onChange={(e) => setToDate(e.target.value)}
                className="w-36 h-9 text-xs"
              />
            </>
          )}
        </div>
        <div className="flex gap-2">
          <Button variant="outline" size="sm" onClick={exportSummaryCsv}>
            <Download className="h-4 w-4" />
            Export CSV
          </Button>
          <Button variant="secondary" size="sm" onClick={() => window.print()}>
            <Printer className="h-4 w-4" />
            Print Report
          </Button>
        </div>
      </div>

      <div className="grid sm:grid-cols-3 gap-4">
        <Card>
          <CardContent className="p-5">
            <p className="text-xs font-bold uppercase text-slate-500">Total Issued</p>
            <p className="mt-1 font-mono text-xl font-bold text-slate-900">
              {formatLengthFt(totals.issL, precision)}
            </p>
            <p className="mt-0.5 font-mono text-sm font-semibold text-slate-700">
              {formatWeightG(totals.issW)}
            </p>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="p-5">
            <p className="text-xs font-bold uppercase text-slate-500">Total Returned</p>
            <p className="mt-1 font-mono text-xl font-bold text-emerald-700">
              {formatLengthFt(totals.retL, precision)}
            </p>
            <p className="mt-0.5 font-mono text-sm font-semibold text-emerald-700/80">
              {formatWeightG(totals.retW)}
            </p>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="p-5">
            <p className="text-xs font-bold uppercase text-slate-500">Net Consumption</p>
            <p className="mt-1 font-mono text-xl font-bold text-[#B85D32]">
              {formatLengthFt(totals.netL, precision)}
            </p>
            <p className="mt-0.5 font-mono text-sm font-semibold text-[#9F4D27]">
              {formatWeightG(totals.netW)}
            </p>
          </CardContent>
        </Card>
      </div>

      <Card>
        <CardHeader className="border-b border-[#E7E2DA]">
          <CardTitle>Employee-Wise Usage Summary</CardTitle>
        </CardHeader>
        <CardContent className="p-0">
          {byEmployee.length === 0 ? (
            <div className="p-8 text-center text-sm text-slate-500">
              No posted transactions in this period.
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-sm text-left">
                <thead className="bg-[#FAF8F5] text-xs uppercase text-slate-500 border-b border-[#E7E2DA]">
                  <tr>
                    <th className="px-4 py-3 font-semibold">Employee</th>
                    <th className="px-4 py-3 font-semibold text-right">Issues</th>
                    <th className="px-4 py-3 font-semibold text-right">Issued</th>
                    <th className="px-4 py-3 font-semibold text-right">Returned</th>
                    <th className="px-4 py-3 font-semibold text-right">Net Consumption</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#E7E2DA]">
                  {byEmployee.map((e) => (
                    <tr key={e.id}>
                      <td className="px-4 py-3 font-semibold">{e.name}</td>
                      <td className="px-4 py-3 text-right font-mono">{e.issuesCount}</td>
                      <td className="px-4 py-3 text-right font-mono whitespace-nowrap">
                        <p className="font-semibold text-slate-900">
                          {formatLengthFt(e.issL.toFixed(4), precision)}
                        </p>
                        <p className="text-xs font-medium text-slate-600">
                          {formatWeightG(e.issW.toFixed(4))}
                        </p>
                      </td>
                      <td className="px-4 py-3 text-right font-mono whitespace-nowrap">
                        <p className="font-semibold text-emerald-700">
                          {formatLengthFt(e.retL.toFixed(4), precision)}
                        </p>
                        <p className="text-xs font-medium text-emerald-700/80">
                          {formatWeightG(e.retW.toFixed(4))}
                        </p>
                      </td>
                      <td className="px-4 py-3 text-right font-mono whitespace-nowrap">
                        <p className="font-bold text-[#B85D32]">
                          {formatLengthFt(e.netL.toFixed(4), precision)}
                        </p>
                        <p className="text-xs font-semibold text-[#9F4D27]">
                          {formatWeightG(e.netW.toFixed(4))}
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
          <CardTitle>
            Material-Specification-Wise Usage
            {selectedEmployeeId !== 'all'
              ? ` — ${employeeOptions.find((e) => e.id === selectedEmployeeId)?.name || ''}`
              : ''}
          </CardTitle>
        </CardHeader>
        <CardContent className="p-0">
          {byPipe.length === 0 ? (
            <div className="p-8 text-center text-sm text-slate-500">
              No material usage in this period.
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-sm text-left">
                <thead className="bg-[#FAF8F5] text-xs uppercase text-slate-500 border-b border-[#E7E2DA]">
                  <tr>
                    <th className="px-4 py-3 font-semibold">Material Specification</th>
                    <th className="px-4 py-3 font-semibold text-right">Issued</th>
                    <th className="px-4 py-3 font-semibold text-right">Returned</th>
                    <th className="px-4 py-3 font-semibold text-right">Net Consumption</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#E7E2DA]">
                  {byPipe.map((p) => (
                    <tr key={p.id}>
                      <td className="px-4 py-3 font-semibold">
                        <span className="font-mono text-xs text-slate-500 mr-2">{p.code}</span>
                        {p.name}
                      </td>
                      <td className="px-4 py-3 text-right font-mono whitespace-nowrap">
                        <p className="font-semibold text-slate-900">
                          {formatLengthFt(p.issL.toFixed(4), precision)}
                        </p>
                        <p className="text-xs font-medium text-slate-600">
                          {formatWeightG(p.issW.toFixed(4))}
                        </p>
                      </td>
                      <td className="px-4 py-3 text-right font-mono whitespace-nowrap">
                        <p className="font-semibold text-emerald-700">
                          {formatLengthFt(p.retL.toFixed(4), precision)}
                        </p>
                        <p className="text-xs font-medium text-emerald-700/80">
                          {formatWeightG(p.retW.toFixed(4))}
                        </p>
                      </td>
                      <td className="px-4 py-3 text-right font-mono whitespace-nowrap">
                        <p className="font-bold text-[#B85D32]">
                          {formatLengthFt(p.netL.toFixed(4), precision)}
                        </p>
                        <p className="text-xs font-semibold text-[#9F4D27]">
                          {formatWeightG(p.netW.toFixed(4))}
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
    </div>
  );
}
