import { redirect } from 'next/navigation';
import { DEFAULT_APP_SETTINGS, hasOperatorPermission, requireAuth } from '@/lib/supabase/auth';
import { getRecentAuditLogs } from '@/lib/supabase/queries';
import { Card, CardContent } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { FadeInSlide } from '@/components/ui/motion-primitives';
import { formatDateTimeInTz } from '@/lib/utils/format';

export default async function AuditLogsPage() {
  const ctx = await requireAuth(['admin', 'operator']);
  if (!hasOperatorPermission(ctx, 'showAuditLogs')) {
    redirect(ctx.profile.role === 'admin' ? '/settings' : '/');
  }
  const logs = await getRecentAuditLogs(100);

  const timezone = ctx.settings.timezone || DEFAULT_APP_SETTINGS.timezone;

  return (
    <div className="space-y-6">
      <FadeInSlide>
        <div>
          <h1 className="text-2xl font-extrabold tracking-tight text-slate-900">
            Audit Logs
          </h1>
          <p className="text-sm text-slate-500 mt-0.5">
            Immutable trail of sensitive actions, calibrations, and transaction reversals
          </p>
        </div>
      </FadeInSlide>

      <FadeInSlide delay={0.05}>
        <Card>
          <CardContent className="p-0">
            {logs.length === 0 ? (
              <div className="p-10 text-center text-sm text-slate-500">
                No audit events recorded yet.
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-xs text-left">
                  <thead className="bg-[#FAF8F5] text-slate-500 uppercase border-b border-[#E7E2DA]">
                    <tr>
                      <th className="px-4 py-3 font-semibold">Timestamp</th>
                      <th className="px-4 py-3 font-semibold">Actor</th>
                      <th className="px-4 py-3 font-semibold">Action</th>
                      <th className="px-4 py-3 font-semibold">Entity</th>
                      <th className="px-4 py-3 font-semibold">Reason / Details</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#E7E2DA]">
                    {logs.map((log) => (
                      <tr key={log.id} className="hover:bg-[#FAF8F5]/60">
                        <td className="px-4 py-3 text-slate-500 whitespace-nowrap">
                          {formatDateTimeInTz(log.created_at, timezone)}
                        </td>
                        <td className="px-4 py-3 font-semibold text-slate-900">
                          {log.actor_name || 'System'}
                        </td>
                        <td className="px-4 py-3">
                          <Badge variant="copper">{log.action}</Badge>
                        </td>
                        <td className="px-4 py-3 font-mono text-slate-600">
                          {log.entity_type}:{log.entity_id.slice(0, 8)}
                        </td>
                        <td className="px-4 py-3 text-slate-600">
                          {log.reason || 'Recorded'}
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
    </div>
  );
}
