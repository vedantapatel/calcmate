'use server';

import { revalidatePath } from 'next/cache';
import { assertOperatorPermission, resolveUiAccessConfig } from '@/lib/supabase/auth';
import { createClient } from '@/lib/supabase/server';
import { employeeSchema } from '@/lib/validations/schemas';
import type { Employee } from '@/lib/supabase/types';

export type ActionResult<T = unknown> =
  | { ok: true; data: T }
  | { ok: false; error: string };

export async function createEmployeeAction(
  raw: unknown
): Promise<ActionResult<Employee>> {
  try {
    const ctx = await assertOperatorPermission('canAddEmployee');
    const parsed = employeeSchema.safeParse(raw);
    if (!parsed.success) {
      return { ok: false, error: parsed.error.issues[0]?.message || 'Invalid employee data' };
    }

    const supabase = await createClient();
    const { data, error } = await supabase
      .from('employees')
      .insert({
        employee_code: parsed.data.employee_code.toUpperCase(),
        full_name: parsed.data.full_name,
        phone: parsed.data.phone || null,
        joining_date: parsed.data.joining_date || null,
        status: parsed.data.status,
        notes: parsed.data.notes || null,
        created_by: ctx.userId,
        organization_id: ctx.profile.organization_id,
      })
      .select()
      .single<Employee>();

    if (error) {
      if (error.code === '23505') {
        return {
          ok: false,
          error: 'An employee with this code, name, or phone number already exists.',
        };
      }
      return { ok: false, error: error.message };
    }

    await supabase.from('audit_logs').insert({
      actor_user_id: ctx.userId,
      actor_name: ctx.profile.display_name,
      action: 'employee.created',
      entity_type: 'employee',
      entity_id: data.id,
      after_values: data,
    });

    revalidatePath('/employees');
    revalidatePath('/');
    return { ok: true, data };
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : 'Failed to create employee' };
  }
}

export async function updateEmployeeAction(
  id: string,
  raw: unknown
): Promise<ActionResult<Employee>> {
  try {
    const ctx = await assertOperatorPermission('canEditEmployee');
    const parsed = employeeSchema.safeParse(raw);
    if (!parsed.success) {
      return { ok: false, error: parsed.error.issues[0]?.message || 'Invalid employee data' };
    }

    const supabase = await createClient();
    const { data: before } = await supabase
      .from('employees')
      .select('*')
      .eq('id', id)
      .single<Employee>();

    if (!before) {
      return { ok: false, error: 'Employee not found.' };
    }

    const { data, error } = await supabase
      .from('employees')
      .update({
        employee_code: parsed.data.employee_code.toUpperCase(),
        full_name: parsed.data.full_name,
        phone: parsed.data.phone || null,
        joining_date: parsed.data.joining_date || null,
        status: parsed.data.status,
        notes: parsed.data.notes || null,
      })
      .eq('id', id)
      .select()
      .single<Employee>();

    if (error) {
      if (error.code === '23505') {
        return {
          ok: false,
          error: 'An employee with this code, name, or phone number already exists.',
        };
      }
      return { ok: false, error: error.message };
    }

    await supabase.from('audit_logs').insert({
      actor_user_id: ctx.userId,
      actor_name: ctx.profile.display_name,
      action: 'employee.updated',
      entity_type: 'employee',
      entity_id: id,
      before_values: before,
      after_values: data,
    });

    revalidatePath('/employees');
    revalidatePath(`/employees/${id}`);
    revalidatePath('/');
    return { ok: true, data };
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : 'Failed to update employee' };
  }
}

export async function toggleEmployeeStatusAction(
  id: string,
  nextStatus: 'active' | 'inactive'
): Promise<ActionResult<Employee>> {
  try {
    const ctx = await assertOperatorPermission('canToggleEmployeeStatus');
    const supabase = await createClient();

    const { data: before } = await supabase
      .from('employees')
      .select('*')
      .eq('id', id)
      .single<Employee>();

    if (!before) {
      return { ok: false, error: 'Employee not found.' };
    }

    const { data, error } = await supabase
      .from('employees')
      .update({ status: nextStatus })
      .eq('id', id)
      .select()
      .single<Employee>();

    if (error) {
      return { ok: false, error: error.message };
    }

    await supabase.from('audit_logs').insert({
      actor_user_id: ctx.userId,
      actor_name: ctx.profile.display_name,
      action: nextStatus === 'inactive' ? 'employee.deactivated' : 'employee.activated',
      entity_type: 'employee',
      entity_id: id,
      before_values: { status: before.status },
      after_values: { status: data.status },
    });

    revalidatePath('/employees');
    revalidatePath(`/employees/${id}`);
    revalidatePath('/');
    return { ok: true, data };
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : 'Failed to update status' };
  }
}

export async function deleteEmployeeAction(
  employeeId: string,
  entryMode: 'anonymize' | 'delete_entries'
): Promise<ActionResult<boolean>> {
  try {
    const ctx = await assertOperatorPermission('canDeleteEmployee');
    const supabase = await createClient();
    const calcRules = resolveUiAccessConfig(ctx.settings.ui_access_config).calculationRules;

    if (calcRules.deleteEmployeePolicy === 'block_if_entries') {
      const { count } = await supabase
        .from('issue_transactions')
        .select('*', { count: 'exact', head: true })
        .eq('employee_id', employeeId);
      if ((count || 0) > 0) {
        return {
          ok: false,
          error:
            'Cannot delete employee because they have recorded entries (configured in Calculation & Dependency Rules).',
        };
      }
    }

    const effectiveMode: 'anonymize' | 'delete_entries' =
      calcRules.deleteEmployeePolicy === 'always_anonymize'
        ? 'anonymize'
        : calcRules.deleteEmployeePolicy === 'always_delete_entries'
          ? 'delete_entries'
          : entryMode;

    const { error } = await supabase.rpc('admin_delete_employee', {
      p_employee_id: employeeId,
      p_entry_mode: effectiveMode,
    });

    if (error) {
      return { ok: false, error: error.message };
    }

    revalidatePath('/employees');
    revalidatePath('/users');
    revalidatePath('/history');
    revalidatePath('/reports');
    revalidatePath('/transactions');
    revalidatePath('/issues');
    revalidatePath('/returns');
    revalidatePath('/audit-logs');
    revalidatePath('/');
    return { ok: true, data: true };
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : 'Failed to delete employee',
    };
  }
}
