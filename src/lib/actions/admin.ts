'use server';

import { revalidatePath } from 'next/cache';
import { createClient as createSupabaseJsClient } from '@supabase/supabase-js';
import { assertServerRole } from '@/lib/supabase/auth';
import { createAdminClient, createClient } from '@/lib/supabase/server';
import { appSettingsSchema } from '@/lib/validations/schemas';
import type { AppSettings, UserProfile, UserRole } from '@/lib/supabase/types';
import type { ActionResult } from './employees';

export async function updateAppSettingsAction(
  raw: unknown
): Promise<ActionResult<AppSettings>> {
  try {
    const ctx = await assertServerRole(['admin']);
    const parsed = appSettingsSchema.safeParse(raw);
    if (!parsed.success) {
      return { ok: false, error: parsed.error.issues[0]?.message || 'Invalid settings' };
    }

    const orgId = ctx.profile.organization_id;
    if (!orgId) {
      return { ok: false, error: 'Organisation not found for your account.' };
    }

    const supabase = await createClient();
    const { data: before } = await supabase
      .from('app_settings')
      .select('*')
      .eq('organization_id', orgId)
      .maybeSingle<AppSettings>();

    const settingsPayload = {
      organization_id: orgId,
      business_name: parsed.data.business_name,
      timezone: parsed.data.timezone,
      scale_resolution_g: parsed.data.scale_resolution_g,
      return_tolerance_g: parsed.data.return_tolerance_g,
      display_precision_ft: parsed.data.display_precision_ft,
      restock_returns_to_roll: parsed.data.restock_returns_to_roll,
      require_roll_selection: parsed.data.require_roll_selection,
      employee_history_max_days: parsed.data.employee_history_max_days,
      employee_history_view_mode: parsed.data.employee_history_view_mode,
      ...(parsed.data.ui_access_config
        ? { ui_access_config: parsed.data.ui_access_config }
        : {}),
      updated_by: ctx.userId,
    };

    const { data, error } = before
      ? await supabase
          .from('app_settings')
          .update(settingsPayload)
          .eq('organization_id', orgId)
          .select()
          .single<AppSettings>()
      : await supabase
          .from('app_settings')
          .insert(settingsPayload)
          .select()
          .single<AppSettings>();

    if (error) {
      return { ok: false, error: error.message };
    }

    await supabase
      .from('organizations')
      .update({ org_name: parsed.data.business_name })
      .eq('id', orgId);

    await supabase.from('audit_logs').insert({
      actor_user_id: ctx.userId,
      actor_name: ctx.profile.display_name,
      action: 'settings.updated',
      entity_type: 'app_settings',
      entity_id: String(data.id),
      before_values: before,
      after_values: data,
      organization_id: orgId,
    });

    revalidatePath('/');
    revalidatePath('/settings');
    revalidatePath('/calculator');
    revalidatePath('/pipes');
    revalidatePath('/transactions');
    revalidatePath('/sites');
    revalidatePath('/my-history');
    return { ok: true, data };
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : 'Failed to update settings',
    };
  }
}

const PRIVILEGED_ROLES: ReadonlySet<UserRole> = new Set(['admin', 'operator']);

export async function updateUserProfileAction(
  targetUserId: string,
  role: UserRole,
  status: 'active' | 'inactive',
  displayName: string,
  orgPassword?: string
): Promise<ActionResult<UserProfile>> {
  try {
    const ctx = await assertServerRole(['admin']);
    if (targetUserId === ctx.userId && status === 'inactive') {
      return { ok: false, error: 'You cannot deactivate your own admin account.' };
    }

    const supabase = await createClient();
    const { data: before } = await supabase
      .from('user_profiles')
      .select('*')
      .eq('id', targetUserId)
      .eq('organization_id', ctx.profile.organization_id || '')
      .single<UserProfile>();

    if (!before) {
      return { ok: false, error: 'User profile not found in your organisation.' };
    }

    if (role !== before.role && PRIVILEGED_ROLES.has(role)) {
      if (!orgPassword || orgPassword.trim().length === 0) {
        return {
          ok: false,
          error: `Organisation password is required to assign the ${role} role.`,
        };
      }
      const { error: verifyError } = await supabase.rpc('verify_organisation_password', {
        p_org_password: orgPassword,
      });
      if (verifyError) {
        return { ok: false, error: verifyError.message || 'Invalid organisation password.' };
      }
    }

    const { data, error } = await supabase
      .from('user_profiles')
      .update({
        role,
        status,
        display_name: displayName.trim() || before.display_name,
      })
      .eq('id', targetUserId)
      .select()
      .single<UserProfile>();

    if (error) {
      return { ok: false, error: error.message };
    }

    await supabase.from('audit_logs').insert({
      actor_user_id: ctx.userId,
      actor_name: ctx.profile.display_name,
      action: 'user_profile.updated',
      entity_type: 'user_profile',
      entity_id: targetUserId,
      before_values: before,
      after_values: data,
    });

    revalidatePath('/employees');
    revalidatePath('/users');
    return { ok: true, data };
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : 'Failed to update user',
    };
  }
}

export async function updateUserAccountDetailsAction(payload: {
  targetUserId: string;
  display_name: string;
  email: string;
  role: UserRole;
  status: 'active' | 'inactive';
  new_password?: string;
  org_password?: string;
}): Promise<ActionResult<UserProfile>> {
  try {
    const ctx = await assertServerRole(['admin']);
    if (!ctx.profile.organization_id) {
      return { ok: false, error: 'Organisation not found for your account.' };
    }
    if (
      payload.targetUserId === ctx.userId &&
      (payload.status === 'inactive' || payload.role !== 'admin')
    ) {
      return {
        ok: false,
        error: 'You cannot deactivate or demote your own admin account.',
      };
    }

    const supabase = await createClient();
    const { data: before } = await supabase
      .from('user_profiles')
      .select('*')
      .eq('id', payload.targetUserId)
      .eq('organization_id', ctx.profile.organization_id)
      .single<UserProfile>();

    if (!before) {
      return { ok: false, error: 'User profile not found in your organisation.' };
    }

    if (payload.role !== before.role && PRIVILEGED_ROLES.has(payload.role)) {
      if (!payload.org_password || payload.org_password.trim().length === 0) {
        return {
          ok: false,
          error: `Organisation password is required to assign the ${payload.role} role.`,
        };
      }
      const { error: verifyError } = await supabase.rpc('verify_organisation_password', {
        p_org_password: payload.org_password,
      });
      if (verifyError) {
        return { ok: false, error: verifyError.message || 'Invalid organisation password.' };
      }
    }

    const trimmedPassword = payload.new_password?.trim() || '';
    if (trimmedPassword && trimmedPassword.length < 8) {
      return { ok: false, error: 'New password must be at least 8 characters.' };
    }

    const { data, error } = await supabase.rpc('admin_update_user_account', {
      p_user_id: payload.targetUserId,
      p_display_name: payload.display_name.trim(),
      p_email: payload.email.trim(),
      p_role: payload.role,
      p_status: payload.status,
      p_new_password: trimmedPassword || null,
    });

    if (error || !data) {
      return { ok: false, error: error?.message || 'Failed to update user account.' };
    }

    revalidatePath('/employees');
    revalidatePath('/users');
    revalidatePath('/audit-logs');
    return { ok: true, data: data as UserProfile };
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : 'Failed to update user account',
    };
  }
}

export async function updateJoiningPasswordAction(
  newPassword: string
): Promise<ActionResult<boolean>> {
  try {
    await assertServerRole(['admin']);
    if (!newPassword || newPassword.length < 6) {
      return { ok: false, error: 'Joining password must be at least 6 characters.' };
    }
    const supabase = await createClient();
    const { data, error } = await supabase.rpc('update_organisation_joining_password', {
      p_new_joining_password: newPassword,
    });
    if (error) {
      return { ok: false, error: error.message };
    }
    revalidatePath('/employees');
    revalidatePath('/users');
    return { ok: true, data: Boolean(data) };
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : 'Failed to update joining password',
    };
  }
}

export async function createUserAccountAction(payload: {
  email: string;
  password: string;
  display_name: string;
  role: UserRole;
  employee_id?: string;
  org_password?: string;
}): Promise<ActionResult<UserProfile>> {
  try {
    const ctx = await assertServerRole(['admin']);
    if (!ctx.profile.organization_id) {
      return { ok: false, error: 'Organisation not found for your account.' };
    }
    if (!payload.email || !payload.password || payload.password.length < 8) {
      return {
        ok: false,
        error: 'Valid email and password (minimum 8 characters) are required.',
      };
    }

    let createdUserId: string | null = null;
    let createdEmail = payload.email.trim();
    const supabase = await createClient();

    if (PRIVILEGED_ROLES.has(payload.role)) {
      if (!payload.org_password || payload.org_password.trim().length === 0) {
        return {
          ok: false,
          error: `Organisation password is required to create an ${payload.role} account.`,
        };
      }
      const { error: verifyError } = await supabase.rpc('verify_organisation_password', {
        p_org_password: payload.org_password,
      });
      if (verifyError) {
        return { ok: false, error: verifyError.message || 'Invalid organisation password.' };
      }
    }

    if (process.env.SUPABASE_SERVICE_ROLE_KEY) {
      const adminClient = createAdminClient();
      const { data: created, error } = await adminClient.auth.admin.createUser({
        email: createdEmail,
        password: payload.password,
        email_confirm: true,
        app_metadata: { role: payload.role },
        user_metadata: {
          display_name: payload.display_name.trim(),
          organization_id: ctx.profile.organization_id,
        },
      });

      if (error || !created.user) {
        return { ok: false, error: error?.message || 'Failed to create user' };
      }
      createdUserId = created.user.id;
      createdEmail = created.user.email || createdEmail;
    } else {
      const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
      const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
      if (!url || !anonKey) {
        return { ok: false, error: 'Supabase configuration is missing.' };
      }
      const tempClient = createSupabaseJsClient(url, anonKey, {
        auth: { persistSession: false, autoRefreshToken: false },
      });
      const { data: signUpData, error: signUpError } = await tempClient.auth.signUp({
        email: createdEmail,
        password: payload.password,
        options: {
          data: {
            display_name: payload.display_name.trim(),
            role: payload.role,
            organization_id: ctx.profile.organization_id,
          },
        },
      });
      if (signUpError || !signUpData.user) {
        return {
          ok: false,
          error: signUpError?.message || 'Failed to create user',
        };
      }
      if (signUpData.user.identities && signUpData.user.identities.length === 0) {
        return {
          ok: false,
          error: 'An account with this email already exists.',
        };
      }
      createdUserId = signUpData.user.id;
      createdEmail = signUpData.user.email || createdEmail;
    }

    if (!createdUserId) {
      return { ok: false, error: 'Failed to resolve created user ID.' };
    }

    // Assign organisation, role, and display_name via SECURITY DEFINER RPC
    // so RLS does not silently block updating a newly created profile with NULL org_id
    const { data: assignedProfile, error: assignError } = await supabase.rpc(
      'admin_assign_user_profile',
      {
        p_user_id: createdUserId,
        p_role: payload.role,
        p_display_name: payload.display_name.trim(),
      }
    );

    if (assignError || !assignedProfile) {
      return {
        ok: false,
        error: assignError?.message || 'User created, but failed to assign organisation profile.',
      };
    }

    if (payload.employee_id) {
      const { error: linkError } = await supabase
        .from('employees')
        .update({ user_id: createdUserId })
        .eq('id', payload.employee_id)
        .eq('organization_id', ctx.profile.organization_id);

      if (linkError) {
        return {
          ok: false,
          error: `User created, but failed to match employee: ${linkError.message}`,
        };
      }
    }

    await supabase.from('audit_logs').insert({
      actor_user_id: ctx.userId,
      actor_name: ctx.profile.display_name,
      action: 'user.created',
      entity_type: 'user_profile',
      entity_id: createdUserId,
      after_values: {
        email: createdEmail,
        display_name: payload.display_name,
        role: payload.role,
        employee_id: payload.employee_id || null,
      },
      organization_id: ctx.profile.organization_id,
    });

    revalidatePath('/employees');
    revalidatePath('/users');
    return { ok: true, data: assignedProfile as UserProfile };
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : 'Failed to create user account',
    };
  }
}

export async function linkUserEmployeeAction(
  userId: string,
  employeeId: string | null
): Promise<ActionResult<boolean>> {
  try {
    const ctx = await assertServerRole(['admin']);
    const orgId = ctx.profile.organization_id || '';
    const supabase = await createClient();

    // Unlink any employee currently linked to this user in this org
    await supabase
      .from('employees')
      .update({ user_id: null })
      .eq('user_id', userId)
      .eq('organization_id', orgId);

    if (employeeId) {
      const { error } = await supabase
        .from('employees')
        .update({ user_id: userId })
        .eq('id', employeeId)
        .eq('organization_id', orgId);

      if (error) {
        return { ok: false, error: error.message };
      }
    }

    revalidatePath('/employees');
    revalidatePath('/users');
    revalidatePath('/my-history');
    return { ok: true, data: true };
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : 'Failed to match user and employee',
    };
  }
}

export async function deleteUserAccountAction(
  targetUserId: string
): Promise<ActionResult<boolean>> {
  try {
    const ctx = await assertServerRole(['admin']);
    if (targetUserId === ctx.userId) {
      return { ok: false, error: 'You cannot delete your own admin account.' };
    }

    const supabase = await createClient();
    const { error } = await supabase.rpc('admin_delete_user_account', {
      p_user_id: targetUserId,
    });

    if (error) {
      return { ok: false, error: error.message };
    }

    revalidatePath('/employees');
    revalidatePath('/users');
    revalidatePath('/audit-logs');
    return { ok: true, data: true };
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : 'Failed to delete user account',
    };
  }
}

export async function resetAllEntryDataAction(
  orgPassword: string
): Promise<ActionResult<{ deleted_issues: number; deleted_returns: number }>> {
  try {
    await assertServerRole(['admin']);
    if (!orgPassword || orgPassword.trim().length === 0) {
      return { ok: false, error: 'Organisation password is required.' };
    }

    const supabase = await createClient();
    const { data, error } = await supabase.rpc('reset_all_entry_data', {
      p_org_password: orgPassword,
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
    revalidatePath('/settings');

    return {
      ok: true,
      data: (data as { deleted_issues: number; deleted_returns: number }) || {
        deleted_issues: 0,
        deleted_returns: 0,
      },
    };
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : 'Failed to reset entry data',
    };
  }
}
