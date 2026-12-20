import { requireAuth } from '@/lib/supabase/auth';
import { SettingsClient } from '@/components/admin/settings-client';
import { FadeInSlide } from '@/components/ui/motion-primitives';

export default async function SettingsPage() {
  const ctx = await requireAuth(['admin']);

  return (
    <div className="space-y-6">
      <FadeInSlide>
        <div>
          <h1 className="text-2xl font-extrabold tracking-tight text-slate-900">
            Application Settings
          </h1>
          <p className="text-sm text-slate-500 mt-0.5">
            Configure business identity, scale precision, and timezone
          </p>
        </div>
      </FadeInSlide>

      <FadeInSlide delay={0.05}>
        <SettingsClient initialSettings={ctx.settings} />
      </FadeInSlide>
    </div>
  );
}
