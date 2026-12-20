import { cache } from 'react';
import { redirect } from 'next/navigation';
import { createClient, isServerSupabaseConfigured } from './server';
import type { AppSettings, Organization, UserProfile, UserRole } from './types';

export interface AuthContext {
  userId: string;
  email: string;
  profile: UserProfile;
  organization: Organization | null;
  settings: AppSettings;
}

export const DEFAULT_APP_SETTINGS: AppSettings = {
  id: 1,
  business_name: 'My Organisation',
  timezone: 'Asia/Kolkata',
  scale_resolution_g: '1.0000',
  return_tolerance_g: '5.0000',
  display_precision_ft: 2,
  restock_returns_to_roll: true,
  require_roll_selection: false,
  employee_history_max_days: 0,
  employee_history_view_mode: 'both',
  updated_by: null,
  updated_at: '2026-01-01T00:00:00.000Z',
};

export const getAuthContext = cache(async (): Promise<AuthContext | null> => {
  if (!isServerSupabaseConfigured()) {
    return null;
  }

  const supabase = await createClient();
  const { data: claimsData, error: authError } = await supabase.auth.getClaims();
  const userId = claimsData?.claims?.sub;

  if (authError || !userId) {
    return null;
  }

  type JoinedProfile = UserProfile & {
    organization:
      | (Organization & {
          settings: AppSettings | AppSettings[] | null;
        })
      | null;
  };

  const { data: rawProfile } = await supabase
    .from('user_profiles')
    .select(
      `
      *,
      organization:organizations (
        id, org_code, org_name, created_by, created_at,
        settings:app_settings (*)
      )
    `
    )
    .eq('id', userId)
    .single<JoinedProfile>();

  if (!rawProfile || rawProfile.status !== 'active') {
    return null;
  }

  const { organization: orgWithSettings, ...profile } = rawProfile;
  let organization: Organization | null = null;
  let settings: AppSettings | null = null;

  if (orgWithSettings) {
    const { settings: embeddedSettings, ...orgData } = orgWithSettings;
    organization = orgData;
    settings = Array.isArray(embeddedSettings)
      ? embeddedSettings[0] || null
      : embeddedSettings || null;
  }

  const resolvedSettings: AppSettings = {
    ...(settings || DEFAULT_APP_SETTINGS),
    business_name: organization?.org_name || DEFAULT_APP_SETTINGS.business_name,
  };

  const claimEmail =
    typeof claimsData?.claims?.email === 'string'
      ? claimsData.claims.email
      : undefined;

  return {
    userId,
    email: claimEmail || profile.email,
    profile,
    organization,
    settings: resolvedSettings,
  };
});

export async function requireAuth(allowedRoles?: UserRole[]): Promise<AuthContext> {
  const ctx = await getAuthContext();
  if (!ctx) {
    redirect('/login');
  }
  if (allowedRoles && !allowedRoles.includes(ctx.profile.role)) {
    if (ctx.profile.role === 'employee') {
      redirect('/calculator');
    }
    redirect('/?error=forbidden');
  }
  return ctx;
}

export async function assertServerRole(allowedRoles: UserRole[]): Promise<AuthContext> {
  const ctx = await getAuthContext();
  if (!ctx) {
    throw new Error('Authentication required');
  }
  if (!allowedRoles.includes(ctx.profile.role)) {
    throw new Error('Insufficient permissions for this action');
  }
  return ctx;
}
