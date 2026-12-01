import { NextRequest, NextResponse } from 'next/server';
import { getAuthenticatedStaff } from '@/lib/auth';
import { createServiceRoleClient } from '@/lib/supabase/server';

export const dynamic = 'force-dynamic';

export async function PATCH(
  _req: NextRequest,
  context: { params: { id: string } }
) {
  const { staff, error, status } = await getAuthenticatedStaff([
    'waiter',
    'admin',
  ]);
  if (!staff) {
    return NextResponse.json({ error }, { status });
  }

  try {
    const tableId = context.params.id;
    const db = createServiceRoleClient();

    const { data: table, error: tableFetchError } = await db
      .from('tables')
      .select('*')
      .eq('id', tableId)
      .maybeSingle();

    if (tableFetchError || !table) {
      return NextResponse.json({ error: 'Table not found.' }, { status: 404 });
    }

    // 1. Mark all unpaid orders for this table as paid
    await db
      .from('orders')
      .update({ payment_status: 'paid', updated_at: new Date().toISOString() })
      .eq('table_id', tableId)
      .eq('payment_status', 'unpaid');

    // 2. Resolve open service requests for this table
    await db
      .from('service_requests')
      .update({ status: 'resolved' })
      .eq('table_id', tableId)
      .eq('status', 'open');

    // 3. Reset table status to available
    const { data: updatedTable, error: resetError } = await db
      .from('tables')
      .update({ status: 'available' })
      .eq('id', tableId)
      .select('*')
      .single();

    if (resetError || !updatedTable) {
      return NextResponse.json(
        { error: 'Failed to reset table.' },
        { status: 500 }
      );
    }

    return NextResponse.json({ table: updatedTable });
  } catch (err) {
    console.error('PATCH /api/admin/tables/[id]/reset error:', err);
    return NextResponse.json(
      { error: 'Unexpected error resetting table.' },
      { status: 500 }
    );
  }
}
