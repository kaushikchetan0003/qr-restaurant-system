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
  const [catRes, itemsRes] = await Promise.all([
    db
      .from('categories')
      .select('*')
      .eq('restaurant_id', staff.restaurant_id)
      .order('sort_order', { ascending: true }),
    db.from('menu_items').select('*').order('name', { ascending: true }),
  ]);

  const catIds = new Set((catRes.data ?? []).map((c) => c.id));
  const items = (itemsRes.data ?? [])
    .filter((i) => catIds.has(i.category_id))
    .map((i) => ({ ...i, price: Number(i.price) }));

  return NextResponse.json({
    categories: catRes.data ?? [],
    menuItems: items,
  });
}

export async function POST(req: NextRequest) {
  const { staff, error, status } = await getAuthenticatedStaff(['admin']);
  if (!staff) {
    return NextResponse.json({ error }, { status });
  }

  try {
    const body = await req.json();
    const db = createServiceRoleClient();

    if (body.kind === 'category') {
      const name = String(body.name || '').trim();
      if (!name) {
        return NextResponse.json({ error: 'Category name is required.' }, { status: 400 });
      }
      const { data, error: insertError } = await db
        .from('categories')
        .insert({
          restaurant_id: staff.restaurant_id,
          name,
          sort_order: Number(body.sort_order ?? 0),
          is_active: body.is_active ?? true,
        })
        .select('*')
        .single();

      if (insertError) {
        return NextResponse.json({ error: insertError.message }, { status: 500 });
      }
      return NextResponse.json({ category: data }, { status: 201 });
    }

    const name = String(body.name || '').trim();
    const categoryId = String(body.category_id || '').trim();
    const price = Number(body.price);

    if (!name || !categoryId || !Number.isFinite(price) || price < 0) {
      return NextResponse.json(
        { error: 'Valid name, category, and non-negative price are required.' },
        { status: 400 }
      );
    }

    const { data, error: insertError } = await db
      .from('menu_items')
      .insert({
        category_id: categoryId,
        name,
        description: body.description?.trim() || null,
        price,
        is_veg: Boolean(body.is_veg ?? true),
        is_available: Boolean(body.is_available ?? true),
        prep_time_mins: Number(body.prep_time_mins ?? 15),
        image_url: body.image_url?.trim() || null,
      })
      .select('*')
      .single();

    if (insertError) {
      return NextResponse.json({ error: insertError.message }, { status: 500 });
    }

    return NextResponse.json(
      { menuItem: { ...data, price: Number(data.price) } },
      { status: 201 }
    );
  } catch (err) {
    console.error('POST /api/admin/menu error:', err);
    return NextResponse.json({ error: 'Failed to create menu entry.' }, { status: 500 });
  }
}

export async function PATCH(req: NextRequest) {
  const { staff, error, status } = await getAuthenticatedStaff(['admin']);
  if (!staff) {
    return NextResponse.json({ error }, { status });
  }

  try {
    const body = await req.json();
    const db = createServiceRoleClient();

    if (body.kind === 'category') {
      const { id, name, sort_order, is_active } = body;
      if (!id) return NextResponse.json({ error: 'Category id required.' }, { status: 400 });

      const updates: Record<string, unknown> = {};
      if (name !== undefined) updates.name = String(name).trim();
      if (sort_order !== undefined) updates.sort_order = Number(sort_order);
      if (is_active !== undefined) updates.is_active = Boolean(is_active);

      const { data, error: updateError } = await db
        .from('categories')
        .update(updates)
        .eq('id', id)
        .eq('restaurant_id', staff.restaurant_id)
        .select('*')
        .single();

      if (updateError) {
        return NextResponse.json({ error: updateError.message }, { status: 500 });
      }
      return NextResponse.json({ category: data });
    }

    const { id } = body;
    if (!id) return NextResponse.json({ error: 'Menu item id required.' }, { status: 400 });

    const updates: Record<string, unknown> = {};
    if (body.name !== undefined) updates.name = String(body.name).trim();
    if (body.category_id !== undefined) updates.category_id = body.category_id;
    if (body.description !== undefined)
      updates.description = body.description ? String(body.description).trim() : null;
    if (body.price !== undefined) updates.price = Number(body.price);
    if (body.is_veg !== undefined) updates.is_veg = Boolean(body.is_veg);
    if (body.is_available !== undefined) updates.is_available = Boolean(body.is_available);
    if (body.prep_time_mins !== undefined)
      updates.prep_time_mins = Number(body.prep_time_mins);
    if (body.image_url !== undefined)
      updates.image_url = body.image_url ? String(body.image_url).trim() : null;

    const { data, error: updateError } = await db
      .from('menu_items')
      .update(updates)
      .eq('id', id)
      .select('*')
      .single();

    if (updateError) {
      return NextResponse.json({ error: updateError.message }, { status: 500 });
    }

    return NextResponse.json({ menuItem: { ...data, price: Number(data.price) } });
  } catch (err) {
    console.error('PATCH /api/admin/menu error:', err);
    return NextResponse.json({ error: 'Failed to update menu entry.' }, { status: 500 });
  }
}

export async function DELETE(req: NextRequest) {
  const { staff, error, status } = await getAuthenticatedStaff(['admin']);
  if (!staff) {
    return NextResponse.json({ error }, { status });
  }

  const { searchParams } = new URL(req.url);
  const id = searchParams.get('id');
  const kind = searchParams.get('kind') || 'item';

  if (!id) {
    return NextResponse.json({ error: 'id query parameter is required.' }, { status: 400 });
  }

  const db = createServiceRoleClient();
  if (kind === 'category') {
    const { error: delError } = await db
      .from('categories')
      .delete()
      .eq('id', id)
      .eq('restaurant_id', staff.restaurant_id);
    if (delError) return NextResponse.json({ error: delError.message }, { status: 500 });
    return NextResponse.json({ deleted: true });
  }

  const { error: delError } = await db.from('menu_items').delete().eq('id', id);
  if (delError) return NextResponse.json({ error: delError.message }, { status: 500 });
  return NextResponse.json({ deleted: true });
}
