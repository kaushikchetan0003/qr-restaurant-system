import { NextResponse } from 'next/server';
import { getAuthenticatedStaff } from '@/lib/auth';
import { createServiceRoleClient } from '@/lib/supabase/server';

export const dynamic = 'force-dynamic';

export async function GET() {
  const { staff, error, status } = await getAuthenticatedStaff();
  if (!staff) {
    return NextResponse.json({ error }, { status });
  }

  const db = createServiceRoleClient();
  const { data: restaurant } = await db
    .from('restaurants')
    .select('id, name, address, phone, tax_percent, currency')
    .eq('id', staff.restaurant_id)
    .maybeSingle();

  return NextResponse.json({ staff, restaurant });
}
