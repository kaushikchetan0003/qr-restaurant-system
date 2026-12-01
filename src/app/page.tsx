import Link from 'next/link';
import {
  ChefHat,
  LayoutDashboard,
  QrCode,
  BellRing,
  ArrowRight,
  LogIn,
  ShieldCheck,
} from 'lucide-react';

export default function HomePage() {
  const portals = [
    {
      title: 'Customer QR Web Menu',
      route: '/menu?table=T04&token=abc123',
      badge: 'Mobile-First',
      desc: 'Scan table QR, browse Veg/Non-Veg dishes, place orders, and track live preparation status.',
      icon: QrCode,
      color: 'bg-orange-50 text-orange-700 border-orange-200',
      btn: 'bg-orange-600 hover:bg-orange-700 text-white',
    },
    {
      title: 'Kitchen Display System (KDS)',
      route: '/kitchen',
      badge: 'Tablet Landscape',
      desc: 'Live FIFO order cards, elapsed timers (green/amber/red), cooking notes, and audio chime alerts.',
      icon: ChefHat,
      color: 'bg-emerald-50 text-emerald-700 border-emerald-200',
      btn: 'bg-emerald-700 hover:bg-emerald-800 text-white',
    },
    {
      title: 'Waiter Notification Portal',
      route: '/waiter',
      badge: 'Mobile-First',
      desc: 'Instant ready-to-serve alerts with sound/vibration, Call Waiter & Bill requests, and live Table Map.',
      icon: BellRing,
      color: 'bg-blue-50 text-blue-700 border-blue-200',
      btn: 'bg-blue-700 hover:bg-blue-800 text-white',
    },
    {
      title: 'Admin Dashboard',
      route: '/admin',
      badge: 'Desktop / Laptop',
      desc: 'Today KPIs, Menu & 1-click Stock switch, Table & Printable QR Generator, Staff & Order History.',
      icon: LayoutDashboard,
      color: 'bg-amber-50 text-amber-800 border-amber-200',
      btn: 'bg-stone-900 hover:bg-stone-800 text-white',
    },
  ];

  return (
    <main className="min-h-screen bg-gradient-to-b from-orange-50/60 via-stone-50 to-stone-100">
      <div className="mx-auto max-w-5xl px-4 py-12 sm:px-6">
        <div className="mb-10 flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <span className="inline-flex items-center gap-1.5 rounded-full bg-orange-100 px-3 py-1 text-xs font-semibold text-orange-800">
              <ShieldCheck className="h-3.5 w-3.5" />
              Phase 1 Core MVP • Next.js + Supabase Realtime
            </span>
            <h1 className="mt-3 text-3xl font-bold tracking-tight text-stone-900 sm:text-4xl">
              QR-Based Restaurant Management System
            </h1>
            <p className="mt-2 max-w-2xl text-sm text-stone-600 sm:text-base">
              4 connected real-time portals powered by PostgreSQL, Row Level Security,
              and Supabase WebSocket channels.
            </p>
          </div>
          <Link
            href="/login"
            className="inline-flex items-center justify-center gap-2 rounded-xl border border-stone-300 bg-white px-4 py-2.5 text-sm font-semibold text-stone-800 shadow-sm transition hover:bg-stone-50"
          >
            <LogIn className="h-4 w-4" />
            Staff Login
          </Link>
        </div>

        <div className="grid gap-5 sm:grid-cols-2">
          {portals.map((portal) => {
            const Icon = portal.icon;
            return (
              <div
                key={portal.title}
                className="flex flex-col justify-between rounded-2xl border border-stone-200 bg-white p-6 shadow-sm transition hover:shadow-md"
              >
                <div>
                  <div className="flex items-center justify-between">
                    <span
                      className={`inline-flex items-center gap-2 rounded-xl border px-3 py-1.5 text-xs font-semibold ${portal.color}`}
                    >
                      <Icon className="h-4 w-4" />
                      {portal.badge}
                    </span>
                    <code className="rounded bg-stone-100 px-2 py-0.5 text-xs text-stone-600">
                      {portal.route.split('?')[0]}
                    </code>
                  </div>
                  <h2 className="mt-4 text-xl font-bold text-stone-900">
                    {portal.title}
                  </h2>
                  <p className="mt-2 text-sm leading-relaxed text-stone-600">
                    {portal.desc}
                  </p>
                </div>

                <Link
                  href={portal.route}
                  className={`mt-6 inline-flex items-center justify-center gap-2 rounded-xl px-4 py-2.5 text-sm font-semibold transition ${portal.btn}`}
                >
                  Open Portal
                  <ArrowRight className="h-4 w-4" />
                </Link>
              </div>
            );
          })}
        </div>
      </div>
    </main>
  );
}
