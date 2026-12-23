import { useCallback, useMemo, useRef, useState } from 'react';
import { Camera, CloudDownload, Download, Inbox, Printer, ScanBarcode, Search } from 'lucide-react';
import {
  ALL_CHANNELS,
  formatDateShort,
  ORDER_STATUS_META,
  type Order,
  type OrderChannel,
  type OrderStatus,
} from '../types/wms';
import { useSettings } from '../contexts/SettingsContext';
import { downloadCsv } from '../lib/csv';
import { playScanBeep } from '../lib/sound';
import { CameraBarcodeModal } from '../components/CameraBarcodeModal';

interface OrdersViewProps {
  orders: Order[];
  activeClientId: string;
  onOpenImport: () => void;
  onOpenOrder: (order: Order) => void;
  onOpenLabel: (order: Order) => void;
  onToast?: (msg: string, kind?: 'ok' | 'err') => void;
}

const STATUS_KEYS: (OrderStatus | 'all')[] = [
  'all',
  'new',
  'picking',
  'picking_done',
  'ready_to_ship',
  'shipped',
  'cancelled',
];

export function OrdersView({
  orders,
  activeClientId,
  onOpenImport,
  onOpenOrder,
  onOpenLabel,
  onToast,
}: OrdersViewProps) {
  const { t, currency, exchangeRate, formatMoney, orderStatusLabel, scanSoundDefault } =
    useSettings();
  const [statusFilter, setStatusFilter] = useState<OrderStatus | 'all'>('all');
  const [channelFilter, setChannelFilter] = useState<OrderChannel | 'all'>('all');
  const [search, setSearch] = useState('');
  const [scanInput, setScanInput] = useState('');
  const [cameraOpen, setCameraOpen] = useState(false);
  const [scanFeedback, setScanFeedback] = useState<{ kind: 'ok' | 'err'; text: string } | null>(
    null
  );
  const scanInputRef = useRef<HTMLInputElement>(null);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return orders.filter((o) => {
      if (activeClientId !== 'all' && o.clientId !== activeClientId) return false;
      if (statusFilter !== 'all' && o.status !== statusFilter) return false;
      if (channelFilter !== 'all' && o.channel !== channelFilter) return false;
      if (q) {
        return (
          o.orderNumber.toLowerCase().includes(q) ||
          o.customerName.toLowerCase().includes(q) ||
          o.city.toLowerCase().includes(q) ||
          o.clientName.toLowerCase().includes(q) ||
          o.trackingNumber.toLowerCase().includes(q)
        );
      }
      return true;
    });
  }, [orders, activeClientId, statusFilter, channelFilter, search]);

  const handleExportCsv = () => {
    if (filtered.length === 0) return;
    const fmtNum = (eur: number) =>
      currency === 'MKD' ? String(Math.round(eur * exchangeRate)) : eur.toFixed(2);
    const today = new Date().toISOString().slice(0, 10);
    const suffix = statusFilter === 'all' ? 'all' : statusFilter;
    downloadCsv(
      `porosite-${suffix}-${currency.toLowerCase()}-${today}.csv`,
      [
        t('ord_col_order'),
        t('date'),
        t('client'),
        t('channel'),
        t('courier'),
        'Tracking',
        t('recipient'),
        t('auth_phone_label'),
        t('city'),
        t('ord_col_items'),
        t('units'),
        `${t('weight')} (kg)`,
        `COD (${currency})`,
        `${t('ord_col_service')} (${currency})`,
        t('status'),
      ],
      filtered.map((o) => [
        o.orderNumber,
        formatDateShort(o.createdAt),
        o.clientName,
        o.channel,
        o.courier,
        o.trackingNumber || '',
        o.customerName,
        o.customerPhone,
        o.city,
        o.itemsSummary,
        o.totalUnits,
        o.totalWeightKg.toFixed(2),
        fmtNum(o.codAmount),
        fmtNum(o.totalPackFee),
        orderStatusLabel(o.status),
      ])
    );
    onToast?.(`${t('ord_export_toast')} (${filtered.length})`);
  };

  const handleLookupScan = useCallback(
    (rawCode: string) => {
      const code = rawCode.trim();
      if (!code) return;
      const needle = code.toLowerCase();

      const scoped = orders.filter(
        (o) => activeClientId === 'all' || o.clientId === activeClientId
      );

      // Prefer exact match on order number, tracking number, or externalRef across active scope, then all orders
      const findMatch = (list: Order[]) =>
        list.find(
          (o) =>
            o.orderNumber.toLowerCase() === needle ||
            (o.trackingNumber && o.trackingNumber.toLowerCase() === needle) ||
            (o.externalRef && o.externalRef.toLowerCase() === needle)
        ) ||
        (() => {
          const partial = list.filter(
            (o) =>
              o.orderNumber.toLowerCase().includes(needle) ||
              (o.trackingNumber && o.trackingNumber.toLowerCase().includes(needle)) ||
              (o.externalRef && o.externalRef.toLowerCase().includes(needle))
          );
          return partial.length === 1 ? partial[0] : undefined;
        })();

      const matched = findMatch(scoped) || findMatch(orders);

      setCameraOpen(false);
      setScanInput('');

      if (matched) {
        playScanBeep('ok', scanSoundDefault);
        const msg = `${t('ord_scan_found')}: ${matched.orderNumber} (${orderStatusLabel(
          matched.status
        )})`;
        setScanFeedback({ kind: 'ok', text: msg });
        setSearch(matched.orderNumber);
        setStatusFilter('all');
        setChannelFilter('all');
        onOpenOrder(matched);
      } else {
        playScanBeep('error', scanSoundDefault);
        const msg = `${t('ord_scan_not_found')}: "${code}"`;
        setScanFeedback({ kind: 'err', text: msg });
        onToast?.(msg, 'err');
        scanInputRef.current?.focus();
      }
    },
    [orders, activeClientId, scanSoundDefault, t, orderStatusLabel, onOpenOrder, onToast]
  );

  const handleScanSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    handleLookupScan(scanInput);
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-1 overflow-x-auto rounded-lg bg-slate-100 p-1">
          {STATUS_KEYS.map((val) => {
            const count = orders.filter(
              (o) =>
                (activeClientId === 'all' || o.clientId === activeClientId) &&
                (val === 'all' || o.status === val)
            ).length;
            const active = statusFilter === val;
            return (
              <button
                key={val}
                type="button"
                onClick={() => setStatusFilter(val)}
                className={`rounded-md px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                  active ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {val === 'all' ? t('all') : orderStatusLabel(val)}
                <span className="ml-1.5 font-mono text-[11px] text-slate-400 tabular-nums">
                  {count}
                </span>
              </button>
            );
          })}
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            disabled={filtered.length === 0}
            onClick={handleExportCsv}
            className="inline-flex items-center gap-2 rounded-lg border border-slate-200 bg-white px-3.5 py-2 text-sm font-medium text-slate-800 hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-50 whitespace-nowrap"
          >
            <Download className="h-4 w-4" />
            {t('ord_export_csv')} ({filtered.length})
          </button>
          <button
            type="button"
            onClick={onOpenImport}
            className="inline-flex items-center gap-2 rounded-lg bg-blue-700 px-4 py-2 text-sm font-medium text-white hover:bg-blue-800 whitespace-nowrap"
          >
            <CloudDownload className="h-4 w-4" />
            {t('ord_import_create')}
          </button>
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-3">
        <form onSubmit={handleScanSubmit} className="flex w-full max-w-md items-center gap-2">
          <div className="relative flex-1">
            <ScanBarcode className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-blue-700" />
            <input
              ref={scanInputRef}
              value={scanInput}
              onChange={(e) => setScanInput(e.target.value)}
              placeholder={t('ord_scan_ph')}
              className="w-full rounded-lg border-2 border-blue-600/80 bg-white py-2 pl-9 pr-3 font-mono text-xs text-slate-900 placeholder:font-sans placeholder:text-slate-400 focus:border-blue-700 focus:outline-none focus:ring-2 focus:ring-blue-100"
            />
          </div>
          <button
            type="submit"
            className="rounded-lg bg-slate-900 px-3 py-2 text-xs font-medium text-white hover:bg-slate-800 whitespace-nowrap"
          >
            {t('ord_scan_btn')}
          </button>
          <button
            type="button"
            onClick={() => setCameraOpen(true)}
            title={t('ord_scan_camera')}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-slate-800 hover:bg-slate-50 whitespace-nowrap"
          >
            <Camera className="h-4 w-4 text-blue-700" />
            <span className="hidden sm:inline">{t('ord_scan_camera')}</span>
          </button>
        </form>

        <div className="relative w-full max-w-xs flex-1 min-w-[200px]">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
          <input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder={t('ord_search_ph')}
            className="w-full rounded-lg border border-slate-200 bg-white py-2 pl-9 pr-3 text-sm focus:border-blue-600 focus:outline-none"
          />
        </div>

        <select
          value={channelFilter}
          onChange={(e) => setChannelFilter(e.target.value as OrderChannel | 'all')}
          className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-700 focus:border-blue-600 focus:outline-none"
        >
          <option value="all">{t('ord_all_channels')}</option>
          {ALL_CHANNELS.map((ch) => (
            <option key={ch} value={ch}>
              {ch}
            </option>
          ))}
        </select>
      </div>

      {scanFeedback && (
        <div
          className={`text-xs font-medium ${
            scanFeedback.kind === 'ok' ? 'text-emerald-700' : 'text-red-700'
          }`}
        >
          {scanFeedback.text}
        </div>
      )}

      <div className="overflow-hidden rounded-xl border border-slate-200 bg-white">
        {filtered.length === 0 ? (
          <div className="py-16 text-center">
            <Inbox className="mx-auto h-10 w-10 text-slate-400" />
            <p className="mt-3 text-sm font-medium text-slate-900">{t('ord_empty_title')}</p>
            <p className="mt-1 text-xs text-slate-500">{t('ord_empty_desc')}</p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="border-b border-slate-200 bg-slate-50 text-xs font-medium text-slate-500">
                <tr>
                  <th className="px-5 py-3">{t('ord_col_order')}</th>
                  <th className="px-4 py-3">{t('ord_col_client_ch')}</th>
                  <th className="px-4 py-3">{t('ord_col_recipient')}</th>
                  <th className="px-4 py-3">{t('ord_col_items')}</th>
                  <th className="px-4 py-3 text-right">COD</th>
                  <th className="px-4 py-3 text-right">{t('ord_col_service')}</th>
                  <th className="px-4 py-3">{t('status')}</th>
                  <th className="px-5 py-3 text-right">{t('actions')}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filtered.map((o) => {
                  const meta = ORDER_STATUS_META[o.status];
                  return (
                    <tr
                      key={o.id}
                      onClick={() => onOpenOrder(o)}
                      className="cursor-pointer hover:bg-slate-50/80"
                    >
                      <td className="px-5 py-3">
                        <div className="font-mono text-xs font-semibold text-slate-900 tabular-nums">
                          {o.orderNumber}
                        </div>
                        <div className="font-mono text-[11px] text-slate-500 tabular-nums">
                          {formatDateShort(o.createdAt)}
                        </div>
                      </td>
                      <td className="px-4 py-3">
                        <div className="text-xs font-medium text-slate-900">{o.clientName}</div>
                        <div className="text-xs text-slate-500">
                          {o.channel} · {o.courier}
                        </div>
                      </td>
                      <td className="px-4 py-3">
                        <div className="text-xs font-medium text-slate-900">{o.customerName}</div>
                        <div className="text-xs text-slate-500">{o.city}</div>
                      </td>
                      <td className="max-w-[220px] px-4 py-3">
                        <div className="truncate text-xs text-slate-700">{o.itemsSummary}</div>
                        <div className="font-mono text-[11px] text-slate-500 tabular-nums">
                          {o.totalUnits} {t('pcs')} · {o.totalWeightKg.toFixed(2)} kg
                        </div>
                      </td>
                      <td className="px-4 py-3 text-right font-mono text-xs font-medium text-slate-900 tabular-nums">
                        {formatMoney(o.codAmount)}
                      </td>
                      <td className="px-4 py-3 text-right font-mono text-xs text-slate-600 tabular-nums">
                        {formatMoney(o.totalPackFee)}
                      </td>
                      <td className={`px-4 py-3 text-xs font-semibold whitespace-nowrap ${meta.textClass}`}>
                        {orderStatusLabel(o.status)}
                      </td>
                      <td className="px-5 py-3 text-right" onClick={(e) => e.stopPropagation()}>
                        <div className="flex items-center justify-end gap-2">
                          {(o.status === 'packed' ||
                            o.status === 'ready_to_ship' ||
                            o.status === 'shipped') && (
                            <button
                              type="button"
                              onClick={() => onOpenLabel(o)}
                              title={t('print')}
                              className="rounded-md p-1.5 text-slate-500 hover:bg-slate-100 hover:text-slate-900"
                            >
                              <Printer className="h-4 w-4" />
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => onOpenOrder(o)}
                            className="text-xs font-medium text-blue-700 hover:text-blue-900 whitespace-nowrap"
                          >
                            {t('details')}
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {cameraOpen && (
        <CameraBarcodeModal
          onScan={handleLookupScan}
          onClose={() => setCameraOpen(false)}
        />
      )}
    </div>
  );
}
