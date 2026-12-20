import { NextResponse } from 'next/server';
import { isServerSupabaseConfigured } from '@/lib/supabase/server';

export async function GET() {
  return NextResponse.json({
    status: 'ok',
    app: 'UMIYA AIRCONDITIONER',
    supabaseConfigured: isServerSupabaseConfigured(),
    timestamp: new Date().toISOString(),
  });
}
