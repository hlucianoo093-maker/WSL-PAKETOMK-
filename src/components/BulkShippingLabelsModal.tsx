import { useMemo, useState } from 'react';
import { LayoutGrid, Printer, Trash2, X } from 'lucide-react';
import type { Order } from '../types/wms';
import { useSettings } from '../contexts/SettingsContext';
import { ShippingLabelCard } from './ShippingLabelModal';

interface BulkShippingLabelsModalProps {
  orders: Order[];
  onClose: () => void;
  onPrinted: (orderIds: string[]) => void;
}

export function BulkShippingLabelsModal({
  orders: initialOrders,
  onClose,
  onPrinted,
}: BulkShippingLabelsModalProps) {
  const { t } = useSettings();
  const [queue, setQueue] = useState<Order[]>(initialOrders);
  const [layout, setLayout] = useState<'thermal' | 'a4'>('thermal');

  const a4Sheets = useMemo(() => {
    const sheets: Order[][] = [];
    for (let i = 0; i < queue.length; i += 4) {
      sheets.push(queue.slice(i, i + 4));
    }
    return sheets;
  }, [queue]);

  const handleRemove = (id: string) => {
    setQueue((prev) => prev.filter((o) => o.id !== id));
  };

  const handlePrintAll = () => {
    if (queue.length === 0) return;
    onPrinted(queue.map((o) => o.id));
    window.print();
  };

  return (
    <div className="bulk-print-modal-root fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4 backdrop-blur-[2px]">
      <div className="bulk-print-modal-root flex max-h-[92vh] w-full max-w-4xl flex-col rounded-xl border border-slate-200 bg-white shadow-xl">
        {/* Header */}
        <div className="no-print flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 px-6 py-4">
          <div>
            <h2 className="text-base font-semibold text-slate-900">{t('bulk_print_title')}</h2>
            <p className="text-xs text-slate-500">
              <span className="font-mono font-semibold text-slate-700 tabular-nums">
                {queue.length}
              </span>{' '}
              {queue.length === 1 ? t('bulk_print_single_sub') : t('bulk_print_subtitle')}
            </p>
          </div>

          <div className="flex items-center gap-2">
            <div className="inline-flex rounded-lg bg-slate-100 p-0.5 text-xs">
              <button
                type="button"
                onClick={() => setLayout('thermal')}
                className={`inline-flex items-center gap-1.5 rounded-md px-2.5 py-1.5 font-medium transition-colors whitespace-nowrap ${
                  layout === 'thermal'
                    ? 'bg-white text-slate-900 shadow-sm'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                <Printer className="h-3.5 w-3.5" />
                {t('bulk_print_thermal')}
              </button>
              <button
                type="button"
                onClick={() => setLayout('a4')}
                className={`inline-flex items-center gap-1.5 rounded-md px-2.5 py-1.5 font-medium transition-colors whitespace-nowrap ${
                  layout === 'a4'
                    ? 'bg-white text-slate-900 shadow-sm'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                <LayoutGrid className="h-3.5 w-3.5" />
                {t('bulk_print_a4')}
              </button>
            </div>

            <button
              type="button"
              onClick={onClose}
              aria-label={t('bulk_print_close')}
              className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100 hover:text-slate-900"
            >
              <X className="h-5 w-5" />
            </button>
          </div>
        </div>

        {/* Printable Label Queue Preview */}
        <div className="print-area-flow flex-1 overflow-y-auto bg-slate-100/70 p-6">
          {queue.length === 0 ? (
            <div className="py-16 text-center text-sm text-slate-500">
              {t('bulk_print_empty')}
            </div>
          ) : layout === 'thermal' ? (
            <div className="space-y-6">
              {queue.map((order, idx) => (
                <div
                  key={order.id}
                  className="print-label-page relative mx-auto max-w-[400px] rounded-lg border border-slate-200 bg-white p-4 shadow-sm print:max-w-none print:rounded-none print:border-0 print:shadow-none"
                >
                  <div className="no-print mb-2 flex items-center justify-between text-xs text-slate-500">
                    <span className="font-mono tabular-nums">
                      #{idx + 1} · {order.orderNumber}
                    </span>
                    <button
                      type="button"
                      onClick={() => handleRemove(order.id)}
                      title={t('bulk_print_remove')}
                      className="inline-flex items-center gap-1 rounded px-1.5 py-0.5 text-slate-400 transition-colors hover:bg-red-50 hover:text-red-700"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                  <ShippingLabelCard order={order} />
                </div>
              ))}
            </div>
          ) : (
            <div className="space-y-6">
              {a4Sheets.map((sheet, sheetIdx) => (
                <div
                  key={sheetIdx}
                  className="print-a4-sheet grid grid-cols-1 gap-4 rounded-lg border border-slate-200 bg-white p-5 shadow-sm sm:grid-cols-2 print:rounded-none print:border-0 print:shadow-none"
                >
                  {sheet.map((order) => (
                    <div key={order.id} className="relative">
                      <button
                        type="button"
                        onClick={() => handleRemove(order.id)}
                        title={t('bulk_print_remove')}
                        className="no-print absolute right-2 top-2 z-10 rounded-md border border-slate-200 bg-white/95 p-1 text-slate-400 shadow-sm transition-colors hover:border-red-200 hover:bg-red-50 hover:text-red-700"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                      <ShippingLabelCard order={order} compact />
                    </div>
                  ))}
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="no-print flex flex-wrap items-center justify-between gap-3 border-t border-slate-200 px-6 py-4">
          <div className="text-xs text-slate-500">
            {layout === 'thermal'
              ? '100×150 mm · 1 / faqe'
              : `A4 · ${a4Sheets.length} ${a4Sheets.length === 1 ? 'faqe' : 'faqe'} (2×2)`}
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onClose}
              className="rounded-lg border border-slate-200 px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50 whitespace-nowrap"
            >
              {t('bulk_print_close')}
            </button>
            <button
              type="button"
              disabled={queue.length === 0}
              onClick={handlePrintAll}
              className="inline-flex items-center gap-2 rounded-lg bg-blue-700 px-4 py-2 text-sm font-medium text-white hover:bg-blue-800 disabled:opacity-40 whitespace-nowrap"
            >
              <Printer className="h-4 w-4" />
              {t('bulk_print_action')} ({queue.length})
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
