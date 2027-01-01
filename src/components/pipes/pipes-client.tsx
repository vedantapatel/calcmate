'use client';

import { useMemo, useState } from 'react';
import Decimal from 'decimal.js';
import { motion, AnimatePresence } from 'framer-motion';
import {
  Plus,
  Search,
  Edit3,
  Scale,
  CheckCircle2,
  AlertCircle,
  X,
  History,
  Check,
  Trash2,
  Package,
  Power,
} from 'lucide-react';
import {
  activateCalibrationRevisionAction,
  createCalibrationRevisionAction,
  createMaterialRollAction,
  createPipeSpecificationAction,
  deleteMaterialRollAction,
  deletePipeSpecificationAction,
  getRollHistoryAction,
  toggleMaterialRollStatusAction,
  togglePipeStatusAction,
  updateMaterialRollAction,
  updatePipeSpecificationAction,
  type RollHistoryData,
} from '@/lib/actions/pipes';
import { calculateSampleGramsPerFoot } from '@/lib/calc/copper';
import type {
  MaterialRollWithBalance,
  PipeCalibrationRevision,
  PipeSpecification,
  PipeWithActiveCalibration,
} from '@/lib/supabase/types';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input, Textarea } from '@/components/ui/input';
import { ComboSuggestInput } from '@/components/ui/combo-suggest-input';
import { Badge } from '@/components/ui/badge';
import { formatDateTimeInTz, formatLengthFt, formatWeightG } from '@/lib/utils/format';

interface PipesPermissions {
  canAddPipe: boolean;
  canEditPipe: boolean;
  canTogglePipeStatus: boolean;
  canDeletePipe: boolean;
  canManageCalibrations: boolean;
  canAddRoll: boolean;
  canEditRoll: boolean;
  canToggleRollStatus: boolean;
  canDeleteRoll: boolean;
}

interface PipesClientProps {
  initialPipes: PipeWithActiveCalibration[];
  initialRevisions: PipeCalibrationRevision[];
  timezone: string;
  permissions?: Partial<PipesPermissions>;
}

export function PipesClient({
  initialPipes,
  initialRevisions,
  timezone,
  permissions,
}: PipesClientProps) {
  const perms: PipesPermissions = {
    canAddPipe: permissions?.canAddPipe ?? true,
    canEditPipe: permissions?.canEditPipe ?? true,
    canTogglePipeStatus: permissions?.canTogglePipeStatus ?? true,
    canDeletePipe: permissions?.canDeletePipe ?? true,
    canManageCalibrations: permissions?.canManageCalibrations ?? true,
    canAddRoll: permissions?.canAddRoll ?? true,
    canEditRoll: permissions?.canEditRoll ?? true,
    canToggleRollStatus: permissions?.canToggleRollStatus ?? true,
    canDeleteRoll: permissions?.canDeleteRoll ?? true,
  };
  const [pipes, setPipes] = useState<PipeWithActiveCalibration[]>(initialPipes);
  const [revisions, setRevisions] =
    useState<PipeCalibrationRevision[]>(initialRevisions);
  const [search, setSearch] = useState('');
  const [toast, setToast] = useState<string | null>(null);

  // Pipe modal
  const [pipeModalOpen, setPipeModalOpen] = useState(false);
  const [editingPipe, setEditingPipe] = useState<PipeWithActiveCalibration | null>(null);
  const [pipeCode, setPipeCode] = useState('');
  const [pipeName, setPipeName] = useState('');
  const [packageName, setPackageName] = useState('');
  const [initialWeightG, setInitialWeightG] = useState('');
  const [initialLengthFt, setInitialLengthFt] = useState('');
  const [odMm, setOdMm] = useState('');
  const [wallMm, setWallMm] = useState('');
  const [materialType, setMaterialType] = useState('');
  const [grade, setGrade] = useState('');
  const [pipeStatus, setPipeStatus] = useState<'active' | 'inactive'>('active');
  const [pipeNotes, setPipeNotes] = useState('');
  const [pipeAssignedAt, setPipeAssignedAt] = useState('');
  const [pipeSaving, setPipeSaving] = useState(false);
  const [pipeError, setPipeError] = useState<string | null>(null);

  // Calibration modal
  const [calPipe, setCalPipe] = useState<PipeSpecification | null>(null);
  const [calMethod, setCalMethod] = useState<'manual' | 'sample'>('manual');
  const [manualGPerFt, setManualGPerFt] = useState('');
  const [sampleWeightG, setSampleWeightG] = useState('');
  const [sampleLengthFt, setSampleLengthFt] = useState('');
  const [calNotes, setCalNotes] = useState('');
  const [confirmActivate, setConfirmActivate] = useState(true);
  const [calSaving, setCalSaving] = useState(false);
  const [calError, setCalError] = useState<string | null>(null);

  // Roll modal
  const [rollPipe, setRollPipe] = useState<PipeWithActiveCalibration | null>(null);
  const [editingRoll, setEditingRoll] = useState<MaterialRollWithBalance | null>(null);
  const [rollName, setRollName] = useState('');
  const [rollInitWeightG, setRollInitWeightG] = useState('');
  const [rollInitLengthFt, setRollInitLengthFt] = useState('');
  const [rollAssignedAt, setRollAssignedAt] = useState('');
  const [rollSaving, setRollSaving] = useState(false);
  const [rollError, setRollError] = useState<string | null>(null);
  const [deletingRollId, setDeletingRollId] = useState<string | null>(null);
  const [togglingRollId, setTogglingRollId] = useState<string | null>(null);
  const [togglingPipeId, setTogglingPipeId] = useState<string | null>(null);
  const [deletingPipe, setDeletingPipe] = useState<PipeWithActiveCalibration | null>(null);
  const [pipeDeleting, setPipeDeleting] = useState(false);
  const [pipeDeleteError, setPipeDeleteError] = useState<string | null>(null);

  // Roll history modal
  const [historyTarget, setHistoryTarget] = useState<{
    pipe: PipeWithActiveCalibration;
    roll: MaterialRollWithBalance;
  } | null>(null);
  const [rollHistory, setRollHistory] = useState<RollHistoryData | null>(null);
  const [rollHistoryLoading, setRollHistoryLoading] = useState(false);
  const [rollHistoryError, setRollHistoryError] = useState<string | null>(null);

  const samplePreview = useMemo(() => {
    if (calMethod !== 'sample' || !sampleWeightG || !sampleLengthFt) return null;
    return calculateSampleGramsPerFoot(sampleWeightG, sampleLengthFt);
  }, [calMethod, sampleWeightG, sampleLengthFt]);

  const nameSuggestions = useMemo(
    () => [
      ...pipes.map((p) => p.pipe_name),
      '1/4" Soft Copper Coil',
      '3/8" Soft Copper Coil',
      '1/2" Soft Copper Coil',
      '5/8" Soft Copper Coil',
      '3/4" Hard Copper Pipe',
      'Armaflex Insulation 1/4"',
      'Armaflex Insulation 3/8"',
      'Armaflex Insulation 1/2"',
      'PVC Drain Pipe 25mm',
      '3-Core Copper Cable 2.5 sqmm',
      '4-Core Copper Cable 1.5 sqmm',
    ],
    [pipes]
  );

  const typeSuggestions = useMemo(
    () => [
      ...pipes.map((p) => p.material_type || ''),
      'Copper Pipe',
      'Insulation',
      'PVC Drain Pipe',
      'Electrical Cable',
      'Refrigerant',
      'Consumable',
    ],
    [pipes]
  );

  const filteredPipes = useMemo(() => {
    const q = search.trim().toLowerCase();
    return pipes.filter(
      (p) =>
        !q ||
        p.pipe_code.toLowerCase().includes(q) ||
        p.pipe_name.toLowerCase().includes(q)
    );
  }, [pipes, search]);

  function openCreatePipe() {
    setEditingPipe(null);
    setPipeCode('');
    setPipeName('');
    setPackageName('');
    setInitialWeightG('');
    setInitialLengthFt('');
    setOdMm('');
    setWallMm('');
    setMaterialType('');
    setGrade('');
    setPipeStatus('active');
    setPipeNotes('');
    setPipeAssignedAt(new Date().toISOString().slice(0, 10));
    setPipeError(null);
    setPipeModalOpen(true);
  }

  function openEditPipe(pipe: PipeWithActiveCalibration) {
    setEditingPipe(pipe);
    setPipeCode(pipe.pipe_code);
    setPipeName(pipe.pipe_name);
    setPackageName(pipe.package_name || '');
    setInitialWeightG(pipe.initial_weight_g || '');
    setInitialLengthFt(pipe.initial_length_ft || '');
    setOdMm(pipe.outside_diameter_mm || '');
    setWallMm(pipe.wall_thickness_mm || '');
    setMaterialType(pipe.material_type || '');
    setGrade(pipe.material_grade || '');
    setPipeStatus(pipe.status);
    setPipeNotes(pipe.notes || '');
    setPipeAssignedAt((pipe.assigned_at || pipe.created_at || new Date().toISOString()).slice(0, 10));
    setPipeError(null);
    setPipeModalOpen(true);
  }

  const editingPipeCalGPerFt = useMemo(() => {
    if (!editingPipe) return null;
    const active = revisions.find(
      (r) => r.pipe_specification_id === editingPipe.id && r.is_active
    );
    return active ? active.grams_per_foot : null;
  }, [editingPipe, revisions]);

  function handleInitialWeightChange(val: string) {
    setInitialWeightG(val);
    if (!editingPipeCalGPerFt || !val.trim()) {
      if (!val.trim()) setInitialLengthFt('');
      return;
    }
    try {
      const w = new Decimal(val.trim());
      const cal = new Decimal(editingPipeCalGPerFt);
      if (w.isFinite() && w.gte(0) && cal.gt(0)) {
        setInitialLengthFt(w.div(cal).toDecimalPlaces(2, Decimal.ROUND_HALF_UP).toString());
      }
    } catch {
      // ignore partial input
    }
  }

  function handleInitialLengthChange(val: string) {
    setInitialLengthFt(val);
    if (!editingPipeCalGPerFt || !val.trim()) {
      if (!val.trim()) setInitialWeightG('');
      return;
    }
    try {
      const l = new Decimal(val.trim());
      const cal = new Decimal(editingPipeCalGPerFt);
      if (l.isFinite() && l.gte(0) && cal.gt(0)) {
        setInitialWeightG(l.times(cal).toDecimalPlaces(2, Decimal.ROUND_HALF_UP).toString());
      }
    } catch {
      // ignore partial input
    }
  }

  async function handleSavePipe(e: React.FormEvent) {
    e.preventDefault();
    setPipeSaving(true);
    setPipeError(null);

    const payload = {
      pipe_code: pipeCode,
      pipe_name: pipeName,
      package_name: packageName,
      initial_weight_g: initialWeightG,
      initial_length_ft: initialLengthFt,
      outside_diameter_mm: odMm,
      wall_thickness_mm: wallMm,
      material_type: materialType,
      material_grade: grade,
      status: pipeStatus,
      notes: pipeNotes,
      assigned_at: pipeAssignedAt || undefined,
    };

    const res = editingPipe
      ? await updatePipeSpecificationAction(editingPipe.id, payload)
      : await createPipeSpecificationAction(payload);

    setPipeSaving(false);
    if (!res.ok) {
      setPipeError(res.error);
      return;
    }

    if (editingPipe) {
      setPipes((prev) =>
        prev.map((p) => (p.id === editingPipe.id ? { ...p, ...res.data } : p))
      );
      setToast(`Updated ${res.data.pipe_name}`);
    } else {
      setPipes((prev) => [...prev, { ...res.data, active_calibration: null }]);
      setToast(`Added ${res.data.pipe_name}. Now add a verified calibration revision.`);
    }
    setPipeModalOpen(false);
  }

  function openCalModal(pipe: PipeSpecification) {
    setCalPipe(pipe);
    setCalMethod('manual');
    setManualGPerFt('');
    setSampleWeightG('');
    setSampleLengthFt('');
    setCalNotes('');
    setConfirmActivate(true);
    setCalError(null);
  }

  async function handleSaveCalibration(e: React.FormEvent) {
    e.preventDefault();
    if (!calPipe) return;
    setCalSaving(true);
    setCalError(null);

    const res = await createCalibrationRevisionAction({
      pipe_specification_id: calPipe.id,
      calibration_method: calMethod,
      grams_per_foot: calMethod === 'manual' ? manualGPerFt : undefined,
      sample_weight_g: calMethod === 'sample' ? sampleWeightG : undefined,
      sample_length_ft: calMethod === 'sample' ? sampleLengthFt : undefined,
      notes: calNotes,
      activate: confirmActivate,
    });

    setCalSaving(false);
    if (!res.ok) {
      setCalError(res.error);
      return;
    }

    setRevisions((prev) => {
      const updated = confirmActivate
        ? prev.map((r) =>
            r.pipe_specification_id === calPipe.id
              ? { ...r, is_active: false }
              : r
          )
        : prev;
      return [res.data, ...updated];
    });
    setToast(
      `Calibration Rev #${res.data.revision_number} (${Number(res.data.grams_per_foot).toFixed(2)} g/ft) saved for ${calPipe.pipe_code}`
    );
    setCalPipe(null);
  }

  async function handleActivateRevision(rev: PipeCalibrationRevision) {
    const res = await activateCalibrationRevisionAction(rev.id);
    if (!res.ok) {
      setToast(res.error);
      return;
    }
    setRevisions((prev) =>
      prev.map((r) =>
        r.pipe_specification_id === rev.pipe_specification_id
          ? { ...r, is_active: r.id === rev.id }
          : r
      )
    );
    setToast(`Activated calibration Rev #${rev.revision_number}`);
  }

  function openRollModal(pipe: PipeWithActiveCalibration) {
    setRollPipe(pipe);
    setEditingRoll(null);
    setRollName('');
    setRollInitWeightG('');
    setRollInitLengthFt('');
    setRollAssignedAt(new Date().toISOString().slice(0, 10));
    setRollError(null);
  }

  function openEditRollModal(
    pipe: PipeWithActiveCalibration,
    roll: MaterialRollWithBalance
  ) {
    setRollPipe(pipe);
    setEditingRoll(roll);
    setRollName(roll.roll_name);
    setRollInitWeightG(
      roll.initial_weight_g ? String(Number(roll.initial_weight_g)) : ''
    );
    setRollInitLengthFt(
      roll.initial_length_ft ? String(Number(roll.initial_length_ft)) : ''
    );
    setRollAssignedAt((roll.assigned_at || roll.created_at || new Date().toISOString()).slice(0, 10));
    setRollError(null);
  }

  const rollPipeCalGPerFt = useMemo(() => {
    if (!rollPipe) return null;
    const active = revisions.find(
      (r) => r.pipe_specification_id === rollPipe.id && r.is_active
    );
    return active ? active.grams_per_foot : null;
  }, [rollPipe, revisions]);

  function handleRollWeightChange(val: string) {
    setRollInitWeightG(val);
    if (!rollPipeCalGPerFt || !val.trim()) {
      if (!val.trim()) setRollInitLengthFt('');
      return;
    }
    try {
      const w = new Decimal(val.trim());
      const cal = new Decimal(rollPipeCalGPerFt);
      if (w.isFinite() && w.gt(0) && cal.gt(0)) {
        setRollInitLengthFt(w.div(cal).toDecimalPlaces(2, Decimal.ROUND_HALF_UP).toString());
      }
    } catch {
      // ignore
    }
  }

  function handleRollLengthChange(val: string) {
    setRollInitLengthFt(val);
    if (!rollPipeCalGPerFt || !val.trim()) {
      if (!val.trim()) setRollInitWeightG('');
      return;
    }
    try {
      const l = new Decimal(val.trim());
      const cal = new Decimal(rollPipeCalGPerFt);
      if (l.isFinite() && l.gt(0) && cal.gt(0)) {
        setRollInitWeightG(l.times(cal).toDecimalPlaces(2, Decimal.ROUND_HALF_UP).toString());
      }
    } catch {
      // ignore
    }
  }

  async function handleSaveRoll(e: React.FormEvent) {
    e.preventDefault();
    if (!rollPipe) return;
    setRollSaving(true);
    setRollError(null);

    const payload = {
      pipe_specification_id: rollPipe.id,
      roll_name: rollName,
      initial_weight_g: rollInitWeightG,
      initial_length_ft: rollInitLengthFt,
      assigned_at: rollAssignedAt || undefined,
    };

    if (editingRoll) {
      const res = await updateMaterialRollAction(editingRoll.id, payload);
      setRollSaving(false);
      if (!res.ok) {
        setRollError(res.error);
        return;
      }

      const usedW = new Decimal(editingRoll.used_weight_g || '0');
      const usedL = new Decimal(editingRoll.used_length_ft || '0');
      const remW =
        res.data.initial_weight_g != null
          ? Decimal.max(0, new Decimal(res.data.initial_weight_g).minus(usedW)).toFixed(4)
          : null;
      const remL =
        res.data.initial_length_ft != null
          ? Decimal.max(0, new Decimal(res.data.initial_length_ft).minus(usedL)).toFixed(4)
          : null;

      setPipes((prev) =>
        prev.map((p) =>
          p.id === rollPipe.id
            ? {
                ...p,
                rolls: (p.rolls || []).map((r) =>
                  r.id === editingRoll.id
                    ? {
                        ...r,
                        ...res.data,
                        remaining_weight_g: remW,
                        remaining_length_ft: remL,
                      }
                    : r
                ),
              }
            : p
        )
      );
      setToast(`Updated roll "${res.data.roll_name}"`);
      setRollPipe(null);
      setEditingRoll(null);
      return;
    }

    const res = await createMaterialRollAction(payload);

    setRollSaving(false);
    if (!res.ok) {
      setRollError(res.error);
      return;
    }

    const newRoll = {
      ...res.data,
      used_weight_g: '0.0000',
      used_length_ft: '0.0000',
      remaining_weight_g: res.data.initial_weight_g,
      remaining_length_ft: res.data.initial_length_ft,
    };

    setPipes((prev) =>
      prev.map((p) =>
        p.id === rollPipe.id
          ? { ...p, rolls: [...(p.rolls || []), newRoll] }
          : p
      )
    );
    setToast(`Added roll "${res.data.roll_name}" to ${rollPipe.pipe_code}`);
    setRollPipe(null);
  }

  async function handleDeleteRoll(pipeId: string, rollId: string, name: string) {
    setDeletingRollId(rollId);
    const res = await deleteMaterialRollAction(rollId);
    setDeletingRollId(null);
    if (!res.ok) {
      setToast(res.error);
      return;
    }
    setPipes((prev) =>
      prev.map((p) =>
        p.id === pipeId
          ? { ...p, rolls: (p.rolls || []).filter((r) => r.id !== rollId) }
          : p
      )
    );
    setToast(`Deleted roll "${name}"`);
  }

  async function handleToggleRollStatus(
    pipeId: string,
    roll: MaterialRollWithBalance
  ) {
    const nextStatus = roll.status === 'inactive' ? 'active' : 'inactive';
    setTogglingRollId(roll.id);
    const res = await toggleMaterialRollStatusAction(roll.id, nextStatus);
    setTogglingRollId(null);
    if (!res.ok) {
      setToast(res.error);
      return;
    }
    setPipes((prev) =>
      prev.map((p) =>
        p.id === pipeId
          ? {
              ...p,
              rolls: (p.rolls || []).map((r) =>
                r.id === roll.id ? { ...r, status: nextStatus } : r
              ),
            }
          : p
      )
    );
    setToast(
      `Roll "${roll.roll_name}" marked as ${nextStatus === 'active' ? 'Active' : 'Inactive'}`
    );
  }

  async function handleTogglePipeStatus(pipe: PipeWithActiveCalibration) {
    const nextStatus = pipe.status === 'active' ? 'inactive' : 'active';
    setTogglingPipeId(pipe.id);
    const res = await togglePipeStatusAction(pipe.id, nextStatus);
    setTogglingPipeId(null);
    if (!res.ok) {
      setToast(res.error);
      return;
    }
    setPipes((prev) =>
      prev.map((p) => (p.id === pipe.id ? { ...p, status: nextStatus } : p))
    );
    setToast(
      `Material "${pipe.pipe_name}" marked as ${nextStatus === 'active' ? 'Active' : 'Inactive'}`
    );
  }

  async function handleConfirmDeletePipe() {
    if (!deletingPipe) return;
    setPipeDeleting(true);
    setPipeDeleteError(null);
    const res = await deletePipeSpecificationAction(deletingPipe.id);
    setPipeDeleting(false);
    if (!res.ok) {
      setPipeDeleteError(res.error);
      return;
    }
    setPipes((prev) => prev.filter((p) => p.id !== deletingPipe.id));
    setToast(`Deleted material "${deletingPipe.pipe_name}"`);
    setDeletingPipe(null);
  }

  async function openRollHistory(
    pipe: PipeWithActiveCalibration,
    roll: MaterialRollWithBalance
  ) {
    setHistoryTarget({ pipe, roll });
    setRollHistory(null);
    setRollHistoryError(null);
    setRollHistoryLoading(true);

    const res = await getRollHistoryAction(roll.id);
    setRollHistoryLoading(false);

    if (!res.ok) {
      setRollHistoryError(res.error);
      return;
    }

    setRollHistory(res.data);
  }

  const rollHistoryEntries = useMemo(() => {
    if (!rollHistory) return [];

    const issueById = new Map(rollHistory.issues.map((i) => [i.id, i]));

    const entries = [
      ...rollHistory.issues.map((issue) => ({
        id: `issue-${issue.id}`,
        kind: 'issue' as const,
        created_at: issue.created_at,
        transaction_number: issue.transaction_number,
        employee_name: issue.employee_name_snapshot,
        site_name: issue.site_name,
        job_reference: issue.job_reference,
        length_ft: issue.calculated_length_ft,
        weight_g: issue.net_weight_g,
        status: issue.status,
        notes: issue.notes,
        reversal_reason: issue.reversal_reason,
      })),
      ...rollHistory.returns.map((ret) => {
        const parentIssue = issueById.get(ret.issue_transaction_id);
        return {
          id: `return-${ret.id}`,
          kind: 'return' as const,
          created_at: ret.created_at,
          transaction_number: ret.transaction_number,
          employee_name: parentIssue?.employee_name_snapshot || '—',
          site_name: parentIssue?.site_name || null,
          job_reference: parentIssue?.transaction_number
            ? `Ref: ${parentIssue.transaction_number}`
            : null,
          length_ft: ret.returned_length_ft,
          weight_g: ret.returned_weight_g,
          status: ret.status,
          notes: ret.notes,
          reversal_reason: ret.reversal_reason,
        };
      }),
    ];

    entries.sort(
      (a, b) =>
        new Date(b.created_at).getTime() - new Date(a.created_at).getTime()
    );
    return entries;
  }, [rollHistory]);

  return (
    <div className="space-y-5">
      {toast && (
        <div className="rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-800 flex items-center justify-between">
          <span className="flex items-center gap-2">
            <CheckCircle2 className="h-4 w-4 text-emerald-600" />
            {toast}
          </span>
          <button onClick={() => setToast(null)} className="text-xs font-semibold underline cursor-pointer">
            Dismiss
          </button>
        </div>
      )}

      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="relative flex-1 max-w-sm">
          <Search className="h-4 w-4 text-slate-400 absolute left-3.5 top-3.5" />
          <Input
            placeholder="Search material code or name..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="pl-10"
          />
        </div>
        {perms.canAddPipe && (
          <Button onClick={openCreatePipe}>
            <Plus className="h-4 w-4" />
            Add Material Specification
          </Button>
        )}
      </div>

      <div className="grid gap-5">
        {filteredPipes.length === 0 ? (
          <Card>
            <CardContent className="p-10 text-center text-sm text-slate-500">
              No material specifications configured yet. Add your first material specification to begin calibrating.
            </CardContent>
          </Card>
        ) : (
          filteredPipes.map((pipe) => {
            const pipeRevs = revisions
              .filter((r) => r.pipe_specification_id === pipe.id)
              .sort((a, b) => b.revision_number - a.revision_number);
            const activeRev = pipeRevs.find((r) => r.is_active);

            return (
              <Card key={pipe.id}>
                <CardHeader className="border-b border-[#E7E2DA] flex flex-row flex-wrap items-center justify-between gap-3">
                  <div>
                    <div className="flex flex-wrap items-center gap-2.5">
                      <span className="font-mono text-xs font-bold px-2 py-0.5 rounded-md bg-slate-900 text-white">
                        {pipe.pipe_code}
                      </span>
                      <CardTitle>{pipe.pipe_name}</CardTitle>
                      {pipe.package_name && (
                        <Badge variant="default">Pkg: {pipe.package_name}</Badge>
                      )}
                      <Badge variant={pipe.status === 'active' ? 'success' : 'default'}>
                        {pipe.status}
                      </Badge>
                    </div>
                    <p className="text-xs text-slate-500 mt-1">
                      {pipe.material_type ? `Type: ${pipe.material_type} · ` : ''}
                      {pipe.outside_diameter_mm ? `OD: ${pipe.outside_diameter_mm} mm` : 'OD: —'}
                      {pipe.wall_thickness_mm ? ` · Wall: ${pipe.wall_thickness_mm} mm` : ''}
                      {pipe.material_grade ? ` · Grade: ${pipe.material_grade}` : ''}
                    </p>
                    {(pipe.initial_weight_g || pipe.initial_length_ft) && (
                      <div className="mt-2 flex flex-wrap items-center gap-3 text-xs font-mono">
                        <span className="rounded-lg bg-slate-100 px-2.5 py-1 text-slate-700">
                          Initial:{' '}
                          <strong>
                            {pipe.initial_length_ft ? formatLengthFt(pipe.initial_length_ft, 2) : '—'}
                          </strong>
                          {' / '}
                          <strong>
                            {pipe.initial_weight_g ? formatWeightG(pipe.initial_weight_g) : '—'}
                          </strong>
                        </span>
                        <span className="rounded-lg bg-amber-50 px-2.5 py-1 text-amber-800">
                          Used:{' '}
                          <strong>{formatLengthFt(pipe.used_length_ft || '0', 2)}</strong>
                          {' / '}
                          <strong>{formatWeightG(pipe.used_weight_g || '0')}</strong>
                        </span>
                        <span className="rounded-lg bg-emerald-50 border border-emerald-200 px-2.5 py-1 text-emerald-800">
                          Remaining:{' '}
                          <strong>
                            {pipe.remaining_length_ft != null
                              ? formatLengthFt(pipe.remaining_length_ft, 2)
                              : '—'}
                          </strong>
                          {' / '}
                          <strong>
                            {pipe.remaining_weight_g != null
                              ? formatWeightG(pipe.remaining_weight_g)
                              : '—'}
                          </strong>
                        </span>
                      </div>
                    )}
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    {activeRev ? (
                      <Badge variant="copper" className="text-xs py-1 px-3">
                        Active: {Number(activeRev.grams_per_foot).toFixed(4)} g/ft (Rev #{activeRev.revision_number})
                      </Badge>
                    ) : (
                      <Badge variant="danger">Uncalibrated</Badge>
                    )}
                    <Badge variant="default" className="text-[11px] font-mono">
                      Assigned: {new Date(pipe.assigned_at || pipe.created_at).toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' })}
                    </Badge>
                    {perms.canEditPipe && (
                      <Button variant="outline" size="sm" onClick={() => openEditPipe(pipe)}>
                        <Edit3 className="h-3.5 w-3.5" />
                        Edit
                      </Button>
                    )}
                    {perms.canTogglePipeStatus && (
                      <Button
                        variant="outline"
                        size="sm"
                        disabled={togglingPipeId === pipe.id}
                        onClick={() => handleTogglePipeStatus(pipe)}
                        className={
                          pipe.status === 'active'
                            ? 'border-amber-300 text-amber-800 hover:bg-amber-50'
                            : 'border-emerald-300 text-emerald-700 hover:bg-emerald-50'
                        }
                      >
                        <Power className="h-3.5 w-3.5" />
                        {pipe.status === 'active' ? 'Deactivate' : 'Activate'}
                      </Button>
                    )}
                    {perms.canDeletePipe && (
                      <Button
                        variant="outline"
                        size="sm"
                        onClick={() => {
                          setPipeDeleteError(null);
                          setDeletingPipe(pipe);
                        }}
                        className="border-red-200 text-red-700 hover:bg-red-50"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                        Delete
                      </Button>
                    )}
                    {perms.canAddRoll && (
                      <Button variant="outline" size="sm" onClick={() => openRollModal(pipe)}>
                        <Plus className="h-3.5 w-3.5" />
                        Add Roll
                      </Button>
                    )}
                    {perms.canManageCalibrations && (
                      <Button variant="primary" size="sm" onClick={() => openCalModal(pipe)}>
                        <Scale className="h-3.5 w-3.5" />
                        New Calibration
                      </Button>
                    )}
                  </div>
                </CardHeader>

                <CardContent className="p-0">
                  {pipeRevs.length === 0 ? (
                    <div className="p-5 text-xs text-slate-500">
                      No calibration revisions recorded yet. Click &ldquo;New Calibration&rdquo; to enter a verified grams-per-foot value.
                    </div>
                  ) : (
                    <div className="overflow-x-auto">
                      <table className="w-full text-xs text-left">
                        <thead className="bg-[#FAF8F5] text-slate-500 uppercase border-b border-[#E7E2DA]">
                          <tr>
                            <th className="px-4 py-2.5 font-semibold">Rev</th>
                            <th className="px-4 py-2.5 font-semibold">Grams / Foot</th>
                            <th className="px-4 py-2.5 font-semibold">Method</th>
                            <th className="px-4 py-2.5 font-semibold">Sample Details</th>
                            <th className="px-4 py-2.5 font-semibold">Date</th>
                            <th className="px-4 py-2.5 font-semibold">Notes</th>
                            <th className="px-4 py-2.5 font-semibold text-right">Status</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-[#E7E2DA]">
                          {pipeRevs.map((rev) => (
                            <tr key={rev.id} className={rev.is_active ? 'bg-[#FDF3ED]/40' : ''}>
                              <td className="px-4 py-2.5 font-mono font-bold">
                                #{rev.revision_number}
                              </td>
                              <td className="px-4 py-2.5 font-mono font-bold text-slate-900">
                                {Number(rev.grams_per_foot).toFixed(4)} g/ft
                              </td>
                              <td className="px-4 py-2.5 capitalize">{rev.calibration_method}</td>
                              <td className="px-4 py-2.5 font-mono text-slate-600">
                                {rev.calibration_method === 'sample'
                                  ? `${rev.sample_weight_g} g / ${rev.sample_length_ft} ft`
                                  : 'Direct entry'}
                              </td>
                              <td className="px-4 py-2.5 text-slate-500">
                                {formatDateTimeInTz(rev.calibration_date, timezone)}
                              </td>
                              <td className="px-4 py-2.5 text-slate-600">{rev.notes || '—'}</td>
                              <td className="px-4 py-2.5 text-right">
                                {rev.is_active ? (
                                  <Badge variant="success">
                                    <Check className="h-3 w-3" /> Active
                                  </Badge>
                                ) : perms.canManageCalibrations ? (
                                  <Button
                                    variant="ghost"
                                    size="sm"
                                    onClick={() => handleActivateRevision(rev)}
                                    className="h-7 text-xs"
                                  >
                                    <History className="h-3 w-3" />
                                    Activate
                                  </Button>
                                ) : (
                                  <span className="text-slate-400">Inactive</span>
                                )}
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  )}

                  {/* Rolls (Roll-wise Stock) */}
                  <div className="border-t border-[#E7E2DA]">
                    <div className="flex items-center justify-between px-4 py-2.5 bg-[#FAF8F5]/70">
                      <span className="text-xs font-bold uppercase tracking-wider text-slate-600 flex items-center gap-1.5">
                        <Package className="h-3.5 w-3.5 text-[#B85D32]" />
                        Rolls ({(pipe.rolls || []).length})
                      </span>
                      {perms.canAddRoll && (
                        <Button
                          type="button"
                          variant="ghost"
                          size="sm"
                          onClick={() => openRollModal(pipe)}
                          className="h-7 px-2 text-xs text-[#9F4D27] hover:bg-[#FDF3ED]"
                        >
                          <Plus className="h-3.5 w-3.5" />
                          Add Roll
                        </Button>
                      )}
                    </div>
                    {(pipe.rolls || []).length === 0 ? (
                      <div className="px-4 py-3 text-xs text-slate-500">
                        No rolls added yet. Click &ldquo;Add Roll&rdquo; to track roll-wise initial and remaining material.
                      </div>
                    ) : (
                      <div className="overflow-x-auto">
                        <table className="w-full text-xs text-left">
                          <thead className="bg-[#FAF8F5] text-slate-500 uppercase border-y border-[#E7E2DA]">
                            <tr>
                              <th className="px-4 py-2 font-semibold">Roll Name</th>
                              <th className="px-4 py-2 font-semibold">Status</th>
                              <th className="px-4 py-2 font-semibold text-right">Initial</th>
                              <th className="px-4 py-2 font-semibold text-right">Used</th>
                              <th className="px-4 py-2 font-semibold text-right">Remaining</th>
                              <th className="px-4 py-2 font-semibold text-right">Actions</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-[#E7E2DA]">
                            {(pipe.rolls || []).map((roll) => (
                              <tr key={roll.id} className="hover:bg-[#FAF8F5]/60">
                                <td className="px-4 py-2.5 font-semibold text-slate-900">
                                  <p>{roll.roll_name}</p>
                                  <p className="text-[10px] font-normal text-slate-400">
                                    Assigned: {new Date(roll.assigned_at || roll.created_at).toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' })}
                                  </p>
                                </td>
                                <td className="px-4 py-2.5">
                                  <Badge
                                    variant={
                                      roll.status === 'inactive' ? 'default' : 'success'
                                    }
                                  >
                                    {roll.status === 'inactive' ? 'inactive' : 'active'}
                                  </Badge>
                                </td>
                                <td className="px-4 py-2.5 text-right font-mono whitespace-nowrap">
                                  <p className="font-semibold text-slate-900">
                                    {roll.initial_length_ft
                                      ? formatLengthFt(roll.initial_length_ft, 2)
                                      : '—'}
                                  </p>
                                  <p className="text-[11px] text-slate-600">
                                    {roll.initial_weight_g
                                      ? formatWeightG(roll.initial_weight_g)
                                      : '—'}
                                  </p>
                                </td>
                                <td className="px-4 py-2.5 text-right font-mono whitespace-nowrap">
                                  <p className="font-semibold text-amber-800">
                                    {formatLengthFt(roll.used_length_ft, 2)}
                                  </p>
                                  <p className="text-[11px] text-amber-700/80">
                                    {formatWeightG(roll.used_weight_g)}
                                  </p>
                                </td>
                                <td className="px-4 py-2.5 text-right font-mono whitespace-nowrap">
                                  <p className="font-bold text-emerald-700">
                                    {roll.remaining_length_ft != null
                                      ? formatLengthFt(roll.remaining_length_ft, 2)
                                      : '—'}
                                  </p>
                                  <p className="text-[11px] font-semibold text-emerald-700/80">
                                    {roll.remaining_weight_g != null
                                      ? formatWeightG(roll.remaining_weight_g)
                                      : '—'}
                                  </p>
                                </td>
                                <td className="px-4 py-2.5 text-right">
                                  <div className="inline-flex items-center justify-end gap-1">
                                    {perms.canEditRoll && (
                                      <button
                                        type="button"
                                        title={`Edit roll ${roll.roll_name}`}
                                        aria-label={`Edit roll ${roll.roll_name}`}
                                        onClick={() => openEditRollModal(pipe, roll)}
                                        className="inline-flex h-7 items-center gap-1 rounded-lg px-2 text-xs font-medium text-slate-600 hover:text-[#9F4D27] hover:bg-[#FDF3ED] transition-colors cursor-pointer"
                                      >
                                        <Edit3 className="h-3.5 w-3.5" />
                                        Edit
                                      </button>
                                    )}
                                    <button
                                      type="button"
                                      title={`View history for ${roll.roll_name}`}
                                      aria-label={`View history for ${roll.roll_name}`}
                                      onClick={() => openRollHistory(pipe, roll)}
                                      className="inline-flex h-7 items-center gap-1 rounded-lg px-2 text-xs font-medium text-slate-600 hover:text-[#9F4D27] hover:bg-[#FDF3ED] transition-colors cursor-pointer"
                                    >
                                      <History className="h-3.5 w-3.5" />
                                      History
                                    </button>
                                    {perms.canToggleRollStatus && (
                                      <button
                                        type="button"
                                        title={
                                          roll.status === 'inactive'
                                            ? `Activate ${roll.roll_name}`
                                            : `Deactivate ${roll.roll_name}`
                                        }
                                        aria-label={
                                          roll.status === 'inactive'
                                            ? `Activate ${roll.roll_name}`
                                            : `Deactivate ${roll.roll_name}`
                                        }
                                        disabled={togglingRollId === roll.id}
                                        onClick={() => handleToggleRollStatus(pipe.id, roll)}
                                        className={`inline-flex h-7 items-center gap-1 rounded-lg px-2 text-xs font-medium transition-colors cursor-pointer disabled:opacity-40 ${
                                          roll.status === 'inactive'
                                            ? 'text-emerald-700 hover:bg-emerald-50'
                                            : 'text-amber-700 hover:bg-amber-50'
                                        }`}
                                      >
                                        <Power className="h-3.5 w-3.5" />
                                        {roll.status === 'inactive' ? 'Activate' : 'Deactivate'}
                                      </button>
                                    )}
                                    {perms.canDeleteRoll && (
                                      <button
                                        type="button"
                                        title={`Delete roll ${roll.roll_name}`}
                                        aria-label={`Delete roll ${roll.roll_name}`}
                                        disabled={deletingRollId === roll.id}
                                        onClick={() =>
                                          handleDeleteRoll(pipe.id, roll.id, roll.roll_name)
                                        }
                                        className="inline-flex h-7 w-7 items-center justify-center rounded-lg text-slate-400 hover:text-red-600 hover:bg-red-50 transition-colors cursor-pointer disabled:opacity-40"
                                      >
                                        <Trash2 className="h-3.5 w-3.5" />
                                      </button>
                                    )}
                                  </div>
                                </td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    )}
                  </div>
                </CardContent>
              </Card>
            );
          })
        )}
      </div>

      {/* Pipe Spec Modal */}
      <AnimatePresence>
        {pipeModalOpen && (
          <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              onClick={() => setPipeModalOpen(false)}
              className="fixed inset-0 bg-slate-900/40 backdrop-blur-xs"
            />
            <motion.div
              initial={{ opacity: 0, scale: 0.96 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 0.96 }}
              className="relative z-10 w-full max-w-lg rounded-2xl border border-[#E7E2DA] bg-white p-6 shadow-2xl"
            >
              <div className="flex items-center justify-between pb-4 border-b border-[#E7E2DA]">
                <h2 className="text-lg font-bold">
                  {editingPipe ? 'Edit Material Specification' : 'Add Material Specification'}
                </h2>
                <button
                  type="button"
                  onClick={() => setPipeModalOpen(false)}
                  className="p-1.5 rounded-lg hover:bg-[#F3EFE9] cursor-pointer"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
              <form onSubmit={handleSavePipe} className="mt-4 space-y-4">
                <div className="grid sm:grid-cols-2 gap-4">
                  <div className="space-y-1.5">
                    <label className="text-xs font-semibold">Material Code *</label>
                    <Input
                      required
                      placeholder="e.g. MAT-01"
                      value={pipeCode}
                      onChange={(e) => setPipeCode(e.target.value)}
                      className="font-mono uppercase"
                    />
                  </div>
                  <div className="space-y-1.5">
                    <label className="text-xs font-semibold">Status</label>
                    <select
                      value={pipeStatus}
                      onChange={(e) => setPipeStatus(e.target.value as 'active' | 'inactive')}
                      className="flex h-11 w-full rounded-xl border border-[#E7E2DA] bg-white px-3 text-sm"
                    >
                      <option value="active">Active</option>
                      <option value="inactive">Inactive</option>
                    </select>
                  </div>
                </div>
                <div className="grid sm:grid-cols-2 gap-4">
                  <div className="space-y-1.5">
                    <label className="text-xs font-semibold">Display Name *</label>
                    <ComboSuggestInput
                      required
                      placeholder='e.g. 1/4" Soft Copper Coil'
                      value={pipeName}
                      onChange={setPipeName}
                      suggestions={nameSuggestions}
                    />
                  </div>
                  <div className="space-y-1.5">
                    <label className="text-xs font-semibold">Type of Material</label>
                    <ComboSuggestInput
                      placeholder="e.g. Copper Pipe, Insulation, PVC"
                      value={materialType}
                      onChange={setMaterialType}
                      suggestions={typeSuggestions}
                    />
                  </div>
                </div>
                <div className="grid sm:grid-cols-3 gap-3">
                  <div className="space-y-1.5">
                    <label className="text-xs font-semibold">Package Name</label>
                    <Input
                      placeholder="e.g. Roll A / Box 1"
                      value={packageName}
                      onChange={(e) => setPackageName(e.target.value)}
                    />
                  </div>
                  <div className="space-y-1.5">
                    <label className="text-xs font-semibold">Initial Weight (g)</label>
                    <Input
                      type="number"
                      step="any"
                      min="0"
                      placeholder="e.g. 5000"
                      value={initialWeightG}
                      onChange={(e) => handleInitialWeightChange(e.target.value)}
                      className="font-mono"
                    />
                  </div>
                  <div className="space-y-1.5">
                    <label className="text-xs font-semibold">Initial Length (ft)</label>
                    <Input
                      type="number"
                      step="any"
                      min="0"
                      placeholder="e.g. 50"
                      value={initialLengthFt}
                      onChange={(e) => handleInitialLengthChange(e.target.value)}
                      className="font-mono"
                    />
                  </div>
                </div>
                <div className="grid grid-cols-3 gap-3">
                  <div className="space-y-1.5">
                    <label className="text-xs font-semibold">OD (mm)</label>
                    <Input
                      type="number"
                      step="any"
                      placeholder="6.35"
                      value={odMm}
                      onChange={(e) => setOdMm(e.target.value)}
                    />
                  </div>
                  <div className="space-y-1.5">
                    <label className="text-xs font-semibold">Wall (mm)</label>
                    <Input
                      type="number"
                      step="any"
                      placeholder="0.71"
                      value={wallMm}
                      onChange={(e) => setWallMm(e.target.value)}
                    />
                  </div>
                  <div className="space-y-1.5">
                    <label className="text-xs font-semibold">Grade</label>
                    <Input
                      placeholder="C12200"
                      value={grade}
                      onChange={(e) => setGrade(e.target.value)}
                    />
                  </div>
                </div>
                <div className="grid sm:grid-cols-2 gap-4">
                  <div className="space-y-1.5">
                    <label className="text-xs font-semibold">Assign Date</label>
                    <Input
                      type="date"
                      value={pipeAssignedAt}
                      onChange={(e) => setPipeAssignedAt(e.target.value)}
                    />
                  </div>
                  <div className="space-y-1.5">
                    <label className="text-xs font-semibold">Notes</label>
                    <Textarea value={pipeNotes} onChange={(e) => setPipeNotes(e.target.value)} />
                  </div>
                </div>
                {pipeError && (
                  <div className="rounded-xl border border-red-200 bg-red-50 p-3 text-xs text-red-700 flex items-center gap-2">
                    <AlertCircle className="h-4 w-4 shrink-0" />
                    <span>{pipeError}</span>
                  </div>
                )}
                <div className="flex justify-end gap-2">
                  <Button type="button" variant="secondary" onClick={() => setPipeModalOpen(false)}>
                    Cancel
                  </Button>
                  <Button type="submit" disabled={pipeSaving}>
                    {pipeSaving ? 'Saving...' : 'Save Specification'}
                  </Button>
                </div>
              </form>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {/* Calibration Modal */}
      <AnimatePresence>
        {calPipe && (
          <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              onClick={() => setCalPipe(null)}
              className="fixed inset-0 bg-slate-900/40 backdrop-blur-xs"
            />
            <motion.div
              initial={{ opacity: 0, scale: 0.96 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 0.96 }}
              className="relative z-10 w-full max-w-lg rounded-2xl border border-[#E7E2DA] bg-white p-6 shadow-2xl"
            >
              <div className="flex items-center justify-between pb-4 border-b border-[#E7E2DA]">
                <div>
                  <h2 className="text-lg font-bold">Add Verified Calibration</h2>
                  <p className="text-xs text-slate-500">
                    {calPipe.pipe_code} — {calPipe.pipe_name}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setCalPipe(null)}
                  className="p-1.5 rounded-lg hover:bg-[#F3EFE9] cursor-pointer"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>

              <form onSubmit={handleSaveCalibration} className="mt-4 space-y-4">
                <div className="grid grid-cols-2 rounded-xl bg-[#F3EFE9] p-1 border border-[#E7E2DA]">
                  <button
                    type="button"
                    onClick={() => setCalMethod('manual')}
                    className={`rounded-lg py-2 text-xs font-semibold cursor-pointer ${
                      calMethod === 'manual' ? 'bg-white shadow-xs text-slate-900' : 'text-slate-600'
                    }`}
                  >
                    Manual g/ft Entry
                  </button>
                  <button
                    type="button"
                    onClick={() => setCalMethod('sample')}
                    className={`rounded-lg py-2 text-xs font-semibold cursor-pointer ${
                      calMethod === 'sample' ? 'bg-white shadow-xs text-slate-900' : 'text-slate-600'
                    }`}
                  >
                    From Known Sample
                  </button>
                </div>

                {calMethod === 'manual' ? (
                  <div className="space-y-1.5">
                    <label className="text-xs font-semibold">
                      Verified Grams per Foot (g/ft) *
                    </label>
                    <Input
                      type="number"
                      step="any"
                      min="0.0001"
                      required
                      placeholder="Enter measured g/ft"
                      value={manualGPerFt}
                      onChange={(e) => setManualGPerFt(e.target.value)}
                      className="font-mono text-base font-semibold"
                    />
                  </div>
                ) : (
                  <div className="space-y-3">
                    <div className="grid grid-cols-2 gap-3">
                      <div className="space-y-1.5">
                        <label className="text-xs font-semibold">Sample Weight (g) *</label>
                        <Input
                          type="number"
                          step="any"
                          min="0.01"
                          required
                          placeholder="e.g. 1250"
                          value={sampleWeightG}
                          onChange={(e) => setSampleWeightG(e.target.value)}
                          className="font-mono"
                        />
                      </div>
                      <div className="space-y-1.5">
                        <label className="text-xs font-semibold">Known Length (ft) *</label>
                        <Input
                          type="number"
                          step="any"
                          min="0.01"
                          required
                          placeholder="e.g. 10"
                          value={sampleLengthFt}
                          onChange={(e) => setSampleLengthFt(e.target.value)}
                          className="font-mono"
                        />
                      </div>
                    </div>
                    {samplePreview && (
                      <div
                        className={`rounded-xl p-3 text-xs font-mono ${
                          samplePreview.ok
                            ? 'bg-[#FDF3ED] text-[#9F4D27] border border-[#F2D5C4]'
                            : 'bg-red-50 text-red-700 border border-red-200'
                        }`}
                      >
                        {samplePreview.ok
                          ? `Computed Calibration: ${samplePreview.gramsPerFoot} g/ft`
                          : samplePreview.error}
                      </div>
                    )}
                  </div>
                )}

                <div className="space-y-1.5">
                  <label className="text-xs font-semibold">Calibration Notes / Source</label>
                  <Textarea
                    placeholder="e.g. Weighed 10ft sample on calibrated digital scale"
                    value={calNotes}
                    onChange={(e) => setCalNotes(e.target.value)}
                  />
                </div>

                <label className="flex items-start gap-2.5 rounded-xl border border-[#E7E2DA] bg-[#FAF8F5] p-3 text-xs cursor-pointer">
                  <input
                    type="checkbox"
                    checked={confirmActivate}
                    onChange={(e) => setConfirmActivate(e.target.checked)}
                    className="mt-0.5 accent-[#B85D32]"
                  />
                  <span>
                    <strong>Activate immediately</strong> for all future calculations. Existing
                    historical transactions will keep their original calibration snapshots.
                  </span>
                </label>

                {calError && (
                  <div className="rounded-xl border border-red-200 bg-red-50 p-3 text-xs text-red-700 flex items-center gap-2">
                    <AlertCircle className="h-4 w-4 shrink-0" />
                    <span>{calError}</span>
                  </div>
                )}

                <div className="flex justify-end gap-2">
                  <Button type="button" variant="secondary" onClick={() => setCalPipe(null)}>
                    Cancel
                  </Button>
                  <Button type="submit" disabled={calSaving}>
                    {calSaving ? 'Saving...' : 'Save Calibration Revision'}
                  </Button>
                </div>
              </form>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {/* Add Roll Modal */}
      <AnimatePresence>
        {rollPipe && (
          <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              onClick={() => setRollPipe(null)}
              className="fixed inset-0 bg-slate-900/40 backdrop-blur-xs"
            />
            <motion.div
              initial={{ opacity: 0, scale: 0.96 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 0.96 }}
              className="relative z-10 w-full max-w-md rounded-2xl border border-[#E7E2DA] bg-white p-6 shadow-2xl"
            >
              <div className="flex items-center justify-between pb-3 border-b border-[#E7E2DA]">
                <div>
                  <h2 className="text-lg font-bold">
                    {editingRoll ? 'Edit Roll' : 'Add Roll'}
                  </h2>
                  <p className="text-xs text-slate-500">
                    {rollPipe.pipe_code} — {rollPipe.pipe_name}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setRollPipe(null)}
                  className="p-1.5 rounded-lg hover:bg-[#F3EFE9] cursor-pointer"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>

              <form onSubmit={handleSaveRoll} className="mt-4 space-y-4">
                <div className="space-y-1.5">
                  <label className="text-xs font-semibold">Roll Name *</label>
                  <Input
                    required
                    placeholder="e.g. Roll #1, Bundle A"
                    value={rollName}
                    onChange={(e) => setRollName(e.target.value)}
                  />
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <div className="space-y-1.5">
                    <label className="text-xs font-semibold">Initial Weight (g)</label>
                    <Input
                      type="number"
                      step="any"
                      min="0"
                      placeholder="e.g. 5000"
                      value={rollInitWeightG}
                      onChange={(e) => handleRollWeightChange(e.target.value)}
                      className="font-mono font-semibold"
                    />
                  </div>
                  <div className="space-y-1.5">
                    <label className="text-xs font-semibold">Initial Length (ft)</label>
                    <Input
                      type="number"
                      step="any"
                      min="0"
                      placeholder="e.g. 50"
                      value={rollInitLengthFt}
                      onChange={(e) => handleRollLengthChange(e.target.value)}
                      className="font-mono font-semibold"
                    />
                  </div>
                </div>

                <div className="space-y-1.5">
                  <label className="text-xs font-semibold">Assign Date</label>
                  <Input
                    type="date"
                    value={rollAssignedAt}
                    onChange={(e) => setRollAssignedAt(e.target.value)}
                  />
                </div>

                {rollPipeCalGPerFt && (
                  <p className="text-[11px] text-slate-500 font-mono">
                    Auto-converts using active calibration ({Number(rollPipeCalGPerFt).toFixed(2)} g/ft)
                  </p>
                )}

                {rollError && (
                  <div className="rounded-xl border border-red-200 bg-red-50 p-3 text-xs text-red-700 flex items-center gap-2">
                    <AlertCircle className="h-4 w-4 shrink-0" />
                    <span>{rollError}</span>
                  </div>
                )}

                <div className="flex justify-end gap-2 pt-2">
                  <Button type="button" variant="secondary" onClick={() => setRollPipe(null)}>
                    Cancel
                  </Button>
                  <Button type="submit" disabled={rollSaving}>
                    {rollSaving
                      ? 'Saving...'
                      : editingRoll
                        ? 'Update Roll'
                        : 'Save Roll'}
                  </Button>
                </div>
              </form>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {/* Roll History Modal */}
      <AnimatePresence>
        {historyTarget && (
          <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              onClick={() => setHistoryTarget(null)}
              className="fixed inset-0 bg-slate-900/40 backdrop-blur-xs"
            />
            <motion.div
              initial={{ opacity: 0, scale: 0.96 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 0.96 }}
              className="relative z-10 flex max-h-[85vh] w-full max-w-3xl flex-col rounded-2xl border border-[#E7E2DA] bg-white shadow-2xl"
            >
              <div className="flex items-start justify-between gap-4 border-b border-[#E7E2DA] p-6 pb-4">
                <div>
                  <div className="flex items-center gap-2">
                    <History className="h-4 w-4 text-[#B85D32]" />
                    <h2 className="text-lg font-bold text-slate-900">
                      Roll History — {historyTarget.roll.roll_name}
                    </h2>
                  </div>
                  <p className="mt-0.5 text-xs text-slate-500">
                    {historyTarget.pipe.pipe_code} — {historyTarget.pipe.pipe_name}
                  </p>
                  <div className="mt-3 flex flex-wrap items-center gap-2 text-xs font-mono">
                    <span className="rounded-lg bg-slate-100 px-2.5 py-1 text-slate-700">
                      Initial:{' '}
                      <strong>
                        {historyTarget.roll.initial_length_ft
                          ? formatLengthFt(historyTarget.roll.initial_length_ft, 2)
                          : '—'}
                      </strong>
                      {' / '}
                      <strong>
                        {historyTarget.roll.initial_weight_g
                          ? formatWeightG(historyTarget.roll.initial_weight_g)
                          : '—'}
                      </strong>
                    </span>
                    <span className="rounded-lg bg-amber-50 px-2.5 py-1 text-amber-800">
                      Used:{' '}
                      <strong>{formatLengthFt(historyTarget.roll.used_length_ft, 2)}</strong>
                      {' / '}
                      <strong>{formatWeightG(historyTarget.roll.used_weight_g)}</strong>
                    </span>
                    <span className="rounded-lg border border-emerald-200 bg-emerald-50 px-2.5 py-1 text-emerald-800">
                      Remaining:{' '}
                      <strong>
                        {historyTarget.roll.remaining_length_ft != null
                          ? formatLengthFt(historyTarget.roll.remaining_length_ft, 2)
                          : '—'}
                      </strong>
                      {' / '}
                      <strong>
                        {historyTarget.roll.remaining_weight_g != null
                          ? formatWeightG(historyTarget.roll.remaining_weight_g)
                          : '—'}
                      </strong>
                    </span>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setHistoryTarget(null)}
                  className="rounded-lg p-1.5 hover:bg-[#F3EFE9] cursor-pointer"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>

              <div className="flex-1 overflow-y-auto p-6">
                {rollHistoryLoading ? (
                  <div className="py-10 text-center text-sm text-slate-500">
                    Loading roll transaction history...
                  </div>
                ) : rollHistoryError ? (
                  <div className="rounded-xl border border-red-200 bg-red-50 p-3 text-xs text-red-700 flex items-center gap-2">
                    <AlertCircle className="h-4 w-4 shrink-0" />
                    <span>{rollHistoryError}</span>
                  </div>
                ) : rollHistoryEntries.length === 0 ? (
                  <div className="py-10 text-center text-sm text-slate-500">
                    No issue or return transactions recorded for this roll yet.
                  </div>
                ) : (
                  <div className="overflow-x-auto rounded-xl border border-[#E7E2DA]">
                    <table className="w-full text-left text-xs">
                      <thead className="border-b border-[#E7E2DA] bg-[#FAF8F5] text-slate-500 uppercase">
                        <tr>
                          <th className="px-3.5 py-2.5 font-semibold">Date &amp; Time</th>
                          <th className="px-3.5 py-2.5 font-semibold">Type</th>
                          <th className="px-3.5 py-2.5 font-semibold">Employee</th>
                          <th className="px-3.5 py-2.5 font-semibold">Site / Ref</th>
                          <th className="px-3.5 py-2.5 font-semibold text-right">Length / Weight</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-[#E7E2DA]">
                        {rollHistoryEntries.map((entry) => (
                          <tr
                            key={entry.id}
                            className={
                              entry.status === 'reversed'
                                ? 'bg-slate-50/70 opacity-65'
                                : 'hover:bg-[#FAF8F5]/60'
                            }
                          >
                            <td className="px-3.5 py-2.5 whitespace-nowrap text-slate-600">
                              {formatDateTimeInTz(entry.created_at, timezone)}
                            </td>
                            <td className="px-3.5 py-2.5 whitespace-nowrap">
                              {entry.status === 'reversed' ? (
                                <Badge variant="default">
                                  {entry.kind === 'issue' ? 'Issued (Reversed)' : 'Returned (Reversed)'}
                                </Badge>
                              ) : entry.kind === 'issue' ? (
                                <Badge variant="copper">Issued</Badge>
                              ) : (
                                <Badge variant="success">Returned</Badge>
                              )}
                            </td>
                            <td className="px-3.5 py-2.5 font-medium text-slate-900">
                              {entry.employee_name}
                            </td>
                            <td className="px-3.5 py-2.5 text-slate-600">
                              <p>{entry.site_name || '—'}</p>
                              {entry.job_reference && (
                                <p className="text-[11px] text-slate-400">{entry.job_reference}</p>
                              )}
                              {entry.notes && (
                                <p className="text-[11px] italic text-slate-400">{entry.notes}</p>
                              )}
                            </td>
                            <td className="px-3.5 py-2.5 text-right font-mono whitespace-nowrap">
                              <p
                                className={`font-semibold ${
                                  entry.kind === 'return' ? 'text-emerald-700' : 'text-slate-900'
                                }`}
                              >
                                {entry.kind === 'return' ? '+' : '-'}
                                {formatLengthFt(entry.length_ft, 2)}
                              </p>
                              <p className="text-[11px] text-slate-500">
                                {formatWeightG(entry.weight_g)}
                              </p>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>

              <div className="flex justify-end border-t border-[#E7E2DA] px-6 py-3">
                <Button type="button" variant="secondary" onClick={() => setHistoryTarget(null)}>
                  Close
                </Button>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {/* Delete Material Confirmation Modal */}
      <AnimatePresence>
        {deletingPipe && (
          <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              onClick={() => !pipeDeleting && setDeletingPipe(null)}
              className="fixed inset-0 bg-slate-900/40 backdrop-blur-xs"
            />
            <motion.div
              initial={{ opacity: 0, scale: 0.96 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 0.96 }}
              className="relative z-10 w-full max-w-md rounded-2xl border border-[#E7E2DA] bg-white p-6 shadow-2xl space-y-4"
            >
              <div className="flex items-center justify-between pb-3 border-b border-[#E7E2DA]">
                <h2 className="text-lg font-bold text-slate-900">
                  Delete Material &ldquo;{deletingPipe.pipe_name}&rdquo;?
                </h2>
                <button
                  type="button"
                  disabled={pipeDeleting}
                  onClick={() => setDeletingPipe(null)}
                  className="p-1.5 rounded-lg hover:bg-[#F3EFE9] cursor-pointer"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
              <p className="text-xs text-slate-600 leading-relaxed">
                This will permanently delete this material specification, its calibration revisions, and its rolls. If the material already has recorded transactions, mark it Inactive instead.
              </p>
              {pipeDeleteError && (
                <div className="rounded-xl border border-red-200 bg-red-50 p-3 text-xs text-red-700 flex items-center gap-2">
                  <AlertCircle className="h-4 w-4 shrink-0" />
                  <span>{pipeDeleteError}</span>
                </div>
              )}
              <div className="flex justify-end gap-2 pt-2">
                <Button
                  type="button"
                  variant="outline"
                  disabled={pipeDeleting}
                  onClick={() => setDeletingPipe(null)}
                >
                  Cancel
                </Button>
                <Button
                  type="button"
                  variant="danger"
                  disabled={pipeDeleting}
                  onClick={handleConfirmDeletePipe}
                >
                  <Trash2 className="h-4 w-4" />
                  {pipeDeleting ? 'Deleting...' : 'Delete Material'}
                </Button>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>
    </div>
  );
}
