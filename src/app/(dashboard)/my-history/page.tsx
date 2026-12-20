import { DEFAULT_APP_SETTINGS, requireAuth } from '@/lib/supabase/auth';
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

  const [{ data: issues }, { data: returns }, { data: returnRequests }] =
    await Promise.all([
      supabase
        .from('issue_transactions')
        .select('*')
        .eq('employee_id', employee.id)
        .order('created_at', { ascending: false })
        .returns<IssueTransaction[]>(),
      supabase
        .from('return_transactions')
        .select('*')
        .eq('employee_id', employee.id)
        .order('created_at', { ascending: false })
        .returns<ReturnTransaction[]>(),
      supabase
        .from('employee_return_requests')
        .select('*')
        .eq('employee_id', employee.id)
        .order('created_at', { ascending: false })
        .returns<EmployeeReturnRequest[]>(),
    ]);

  const openIssues = computeIssuesWithBalances(issues || [], returns || []);

  return (
    <div className="space-y-8">
      <EmployeeReturnClient
        openIssues={openIssues}
        initialRequests={returnRequests || []}
        timezone={settings.timezone}
        precision={settings.display_precision_ft}
      />
      <EmployeeHistoryClient
        employee={employee}
        issues={issues || []}
        returns={returns || []}
        timezone={settings.timezone}
        precision={settings.display_precision_ft}
        hideBackButton
      />
    </div>
  );
}
