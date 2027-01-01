import { redirect } from 'next/navigation';
import { DEFAULT_APP_SETTINGS, hasEmployeePermission, hasOperatorPermission, requireAuth, resolveUiAccessConfig } from '@/lib/supabase/auth';
import {
  computeIssuesWithBalances,
  getAllEmployees,
  getAllSites,
  getPipesWithActiveCalibration,
} from '@/lib/supabase/queries';
import { createClient, isServerSupabaseConfigured } from '@/lib/supabase/server';
import type {
  EmployeeReturnRequest,
  IssueTransaction,
  ReturnTransaction,
} from '@/lib/supabase/types';
import { SitesClient } from '@/components/sites/sites-client';
import { FadeInSlide } from '@/components/ui/motion-primitives';

export default async function SitesPage() {
  const configured = isServerSupabaseConfigured();
  const supabase = configured ? await createClient() : null;

  const [ctx, sites, employees, pipes, issRes, retRes, reqRes] = await Promise.all([
    requireAuth(['admin', 'operator', 'viewer', 'employee']),
    getAllSites(),
    getAllEmployees(),
    getPipesWithActiveCalibration(),
    supabase
      ? supabase
          .from('issue_transactions')
          .select('*')
          .order('created_at', { ascending: false })
          .limit(500)
          .returns<IssueTransaction[]>()
      : Promise.resolve({ data: [] as IssueTransaction[] }),
    supabase
      ? supabase
          .from('return_transactions')
          .select('*')
          .order('created_at', { ascending: false })
          .limit(500)
          .returns<ReturnTransaction[]>()
      : Promise.resolve({ data: [] as ReturnTransaction[] }),
    supabase
      ? supabase
          .from('employee_return_requests')
          .select('*')
          .order('created_at', { ascending: false })
          .limit(300)
          .returns<EmployeeReturnRequest[]>()
      : Promise.resolve({ data: [] as EmployeeReturnRequest[] }),
  ]);

  const settings = ctx.settings || DEFAULT_APP_SETTINGS;
  const uiConfig = resolveUiAccessConfig(settings.ui_access_config);
  if (ctx.profile.role === 'employee' && !uiConfig.employeeAccess.showSites) {
    redirect('/calculator');
  }
  if (ctx.profile.role === 'operator' && !uiConfig.operatorAccess.showSites) {
    redirect('/');
  }
  if (ctx.profile.role === 'admin' && !uiConfig.adminAccess.showSites) {
    redirect('/settings');
  }
  const canTransact = ['admin', 'operator'].includes(ctx.profile.role);
  const isAdmin = ctx.profile.role === 'admin';
  const isEmployeeRole = ctx.profile.role === 'employee';
  const sitePermissions = {
    canAddSite: isEmployeeRole
      ? hasEmployeePermission(ctx, 'canAddSite')
      : hasOperatorPermission(ctx, 'canAddSite'),
    canToggleSiteStatus: hasOperatorPermission(ctx, 'canToggleSiteStatus'),
    canDeleteSite: hasOperatorPermission(ctx, 'canDeleteSite'),
    canIssueMaterial: hasOperatorPermission(ctx, 'canIssueMaterial'),
    canReturnMaterial: hasOperatorPermission(ctx, 'canReturnMaterial'),
    canEditIssueEntry: hasOperatorPermission(ctx, 'canEditIssueEntry'),
    canEditReturnEntry: hasOperatorPermission(ctx, 'canEditReturnEntry'),
    canDeleteIssueEntry: hasOperatorPermission(ctx, 'canDeleteIssueEntry'),
    canToggleIssueCompletion: hasOperatorPermission(ctx, 'canToggleIssueCompletion'),
    canReviewReturnRequests: hasOperatorPermission(ctx, 'canReviewReturnRequests'),
    showReturnRequests: !isEmployeeRole || hasEmployeePermission(ctx, 'showSiteReturnRequests'),
  };

  const issues = issRes.data || [];
  const returns = retRes.data || [];
  const openIssues = computeIssuesWithBalances(issues, returns);

  return (
    <div className="space-y-6">
      <FadeInSlide>
        <div>
          <h1 className="text-2xl font-extrabold tracking-tight text-slate-900">
            Site Data
          </h1>
          <p className="text-sm text-slate-500 mt-0.5">
            Track site-wise material issues, returns, calculations, and pending/complete status
          </p>
        </div>
      </FadeInSlide>

      <FadeInSlide delay={0.05}>
        <SitesClient
          initialSites={sites}
          employees={employees}
          pipes={pipes}
          openIssues={openIssues}
          issues={issues}
          returns={returns}
          returnRequests={reqRes.data || []}
          returnToleranceG={settings.return_tolerance_g}
          timezone={settings.timezone}
          precision={settings.display_precision_ft}
          requireRollSelection={settings.require_roll_selection ?? false}
          canTransact={canTransact}
          isAdmin={isAdmin}
          permissions={sitePermissions}
        />
      </FadeInSlide>
    </div>
  );
}
