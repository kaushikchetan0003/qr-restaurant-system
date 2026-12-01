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
    const db = createServiceRoleClient();
    const { data, error: updateError } = await db
      .from('service_requests')
      .update({ status: 'resolved' })
      .eq('id', context.params.id)
      .select('*')
      .single();

    if (updateError || !data) {
      return NextResponse.json(
        { error: 'Service request not found.' },
        { status: 404 }
      );
    }

    return NextResponse.json({ serviceRequest: data });
  } catch (err) {
    console.error('PATCH /api/service-requests/[id] error:', err);
    return NextResponse.json(
      { error: 'Failed to resolve service request.' },
      { status: 500 }
    );
  }
}
