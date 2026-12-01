import { NextResponse } from 'next/server';
import { getAuthenticatedStaff } from '@/lib/auth';
import { createServiceRoleClient } from '@/lib/supabase/server';

export const dynamic = 'force-dynamic';

export async function GET() {
  const { staff, error, status } = await getAuthenticatedStaff(['waiter', 'admin']);
  if (!staff) {
    return NextResponse.json({ error }, { status });
  }

  try {
    const db = createServiceRoleClient();

    const [restRes, readyRes, activeRes, requestsRes, tablesRes] = await Promise.all([
      db
        .from('restaurants')
        .select('id, name, currency, tax_percent')
        .eq('id', staff.restaurant_id)
        .maybeSingle(),
      db
        .from('orders')
        .select('*, order_items(*)')
        .eq('status', 'ready')
        .order('updated_at', { ascending: true }),
      db
        .from('orders')
        .select('id, table_id, status, total_amount, payment_status')
        .eq('payment_status', 'unpaid')
        .neq('status', 'cancelled'),
      db
        .from('service_requests')
        .select('*')
        .eq('status', 'open')
        .order('created_at', { ascending: true }),
      db
        .from('tables')
        .select('*')
        .eq('restaurant_id', staff.restaurant_id)
        .order('table_number', { ascending: true }),
    ]);

    return NextResponse.json({
      staff,
      restaurant: restRes.data,
      readyOrders: readyRes.data ?? [],
      activeUnpaidOrders: activeRes.data ?? [],
      serviceRequests: requestsRes.data ?? [],
      tables: tablesRes.data ?? [],
    });
  } catch (err) {
    console.error('GET /api/waiter/dashboard error:', err);
    return NextResponse.json(
      { error: 'Failed to load waiter dashboard.' },
      { status: 500 }
    );
  }
}
