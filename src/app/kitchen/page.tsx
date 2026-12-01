'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import { createClient, isSupabaseConfigured } from '@/lib/supabase/client';
import { formatElapsedMinutes } from '@/lib/format';
import { playAlertChime } from '@/lib/sound';
import type { Order, Restaurant, StaffUser } from '@/types/database';
import {
  ChefHat,
  Volume2,
  VolumeX,
  Wifi,
  WifiOff,
  Flame,
  CheckCircle2,
  Clock,
  LogOut,
  Loader2,
  RefreshCw,
} from 'lucide-react';

type FilterTab = 'all_active' | 'pending' | 'preparing' | 'completed';

export default function KitchenDisplayPage() {
  const router = useRouter();
  const [loading, setLoading] = useState(true);
  const [authError, setAuthError] = useState<string | null>(null);
  const [staff, setStaff] = useState<StaffUser | null>(null);
  const [restaurant, setRestaurant] = useState<Pick<Restaurant, 'id' | 'name' | 'currency'> | null>(
    null
  );
  const [orders, setOrders] = useState<Order[]>([]);
  const [filter, setFilter] = useState<FilterTab>('all_active');
  const [muted, setMuted] = useState(false);
  const [connected, setConnected] = useState(true);
  const [nowMs, setNowMs] = useState(() => Date.now());
  const [updatingId, setUpdatingId] = useState<string | null>(null);
  const seenOrderIdsRef = useRef<Set<string>>(new Set());
  const mutedRef = useRef(muted);
  mutedRef.current = muted;

  const fetchOrders = useCallback(async () => {
    try {
      const res = await fetch('/api/kitchen/orders', { cache: 'no-store' });
      if (res.status === 401 || res.status === 403) {
        const data = await res.json().catch(() => ({}));
        setAuthError(data.error || 'Please sign in with a Kitchen or Admin account.');
        setLoading(false);
        return;
      }
      const data = await res.json();
      if (!res.ok) {
        setAuthError(data.error || 'Failed to load kitchen queue.');
        setLoading(false);
        return;
      }

      const incoming = (data.orders || []) as Order[];
      incoming.forEach((o) => seenOrderIdsRef.current.add(o.id));
      setStaff(data.staff);
      setRestaurant(data.restaurant);
      setOrders(incoming);
      setAuthError(null);
    } catch {
      setConnected(false);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchOrders();
  }, [fetchOrders]);

  // Live 1-second timer tick for elapsed time badges
  useEffect(() => {
    const id = setInterval(() => setNowMs(Date.now()), 1000);
    return () => clearInterval(id);
  }, []);

  // Browser online/offline recovery (Edge Case 4)
  useEffect(() => {
    const onOffline = () => setConnected(false);
    const onOnline = () => {
      setConnected(true);
      fetchOrders();
    };
    window.addEventListener('offline', onOffline);
    window.addEventListener('online', onOnline);
    return () => {
      window.removeEventListener('offline', onOffline);
      window.removeEventListener('online', onOnline);
    };
  }, [fetchOrders]);

  // Supabase Realtime channel: `kitchen-orders`
  useEffect(() => {
    if (!staff || !isSupabaseConfigured()) return;

    const supabase = createClient();
    const channel = supabase
      .channel('kitchen-orders')
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'orders' },
        (payload) => {
          if (payload.eventType === 'INSERT') {
            const newOrd = payload.new as Order;
            if (
              newOrd.status === 'pending' &&
              !seenOrderIdsRef.current.has(newOrd.id)
            ) {
              seenOrderIdsRef.current.add(newOrd.id);
              if (!mutedRef.current) {
                playAlertChime('kitchen');
              }
            }
            // Fetch full order including order_items
            fetchOrders();
          } else if (payload.eventType === 'UPDATE') {
            const updated = payload.new as Order;
            setOrders((prev) =>
              prev.map((o) => (o.id === updated.id ? { ...o, ...updated } : o))
            );
          }
        }
      )
      .subscribe((status) => {
        if (status === 'SUBSCRIBED') {
          setConnected(true);
          fetchOrders();
        } else if (status === 'CHANNEL_ERROR' || status === 'TIMED_OUT' || status === 'CLOSED') {
          setConnected(false);
        }
      });

    return () => {
      supabase.removeChannel(channel);
    };
  }, [staff, fetchOrders]);

  async function handleStatusChange(orderId: string, nextStatus: 'preparing' | 'ready') {
    if (updatingId) return;
    setUpdatingId(orderId);
    try {
      const res = await fetch(`/api/orders/${orderId}/status`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ status: nextStatus }),
      });
      const data = await res.json();
      if (res.ok && data.order) {
        setOrders((prev) =>
          prev.map((o) => (o.id === orderId ? data.order : o))
        );
      }
    } finally {
      setUpdatingId(null);
    }
  }

  async function handleSignOut() {
    if (isSupabaseConfigured()) {
      await createClient().auth.signOut();
    }
    router.push('/login');
  }

  const activeCount = useMemo(
    () => orders.filter((o) => o.status === 'pending' || o.status === 'preparing').length,
    [orders]
  );

  const visibleOrders = useMemo(() => {
    const sorted = [...orders].sort(
      (a, b) => new Date(a.created_at).getTime() - new Date(b.created_at).getTime()
    );
    switch (filter) {
      case 'pending':
        return sorted.filter((o) => o.status === 'pending');
      case 'preparing':
        return sorted.filter((o) => o.status === 'preparing');
      case 'completed':
        return sorted.filter((o) => o.status === 'ready' || o.status === 'served').reverse();
      default:
        return sorted.filter((o) => o.status === 'pending' || o.status === 'preparing');
    }
  }, [orders, filter]);

  if (loading) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-stone-950 text-white">
        <Loader2 className="h-8 w-8 animate-spin text-orange-500" />
      </div>
    );
  }

  if (authError) {
    return (
      <div className="flex min-h-screen flex-col items-center justify-center bg-stone-950 p-6 text-center text-white">
        <ChefHat className="h-12 w-12 text-orange-500" />
        <h1 className="mt-4 text-xl font-bold">Kitchen Display Access</h1>
        <p className="mt-2 max-w-sm text-sm text-stone-400">{authError}</p>
        <Link
          href="/login"
          className="mt-6 rounded-xl bg-orange-600 px-6 py-2.5 text-sm font-semibold text-white hover:bg-orange-700"
        >
          Sign In as Kitchen Staff
        </Link>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-stone-950 text-stone-100">
      {/* Edge Case 4: Red Reconnecting Banner */}
      {!connected && (
        <div className="flex items-center justify-center gap-2 bg-red-600 px-4 py-2 text-xs font-bold uppercase tracking-wide text-white">
          <WifiOff className="h-4 w-4 animate-pulse" />
          Reconnecting... Missed orders will sync automatically when Wi-Fi returns
          <button
            onClick={fetchOrders}
            className="ml-3 inline-flex items-center gap-1 rounded bg-white/20 px-2 py-0.5 hover:bg-white/30"
          >
            <RefreshCw className="h-3 w-3" />
            Retry
          </button>
        </div>
      )}

      {/* Top Status Bar */}
      <header className="sticky top-0 z-20 border-b border-stone-800 bg-stone-900/95 px-4 py-3 backdrop-blur sm:px-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-orange-600 text-white">
              <ChefHat className="h-6 w-6" />
            </div>
            <div>
              <div className="flex items-center gap-2.5">
                <h1 className="text-lg font-bold text-white">
                  {restaurant?.name || 'Kitchen Display'} — KDS
                </h1>
                <span
                  className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-xs font-semibold ${
                    connected
                      ? 'bg-emerald-500/15 text-emerald-400 ring-1 ring-emerald-500/30'
                      : 'bg-red-500/15 text-red-400 ring-1 ring-red-500/30'
                  }`}
                >
                  {connected ? (
                    <>
                      <Wifi className="h-3 w-3" />
                      Live Connected
                    </>
                  ) : (
                    <>
                      <WifiOff className="h-3 w-3" />
                      Offline
                    </>
                  )}
                </span>
              </div>
              <p className="text-xs text-stone-400">
                Active Orders: <strong className="text-white">{activeCount}</strong> &bull;
                Sorted oldest-first
              </p>
            </div>
          </div>

          {/* Filter Tabs + Audio + Signout */}
          <div className="flex flex-wrap items-center gap-2">
            <div className="flex rounded-xl bg-stone-800 p-1 text-xs font-semibold">
              {(
                [
                  ['all_active', 'All Active'],
                  ['pending', 'Pending'],
                  ['preparing', 'Preparing'],
                  ['completed', 'Completed'],
                ] as const
              ).map(([key, label]) => (
                <button
                  key={key}
                  onClick={() => setFilter(key)}
                  className={`rounded-lg px-3 py-1.5 transition ${
                    filter === key
                      ? 'bg-orange-600 text-white shadow'
                      : 'text-stone-400 hover:text-white'
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>

            <button
              onClick={() => {
                const next = !muted;
                setMuted(next);
                if (!next) playAlertChime('kitchen');
              }}
              className={`inline-flex items-center gap-1.5 rounded-xl border px-3 py-2 text-xs font-semibold transition ${
                muted
                  ? 'border-stone-700 bg-stone-800 text-stone-400'
                  : 'border-emerald-500/30 bg-emerald-500/15 text-emerald-300'
              }`}
              title={muted ? 'Unmute Order Chime' : 'Mute Order Chime'}
            >
              {muted ? <VolumeX className="h-4 w-4" /> : <Volume2 className="h-4 w-4" />}
              {muted ? 'Muted' : 'Sound On'}
            </button>

            <button
              onClick={handleSignOut}
              className="inline-flex items-center gap-1.5 rounded-xl border border-stone-700 bg-stone-800 px-3 py-2 text-xs font-semibold text-stone-300 hover:bg-stone-700"
            >
              <LogOut className="h-4 w-4" />
              Exit
            </button>
          </div>
        </div>
      </header>

      {/* Order Ticket Grid */}
      <main className="p-4 sm:p-6">
        {visibleOrders.length === 0 ? (
          <div className="flex min-h-[60vh] flex-col items-center justify-center rounded-2xl border border-dashed border-stone-800 bg-stone-900/40 p-10 text-center">
            <CheckCircle2 className="h-12 w-12 text-emerald-500/70" />
            <h2 className="mt-3 text-lg font-bold text-white">All Caught Up!</h2>
            <p className="mt-1 text-sm text-stone-400">
              New customer QR orders will appear here automatically with a chime.
            </p>
          </div>
        ) : (
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
            {visibleOrders.map((order) => {
              const elapsed = formatElapsedMinutes(order.created_at, nowMs);
              const timerColors =
                elapsed.tone === 'green'
                  ? 'bg-emerald-500/20 text-emerald-300 ring-emerald-500/40'
                  : elapsed.tone === 'amber'
                  ? 'bg-amber-500/20 text-amber-300 ring-amber-500/40'
                  : 'bg-red-500/25 text-red-300 ring-red-500/50 animate-pulse';

              return (
                <article
                  key={order.id}
                  className={`flex flex-col justify-between rounded-2xl border bg-stone-900 p-4 shadow-lg ${
                    order.status === 'pending'
                      ? 'border-orange-500/60'
                      : order.status === 'preparing'
                      ? 'border-amber-400/60'
                      : 'border-stone-800 opacity-85'
                  }`}
                >
                  <div>
                    {/* Ticket Header */}
                    <div className="flex items-start justify-between gap-2 border-b border-stone-800 pb-3">
                      <div>
                        <span className="text-xs font-semibold uppercase tracking-wider text-stone-400">
                          Order #{order.order_number}
                        </span>
                        <h2 className="text-2xl font-black tracking-tight text-white">
                          TABLE {order.table_number.replace(/^T/i, '')}
                        </h2>
                      </div>

                      <span
                        className={`inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-xs font-bold ring-1 ${timerColors}`}
                      >
                        <Clock className="h-3.5 w-3.5" />
                        {elapsed.label}
                      </span>
                    </div>

                    {/* Items List */}
                    <ul className="mt-3.5 space-y-2">
                      {(order.order_items || []).map((item) => (
                        <li
                          key={item.id}
                          className="flex items-baseline gap-2.5 text-base font-semibold text-stone-100"
                        >
                          <span className="inline-flex min-w-[32px] justify-center rounded-lg bg-stone-800 px-1.5 py-0.5 text-sm font-black text-orange-400">
                            {item.quantity}x
                          </span>
                          <span className="leading-snug">{item.item_name}</span>
                        </li>
                      ))}
                    </ul>

                    {/* Special Cooking Notes in Yellow Box */}
                    {order.customer_notes && (
                      <div className="mt-3.5 rounded-xl border border-amber-400/50 bg-amber-300/15 px-3 py-2 text-xs font-semibold text-amber-200">
                        Note: &ldquo;{order.customer_notes}&rdquo;
                      </div>
                    )}
                  </div>

                  {/* Big Kitchen Action Button */}
                  <div className="mt-4 pt-2">
                    {order.status === 'pending' && (
                      <button
                        onClick={() => handleStatusChange(order.id, 'preparing')}
                        disabled={updatingId === order.id}
                        className="flex w-full items-center justify-center gap-2 rounded-xl bg-orange-600 py-3 text-sm font-bold text-white shadow transition hover:bg-orange-500 disabled:opacity-60"
                      >
                        {updatingId === order.id ? (
                          <Loader2 className="h-4 w-4 animate-spin" />
                        ) : (
                          <Flame className="h-4 w-4" />
                        )}
                        Start Cooking
                      </button>
                    )}

                    {order.status === 'preparing' && (
                      <button
                        onClick={() => handleStatusChange(order.id, 'ready')}
                        disabled={updatingId === order.id}
                        className="flex w-full items-center justify-center gap-2 rounded-xl bg-emerald-600 py-3 text-sm font-bold text-white shadow transition hover:bg-emerald-500 disabled:opacity-60"
                      >
                        {updatingId === order.id ? (
                          <Loader2 className="h-4 w-4 animate-spin" />
                        ) : (
                          <CheckCircle2 className="h-4 w-4" />
                        )}
                        Mark Ready
                      </button>
                    )}

                    {(order.status === 'ready' || order.status === 'served') && (
                      <div className="rounded-xl bg-stone-800 py-2.5 text-center text-xs font-bold uppercase tracking-wider text-emerald-400">
                        {order.status === 'ready' ? 'Ready for Pickup' : 'Served'}
                      </div>
                    )}
                  </div>
                </article>
              );
            })}
          </div>
        )}
      </main>
    </div>
  );
}
