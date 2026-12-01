import { NextRequest, NextResponse } from 'next/server';
import { getAuthenticatedStaff } from '@/lib/auth';
import { createServiceRoleClient } from '@/lib/supabase/server';

export const dynamic = 'force-dynamic';

export async function GET() {
  const { staff, error, status } = await getAuthenticatedStaff(['admin']);
  if (!staff) {
    return NextResponse.json({ error }, { status });
  }

  const db = createServiceRoleClient();
  const { data, error: fetchError } = await db
    .from('restaurants')
    .select('*')
    .eq('id', staff.restaurant_id)
    .single();

  if (fetchError) {
    return NextResponse.json({ error: fetchError.message }, { status: 500 });
  }

  return NextResponse.json({ restaurant: data });
}

export async function PATCH(req: NextRequest) {
  const { staff, error, status } = await getAuthenticatedStaff(['admin']);
  if (!staff) {
    return NextResponse.json({ error }, { status });
  }

  try {
    const body = await req.json();
    const updates: Record<string, unknown> = {};
    if (body.name !== undefined) updates.name = String(body.name).trim();
    if (body.address !== undefined) updates.address = String(body.address).trim();
    if (body.phone !== undefined) updates.phone = String(body.phone).trim();
    if (body.tax_percent !== undefined) updates.tax_percent = Number(body.tax_percent);
    if (body.currency !== undefined) updates.currency = String(body.currency).trim().toUpperCase();
    if (body.daily_pin !== undefined) {
      const pin = String(body.daily_pin || '').trim();
      if (pin && !/^\d{4}$/.test(pin)) {
        return NextResponse.json(
          { error: 'Daily PIN must be exactly 4 digits (or leave empty to disable).' },
          { status: 400 }
        );
      }
      updates.daily_pin = pin || null;
    }

    const db = createServiceRoleClient();
    const { data, error: updateError } = await db
      .from('restaurants')
      .update(updates)
      .eq('id', staff.restaurant_id)
      .select('*')
      .single();

    if (updateError) {
      return NextResponse.json({ error: updateError.message }, { status: 500 });
    }

    return NextResponse.json({ restaurant: data });
  } catch (err) {
    console.error('PATCH /api/admin/settings error:', err);
    return NextResponse.json({ error: 'Failed to update settings.' }, { status: 500 });
  }
}
