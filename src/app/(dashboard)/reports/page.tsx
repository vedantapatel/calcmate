import { DEFAULT_APP_SETTINGS, requireAuth } from '@/lib/supabase/auth';
import { createClient, isServerSupabaseConfigured } from '@/lib/supabase/server';
import type { IssueTransaction, ReturnTransaction } from '@/lib/supabase/types';
import { ReportsClient } from '@/components/reports/reports-client';
import { FadeInSlide } from '@/components/ui/motion-primitives';

export default async function ReportsPage() {
  const ctx = await requireAuth(['admin', 'operator', 'viewer']);
  const settings = ctx?.settings || DEFAULT_APP_SETTINGS;

  let issues: IssueTransaction[] = [];
  let returns: ReturnTransaction[] = [];

  if (isServerSupabaseConfigured()) {
    const supabase = await createClient();
    const [{ data: iss }, { data: ret }] = await Promise.all([
      supabase
        .from('issue_transactions')
        .select('*')
        .order('created_at', { ascending: false })
        .returns<IssueTransaction[]>(),
      supabase
        .from('return_transactions')
        .select('*')
        .order('created_at', { ascending: false })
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
            Reports &amp; Reconciliation
          </h1>
          <p className="text-sm text-slate-500 mt-0.5">
            Employee-wise and material-wise consumption reconciled from posted transactions
          </p>
        </div>
      </FadeInSlide>

      <FadeInSlide delay={0.05}>
        <ReportsClient
          issues={issues}
          returns={returns}
          precision={settings.display_precision_ft}
        />
      </FadeInSlide>
    </div>
  );
}
