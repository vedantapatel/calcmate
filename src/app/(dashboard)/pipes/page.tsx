import { DEFAULT_APP_SETTINGS, requireAuth } from '@/lib/supabase/auth';
import { createClient } from '@/lib/supabase/server';
import type { PipeCalibrationRevision, PipeSpecification } from '@/lib/supabase/types';
import { PipesClient } from '@/components/pipes/pipes-client';
import { FadeInSlide } from '@/components/ui/motion-primitives';

export default async function PipesPage() {
  const ctx = await requireAuth(['admin']);
  const supabase = await createClient();

  const [{ data: pipes }, { data: revisions }] = await Promise.all([
    supabase
      .from('pipe_specifications')
      .select('*')
      .order('pipe_code', { ascending: true })
      .returns<PipeSpecification[]>(),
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
            Manage material types and immutable grams-per-foot calibration revisions
          </p>
        </div>
      </FadeInSlide>

      <FadeInSlide delay={0.05}>
        <PipesClient
          initialPipes={pipes || []}
          initialRevisions={revisions || []}
          timezone={ctx.settings.timezone || DEFAULT_APP_SETTINGS.timezone}
        />
      </FadeInSlide>
    </div>
  );
}
