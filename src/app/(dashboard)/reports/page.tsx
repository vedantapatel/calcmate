import { redirect } from 'next/navigation';
import { DEFAULT_APP_SETTINGS, hasEmployeePermission, hasOperatorPermission, requireAuth } from '@/lib/supabase/auth';
import { createClient, isServerSupabaseConfigured } from '@/lib/supabase/server';
import type { IssueTransaction, ReturnTransaction } from '@/lib/supabase/types';
import { ReportsClient } from '@/components/reports/reports-client';
import { FadeInSlide } from '@/components/ui/motion-primitives';

export default async function ReportsPage() {
  const configured = isServerSupabaseConfigured();
  const supabase = configured ? await createClient() : null;

  const [ctx, issRes, retRes] = await Promise.all([
    requireAuth(['admin', 'operator', 'viewer', 'employee']),
    supabase
      ? supabase
          .from('issue_transactions')
          .select('*')
          .order('created_at', { ascending: false })
          .limit(1000)
          .returns<IssueTransaction[]>()
      : Promise.resolve({ data: [] as IssueTransaction[] }),
    supabase
      ? supabase
          .from('return_transactions')
          .select('*')
          .order('created_at', { ascending: false })
          .limit(1000)
          .returns<ReturnTransaction[]>()
      : Promise.resolve({ data: [] as ReturnTransaction[] }),
  ]);

  const settings = ctx?.settings || DEFAULT_APP_SETTINGS;
  if (ctx.profile.role === 'operator' && !hasOperatorPermission(ctx, 'showReports')) {
    redirect('/');
  }
  if (ctx.profile.role === 'admin' && !hasOperatorPermission(ctx, 'showReports')) {
    redirect('/settings');
  }
  if (ctx.profile.role === 'employee' && !hasEmployeePermission(ctx, 'showReports')) {
    redirect('/calculator');
  }
  const canExportReports =
    ctx.profile.role === 'viewer' ||
    ((ctx.profile.role === 'admin' || ctx.profile.role === 'operator') &&
      hasOperatorPermission(ctx, 'canExportReports'));
  const issues = issRes.data || [];
  const returns = retRes.data || [];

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
          canExport={canExportReports}
        />
      </FadeInSlide>
    </div>
  );
}
