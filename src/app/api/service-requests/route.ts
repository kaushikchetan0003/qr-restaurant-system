import { NextRequest, NextResponse } from 'next/server';
import { createServiceRoleClient } from '@/lib/supabase/server';
import type { ServiceRequestType } from '@/types/database';

export const dynamic = 'force-dynamic';

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const { table_id, access_token, type } = body as {
      table_id?: string;
      access_token?: string;
      type?: ServiceRequestType;
    };

    if (!table_id || !access_token || !type) {
      return NextResponse.json(
        { error: 'Missing table_id, access_token, or request type.' },
        { status: 400 }
      );
    }

    if (!['call_waiter', 'request_bill'].includes(type)) {
      return NextResponse.json(
        { error: 'Invalid service request type.' },
        { status: 400 }
      );
    }

    const db = createServiceRoleClient();
    const { data: table, error: tableError } = await db
      .from('tables')
      .select('*')
      .eq('id', table_id)
      .eq('access_token', access_token)
      .maybeSingle();

    if (tableError || !table) {
      return NextResponse.json(
        { error: 'Invalid table verification token.' },
        { status: 403 }
      );
    }

    const { data: serviceRequest, error: insertError } = await db
      .from('service_requests')
      .insert({
        table_id: table.id,
        table_number: table.table_number,
        type,
        status: 'open',
      })
      .select('*')
      .single();

    if (insertError || !serviceRequest) {
      return NextResponse.json(
        { error: 'Failed to create service request.' },
        { status: 500 }
      );
    }

    if (type === 'request_bill') {
      await db
        .from('tables')
        .update({ status: 'bill_requested' })
        .eq('id', table.id);
    }

    return NextResponse.json({ serviceRequest }, { status: 201 });
  } catch (err) {
    console.error('POST /api/service-requests error:', err);
    return NextResponse.json(
      { error: 'Unexpected error creating service request.' },
      { status: 500 }
    );
  }
}
