import { useEffect, useMemo, useState } from 'react';
import {
  ArrowRight,
  Check,
  CheckCircle2,
  ClipboardList,
  Layers,
  Loader2,
  Printer,
} from 'lucide-react';
import {
  type Order,
  type OrderItem,
} from '../types/wms';
import { useSettings } from '../contexts/SettingsContext';
import {
  completeOrderPicking,
  fetchOrderItems,
  updateOrderItemPicked,
} from '../services/wmsService';

interface PickingViewProps {
  orders: Order[];
  activeClientId: string;
  initialOrderId?: string | null;
  onClearInitialOrder?: () => void;
  onGoPacking: (orderId: string) => void;
  onToast: (msg: string, kind?: 'ok' | 'err') => void;
}

export function PickingView({
  orders,
  activeClientId,
  initialOrderId,
  onClearInitialOrder,
  onGoPacking,
  onToast,
}: PickingViewProps) {
  const { t, orderStatusLabel } = useSettings();
  const [mode, setMode] = useState<'order' | 'batch'>('order');
  const queue = useMemo(
    () =>
      orders.filter(
        (o) =>
          (activeClientId === 'all' || o.clientId === activeClientId) &&
          (o.status === 'new' || o.status === 'picking')
      ),
    [orders, activeClientId]
  );

  const [selectedId, setSelectedId] = useState<string | null>(initialOrderId || null);
  const [items, setItems] = useState<OrderItem[]>([]);
  const [loading, setLoading] = useState(false);
  const [busy, setBusy] = useState(false);

  // Batch picking state
  const [batchSelectedIds, setBatchSelectedIds] = useState<string[]>([]);
  const [batchRows, setBatchRows] = useState<
    {
      sku: string;
      name: string;
      location: string;
      barcode: string;
      totalQty: number;
      orderNumbers: string[];
      done: boolean;
    }[]
  >([]);
  const [loadingBatch, setLoadingBatch] = useState(false);

  useEffect(() => {
    if (initialOrderId) {
      setSelectedId(initialOrderId);
      setMode('order');
      onClearInitialOrder?.();
    } else if (!selectedId && queue.length > 0) {
      setSelectedId(queue[0].id);
    }
  }, [initialOrderId, queue, selectedId, onClearInitialOrder]);

  const activeOrder = useMemo(
    () => queue.find((o) => o.id === selectedId) || null,
    [queue, selectedId]
  );

  useEffect(() => {
    if (!activeOrder) {
      setItems([]);
      return;
    }
    let mounted = true;
    setLoading(true);
    fetchOrderItems(activeOrder.id)
      .then((res) => {
        if (mounted) setItems(res);
      })
      .catch(() => {
        if (mounted) onToast('Nuk u ngarkua lista e picking.', 'err');
      })
      .finally(() => {
        if (mounted) setLoading(false);
      });
    return () => {
      mounted = false;
    };
  }, [activeOrder?.id]);

  const handleToggleItem = async (item: OrderItem) => {
    if (!activeOrder) return;
    const nextQty = item.pickedQty >= item.quantity ? 0 : item.quantity;
    setItems((prev) =>
      prev.map((it) => (it.id === item.id ? { ...it, pickedQty: nextQty } : it))
    );
    try {
      await updateOrderItemPicked(
        activeOrder.id,
        item.id,
        nextQty,
        activeOrder.status === 'new' && nextQty > 0
      );
    } catch {
      onToast('Përditësimi i artikullit dështoi.', 'err');
    }
  };

  const handleCompletePicking = async () => {
    if (!activeOrder) return;
    setBusy(true);
    try {
      await completeOrderPicking(activeOrder.id, items);
      onToast(`Porosia ${activeOrder.orderNumber} kaloi në stacionin e paketimit.`);
      onGoPacking(activeOrder.id);
    } catch {
      onToast('Përfundimi i picking dështoi.', 'err');
    } finally {
      setBusy(false);
    }
  };

  const handleBuildBatch = async () => {
    const ids = batchSelectedIds.length > 0 ? batchSelectedIds : queue.map((q) => q.id);
    if (ids.length === 0) return;
    setLoadingBatch(true);
    try {
      const grouped = new Map<
        string,
        {
          sku: string;
          name: string;
          location: string;
          barcode: string;
          totalQty: number;
          orderNumbers: string[];
          done: boolean;
        }
      >();
      for (const id of ids) {
        const ord = queue.find((o) => o.id === id);
        if (!ord) continue;
        const its = await fetchOrderItems(id);
        for (const it of its) {
          const existing = grouped.get(it.sku);
          if (existing) {
            existing.totalQty += it.quantity;
            if (!existing.orderNumbers.includes(ord.orderNumber)) {
              existing.orderNumbers.push(ord.orderNumber);
            }
          } else {
            grouped.set(it.sku, {
              sku: it.sku,
              name: it.name,
              location: it.location,
              barcode: it.barcode,
              totalQty: it.quantity,
              orderNumbers: [ord.orderNumber],
              done: false,
            });
          }
        }
      }
      setBatchRows(
        Array.from(grouped.values()).sort((a, b) => a.location.localeCompare(b.location))
      );
    } catch {
      onToast('Nuk u gjenerua lista e përbashkët.', 'err');
    } finally {
      setLoadingBatch(false);
    }
  };

  const allPicked = items.length > 0 && items.every((i) => i.pickedQty >= i.quantity);
  const pickedCount = items.filter((i) => i.pickedQty >= i.quantity).length;
  const totalCount = items.length;
  const pickedUnits = items.reduce((sum, i) => sum + Math.min(i.pickedQty, i.quantity), 0);
  const totalUnits = items.reduce((sum, i) => sum + i.quantity, 0);
  const progressPct = totalUnits > 0 ? Math.round((pickedUnits / totalUnits) * 100) : 0;

  const batchDoneCount = batchRows.filter((r) => r.done).length;
  const batchTotalCount = batchRows.length;
  const batchPickedUnits = batchRows.reduce((sum, r) => sum + (r.done ? r.totalQty : 0), 0);
  const batchTotalUnits = batchRows.reduce((sum, r) => sum + r.totalQty, 0);
  const batchProgressPct =
    batchTotalUnits > 0 ? Math.round((batchPickedUnits / batchTotalUnits) * 100) : 0;
  const batchAllDone = batchTotalCount > 0 && batchDoneCount === batchTotalCount;

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="inline-flex rounded-lg bg-slate-100 p-1">
          <button
            type="button"
            onClick={() => setMode('order')}
            className={`inline-flex items-center gap-1.5 rounded-md px-3.5 py-1.5 text-xs font-medium transition-colors whitespace-nowrap ${
              mode === 'order' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <ClipboardList className="h-3.5 w-3.5" />
            {t('pick_mode_order')}
          </button>
          <button
            type="button"
            onClick={() => setMode('batch')}
            className={`inline-flex items-center gap-1.5 rounded-md px-3.5 py-1.5 text-xs font-medium transition-colors whitespace-nowrap ${
              mode === 'batch' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <Layers className="h-3.5 w-3.5" />
            {t('pick_mode_batch')}
          </button>
        </div>

        {mode === 'batch' && batchRows.length > 0 && (
          <button
            type="button"
            onClick={() => window.print()}
            className="inline-flex items-center gap-2 rounded-lg border border-slate-200 bg-white px-4 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 whitespace-nowrap"
          >
            <Printer className="h-4 w-4" />
            {t('pick_print_list')}
          </button>
        )}
      </div>

      {queue.length === 0 ? (
        <div className="rounded-xl border border-dashed border-slate-300 bg-white py-16 text-center">
          <CheckCircle2 className="mx-auto h-10 w-10 text-emerald-600" />
          <p className="mt-3 text-sm font-medium text-slate-900">{t('pick_empty_title')}</p>
          <p className="mt-1 text-xs text-slate-500">{t('pick_empty_desc')}</p>
        </div>
      ) : mode === 'order' ? (
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
          {/* Queue List */}
          <div className="overflow-hidden rounded-xl border border-slate-200 bg-white lg:col-span-4">
            <div className="border-b border-slate-200 bg-slate-50 px-4 py-3 text-xs font-semibold text-slate-600">
              {t('pick_queue')} ({queue.length})
            </div>
            <ul className="divide-y divide-slate-100">
              {queue.map((o) => {
                const active = o.id === activeOrder?.id;
                return (
                  <li key={o.id}>
                    <button
                      type="button"
                      onClick={() => setSelectedId(o.id)}
                      className={`w-full px-4 py-3.5 text-left transition-colors ${
                        active ? 'bg-blue-50/70' : 'hover:bg-slate-50'
                      }`}
                    >
                      <div className="flex items-center justify-between">
                        <span className="font-mono text-xs font-semibold text-slate-900 tabular-nums">
                          {o.orderNumber}
                        </span>
                        <span className={`text-[11px] font-semibold ${o.status === 'picking' ? 'text-amber-700' : 'text-blue-700'}`}>
                          {orderStatusLabel(o.status)}
                        </span>
                      </div>
                      <div className="mt-1 text-xs text-slate-600">
                        {o.clientName} · {o.channel}
                      </div>
                      <div className="mt-0.5 text-xs text-slate-500">
                        {o.customerName} · <span className="font-mono tabular-nums">{o.totalUnits} {t('pcs')}</span>
                      </div>
                    </button>
                  </li>
                );
              })}
            </ul>
          </div>

          {/* Pick Checklist */}
          <div className="rounded-xl border border-slate-200 bg-white lg:col-span-8">
            {activeOrder ? (
              <>
                <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 px-6 py-4">
                  <div>
                    <div className="text-xs text-slate-500">
                      {activeOrder.clientName} · {activeOrder.channel} · {activeOrder.courier}
                    </div>
                    <h2 className="font-mono text-lg font-semibold text-slate-900 tabular-nums">
                      Picking: {activeOrder.orderNumber}
                    </h2>
                  </div>
                  <button
                    type="button"
                    disabled={busy || loading || items.length === 0}
                    onClick={handleCompletePicking}
                    className={`inline-flex items-center gap-2 rounded-lg px-4 py-2 text-sm font-medium text-white transition-all duration-300 ease-out whitespace-nowrap disabled:opacity-50 ${
                      allPicked
                        ? 'animate-pick-complete bg-emerald-700 hover:bg-emerald-800 shadow-sm'
                        : 'bg-blue-700 hover:bg-blue-800'
                    }`}
                  >
                    {busy ? (
                      <Loader2 className="h-4 w-4 animate-spin" />
                    ) : allPicked ? (
                      <CheckCircle2 className="h-4 w-4 animate-check-pop" />
                    ) : (
                      <ArrowRight className="h-4 w-4" />
                    )}
                    {allPicked ? 'Kalo në Paketim' : 'Përfundo & Kalo në Paketim'}
                  </button>
                </div>

                {!loading && items.length > 0 && (
                  <div className="border-b border-slate-100 bg-slate-50/60 px-6 py-3">
                    <div className="mb-1.5 flex items-center justify-between gap-3 text-xs">
                      <div className="flex items-center gap-2 font-medium text-slate-600">
                        <span
                          className={`inline-flex items-center gap-1.5 transition-colors duration-300 ${
                            allPicked ? 'text-emerald-700' : 'text-slate-700'
                          }`}
                        >
                          {allPicked && (
                            <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600 animate-check-pop" />
                          )}
                          <span className="font-mono tabular-nums font-semibold">
                            {pickedCount}/{totalCount}
                          </span>{' '}
                          artikuj
                        </span>
                        <span className="text-slate-300">·</span>
                        <span className="font-mono tabular-nums text-slate-500">
                          {pickedUnits}/{totalUnits} {t('pcs')}
                        </span>
                      </div>
                      <span
                        className={`font-mono text-xs font-bold tabular-nums transition-colors duration-300 ${
                          allPicked ? 'text-emerald-700' : 'text-blue-700'
                        }`}
                      >
                        {progressPct}%
                      </span>
                    </div>
                    <div className="h-2 w-full overflow-hidden rounded-full bg-slate-200/80">
                      <div
                        className={`relative h-full overflow-hidden rounded-full transition-[width,background-color] duration-500 ease-out ${
                          allPicked ? 'bg-emerald-600 pick-bar-sheen' : 'bg-blue-600'
                        }`}
                        style={{ width: `${progressPct}%` }}
                      />
                    </div>
                  </div>
                )}

                {loading ? (
                  <div className="flex items-center gap-2 px-6 py-12 text-sm text-slate-500">
                    <Loader2 className="h-4 w-4 animate-spin" />
                    Duke renditur artikujt sipas rafteve...
                  </div>
                ) : (
                  <div className="divide-y divide-slate-100">
                    {items.map((item) => {
                      const done = item.pickedQty >= item.quantity;
                      return (
                        <button
                          key={item.id}
                          type="button"
                          onClick={() => handleToggleItem(item)}
                          className={`group flex w-full items-center justify-between gap-4 border-l-2 px-6 py-4 text-left transition-all duration-300 ease-out ${
                            done
                              ? 'border-l-emerald-500 bg-emerald-50/50'
                              : 'border-l-transparent hover:bg-slate-50'
                          }`}
                        >
                          <div className="flex items-start gap-4">
                            <div
                              className={`mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-md border transition-all duration-200 ease-out ${
                                done
                                  ? 'border-emerald-600 bg-emerald-600 text-white shadow-sm'
                                  : 'border-slate-300 bg-white group-hover:border-blue-400'
                              }`}
                            >
                              <Check
                                strokeWidth={3}
                                className={`h-3.5 w-3.5 transition-all duration-200 ease-out ${
                                  done
                                    ? 'animate-check-pop opacity-100 scale-100'
                                    : 'opacity-0 scale-50'
                                }`}
                              />
                            </div>
                            <div>
                              <div className="flex items-center gap-2">
                                <span
                                  className={`rounded px-2 py-0.5 font-mono text-xs font-semibold text-white transition-colors duration-200 ${
                                    done ? 'bg-emerald-700/80' : 'bg-slate-900'
                                  }`}
                                >
                                  {item.location}
                                </span>
                                <span
                                  className={`text-sm font-semibold transition-colors duration-200 ${
                                    done ? 'text-slate-500 line-through' : 'text-slate-900'
                                  }`}
                                >
                                  {item.name}
                                </span>
                              </div>
                              <div
                                className={`mt-1 font-mono text-xs transition-colors duration-200 ${
                                  done ? 'text-slate-400' : 'text-slate-500'
                                }`}
                              >
                                SKU: {item.sku} · Barkod: {item.barcode}
                              </div>
                            </div>
                          </div>

                          <div className="shrink-0 text-right">
                            <div
                              className={`font-mono text-xl font-bold tabular-nums transition-colors duration-200 ${
                                done ? 'text-emerald-700' : 'text-slate-900'
                              }`}
                            >
                              ×{item.quantity}
                            </div>
                            <div
                              className={`text-[11px] font-medium transition-colors duration-200 ${
                                done ? 'text-emerald-600' : 'text-slate-500'
                              }`}
                            >
                              {done ? 'Mbledhur' : 'Kliko për konfirmim'}
                            </div>
                          </div>
                        </button>
                      );
                    })}
                  </div>
                )}
              </>
            ) : null}
          </div>
        </div>
      ) : (
        /* Batch Picking Mode */
        <div className="space-y-4">
          <div className="rounded-xl border border-slate-200 bg-white p-5">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h3 className="text-sm font-semibold text-slate-900">
                  Zgjidhni porositë për listë të përbashkët
                </h3>
                <p className="text-xs text-slate-500">
                  Grupon të gjithë artikujt sipas raftit që punonjësi të kalojë korridoret vetëm një herë.
                </p>
              </div>
              <button
                type="button"
                disabled={loadingBatch}
                onClick={handleBuildBatch}
                className="inline-flex items-center gap-2 rounded-lg bg-blue-700 px-4 py-2 text-sm font-medium text-white hover:bg-blue-800 whitespace-nowrap"
              >
                {loadingBatch && <Loader2 className="h-4 w-4 animate-spin" />}
                Gjenero Listën ({batchSelectedIds.length || queue.length} porosi)
              </button>
            </div>
            <div className="mt-4 flex flex-wrap gap-2">
              {queue.map((o) => {
                const checked = batchSelectedIds.includes(o.id);
                return (
                  <button
                    key={o.id}
                    type="button"
                    onClick={() =>
                      setBatchSelectedIds((prev) =>
                        checked ? prev.filter((id) => id !== o.id) : [...prev, o.id]
                      )
                    }
                    className={`rounded-lg border px-3 py-1.5 font-mono text-xs font-medium transition-colors whitespace-nowrap ${
                      checked
                        ? 'border-blue-700 bg-blue-700 text-white'
                        : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                    }`}
                  >
                    {o.orderNumber} · {o.totalUnits} copë
                  </button>
                );
              })}
            </div>
          </div>

          {batchRows.length > 0 && (
            <div className="print-area overflow-hidden rounded-xl border border-slate-200 bg-white">
              <div className="border-b border-slate-200 px-6 py-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h3 className="text-base font-semibold text-slate-900">
                    Lista e Konsoliduar e Mbledhjes (Batch Pick)
                  </h3>
                  <div className="no-print flex items-center gap-2 text-xs font-medium text-slate-600">
                    <span
                      className={`inline-flex items-center gap-1.5 transition-colors duration-300 ${
                        batchAllDone ? 'text-emerald-700' : 'text-slate-700'
                      }`}
                    >
                      {batchAllDone && (
                        <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600 animate-check-pop" />
                      )}
                      <span className="font-mono tabular-nums font-semibold">
                        {batchDoneCount}/{batchTotalCount}
                      </span>{' '}
                      artikuj
                    </span>
                    <span className="text-slate-300">·</span>
                    <span className="font-mono tabular-nums text-slate-500">
                      {batchPickedUnits}/{batchTotalUnits} {t('pcs')}
                    </span>
                    <span
                      className={`ml-1 font-mono font-bold tabular-nums transition-colors duration-300 ${
                        batchAllDone ? 'text-emerald-700' : 'text-blue-700'
                      }`}
                    >
                      {batchProgressPct}%
                    </span>
                  </div>
                </div>
                <div className="no-print mt-3 h-2 w-full overflow-hidden rounded-full bg-slate-200/80">
                  <div
                    className={`relative h-full overflow-hidden rounded-full transition-[width,background-color] duration-500 ease-out ${
                      batchAllDone ? 'bg-emerald-600 pick-bar-sheen' : 'bg-blue-600'
                    }`}
                    style={{ width: `${batchProgressPct}%` }}
                  />
                </div>
              </div>
              <table className="w-full text-left text-sm">
                <thead className="border-b border-slate-200 bg-slate-50 text-xs font-medium text-slate-500">
                  <tr>
                    <th className="w-12 py-3 pl-6 pr-2" />
                    <th className="px-4 py-3">Rafti</th>
                    <th className="px-4 py-3">Produkti</th>
                    <th className="px-4 py-3">Porositë</th>
                    <th className="px-6 py-3 text-right">Sasia Totale</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {batchRows.map((row) => (
                    <tr
                      key={row.sku}
                      onClick={() =>
                        setBatchRows((prev) =>
                          prev.map((r) => (r.sku === row.sku ? { ...r, done: !r.done } : r))
                        )
                      }
                      className={`group cursor-pointer transition-all duration-300 ease-out ${
                        row.done ? 'bg-emerald-50/50 text-slate-400' : 'hover:bg-slate-50'
                      }`}
                    >
                      <td className="py-3 pl-6 pr-2">
                        <div
                          className={`flex h-5 w-5 items-center justify-center rounded border transition-all duration-200 ease-out ${
                            row.done
                              ? 'border-emerald-600 bg-emerald-600 text-white shadow-sm'
                              : 'border-slate-300 bg-white group-hover:border-blue-400'
                          }`}
                        >
                          <Check
                            strokeWidth={3}
                            className={`h-3 w-3 transition-all duration-200 ease-out ${
                              row.done
                                ? 'animate-check-pop opacity-100 scale-100'
                                : 'opacity-0 scale-50'
                            }`}
                          />
                        </div>
                      </td>
                      <td className="px-4 py-3">
                        <span
                          className={`inline-block rounded px-2 py-0.5 font-mono text-xs font-bold transition-colors duration-200 ${
                            row.done
                              ? 'bg-emerald-100 text-emerald-700'
                              : 'bg-slate-100 text-slate-900'
                          }`}
                        >
                          {row.location}
                        </span>
                      </td>
                      <td className="px-4 py-3">
                        <div
                          className={`font-medium transition-colors duration-200 ${
                            row.done ? 'text-slate-500 line-through' : 'text-slate-900'
                          }`}
                        >
                          {row.name}
                        </div>
                        <div
                          className={`font-mono text-xs transition-colors duration-200 ${
                            row.done ? 'text-slate-400' : 'text-slate-500'
                          }`}
                        >
                          {row.sku} · {row.barcode}
                        </div>
                      </td>
                      <td
                        className={`px-4 py-3 font-mono text-xs transition-colors duration-200 ${
                          row.done ? 'text-slate-400' : 'text-slate-600'
                        }`}
                      >
                        {row.orderNumbers.join(', ')}
                      </td>
                      <td
                        className={`px-6 py-3 text-right font-mono text-lg font-bold tabular-nums transition-colors duration-200 ${
                          row.done ? 'text-emerald-700' : 'text-slate-900'
                        }`}
                      >
                        ×{row.totalQty}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
