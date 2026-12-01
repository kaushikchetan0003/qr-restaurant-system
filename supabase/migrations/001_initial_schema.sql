-- ============================================================================
-- QR-Based Restaurant Management System — Complete Supabase SQL Migration
-- Exact 8 Core Tables + Foreign Keys + Indexes + RLS Policies + Realtime
-- ============================================================================

-- Enable UUID generation
create extension if not exists "pgcrypto";

-- ----------------------------------------------------------------------------
-- 1. restaurants
-- ----------------------------------------------------------------------------
create table if not exists public.restaurants (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  address text,
  phone text,
  tax_percent numeric(5,2) not null default 5.00,
  currency text not null default 'INR',
  daily_pin text -- Optional 4-digit daily PIN to prevent fake remote orders
);

-- ----------------------------------------------------------------------------
-- 2. tables
-- ----------------------------------------------------------------------------
create table if not exists public.tables (
  id uuid primary key default gen_random_uuid(),
  restaurant_id uuid not null references public.restaurants(id) on delete cascade,
  table_number text not null,
  access_token text not null,
  capacity integer not null default 4,
  status text not null default 'available' check (status in ('available', 'occupied', 'bill_requested')),
  unique (restaurant_id, table_number)
);

-- ----------------------------------------------------------------------------
-- 3. categories
-- ----------------------------------------------------------------------------
create table if not exists public.categories (
  id uuid primary key default gen_random_uuid(),
  restaurant_id uuid not null references public.restaurants(id) on delete cascade,
  name text not null,
  sort_order integer not null default 0,
  is_active boolean not null default true
);

-- ----------------------------------------------------------------------------
-- 4. menu_items
-- ----------------------------------------------------------------------------
create table if not exists public.menu_items (
  id uuid primary key default gen_random_uuid(),
  category_id uuid not null references public.categories(id) on delete cascade,
  name text not null,
  description text,
  price numeric(10,2) not null check (price >= 0),
  is_veg boolean not null default true,
  is_available boolean not null default true,
  prep_time_mins integer not null default 15,
  image_url text
);

-- ----------------------------------------------------------------------------
-- 5. staff_users
-- ----------------------------------------------------------------------------
create table if not exists public.staff_users (
  id uuid primary key default gen_random_uuid(),
  restaurant_id uuid not null references public.restaurants(id) on delete cascade,
  full_name text not null,
  email text not null unique,
  role text not null check (role in ('admin', 'kitchen', 'waiter')),
  is_active boolean not null default true
);

-- ----------------------------------------------------------------------------
-- 6. orders
-- ----------------------------------------------------------------------------
create table if not exists public.orders (
  id uuid primary key default gen_random_uuid(),
  order_number serial,
  table_id uuid not null references public.tables(id) on delete cascade,
  table_number text not null,
  status text not null default 'pending' check (status in ('pending', 'preparing', 'ready', 'served', 'cancelled')),
  subtotal numeric(10,2) not null default 0,
  tax_amount numeric(10,2) not null default 0,
  total_amount numeric(10,2) not null default 0,
  payment_status text not null default 'unpaid' check (payment_status in ('unpaid', 'paid')),
  customer_notes text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- ----------------------------------------------------------------------------
-- 7. order_items
-- ----------------------------------------------------------------------------
create table if not exists public.order_items (
  id uuid primary key default gen_random_uuid(),
  order_id uuid not null references public.orders(id) on delete cascade,
  menu_item_id uuid references public.menu_items(id) on delete set null,
  item_name text not null,
  quantity integer not null check (quantity > 0),
  unit_price numeric(10,2) not null check (unit_price >= 0),
  item_notes text
);

-- ----------------------------------------------------------------------------
-- 8. service_requests
-- ----------------------------------------------------------------------------
create table if not exists public.service_requests (
  id uuid primary key default gen_random_uuid(),
  table_id uuid not null references public.tables(id) on delete cascade,
  table_number text not null,
  type text not null check (type in ('call_waiter', 'request_bill')),
  status text not null default 'open' check (status in ('open', 'resolved')),
  created_at timestamptz not null default now()
);

-- ----------------------------------------------------------------------------
-- Performance Indexes
-- ----------------------------------------------------------------------------
create index if not exists idx_tables_restaurant on public.tables(restaurant_id);
create index if not exists idx_categories_restaurant on public.categories(restaurant_id, sort_order);
create index if not exists idx_menu_items_category on public.menu_items(category_id);
create index if not exists idx_orders_table_status on public.orders(table_id, status);
create index if not exists idx_orders_created_at on public.orders(created_at desc);
create index if not exists idx_order_items_order on public.order_items(order_id);
create index if not exists idx_service_requests_status on public.service_requests(status, created_at desc);

-- ----------------------------------------------------------------------------
-- Trigger: Auto-update orders.updated_at
-- ----------------------------------------------------------------------------
create or replace function public.set_updated_at()
returns trigger
language plpgsql
set search_path = public
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

drop trigger if exists trg_orders_updated_at on public.orders;
create trigger trg_orders_updated_at
before update on public.orders
for each row
execute function public.set_updated_at();

-- ----------------------------------------------------------------------------
-- Auth Helper Function (avoids recursive RLS lookup on staff_users)
-- ----------------------------------------------------------------------------
create or replace function public.get_my_staff_role()
returns text
language sql
stable
security definer
set search_path = public
as $$
  select role
  from public.staff_users
  where auth.uid() is not null
    and lower(email) = lower(coalesce(auth.jwt() ->> 'email', ''))
    and is_active = true
  limit 1;
$$;

create or replace function public.is_active_staff()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1
    from public.staff_users
    where auth.uid() is not null
      and lower(email) = lower(coalesce(auth.jwt() ->> 'email', ''))
      and is_active = true
  );
$$;

-- ----------------------------------------------------------------------------
-- Row Level Security (RLS) Policies
-- ----------------------------------------------------------------------------
alter table public.restaurants enable row level security;
alter table public.tables enable row level security;
alter table public.categories enable row level security;
alter table public.menu_items enable row level security;
alter table public.staff_users enable row level security;
alter table public.orders enable row level security;
alter table public.order_items enable row level security;
alter table public.service_requests enable row level security;

-- restaurants: Public read (for menu header & currency), Admin write
drop policy if exists "Public can read restaurant info" on public.restaurants;
create policy "Public can read restaurant info"
  on public.restaurants for select
  using (true);

drop policy if exists "Admin can manage restaurants" on public.restaurants;
create policy "Admin can manage restaurants"
  on public.restaurants for all
  using (public.get_my_staff_role() = 'admin')
  with check (public.get_my_staff_role() = 'admin');

-- categories: Public read active categories, Admin full access
drop policy if exists "Public can read active categories" on public.categories;
create policy "Public can read active categories"
  on public.categories for select
  using (is_active = true or public.is_active_staff());

drop policy if exists "Admin can manage categories" on public.categories;
create policy "Admin can manage categories"
  on public.categories for all
  using (public.get_my_staff_role() = 'admin')
  with check (public.get_my_staff_role() = 'admin');

-- menu_items: Public read items, Admin full access
drop policy if exists "Public can read menu items" on public.menu_items;
create policy "Public can read menu items"
  on public.menu_items for select
  using (true);

drop policy if exists "Admin can manage menu items" on public.menu_items;
create policy "Admin can manage menu items"
  on public.menu_items for all
  using (public.get_my_staff_role() = 'admin')
  with check (public.get_my_staff_role() = 'admin');

-- tables: Staff can read/update tables (Waiter & Admin reset), Admin manages;
-- Customers access tables via validated /api/menu and /api/orders server routes.
drop policy if exists "Staff can read tables" on public.tables;
create policy "Staff can read tables"
  on public.tables for select
  using (public.is_active_staff());

drop policy if exists "Waiter and Admin can update tables" on public.tables;
create policy "Waiter and Admin can update tables"
  on public.tables for update
  using (public.get_my_staff_role() in ('waiter', 'admin'))
  with check (public.get_my_staff_role() in ('waiter', 'admin'));

drop policy if exists "Admin can insert or delete tables" on public.tables;
create policy "Admin can insert or delete tables"
  on public.tables for all
  using (public.get_my_staff_role() = 'admin')
  with check (public.get_my_staff_role() = 'admin');

-- staff_users: Staff can read own row, Admin can manage all staff
drop policy if exists "Staff can view own profile or admin all" on public.staff_users;
create policy "Staff can view own profile or admin all"
  on public.staff_users for select
  using (
    lower(email) = lower(coalesce(auth.jwt() ->> 'email', ''))
    or public.get_my_staff_role() = 'admin'
  );

drop policy if exists "Admin can manage staff" on public.staff_users;
create policy "Admin can manage staff"
  on public.staff_users for all
  using (public.get_my_staff_role() = 'admin')
  with check (public.get_my_staff_role() = 'admin');

-- orders:
-- Note: Customer realtime listener on channel `table-[table_id]` needs SELECT on orders
-- when subscribed from browser anon client, OR we allow SELECT on orders for active
-- realtime tracking while keeping mutations strictly through validated server APIs.
drop policy if exists "Allow realtime order status reads" on public.orders;
create policy "Allow realtime order status reads"
  on public.orders for select
  using (true);

drop policy if exists "Staff can update orders" on public.orders;
create policy "Staff can update orders"
  on public.orders for update
  using (public.get_my_staff_role() in ('kitchen', 'waiter', 'admin'))
  with check (public.get_my_staff_role() in ('kitchen', 'waiter', 'admin'));

-- order_items: Read for staff & customer order display; writes only via server service role
drop policy if exists "Allow reading order items" on public.order_items;
create policy "Allow reading order items"
  on public.order_items for select
  using (true);

-- service_requests: Staff can read & resolve; customer inserts go via validated /api/service-requests
drop policy if exists "Staff can read service requests" on public.service_requests;
create policy "Staff can read service requests"
  on public.service_requests for select
  using (public.is_active_staff());

drop policy if exists "Waiter and Admin can update service requests" on public.service_requests;
create policy "Waiter and Admin can update service requests"
  on public.service_requests for update
  using (public.get_my_staff_role() in ('waiter', 'admin'))
  with check (public.get_my_staff_role() in ('waiter', 'admin'));

-- ----------------------------------------------------------------------------
-- Enable Supabase Realtime Publication
-- ----------------------------------------------------------------------------
do $$
begin
  if not exists (
    select 1 from pg_publication_tables
    where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'orders'
  ) then
    alter publication supabase_realtime add table public.orders;
  end if;

  if not exists (
    select 1 from pg_publication_tables
    where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'service_requests'
  ) then
    alter publication supabase_realtime add table public.service_requests;
  end if;

  if not exists (
    select 1 from pg_publication_tables
    where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'tables'
  ) then
    alter publication supabase_realtime add table public.tables;
  end if;

  if not exists (
    select 1 from pg_publication_tables
    where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'menu_items'
  ) then
    alter publication supabase_realtime add table public.menu_items;
  end if;
end $$;

-- ----------------------------------------------------------------------------
-- Storage Bucket for Dish Photos (menu-images)
-- ----------------------------------------------------------------------------
insert into storage.buckets (id, name, public)
values ('menu-images', 'menu-images', true)
on conflict (id) do nothing;

drop policy if exists "Public can view menu images" on storage.objects;
create policy "Public can view menu images"
  on storage.objects for select
  using (bucket_id = 'menu-images');

drop policy if exists "Admin can upload menu images" on storage.objects;
create policy "Admin can upload menu images"
  on storage.objects for insert
  with check (bucket_id = 'menu-images' and public.get_my_staff_role() = 'admin');
