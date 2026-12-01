'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import { createClient, isSupabaseConfigured } from '@/lib/supabase/client';
import { formatCurrency } from '@/lib/format';
import { playAlertChime, triggerDeviceVibration } from '@/lib/sound';
import type {
  Order,
  Restaurant,
  RestaurantTable,
  ServiceRequest,
  StaffUser,
} from '@/types/database';
import {
  BellRing,
  CheckCircle2,
  ClipboardList,
  Grid,
  Loader2,
  LogOut,
  Receipt,
  RefreshCw,
  Utensils,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';

type WaiterTab = 'ready' | 'requests' | 'tables';

export default function WaiterPortalPage() {
  const router = useRouter();
  const [loading, setLoading] = useState(true);
  const [authError, setAuthError] = useState<string | null>(null);
  const [staff, setStaff] = useState<StaffUser | null>(null);
  const [restaurant, setRestaurant] = useState<Pick<
    Restaurant,
    'id' | 'name' | 'currency' | 'tax_percent'
  > | null>(null);

  const [readyOrders, setReadyOrders] = useState<Order[]>([]);
  const [activeUnpaidOrders, setActiveUnpaidOrders] = useState<
    Pick<Order, 'id' | 'table_id' | 'status' | 'total_amount' | 'payment_status'>[]
  >([]);
  const [serviceRequests, setServiceRequests] = useState<ServiceRequest[]>([]);
  const [tables, setTables] = useState<RestaurantTable[]>([]);

  const [tab, setTab] = useState<WaiterTab>('ready');
  const [muted, setMuted] = useState(false);
  const [alertBanner, setAlertBanner] = useState<string | null>(null);
  const [busyKey, setBusyKey] = useState<string | null>(null);
  const mutedRef = useRef(muted);
  mutedRef.current = muted;

  const triggerBanner = useCallback((msg: string) => {
    setAlertBanner(msg);
    if (!mutedRef.current) {
      playAlertChime('waiter');
    }
    triggerDeviceVibration();
  }, []);

  const fetchDashboard = useCallback(async () => {
    try {
      const res = await fetch('/api/waiter/dashboard', { cache: 'no-store' });
      if (res.status === 401 || res.status === 403) {
        const data = await res.json().catch(() => ({}));
        setAuthError(data.error || 'Please sign in with a Waiter or Admin account.');
        setLoading(false);
        return;
      }
      const data = await res.json();
      if (!res.ok) {
        setAuthError(data.error || 'Failed to load waiter portal.');
        setLoading(false);
        return;
      }

      setStaff(data.staff);
      setRestaurant(data.restaurant);
      setReadyOrders(data.readyOrders || []);
      setActiveUnpaidOrders(data.activeUnpaidOrders || []);
      setServiceRequests(data.serviceRequests || []);
      setTables(data.tables || []);
      setAuthError(null);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchDashboard();
  }, [fetchDashboard]);

  // Supabase Realtime channel: `waiter-alerts`
  useEffect(() => {
    if (!staff || !isSupabaseConfigured()) return;

    const supabase = createClient();
    const channel = supabase
      .channel('waiter-alerts')
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'orders' },
        (payload) => {
          if (payload.eventType === 'UPDATE') {
            const updated = payload.new as Order;
            if (updated.status === 'ready') {
              triggerBanner(
                `Order #${updated.order_number} Ready for Table ${updated.table_number}!`
              );
            }
          }
          fetchDashboard();
        }
      )
      .on(
        'postgres_changes',
        { event: 'INSERT', schema: 'public', table: 'service_requests' },
        (payload) => {
          const req = payload.new as ServiceRequest;
          triggerBanner(
            req.type === 'request_bill'
              ? `Table ${req.table_number} requested the Bill!`
              : `Table ${req.table_number} called a Waiter!`
          );
          fetchDashboard();
        }
      )
      .on(
        'postgres_changes',
        { event: 'UPDATE', schema: 'public', table: 'service_requests' },
        () => fetchDashboard()
      )
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'tables' },
        () => fetchDashboard()
      )
      .subscribe();

    return () => {
      supabase.removeChannel(channel);
    };
  }, [staff, fetchDashboard, triggerBanner]);

  async function handleMarkServed(orderId: string) {
    setBusyKey(`serve-${orderId}`);
    try {
      const res = await fetch(`/api/orders/${orderId}/status`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ status: 'served' }),
      });
      if (res.ok) {
        setReadyOrders((prev) => prev.filter((o) => o.id !== orderId));
        fetchDashboard();
      }
    } finally {
      setBusyKey(null);
    }
  }

  async function handleResolveRequest(reqId: string) {
    setBusyKey(`req-${reqId}`);
    try {
      const res = await fetch(`/api/service-requests/${reqId}`, {
        method: 'PATCH',
      });
      if (res.ok) {
        setServiceRequests((prev) => prev.filter((r) => r.id !== reqId));
      }
    } finally {
      setBusyKey(null);
    }
  }

  async function handleResetTable(tableId: string) {
    setBusyKey(`reset-${tableId}`);
    try {
      const res = await fetch(`/api/admin/tables/${tableId}/reset`, {
        method: 'PATCH',
      });
      if (res.ok) {
        await fetchDashboard();
      }
    } finally {
      setBusyKey(null);
    }
  }

  async function handleSignOut() {
    if (isSupabaseConfigured()) {
      await createClient().auth.signOut();
    }
    router.push('/login');
  }

  const readyTableIds = useMemo(
    () => new Set(readyOrders.map((o) => o.table_id)),
    [readyOrders]
  );

  const tableBillMap = useMemo(() => {
    const map = new Map<string, number>();
    for (const o of activeUnpaidOrders) {
      map.set(o.table_id, (map.get(o.table_id) || 0) + Number(o.total_amount || 0));
    }
    return map;
  }, [activeUnpaidOrders]);

  if (loading) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-stone-50">
        <Loader2 className="h-8 w-8 animate-spin text-blue-600" />
      </div>
    );
  }

  if (authError) {
    return (
      <div className="flex min-h-screen flex-col items-center justify-center bg-stone-50 p-6 text-center">
        <BellRing className="h-12 w-12 text-blue-600" />
        <h1 className="mt-4 text-xl font-bold text-stone-900">
          Waiter Portal Access
        </h1>
        <p className="mt-2 max-w-sm text-sm text-stone-600">{authError}</p>
        <Link
          href="/login"
          className="mt-6 rounded-xl bg-blue-700 px-6 py-2.5 text-sm font-semibold text-white hover:bg-blue-800"
        >
          Sign In as Waiter
        </Link>
      </div>
    );
  }

  const currency = restaurant?.currency || 'INR';

  return (
    <div className="min-h-screen bg-stone-100 pb-20">
      {/* Instant Alert Banner */}
      {alertBanner && (
        <div className="sticky top-0 z-40 flex items-center justify-between bg-emerald-600 px-4 py-3 text-sm font-bold text-white shadow-lg">
          <div className="flex items-center gap-2">
            <BellRing className="h-5 w-5 animate-bounce" />
            <span>{alertBanner}</span>
          </div>
          <button
            onClick={() => setAlertBanner(null)}
            className="rounded-lg bg-white/20 p-1 hover:bg-white/30"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
      )}

      {/* Header */}
      <header className="border-b border-stone-200 bg-white px-4 py-3.5">
        <div className="mx-auto flex max-w-2xl items-center justify-between">
          <div>
            <h1 className="text-lg font-bold text-stone-900">
              {restaurant?.name || 'Waiter Portal'}
            </h1>
            <p className="text-xs text-stone-500">
              Signed in as {staff?.full_name} ({staff?.role})
            </p>
          </div>
          <div className="flex items-center gap-2">
            <button
              onClick={() => {
                const next = !muted;
                setMuted(next);
                if (!next) playAlertChime('waiter');
              }}
              className={`rounded-xl border p-2 ${
                muted
                  ? 'border-stone-200 bg-stone-100 text-stone-500'
                  : 'border-emerald-200 bg-emerald-50 text-emerald-700'
              }`}
              title="Toggle Alert Sound"
            >
              {muted ? <VolumeX className="h-4 w-4" /> : <Volume2 className="h-4 w-4" />}
            </button>
            <button
              onClick={fetchDashboard}
              className="rounded-xl border border-stone-200 bg-white p-2 text-stone-600 hover:bg-stone-50"
              title="Refresh"
            >
              <RefreshCw className="h-4 w-4" />
            </button>
            <button
              onClick={handleSignOut}
              className="rounded-xl border border-stone-200 bg-white p-2 text-stone-600 hover:bg-stone-50"
              title="Sign Out"
            >
              <LogOut className="h-4 w-4" />
            </button>
          </div>
        </div>

        {/* 3 Portal Tabs */}
        <div className="mx-auto mt-3 grid max-w-2xl grid-cols-3 gap-2">
          <button
            onClick={() => setTab('ready')}
            className={`flex items-center justify-center gap-1.5 rounded-xl py-2.5 text-xs font-bold transition ${
              tab === 'ready'
                ? 'bg-emerald-600 text-white shadow-sm'
                : 'bg-stone-100 text-stone-700'
            }`}
          >
            <Utensils className="h-4 w-4" />
            Ready ({readyOrders.length})
          </button>
          <button
            onClick={() => setTab('requests')}
            className={`flex items-center justify-center gap-1.5 rounded-xl py-2.5 text-xs font-bold transition ${
              tab === 'requests'
                ? 'bg-blue-700 text-white shadow-sm'
                : 'bg-stone-100 text-stone-700'
            }`}
          >
            <ClipboardList className="h-4 w-4" />
            Requests ({serviceRequests.length})
          </button>
          <button
            onClick={() => setTab('tables')}
            className={`flex items-center justify-center gap-1.5 rounded-xl py-2.5 text-xs font-bold transition ${
              tab === 'tables'
                ? 'bg-stone-900 text-white shadow-sm'
                : 'bg-stone-100 text-stone-700'
            }`}
          >
            <Grid className="h-4 w-4" />
            Tables ({tables.length})
          </button>
        </div>
      </header>

      <main className="mx-auto max-w-2xl p-4">
        {/* TAB 1: Ready to Serve */}
        {tab === 'ready' && (
          <div className="space-y-3">
            {readyOrders.length === 0 ? (
              <div className="rounded-2xl border border-stone-200 bg-white p-10 text-center">
                <CheckCircle2 className="mx-auto h-10 w-10 text-stone-300" />
                <p className="mt-2 text-sm font-semibold text-stone-700">
                  No dishes waiting at the kitchen counter.
                </p>
              </div>
            ) : (
              readyOrders.map((order) => (
                <div
                  key={order.id}
                  className="rounded-2xl border-2 border-emerald-400 bg-white p-4 shadow-sm"
                >
                  <div className="flex items-center justify-between">
                    <span className="rounded-full bg-emerald-100 px-3 py-1 text-xs font-extrabold text-emerald-800">
                      Table #{order.table_number.replace(/^T/i, '')}
                    </span>
                    <span className="text-xs font-semibold text-stone-500">
                      Order #{order.order_number}
                    </span>
                  </div>

                  <ul className="mt-3 space-y-1.5">
                    {(order.order_items || []).map((item) => (
                      <li
                        key={item.id}
                        className="text-sm font-semibold text-stone-900"
                      >
                        {item.quantity}x {item.item_name}
                      </li>
                    ))}
                  </ul>

                  <button
                    onClick={() => handleMarkServed(order.id)}
                    disabled={busyKey === `serve-${order.id}`}
                    className="mt-4 flex w-full items-center justify-center gap-2 rounded-xl bg-emerald-600 py-3 text-sm font-bold text-white shadow-sm transition hover:bg-emerald-700 disabled:opacity-60"
                  >
                    {busyKey === `serve-${order.id}` ? (
                      <Loader2 className="h-4 w-4 animate-spin" />
                    ) : (
                      <CheckCircle2 className="h-4 w-4" />
                    )}
                    Mark Served
                  </button>
                </div>
              ))
            )}
          </div>
        )}

        {/* TAB 2: Service Requests */}
        {tab === 'requests' && (
          <div className="space-y-3">
            {serviceRequests.length === 0 ? (
              <div className="rounded-2xl border border-stone-200 bg-white p-10 text-center">
                <BellRing className="mx-auto h-10 w-10 text-stone-300" />
                <p className="mt-2 text-sm font-semibold text-stone-700">
                  No active Call Waiter or Bill requests.
                </p>
              </div>
            ) : (
              serviceRequests.map((req) => (
                <div
                  key={req.id}
                  className={`flex items-center justify-between gap-3 rounded-2xl border bg-white p-4 shadow-sm ${
                    req.type === 'request_bill'
                      ? 'border-amber-300'
                      : 'border-blue-200'
                  }`}
                >
                  <div>
                    <span
                      className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-xs font-bold ${
                        req.type === 'request_bill'
                          ? 'bg-amber-100 text-amber-900'
                          : 'bg-blue-100 text-blue-800'
                      }`}
                    >
                      {req.type === 'request_bill' ? (
                        <>
                          <Receipt className="h-3.5 w-3.5" />
                          Bill Requested
                        </>
                      ) : (
                        <>
                          <BellRing className="h-3.5 w-3.5" />
                          Call Waiter
                        </>
                      )}
                    </span>
                    <h3 className="mt-1.5 text-base font-bold text-stone-900">
                      Table {req.table_number}
                    </h3>
                    <p className="text-xs text-stone-500">
                      {new Date(req.created_at).toLocaleTimeString([], {
                        hour: '2-digit',
                        minute: '2-digit',
                      })}
                    </p>
                  </div>

                  <div className="flex flex-col gap-2">
                    <button
                      onClick={() => handleResolveRequest(req.id)}
                      disabled={busyKey === `req-${req.id}`}
                      className="rounded-xl bg-stone-900 px-4 py-2 text-xs font-bold text-white hover:bg-stone-800 disabled:opacity-60"
                    >
                      Done
                    </button>
                    {req.type === 'request_bill' && (
                      <button
                        onClick={() => handleResetTable(req.table_id)}
                        disabled={busyKey === `reset-${req.table_id}`}
                        className="rounded-xl bg-emerald-600 px-3 py-1.5 text-[11px] font-bold text-white hover:bg-emerald-700 disabled:opacity-60"
                      >
                        Paid & Reset
                      </button>
                    )}
                  </div>
                </div>
              ))
            )}
          </div>
        )}

        {/* TAB 3: Tables Map */}
        {tab === 'tables' && (
          <div>
            {/* Legend */}
            <div className="mb-4 flex flex-wrap gap-3 rounded-xl bg-white p-3 text-xs font-semibold text-stone-700 shadow-sm">
              <span className="inline-flex items-center gap-1.5">
                <span className="h-3 w-3 rounded-full bg-stone-300" />
                Available
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="h-3 w-3 rounded-full bg-blue-500" />
                Occupied
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="h-3 w-3 rounded-full bg-emerald-500" />
                Food Ready
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="h-3 w-3 rounded-full bg-amber-400" />
                Bill Requested
              </span>
            </div>

            <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
              {tables.map((t) => {
                const hasFoodReady = readyTableIds.has(t.id);
                const unpaidTotal = tableBillMap.get(t.id) || 0;

                let cardStyle = 'border-stone-200 bg-white text-stone-800';
                let badge = 'Available';
                let badgeStyle = 'bg-stone-100 text-stone-600';

                if (hasFoodReady) {
                  cardStyle = 'border-emerald-400 bg-emerald-50 text-emerald-950';
                  badge = 'Food Ready';
                  badgeStyle = 'bg-emerald-600 text-white';
                } else if (t.status === 'bill_requested') {
                  cardStyle = 'border-amber-400 bg-amber-50 text-amber-950';
                  badge = 'Bill Requested';
                  badgeStyle = 'bg-amber-500 text-white';
                } else if (t.status === 'occupied') {
                  cardStyle = 'border-blue-300 bg-blue-50 text-blue-950';
                  badge = 'Occupied';
                  badgeStyle = 'bg-blue-600 text-white';
                }

                return (
                  <div
                    key={t.id}
                    className={`flex flex-col justify-between rounded-2xl border-2 p-4 shadow-sm ${cardStyle}`}
                  >
                    <div>
                      <div className="flex items-center justify-between">
                        <span className="text-lg font-black">{t.table_number}</span>
                        <span className="text-[11px] font-medium opacity-75">
                          {t.capacity} Seats
                        </span>
                      </div>
                      <span
                        className={`mt-2 inline-block rounded-full px-2.5 py-0.5 text-[11px] font-bold ${badgeStyle}`}
                      >
                        {badge}
                      </span>
                      {unpaidTotal > 0 && (
                        <p className="mt-2 text-xs font-bold">
                          Unpaid: {formatCurrency(unpaidTotal, currency)}
                        </p>
                      )}
                    </div>

                    {t.status !== 'available' && (
                      <button
                        onClick={() => handleResetTable(t.id)}
                        disabled={busyKey === `reset-${t.id}`}
                        className="mt-3 w-full rounded-xl bg-stone-900 py-2 text-xs font-bold text-white transition hover:bg-stone-800 disabled:opacity-60"
                      >
                        {busyKey === `reset-${t.id}`
                          ? 'Resetting...'
                          : 'Paid & Reset'}
                      </button>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        )}
      </main>
    </div>
  );
}
