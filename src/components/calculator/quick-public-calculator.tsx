'use client';

import { useMemo, useState } from 'react';
import Decimal from 'decimal.js';
import { motion, AnimatePresence } from 'framer-motion';
import { Scale, RotateCcw, AlertCircle, Ruler } from 'lucide-react';
import {
  calculateCopperLength,
  type MeasurementMethod,
  type WeightUnit,
} from '@/lib/calc/copper';
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { AnimatedNumber } from '@/components/ui/animated-number';
import { cn } from '@/lib/utils/cn';

export function QuickPublicCalculator() {
  const [calUnit, setCalUnit] = useState<'g' | 'kg'>('g');
  const [calValue, setCalValue] = useState('');
  const [method, setMethod] = useState<MeasurementMethod>('direct');
  const [unit, setUnit] = useState<WeightUnit>('g');

  const [grossWeight, setGrossWeight] = useState('');
  const [tareWeight, setTareWeight] = useState('');
  const [beforeWeight, setBeforeWeight] = useState('');
  const [afterWeight, setAfterWeight] = useState('');

  const gramsPerFoot = useMemo(() => {
    try {
      if (!calValue.trim()) return '';
      const d = new Decimal(calValue.trim());
      if (!d.isFinite() || d.lte(0)) return '';
      return (calUnit === 'kg' ? d.times(1000) : d).toString();
    } catch {
      return '';
    }
  }, [calValue, calUnit]);

  const hasWeightInput =
    method === 'direct'
      ? grossWeight.trim() !== ''
      : beforeWeight.trim() !== '' && afterWeight.trim() !== '';

  const outcome = useMemo(() => {
    if (!gramsPerFoot || !hasWeightInput) return null;
    return calculateCopperLength({
      method,
      unit,
      gramsPerFoot,
      grossWeight,
      tareWeight,
      beforeWeight,
      afterWeight,
      displayPrecision: 2,
    });
  }, [gramsPerFoot, hasWeightInput, method, unit, grossWeight, tareWeight, beforeWeight, afterWeight]);

  function handleReset() {
    setCalValue('');
    setGrossWeight('');
    setTareWeight('');
    setBeforeWeight('');
    setAfterWeight('');
  }

  return (
    <Card>
      <CardHeader className="border-b border-[#E7E2DA]">
        <div className="flex items-center gap-2.5">
          <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-[#FDF3ED] text-[#B85D32] border border-[#F2D5C4]">
            <Scale className="h-4 w-4" />
          </div>
          <div>
            <CardTitle>Quick Material Calculator</CardTitle>
            <CardDescription>
              Enter weight per foot and measured material weight — no login required
            </CardDescription>
          </div>
        </div>
      </CardHeader>

      <CardContent className="p-5 space-y-4">
        {/* Weight per foot input */}
        <div className="space-y-1.5">
          <div className="flex items-center justify-between">
            <label className="text-xs font-semibold text-slate-700">
              Weight per Foot ({calUnit}/ft) *
            </label>
            <div className="grid grid-cols-2 rounded-lg bg-[#F3EFE9] p-0.5 border border-[#E7E2DA]">
              {(['g', 'kg'] as const).map((u) => (
                <button
                  key={u}
                  type="button"
                  onClick={() => setCalUnit(u)}
                  className={cn(
                    'px-2.5 py-1 rounded-md text-[11px] font-bold cursor-pointer transition-colors',
                    calUnit === u ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600'
                  )}
                >
                  {u}/ft
                </button>
              ))}
            </div>
          </div>
          <Input
            type="number"
            step="any"
            min="0"
            inputMode="decimal"
            placeholder={calUnit === 'g' ? 'Enter grams per foot' : 'Enter kg per foot'}
            value={calValue}
            onChange={(e) => setCalValue(e.target.value)}
            className="font-mono text-base font-semibold"
          />
        </div>

        {/* Method & Scale Unit */}
        <div className="grid grid-cols-2 gap-3">
          <div className="space-y-1">
            <span className="block text-[11px] font-bold uppercase tracking-wider text-slate-500">
              Method
            </span>
            <div className="grid grid-cols-2 rounded-xl bg-[#F3EFE9] p-1 border border-[#E7E2DA]">
              {(
                [
                  { id: 'direct', label: 'Direct' },
                  { id: 'before_after', label: 'Before/After' },
                ] as const
              ).map((m) => (
                <button
                  key={m.id}
                  type="button"
                  onClick={() => setMethod(m.id)}
                  className={cn(
                    'rounded-lg py-1.5 text-xs font-semibold cursor-pointer',
                    method === m.id ? 'bg-white shadow-xs text-slate-900' : 'text-slate-600'
                  )}
                >
                  {m.label}
                </button>
              ))}
            </div>
          </div>

          <div className="space-y-1">
            <span className="block text-[11px] font-bold uppercase tracking-wider text-slate-500">
              Scale Unit
            </span>
            <div className="grid grid-cols-2 rounded-xl bg-[#F3EFE9] p-1 border border-[#E7E2DA]">
              {(
                [
                  { id: 'g', label: 'Grams (g)' },
                  { id: 'kg', label: 'Kg' },
                ] as const
              ).map((u) => (
                <button
                  key={u.id}
                  type="button"
                  onClick={() => setUnit(u.id)}
                  className={cn(
                    'rounded-lg py-1.5 text-xs font-semibold cursor-pointer',
                    unit === u.id ? 'bg-white shadow-xs text-slate-900' : 'text-slate-600'
                  )}
                >
                  {u.label}
                </button>
              ))}
            </div>
          </div>
        </div>

        {/* Weight inputs */}
        <AnimatePresence mode="wait">
          {method === 'direct' ? (
            <motion.div
              key="pub-direct"
              initial={{ opacity: 0, y: 4 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -4 }}
              transition={{ duration: 0.14 }}
              className="grid grid-cols-2 gap-3"
            >
              <div className="space-y-1">
                <label className="text-xs font-semibold text-slate-700">
                  Measured Weight ({unit})
                </label>
                <Input
                  type="number"
                  step="any"
                  min="0"
                  inputMode="decimal"
                  placeholder="Enter weight"
                  value={grossWeight}
                  onChange={(e) => setGrossWeight(e.target.value)}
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
                  inputMode="decimal"
                  placeholder="0"
                  value={tareWeight}
                  onChange={(e) => setTareWeight(e.target.value)}
                  className="font-mono"
                />
              </div>
            </motion.div>
          ) : (
            <motion.div
              key="pub-ba"
              initial={{ opacity: 0, y: 4 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -4 }}
              transition={{ duration: 0.14 }}
              className="grid grid-cols-2 gap-3"
            >
              <div className="space-y-1">
                <label className="text-xs font-semibold text-slate-700">
                  Before ({unit})
                </label>
                <Input
                  type="number"
                  step="any"
                  min="0"
                  inputMode="decimal"
                  placeholder="Before weight"
                  value={beforeWeight}
                  onChange={(e) => setBeforeWeight(e.target.value)}
                  className="font-mono font-semibold"
                />
              </div>
              <div className="space-y-1">
                <label className="text-xs font-semibold text-slate-700">
                  After ({unit})
                </label>
                <Input
                  type="number"
                  step="any"
                  min="0"
                  inputMode="decimal"
                  placeholder="After weight"
                  value={afterWeight}
                  onChange={(e) => setAfterWeight(e.target.value)}
                  className="font-mono font-semibold"
                />
              </div>
            </motion.div>
          )}
        </AnimatePresence>

        {/* Result Box */}
        <div className="rounded-2xl bg-[#0F172A] text-white p-4 space-y-2">
          <div className="flex items-center justify-between text-[11px] uppercase tracking-wider text-[#E38B5B] font-bold">
            <span className="flex items-center gap-1.5">
              <Ruler className="h-3.5 w-3.5" />
              Calculated Length
            </span>
            <button
              type="button"
              onClick={handleReset}
              className="text-slate-400 hover:text-white flex items-center gap-1 cursor-pointer normal-case font-semibold"
            >
              <RotateCcw className="h-3 w-3" />
              Reset
            </button>
          </div>

          {outcome && !outcome.ok ? (
            <div className="text-xs text-red-300 flex items-center gap-2 py-2">
              <AlertCircle className="h-4 w-4 shrink-0" />
              <span>{outcome.error}</span>
            </div>
          ) : outcome && outcome.ok ? (
            <div className="flex items-end justify-between gap-4 pt-1">
              <div>
                <div className="flex items-baseline gap-1.5">
                  <AnimatedNumber
                    value={Number(outcome.data.calculatedLengthFt)}
                    decimals={2}
                    className="font-mono text-3xl font-bold text-white tabular-nums"
                  />
                  <span className="text-sm font-semibold text-[#E38B5B]">ft</span>
                </div>
                <p className="font-mono text-xs text-slate-300 mt-0.5">
                  ≈ {outcome.data.feetInches.formatted}
                </p>
              </div>
              <div className="text-right font-mono text-xs text-slate-300">
                <p>
                  Net:{' '}
                  <strong className="text-white">
                    {Number(outcome.data.netWeightG).toFixed(1)} g
                  </strong>
                </p>
                <p className="text-[11px] text-slate-400">
                  ({Number(outcome.data.gramsPerFoot).toFixed(2)} g/ft)
                </p>
              </div>
            </div>
          ) : (
            <p className="font-mono text-2xl font-bold text-slate-600 py-1">
              0.00 <span className="text-sm">ft</span>
            </p>
          )}
        </div>
      </CardContent>
    </Card>
  );
}
