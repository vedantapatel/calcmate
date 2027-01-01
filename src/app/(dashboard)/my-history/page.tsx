import { redirect } from 'next/navigation';
import { DEFAULT_APP_SETTINGS, requireAuth, resolveUiAccessConfig } from '@/lib/supabase/auth';
import { computeIssuesWithBalances } from '@/lib/supabase/queries';
import { createClient } from '@/lib/supabase/server';
import type {
  Employee,
  EmployeeReturnRequest,
  IssueTransaction,
  ReturnTransaction,
} from '@/lib/supabase/types';
import { EmployeeHistoryClient } from '@/components/employees/employee-history-client';
import { EmployeeReturnClient } from '@/components/employees/employee-return-client';
import { Card, CardContent } from '@/components/ui/card';

export default async function MyHistoryPage() {
  const ctx = await requireAuth(['employee', 'admin', 'operator', 'viewer']);
  const settings = ctx.settings || DEFAULT_APP_SETTINGS;
  const uiConfig = resolveUiAccessConfig(settings.ui_access_config);
  const isEmployeeRole = ctx.profile.role === 'employee';
  if (isEmployeeRole && !uiConfig.employeeAccess.showMyHistory) {
    redirect('/calculator');
  }
  const supabase = await createClient();

  const { data: employee } = await supabase
    .from('employees')
    .select('*')
    .eq('user_id', ctx.userId)
    .single<Employee>();

  if (!employee) {
    return (
      <Card>
        <CardContent className="p-8 text-center text-sm text-slate-600">
          No employee ledger is linked to your account yet. Contact your administrator.
        </CardContent>
      </Card>
    );
  }

  const maxHistoryDays = isEmployeeRole
    ? (settings.employee_history_max_days ?? 0)
    : 0;
  const allowedViewMode = isEmployeeRole
    ? (settings.employee_history_view_mode ?? 'both')
    : 'both';

  let cutoffDateStr: string | null = null;
  if (maxHistoryDays > 0) {
    const d = new Date();
    d.setDate(d.getDate() - (maxHistoryDays - 1));
    cutoffDateStr = d.toISOString().slice(0, 10);
  }

  let issueQuery = supabase
    .from('issue_transactions')
    .select('*')
    .eq('employee_id', employee.id)
    .order('created_at', { ascending: false });

  let returnQuery = supabase
    .from('return_transactions')
    .select('*')
    .eq('employee_id', employee.id)
    .order('created_at', { ascending: false });

  if (cutoffDateStr) {
    issueQuery = issueQuery.gte('created_at', `${cutoffDateStr}T00:00:00.000Z`);
    returnQuery = returnQuery.gte('created_at', `${cutoffDateStr}T00:00:00.000Z`);
  }

  const [{ data: issues }, { data: returns }, { data: returnRequests }] =
    await Promise.all([
      issueQuery.returns<IssueTransaction[]>(),
      returnQuery.returns<ReturnTransaction[]>(),
      supabase
        .from('employee_return_requests')
        .select('*')
        .eq('employee_id', employee.id)
        .order('created_at', { ascending: false })
        .returns<EmployeeReturnRequest[]>(),
    ]);

  const openIssues = computeIssuesWithBalances(issues || [], returns || []);

  const showReturnBox = !isEmployeeRole || uiConfig.employeeAccess.allowReturnRequest;

  return (
    <div className="space-y-8">
      {showReturnBox && (
        <EmployeeReturnClient
          openIssues={openIssues}
          initialRequests={returnRequests || []}
          timezone={settings.timezone}
          precision={settings.display_precision_ft}
        />
      )}
      <EmployeeHistoryClient
        employee={employee}
        issues={issues || []}
        returns={returns || []}
        timezone={settings.timezone}
        precision={settings.display_precision_ft}
        hideBackButton
        maxHistoryDays={maxHistoryDays}
        allowedViewMode={allowedViewMode}
        showSummaryCards={!isEmployeeRole || uiConfig.employeeAccess.showHistorySummaryCards}
        showFilters={!isEmployeeRole || uiConfig.employeeAccess.showHistoryFilters}
        canExport={!isEmployeeRole || uiConfig.employeeAccess.canExportHistory}
      />
    </div>
  );
}
