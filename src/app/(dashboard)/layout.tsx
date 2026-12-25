import { Suspense } from 'react';
import { redirect } from 'next/navigation';
import { AppShell } from '@/components/layout/app-shell';
import { DEFAULT_APP_SETTINGS, getAuthContext, resolveUiAccessConfig } from '@/lib/supabase/auth';
import { isServerSupabaseConfigured } from '@/lib/supabase/server';

export default async function DashboardLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const configured = isServerSupabaseConfigured();
  const ctx = await getAuthContext();

  if (configured && !ctx) {
    redirect('/login');
  }

  return (
    <Suspense fallback={<div className="min-h-screen bg-[#FAF8F5]" />}>
      <AppShell
        businessName={ctx?.settings.business_name || DEFAULT_APP_SETTINGS.business_name}
        profile={ctx?.profile || null}
        uiConfig={resolveUiAccessConfig(ctx?.settings.ui_access_config)}
      >
        {!configured && (
          <div className="mb-6 rounded-2xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900">
            <strong>Setup Required:</strong> Supabase environment variables are not configured in{' '}
            <code className="font-mono bg-amber-100 px-1.5 py-0.5 rounded">.env.local</code>. Database
            persistence and authentication are disabled until connected.
          </div>
        )}
        {children}
      </AppShell>
    </Suspense>
  );
}
