import { NextRequest, NextResponse } from 'next/server';
import { createServiceRoleClient } from '@/lib/supabase/server';

export const dynamic = 'force-dynamic';

interface OrderRequestItem {
  menu_item_id: string;
  quantity: number;
  item_notes?: string;
}

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const {
      table_id,
      table_number,
      access_token,
      items,
      customer_notes,
      daily_pin,
    } = body as {
      table_id?: string;
      table_number?: string;
      access_token?: string;
      items?: OrderRequestItem[];
      customer_notes?: string;
      daily_pin?: string;
    };

    if ((!table_id && !table_number) || !access_token) {
      return NextResponse.json(
        { error: 'Missing table verification token.' },
        { status: 400 }
      );
    }

    if (!Array.isArray(items) || items.length === 0) {
      return NextResponse.json(
        { error: 'Please add at least one dish to place an order.' },
        { status: 400 }
      );
    }

    for (const item of items) {
      if (!item.menu_item_id || !Number.isInteger(item.quantity) || item.quantity <= 0) {
        return NextResponse.json(
          { error: 'Invalid item or quantity in cart.' },
          { status: 400 }
        );
      }
    }

    const db = createServiceRoleClient();

    // Edge Case 5: Verify table & secret access_token
    let tableQuery = db.from('tables').select('*').eq('access_token', access_token);
    if (table_id) {
      tableQuery = tableQuery.eq('id', table_id);
    } else if (table_number) {
      tableQuery = tableQuery.ilike('table_number', table_number);
    }

    const { data: table, error: tableError } = await tableQuery.maybeSingle();
    if (tableError || !table) {
      return NextResponse.json(
        { error: 'Invalid table QR token. Please rescan the QR code on your table.' },
        { status: 403 }
      );
    }

    const { data: restaurant, error: restError } = await db
      .from('restaurants')
      .select('id, tax_percent, daily_pin')
      .eq('id', table.restaurant_id)
      .single();

    if (restError || !restaurant) {
      return NextResponse.json({ error: 'Restaurant not found.' }, { status: 404 });
    }

    // Optional 4-digit daily restaurant PIN protection
    if (restaurant.daily_pin && restaurant.daily_pin.trim().length > 0) {
      if (!daily_pin || daily_pin.trim() !== restaurant.daily_pin.trim()) {
        return NextResponse.json(
          { error: 'Incorrect 4-digit Restaurant Daily PIN. Ask your server for today’s PIN.' },
          { status: 403 }
        );
      }
    }

    // Edge Case 6: Read real prices from database, never trust client prices
    const itemIds = Array.from(new Set(items.map((i) => i.menu_item_id)));
    const { data: dbItems, error: itemsError } = await db
      .from('menu_items')
      .select('id, name, price, is_available')
      .in('id', itemIds);

    if (itemsError || !dbItems) {
      return NextResponse.json(
        { error: 'Failed to verify menu items.' },
        { status: 500 }
      );
    }

    const itemMap = new Map(dbItems.map((m) => [m.id, m]));

    // Edge Case 3: Out-of-Stock Race Condition check
    const unavailableItems: { id: string; name: string }[] = [];
    for (const reqItem of items) {
      const dbItem = itemMap.get(reqItem.menu_item_id);
      if (!dbItem) {
        unavailableItems.push({ id: reqItem.menu_item_id, name: 'Unknown dish' });
      } else if (!dbItem.is_available) {
        unavailableItems.push({ id: dbItem.id, name: dbItem.name });
      }
    }

    if (unavailableItems.length > 0) {
      return NextResponse.json(
        {
          error: `Sorry! ${unavailableItems.map((u) => u.name).join(', ')} just went out of stock. Please remove them from your cart.`,
          unavailableItemIds: unavailableItems.map((u) => u.id),
          unavailableNames: unavailableItems.map((u) => u.name),
        },
        { status: 409 }
      );
    }

    // Compute totals server-side
    let subtotal = 0;
    const orderItemsPayload = items.map((reqItem) => {
      const dbItem = itemMap.get(reqItem.menu_item_id)!;
      const unitPrice = Number(dbItem.price);
      subtotal += unitPrice * reqItem.quantity;
      return {
        menu_item_id: dbItem.id,
        item_name: dbItem.name,
        quantity: reqItem.quantity,
        unit_price: unitPrice,
        item_notes: reqItem.item_notes?.trim() || null,
      };
    });

    subtotal = Math.round(subtotal * 100) / 100;
    const taxPercent = Number(restaurant.tax_percent || 0);
    const taxAmount = Math.round(subtotal * (taxPercent / 100) * 100) / 100;
    const totalAmount = Math.round((subtotal + taxAmount) * 100) / 100;

    // Insert order
    const { data: createdOrder, error: orderError } = await db
      .from('orders')
      .insert({
        table_id: table.id,
        table_number: table.table_number,
        status: 'pending',
        subtotal,
        tax_amount: taxAmount,
        total_amount: totalAmount,
        payment_status: 'unpaid',
        customer_notes: customer_notes?.trim() || null,
      })
      .select('*')
      .single();

    if (orderError || !createdOrder) {
      console.error('Order insert error:', orderError);
      return NextResponse.json(
        { error: 'Could not create order. Please try again.' },
        { status: 500 }
      );
    }

    // Insert order_items snapshot
    const { data: createdItems, error: oiError } = await db
      .from('order_items')
      .insert(
        orderItemsPayload.map((oi) => ({
          ...oi,
          order_id: createdOrder.id,
        }))
      )
      .select('*');

    if (oiError) {
      console.error('Order items insert error:', oiError);
      await db.from('orders').delete().eq('id', createdOrder.id);
      return NextResponse.json(
        { error: 'Could not save order items.' },
        { status: 500 }
      );
    }

    // Mark table occupied if currently available
    if (table.status === 'available') {
      await db.from('tables').update({ status: 'occupied' }).eq('id', table.id);
    }

    return NextResponse.json(
      {
        order: {
          ...createdOrder,
          order_items: createdItems ?? [],
        },
      },
      { status: 201 }
    );
  } catch (err) {
    console.error('POST /api/orders error:', err);
    return NextResponse.json(
      { error: 'Unexpected error while placing order.' },
      { status: 500 }
    );
  }
}
