import { redirect } from 'next/navigation';
import { hasOperatorPermission, requireAuth, resolveUiAccessConfig } from '@/lib/supabase/auth';
import { getAllEmployees, getAllUserProfiles } from '@/lib/supabase/queries';
import {
  TeamManagementClient,
  type TeamTab,
} from '@/components/employees/team-management-client';
import { FadeInSlide } from '@/components/ui/motion-primitives';

export default async function EmployeesPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | undefined>>;
}) {
  const ctx = await requireAuth(['admin', 'operator', 'viewer']);
  if (ctx.profile.role === 'operator' && !hasOperatorPermission(ctx, 'showEmployees')) {
    redirect('/');
  }
  if (ctx.profile.role === 'admin' && !hasOperatorPermission(ctx, 'showEmployees')) {
    redirect('/settings');
  }
  const uiConfig = resolveUiAccessConfig(ctx.settings.ui_access_config);
  const isAdmin = ctx.profile.role === 'admin' && uiConfig.adminAccess.showUsersTab;
  const canAddEmployee = hasOperatorPermission(ctx, 'canAddEmployee');
  const canEditEmployee = hasOperatorPermission(ctx, 'canEditEmployee');
  const canToggleEmployeeStatus = hasOperatorPermission(ctx, 'canToggleEmployeeStatus');
  const canDeleteEmployee = hasOperatorPermission(ctx, 'canDeleteEmployee');
  const canEditEmployees = canAddEmployee || canEditEmployee || canToggleEmployeeStatus;

  const [employees, users, params] = await Promise.all([
    getAllEmployees(),
    isAdmin ? getAllUserProfiles(ctx.profile.organization_id) : Promise.resolve([]),
    searchParams,
  ]);

  const hasServiceRoleKey = Boolean(process.env.SUPABASE_SERVICE_ROLE_KEY);
  const initialTab: TeamTab =
    params.tab === 'users' && isAdmin ? 'users' : 'employees';

  return (
    <div className="space-y-6">
      <FadeInSlide>
        <div>
          <h1 className="text-2xl font-extrabold tracking-tight text-slate-900">
            {isAdmin ? 'Employees & User Management' : 'Employees'}
          </h1>
          <p className="text-sm text-slate-500 mt-0.5">
            {isAdmin
              ? 'Manage technicians, material ledgers, staff accounts, and role permissions'
              : 'Manage technicians and view individual material issue/return ledgers'}
          </p>
        </div>
      </FadeInSlide>

      <FadeInSlide delay={0.05}>
        <TeamManagementClient
          initialEmployees={employees}
          canEditEmployees={canEditEmployees}
          canAddEmployee={canAddEmployee}
          canEditEmployee={canEditEmployee}
          canToggleEmployeeStatus={canToggleEmployeeStatus}
          canDeleteEmployee={canDeleteEmployee}
          isAdmin={isAdmin}
          initialUsers={users}
          currentUserId={ctx.userId}
          organization={ctx.organization}
          hasServiceRoleKey={hasServiceRoleKey}
          initialTab={initialTab}
        />
      </FadeInSlide>
    </div>
  );
}
