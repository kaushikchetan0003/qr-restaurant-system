import crypto from 'crypto';
import { NextRequest, NextResponse } from 'next/server';
import { getAuthenticatedStaff } from '@/lib/auth';
import { createServiceRoleClient } from '@/lib/supabase/server';

export const dynamic = 'force-dynamic';

function generateToken(): string {
  return `tok_${crypto.randomBytes(5).toString('hex')}`;
}

export async function GET() {
  const { staff, error, status } = await getAuthenticatedStaff(['admin']);
  if (!staff) {
    return NextResponse.json({ error }, { status });
  }

  const db = createServiceRoleClient();
  const { data: tables, error: fetchError } = await db
    .from('tables')
    .select('*')
    .eq('restaurant_id', staff.restaurant_id)
    .order('table_number', { ascending: true });

  if (fetchError) {
    return NextResponse.json({ error: fetchError.message }, { status: 500 });
  }

  return NextResponse.json({ tables: tables ?? [] });
}

export async function POST(req: NextRequest) {
  const { staff, error, status } = await getAuthenticatedStaff(['admin']);
  if (!staff) {
    return NextResponse.json({ error }, { status });
  }

  try {
    const body = await req.json();
    const tableNumber = String(body.table_number || '').trim().toUpperCase();
    const capacity = Number(body.capacity ?? 4);

    if (!tableNumber) {
      return NextResponse.json({ error: 'Table number is required (e.g. T09).' }, { status: 400 });
    }

    const db = createServiceRoleClient();
    const { data, error: insertError } = await db
      .from('tables')
      .insert({
        restaurant_id: staff.restaurant_id,
        table_number: tableNumber,
        access_token: generateToken(),
        capacity: Number.isFinite(capacity) && capacity > 0 ? capacity : 4,
        status: 'available',
      })
      .select('*')
      .single();

    if (insertError) {
      return NextResponse.json({ error: insertError.message }, { status: 400 });
    }

    return NextResponse.json({ table: data }, { status: 201 });
  } catch (err) {
    console.error('POST /api/admin/tables error:', err);
    return NextResponse.json({ error: 'Failed to create table.' }, { status: 500 });
  }
}

export async function PATCH(req: NextRequest) {
  const { staff, error, status } = await getAuthenticatedStaff(['admin']);
  if (!staff) {
    return NextResponse.json({ error }, { status });
  }

  try {
    const body = await req.json();
    const { id, regenerate_token, capacity } = body;
    if (!id) {
      return NextResponse.json({ error: 'Table id is required.' }, { status: 400 });
    }

    const updates: Record<string, unknown> = {};
    if (regenerate_token) updates.access_token = generateToken();
    if (capacity !== undefined) updates.capacity = Number(capacity);

    const db = createServiceRoleClient();
    const { data, error: updateError } = await db
      .from('tables')
      .update(updates)
      .eq('id', id)
      .eq('restaurant_id', staff.restaurant_id)
      .select('*')
      .single();

    if (updateError) {
      return NextResponse.json({ error: updateError.message }, { status: 500 });
    }

    return NextResponse.json({ table: data });
  } catch (err) {
    console.error('PATCH /api/admin/tables error:', err);
    return NextResponse.json({ error: 'Failed to update table.' }, { status: 500 });
  }
}

export async function DELETE(req: NextRequest) {
  const { staff, error, status } = await getAuthenticatedStaff(['admin']);
  if (!staff) {
    return NextResponse.json({ error }, { status });
  }

  const { searchParams } = new URL(req.url);
  const id = searchParams.get('id');
  if (!id) {
    return NextResponse.json({ error: 'Table id is required.' }, { status: 400 });
  }

  const db = createServiceRoleClient();
  const { error: delError } = await db
    .from('tables')
    .delete()
    .eq('id', id)
    .eq('restaurant_id', staff.restaurant_id);

  if (delError) {
    return NextResponse.json({ error: delError.message }, { status: 500 });
  }

  return NextResponse.json({ deleted: true });
}
