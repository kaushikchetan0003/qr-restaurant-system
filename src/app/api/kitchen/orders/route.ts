import { NextResponse } from 'next/server';
import { getAuthenticatedStaff } from '@/lib/auth';
import { createServiceRoleClient } from '@/lib/supabase/server';

export const dynamic = 'force-dynamic';

export async function GET() {
  const { staff, error, status } = await getAuthenticatedStaff(['kitchen', 'admin']);
  if (!staff) {
    return NextResponse.json({ error }, { status });
  }

  try {
    const db = createServiceRoleClient();
    const { data: restaurant } = await db
      .from('restaurants')
      .select('id, name, currency')
      .eq('id', staff.restaurant_id)
      .maybeSingle();

    // Fetch today's + active orders sorted oldest-first (FIFO for kitchen)
    const since = new Date();
    since.setHours(0, 0, 0, 0);

    const { data: orders, error: ordersError } = await db
      .from('orders')
      .select('*, order_items(*)')
      .or(`status.in.(pending,preparing),created_at.gte.${since.toISOString()}`)
      .neq('status', 'cancelled')
      .order('created_at', { ascending: true });

    if (ordersError) {
      return NextResponse.json(
        { error: 'Failed to load kitchen orders.' },
        { status: 500 }
      );
    }

    return NextResponse.json({
      staff,
      restaurant,
      orders: orders ?? [],
    });
  } catch (err) {
    console.error('GET /api/kitchen/orders error:', err);
    return NextResponse.json(
      { error: 'Unexpected error loading kitchen queue.' },
      { status: 500 }
    );
  }
}
