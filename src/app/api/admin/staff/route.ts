import { NextRequest, NextResponse } from 'next/server';
import { getAuthenticatedStaff } from '@/lib/auth';
import { createServiceRoleClient } from '@/lib/supabase/server';
import type { StaffRole } from '@/types/database';

export const dynamic = 'force-dynamic';

export async function GET() {
  const { staff, error, status } = await getAuthenticatedStaff(['admin']);
  if (!staff) {
    return NextResponse.json({ error }, { status });
  }

  const db = createServiceRoleClient();
  const { data: staffList, error: fetchError } = await db
    .from('staff_users')
    .select('*')
    .eq('restaurant_id', staff.restaurant_id)
    .order('full_name', { ascending: true });

  if (fetchError) {
    return NextResponse.json({ error: fetchError.message }, { status: 500 });
  }

  return NextResponse.json({ staffUsers: staffList ?? [] });
}

export async function POST(req: NextRequest) {
  const { staff, error, status } = await getAuthenticatedStaff(['admin']);
  if (!staff) {
    return NextResponse.json({ error }, { status });
  }

  try {
    const body = await req.json();
    const fullName = String(body.full_name || '').trim();
    const email = String(body.email || '').trim().toLowerCase();
    const password = String(body.password || '').trim();
    const role = body.role as StaffRole;

    if (!fullName || !email || !password || !['admin', 'kitchen', 'waiter'].includes(role)) {
      return NextResponse.json(
        { error: 'Full name, valid email, password (min 6 chars), and role are required.' },
        { status: 400 }
      );
    }

    if (password.length < 6) {
      return NextResponse.json(
        { error: 'Password / PIN must be at least 6 characters.' },
        { status: 400 }
      );
    }

    const db = createServiceRoleClient();

    // Create Auth user in Supabase Auth
    const { data: authData, error: authCreateError } = await db.auth.admin.createUser({
      email,
      password,
      email_confirm: true,
      user_metadata: { full_name: fullName, role },
    });

    if (authCreateError) {
      return NextResponse.json({ error: authCreateError.message }, { status: 400 });
    }

    const { data: staffRow, error: insertError } = await db
      .from('staff_users')
      .insert({
        id: authData.user.id,
        restaurant_id: staff.restaurant_id,
        full_name: fullName,
        email,
        role,
        is_active: true,
      })
      .select('*')
      .single();

    if (insertError) {
      // Roll back auth user if staff_users insert fails
      await db.auth.admin.deleteUser(authData.user.id).catch(() => {});
      return NextResponse.json({ error: insertError.message }, { status: 400 });
    }

    return NextResponse.json({ staffUser: staffRow }, { status: 201 });
  } catch (err) {
    console.error('POST /api/admin/staff error:', err);
    return NextResponse.json({ error: 'Failed to create staff account.' }, { status: 500 });
  }
}

export async function PATCH(req: NextRequest) {
  const { staff, error, status } = await getAuthenticatedStaff(['admin']);
  if (!staff) {
    return NextResponse.json({ error }, { status });
  }

  try {
    const body = await req.json();
    const { id, is_active, role } = body;
    if (!id) {
      return NextResponse.json({ error: 'Staff user id is required.' }, { status: 400 });
    }

    if (id === staff.id && is_active === false) {
      return NextResponse.json(
        { error: 'You cannot deactivate your own admin account.' },
        { status: 400 }
      );
    }

    const updates: Record<string, unknown> = {};
    if (is_active !== undefined) updates.is_active = Boolean(is_active);
    if (role !== undefined && ['admin', 'kitchen', 'waiter'].includes(role)) {
      updates.role = role;
    }

    const db = createServiceRoleClient();
    const { data, error: updateError } = await db
      .from('staff_users')
      .update(updates)
      .eq('id', id)
      .eq('restaurant_id', staff.restaurant_id)
      .select('*')
      .single();

    if (updateError) {
      return NextResponse.json({ error: updateError.message }, { status: 500 });
    }

    return NextResponse.json({ staffUser: data });
  } catch (err) {
    console.error('PATCH /api/admin/staff error:', err);
    return NextResponse.json({ error: 'Failed to update staff member.' }, { status: 500 });
  }
}
