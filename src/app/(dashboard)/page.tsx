import Link from 'next/link';
import { redirect } from 'next/navigation';
import {
  ArrowUpRight,
  RotateCcw,
  UserPlus,
  BarChart3,
  Scale,
  Wrench,
} from 'lucide-react';
import { getAuthContext, DEFAULT_APP_SETTINGS, hasOperatorPermission, resolveUiAccessConfig } from '@/lib/supabase/auth';
import {
  getDashboardStats,
  getPipesWithActiveCalibration,
} from '@/lib/supabase/queries';
import { CopperCalculator } from '@/components/calculator/copper-calculator';
import { DashboardKpis } from '@/components/dashboard/dashboard-kpis';
import { DashboardCollapsiblePanels } from '@/components/dashboard/dashboard-collapsible-panels';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { FadeInSlide } from '@/components/ui/motion-primitives';
import { formatDateTimeInTz, formatLengthFt, formatWeightG } from '@/lib/utils/format';

export default async function DashboardPage() {
  const ctx = await getAuthContext();
  if (ctx?.profile.role === 'employee') {
    redirect('/calculator');
  }

  const [pipes, stats] = await Promise.all([
    getPipesWithActiveCalibration(),
    getDashboardStats(),
  ]);

  const settings = ctx?.settings || DEFAULT_APP_SETTINGS;
  const uiConfig = resolveUiAccessConfig(settings.ui_access_config);
  const canIssue = ctx ? hasOperatorPermission(ctx, 'canIssueMaterial') : false;
  const canReturn = ctx ? hasOperatorPermission(ctx, 'canReturnMaterial') : false;
  const canViewEmployees = ctx ? hasOperatorPermission(ctx, 'showEmployees') || ctx.profile.role === 'viewer' : false;
  const canManagePipes = !ctx || hasOperatorPermission(ctx, 'canManagePipes');

  if (ctx?.profile.role === 'operator' && !uiConfig.operatorAccess.showDashboard) {
    redirect('/transactions');
  }
  if (ctx?.profile.role === 'admin' && !uiConfig.adminAccess.showDashboard) {
    redirect('/settings');
  }

  return (
    <div className="space-y-6">
      <FadeInSlide>
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <h1 className="text-2xl sm:text-3xl font-extrabold tracking-tight text-slate-900">
              {settings.business_name}
            </h1>
            <p className="text-sm text-slate-500 mt-0.5">
              {uiConfig.adminUi.customTagline || 'Calculator-first material issue & return operations'}
            </p>
          </div>
          {uiConfig.dashboard.showQuickActions && (
            <div className="flex flex-wrap items-center gap-2.5">
              {canIssue && (
                <Link href="/transactions?type=issue">
                  <Button variant="primary" size="sm">
                    <ArrowUpRight className="h-4 w-4" />
                    Issue Material
                  </Button>
                </Link>
              )}
              {canReturn && (
                <Link href="/transactions?type=return">
                  <Button variant="secondary" size="sm">
                    <RotateCcw className="h-4 w-4" />
                    Record Return
                  </Button>
                </Link>
              )}
              {canViewEmployees && (
                <Link href="/employees">
                  <Button variant="outline" size="sm">
                    <UserPlus className="h-4 w-4" />
                    Employees
                  </Button>
                </Link>
              )}
            {canManagePipes && (
              <Link href="/pipes">
                <Button variant="outline" size="sm">
                  <Wrench className="h-4 w-4" />
                  Material Settings
                </Button>
              </Link>
            )}
            <Link href="/reports">
              <Button variant="outline" size="sm">
                <BarChart3 className="h-4 w-4" />
                Reports
              </Button>
            </Link>
            </div>
          )}
        </div>
      </FadeInSlide>

      {/* Primary Calculator-First Experience */}
      {uiConfig.dashboard.showCalculator && (
        <FadeInSlide delay={0.05}>
          <CopperCalculator
            pipes={pipes}
            defaultPrecision={settings.display_precision_ft}
            canIssue={canIssue}
            canManagePipes={canManagePipes}
          />
        </FadeInSlide>
      )}

      {/* KPI Strip with Material Type Filter */}
      {uiConfig.dashboard.showKpis && (
        <DashboardKpis
          activeEmployees={stats.activeEmployees}
          pipes={pipes}
          postedIssues={stats.postedIssues}
          postedReturns={stats.postedReturns}
          precision={settings.display_precision_ft}
        />
      )}

      {/* Collapsible Remaining Material-wise Rolls & Pending Issued Entries */}
      <FadeInSlide delay={0.1}>
        <DashboardCollapsiblePanels
          pipes={pipes}
          pendingIssues={stats.pendingIssues}
          timezone={settings.timezone}
          precision={settings.display_precision_ft}
          canIssue={canIssue}
        />
      </FadeInSlide>

      {/* Recent Transactions */}
      {uiConfig.dashboard.showRecentTransactions && (
      <FadeInSlide delay={0.12}>
        <Card>
          <CardHeader className="flex flex-row items-center justify-between border-b border-[#E7E2DA]">
            <div>
              <CardTitle>Recent Issue Transactions</CardTitle>
              <p className="text-xs text-slate-500 mt-0.5">
                Latest posted material issues from database
              </p>
            </div>
            <Link href="/transactions?type=history">
              <Button variant="ghost" size="sm">
                View All History
              </Button>
            </Link>
          </CardHeader>
          <CardContent className="p-0">
            {stats.recentIssues.length === 0 ? (
              <div className="p-10 text-center text-sm text-slate-500">
                <Scale className="h-8 w-8 mx-auto text-slate-300 mb-2" />
                No issue transactions recorded yet. Use the calculator above to start an issue.
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-sm text-left">
                  <thead className="bg-[#FAF8F5] text-xs uppercase text-slate-500 border-b border-[#E7E2DA]">
                    <tr>
                      <th className="px-5 py-3 font-semibold">Employee</th>
                      <th className="px-5 py-3 font-semibold">Material</th>
                      <th className="px-5 py-3 font-semibold text-right">Net Weight</th>
                      <th className="px-5 py-3 font-semibold text-right">Length</th>
                      <th className="px-5 py-3 font-semibold">Status</th>
                      <th className="px-5 py-3 font-semibold">Date</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#E7E2DA]">
                    {stats.recentIssues.map((tx) => (
                      <tr key={tx.id} className="hover:bg-[#FAF8F5]/60 transition-colors">
                        <td className="px-5 py-3.5 font-medium text-slate-800">
                          <Link
                            href={`/employees/${tx.employee_id}`}
                            className="hover:text-[#B85D32] hover:underline"
                          >
                            {tx.employee_name_snapshot}
                          </Link>
                        </td>
                        <td className="px-5 py-3.5 text-slate-600">
                          <span className="font-mono text-xs text-slate-500 mr-1.5">
                            {tx.pipe_code_snapshot}
                          </span>
                          {tx.pipe_name_snapshot}
                        </td>
                        <td className="px-5 py-3.5 text-right font-mono text-slate-700 tabular-nums">
                          {formatWeightG(tx.net_weight_g)}
                        </td>
                        <td className="px-5 py-3.5 text-right font-mono font-semibold text-slate-900 tabular-nums">
                          {formatLengthFt(tx.calculated_length_ft, settings.display_precision_ft)}
                        </td>
                        <td className="px-5 py-3.5">
                          <Badge variant={tx.status === 'posted' ? 'success' : 'danger'}>
                            {tx.status}
                          </Badge>
                        </td>
                        <td className="px-5 py-3.5 text-xs text-slate-500 whitespace-nowrap">
                          {formatDateTimeInTz(tx.created_at, settings.timezone)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </CardContent>
        </Card>
      </FadeInSlide>
      )}
    </div>
  );
}
