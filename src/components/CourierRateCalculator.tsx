import { useMemo, useState } from 'react';
import {
  Calculator,
  ChevronDown,
  ChevronUp,
  MapPin,
  Scale,
  Truck,
} from 'lucide-react';
import { ALL_COURIERS, type Order } from '../types/wms';
import { useSettings } from '../contexts/SettingsContext';
import {
  DESTINATION_ZONES,
  calculateCourierRate,
  compareCourierRates,
  inferZoneFromCity,
  type DestinationZone,
} from '../lib/shippingRates';

interface CourierRateCalculatorProps {
  selectedOrders: Order[];
  availableCouriers: string[];
  activeCourierFilter: string;
}

export function CourierRateCalculator({
  selectedOrders,
  availableCouriers,
  activeCourierFilter,
}: CourierRateCalculatorProps) {
  const { t, formatMoney } = useSettings();
  const [expanded, setExpanded] = useState(true);
  const [weightInput, setWeightInput] = useState('1.0');
  const [zone, setZone] = useState<DestinationZone>('national');
  const [selectedCourier, setSelectedCourier] = useState<string>(
    activeCourierFilter !== 'all' ? activeCourierFilter : ALL_COURIERS[0]
  );

  const courierOptions = useMemo(
    () => Array.from(new Set([...ALL_COURIERS, ...availableCouriers])),
    [availableCouriers]
  );

  const weightKg = useMemo(() => {
    const parsed = Number.parseFloat(weightInput.replace(',', '.'));
    return Number.isFinite(parsed) && parsed > 0 ? parsed : 0;
  }, [weightInput]);

  const effectiveWeight = weightKg > 0 ? weightKg : 0.1;

  const comparisons = useMemo(
    () => compareCourierRates(effectiveWeight, zone, availableCouriers),
    [effectiveWeight, zone, availableCouriers]
  );

  const activeEstimate = useMemo(
    () => calculateCourierRate(selectedCourier, effectiveWeight, zone),
    [selectedCourier, effectiveWeight, zone]
  );

  const cheapestTotal = comparisons[0]?.totalEur ?? activeEstimate.totalEur;

  const selectedOrdersTotalWeight = useMemo(
    () => selectedOrders.reduce((sum, o) => sum + (o.totalWeightKg || 0), 0),
    [selectedOrders]
  );

  const handleUseSelectedOrders = () => {
    if (selectedOrders.length === 0) return;
    const total = Math.max(0.1, Number(selectedOrdersTotalWeight.toFixed(2)));
    setWeightInput(total.toFixed(2));
    if (selectedOrders.length === 1) {
      setZone(inferZoneFromCity(selectedOrders[0].city));
      if (selectedOrders[0].courier) {
        setSelectedCourier(selectedOrders[0].courier);
      }
    } else {
      const city = selectedOrders[0].city;
      const allSameCity = selectedOrders.every(
        (o) => o.city.trim().toLowerCase() === city.trim().toLowerCase()
      );
      if (allSameCity) {
        setZone(inferZoneFromCity(city));
      }
      if (activeCourierFilter !== 'all') {
        setSelectedCourier(activeCourierFilter);
      }
    }
  };

  const adjustWeight = (delta: number) => {
    const next = Math.max(0.1, Number((effectiveWeight + delta).toFixed(2)));
    setWeightInput(next.toFixed(2));
  };

  const formatEta = (min: number, max: number) =>
    min === max ? `${min} ${t('rate_calc_days')}` : `${min}–${max} ${t('rate_calc_days')}`;

  return (
    <div className="no-print overflow-hidden rounded-xl border border-slate-200 bg-white">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 px-5 py-3.5">
        <div className="flex items-center gap-3">
          <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-blue-50 text-blue-700">
            <Calculator className="h-4.5 w-4.5" />
          </div>
          <div>
            <h3 className="text-sm font-semibold text-slate-900">{t('rate_calc_title')}</h3>
            <p className="text-xs text-slate-500">{t('rate_calc_subtitle')}</p>
          </div>
        </div>

        <div className="flex items-center gap-2">
          {selectedOrders.length > 0 && (
            <button
              type="button"
              onClick={handleUseSelectedOrders}
              className="inline-flex items-center gap-1.5 rounded-lg border border-blue-200 bg-blue-50 px-3 py-1.5 text-xs font-medium text-blue-700 transition-colors hover:bg-blue-100 whitespace-nowrap"
            >
              <Scale className="h-3.5 w-3.5" />
              {t('rate_calc_use_selected')} ({selectedOrdersTotalWeight.toFixed(2)} kg)
            </button>
          )}
          {!expanded && (
            <span className="font-mono text-sm font-bold text-slate-900 tabular-nums">
              {formatMoney(activeEstimate.totalEur)}
            </span>
          )}
          <button
            type="button"
            onClick={() => setExpanded((prev) => !prev)}
            aria-expanded={expanded}
            className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs font-medium text-slate-600 transition-colors hover:bg-slate-50 hover:text-slate-900 whitespace-nowrap"
          >
            {expanded ? (
              <>
                {t('rate_calc_hide')}
                <ChevronUp className="h-3.5 w-3.5" />
              </>
            ) : (
              <>
                {t('rate_calc_show')}
                <ChevronDown className="h-3.5 w-3.5" />
              </>
            )}
          </button>
        </div>
      </div>

      {expanded && (
        <div className="grid grid-cols-1 gap-5 p-5 lg:grid-cols-12">
          {/* Inputs & Active Estimate */}
          <div className="space-y-4 lg:col-span-5">
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div>
                <label
                  htmlFor="shipping-rate-weight"
                  className="mb-1 flex items-center gap-1.5 text-xs font-medium text-slate-700"
                >
                  <Scale className="h-3.5 w-3.5 text-slate-400" />
                  {t('rate_calc_weight')}
                </label>
                <div className="flex items-stretch">
                  <button
                    type="button"
                    onClick={() => adjustWeight(-0.5)}
                    className="rounded-l-lg border border-r-0 border-slate-200 bg-slate-50 px-2.5 text-sm font-medium text-slate-600 hover:bg-slate-100"
                    aria-label="-0.5 kg"
                  >
                    −
                  </button>
                  <input
                    id="shipping-rate-weight"
                    type="number"
                    min="0.05"
                    step="0.1"
                    value={weightInput}
                    onChange={(e) => setWeightInput(e.target.value)}
                    className="w-full min-w-0 border border-slate-200 bg-white px-2.5 py-2 text-center font-mono text-sm font-semibold text-slate-900 tabular-nums focus:border-blue-600 focus:outline-none"
                  />
                  <button
                    type="button"
                    onClick={() => adjustWeight(0.5)}
                    className="rounded-r-lg border border-l-0 border-slate-200 bg-slate-50 px-2.5 text-sm font-medium text-slate-600 hover:bg-slate-100"
                    aria-label="+0.5 kg"
                  >
                    +
                  </button>
                </div>
              </div>

              <div>
                <label
                  htmlFor="shipping-rate-zone"
                  className="mb-1 flex items-center gap-1.5 text-xs font-medium text-slate-700"
                >
                  <MapPin className="h-3.5 w-3.5 text-slate-400" />
                  {t('rate_calc_zone')}
                </label>
                <select
                  id="shipping-rate-zone"
                  value={zone}
                  onChange={(e) => setZone(e.target.value as DestinationZone)}
                  className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 focus:border-blue-600 focus:outline-none"
                >
                  {DESTINATION_ZONES.map((z) => (
                    <option key={z.id} value={z.id}>
                      {t(z.labelKey)}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div>
              <label
                htmlFor="shipping-rate-courier"
                className="mb-1 flex items-center gap-1.5 text-xs font-medium text-slate-700"
              >
                <Truck className="h-3.5 w-3.5 text-slate-400" />
                {t('rate_calc_courier')}
              </label>
              <select
                id="shipping-rate-courier"
                value={selectedCourier}
                onChange={(e) => setSelectedCourier(e.target.value)}
                className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 focus:border-blue-600 focus:outline-none"
              >
                {courierOptions.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>
            </div>

            <div className="rounded-lg border border-slate-200/80 bg-slate-50 p-4">
              <div className="flex items-start justify-between gap-3">
                <div>
                  <div className="text-xs font-medium text-slate-500">
                    {t('rate_calc_estimate')}
                  </div>
                  <div className="mt-0.5 text-xs text-slate-600">
                    {activeEstimate.courier} · {formatEta(activeEstimate.etaMinDays, activeEstimate.etaMaxDays)}
                  </div>
                </div>
                <div className="text-right font-mono text-2xl font-bold text-slate-900 tabular-nums transition-all duration-200">
                  {formatMoney(activeEstimate.totalEur)}
                </div>
              </div>

              <div className="mt-3 space-y-1.5 border-t border-slate-200/80 pt-3 text-xs">
                <div className="flex items-center justify-between text-slate-600">
                  <span>
                    {t('rate_calc_base')} ({t('rate_calc_included')} {activeEstimate.includedKg.toFixed(1)} kg)
                  </span>
                  <span className="font-mono font-medium text-slate-800 tabular-nums">
                    {formatMoney(activeEstimate.baseFeeEur)}
                  </span>
                </div>
                <div className="flex items-center justify-between text-slate-600">
                  <span>
                    {t('rate_calc_extra_weight')}
                    {activeEstimate.extraWeightKg > 0
                      ? ` (+${activeEstimate.extraWeightKg.toFixed(2)} kg)`
                      : ` (${t('rate_calc_no_extra')})`}
                  </span>
                  <span className="font-mono font-medium text-slate-800 tabular-nums">
                    {formatMoney(activeEstimate.extraWeightFeeEur)}
                  </span>
                </div>
              </div>
              <p className="mt-2.5 text-[11px] text-slate-400">{t('rate_calc_note')}</p>
            </div>
          </div>

          {/* Courier Comparison List */}
          <div className="flex flex-col lg:col-span-7">
            <div className="mb-2 flex items-center justify-between text-xs font-medium text-slate-600">
              <span>{t('rate_calc_compare')}</span>
              <span className="font-mono text-slate-500 tabular-nums">
                {effectiveWeight.toFixed(2)} kg
              </span>
            </div>
            <div className="divide-y divide-slate-100 overflow-hidden rounded-lg border border-slate-200">
              {comparisons.map((est, index) => {
                const isSelected = est.courier === activeEstimate.courier;
                const isCheapest = index === 0;
                const delta = Number((est.totalEur - cheapestTotal).toFixed(2));
                return (
                  <button
                    key={est.courier}
                    type="button"
                    onClick={() => setSelectedCourier(est.courier)}
                    className={`flex w-full items-center justify-between gap-3 px-4 py-3 text-left transition-colors ${
                      isSelected ? 'bg-blue-50/70' : 'bg-white hover:bg-slate-50'
                    }`}
                  >
                    <div className="min-w-0">
                      <div className="flex items-center gap-2">
                        <span
                          className={`truncate text-sm font-semibold ${
                            isSelected ? 'text-blue-900' : 'text-slate-900'
                          }`}
                        >
                          {est.courier}
                        </span>
                        {isCheapest && (
                          <span className="text-[11px] font-semibold text-emerald-700 whitespace-nowrap">
                            {t('rate_calc_cheapest')}
                          </span>
                        )}
                      </div>
                      <div className="mt-0.5 text-xs text-slate-500">
                        {formatEta(est.etaMinDays, est.etaMaxDays)}
                      </div>
                    </div>

                    <div className="shrink-0 text-right">
                      <div
                        className={`font-mono text-sm font-bold tabular-nums ${
                          isCheapest
                            ? 'text-emerald-700'
                            : isSelected
                              ? 'text-blue-800'
                              : 'text-slate-900'
                        }`}
                      >
                        {formatMoney(est.totalEur)}
                      </div>
                      <div className="font-mono text-[11px] text-slate-400 tabular-nums">
                        {delta > 0 ? `+${formatMoney(delta)}` : '—'}
                      </div>
                    </div>
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
