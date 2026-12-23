import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Camera,
  CheckCircle2,
  Layers,
  Loader2,
  PackageCheck,
  Printer,
  ScanBarcode,
  Volume2,
  VolumeX,
} from 'lucide-react';
import {
  ALL_COURIERS,
  BOX_OPTIONS,
  boxFeeForClient,
  type BoxType,
  type ClientBusiness,
  type Order,
  type OrderItem,
  type PackagingMaterial,
  type Product,
} from '../types/wms';
import { useSettings } from '../contexts/SettingsContext';
import { confirmOrderPacking, fetchOrderItems, logAuditEvent } from '../services/wmsService';
import { playScanBeep } from '../lib/sound';
import { CameraBarcodeModal } from '../components/CameraBarcodeModal';

interface PackingViewProps {
  clients: ClientBusiness[];
  products: Product[];
  orders: Order[];
  materials: PackagingMaterial[];
  activeClientId: string;
  initialOrderId?: string | null;
  onClearInitialOrder?: () => void;
  onOpenLabel: (order: Order) => void;
  onToast: (msg: string, kind?: 'ok' | 'err') => void;
}

function inferBoxTypeFromMaterial(m: PackagingMaterial): Exclude<BoxType, ''> {
  if (m.category === 'envelope') return 'envelope';
  const hay = `${m.name} ${m.dimensions || ''} ${m.sku || ''}`.toLowerCase();
  if (hay.includes('(s)') || hay.includes('small') || hay.includes('vogël') || hay.includes('мала')) {
    return 'small';
  }
  if (hay.includes('(l)') || hay.includes('large') || hay.includes('madhe') || hay.includes('голема')) {
    return 'large';
  }
  return 'medium';
}

export function PackingView({
  clients,
  products,
  orders,
  materials,
  activeClientId,
  initialOrderId,
  onClearInitialOrder,
  onOpenLabel,
  onToast,
}: PackingViewProps) {
  const { t, formatMoney, boxLabel, scanSoundDefault } = useSettings();
  const queue = useMemo(
    () =>
      orders.filter(
        (o) =>
          (activeClientId === 'all' || o.clientId === activeClientId) &&
          (o.status === 'picking_done' || o.status === 'picking' || o.status === 'new')
      ),
    [orders, activeClientId]
  );

  const activeMaterials = useMemo(() => materials.filter((m) => m.active), [materials]);

  const [selectedId, setSelectedId] = useState<string | null>(initialOrderId || null);
  const [items, setItems] = useState<OrderItem[]>([]);
  const [loading, setLoading] = useState(false);
  const [busy, setBusy] = useState(false);

  // 3-step packing state: scanned material + unified barcode input + camera
  const [selectedMaterialId, setSelectedMaterialId] = useState<string | null>(null);
  const [scanInput, setScanInput] = useState('');
  const [cameraOpen, setCameraOpen] = useState(false);
  const [scanFeedback, setScanFeedback] = useState<{ kind: 'ok' | 'err'; text: string } | null>(
    null
  );
  const [soundEnabled, setSoundEnabled] = useState(scanSoundDefault);
  const [boxType, setBoxType] = useState<Exclude<BoxType, ''>>('small');
  const [courier, setCourier] = useState<string>(ALL_COURIERS[0]);

  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (initialOrderId) {
      setSelectedId(initialOrderId);
      onClearInitialOrder?.();
    } else if (!selectedId && queue.length > 0) {
      setSelectedId(queue[0].id);
    }
  }, [initialOrderId, queue, selectedId, onClearInitialOrder]);

  const activeOrder = useMemo(
    () => queue.find((o) => o.id === selectedId) || null,
    [queue, selectedId]
  );

  const activeClient = useMemo(
    () => clients.find((c) => c.id === activeOrder?.clientId),
    [clients, activeOrder]
  );

  const selectedMaterial = useMemo(
    () => activeMaterials.find((m) => m.id === selectedMaterialId) || null,
    [activeMaterials, selectedMaterialId]
  );

  const productsMap = useMemo(() => new Map(products.map((p) => [p.id, p])), [products]);

  useEffect(() => {
    if (!activeOrder) {
      setItems([]);
      return;
    }
    setCourier(activeOrder.courier || ALL_COURIERS[0]);
    setScanFeedback(null);
    setScanInput('');
    setSelectedMaterialId(null);
    let mounted = true;
    setLoading(true);
    fetchOrderItems(activeOrder.id)
      .then((res) => {
        if (mounted) setItems(res);
      })
      .catch(() => {
        if (mounted) onToast('Nuk u ngarkuan artikujt e porosisë.', 'err');
      })
      .finally(() => {
        if (mounted) {
          setLoading(false);
          inputRef.current?.focus();
        }
      });
    return () => {
      mounted = false;
    };
  }, [activeOrder?.id]);

  const selectMaterial = useCallback(
    (mat: PackagingMaterial) => {
      setSelectedMaterialId(mat.id);
      setBoxType(inferBoxTypeFromMaterial(mat));
      playScanBeep('ok', soundEnabled);
      setScanFeedback({
        kind: 'ok',
        text: `${t('pack_mat_ok_msg')} (${mat.name})`,
      });
      void logAuditEvent({
        category: 'scan',
        action: 'material_scanned',
        entityType: 'material',
        entityId: mat.id,
        entityLabel: mat.barcode || mat.sku || mat.name,
        summary: `Skanoi materialin "${mat.name}"${activeOrder ? ` për ${activeOrder.orderNumber}` : ''}`,
        metadata: `Barkod: ${mat.barcode || mat.sku || '—'}`,
      });
      inputRef.current?.focus();
    },
    [soundEnabled, t, activeOrder]
  );

  const handleScanCode = useCallback(
    (rawCode: string) => {
      const code = rawCode.trim();
      if (!code) return;
      const needle = code.toLowerCase();
      setCameraOpen(false);

      // 1. Check if the scanned barcode matches a packaging material first
      const matMatch = activeMaterials.find(
        (m) =>
          (m.barcode && m.barcode.toLowerCase() === needle) ||
          (m.sku && m.sku.toLowerCase() === needle)
      );
      if (matMatch) {
        selectMaterial(matMatch);
        setScanInput('');
        return;
      }

      // 2. Otherwise match against the order's product items
      const matchIndex = items.findIndex(
        (i) => i.barcode.toLowerCase() === needle || i.sku.toLowerCase() === needle
      );
      if (matchIndex === -1) {
        playScanBeep('error', soundEnabled);
        setScanFeedback({
          kind: 'err',
          text: `${t('pack_mat_not_found')} / produkti: "${code}"`,
        });
        setScanInput('');
        return;
      }

      const item = items[matchIndex];
      if (item.scannedQty >= item.quantity) {
        playScanBeep('error', soundEnabled);
        setScanFeedback({
          kind: 'err',
          text: `"${item.name}" (${item.quantity}/${item.quantity}) ✓`,
        });
        setScanInput('');
        return;
      }

      const updated = items.map((it, idx) =>
        idx === matchIndex ? { ...it, scannedQty: it.scannedQty + 1 } : it
      );
      setItems(updated);
      const doneAll = updated.every((it) => it.scannedQty >= it.quantity);
      playScanBeep(doneAll ? 'complete' : 'ok', soundEnabled);
      setScanFeedback({
        kind: 'ok',
        text: doneAll
          ? selectedMaterial
            ? `${item.name} (${item.scannedQty + 1}/${item.quantity}) — ${t('pack_confirm_btn')}!`
            : t('pack_mat_required')
          : `OK: ${item.name} (${item.scannedQty + 1}/${item.quantity})`,
      });
      void logAuditEvent({
        category: 'scan',
        action: 'product_scanned',
        entityType: 'order',
        entityId: activeOrder?.id || item.productId,
        entityLabel: activeOrder?.orderNumber || item.sku,
        summary: `Skanoi produktin "${item.name}" (${item.scannedQty + 1}/${item.quantity})`,
        metadata: `SKU: ${item.sku} · Barkod: ${item.barcode}`,
      });
      setScanInput('');
    },
    [activeMaterials, items, soundEnabled, selectedMaterial, selectMaterial, t, activeOrder]
  );

  const handleScanSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    handleScanCode(scanInput);
  };

  const totalRequired = items.reduce((s, i) => s + i.quantity, 0);
  const totalScanned = items.reduce((s, i) => s + i.scannedQty, 0);
  const allVerified = items.length > 0 && items.every((i) => i.scannedQty >= i.quantity);

  const selectedBoxMeta = BOX_OPTIONS.find((b) => b.value === boxType) || BOX_OPTIONS[1];
  const boxCost =
    selectedMaterial && selectedMaterial.unitCost > 0
      ? Number(selectedMaterial.unitCost.toFixed(2))
      : boxFeeForClient(activeClient, boxType);
  const estWeight = Number(
    (items.reduce((s, i) => s + i.weightKg * i.quantity, 0) + selectedBoxMeta.tareKg).toFixed(2)
  );
  const estPackFee = activeOrder
    ? Number((activeOrder.basePackFee + activeOrder.extraItemFee + boxCost).toFixed(2))
    : 0;

  const handleConfirmPacking = async () => {
    if (!activeOrder) return;
    setBusy(true);
    try {
      const { trackingNumber, packagingCost } = await confirmOrderPacking(
        activeOrder,
        items,
        productsMap,
        activeClient,
        boxType,
        selectedBoxMeta.tareKg,
        courier,
        selectedMaterial
      );
      playScanBeep('complete', soundEnabled);
      onToast(
        selectedMaterial
          ? `${activeOrder.orderNumber} ✓ (${selectedMaterial.name})`
          : `${activeOrder.orderNumber} ✓`
      );
      onOpenLabel({
        ...activeOrder,
        status: 'ready_to_ship',
        boxType,
        materialId: selectedMaterial?.id,
        materialName: selectedMaterial?.name,
        materialBarcode: selectedMaterial?.barcode || selectedMaterial?.sku,
        packagingCost,
        totalPackFee: Number((activeOrder.basePackFee + activeOrder.extraItemFee + packagingCost).toFixed(2)),
        totalWeightKg: estWeight,
        trackingNumber,
        courier,
      });
      setSelectedId(null);
      setSelectedMaterialId(null);
    } catch {
      onToast('Konfirmimi i paketimit dështoi.', 'err');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-5">
      {queue.length === 0 ? (
        <div className="rounded-xl border border-dashed border-slate-300 bg-white py-16 text-center">
          <PackageCheck className="mx-auto h-10 w-10 text-emerald-600" />
          <p className="mt-3 text-sm font-medium text-slate-900">{t('pack_empty_title')}</p>
          <p className="mt-1 text-xs text-slate-500">{t('pack_empty_desc')}</p>
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
          {/* Left Queue */}
          <div className="overflow-hidden rounded-xl border border-slate-200 bg-white lg:col-span-4">
            <div className="border-b border-slate-200 bg-slate-50 px-4 py-3 text-xs font-semibold text-slate-600">
              {t('pack_queue')} ({queue.length})
            </div>
            <ul className="divide-y divide-slate-100">
              {queue.map((o) => {
                const active = o.id === activeOrder?.id;
                const ready = o.status === 'picking_done';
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
                        <span
                          className={`text-[11px] font-semibold ${
                            ready ? 'text-indigo-700' : 'text-amber-700'
                          }`}
                        >
                          {ready ? 'Gati për paketim' : 'Pa përfunduar picking'}
                        </span>
                      </div>
                      <div className="mt-1 text-xs text-slate-600">
                        {o.clientName} · {o.totalUnits} {t('pcs')}
                      </div>
                      <div className="mt-0.5 text-xs text-slate-500">
                        {o.customerName} · {o.city}
                      </div>
                    </button>
                  </li>
                );
              })}
            </ul>
          </div>

          {/* Right Packing Workbench */}
          <div className="rounded-xl border border-slate-200 bg-white lg:col-span-8">
            {activeOrder && (
              <div className="divide-y divide-slate-200">
                {/* Header */}
                <div className="flex flex-wrap items-center justify-between gap-3 px-6 py-4">
                  <div>
                    <div className="text-xs text-slate-500">
                      {activeOrder.clientName} · {activeOrder.channel} · {activeOrder.customerName} ({activeOrder.city})
                    </div>
                    <h2 className="font-mono text-lg font-semibold text-slate-900 tabular-nums">
                      Paketimi: {activeOrder.orderNumber}
                    </h2>
                  </div>
                  <div className="flex items-center gap-3">
                    <span className="font-mono text-sm font-semibold text-slate-900 tabular-nums">
                      {totalScanned} / {totalRequired} {t('pack_scanned')}
                    </span>
                    <button
                      type="button"
                      onClick={() => setSoundEnabled((s) => !s)}
                      title={soundEnabled ? 'Mute' : 'Sound'}
                      className="rounded-lg border border-slate-200 p-2 text-slate-600 hover:bg-slate-50"
                    >
                      {soundEnabled ? <Volume2 className="h-4 w-4" /> : <VolumeX className="h-4 w-4" />}
                    </button>
                  </div>
                </div>

                {/* 3-Step Visual Progress Bar */}
                <div className="grid grid-cols-3 divide-x divide-slate-200 bg-slate-50/70 text-xs font-medium">
                  <div
                    className={`flex items-center justify-center gap-2 px-3 py-2.5 ${
                      selectedMaterial ? 'text-emerald-700' : 'text-blue-800 font-semibold'
                    }`}
                  >
                    {selectedMaterial ? (
                      <CheckCircle2 className="h-4 w-4 shrink-0" />
                    ) : (
                      <Layers className="h-4 w-4 shrink-0" />
                    )}
                    <span className="truncate">{t('pack_step_1')}</span>
                  </div>
                  <div
                    className={`flex items-center justify-center gap-2 px-3 py-2.5 ${
                      allVerified
                        ? 'text-emerald-700'
                        : selectedMaterial
                        ? 'text-blue-800 font-semibold'
                        : 'text-slate-500'
                    }`}
                  >
                    {allVerified ? (
                      <CheckCircle2 className="h-4 w-4 shrink-0" />
                    ) : (
                      <ScanBarcode className="h-4 w-4 shrink-0" />
                    )}
                    <span className="truncate">{t('pack_step_2')}</span>
                  </div>
                  <div
                    className={`flex items-center justify-center gap-2 px-3 py-2.5 ${
                      allVerified ? 'text-blue-800 font-semibold' : 'text-slate-500'
                    }`}
                  >
                    <Printer className="h-4 w-4 shrink-0" />
                    <span className="truncate">{t('pack_step_3')}</span>
                  </div>
                </div>

                {/* Unified Material + Product Barcode Scanner */}
                <div className="bg-slate-50 px-6 py-5 space-y-3">
                  <form onSubmit={handleScanSubmit} className="flex flex-wrap gap-2">
                    <div className="relative flex-1 min-w-[220px]">
                      <ScanBarcode className="pointer-events-none absolute left-3.5 top-1/2 h-5 w-5 -translate-y-1/2 text-blue-700" />
                      <input
                        ref={inputRef}
                        value={scanInput}
                        onChange={(e) => setScanInput(e.target.value)}
                        placeholder={
                          !selectedMaterial && activeMaterials.length > 0
                            ? t('pack_scan_mat_ph')
                            : t('pack_scan_unified_ph')
                        }
                        className="w-full rounded-lg border-2 border-blue-600 bg-white py-3 pl-11 pr-4 font-mono text-sm text-slate-900 placeholder:font-sans placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-200"
                      />
                    </div>
                    <button
                      type="submit"
                      className="rounded-lg bg-slate-900 px-5 py-3 text-sm font-medium text-white hover:bg-slate-800 whitespace-nowrap"
                    >
                      {t('pack_verify')}
                    </button>
                    <button
                      type="button"
                      onClick={() => setCameraOpen(true)}
                      className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-4 py-3 text-sm font-medium text-slate-800 hover:bg-slate-50 whitespace-nowrap"
                    >
                      <Camera className="h-4 w-4 text-blue-700" />
                      <span className="hidden sm:inline">{t('ord_scan_camera')}</span>
                    </button>
                  </form>

                  {/* Selected Material Readout */}
                  {selectedMaterial ? (
                    <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-emerald-200 bg-emerald-50 px-3.5 py-2.5 text-xs">
                      <div className="flex items-center gap-2 min-w-0">
                        <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-700" />
                        <span className="text-emerald-900 font-semibold truncate">
                          {t('pack_mat_selected')}: {selectedMaterial.name}
                        </span>
                        {selectedMaterial.barcode && (
                          <span className="font-mono text-emerald-800">
                            {selectedMaterial.barcode}
                          </span>
                        )}
                        <span className="text-emerald-700 font-mono tabular-nums">
                          · {selectedMaterial.stockQty} {selectedMaterial.unit} ·{' '}
                          {formatMoney(selectedMaterial.unitCost)}
                        </span>
                      </div>
                      <button
                        type="button"
                        onClick={() => {
                          setSelectedMaterialId(null);
                          inputRef.current?.focus();
                        }}
                        className="font-medium text-emerald-900 hover:underline whitespace-nowrap"
                      >
                        {t('pack_mat_change')}
                      </button>
                    </div>
                  ) : (
                    activeMaterials.length > 0 && (
                      <div className="flex flex-wrap items-center gap-2 text-xs">
                        <span className="text-slate-500">{t('pack_mat_quick')}</span>
                        {activeMaterials.slice(0, 6).map((m) => (
                          <button
                            key={m.id}
                            type="button"
                            onClick={() => selectMaterial(m)}
                            className="inline-flex items-center gap-1.5 rounded-md border border-slate-200 bg-white px-2.5 py-1 font-medium text-slate-700 hover:border-blue-600 hover:text-blue-800 whitespace-nowrap"
                          >
                            <Layers className="h-3 w-3 text-slate-400" />
                            <span>{m.name}</span>
                            <span className="font-mono text-[10px] text-slate-400 tabular-nums">
                              ({m.stockQty})
                            </span>
                          </button>
                        ))}
                      </div>
                    )
                  )}

                  {scanFeedback && (
                    <div
                      className={`text-sm font-medium ${
                        scanFeedback.kind === 'ok' ? 'text-emerald-700' : 'text-red-700'
                      }`}
                    >
                      {scanFeedback.text}
                    </div>
                  )}
                </div>

                {/* Item Checklist */}
                <div className="px-6 py-4">
                  {loading ? (
                    <div className="flex items-center gap-2 py-8 text-sm text-slate-500">
                      <Loader2 className="h-4 w-4 animate-spin" />
                      {t('loading_warehouse')}
                    </div>
                  ) : (
                    <div className="divide-y divide-slate-100">
                      {items.map((item) => {
                        const verified = item.scannedQty >= item.quantity;
                        return (
                          <div
                            key={item.id}
                            className="flex flex-wrap items-center justify-between gap-3 py-3.5"
                          >
                            <div className="flex items-start gap-3">
                              <div
                                className={`mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-md border ${
                                  verified
                                    ? 'border-emerald-600 bg-emerald-600 text-white'
                                    : 'border-slate-300 bg-white'
                                }`}
                              >
                                {verified && <CheckCircle2 className="h-4 w-4" />}
                              </div>
                              <div>
                                <div className="text-sm font-semibold text-slate-900">{item.name}</div>
                                <div className="font-mono text-xs text-slate-500">
                                  SKU: {item.sku} · Barkod: {item.barcode} · Rafti: {item.location}
                                </div>
                              </div>
                            </div>

                            <div className="flex items-center gap-3">
                              <span
                                className={`font-mono text-sm font-bold tabular-nums ${
                                  verified ? 'text-emerald-700' : 'text-slate-900'
                                }`}
                              >
                                {item.scannedQty} / {item.quantity}
                              </span>
                              {!verified && (
                                <button
                                  type="button"
                                  onClick={() => handleScanCode(item.barcode)}
                                  className="rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 whitespace-nowrap"
                                >
                                  {t('pack_sim_scan')}
                                </button>
                              )}
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>

                {/* Packaging & Courier Selection */}
                <div className="space-y-4 px-6 py-5">
                  <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                    <div>
                      <label className="block text-xs font-semibold text-slate-700">
                        {selectedMaterial
                          ? `${t('pack_mat_selected')}: ${selectedMaterial.name}`
                          : t('pack_choose_box')}
                      </label>
                      <div className="mt-2 grid grid-cols-2 gap-2">
                        {BOX_OPTIONS.map((b) => {
                          const fee = boxFeeForClient(activeClient, b.value);
                          const active = !selectedMaterial && boxType === b.value;
                          return (
                            <button
                              key={b.value}
                              type="button"
                              onClick={() => {
                                setSelectedMaterialId(null);
                                setBoxType(b.value);
                              }}
                              className={`rounded-lg border px-3 py-2 text-left text-xs transition-colors ${
                                active
                                  ? 'border-blue-700 bg-blue-50 text-blue-900'
                                  : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                              }`}
                            >
                              <div className="font-semibold">{boxLabel(b.value)}</div>
                              <div className="font-mono text-[11px] text-slate-500 tabular-nums">
                                {b.dimensions} · {formatMoney(fee)}
                              </div>
                            </button>
                          );
                        })}
                      </div>
                    </div>

                    <div className="flex flex-col justify-between space-y-3">
                      <div>
                        <label className="block text-xs font-semibold text-slate-700">
                          {t('courier')}
                        </label>
                        <select
                          value={courier}
                          onChange={(e) => setCourier(e.target.value)}
                          className="mt-2 w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm focus:border-blue-600 focus:outline-none"
                        >
                          {ALL_COURIERS.map((cr) => (
                            <option key={cr} value={cr}>
                              {cr}
                            </option>
                          ))}
                        </select>
                      </div>

                      <div className="rounded-lg bg-slate-50 px-4 py-3 text-xs space-y-1">
                        <div className="flex justify-between text-slate-600">
                          <span>{t('pack_total_weight')}</span>
                          <span className="font-mono font-semibold tabular-nums">
                            {estWeight.toFixed(2)} kg
                          </span>
                        </div>
                        <div className="flex justify-between text-slate-600">
                          <span>{t('pack_cost')}</span>
                          <span className="font-mono font-semibold text-slate-900 tabular-nums">
                            {formatMoney(estPackFee)}
                          </span>
                        </div>
                      </div>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center justify-end gap-3 pt-2">
                    <span className="text-xs text-slate-500">{t('pack_auto_deduct')}</span>
                    <button
                      type="button"
                      disabled={busy || !allVerified}
                      onClick={handleConfirmPacking}
                      className="inline-flex items-center gap-2 rounded-lg bg-blue-700 px-5 py-2.5 text-sm font-semibold text-white hover:bg-blue-800 disabled:cursor-not-allowed disabled:bg-slate-300 whitespace-nowrap"
                    >
                      {busy ? (
                        <Loader2 className="h-4 w-4 animate-spin" />
                      ) : (
                        <Printer className="h-4 w-4" />
                      )}
                      {t('pack_confirm_btn')}
                    </button>
                  </div>
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      {cameraOpen && (
        <CameraBarcodeModal
          onScan={handleScanCode}
          onClose={() => setCameraOpen(false)}
        />
      )}
    </div>
  );
}
