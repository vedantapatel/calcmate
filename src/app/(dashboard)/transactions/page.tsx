import { DEFAULT_APP_SETTINGS, requireAuth } from '@/lib/supabase/auth';
import {
  getAllEmployees,
  getAllSites,
  getIssuesWithBalances,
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
  const [ctx, employees, pipes, sites, openIssues, params] = await Promise.all([
    requireAuth(['admin', 'operator', 'viewer']),
    getAllEmployees(),
    getPipesWithActiveCalibration(),
    getAllSites(),
    getIssuesWithBalances(),
    searchParams,
  ]);

  const settings = ctx.settings || DEFAULT_APP_SETTINGS;
  const canTransact = ['admin', 'operator'].includes(ctx.profile.role);
  const isAdmin = ctx.profile.role === 'admin';

  let issues: IssueTransaction[] = [];
  let returns: ReturnTransaction[] = [];

  if (isServerSupabaseConfigured()) {
    const supabase = await createClient();
    const [{ data: iss }, { data: ret }] = await Promise.all([
      supabase
        .from('issue_transactions')
        .select('*')
        .order('created_at', { ascending: false })
        .limit(500)
        .returns<IssueTransaction[]>(),
      supabase
        .from('return_transactions')
        .select('*')
        .order('created_at', { ascending: false })
        .limit(500)
        .returns<ReturnTransaction[]>(),
    ]);
    issues = iss || [];
    returns = ret || [];
  }

  const materialTypes: Record<string, string | null> = {};
  for (const p of pipes) {
    materialTypes[p.id] = p.material_type;
  }

  let initialType: TransactionOperationType = '';
  if (!canTransact || params.type === 'history') {
    initialType = 'history';
  } else if (params.type === 'issue' || params.pipeId) {
    initialType = 'issue';
  } else if (params.type === 'return') {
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
          canTransact={canTransact}
          isAdmin={isAdmin}
          initialType={initialType}
          initialIssueParams={params}
        />
      </FadeInSlide>
    </div>
  );
}
