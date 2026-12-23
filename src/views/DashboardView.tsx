import { useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  Database,
  Loader2,
  Package,
  ScanBarcode,
  Truck,
} from 'lucide-react';
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  Legend,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import {
  ORDER_STATUS_META,
  type ClientBusiness,
  type Order,
  type OrderStatus,
  type Product,
  type WmsView,
} from '../types/wms';
import { loadSampleWorkspaceData } from '../services/wmsService';
import { useSettings } from '../contexts/SettingsContext';
import { LowStockBanner } from '../components/LowStockBanner';

interface DashboardViewProps {
  clients: ClientBusiness[];
  products: Product[];
  orders: Order[];
  onNavigate: (view: WmsView) => void;
  onOpenOrder: (order: Order) => void;
  onOpenImport: () => void;
  onToast: (msg: string, kind?: 'ok' | 'err') => void;
}

export function DashboardView({
  clients,
  products,
  orders,
  onNavigate,
  onOpenOrder,
  onOpenImport,
  onToast,
}: DashboardViewProps) {
  const { t, lang, formatMoney, convertAmount, currencySymbol, orderStatusLabel } = useSettings();
  const [seeding, setSeeding] = useState(false);
  const [trendMode, setTrendMode] = useState<'7d' | '14d' | 'hourly'>('7d');

  const toJsDate = (ts: unknown): Date | null => {
    if (!ts) return null;
    if (typeof (ts as { toDate?: () => Date }).toDate === 'function') {
      const d = (ts as { toDate: () => Date }).toDate();
      return Number.isNaN(d.getTime()) ? null : d;
    }
    if (ts instanceof Date) return Number.isNaN(ts.getTime()) ? null : ts;
    const d = new Date(ts as string | number);
    return Number.isNaN(d.getTime()) ? null : d;
  };

  const stats = useMemo(() => {
    const activeOrders = orders.filter((o) => o.status !== 'cancelled');
    const toPick = activeOrders.filter((o) => o.status === 'new' || o.status === 'picking').length;
    const toPack = activeOrders.filter((o) => o.status === 'picking_done').length;
    const readyToShip = activeOrders.filter(
      (o) => o.status === 'packed' || o.status === 'ready_to_ship'
    ).length;
    const shipped = activeOrders.filter((o) => o.status === 'shipped').length;
    const lowStock = products.filter((p) => p.active && p.stockQty <= p.lowStockThreshold);
    const totalUnitsInStock = products.reduce((s, p) => s + p.stockQty, 0);
    const totalRevenue = activeOrders
      .filter((o) => ['packed', 'ready_to_ship', 'shipped'].includes(o.status))
      .reduce((s, o) => s + o.totalPackFee, 0);

    return {
      toPick,
      toPack,
      readyToShip,
      shipped,
      lowStock,
      totalUnitsInStock,
      totalRevenue,
    };
  }, [orders, products]);

  const statusChartData = useMemo(() => {
    const keys: OrderStatus[] = ['new', 'picking', 'picking_done', 'ready_to_ship', 'shipped'];
    return keys.map((k) => ({
      status: orderStatusLabel(k),
      porosi: orders.filter((o) => o.status === k).length,
    }));
  }, [orders, orderStatusLabel]);

  const clientChartData = useMemo(() => {
    return clients.slice(0, 6).map((c) => {
      const cOrders = orders.filter((o) => o.clientId === c.id && o.status !== 'cancelled');
      const revEur = cOrders
        .filter((o) => ['packed', 'ready_to_ship', 'shipped'].includes(o.status))
        .reduce((s, o) => s + o.totalPackFee, 0);
      return {
        emri: c.name.length > 14 ? `${c.name.slice(0, 14)}…` : c.name,
        teArdhuraEur: revEur,
        teArdhura: Number(convertAmount(revEur).toFixed(2)),
      };
    });
  }, [clients, orders, convertAmount]);

  const pendingQueue = useMemo(() => {
    return orders
      .filter((o) => ['new', 'picking', 'picking_done', 'ready_to_ship'].includes(o.status))
      .slice(0, 6);
  }, [orders]);

  const dailyTrend = useMemo(() => {
    const days = trendMode === '14d' ? 14 : 7;
    const locale = lang === 'mk' ? 'mk-MK' : 'sq-AL';
    const dayKey = (d: Date) =>
      `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

    const today = new Date();
    today.setHours(0, 0, 0, 0);

    const buckets: { key: string; label: string; created: number; shipped: number }[] = [];
    const map = new Map<string, { key: string; label: string; created: number; shipped: number }>();

    for (let i = days - 1; i >= 0; i--) {
      const d = new Date(today);
      d.setDate(today.getDate() - i);
      const key = dayKey(d);
      const label = new Intl.DateTimeFormat(locale, { day: '2-digit', month: 'short' }).format(d);
      const entry = { key, label, created: 0, shipped: 0 };
      buckets.push(entry);
      map.set(key, entry);
    }

    for (const o of orders) {
      if (o.status === 'cancelled') continue;
      const createdDate = toJsDate(o.createdAt);
      if (createdDate) {
        const b = map.get(dayKey(createdDate));
        if (b) b.created += 1;
      }
      const shippedDate = toJsDate(o.shippedAt);
      if (shippedDate) {
        const b = map.get(dayKey(shippedDate));
        if (b) b.shipped += 1;
      }
    }

    const totalVolume = buckets.reduce((s, b) => s + b.created + b.shipped, 0);
    const peakBucket = buckets.reduce(
      (best, cur) =>
        cur.created + cur.shipped > best.created + best.shipped ? cur : best,
      buckets[0]
    );

    return {
      data: buckets,
      hasData: totalVolume > 0,
      peakLabel:
        peakBucket && peakBucket.created + peakBucket.shipped > 0 ? peakBucket.label : '—',
      peakCount: peakBucket ? peakBucket.created + peakBucket.shipped : 0,
    };
  }, [orders, trendMode, lang]);

  const hourlyTrend = useMemo(() => {
    const buckets = Array.from({ length: 24 }, (_, hour) => ({
      key: String(hour),
      label: `${String(hour).padStart(2, '0')}:00`,
      created: 0,
      shipped: 0,
    }));

    for (const o of orders) {
      if (o.status === 'cancelled') continue;
      const createdDate = toJsDate(o.createdAt);
      if (createdDate) {
        buckets[createdDate.getHours()].created += 1;
      }
      const shippedDate = toJsDate(o.shippedAt);
      if (shippedDate) {
        buckets[shippedDate.getHours()].shipped += 1;
      }
    }

    const totalVolume = buckets.reduce((s, b) => s + b.created + b.shipped, 0);
    const peakBucket = buckets.reduce(
      (best, cur) =>
        cur.created + cur.shipped > best.created + best.shipped ? cur : best,
      buckets[0]
    );

    return {
      data: buckets,
      hasData: totalVolume > 0,
      peakLabel:
        peakBucket && peakBucket.created + peakBucket.shipped > 0 ? peakBucket.label : '—',
      peakCount: peakBucket ? peakBucket.created + peakBucket.shipped : 0,
    };
  }, [orders]);

  const courierPerf = useMemo(() => {
    const map = new Map<string, { courier: string; shipped: number; inProgress: number; total: number }>();
    for (const o of orders) {
      if (o.status === 'cancelled') continue;
      const name = (o.courier || '—').trim();
      const entry = map.get(name) || { courier: name, shipped: 0, inProgress: 0, total: 0 };
      if (o.status === 'shipped') {
        entry.shipped += 1;
      } else {
        entry.inProgress += 1;
      }
      entry.total += 1;
      map.set(name, entry);
    }
    const rows = Array.from(map.values())
      .sort((a, b) => b.total - a.total)
      .slice(0, 6);
    const totalAll = rows.reduce((s, r) => s + r.total, 0);
    const shippedAll = rows.reduce((s, r) => s + r.shipped, 0);
    const ratePct = totalAll > 0 ? Math.round((shippedAll / totalAll) * 100) : 0;
    return { rows, totalAll, shippedAll, ratePct };
  }, [orders]);

  const activeTrend = trendMode === 'hourly' ? hourlyTrend : dailyTrend;

  const handleSeed = async () => {
    setSeeding(true);
    try {
      await loadSampleWorkspaceData();
      onToast(
        lang === 'mk'
          ? 'Вчитани се 3 клиенти, 6 производи и 3 пример нарачки.'
          : 'U ngarkuan 3 klientë, 6 produkte dhe 3 porosi shembull.'
      );
    } catch {
      onToast(
        lang === 'mk' ? 'Вчитувањето не успеа.' : 'Ngarkimi i të dhënave dështoi.',
        'err'
      );
    } finally {
      setSeeding(false);
    }
  };

  if (clients.length === 0 && orders.length === 0 && products.length === 0) {
    return (
      <div className="mx-auto max-w-2xl py-16 text-center">
        <div className="mx-auto mb-5 flex h-14 w-14 items-center justify-center rounded-xl bg-blue-50 text-blue-700">
          <Package className="h-7 w-7" />
        </div>
        <h2 className="text-2xl font-semibold text-slate-900">{t('dash_welcome')}</h2>
        <p className="mx-auto mt-2 max-w-lg text-sm leading-relaxed text-slate-600">
          {t('dash_empty_desc')}
        </p>
        <div className="mt-8 flex flex-wrap items-center justify-center gap-3">
          <button
            type="button"
            disabled={seeding}
            onClick={handleSeed}
            className="inline-flex items-center gap-2 rounded-lg bg-blue-700 px-5 py-2.5 text-sm font-medium text-white hover:bg-blue-800 disabled:opacity-60 whitespace-nowrap"
          >
            {seeding ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : (
              <Database className="h-4 w-4" />
            )}
            {t('dash_load_demo')}
          </button>
          <button
            type="button"
            onClick={() => onNavigate('clients')}
            className="inline-flex items-center gap-2 rounded-lg border border-slate-200 bg-white px-5 py-2.5 text-sm font-medium text-slate-800 hover:bg-slate-50 whitespace-nowrap"
          >
            {t('dash_add_first_client')}
            <ArrowRight className="h-4 w-4" />
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <LowStockBanner
        products={stats.lowStock}
        actionLabel={t('low_banner_view_inv')}
        onAction={() => onNavigate('inventory')}
      />

      <div className="grid grid-cols-2 gap-4 lg:grid-cols-5">
        <button
          type="button"
          onClick={() => onNavigate('picking')}
          className="rounded-xl border border-slate-200 bg-white p-5 text-left transition-colors hover:border-blue-300"
        >
          <div className="text-xs font-medium text-slate-500">{t('dash_kpi_pick')}</div>
          <div className="mt-2 font-mono text-2xl font-semibold text-slate-900 tabular-nums">
            {stats.toPick}
          </div>
          <div className="mt-1 text-xs text-blue-700">{t('dash_kpi_pick_sub')}</div>
        </button>

        <button
          type="button"
          onClick={() => onNavigate('packing')}
          className="rounded-xl border border-slate-200 bg-white p-5 text-left transition-colors hover:border-blue-300"
        >
          <div className="text-xs font-medium text-slate-500">{t('dash_kpi_pack')}</div>
          <div className="mt-2 font-mono text-2xl font-semibold text-slate-900 tabular-nums">
            {stats.toPack}
          </div>
          <div className="mt-1 text-xs text-indigo-700">{t('dash_kpi_pack_sub')}</div>
        </button>

        <button
          type="button"
          onClick={() => onNavigate('shipping')}
          className="rounded-xl border border-slate-200 bg-white p-5 text-left transition-colors hover:border-blue-300"
        >
          <div className="text-xs font-medium text-slate-500">{t('dash_kpi_ship')}</div>
          <div className="mt-2 font-mono text-2xl font-semibold text-slate-900 tabular-nums">
            {stats.readyToShip}
          </div>
          <div className="mt-1 text-xs text-slate-500">
            {stats.shipped} {t('dash_shipped_count')}
          </div>
        </button>

        <button
          type="button"
          onClick={() => onNavigate('inventory')}
          className="rounded-xl border border-slate-200 bg-white p-5 text-left transition-colors hover:border-amber-300"
        >
          <div className="text-xs font-medium text-slate-500">{t('dash_kpi_low')}</div>
          <div
            className={`mt-2 font-mono text-2xl font-semibold tabular-nums ${
              stats.lowStock.length > 0 ? 'text-amber-700' : 'text-slate-900'
            }`}
          >
            {stats.lowStock.length}
          </div>
          <div className="mt-1 font-mono text-xs text-slate-500 tabular-nums">
            {stats.totalUnitsInStock} {t('dash_total_units')}
          </div>
        </button>

        <button
          type="button"
          onClick={() => onNavigate('billing')}
          className="col-span-2 rounded-xl border border-slate-200 bg-white p-5 text-left transition-colors hover:border-blue-300 lg:col-span-1"
        >
          <div className="text-xs font-medium text-slate-500">{t('dash_kpi_rev')}</div>
          <div className="mt-2 font-mono text-2xl font-semibold text-slate-900 tabular-nums">
            {formatMoney(stats.totalRevenue)}
          </div>
          <div className="mt-1 text-xs text-slate-500">
            {clients.length} {t('dash_active_clients')}
          </div>
        </button>
      </div>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        <div className="rounded-xl border border-slate-200 bg-white p-6 lg:col-span-7">
          <div className="mb-4 flex items-center justify-between">
            <div>
              <h2 className="text-sm font-semibold text-slate-900">{t('dash_chart_status')}</h2>
              <p className="text-xs text-slate-500">{t('dash_chart_status_sub')}</p>
            </div>
            <button
              type="button"
              onClick={onOpenImport}
              className="text-xs font-medium text-blue-700 hover:text-blue-800 whitespace-nowrap"
            >
              + {t('import_order_btn')}
            </button>
          </div>
          <div className="h-60 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={statusChartData} margin={{ top: 8, right: 8, left: -20, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#e2e8f0" />
                <XAxis dataKey="status" tick={{ fill: '#64748b', fontSize: 11 }} axisLine={false} tickLine={false} />
                <YAxis allowDecimals={false} tick={{ fill: '#64748b', fontSize: 12 }} axisLine={false} tickLine={false} />
                <Tooltip
                  cursor={{ fill: '#f1f5f9' }}
                  contentStyle={{ borderRadius: '8px', border: '1px solid #e2e8f0', fontSize: '12px' }}
                />
                <Bar dataKey="porosi" name={t('orders_word')} fill="#1d4ed8" radius={[6, 6, 0, 0]} maxBarSize={48} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-6 lg:col-span-5">
          <div className="mb-4 flex items-center justify-between">
            <div>
              <h2 className="text-sm font-semibold text-slate-900">{t('dash_chart_client')}</h2>
              <p className="text-xs text-slate-500">
                {t('dash_chart_client_sub')} ({currencySymbol})
              </p>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('billing')}
              className="text-xs font-medium text-blue-700 hover:text-blue-800 whitespace-nowrap"
            >
              {t('nav_billing')} →
            </button>
          </div>
          <div className="h-60 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={clientChartData} margin={{ top: 8, right: 8, left: -4, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#e2e8f0" />
                <XAxis dataKey="emri" tick={{ fill: '#64748b', fontSize: 11 }} axisLine={false} tickLine={false} />
                <YAxis tick={{ fill: '#64748b', fontSize: 11 }} axisLine={false} tickLine={false} />
                <Tooltip
                  formatter={(v) => `${Number(v ?? 0).toLocaleString()} ${currencySymbol}`}
                  cursor={{ fill: '#f1f5f9' }}
                  contentStyle={{ borderRadius: '8px', border: '1px solid #e2e8f0', fontSize: '12px' }}
                />
                <Bar dataKey="teArdhura" name={`${t('cli_service')} (${currencySymbol})`} fill="#0f172a" radius={[6, 6, 0, 0]} maxBarSize={44} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>
      </div>

      {/* Daily Order Volume / Peak Shipping Hours & Courier Performance */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        <div className="rounded-xl border border-slate-200 bg-white p-6 lg:col-span-7">
          <div className="mb-4 flex flex-wrap items-start justify-between gap-3">
            <div>
              <h2 className="text-sm font-semibold text-slate-900">{t('dash_trend_title')}</h2>
              <p className="text-xs text-slate-500">
                {trendMode === 'hourly' ? t('dash_trend_sub_hours') : t('dash_trend_sub_daily')}
                {activeTrend.hasData && (
                  <>
                    <span className="mx-1.5 text-slate-300">·</span>
                    <span className="font-medium text-slate-700">
                      {t('dash_trend_peak')}:{' '}
                      <span className="font-mono tabular-nums">{activeTrend.peakLabel}</span> (
                      <span className="font-mono tabular-nums">{activeTrend.peakCount}</span>)
                    </span>
                  </>
                )}
              </p>
            </div>
            <div className="inline-flex rounded-lg bg-slate-100 p-0.5 text-xs">
              {(['7d', '14d', 'hourly'] as const).map((m) => (
                <button
                  key={m}
                  type="button"
                  onClick={() => setTrendMode(m)}
                  className={`rounded-md px-2.5 py-1 font-medium transition-colors whitespace-nowrap ${
                    trendMode === m
                      ? 'bg-white text-slate-900 shadow-sm'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {m === '7d'
                    ? t('dash_trend_7d')
                    : m === '14d'
                      ? t('dash_trend_14d')
                      : t('dash_trend_hourly')}
                </button>
              ))}
            </div>
          </div>

          {!activeTrend.hasData ? (
            <div className="flex h-64 items-center justify-center rounded-lg border border-dashed border-slate-200 text-xs text-slate-500">
              {t('dash_trend_no_data')}
            </div>
          ) : (
            <div className="h-64 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <AreaChart
                  data={activeTrend.data}
                  margin={{ top: 8, right: 12, left: -20, bottom: 0 }}
                >
                  <defs>
                    <linearGradient id="dashCreatedGrad" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="5%" stopColor="#1d4ed8" stopOpacity={0.22} />
                      <stop offset="95%" stopColor="#1d4ed8" stopOpacity={0.02} />
                    </linearGradient>
                    <linearGradient id="dashShippedGrad" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="5%" stopColor="#059669" stopOpacity={0.22} />
                      <stop offset="95%" stopColor="#059669" stopOpacity={0.02} />
                    </linearGradient>
                  </defs>
                  <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#e2e8f0" />
                  <XAxis
                    dataKey="label"
                    tick={{ fill: '#64748b', fontSize: 11 }}
                    axisLine={false}
                    tickLine={false}
                    interval={trendMode === 'hourly' ? 3 : trendMode === '14d' ? 1 : 0}
                  />
                  <YAxis
                    allowDecimals={false}
                    tick={{ fill: '#64748b', fontSize: 11 }}
                    axisLine={false}
                    tickLine={false}
                  />
                  <Tooltip
                    contentStyle={{
                      borderRadius: '8px',
                      border: '1px solid #e2e8f0',
                      fontSize: '12px',
                    }}
                  />
                  <Legend wrapperStyle={{ fontSize: '12px', paddingTop: '6px' }} />
                  <Area
                    type="monotone"
                    dataKey="created"
                    name={t('dash_trend_created')}
                    stroke="#1d4ed8"
                    strokeWidth={2}
                    fill="url(#dashCreatedGrad)"
                    activeDot={{ r: 4 }}
                  />
                  <Area
                    type="monotone"
                    dataKey="shipped"
                    name={t('dash_trend_shipped')}
                    stroke="#059669"
                    strokeWidth={2}
                    fill="url(#dashShippedGrad)"
                    activeDot={{ r: 4 }}
                  />
                </AreaChart>
              </ResponsiveContainer>
            </div>
          )}
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-6 lg:col-span-5">
          <div className="mb-4 flex items-start justify-between gap-3">
            <div>
              <h2 className="text-sm font-semibold text-slate-900">
                {t('dash_courier_perf_title')}
              </h2>
              <p className="text-xs text-slate-500">
                {t('dash_courier_perf_sub')}
                {courierPerf.totalAll > 0 && (
                  <>
                    <span className="mx-1.5 text-slate-300">·</span>
                    <span className="font-mono font-semibold text-emerald-700 tabular-nums">
                      {courierPerf.ratePct}%
                    </span>{' '}
                    {t('dash_courier_rate').toLowerCase()}
                  </>
                )}
              </p>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('shipping')}
              className="text-xs font-medium text-blue-700 hover:text-blue-800 whitespace-nowrap"
            >
              {t('dash_couriers')} →
            </button>
          </div>

          {courierPerf.rows.length === 0 ? (
            <div className="flex h-64 items-center justify-center rounded-lg border border-dashed border-slate-200 text-xs text-slate-500">
              {t('dash_courier_empty')}
            </div>
          ) : (
            <div className="h-64 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart
                  data={courierPerf.rows}
                  layout="vertical"
                  margin={{ top: 4, right: 16, left: 4, bottom: 0 }}
                >
                  <CartesianGrid strokeDasharray="3 3" horizontal={false} stroke="#e2e8f0" />
                  <XAxis
                    type="number"
                    allowDecimals={false}
                    tick={{ fill: '#64748b', fontSize: 11 }}
                    axisLine={false}
                    tickLine={false}
                  />
                  <YAxis
                    type="category"
                    dataKey="courier"
                    width={106}
                    tick={{ fill: '#334155', fontSize: 11 }}
                    axisLine={false}
                    tickLine={false}
                  />
                  <Tooltip
                    cursor={{ fill: '#f1f5f9' }}
                    contentStyle={{
                      borderRadius: '8px',
                      border: '1px solid #e2e8f0',
                      fontSize: '12px',
                    }}
                  />
                  <Legend wrapperStyle={{ fontSize: '12px', paddingTop: '6px' }} />
                  <Bar
                    dataKey="shipped"
                    stackId="a"
                    name={t('dash_courier_shipped')}
                    fill="#059669"
                    radius={[0, 0, 0, 0]}
                    maxBarSize={22}
                  />
                  <Bar
                    dataKey="inProgress"
                    stackId="a"
                    name={t('dash_courier_in_progress')}
                    fill="#1d4ed8"
                    radius={[0, 6, 6, 0]}
                    maxBarSize={22}
                  />
                </BarChart>
              </ResponsiveContainer>
            </div>
          )}
        </div>
      </div>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        <div className="rounded-xl border border-slate-200 bg-white lg:col-span-8">
          <div className="flex items-center justify-between border-b border-slate-200 px-6 py-4">
            <h2 className="text-sm font-semibold text-slate-900">{t('dash_active_queue')}</h2>
            <button
              type="button"
              onClick={() => onNavigate('orders')}
              className="text-xs font-medium text-blue-700 hover:text-blue-800 whitespace-nowrap"
            >
              {t('dash_view_all')}
            </button>
          </div>
          {pendingQueue.length === 0 ? (
            <div className="px-6 py-10 text-center text-sm text-slate-500">
              {t('dash_no_pending')}
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead className="border-b border-slate-200 bg-slate-50 text-xs font-medium text-slate-500">
                  <tr>
                    <th className="px-6 py-3">{t('ord_col_order')}</th>
                    <th className="px-4 py-3">{t('ord_col_client_ch')}</th>
                    <th className="px-4 py-3">{t('recipient')}</th>
                    <th className="px-4 py-3">{t('status')}</th>
                    <th className="px-6 py-3 text-right">{t('actions')}</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {pendingQueue.map((ord) => {
                    const meta = ORDER_STATUS_META[ord.status];
                    return (
                      <tr key={ord.id} className="hover:bg-slate-50/70">
                        <td className="px-6 py-3 font-mono text-xs font-semibold text-slate-900 tabular-nums">
                          {ord.orderNumber}
                        </td>
                        <td className="px-4 py-3 text-xs text-slate-600">
                          <span className="font-medium text-slate-900">{ord.clientName}</span>
                          <span className="mx-1.5 text-slate-300">·</span>
                          <span>{ord.channel}</span>
                        </td>
                        <td className="px-4 py-3 text-xs text-slate-600">
                          {ord.customerName}
                          <span className="mx-1.5 text-slate-300">·</span>
                          {ord.city}
                        </td>
                        <td className={`px-4 py-3 text-xs font-semibold ${meta.textClass}`}>
                          {orderStatusLabel(ord.status)}
                        </td>
                        <td className="px-6 py-3 text-right">
                          <button
                            type="button"
                            onClick={() => onOpenOrder(ord)}
                            className="text-xs font-medium text-blue-700 hover:text-blue-900 whitespace-nowrap"
                          >
                            {t('dash_open')}
                          </button>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>

        <div className="rounded-xl border border-slate-200 bg-white lg:col-span-4">
          <div className="flex items-center justify-between border-b border-slate-200 px-6 py-4">
            <h2 className="text-sm font-semibold text-slate-900">{t('dash_low_alerts')}</h2>
            <button
              type="button"
              onClick={() => onNavigate('inventory')}
              className="text-xs font-medium text-blue-700 hover:text-blue-800 whitespace-nowrap"
            >
              {t('dash_inventory_link')}
            </button>
          </div>
          {stats.lowStock.length === 0 ? (
            <div className="px-6 py-10 text-center text-sm text-slate-500">
              {t('dash_stock_ok')}
            </div>
          ) : (
            <ul className="divide-y divide-slate-100">
              {stats.lowStock.slice(0, 6).map((p) => (
                <li key={p.id} className="flex items-center justify-between px-6 py-3.5">
                  <div className="min-w-0 pr-3">
                    <div className="truncate text-sm font-medium text-slate-900">{p.name}</div>
                    <div className="font-mono text-xs text-slate-500">
                      {p.clientName} · {p.location}
                    </div>
                  </div>
                  <div className="flex shrink-0 items-center gap-1.5 font-mono text-sm font-semibold text-amber-700 tabular-nums">
                    <AlertTriangle className="h-3.5 w-3.5" />
                    {p.stockQty}
                  </div>
                </li>
              ))}
            </ul>
          )}

          <div className="border-t border-slate-200 px-6 py-4">
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => onNavigate('packing')}
                className="inline-flex items-center justify-center gap-1.5 rounded-lg bg-slate-900 px-3 py-2 text-xs font-medium text-white hover:bg-slate-800 whitespace-nowrap"
              >
                <ScanBarcode className="h-3.5 w-3.5" />
                {t('dash_pack_station')}
              </button>
              <button
                type="button"
                onClick={() => onNavigate('shipping')}
                className="inline-flex items-center justify-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 whitespace-nowrap"
              >
                <Truck className="h-3.5 w-3.5" />
                {t('dash_couriers')}
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
