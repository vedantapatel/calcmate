'use client';

import { useMemo, useState } from 'react';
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
} from 'lucide-react';
import {
  activateCalibrationRevisionAction,
  createCalibrationRevisionAction,
  createPipeSpecificationAction,
  updatePipeSpecificationAction,
} from '@/lib/actions/pipes';
import { calculateSampleGramsPerFoot } from '@/lib/calc/copper';
import type {
  PipeCalibrationRevision,
  PipeSpecification,
} from '@/lib/supabase/types';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input, Textarea } from '@/components/ui/input';
import { Badge } from '@/components/ui/badge';
import { formatDateTimeInTz } from '@/lib/utils/format';

interface PipesClientProps {
  initialPipes: PipeSpecification[];
  initialRevisions: PipeCalibrationRevision[];
  timezone: string;
}

export function PipesClient({
  initialPipes,
  initialRevisions,
  timezone,
}: PipesClientProps) {
  const [pipes, setPipes] = useState<PipeSpecification[]>(initialPipes);
  const [revisions, setRevisions] =
    useState<PipeCalibrationRevision[]>(initialRevisions);
  const [search, setSearch] = useState('');
  const [toast, setToast] = useState<string | null>(null);

  // Pipe modal
  const [pipeModalOpen, setPipeModalOpen] = useState(false);
  const [editingPipe, setEditingPipe] = useState<PipeSpecification | null>(null);
  const [pipeCode, setPipeCode] = useState('');
  const [pipeName, setPipeName] = useState('');
  const [odMm, setOdMm] = useState('');
  const [wallMm, setWallMm] = useState('');
  const [materialType, setMaterialType] = useState('');
  const [grade, setGrade] = useState('');
  const [pipeStatus, setPipeStatus] = useState<'active' | 'inactive'>('active');
  const [pipeNotes, setPipeNotes] = useState('');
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

  const samplePreview = useMemo(() => {
    if (calMethod !== 'sample' || !sampleWeightG || !sampleLengthFt) return null;
    return calculateSampleGramsPerFoot(sampleWeightG, sampleLengthFt);
  }, [calMethod, sampleWeightG, sampleLengthFt]);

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
    setOdMm('');
    setWallMm('');
    setMaterialType('');
    setGrade('');
    setPipeStatus('active');
    setPipeNotes('');
    setPipeError(null);
    setPipeModalOpen(true);
  }

  function openEditPipe(pipe: PipeSpecification) {
    setEditingPipe(pipe);
    setPipeCode(pipe.pipe_code);
    setPipeName(pipe.pipe_name);
    setOdMm(pipe.outside_diameter_mm || '');
    setWallMm(pipe.wall_thickness_mm || '');
    setMaterialType(pipe.material_type || '');
    setGrade(pipe.material_grade || '');
    setPipeStatus(pipe.status);
    setPipeNotes(pipe.notes || '');
    setPipeError(null);
    setPipeModalOpen(true);
  }

  async function handleSavePipe(e: React.FormEvent) {
    e.preventDefault();
    setPipeSaving(true);
    setPipeError(null);

    const payload = {
      pipe_code: pipeCode,
      pipe_name: pipeName,
      outside_diameter_mm: odMm,
      wall_thickness_mm: wallMm,
      material_type: materialType,
      material_grade: grade,
      status: pipeStatus,
      notes: pipeNotes,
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
      setPipes((prev) => prev.map((p) => (p.id === editingPipe.id ? res.data : p)));
      setToast(`Updated ${res.data.pipe_name}`);
    } else {
      setPipes((prev) => [...prev, res.data]);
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
        <Button onClick={openCreatePipe}>
          <Plus className="h-4 w-4" />
          Add Material Specification
        </Button>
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
                    <div className="flex items-center gap-2.5">
                      <span className="font-mono text-xs font-bold px-2 py-0.5 rounded-md bg-slate-900 text-white">
                        {pipe.pipe_code}
                      </span>
                      <CardTitle>{pipe.pipe_name}</CardTitle>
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
                  </div>

                  <div className="flex items-center gap-2">
                    {activeRev ? (
                      <Badge variant="copper" className="text-xs py-1 px-3">
                        Active: {Number(activeRev.grams_per_foot).toFixed(4)} g/ft (Rev #{activeRev.revision_number})
                      </Badge>
                    ) : (
                      <Badge variant="danger">Uncalibrated</Badge>
                    )}
                    <Button variant="outline" size="sm" onClick={() => openEditPipe(pipe)}>
                      <Edit3 className="h-3.5 w-3.5" />
                      Edit
                    </Button>
                    <Button variant="primary" size="sm" onClick={() => openCalModal(pipe)}>
                      <Scale className="h-3.5 w-3.5" />
                      New Calibration
                    </Button>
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
                                ) : (
                                  <Button
                                    variant="ghost"
                                    size="sm"
                                    onClick={() => handleActivateRevision(rev)}
                                    className="h-7 text-xs"
                                  >
                                    <History className="h-3 w-3" />
                                    Activate
                                  </Button>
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
                    <Input
                      required
                      placeholder='e.g. 1/4" Soft Copper Coil'
                      value={pipeName}
                      onChange={(e) => setPipeName(e.target.value)}
                    />
                  </div>
                  <div className="space-y-1.5">
                    <label className="text-xs font-semibold">Type of Material</label>
                    <Input
                      placeholder="e.g. Copper Pipe, Insulation, PVC"
                      value={materialType}
                      onChange={(e) => setMaterialType(e.target.value)}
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
                <div className="space-y-1.5">
                  <label className="text-xs font-semibold">Notes</label>
                  <Textarea value={pipeNotes} onChange={(e) => setPipeNotes(e.target.value)} />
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
    </div>
  );
}
