'use client';

import { useMemo, useState } from 'react';
import Decimal from 'decimal.js';
import { AlertCircle, Save, X } from 'lucide-react';
import { updateIssueEntryAction } from '@/lib/actions/transactions';
import type {
  Employee,
  IssueTransaction,
  PipeWithActiveCalibration,
  Site,
  WeightUnit,
} from '@/lib/supabase/types';
import { Button } from '@/components/ui/button';
import { Input, Select, Textarea } from '@/components/ui/input';

interface EditIssueEntryModalProps {
  issue: IssueTransaction;
  employees: Employee[];
  pipes: PipeWithActiveCalibration[];
  sites?: Site[];
  precision: number;
  onClose: () => void;
  onSaved: (updated: IssueTransaction) => void;
}

export function EditIssueEntryModal({
  issue,
  employees,
  pipes,
  sites = [],
  precision,
  onClose,
  onSaved,
}: EditIssueEntryModalProps) {
  const activeEmployees = useMemo(
    () =>
      employees.filter(
        (e) => e.status === 'active' || e.id === issue.employee_id
      ),
    [employees, issue.employee_id]
  );
  const calibratedPipes = useMemo(
    () =>
      pipes.filter(
        (p) =>
          (p.status === 'active' && p.active_calibration) ||
          p.id === issue.pipe_specification_id
      ),
    [pipes, issue.pipe_specification_id]
  );

  const initialUnit: WeightUnit =
    issue.original_input_unit === 'kg' ? 'kg' : 'g';

  const [employeeId, setEmployeeId] = useState(issue.employee_id);
  const [pipeId, setPipeId] = useState(issue.pipe_specification_id);
  const [rollId, setRollId] = useState(issue.roll_id || '');
  const [siteName, setSiteName] = useState(issue.site_name || '');
  const [unit, setUnit] = useState<WeightUnit>(initialUnit);
  const [grossWeight, setGrossWeight] = useState(() => {
    const rawG = issue.gross_weight_g || issue.net_weight_g;
    try {
      const d = new Decimal(rawG);
      return initialUnit === 'kg'
        ? d.div(1000).toDecimalPlaces(4, Decimal.ROUND_HALF_UP).toString()
        : d.toDecimalPlaces(2, Decimal.ROUND_HALF_UP).toString();
    } catch {
      return rawG;
    }
  });
  const [tareWeight, setTareWeight] = useState(() => {
    if (!issue.tare_weight_g || Number(issue.tare_weight_g) === 0) return '';
    try {
      const d = new Decimal(issue.tare_weight_g);
      return initialUnit === 'kg'
        ? d.div(1000).toDecimalPlaces(4, Decimal.ROUND_HALF_UP).toString()
        : d.toDecimalPlaces(2, Decimal.ROUND_HALF_UP).toString();
    } catch {
      return '';
    }
  });
  const [lengthFt, setLengthFt] = useState(() => {
    try {
      return new Decimal(issue.calculated_length_ft)
        .toDecimalPlaces(precision, Decimal.ROUND_HALF_UP)
        .toString();
    } catch {
      return issue.calculated_length_ft;
    }
  });
  const [jobReference, setJobReference] = useState(issue.job_reference || '');
  const [notes, setNotes] = useState(issue.notes || '');
  const [createdAt, setCreatedAt] = useState(() => {
    try {
      const d = new Date(issue.created_at);
      const pad = (n: number) => String(n).padStart(2, '0');
      return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
    } catch {
      return '';
    }
  });
  const [primaryInput, setPrimaryInput] = useState<'weight' | 'length'>('weight');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const selectedPipe = useMemo(
    () => calibratedPipes.find((p) => p.id === pipeId) || null,
    [calibratedPipes, pipeId]
  );

  const availableRolls = useMemo(() => {
    if (!selectedPipe?.rolls) return [];
    return selectedPipe.rolls.filter((r) => {
      if (r.id === issue.roll_id) return true;
      if (r.status === 'inactive') return false;
      if (r.remaining_weight_g != null) return Number(r.remaining_weight_g) > 0;
      if (r.remaining_length_ft != null) return Number(r.remaining_length_ft) > 0;
      return true;
    });
  }, [selectedPipe, issue.roll_id]);

  function handleWeightChange(val: string) {
    setPrimaryInput('weight');
    setGrossWeight(val);
    if (!selectedPipe?.active_calibration || !val.trim()) {
      if (!val.trim()) setLengthFt('');
      return;
    }
    try {
      const gRaw = new Decimal(val.trim());
      const tRaw = tareWeight.trim() ? new Decimal(tareWeight.trim()) : new Decimal(0);
      const cal = new Decimal(selectedPipe.active_calibration.grams_per_foot);
      if (gRaw.isFinite() && tRaw.isFinite() && cal.gt(0)) {
        const netG =
          unit === 'kg' ? gRaw.minus(tRaw).times(1000) : gRaw.minus(tRaw);
        if (netG.gt(0)) {
          setLengthFt(
            netG.div(cal).toDecimalPlaces(precision, Decimal.ROUND_HALF_UP).toString()
          );
        } else {
          setLengthFt('');
        }
      }
    } catch {
      // ignore
    }
  }

  function handleLengthChange(val: string) {
    setPrimaryInput('length');
    setLengthFt(val);
    if (!selectedPipe?.active_calibration || !val.trim()) {
      if (!val.trim()) setGrossWeight('');
      return;
    }
    try {
      const len = new Decimal(val.trim());
      const tRaw = tareWeight.trim() ? new Decimal(tareWeight.trim()) : new Decimal(0);
      const cal = new Decimal(selectedPipe.active_calibration.grams_per_foot);
      if (len.isFinite() && len.gt(0) && tRaw.isFinite() && cal.gt(0)) {
        const netG = len.times(cal);
        const netInUnit = unit === 'kg' ? netG.div(1000) : netG;
        const grossInUnit = netInUnit.plus(tRaw);
        setGrossWeight(
          grossInUnit
            .toDecimalPlaces(
              unit === 'kg' ? Math.max(precision, 3) : precision,
              Decimal.ROUND_HALF_UP
            )
            .toString()
        );
      } else {
        setGrossWeight('');
      }
    } catch {
      // ignore
    }
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    setError(null);

    const res = await updateIssueEntryAction({
      issue_id: issue.id,
      employee_id: employeeId,
      pipe_specification_id: pipeId,
      roll_id: rollId || undefined,
      site_name: siteName.trim(),
      original_input_unit: unit,
      input_mode: primaryInput,
      length_ft: lengthFt,
      gross_weight: grossWeight,
      tare_weight: tareWeight,
      job_reference: jobReference,
      notes,
      created_at: createdAt ? new Date(createdAt).toISOString() : undefined,
    });

    setSaving(false);
    if (!res.ok) {
      setError(res.error);
      return;
    }

    onSaved(res.data);
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 overflow-y-auto">
      <div
        className="fixed inset-0 bg-slate-900/40 backdrop-blur-xs"
        onClick={() => !saving && onClose()}
      />
      <form
        onSubmit={handleSubmit}
        className="relative z-10 w-full max-w-xl rounded-2xl border border-[#E7E2DA] bg-white p-6 shadow-2xl space-y-4 max-h-[90vh] overflow-y-auto"
      >
        <div className="flex items-center justify-between pb-3 border-b border-[#E7E2DA]">
          <div>
            <h2 className="text-lg font-bold text-slate-900">
              Edit Entry ({issue.transaction_number})
            </h2>
            <p className="text-xs text-slate-500">
              Admin-only entry edit — recalculates length, weight &amp; roll stock
            </p>
          </div>
          <button
            type="button"
            disabled={saving}
            onClick={onClose}
            className="p-1.5 rounded-lg hover:bg-[#F3EFE9] cursor-pointer"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="grid sm:grid-cols-2 gap-3">
          <div className="space-y-1">
            <label className="text-xs font-semibold text-slate-700">
              Employee *
            </label>
            <Select
              required
              value={employeeId || ''}
              onChange={(e) => setEmployeeId(e.target.value)}
            >
              {activeEmployees.map((emp) => (
                <option key={emp.id} value={emp.id}>
                  {emp.full_name}
                </option>
              ))}
            </Select>
          </div>

          <div className="space-y-1">
            <label className="text-xs font-semibold text-slate-700">
              Site Name *
            </label>
            <Input
              required
              minLength={2}
              list="edit-entry-site-options"
              value={siteName}
              onChange={(e) => setSiteName(e.target.value)}
            />
            {sites.length > 0 && (
              <datalist id="edit-entry-site-options">
                {sites.map((s) => (
                  <option key={s.id} value={s.site_name} />
                ))}
              </datalist>
            )}
          </div>
        </div>

        <div className="grid sm:grid-cols-2 gap-3">
          <div className="space-y-1">
            <label className="text-xs font-semibold text-slate-700">
              Material *
            </label>
            <Select
              required
              value={pipeId}
              onChange={(e) => {
                setPipeId(e.target.value);
                setRollId('');
              }}
            >
              {calibratedPipes.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.pipe_code} — {p.pipe_name}
                </option>
              ))}
            </Select>
          </div>

          <div className="space-y-1">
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
        </div>

        {availableRolls.length > 0 && (
          <div className="space-y-1">
            <label className="text-xs font-semibold text-slate-700">
              Roll (Optional)
            </label>
            <Select value={rollId} onChange={(e) => setRollId(e.target.value)}>
              <option value="">No specific roll</option>
              {availableRolls.map((r) => (
                <option key={r.id} value={r.id}>
                  {r.roll_name}
                  {r.remaining_length_ft != null
                    ? ` (${Number(r.remaining_length_ft).toFixed(2)} ft remaining)`
                    : ''}
                </option>
              ))}
            </Select>
          </div>
        )}

        <div className="grid sm:grid-cols-3 gap-3">
          <div className="space-y-1">
            <label className="text-xs font-semibold text-slate-700">
              Weight ({unit}) *
            </label>
            <Input
              type="number"
              step="any"
              min="0"
              required
              value={grossWeight}
              onChange={(e) => handleWeightChange(e.target.value)}
              className="font-mono font-semibold"
            />
          </div>
          <div className="space-y-1">
            <label className="text-xs font-semibold text-slate-700">
              Length (ft)
            </label>
            <Input
              type="number"
              step="any"
              min="0"
              value={lengthFt}
              onChange={(e) => handleLengthChange(e.target.value)}
              className="font-mono font-semibold"
            />
          </div>
          <div className="space-y-1">
            <label className="text-xs font-semibold text-slate-700">
              Tare ({unit})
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

        <div className="grid sm:grid-cols-3 gap-3">
          <div className="space-y-1">
            <label className="text-xs font-semibold text-slate-700">
              Entry Date &amp; Time
            </label>
            <Input
              type="datetime-local"
              value={createdAt}
              onChange={(e) => setCreatedAt(e.target.value)}
            />
          </div>
          <div className="space-y-1">
            <label className="text-xs font-semibold text-slate-700">
              Job Reference
            </label>
            <Input
              value={jobReference}
              onChange={(e) => setJobReference(e.target.value)}
            />
          </div>
          <div className="space-y-1">
            <label className="text-xs font-semibold text-slate-700">
              Notes
            </label>
            <Textarea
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

        <div className="flex justify-end gap-2 pt-2 border-t border-[#E7E2DA]">
          <Button
            type="button"
            variant="outline"
            disabled={saving}
            onClick={onClose}
          >
            Cancel
          </Button>
          <Button type="submit" disabled={saving}>
            <Save className="h-4 w-4" />
            {saving ? 'Saving...' : 'Save Changes'}
          </Button>
        </div>
      </form>
    </div>
  );
}
