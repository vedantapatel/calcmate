'use client';

import { useMemo, useState } from 'react';
import Link from 'next/link';
import Decimal from 'decimal.js';
import { motion } from 'framer-motion';
import {
  ArrowUpRight,
  CheckCircle2,
  AlertCircle,
  Printer,
  RotateCcw,
} from 'lucide-react';
import {
  calculateCopperLength,
  calculateCopperWeight,
  type MeasurementMethod,
  type WeightUnit,
} from '@/lib/calc/copper';
import { createIssueTransactionAction } from '@/lib/actions/transactions';
import type {
  Employee,
  IssueTransaction,
  PipeWithActiveCalibration,
  Site,
} from '@/lib/supabase/types';
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input, Select, Textarea } from '@/components/ui/input';
import { SearchableSelect } from '@/components/ui/searchable-select';
import { Badge } from '@/components/ui/badge';
import { formatDateTimeInTz, formatLengthFt, formatWeightG } from '@/lib/utils/format';

interface IssueClientProps {
  employees: Employee[];
  pipes: PipeWithActiveCalibration[];
  sites?: Site[];
  timezone: string;
  precision: number;
  initialSiteName?: string;
  lockSiteName?: boolean;
  requireRollSelection?: boolean;
  onSuccess?: () => void;
  initialParams?: {
    pipeId?: string;
    rollId?: string;
    method?: string;
    unit?: string;
    gross?: string;
    tare?: string;
    before?: string;
    after?: string;
  };
}

export function IssueClient({
  employees,
  pipes,
  sites = [],
  timezone,
  precision,
  initialSiteName = '',
  lockSiteName = false,
  requireRollSelection = false,
  onSuccess,
  initialParams,
}: IssueClientProps) {
  const activeEmployees = useMemo(
    () => employees.filter((e) => e.status === 'active'),
    [employees]
  );
  const calibratedPipes = useMemo(
    () => pipes.filter((p) => p.status === 'active' && p.active_calibration),
    [pipes]
  );

  const [employeeId, setEmployeeId] = useState('');
  const [pipeId, setPipeId] = useState(initialParams?.pipeId || '');
  const [rollId, setRollId] = useState(initialParams?.rollId || '');
  const [siteName, setSiteName] = useState(initialSiteName);
  const [method, setMethod] = useState<MeasurementMethod>(
    initialParams?.method === 'before_after' ? 'before_after' : 'direct'
  );
  const [unit, setUnit] = useState<WeightUnit>(
    initialParams?.unit === 'kg' ? 'kg' : 'g'
  );
  const [grossWeight, setGrossWeight] = useState(initialParams?.gross || '');
  const [tareWeight, setTareWeight] = useState(initialParams?.tare || '');
  const [beforeWeight, setBeforeWeight] = useState(initialParams?.before || '');
  const [afterWeight, setAfterWeight] = useState(initialParams?.after || '');
  const [lengthFt, setLengthFt] = useState(() => {
    if (!initialParams?.gross || !initialParams?.pipeId) return '';
    const pipe = calibratedPipes.find((p) => p.id === initialParams.pipeId);
    if (!pipe?.active_calibration) return '';
    try {
      const g = new Decimal(initialParams.gross);
      const t = initialParams.tare ? new Decimal(initialParams.tare) : new Decimal(0);
      const cal = new Decimal(pipe.active_calibration.grams_per_foot);
      const netG = initialParams.unit === 'kg' ? g.minus(t).times(1000) : g.minus(t);
      if (netG.gt(0) && cal.gt(0)) {
        return netG.div(cal).toDecimalPlaces(precision, Decimal.ROUND_HALF_UP).toString();
      }
    } catch {
      // ignore
    }
    return '';
  });
  const [primaryInput, setPrimaryInput] = useState<'weight' | 'length'>('weight');
  const [jobReference, setJobReference] = useState('');
  const [notes, setNotes] = useState('');
  const [idempotencyKey, setIdempotencyKey] = useState(() => crypto.randomUUID());

  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [receipt, setReceipt] = useState<IssueTransaction | null>(null);

  const selectedPipe = useMemo(
    () => calibratedPipes.find((p) => p.id === pipeId) || null,
    [calibratedPipes, pipeId]
  );

  const availableRolls = useMemo(() => {
    if (!selectedPipe?.rolls) return [];
    return selectedPipe.rolls.filter((r) => {
      if (r.status === 'inactive') return false;
      if (r.remaining_weight_g != null) return Number(r.remaining_weight_g) > 0;
      if (r.remaining_length_ft != null) return Number(r.remaining_length_ft) > 0;
      return true;
    });
  }, [selectedPipe]);

  function handleDirectWeightChange(val: string) {
    setPrimaryInput('weight');
    setGrossWeight(val);
    if (!selectedPipe?.active_calibration || !val.trim()) {
      if (!val.trim()) setLengthFt('');
      return;
    }
    try {
      const grossRaw = new Decimal(val.trim());
      const tareRaw = tareWeight.trim() ? new Decimal(tareWeight.trim()) : new Decimal(0);
      const cal = new Decimal(selectedPipe.active_calibration.grams_per_foot);
      if (grossRaw.isFinite() && tareRaw.isFinite() && cal.gt(0)) {
        const netG = unit === 'kg' ? grossRaw.minus(tareRaw).times(1000) : grossRaw.minus(tareRaw);
        if (netG.gt(0)) {
          setLengthFt(netG.div(cal).toDecimalPlaces(precision, Decimal.ROUND_HALF_UP).toString());
        } else {
          setLengthFt('');
        }
      }
    } catch {
      // ignore
    }
  }

  function handleDirectLengthChange(val: string) {
    setPrimaryInput('length');
    setLengthFt(val);
    if (!selectedPipe?.active_calibration || !val.trim()) {
      if (!val.trim()) setGrossWeight('');
      return;
    }
    try {
      const len = new Decimal(val.trim());
      const tareRaw = tareWeight.trim() ? new Decimal(tareWeight.trim()) : new Decimal(0);
      const cal = new Decimal(selectedPipe.active_calibration.grams_per_foot);
      if (len.isFinite() && len.gt(0) && tareRaw.isFinite() && cal.gt(0)) {
        const netG = len.times(cal);
        const netInUnit = unit === 'kg' ? netG.div(1000) : netG;
        const grossInUnit = netInUnit.plus(tareRaw);
        setGrossWeight(
          grossInUnit
            .toDecimalPlaces(unit === 'kg' ? Math.max(precision, 3) : precision, Decimal.ROUND_HALF_UP)
            .toString()
        );
      } else {
        setGrossWeight('');
      }
    } catch {
      // ignore
    }
  }

  const preview = useMemo(() => {
    if (!selectedPipe?.active_calibration) return null;
    if (method === 'direct' && primaryInput === 'length') {
      if (!lengthFt.trim()) return null;
      const wRes = calculateCopperWeight({
        gramsPerFoot: selectedPipe.active_calibration.grams_per_foot,
        lengthFt,
        displayPrecision: precision,
      });
      if (!wRes.ok) return wRes;
      return {
        ok: true as const,
        data: {
          method: 'direct' as const,
          unit,
          gramsPerFoot: wRes.data.gramsPerFoot,
          grossWeightG: wRes.data.netWeightG,
          tareWeightG: '0.0000',
          beforeWeightG: null,
          afterWeightG: null,
          netWeightG: wRes.data.netWeightG,
          netWeightKg: wRes.data.netWeightKg,
          calculatedLengthFt: wRes.data.inputLengthFt,
          formattedLengthFt: wRes.data.formattedLengthFt,
          feetInches: wRes.data.feetInches,
        },
      };
    }

    const hasInput =
      method === 'direct'
        ? grossWeight.trim() !== ''
        : beforeWeight.trim() !== '' && afterWeight.trim() !== '';
    if (!hasInput) return null;
    return calculateCopperLength({
      method,
      unit,
      gramsPerFoot: selectedPipe.active_calibration.grams_per_foot,
      grossWeight,
      tareWeight,
      beforeWeight,
      afterWeight,
      displayPrecision: precision,
    });
  }, [
    selectedPipe,
    method,
    primaryInput,
    lengthFt,
    unit,
    grossWeight,
    tareWeight,
    beforeWeight,
    afterWeight,
    precision,
  ]);

  const selectedRoll = useMemo(
    () => selectedPipe?.rolls?.find((r) => r.id === rollId) || null,
    [selectedPipe, rollId]
  );

  const rollLimitError = useMemo(() => {
    if (!selectedRoll || !preview || !preview.ok) return null;
    if (selectedRoll.remaining_weight_g != null) {
      const netG = new Decimal(preview.data.netWeightG);
      const remG = new Decimal(selectedRoll.remaining_weight_g);
      if (netG.gt(remG)) {
        return `Issue amount (${preview.data.formattedLengthFt} ft / ${formatWeightG(preview.data.netWeightG)}) exceeds remaining material in "${selectedRoll.roll_name}" (${selectedRoll.remaining_length_ft != null ? formatLengthFt(selectedRoll.remaining_length_ft, precision) : '—'} / ${formatWeightG(selectedRoll.remaining_weight_g)}).`;
      }
    } else if (selectedRoll.remaining_length_ft != null) {
      const lenFt = new Decimal(preview.data.calculatedLengthFt);
      const remFt = new Decimal(selectedRoll.remaining_length_ft);
      if (lenFt.gt(remFt)) {
        return `Issue length (${preview.data.formattedLengthFt} ft) exceeds remaining length in "${selectedRoll.roll_name}" (${formatLengthFt(selectedRoll.remaining_length_ft, precision)}).`;
      }
    }
    return null;
  }, [selectedRoll, preview, precision]);

  const rollRequired = requireRollSelection && availableRolls.length > 0;

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!siteName.trim() || siteName.trim().length < 2) {
      setError('Site name is compulsory (minimum 2 characters).');
      return;
    }
    if (rollRequired && !rollId) {
      setError('Please select a roll (Roll selection is compulsory in Settings).');
      return;
    }
    if (!preview || !preview.ok) {
      setError('Please enter valid weights before saving.');
      return;
    }
    if (rollLimitError) {
      setError(rollLimitError);
      return;
    }

    setSaving(true);
    setError(null);

    const res = await createIssueTransactionAction({
      employee_id: employeeId,
      pipe_specification_id: pipeId,
      roll_id: rollId || undefined,
      site_name: siteName.trim(),
      measurement_method: method,
      original_input_unit: unit,
      input_mode: method === 'direct' ? primaryInput : 'weight',
      length_ft: lengthFt,
      gross_weight: grossWeight,
      tare_weight: tareWeight,
      before_weight: beforeWeight,
      after_weight: afterWeight,
      job_reference: jobReference,
      notes,
      idempotency_key: idempotencyKey,
    });

    setSaving(false);
    if (!res.ok) {
      setError(res.error);
      return;
    }

    setReceipt(res.data);
    onSuccess?.();
  }

  function handleStartNew() {
    setReceipt(null);
    if (!lockSiteName) {
      setSiteName(initialSiteName);
    }
    setGrossWeight('');
    setTareWeight('');
    setBeforeWeight('');
    setAfterWeight('');
    setLengthFt('');
    setJobReference('');
    setNotes('');
    setError(null);
    setIdempotencyKey(crypto.randomUUID());
  }

  if (receipt) {
    return (
      <motion.div
        initial={{ opacity: 0, scale: 0.98 }}
        animate={{ opacity: 1, scale: 1 }}
      >
        <Card className="max-w-2xl mx-auto border-emerald-200">
          <CardHeader className="bg-emerald-50/60 border-b border-emerald-200">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2.5">
                <CheckCircle2 className="h-6 w-6 text-emerald-600" />
                <div>
                  <CardTitle className="text-emerald-950">
                    Issue Transaction Confirmed
                  </CardTitle>
                  <CardDescription className="text-emerald-700 font-mono">
                    {receipt.transaction_number}
                  </CardDescription>
                </div>
              </div>
              <Badge variant="success">POSTED</Badge>
            </div>
          </CardHeader>
          <CardContent className="p-6 space-y-5">
            <div className="grid grid-cols-2 gap-4 text-sm">
              <div>
                <p className="text-xs text-slate-500">Employee</p>
                <p className="font-semibold text-slate-900">
                  {receipt.employee_name_snapshot}
                </p>
              </div>
              <div>
                <p className="text-xs text-slate-500">Timestamp</p>
                <p className="font-medium text-slate-800">
                  {formatDateTimeInTz(receipt.created_at, timezone)}
                </p>
              </div>
              <div>
                <p className="text-xs text-slate-500">Material Specification</p>
                <p className="font-semibold text-slate-900">
                  {receipt.pipe_code_snapshot} — {receipt.pipe_name_snapshot}
                </p>
              </div>
              <div>
                <p className="text-xs text-slate-500">Calibration Snapshot</p>
                <p className="font-mono font-semibold text-slate-900">
                  {Number(receipt.grams_per_foot_snapshot).toFixed(4)} g/ft
                </p>
              </div>
              <div className="rounded-xl bg-[#FAF8F5] p-3.5 border border-[#E7E2DA]">
                <p className="text-xs text-slate-500">Net Copper Weight</p>
                <p className="font-mono text-lg font-bold text-slate-900">
                  {formatWeightG(receipt.net_weight_g, 2)}
                </p>
              </div>
              <div className="rounded-xl bg-[#FDF3ED] p-3.5 border border-[#F2D5C4]">
                <p className="text-xs text-[#9F4D27]">Calculated Length</p>
                <p className="font-mono text-lg font-bold text-[#9F4D27]">
                  {formatLengthFt(receipt.calculated_length_ft, precision)}
                </p>
              </div>
            </div>

            {receipt.roll_name_snapshot && (
              <div className="text-xs text-slate-600">
                <strong>Roll:</strong> {receipt.roll_name_snapshot}
              </div>
            )}
            {receipt.site_name && (
              <div className="text-xs text-slate-600">
                <strong>Site Name:</strong> {receipt.site_name}
              </div>
            )}
            {receipt.job_reference && (
              <div className="text-xs text-slate-600">
                <strong>Job Reference:</strong> {receipt.job_reference}
              </div>
            )}

            <div className="flex flex-wrap items-center justify-between gap-3 pt-4 border-t border-[#E7E2DA] no-print">
              <div className="flex items-center gap-2">
                <Button variant="outline" size="sm" onClick={() => window.print()}>
                  <Printer className="h-4 w-4" />
                  Print Receipt
                </Button>
                <Link href={`/employees/${receipt.employee_id}`}>
                  <Button variant="secondary" size="sm">
                    View Employee Ledger
                  </Button>
                </Link>
              </div>
              <Button onClick={handleStartNew}>
                <RotateCcw className="h-4 w-4" />
                Issue Another Material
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
          <CardTitle>Issue Details</CardTitle>
          <CardDescription>
            Server recalculates and stores an immutable calibration snapshot
          </CardDescription>
        </CardHeader>
        <CardContent className="p-6 space-y-5">
          <div className="space-y-1.5">
            <label className="text-xs font-semibold text-slate-700">
              Site Name *
            </label>
            <Input
              required
              minLength={2}
              list="site-name-options"
              placeholder="Enter or select site name (e.g. Adajan Tower)"
              value={siteName}
              readOnly={lockSiteName}
              onChange={(e) => setSiteName(e.target.value)}
              className={lockSiteName ? 'bg-slate-50 font-semibold' : undefined}
            />
            {sites.length > 0 && (
              <datalist id="site-name-options">
                {sites
                  .filter((s) => s.status === 'active')
                  .map((s) => (
                    <option key={s.id} value={s.site_name} />
                  ))}
              </datalist>
            )}
          </div>

          <div className="grid sm:grid-cols-2 gap-4">
            <div className="space-y-1.5">
              <label className="text-xs font-semibold text-slate-700">
                1. Select Employee *
              </label>
              <SearchableSelect
                value={employeeId}
                onChange={setEmployeeId}
                placeholder="Choose employee..."
                searchPlaceholder="Search employee..."
                sortable
                options={activeEmployees.map((emp) => ({
                  value: emp.id,
                  label: emp.full_name,
                  subLabel: emp.employee_code,
                }))}
              />
            </div>

            <div className="space-y-1.5">
              <label className="text-xs font-semibold text-slate-700">
                2. Select Calibrated Material *
              </label>
              <SearchableSelect
                value={pipeId}
                onChange={(val) => {
                  setPipeId(val);
                  setRollId('');
                }}
                placeholder="Choose material..."
                searchPlaceholder="Search material..."
                sortable
                dateSortable
                options={calibratedPipes.map((pipe) => {
                  const assignDate = pipe.assigned_at || pipe.created_at;
                  const assignLabel = assignDate
                    ? new Date(assignDate).toLocaleDateString('en-IN', {
                        day: '2-digit',
                        month: 'short',
                        year: 'numeric',
                      })
                    : '';
                  return {
                    value: pipe.id,
                    label: `${pipe.pipe_code} — ${pipe.pipe_name}${pipe.package_name ? ` [${pipe.package_name}]` : ''}`,
                    subLabel: `${Number(pipe.active_calibration?.grams_per_foot).toFixed(2)} g/ft${assignLabel ? ` · Assigned: ${assignLabel}` : ''}`,
                    sortDate: assignDate,
                  };
                })}
              />
              {selectedPipe &&
                (selectedPipe.package_name ||
                  selectedPipe.remaining_length_ft != null ||
                  selectedPipe.remaining_weight_g != null) && (
                  <p className="text-[11px] font-mono text-emerald-700">
                    {selectedPipe.package_name ? `Pkg: ${selectedPipe.package_name} · ` : ''}
                    {selectedPipe.remaining_length_ft != null
                      ? `Remaining: ${Number(selectedPipe.remaining_length_ft).toFixed(2)} ft`
                      : ''}
                    {selectedPipe.remaining_weight_g != null
                      ? ` (${Number(selectedPipe.remaining_weight_g).toFixed(1)} g)`
                      : ''}
                  </p>
                )}
            </div>
          </div>

          {availableRolls.length > 0 && (
            <div className="space-y-1.5">
              <label className="text-xs font-semibold text-slate-700">
                {rollRequired
                  ? 'Select Roll * (Compulsory — Auto-deducts from chosen roll)'
                  : 'Select Roll (Optional — Auto-deducts from chosen roll)'}
              </label>
              <SearchableSelect
                value={rollId}
                onChange={setRollId}
                placeholder={rollRequired ? 'Choose a roll...' : 'No specific roll'}
                searchPlaceholder="Search roll..."
                emptyOptionLabel={rollRequired ? undefined : 'No specific roll'}
                sortable
                dateSortable
                remainingSortable
                options={availableRolls.map((r) => {
                  const assignDate = r.assigned_at || r.created_at;
                  const assignLabel = assignDate
                    ? new Date(assignDate).toLocaleDateString('en-IN', {
                        day: '2-digit',
                        month: 'short',
                        year: 'numeric',
                      })
                    : '';
                  const remSort =
                    r.remaining_weight_g != null
                      ? Number(r.remaining_weight_g)
                      : r.remaining_length_ft != null
                        ? Number(r.remaining_length_ft)
                        : 0;
                  return {
                    value: r.id,
                    label: r.roll_name,
                    subLabel: `Remaining: ${
                      r.remaining_length_ft != null
                        ? `${Number(r.remaining_length_ft).toFixed(2)} ft`
                        : '—'
                    } / ${
                      r.remaining_weight_g != null
                        ? `${Number(r.remaining_weight_g).toFixed(1)} g`
                        : '—'
                    }${assignLabel ? ` · Assigned: ${assignLabel}` : ''}`,
                    sortDate: assignDate,
                    sortRemaining: remSort,
                  };
                })}
              />
              {selectedRoll && (
                <p className="text-[11px] font-mono text-emerald-700">
                  Remaining in {selectedRoll.roll_name}:{' '}
                  {selectedRoll.remaining_length_ft != null
                    ? `${Number(selectedRoll.remaining_length_ft).toFixed(precision)} ft`
                    : '—'}
                  {selectedRoll.remaining_weight_g != null
                    ? ` (${Number(selectedRoll.remaining_weight_g).toFixed(1)} g)`
                    : ''}
                </p>
              )}
            </div>
          )}

          <div className="grid sm:grid-cols-2 gap-4">
            <div className="space-y-1.5">
              <label className="text-xs font-semibold text-slate-700">
                3. Weighing Method
              </label>
              <Select
                value={method}
                onChange={(e) => setMethod(e.target.value as MeasurementMethod)}
              >
                <option value="direct">Direct Weight (Gross - Tare)</option>
                <option value="before_after">Before / After Roll Weight</option>
              </Select>
            </div>

            <div className="space-y-1.5">
              <label className="text-xs font-semibold text-slate-700">
                4. Scale Unit
              </label>
              <Select
                value={unit}
                onChange={(e) => setUnit(e.target.value as WeightUnit)}
              >
                <option value="g">Grams (g)</option>
                <option value="kg">Kilograms (kg)</option>
              </Select>
            </div>
          </div>

          {method === 'direct' ? (
            <div className="space-y-4">
              <div className="grid sm:grid-cols-2 gap-4">
                <div className="space-y-1.5">
                  <label className="text-xs font-semibold text-slate-700">
                    Gross Weight ({unit}) *
                  </label>
                  <Input
                    type="number"
                    step="any"
                    min="0"
                    required
                    placeholder={unit === 'g' ? 'e.g. 2500' : 'e.g. 2.50'}
                    value={grossWeight}
                    onChange={(e) => handleDirectWeightChange(e.target.value)}
                    className="font-mono font-semibold"
                  />
                </div>
                <div className="space-y-1.5">
                  <label className="text-xs font-semibold text-slate-700">
                    Length (ft) — Auto-calculates Weight
                  </label>
                  <Input
                    type="number"
                    step="any"
                    min="0"
                    placeholder="e.g. 25"
                    value={lengthFt}
                    onChange={(e) => handleDirectLengthChange(e.target.value)}
                    className="font-mono font-semibold"
                  />
                </div>
              </div>
              <div className="space-y-1.5">
                <label className="text-xs font-semibold text-slate-700">
                  Tare Weight ({unit}) — Optional
                </label>
                <Input
                  type="number"
                  step="any"
                  min="0"
                  placeholder="0"
                  value={tareWeight}
                  onChange={(e) => setTareWeight(e.target.value)}
                  className="font-mono"
                />
              </div>
            </div>
          ) : (
            <div className="grid sm:grid-cols-2 gap-4">
              <div className="space-y-1.5">
                <label className="text-xs font-semibold text-slate-700">
                  Before Roll Weight ({unit}) *
                </label>
                <Input
                  type="number"
                  step="any"
                  min="0"
                  required
                  value={beforeWeight}
                  onChange={(e) => setBeforeWeight(e.target.value)}
                  className="font-mono font-semibold"
                />
              </div>
              <div className="space-y-1.5">
                <label className="text-xs font-semibold text-slate-700">
                  After Roll Weight ({unit}) *
                </label>
                <Input
                  type="number"
                  step="any"
                  min="0"
                  required
                  value={afterWeight}
                  onChange={(e) => setAfterWeight(e.target.value)}
                  className="font-mono font-semibold"
                />
              </div>
            </div>
          )}

          <div className="grid sm:grid-cols-2 gap-4">
            <div className="space-y-1.5">
              <label className="text-xs font-semibold text-slate-700">
                Job / Site Reference
              </label>
              <Input
                placeholder="e.g. JOB-402 / Navrangpura Site"
                value={jobReference}
                onChange={(e) => setJobReference(e.target.value)}
              />
            </div>
            <div className="space-y-1.5">
              <label className="text-xs font-semibold text-slate-700">Notes</label>
              <Textarea
                placeholder="Optional remarks..."
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                className="min-h-[44px]"
              />
            </div>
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
          <CardTitle className="text-white">Review &amp; Confirm Issue</CardTitle>
          <CardDescription className="text-slate-400">
            Verify calculated length before posting to ledger
          </CardDescription>
        </CardHeader>
        <CardContent className="p-6 space-y-5">
          {preview && preview.ok ? (
            <div className="space-y-4">
              <div>
                <p className="text-xs text-slate-400">Calculated Issue Length</p>
                <p className="font-mono text-4xl font-bold text-white tabular-nums mt-1">
                  {preview.data.formattedLengthFt}{' '}
                  <span className="text-lg text-[#E38B5B]">ft</span>
                </p>
                <p className="font-mono text-xs text-slate-300 mt-1">
                  ≈ {preview.data.feetInches.formatted}
                </p>
              </div>
              <div className="grid grid-cols-2 gap-3 text-xs pt-3 border-t border-white/10">
                <div>
                  <p className="text-slate-400">Net Copper Weight</p>
                  <p className="font-mono font-semibold text-white mt-0.5">
                    {formatWeightG(preview.data.netWeightG, 2)}
                  </p>
                </div>
                <div>
                  <p className="text-slate-400">Calibration Snapshot</p>
                  <p className="font-mono font-semibold text-white mt-0.5">
                    {Number(preview.data.gramsPerFoot).toFixed(2)} g/ft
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
              Enter valid weight readings to preview the issue calculation.
            </p>
          )}

          {rollLimitError && (
            <div className="rounded-xl border border-red-400/30 bg-red-500/10 p-3 text-xs text-red-200 flex items-start gap-2">
              <AlertCircle className="h-4 w-4 shrink-0 mt-0.5 text-red-300" />
              <span>{rollLimitError}</span>
            </div>
          )}

          <Button
            type="submit"
            size="lg"
            className="w-full"
            disabled={
              saving ||
              !preview ||
              !preview.ok ||
              Boolean(rollLimitError) ||
              (rollRequired && !rollId) ||
              !employeeId ||
              !pipeId
            }
          >
            <ArrowUpRight className="h-4 w-4" />
            {saving ? 'Posting Transaction...' : 'Confirm & Save Issue'}
          </Button>
        </CardContent>
      </Card>
    </form>
  );
}
