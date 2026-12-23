import { useMemo, useState } from 'react';
import { AlertTriangle, ArrowRight, X } from 'lucide-react';
import type { Product } from '../types/wms';
import { useSettings } from '../contexts/SettingsContext';

interface LowStockBannerProps {
  products: Product[];
  actionLabel?: string;
  onAction?: () => void;
  dismissible?: boolean;
}

export function LowStockBanner({
  products,
  actionLabel,
  onAction,
  dismissible = true,
}: LowStockBannerProps) {
  const { t } = useSettings();
  const [dismissed, setDismissed] = useState(false);

  const sorted = useMemo(
    () => [...products].sort((a, b) => a.stockQty - b.stockQty),
    [products]
  );

  const outOfStockCount = useMemo(
    () => sorted.filter((p) => p.stockQty === 0).length,
    [sorted]
  );

  if (sorted.length === 0 || dismissed) return null;

  const hasCritical = outOfStockCount > 0;
  const preview = sorted.slice(0, 4);
  const remaining = sorted.length - preview.length;

  return (
    <div
      role="alert"
      className={`flex flex-wrap items-start justify-between gap-3 rounded-xl border px-4 py-3.5 sm:items-center ${
        hasCritical
          ? 'border-red-200 bg-red-50/80 text-red-950'
          : 'border-amber-200 bg-amber-50/80 text-amber-950'
      }`}
    >
      <div className="flex min-w-0 flex-1 items-start gap-3">
        <div
          className={`mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-lg ${
            hasCritical ? 'bg-red-100 text-red-700' : 'bg-amber-100 text-amber-700'
          }`}
        >
          <AlertTriangle className="h-4 w-4" />
        </div>
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-sm font-semibold">
            <span>
              <span className="font-mono tabular-nums">{sorted.length}</span>{' '}
              {sorted.length === 1 ? t('low_banner_single') : t('low_banner_plural')}
            </span>
            {outOfStockCount > 0 && (
              <span className="font-mono text-xs font-semibold text-red-700 tabular-nums">
                · {outOfStockCount} {t('inv_out_of_stock').toLowerCase()}
              </span>
            )}
          </div>
          <p
            className={`mt-0.5 text-xs ${
              hasCritical ? 'text-red-900/80' : 'text-amber-900/80'
            }`}
          >
            {preview.map((p, idx) => (
              <span key={p.id}>
                {idx > 0 && <span className="mx-1.5 opacity-40">·</span>}
                <span className="font-medium">{p.name}</span>{' '}
                <span className="font-mono tabular-nums">
                  ({p.stockQty}/{p.lowStockThreshold})
                </span>
              </span>
            ))}
            {remaining > 0 && (
              <span className="ml-1.5 font-mono font-medium tabular-nums">
                +{remaining}
              </span>
            )}
          </p>
        </div>
      </div>

      <div className="flex shrink-0 items-center gap-2 pl-11 sm:pl-0">
        {onAction && actionLabel && (
          <button
            type="button"
            onClick={onAction}
            className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-medium text-white transition-colors whitespace-nowrap ${
              hasCritical
                ? 'bg-red-700 hover:bg-red-800'
                : 'bg-amber-700 hover:bg-amber-800'
            }`}
          >
            {actionLabel}
            <ArrowRight className="h-3.5 w-3.5" />
          </button>
        )}
        {dismissible && (
          <button
            type="button"
            onClick={() => setDismissed(true)}
            aria-label={t('low_banner_dismiss')}
            className={`rounded-lg p-1.5 transition-colors ${
              hasCritical
                ? 'text-red-600 hover:bg-red-100 hover:text-red-800'
                : 'text-amber-700 hover:bg-amber-100 hover:text-amber-900'
            }`}
          >
            <X className="h-4 w-4" />
          </button>
        )}
      </div>
    </div>
  );
}
