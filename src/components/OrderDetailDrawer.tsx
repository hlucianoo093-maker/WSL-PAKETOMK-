import { useEffect, useState } from 'react';
import {
  ArrowRight,
  CheckCircle2,
  Loader2,
  Package,
  Printer,
  RefreshCw,
  Trash2,
  Truck,
  X,
} from 'lucide-react';
import {
  formatDateShort,
  ORDER_STATUS_META,
  type CourierConfig,
  type CourierConnection,
  type Order,
  type OrderItem,
} from '../types/wms';
import { useSettings } from '../contexts/SettingsContext';
import {
  deleteOrder,
  fetchOrderItems,
  syncOrderWithCourier,
  updateOrderStatus,
} from '../services/wmsService';

interface OrderDetailDrawerProps {
  order: Order;
  couriers?: CourierConfig[];
  connections?: CourierConnection[];
  onClose: () => void;
  onGoPicking: (orderId: string) => void;
  onGoPacking: (orderId: string) => void;
  onOpenLabel: (order: Order) => void;
  onToast: (msg: string, kind?: 'ok' | 'err') => void;
}

export function OrderDetailDrawer({
  order,
  couriers = [],
  connections = [],
  onClose,
  onGoPicking,
  onGoPacking,
  onOpenLabel,
  onToast,
}: OrderDetailDrawerProps) {
  const { t, formatMoney, orderStatusLabel, boxLabel } = useSettings();
  const [items, setItems] = useState<OrderItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [acting, setActing] = useState(false);
  const [syncing, setSyncing] = useState(false);

  useEffect(() => {
    let active = true;
    setLoading(true);
    fetchOrderItems(order.id)
      .then((res) => {
        if (active) setItems(res);
      })
      .catch(() => {
        if (active) onToast('Nuk u ngarkuan artikujt e porosisë.', 'err');
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [order.id, onToast]);

  const statusMeta = ORDER_STATUS_META[order.status];
  const labelBox = boxLabel(order.boxType);

  const handleCancel = async () => {
    setActing(true);
    try {
      await updateOrderStatus(order.id, 'cancelled');
      onToast(`Porosia ${order.orderNumber} u anulua.`);
      onClose();
    } catch {
      onToast('Anulimi i porosisë dështoi.', 'err');
    } finally {
      setActing(false);
    }
  };

  const handleDelete = async () => {
    setActing(true);
    try {
      await deleteOrder(order.id);
      onToast(`Porosia ${order.orderNumber} u fshi.`);
      onClose();
    } catch {
      onToast('Fshirja e porosisë dështoi.', 'err');
    } finally {
      setActing(false);
    }
  };

  const matchedCourier = couriers.find(
    (c) =>
      c.active &&
      ((order.courierId && c.id === order.courierId) ||
        c.name.toLowerCase() === order.courier.trim().toLowerCase())
  );
  const matchedConnection = matchedCourier
    ? connections.find(
        (cn) =>
          cn.active && cn.clientId === order.clientId && cn.courierId === matchedCourier.id
      )
    : undefined;

  const handleSyncCourier = async () => {
    if (!matchedCourier || !matchedConnection) {
      onToast(t('cur_no_api_url'), 'err');
      return;
    }
    setSyncing(true);
    try {
      const res = await syncOrderWithCourier(order, matchedCourier, matchedConnection);
      if (res.ok) {
        onToast(`${t('cur_sync_ok')}: ${res.trackingNumber}`);
      } else {
        onToast(res.error || t('cur_sync_status_failed'), 'err');
      }
    } finally {
      setSyncing(false);
    }
  };

  return (
    <div className="fixed inset-0 z-40 flex justify-end bg-slate-900/35 backdrop-blur-[1px]">
      <div className="flex h-full w-full max-w-xl flex-col border-l border-slate-200 bg-white shadow-xl">
        {/* Header */}
        <div className="flex items-start justify-between border-b border-slate-200 px-6 py-5">
          <div>
            <div className="flex items-center gap-2 text-xs text-slate-500">
              <span>{order.clientName}</span>
              <span aria-hidden="true">·</span>
              <span>{order.channel}</span>
              <span aria-hidden="true">·</span>
              <span className={`font-semibold ${statusMeta.textClass}`}>
                {orderStatusLabel(order.status)}
              </span>
            </div>
            <h2 className="mt-1 font-mono text-xl font-semibold text-slate-900 tabular-nums">
              {order.orderNumber}
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100 hover:text-slate-900"
            aria-label="Mbyll"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Scrollable Content */}
        <div className="flex-1 overflow-y-auto px-6 py-5 space-y-6">
          {/* Customer & Shipping */}
          <div className="grid grid-cols-1 gap-4 border-b border-slate-200 pb-5 sm:grid-cols-2">
            <div>
              <h3 className="text-xs font-semibold text-slate-500">Marrësi</h3>
              <p className="mt-1 text-sm font-semibold text-slate-900">{order.customerName}</p>
              <p className="mt-0.5 text-sm text-slate-600">{order.shippingAddress}</p>
              <p className="text-sm font-medium text-slate-800">{order.city}</p>
              {order.customerPhone && (
                <p className="mt-1 font-mono text-xs text-slate-500 tabular-nums">
                  {order.customerPhone}
                </p>
              )}
            </div>
            <div>
              <h3 className="text-xs font-semibold text-slate-500">Dërgimi</h3>
              <p className="mt-1 text-sm font-semibold text-slate-900">{order.courier}</p>
              <p className="mt-0.5 font-mono text-xs text-slate-600 tabular-nums">
                Gjurmim: {order.trackingNumber || 'Do gjenerohet në paketim'}
              </p>
              <p className="mt-1 text-sm text-slate-600">{labelBox}</p>
              <p className="mt-0.5 font-mono text-xs text-slate-600 tabular-nums">
                COD: {formatMoney(order.codAmount)} · {t('weight')}: {order.totalWeightKg.toFixed(2)} kg
              </p>
              <div className="mt-2 flex flex-wrap items-center gap-2">
                {order.courierSyncStatus === 'synced' ? (
                  <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-emerald-700">
                    <CheckCircle2 className="h-3.5 w-3.5" />
                    {t('cur_sync_status_synced')}
                    {order.courierExternalId ? ` (${order.courierExternalId})` : ''}
                  </span>
                ) : order.courierSyncStatus === 'failed' ? (
                  <span
                    className="text-[11px] font-medium text-red-700"
                    title={order.courierSyncError || ''}
                  >
                    {t('cur_sync_status_failed')}
                  </span>
                ) : null}
                {matchedCourier && matchedConnection && matchedCourier.apiBaseUrl && (
                  <button
                    type="button"
                    disabled={syncing}
                    onClick={handleSyncCourier}
                    className="inline-flex items-center gap-1 rounded-md border border-slate-200 bg-white px-2 py-1 text-[11px] font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50"
                  >
                    <RefreshCw className={`h-3 w-3 ${syncing ? 'animate-spin' : ''}`} />
                    {order.courierSyncStatus === 'synced'
                      ? t('cur_resync_btn')
                      : t('cur_sync_btn')}
                  </button>
                )}
              </div>
            </div>
          </div>

          {/* Line Items */}
          <div>
            <div className="mb-3 flex items-center justify-between">
              <h3 className="text-sm font-semibold text-slate-900">
                Artikujt e Porosisë ({order.totalUnits} copë)
              </h3>
            </div>
            {loading ? (
              <div className="flex items-center gap-2 py-6 text-sm text-slate-500">
                <Loader2 className="h-4 w-4 animate-spin" />
                Duke ngarkuar artikujt...
              </div>
            ) : (
              <div className="overflow-hidden rounded-lg border border-slate-200">
                <table className="w-full text-left text-sm">
                  <thead className="border-b border-slate-200 bg-slate-50 text-xs font-semibold text-slate-600">
                    <tr>
                      <th className="px-3 py-2.5">Produkti</th>
                      <th className="px-3 py-2.5">Rafti</th>
                      <th className="px-3 py-2.5 text-right">Sasia</th>
                      <th className="px-3 py-2.5 text-right">Pick / Scan</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {items.map((item) => (
                      <tr key={item.id}>
                        <td className="px-3 py-2.5">
                          <div className="font-medium text-slate-900">{item.name}</div>
                          <div className="font-mono text-xs text-slate-500">
                            {item.sku} · {item.barcode}
                          </div>
                        </td>
                        <td className="px-3 py-2.5 font-mono text-xs font-semibold text-slate-700">
                          {item.location}
                        </td>
                        <td className="px-3 py-2.5 text-right font-mono font-semibold text-slate-900 tabular-nums">
                          {item.quantity}
                        </td>
                        <td className="px-3 py-2.5 text-right font-mono text-xs text-slate-600 tabular-nums">
                          {item.pickedQty}/{item.quantity} · {item.scannedQty}/{item.quantity}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>

          {/* Service Fees Breakdown */}
          <div className="border-t border-slate-200 pt-5">
            <h3 className="mb-3 text-sm font-semibold text-slate-900">Kostot e Shërbimit të Paketimit</h3>
            <div className="space-y-2 text-sm">
              <div className="flex justify-between text-slate-600">
                <span>Tarifa bazë paketimi</span>
                <span className="font-mono tabular-nums">{formatMoney(order.basePackFee)}</span>
              </div>
              <div className="flex justify-between text-slate-600">
                <span>Artikuj shtesë</span>
                <span className="font-mono tabular-nums">{formatMoney(order.extraItemFee)}</span>
              </div>
              <div className="flex justify-between text-slate-600">
                <span>Kuti / Ambalazh</span>
                <span className="font-mono tabular-nums">{formatMoney(order.packagingCost)}</span>
              </div>
              <div className="flex justify-between border-t border-slate-200 pt-2 font-semibold text-slate-900">
                <span>Totali i shërbimit</span>
                <span className="font-mono tabular-nums">{formatMoney(order.totalPackFee)}</span>
              </div>
            </div>
          </div>

          {/* Timeline */}
          <div className="border-t border-slate-200 pt-5 text-xs text-slate-600 space-y-1.5">
            <div className="flex justify-between">
              <span>Pranuar në sistem</span>
              <span className="font-mono tabular-nums">{formatDateShort(order.createdAt)}</span>
            </div>
            <div className="flex justify-between">
              <span>Përfunduar picking</span>
              <span className="font-mono tabular-nums">{formatDateShort(order.pickedAt)}</span>
            </div>
            <div className="flex justify-between">
              <span>Paketuar &amp; etiketuar</span>
              <span className="font-mono tabular-nums">{formatDateShort(order.packedAt)}</span>
            </div>
            <div className="flex justify-between">
              <span>Dorëzuar te korrieri</span>
              <span className="font-mono tabular-nums">{formatDateShort(order.shippedAt)}</span>
            </div>
          </div>

          {order.notes && (
            <div className="rounded-lg bg-slate-50 px-4 py-3 text-sm text-slate-700">
              <span className="font-semibold text-slate-900">Shënim: </span>
              {order.notes}
            </div>
          )}
        </div>

        {/* Action Footer */}
        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-200 bg-slate-50 px-6 py-4">
          <div className="flex items-center gap-2">
            {(order.status === 'new' || order.status === 'cancelled') && (
              <button
                type="button"
                disabled={acting}
                onClick={handleDelete}
                className="inline-flex items-center gap-1.5 rounded-lg border border-red-200 bg-white px-3 py-2 text-xs font-medium text-red-700 hover:bg-red-50 whitespace-nowrap"
              >
                <Trash2 className="h-3.5 w-3.5" />
                Fshi
              </button>
            )}
            {order.status !== 'shipped' && order.status !== 'cancelled' && (
              <button
                type="button"
                disabled={acting}
                onClick={handleCancel}
                className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-100 whitespace-nowrap"
              >
                Anulo
              </button>
            )}
          </div>

          <div className="flex items-center gap-2">
            {(order.status === 'packed' ||
              order.status === 'ready_to_ship' ||
              order.status === 'shipped') && (
              <button
                type="button"
                onClick={() => onOpenLabel(order)}
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3.5 py-2 text-sm font-medium text-slate-800 hover:bg-slate-100 whitespace-nowrap"
              >
                <Printer className="h-4 w-4" />
                Etiketa
              </button>
            )}
            {(order.status === 'new' || order.status === 'picking') && (
              <button
                type="button"
                onClick={() => onGoPicking(order.id)}
                className="inline-flex items-center gap-1.5 rounded-lg bg-blue-700 px-4 py-2 text-sm font-medium text-white hover:bg-blue-800 whitespace-nowrap"
              >
                <Package className="h-4 w-4" />
                Shko te Picking
                <ArrowRight className="h-4 w-4" />
              </button>
            )}
            {order.status === 'picking_done' && (
              <button
                type="button"
                onClick={() => onGoPacking(order.id)}
                className="inline-flex items-center gap-1.5 rounded-lg bg-blue-700 px-4 py-2 text-sm font-medium text-white hover:bg-blue-800 whitespace-nowrap"
              >
                <Truck className="h-4 w-4" />
                Hap në Paketim
                <ArrowRight className="h-4 w-4" />
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
