import { useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowUpDown,
  Boxes,
  Edit2,
  History,
  Loader2,
  Plus,
  Search,
  Trash2,
  X,
} from 'lucide-react';
import {
  formatDateShort,
  generateEanBarcode,
  type ClientBusiness,
  type Product,
  type StockMovement,
  type StockMovementType,
  type WarehouseLocation,
} from '../types/wms';
import { useSettings } from '../contexts/SettingsContext';
import {
  adjustProductStock,
  createProduct,
  deleteProduct,
  fetchStockMovements,
  updateProduct,
} from '../services/wmsService';
import { BarcodeSvg } from '../components/BarcodeSvg';
import { LowStockBanner } from '../components/LowStockBanner';

interface InventoryViewProps {
  clients: ClientBusiness[];
  products: Product[];
  warehouseLocations?: WarehouseLocation[];
  activeClientId: string;
  onToast: (msg: string, kind?: 'ok' | 'err') => void;
}

export function InventoryView({
  clients,
  products,
  warehouseLocations = [],
  activeClientId,
  onToast,
}: InventoryViewProps) {
  const { t, formatMoney, stockMovementLabel } = useSettings();
  const [search, setSearch] = useState('');
  const [lowOnly, setLowOnly] = useState(false);
  const [prodModal, setProdModal] = useState(false);
  const [editing, setEditing] = useState<Product | null>(null);
  const [stockModal, setStockModal] = useState<Product | null>(null);
  const [historyModal, setHistoryModal] = useState<Product | null>(null);
  const [movements, setMovements] = useState<StockMovement[]>([]);
  const [loadingHist, setLoadingHist] = useState(false);
  const [barcodeModal, setBarcodeModal] = useState<Product | null>(null);
  const [busy, setBusy] = useState(false);

  // Product form
  const [clientId, setClientId] = useState(
    activeClientId !== 'all' ? activeClientId : clients[0]?.id || ''
  );
  const [sku, setSku] = useState('');
  const [barcode, setBarcode] = useState('');
  const [name, setName] = useState('');
  const [category, setCategory] = useState('');
  const [location, setLocation] = useState('A-01-01');
  const [stockQty, setStockQty] = useState(0);
  const [lowStockThreshold, setLowStockThreshold] = useState(10);
  const [weightKg, setWeightKg] = useState(0.25);
  const [unitPrice, setUnitPrice] = useState(20);

  // Adjust form
  const [adjType, setAdjType] = useState<StockMovementType>('inbound');
  const [adjQty, setAdjQty] = useState(10);
  const [adjReason, setAdjReason] = useState('');

  const lowStockProducts = useMemo(
    () =>
      products.filter(
        (p) =>
          p.active &&
          (activeClientId === 'all' || p.clientId === activeClientId) &&
          p.stockQty <= p.lowStockThreshold
      ),
    [products, activeClientId]
  );

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return products.filter((p) => {
      if (activeClientId !== 'all' && p.clientId !== activeClientId) return false;
      if (lowOnly && p.stockQty > p.lowStockThreshold) return false;
      if (q) {
        return (
          p.name.toLowerCase().includes(q) ||
          p.sku.toLowerCase().includes(q) ||
          p.barcode.toLowerCase().includes(q) ||
          p.location.toLowerCase().includes(q)
        );
      }
      return true;
    });
  }, [products, activeClientId, lowOnly, search]);

  const openCreate = () => {
    setEditing(null);
    setClientId(activeClientId !== 'all' ? activeClientId : clients[0]?.id || '');
    setSku('');
    setBarcode(generateEanBarcode());
    setName('');
    setCategory('');
    setLocation('A-01-01');
    setStockQty(0);
    setLowStockThreshold(10);
    setWeightKg(0.25);
    setUnitPrice(20);
    setProdModal(true);
  };

  const openEdit = (p: Product) => {
    setEditing(p);
    setClientId(p.clientId);
    setSku(p.sku);
    setBarcode(p.barcode);
    setName(p.name);
    setCategory(p.category);
    setLocation(p.location);
    setStockQty(p.stockQty);
    setLowStockThreshold(p.lowStockThreshold);
    setWeightKg(p.weightKg);
    setUnitPrice(p.unitPrice);
    setProdModal(true);
  };

  const handleSaveProduct = async (e: React.FormEvent) => {
    e.preventDefault();
    const client = clients.find((c) => c.id === clientId);
    if (!client && !editing) {
      onToast('Zgjidhni një klient të vlefshëm.', 'err');
      return;
    }
    setBusy(true);
    try {
      if (editing) {
        await updateProduct(editing.id, {
          sku,
          barcode,
          name,
          category,
          location,
          stockQty,
          lowStockThreshold,
          weightKg,
          unitPrice,
          active: true,
        });
        onToast(`Produkti "${name}" u përditësua.`);
      } else if (client) {
        await createProduct({
          clientId: client.id,
          clientName: client.name,
          sku,
          barcode,
          name,
          category,
          location,
          stockQty,
          lowStockThreshold,
          weightKg,
          unitPrice,
          active: true,
        });
        onToast(`Produkti "${name}" u shtua në raftin ${location.toUpperCase()}.`);
      }
      setProdModal(false);
    } catch {
      onToast('Ruajtja e produktit dështoi.', 'err');
    } finally {
      setBusy(false);
    }
  };

  const handleAdjustStock = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!stockModal) return;
    setBusy(true);
    try {
      const signed =
        adjType === 'damage'
          ? -Math.abs(adjQty)
          : adjType === 'inbound'
          ? Math.abs(adjQty)
          : adjQty;
      await adjustProductStock(stockModal, adjType, signed, adjReason);
      onToast(`Stoku u përditësua për ${stockModal.sku}.`);
      setStockModal(null);
      setAdjReason('');
    } catch {
      onToast('Rregullimi i stokut dështoi.', 'err');
    } finally {
      setBusy(false);
    }
  };

  const openHistory = async (p: Product) => {
    setHistoryModal(p);
    setLoadingHist(true);
    try {
      const res = await fetchStockMovements(p.id);
      setMovements(res);
    } catch {
      onToast('Nuk u ngarkua historiku i stokut.', 'err');
    } finally {
      setLoadingHist(false);
    }
  };

  const handleDelete = async (p: Product) => {
    try {
      await deleteProduct(p.id);
      onToast(`Produkti ${p.sku} u fshi.`);
    } catch {
      onToast('Fshirja e produktit dështoi.', 'err');
    }
  };

  return (
    <div className="space-y-5">
      <LowStockBanner
        products={lowStockProducts}
        actionLabel={lowOnly ? t('low_banner_show_all') : t('low_banner_filter')}
        onAction={() => setLowOnly((v) => !v)}
      />

      {/* Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-1 flex-wrap items-center gap-3">
          <div className="relative w-full max-w-sm">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
            <input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder={t('inv_search_ph')}
              className="w-full rounded-lg border border-slate-200 bg-white py-2 pl-9 pr-3 text-sm text-slate-900 placeholder:text-slate-400 focus:border-blue-600 focus:outline-none"
            />
          </div>
          <button
            type="button"
            onClick={() => setLowOnly((v) => !v)}
            className={`inline-flex items-center gap-1.5 rounded-lg border px-3 py-2 text-xs font-medium transition-colors whitespace-nowrap ${
              lowOnly
                ? 'border-amber-600 bg-amber-600 text-white'
                : lowStockProducts.length > 0
                  ? 'border-amber-300 bg-amber-50 text-amber-800 hover:bg-amber-100'
                  : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
            }`}
          >
            <AlertTriangle className="h-3.5 w-3.5" />
            {t('inv_low_only')}
            {lowStockProducts.length > 0 && (
              <span className="font-mono font-semibold tabular-nums">
                ({lowStockProducts.length})
              </span>
            )}
          </button>
        </div>

        <button
          type="button"
          disabled={clients.length === 0}
          onClick={openCreate}
          className="inline-flex items-center gap-2 rounded-lg bg-blue-700 px-4 py-2 text-sm font-medium text-white hover:bg-blue-800 disabled:opacity-50 whitespace-nowrap"
        >
          <Plus className="h-4 w-4" />
          {t('inv_add_product')}
        </button>
      </div>

      {/* Table */}
      <div className="overflow-hidden rounded-xl border border-slate-200 bg-white">
        {filtered.length === 0 ? (
          <div className="py-16 text-center">
            <Boxes className="mx-auto h-10 w-10 text-slate-400" />
            <p className="mt-3 text-sm font-medium text-slate-900">{t('inv_empty_title')}</p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="border-b border-slate-200 bg-slate-50 text-xs font-medium text-slate-500">
                <tr>
                  <th className="px-5 py-3">{t('inv_col_product')}</th>
                  <th className="px-4 py-3">{t('client')}</th>
                  <th className="px-4 py-3">SKU / Barkod</th>
                  <th className="px-4 py-3">{t('inv_col_shelf')}</th>
                  <th className="px-4 py-3 text-right">{t('weight')}</th>
                  <th className="px-4 py-3 text-right">{t('inv_col_price')}</th>
                  <th className="px-4 py-3 text-right">{t('inv_col_stock')}</th>
                  <th className="px-5 py-3 text-right">{t('actions')}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filtered.map((p) => {
                  const isLow = p.stockQty <= p.lowStockThreshold;
                  return (
                    <tr
                      key={p.id}
                      className={`transition-colors ${
                        p.stockQty === 0
                          ? 'border-l-2 border-l-red-500 bg-red-50/25 hover:bg-red-50/45'
                          : isLow
                            ? 'border-l-2 border-l-amber-400 bg-amber-50/20 hover:bg-amber-50/40'
                            : 'hover:bg-slate-50/70'
                      }`}
                    >
                      <td className="px-5 py-3">
                        <div className="font-medium text-slate-900">{p.name}</div>
                        <div className="text-xs text-slate-500">{p.category || 'Pa kategori'}</div>
                      </td>
                      <td className="px-4 py-3 text-xs text-slate-700">{p.clientName}</td>
                      <td className="px-4 py-3">
                        <div className="font-mono text-xs font-medium text-slate-900">{p.sku}</div>
                        <button
                          type="button"
                          onClick={() => setBarcodeModal(p)}
                          className="font-mono text-[11px] text-blue-700 hover:underline tabular-nums"
                        >
                          {p.barcode}
                        </button>
                      </td>
                      <td className="px-4 py-3 font-mono text-xs font-semibold text-slate-800">
                        {p.location}
                      </td>
                      <td className="px-4 py-3 text-right font-mono text-xs text-slate-600 tabular-nums">
                        {p.weightKg.toFixed(2)} kg
                      </td>
                      <td className="px-4 py-3 text-right font-mono text-xs text-slate-700 tabular-nums">
                        {formatMoney(p.unitPrice)}
                      </td>
                      <td className="px-4 py-3 text-right">
                        <div className="inline-flex items-baseline gap-1 font-mono tabular-nums">
                          <span
                            className={`text-sm font-semibold ${
                              p.stockQty === 0
                                ? 'text-red-700'
                                : isLow
                                  ? 'text-amber-700'
                                  : 'text-slate-900'
                            }`}
                          >
                            {p.stockQty}
                          </span>
                          {isLow && (
                            <span className="text-[11px] text-slate-400">
                              /{p.lowStockThreshold}
                            </span>
                          )}
                        </div>
                        {isLow && (
                          <div
                            className={`text-[10px] font-semibold ${
                              p.stockQty === 0 ? 'text-red-700' : 'text-amber-700'
                            }`}
                          >
                            {p.stockQty === 0 ? t('inv_out_of_stock') : t('inv_low_stock')}
                          </div>
                        )}
                      </td>
                      <td className="px-5 py-3">
                        <div className="flex items-center justify-end gap-1">
                          <button
                            type="button"
                            onClick={() => {
                              setStockModal(p);
                              setAdjType('inbound');
                              setAdjQty(10);
                              setAdjReason('');
                            }}
                            title={t('inv_stock_btn')}
                            className="inline-flex items-center gap-1 rounded-md border border-slate-200 bg-white px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-50 whitespace-nowrap"
                          >
                            <ArrowUpDown className="h-3 w-3" />
                            {t('inv_stock_btn')}
                          </button>
                          <button
                            type="button"
                            onClick={() => openHistory(p)}
                            title="Historiku i lëvizjeve"
                            className="rounded-md p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-900"
                          >
                            <History className="h-4 w-4" />
                          </button>
                          <button
                            type="button"
                            onClick={() => openEdit(p)}
                            title="Ndrysho"
                            className="rounded-md p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-900"
                          >
                            <Edit2 className="h-4 w-4" />
                          </button>
                          <button
                            type="button"
                            onClick={() => handleDelete(p)}
                            title="Fshi"
                            className="rounded-md p-1.5 text-slate-400 hover:bg-red-50 hover:text-red-700"
                          >
                            <Trash2 className="h-4 w-4" />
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

      {/* Product Create/Edit Modal */}
      {prodModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/45 p-4 backdrop-blur-[2px]">
          <div className="w-full max-w-xl rounded-xl border border-slate-200 bg-white shadow-xl">
            <div className="flex items-center justify-between border-b border-slate-200 px-6 py-4">
              <h2 className="text-base font-semibold text-slate-900">
                {editing ? 'Ndrysho Produktin' : 'Regjistro Produkt të Ri'}
              </h2>
              <button
                type="button"
                onClick={() => setProdModal(false)}
                className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
            <form onSubmit={handleSaveProduct} className="space-y-4 px-6 py-5">
              {!editing && (
                <div>
                  <label className="block text-xs font-medium text-slate-700">Klienti *</label>
                  <select
                    value={clientId}
                    onChange={(e) => setClientId(e.target.value)}
                    className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm focus:border-blue-600 focus:outline-none"
                  >
                    {clients.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.name}
                      </option>
                    ))}
                  </select>
                </div>
              )}

              <div>
                <label className="block text-xs font-medium text-slate-700">Emri i Produktit *</label>
                <input
                  required
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2 text-sm focus:border-blue-600 focus:outline-none"
                />
              </div>

              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <div>
                  <label className="block text-xs font-medium text-slate-700">SKU *</label>
                  <input
                    required
                    value={sku}
                    onChange={(e) => setSku(e.target.value)}
                    placeholder="p.sh. BN-SER-001"
                    className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2 font-mono text-sm uppercase focus:border-blue-600 focus:outline-none"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700">Barkodi (EAN/Code128) *</label>
                  <div className="mt-1 flex gap-2">
                    <input
                      required
                      value={barcode}
                      onChange={(e) => setBarcode(e.target.value)}
                      className="flex-1 rounded-lg border border-slate-200 px-3 py-2 font-mono text-sm tabular-nums focus:border-blue-600 focus:outline-none"
                    />
                    <button
                      type="button"
                      onClick={() => setBarcode(generateEanBarcode())}
                      className="rounded-lg border border-slate-200 px-2.5 text-xs font-medium text-slate-700 hover:bg-slate-50 whitespace-nowrap"
                    >
                      Gjenero
                    </button>
                  </div>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-4 sm:grid-cols-3">
                <div>
                  <label className="block text-xs font-medium text-slate-700">Rafti / Zona *</label>
                  {warehouseLocations.length > 0 && (
                    <select
                      value=""
                      onChange={(e) => {
                        if (e.target.value) setLocation(e.target.value);
                      }}
                      className="mt-1 mb-1.5 w-full rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 font-mono text-[11px] text-slate-700 focus:border-blue-600 focus:outline-none"
                    >
                      <option value="">{t('loc_pick_from_list')}...</option>
                      {warehouseLocations
                        .filter((l) => l.active)
                        .map((l) => (
                          <option key={l.id} value={l.code}>
                            {l.code} ({l.zone} / {l.rack} / {l.shelf} / {l.bin})
                          </option>
                        ))}
                    </select>
                  )}
                  <input
                    required
                    value={location}
                    onChange={(e) => setLocation(e.target.value)}
                    placeholder="ZA-K01-R01-S01-B01"
                    className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2 font-mono text-sm uppercase focus:border-blue-600 focus:outline-none"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700">Kategoria</label>
                  <input
                    value={category}
                    onChange={(e) => setCategory(e.target.value)}
                    placeholder="Kozmetikë"
                    className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2 text-sm focus:border-blue-600 focus:outline-none"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700">Stoku aktual</label>
                  <input
                    type="number"
                    min="0"
                    value={stockQty}
                    onChange={(e) => setStockQty(Number(e.target.value) || 0)}
                    className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2 font-mono text-sm tabular-nums focus:border-blue-600 focus:outline-none"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700">Pragu i ulët</label>
                  <input
                    type="number"
                    min="0"
                    value={lowStockThreshold}
                    onChange={(e) => setLowStockThreshold(Number(e.target.value) || 0)}
                    className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2 font-mono text-sm tabular-nums focus:border-blue-600 focus:outline-none"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700">Pesha (kg)</label>
                  <input
                    type="number"
                    step="0.01"
                    min="0"
                    value={weightKg}
                    onChange={(e) => setWeightKg(Number(e.target.value) || 0)}
                    className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2 font-mono text-sm tabular-nums focus:border-blue-600 focus:outline-none"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700">Çmimi (€)</label>
                  <input
                    type="number"
                    step="0.01"
                    min="0"
                    value={unitPrice}
                    onChange={(e) => setUnitPrice(Number(e.target.value) || 0)}
                    className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2 font-mono text-sm tabular-nums focus:border-blue-600 focus:outline-none"
                  />
                </div>
              </div>

              <div className="flex justify-end gap-2 border-t border-slate-200 pt-4">
                <button
                  type="button"
                  onClick={() => setProdModal(false)}
                  className="rounded-lg border border-slate-200 px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
                >
                  Anulo
                </button>
                <button
                  type="submit"
                  disabled={busy}
                  className="inline-flex items-center gap-2 rounded-lg bg-blue-700 px-4 py-2 text-sm font-medium text-white hover:bg-blue-800 disabled:opacity-60 whitespace-nowrap"
                >
                  {busy && <Loader2 className="h-4 w-4 animate-spin" />}
                  {editing ? 'Ruaj' : 'Shto Produktin'}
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
                <h2 className="text-base font-semibold text-slate-900">Lëvizje Stoku</h2>
                <p className="text-xs text-slate-500">
                  {stockModal.name} · Aktual: <span className="font-mono font-semibold">{stockModal.stockQty}</span>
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
              <div>
                <label className="block text-xs font-medium text-slate-700">Lloji i lëvizjes</label>
                <select
                  value={adjType}
                  onChange={(e) => setAdjType(e.target.value as StockMovementType)}
                  className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm focus:border-blue-600 focus:outline-none"
                >
                  <option value="inbound">Pranim malli (+)</option>
                  <option value="adjustment">Korrigjim (+ / -)</option>
                  <option value="damage">Dëmtim / Humbje (-)</option>
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700">Sasia</label>
                <input
                  type="number"
                  required
                  value={adjQty}
                  onChange={(e) => setAdjQty(Number(e.target.value) || 0)}
                  className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2 font-mono text-sm tabular-nums focus:border-blue-600 focus:outline-none"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700">Arsyeja / Referenca</label>
                <input
                  value={adjReason}
                  onChange={(e) => setAdjReason(e.target.value)}
                  placeholder="p.sh. Furnizim i ri nga magazina qendrore"
                  className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2 text-sm focus:border-blue-600 focus:outline-none"
                />
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setStockModal(null)}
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
                  Konfirmo Lëvizjen
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Stock History Modal */}
      {historyModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/45 p-4 backdrop-blur-[2px]">
          <div className="flex max-h-[85vh] w-full max-w-lg flex-col rounded-xl border border-slate-200 bg-white shadow-xl">
            <div className="flex items-center justify-between border-b border-slate-200 px-6 py-4">
              <div>
                <h2 className="text-base font-semibold text-slate-900">Historiku i Stokut</h2>
                <p className="text-xs text-slate-500">{historyModal.name} ({historyModal.sku})</p>
              </div>
              <button
                type="button"
                onClick={() => setHistoryModal(null)}
                className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
            <div className="flex-1 overflow-y-auto px-6 py-4">
              {loadingHist ? (
                <div className="flex items-center gap-2 py-8 text-sm text-slate-500">
                  <Loader2 className="h-4 w-4 animate-spin" />
                  Duke ngarkuar lëvizjet...
                </div>
              ) : movements.length === 0 ? (
                <p className="py-8 text-center text-sm text-slate-500">
                  Ende nuk ka lëvizje të regjistruara për këtë produkt.
                </p>
              ) : (
                <ul className="divide-y divide-slate-100">
                  {movements.map((m) => (
                    <li key={m.id} className="flex items-center justify-between py-3 text-sm">
                      <div>
                        <div className="font-medium text-slate-900">
                          {stockMovementLabel(m.type)}
                        </div>
                        <div className="text-xs text-slate-500">
                          {m.reason} · {formatDateShort(m.createdAt)}
                        </div>
                      </div>
                      <div className="text-right font-mono tabular-nums">
                        <div
                          className={`font-semibold ${
                            m.delta >= 0 ? 'text-emerald-700' : 'text-red-700'
                          }`}
                        >
                          {m.delta >= 0 ? `+${m.delta}` : m.delta}
                        </div>
                        <div className="text-[11px] text-slate-500">
                          {m.previousQty} → {m.newQty}
                        </div>
                      </div>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Printable Product Barcode Modal */}
      {barcodeModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/45 p-4 backdrop-blur-[2px]">
          <div className="w-full max-w-sm rounded-xl border border-slate-200 bg-white p-6 text-center shadow-xl">
            <div className="print-area">
              <div className="text-xs text-slate-500">{barcodeModal.clientName} · Rafti {barcodeModal.location}</div>
              <div className="mt-1 text-base font-semibold text-slate-900">{barcodeModal.name}</div>
              <div className="mt-0.5 font-mono text-xs text-slate-600">{barcodeModal.sku}</div>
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
                Mbyll
              </button>
              <button
                type="button"
                onClick={() => window.print()}
                className="rounded-lg bg-blue-700 px-4 py-2 text-sm font-medium text-white hover:bg-blue-800"
              >
                Printo
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
