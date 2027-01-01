import { redirect } from 'next/navigation';
import { DEFAULT_APP_SETTINGS, hasOperatorPermission, requireAuth, resolveUiAccessConfig } from '@/lib/supabase/auth';
import { getPipesWithActiveCalibration } from '@/lib/supabase/queries';
import { createClient } from '@/lib/supabase/server';
import type { PipeCalibrationRevision } from '@/lib/supabase/types';
import { PipesClient } from '@/components/pipes/pipes-client';
import { FadeInSlide } from '@/components/ui/motion-primitives';

export default async function PipesPage() {
  const ctx = await requireAuth(['admin', 'operator']);
  const uiConfig = resolveUiAccessConfig(ctx.settings.ui_access_config);
  if (ctx.profile.role === 'operator' && !uiConfig.operatorAccess.canManagePipes) {
    redirect('/');
  }
  const supabase = await createClient();

  const [pipesWithStock, { data: revisions }] = await Promise.all([
    getPipesWithActiveCalibration(),
    supabase
      .from('pipe_calibration_revisions')
      .select('*')
      .order('revision_number', { ascending: false })
      .returns<PipeCalibrationRevision[]>(),
  ]);

  return (
    <div className="space-y-6">
      <FadeInSlide>
        <div>
          <h1 className="text-2xl font-extrabold tracking-tight text-slate-900">
            Material Specifications &amp; Calibrations
          </h1>
          <p className="text-sm text-slate-500 mt-0.5">
            Manage material types, package stock, and immutable grams-per-foot calibration revisions
          </p>
        </div>
      </FadeInSlide>

      <FadeInSlide delay={0.05}>
        <PipesClient
          initialPipes={pipesWithStock}
          initialRevisions={revisions || []}
          timezone={ctx.settings.timezone || DEFAULT_APP_SETTINGS.timezone}
          permissions={{
            canAddPipe: hasOperatorPermission(ctx, 'canAddPipe'),
            canEditPipe: hasOperatorPermission(ctx, 'canEditPipe'),
            canTogglePipeStatus: hasOperatorPermission(ctx, 'canTogglePipeStatus'),
            canDeletePipe: hasOperatorPermission(ctx, 'canDeletePipe'),
            canManageCalibrations: hasOperatorPermission(ctx, 'canManageCalibrations'),
            canAddRoll: hasOperatorPermission(ctx, 'canAddRoll'),
            canEditRoll: hasOperatorPermission(ctx, 'canEditRoll'),
            canToggleRollStatus: hasOperatorPermission(ctx, 'canToggleRollStatus'),
            canDeleteRoll: hasOperatorPermission(ctx, 'canDeleteRoll'),
          }}
        />
      </FadeInSlide>
    </div>
  );
}
