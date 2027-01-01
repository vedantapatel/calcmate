'use server';

import { revalidatePath } from 'next/cache';
import { assertOperatorPermission, assertServerRole, resolveUiAccessConfig } from '@/lib/supabase/auth';
import { createClient } from '@/lib/supabase/server';
import { calculateCopperLength, toGrams } from '@/lib/calc/copper';
import {
  employeeReturnRequestSchema,
  issueTransactionSchema,
  returnTransactionSchema,
  updateIssueEntrySchema,
  updateReturnEntrySchema,
} from '@/lib/validations/schemas';
import type {
  EmployeeReturnRequest,
  IssueTransaction,
  ReturnTransaction,
} from '@/lib/supabase/types';
import type { ActionResult } from './employees';
import Decimal from 'decimal.js';

export async function createIssueTransactionAction(
  raw: unknown
): Promise<ActionResult<IssueTransaction>> {
  try {
    const ctx = await assertOperatorPermission('canIssueMaterial');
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

    const isLengthPrimary =
      input.measurement_method === 'direct' &&
      input.input_mode === 'length' &&
      Boolean(input.length_ft?.trim());

    let exactLengthFtDec: Decimal | null = null;
    let exactNetWeightGDec: Decimal;
    let exactGrossWeightGDec: Decimal | null = null;
    let exactTareWeightGDec: Decimal | null = null;
    let beforeWeightGNum: number | null = null;
    let afterWeightGNum: number | null = null;

    if (isLengthPrimary && input.length_ft) {
      let lenDec: Decimal;
      try {
        lenDec = new Decimal(input.length_ft.trim());
      } catch {
        return { ok: false, error: 'Invalid length value.' };
      }
      if (!lenDec.isFinite() || lenDec.lte(0)) {
        return { ok: false, error: 'Length must be greater than zero.' };
      }
      const tareRaw = input.tare_weight?.trim()
        ? new Decimal(input.tare_weight.trim())
        : new Decimal(0);
      if (!tareRaw.isFinite() || tareRaw.lt(0)) {
        return { ok: false, error: 'Tare weight cannot be negative.' };
      }
      exactLengthFtDec = lenDec;
      exactNetWeightGDec = lenDec.times(cal.grams_per_foot);
      exactTareWeightGDec = toGrams(tareRaw, input.original_input_unit);
      exactGrossWeightGDec = exactNetWeightGDec.plus(exactTareWeightGDec);
    } else {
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

      exactLengthFtDec = new Decimal(calcResult.data.calculatedLengthFt);
      exactNetWeightGDec = new Decimal(calcResult.data.netWeightG);
      exactGrossWeightGDec = calcResult.data.grossWeightG
        ? new Decimal(calcResult.data.grossWeightG)
        : null;
      exactTareWeightGDec = calcResult.data.tareWeightG
        ? new Decimal(calcResult.data.tareWeightG)
        : null;
      beforeWeightGNum = calcResult.data.beforeWeightG
        ? Number(calcResult.data.beforeWeightG)
        : null;
      afterWeightGNum = calcResult.data.afterWeightG
        ? Number(calcResult.data.afterWeightG)
        : null;
    }

    const calcDataNetWeightG = exactNetWeightGDec
      .toDecimalPlaces(4, Decimal.ROUND_HALF_UP)
      .toFixed(4);
    const calcDataLengthFt = exactLengthFtDec
      .toDecimalPlaces(4, Decimal.ROUND_HALF_UP)
      .toFixed(4);

    if (!input.roll_id) {
      const [{ data: settingsReq }, { data: pipeRolls }] = await Promise.all([
        supabase
          .from('app_settings')
          .select('require_roll_selection')
          .limit(1)
          .maybeSingle<{ require_roll_selection?: boolean }>(),
        supabase
          .from('material_rolls')
          .select('id')
          .eq('pipe_specification_id', input.pipe_specification_id)
          .limit(1),
      ]);
      if (settingsReq?.require_roll_selection && (pipeRolls?.length || 0) > 0) {
        return {
          ok: false,
          error: 'Selecting a roll is compulsory for this material.',
        };
      }
    }

    let resolvedRoll: { id: string; roll_name: string } | null = null;
    if (input.roll_id) {
      const [{ data: roll }, { data: rollIssues }, { data: settingsRow }] =
        await Promise.all([
          supabase
            .from('material_rolls')
            .select('id, roll_name, initial_weight_g, initial_length_ft')
            .eq('id', input.roll_id)
            .single<{
              id: string;
              roll_name: string;
              initial_weight_g: string | null;
              initial_length_ft: string | null;
            }>(),
          supabase
            .from('issue_transactions')
            .select('id, net_weight_g, calculated_length_ft')
            .eq('roll_id', input.roll_id)
            .eq('status', 'posted'),
          supabase
            .from('app_settings')
            .select('restock_returns_to_roll')
            .limit(1)
            .maybeSingle<{ restock_returns_to_roll?: boolean }>(),
        ]);

      if (!roll) {
        return { ok: false, error: 'Selected roll was not found.' };
      }
      resolvedRoll = { id: roll.id, roll_name: roll.roll_name };

      let usedW = new Decimal(0);
      let usedL = new Decimal(0);
      const issueIds: string[] = [];
      for (const iss of rollIssues || []) {
        issueIds.push(iss.id);
        usedW = usedW.plus(iss.net_weight_g);
        usedL = usedL.plus(iss.calculated_length_ft);
      }

      const restockReturns = settingsRow?.restock_returns_to_roll ?? true;
      if (restockReturns && issueIds.length > 0) {
        const { data: rollReturns } = await supabase
          .from('return_transactions')
          .select('returned_weight_g, returned_length_ft')
          .in('issue_transaction_id', issueIds)
          .eq('status', 'posted');

        for (const ret of rollReturns || []) {
          usedW = Decimal.max(0, usedW.minus(ret.returned_weight_g));
          usedL = Decimal.max(0, usedL.minus(ret.returned_length_ft));
        }
      }

      const allowNegativeRollStock =
        resolveUiAccessConfig(ctx.settings.ui_access_config).calculationRules
          .allowNegativeRollStock;

      if (!allowNegativeRollStock) {
        if (roll.initial_weight_g !== null && roll.initial_weight_g !== undefined) {
          const remW = Decimal.max(0, new Decimal(roll.initial_weight_g).minus(usedW));
          if (new Decimal(calcDataNetWeightG).gt(remW)) {
            return {
              ok: false,
              error: `Issue weight (${calcDataNetWeightG} g) exceeds remaining balance in roll "${roll.roll_name}" (${remW.toFixed(2)} g).`,
            };
          }
        } else if (
          roll.initial_length_ft !== null &&
          roll.initial_length_ft !== undefined
        ) {
          const remL = Decimal.max(0, new Decimal(roll.initial_length_ft).minus(usedL));
          if (new Decimal(calcDataLengthFt).gt(remL)) {
            return {
              ok: false,
              error: `Issue length (${calcDataLengthFt} ft) exceeds remaining balance in roll "${roll.roll_name}" (${remL.toFixed(2)} ft).`,
            };
          }
        }
      }
    }

    const { data, error } = await supabase.rpc('create_issue_transaction', {
      p_employee_id: input.employee_id,
      p_pipe_specification_id: input.pipe_specification_id,
      p_measurement_method: input.measurement_method,
      p_original_input_unit: input.original_input_unit,
      p_gross_weight_g: exactGrossWeightGDec
        ? Number(exactGrossWeightGDec.toDecimalPlaces(4, Decimal.ROUND_HALF_UP).toFixed(4))
        : null,
      p_tare_weight_g: exactTareWeightGDec
        ? Number(exactTareWeightGDec.toDecimalPlaces(4, Decimal.ROUND_HALF_UP).toFixed(4))
        : null,
      p_before_weight_g: beforeWeightGNum,
      p_after_weight_g: afterWeightGNum,
      p_job_reference: input.job_reference || null,
      p_notes: input.notes || null,
      p_idempotency_key: input.idempotency_key,
      p_site_name: input.site_name,
    });

    if (error) {
      return { ok: false, error: error.message };
    }

    let finalTx = data as IssueTransaction;

    const patchFields: Record<string, unknown> = {
      created_by_name_snapshot: ctx.profile.display_name,
    };
    if (resolvedRoll) {
      patchFields.roll_id = resolvedRoll.id;
      patchFields.roll_name_snapshot = resolvedRoll.roll_name;
    }
    if (isLengthPrimary) {
      patchFields.calculated_length_ft = calcDataLengthFt;
      patchFields.net_weight_g = calcDataNetWeightG;
      if (exactGrossWeightGDec) {
        patchFields.gross_weight_g = exactGrossWeightGDec
          .toDecimalPlaces(4, Decimal.ROUND_HALF_UP)
          .toFixed(4);
      }
    }

    if (Object.keys(patchFields).length > 0) {
      const { data: updatedTx } = await supabase
        .from('issue_transactions')
        .update(patchFields)
        .eq('id', finalTx.id)
        .select()
        .single<IssueTransaction>();

      if (updatedTx) {
        finalTx = updatedTx;
      }
    }

    revalidatePath('/');
    revalidatePath('/pipes');
    revalidatePath('/sites');
    revalidatePath('/transactions');
    revalidatePath('/issues');
    revalidatePath('/returns');
    revalidatePath('/history');
    revalidatePath('/employees');
    revalidatePath(`/employees/${input.employee_id}`);
    revalidatePath('/reports');

    return { ok: true, data: finalTx };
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
    const ctx = await assertOperatorPermission('canReturnMaterial');
    const parsed = returnTransactionSchema.safeParse(raw);
    if (!parsed.success) {
      return { ok: false, error: parsed.error.issues[0]?.message || 'Invalid return payload' };
    }

    const input = parsed.data;
    const supabase = await createClient();
    const isLengthPrimary =
      input.input_mode === 'length' && Boolean(input.length_ft?.trim());

    let returnedG: Decimal;
    let exactReturnLengthFt: Decimal | null = null;

    if (isLengthPrimary && input.length_ft) {
      let lenDec: Decimal;
      try {
        lenDec = new Decimal(input.length_ft.trim());
      } catch {
        return { ok: false, error: 'Invalid length value.' };
      }
      if (!lenDec.isFinite() || lenDec.lte(0)) {
        return { ok: false, error: 'Returned length must be positive.' };
      }
      const { data: parentIssue } = await supabase
        .from('issue_transactions')
        .select('grams_per_foot_snapshot')
        .eq('id', input.issue_transaction_id)
        .single<{ grams_per_foot_snapshot: string }>();
      if (!parentIssue) {
        return { ok: false, error: 'Original issue transaction not found.' };
      }
      exactReturnLengthFt = lenDec;
      returnedG = lenDec.times(parentIssue.grams_per_foot_snapshot);
    } else {
      try {
        const dec = new Decimal(input.returned_weight);
        if (!dec.isFinite() || dec.lte(0)) {
          return { ok: false, error: 'Returned weight must be positive.' };
        }
        returnedG = toGrams(dec, input.original_input_unit);
      } catch {
        return { ok: false, error: 'Invalid numeric weight.' };
      }
    }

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

    let ret = data as ReturnTransaction;
    const returnPatch: Record<string, unknown> = {
      created_by_name_snapshot: ctx.profile.display_name,
    };
    if (isLengthPrimary && exactReturnLengthFt) {
      returnPatch.returned_length_ft = exactReturnLengthFt
        .toDecimalPlaces(4, Decimal.ROUND_HALF_UP)
        .toFixed(4);
      returnPatch.returned_weight_g = returnedG
        .toDecimalPlaces(4, Decimal.ROUND_HALF_UP)
        .toFixed(4);
    }
    const { data: updatedRet } = await supabase
      .from('return_transactions')
      .update(returnPatch)
      .eq('id', ret.id)
      .select()
      .single<ReturnTransaction>();
    if (updatedRet) ret = updatedRet;

    // Save explicit pending/complete choice on the parent issue entry
    await supabase
      .from('issue_transactions')
      .update({ is_completed: input.mark_completed })
      .eq('id', input.issue_transaction_id);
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
    const ctx = await assertOperatorPermission('canReverseTransaction');
    if (!reason || reason.trim().length < 3) {
      return { ok: false, error: 'Please provide a clear reversal reason (min 3 chars).' };
    }

    const supabase = await createClient();
    const calcRules = resolveUiAccessConfig(ctx.settings.ui_access_config).calculationRules;

    if (
      entityType === 'issue_transaction' &&
      calcRules.reverseIssueWithReturnsPolicy === 'cascade_reverse_returns'
    ) {
      const { data: linkedReturns } = await supabase
        .from('return_transactions')
        .select('id')
        .eq('issue_transaction_id', transactionId)
        .eq('status', 'posted');

      for (const ret of linkedReturns || []) {
        const { error: retErr } = await supabase.rpc('reverse_transaction', {
          p_entity_type: 'return_transaction',
          p_transaction_id: ret.id,
          p_reason: `Cascade reversal: ${reason.trim()}`,
        });
        if (retErr) {
          return { ok: false, error: retErr.message };
        }
      }
    }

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
    const ctx = await assertOperatorPermission('canDeleteIssueEntry');
    if (!issueId) {
      return { ok: false, error: 'Entry ID is required.' };
    }

    const supabase = await createClient();
    const calcRules = resolveUiAccessConfig(ctx.settings.ui_access_config).calculationRules;
    if (calcRules.deleteIssueWithReturnsPolicy === 'block_if_returns') {
      const { count } = await supabase
        .from('return_transactions')
        .select('*', { count: 'exact', head: true })
        .eq('issue_transaction_id', issueId)
        .eq('status', 'posted');
      if ((count || 0) > 0) {
        return {
          ok: false,
          error:
            'Cannot delete this issue entry because it has linked return entries (configured in Calculation & Dependency Rules).',
        };
      }
    }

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

export async function createEmployeeReturnRequestAction(
  raw: unknown
): Promise<ActionResult<EmployeeReturnRequest>> {
  try {
    const ctx = await assertServerRole(['employee', 'admin', 'operator']);
    const parsed = employeeReturnRequestSchema.safeParse(raw);
    if (!parsed.success) {
      return {
        ok: false,
        error: parsed.error.issues[0]?.message || 'Invalid return request',
      };
    }

    const input = parsed.data;
    let requestedG: Decimal;
    try {
      const dec = new Decimal(input.returned_weight);
      if (!dec.isFinite() || dec.lte(0)) {
        return { ok: false, error: 'Return weight must be greater than zero.' };
      }
      requestedG = toGrams(dec, input.original_input_unit);
    } catch {
      return { ok: false, error: 'Invalid numeric weight.' };
    }

    const supabase = await createClient();

    // Fetch the issue transaction
    const { data: issue } = await supabase
      .from('issue_transactions')
      .select('*')
      .eq('id', input.issue_transaction_id)
      .eq('status', 'posted')
      .single<IssueTransaction>();

    if (!issue) {
      return { ok: false, error: 'Issued material entry not found.' };
    }

    // If employee role, strictly enforce that this issue belongs to THIS employee
    if (ctx.profile.role === 'employee') {
      const { data: emp } = await supabase
        .from('employees')
        .select('id')
        .eq('user_id', ctx.userId)
        .single<{ id: string }>();

      if (!emp || emp.id !== issue.employee_id) {
        return {
          ok: false,
          error: 'You can only return material that was issued to you.',
        };
      }
    }

    // Compute already returned (posted) + already pending requests for this issue
    const [{ data: postedReturns }, { data: pendingReqs }] = await Promise.all([
      supabase
        .from('return_transactions')
        .select('returned_weight_g')
        .eq('issue_transaction_id', issue.id)
        .eq('status', 'posted'),
      supabase
        .from('employee_return_requests')
        .select('requested_weight_g')
        .eq('issue_transaction_id', issue.id)
        .eq('status', 'pending'),
    ]);

    let alreadyReturnedG = new Decimal(0);
    for (const r of postedReturns || []) {
      alreadyReturnedG = alreadyReturnedG.plus(r.returned_weight_g);
    }

    let pendingRequestedG = new Decimal(0);
    for (const p of pendingReqs || []) {
      pendingRequestedG = pendingRequestedG.plus(p.requested_weight_g);
    }

    const remainingAvailableG = Decimal.max(
      0,
      new Decimal(issue.net_weight_g).minus(alreadyReturnedG).minus(pendingRequestedG)
    );

    if (requestedG.gt(remainingAvailableG)) {
      return {
        ok: false,
        error: `Requested return (${requestedG.toFixed(2)} g) exceeds your available remaining balance (${remainingAvailableG.toFixed(2)} g).`,
      };
    }

    const cal = new Decimal(issue.grams_per_foot_snapshot);
    const isLengthPrimary =
      input.input_mode === 'length' && Boolean(input.length_ft?.trim());
    let finalRequestedG = requestedG;
    let requestedLenFt = requestedG.div(cal);

    if (isLengthPrimary && input.length_ft) {
      try {
        const lenDec = new Decimal(input.length_ft.trim());
        if (lenDec.isFinite() && lenDec.gt(0)) {
          requestedLenFt = lenDec;
          finalRequestedG = lenDec.times(cal);
        }
      } catch {
        // fallback to weight-derived
      }
    }

    const { data, error } = await supabase
      .from('employee_return_requests')
      .insert({
        organization_id: ctx.profile.organization_id,
        employee_id: issue.employee_id,
        issue_transaction_id: issue.id,
        site_name: issue.site_name || 'Unknown Site',
        pipe_specification_id: issue.pipe_specification_id,
        pipe_code_snapshot: issue.pipe_code_snapshot,
        pipe_name_snapshot: issue.pipe_name_snapshot,
        grams_per_foot_snapshot: issue.grams_per_foot_snapshot,
        original_input_unit: input.original_input_unit,
        requested_weight_g: finalRequestedG
          .toDecimalPlaces(4, Decimal.ROUND_HALF_UP)
          .toFixed(4),
        requested_length_ft: requestedLenFt
          .toDecimalPlaces(4, Decimal.ROUND_HALF_UP)
          .toFixed(4),
        notes: input.notes || null,
        status: 'pending',
        created_by: ctx.userId,
      })
      .select()
      .single<EmployeeReturnRequest>();

    if (error) {
      return { ok: false, error: error.message };
    }

    revalidatePath('/my-history');
    revalidatePath('/sites');
    return { ok: true, data };
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : 'Failed to submit return request',
    };
  }
}

export async function reviewEmployeeReturnRequestAction(
  requestId: string,
  decision: 'verified' | 'rejected',
  rejectionReason?: string
): Promise<ActionResult<EmployeeReturnRequest>> {
  try {
    const ctx = await assertOperatorPermission('canReviewReturnRequests');
    const supabase = await createClient();

    const { data: req } = await supabase
      .from('employee_return_requests')
      .select('*')
      .eq('id', requestId)
      .single<EmployeeReturnRequest>();

    if (!req) {
      return { ok: false, error: 'Return request not found.' };
    }
    if (req.status !== 'pending') {
      return { ok: false, error: `This request has already been ${req.status}.` };
    }

    if (decision === 'rejected') {
      const { data: updated, error } = await supabase
        .from('employee_return_requests')
        .update({
          status: 'rejected',
          rejection_reason: rejectionReason?.trim() || 'Rejected by admin',
          reviewed_by: ctx.userId,
          reviewed_at: new Date().toISOString(),
        })
        .eq('id', requestId)
        .select()
        .single<EmployeeReturnRequest>();

      if (error) {
        return { ok: false, error: error.message };
      }

      revalidatePath('/sites');
      revalidatePath('/my-history');
      return { ok: true, data: updated };
    }

    // Verified: post official return_transaction via RPC
    const { data: retData, error: rpcError } = await supabase.rpc(
      'create_return_transaction',
      {
        p_issue_transaction_id: req.issue_transaction_id,
        p_original_input_unit: req.original_input_unit,
        p_returned_weight_g: Number(req.requested_weight_g),
        p_notes: req.notes
          ? `${req.notes} (Verified employee return)`
          : 'Verified employee return',
        p_idempotency_key: crypto.randomUUID(),
      }
    );

    if (rpcError) {
      return { ok: false, error: rpcError.message };
    }

    const retTx = retData as ReturnTransaction;

    // Preserve exact requested length & weight on the posted return
    await supabase
      .from('return_transactions')
      .update({
        returned_length_ft: req.requested_length_ft,
        returned_weight_g: req.requested_weight_g,
        created_by_name_snapshot: ctx.profile.display_name,
      })
      .eq('id', retTx.id);

    const { data: updated, error: updateErr } = await supabase
      .from('employee_return_requests')
      .update({
        status: 'verified',
        return_transaction_id: retTx.id,
        reviewed_by: ctx.userId,
        reviewed_at: new Date().toISOString(),
      })
      .eq('id', requestId)
      .select()
      .single<EmployeeReturnRequest>();

    if (updateErr) {
      return { ok: false, error: updateErr.message };
    }

    revalidatePath('/');
    revalidatePath('/sites');
    revalidatePath('/my-history');
    revalidatePath('/transactions');
    revalidatePath('/pipes');
    revalidatePath('/reports');
    revalidatePath('/employees');
    revalidatePath(`/employees/${req.employee_id}`);
    return { ok: true, data: updated };
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : 'Failed to review return request',
    };
  }
}

export async function updateIssueEntryAction(
  raw: unknown
): Promise<ActionResult<IssueTransaction>> {
  try {
    const ctx = await assertOperatorPermission('canEditIssueEntry');
    const parsed = updateIssueEntrySchema.safeParse(raw);
    if (!parsed.success) {
      return {
        ok: false,
        error: parsed.error.issues[0]?.message || 'Invalid entry data',
      };
    }

    const input = parsed.data;
    const supabase = await createClient();

    const { data: before } = await supabase
      .from('issue_transactions')
      .select('*')
      .eq('id', input.issue_id)
      .single<IssueTransaction>();

    if (!before) {
      return { ok: false, error: 'Entry not found.' };
    }
    if (before.status === 'reversed') {
      return { ok: false, error: 'Reversed entries cannot be edited.' };
    }

    const [{ data: emp }, { data: pipe }, { data: cal }, { data: postedReturns }] =
      await Promise.all([
        supabase
          .from('employees')
          .select('id, full_name')
          .eq('id', input.employee_id)
          .single<{ id: string; full_name: string }>(),
        supabase
          .from('pipe_specifications')
          .select('id, pipe_code, pipe_name')
          .eq('id', input.pipe_specification_id)
          .single<{ id: string; pipe_code: string; pipe_name: string }>(),
        supabase
          .from('pipe_calibration_revisions')
          .select('id, grams_per_foot')
          .eq('pipe_specification_id', input.pipe_specification_id)
          .eq('is_active', true)
          .single<{ id: string; grams_per_foot: string }>(),
        supabase
          .from('return_transactions')
          .select('returned_weight_g')
          .eq('issue_transaction_id', input.issue_id)
          .eq('status', 'posted'),
      ]);

    if (!emp) return { ok: false, error: 'Employee not found.' };
    if (!pipe) return { ok: false, error: 'Material specification not found.' };
    if (!cal) {
      return {
        ok: false,
        error: 'No active calibration exists for the selected material.',
      };
    }

    const isLengthPrimary =
      input.input_mode === 'length' && Boolean(input.length_ft?.trim());

    let newNetG: Decimal;
    let newLengthFt: Decimal;
    let newGrossGStr: string;
    let newTareGStr: string;

    if (isLengthPrimary && input.length_ft) {
      let lenDec: Decimal;
      try {
        lenDec = new Decimal(input.length_ft.trim());
      } catch {
        return { ok: false, error: 'Invalid length value.' };
      }
      if (!lenDec.isFinite() || lenDec.lte(0)) {
        return { ok: false, error: 'Length must be greater than zero.' };
      }
      const tareRaw = input.tare_weight?.trim()
        ? new Decimal(input.tare_weight.trim())
        : new Decimal(0);
      if (!tareRaw.isFinite() || tareRaw.lt(0)) {
        return { ok: false, error: 'Tare weight cannot be negative.' };
      }
      newLengthFt = lenDec;
      newNetG = lenDec.times(cal.grams_per_foot);
      const tareG = toGrams(tareRaw, input.original_input_unit);
      newTareGStr = tareG.toDecimalPlaces(4, Decimal.ROUND_HALF_UP).toFixed(4);
      newGrossGStr = newNetG
        .plus(tareG)
        .toDecimalPlaces(4, Decimal.ROUND_HALF_UP)
        .toFixed(4);
    } else {
      const calcResult = calculateCopperLength({
        method: 'direct',
        unit: input.original_input_unit,
        gramsPerFoot: cal.grams_per_foot,
        grossWeight: input.gross_weight,
        tareWeight: input.tare_weight || '0',
      });

      if (!calcResult.ok) {
        return { ok: false, error: calcResult.error };
      }

      newNetG = new Decimal(calcResult.data.netWeightG);
      newLengthFt = new Decimal(calcResult.data.calculatedLengthFt);
      newGrossGStr = calcResult.data.grossWeightG || calcResult.data.netWeightG;
      newTareGStr = calcResult.data.tareWeightG || '0.0000';
    }

    const newNetGStr = newNetG.toDecimalPlaces(4, Decimal.ROUND_HALF_UP).toFixed(4);
    const newLengthFtStr = newLengthFt
      .toDecimalPlaces(4, Decimal.ROUND_HALF_UP)
      .toFixed(4);

    let alreadyReturnedG = new Decimal(0);
    for (const r of postedReturns || []) {
      alreadyReturnedG = alreadyReturnedG.plus(r.returned_weight_g);
    }

    if (newNetG.lt(alreadyReturnedG)) {
      return {
        ok: false,
        error: `New weight (${newNetG.toFixed(2)} g) cannot be less than already returned weight (${alreadyReturnedG.toFixed(2)} g).`,
      };
    }

    let resolvedRoll: { id: string; roll_name: string } | null = null;
    if (input.roll_id) {
      const [{ data: roll }, { data: rollIssues }, { data: settingsRow }] =
        await Promise.all([
          supabase
            .from('material_rolls')
            .select('id, roll_name, initial_weight_g, initial_length_ft')
            .eq('id', input.roll_id)
            .single<{
              id: string;
              roll_name: string;
              initial_weight_g: string | null;
              initial_length_ft: string | null;
            }>(),
          supabase
            .from('issue_transactions')
            .select('id, net_weight_g, calculated_length_ft')
            .eq('roll_id', input.roll_id)
            .eq('status', 'posted'),
          supabase
            .from('app_settings')
            .select('restock_returns_to_roll')
            .limit(1)
            .maybeSingle<{ restock_returns_to_roll?: boolean }>(),
        ]);

      if (!roll) {
        return { ok: false, error: 'Selected roll not found.' };
      }
      resolvedRoll = { id: roll.id, roll_name: roll.roll_name };

      let usedW = new Decimal(0);
      let usedL = new Decimal(0);
      const issueIds: string[] = [];
      for (const iss of rollIssues || []) {
        issueIds.push(iss.id);
        usedW = usedW.plus(iss.net_weight_g);
        usedL = usedL.plus(iss.calculated_length_ft);
      }

      const restockReturns = settingsRow?.restock_returns_to_roll ?? true;
      if (restockReturns && issueIds.length > 0) {
        const { data: rollReturns } = await supabase
          .from('return_transactions')
          .select('returned_weight_g, returned_length_ft')
          .in('issue_transaction_id', issueIds)
          .eq('status', 'posted');

        for (const ret of rollReturns || []) {
          usedW = Decimal.max(0, usedW.minus(ret.returned_weight_g));
          usedL = Decimal.max(0, usedL.minus(ret.returned_length_ft));
        }
      }

      const isSameRoll = before.roll_id === input.roll_id;

      if (roll.initial_weight_g !== null && roll.initial_weight_g !== undefined) {
        const currentRemW = Decimal.max(0, new Decimal(roll.initial_weight_g).minus(usedW));
        const maxAllowedW = isSameRoll
          ? currentRemW.plus(before.net_weight_g)
          : currentRemW;
        if (newNetG.gt(maxAllowedW)) {
          return {
            ok: false,
            error: isSameRoll
              ? `Additional weight (${newNetG.minus(before.net_weight_g).toFixed(2)} g) exceeds remaining balance in roll "${roll.roll_name}" (${currentRemW.toFixed(2)} g).`
              : `Updated weight (${newNetG.toFixed(2)} g) exceeds remaining balance in roll "${roll.roll_name}" (${currentRemW.toFixed(2)} g).`,
          };
        }
      } else if (
        roll.initial_length_ft !== null &&
        roll.initial_length_ft !== undefined
      ) {
        const currentRemL = Decimal.max(0, new Decimal(roll.initial_length_ft).minus(usedL));
        const maxAllowedL = isSameRoll
          ? currentRemL.plus(before.calculated_length_ft)
          : currentRemL;
        if (newLengthFt.gt(maxAllowedL)) {
          return {
            ok: false,
            error: isSameRoll
              ? `Additional length (${newLengthFt.minus(before.calculated_length_ft).toFixed(2)} ft) exceeds remaining balance in roll "${roll.roll_name}" (${currentRemL.toFixed(2)} ft).`
              : `Updated length (${newLengthFtStr} ft) exceeds remaining balance in roll "${roll.roll_name}" (${currentRemL.toFixed(2)} ft).`,
          };
        }
      }
    }

    const { data: updated, error } = await supabase
      .from('issue_transactions')
      .update({
        employee_id: emp.id,
        employee_name_snapshot: emp.full_name,
        pipe_specification_id: pipe.id,
        pipe_code_snapshot: pipe.pipe_code,
        pipe_name_snapshot: pipe.pipe_name,
        calibration_revision_id: cal.id,
        grams_per_foot_snapshot: cal.grams_per_foot,
        roll_id: resolvedRoll ? resolvedRoll.id : null,
        roll_name_snapshot: resolvedRoll ? resolvedRoll.roll_name : null,
        site_name: input.site_name,
        measurement_method: 'direct',
        original_input_unit: input.original_input_unit,
        gross_weight_g: newGrossGStr,
        tare_weight_g: newTareGStr,
        before_weight_g: null,
        after_weight_g: null,
        net_weight_g: newNetGStr,
        calculated_length_ft: newLengthFtStr,
        job_reference: input.job_reference || null,
        notes: input.notes || null,
        ...(input.created_at
          ? { created_at: new Date(input.created_at).toISOString() }
          : {}),
      })
      .eq('id', input.issue_id)
      .select()
      .single<IssueTransaction>();

    if (error) {
      return { ok: false, error: error.message };
    }

    await supabase.from('audit_logs').insert({
      actor_user_id: ctx.userId,
      actor_name: ctx.profile.display_name,
      action: 'issue_entry.updated',
      entity_type: 'issue_transaction',
      entity_id: input.issue_id,
      before_values: before,
      after_values: updated,
      organization_id: ctx.profile.organization_id,
    });

    revalidatePath('/');
    revalidatePath('/sites');
    revalidatePath('/transactions');
    revalidatePath('/history');
    revalidatePath('/pipes');
    revalidatePath('/reports');
    revalidatePath('/employees');
    revalidatePath(`/employees/${before.employee_id}`);
    revalidatePath(`/employees/${emp.id}`);
    revalidatePath('/audit-logs');
    return { ok: true, data: updated };
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : 'Failed to update entry',
    };
  }
}

export async function updateReturnEntryAction(
  raw: unknown
): Promise<ActionResult<ReturnTransaction>> {
  try {
    const ctx = await assertOperatorPermission('canEditReturnEntry');
    const parsed = updateReturnEntrySchema.safeParse(raw);
    if (!parsed.success) {
      return {
        ok: false,
        error: parsed.error.issues[0]?.message || 'Invalid return entry data',
      };
    }

    const input = parsed.data;
    const supabase = await createClient();

    const { data: before } = await supabase
      .from('return_transactions')
      .select('*')
      .eq('id', input.return_id)
      .single<ReturnTransaction>();

    if (!before) {
      return { ok: false, error: 'Return entry not found.' };
    }
    if (before.status === 'reversed') {
      return { ok: false, error: 'Reversed return entries cannot be edited.' };
    }

    const gramsPerFoot = new Decimal(before.grams_per_foot_snapshot);
    let newWeightGDec: Decimal;
    let newLengthFtDec: Decimal;

    if (input.input_mode === 'length' && input.length_ft) {
      const len = Number(input.length_ft);
      if (Number.isNaN(len) || len <= 0) {
        return { ok: false, error: 'Return length must be greater than zero.' };
      }
      newLengthFtDec = new Decimal(len);
      newWeightGDec = newLengthFtDec.times(gramsPerFoot);
    } else {
      const w = Number(input.returned_weight);
      if (Number.isNaN(w) || w <= 0) {
        return { ok: false, error: 'Return weight must be greater than zero.' };
      }
      newWeightGDec =
        input.original_input_unit === 'kg'
          ? new Decimal(w).times(1000)
          : new Decimal(w);
      newLengthFtDec = newWeightGDec.div(gramsPerFoot);
    }

    const { data: updated, error } = await supabase
      .from('return_transactions')
      .update({
        original_input_unit: input.original_input_unit,
        returned_weight_g: newWeightGDec
          .toDecimalPlaces(4, Decimal.ROUND_HALF_UP)
          .toFixed(4),
        returned_length_ft: newLengthFtDec
          .toDecimalPlaces(4, Decimal.ROUND_HALF_UP)
          .toFixed(4),
        notes: input.notes || null,
        ...(input.created_at
          ? { created_at: new Date(input.created_at).toISOString() }
          : {}),
      })
      .eq('id', input.return_id)
      .select()
      .single<ReturnTransaction>();

    if (error || !updated) {
      return { ok: false, error: error?.message || 'Failed to update return entry.' };
    }

    await supabase.from('audit_logs').insert({
      actor_user_id: ctx.userId,
      actor_name: ctx.profile.display_name,
      action: 'return_entry.updated',
      entity_type: 'return_transaction',
      entity_id: input.return_id,
      before_values: before,
      after_values: updated,
      organization_id: ctx.profile.organization_id,
    });

    revalidatePath('/');
    revalidatePath('/sites');
    revalidatePath('/transactions');
    revalidatePath('/returns');
    revalidatePath('/history');
    revalidatePath('/pipes');
    revalidatePath('/reports');
    revalidatePath('/employees');
    revalidatePath('/audit-logs');
    return { ok: true, data: updated };
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : 'Failed to update return entry',
    };
  }
}

export async function toggleIssueCompletionAction(
  issueId: string,
  markCompleted: boolean
): Promise<ActionResult<IssueTransaction>> {
  try {
    const ctx = await assertOperatorPermission('canToggleIssueCompletion');
    const supabase = await createClient();

    const { data, error } = await supabase
      .from('issue_transactions')
      .update({ is_completed: markCompleted })
      .eq('id', issueId)
      .select()
      .single<IssueTransaction>();

    if (error) {
      return { ok: false, error: error.message };
    }

    await supabase.from('audit_logs').insert({
      actor_user_id: ctx.userId,
      actor_name: ctx.profile.display_name,
      action: markCompleted
        ? 'issue_entry.marked_completed'
        : 'issue_entry.marked_pending',
      entity_type: 'issue_transaction',
      entity_id: issueId,
      after_values: { is_completed: markCompleted },
      organization_id: ctx.profile.organization_id,
    });

    revalidatePath('/');
    revalidatePath('/sites');
    revalidatePath('/transactions');
    revalidatePath('/history');
    revalidatePath('/employees');
    revalidatePath(`/employees/${data.employee_id}`);
    revalidatePath('/audit-logs');
    return { ok: true, data };
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : 'Failed to update entry status',
    };
  }
}
