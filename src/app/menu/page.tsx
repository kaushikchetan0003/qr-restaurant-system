'use client';

import { Suspense, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useSearchParams } from 'next/navigation';
import Link from 'next/link';
import { createClient, isSupabaseConfigured } from '@/lib/supabase/client';
import { formatCurrency } from '@/lib/format';
import type {
  Category,
  MenuItem,
  Order,
  Restaurant,
  RestaurantTable,
} from '@/types/database';
import {
  Search,
  Clock,
  Plus,
  Minus,
  ShoppingBag,
  ArrowRight,
  X,
  Loader2,
  Bell,
  Receipt,
  CheckCircle2,
  ChefHat,
  UtensilsCrossed,
  AlertTriangle,
  QrCode,
  Sparkles,
} from 'lucide-react';

interface RestaurantPublic extends Restaurant {
  requires_pin?: boolean;
}

interface CartEntry {
  item: MenuItem;
  quantity: number;
}

interface StoredSession {
  table_id: string;
  table_number: string;
  access_token: string;
  order_ids: string[];
}

const SESSION_KEY = 'qr_menu_session_v1';

function VegIndicator({ isVeg }: { isVeg: boolean }) {
  if (isVeg) {
    return (
      <span
        title="Vegetarian"
        className="inline-flex h-4 w-4 shrink-0 items-center justify-center rounded-[3px] border border-emerald-600 bg-white"
      >
        <span className="h-2 w-2 rounded-full bg-emerald-600" />
      </span>
    );
  }
  return (
    <span
      title="Non-Vegetarian"
      className="inline-flex h-4 w-4 shrink-0 items-center justify-center rounded-[3px] border border-red-600 bg-white"
    >
      <span
        className="h-0 w-0 border-x-[4px] border-b-[7px] border-x-transparent border-b-red-600"
      />
    </span>
  );
}

const ORDER_STEPS = [
  { key: 'pending', label: 'Order Sent' },
  { key: 'preparing', label: 'Cooking' },
  { key: 'ready', label: 'Ready' },
  { key: 'served', label: 'Served' },
] as const;

function getStepIndex(status: Order['status']): number {
  const idx = ORDER_STEPS.findIndex((s) => s.key === status);
  return idx === -1 ? 0 : idx;
}

function MenuPortalContent() {
  const searchParams = useSearchParams();
  const urlTable = searchParams.get('table');
  const urlToken = searchParams.get('token');

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [restaurant, setRestaurant] = useState<RestaurantPublic | null>(null);
  const [table, setTable] = useState<RestaurantTable | null>(null);
  const [accessToken, setAccessToken] = useState<string>('');
  const [categories, setCategories] = useState<Category[]>([]);
  const [menuItems, setMenuItems] = useState<MenuItem[]>([]);
  const [activeOrders, setActiveOrders] = useState<Order[]>([]);

  // Filters
  const [search, setSearch] = useState('');
  const [dietFilter, setDietFilter] = useState<'all' | 'veg' | 'nonveg'>('all');
  const [selectedCategory, setSelectedCategory] = useState<string>('ALL');

  // Cart & Drawer
  const [cart, setCart] = useState<Record<string, CartEntry>>({});
  const [cartOpen, setCartOpen] = useState(false);
  const [cookingNotes, setCookingNotes] = useState('');
  const [dailyPin, setDailyPin] = useState('');
  const [placingOrder, setPlacingOrder] = useState(false);
  const [orderError, setOrderError] = useState<string | null>(null);
  const [unavailableIds, setUnavailableIds] = useState<string[]>([]);

  // Tracker & Service requests
  const [trackerOpen, setTrackerOpen] = useState(false);
  const [serviceBusy, setServiceBusy] = useState<'call_waiter' | 'request_bill' | null>(
    null
  );
  const [toastMsg, setToastMsg] = useState<string | null>(null);
  const trackerRef = useRef<HTMLDivElement | null>(null);

  const showToast = useCallback((msg: string) => {
    setToastMsg(msg);
    setTimeout(() => setToastMsg(null), 3500);
  }, []);

  const loadMenu = useCallback(async (tableParam?: string, tokenParam?: string, tableIdParam?: string) => {
    setLoading(true);
    setError(null);
    try {
      const params = new URLSearchParams();
      if (tableIdParam) params.set('tableId', tableIdParam);
      if (tableParam) params.set('table', tableParam);
      if (tokenParam) params.set('token', tokenParam);

      const res = await fetch(`/api/menu?${params.toString()}`);
      const data = await res.json();

      if (!res.ok) {
        setError(data.error || 'Could not verify table QR code.');
        setLoading(false);
        return;
      }

      setRestaurant(data.restaurant);
      setTable(data.table);
      const resolvedToken = tokenParam || data.table.access_token || '';
      setAccessToken(resolvedToken);
      setCategories(data.categories || []);
      setMenuItems(data.menuItems || []);
      setActiveOrders(data.activeOrders || []);

      if ((data.activeOrders || []).length > 0) {
        setTrackerOpen(true);
      }

      // Edge Case 2: Persist table_id & order IDs in localStorage for mid-meal re-orders
      try {
        const session: StoredSession = {
          table_id: data.table.id,
          table_number: data.table.table_number,
          access_token: resolvedToken,
          order_ids: (data.activeOrders || []).map((o: Order) => o.id),
        };
        localStorage.setItem(SESSION_KEY, JSON.stringify(session));
      } catch {
        // Ignore storage errors
      }
    } catch {
      setError('Network error while loading menu. Please refresh.');
    } finally {
      setLoading(false);
    }
  }, []);

  // Initial load from URL params or Edge Case 2 localStorage fallback
  useEffect(() => {
    if (urlTable && urlToken) {
      loadMenu(urlTable, urlToken);
      return;
    }

    try {
      const raw = localStorage.getItem(SESSION_KEY);
      if (raw) {
        const parsed = JSON.parse(raw) as StoredSession;
        if (parsed.table_id && parsed.access_token) {
          loadMenu(parsed.table_number, parsed.access_token, parsed.table_id);
          return;
        }
      }
    } catch {
      // Ignore invalid localStorage
    }

    setError('Please scan the QR code placed on your restaurant table to open the menu.');
    setLoading(false);
  }, [urlTable, urlToken, loadMenu]);

  // Real-time WebSocket subscription: channel `table-[table_id]` + stock changes
  useEffect(() => {
    if (!table?.id || !isSupabaseConfigured()) return;

    const supabase = createClient();
    const channel = supabase
      .channel(`table-${table.id}`)
      .on(
        'postgres_changes',
        {
          event: '*',
          schema: 'public',
          table: 'orders',
          filter: `table_id=eq.${table.id}`,
        },
        (payload) => {
          if (payload.eventType === 'UPDATE') {
            const updated = payload.new as Order;
            setActiveOrders((prev) =>
              prev.map((o) => (o.id === updated.id ? { ...o, ...updated } : o))
            );
          } else if (payload.eventType === 'INSERT') {
            // Re-fetch to include order_items cleanly
            loadMenu(table.table_number, accessToken, table.id);
          }
        }
      )
      .on(
        'postgres_changes',
        {
          event: 'UPDATE',
          schema: 'public',
          table: 'menu_items',
        },
        (payload) => {
          const updatedItem = payload.new as MenuItem;
          setMenuItems((prev) =>
            prev.map((m) =>
              m.id === updatedItem.id
                ? { ...m, ...updatedItem, price: Number(updatedItem.price) }
                : m
            )
          );
        }
      )
      .subscribe();

    return () => {
      supabase.removeChannel(channel);
    };
  }, [table?.id, table?.table_number, accessToken, loadMenu]);

  const filteredItems = useMemo(() => {
    const q = search.trim().toLowerCase();
    return menuItems.filter((item) => {
      if (selectedCategory !== 'ALL' && item.category_id !== selectedCategory) {
        return false;
      }
      if (dietFilter === 'veg' && !item.is_veg) return false;
      if (dietFilter === 'nonveg' && item.is_veg) return false;
      if (
        q &&
        !item.name.toLowerCase().includes(q) &&
        !(item.description || '').toLowerCase().includes(q)
      ) {
        return false;
      }
      return true;
    });
  }, [menuItems, selectedCategory, dietFilter, search]);

  const cartEntries = useMemo(() => Object.values(cart), [cart]);
  const totalCartCount = useMemo(
    () => cartEntries.reduce((sum, entry) => sum + entry.quantity, 0),
    [cartEntries]
  );
  const cartSubtotal = useMemo(
    () =>
      cartEntries.reduce(
        (sum, entry) => sum + Number(entry.item.price) * entry.quantity,
        0
      ),
    [cartEntries]
  );
  const taxPercent = restaurant?.tax_percent ?? 0;
  const cartTax = Math.round(cartSubtotal * (taxPercent / 100) * 100) / 100;
  const cartTotal = Math.round((cartSubtotal + cartTax) * 100) / 100;
  const currency = restaurant?.currency || 'INR';

  function updateCartQty(item: MenuItem, delta: number) {
    setUnavailableIds((prev) => prev.filter((id) => id !== item.id));
    setOrderError(null);
    setCart((prev) => {
      const existing = prev[item.id];
      const nextQty = (existing?.quantity ?? 0) + delta;
      if (nextQty <= 0) {
        const copy = { ...prev };
        delete copy[item.id];
        return copy;
      }
      return {
        ...prev,
        [item.id]: { item, quantity: nextQty },
      };
    });
  }

  // Edge Case 1: Double-tap prevention via placingOrder lock
  async function handlePlaceOrder() {
    if (placingOrder || !table || cartEntries.length === 0) return;

    setPlacingOrder(true);
    setOrderError(null);
    setUnavailableIds([]);

    try {
      const res = await fetch('/api/orders', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          table_id: table.id,
          table_number: table.table_number,
          access_token: accessToken,
          customer_notes: cookingNotes,
          daily_pin: dailyPin,
          items: cartEntries.map((e) => ({
            menu_item_id: e.item.id,
            quantity: e.quantity,
          })),
        }),
      });

      const data = await res.json();

      if (!res.ok) {
        if (res.status === 409 && Array.isArray(data.unavailableItemIds)) {
          setUnavailableIds(data.unavailableItemIds);
          // Also reflect stock update in local menu list
          setMenuItems((prev) =>
            prev.map((m) =>
              data.unavailableItemIds.includes(m.id)
                ? { ...m, is_available: false }
                : m
            )
          );
        }
        setOrderError(data.error || 'Could not place order.');
        setPlacingOrder(false);
        return;
      }

      const newOrder = data.order as Order;
      setActiveOrders((prev) => [newOrder, ...prev]);
      setCart({});
      setCookingNotes('');
      setCartOpen(false);
      setTrackerOpen(true);

      // Persist order id in localStorage
      try {
        const raw = localStorage.getItem(SESSION_KEY);
        const existingSession: StoredSession = raw
          ? JSON.parse(raw)
          : {
              table_id: table.id,
              table_number: table.table_number,
              access_token: accessToken,
              order_ids: [],
            };
        existingSession.order_ids = Array.from(
          new Set([newOrder.id, ...(existingSession.order_ids || [])])
        );
        localStorage.setItem(SESSION_KEY, JSON.stringify(existingSession));
      } catch {
        // Ignore
      }

      showToast(`Order #${newOrder.order_number} sent to kitchen!`);
      setTimeout(() => {
        trackerRef.current?.scrollIntoView({ behavior: 'smooth' });
      }, 150);
    } catch {
      setOrderError('Network error while sending order. Please try again.');
    } finally {
      setPlacingOrder(false);
    }
  }

  async function handleServiceRequest(type: 'call_waiter' | 'request_bill') {
    if (!table || serviceBusy) return;
    setServiceBusy(type);
    try {
      const res = await fetch('/api/service-requests', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          table_id: table.id,
          access_token: accessToken,
          type,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        showToast(data.error || 'Unable to notify waiter.');
      } else {
        showToast(
          type === 'call_waiter'
            ? 'Waiter notified! Someone will be at your table shortly.'
            : 'Bill requested! Staff is bringing your bill.'
        );
      }
    } catch {
      showToast('Network error sending request.');
    } finally {
      setServiceBusy(null);
    }
  }

  if (loading) {
    return (
      <div className="flex min-h-screen flex-col items-center justify-center bg-stone-50 p-6">
        <Loader2 className="h-8 w-8 animate-spin text-orange-600" />
        <p className="mt-3 text-sm font-medium text-stone-600">
          Opening your table menu...
        </p>
      </div>
    );
  }

  if (error || !table || !restaurant) {
    return (
      <div className="flex min-h-screen flex-col items-center justify-center bg-stone-50 p-6 text-center">
        <div className="max-w-sm rounded-2xl border border-stone-200 bg-white p-7 shadow-sm">
          <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-orange-100 text-orange-600">
            <QrCode className="h-6 w-6" />
          </div>
          <h1 className="mt-4 text-lg font-bold text-stone-900">
            Table QR Required
          </h1>
          <p className="mt-2 text-sm text-stone-600">
            {error || 'Scan the QR code on your table to view the digital menu.'}
          </p>
          <div className="mt-5 flex flex-col gap-2">
            <Link
              href="/menu?table=T04&token=abc123"
              className="rounded-xl bg-orange-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-orange-700"
            >
              Try Demo Table T04
            </Link>
            <Link
              href="/"
              className="rounded-xl border border-stone-200 px-4 py-2 text-xs font-medium text-stone-600 hover:bg-stone-50"
            >
              Back to Home
            </Link>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-stone-50 pb-28">
      {/* Toast Notification */}
      {toastMsg && (
        <div className="fixed left-1/2 top-4 z-50 w-[92%] max-w-md -translate-x-1/2 rounded-xl bg-stone-900 px-4 py-3 text-center text-sm font-medium text-white shadow-lg">
          {toastMsg}
        </div>
      )}

      {/* Top Sticky Header */}
      <header className="sticky top-0 z-30 border-b border-stone-200 bg-white/95 backdrop-blur">
        <div className="mx-auto flex max-w-xl items-center justify-between px-4 py-3">
          <div className="min-w-0">
            <h1 className="truncate text-lg font-bold text-stone-900">
              {restaurant.name}
            </h1>
            <p className="text-[11px] text-stone-500">
              Scan &bull; Order &bull; Live Kitchen Updates
            </p>
          </div>

          <div className="flex items-center gap-2">
            {activeOrders.length > 0 && (
              <button
                onClick={() => {
                  setTrackerOpen((v) => !v);
                  setTimeout(() => {
                    trackerRef.current?.scrollIntoView({ behavior: 'smooth' });
                  }, 50);
                }}
                className="inline-flex items-center gap-1 rounded-full bg-emerald-50 px-2.5 py-1 text-xs font-semibold text-emerald-700 ring-1 ring-emerald-200"
              >
                <span className="h-2 w-2 animate-pulse rounded-full bg-emerald-500" />
                Live ({activeOrders.length})
              </button>
            )}
            <span className="rounded-full bg-orange-600 px-3 py-1 text-xs font-bold tracking-wide text-white shadow-sm">
              Table #{table.table_number.replace(/^T/i, '')}
            </span>
          </div>
        </div>

        {/* Search & Diet Filter Bar */}
        <div className="mx-auto max-w-xl space-y-2.5 px-4 pb-3">
          <div className="flex items-center gap-2">
            <div className="relative flex-1">
              <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-stone-400" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search biryani, paneer..."
                className="w-full rounded-xl border border-stone-200 bg-stone-100 py-2 pl-9 pr-3 text-sm outline-none transition focus:border-orange-400 focus:bg-white"
              />
            </div>

            <div className="flex rounded-xl border border-stone-200 bg-stone-100 p-0.5 text-xs font-semibold">
              {(['all', 'veg', 'nonveg'] as const).map((mode) => (
                <button
                  key={mode}
                  onClick={() => setDietFilter(mode)}
                  className={`rounded-lg px-2.5 py-1.5 capitalize transition ${
                    dietFilter === mode
                      ? 'bg-white text-stone-900 shadow-sm'
                      : 'text-stone-500'
                  }`}
                >
                  {mode === 'nonveg' ? 'Non-Veg' : mode === 'veg' ? 'Veg' : 'All'}
                </button>
              ))}
            </div>
          </div>

          {/* Horizontal Category Pills */}
          <div className="no-scrollbar flex gap-2 overflow-x-auto pb-0.5">
            <button
              onClick={() => setSelectedCategory('ALL')}
              className={`shrink-0 rounded-full px-3.5 py-1.5 text-xs font-semibold transition ${
                selectedCategory === 'ALL'
                  ? 'bg-stone-900 text-white'
                  : 'bg-stone-100 text-stone-700 hover:bg-stone-200'
              }`}
            >
              All Dishes
            </button>
            {categories.map((cat) => (
              <button
                key={cat.id}
                onClick={() => setSelectedCategory(cat.id)}
                className={`shrink-0 rounded-full px-3.5 py-1.5 text-xs font-semibold transition ${
                  selectedCategory === cat.id
                    ? 'bg-stone-900 text-white'
                    : 'bg-stone-100 text-stone-700 hover:bg-stone-200'
                }`}
              >
                {cat.name}
              </button>
            ))}
          </div>
        </div>
      </header>

      <div className="mx-auto max-w-xl px-4 pt-4">
        {/* Live Order Status Tracker */}
        {activeOrders.length > 0 && trackerOpen && (
          <section
            ref={trackerRef}
            className="mb-5 rounded-2xl border border-emerald-200 bg-white p-4 shadow-sm"
          >
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <ChefHat className="h-5 w-5 text-emerald-600" />
                <h2 className="text-sm font-bold text-stone-900">
                  Live Order Status
                </h2>
              </div>
              <button
                onClick={() => setTrackerOpen(false)}
                className="text-xs font-medium text-stone-500 hover:text-stone-800"
              >
                Hide
              </button>
            </div>

            <div className="mt-3 space-y-4">
              {activeOrders.map((ord) => {
                const stepIdx = getStepIndex(ord.status);
                return (
                  <div
                    key={ord.id}
                    className="rounded-xl border border-stone-100 bg-stone-50 p-3.5"
                  >
                    <div className="flex items-center justify-between text-xs">
                      <span className="font-bold text-stone-900">
                        Order #{ord.order_number}
                      </span>
                      <span className="font-semibold text-stone-700">
                        {formatCurrency(ord.total_amount, currency)}
                      </span>
                    </div>

                    {/* 4-Step Progress Bar */}
                    <div className="mt-3 grid grid-cols-4 gap-1.5">
                      {ORDER_STEPS.map((step, idx) => {
                        const completed = idx <= stepIdx;
                        const active = idx === stepIdx;
                        return (
                          <div key={step.key} className="text-center">
                            <div
                              className={`h-1.5 rounded-full transition-all ${
                                completed
                                  ? active && ord.status !== 'served'
                                    ? 'animate-pulse bg-orange-500'
                                    : 'bg-emerald-500'
                                  : 'bg-stone-200'
                              }`}
                            />
                            <p
                              className={`mt-1.5 text-[11px] font-semibold ${
                                completed ? 'text-stone-900' : 'text-stone-400'
                              }`}
                            >
                              {step.label}
                            </p>
                          </div>
                        );
                      })}
                    </div>

                    {ord.order_items && ord.order_items.length > 0 && (
                      <p className="mt-2.5 text-xs text-stone-600">
                        {ord.order_items
                          .map((i) => `${i.quantity}x ${i.item_name}`)
                          .join(', ')}
                      </p>
                    )}
                  </div>
                );
              })}
            </div>

            {/* Action Buttons: Add More Items, Call Waiter, Request Bill */}
            <div className="mt-3.5 grid grid-cols-3 gap-2">
              <button
                onClick={() => setTrackerOpen(false)}
                className="flex items-center justify-center gap-1 rounded-xl border border-stone-200 bg-white px-2 py-2 text-xs font-semibold text-stone-800 hover:bg-stone-50"
              >
                <Plus className="h-3.5 w-3.5" />
                Add Items
              </button>
              <button
                onClick={() => handleServiceRequest('call_waiter')}
                disabled={serviceBusy !== null}
                className="flex items-center justify-center gap-1 rounded-xl border border-blue-200 bg-blue-50 px-2 py-2 text-xs font-semibold text-blue-800 hover:bg-blue-100 disabled:opacity-60"
              >
                <Bell className="h-3.5 w-3.5" />
                {serviceBusy === 'call_waiter' ? 'Calling...' : 'Call Waiter'}
              </button>
              <button
                onClick={() => handleServiceRequest('request_bill')}
                disabled={serviceBusy !== null}
                className="flex items-center justify-center gap-1 rounded-xl border border-amber-200 bg-amber-50 px-2 py-2 text-xs font-semibold text-amber-900 hover:bg-amber-100 disabled:opacity-60"
              >
                <Receipt className="h-3.5 w-3.5" />
                {serviceBusy === 'request_bill' ? 'Sending...' : 'Request Bill'}
              </button>
            </div>
          </section>
        )}

        {/* Quick Waiter / Bill bar even before expanding tracker */}
        {activeOrders.length > 0 && !trackerOpen && (
          <div className="mb-4 flex items-center justify-between rounded-xl border border-emerald-200 bg-emerald-50 px-3.5 py-2.5 text-xs">
            <button
              onClick={() => setTrackerOpen(true)}
              className="flex items-center gap-1.5 font-semibold text-emerald-800"
            >
              <Sparkles className="h-4 w-4" />
              View Live Order Progress ({activeOrders.length})
            </button>
            <div className="flex gap-2">
              <button
                onClick={() => handleServiceRequest('call_waiter')}
                className="rounded-lg bg-white px-2.5 py-1 font-semibold text-stone-800 shadow-sm"
              >
                Call Waiter
              </button>
              <button
                onClick={() => handleServiceRequest('request_bill')}
                className="rounded-lg bg-amber-500 px-2.5 py-1 font-semibold text-white shadow-sm"
              >
                Bill
              </button>
            </div>
          </div>
        )}

        {/* Menu List */}
        {filteredItems.length === 0 ? (
          <div className="rounded-2xl border border-stone-200 bg-white p-10 text-center">
            <UtensilsCrossed className="mx-auto h-8 w-8 text-stone-300" />
            <p className="mt-2 text-sm font-medium text-stone-600">
              No dishes match your filter.
            </p>
          </div>
        ) : (
          <div className="space-y-3">
            {filteredItems.map((item) => {
              const qty = cart[item.id]?.quantity ?? 0;
              return (
                <div
                  key={item.id}
                  className={`flex gap-3.5 rounded-2xl border bg-white p-3.5 shadow-sm transition ${
                    !item.is_available
                      ? 'border-stone-200 opacity-65'
                      : 'border-stone-200'
                  }`}
                >
                  <div className="relative h-24 w-24 shrink-0 overflow-hidden rounded-xl bg-stone-100">
                    {item.image_url ? (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img
                        src={item.image_url}
                        alt={item.name}
                        className="h-full w-full object-cover"
                      />
                    ) : (
                      <div className="flex h-full w-full items-center justify-center text-stone-300">
                        <UtensilsCrossed className="h-7 w-7" />
                      </div>
                    )}
                    {!item.is_available && (
                      <span className="absolute inset-x-0 bottom-0 bg-stone-900/80 py-0.5 text-center text-[10px] font-bold uppercase text-white">
                        Out of Stock
                      </span>
                    )}
                  </div>

                  <div className="flex min-w-0 flex-1 flex-col justify-between">
                    <div>
                      <div className="flex items-start justify-between gap-2">
                        <div className="flex items-center gap-1.5">
                          <VegIndicator isVeg={item.is_veg} />
                          <h3 className="truncate text-sm font-bold text-stone-900">
                            {item.name}
                          </h3>
                        </div>
                        <span className="inline-flex shrink-0 items-center gap-1 rounded-full bg-stone-100 px-2 py-0.5 text-[11px] font-medium text-stone-600">
                          <Clock className="h-3 w-3" />
                          {item.prep_time_mins}m
                        </span>
                      </div>
                      {item.description && (
                        <p className="mt-1 line-clamp-2 text-xs text-stone-500">
                          {item.description}
                        </p>
                      )}
                    </div>

                    <div className="mt-2.5 flex items-center justify-between">
                      <span className="text-base font-bold text-stone-900">
                        {formatCurrency(item.price, currency)}
                      </span>

                      {!item.is_available ? (
                        <span className="rounded-xl bg-stone-100 px-3 py-1.5 text-xs font-semibold text-stone-400">
                          Unavailable
                        </span>
                      ) : qty === 0 ? (
                        <button
                          onClick={() => updateCartQty(item, 1)}
                          className="inline-flex items-center gap-1 rounded-xl border border-orange-200 bg-orange-50 px-3.5 py-1.5 text-xs font-bold text-orange-700 transition hover:bg-orange-600 hover:text-white"
                        >
                          Add
                          <Plus className="h-3.5 w-3.5" />
                        </button>
                      ) : (
                        <div className="inline-flex items-center gap-2 rounded-xl bg-orange-600 px-2 py-1 text-white shadow-sm">
                          <button
                            onClick={() => updateCartQty(item, -1)}
                            aria-label="Decrease quantity"
                            className="rounded-lg p-1 hover:bg-orange-700"
                          >
                            <Minus className="h-3.5 w-3.5" />
                          </button>
                          <span className="min-w-[18px] text-center text-xs font-bold">
                            {qty}
                          </span>
                          <button
                            onClick={() => updateCartQty(item, 1)}
                            aria-label="Increase quantity"
                            className="rounded-lg p-1 hover:bg-orange-700"
                          >
                            <Plus className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      )}
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Sticky Bottom Cart Bar */}
      {totalCartCount > 0 && !cartOpen && (
        <div className="fixed inset-x-0 bottom-0 z-30 border-t border-stone-200 bg-white/95 p-3 backdrop-blur">
          <div className="mx-auto max-w-xl">
            <button
              onClick={() => setCartOpen(true)}
              className="flex w-full items-center justify-between rounded-2xl bg-orange-600 px-5 py-3.5 text-white shadow-lg transition hover:bg-orange-700"
            >
              <div className="flex items-center gap-2.5">
                <ShoppingBag className="h-5 w-5" />
                <span className="text-sm font-bold">
                  {totalCartCount} {totalCartCount === 1 ? 'Item' : 'Items'} |{' '}
                  {formatCurrency(cartSubtotal, currency)}
                </span>
              </div>
              <span className="inline-flex items-center gap-1 text-sm font-bold">
                View Cart
                <ArrowRight className="h-4 w-4" />
              </span>
            </button>
          </div>
        </div>
      )}

      {/* Cart & Checkout Drawer */}
      {cartOpen && (
        <div className="fixed inset-0 z-40 flex items-end justify-center bg-black/50 sm:items-center">
          <div className="max-h-[90vh] w-full max-w-xl overflow-y-auto rounded-t-3xl bg-white p-5 shadow-2xl sm:rounded-3xl">
            <div className="flex items-center justify-between border-b border-stone-100 pb-3">
              <div>
                <h2 className="text-lg font-bold text-stone-900">Your Cart</h2>
                <p className="text-xs text-stone-500">
                  Table #{table.table_number} &bull; {restaurant.name}
                </p>
              </div>
              <button
                onClick={() => setCartOpen(false)}
                className="rounded-full bg-stone-100 p-2 text-stone-600 hover:bg-stone-200"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            {orderError && (
              <div className="mt-4 flex items-start gap-2 rounded-xl border border-red-200 bg-red-50 p-3 text-xs text-red-700">
                <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
                <span>{orderError}</span>
              </div>
            )}

            <div className="mt-4 space-y-3">
              {cartEntries.map(({ item, quantity }) => {
                const isSoldOut =
                  !item.is_available || unavailableIds.includes(item.id);
                return (
                  <div
                    key={item.id}
                    className={`flex items-center justify-between rounded-xl border p-3 ${
                      isSoldOut
                        ? 'border-red-300 bg-red-50/70'
                        : 'border-stone-100 bg-stone-50'
                    }`}
                  >
                    <div className="min-w-0 pr-3">
                      <div className="flex items-center gap-1.5">
                        <VegIndicator isVeg={item.is_veg} />
                        <p className="truncate text-sm font-semibold text-stone-900">
                          {item.name}
                        </p>
                      </div>
                      <p className="mt-0.5 text-xs text-stone-500">
                        {formatCurrency(item.price, currency)} each
                      </p>
                      {isSoldOut && (
                        <p className="mt-1 text-[11px] font-bold text-red-600">
                          Sold out — please remove this item
                        </p>
                      )}
                    </div>

                    <div className="flex items-center gap-3">
                      <div className="inline-flex items-center gap-2 rounded-xl border border-stone-200 bg-white px-2 py-1">
                        <button
                          onClick={() => updateCartQty(item, -1)}
                          className="p-0.5 text-stone-700"
                        >
                          <Minus className="h-3.5 w-3.5" />
                        </button>
                        <span className="min-w-[16px] text-center text-xs font-bold">
                          {quantity}
                        </span>
                        <button
                          onClick={() => updateCartQty(item, 1)}
                          disabled={isSoldOut}
                          className="p-0.5 text-stone-700 disabled:opacity-40"
                        >
                          <Plus className="h-3.5 w-3.5" />
                        </button>
                      </div>
                      <span className="w-16 text-right text-sm font-bold text-stone-900">
                        {formatCurrency(item.price * quantity, currency)}
                      </span>
                    </div>
                  </div>
                );
              })}
            </div>

            {/* Cooking Instructions */}
            <div className="mt-4">
              <label className="mb-1.5 block text-xs font-semibold text-stone-700">
                Cooking Instructions (Optional)
              </label>
              <textarea
                rows={2}
                value={cookingNotes}
                onChange={(e) => setCookingNotes(e.target.value)}
                placeholder="e.g., Less spicy, no onion, serve starters first..."
                className="w-full rounded-xl border border-stone-200 bg-stone-50 px-3 py-2 text-sm outline-none focus:border-orange-400 focus:bg-white"
              />
            </div>

            {/* Optional 4-digit Daily PIN */}
            {restaurant.requires_pin && (
              <div className="mt-3">
                <label className="mb-1 block text-xs font-semibold text-stone-700">
                  4-Digit Daily Table PIN
                </label>
                <input
                  type="password"
                  maxLength={4}
                  inputMode="numeric"
                  value={dailyPin}
                  onChange={(e) => setDailyPin(e.target.value)}
                  placeholder="Ask your waiter for today's 4-digit PIN"
                  className="w-full rounded-xl border border-stone-200 bg-stone-50 px-3 py-2 text-sm outline-none focus:border-orange-400 focus:bg-white"
                />
              </div>
            )}

            {/* Totals Breakdown */}
            <div className="mt-4 space-y-1.5 rounded-2xl border border-stone-200 bg-stone-50 p-4 text-sm">
              <div className="flex justify-between text-stone-600">
                <span>Subtotal</span>
                <span>{formatCurrency(cartSubtotal, currency)}</span>
              </div>
              <div className="flex justify-between text-stone-600">
                <span>GST / Tax ({taxPercent}%)</span>
                <span>{formatCurrency(cartTax, currency)}</span>
              </div>
              <div className="flex justify-between border-t border-stone-200 pt-2 text-base font-bold text-stone-900">
                <span>Total</span>
                <span>{formatCurrency(cartTotal, currency)}</span>
              </div>
            </div>

            {/* Place Order Button (Edge Case 1 Double-Tap Protected) */}
            <button
              onClick={handlePlaceOrder}
              disabled={placingOrder || cartEntries.length === 0}
              className="mt-4 flex w-full items-center justify-center gap-2 rounded-2xl bg-orange-600 py-3.5 text-sm font-bold text-white shadow-lg transition hover:bg-orange-700 disabled:cursor-not-allowed disabled:opacity-60"
            >
              {placingOrder ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" />
                  Sending to Kitchen...
                </>
              ) : (
                <>
                  <CheckCircle2 className="h-4 w-4" />
                  Place Order &bull; {formatCurrency(cartTotal, currency)}
                </>
              )}
            </button>
          </div>
        </div>
      )}
    </div>
  );
}

export default function CustomerMenuPage() {
  return (
    <Suspense
      fallback={
        <div className="flex min-h-screen items-center justify-center bg-stone-50">
          <Loader2 className="h-8 w-8 animate-spin text-orange-600" />
        </div>
      }
    >
      <MenuPortalContent />
    </Suspense>
  );
}
