# QR-Based Restaurant Management System (Phase 1 Core MVP)

Built with **Next.js (App Router, TypeScript)**, **Tailwind CSS**, **Supabase (PostgreSQL + Auth + Realtime + Storage)**, and **`qrcode`**.

## 4 Connected Portals
1. **Customer QR Web Menu (`/menu`)** — Mobile-first menu with search, Veg/Non-Veg filter, sticky cart bar, GST checkout, 4-step live order tracker (`table-[table_id]` Realtime channel), Call Waiter, and Request Bill.
2. **Kitchen Display System (`/kitchen`)** — Tablet landscape KDS with FIFO order queue, live green/amber/red timers, special cooking notes, Web Audio chime alerts, offline reconnecting banner (`kitchen-orders` Realtime channel), and Start Cooking / Mark Ready actions.
3. **Waiter Notification Portal (`/waiter`)** — Mobile-first portal with instant alert banner + vibration (`waiter-alerts` Realtime channel), Ready to Serve queue, Service Requests tab, and color-coded Tables Map.
4. **Admin Dashboard (`/admin`)** — Desktop dashboard with Today KPIs, Menu Manager + 1-click Stock switch, Table & Printable QR Code Generator (`qrcode`), Staff Manager, Order History, and Restaurant/GST Settings.

## Setup Instructions

### 1. Create Supabase Project & Run SQL
1. Create a new project on [supabase.com](https://supabase.com).
2. Open **SQL Editor** and run `supabase/migrations/001_initial_schema.sql` (creates the 8 core tables, foreign keys, RLS policies, Realtime publication, and `menu-images` bucket).
3. Run `supabase/seed.sql` to populate sample restaurant ("Spice Garden Bistro"), tables (`T01`–`T08`), categories, and dishes.

### 2. Configure Environment Variables
Copy `.env.local.example` to `.env.local` and fill in your Supabase project credentials:
```bash
NEXT_PUBLIC_SUPABASE_URL=https://your-project-id.supabase.co
NEXT_PUBLIC_SUPABASE_ANON_KEY=your-anon-key
SUPABASE_SERVICE_ROLE_KEY=your-service-role-key
NEXT_PUBLIC_APP_URL=http://localhost:3000
```

### 3. Create Your First Admin User
1. In Supabase Dashboard → **Authentication → Users → Add User**, create an account (e.g., `admin@spicegarden.in`).
2. In **SQL Editor**, map that user as an admin in `staff_users`:
```sql
insert into public.staff_users (restaurant_id, full_name, email, role, is_active)
values ('11111111-1111-1111-1111-111111111111', 'Owner Admin', 'admin@spicegarden.in', 'admin', true);
```
3. Sign in at `/login` — from `/admin` you can create Kitchen and Waiter accounts directly!

### 4. Run Locally
```bash
npm install
npm run dev
```
Open `http://localhost:3000` (or test the demo menu directly at `/menu?table=T04&token=abc123`).
