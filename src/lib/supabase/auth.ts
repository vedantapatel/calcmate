import { cache } from 'react';
import { redirect } from 'next/navigation';
import { createClient, isServerSupabaseConfigured } from './server';
import type {
  AppSettings,
  EmployeePermission,
  OperatorPermission,
  Organization,
  UiAccessConfig,
  UserProfile,
  UserRole,
} from './types';

export const DEFAULT_UI_ACCESS_CONFIG: UiAccessConfig = {
  adminUi: {
    accentColor: 'copper',
    compactSidebar: false,
    customTagline: 'Calculator-first material issue & return operations',
  },
  adminAccess: {
    showDashboard: true,
    showSites: true,
    showTransactions: true,
    showEmployees: true,
    showUsersTab: true,
    showPipes: true,
    showReports: true,
    showAuditLogs: true,
    allowResetAllData: true,
    canIssueMaterial: true,
    canReturnMaterial: true,
    canEditIssueEntry: true,
    canEditReturnEntry: true,
    canDeleteIssueEntry: true,
    canReverseTransaction: true,
    canToggleIssueCompletion: true,
    canReviewReturnRequests: true,
    canAddSite: true,
    canToggleSiteStatus: true,
    canDeleteSite: true,
    canAddEmployee: true,
    canEditEmployee: true,
    canToggleEmployeeStatus: true,
    canDeleteEmployee: true,
    canAddPipe: true,
    canEditPipe: true,
    canTogglePipeStatus: true,
    canDeletePipe: true,
    canManageCalibrations: true,
    canAddRoll: true,
    canEditRoll: true,
    canToggleRollStatus: true,
    canDeleteRoll: true,
    canExportReports: true,
  },
  calculationRules: {
    calibrationChangeImpact: 'future_only',
    allowNegativeRollStock: false,
    clampStockAtZero: true,
    returnExceedsBehavior: 'block_over_tolerance',
    deleteIssueWithReturnsPolicy: 'cascade_delete',
    reverseIssueWithReturnsPolicy: 'block_if_returns',
    deleteSitePolicy: 'cascade_delete_entries',
    deleteEmployeePolicy: 'choose_each_time',
    deleteRollPolicy: 'unlink_keep_entries',
    deletePipePolicy: 'block_if_used',
  },
  dashboard: {
    showQuickActions: true,
    showCalculator: true,
    showKpis: true,
    showRecentTransactions: true,
  },
  employeeAccess: {
    showDashboard: false,
    showCalculator: true,
    showMyHistory: true,
    showSites: false,
    showReports: false,
    allowReturnRequest: true,
    showHistorySummaryCards: true,
    showHistoryFilters: true,
    canExportHistory: true,
    canAddSite: false,
    showSiteReturnRequests: true,
  },
  operatorAccess: {
    // Page & Navigation Visibility
    showDashboard: true,
    showSites: true,
    showTransactions: true,
    showEmployees: true,
    showReports: true,
    canManagePipes: false,
    showAuditLogs: false,
    // Issue & Return Entries
    canIssueMaterial: true,
    canReturnMaterial: true,
    canEditIssueEntry: false,
    canEditReturnEntry: false,
    canDeleteIssueEntry: false,
    canReverseTransaction: false,
    canToggleIssueCompletion: true,
    canReviewReturnRequests: true,
    // Sites Management
    canAddSite: true,
    canToggleSiteStatus: false,
    canDeleteSite: false,
    // Employees Management
    canAddEmployee: true,
    canEditEmployee: true,
    canToggleEmployeeStatus: true,
    canDeleteEmployee: false,
    // Materials, Calibrations & Rolls
    canAddPipe: false,
    canEditPipe: false,
    canTogglePipeStatus: false,
    canDeletePipe: false,
    canManageCalibrations: false,
    canAddRoll: false,
    canEditRoll: false,
    canToggleRollStatus: false,
    canDeleteRoll: false,
    // Reports
    canExportReports: true,
  },
};

export function resolveUiAccessConfig(
  raw?: Partial<UiAccessConfig> | null
): UiAccessConfig {
  return {
    adminUi: {
      ...DEFAULT_UI_ACCESS_CONFIG.adminUi,
      ...(raw?.adminUi || {}),
    },
    adminAccess: {
      ...DEFAULT_UI_ACCESS_CONFIG.adminAccess,
      ...(raw?.adminAccess || {}),
    },
    calculationRules: {
      ...DEFAULT_UI_ACCESS_CONFIG.calculationRules,
      ...(raw?.calculationRules || {}),
    },
    dashboard: {
      ...DEFAULT_UI_ACCESS_CONFIG.dashboard,
      ...(raw?.dashboard || {}),
    },
    employeeAccess: {
      ...DEFAULT_UI_ACCESS_CONFIG.employeeAccess,
      ...(raw?.employeeAccess || {}),
    },
    operatorAccess: {
      ...DEFAULT_UI_ACCESS_CONFIG.operatorAccess,
      ...(raw?.operatorAccess || {}),
    },
  };
}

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
  ui_access_config: DEFAULT_UI_ACCESS_CONFIG,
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

export function hasOperatorPermission(
  ctx: Pick<AuthContext, 'profile' | 'settings'>,
  permission: OperatorPermission
): boolean {
  const uiConfig = resolveUiAccessConfig(ctx.settings.ui_access_config);
  if (ctx.profile.role === 'admin') {
    if (permission === 'canManagePipes') {
      return Boolean(uiConfig.adminAccess.showPipes);
    }
    const adminKey = permission as keyof UiAccessConfig['adminAccess'];
    if (adminKey in uiConfig.adminAccess) {
      return Boolean(uiConfig.adminAccess[adminKey]);
    }
    return true;
  }
  if (ctx.profile.role !== 'operator') return false;
  return Boolean(uiConfig.operatorAccess[permission]);
}

export async function assertOperatorPermission(
  permission: OperatorPermission
): Promise<AuthContext> {
  const ctx = await assertServerRole(['admin', 'operator']);
  if (!hasOperatorPermission(ctx, permission)) {
    throw new Error(
      'You do not have permission for this action. Ask an admin to enable it in Settings.'
    );
  }
  return ctx;
}

export function hasEmployeePermission(
  ctx: Pick<AuthContext, 'profile' | 'settings'>,
  permission: EmployeePermission
): boolean {
  if (ctx.profile.role === 'admin') return true;
  if (ctx.profile.role !== 'employee') return false;
  const uiConfig = resolveUiAccessConfig(ctx.settings.ui_access_config);
  return Boolean(uiConfig.employeeAccess[permission]);
}
