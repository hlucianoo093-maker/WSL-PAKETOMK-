import { useCallback, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  ArrowUpDown,
  Camera,
  Edit2,
  Layers,
  Loader2,
  Plus,
  Printer,
  ScanBarcode,
  Search,
  Trash2,
  X,
} from 'lucide-react';
import {
  generateEanBarcode,
  MATERIAL_CATEGORIES,
  MATERIAL_UNITS,
  type AppCurrency,
  type MaterialCategory,
  type MaterialUnit,
  type PackagingMaterial,
} from '../types/wms';
import { useSettings } from '../contexts/SettingsContext';
import type { TranslationKey } from '../i18n/translations';
import {
  adjustMaterialStock,
  createMaterial,
  deleteMaterial,
  updateMaterial,
  type MaterialInput,
} from '../services/wmsService';
import { BarcodeSvg } from '../components/BarcodeSvg';
import { CameraBarcodeModal } from '../components/CameraBarcodeModal';
import { playScanBeep } from '../lib/sound';

interface MaterialsViewProps {
  materials: PackagingMaterial[];
  isAdmin: boolean;
  onToast: (msg: string, kind?: 'ok' | 'err') => void;
}

const CATEGORY_KEY: Record<MaterialCategory, TranslationKey> = {
  box: 'mat_cat_box',
  envelope: 'mat_cat_envelope',
  tape: 'mat_cat_tape',
  wrap: 'mat_cat_wrap',
  label: 'mat_cat_label',
  other: 'mat_cat_other',
};

const UNIT_KEY: Record<MaterialUnit, TranslationKey> = {
  pcs: 'mat_unit_pcs',
  roll: 'mat_unit_roll',
  meter: 'mat_unit_meter',
  pack: 'mat_unit_pack',
  kg: 'mat_unit_kg',
};

const EMPTY_FORM: MaterialInput = {
  name: '',
  sku: '',
  barcode: '',
  category: 'box',
  unit: 'pcs',
  dimensions: '',
  stockQty: 100,
  lowStockThreshold: 25,
  unitCost: 0.45,
  supplier: '',
  active: true,
  notes: '',
};

export function MaterialsView({ materials, isAdmin, onToast }: MaterialsViewProps) {
  const { t, formatMoney, currency, exchangeRate, scanSoundDefault } = useSettings();
  const safeRate = Number.isFinite(exchangeRate) && exchangeRate > 0 ? exchangeRate : 61.5;

  const [search, setSearch] = useState('');
  const [catFilter, setCatFilter] = useState<string>('all');
  const [lowOnly, setLowOnly] = useState(false);

  const [scanInput, setScanInput] = useState('');
  const [cameraOpen, setCameraOpen] = useState(false);
  const [barcodeModal, setBarcodeModal] = useState<PackagingMaterial | null>(null);
  const scanRef = useRef<HTMLInputElement>(null);

  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<PackagingMaterial | null>(null);
  const [form, setForm] = useState<MaterialInput>(EMPTY_FORM);
  const [costCurrency, setCostCurrency] = useState<AppCurrency>(currency);
  const [busy, setBusy] = useState(false);

  const [stockModal, setStockModal] = useState<PackagingMaterial | null>(null);
  const [stockMode, setStockMode] = useState<'add' | 'use' | 'set'>('add');
  const [stockQtyDelta, setStockQtyDelta] = useState(50);

  const eurToDisplay = (eur: number, target: AppCurrency): number => {
    const n = Number.isFinite(eur) ? eur : 0;
    return target === 'MKD' ? Number((n * safeRate).toFixed(2)) : Number(n.toFixed(2));
  };

  const displayToEur = (val: number, source: AppCurrency): number => {
    const n = Number.isFinite(val) ? Math.max(0, val) : 0;
    return source === 'MKD' ? Number((n / safeRate).toFixed(4)) : Number(n.toFixed(4));
  };

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return materials.filter((m) => {
      if (catFilter !== 'all' && m.category !== catFilter) return false;
      if (lowOnly && m.stockQty > m.lowStockThreshold) return false;
      if (q) {
        return (
          m.name.toLowerCase().includes(q) ||
          (m.sku || '').toLowerCase().includes(q) ||
          (m.barcode || '').toLowerCase().includes(q) ||
          (m.supplier || '').toLowerCase().includes(q) ||
          (m.dimensions || '').toLowerCase().includes(q)
        );
      }
      return true;
    });
  }, [materials, catFilter, lowOnly, search]);

  const handleScanLookup = useCallback(
    (rawCode: string) => {
      const code = rawCode.trim();
      if (!code) return;
      const needle = code.toLowerCase();
      const matched = materials.find(
        (m) =>
          (m.barcode && m.barcode.toLowerCase() === needle) ||
          (m.sku && m.sku.toLowerCase() === needle)
      );
      setCameraOpen(false);
      setScanInput('');
      if (matched) {
        playScanBeep('ok', scanSoundDefault);
        setSearch(matched.barcode || matched.sku || matched.name);
        setCatFilter('all');
        setLowOnly(false);
        setBarcodeModal(matched);
        onToast(`${t('mat_found_toast')}: ${matched.name}`);
      } else {
        playScanBeep('error', scanSoundDefault);
        onToast(`${t('mat_not_found_toast')}: "${code}"`, 'err');
        scanRef.current?.focus();
      }
    },
    [materials, scanSoundDefault, t, onToast]
  );

  const kpis = useMemo(() => {
    const totalTypes = materials.length;
    const totalUnits = materials.reduce((s, m) => s + m.stockQty, 0);
    const lowCount = materials.filter((m) => m.stockQty <= m.lowStockThreshold).length;
    const totalValue = materials.reduce((s, m) => s + m.stockQty * m.unitCost, 0);
    return { totalTypes, totalUnits, lowCount, totalValue };
  }, [materials]);

  const openCreate = () => {
    setEditing(null);
    setForm({ ...EMPTY_FORM, barcode: generateEanBarcode() });
    setCostCurrency(currency);
    setModalOpen(true);
  };

  const openEdit = (m: PackagingMaterial) => {
    setEditing(m);
    setForm({
      name: m.name,
      sku: m.sku || '',
      barcode: m.barcode || '',
      category: m.category,
      unit: m.unit,
      dimensions: m.dimensions || '',
      stockQty: m.stockQty,
      lowStockThreshold: m.lowStockThreshold,
      unitCost: m.unitCost,
      supplier: m.supplier || '',
      active: m.active,
      notes: m.notes || '',
    });
    setCostCurrency(currency);
    setModalOpen(true);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!form.name.trim()) return;
    setBusy(true);
    try {
      if (editing) {
        await updateMaterial(editing.id, form);
      } else {
        await createMaterial(form);
      }
      onToast(t('mat_saved_toast'));
      setModalOpen(false);
    } catch {
      onToast(t('mat_error_save'), 'err');
    } finally {
      setBusy(false);
    }
  };

  const handleAdjustStock = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!stockModal) return;
    setBusy(true);
    try {
      await adjustMaterialStock(stockModal, stockMode, stockQtyDelta);
      onToast(t('mat_stock_updated'));
      setStockModal(null);
    } catch {
      onToast(t('mat_error_save'), 'err');
    } finally {
      setBusy(false);
    }
  };

  const handleDelete = async (m: PackagingMaterial) => {
    try {
      await deleteMaterial(m.id);
      onToast(t('mat_deleted_toast'));
    } catch {
      onToast(t('mat_error_save'), 'err');
    }
  };

  const previewNextQty = stockModal
    ? stockMode === 'add'
      ? Math.min(1000000, stockModal.stockQty + Math.max(0, Math.round(stockQtyDelta)))
      : stockMode === 'use'
      ? Math.max(0, stockModal.stockQty - Math.max(0, Math.round(stockQtyDelta)))
      : Math.min(1000000, Math.max(0, Math.round(stockQtyDelta)))
    : 0;

  return (
    <div className="space-y-5">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="text-lg font-semibold text-slate-900">{t('mat_heading')}</h2>
          <p className="text-sm text-slate-500">{t('mat_subheading')}</p>
        </div>
        {isAdmin && (
          <button
            type="button"
            onClick={openCreate}
            className="inline-flex items-center gap-2 rounded-lg bg-blue-700 px-4 py-2 text-sm font-medium text-white hover:bg-blue-800 whitespace-nowrap"
          >
            <Plus className="h-4 w-4" />
            {t('mat_add')}
          </button>
        )}
      </div>

      {/* KPI Strip */}
      <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        <div className="rounded-xl border border-slate-200 bg-white px-5 py-4">
          <div className="text-xs font-medium text-slate-500">{t('mat_kpi_types')}</div>
          <div className="mt-1 font-mono text-2xl font-semibold text-slate-900 tabular-nums">
            {kpis.totalTypes}
          </div>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white px-5 py-4">
          <div className="text-xs font-medium text-slate-500">{t('mat_kpi_units')}</div>
          <div className="mt-1 font-mono text-2xl font-semibold text-slate-900 tabular-nums">
            {kpis.totalUnits}
          </div>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white px-5 py-4">
          <div className="text-xs font-medium text-slate-500">{t('mat_kpi_low')}</div>
          <div
            className={`mt-1 font-mono text-2xl font-semibold tabular-nums ${
              kpis.lowCount > 0 ? 'text-amber-700' : 'text-slate-900'
            }`}
          >
            {kpis.lowCount}
          </div>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white px-5 py-4">
          <div className="text-xs font-medium text-slate-500">{t('mat_kpi_value')}</div>
          <div className="mt-1 font-mono text-2xl font-semibold text-slate-900 tabular-nums">
            {formatMoney(kpis.totalValue)}
          </div>
        </div>
      </div>

      {/* Toolbar */}
      <div className="flex flex-wrap items-center gap-3">
        <form
          onSubmit={(e) => {
            e.preventDefault();
            handleScanLookup(scanInput);
          }}
          className="flex w-full max-w-sm items-center gap-2"
        >
          <div className="relative flex-1">
            <ScanBarcode className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-blue-700" />
            <input
              ref={scanRef}
              value={scanInput}
              onChange={(e) => setScanInput(e.target.value)}
              placeholder={t('mat_scan_ph')}
              className="w-full rounded-lg border-2 border-blue-600/80 bg-white py-2 pl-9 pr-3 font-mono text-xs text-slate-900 placeholder:font-sans placeholder:text-slate-400 focus:border-blue-700 focus:outline-none focus:ring-2 focus:ring-blue-100"
            />
          </div>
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
        <div className="relative w-full max-w-xs flex-1 min-w-[180px]">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
          <input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder={t('mat_search_ph')}
            className="w-full rounded-lg border border-slate-200 bg-white py-2 pl-9 pr-3 text-sm text-slate-900 placeholder:text-slate-400 focus:border-blue-600 focus:outline-none"
          />
        </div>
        <select
          value={catFilter}
          onChange={(e) => setCatFilter(e.target.value)}
          className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-slate-700 focus:border-blue-600 focus:outline-none"
        >
          <option value="all">{t('mat_all_categories')}</option>
          {MATERIAL_CATEGORIES.map((c) => (
            <option key={c} value={c}>
              {t(CATEGORY_KEY[c])}
            </option>
          ))}
        </select>
        <button
          type="button"
          onClick={() => setLowOnly((v) => !v)}
          className={`inline-flex items-center gap-1.5 rounded-lg border px-3 py-2 text-xs font-medium transition-colors whitespace-nowrap ${
            lowOnly
              ? 'border-amber-600 bg-amber-600 text-white'
              : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
          }`}
        >
          <AlertTriangle className="h-3.5 w-3.5" />
          {t('inv_low_only')}
        </button>
      </div>

      {/* Table */}
      <div className="overflow-hidden rounded-xl border border-slate-200 bg-white">
        {filtered.length === 0 ? (
          <div className="py-16 text-center px-4">
            <Layers className="mx-auto h-10 w-10 text-slate-400" />
            <p className="mt-3 text-sm font-medium text-slate-900">{t('mat_empty_title')}</p>
            <p className="mt-1 text-xs text-slate-500 max-w-md mx-auto">{t('mat_empty_desc')}</p>
            {isAdmin && materials.length === 0 && (
              <button
                type="button"
                onClick={openCreate}
                className="mt-5 inline-flex items-center gap-2 rounded-lg bg-blue-700 px-4 py-2 text-sm font-medium text-white hover:bg-blue-800 whitespace-nowrap"
              >
                <Plus className="h-4 w-4" />
                {t('mat_add')}
              </button>
            )}
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="border-b border-slate-200 bg-slate-50 text-xs font-medium text-slate-500">
                <tr>
                  <th className="px-5 py-3">{t('mat_col_material')}</th>
                  <th className="px-4 py-3">{t('mat_col_category')}</th>
                  <th className="px-4 py-3">{t('mat_col_supplier')}</th>
                  <th className="px-4 py-3 text-right">{t('mat_col_cost')}</th>
                  <th className="px-4 py-3 text-right">{t('mat_col_stock')}</th>
                  <th className="px-4 py-3 text-right">{t('mat_col_value')}</th>
                  {isAdmin && <th className="px-5 py-3 text-right">{t('actions')}</th>}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filtered.map((m) => {
                  const isLow = m.stockQty <= m.lowStockThreshold;
                  return (
                    <tr key={m.id} className="hover:bg-slate-50/70">
                      <td className="px-5 py-3">
                        <div className="font-medium text-slate-900">{m.name}</div>
                        <div className="mt-0.5 flex flex-wrap items-center gap-2 text-xs text-slate-500">
                          {m.sku && <span className="font-mono">{m.sku}</span>}
                          {m.barcode ? (
                            <button
                              type="button"
                              onClick={() => setBarcodeModal(m)}
                              className="inline-flex items-center gap-1 font-mono text-[11px] font-medium text-blue-700 hover:underline tabular-nums"
                            >
                              <ScanBarcode className="h-3 w-3" />
                              {m.barcode}
                            </button>
                          ) : (
                            <span className="text-[11px] text-amber-700">
                              {t('mat_barcode_missing')}
                            </span>
                          )}
                          {m.dimensions && <span>· {m.dimensions}</span>}
                        </div>
                      </td>
                      <td className="px-4 py-3 text-xs text-slate-700">
                        {t(CATEGORY_KEY[m.category])}
                      </td>
                      <td className="px-4 py-3 text-xs text-slate-600">{m.supplier || '—'}</td>
                      <td className="px-4 py-3 text-right font-mono text-xs text-slate-700 tabular-nums">
                        {formatMoney(m.unitCost)}
                      </td>
                      <td className="px-4 py-3 text-right">
                        <span
                          className={`font-mono text-sm font-semibold tabular-nums ${
                            m.stockQty === 0
                              ? 'text-red-700'
                              : isLow
                              ? 'text-amber-700'
                              : 'text-slate-900'
                          }`}
                        >
                          {m.stockQty}
                        </span>
                        <span className="ml-1 text-xs text-slate-500">{t(UNIT_KEY[m.unit])}</span>
                        {isLow && (
                          <div className="text-[10px] font-medium text-amber-700">
                            {m.stockQty === 0 ? t('inv_out_of_stock') : t('inv_low_stock')}
                          </div>
                        )}
                      </td>
                      <td className="px-4 py-3 text-right font-mono text-xs font-medium text-slate-900 tabular-nums">
                        {formatMoney(m.stockQty * m.unitCost)}
                      </td>
                      {isAdmin && (
                        <td className="px-5 py-3">
                          <div className="flex items-center justify-end gap-1">
                            <button
                              type="button"
                              onClick={() => {
                                setStockModal(m);
                                setStockMode('add');
                                setStockQtyDelta(50);
                              }}
                              title={t('inv_stock_btn')}
                              className="inline-flex items-center gap-1 rounded-md border border-slate-200 bg-white px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-50 whitespace-nowrap"
                            >
                              <ArrowUpDown className="h-3 w-3" />
                              {t('inv_stock_btn')}
                            </button>
                            <button
                              type="button"
                              onClick={() => setBarcodeModal(m)}
                              disabled={!m.barcode}
                              title={t('mat_print_barcode')}
                              className="rounded-md p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-900 disabled:opacity-40"
                            >
                              <Printer className="h-4 w-4" />
                            </button>
                            <button
                              type="button"
                              onClick={() => openEdit(m)}
                              title={t('edit')}
                              className="rounded-md p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-900"
                            >
                              <Edit2 className="h-4 w-4" />
                            </button>
                            <button
                              type="button"
                              onClick={() => handleDelete(m)}
                              title={t('delete')}
                              className="rounded-md p-1.5 text-slate-400 hover:bg-red-50 hover:text-red-700"
                            >
                              <Trash2 className="h-4 w-4" />
                            </button>
                          </div>
                        </td>
                      )}
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Create / Edit Material Modal */}
      {modalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/45 p-4 backdrop-blur-[2px]">
          <div className="flex max-h-[90vh] w-full max-w-xl flex-col rounded-xl border border-slate-200 bg-white shadow-xl">
            <div className="flex items-center justify-between border-b border-slate-200 px-6 py-4">
              <h2 className="text-base font-semibold text-slate-900">
                {editing ? t('mat_edit') : t('mat_add')}
              </h2>
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100"
                aria-label={t('close')}
              >
                <X className="h-5 w-5" />
              </button>
            </div>
            <form onSubmit={handleSubmit} className="flex-1 overflow-y-auto px-6 py-5 space-y-4">
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <div className="sm:col-span-2">
                  <label className="block text-xs font-medium text-slate-700">
                    {t('mat_name')} *
                  </label>
                  <input
                    required
                    minLength={2}
                    value={form.name}
                    onChange={(e) => setForm({ ...form, name: e.target.value })}
                    placeholder="p.sh. Kuti e mesme (M)"
                    className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2 text-sm focus:border-blue-600 focus:outline-none"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700">
                    {t('mat_col_category')}
                  </label>
                  <select
                    value={form.category}
                    onChange={(e) =>
                      setForm({ ...form, category: e.target.value as MaterialCategory })
                    }
                    className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm focus:border-blue-600 focus:outline-none"
                  >
                    {MATERIAL_CATEGORIES.map((c) => (
                      <option key={c} value={c}>
                        {t(CATEGORY_KEY[c])}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700">
                    {t('mat_unit_label')}
                  </label>
                  <select
                    value={form.unit}
                    onChange={(e) => setForm({ ...form, unit: e.target.value as MaterialUnit })}
                    className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm focus:border-blue-600 focus:outline-none"
                  >
                    {MATERIAL_UNITS.map((u) => (
                      <option key={u} value={u}>
                        {t(UNIT_KEY[u])}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700">{t('mat_sku')}</label>
                  <input
                    value={form.sku}
                    onChange={(e) => setForm({ ...form, sku: e.target.value })}
                    placeholder="MAT-BOX-M"
                    className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2 font-mono text-sm uppercase focus:border-blue-600 focus:outline-none"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700">
                    {t('mat_barcode')} *
                  </label>
                  <div className="mt-1 flex gap-2">
                    <input
                      required
                      value={form.barcode || ''}
                      onChange={(e) => setForm({ ...form, barcode: e.target.value })}
                      className="flex-1 min-w-0 rounded-lg border border-slate-200 px-3 py-2 font-mono text-sm tabular-nums focus:border-blue-600 focus:outline-none"
                    />
                    <button
                      type="button"
                      onClick={() => setForm({ ...form, barcode: generateEanBarcode() })}
                      className="rounded-lg border border-slate-200 px-2.5 text-xs font-medium text-slate-700 hover:bg-slate-50 whitespace-nowrap"
                    >
                      {t('mat_generate_barcode')}
                    </button>
                  </div>
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700">
                    {t('mat_dimensions')}
                  </label>
                  <input
                    value={form.dimensions}
                    onChange={(e) => setForm({ ...form, dimensions: e.target.value })}
                    placeholder="30×22×15 cm"
                    className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2 text-sm focus:border-blue-600 focus:outline-none"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700">
                    {t('mat_col_stock')}
                  </label>
                  <input
                    type="number"
                    min="0"
                    value={form.stockQty}
                    onChange={(e) => setForm({ ...form, stockQty: Number(e.target.value) || 0 })}
                    className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2 font-mono text-sm tabular-nums focus:border-blue-600 focus:outline-none"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700">
                    {t('mat_low_threshold')}
                  </label>
                  <input
                    type="number"
                    min="0"
                    value={form.lowStockThreshold}
                    onChange={(e) =>
                      setForm({ ...form, lowStockThreshold: Number(e.target.value) || 0 })
                    }
                    className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2 font-mono text-sm tabular-nums focus:border-blue-600 focus:outline-none"
                  />
                </div>
              </div>

              {/* Cost with EUR / MKD selector */}
              <div className="rounded-lg border border-slate-200 bg-slate-50 p-3.5">
                <div className="flex flex-wrap items-center justify-between gap-2 mb-2">
                  <label className="text-xs font-semibold text-slate-800">
                    {t('mat_col_cost')} ({costCurrency === 'MKD' ? 'ден' : '€'})
                  </label>
                  <div className="inline-flex rounded-lg bg-slate-200/70 p-0.5 text-[11px] font-semibold">
                    <button
                      type="button"
                      onClick={() => setCostCurrency('EUR')}
                      className={`rounded-md px-2.5 py-0.5 transition-colors ${
                        costCurrency === 'EUR'
                          ? 'bg-white text-slate-900 shadow-sm'
                          : 'text-slate-600 hover:text-slate-900'
                      }`}
                    >
                      EUR (€)
                    </button>
                    <button
                      type="button"
                      onClick={() => setCostCurrency('MKD')}
                      className={`rounded-md px-2.5 py-0.5 transition-colors ${
                        costCurrency === 'MKD'
                          ? 'bg-white text-slate-900 shadow-sm'
                          : 'text-slate-600 hover:text-slate-900'
                      }`}
                    >
                      MKD (ден)
                    </button>
                  </div>
                </div>
                <div className="flex items-center gap-3">
                  <input
                    type="number"
                    step={costCurrency === 'MKD' ? '1' : '0.01'}
                    min="0"
                    value={eurToDisplay(form.unitCost, costCurrency)}
                    onChange={(e) =>
                      setForm({
                        ...form,
                        unitCost: displayToEur(Number(e.target.value), costCurrency),
                      })
                    }
                    className="w-40 rounded-lg border border-slate-200 bg-white px-3 py-1.5 font-mono text-sm tabular-nums focus:border-blue-600 focus:outline-none"
                  />
                  <span className="font-mono text-xs text-slate-500 tabular-nums">
                    {costCurrency === 'MKD'
                      ? `≈ ${form.unitCost.toFixed(2)} €`
                      : `≈ ${Math.round(form.unitCost * safeRate)} ден`}
                  </span>
                </div>
              </div>

              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <div>
                  <label className="block text-xs font-medium text-slate-700">
                    {t('mat_supplier')}
                  </label>
                  <input
                    value={form.supplier}
                    onChange={(e) => setForm({ ...form, supplier: e.target.value })}
                    className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2 text-sm focus:border-blue-600 focus:outline-none"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700">{t('notes')}</label>
                  <input
                    value={form.notes}
                    onChange={(e) => setForm({ ...form, notes: e.target.value })}
                    className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2 text-sm focus:border-blue-600 focus:outline-none"
                  />
                </div>
              </div>

              <label className="inline-flex items-center gap-2 text-sm text-slate-700">
                <input
                  type="checkbox"
                  checked={form.active}
                  onChange={(e) => setForm({ ...form, active: e.target.checked })}
                  className="h-4 w-4 rounded border-slate-300 text-blue-700 focus:ring-blue-600"
                />
                {t('active')}
              </label>

              <div className="flex justify-end gap-2 border-t border-slate-200 pt-4">
                <button
                  type="button"
                  onClick={() => setModalOpen(false)}
                  className="rounded-lg border border-slate-200 px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
                >
                  {t('cancel')}
                </button>
                <button
                  type="submit"
                  disabled={busy}
                  className="inline-flex items-center gap-2 rounded-lg bg-blue-700 px-4 py-2 text-sm font-medium text-white hover:bg-blue-800 disabled:opacity-60 whitespace-nowrap"
                >
                  {busy && <Loader2 className="h-4 w-4 animate-spin" />}
                  {editing ? t('save_changes') : t('mat_add')}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Stock Adjustment Modal */}
      {stockModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/45 p-4 backdrop-blur-[2px]">
          <div className="w-full max-w-md rounded-xl border border-slate-200 bg-white shadow-xl">
            <div className="flex items-center justify-between border-b border-slate-200 px-6 py-4">
              <div>
                <h2 className="text-base font-semibold text-slate-900">
                  {t('mat_stock_modal_title')}
                </h2>
                <p className="text-xs text-slate-500">
                  {stockModal.name} ·{' '}
                  <span className="font-mono font-semibold">
                    {stockModal.stockQty} {t(UNIT_KEY[stockModal.unit])}
                  </span>
                </p>
              </div>
              <button
                type="button"
                onClick={() => setStockModal(null)}
                className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
            <form onSubmit={handleAdjustStock} className="space-y-4 px-6 py-5">
              <div className="grid grid-cols-3 gap-1.5 rounded-lg bg-slate-100 p-1 text-xs font-medium">
                {(['add', 'use', 'set'] as const).map((mode) => (
                  <button
                    key={mode}
                    type="button"
                    onClick={() => setStockMode(mode)}
                    className={`rounded-md py-1.5 transition-colors ${
                      stockMode === mode
                        ? 'bg-white text-slate-900 shadow-sm'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    {mode === 'add'
                      ? t('mat_mode_add')
                      : mode === 'use'
                      ? t('mat_mode_use')
                      : t('mat_mode_set')}
                  </button>
                ))}
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700">
                  {t('bill_qty')} ({t(UNIT_KEY[stockModal.unit])})
                </label>
                <input
                  type="number"
                  min="0"
                  required
                  value={stockQtyDelta}
                  onChange={(e) => setStockQtyDelta(Number(e.target.value) || 0)}
                  className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2 font-mono text-sm tabular-nums focus:border-blue-600 focus:outline-none"
                />
                <div className="mt-1.5 text-xs text-slate-500 font-mono tabular-nums">
                  {stockModal.stockQty} → <span className="font-semibold text-slate-900">{previewNextQty}</span>{' '}
                  {t(UNIT_KEY[stockModal.unit])}
                </div>
              </div>
              <div className="flex justify-end gap-2 border-t border-slate-200 pt-4">
                <button
                  type="button"
                  onClick={() => setStockModal(null)}
                  className="rounded-lg border border-slate-200 px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
                >
                  {t('cancel')}
                </button>
                <button
                  type="submit"
                  disabled={busy}
                  className="inline-flex items-center gap-2 rounded-lg bg-blue-700 px-4 py-2 text-sm font-medium text-white hover:bg-blue-800 disabled:opacity-60"
                >
                  {busy && <Loader2 className="h-4 w-4 animate-spin" />}
                  {t('save')}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Printable Material Barcode Label Modal */}
      {barcodeModal && barcodeModal.barcode && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/45 p-4 backdrop-blur-[2px]">
          <div className="w-full max-w-sm rounded-xl border border-slate-200 bg-white p-6 text-center shadow-xl">
            <div className="print-area">
              <div className="text-xs text-slate-500">
                {t(CATEGORY_KEY[barcodeModal.category])}
                {barcodeModal.dimensions ? ` · ${barcodeModal.dimensions}` : ''}
              </div>
              <div className="mt-1 text-base font-semibold text-slate-900">{barcodeModal.name}</div>
              {barcodeModal.sku && (
                <div className="mt-0.5 font-mono text-xs text-slate-600">{barcodeModal.sku}</div>
              )}
              <div className="mt-5 flex justify-center">
                <BarcodeSvg value={barcodeModal.barcode} height={64} />
              </div>
            </div>
            <div className="no-print mt-6 flex justify-center gap-2">
              <button
                type="button"
                onClick={() => setBarcodeModal(null)}
                className="rounded-lg border border-slate-200 px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
              >
                {t('close')}
              </button>
              <button
                type="button"
                onClick={() => window.print()}
                className="inline-flex items-center gap-1.5 rounded-lg bg-blue-700 px-4 py-2 text-sm font-medium text-white hover:bg-blue-800"
              >
                <Printer className="h-4 w-4" />
                {t('print')}
              </button>
            </div>
          </div>
        </div>
      )}

      {cameraOpen && (
        <CameraBarcodeModal
          onScan={handleScanLookup}
          onClose={() => setCameraOpen(false)}
        />
      )}
    </div>
  );
}
