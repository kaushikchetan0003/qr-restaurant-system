import { NextRequest, NextResponse } from 'next/server';
import { createServiceRoleClient } from '@/lib/supabase/server';

export const dynamic = 'force-dynamic';

export async function GET(req: NextRequest) {
  try {
    const { searchParams } = new URL(req.url);
    const tableNumber = searchParams.get('table')?.trim();
    const tableId = searchParams.get('tableId')?.trim();
    const token = searchParams.get('token')?.trim();

    if ((!tableNumber && !tableId) || !token) {
      return NextResponse.json(
        { error: 'Valid table and QR access token are required.' },
        { status: 400 }
      );
    }

    const db = createServiceRoleClient();

    let tableQuery = db.from('tables').select('*').eq('access_token', token);
    if (tableId) {
      tableQuery = tableQuery.eq('id', tableId);
    } else if (tableNumber) {
      tableQuery = tableQuery.ilike('table_number', tableNumber);
    }

    const { data: table, error: tableError } = await tableQuery.maybeSingle();

    if (tableError || !table) {
      return NextResponse.json(
        { error: 'Invalid or expired table QR code. Please scan the table QR again.' },
        { status: 403 }
      );
    }

    const { data: restaurant, error: restError } = await db
      .from('restaurants')
      .select('id, name, address, phone, tax_percent, currency, daily_pin')
      .eq('id', table.restaurant_id)
      .single();

    if (restError || !restaurant) {
      return NextResponse.json(
        { error: 'Restaurant configuration not found.' },
        { status: 404 }
      );
    }

    const { data: categories } = await db
      .from('categories')
      .select('*')
      .eq('restaurant_id', restaurant.id)
      .eq('is_active', true)
      .order('sort_order', { ascending: true });

    const categoryIds = (categories ?? []).map((c) => c.id);

    const { data: menuItems } = categoryIds.length
      ? await db
          .from('menu_items')
          .select('*')
          .in('category_id', categoryIds)
          .order('name', { ascending: true })
      : { data: [] };

    const { data: activeOrders } = await db
      .from('orders')
      .select('*, order_items(*)')
      .eq('table_id', table.id)
      .eq('payment_status', 'unpaid')
      .neq('status', 'cancelled')
      .order('created_at', { ascending: false });

    return NextResponse.json({
      restaurant: {
        id: restaurant.id,
        name: restaurant.name,
        address: restaurant.address,
        phone: restaurant.phone,
        tax_percent: Number(restaurant.tax_percent),
        currency: restaurant.currency,
        requires_pin: Boolean(restaurant.daily_pin && restaurant.daily_pin.trim().length > 0),
      },
      table,
      categories: categories ?? [],
      menuItems: (menuItems ?? []).map((item) => ({
        ...item,
        price: Number(item.price),
      })),
      activeOrders: activeOrders ?? [],
    });
  } catch (err) {
    console.error('GET /api/menu error:', err);
    return NextResponse.json(
      { error: 'Failed to load menu. Check Supabase configuration.' },
      { status: 500 }
    );
  }
}
