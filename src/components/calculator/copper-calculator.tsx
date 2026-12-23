'use client';

import { useMemo, useState } from 'react';
import { useRouter } from 'next/navigation';
import Decimal from 'decimal.js';
import { motion, AnimatePresence } from 'framer-motion';
import {
  Scale,
  RotateCcw,
  ArrowRight,
  ArrowLeftRight,
  Info,
  AlertCircle,
  CheckCircle2,
  Ruler,
  Plus,
  X,
} from 'lucide-react';
import {
  calculateCopperLength,
  calculateCopperWeight,
  calculateSampleGramsPerFoot,
  type CalculationDirection,
  type MeasurementMethod,
  type WeightUnit,
} from '@/lib/calc/copper';
import {
  createCalibrationRevisionAction,
  createPipeSpecificationAction,
} from '@/lib/actions/pipes';
import { isSupabaseConfigured } from '@/lib/supabase/client';
import type { PipeWithActiveCalibration } from '@/lib/supabase/types';
import {
  Card,
  CardContent,
  CardHeader,
  CardTitle,
  CardDescription,
} from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input, Select } from '@/components/ui/input';
import { ComboSuggestInput } from '@/components/ui/combo-suggest-input';
import { Badge } from '@/components/ui/badge';
import { AnimatedNumber } from '@/components/ui/animated-number';
import { cn } from '@/lib/utils/cn';

interface CopperCalculatorProps {
  pipes: PipeWithActiveCalibration[];
  defaultPrecision?: number;
  canIssue?: boolean;
  canManagePipes?: boolean;
  compact?: boolean;
}

export function CopperCalculator({
  pipes,
  defaultPrecision = 2,
  canIssue = true,
  canManagePipes = true,
  compact = false,
}: CopperCalculatorProps) {
  const router = useRouter();
  const supabaseReady = isSupabaseConfigured();

  const [pipeList, setPipeList] = useState<PipeWithActiveCalibration[]>(pipes);

  const activePipes = useMemo(
    () => pipeList.filter((p) => p.status === 'active'),
    [pipeList]
  );

  const [selectedPipeId, setSelectedPipeId] = useState<string>(
    activePipes[0]?.id || ''
  );
  const [direction, setDirection] =
    useState<CalculationDirection>('weight_to_length');
  const [method, setMethod] = useState<MeasurementMethod>('direct');
  const [unit, setUnit] = useState<WeightUnit>('g');
  const [precision, setPrecision] = useState<number>(defaultPrecision);

  const [grossWeight, setGrossWeight] = useState('');
  const [tareWeight, setTareWeight] = useState('');
  const [beforeWeight, setBeforeWeight] = useState('');
  const [afterWeight, setAfterWeight] = useState('');
  const [lengthFt, setLengthFt] = useState('');
  const [primaryInput, setPrimaryInput] = useState<'weight' | 'length'>('weight');

  // Add Pipe Model Modal state
  const [addModalOpen, setAddModalOpen] = useState(false);
  const [newPipeCode, setNewPipeCode] = useState('');
  const [newPipeName, setNewPipeName] = useState('');
  const [newMaterialType, setNewMaterialType] = useState('');
  const [newPackageName, setNewPackageName] = useState('');
  const [newInitialWeight, setNewInitialWeight] = useState('');
  const [newInitialLengthFt, setNewInitialLengthFt] = useState('');
  const [calInputMode, setCalInputMode] = useState<'direct' | 'sample'>('direct');
  const [calUnit, setCalUnit] = useState<'g' | 'kg'>('g');
  const [calValue, setCalValue] = useState('');
  const [sampleWeight, setSampleWeight] = useState('');
  const [sampleLengthFt, setSampleLengthFt] = useState('');
  const [pipeSaving, setPipeSaving] = useState(false);
  const [pipeError, setPipeError] = useState<string | null>(null);
  const [pipeSuccess, setPipeSuccess] = useState<string | null>(null);

  const selectedPipe = useMemo(
    () => activePipes.find((p) => p.id === selectedPipeId) || null,
    [activePipes, selectedPipeId]
  );

  const activeCalibration = selectedPipe?.active_calibration || null;

  const computedNewGPerFt = useMemo(() => {
    try {
      if (calInputMode === 'direct') {
        if (!calValue.trim()) return null;
        const d = new Decimal(calValue.trim());
        if (!d.isFinite() || d.lte(0)) return null;
        const inGrams = calUnit === 'kg' ? d.times(1000) : d;
        return inGrams.toDecimalPlaces(4, Decimal.ROUND_HALF_UP).toFixed(4);
      } else {
        if (!sampleWeight.trim() || !sampleLengthFt.trim()) return null;
        const w = new Decimal(sampleWeight.trim());
        if (!w.isFinite() || w.lte(0)) return null;
        const wGrams = calUnit === 'kg' ? w.times(1000) : w;
        const res = calculateSampleGramsPerFoot(wGrams.toString(), sampleLengthFt.trim());
        return res.ok ? res.gramsPerFoot : null;
      }
    } catch {
      return null;
    }
  }, [calInputMode, calUnit, calValue, sampleWeight, sampleLengthFt]);

  const hasAnyInput =
    direction === 'length_to_weight'
      ? lengthFt.trim() !== ''
      : method === 'direct'
        ? grossWeight.trim() !== ''
        : beforeWeight.trim() !== '' && afterWeight.trim() !== '';

  const outcome = useMemo(() => {
    if (direction !== 'weight_to_length' || !activeCalibration || !hasAnyInput) {
      return null;
    }
    if (method === 'direct' && primaryInput === 'length' && lengthFt.trim()) {
      const wRes = calculateCopperWeight({
        gramsPerFoot: activeCalibration.grams_per_foot,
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
    return calculateCopperLength({
      method,
      unit,
      gramsPerFoot: activeCalibration.grams_per_foot,
      grossWeight,
      tareWeight,
      beforeWeight,
      afterWeight,
      displayPrecision: precision,
    });
  }, [
    direction,
    activeCalibration,
    hasAnyInput,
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

  const weightOutcome = useMemo(() => {
    if (direction !== 'length_to_weight' || !activeCalibration || !hasAnyInput) {
      return null;
    }
    return calculateCopperWeight({
      gramsPerFoot: activeCalibration.grams_per_foot,
      lengthFt,
      displayPrecision: precision,
    });
  }, [direction, activeCalibration, hasAnyInput, lengthFt, precision]);

  const canContinueToIssue =
    direction === 'weight_to_length'
      ? Boolean(outcome && outcome.ok)
      : Boolean(weightOutcome && weightOutcome.ok);

  function handleReset() {
    setGrossWeight('');
    setTareWeight('');
    setBeforeWeight('');
    setAfterWeight('');
    setLengthFt('');
  }

  function handleDirectWeightChange(val: string) {
    setPrimaryInput('weight');
    setGrossWeight(val);
    if (!activeCalibration || !val.trim()) {
      if (!val.trim()) setLengthFt('');
      return;
    }
    try {
      const grossRaw = new Decimal(val.trim());
      const tareRaw = tareWeight.trim() ? new Decimal(tareWeight.trim()) : new Decimal(0);
      const cal = new Decimal(activeCalibration.grams_per_foot);
      if (grossRaw.isFinite() && tareRaw.isFinite() && cal.gt(0)) {
        const netG = (unit === 'kg' ? grossRaw.minus(tareRaw).times(1000) : grossRaw.minus(tareRaw));
        if (netG.gt(0)) {
          setLengthFt(netG.div(cal).toDecimalPlaces(precision, Decimal.ROUND_HALF_UP).toString());
        } else {
          setLengthFt('');
        }
      }
    } catch {
      // ignore partial input
    }
  }

  function handleDirectLengthChange(val: string) {
    setPrimaryInput('length');
    setLengthFt(val);
    if (!activeCalibration || !val.trim()) {
      if (!val.trim()) setGrossWeight('');
      return;
    }
    try {
      const len = new Decimal(val.trim());
      const tareRaw = tareWeight.trim() ? new Decimal(tareWeight.trim()) : new Decimal(0);
      const cal = new Decimal(activeCalibration.grams_per_foot);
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
      // ignore partial input
    }
  }

  function handleNewInitialWeightChange(val: string) {
    setNewInitialWeight(val);
    if (!computedNewGPerFt || !val.trim()) {
      if (!val.trim()) setNewInitialLengthFt('');
      return;
    }
    try {
      const w = new Decimal(val.trim());
      const wG = calUnit === 'kg' ? w.times(1000) : w;
      const cal = new Decimal(computedNewGPerFt);
      if (wG.isFinite() && wG.gte(0) && cal.gt(0)) {
        setNewInitialLengthFt(wG.div(cal).toDecimalPlaces(2, Decimal.ROUND_HALF_UP).toString());
      }
    } catch {
      // ignore partial input
    }
  }

  function handleNewInitialLengthChange(val: string) {
    setNewInitialLengthFt(val);
    if (!computedNewGPerFt || !val.trim()) {
      if (!val.trim()) setNewInitialWeight('');
      return;
    }
    try {
      const l = new Decimal(val.trim());
      const cal = new Decimal(computedNewGPerFt);
      if (l.isFinite() && l.gte(0) && cal.gt(0)) {
        const wG = l.times(cal);
        const wInUnit = calUnit === 'kg' ? wG.div(1000) : wG;
        setNewInitialWeight(
          wInUnit.toDecimalPlaces(calUnit === 'kg' ? 3 : 2, Decimal.ROUND_HALF_UP).toString()
        );
      }
    } catch {
      // ignore partial input
    }
  }

  function handleContinueToIssue() {
    if (!selectedPipe) return;
    if (direction === 'weight_to_length') {
      if (!outcome || !outcome.ok) return;
      const params = new URLSearchParams({
        type: 'issue',
        pipeId: selectedPipe.id,
        method,
        unit,
      });
      if (method === 'direct') {
        params.set('gross', grossWeight);
        if (tareWeight) params.set('tare', tareWeight);
      } else {
        params.set('before', beforeWeight);
        params.set('after', afterWeight);
      }
      router.push(`/transactions?${params.toString()}`);
      return;
    }

    if (!weightOutcome || !weightOutcome.ok) return;
    const params = new URLSearchParams({
      type: 'issue',
      pipeId: selectedPipe.id,
      method: 'direct',
      unit,
      gross:
        unit === 'kg'
          ? weightOutcome.data.netWeightKg
          : weightOutcome.data.netWeightG,
    });
    router.push(`/transactions?${params.toString()}`);
  }

  async function savePipeModel(keepOpenForAnother: boolean) {
    setPipeError(null);
    setPipeSuccess(null);

    if (!newPipeCode.trim() || !newPipeName.trim()) {
      setPipeError('Pipe code and pipe model name are required.');
      return;
    }
    if (!computedNewGPerFt) {
      setPipeError('Please enter a valid positive g/ft or kg/ft value.');
      return;
    }

    setPipeSaving(true);

    const initWeightG = newInitialWeight.trim()
      ? calUnit === 'kg'
        ? new Decimal(newInitialWeight.trim()).times(1000).toString()
        : newInitialWeight.trim()
      : undefined;
    const initLenFt = newInitialLengthFt.trim() || undefined;

    if (supabaseReady) {
      const pipeRes = await createPipeSpecificationAction({
        pipe_code: newPipeCode.trim(),
        pipe_name: newPipeName.trim(),
        material_type: newMaterialType.trim() || undefined,
        package_name: newPackageName.trim() || undefined,
        initial_weight_g: initWeightG,
        initial_length_ft: initLenFt,
        status: 'active',
      });
      if (!pipeRes.ok) {
        setPipeSaving(false);
        setPipeError(pipeRes.error);
        return;
      }

      const calRes = await createCalibrationRevisionAction({
        pipe_specification_id: pipeRes.data.id,
        calibration_method: calInputMode === 'direct' ? 'manual' : 'sample',
        grams_per_foot: calInputMode === 'direct' ? computedNewGPerFt : undefined,
        sample_weight_g:
          calInputMode === 'sample'
            ? (calUnit === 'kg'
                ? new Decimal(sampleWeight).times(1000).toString()
                : sampleWeight)
            : undefined,
        sample_length_ft: calInputMode === 'sample' ? sampleLengthFt : undefined,
        notes: `Entered in ${calUnit}/ft`,
        activate: true,
      });

      setPipeSaving(false);
      if (!calRes.ok) {
        setPipeError(calRes.error);
        return;
      }

      const newEntry: PipeWithActiveCalibration = {
        ...pipeRes.data,
        active_calibration: calRes.data,
        used_weight_g: '0.0000',
        used_length_ft: '0.0000',
        remaining_weight_g: pipeRes.data.initial_weight_g,
        remaining_length_ft: pipeRes.data.initial_length_ft,
      };
      setPipeList((prev) => [...prev, newEntry]);
      setSelectedPipeId(newEntry.id);
    } else {
      // Session preview mode when Supabase is not yet connected
      const now = new Date().toISOString();
      const tempPipeId = crypto.randomUUID();
      const newEntry: PipeWithActiveCalibration = {
        id: tempPipeId,
        pipe_code: newPipeCode.trim().toUpperCase(),
        pipe_name: newPipeName.trim(),
        package_name: newPackageName.trim() || null,
        initial_weight_g: initWeightG || null,
        initial_length_ft: initLenFt || null,
        outside_diameter_mm: null,
        wall_thickness_mm: null,
        material_type: newMaterialType.trim() || null,
        material_grade: null,
        status: 'active',
        notes: 'Session preview',
        created_by: null,
        created_at: now,
        updated_at: now,
        used_weight_g: '0.0000',
        used_length_ft: '0.0000',
        remaining_weight_g: initWeightG || null,
        remaining_length_ft: initLenFt || null,
        active_calibration: {
          id: crypto.randomUUID(),
          pipe_specification_id: tempPipeId,
          revision_number: 1,
          grams_per_foot: computedNewGPerFt,
          sample_weight_g: null,
          sample_length_ft: null,
          calibration_method: calInputMode === 'direct' ? 'manual' : 'sample',
          calibration_date: now,
          is_active: true,
          notes: `Entered in ${calUnit}/ft`,
          created_by: null,
          created_at: now,
        },
      };
      setPipeSaving(false);
      setPipeList((prev) => [...prev, newEntry]);
      setSelectedPipeId(newEntry.id);
    }

    const addedLabel = `${newPipeCode.trim().toUpperCase()} (${Number(computedNewGPerFt).toFixed(2)} g/ft)`;
    setNewPipeCode('');
    setNewPipeName('');
    setNewMaterialType('');
    setNewPackageName('');
    setNewInitialWeight('');
    setNewInitialLengthFt('');
    setCalValue('');
    setSampleWeight('');
    setSampleLengthFt('');

    if (keepOpenForAnother) {
      setPipeSuccess(`Added ${addedLabel}. Add your next pipe model below.`);
    } else {
      setAddModalOpen(false);
    }
  }

  return (
    <>
      <Card className="overflow-hidden">
        <CardHeader className="border-b border-[#E7E2DA] bg-gradient-to-r from-white to-[#FAF8F5]">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-3">
              <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-[#FDF3ED] text-[#B85D32] border border-[#F2D5C4]">
                <Scale className="h-5 w-5" />
              </div>
              <div>
                <CardTitle>Material Calculator</CardTitle>
                <CardDescription>
                  Calculate length from weight or weight from length for any calibrated material model
                </CardDescription>
              </div>
            </div>

            <div className="flex items-center gap-2">
              <span className="text-xs font-medium text-slate-500">Decimals:</span>
              <Select
                aria-label="Display precision"
                value={precision}
                onChange={(e) => setPrecision(Number(e.target.value))}
                className="h-8 w-20 text-xs"
              >
                <option value={1}>1 dp</option>
                <option value={2}>2 dp</option>
                <option value={3}>3 dp</option>
                <option value={4}>4 dp</option>
              </Select>
            </div>
          </div>
        </CardHeader>

        <CardContent className="p-5 sm:p-6">
          <div className={cn('grid gap-6', compact ? 'lg:grid-cols-12' : 'lg:grid-cols-12')}>
            {/* Left: Inputs */}
            <div className="lg:col-span-7 space-y-5">
              {/* Pipe Selector + Add Pipe Models */}
              <div className="space-y-2">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <label
                    htmlFor="calc-pipe-select"
                    className="text-xs font-bold uppercase tracking-wider text-slate-600"
                  >
                    1. Material Model ({activePipes.length} available)
                  </label>

                  <div className="flex items-center gap-2">
                    {activeCalibration ? (
                      <Badge variant="copper">
                        Rev #{activeCalibration.revision_number} ·{' '}
                        <span className="font-mono">
                          {Number(activeCalibration.grams_per_foot).toFixed(2)} g/ft
                        </span>{' '}
                        ({(Number(activeCalibration.grams_per_foot) / 1000).toFixed(4)} kg/ft)
                      </Badge>
                    ) : selectedPipe ? (
                      <Badge variant="danger">No Active Calibration</Badge>
                    ) : null}

                    {canManagePipes && (
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        onClick={() => {
                          setPipeError(null);
                          setPipeSuccess(null);
                          setAddModalOpen(true);
                        }}
                        className="h-7 px-2.5 text-xs border-[#B85D32]/40 text-[#9F4D27] hover:bg-[#FDF3ED]"
                      >
                        <Plus className="h-3.5 w-3.5" />
                        Add Material Models
                      </Button>
                    )}
                  </div>
                </div>

                {activePipes.length === 0 ? (
                  <div className="rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900 flex flex-wrap items-center justify-between gap-3">
                    <div className="flex items-start gap-2.5">
                      <AlertCircle className="h-4 w-4 mt-0.5 shrink-0 text-amber-700" />
                      <span>
                        No material models added yet. Add your material models with{' '}
                        <strong>g/ft</strong> or <strong>kg/ft</strong> to start calculating.
                      </span>
                    </div>
                    {canManagePipes && (
                      <Button
                        type="button"
                        size="sm"
                        onClick={() => setAddModalOpen(true)}
                      >
                        <Plus className="h-4 w-4" />
                        Add Material Models
                      </Button>
                    )}
                  </div>
                ) : (
                  <Select
                    id="calc-pipe-select"
                    value={selectedPipeId}
                    onChange={(e) => setSelectedPipeId(e.target.value)}
                  >
                    {activePipes.map((pipe) => (
                      <option key={pipe.id} value={pipe.id}>
                        {pipe.pipe_code} — {pipe.pipe_name}
                        {pipe.package_name ? ` [${pipe.package_name}]` : ''}
                        {pipe.active_calibration
                          ? ` (${Number(pipe.active_calibration.grams_per_foot).toFixed(2)} g/ft · ${(
                              Number(pipe.active_calibration.grams_per_foot) / 1000
                            ).toFixed(3)} kg/ft)`
                          : ' (Uncalibrated)'}
                      </option>
                    ))}
                  </Select>
                )}

                {selectedPipe &&
                  (selectedPipe.package_name ||
                    selectedPipe.remaining_weight_g != null ||
                    selectedPipe.remaining_length_ft != null) && (
                    <div className="flex flex-wrap items-center gap-2 text-xs font-mono pt-1">
                      {selectedPipe.package_name && (
                        <Badge variant="default">Pkg: {selectedPipe.package_name}</Badge>
                      )}
                      {(selectedPipe.remaining_length_ft != null ||
                        selectedPipe.remaining_weight_g != null) && (
                        <span className="rounded-lg bg-emerald-50 border border-emerald-200 px-2.5 py-1 text-emerald-800">
                          Remaining Stock:{' '}
                          <strong>
                            {selectedPipe.remaining_length_ft != null
                              ? `${Number(selectedPipe.remaining_length_ft).toFixed(2)} ft`
                              : '—'}
                          </strong>
                          {' / '}
                          <strong>
                            {selectedPipe.remaining_weight_g != null
                              ? `${Number(selectedPipe.remaining_weight_g).toFixed(1)} g`
                              : '—'}
                          </strong>
                        </span>
                      )}
                    </div>
                  )}
              </div>

              {/* Calculation Direction Switcher */}
              <div className="space-y-2">
                <span className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-slate-600">
                  <ArrowLeftRight className="h-3.5 w-3.5 text-[#B85D32]" />
                  2. Calculation Mode
                </span>
                <div className="grid grid-cols-2 rounded-xl bg-[#F3EFE9] p-1 border border-[#E7E2DA]">
                  {(
                    [
                      { id: 'weight_to_length', label: 'Weight → Length' },
                      { id: 'length_to_weight', label: 'Length → Weight' },
                    ] as const
                  ).map((item) => (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => setDirection(item.id)}
                      className={cn(
                        'relative rounded-lg py-2 text-xs font-semibold transition-colors cursor-pointer',
                        direction === item.id
                          ? 'text-slate-900'
                          : 'text-slate-600 hover:text-slate-900'
                      )}
                    >
                      {direction === item.id && (
                        <motion.span
                          layoutId="calc-direction-pill"
                          transition={{ type: 'spring', stiffness: 450, damping: 35 }}
                          className="absolute inset-0 rounded-lg bg-white shadow-xs"
                        />
                      )}
                      <span className="relative z-10">{item.label}</span>
                    </button>
                  ))}
                </div>
              </div>

              {/* Method & Unit Switchers */}
              <div className={cn('grid gap-4', direction === 'weight_to_length' ? 'sm:grid-cols-2' : 'grid-cols-1')}>
                {direction === 'weight_to_length' && (
                  <div className="space-y-2">
                    <span className="block text-xs font-bold uppercase tracking-wider text-slate-600">
                      3. Weighing Method
                    </span>
                    <div className="grid grid-cols-2 rounded-xl bg-[#F3EFE9] p-1 border border-[#E7E2DA]">
                      {(
                        [
                          { id: 'direct', label: 'Direct Weight' },
                          { id: 'before_after', label: 'Before / After' },
                        ] as const
                      ).map((item) => (
                        <button
                          key={item.id}
                          type="button"
                          onClick={() => setMethod(item.id)}
                          className={cn(
                            'relative rounded-lg py-2 text-xs font-semibold transition-colors cursor-pointer',
                            method === item.id
                              ? 'text-slate-900'
                              : 'text-slate-600 hover:text-slate-900'
                          )}
                        >
                          {method === item.id && (
                            <motion.span
                              layoutId="calc-method-pill"
                              transition={{ type: 'spring', stiffness: 450, damping: 35 }}
                              className="absolute inset-0 rounded-lg bg-white shadow-xs"
                            />
                          )}
                          <span className="relative z-10">{item.label}</span>
                        </button>
                      ))}
                    </div>
                  </div>
                )}

                <div className="space-y-2">
                  <span className="block text-xs font-bold uppercase tracking-wider text-slate-600">
                    {direction === 'weight_to_length' ? '4. Scale Unit' : '3. Output Weight Unit'}
                  </span>
                  <div className="grid grid-cols-2 rounded-xl bg-[#F3EFE9] p-1 border border-[#E7E2DA]">
                    {(
                      [
                        { id: 'g', label: 'Grams (g)' },
                        { id: 'kg', label: 'Kilograms (kg)' },
                      ] as const
                    ).map((item) => (
                      <button
                        key={item.id}
                        type="button"
                        onClick={() => setUnit(item.id)}
                        className={cn(
                          'relative rounded-lg py-2 text-xs font-semibold transition-colors cursor-pointer',
                          unit === item.id
                            ? 'text-slate-900'
                            : 'text-slate-600 hover:text-slate-900'
                        )}
                      >
                        {unit === item.id && (
                          <motion.span
                            layoutId="calc-unit-pill"
                            transition={{ type: 'spring', stiffness: 450, damping: 35 }}
                            className="absolute inset-0 rounded-lg bg-white shadow-xs"
                          />
                        )}
                        <span className="relative z-10">{item.label}</span>
                      </button>
                    ))}
                  </div>
                </div>
              </div>

              {/* Weight or Length Inputs */}
              <AnimatePresence mode="wait">
                {direction === 'length_to_weight' ? (
                  <motion.div
                    key="length-to-weight-input"
                    initial={{ opacity: 0, y: 6 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0, y: -6 }}
                    transition={{ duration: 0.16 }}
                    className="space-y-1.5"
                  >
                    <label
                      htmlFor="length-ft-input"
                      className="text-xs font-semibold text-slate-700"
                    >
                      Material Length (ft)
                    </label>
                    <Input
                      id="length-ft-input"
                      type="number"
                      step="any"
                      min="0"
                      inputMode="decimal"
                      placeholder="e.g. 25"
                      value={lengthFt}
                      onChange={(e) => setLengthFt(e.target.value)}
                      className="font-mono text-base font-semibold"
                    />
                  </motion.div>
                ) : method === 'direct' ? (
                  <motion.div
                    key="direct-inputs"
                    initial={{ opacity: 0, y: 6 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0, y: -6 }}
                    transition={{ duration: 0.16 }}
                    className="space-y-3"
                  >
                    <div className="grid sm:grid-cols-2 gap-4">
                      <div className="space-y-1.5">
                        <label
                          htmlFor="gross-weight-input"
                          className="text-xs font-semibold text-slate-700"
                        >
                          Measured Gross Weight ({unit})
                        </label>
                        <Input
                          id="gross-weight-input"
                          type="number"
                          step="any"
                          min="0"
                          inputMode="decimal"
                          placeholder={unit === 'g' ? 'e.g. 2500' : 'e.g. 2.50'}
                          value={grossWeight}
                          onChange={(e) => handleDirectWeightChange(e.target.value)}
                          className="font-mono text-base font-semibold"
                        />
                      </div>
                      <div className="space-y-1.5">
                        <label
                          htmlFor="direct-length-ft-input"
                          className="text-xs font-semibold text-slate-700"
                        >
                          Length (ft) — Auto-calculates Weight
                        </label>
                        <Input
                          id="direct-length-ft-input"
                          type="number"
                          step="any"
                          min="0"
                          inputMode="decimal"
                          placeholder="e.g. 25"
                          value={lengthFt}
                          onChange={(e) => handleDirectLengthChange(e.target.value)}
                          className="font-mono text-base font-semibold"
                        />
                      </div>
                    </div>
                    <div className="space-y-1.5">
                      <label
                        htmlFor="tare-weight-input"
                        className="text-xs font-semibold text-slate-700"
                      >
                        Tare Weight ({unit}) — Optional
                      </label>
                      <Input
                        id="tare-weight-input"
                        type="number"
                        step="any"
                        min="0"
                        inputMode="decimal"
                        placeholder="0"
                        value={tareWeight}
                        onChange={(e) => setTareWeight(e.target.value)}
                        className="font-mono text-base"
                      />
                    </div>
                  </motion.div>
                ) : (
                  <motion.div
                    key="before-after-inputs"
                    initial={{ opacity: 0, y: 6 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0, y: -6 }}
                    transition={{ duration: 0.16 }}
                    className="space-y-3"
                  >
                    <div className="grid sm:grid-cols-2 gap-4">
                      <div className="space-y-1.5">
                        <label
                          htmlFor="before-weight-input"
                          className="text-xs font-semibold text-slate-700"
                        >
                          Before Roll Weight ({unit})
                        </label>
                        <Input
                          id="before-weight-input"
                          type="number"
                          step="any"
                          min="0"
                          inputMode="decimal"
                          placeholder={unit === 'g' ? 'e.g. 12450' : 'e.g. 12.45'}
                          value={beforeWeight}
                          onChange={(e) => setBeforeWeight(e.target.value)}
                          className="font-mono text-base font-semibold"
                        />
                      </div>
                      <div className="space-y-1.5">
                        <label
                          htmlFor="after-weight-input"
                          className="text-xs font-semibold text-slate-700"
                        >
                          After Roll Weight ({unit})
                        </label>
                        <Input
                          id="after-weight-input"
                          type="number"
                          step="any"
                          min="0"
                          inputMode="decimal"
                          placeholder={unit === 'g' ? 'e.g. 10950' : 'e.g. 10.95'}
                          value={afterWeight}
                          onChange={(e) => setAfterWeight(e.target.value)}
                          className="font-mono text-base font-semibold"
                        />
                      </div>
                    </div>
                    <div className="rounded-xl bg-slate-50 border border-slate-200 px-3.5 py-2.5 text-xs text-slate-600 flex items-start gap-2">
                      <Info className="h-4 w-4 text-[#B85D32] shrink-0 mt-0.5" />
                      <span>
                        <strong>Same-spool rule:</strong> Before/after weighing is valid only
                        when the exact same spool/core and all non-copper components remain
                        unchanged between both readings.
                      </span>
                    </div>
                  </motion.div>
                )}
              </AnimatePresence>

              <div className="flex flex-wrap items-center gap-3 pt-1">
                <Button
                  type="button"
                  variant="secondary"
                  onClick={handleReset}
                  disabled={!hasAnyInput && !tareWeight}
                >
                  <RotateCcw className="h-4 w-4" />
                  Clear / Reset
                </Button>
                {canIssue && (
                  <Button
                    type="button"
                    variant="primary"
                    disabled={!canContinueToIssue}
                    onClick={handleContinueToIssue}
                  >
                    Continue to Save Issue
                    <ArrowRight className="h-4 w-4" />
                  </Button>
                )}
              </div>
            </div>

            {/* Right: Live Result Panel */}
            <div className="lg:col-span-5">
              <div className="h-full rounded-2xl border border-[#E7E2DA] bg-[#0F172A] text-white p-5 sm:p-6 flex flex-col justify-between shadow-lg">
                <div>
                  <div className="flex items-center justify-between gap-2 pb-4 border-b border-white/10">
                    <span className="text-xs font-bold uppercase tracking-widest text-[#E38B5B] flex items-center gap-1.5">
                      {direction === 'weight_to_length' ? (
                        <Ruler className="h-3.5 w-3.5" />
                      ) : (
                        <Scale className="h-3.5 w-3.5" />
                      )}
                      Calculated Output
                    </span>
                    <span className="text-[11px] font-medium text-slate-400">
                      Calculator-only mode
                    </span>
                  </div>

                  {direction === 'weight_to_length' ? (
                    outcome && !outcome.ok ? (
                      <motion.div
                        initial={{ opacity: 0, scale: 0.98 }}
                        animate={{ opacity: 1, scale: 1 }}
                        className="mt-6 rounded-xl border border-red-400/30 bg-red-500/10 p-4 text-sm text-red-200 flex items-start gap-2.5"
                      >
                        <AlertCircle className="h-4 w-4 shrink-0 mt-0.5 text-red-300" />
                        <span>{outcome.error}</span>
                      </motion.div>
                    ) : outcome && outcome.ok ? (
                      <motion.div
                        initial={{ opacity: 0 }}
                        animate={{ opacity: 1 }}
                        className="mt-5 space-y-5"
                      >
                        <div>
                          <p className="text-xs font-medium text-slate-400">
                            Calculated Copper Length
                          </p>
                          <div className="mt-1 flex items-baseline gap-2">
                            <AnimatedNumber
                              value={Number(outcome.data.calculatedLengthFt)}
                              decimals={precision}
                              className="font-mono text-4xl sm:text-5xl font-bold tracking-tight text-white tabular-nums"
                            />
                            <span className="text-lg font-semibold text-[#E38B5B]">ft</span>
                          </div>
                          <p className="mt-1.5 font-mono text-sm text-slate-300">
                            ≈ {outcome.data.feetInches.formatted}
                          </p>
                        </div>

                        <div className="grid grid-cols-2 gap-3 pt-4 border-t border-white/10 text-xs">
                          <div className="rounded-xl bg-white/5 p-3">
                            <p className="text-slate-400">Net Copper Weight</p>
                            <p className="mt-1 font-mono text-sm font-semibold text-white">
                              {Number(outcome.data.netWeightG).toLocaleString('en-IN', {
                                maximumFractionDigits: 2,
                              })}{' '}
                              g
                            </p>
                            <p className="font-mono text-[11px] text-slate-400">
                              ({Number(outcome.data.netWeightKg).toFixed(4)} kg)
                            </p>
                          </div>
                          <div className="rounded-xl bg-white/5 p-3">
                            <p className="text-slate-400">Calibration Used</p>
                            <p className="mt-1 font-mono text-sm font-semibold text-white">
                              {Number(outcome.data.gramsPerFoot).toFixed(2)} g/ft
                            </p>
                            <p className="text-[11px] text-emerald-300 flex items-center gap-1 mt-0.5">
                              <CheckCircle2 className="h-3 w-3" /> Verified
                            </p>
                          </div>
                        </div>
                      </motion.div>
                    ) : (
                      <div className="py-10 text-center space-y-2">
                        <p className="font-mono text-3xl font-bold text-slate-600 tabular-nums">
                          0.00 <span className="text-base">ft</span>
                        </p>
                        <p className="text-xs text-slate-400 max-w-xs mx-auto">
                          Select a calibrated material model and enter weight readings to see the
                          live calculated length.
                        </p>
                      </div>
                    )
                  ) : weightOutcome && !weightOutcome.ok ? (
                    <motion.div
                      initial={{ opacity: 0, scale: 0.98 }}
                      animate={{ opacity: 1, scale: 1 }}
                      className="mt-6 rounded-xl border border-red-400/30 bg-red-500/10 p-4 text-sm text-red-200 flex items-start gap-2.5"
                    >
                      <AlertCircle className="h-4 w-4 shrink-0 mt-0.5 text-red-300" />
                      <span>{weightOutcome.error}</span>
                    </motion.div>
                  ) : weightOutcome && weightOutcome.ok ? (
                    <motion.div
                      initial={{ opacity: 0 }}
                      animate={{ opacity: 1 }}
                      className="mt-5 space-y-5"
                    >
                      <div>
                        <p className="text-xs font-medium text-slate-400">
                          Calculated Material Weight
                        </p>
                        <div className="mt-1 flex items-baseline gap-2">
                          <AnimatedNumber
                            value={
                              unit === 'kg'
                                ? Number(weightOutcome.data.netWeightKg)
                                : Number(weightOutcome.data.netWeightG)
                            }
                            decimals={unit === 'kg' ? Math.max(precision, 3) : precision}
                            className="font-mono text-4xl sm:text-5xl font-bold tracking-tight text-white tabular-nums"
                          />
                          <span className="text-lg font-semibold text-[#E38B5B]">
                            {unit}
                          </span>
                        </div>
                        <p className="mt-1.5 font-mono text-sm text-slate-300">
                          ≈{' '}
                          {unit === 'kg'
                            ? `${Number(weightOutcome.data.netWeightG).toLocaleString('en-IN', {
                                maximumFractionDigits: 2,
                              })} g`
                            : `${Number(weightOutcome.data.netWeightKg).toFixed(4)} kg`}
                        </p>
                      </div>

                      <div className="grid grid-cols-2 gap-3 pt-4 border-t border-white/10 text-xs">
                        <div className="rounded-xl bg-white/5 p-3">
                          <p className="text-slate-400">Input Length</p>
                          <p className="mt-1 font-mono text-sm font-semibold text-white">
                            {weightOutcome.data.formattedLengthFt} ft
                          </p>
                          <p className="font-mono text-[11px] text-slate-400">
                            ({weightOutcome.data.feetInches.formatted})
                          </p>
                        </div>
                        <div className="rounded-xl bg-white/5 p-3">
                          <p className="text-slate-400">Calibration Used</p>
                          <p className="mt-1 font-mono text-sm font-semibold text-white">
                            {Number(weightOutcome.data.gramsPerFoot).toFixed(2)} g/ft
                          </p>
                          <p className="text-[11px] text-emerald-300 flex items-center gap-1 mt-0.5">
                            <CheckCircle2 className="h-3 w-3" /> Verified
                          </p>
                        </div>
                      </div>
                    </motion.div>
                  ) : (
                    <div className="py-10 text-center space-y-2">
                      <p className="font-mono text-3xl font-bold text-slate-600 tabular-nums">
                        0.00 <span className="text-base">{unit}</span>
                      </p>
                      <p className="text-xs text-slate-400 max-w-xs mx-auto">
                        Select a calibrated material model and enter length in feet to see the
                        live calculated weight.
                      </p>
                    </div>
                  )}
                </div>

                <p className="mt-6 pt-3 border-t border-white/10 text-[11px] leading-relaxed text-slate-400">
                  {direction === 'weight_to_length'
                    ? 'Weight-derived calculated length based on active calibration — not a direct physical tape measurement.'
                    : 'Length-derived calculated weight based on active calibration — actual roll weight may vary slightly by tolerance.'}
                </p>
              </div>
            </div>
          </div>
        </CardContent>
      </Card>

      {/* Add Pipe Models & g/ft or kg/ft Calibration Modal */}
      <AnimatePresence>
        {addModalOpen && (
          <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              onClick={() => setAddModalOpen(false)}
              className="fixed inset-0 bg-slate-900/40 backdrop-blur-xs"
            />
            <motion.div
              initial={{ opacity: 0, scale: 0.96, y: 8 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.96, y: 8 }}
              className="relative z-10 w-full max-w-lg rounded-2xl border border-[#E7E2DA] bg-white p-6 shadow-2xl space-y-4"
            >
              <div className="flex items-center justify-between pb-3 border-b border-[#E7E2DA]">
                <div>
                  <h2 className="text-lg font-bold text-slate-900">
                    Add Material Model &amp; Weight per Foot
                  </h2>
                  <p className="text-xs text-slate-500">
                    {supabaseReady
                      ? 'Saves directly to PostgreSQL database'
                      : 'Local preview mode — connect Supabase in .env.local to persist permanently'}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setAddModalOpen(false)}
                  className="rounded-lg p-1.5 text-slate-500 hover:bg-[#F3EFE9] cursor-pointer"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>

              {pipeSuccess && (
                <div className="rounded-xl border border-emerald-200 bg-emerald-50 p-3 text-xs text-emerald-800 flex items-center gap-2">
                  <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-600" />
                  <span>{pipeSuccess}</span>
                </div>
              )}

              <div className="grid sm:grid-cols-3 gap-3">
                <div className="space-y-1">
                  <label className="text-xs font-semibold text-slate-700">
                    Material Code *
                  </label>
                  <Input
                    placeholder="e.g. MAT-01"
                    value={newPipeCode}
                    onChange={(e) => setNewPipeCode(e.target.value)}
                    className="font-mono uppercase"
                  />
                </div>
                <div className="space-y-1">
                  <label className="text-xs font-semibold text-slate-700">
                    Material Model Name *
                  </label>
                  <ComboSuggestInput
                    placeholder="Enter material name"
                    value={newPipeName}
                    onChange={setNewPipeName}
                    suggestions={[
                      ...pipeList.map((p) => p.pipe_name),
                      '1/4" Soft Copper Coil',
                      '3/8" Soft Copper Coil',
                      '1/2" Soft Copper Coil',
                      '5/8" Soft Copper Coil',
                      '3/4" Hard Copper Pipe',
                      'Armaflex Insulation 1/4"',
                      'PVC Drain Pipe 25mm',
                      '3-Core Copper Cable 2.5 sqmm',
                    ]}
                  />
                </div>
                <div className="space-y-1">
                  <label className="text-xs font-semibold text-slate-700">
                    Type of Material
                  </label>
                  <ComboSuggestInput
                    placeholder="e.g. Copper Pipe, PVC"
                    value={newMaterialType}
                    onChange={setNewMaterialType}
                    suggestions={[
                      ...pipeList.map((p) => p.material_type || ''),
                      'Copper Pipe',
                      'Insulation',
                      'PVC Drain Pipe',
                      'Electrical Cable',
                      'Consumable',
                    ]}
                  />
                </div>
              </div>

              <div className="grid sm:grid-cols-3 gap-3">
                <div className="space-y-1">
                  <label className="text-xs font-semibold text-slate-700">
                    Package Name
                  </label>
                  <Input
                    placeholder="e.g. Roll A / Box 1"
                    value={newPackageName}
                    onChange={(e) => setNewPackageName(e.target.value)}
                  />
                </div>
                <div className="space-y-1">
                  <label className="text-xs font-semibold text-slate-700">
                    Initial Weight ({calUnit})
                  </label>
                  <Input
                    type="number"
                    step="any"
                    min="0"
                    placeholder={calUnit === 'g' ? 'e.g. 5000' : 'e.g. 5'}
                    value={newInitialWeight}
                    onChange={(e) => handleNewInitialWeightChange(e.target.value)}
                    className="font-mono"
                  />
                </div>
                <div className="space-y-1">
                  <label className="text-xs font-semibold text-slate-700">
                    Initial Length (ft)
                  </label>
                  <Input
                    type="number"
                    step="any"
                    min="0"
                    placeholder="e.g. 50"
                    value={newInitialLengthFt}
                    onChange={(e) => handleNewInitialLengthChange(e.target.value)}
                    className="font-mono"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-1">
                  <label className="text-xs font-semibold text-slate-700">
                    Entry Mode
                  </label>
                  <div className="grid grid-cols-2 rounded-xl bg-[#F3EFE9] p-1 border border-[#E7E2DA]">
                    <button
                      type="button"
                      onClick={() => setCalInputMode('direct')}
                      className={cn(
                        'rounded-lg py-1.5 text-xs font-semibold cursor-pointer',
                        calInputMode === 'direct'
                          ? 'bg-white shadow-xs text-slate-900'
                          : 'text-slate-600'
                      )}
                    >
                      Direct / ft
                    </button>
                    <button
                      type="button"
                      onClick={() => setCalInputMode('sample')}
                      className={cn(
                        'rounded-lg py-1.5 text-xs font-semibold cursor-pointer',
                        calInputMode === 'sample'
                          ? 'bg-white shadow-xs text-slate-900'
                          : 'text-slate-600'
                      )}
                    >
                      From Sample
                    </button>
                  </div>
                </div>

                <div className="space-y-1">
                  <label className="text-xs font-semibold text-slate-700">
                    Weight Unit
                  </label>
                  <div className="grid grid-cols-2 rounded-xl bg-[#F3EFE9] p-1 border border-[#E7E2DA]">
                    <button
                      type="button"
                      onClick={() => setCalUnit('g')}
                      className={cn(
                        'rounded-lg py-1.5 text-xs font-semibold cursor-pointer',
                        calUnit === 'g'
                          ? 'bg-white shadow-xs text-slate-900'
                          : 'text-slate-600'
                      )}
                    >
                      Grams (g)
                    </button>
                    <button
                      type="button"
                      onClick={() => setCalUnit('kg')}
                      className={cn(
                        'rounded-lg py-1.5 text-xs font-semibold cursor-pointer',
                        calUnit === 'kg'
                          ? 'bg-white shadow-xs text-slate-900'
                          : 'text-slate-600'
                      )}
                    >
                      Kilograms (kg)
                    </button>
                  </div>
                </div>
              </div>

              {calInputMode === 'direct' ? (
                <div className="space-y-1">
                  <label className="text-xs font-semibold text-slate-700">
                    Verified Weight per Foot ({calUnit}/ft) *
                  </label>
                  <Input
                    type="number"
                    step="any"
                    min="0"
                    placeholder={calUnit === 'g' ? 'e.g. 95' : 'e.g. 0.095'}
                    value={calValue}
                    onChange={(e) => setCalValue(e.target.value)}
                    className="font-mono text-base font-semibold"
                  />
                </div>
              ) : (
                <div className="grid grid-cols-2 gap-3">
                  <div className="space-y-1">
                    <label className="text-xs font-semibold text-slate-700">
                      Sample Weight ({calUnit}) *
                    </label>
                    <Input
                      type="number"
                      step="any"
                      min="0"
                      placeholder={calUnit === 'g' ? 'e.g. 950' : 'e.g. 0.95'}
                      value={sampleWeight}
                      onChange={(e) => setSampleWeight(e.target.value)}
                      className="font-mono"
                    />
                  </div>
                  <div className="space-y-1">
                    <label className="text-xs font-semibold text-slate-700">
                      Known Sample Length (ft) *
                    </label>
                    <Input
                      type="number"
                      step="any"
                      min="0"
                      placeholder="e.g. 10"
                      value={sampleLengthFt}
                      onChange={(e) => setSampleLengthFt(e.target.value)}
                      className="font-mono"
                    />
                  </div>
                </div>
              )}

              {computedNewGPerFt && (
                <div className="rounded-xl bg-[#FDF3ED] border border-[#F2D5C4] p-3 text-xs font-mono text-[#9F4D27]">
                  Stored Calibration: <strong>{Number(computedNewGPerFt).toFixed(4)} g/ft</strong>{' '}
                  ({(Number(computedNewGPerFt) / 1000).toFixed(4)} kg/ft)
                </div>
              )}

              {pipeError && (
                <div className="rounded-xl border border-red-200 bg-red-50 p-3 text-xs text-red-700 flex items-center gap-2">
                  <AlertCircle className="h-4 w-4 shrink-0" />
                  <span>{pipeError}</span>
                </div>
              )}

              <div className="flex flex-wrap justify-end gap-2 pt-2 border-t border-[#E7E2DA]">
                <Button
                  type="button"
                  variant="secondary"
                  onClick={() => setAddModalOpen(false)}
                >
                  Close
                </Button>
                <Button
                  type="button"
                  variant="outline"
                  disabled={pipeSaving}
                  onClick={() => savePipeModel(true)}
                >
                  <Plus className="h-4 w-4" />
                  Save &amp; Add Another
                </Button>
                <Button
                  type="button"
                  disabled={pipeSaving}
                  onClick={() => savePipeModel(false)}
                >
                  {pipeSaving ? 'Saving...' : 'Save & Use Material'}
                </Button>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>
    </>
  );
}
