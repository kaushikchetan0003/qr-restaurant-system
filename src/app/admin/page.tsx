'use client';

import { useCallback, useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import { createClient, isSupabaseConfigured } from '@/lib/supabase/client';
import { formatCurrency } from '@/lib/format';
import { QrCard } from '@/components/admin/QrCard';
import type {
  Category,
  MenuItem,
  Order,
  Restaurant,
  RestaurantTable,
  StaffRole,
  StaffUser,
} from '@/types/database';
import {
  LayoutDashboard,
  UtensilsCrossed,
  QrCode,
  Users,
  History,
  Settings,
  LogOut,
  Loader2,
  Plus,
  Pencil,
  Trash2,
  Upload,
  CheckCircle2,
  X,
  ExternalLink,
} from 'lucide-react';

type AdminTab = 'menu' | 'tables' | 'staff' | 'orders' | 'settings';

interface Kpis {
  todayOrders: number;
  activeTables: number;
  totalTables: number;
  todayRevenue: number;
  avgPrepMins: number;
}

export default function AdminDashboardPage() {
  const router = useRouter();
  const [loading, setLoading] = useState(true);
  const [authError, setAuthError] = useState<string | null>(null);
  const [tab, setTab] = useState<AdminTab>('menu');

  const [restaurant, setRestaurant] = useState<Restaurant | null>(null);
  const [kpis, setKpis] = useState<Kpis>({
    todayOrders: 0,
    activeTables: 0,
    totalTables: 0,
    todayRevenue: 0,
    avgPrepMins: 0,
  });

  const [categories, setCategories] = useState<Category[]>([]);
  const [menuItems, setMenuItems] = useState<MenuItem[]>([]);
  const [tables, setTables] = useState<RestaurantTable[]>([]);
  const [staffUsers, setStaffUsers] = useState<StaffUser[]>([]);
  const [orders, setOrders] = useState<Order[]>([]);

  // Order history filters
  const [filterDate, setFilterDate] = useState('');
  const [filterTable, setFilterTable] = useState('ALL');

  // Menu modal state
  const [dishModalOpen, setDishModalOpen] = useState(false);
  const [editingDish, setEditingDish] = useState<MenuItem | null>(null);
  const [dishForm, setDishForm] = useState({
    name: '',
    category_id: '',
    description: '',
    price: '',
    is_veg: true,
    is_available: true,
    prep_time_mins: '15',
    image_url: '',
  });
  const [uploadingImg, setUploadingImg] = useState(false);
  const [newCategoryName, setNewCategoryName] = useState('');

  // Table add state
  const [newTableNum, setNewTableNum] = useState('');
  const [newTableCap, setNewTableCap] = useState('4');

  // Staff add state
  const [staffForm, setStaffForm] = useState({
    full_name: '',
    email: '',
    password: '',
    role: 'waiter' as StaffRole,
  });

  // Settings form
  const [settingsForm, setSettingsForm] = useState({
    name: '',
    address: '',
    phone: '',
    tax_percent: '5',
    currency: 'INR',
    daily_pin: '',
  });

  const [banner, setBanner] = useState<{ type: 'ok' | 'err'; text: string } | null>(
    null
  );
  const [baseUrl, setBaseUrl] = useState(
    process.env.NEXT_PUBLIC_APP_URL || 'http://localhost:3000'
  );

  useEffect(() => {
    if (typeof window !== 'undefined') {
      setBaseUrl(window.location.origin);
    }
  }, []);

  const notify = useCallback((text: string, type: 'ok' | 'err' = 'ok') => {
    setBanner({ type, text });
    setTimeout(() => setBanner(null), 3500);
  }, []);

  const fetchOrdersData = useCallback(
    async (dateVal = filterDate, tableVal = filterTable) => {
      const params = new URLSearchParams();
      if (dateVal) params.set('date', dateVal);
      if (tableVal) params.set('table', tableVal);

      const res = await fetch(`/api/admin/orders?${params.toString()}`, {
        cache: 'no-store',
      });
      if (res.ok) {
        const data = await res.json();
        setOrders(data.orders || []);
        if (data.kpis) setKpis(data.kpis);
      }
    },
    [filterDate, filterTable]
  );

  const loadAll = useCallback(async () => {
    setLoading(true);
    try {
      const meRes = await fetch('/api/staff/me', { cache: 'no-store' });
      if (meRes.status === 401 || meRes.status === 403) {
        const d = await meRes.json().catch(() => ({}));
        setAuthError(d.error || 'Admin login required.');
        setLoading(false);
        return;
      }
      const meData = await meRes.json();
      if (!meRes.ok || meData.staff?.role !== 'admin') {
        setAuthError('Only Admin accounts can access /admin.');
        setLoading(false);
        return;
      }

      const [menuRes, tablesRes, staffRes, settingsRes] = await Promise.all([
        fetch('/api/admin/menu', { cache: 'no-store' }),
        fetch('/api/admin/tables', { cache: 'no-store' }),
        fetch('/api/admin/staff', { cache: 'no-store' }),
        fetch('/api/admin/settings', { cache: 'no-store' }),
      ]);

      const [menuData, tablesData, staffData, settingsData] = await Promise.all([
        menuRes.json(),
        tablesRes.json(),
        staffRes.json(),
        settingsRes.json(),
      ]);

      setCategories(menuData.categories || []);
      setMenuItems(menuData.menuItems || []);
      setTables(tablesData.tables || []);
      setStaffUsers(staffData.staffUsers || []);
      if (settingsData.restaurant) {
        const r = settingsData.restaurant as Restaurant;
        setRestaurant(r);
        setSettingsForm({
          name: r.name || '',
          address: r.address || '',
          phone: r.phone || '',
          tax_percent: String(r.tax_percent ?? 5),
          currency: r.currency || 'INR',
          daily_pin: r.daily_pin || '',
        });
      }

      await fetchOrdersData();
      setAuthError(null);
    } finally {
      setLoading(false);
    }
  }, [fetchOrdersData]);

  useEffect(() => {
    loadAll();
  }, [loadAll]);

  async function handleSignOut() {
    if (isSupabaseConfigured()) {
      await createClient().auth.signOut();
    }
    router.push('/login');
  }

  // ---- Menu Handlers ----
  function openNewDishModal() {
    setEditingDish(null);
    setDishForm({
      name: '',
      category_id: categories[0]?.id || '',
      description: '',
      price: '',
      is_veg: true,
      is_available: true,
      prep_time_mins: '15',
      image_url: '',
    });
    setDishModalOpen(true);
  }

  function openEditDishModal(item: MenuItem) {
    setEditingDish(item);
    setDishForm({
      name: item.name,
      category_id: item.category_id,
      description: item.description || '',
      price: String(item.price),
      is_veg: item.is_veg,
      is_available: item.is_available,
      prep_time_mins: String(item.prep_time_mins),
      image_url: item.image_url || '',
    });
    setDishModalOpen(true);
  }

  async function handleDishImageUpload(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploadingImg(true);
    try {
      const fd = new FormData();
      fd.append('file', file);
      const res = await fetch('/api/admin/upload', { method: 'POST', body: fd });
      const data = await res.json();
      if (res.ok && data.url) {
        setDishForm((prev) => ({ ...prev, image_url: data.url }));
        notify('Image uploaded to Supabase Storage!');
      } else {
        notify(data.error || 'Upload failed.', 'err');
      }
    } finally {
      setUploadingImg(false);
    }
  }

  async function handleSaveDish(e: React.FormEvent) {
    e.preventDefault();
    const method = editingDish ? 'PATCH' : 'POST';
    const payload = {
      ...(editingDish ? { id: editingDish.id } : {}),
      name: dishForm.name,
      category_id: dishForm.category_id,
      description: dishForm.description,
      price: Number(dishForm.price),
      is_veg: dishForm.is_veg,
      is_available: dishForm.is_available,
      prep_time_mins: Number(dishForm.prep_time_mins),
      image_url: dishForm.image_url,
    };

    const res = await fetch('/api/admin/menu', {
      method,
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
    const data = await res.json();
    if (!res.ok) {
      notify(data.error || 'Failed to save dish.', 'err');
      return;
    }

    if (editingDish) {
      setMenuItems((prev) =>
        prev.map((m) => (m.id === editingDish.id ? data.menuItem : m))
      );
      notify('Dish updated!');
    } else {
      setMenuItems((prev) => [...prev, data.menuItem]);
      notify('New dish added to menu!');
    }
    setDishModalOpen(false);
  }

  async function handleToggleStock(item: MenuItem) {
    const res = await fetch('/api/admin/menu', {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ id: item.id, is_available: !item.is_available }),
    });
    const data = await res.json();
    if (res.ok) {
      setMenuItems((prev) =>
        prev.map((m) => (m.id === item.id ? data.menuItem : m))
      );
      notify(
        `${item.name} marked ${!item.is_available ? 'In Stock' : 'Out of Stock'}`
      );
    }
  }

  async function handleDeleteDish(id: string) {
    const res = await fetch(`/api/admin/menu?id=${id}`, { method: 'DELETE' });
    if (res.ok) {
      setMenuItems((prev) => prev.filter((m) => m.id !== id));
      notify('Dish deleted.');
    }
  }

  async function handleAddCategory(e: React.FormEvent) {
    e.preventDefault();
    if (!newCategoryName.trim()) return;
    const res = await fetch('/api/admin/menu', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        kind: 'category',
        name: newCategoryName.trim(),
        sort_order: categories.length + 1,
      }),
    });
    const data = await res.json();
    if (res.ok && data.category) {
      setCategories((prev) => [...prev, data.category]);
      setNewCategoryName('');
      notify('Category added!');
    }
  }

  // ---- Table Handlers ----
  async function handleAddTable(e: React.FormEvent) {
    e.preventDefault();
    const res = await fetch('/api/admin/tables', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        table_number: newTableNum,
        capacity: Number(newTableCap),
      }),
    });
    const data = await res.json();
    if (!res.ok) {
      notify(data.error || 'Could not add table.', 'err');
      return;
    }
    setTables((prev) => [...prev, data.table]);
    setNewTableNum('');
    notify(`Table ${data.table.table_number} created!`);
  }

  async function handleRegenerateTableToken(id: string) {
    const res = await fetch('/api/admin/tables', {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ id, regenerate_token: true }),
    });
    const data = await res.json();
    if (res.ok) {
      setTables((prev) => prev.map((t) => (t.id === id ? data.table : t)));
      notify('QR security token regenerated.');
    }
  }

  async function handleDeleteTable(id: string) {
    const res = await fetch(`/api/admin/tables?id=${id}`, { method: 'DELETE' });
    if (res.ok) {
      setTables((prev) => prev.filter((t) => t.id !== id));
      notify('Table deleted.');
    }
  }

  async function handleResetTable(id: string) {
    const res = await fetch(`/api/admin/tables/${id}/reset`, { method: 'PATCH' });
    const data = await res.json();
    if (res.ok) {
      setTables((prev) => prev.map((t) => (t.id === id ? data.table : t)));
      fetchOrdersData();
      notify('Table settled and reset to Available.');
    }
  }

  // ---- Staff Handlers ----
  async function handleAddStaff(e: React.FormEvent) {
    e.preventDefault();
    const res = await fetch('/api/admin/staff', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(staffForm),
    });
    const data = await res.json();
    if (!res.ok) {
      notify(data.error || 'Failed to create staff account.', 'err');
      return;
    }
    setStaffUsers((prev) => [...prev, data.staffUser]);
    setStaffForm({ full_name: '', email: '', password: '', role: 'waiter' });
    notify(`Staff account created for ${data.staffUser.full_name}!`);
  }

  async function handleToggleStaffActive(member: StaffUser) {
    const res = await fetch('/api/admin/staff', {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ id: member.id, is_active: !member.is_active }),
    });
    const data = await res.json();
    if (!res.ok) {
      notify(data.error || 'Could not update staff.', 'err');
      return;
    }
    setStaffUsers((prev) =>
      prev.map((s) => (s.id === member.id ? data.staffUser : s))
    );
  }

  // ---- Order Payment Handler ----
  async function handleMarkPaid(orderId: string) {
    const res = await fetch('/api/admin/orders', {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ id: orderId, payment_status: 'paid' }),
    });
    const data = await res.json();
    if (res.ok) {
      setOrders((prev) => prev.map((o) => (o.id === orderId ? data.order : o)));
      notify('Order marked as Paid!');
    }
  }

  // ---- Settings Handler ----
  async function handleSaveSettings(e: React.FormEvent) {
    e.preventDefault();
    const res = await fetch('/api/admin/settings', {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        ...settingsForm,
        tax_percent: Number(settingsForm.tax_percent),
      }),
    });
    const data = await res.json();
    if (!res.ok) {
      notify(data.error || 'Failed to save settings.', 'err');
      return;
    }
    setRestaurant(data.restaurant);
    notify('Restaurant settings saved!');
  }

  if (loading) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-stone-50">
        <Loader2 className="h-8 w-8 animate-spin text-orange-600" />
      </div>
    );
  }

  if (authError) {
    return (
      <div className="flex min-h-screen flex-col items-center justify-center bg-stone-50 p-6 text-center">
        <LayoutDashboard className="h-12 w-12 text-orange-600" />
        <h1 className="mt-4 text-xl font-bold text-stone-900">
          Admin Dashboard Access
        </h1>
        <p className="mt-2 max-w-sm text-sm text-stone-600">{authError}</p>
        <Link
          href="/login"
          className="mt-6 rounded-xl bg-stone-900 px-6 py-2.5 text-sm font-semibold text-white hover:bg-stone-800"
        >
          Sign In as Admin
        </Link>
      </div>
    );
  }

  const currency = restaurant?.currency || 'INR';
  const categoryNameMap = new Map(categories.map((c) => [c.id, c.name]));

  return (
    <div className="min-h-screen bg-stone-100 pb-16">
      {banner && (
        <div
          className={`fixed right-5 top-5 z-50 flex items-center gap-2 rounded-xl px-4 py-3 text-sm font-semibold text-white shadow-lg ${
            banner.type === 'ok' ? 'bg-emerald-600' : 'bg-red-600'
          }`}
        >
          <CheckCircle2 className="h-4 w-4" />
          {banner.text}
        </div>
      )}

      {/* Top Navigation */}
      <header className="border-b border-stone-200 bg-white">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-4 px-4 py-4 sm:px-6">
          <div>
            <h1 className="text-xl font-bold text-stone-900">
              {restaurant?.name || 'Admin Dashboard'}
            </h1>
            <p className="text-xs text-stone-500">
              Restaurant Control Center &bull; Menu, QR Codes, Staff & History
            </p>
          </div>

          <div className="flex items-center gap-2">
            <Link
              href="/kitchen"
              className="inline-flex items-center gap-1 rounded-xl border border-stone-200 px-3 py-2 text-xs font-semibold text-stone-700 hover:bg-stone-50"
            >
              Kitchen <ExternalLink className="h-3 w-3" />
            </Link>
            <Link
              href="/waiter"
              className="inline-flex items-center gap-1 rounded-xl border border-stone-200 px-3 py-2 text-xs font-semibold text-stone-700 hover:bg-stone-50"
            >
              Waiter <ExternalLink className="h-3 w-3" />
            </Link>
            <button
              onClick={handleSignOut}
              className="inline-flex items-center gap-1.5 rounded-xl bg-stone-900 px-3.5 py-2 text-xs font-semibold text-white hover:bg-stone-800"
            >
              <LogOut className="h-3.5 w-3.5" />
              Sign Out
            </button>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-7xl px-4 pt-6 sm:px-6">
        {/* 4 Overview KPI Cards */}
        <section className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <div className="rounded-2xl border border-stone-200 bg-white p-5 shadow-sm">
            <p className="text-xs font-semibold uppercase tracking-wide text-stone-500">
              Today&apos;s Orders
            </p>
            <p className="mt-2 text-3xl font-black text-stone-900">
              {kpis.todayOrders}
            </p>
          </div>
          <div className="rounded-2xl border border-stone-200 bg-white p-5 shadow-sm">
            <p className="text-xs font-semibold uppercase tracking-wide text-stone-500">
              Active Tables
            </p>
            <p className="mt-2 text-3xl font-black text-blue-700">
              {kpis.activeTables}{' '}
              <span className="text-base font-semibold text-stone-400">
                / {kpis.totalTables}
              </span>
            </p>
          </div>
          <div className="rounded-2xl border border-stone-200 bg-white p-5 shadow-sm">
            <p className="text-xs font-semibold uppercase tracking-wide text-stone-500">
              Today&apos;s Revenue
            </p>
            <p className="mt-2 text-3xl font-black text-emerald-700">
              {formatCurrency(kpis.todayRevenue, currency)}
            </p>
          </div>
          <div className="rounded-2xl border border-stone-200 bg-white p-5 shadow-sm">
            <p className="text-xs font-semibold uppercase tracking-wide text-stone-500">
              Average Prep Time
            </p>
            <p className="mt-2 text-3xl font-black text-orange-600">
              {kpis.avgPrepMins} <span className="text-base font-semibold">min</span>
            </p>
          </div>
        </section>

        {/* Tabs */}
        <div className="mt-6 flex flex-wrap gap-2">
          {(
            [
              ['menu', 'Menu Manager', UtensilsCrossed],
              ['tables', 'Tables & QR Generator', QrCode],
              ['staff', 'Staff Manager', Users],
              ['orders', 'Order History', History],
              ['settings', 'Settings', Settings],
            ] as const
          ).map(([id, label, Icon]) => (
            <button
              key={id}
              onClick={() => setTab(id)}
              className={`inline-flex items-center gap-2 rounded-xl px-4 py-2.5 text-xs font-bold transition ${
                tab === id
                  ? 'bg-orange-600 text-white shadow-sm'
                  : 'border border-stone-200 bg-white text-stone-700 hover:bg-stone-50'
              }`}
            >
              <Icon className="h-4 w-4" />
              {label}
            </button>
          ))}
        </div>

        {/* TAB 1: MENU MANAGER */}
        {tab === 'menu' && (
          <section className="mt-6 space-y-5">
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-stone-200 bg-white p-4">
              <form onSubmit={handleAddCategory} className="flex items-center gap-2">
                <input
                  type="text"
                  value={newCategoryName}
                  onChange={(e) => setNewCategoryName(e.target.value)}
                  placeholder="New category (e.g. Combos)"
                  className="rounded-xl border border-stone-200 bg-stone-50 px-3 py-2 text-xs outline-none focus:border-orange-500"
                />
                <button
                  type="submit"
                  className="rounded-xl border border-stone-300 px-3 py-2 text-xs font-bold text-stone-700 hover:bg-stone-50"
                >
                  + Category
                </button>
              </form>

              <button
                onClick={openNewDishModal}
                className="inline-flex items-center gap-1.5 rounded-xl bg-orange-600 px-4 py-2 text-xs font-bold text-white hover:bg-orange-700"
              >
                <Plus className="h-4 w-4" />
                Add New Dish
              </button>
            </div>

            <div className="overflow-hidden rounded-2xl border border-stone-200 bg-white shadow-sm">
              <div className="overflow-x-auto">
                <table className="w-full text-left text-sm">
                  <thead className="border-b border-stone-200 bg-stone-50 text-xs font-bold uppercase text-stone-500">
                    <tr>
                      <th className="px-4 py-3">Dish</th>
                      <th className="px-4 py-3">Category</th>
                      <th className="px-4 py-3">Type</th>
                      <th className="px-4 py-3">Price</th>
                      <th className="px-4 py-3">Stock Status</th>
                      <th className="px-4 py-3 text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-stone-100">
                    {menuItems.map((item) => (
                      <tr key={item.id} className="hover:bg-stone-50/70">
                        <td className="px-4 py-3">
                          <div className="flex items-center gap-3">
                            {item.image_url ? (
                              // eslint-disable-next-line @next/next/no-img-element
                              <img
                                src={item.image_url}
                                alt={item.name}
                                className="h-10 w-10 rounded-lg object-cover"
                              />
                            ) : (
                              <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-stone-100 text-stone-400">
                                <UtensilsCrossed className="h-4 w-4" />
                              </div>
                            )}
                            <div>
                              <p className="font-bold text-stone-900">{item.name}</p>
                              <p className="text-xs text-stone-500">
                                {item.prep_time_mins} min prep
                              </p>
                            </div>
                          </div>
                        </td>
                        <td className="px-4 py-3 text-xs font-medium text-stone-600">
                          {categoryNameMap.get(item.category_id) || '—'}
                        </td>
                        <td className="px-4 py-3 text-xs">
                          <span
                            className={`rounded-full px-2 py-0.5 font-semibold ${
                              item.is_veg
                                ? 'bg-emerald-50 text-emerald-700'
                                : 'bg-red-50 text-red-700'
                            }`}
                          >
                            {item.is_veg ? 'Veg' : 'Non-Veg'}
                          </span>
                        </td>
                        <td className="px-4 py-3 font-bold text-stone-900">
                          {formatCurrency(item.price, currency)}
                        </td>
                        <td className="px-4 py-3">
                          <button
                            onClick={() => handleToggleStock(item)}
                            className={`rounded-full px-3 py-1 text-xs font-bold transition ${
                              item.is_available
                                ? 'bg-emerald-100 text-emerald-800 hover:bg-emerald-200'
                                : 'bg-red-100 text-red-700 hover:bg-red-200'
                            }`}
                          >
                            {item.is_available ? 'In Stock' : 'Out of Stock'}
                          </button>
                        </td>
                        <td className="px-4 py-3 text-right">
                          <button
                            onClick={() => openEditDishModal(item)}
                            className="mr-1 rounded-lg p-1.5 text-stone-600 hover:bg-stone-100"
                          >
                            <Pencil className="h-4 w-4" />
                          </button>
                          <button
                            onClick={() => handleDeleteDish(item.id)}
                            className="rounded-lg p-1.5 text-red-600 hover:bg-red-50"
                          >
                            <Trash2 className="h-4 w-4" />
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          </section>
        )}

        {/* TAB 2: TABLES & QR GENERATOR */}
        {tab === 'tables' && (
          <section className="mt-6 space-y-5">
            <form
              onSubmit={handleAddTable}
              className="flex flex-wrap items-end gap-3 rounded-2xl border border-stone-200 bg-white p-4"
            >
              <div>
                <label className="mb-1 block text-xs font-bold text-stone-600">
                  Table Number
                </label>
                <input
                  type="text"
                  required
                  value={newTableNum}
                  onChange={(e) => setNewTableNum(e.target.value)}
                  placeholder="e.g. T09"
                  className="rounded-xl border border-stone-200 bg-stone-50 px-3 py-2 text-sm outline-none focus:border-orange-500"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-bold text-stone-600">
                  Capacity
                </label>
                <input
                  type="number"
                  min={1}
                  max={20}
                  value={newTableCap}
                  onChange={(e) => setNewTableCap(e.target.value)}
                  className="w-24 rounded-xl border border-stone-200 bg-stone-50 px-3 py-2 text-sm outline-none focus:border-orange-500"
                />
              </div>
              <button
                type="submit"
                className="inline-flex items-center gap-1.5 rounded-xl bg-orange-600 px-4 py-2.5 text-xs font-bold text-white hover:bg-orange-700"
              >
                <Plus className="h-4 w-4" />
                Add Table & Generate QR
              </button>
            </form>

            <div className="grid gap-4 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4">
              {tables.map((t) => (
                <QrCard
                  key={t.id}
                  restaurantName={restaurant?.name || 'Restaurant'}
                  table={t}
                  baseUrl={baseUrl}
                  onRegenerate={handleRegenerateTableToken}
                  onDelete={handleDeleteTable}
                  onReset={handleResetTable}
                />
              ))}
            </div>
          </section>
        )}

        {/* TAB 3: STAFF MANAGER */}
        {tab === 'staff' && (
          <section className="mt-6 grid gap-6 lg:grid-cols-3">
            <form
              onSubmit={handleAddStaff}
              className="space-y-3 rounded-2xl border border-stone-200 bg-white p-5 shadow-sm lg:col-span-1"
            >
              <h2 className="text-base font-bold text-stone-900">
                Add Kitchen / Waiter Account
              </h2>
              <input
                type="text"
                required
                value={staffForm.full_name}
                onChange={(e) =>
                  setStaffForm((p) => ({ ...p, full_name: e.target.value }))
                }
                placeholder="Full Name (e.g. Ramesh Chef)"
                className="w-full rounded-xl border border-stone-200 bg-stone-50 px-3 py-2 text-sm"
              />
              <input
                type="email"
                required
                value={staffForm.email}
                onChange={(e) =>
                  setStaffForm((p) => ({ ...p, email: e.target.value }))
                }
                placeholder="Email (e.g. chef@spicegarden.in)"
                className="w-full rounded-xl border border-stone-200 bg-stone-50 px-3 py-2 text-sm"
              />
              <input
                type="password"
                required
                minLength={6}
                value={staffForm.password}
                onChange={(e) =>
                  setStaffForm((p) => ({ ...p, password: e.target.value }))
                }
                placeholder="Password / PIN (min 6 chars)"
                className="w-full rounded-xl border border-stone-200 bg-stone-50 px-3 py-2 text-sm"
              />
              <select
                value={staffForm.role}
                onChange={(e) =>
                  setStaffForm((p) => ({ ...p, role: e.target.value as StaffRole }))
                }
                className="w-full rounded-xl border border-stone-200 bg-stone-50 px-3 py-2 text-sm font-medium"
              >
                <option value="kitchen">Kitchen Staff (/kitchen)</option>
                <option value="waiter">Waiter (/waiter)</option>
                <option value="admin">Admin / Manager (/admin)</option>
              </select>
              <button
                type="submit"
                className="w-full rounded-xl bg-stone-900 py-2.5 text-xs font-bold text-white hover:bg-stone-800"
              >
                Create Staff Account
              </button>
            </form>

            <div className="overflow-hidden rounded-2xl border border-stone-200 bg-white shadow-sm lg:col-span-2">
              <table className="w-full text-left text-sm">
                <thead className="border-b border-stone-200 bg-stone-50 text-xs font-bold uppercase text-stone-500">
                  <tr>
                    <th className="px-4 py-3">Name</th>
                    <th className="px-4 py-3">Email</th>
                    <th className="px-4 py-3">Role</th>
                    <th className="px-4 py-3 text-right">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-stone-100">
                  {staffUsers.map((s) => (
                    <tr key={s.id}>
                      <td className="px-4 py-3 font-bold text-stone-900">
                        {s.full_name}
                      </td>
                      <td className="px-4 py-3 text-xs text-stone-600">{s.email}</td>
                      <td className="px-4 py-3">
                        <span className="rounded-full bg-stone-100 px-2.5 py-0.5 text-xs font-bold uppercase text-stone-700">
                          {s.role}
                        </span>
                      </td>
                      <td className="px-4 py-3 text-right">
                        <button
                          onClick={() => handleToggleStaffActive(s)}
                          className={`rounded-full px-3 py-1 text-xs font-bold ${
                            s.is_active
                              ? 'bg-emerald-100 text-emerald-800'
                              : 'bg-red-100 text-red-700'
                          }`}
                        >
                          {s.is_active ? 'Active' : 'Deactivated'}
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>
        )}

        {/* TAB 4: ORDER HISTORY */}
        {tab === 'orders' && (
          <section className="mt-6 space-y-4">
            <div className="flex flex-wrap items-center gap-3 rounded-2xl border border-stone-200 bg-white p-4">
              <input
                type="date"
                value={filterDate}
                onChange={(e) => {
                  setFilterDate(e.target.value);
                  fetchOrdersData(e.target.value, filterTable);
                }}
                className="rounded-xl border border-stone-200 bg-stone-50 px-3 py-2 text-xs"
              />
              <select
                value={filterTable}
                onChange={(e) => {
                  setFilterTable(e.target.value);
                  fetchOrdersData(filterDate, e.target.value);
                }}
                className="rounded-xl border border-stone-200 bg-stone-50 px-3 py-2 text-xs font-medium"
              >
                <option value="ALL">All Tables</option>
                {tables.map((t) => (
                  <option key={t.id} value={t.table_number}>
                    {t.table_number}
                  </option>
                ))}
              </select>
              {(filterDate || filterTable !== 'ALL') && (
                <button
                  onClick={() => {
                    setFilterDate('');
                    setFilterTable('ALL');
                    fetchOrdersData('', 'ALL');
                  }}
                  className="text-xs font-semibold text-orange-600 hover:underline"
                >
                  Clear Filters
                </button>
              )}
            </div>

            <div className="overflow-hidden rounded-2xl border border-stone-200 bg-white shadow-sm">
              <div className="overflow-x-auto">
                <table className="w-full text-left text-sm">
                  <thead className="border-b border-stone-200 bg-stone-50 text-xs font-bold uppercase text-stone-500">
                    <tr>
                      <th className="px-4 py-3">Order #</th>
                      <th className="px-4 py-3">Table</th>
                      <th className="px-4 py-3">Items</th>
                      <th className="px-4 py-3">Status</th>
                      <th className="px-4 py-3">Total</th>
                      <th className="px-4 py-3 text-right">Payment</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-stone-100">
                    {orders.map((ord) => (
                      <tr key={ord.id}>
                        <td className="px-4 py-3 font-bold text-stone-900">
                          #{ord.order_number}
                        </td>
                        <td className="px-4 py-3 font-semibold">{ord.table_number}</td>
                        <td className="px-4 py-3 text-xs text-stone-600">
                          {(ord.order_items || [])
                            .map((i) => `${i.quantity}x ${i.item_name}`)
                            .join(', ')}
                        </td>
                        <td className="px-4 py-3">
                          <span className="rounded-full bg-stone-100 px-2.5 py-0.5 text-xs font-bold uppercase text-stone-700">
                            {ord.status}
                          </span>
                        </td>
                        <td className="px-4 py-3 font-bold">
                          {formatCurrency(ord.total_amount, currency)}
                        </td>
                        <td className="px-4 py-3 text-right">
                          {ord.payment_status === 'paid' ? (
                            <span className="rounded-full bg-emerald-100 px-3 py-1 text-xs font-bold text-emerald-800">
                              Paid
                            </span>
                          ) : (
                            <button
                              onClick={() => handleMarkPaid(ord.id)}
                              className="rounded-xl bg-amber-500 px-3 py-1 text-xs font-bold text-white hover:bg-amber-600"
                            >
                              Mark Paid
                            </button>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          </section>
        )}

        {/* TAB 5: SETTINGS */}
        {tab === 'settings' && (
          <section className="mt-6 max-w-xl rounded-2xl border border-stone-200 bg-white p-6 shadow-sm">
            <h2 className="text-base font-bold text-stone-900">
              Restaurant & Tax Settings
            </h2>
            <form onSubmit={handleSaveSettings} className="mt-4 space-y-4">
              <div>
                <label className="mb-1 block text-xs font-bold text-stone-600">
                  Restaurant Name
                </label>
                <input
                  type="text"
                  required
                  value={settingsForm.name}
                  onChange={(e) =>
                    setSettingsForm((p) => ({ ...p, name: e.target.value }))
                  }
                  className="w-full rounded-xl border border-stone-200 bg-stone-50 px-3 py-2 text-sm"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-bold text-stone-600">
                  Address
                </label>
                <input
                  type="text"
                  value={settingsForm.address}
                  onChange={(e) =>
                    setSettingsForm((p) => ({ ...p, address: e.target.value }))
                  }
                  className="w-full rounded-xl border border-stone-200 bg-stone-50 px-3 py-2 text-sm"
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="mb-1 block text-xs font-bold text-stone-600">
                    GST / Tax (%)
                  </label>
                  <input
                    type="number"
                    step="0.5"
                    min="0"
                    value={settingsForm.tax_percent}
                    onChange={(e) =>
                      setSettingsForm((p) => ({ ...p, tax_percent: e.target.value }))
                    }
                    className="w-full rounded-xl border border-stone-200 bg-stone-50 px-3 py-2 text-sm"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-bold text-stone-600">
                    Currency Code
                  </label>
                  <select
                    value={settingsForm.currency}
                    onChange={(e) =>
                      setSettingsForm((p) => ({ ...p, currency: e.target.value }))
                    }
                    className="w-full rounded-xl border border-stone-200 bg-stone-50 px-3 py-2 text-sm"
                  >
                    <option value="INR">INR (₹)</option>
                    <option value="USD">USD ($)</option>
                    <option value="EUR">EUR (€)</option>
                    <option value="GBP">GBP (£)</option>
                  </select>
                </div>
              </div>
              <div>
                <label className="mb-1 block text-xs font-bold text-stone-600">
                  Optional 4-Digit Daily PIN (Prevents fake remote orders)
                </label>
                <input
                  type="text"
                  maxLength={4}
                  value={settingsForm.daily_pin}
                  onChange={(e) =>
                    setSettingsForm((p) => ({ ...p, daily_pin: e.target.value }))
                  }
                  placeholder="Leave empty to disable PIN requirement"
                  className="w-full rounded-xl border border-stone-200 bg-stone-50 px-3 py-2 text-sm"
                />
              </div>
              <button
                type="submit"
                className="rounded-xl bg-orange-600 px-5 py-2.5 text-xs font-bold text-white hover:bg-orange-700"
              >
                Save Settings
              </button>
            </form>
          </section>
        )}
      </main>

      {/* Add/Edit Dish Modal */}
      {dishModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <div className="max-h-[90vh] w-full max-w-lg overflow-y-auto rounded-2xl bg-white p-6 shadow-xl">
            <div className="flex items-center justify-between border-b border-stone-100 pb-3">
              <h2 className="text-lg font-bold text-stone-900">
                {editingDish ? 'Edit Dish' : 'Add New Dish'}
              </h2>
              <button
                onClick={() => setDishModalOpen(false)}
                className="rounded-full bg-stone-100 p-1.5 text-stone-600"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <form onSubmit={handleSaveDish} className="mt-4 space-y-3.5">
              <div>
                <label className="mb-1 block text-xs font-bold text-stone-600">
                  Dish Name
                </label>
                <input
                  type="text"
                  required
                  value={dishForm.name}
                  onChange={(e) =>
                    setDishForm((p) => ({ ...p, name: e.target.value }))
                  }
                  className="w-full rounded-xl border border-stone-200 bg-stone-50 px-3 py-2 text-sm"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="mb-1 block text-xs font-bold text-stone-600">
                    Category
                  </label>
                  <select
                    required
                    value={dishForm.category_id}
                    onChange={(e) =>
                      setDishForm((p) => ({ ...p, category_id: e.target.value }))
                    }
                    className="w-full rounded-xl border border-stone-200 bg-stone-50 px-3 py-2 text-sm"
                  >
                    {categories.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.name}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="mb-1 block text-xs font-bold text-stone-600">
                    Price ({currency})
                  </label>
                  <input
                    type="number"
                    step="0.01"
                    min="0"
                    required
                    value={dishForm.price}
                    onChange={(e) =>
                      setDishForm((p) => ({ ...p, price: e.target.value }))
                    }
                    className="w-full rounded-xl border border-stone-200 bg-stone-50 px-3 py-2 text-sm"
                  />
                </div>
              </div>

              <div>
                <label className="mb-1 block text-xs font-bold text-stone-600">
                  Short Description
                </label>
                <input
                  type="text"
                  value={dishForm.description}
                  onChange={(e) =>
                    setDishForm((p) => ({ ...p, description: e.target.value }))
                  }
                  className="w-full rounded-xl border border-stone-200 bg-stone-50 px-3 py-2 text-sm"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="mb-1 block text-xs font-bold text-stone-600">
                    Prep Time (mins)
                  </label>
                  <input
                    type="number"
                    min="1"
                    value={dishForm.prep_time_mins}
                    onChange={(e) =>
                      setDishForm((p) => ({
                        ...p,
                        prep_time_mins: e.target.value,
                      }))
                    }
                    className="w-full rounded-xl border border-stone-200 bg-stone-50 px-3 py-2 text-sm"
                  />
                </div>
                <div className="flex items-end gap-4 pb-2">
                  <label className="flex items-center gap-2 text-xs font-bold text-stone-700">
                    <input
                      type="checkbox"
                      checked={dishForm.is_veg}
                      onChange={(e) =>
                        setDishForm((p) => ({ ...p, is_veg: e.target.checked }))
                      }
                    />
                    Vegetarian
                  </label>
                  <label className="flex items-center gap-2 text-xs font-bold text-stone-700">
                    <input
                      type="checkbox"
                      checked={dishForm.is_available}
                      onChange={(e) =>
                        setDishForm((p) => ({
                          ...p,
                          is_available: e.target.checked,
                        }))
                      }
                    />
                    In Stock
                  </label>
                </div>
              </div>

              <div>
                <label className="mb-1 block text-xs font-bold text-stone-600">
                  Dish Image URL or Upload
                </label>
                <div className="flex gap-2">
                  <input
                    type="url"
                    value={dishForm.image_url}
                    onChange={(e) =>
                      setDishForm((p) => ({ ...p, image_url: e.target.value }))
                    }
                    placeholder="https://..."
                    className="flex-1 rounded-xl border border-stone-200 bg-stone-50 px-3 py-2 text-sm"
                  />
                  <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-xl border border-stone-300 bg-white px-3 py-2 text-xs font-bold text-stone-700 hover:bg-stone-50">
                    <Upload className="h-3.5 w-3.5" />
                    {uploadingImg ? 'Uploading...' : 'Upload'}
                    <input
                      type="file"
                      accept="image/*"
                      className="hidden"
                      onChange={handleDishImageUpload}
                    />
                  </label>
                </div>
              </div>

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setDishModalOpen(false)}
                  className="rounded-xl border border-stone-200 px-4 py-2 text-xs font-bold text-stone-600"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="rounded-xl bg-orange-600 px-5 py-2 text-xs font-bold text-white hover:bg-orange-700"
                >
                  Save Dish
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
