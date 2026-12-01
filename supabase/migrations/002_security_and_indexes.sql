-- ============================================================================
-- Migration 002: Foreign Key Indexes & Non-Exposed app_private Security Helpers
-- ============================================================================

create index if not exists idx_order_items_menu_item on public.order_items(menu_item_id);
create index if not exists idx_service_requests_table on public.service_requests(table_id);
create index if not exists idx_staff_users_restaurant on public.staff_users(restaurant_id);

create schema if not exists app_private;
grant usage on schema app_private to anon, authenticated;

create or replace function app_private.get_my_staff_role()
returns text
language sql
stable
security definer
set search_path = public
as $$
  select role
  from public.staff_users
  where auth.uid() is not null
    and lower(email) = lower(coalesce((select auth.jwt()) ->> 'email', ''))
    and is_active = true
  limit 1;
$$;

create or replace function app_private.is_active_staff()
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
      and lower(email) = lower(coalesce((select auth.jwt()) ->> 'email', ''))
      and is_active = true
  );
$$;

alter policy "Admin can manage restaurants" on public.restaurants
  using (app_private.get_my_staff_role() = 'admin')
  with check (app_private.get_my_staff_role() = 'admin');

alter policy "Public can read active categories" on public.categories
  using (is_active = true or app_private.is_active_staff());

alter policy "Admin can manage categories" on public.categories
  using (app_private.get_my_staff_role() = 'admin')
  with check (app_private.get_my_staff_role() = 'admin');

alter policy "Admin can manage menu items" on public.menu_items
  using (app_private.get_my_staff_role() = 'admin')
  with check (app_private.get_my_staff_role() = 'admin');

alter policy "Staff can read tables" on public.tables
  using (app_private.is_active_staff());

alter policy "Waiter and Admin can update tables" on public.tables
  using (app_private.get_my_staff_role() in ('waiter', 'admin'))
  with check (app_private.get_my_staff_role() in ('waiter', 'admin'));

alter policy "Admin can insert or delete tables" on public.tables
  using (app_private.get_my_staff_role() = 'admin')
  with check (app_private.get_my_staff_role() = 'admin');

alter policy "Staff can view own profile or admin all" on public.staff_users
  using (
    lower(email) = lower(coalesce((select auth.jwt()) ->> 'email', ''))
    or app_private.get_my_staff_role() = 'admin'
  );

alter policy "Admin can manage staff" on public.staff_users
  using (app_private.get_my_staff_role() = 'admin')
  with check (app_private.get_my_staff_role() = 'admin');

alter policy "Staff can update orders" on public.orders
  using (app_private.get_my_staff_role() in ('kitchen', 'waiter', 'admin'))
  with check (app_private.get_my_staff_role() in ('kitchen', 'waiter', 'admin'));

alter policy "Staff can read service requests" on public.service_requests
  using (app_private.is_active_staff());

alter policy "Waiter and Admin can update service requests" on public.service_requests
  using (app_private.get_my_staff_role() in ('waiter', 'admin'))
  with check (app_private.get_my_staff_role() in ('waiter', 'admin'));

alter policy "Admin can upload menu images" on storage.objects
  with check (bucket_id = 'menu-images' and app_private.get_my_staff_role() = 'admin');

revoke all on function public.get_my_staff_role() from public, anon, authenticated;
revoke all on function public.is_active_staff() from public, anon, authenticated;
