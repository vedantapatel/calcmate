import { redirect } from 'next/navigation';
import { getAuthContext, DEFAULT_APP_SETTINGS, resolveUiAccessConfig } from '@/lib/supabase/auth';
import { getPipesWithActiveCalibration } from '@/lib/supabase/queries';
import { CopperCalculator } from '@/components/calculator/copper-calculator';
import { FadeInSlide } from '@/components/ui/motion-primitives';

export default async function CalculatorPage() {
  const [ctx, pipes] = await Promise.all([
    getAuthContext(),
    getPipesWithActiveCalibration(),
  ]);

  const settings = ctx?.settings || DEFAULT_APP_SETTINGS;
  const uiConfig = resolveUiAccessConfig(settings.ui_access_config);
  if (ctx?.profile.role === 'employee' && !uiConfig.employeeAccess.showCalculator) {
    if (uiConfig.employeeAccess.showMyHistory) redirect('/my-history');
    if (uiConfig.employeeAccess.showSites) redirect('/sites');
    if (uiConfig.employeeAccess.showDashboard) redirect('/');
    redirect('/reports');
  }
  const canIssue = ctx ? ['admin', 'operator'].includes(ctx.profile.role) : false;
  const canManagePipes = !ctx || ctx.profile.role === 'admin';

  return (
    <div className="space-y-6">
      <FadeInSlide>
        <div>
          <h1 className="text-2xl font-extrabold tracking-tight text-slate-900">
            Material Calculator
          </h1>
          <p className="text-sm text-slate-500 mt-0.5">
            Fast weight-to-length calculation without saving a transaction
          </p>
        </div>
      </FadeInSlide>

      <FadeInSlide delay={0.05}>
        <CopperCalculator
          pipes={pipes}
          defaultPrecision={settings.display_precision_ft}
          canIssue={canIssue}
          canManagePipes={canManagePipes}
        />
      </FadeInSlide>
    </div>
  );
}
