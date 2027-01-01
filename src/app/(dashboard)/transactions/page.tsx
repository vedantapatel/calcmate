import { redirect } from 'next/navigation';
import { DEFAULT_APP_SETTINGS, hasOperatorPermission, requireAuth } from '@/lib/supabase/auth';
import {
  computeIssuesWithBalances,
  getAllEmployees,
  getAllSites,
  getPipesWithActiveCalibration,
} from '@/lib/supabase/queries';
import { createClient, isServerSupabaseConfigured } from '@/lib/supabase/server';
import type { IssueTransaction, ReturnTransaction } from '@/lib/supabase/types';
import {
  MaterialTransactionsClient,
  type TransactionOperationType,
} from '@/components/transactions/material-transactions-client';
import { FadeInSlide } from '@/components/ui/motion-primitives';

export default async function MaterialTransactionsPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | undefined>>;
}) {
  const configured = isServerSupabaseConfigured();
  const supabase = configured ? await createClient() : null;

  const [ctx, employees, pipes, sites, issRes, retRes, params] = await Promise.all([
    requireAuth(['admin', 'operator', 'viewer']),
    getAllEmployees(),
    getPipesWithActiveCalibration(),
    getAllSites(),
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
    searchParams,
  ]);

  const settings = ctx.settings || DEFAULT_APP_SETTINGS;
  if (ctx.profile.role === 'operator' && !hasOperatorPermission(ctx, 'showTransactions')) {
    redirect('/');
  }
  if (ctx.profile.role === 'admin' && !hasOperatorPermission(ctx, 'showTransactions')) {
    redirect('/settings');
  }
  const canIssueMaterial = hasOperatorPermission(ctx, 'canIssueMaterial');
  const canReturnMaterial = hasOperatorPermission(ctx, 'canReturnMaterial');
  const canEditIssueEntry = hasOperatorPermission(ctx, 'canEditIssueEntry');
  const canEditReturnEntry = hasOperatorPermission(ctx, 'canEditReturnEntry');
  const canDeleteIssueEntry = hasOperatorPermission(ctx, 'canDeleteIssueEntry');
  const canToggleIssueCompletion = hasOperatorPermission(ctx, 'canToggleIssueCompletion');
  const canTransact = canIssueMaterial || canReturnMaterial;
  const isAdmin = ctx.profile.role === 'admin';

  const issues = issRes.data || [];
  const returns = retRes.data || [];
  const openIssues = computeIssuesWithBalances(issues, returns);

  const materialTypes: Record<string, string | null> = {};
  for (const p of pipes) {
    materialTypes[p.id] = p.material_type;
  }

  let initialType: TransactionOperationType = '';
  if (!canTransact || params.type === 'history') {
    initialType = 'history';
  } else if ((params.type === 'issue' || params.pipeId) && canIssueMaterial) {
    initialType = 'issue';
  } else if (params.type === 'return' && canReturnMaterial) {
    initialType = 'return';
  }

  return (
    <div className="space-y-6">
      <FadeInSlide>
        <div>
          <h1 className="text-2xl font-extrabold tracking-tight text-slate-900">
            Material Issue &amp; Return
          </h1>
          <p className="text-sm text-slate-500 mt-0.5">
            Select Material Issued, Material Return, or History from the dropdown
          </p>
        </div>
      </FadeInSlide>

      <FadeInSlide delay={0.05}>
        <MaterialTransactionsClient
          employees={employees}
          pipes={pipes}
          sites={sites}
          openIssues={openIssues}
          issues={issues}
          returns={returns}
          materialTypes={materialTypes}
          returnToleranceG={settings.return_tolerance_g}
          timezone={settings.timezone}
          precision={settings.display_precision_ft}
          requireRollSelection={settings.require_roll_selection ?? false}
          canTransact={canTransact}
          canIssueMaterial={canIssueMaterial}
          canReturnMaterial={canReturnMaterial}
          canEditIssueEntry={canEditIssueEntry}
          canEditReturnEntry={canEditReturnEntry}
          canDeleteIssueEntry={canDeleteIssueEntry}
          canToggleIssueCompletion={canToggleIssueCompletion}
          isAdmin={isAdmin}
          initialType={initialType}
          initialIssueParams={params}
        />
      </FadeInSlide>
    </div>
  );
}
