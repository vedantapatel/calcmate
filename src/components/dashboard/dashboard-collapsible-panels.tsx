'use client';

import { useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import Decimal from 'decimal.js';
import {
  AlertCircle,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Clock,
  Cylinder,
  RotateCcw,
  X,
} from 'lucide-react';
import { createReturnTransactionAction } from '@/lib/actions/transactions';
import type {
  IssueTransaction,
  PipeWithActiveCalibration,
  WeightUnit,
} from '@/lib/supabase/types';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Input, Select, Textarea } from '@/components/ui/input';
import { formatDateTimeInTz, formatLengthFt, formatWeightG } from '@/lib/utils/format';

interface DashboardCollapsiblePanelsProps {
  pipes: PipeWithActiveCalibration[];
  pendingIssues: IssueTransaction[];
  timezone: string;
  precision: number;
  canIssue?: boolean;
}

export function DashboardCollapsiblePanels({
  pipes,
  pendingIssues: initialPendingIssues,
  timezone,
  precision,
  canIssue = false,
}: DashboardCollapsiblePanelsProps) {
  const router = useRouter();
  const [rollsOpen, setRollsOpen] = useState(false);
  const [pendingOpen, setPendingOpen] = useState(false);
  const [selectedPipeFilter, setSelectedPipeFilter] = useState<string>('all');
  const [pendingIssues, setPendingIssues] = useState<IssueTransaction[]>(initialPendingIssues);

  useEffect(() => {
    setPendingIssues(initialPendingIssues);
  }, [initialPendingIssues]);

  // Quick return modal state
  const [returnTarget, setReturnTarget] = useState<IssueTransaction | null>(null);
  const [retUnit, setRetUnit] = useState<WeightUnit>('g');
  const [retMode, setRetMode] = useState<'weight' | 'length'>('weight');
  const [retWeight, setRetWeight] = useState('');
  const [retLength, setRetLength] = useState('');
  const [retNotes, setRetNotes] = useState('');
  const [retMarkCompleted, setRetMarkCompleted] = useState(true);
  const [retSaving, setRetSaving] = useState(false);
  const [retError, setRetError] = useState<string | null>(null);
  const [toast, setToast] = useState<string | null>(null);

  function openReturnModal(iss: IssueTransaction) {
    setReturnTarget(iss);
    setRetUnit(iss.original_input_unit === 'kg' ? 'kg' : 'g');
    setRetMode('weight');
    setRetWeight('');
    setRetLength('');
    setRetNotes('');
    setRetMarkCompleted(true);
    setRetError(null);
  }

  function handleRetWeightChange(val: string) {
    setRetMode('weight');
    setRetWeight(val);
    if (!returnTarget || !val.trim()) {
      if (!val.trim()) setRetLength('');
      return;
    }
    try {
      const gPerFt = new Decimal(returnTarget.grams_per_foot_snapshot);
      const wG = retUnit === 'kg' ? new Decimal(val).times(1000) : new Decimal(val);
      if (wG.gt(0) && gPerFt.gt(0)) {
        setRetLength(wG.div(gPerFt).toDecimalPlaces(precision, Decimal.ROUND_HALF_UP).toString());
      } else {
        setRetLength('');
      }
    } catch {
      // ignore partial input
    }
  }

  function handleRetLengthChange(val: string) {
    setRetMode('length');
    setRetLength(val);
    if (!returnTarget || !val.trim()) {
      if (!val.trim()) setRetWeight('');
      return;
    }
    try {
      const gPerFt = new Decimal(returnTarget.grams_per_foot_snapshot);
      const l = new Decimal(val);
      if (l.gt(0) && gPerFt.gt(0)) {
        const wG = l.times(gPerFt);
        setRetWeight(
          retUnit === 'kg'
            ? wG.div(1000).toDecimalPlaces(4, Decimal.ROUND_HALF_UP).toString()
            : wG.toDecimalPlaces(2, Decimal.ROUND_HALF_UP).toString()
        );
      } else {
        setRetWeight('');
      }
    } catch {
      // ignore partial input
    }
  }

  async function handleSubmitReturn(e: React.FormEvent) {
    e.preventDefault();
    if (!returnTarget) return;
    setRetSaving(true);
    setRetError(null);

    const res = await createReturnTransactionAction({
      issue_transaction_id: returnTarget.id,
      original_input_unit: retUnit,
      input_mode: retMode,
      length_ft: retLength,
      returned_weight: retWeight,
      notes: retNotes,
      mark_completed: retMarkCompleted,
      idempotency_key: crypto.randomUUID(),
    });

    setRetSaving(false);
    if (!res.ok) {
      setRetError(res.error);
      return;
    }

    if (retMarkCompleted) {
      setPendingIssues((prev) => prev.filter((i) => i.id !== returnTarget.id));
    }
    setToast(`Recorded return ${res.data.transaction_number} for ${returnTarget.employee_name_snapshot}.`);
    setReturnTarget(null);
    router.refresh();
  }

  const materialsWithRolls = useMemo(() => {
    return pipes
      .filter((p) => p.status === 'active' && (p.rolls?.length || 0) > 0)
      .map((p) => ({
        ...p,
        activeRolls: (p.rolls || []).filter((r) => r.status !== 'inactive'),
      }))
      .filter((p) => p.activeRolls.length > 0);
  }, [pipes]);

  const totalActiveRolls = useMemo(
    () => materialsWithRolls.reduce((sum, m) => sum + m.activeRolls.length, 0),
    [materialsWithRolls]
  );

  const visibleMaterials = useMemo(() => {
    if (selectedPipeFilter === 'all') return materialsWithRolls;
    return materialsWithRolls.filter((m) => m.id === selectedPipeFilter);
  }, [materialsWithRolls, selectedPipeFilter]);

  return (
    <div className="space-y-4">
      {toast && (
        <div className="rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-800 flex items-center justify-between">
          <span className="flex items-center gap-2">
            <CheckCircle2 className="h-4 w-4 text-emerald-600 shrink-0" />
            {toast}
          </span>
          <button
            type="button"
            onClick={() => setToast(null)}
            className="text-xs font-semibold underline cursor-pointer"
          >
            Dismiss
          </button>
        </div>
      )}

      {/* Collapsible Remaining Material-wise Rolls */}
      <Card>
        <CardHeader className="p-0">
          <button
            type="button"
            onClick={() => setRollsOpen((prev) => !prev)}
            className="w-full flex items-center justify-between gap-3 px-6 py-4 text-left hover:bg-[#FAF8F5]/70 transition-colors cursor-pointer rounded-2xl"
          >
            <div className="flex items-center gap-3 min-w-0">
              <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-[#FDF3ED] text-[#B85D32] border border-[#F2D5C4] shrink-0">
                <Cylinder className="h-4 w-4" />
              </div>
              <div className="min-w-0">
                <CardTitle className="text-base flex items-center gap-2">
                  Remaining Material-wise Rolls
                  <Badge variant="copper" className="font-mono text-[11px]">
                    {totalActiveRolls} rolls
                  </Badge>
                </CardTitle>
                <p className="text-xs text-slate-500 mt-0.5">
                  Click to view remaining weight &amp; length of rolls grouped by material
                </p>
              </div>
            </div>
            {rollsOpen ? (
              <ChevronUp className="h-4 w-4 text-slate-500 shrink-0" />
            ) : (
              <ChevronDown className="h-4 w-4 text-slate-500 shrink-0" />
            )}
          </button>
        </CardHeader>

        {rollsOpen && (
          <CardContent className="pt-0 pb-5 px-6 border-t border-[#E7E2DA] space-y-4">
            {materialsWithRolls.length === 0 ? (
              <p className="pt-4 text-xs text-slate-500">
                No active rolls found. Add rolls in Material Settings (/pipes) to track roll-wise remaining stock.
              </p>
            ) : (
              <>
                <div className="pt-4 flex flex-wrap items-center justify-between gap-2">
                  <span className="text-xs font-semibold text-slate-600">
                    Filter by Material:
                  </span>
                  <select
                    value={selectedPipeFilter}
                    onChange={(e) => setSelectedPipeFilter(e.target.value)}
                    className="h-9 rounded-xl border border-[#E7E2DA] bg-white px-3 text-xs text-slate-800 focus:outline-none focus:border-[#B85D32]"
                  >
                    <option value="all">All Materials ({materialsWithRolls.length})</option>
                    {materialsWithRolls.map((m) => (
                      <option key={m.id} value={m.id}>
                        {m.pipe_code} — {m.pipe_name} ({m.activeRolls.length})
                      </option>
                    ))}
                  </select>
                </div>

                <div className="space-y-3">
                  {visibleMaterials.map((mat) => {
                    let totalRemLen = new Decimal(0);
                    let totalRemW = new Decimal(0);
                    let hasRemLen = false;
                    let hasRemW = false;
                    for (const r of mat.activeRolls) {
                      if (r.remaining_length_ft != null) {
                        totalRemLen = totalRemLen.plus(r.remaining_length_ft);
                        hasRemLen = true;
                      }
                      if (r.remaining_weight_g != null) {
                        totalRemW = totalRemW.plus(r.remaining_weight_g);
                        hasRemW = true;
                      }
                    }

                    return (
                    <div
                      key={mat.id}
                      className="rounded-xl border border-[#E7E2DA] bg-[#FAF8F5]/60 overflow-hidden"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2 px-4 py-2.5 bg-[#FAF8F5] border-b border-[#E7E2DA]">
                        <div className="text-xs font-bold text-slate-900">
                          <span className="font-mono text-[#B85D32] mr-1.5">
                            {mat.pipe_code}
                          </span>
                          {mat.pipe_name}
                        </div>
                        {(hasRemLen || hasRemW) && (
                          <span className="text-[11px] font-mono text-emerald-700 font-semibold">
                            Total Remaining:{' '}
                            {hasRemLen ? formatLengthFt(totalRemLen.toFixed(4), precision) : '—'}
                            {' ('}
                            {hasRemW ? formatWeightG(totalRemW.toFixed(4)) : '—'}
                            {')'}
                          </span>
                        )}
                      </div>
                      <div className="overflow-x-auto">
                        <table className="w-full text-xs text-left">
                          <thead className="text-[11px] uppercase text-slate-500 border-b border-[#E7E2DA]">
                            <tr>
                              <th className="px-4 py-2 font-semibold">Roll Name</th>
                              <th className="px-4 py-2 font-semibold">Assigned Date</th>
                              <th className="px-4 py-2 font-semibold text-right">Initial</th>
                              <th className="px-4 py-2 font-semibold text-right">Used</th>
                              <th className="px-4 py-2 font-semibold text-right">Remaining</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-[#E7E2DA]/70 bg-white">
                            {mat.activeRolls.map((roll) => (
                              <tr key={roll.id}>
                                <td className="px-4 py-2 font-semibold text-slate-900">
                                  {roll.roll_name}
                                </td>
                                <td className="px-4 py-2 text-slate-500 font-mono">
                                  {new Date(roll.assigned_at || roll.created_at).toLocaleDateString(
                                    'en-IN',
                                    { day: '2-digit', month: 'short', year: 'numeric' }
                                  )}
                                </td>
                                <td className="px-4 py-2 text-right font-mono text-slate-600">
                                  {roll.initial_length_ft
                                    ? formatLengthFt(roll.initial_length_ft, precision)
                                    : '—'}
                                  {' / '}
                                  {roll.initial_weight_g
                                    ? formatWeightG(roll.initial_weight_g)
                                    : '—'}
                                </td>
                                <td className="px-4 py-2 text-right font-mono text-amber-800">
                                  {formatLengthFt(roll.used_length_ft, precision)} /{' '}
                                  {formatWeightG(roll.used_weight_g)}
                                </td>
                                <td className="px-4 py-2 text-right font-mono font-bold text-emerald-700">
                                  {roll.remaining_length_ft != null
                                    ? formatLengthFt(roll.remaining_length_ft, precision)
                                    : '—'}
                                  {' / '}
                                  {roll.remaining_weight_g != null
                                    ? formatWeightG(roll.remaining_weight_g)
                                    : '—'}
                                </td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    </div>
                    );
                  })}
                </div>
              </>
            )}
          </CardContent>
        )}
      </Card>

      {/* Collapsible Pending Issued Entries */}
      <Card>
        <CardHeader className="p-0">
          <button
            type="button"
            onClick={() => setPendingOpen((prev) => !prev)}
            className="w-full flex items-center justify-between gap-3 px-6 py-4 text-left hover:bg-[#FAF8F5]/70 transition-colors cursor-pointer rounded-2xl"
          >
            <div className="flex items-center gap-3 min-w-0">
              <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-amber-50 text-amber-700 border border-amber-200 shrink-0">
                <Clock className="h-4 w-4" />
              </div>
              <div className="min-w-0">
                <CardTitle className="text-base flex items-center gap-2">
                  Pending Issued Entries
                  <Badge variant="warning" className="font-mono text-[11px]">
                    {pendingIssues.length} pending
                  </Badge>
                </CardTitle>
                <p className="text-xs text-slate-500 mt-0.5">
                  Click to view issued material entries awaiting return or completion
                </p>
              </div>
            </div>
            {pendingOpen ? (
              <ChevronUp className="h-4 w-4 text-slate-500 shrink-0" />
            ) : (
              <ChevronDown className="h-4 w-4 text-slate-500 shrink-0" />
            )}
          </button>
        </CardHeader>

        {pendingOpen && (
          <CardContent className="p-0 border-t border-[#E7E2DA]">
            {pendingIssues.length === 0 ? (
              <p className="p-6 text-xs text-slate-500 text-center">
                All issued entries are marked complete!
              </p>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-xs text-left">
                  <thead className="bg-[#FAF8F5] uppercase text-slate-500 border-b border-[#E7E2DA]">
                    <tr>
                      <th className="px-5 py-2.5 font-semibold">Date/Time</th>
                      <th className="px-5 py-2.5 font-semibold">Employee</th>
                      <th className="px-5 py-2.5 font-semibold">Site</th>
                      <th className="px-5 py-2.5 font-semibold">Material</th>
                      <th className="px-5 py-2.5 font-semibold text-right">Issued</th>
                      {canIssue && (
                        <th className="px-5 py-2.5 font-semibold text-right">Action</th>
                      )}
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#E7E2DA]">
                    {pendingIssues.map((iss) => (
                      <tr key={iss.id} className="hover:bg-[#FAF8F5]/60">
                        <td className="px-5 py-2.5 text-slate-500 whitespace-nowrap">
                          <p>{formatDateTimeInTz(iss.created_at, timezone)}</p>
                          {iss.created_by_name_snapshot && (
                            <p className="text-[10px] text-slate-400">
                              by {iss.created_by_name_snapshot}
                            </p>
                          )}
                        </td>
                        <td className="px-5 py-2.5 font-medium text-slate-900">
                          {iss.employee_id ? (
                            <Link
                              href={`/employees/${iss.employee_id}`}
                              className="hover:text-[#B85D32] hover:underline"
                            >
                              {iss.employee_name_snapshot}
                            </Link>
                          ) : (
                            iss.employee_name_snapshot
                          )}
                        </td>
                        <td className="px-5 py-2.5 text-slate-600">
                          {iss.site_name ? (
                            <Link href="/sites" className="hover:text-[#B85D32] hover:underline">
                              {iss.site_name}
                            </Link>
                          ) : (
                            '—'
                          )}
                        </td>
                        <td className="px-5 py-2.5 text-slate-700">
                          <span className="font-mono text-slate-500 mr-1">
                            {iss.pipe_code_snapshot}
                          </span>
                          {iss.pipe_name_snapshot}
                          {iss.roll_name_snapshot && (
                            <span className="text-[10px] text-slate-400 ml-1">
                              ({iss.roll_name_snapshot})
                            </span>
                          )}
                        </td>
                        <td className="px-5 py-2.5 text-right font-mono whitespace-nowrap">
                          <p className="font-semibold text-slate-900">
                            {formatLengthFt(iss.calculated_length_ft, precision)}
                          </p>
                          <p className="text-slate-500">{formatWeightG(iss.net_weight_g)}</p>
                        </td>
                        {canIssue && (
                          <td className="px-5 py-2.5 text-right whitespace-nowrap">
                            <Button
                              type="button"
                              variant="outline"
                              size="sm"
                              onClick={() => openReturnModal(iss)}
                            >
                              <RotateCcw className="h-3.5 w-3.5 text-[#B85D32]" />
                              Record Return
                            </Button>
                          </td>
                        )}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </CardContent>
        )}
      </Card>

      {/* Quick Return Modal from Dashboard */}
      {returnTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 overflow-y-auto">
          <div
            className="fixed inset-0 bg-slate-900/40 backdrop-blur-xs"
            onClick={() => !retSaving && setReturnTarget(null)}
          />
          <form
            onSubmit={handleSubmitReturn}
            className="relative z-10 w-full max-w-lg rounded-2xl border border-[#E7E2DA] bg-white p-6 shadow-2xl space-y-4"
          >
            <div className="flex items-start justify-between gap-3 pb-3 border-b border-[#E7E2DA]">
              <div>
                <h3 className="text-base font-bold text-slate-900">
                  Record Return ({returnTarget.transaction_number})
                </h3>
                <p className="text-xs text-slate-500 mt-0.5">
                  {returnTarget.employee_name_snapshot} · {returnTarget.pipe_code_snapshot} —{' '}
                  {returnTarget.pipe_name_snapshot}
                  {returnTarget.site_name ? ` · Site: ${returnTarget.site_name}` : ''}
                </p>
                <p className="text-[11px] font-mono text-slate-600 mt-1">
                  Issued: {formatLengthFt(returnTarget.calculated_length_ft, precision)} (
                  {formatWeightG(returnTarget.net_weight_g)})
                </p>
              </div>
              <button
                type="button"
                disabled={retSaving}
                onClick={() => setReturnTarget(null)}
                className="p-1.5 rounded-lg hover:bg-[#F3EFE9] cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="grid sm:grid-cols-3 gap-3">
              <div className="space-y-1">
                <label className="text-xs font-semibold text-slate-700">Unit</label>
                <Select
                  value={retUnit}
                  onChange={(e) => {
                    setRetUnit(e.target.value as WeightUnit);
                    setRetWeight('');
                    setRetLength('');
                  }}
                >
                  <option value="g">Grams (g)</option>
                  <option value="kg">Kilograms (kg)</option>
                </Select>
              </div>
              <div className="space-y-1">
                <label className="text-xs font-semibold text-slate-700">
                  Return Weight ({retUnit}) *
                </label>
                <Input
                  type="number"
                  step="any"
                  min="0"
                  required
                  placeholder={retUnit === 'kg' ? 'e.g. 0.45' : 'e.g. 450'}
                  value={retWeight}
                  onChange={(e) => handleRetWeightChange(e.target.value)}
                  className="font-mono font-semibold"
                />
              </div>
              <div className="space-y-1">
                <label className="text-xs font-semibold text-slate-700">
                  Return Length (ft) *
                </label>
                <Input
                  type="number"
                  step="any"
                  min="0"
                  required
                  placeholder="e.g. 12.5"
                  value={retLength}
                  onChange={(e) => handleRetLengthChange(e.target.value)}
                  className="font-mono font-semibold"
                />
              </div>
            </div>

            <div className="space-y-1">
              <label className="text-xs font-semibold text-slate-700">Notes (Optional)</label>
              <Textarea
                value={retNotes}
                onChange={(e) => setRetNotes(e.target.value)}
                placeholder="Condition or remarks..."
                className="min-h-[60px]"
              />
            </div>

            <label className="flex items-center gap-2.5 text-xs font-medium text-slate-700 cursor-pointer">
              <input
                type="checkbox"
                checked={retMarkCompleted}
                onChange={(e) => setRetMarkCompleted(e.target.checked)}
                className="h-4 w-4 rounded accent-[#B85D32]"
              />
              Mark this issued entry as Complete after recording return
            </label>

            {retError && (
              <div className="rounded-xl border border-red-200 bg-red-50 p-3 text-xs text-red-700 flex items-center gap-2">
                <AlertCircle className="h-4 w-4 shrink-0" />
                <span>{retError}</span>
              </div>
            )}

            <div className="flex justify-end gap-2 pt-1">
              <Button
                type="button"
                variant="outline"
                disabled={retSaving}
                onClick={() => setReturnTarget(null)}
              >
                Cancel
              </Button>
              <Button type="submit" disabled={retSaving}>
                <RotateCcw className="h-4 w-4" />
                {retSaving ? 'Recording...' : 'Record Return'}
              </Button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
