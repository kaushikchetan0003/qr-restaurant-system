-- ============================================================================
-- Seed Data for QR-Based Restaurant Management System
-- Run this AFTER 001_initial_schema.sql in Supabase SQL Editor.
-- ============================================================================

do $$
declare
  v_rest_id uuid := '11111111-1111-1111-1111-111111111111';
  v_cat_starters uuid := '22222222-2222-2222-2222-222222222201';
  v_cat_mains uuid := '22222222-2222-2222-2222-222222222202';
  v_cat_breads uuid := '22222222-2222-2222-2222-222222222203';
  v_cat_drinks uuid := '22222222-2222-2222-2222-222222222204';
  v_cat_desserts uuid := '22222222-2222-2222-2222-222222222205';
begin
  -- 1. Restaurant
  insert into public.restaurants (id, name, address, phone, tax_percent, currency, daily_pin)
  values (
    v_rest_id,
    'Spice Garden Bistro',
    '42 MG Road, Indiranagar, Bengaluru',
    '+91 98765 43210',
    5.00,
    'INR',
    null
  )
  on conflict (id) do nothing;

  -- 2. Tables (T01 - T08)
  insert into public.tables (restaurant_id, table_number, access_token, capacity, status)
  values
    (v_rest_id, 'T01', 'tok_t01_9a7b2c', 2, 'available'),
    (v_rest_id, 'T02', 'tok_t02_4d8e1f', 4, 'available'),
    (v_rest_id, 'T03', 'tok_t03_7c3a5b', 4, 'available'),
    (v_rest_id, 'T04', 'abc123',         4, 'available'),
    (v_rest_id, 'T05', 'tok_t05_2f9d4a', 6, 'available'),
    (v_rest_id, 'T06', 'tok_t06_8e1c6d', 6, 'available'),
    (v_rest_id, 'T07', 'tok_t07_5b4f2e', 4, 'available'),
    (v_rest_id, 'T08', 'tok_t08_1a9e7c', 8, 'available')
  on conflict (restaurant_id, table_number) do nothing;

  -- 3. Categories
  insert into public.categories (id, restaurant_id, name, sort_order, is_active)
  values
    (v_cat_starters, v_rest_id, 'Starters', 1, true),
    (v_cat_mains,    v_rest_id, 'Main Course', 2, true),
    (v_cat_breads,   v_rest_id, 'Breads', 3, true),
    (v_cat_drinks,   v_rest_id, 'Drinks', 4, true),
    (v_cat_desserts, v_rest_id, 'Desserts', 5, true)
  on conflict (id) do nothing;

  -- 4. Menu Items
  if not exists (select 1 from public.menu_items) then
    insert into public.menu_items (category_id, name, description, price, is_veg, is_available, prep_time_mins, image_url)
    values
      -- Starters
      (v_cat_starters, 'Paneer Tikka', 'Char-grilled cottage cheese cubes marinated in spiced yogurt', 260, true, true, 15, 'https://images.unsplash.com/photo-1567188040759-fb8a883dc6d8?w=600&q=80'),
      (v_cat_starters, 'Crispy Corn Pepper', 'Golden sweet corn tossed with crushed black pepper and spring onions', 190, true, true, 10, 'https://images.unsplash.com/photo-1551504734-5ee1c4a1479b?w=600&q=80'),
      (v_cat_starters, 'Chicken Malai Kebab', 'Creamy tender chicken skewers roasted in clay tandoor', 320, false, true, 18, 'https://images.unsplash.com/photo-1599487488170-d11ec9c172f0?w=600&q=80'),

      -- Main Course
      (v_cat_mains, 'Paneer Butter Masala', 'Rich tomato-cashew gravy simmered with soft paneer cubes', 290, true, true, 18, 'https://images.unsplash.com/photo-1631452180519-c014fe946bc7?w=600&q=80'),
      (v_cat_mains, 'Dal Makhani', '24-hour slow-cooked black lentils finished with butter and cream', 240, true, true, 15, 'https://images.unsplash.com/photo-1546833999-b9f581a1996d?w=600&q=80'),
      (v_cat_mains, 'Hyderabadi Chicken Biryani', 'Fragrant basmati rice dum-cooked with saffron and spiced chicken', 360, false, true, 22, 'https://images.unsplash.com/photo-1563379091339-03b21ab4a4f8?w=600&q=80'),
      (v_cat_mains, 'Butter Chicken', 'Tandoori chicken simmered in velvety spiced makhani gravy', 350, false, true, 20, 'https://images.unsplash.com/photo-1603894584373-5ac82b2ae398?w=600&q=80'),

      -- Breads
      (v_cat_breads, 'Butter Naan', 'Soft tandoor-baked flatbread brushed with melted butter', 55, true, true, 6, 'https://images.unsplash.com/photo-1601050690597-df0568f70950?w=600&q=80'),
      (v_cat_breads, 'Garlic Naan', 'Tandoori naan topped with roasted garlic and fresh coriander', 70, true, true, 7, 'https://images.unsplash.com/photo-1626074353765-517a681e40be?w=600&q=80'),
      (v_cat_breads, 'Tandoori Roti', 'Whole wheat crisp clay-oven flatbread', 35, true, true, 5, 'https://images.unsplash.com/photo-1565557623262-b51c2513a641?w=600&q=80'),

      -- Drinks
      (v_cat_drinks, 'Mango Lassi', 'Chilled churned yogurt blended with Alphonso mango pulp', 120, true, true, 5, 'https://images.unsplash.com/photo-1527661591475-527312dd65f5?w=600&q=80'),
      (v_cat_drinks, 'Fresh Lime Soda', 'Sparkling lemon cooler served sweet, salted, or mixed', 90, true, true, 4, 'https://images.unsplash.com/photo-1513558161293-cdaf765ed2fd?w=600&q=80'),

      -- Desserts
      (v_cat_desserts, 'Hot Gulab Jamun', 'Warm khoya dumplings soaked in cardamom rose syrup (2 pcs)', 110, true, true, 6, 'https://images.unsplash.com/photo-1666190092159-3171cf0fbb12?w=600&q=80');
  end if;
end $$;

-- Note: Create staff users in Supabase Auth (Authentication -> Users) or via /admin Staff Manager,
-- then map them in staff_users. Example SQL after creating auth users:
-- insert into public.staff_users (restaurant_id, full_name, email, role, is_active) values
--   ('11111111-1111-1111-1111-111111111111', 'Owner Admin', 'admin@spicegarden.in', 'admin', true),
--   ('11111111-1111-1111-1111-111111111111', 'Head Chef', 'kitchen@spicegarden.in', 'kitchen', true),
--   ('11111111-1111-1111-1111-111111111111', 'Floor Waiter', 'waiter@spicegarden.in', 'waiter', true);
