import { NextRequest, NextResponse } from 'next/server';
import { getAuthenticatedStaff } from '@/lib/auth';
import { createServiceRoleClient } from '@/lib/supabase/server';
import type { OrderStatus } from '@/types/database';

export const dynamic = 'force-dynamic';

const VALID_STATUSES: OrderStatus[] = [
  'pending',
  'preparing',
  'ready',
  'served',
  'cancelled',
];

export async function PATCH(
  req: NextRequest,
  context: { params: { id: string } }
) {
  const { staff, error, status } = await getAuthenticatedStaff([
    'kitchen',
    'waiter',
    'admin',
  ]);
  if (!staff) {
    return NextResponse.json({ error }, { status });
  }

  try {
    const orderId = context.params.id;
    const body = await req.json();
    const nextStatus = body?.status as OrderStatus;

    if (!nextStatus || !VALID_STATUSES.includes(nextStatus)) {
      return NextResponse.json(
        { error: 'Invalid target order status.' },
        { status: 400 }
      );
    }

    const db = createServiceRoleClient();
    const { data: existing, error: fetchError } = await db
      .from('orders')
      .select('id, status')
      .eq('id', orderId)
      .maybeSingle();

    if (fetchError || !existing) {
      return NextResponse.json({ error: 'Order not found.' }, { status: 404 });
    }

    // Enforce role-based permissions from Section 3 of Blueprint
    if (staff.role === 'kitchen' && !['preparing', 'ready'].includes(nextStatus)) {
      return NextResponse.json(
        { error: 'Kitchen staff can only mark orders as preparing or ready.' },
        { status: 403 }
      );
    }

    if (staff.role === 'waiter' && nextStatus !== 'served') {
      return NextResponse.json(
        { error: 'Waiters can only mark ready orders as served.' },
        { status: 403 }
      );
    }

    const { data: updated, error: updateError } = await db
      .from('orders')
      .update({
        status: nextStatus,
        updated_at: new Date().toISOString(),
      })
      .eq('id', orderId)
      .select('*, order_items(*)')
      .single();

    if (updateError || !updated) {
      return NextResponse.json(
        { error: 'Failed to update order status.' },
        { status: 500 }
      );
    }

    return NextResponse.json({ order: updated });
  } catch (err) {
    console.error('PATCH /api/orders/[id]/status error:', err);
    return NextResponse.json(
      { error: 'Unexpected error updating order status.' },
      { status: 500 }
    );
  }
}
