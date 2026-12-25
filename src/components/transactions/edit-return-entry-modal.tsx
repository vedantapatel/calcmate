'use client';

import { useState } from 'react';
import Decimal from 'decimal.js';
import { AlertCircle, Save, X } from 'lucide-react';
import { updateReturnEntryAction } from '@/lib/actions/transactions';
import type { ReturnTransaction, WeightUnit } from '@/lib/supabase/types';
import { Button } from '@/components/ui/button';
import { Input, Select, Textarea } from '@/components/ui/input';

interface EditReturnEntryModalProps {
  ret: ReturnTransaction;
  precision: number;
  titleContext?: string;
  onClose: () => void;
  onSaved: (updated: ReturnTransaction) => void;
}

export function EditReturnEntryModal({
  ret,
  precision,
  titleContext,
  onClose,
  onSaved,
}: EditReturnEntryModalProps) {
  const initialUnit: WeightUnit = ret.original_input_unit === 'kg' ? 'kg' : 'g';

  const [unit, setUnit] = useState<WeightUnit>(initialUnit);
  const [returnedWeight, setReturnedWeight] = useState(() => {
    try {
      const d = new Decimal(ret.returned_weight_g);
      return initialUnit === 'kg'
        ? d.div(1000).toDecimalPlaces(4, Decimal.ROUND_HALF_UP).toString()
        : d.toDecimalPlaces(2, Decimal.ROUND_HALF_UP).toString();
    } catch {
      return ret.returned_weight_g;
    }
  });
  const [lengthFt, setLengthFt] = useState(() => {
    try {
      return new Decimal(ret.returned_length_ft)
        .toDecimalPlaces(precision, Decimal.ROUND_HALF_UP)
        .toString();
    } catch {
      return ret.returned_length_ft;
    }
  });
  const [primaryInput, setPrimaryInput] = useState<'weight' | 'length'>('weight');
  const [notes, setNotes] = useState(ret.notes || '');
  const [createdAt, setCreatedAt] = useState(() => {
    try {
      const d = new Date(ret.created_at);
      const pad = (n: number) => String(n).padStart(2, '0');
      return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
    } catch {
      return '';
    }
  });
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const gPerFt = Number(ret.grams_per_foot_snapshot) || 0;

  function handleWeightChange(val: string) {
    setPrimaryInput('weight');
    setReturnedWeight(val);
    if (!gPerFt || !val.trim()) {
      if (!val.trim()) setLengthFt('');
      return;
    }
    try {
      const wG = unit === 'kg' ? new Decimal(val).times(1000) : new Decimal(val);
      if (wG.gt(0)) {
        setLengthFt(
          wG.div(gPerFt).toDecimalPlaces(precision, Decimal.ROUND_HALF_UP).toString()
        );
      }
    } catch {
      // ignore partial input
    }
  }

  function handleLengthChange(val: string) {
    setPrimaryInput('length');
    setLengthFt(val);
    if (!gPerFt || !val.trim()) {
      if (!val.trim()) setReturnedWeight('');
      return;
    }
    try {
      const l = new Decimal(val);
      if (l.gt(0)) {
        const wG = l.times(gPerFt);
        setReturnedWeight(
          unit === 'kg'
            ? wG.div(1000).toDecimalPlaces(4, Decimal.ROUND_HALF_UP).toString()
            : wG.toDecimalPlaces(2, Decimal.ROUND_HALF_UP).toString()
        );
      }
    } catch {
      // ignore partial input
    }
  }

  function handleUnitChange(nextUnit: WeightUnit) {
    setUnit(nextUnit);
    if (!returnedWeight.trim()) return;
    try {
      const cur = new Decimal(returnedWeight);
      if (cur.isFinite()) {
        if (unit === 'g' && nextUnit === 'kg') {
          setReturnedWeight(cur.div(1000).toDecimalPlaces(4, Decimal.ROUND_HALF_UP).toString());
        } else if (unit === 'kg' && nextUnit === 'g') {
          setReturnedWeight(cur.times(1000).toDecimalPlaces(2, Decimal.ROUND_HALF_UP).toString());
        }
      }
    } catch {
      // ignore
    }
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    setError(null);

    const res = await updateReturnEntryAction({
      return_id: ret.id,
      original_input_unit: unit,
      input_mode: primaryInput,
      length_ft: lengthFt,
      returned_weight: returnedWeight,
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
        className="relative z-10 w-full max-w-lg rounded-2xl border border-[#E7E2DA] bg-white p-6 shadow-2xl space-y-4 max-h-[90vh] overflow-y-auto"
      >
        <div className="flex items-center justify-between pb-3 border-b border-[#E7E2DA]">
          <div>
            <h2 className="text-lg font-bold text-slate-900">
              Edit Return Entry ({ret.transaction_number})
            </h2>
            <p className="text-xs text-slate-500">
              {titleContext || 'Admin-only return edit — recalculates weight, length & date'}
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

        <div className="grid sm:grid-cols-3 gap-3">
          <div className="space-y-1">
            <label className="text-xs font-semibold text-slate-700">Unit</label>
            <Select
              value={unit}
              onChange={(e) => handleUnitChange(e.target.value as WeightUnit)}
            >
              <option value="g">Grams (g)</option>
              <option value="kg">Kilograms (kg)</option>
            </Select>
          </div>
          <div className="space-y-1">
            <label className="text-xs font-semibold text-slate-700">
              Returned Weight ({unit}) *
            </label>
            <Input
              type="number"
              step="any"
              min="0"
              required
              value={returnedWeight}
              onChange={(e) => handleWeightChange(e.target.value)}
              className="font-mono font-semibold"
            />
          </div>
          <div className="space-y-1">
            <label className="text-xs font-semibold text-slate-700">
              Returned Length (ft) *
            </label>
            <Input
              type="number"
              step="any"
              min="0"
              required
              value={lengthFt}
              onChange={(e) => handleLengthChange(e.target.value)}
              className="font-mono font-semibold"
            />
          </div>
        </div>

        <div className="grid sm:grid-cols-2 gap-3">
          <div className="space-y-1">
            <label className="text-xs font-semibold text-slate-700">
              Return Date &amp; Time
            </label>
            <Input
              type="datetime-local"
              value={createdAt}
              onChange={(e) => setCreatedAt(e.target.value)}
            />
          </div>
          <div className="space-y-1">
            <label className="text-xs font-semibold text-slate-700">Notes</label>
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

        <div className="flex justify-end gap-2 pt-2">
          <Button type="button" variant="secondary" disabled={saving} onClick={onClose}>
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
