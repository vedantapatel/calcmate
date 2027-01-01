'use server';

import { revalidatePath } from 'next/cache';
import {
  assertOperatorPermission,
  assertServerRole,
  hasEmployeePermission,
  hasOperatorPermission,
  resolveUiAccessConfig,
} from '@/lib/supabase/auth';
import { createClient } from '@/lib/supabase/server';
import { siteSchema } from '@/lib/validations/schemas';
import type { Site } from '@/lib/supabase/types';
import type { ActionResult } from './employees';

export async function createSiteAction(raw: unknown): Promise<ActionResult<Site>> {
  try {
    const ctx = await assertServerRole(['admin', 'operator', 'employee']);
    const allowed =
      ctx.profile.role === 'employee'
        ? hasEmployeePermission(ctx, 'canAddSite')
        : hasOperatorPermission(ctx, 'canAddSite');
    if (!allowed) {
      return {
        ok: false,
        error: 'You do not have permission to add sites. Ask an admin to enable it in Settings.',
      };
    }
    const parsed = siteSchema.safeParse(raw);
    if (!parsed.success) {
      return { ok: false, error: parsed.error.issues[0]?.message || 'Invalid site data' };
    }

    const supabase = await createClient();
    const { data, error } = await supabase
      .from('sites')
      .insert({
        site_name: parsed.data.site_name,
        location: parsed.data.location || null,
        notes: parsed.data.notes || null,
        status: 'active',
        created_by: ctx.userId,
        organization_id: ctx.profile.organization_id,
      })
      .select()
      .single<Site>();

    if (error) {
      if (error.code === '23505') {
        return { ok: false, error: 'A site with this name already exists.' };
      }
      return { ok: false, error: error.message };
    }

    await supabase.from('audit_logs').insert({
      actor_user_id: ctx.userId,
      actor_name: ctx.profile.display_name,
      action: 'site.created',
      entity_type: 'site',
      entity_id: data.id,
      after_values: data,
    });

    revalidatePath('/sites');
    revalidatePath('/transactions');
    return { ok: true, data };
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : 'Failed to create site',
    };
  }
}

export async function deleteSiteAction(
  siteName: string
): Promise<ActionResult<boolean>> {
  try {
    const ctx = await assertOperatorPermission('canDeleteSite');
    const trimmed = siteName.trim();
    if (!trimmed) {
      return { ok: false, error: 'Site name is required.' };
    }

    const supabase = await createClient();
    const calcRules = resolveUiAccessConfig(ctx.settings.ui_access_config).calculationRules;

    if (calcRules.deleteSitePolicy === 'block_if_entries') {
      const { count } = await supabase
        .from('issue_transactions')
        .select('*', { count: 'exact', head: true })
        .eq('site_name', trimmed);
      if ((count || 0) > 0) {
        return {
          ok: false,
          error:
            'Cannot delete site because it has recorded issue entries (configured in Calculation & Dependency Rules).',
        };
      }
    }

    if (calcRules.deleteSitePolicy === 'unlink_site_name') {
      const { error: siteErr } = await supabase
        .from('sites')
        .delete()
        .eq('site_name', trimmed);
      if (siteErr) {
        return { ok: false, error: siteErr.message };
      }
    } else {
      const { error } = await supabase.rpc('delete_site_and_entries', {
        p_site_name: trimmed,
      });

      if (error) {
        return { ok: false, error: error.message };
      }
    }

    revalidatePath('/');
    revalidatePath('/sites');
    revalidatePath('/transactions');
    revalidatePath('/employees');
    revalidatePath('/reports');
    revalidatePath('/audit-logs');
    return { ok: true, data: true };
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : 'Failed to delete site',
    };
  }
}

export async function deleteSiteEntryAction(
  issueId: string
): Promise<ActionResult<boolean>> {
  try {
    await assertOperatorPermission('canDeleteIssueEntry');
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

export async function toggleSiteStatusAction(
  siteName: string,
  nextStatus: 'active' | 'inactive'
): Promise<ActionResult<Site>> {
  try {
    const ctx = await assertOperatorPermission('canToggleSiteStatus');
    const trimmed = siteName.trim();
    if (!trimmed) {
      return { ok: false, error: 'Site name is required.' };
    }

    const supabase = await createClient();
    const { data: existing } = await supabase
      .from('sites')
      .select('*')
      .eq('site_name', trimmed)
      .maybeSingle<Site>();

    let updatedSite: Site;
    if (existing) {
      const { data, error } = await supabase
        .from('sites')
        .update({ status: nextStatus })
        .eq('id', existing.id)
        .select()
        .single<Site>();
      if (error) return { ok: false, error: error.message };
      updatedSite = data;
    } else {
      const { data, error } = await supabase
        .from('sites')
        .insert({
          site_name: trimmed,
          status: nextStatus,
          created_by: ctx.userId,
          organization_id: ctx.profile.organization_id,
        })
        .select()
        .single<Site>();
      if (error) return { ok: false, error: error.message };
      updatedSite = data;
    }

    await supabase.from('audit_logs').insert({
      actor_user_id: ctx.userId,
      actor_name: ctx.profile.display_name,
      action: nextStatus === 'inactive' ? 'site.closed' : 'site.reopened',
      entity_type: 'site',
      entity_id: updatedSite.id,
      before_values: existing || null,
      after_values: updatedSite,
      organization_id: ctx.profile.organization_id,
    });

    revalidatePath('/');
    revalidatePath('/sites');
    revalidatePath('/transactions');
    revalidatePath('/audit-logs');
    return { ok: true, data: updatedSite };
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : 'Failed to update site status',
    };
  }
}
