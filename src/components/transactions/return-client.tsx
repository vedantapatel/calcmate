'use client';

import { useMemo, useState } from 'react';
import { useRouter } from 'next/navigation';
import Decimal from 'decimal.js';
import { motion } from 'framer-motion';
import { ArrowUpRight, RotateCcw, CheckCircle2, AlertCircle, Info } from 'lucide-react';
import {
  calculateReturnFromIssue,
  formatFeetAndInches,
  type WeightUnit,
} from '@/lib/calc/copper';
import { createReturnTransactionAction } from '@/lib/actions/transactions';
import type { Employee, IssueWithBalance, ReturnTransaction } from '@/lib/supabase/types';
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input, Select, Textarea } from '@/components/ui/input';
import { SearchableSelect } from '@/components/ui/searchable-select';
import { Badge } from '@/components/ui/badge';
import { formatDateTimeInTz, formatLengthFt, formatWeightG } from '@/lib/utils/format';

interface ReturnClientProps {
  employees: Employee[];
  openIssues: IssueWithBalance[];
  returnToleranceG: string;
  timezone: string;
  precision: number;
  initialSiteName?: string;
  lockSiteName?: boolean;
  onSuccess?: () => void;
  onMakeIssue?: () => void;
}

export function ReturnClient({
  employees,
  openIssues,
  returnToleranceG,
  timezone,
  precision,
  initialSiteName = '',
  lockSiteName = false,
  onSuccess,
  onMakeIssue,
}: ReturnClientProps) {
  const router = useRouter();
  const [siteName, setSiteName] = useState(initialSiteName);
  const [employeeId, setEmployeeId] = useState('');
  const [issueId, setIssueId] = useState('');
  const [unit, setUnit] = useState<WeightUnit>('g');
  const [returnedWeight, setReturnedWeight] = useState('');
  const [returnedLengthFt, setReturnedLengthFt] = useState('');
  const [primaryInput, setPrimaryInput] = useState<'weight' | 'length'>('weight');
  const [notes, setNotes] = useState('');
  const [idempotencyKey, setIdempotencyKey] = useState(() => crypto.randomUUID());
  const [markCompleted, setMarkCompleted] = useState(true);
  const [localReturnedG, setLocalReturnedG] = useState<Record<string, number>>({});
  const [localCompletedIds, setLocalCompletedIds] = useState<Set<string>>(new Set());

  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [receipt, setReceipt] = useState<ReturnTransaction | null>(null);

  const effectiveOpenIssues = useMemo(() => {
    return openIssues
      .filter((i) => i.is_completed !== true && !localCompletedIds.has(i.id))
      .map((i) => {
        const extraG = localReturnedG[i.id] || 0;
        const remG = Math.max(0, Number(i.remaining_weight_g) - extraG);
        const cal = Number(i.grams_per_foot_snapshot) || 1;
        const remFt = Math.max(0, remG / cal);
        return {
          ...i,
          remaining_weight_g: remG.toFixed(4),
          remaining_length_ft: remFt.toFixed(4),
        };
      })
      .filter((i) => Number(i.remaining_weight_g) > 0.01);
  }, [openIssues, localReturnedG, localCompletedIds]);

  const siteOptions = useMemo(() => {
    const set = new Set<string>();
    for (const i of effectiveOpenIssues) {
      if (i.site_name) set.add(i.site_name);
    }
    if (initialSiteName) set.add(initialSiteName);
    return Array.from(set).sort((a, b) => a.localeCompare(b));
  }, [effectiveOpenIssues, initialSiteName]);

  const eligibleIssues = useMemo(() => {
    return effectiveOpenIssues.filter((i) => {
      if (siteName && (i.site_name || '') !== siteName) return false;
      if (employeeId && i.employee_id !== employeeId) return false;
      return true;
    });
  }, [effectiveOpenIssues, siteName, employeeId]);

  const selectedIssue = useMemo(
    () => effectiveOpenIssues.find((i) => i.id === issueId) || null,
    [effectiveOpenIssues, issueId]
  );

  function handleReturnWeightChange(val: string) {
    setPrimaryInput('weight');
    setReturnedWeight(val);
    if (!selectedIssue || !val.trim()) {
      if (!val.trim()) setReturnedLengthFt('');
      return;
    }
    try {
      const wRaw = new Decimal(val.trim());
      const cal = new Decimal(selectedIssue.grams_per_foot_snapshot);
      if (wRaw.isFinite() && wRaw.gt(0) && cal.gt(0)) {
        const wG = unit === 'kg' ? wRaw.times(1000) : wRaw;
        setReturnedLengthFt(wG.div(cal).toDecimalPlaces(precision, Decimal.ROUND_HALF_UP).toString());
      } else {
        setReturnedLengthFt('');
      }
    } catch {
      // ignore
    }
  }

  function handleReturnLengthChange(val: string) {
    setPrimaryInput('length');
    setReturnedLengthFt(val);
    if (!selectedIssue || !val.trim()) {
      if (!val.trim()) setReturnedWeight('');
      return;
    }
    try {
      const len = new Decimal(val.trim());
      const cal = new Decimal(selectedIssue.grams_per_foot_snapshot);
      if (len.isFinite() && len.gt(0) && cal.gt(0)) {
        const wG = len.times(cal);
        const wInUnit = unit === 'kg' ? wG.div(1000) : wG;
        setReturnedWeight(
          wInUnit
            .toDecimalPlaces(unit === 'kg' ? Math.max(precision, 3) : precision, Decimal.ROUND_HALF_UP)
            .toString()
        );
      } else {
        setReturnedWeight('');
      }
    } catch {
      // ignore
    }
  }

  const preview = useMemo(() => {
    if (!selectedIssue) return null;
    if (primaryInput === 'length') {
      if (!returnedLengthFt.trim()) return null;
      try {
        const lenDec = new Decimal(returnedLengthFt.trim());
        const cal = new Decimal(selectedIssue.grams_per_foot_snapshot);
        if (!lenDec.isFinite() || lenDec.lte(0)) {
          return { ok: false as const, error: 'Returned length must be greater than zero.' };
        }
        const exactWeightG = lenDec.times(cal);
        const weightInUnit = unit === 'kg' ? exactWeightG.div(1000) : exactWeightG;
        const baseRes = calculateReturnFromIssue({
          returnedWeight: weightInUnit.toString(),
          unit,
          originalGramsPerFootSnapshot: selectedIssue.grams_per_foot_snapshot,
          issuedNetWeightG: selectedIssue.net_weight_g,
          alreadyReturnedWeightG: selectedIssue.returned_weight_g,
          returnToleranceG,
          displayPrecision: precision,
        });
        if (!baseRes.ok) return baseRes;
        return {
          ok: true as const,
          data: {
            ...baseRes.data,
            returnedLengthFt: lenDec
              .toDecimalPlaces(4, Decimal.ROUND_HALF_UP)
              .toFixed(4),
            formattedLengthFt: lenDec
              .toDecimalPlaces(precision, Decimal.ROUND_HALF_UP)
              .toFixed(precision),
            feetInches: formatFeetAndInches(lenDec),
          },
        };
      } catch {
        return { ok: false as const, error: 'Invalid length value.' };
      }
    }

    if (!returnedWeight.trim()) return null;
    return calculateReturnFromIssue({
      returnedWeight,
      unit,
      originalGramsPerFootSnapshot: selectedIssue.grams_per_foot_snapshot,
      issuedNetWeightG: selectedIssue.net_weight_g,
      alreadyReturnedWeightG: selectedIssue.returned_weight_g,
      returnToleranceG,
      displayPrecision: precision,
    });
  }, [
    selectedIssue,
    primaryInput,
    returnedLengthFt,
    returnedWeight,
    unit,
    returnToleranceG,
    precision,
  ]);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!siteName.trim()) {
      setError('Site name is compulsory.');
      return;
    }
    if (!preview || !preview.ok) {
      setError('Please enter a valid return weight.');
      return;
    }

    setSaving(true);
    setError(null);

    const res = await createReturnTransactionAction({
      issue_transaction_id: issueId,
      original_input_unit: unit,
      input_mode: primaryInput,
      length_ft: returnedLengthFt,
      returned_weight: returnedWeight,
      mark_completed: markCompleted,
      notes,
      idempotency_key: idempotencyKey,
    });

    setSaving(false);
    if (!res.ok) {
      setError(res.error);
      return;
    }

    setLocalReturnedG((prev) => ({
      ...prev,
      [issueId]: (prev[issueId] || 0) + Number(res.data.returned_weight_g),
    }));
    if (markCompleted) {
      setLocalCompletedIds((prev) => new Set(prev).add(issueId));
    }
    setReceipt(res.data);
    onSuccess?.();
    router.refresh();
  }

  function handleReset() {
    setReceipt(null);
    if (!lockSiteName) {
      setSiteName(initialSiteName);
    }
    setIssueId('');
    setReturnedWeight('');
    setReturnedLengthFt('');
    setNotes('');
    setError(null);
    setIdempotencyKey(crypto.randomUUID());
  }

  if (receipt) {
    return (
      <motion.div initial={{ opacity: 0, scale: 0.98 }} animate={{ opacity: 1, scale: 1 }}>
        <Card className="max-w-xl mx-auto border-emerald-200">
          <CardHeader className="bg-emerald-50/60 border-b border-emerald-200">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2.5">
                <CheckCircle2 className="h-6 w-6 text-emerald-600" />
                <div>
                  <CardTitle className="text-emerald-950">Return Recorded</CardTitle>
                  <CardDescription className="font-mono text-emerald-700">
                    {receipt.transaction_number}
                  </CardDescription>
                </div>
              </div>
              <Badge variant="success">POSTED</Badge>
            </div>
          </CardHeader>
          <CardContent className="p-6 space-y-4 text-sm">
            <div className="grid grid-cols-2 gap-4">
              <div>
                <p className="text-xs text-slate-500">Returned Weight</p>
                <p className="font-mono text-lg font-bold">
                  {formatWeightG(receipt.returned_weight_g, 2)}
                </p>
              </div>
              <div>
                <p className="text-xs text-slate-500">Returned Length</p>
                <p className="font-mono text-lg font-bold text-emerald-700">
                  {formatLengthFt(receipt.returned_length_ft, precision)}
                </p>
              </div>
              <div>
                <p className="text-xs text-slate-500">Calibration Snapshot Used</p>
                <p className="font-mono font-semibold">
                  {Number(receipt.grams_per_foot_snapshot).toFixed(4)} g/ft
                </p>
              </div>
              <div>
                <p className="text-xs text-slate-500">Timestamp</p>
                <p>{formatDateTimeInTz(receipt.created_at, timezone)}</p>
              </div>
            </div>
            <div className="pt-4 border-t border-[#E7E2DA] flex flex-wrap justify-end gap-2">
              <Button
                type="button"
                variant="outline"
                onClick={() => {
                  if (onMakeIssue) {
                    onMakeIssue();
                  } else {
                    router.push('/transactions?type=issue');
                  }
                }}
              >
                <ArrowUpRight className="h-4 w-4" />
                {lockSiteName ? 'Make Site Issue Entry' : 'Make Issue Entry'}
              </Button>
              <Button onClick={handleReset}>
                <RotateCcw className="h-4 w-4" />
                Record Another Return
              </Button>
            </div>
          </CardContent>
        </Card>
      </motion.div>
    );
  }

  return (
    <form onSubmit={handleSubmit} className="grid lg:grid-cols-12 gap-6">
      <Card className="lg:col-span-7">
        <CardHeader className="border-b border-[#E7E2DA]">
          <CardTitle>Return Details</CardTitle>
          <CardDescription>
            Supports multiple partial returns against any open issue
          </CardDescription>
        </CardHeader>
        <CardContent className="p-6 space-y-5">
          <div className="grid sm:grid-cols-2 gap-4">
            <div className="space-y-1.5">
              <label className="text-xs font-semibold text-slate-700">
                Site Name *
              </label>
              <SearchableSelect
                value={siteName}
                disabled={lockSiteName}
                onChange={(val) => {
                  setSiteName(val);
                  setIssueId('');
                }}
                placeholder="Select site name..."
                searchPlaceholder="Search site..."
                sortable
                options={siteOptions.map((s) => ({
                  value: s,
                  label: s,
                }))}
              />
            </div>

            <div className="space-y-1.5">
              <label className="text-xs font-semibold text-slate-700">
                Filter by Employee (Optional)
              </label>
              <SearchableSelect
                value={employeeId}
                onChange={(val) => {
                  setEmployeeId(val);
                  setIssueId('');
                }}
                placeholder="All Employees"
                searchPlaceholder="Search employee..."
                emptyOptionLabel="All Employees"
                sortable
                options={employees.map((emp) => ({
                  value: emp.id,
                  label: emp.full_name,
                  subLabel: emp.employee_code,
                }))}
              />
            </div>
          </div>

          <div className="space-y-1.5">
            <label className="text-xs font-semibold text-slate-700">
              Select Original Issue Transaction *
            </label>
            <SearchableSelect
              value={issueId}
              onChange={setIssueId}
              placeholder="Choose an open issue..."
              searchPlaceholder="Search employee, material, or tx..."
              sortable
              options={eligibleIssues.map((iss) => ({
                value: iss.id,
                label: `${iss.employee_name_snapshot} · ${iss.pipe_code_snapshot} — ${iss.pipe_name_snapshot}`,
                subLabel: `Remaining: ${formatLengthFt(iss.remaining_length_ft, precision)} / ${formatWeightG(iss.remaining_weight_g, 0)}`,
              }))}
            />
          </div>

          {selectedIssue && (
            <div className="rounded-xl bg-[#FAF8F5] border border-[#E7E2DA] p-3.5 text-xs space-y-1">
              {selectedIssue.site_name && (
                <div className="flex justify-between">
                  <span className="text-slate-500">Site Name:</span>
                  <span className="font-semibold text-slate-900">
                    {selectedIssue.site_name}
                  </span>
                </div>
              )}
              <div className="flex justify-between">
                <span className="text-slate-500">Original Issued:</span>
                <span className="font-mono font-semibold">
                  {formatWeightG(selectedIssue.net_weight_g)} (
                  {formatLengthFt(selectedIssue.calculated_length_ft, precision)})
                </span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-500">Already Returned:</span>
                <span className="font-mono">
                  {formatWeightG(selectedIssue.returned_weight_g)} (
                  {formatLengthFt(selectedIssue.returned_length_ft, precision)})
                </span>
              </div>
              <div className="flex justify-between text-[#9F4D27] font-semibold">
                <span>Remaining Balance:</span>
                <span className="font-mono">
                  {formatWeightG(selectedIssue.remaining_weight_g)} (
                  {formatLengthFt(selectedIssue.remaining_length_ft, precision)})
                </span>
              </div>
              <div className="flex items-center gap-1.5 pt-1 text-slate-500">
                <Info className="h-3.5 w-3.5 text-[#B85D32]" />
                <span>
                  Uses original issue calibration:{' '}
                  <strong className="font-mono">
                    {Number(selectedIssue.grams_per_foot_snapshot).toFixed(4)} g/ft
                  </strong>
                </span>
              </div>
            </div>
          )}

          <div className="space-y-4">
            <div className="space-y-1.5">
              <label className="text-xs font-semibold text-slate-700">
                Scale Unit
              </label>
              <Select
                value={unit}
                onChange={(e) => setUnit(e.target.value as WeightUnit)}
              >
                <option value="g">Grams (g)</option>
                <option value="kg">Kilograms (kg)</option>
              </Select>
            </div>
            <div className="grid sm:grid-cols-2 gap-4">
              <div className="space-y-1.5">
                <label className="text-xs font-semibold text-slate-700">
                  Returned Copper Weight ({unit}) *
                </label>
                <Input
                  type="number"
                  step="any"
                  min="0"
                  required
                  placeholder={unit === 'g' ? 'e.g. 500' : 'e.g. 0.50'}
                  value={returnedWeight}
                  onChange={(e) => handleReturnWeightChange(e.target.value)}
                  className="font-mono font-semibold"
                />
              </div>
              <div className="space-y-1.5">
                <label className="text-xs font-semibold text-slate-700">
                  Returned Length (ft) — Auto-calculates Weight
                </label>
                <Input
                  type="number"
                  step="any"
                  min="0"
                  placeholder="e.g. 5"
                  value={returnedLengthFt}
                  onChange={(e) => handleReturnLengthChange(e.target.value)}
                  className="font-mono font-semibold"
                />
              </div>
            </div>
          </div>

          <div className="space-y-1.5">
            <label className="text-xs font-semibold text-slate-700">
              Entry Status After Return
            </label>
            <div className="grid grid-cols-2 rounded-xl bg-[#F3EFE9] p-1 border border-[#E7E2DA]">
              <button
                type="button"
                onClick={() => setMarkCompleted(true)}
                className={`rounded-lg py-2 text-xs font-semibold transition-colors cursor-pointer ${
                  markCompleted
                    ? 'bg-white text-emerald-700 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                Mark Complete
              </button>
              <button
                type="button"
                onClick={() => setMarkCompleted(false)}
                className={`rounded-lg py-2 text-xs font-semibold transition-colors cursor-pointer ${
                  !markCompleted
                    ? 'bg-white text-amber-700 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                Keep Pending
              </button>
            </div>
          </div>

          <div className="space-y-1.5">
            <label className="text-xs font-semibold text-slate-700">Notes</label>
            <Textarea
              placeholder="Optional return remarks..."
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
        </CardContent>
      </Card>

      <Card className="lg:col-span-5 bg-[#0F172A] text-white border-slate-800 h-fit">
        <CardHeader className="border-b border-white/10">
          <CardTitle className="text-white">Return Calculation</CardTitle>
          <CardDescription className="text-slate-400">
            Tolerance policy: ±{Number(returnToleranceG).toFixed(1)} g
          </CardDescription>
        </CardHeader>
        <CardContent className="p-6 space-y-5">
          {preview && preview.ok ? (
            <div className="space-y-4">
              <div>
                <p className="text-xs text-slate-400">Returned Length</p>
                <p className="font-mono text-4xl font-bold text-emerald-400 tabular-nums mt-1">
                  {preview.data.formattedLengthFt}{' '}
                  <span className="text-lg text-white">ft</span>
                </p>
                <p className="font-mono text-xs text-slate-300 mt-1">
                  ≈ {preview.data.feetInches.formatted}
                </p>
              </div>
              <div className="grid grid-cols-2 gap-3 text-xs pt-3 border-t border-white/10">
                <div>
                  <p className="text-slate-400">Returned Weight</p>
                  <p className="font-mono font-semibold text-white mt-0.5">
                    {formatWeightG(preview.data.returnedWeightG, 2)}
                  </p>
                </div>
                <div>
                  <p className="text-slate-400">Remaining After Return</p>
                  <p className="font-mono font-semibold text-white mt-0.5">
                    {formatWeightG(preview.data.remainingAfterReturnG, 2)}
                  </p>
                </div>
              </div>
            </div>
          ) : preview && !preview.ok ? (
            <div className="rounded-xl border border-red-400/30 bg-red-500/10 p-3 text-xs text-red-200">
              {preview.error}
            </div>
          ) : (
            <p className="text-sm text-slate-400 py-6">
              Select an open issue and enter returned weight to preview.
            </p>
          )}

          <Button
            type="submit"
            size="lg"
            className="w-full"
            disabled={saving || !preview || !preview.ok || !issueId}
          >
            <RotateCcw className="h-4 w-4" />
            {saving ? 'Recording Return...' : 'Confirm & Save Return'}
          </Button>
        </CardContent>
      </Card>
    </form>
  );
}
