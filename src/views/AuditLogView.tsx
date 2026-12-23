import { useMemo, useState } from 'react';
import {
  Activity,
  Boxes,
  Building2,
  Download,
  GitCommitHorizontal,
  Layers,
  ReceiptText,
  ScanBarcode,
  Search,
  Settings,
  Truck,
} from 'lucide-react';
import {
  AUDIT_CATEGORIES,
  formatDateTimeSec,
  type AuditCategory,
  type AuditLog,
  type Order,
} from '../types/wms';
import { useSettings } from '../contexts/SettingsContext';
import { downloadCsv } from '../lib/csv';

interface AuditLogViewProps {
  logs: AuditLog[];
  orders: Order[];
  onOpenOrder: (order: Order) => void;
  onToast: (msg: string, kind?: 'ok' | 'err') => void;
}

const CATEGORY_META: Record<
  AuditCategory,
  {
    icon: React.ComponentType<{ className?: string }>;
    textClass: string;
    iconBgClass: string;
  }
> = {
  scan: { icon: ScanBarcode, textClass: 'text-indigo-700', iconBgClass: 'bg-indigo-50 text-indigo-700' },
  status: { icon: GitCommitHorizontal, textClass: 'text-blue-700', iconBgClass: 'bg-blue-50 text-blue-700' },
  inventory: { icon: Boxes, textClass: 'text-amber-700', iconBgClass: 'bg-amber-50 text-amber-700' },
  material: { icon: Layers, textClass: 'text-cyan-700', iconBgClass: 'bg-cyan-50 text-cyan-700' },
  shipping: { icon: Truck, textClass: 'text-emerald-700', iconBgClass: 'bg-emerald-50 text-emerald-700' },
  client: { icon: Building2, textClass: 'text-violet-700', iconBgClass: 'bg-violet-50 text-violet-700' },
  billing: { icon: ReceiptText, textClass: 'text-slate-700', iconBgClass: 'bg-slate-100 text-slate-700' },
  system: { icon: Settings, textClass: 'text-slate-600', iconBgClass: 'bg-slate-100 text-slate-600' },
};

export function AuditLogView({ logs, orders, onOpenOrder, onToast }: AuditLogViewProps) {
  const { t, lang } = useSettings();
  const [search, setSearch] = useState('');
  const [categoryFilter, setCategoryFilter] = useState<'all' | AuditCategory>('all');
  const [rangeFilter, setRangeFilter] = useState<'all' | 'today' | '7d' | '30d'>('all');

  const locale = lang === 'mk' ? 'mk-MK' : 'sq-AL';

  const categoryLabel = (cat: AuditCategory) => {
    switch (cat) {
      case 'scan':
        return t('audit_cat_scan');
      case 'status':
        return t('audit_cat_status');
      case 'inventory':
        return t('audit_cat_inventory');
      case 'material':
        return t('audit_cat_material');
      case 'shipping':
        return t('audit_cat_shipping');
      case 'client':
        return t('audit_cat_client');
      case 'billing':
        return t('audit_cat_billing');
      default:
        return t('audit_cat_system');
    }
  };

  const ordersById = useMemo(() => {
    const map = new Map<string, Order>();
    for (const o of orders) {
      map.set(o.id, o);
    }
    return map;
  }, [orders]);

  const stats = useMemo(() => {
    const startOfToday = new Date();
    startOfToday.setHours(0, 0, 0, 0);
    const todayMs = startOfToday.getTime();
    let scans = 0;
    let statusChanges = 0;
    let todayCount = 0;
    for (const log of logs) {
      if (log.category === 'scan') scans += 1;
      if (log.category === 'status') statusChanges += 1;
      const ms = log.createdAt?.toMillis?.() ?? 0;
      if (ms >= todayMs) todayCount += 1;
    }
    return { total: logs.length, scans, statusChanges, todayCount };
  }, [logs]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    const now = Date.now();
    const startOfToday = new Date();
    startOfToday.setHours(0, 0, 0, 0);

    return logs.filter((log) => {
      if (categoryFilter !== 'all' && log.category !== categoryFilter) return false;
      if (rangeFilter !== 'all') {
        const ms = log.createdAt?.toMillis?.() ?? 0;
        if (!ms) return false;
        if (rangeFilter === 'today' && ms < startOfToday.getTime()) return false;
        if (rangeFilter === '7d' && now - ms > 7 * 24 * 60 * 60 * 1000) return false;
        if (rangeFilter === '30d' && now - ms > 30 * 24 * 60 * 60 * 1000) return false;
      }
      if (q) {
        return (
          log.summary.toLowerCase().includes(q) ||
          log.actorName.toLowerCase().includes(q) ||
          log.actorEmail.toLowerCase().includes(q) ||
          log.action.toLowerCase().includes(q) ||
          (log.entityLabel || '').toLowerCase().includes(q) ||
          (log.metadata || '').toLowerCase().includes(q)
        );
      }
      return true;
    });
  }, [logs, categoryFilter, rangeFilter, search]);

  const handleExportCsv = () => {
    if (filtered.length === 0) return;
    const headers = [
      t('audit_col_time'),
      t('audit_col_category'),
      t('audit_col_action'),
      t('audit_col_entity'),
      t('audit_col_details'),
      t('audit_col_user'),
      'Email',
    ];
    const rows = filtered.map((l) => [
      formatDateTimeSec(l.createdAt, locale),
      categoryLabel(l.category),
      l.summary,
      l.entityLabel || l.entityId || '',
      l.metadata || '',
      l.actorName,
      l.actorEmail,
    ]);
    const dateSlug = new Date().toISOString().slice(0, 10);
    downloadCsv(`paketo-mk-audit-log-${dateSlug}.csv`, headers, rows);
    onToast(`${t('audit_exported')} (${filtered.length})`);
  };

  return (
    <div className="space-y-5">
      {/* KPI Summary */}
      <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        <div className="rounded-xl border border-slate-200 bg-white p-5">
          <div className="text-xs font-medium text-slate-500">{t('audit_kpi_total')}</div>
          <div className="mt-2 font-mono text-2xl font-semibold text-slate-900 tabular-nums">
            {stats.total}
          </div>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white p-5">
          <div className="text-xs font-medium text-slate-500">{t('audit_kpi_scans')}</div>
          <div className="mt-2 font-mono text-2xl font-semibold text-indigo-700 tabular-nums">
            {stats.scans}
          </div>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white p-5">
          <div className="text-xs font-medium text-slate-500">{t('audit_kpi_status')}</div>
          <div className="mt-2 font-mono text-2xl font-semibold text-blue-700 tabular-nums">
            {stats.statusChanges}
          </div>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white p-5">
          <div className="text-xs font-medium text-slate-500">{t('audit_kpi_today')}</div>
          <div className="mt-2 font-mono text-2xl font-semibold text-emerald-700 tabular-nums">
            {stats.todayCount}
          </div>
        </div>
      </div>

      {/* Filter Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-1 flex-wrap items-center gap-2.5">
          <div className="relative w-full max-w-sm">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
            <input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder={t('audit_search_ph')}
              className="w-full rounded-lg border border-slate-200 bg-white py-2 pl-9 pr-3 text-sm text-slate-900 placeholder:text-slate-400 focus:border-blue-600 focus:outline-none"
            />
          </div>

          <select
            value={categoryFilter}
            onChange={(e) => setCategoryFilter(e.target.value as 'all' | AuditCategory)}
            aria-label={t('audit_col_category')}
            className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-slate-700 focus:border-blue-600 focus:outline-none"
          >
            <option value="all">{t('audit_all_categories')}</option>
            {AUDIT_CATEGORIES.map((c) => (
              <option key={c} value={c}>
                {categoryLabel(c)}
              </option>
            ))}
          </select>

          <select
            value={rangeFilter}
            onChange={(e) => setRangeFilter(e.target.value as 'all' | 'today' | '7d' | '30d')}
            aria-label={t('audit_col_time')}
            className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-slate-700 focus:border-blue-600 focus:outline-none"
          >
            <option value="all">{t('audit_range_all')}</option>
            <option value="today">{t('audit_range_today')}</option>
            <option value="7d">{t('audit_range_7d')}</option>
            <option value="30d">{t('audit_range_30d')}</option>
          </select>
        </div>

        <button
          type="button"
          disabled={filtered.length === 0}
          onClick={handleExportCsv}
          className="inline-flex items-center gap-2 rounded-lg border border-slate-200 bg-white px-3.5 py-2 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-50 disabled:opacity-40 whitespace-nowrap"
        >
          <Download className="h-3.5 w-3.5" />
          {t('audit_export_csv')}
        </button>
      </div>

      {/* Activity Trail Table */}
      <div className="overflow-hidden rounded-xl border border-slate-200 bg-white">
        {filtered.length === 0 ? (
          <div className="py-16 text-center">
            <Activity className="mx-auto h-10 w-10 text-slate-300" />
            <p className="mt-3 text-sm font-medium text-slate-900">{t('audit_empty_title')}</p>
            <p className="mt-1 text-xs text-slate-500">{t('audit_empty_desc')}</p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="border-b border-slate-200 bg-slate-50 text-xs font-medium text-slate-500">
                <tr>
                  <th className="px-5 py-3">{t('audit_col_time')}</th>
                  <th className="px-4 py-3">{t('audit_col_category')}</th>
                  <th className="px-4 py-3">{t('audit_col_action')}</th>
                  <th className="px-4 py-3">{t('audit_col_entity')}</th>
                  <th className="px-5 py-3">{t('audit_col_user')}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filtered.map((log) => {
                  const meta = CATEGORY_META[log.category] || CATEGORY_META.system;
                  const Icon = meta.icon;
                  const linkedOrder =
                    log.entityType === 'order' && log.entityId
                      ? ordersById.get(log.entityId)
                      : undefined;
                  return (
                    <tr key={log.id} className="hover:bg-slate-50/70">
                      <td className="px-5 py-3 font-mono text-xs text-slate-600 tabular-nums whitespace-nowrap">
                        {formatDateTimeSec(log.createdAt, locale)}
                      </td>
                      <td className="px-4 py-3 whitespace-nowrap">
                        <span className="inline-flex items-center gap-2">
                          <span
                            className={`flex h-6 w-6 items-center justify-center rounded-md ${meta.iconBgClass}`}
                          >
                            <Icon className="h-3.5 w-3.5" />
                          </span>
                          <span className={`text-xs font-semibold ${meta.textClass}`}>
                            {categoryLabel(log.category)}
                          </span>
                        </span>
                      </td>
                      <td className="px-4 py-3">
                        <div className="text-sm font-medium text-slate-900">{log.summary}</div>
                        {log.metadata && (
                          <div className="mt-0.5 font-mono text-[11px] text-slate-500">
                            {log.metadata}
                          </div>
                        )}
                      </td>
                      <td className="px-4 py-3 font-mono text-xs">
                        {linkedOrder ? (
                          <button
                            type="button"
                            onClick={() => onOpenOrder(linkedOrder)}
                            className="font-semibold text-blue-700 hover:underline tabular-nums whitespace-nowrap"
                          >
                            {linkedOrder.orderNumber}
                          </button>
                        ) : (
                          <span className="text-slate-600 tabular-nums whitespace-nowrap">
                            {log.entityLabel || log.entityId || '—'}
                          </span>
                        )}
                      </td>
                      <td className="px-5 py-3 text-xs">
                        <div className="font-medium text-slate-900">{log.actorName}</div>
                        <div className="text-slate-500">{log.actorEmail}</div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
