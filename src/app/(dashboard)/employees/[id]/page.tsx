import { notFound } from 'next/navigation';
import { DEFAULT_APP_SETTINGS, requireAuth } from '@/lib/supabase/auth';
import { createClient, isServerSupabaseConfigured } from '@/lib/supabase/server';
import type { Employee, IssueTransaction, ReturnTransaction } from '@/lib/supabase/types';
import { EmployeeHistoryClient } from '@/components/employees/employee-history-client';

export default async function EmployeeDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  if (!isServerSupabaseConfigured()) notFound();

  const [ctx, supabase] = await Promise.all([
    requireAuth(['admin', 'operator', 'viewer']),
    createClient(),
  ]);
  const settings = ctx?.settings || DEFAULT_APP_SETTINGS;

  const [{ data: employee }, { data: issues }, { data: returns }] =
    await Promise.all([
      supabase.from('employees').select('*').eq('id', id).single<Employee>(),
      supabase
        .from('issue_transactions')
        .select('*')
        .eq('employee_id', id)
        .order('created_at', { ascending: false })
        .returns<IssueTransaction[]>(),
      supabase
        .from('return_transactions')
        .select('*')
        .eq('employee_id', id)
        .order('created_at', { ascending: false })
        .returns<ReturnTransaction[]>(),
    ]);

  if (!employee) notFound();

  return (
    <EmployeeHistoryClient
      employee={employee}
      issues={issues || []}
      returns={returns || []}
      timezone={settings.timezone}
      precision={settings.display_precision_ft}
    />
  );
}
