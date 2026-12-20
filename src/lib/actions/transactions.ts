'use server';

import { revalidatePath } from 'next/cache';
import { assertServerRole } from '@/lib/supabase/auth';
import { createClient } from '@/lib/supabase/server';
import { calculateCopperLength, toGrams } from '@/lib/calc/copper';
import { issueTransactionSchema, returnTransactionSchema } from '@/lib/validations/schemas';
import type { IssueTransaction, ReturnTransaction } from '@/lib/supabase/types';
import type { ActionResult } from './employees';
import Decimal from 'decimal.js';

export async function createIssueTransactionAction(
  raw: unknown
): Promise<ActionResult<IssueTransaction>> {
  try {
    await assertServerRole(['admin', 'operator']);
    const parsed = issueTransactionSchema.safeParse(raw);
    if (!parsed.success) {
      return { ok: false, error: parsed.error.issues[0]?.message || 'Invalid issue payload' };
    }

    const input = parsed.data;
    const supabase = await createClient();

    // Fetch active calibration on server to recompute and validate before RPC
    const { data: cal } = await supabase
      .from('pipe_calibration_revisions')
      .select('grams_per_foot')
      .eq('pipe_specification_id', input.pipe_specification_id)
      .eq('is_active', true)
      .single<{ grams_per_foot: string }>();

    if (!cal) {
      return {
        ok: false,
        error: 'No active calibration exists for this pipe specification.',
      };
    }

    const calcResult = calculateCopperLength({
      method: input.measurement_method,
      unit: input.original_input_unit,
      gramsPerFoot: cal.grams_per_foot,
      grossWeight: input.gross_weight,
      tareWeight: input.tare_weight,
      beforeWeight: input.before_weight,
      afterWeight: input.after_weight,
    });

    if (!calcResult.ok) {
      return { ok: false, error: calcResult.error };
    }

    const { data, error } = await supabase.rpc('create_issue_transaction', {
      p_employee_id: input.employee_id,
      p_pipe_specification_id: input.pipe_specification_id,
      p_measurement_method: input.measurement_method,
      p_original_input_unit: input.original_input_unit,
      p_gross_weight_g: calcResult.data.grossWeightG
        ? Number(calcResult.data.grossWeightG)
        : null,
      p_tare_weight_g: calcResult.data.tareWeightG
        ? Number(calcResult.data.tareWeightG)
        : null,
      p_before_weight_g: calcResult.data.beforeWeightG
        ? Number(calcResult.data.beforeWeightG)
        : null,
      p_after_weight_g: calcResult.data.afterWeightG
        ? Number(calcResult.data.afterWeightG)
        : null,
      p_job_reference: input.job_reference || null,
      p_notes: input.notes || null,
      p_idempotency_key: input.idempotency_key,
      p_site_name: input.site_name,
    });

    if (error) {
      return { ok: false, error: error.message };
    }

    revalidatePath('/');
    revalidatePath('/sites');
    revalidatePath('/transactions');
    revalidatePath('/issues');
    revalidatePath('/returns');
    revalidatePath('/history');
    revalidatePath('/employees');
    revalidatePath(`/employees/${input.employee_id}`);
    revalidatePath('/reports');

    return { ok: true, data: data as IssueTransaction };
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : 'Failed to save issue transaction',
    };
  }
}

export async function createReturnTransactionAction(
  raw: unknown
): Promise<ActionResult<ReturnTransaction>> {
  try {
    await assertServerRole(['admin', 'operator']);
    const parsed = returnTransactionSchema.safeParse(raw);
    if (!parsed.success) {
      return { ok: false, error: parsed.error.issues[0]?.message || 'Invalid return payload' };
    }

    const input = parsed.data;
    let returnedG: Decimal;
    try {
      const dec = new Decimal(input.returned_weight);
      if (!dec.isFinite() || dec.lte(0)) {
        return { ok: false, error: 'Returned weight must be positive.' };
      }
      returnedG = toGrams(dec, input.original_input_unit);
    } catch {
      return { ok: false, error: 'Invalid numeric weight.' };
    }

    const supabase = await createClient();
    const { data, error } = await supabase.rpc('create_return_transaction', {
      p_issue_transaction_id: input.issue_transaction_id,
      p_original_input_unit: input.original_input_unit,
      p_returned_weight_g: Number(returnedG.toDecimalPlaces(4).toFixed(4)),
      p_notes: input.notes || null,
      p_idempotency_key: input.idempotency_key,
    });

    if (error) {
      return { ok: false, error: error.message };
    }

    const ret = data as ReturnTransaction;
    revalidatePath('/');
    revalidatePath('/sites');
    revalidatePath('/transactions');
    revalidatePath('/returns');
    revalidatePath('/issues');
    revalidatePath('/history');
    revalidatePath('/employees');
    revalidatePath(`/employees/${ret.employee_id}`);
    revalidatePath('/reports');

    return { ok: true, data: ret };
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : 'Failed to save return transaction',
    };
  }
}

export async function reverseTransactionAction(
  entityType: 'issue_transaction' | 'return_transaction',
  transactionId: string,
  reason: string
): Promise<ActionResult<Record<string, unknown>>> {
  try {
    await assertServerRole(['admin']);
    if (!reason || reason.trim().length < 3) {
      return { ok: false, error: 'Please provide a clear reversal reason (min 3 chars).' };
    }

    const supabase = await createClient();
    const { data, error } = await supabase.rpc('reverse_transaction', {
      p_entity_type: entityType,
      p_transaction_id: transactionId,
      p_reason: reason.trim(),
    });

    if (error) {
      return { ok: false, error: error.message };
    }

    revalidatePath('/');
    revalidatePath('/sites');
    revalidatePath('/transactions');
    revalidatePath('/issues');
    revalidatePath('/returns');
    revalidatePath('/history');
    revalidatePath('/employees');
    revalidatePath('/reports');
    revalidatePath('/audit-logs');

    return { ok: true, data: data as Record<string, unknown> };
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : 'Failed to reverse transaction',
    };
  }
}

export async function deleteIssueEntryAction(
  issueId: string
): Promise<ActionResult<boolean>> {
  try {
    await assertServerRole(['admin']);
    if (!issueId) {
      return { ok: false, error: 'Entry ID is required.' };
    }

    const supabase = await createClient();
    const { error } = await supabase.rpc('delete_issue_entry', {
      p_issue_id: issueId,
    });

    if (error) {
      return { ok: false, error: error.message };
    }

    revalidatePath('/');
    revalidatePath('/sites');
    revalidatePath('/transactions');
    revalidatePath('/issues');
    revalidatePath('/returns');
    revalidatePath('/history');
    revalidatePath('/employees');
    revalidatePath('/reports');
    revalidatePath('/audit-logs');

    return { ok: true, data: true };
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : 'Failed to delete entry',
    };
  }
}
