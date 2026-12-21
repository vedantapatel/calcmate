'use client';

import { useMemo, useState } from 'react';
import { useRouter } from 'next/navigation';
import Decimal from 'decimal.js';
import {
  RotateCcw,
  CheckCircle2,
  AlertCircle,
  Clock,
  XCircle,
} from 'lucide-react';
import { createEmployeeReturnRequestAction } from '@/lib/actions/transactions';
import type {
  EmployeeReturnRequest,
  IssueWithBalance,
  WeightUnit,
} from '@/lib/supabase/types';
import {
  Card,
  CardContent,
  CardHeader,
  CardTitle,
  CardDescription,
} from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input, Select, Textarea } from '@/components/ui/input';
import { Badge } from '@/components/ui/badge';
import {
  formatDateTimeInTz,
  formatLengthFt,
  formatWeightG,
} from '@/lib/utils/format';

interface EmployeeReturnClientProps {
  openIssues: IssueWithBalance[];
  initialRequests: EmployeeReturnRequest[];
  timezone: string;
  precision: number;
}

export function EmployeeReturnClient({
  openIssues,
  initialRequests,
  timezone,
  precision,
}: EmployeeReturnClientProps) {
  const router = useRouter();
  const [requests, setRequests] =
    useState<EmployeeReturnRequest[]>(initialRequests);

  const pendingByIssue = useMemo(() => {
    const map = new Map<string, Decimal>();
    for (const r of requests) {
      if (r.status !== 'pending') continue;
      const prev = map.get(r.issue_transaction_id) || new Decimal(0);
      map.set(r.issue_transaction_id, prev.plus(r.requested_weight_g));
    }
    return map;
  }, [requests]);

  const availableIssues = useMemo(() => {
    return openIssues
      .map((iss) => {
        const pendingG = pendingByIssue.get(iss.id) || new Decimal(0);
        const availG = Decimal.max(
          0,
          new Decimal(iss.remaining_weight_g).minus(pendingG)
        );
        const cal = new Decimal(iss.grams_per_foot_snapshot);
        const availFt = cal.gt(0) ? availG.div(cal) : new Decimal(0);
        return {
          ...iss,
          availableWeightG: availG.toFixed(4),
          availableLengthFt: availFt.toFixed(4),
        };
      })
      .filter((iss) => new Decimal(iss.availableWeightG).gt(0));
  }, [openIssues, pendingByIssue]);

  const siteOptions = useMemo(() => {
    const set = new Set<string>();
    for (const iss of availableIssues) {
      if (iss.site_name) set.add(iss.site_name);
    }
    return Array.from(set).sort((a, b) => a.localeCompare(b));
  }, [availableIssues]);

  const [selectedSite, setSelectedSite] = useState<string>(siteOptions[0] || '');
  const [selectedIssueId, setSelectedIssueId] = useState<string>('');
  const [unit, setUnit] = useState<WeightUnit>('g');
  const [returnWeight, setReturnWeight] = useState('');
  const [returnLengthFt, setReturnLengthFt] = useState('');
  const [primaryInput, setPrimaryInput] = useState<'weight' | 'length'>('weight');
  const [notes, setNotes] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [toast, setToast] = useState<string | null>(null);

  const siteIssues = useMemo(
    () =>
      availableIssues.filter(
        (iss) => !selectedSite || (iss.site_name || '') === selectedSite
      ),
    [availableIssues, selectedSite]
  );

  const activeIssue = useMemo(
    () => siteIssues.find((iss) => iss.id === selectedIssueId) || siteIssues[0] || null,
    [siteIssues, selectedIssueId]
  );

  function handleWeightChange(val: string) {
    setPrimaryInput('weight');
    setReturnWeight(val);
    if (!activeIssue || !val.trim()) {
      if (!val.trim()) setReturnLengthFt('');
      return;
    }
    try {
      const wRaw = new Decimal(val.trim());
      const cal = new Decimal(activeIssue.grams_per_foot_snapshot);
      if (wRaw.isFinite() && wRaw.gt(0) && cal.gt(0)) {
        const wG = unit === 'kg' ? wRaw.times(1000) : wRaw;
        setReturnLengthFt(
          wG.div(cal).toDecimalPlaces(precision, Decimal.ROUND_HALF_UP).toString()
        );
      } else {
        setReturnLengthFt('');
      }
    } catch {
      // ignore
    }
  }

  function handleLengthChange(val: string) {
    setPrimaryInput('length');
    setReturnLengthFt(val);
    if (!activeIssue || !val.trim()) {
      if (!val.trim()) setReturnWeight('');
      return;
    }
    try {
      const len = new Decimal(val.trim());
      const cal = new Decimal(activeIssue.grams_per_foot_snapshot);
      if (len.isFinite() && len.gt(0) && cal.gt(0)) {
        const wG = len.times(cal);
        const wInUnit = unit === 'kg' ? wG.div(1000) : wG;
        setReturnWeight(
          wInUnit
            .toDecimalPlaces(
              unit === 'kg' ? Math.max(precision, 3) : precision,
              Decimal.ROUND_HALF_UP
            )
            .toString()
        );
      } else {
        setReturnWeight('');
      }
    } catch {
      // ignore
    }
  }

  const exceedsRemaining = useMemo(() => {
    if (!activeIssue || !returnWeight.trim()) return null;
    try {
      const wRaw = new Decimal(returnWeight.trim());
      if (!wRaw.isFinite() || wRaw.lte(0)) return 'Return amount must be greater than zero.';
      const wG = unit === 'kg' ? wRaw.times(1000) : wRaw;
      const availG = new Decimal(activeIssue.availableWeightG);
      if (wG.gt(availG)) {
        return `Cannot exceed remaining issued material (${formatLengthFt(activeIssue.availableLengthFt, precision)} / ${formatWeightG(activeIssue.availableWeightG)}).`;
      }
      return null;
    } catch {
      return 'Invalid numeric value.';
    }
  }, [activeIssue, returnWeight, unit, precision]);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!activeIssue) return;
    if (exceedsRemaining) {
      setError(exceedsRemaining);
      return;
    }

    setSubmitting(true);
    setError(null);
    setToast(null);

    const res = await createEmployeeReturnRequestAction({
      issue_transaction_id: activeIssue.id,
      original_input_unit: unit,
      input_mode: primaryInput,
      length_ft: returnLengthFt,
      returned_weight: returnWeight,
      notes,
    });

    setSubmitting(false);
    if (!res.ok) {
      setError(res.error);
      return;
    }

    setRequests((prev) => [res.data, ...prev]);
    setReturnWeight('');
    setReturnLengthFt('');
    setNotes('');
    setToast('Return entry submitted for Admin verification (Status: Pending).');
    router.refresh();
  }

  return (
    <div className="space-y-6">
      <Card>
        <CardHeader className="border-b border-[#E7E2DA]">
          <CardTitle className="flex items-center gap-2">
            <RotateCcw className="h-4 w-4 text-[#B85D32]" />
            Return Material
          </CardTitle>
          <CardDescription>
            Select the site and material issued to you, and enter an amount less than or equal to your remaining balance
          </CardDescription>
        </CardHeader>
        <CardContent className="p-5 sm:p-6">
          {availableIssues.length === 0 ? (
            <p className="text-sm text-slate-500">
              You have no open issued materials remaining to return.
            </p>
          ) : (
            <form onSubmit={handleSubmit} className="space-y-4">
              <div className="grid sm:grid-cols-2 gap-4">
                <div className="space-y-1.5">
                  <label className="text-xs font-semibold text-slate-700">
                    1. Select Site *
                  </label>
                  <Select
                    required
                    value={selectedSite}
                    onChange={(e) => {
                      setSelectedSite(e.target.value);
                      setSelectedIssueId('');
                      setReturnWeight('');
                      setReturnLengthFt('');
                    }}
                  >
                    {siteOptions.map((s) => (
                      <option key={s} value={s}>
                        {s}
                      </option>
                    ))}
                  </Select>
                </div>

                <div className="space-y-1.5">
                  <label className="text-xs font-semibold text-slate-700">
                    2. Select Issued Material *
                  </label>
                  <Select
                    required
                    value={activeIssue?.id || ''}
                    onChange={(e) => {
                      setSelectedIssueId(e.target.value);
                      setReturnWeight('');
                      setReturnLengthFt('');
                    }}
                  >
                    {siteIssues.map((iss) => (
                      <option key={iss.id} value={iss.id}>
                        {iss.pipe_code_snapshot} — {iss.pipe_name_snapshot} (Remaining:{' '}
                        {formatLengthFt(iss.availableLengthFt, precision)} /{' '}
                        {formatWeightG(iss.availableWeightG, 0)})
                      </option>
                    ))}
                  </Select>
                </div>
              </div>

              {activeIssue && (
                <div className="rounded-xl bg-[#FAF8F5] border border-[#E7E2DA] px-4 py-2.5 text-xs flex flex-wrap items-center justify-between gap-2">
                  <span className="text-slate-600">
                    Available to Return ({activeIssue.pipe_name_snapshot}):
                  </span>
                  <span className="font-mono font-bold text-[#9F4D27]">
                    {formatLengthFt(activeIssue.availableLengthFt, precision)} /{' '}
                    {formatWeightG(activeIssue.availableWeightG)}
                  </span>
                </div>
              )}

              <div className="grid sm:grid-cols-3 gap-4">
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

                <div className="space-y-1.5">
                  <label className="text-xs font-semibold text-slate-700">
                    Return Weight ({unit}) *
                  </label>
                  <Input
                    type="number"
                    step="any"
                    min="0"
                    required
                    placeholder={unit === 'g' ? 'e.g. 500' : 'e.g. 0.50'}
                    value={returnWeight}
                    onChange={(e) => handleWeightChange(e.target.value)}
                    className="font-mono font-semibold"
                  />
                </div>

                <div className="space-y-1.5">
                  <label className="text-xs font-semibold text-slate-700">
                    Return Length (ft)
                  </label>
                  <Input
                    type="number"
                    step="any"
                    min="0"
                    placeholder="e.g. 5"
                    value={returnLengthFt}
                    onChange={(e) => handleLengthChange(e.target.value)}
                    className="font-mono font-semibold"
                  />
                </div>
              </div>

              <div className="space-y-1.5">
                <label className="text-xs font-semibold text-slate-700">
                  Notes (Optional)
                </label>
                <Textarea
                  placeholder="Optional remarks..."
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  className="min-h-[44px]"
                />
              </div>

              {(exceedsRemaining || error) && (
                <div className="rounded-xl border border-red-200 bg-red-50 p-3 text-xs text-red-700 flex items-center gap-2">
                  <AlertCircle className="h-4 w-4 shrink-0" />
                  <span>{exceedsRemaining || error}</span>
                </div>
              )}

              {toast && (
                <div className="rounded-xl border border-emerald-200 bg-emerald-50 p-3 text-xs text-emerald-800 flex items-center gap-2">
                  <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-600" />
                  <span>{toast}</span>
                </div>
              )}

              <Button
                type="submit"
                disabled={
                  submitting ||
                  !activeIssue ||
                  !returnWeight.trim() ||
                  Boolean(exceedsRemaining)
                }
              >
                <RotateCcw className="h-4 w-4" />
                {submitting
                  ? 'Submitting...'
                  : 'Submit Return for Verification'}
              </Button>
            </form>
          )}
        </CardContent>
      </Card>

      <Card>
        <CardHeader className="border-b border-[#E7E2DA]">
          <CardTitle className="text-base">
            My Return Requests &amp; Verification Status ({requests.length})
          </CardTitle>
        </CardHeader>
        <CardContent className="p-0">
          {requests.length === 0 ? (
            <div className="p-6 text-center text-xs text-slate-500">
              No return requests submitted yet.
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-xs text-left">
                <thead className="bg-[#FAF8F5] uppercase text-slate-500 border-b border-[#E7E2DA]">
                  <tr>
                    <th className="px-4 py-2.5 font-semibold">Date/Time</th>
                    <th className="px-4 py-2.5 font-semibold">Site</th>
                    <th className="px-4 py-2.5 font-semibold">Material</th>
                    <th className="px-4 py-2.5 font-semibold text-right">Return Amount</th>
                    <th className="px-4 py-2.5 font-semibold">Notes</th>
                    <th className="px-4 py-2.5 font-semibold">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#E7E2DA]">
                  {requests.map((req) => (
                    <tr key={req.id} className="hover:bg-[#FAF8F5]/60">
                      <td className="px-4 py-2.5 text-slate-500 whitespace-nowrap">
                        {formatDateTimeInTz(req.created_at, timezone)}
                      </td>
                      <td className="px-4 py-2.5 font-medium text-slate-800">
                        {req.site_name}
                      </td>
                      <td className="px-4 py-2.5 text-slate-700">
                        {req.pipe_code_snapshot} · {req.pipe_name_snapshot}
                      </td>
                      <td className="px-4 py-2.5 text-right font-mono whitespace-nowrap">
                        <p className="font-semibold text-slate-900">
                          {formatLengthFt(req.requested_length_ft, precision)}
                        </p>
                        <p className="text-slate-600">
                          {formatWeightG(req.requested_weight_g)}
                        </p>
                      </td>
                      <td className="px-4 py-2.5 text-slate-600">
                        {req.notes || '—'}
                        {req.status === 'rejected' && req.rejection_reason && (
                          <p className="text-red-600 mt-0.5">
                            Reason: {req.rejection_reason}
                          </p>
                        )}
                      </td>
                      <td className="px-4 py-2.5">
                        {req.status === 'verified' ? (
                          <Badge variant="success">
                            <CheckCircle2 className="h-3 w-3" /> Verified
                          </Badge>
                        ) : req.status === 'rejected' ? (
                          <Badge variant="danger">
                            <XCircle className="h-3 w-3" /> Rejected
                          </Badge>
                        ) : (
                          <Badge variant="warning">
                            <Clock className="h-3 w-3" /> Pending
                          </Badge>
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
