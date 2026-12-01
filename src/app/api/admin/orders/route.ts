import { NextRequest, NextResponse } from 'next/server';
import { getAuthenticatedStaff } from '@/lib/auth';
import { createServiceRoleClient } from '@/lib/supabase/server';

export const dynamic = 'force-dynamic';

export async function GET(req: NextRequest) {
  const { staff, error, status } = await getAuthenticatedStaff(['admin']);
  if (!staff) {
    return NextResponse.json({ error }, { status });
  }

  const { searchParams } = new URL(req.url);
  const date = searchParams.get('date'); // YYYY-MM-DD
  const tableNumber = searchParams.get('table');

  const db = createServiceRoleClient();

  let ordersQuery = db
    .from('orders')
    .select('*, order_items(*)')
    .order('created_at', { ascending: false })
    .limit(200);

  if (date) {
    const start = new Date(`${date}T00:00:00.000Z`);
    const end = new Date(`${date}T23:59:59.999Z`);
    ordersQuery = ordersQuery
      .gte('created_at', start.toISOString())
      .lte('created_at', end.toISOString());
  }

  if (tableNumber && tableNumber !== 'ALL') {
    ordersQuery = ordersQuery.ilike('table_number', tableNumber);
  }

  const todayStart = new Date();
  todayStart.setHours(0, 0, 0, 0);

  const [filteredOrdersRes, todayOrdersRes, tablesRes] = await Promise.all([
    ordersQuery,
    db
      .from('orders')
      .select('id, status, total_amount, created_at, updated_at')
      .gte('created_at', todayStart.toISOString())
      .neq('status', 'cancelled'),
    db
      .from('tables')
      .select('id, status')
      .eq('restaurant_id', staff.restaurant_id),
  ]);

  const todayOrders = todayOrdersRes.data ?? [];
  const todayRevenue = todayOrders.reduce(
    (sum, o) => sum + Number(o.total_amount || 0),
    0
  );

  const completedToday = todayOrders.filter((o) =>
    ['ready', 'served'].includes(o.status)
  );
  const avgPrepMins = completedToday.length
    ? Math.round(
        completedToday.reduce((sum, o) => {
          const diff =
            (new Date(o.updated_at).getTime() - new Date(o.created_at).getTime()) /
            60000;
          return sum + Math.max(1, diff);
        }, 0) / completedToday.length
      )
    : 0;

  const activeTablesCount = (tablesRes.data ?? []).filter(
    (t) => t.status !== 'available'
  ).length;

  return NextResponse.json({
    orders: filteredOrdersRes.data ?? [],
    kpis: {
      todayOrders: todayOrders.length,
      activeTables: activeTablesCount,
      totalTables: (tablesRes.data ?? []).length,
      todayRevenue: Math.round(todayRevenue * 100) / 100,
      avgPrepMins,
    },
  });
}

export async function PATCH(req: NextRequest) {
  const { staff, error, status } = await getAuthenticatedStaff(['admin']);
  if (!staff) {
    return NextResponse.json({ error }, { status });
  }

  try {
    const body = await req.json();
    const { id, payment_status } = body;
    if (!id || !['paid', 'unpaid'].includes(payment_status)) {
      return NextResponse.json({ error: 'Invalid order payment update.' }, { status: 400 });
    }

    const db = createServiceRoleClient();
    const { data, error: updateError } = await db
      .from('orders')
      .update({ payment_status })
      .eq('id', id)
      .select('*, order_items(*)')
      .single();

    if (updateError) {
      return NextResponse.json({ error: updateError.message }, { status: 500 });
    }

    return NextResponse.json({ order: data });
  } catch (err) {
    console.error('PATCH /api/admin/orders error:', err);
    return NextResponse.json({ error: 'Failed to update order.' }, { status: 500 });
  }
}
