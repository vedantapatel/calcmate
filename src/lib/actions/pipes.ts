'use server';

import { z } from 'zod';
import { revalidatePath } from 'next/cache';
import Decimal from 'decimal.js';
import { assertOperatorPermission, resolveUiAccessConfig } from '@/lib/supabase/auth';
import { createClient } from '@/lib/supabase/server';
import {
  calibrationSchema,
  materialRollSchema,
  pipeSpecificationSchema,
} from '@/lib/validations/schemas';
import { calculateSampleGramsPerFoot } from '@/lib/calc/copper';
import type {
  IssueTransaction,
  MaterialRoll,
  PipeCalibrationRevision,
  PipeSpecification,
  ReturnTransaction,
} from '@/lib/supabase/types';
import type { ActionResult } from './employees';

export async function createPipeSpecificationAction(
  raw: unknown
): Promise<ActionResult<PipeSpecification>> {
  try {
    const ctx = await assertOperatorPermission('canAddPipe');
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
        package_name: parsed.data.package_name || null,
        initial_weight_g: parsed.data.initial_weight_g || null,
        initial_length_ft: parsed.data.initial_length_ft || null,
        outside_diameter_mm: parsed.data.outside_diameter_mm || null,
        wall_thickness_mm: parsed.data.wall_thickness_mm || null,
        material_type: parsed.data.material_type || null,
        material_grade: parsed.data.material_grade || null,
        status: parsed.data.status,
        notes: parsed.data.notes || null,
        assigned_at: parsed.data.assigned_at
          ? new Date(parsed.data.assigned_at).toISOString()
          : new Date().toISOString(),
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
    const ctx = await assertOperatorPermission('canEditPipe');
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
        package_name: parsed.data.package_name || null,
        initial_weight_g: parsed.data.initial_weight_g || null,
        initial_length_ft: parsed.data.initial_length_ft || null,
        outside_diameter_mm: parsed.data.outside_diameter_mm || null,
        wall_thickness_mm: parsed.data.wall_thickness_mm || null,
        material_type: parsed.data.material_type || null,
        material_grade: parsed.data.material_grade || null,
        status: parsed.data.status,
        notes: parsed.data.notes || null,
        ...(parsed.data.assigned_at
          ? { assigned_at: new Date(parsed.data.assigned_at).toISOString() }
          : {}),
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
    const ctx = await assertOperatorPermission('canManageCalibrations');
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

    const rev = data as PipeCalibrationRevision;
    const calcRules = resolveUiAccessConfig(ctx.settings.ui_access_config).calculationRules;
    if (
      rev.is_active &&
      calcRules.calibrationChangeImpact === 'recalculate_open_issues'
    ) {
      const { data: openIssues } = await supabase
        .from('issue_transactions')
        .select('id, net_weight_g')
        .eq('pipe_specification_id', rev.pipe_specification_id)
        .eq('status', 'posted')
        .eq('is_completed', false);

      const gPerFt = new Decimal(rev.grams_per_foot);
      if (gPerFt.gt(0)) {
        for (const iss of openIssues || []) {
          const newLen = new Decimal(iss.net_weight_g)
            .div(gPerFt)
            .toDecimalPlaces(4, Decimal.ROUND_HALF_UP)
            .toFixed(4);
          await supabase
            .from('issue_transactions')
            .update({
              grams_per_foot_snapshot: rev.grams_per_foot,
              calculated_length_ft: newLen,
            })
            .eq('id', iss.id);
        }
      }
    }

    revalidatePath('/pipes');
    revalidatePath('/calculator');
    revalidatePath('/transactions');
    revalidatePath('/issues');
    revalidatePath('/sites');
    revalidatePath('/');
    return { ok: true, data: rev };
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
    const ctx = await assertOperatorPermission('canManageCalibrations');
    const supabase = await createClient();
    const { data, error } = await supabase.rpc('activate_calibration_revision', {
      p_revision_id: revisionId,
    });

    if (error) {
      return { ok: false, error: error.message };
    }

    const rev = data as PipeCalibrationRevision;
    const calcRules = resolveUiAccessConfig(ctx.settings.ui_access_config).calculationRules;
    if (calcRules.calibrationChangeImpact === 'recalculate_open_issues') {
      const { data: openIssues } = await supabase
        .from('issue_transactions')
        .select('id, net_weight_g')
        .eq('pipe_specification_id', rev.pipe_specification_id)
        .eq('status', 'posted')
        .eq('is_completed', false);

      const gPerFt = new Decimal(rev.grams_per_foot);
      if (gPerFt.gt(0)) {
        for (const iss of openIssues || []) {
          const newLen = new Decimal(iss.net_weight_g)
            .div(gPerFt)
            .toDecimalPlaces(4, Decimal.ROUND_HALF_UP)
            .toFixed(4);
          await supabase
            .from('issue_transactions')
            .update({
              grams_per_foot_snapshot: rev.grams_per_foot,
              calculated_length_ft: newLen,
            })
            .eq('id', iss.id);
        }
      }
    }

    revalidatePath('/pipes');
    revalidatePath('/calculator');
    revalidatePath('/transactions');
    revalidatePath('/issues');
    revalidatePath('/sites');
    revalidatePath('/');
    return { ok: true, data: rev };
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : 'Failed to activate calibration',
    };
  }
}

export async function createMaterialRollAction(
  raw: unknown
): Promise<ActionResult<MaterialRoll>> {
  try {
    const ctx = await assertOperatorPermission('canAddRoll');
    const parsed = materialRollSchema.safeParse(raw);
    if (!parsed.success) {
      return {
        ok: false,
        error: parsed.error.issues[0]?.message || 'Invalid roll data',
      };
    }

    const supabase = await createClient();
    const { data, error } = await supabase
      .from('material_rolls')
      .insert({
        pipe_specification_id: parsed.data.pipe_specification_id,
        organization_id: ctx.profile.organization_id,
        roll_name: parsed.data.roll_name,
        initial_weight_g: parsed.data.initial_weight_g || null,
        initial_length_ft: parsed.data.initial_length_ft || null,
        assigned_at: parsed.data.assigned_at
          ? new Date(parsed.data.assigned_at).toISOString()
          : new Date().toISOString(),
        created_by: ctx.userId,
      })
      .select()
      .single<MaterialRoll>();

    if (error) {
      return { ok: false, error: error.message };
    }

    revalidatePath('/pipes');
    revalidatePath('/calculator');
    revalidatePath('/transactions');
    revalidatePath('/issues');
    revalidatePath('/sites');
    revalidatePath('/');
    return { ok: true, data };
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : 'Failed to add roll',
    };
  }
}

export async function updateMaterialRollAction(
  rollId: string,
  raw: unknown
): Promise<ActionResult<MaterialRoll>> {
  try {
    await assertOperatorPermission('canEditRoll');
    const parsed = materialRollSchema.safeParse(raw);
    if (!parsed.success) {
      return {
        ok: false,
        error: parsed.error.issues[0]?.message || 'Invalid roll data',
      };
    }

    const supabase = await createClient();
    const { data, error } = await supabase
      .from('material_rolls')
      .update({
        roll_name: parsed.data.roll_name,
        initial_weight_g: parsed.data.initial_weight_g || null,
        initial_length_ft: parsed.data.initial_length_ft || null,
        ...(parsed.data.assigned_at
          ? { assigned_at: new Date(parsed.data.assigned_at).toISOString() }
          : {}),
      })
      .eq('id', rollId)
      .select()
      .single<MaterialRoll>();

    if (error) {
      return { ok: false, error: error.message };
    }

    revalidatePath('/pipes');
    revalidatePath('/calculator');
    revalidatePath('/transactions');
    revalidatePath('/issues');
    revalidatePath('/sites');
    revalidatePath('/');
    return { ok: true, data };
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : 'Failed to update roll',
    };
  }
}

export async function deleteMaterialRollAction(
  rollId: string
): Promise<ActionResult<{ id: string }>> {
  try {
    const ctx = await assertOperatorPermission('canDeleteRoll');
    const supabase = await createClient();
    const calcRules = resolveUiAccessConfig(ctx.settings.ui_access_config).calculationRules;
    if (calcRules.deleteRollPolicy === 'block_if_used') {
      const { count } = await supabase
        .from('issue_transactions')
        .select('*', { count: 'exact', head: true })
        .eq('roll_id', rollId);
      if ((count || 0) > 0) {
        return {
          ok: false,
          error:
            'Cannot delete roll because it has linked issue transactions (configured in Calculation & Dependency Rules).',
        };
      }
    }

    const { error } = await supabase
      .from('material_rolls')
      .delete()
      .eq('id', rollId);

    if (error) {
      return { ok: false, error: error.message };
    }

    revalidatePath('/pipes');
    revalidatePath('/calculator');
    revalidatePath('/transactions');
    revalidatePath('/issues');
    revalidatePath('/sites');
    revalidatePath('/');
    return { ok: true, data: { id: rollId } };
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : 'Failed to delete roll',
    };
  }
}

export async function togglePipeStatusAction(
  pipeId: string,
  status: 'active' | 'inactive'
): Promise<ActionResult<PipeSpecification>> {
  try {
    const ctx = await assertOperatorPermission('canTogglePipeStatus');
    const supabase = await createClient();

    const { data, error } = await supabase
      .from('pipe_specifications')
      .update({ status })
      .eq('id', pipeId)
      .select()
      .single<PipeSpecification>();

    if (error) {
      return { ok: false, error: error.message };
    }

    await supabase.from('audit_logs').insert({
      actor_user_id: ctx.userId,
      actor_name: ctx.profile.display_name,
      action: status === 'active' ? 'pipe_spec.activated' : 'pipe_spec.deactivated',
      entity_type: 'pipe_specification',
      entity_id: pipeId,
      after_values: data,
      organization_id: ctx.profile.organization_id,
    });

    revalidatePath('/pipes');
    revalidatePath('/calculator');
    revalidatePath('/transactions');
    revalidatePath('/issues');
    revalidatePath('/sites');
    revalidatePath('/');
    return { ok: true, data };
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : 'Failed to update material status',
    };
  }
}

export async function deletePipeSpecificationAction(
  pipeId: string
): Promise<ActionResult<{ id: string }>> {
  try {
    const ctx = await assertOperatorPermission('canDeletePipe');
    const supabase = await createClient();

    const { count } = await supabase
      .from('issue_transactions')
      .select('*', { count: 'exact', head: true })
      .eq('pipe_specification_id', pipeId);

    const calcRules = resolveUiAccessConfig(ctx.settings.ui_access_config).calculationRules;
    if ((count || 0) > 0) {
      if (calcRules.deletePipePolicy === 'deactivate_instead') {
        const { error: deactErr } = await supabase
          .from('pipe_specifications')
          .update({ status: 'inactive' })
          .eq('id', pipeId);
        if (deactErr) {
          return { ok: false, error: deactErr.message };
        }
        revalidatePath('/pipes');
        revalidatePath('/calculator');
        revalidatePath('/transactions');
        revalidatePath('/issues');
        revalidatePath('/sites');
        revalidatePath('/');
        return { ok: true, data: { id: pipeId } };
      }
      return {
        ok: false,
        error:
          'Cannot delete material because it has recorded transactions. Mark it Inactive instead.',
      };
    }

    const { data: before } = await supabase
      .from('pipe_specifications')
      .select('*')
      .eq('id', pipeId)
      .single<PipeSpecification>();

    const { error } = await supabase
      .from('pipe_specifications')
      .delete()
      .eq('id', pipeId);

    if (error) {
      return { ok: false, error: error.message };
    }

    await supabase.from('audit_logs').insert({
      actor_user_id: ctx.userId,
      actor_name: ctx.profile.display_name,
      action: 'pipe_spec.deleted',
      entity_type: 'pipe_specification',
      entity_id: pipeId,
      before_values: before || null,
      organization_id: ctx.profile.organization_id,
    });

    revalidatePath('/pipes');
    revalidatePath('/calculator');
    revalidatePath('/transactions');
    revalidatePath('/issues');
    revalidatePath('/sites');
    revalidatePath('/');
    return { ok: true, data: { id: pipeId } };
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : 'Failed to delete material',
    };
  }
}

export async function toggleMaterialRollStatusAction(
  rollId: string,
  status: 'active' | 'inactive'
): Promise<ActionResult<MaterialRoll>> {
  try {
    await assertOperatorPermission('canToggleRollStatus');
    const supabase = await createClient();
    const { data, error } = await supabase
      .from('material_rolls')
      .update({ status })
      .eq('id', rollId)
      .select()
      .single<MaterialRoll>();

    if (error) {
      return { ok: false, error: error.message };
    }

    revalidatePath('/pipes');
    revalidatePath('/calculator');
    revalidatePath('/transactions');
    revalidatePath('/issues');
    revalidatePath('/sites');
    revalidatePath('/');
    return { ok: true, data };
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : 'Failed to update roll status',
    };
  }
}

export interface RollHistoryData {
  issues: IssueTransaction[];
  returns: ReturnTransaction[];
}

export async function getRollHistoryAction(
  rollId: string
): Promise<ActionResult<RollHistoryData>> {
  try {
    await assertOperatorPermission('canManagePipes');
    const parsedId = z.string().uuid('Invalid roll ID').safeParse(rollId);
    if (!parsedId.success) {
      return { ok: false, error: 'Invalid roll ID' };
    }

    const supabase = await createClient();
    const { data: issues, error: issueError } = await supabase
      .from('issue_transactions')
      .select('*')
      .eq('roll_id', parsedId.data)
      .order('created_at', { ascending: false })
      .returns<IssueTransaction[]>();

    if (issueError) {
      return { ok: false, error: issueError.message };
    }

    const issueIds = (issues || []).map((i) => i.id);
    let returns: ReturnTransaction[] = [];

    if (issueIds.length > 0) {
      const { data: returnRows, error: returnError } = await supabase
        .from('return_transactions')
        .select('*')
        .in('issue_transaction_id', issueIds)
        .order('created_at', { ascending: false })
        .returns<ReturnTransaction[]>();

      if (returnError) {
        return { ok: false, error: returnError.message };
      }
      returns = returnRows || [];
    }

    return {
      ok: true,
      data: {
        issues: issues || [],
        returns,
      },
    };
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : 'Failed to load roll history',
    };
  }
}
