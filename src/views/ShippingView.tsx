import { useEffect, useMemo, useState } from 'react';
import { CheckCircle2, FileText, Loader2, Printer, Truck, X } from 'lucide-react';
import {
  formatDateShort,
  type CourierManifest,
  type Order,
} from '../types/wms';
import { useSettings } from '../contexts/SettingsContext';
import { fetchManifests, handoverOrdersToCourier } from '../services/wmsService';
import { CourierRateCalculator } from '../components/CourierRateCalculator';
import { BulkShippingLabelsModal } from '../components/BulkShippingLabelsModal';

interface ShippingViewProps {
  orders: Order[];
  activeClientId: string;
  onOpenLabel: (order: Order) => void;
  onToast: (msg: string, kind?: 'ok' | 'err') => void;
}

export function ShippingView({
  orders,
  activeClientId,
  onOpenLabel,
  onToast,
}: ShippingViewProps) {
  const { t, formatMoney, warehouseName } = useSettings();
  const [tab, setTab] = useState<'ready' | 'shipped' | 'manifests'>('ready');
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [courierFilter, setCourierFilter] = useState<string>('all');
  const [handoverModal, setHandoverModal] = useState(false);
  const [bulkPrintOpen, setBulkPrintOpen] = useState(false);
  const [printedIds, setPrintedIds] = useState<string[]>([]);
  const [driverName, setDriverName] = useState('');
  const [notes, setNotes] = useState('');
  const [busy, setBusy] = useState(false);
  const [manifests, setManifests] = useState<CourierManifest[]>([]);
  const [printManifest, setPrintManifest] = useState<{
    manifest: CourierManifest;
    orders: Order[];
  } | null>(null);

  const readyOrders = useMemo(
    () =>
      orders.filter(
        (o) =>
          (activeClientId === 'all' || o.clientId === activeClientId) &&
          (o.status === 'packed' || o.status === 'ready_to_ship') &&
          (courierFilter === 'all' || o.courier === courierFilter)
      ),
    [orders, activeClientId, courierFilter]
  );

  const shippedOrders = useMemo(
    () =>
      orders.filter(
        (o) =>
          (activeClientId === 'all' || o.clientId === activeClientId) &&
          o.status === 'shipped'
      ),
    [orders, activeClientId]
  );

  const availableCouriers = useMemo(() => {
    const set = new Set(
      orders
        .filter((o) => o.status === 'packed' || o.status === 'ready_to_ship')
        .map((o) => o.courier)
    );
    return Array.from(set);
  }, [orders]);

  useEffect(() => {
    if (tab === 'manifests') {
      fetchManifests()
        .then(setManifests)
        .catch(() => onToast('Nuk u ngarkuan manifestet.', 'err'));
    }
  }, [tab]);

  const toggleSelect = (id: string) => {
    setSelectedIds((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]
    );
  };

  const selectedOrders = useMemo(
    () => readyOrders.filter((o) => selectedIds.includes(o.id)),
    [readyOrders, selectedIds]
  );

  const handleConfirmHandover = async (e: React.FormEvent) => {
    e.preventDefault();
    if (selectedOrders.length === 0) return;
    setBusy(true);
    try {
      const targetCourier =
        courierFilter !== 'all' ? courierFilter : selectedOrders[0].courier;
      const manifest = await handoverOrdersToCourier(
        selectedOrders,
        targetCourier,
        driverName.trim() || 'Shofer Korrieri',
        notes.trim()
      );
      onToast(
        `${selectedOrders.length} pako u dorëzuan te ${targetCourier} (${manifest.manifestNumber}).`
      );
      setPrintManifest({ manifest, orders: selectedOrders });
      setSelectedIds([]);
      setDriverName('');
      setNotes('');
      setHandoverModal(false);
    } catch {
      onToast('Dorëzimi te korrieri dështoi.', 'err');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="inline-flex rounded-lg bg-slate-100 p-1">
          <button
            type="button"
            onClick={() => setTab('ready')}
            className={`rounded-md px-3.5 py-1.5 text-xs font-medium whitespace-nowrap ${
              tab === 'ready' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            {t('ship_tab_ready')} ({readyOrders.length})
          </button>
          <button
            type="button"
            onClick={() => setTab('shipped')}
            className={`rounded-md px-3.5 py-1.5 text-xs font-medium whitespace-nowrap ${
              tab === 'shipped' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            {t('ship_tab_shipped')} ({shippedOrders.length})
          </button>
          <button
            type="button"
            onClick={() => setTab('manifests')}
            className={`rounded-md px-3.5 py-1.5 text-xs font-medium whitespace-nowrap ${
              tab === 'manifests' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            {t('ship_tab_manifests')}
          </button>
        </div>

        {tab === 'ready' && (
          <div className="flex items-center gap-2">
            {availableCouriers.length > 0 && (
              <select
                value={courierFilter}
                onChange={(e) => {
                  setCourierFilter(e.target.value);
                  setSelectedIds([]);
                }}
                className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-slate-700 focus:border-blue-600 focus:outline-none"
              >
                <option value="all">{t('ship_all_couriers')}</option>
                {availableCouriers.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>
            )}
            <button
              type="button"
              disabled={selectedOrders.length === 0}
              onClick={() => setBulkPrintOpen(true)}
              className="inline-flex items-center gap-2 rounded-lg border border-slate-200 bg-white px-4 py-2 text-sm font-medium text-slate-800 hover:bg-slate-50 disabled:opacity-40 whitespace-nowrap"
            >
              <Printer className="h-4 w-4" />
              {t('bulk_print_btn')} ({selectedOrders.length})
            </button>
            <button
              type="button"
              disabled={selectedOrders.length === 0}
              onClick={() => setHandoverModal(true)}
              className="inline-flex items-center gap-2 rounded-lg bg-blue-700 px-4 py-2 text-sm font-medium text-white hover:bg-blue-800 disabled:opacity-40 whitespace-nowrap"
            >
              <Truck className="h-4 w-4" />
              {t('ship_handover_btn')} ({selectedOrders.length})
            </button>
          </div>
        )}
      </div>

      <CourierRateCalculator
        selectedOrders={selectedOrders}
        availableCouriers={availableCouriers}
        activeCourierFilter={courierFilter}
      />

      {tab === 'ready' && (
        <div className="overflow-hidden rounded-xl border border-slate-200 bg-white">
          {selectedOrders.length > 0 && (
            <div className="no-print flex flex-wrap items-center justify-between gap-3 border-b border-blue-100 bg-blue-50/70 px-4 py-2.5 text-xs">
              <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-blue-900">
                <span className="font-mono font-semibold tabular-nums">
                  {selectedOrders.length}
                </span>
                <span>{t('bulk_print_selected')}</span>
                <span className="text-blue-300">·</span>
                <span className="font-mono tabular-nums">
                  {selectedOrders.reduce((s, o) => s + o.totalWeightKg, 0).toFixed(2)} kg
                </span>
                <span className="text-blue-300">·</span>
                <span className="font-mono font-semibold tabular-nums">
                  COD {formatMoney(selectedOrders.reduce((s, o) => s + o.codAmount, 0))}
                </span>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setSelectedIds([])}
                  className="rounded-md px-2 py-1 font-medium text-blue-800 hover:bg-blue-100/80 whitespace-nowrap"
                >
                  {t('bulk_print_clear')}
                </button>
                <button
                  type="button"
                  onClick={() => setBulkPrintOpen(true)}
                  className="inline-flex items-center gap-1.5 rounded-md border border-blue-200 bg-white px-2.5 py-1 font-medium text-blue-800 hover:bg-blue-50 whitespace-nowrap"
                >
                  <Printer className="h-3.5 w-3.5" />
                  {t('bulk_print_action')} ({selectedOrders.length})
                </button>
              </div>
            </div>
          )}

          {readyOrders.length === 0 ? (
            <div className="py-16 text-center">
              <CheckCircle2 className="mx-auto h-10 w-10 text-emerald-600" />
              <p className="mt-3 text-sm font-medium text-slate-900">Nuk ka pako në pritje</p>
              <p className="mt-1 text-xs text-slate-500">
                Pasi të paketohen porositë, ato shfaqen këtu gati për dorëzim te korrieri.
              </p>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead className="border-b border-slate-200 bg-slate-50 text-xs font-medium text-slate-500">
                  <tr>
                    <th className="w-10 px-4 py-3">
                      <input
                        type="checkbox"
                        checked={
                          readyOrders.length > 0 && selectedIds.length === readyOrders.length
                        }
                        onChange={(e) =>
                          setSelectedIds(e.target.checked ? readyOrders.map((o) => o.id) : [])
                        }
                        className="h-4 w-4 rounded border-slate-300 text-blue-700"
                      />
                    </th>
                    <th className="px-4 py-3">Porosia / Gjurmimi</th>
                    <th className="px-4 py-3">Klienti</th>
                    <th className="px-4 py-3">Marrësi &amp; Qyteti</th>
                    <th className="px-4 py-3">Korrieri</th>
                    <th className="px-4 py-3 text-right">Pesha</th>
                    <th className="px-4 py-3 text-right">COD</th>
                    <th className="px-5 py-3 text-right">Etiketa</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {readyOrders.map((o) => (
                    <tr key={o.id} className="hover:bg-slate-50/70">
                      <td className="px-4 py-3">
                        <input
                          type="checkbox"
                          checked={selectedIds.includes(o.id)}
                          onChange={() => toggleSelect(o.id)}
                          className="h-4 w-4 rounded border-slate-300 text-blue-700"
                        />
                      </td>
                      <td className="px-4 py-3">
                        <div className="font-mono text-xs font-semibold text-slate-900 tabular-nums">
                          {o.orderNumber}
                        </div>
                        <div className="font-mono text-[11px] text-blue-700 tabular-nums">
                          {o.trackingNumber || '—'}
                        </div>
                      </td>
                      <td className="px-4 py-3 text-xs text-slate-700">{o.clientName}</td>
                      <td className="px-4 py-3 text-xs">
                        <div className="font-medium text-slate-900">{o.customerName}</div>
                        <div className="text-slate-500">{o.city}</div>
                      </td>
                      <td className="px-4 py-3 text-xs font-medium text-slate-800">{o.courier}</td>
                      <td className="px-4 py-3 text-right font-mono text-xs text-slate-600 tabular-nums">
                        {o.totalWeightKg.toFixed(2)} kg
                      </td>
                      <td className="px-4 py-3 text-right font-mono text-xs font-semibold text-slate-900 tabular-nums">
                        {formatMoney(o.codAmount)}
                      </td>
                      <td className="px-5 py-3 text-right">
                        <div className="inline-flex items-center justify-end gap-2">
                          {printedIds.includes(o.id) && (
                            <span className="inline-flex items-center gap-1 text-[11px] font-medium text-emerald-700 whitespace-nowrap">
                              <CheckCircle2 className="h-3.5 w-3.5" />
                              {t('bulk_print_printed')}
                            </span>
                          )}
                          <button
                            type="button"
                            onClick={() => {
                              setPrintedIds((prev) =>
                                prev.includes(o.id) ? prev : [...prev, o.id]
                              );
                              onOpenLabel(o);
                            }}
                            className="inline-flex items-center gap-1 rounded-md border border-slate-200 px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-50 whitespace-nowrap"
                          >
                            <Printer className="h-3.5 w-3.5" />
                            Printo
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {tab === 'shipped' && (
        <div className="overflow-hidden rounded-xl border border-slate-200 bg-white">
          {shippedOrders.length === 0 ? (
            <div className="py-16 text-center text-sm text-slate-500">
              Ende nuk ka porosi të dërguara.
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead className="border-b border-slate-200 bg-slate-50 text-xs font-medium text-slate-500">
                  <tr>
                    <th className="px-5 py-3">Porosia</th>
                    <th className="px-4 py-3">Gjurmimi</th>
                    <th className="px-4 py-3">Klienti</th>
                    <th className="px-4 py-3">Marrësi</th>
                    <th className="px-4 py-3">Korrieri</th>
                    <th className="px-4 py-3">Data e dorëzimit</th>
                    <th className="px-5 py-3 text-right">COD</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {shippedOrders.map((o) => (
                    <tr key={o.id}>
                      <td className="px-5 py-3 font-mono text-xs font-semibold text-slate-900 tabular-nums">
                        {o.orderNumber}
                      </td>
                      <td className="px-4 py-3 font-mono text-xs text-blue-700 tabular-nums">
                        {o.trackingNumber}
                      </td>
                      <td className="px-4 py-3 text-xs text-slate-700">{o.clientName}</td>
                      <td className="px-4 py-3 text-xs text-slate-700">
                        {o.customerName} · {o.city}
                      </td>
                      <td className="px-4 py-3 text-xs font-medium text-slate-800">{o.courier}</td>
                      <td className="px-4 py-3 font-mono text-xs text-slate-500 tabular-nums">
                        {formatDateShort(o.shippedAt)}
                      </td>
                      <td className="px-5 py-3 text-right font-mono text-xs font-semibold text-slate-900 tabular-nums">
                        {formatMoney(o.codAmount)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {tab === 'manifests' && (
        <div className="overflow-hidden rounded-xl border border-slate-200 bg-white">
          {manifests.length === 0 ? (
            <div className="py-16 text-center">
              <FileText className="mx-auto h-10 w-10 text-slate-400" />
              <p className="mt-3 text-sm font-medium text-slate-900">Ende nuk ka manifeste</p>
              <p className="mt-1 text-xs text-slate-500">
                Manifestet krijohen automatikisht kur dorëzoni pakot te korrieri.
              </p>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead className="border-b border-slate-200 bg-slate-50 text-xs font-medium text-slate-500">
                  <tr>
                    <th className="px-5 py-3">Nr. Manifestit</th>
                    <th className="px-4 py-3">Korrieri</th>
                    <th className="px-4 py-3">Shoferi</th>
                    <th className="px-4 py-3 text-right">Pako</th>
                    <th className="px-4 py-3 text-right">Pesha</th>
                    <th className="px-4 py-3 text-right">Totali COD</th>
                    <th className="px-5 py-3 text-right">Data</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {manifests.map((m) => (
                    <tr key={m.id}>
                      <td className="px-5 py-3 font-mono text-xs font-semibold text-slate-900 tabular-nums">
                        {m.manifestNumber}
                      </td>
                      <td className="px-4 py-3 text-xs font-medium text-slate-800">{m.courier}</td>
                      <td className="px-4 py-3 text-xs text-slate-600">{m.driverName}</td>
                      <td className="px-4 py-3 text-right font-mono text-xs font-semibold tabular-nums">
                        {m.orderCount}
                      </td>
                      <td className="px-4 py-3 text-right font-mono text-xs tabular-nums">
                        {m.totalWeightKg.toFixed(2)} kg
                      </td>
                      <td className="px-4 py-3 text-right font-mono text-xs font-semibold tabular-nums">
                        {formatMoney(m.totalCod)}
                      </td>
                      <td className="px-5 py-3 text-right font-mono text-xs text-slate-500 tabular-nums">
                        {formatDateShort(m.createdAt)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {/* Handover Modal */}
      {handoverModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/45 p-4 backdrop-blur-[2px]">
          <div className="w-full max-w-md rounded-xl border border-slate-200 bg-white shadow-xl">
            <div className="flex items-center justify-between border-b border-slate-200 px-6 py-4">
              <h2 className="text-base font-semibold text-slate-900">
                Dorëzim te Korrieri ({selectedOrders.length} pako)
              </h2>
              <button
                type="button"
                onClick={() => setHandoverModal(false)}
                className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
            <form onSubmit={handleConfirmHandover} className="space-y-4 px-6 py-5">
              <div className="rounded-lg bg-slate-50 p-3 text-xs text-slate-700 space-y-1">
                <div className="flex justify-between">
                  <span>Korrieri</span>
                  <span className="font-semibold">
                    {courierFilter !== 'all' ? courierFilter : selectedOrders[0]?.courier}
                  </span>
                </div>
                <div className="flex justify-between">
                  <span>Totali COD</span>
                  <span className="font-mono font-semibold tabular-nums">
                    {formatMoney(selectedOrders.reduce((s, o) => s + o.codAmount, 0))}
                  </span>
                </div>
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700">
                  Emri i shoferit / përfaqësuesit *
                </label>
                <input
                  required
                  value={driverName}
                  onChange={(e) => setDriverName(e.target.value)}
                  placeholder="p.sh. Agron Hoxha"
                  className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2 text-sm focus:border-blue-600 focus:outline-none"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700">Shënime</label>
                <input
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2 text-sm focus:border-blue-600 focus:outline-none"
                />
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setHandoverModal(false)}
                  className="rounded-lg border border-slate-200 px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
                >
                  Anulo
                </button>
                <button
                  type="submit"
                  disabled={busy}
                  className="inline-flex items-center gap-2 rounded-lg bg-blue-700 px-4 py-2 text-sm font-medium text-white hover:bg-blue-800 whitespace-nowrap"
                >
                  {busy && <Loader2 className="h-4 w-4 animate-spin" />}
                  Konfirmo Dorëzimin
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Printable Courier Manifest Modal */}
      {printManifest && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4 backdrop-blur-[2px]">
          <div className="flex max-h-[90vh] w-full max-w-2xl flex-col rounded-xl border border-slate-200 bg-white shadow-xl">
            <div className="no-print flex items-center justify-between border-b border-slate-200 px-6 py-4">
              <h2 className="text-base font-semibold text-slate-900">Manifest Dorëzimi</h2>
              <button
                type="button"
                onClick={() => setPrintManifest(null)}
                className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
            <div className="print-area flex-1 overflow-y-auto p-6 text-slate-900">
              <div className="flex items-start justify-between border-b border-slate-900 pb-4">
                <div>
                  <div className="text-lg font-bold">{warehouseName} — Manifest</div>
                  <div className="text-sm text-slate-600">
                    Korrieri: {printManifest.manifest.courier} · Shoferi: {printManifest.manifest.driverName}
                  </div>
                </div>
                <div className="text-right font-mono text-xs">
                  <div className="font-bold">{printManifest.manifest.manifestNumber}</div>
                  <div>{new Date().toLocaleDateString('sq-AL')}</div>
                </div>
              </div>
              <table className="mt-4 w-full text-left text-xs">
                <thead>
                  <tr className="border-b border-slate-300 text-slate-600">
                    <th className="py-2">Gjurmimi</th>
                    <th className="py-2">Porosia</th>
                    <th className="py-2">Klienti / Marrësi</th>
                    <th className="py-2">Qyteti</th>
                    <th className="py-2 text-right">Pesha</th>
                    <th className="py-2 text-right">COD</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200">
                  {printManifest.orders.map((o) => (
                    <tr key={o.id}>
                      <td className="py-2 font-mono">{o.trackingNumber}</td>
                      <td className="py-2 font-mono">{o.orderNumber}</td>
                      <td className="py-2">
                        {o.clientName} → {o.customerName}
                      </td>
                      <td className="py-2">{o.city}</td>
                      <td className="py-2 text-right font-mono tabular-nums">{o.totalWeightKg.toFixed(2)} kg</td>
                      <td className="py-2 text-right font-mono tabular-nums">{formatMoney(o.codAmount)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
              <div className="mt-8 grid grid-cols-2 gap-8 border-t border-slate-300 pt-6 text-xs">
                <div>
                  <div>Dorëzoi (Magazina):</div>
                  <div className="mt-8 border-b border-slate-400" />
                </div>
                <div>
                  <div>Pranoi (Korrieri):</div>
                  <div className="mt-8 border-b border-slate-400" />
                </div>
              </div>
            </div>
            <div className="no-print flex justify-end gap-2 border-t border-slate-200 px-6 py-4">
              <button
                type="button"
                onClick={() => setPrintManifest(null)}
                className="rounded-lg border border-slate-200 px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
              >
                Mbyll
              </button>
              <button
                type="button"
                onClick={() => window.print()}
                className="inline-flex items-center gap-2 rounded-lg bg-blue-700 px-4 py-2 text-sm font-medium text-white hover:bg-blue-800 whitespace-nowrap"
              >
                <Printer className="h-4 w-4" />
                Printo Manifestin
              </button>
            </div>
          </div>
        </div>
      )}
      {/* Bulk Shipping Labels Print Queue Modal */}
      {bulkPrintOpen && (
        <BulkShippingLabelsModal
          orders={selectedOrders}
          onClose={() => setBulkPrintOpen(false)}
          onPrinted={(ids) => {
            setPrintedIds((prev) => Array.from(new Set([...prev, ...ids])));
            onToast(`${ids.length} ${t('bulk_print_printed').toLowerCase()}.`);
          }}
        />
      )}
    </div>
  );
}
