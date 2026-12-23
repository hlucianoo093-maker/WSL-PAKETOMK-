import { Printer, X } from 'lucide-react';
import { formatDateOnly, type Order } from '../types/wms';
import { useSettings } from '../contexts/SettingsContext';
import { BarcodeSvg } from './BarcodeSvg';

interface ShippingLabelModalProps {
  order: Order;
  onClose: () => void;
}

export function ShippingLabelCard({
  order,
  compact = false,
}: {
  order: Order;
  compact?: boolean;
}) {
  const { t, formatMoney, boxLabel, warehouseName } = useSettings();
  const labelBox = boxLabel(order.boxType);
  const tracking = order.trackingNumber || `PF-${order.orderNumber}`;

  return (
    <div
      className={`mx-auto w-full rounded border-2 border-slate-900 bg-white text-slate-900 ${
        compact ? 'max-w-none' : 'max-w-[360px]'
      }`}
    >
      {/* Header row */}
      <div
        className={`flex items-center justify-between border-b-2 border-slate-900 ${
          compact ? 'px-3 py-2' : 'px-4 py-3'
        }`}
      >
        <div>
          <div className="text-[10px] font-semibold tracking-wider text-slate-600 uppercase">
            Korrieri
          </div>
          <div className={`${compact ? 'text-sm' : 'text-base'} font-bold leading-tight`}>
            {order.courier}
          </div>
        </div>
        <div className="text-right">
          <div className="font-mono text-xs font-semibold text-slate-600">
            {order.orderNumber}
          </div>
          <div className="text-[11px] text-slate-500">
            {formatDateOnly(order.packedAt || order.createdAt)}
          </div>
        </div>
      </div>

      {/* Sender */}
      <div
        className={`border-b border-slate-900 text-xs ${compact ? 'px-3 py-1.5' : 'px-4 py-2.5'}`}
      >
        <span className="font-semibold text-slate-500">SENDER: </span>
        <span className="font-semibold text-slate-900">{order.clientName}</span>
        <span className="text-slate-500"> · {warehouseName}</span>
      </div>

      {/* Recipient */}
      <div className={`border-b-2 border-slate-900 ${compact ? 'px-3 py-2.5' : 'px-4 py-4'}`}>
        <div className="text-[10px] font-semibold tracking-wider text-slate-500 uppercase">
          {t('recipient')}
        </div>
        <div className={`mt-0.5 font-bold leading-tight ${compact ? 'text-base' : 'text-lg'}`}>
          {order.customerName}
        </div>
        <div className={`mt-0.5 text-slate-800 ${compact ? 'text-xs' : 'text-sm'}`}>
          {order.shippingAddress}
        </div>
        <div className={`mt-0.5 font-bold ${compact ? 'text-sm' : 'text-base'}`}>
          {order.city}
        </div>
        {order.customerPhone && (
          <div className="mt-1 font-mono text-xs text-slate-700 tabular-nums">
            Tel: {order.customerPhone}
          </div>
        )}
      </div>

      {/* Meta Grid */}
      <div className="grid grid-cols-3 divide-x divide-slate-900 border-b-2 border-slate-900 text-center">
        <div className={compact ? 'px-1.5 py-1.5' : 'px-2 py-2.5'}>
          <div className="text-[10px] font-semibold text-slate-500 uppercase">{t('weight')}</div>
          <div className={`mt-0.5 font-mono font-bold tabular-nums ${compact ? 'text-xs' : 'text-sm'}`}>
            {order.totalWeightKg.toFixed(2)} kg
          </div>
        </div>
        <div className={compact ? 'px-1.5 py-1.5' : 'px-2 py-2.5'}>
          <div className="text-[10px] font-semibold text-slate-500 uppercase">{t('ord_col_items')}</div>
          <div className={`mt-0.5 font-mono font-bold tabular-nums ${compact ? 'text-xs' : 'text-sm'}`}>
            {order.totalUnits} {t('pcs')}
          </div>
        </div>
        <div className={compact ? 'px-1.5 py-1.5' : 'px-2 py-2.5'}>
          <div className="text-[10px] font-semibold text-slate-500 uppercase">COD</div>
          <div className={`mt-0.5 font-mono font-bold tabular-nums ${compact ? 'text-xs' : 'text-sm'}`}>
            {formatMoney(order.codAmount)}
          </div>
        </div>
      </div>

      {/* Package Info */}
      <div
        className={`border-b border-slate-900 text-xs text-slate-700 space-y-0.5 ${
          compact ? 'px-3 py-1.5' : 'px-4 py-2'
        }`}
      >
        <div className="flex justify-between gap-2">
          <span className="font-medium truncate">
            {order.materialName || labelBox}
          </span>
          <span className="shrink-0">{order.channel}</span>
        </div>
        {order.materialBarcode && (
          <div className="font-mono text-[10px] text-slate-500">
            MAT: {order.materialBarcode}
          </div>
        )}
      </div>

      {/* Real Code 128B Barcode */}
      <div className={compact ? 'px-3 py-3' : 'px-4 py-5'}>
        <BarcodeSvg value={tracking} height={compact ? 46 : 58} showText />
      </div>
    </div>
  );
}

export function ShippingLabelModal({ order, onClose }: ShippingLabelModalProps) {
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4 backdrop-blur-[2px]">
      <div className="w-full max-w-md rounded-xl border border-slate-200 bg-white shadow-xl">
        <div className="no-print flex items-center justify-between border-b border-slate-200 px-5 py-4">
          <div>
            <h2 className="text-base font-semibold text-slate-900">Etiketa e Dërgimit</h2>
            <p className="text-xs text-slate-500">Format termik 100×150 mm · Gati për printim</p>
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

        {/* Printable Label Surface */}
        <div className="print-area p-6">
          <ShippingLabelCard order={order} />
        </div>

        <div className="no-print flex items-center justify-end gap-2 border-t border-slate-200 px-5 py-4">
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg border border-slate-200 px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50 whitespace-nowrap"
          >
            Mbyll
          </button>
          <button
            type="button"
            onClick={() => window.print()}
            className="inline-flex items-center gap-2 rounded-lg bg-blue-700 px-4 py-2 text-sm font-medium text-white hover:bg-blue-800 whitespace-nowrap"
          >
            <Printer className="h-4 w-4" />
            Printo Etiketën
          </button>
        </div>
      </div>
    </div>
  );
}
