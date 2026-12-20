import { DEFAULT_APP_SETTINGS, requireAuth } from '@/lib/supabase/auth';
import {
  getAllEmployees,
  getAllSites,
  getIssuesWithBalances,
  getPipesWithActiveCalibration,
} from '@/lib/supabase/queries';
import { createClient, isServerSupabaseConfigured } from '@/lib/supabase/server';
import type { IssueTransaction, ReturnTransaction } from '@/lib/supabase/types';
import { SitesClient } from '@/components/sites/sites-client';
import { FadeInSlide } from '@/components/ui/motion-primitives';

export default async function SitesPage() {
  const [ctx, sites, employees, pipes, openIssues] = await Promise.all([
    requireAuth(['admin', 'operator', 'viewer']),
    getAllSites(),
    getAllEmployees(),
    getPipesWithActiveCalibration(),
    getIssuesWithBalances(),
  ]);

  const settings = ctx.settings || DEFAULT_APP_SETTINGS;
  const canTransact = ['admin', 'operator'].includes(ctx.profile.role);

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
          returnToleranceG={settings.return_tolerance_g}
          timezone={settings.timezone}
          precision={settings.display_precision_ft}
          canTransact={canTransact}
        />
      </FadeInSlide>
    </div>
  );
}
