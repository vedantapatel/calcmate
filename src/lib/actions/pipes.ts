'use server';

import { revalidatePath } from 'next/cache';
import { assertServerRole } from '@/lib/supabase/auth';
import { createClient } from '@/lib/supabase/server';
import { calibrationSchema, pipeSpecificationSchema } from '@/lib/validations/schemas';
import { calculateSampleGramsPerFoot } from '@/lib/calc/copper';
import type { PipeCalibrationRevision, PipeSpecification } from '@/lib/supabase/types';
import type { ActionResult } from './employees';

export async function createPipeSpecificationAction(
  raw: unknown
): Promise<ActionResult<PipeSpecification>> {
  try {
    const ctx = await assertServerRole(['admin']);
    const parsed = pipeSpecificationSchema.safeParse(raw);
    if (!parsed.success) {
      return { ok: false, error: parsed.error.issues[0]?.message || 'Invalid pipe data' };
    }

    const supabase = await createClient();
    const { data, error } = await supabase
      .from('pipe_specifications')
      .insert({
        pipe_code: parsed.data.pipe_code.toUpperCase(),
        pipe_name: parsed.data.pipe_name,
        outside_diameter_mm: parsed.data.outside_diameter_mm || null,
        wall_thickness_mm: parsed.data.wall_thickness_mm || null,
        material_type: parsed.data.material_type || null,
        material_grade: parsed.data.material_grade || null,
        status: parsed.data.status,
        notes: parsed.data.notes || null,
        created_by: ctx.userId,
        organization_id: ctx.profile.organization_id,
      })
      .select()
      .single<PipeSpecification>();

    if (error) {
      if (error.code === '23505') {
        return {
          ok: false,
          error: 'A pipe specification with this code or name already exists.',
        };
      }
      return { ok: false, error: error.message };
    }

    await supabase.from('audit_logs').insert({
      actor_user_id: ctx.userId,
      actor_name: ctx.profile.display_name,
      action: 'pipe_spec.created',
      entity_type: 'pipe_specification',
      entity_id: data.id,
      after_values: data,
    });

    revalidatePath('/pipes');
    revalidatePath('/calculator');
    revalidatePath('/');
    return { ok: true, data };
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : 'Failed to create pipe' };
  }
}

export async function updatePipeSpecificationAction(
  id: string,
  raw: unknown
): Promise<ActionResult<PipeSpecification>> {
  try {
    const ctx = await assertServerRole(['admin']);
    const parsed = pipeSpecificationSchema.safeParse(raw);
    if (!parsed.success) {
      return { ok: false, error: parsed.error.issues[0]?.message || 'Invalid pipe data' };
    }

    const supabase = await createClient();
    const { data: before } = await supabase
      .from('pipe_specifications')
      .select('*')
      .eq('id', id)
      .single<PipeSpecification>();

    if (!before) {
      return { ok: false, error: 'Pipe specification not found.' };
    }

    const { data, error } = await supabase
      .from('pipe_specifications')
      .update({
        pipe_code: parsed.data.pipe_code.toUpperCase(),
        pipe_name: parsed.data.pipe_name,
        outside_diameter_mm: parsed.data.outside_diameter_mm || null,
        wall_thickness_mm: parsed.data.wall_thickness_mm || null,
        material_type: parsed.data.material_type || null,
        material_grade: parsed.data.material_grade || null,
        status: parsed.data.status,
        notes: parsed.data.notes || null,
      })
      .eq('id', id)
      .select()
      .single<PipeSpecification>();

    if (error) {
      if (error.code === '23505') {
        return {
          ok: false,
          error: 'A pipe specification with this code or name already exists.',
        };
      }
      return { ok: false, error: error.message };
    }

    await supabase.from('audit_logs').insert({
      actor_user_id: ctx.userId,
      actor_name: ctx.profile.display_name,
      action: 'pipe_spec.updated',
      entity_type: 'pipe_specification',
      entity_id: id,
      before_values: before,
      after_values: data,
    });

    revalidatePath('/pipes');
    revalidatePath('/calculator');
    revalidatePath('/');
    return { ok: true, data };
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : 'Failed to update pipe' };
  }
}

export async function createCalibrationRevisionAction(
  raw: unknown
): Promise<ActionResult<PipeCalibrationRevision>> {
  try {
    await assertServerRole(['admin']);
    const parsed = calibrationSchema.safeParse(raw);
    if (!parsed.success) {
      return { ok: false, error: parsed.error.issues[0]?.message || 'Invalid calibration data' };
    }

    if (parsed.data.calibration_method === 'sample') {
      const sampleRes = calculateSampleGramsPerFoot(
        parsed.data.sample_weight_g || '',
        parsed.data.sample_length_ft || ''
      );
      if (!sampleRes.ok) {
        return { ok: false, error: sampleRes.error };
      }
    }

    const supabase = await createClient();
    const { data, error } = await supabase.rpc('create_calibration_revision', {
      p_pipe_specification_id: parsed.data.pipe_specification_id,
      p_calibration_method: parsed.data.calibration_method,
      p_grams_per_foot:
        parsed.data.calibration_method === 'manual'
          ? Number(parsed.data.grams_per_foot)
          : null,
      p_sample_weight_g:
        parsed.data.calibration_method === 'sample'
          ? Number(parsed.data.sample_weight_g)
          : null,
      p_sample_length_ft:
        parsed.data.calibration_method === 'sample'
          ? Number(parsed.data.sample_length_ft)
          : null,
      p_notes: parsed.data.notes || null,
      p_activate: parsed.data.activate,
    });

    if (error) {
      return { ok: false, error: error.message };
    }

    revalidatePath('/pipes');
    revalidatePath('/calculator');
    revalidatePath('/transactions');
    revalidatePath('/issues');
    revalidatePath('/');
    return { ok: true, data: data as PipeCalibrationRevision };
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : 'Failed to create calibration',
    };
  }
}

export async function activateCalibrationRevisionAction(
  revisionId: string
): Promise<ActionResult<PipeCalibrationRevision>> {
  try {
    await assertServerRole(['admin']);
    const supabase = await createClient();
    const { data, error } = await supabase.rpc('activate_calibration_revision', {
      p_revision_id: revisionId,
    });

    if (error) {
      return { ok: false, error: error.message };
    }

    revalidatePath('/pipes');
    revalidatePath('/calculator');
    revalidatePath('/transactions');
    revalidatePath('/issues');
    revalidatePath('/');
    return { ok: true, data: data as PipeCalibrationRevision };
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : 'Failed to activate calibration',
    };
  }
}
