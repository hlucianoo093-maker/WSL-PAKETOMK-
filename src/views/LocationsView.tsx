import { useMemo, useState } from 'react';
import {
  Edit2,
  Loader2,
  MapPin,
  Plus,
  Printer,
  Search,
  Trash2,
  X,
} from 'lucide-react';
import {
  formatLocationCode,
  LOCATION_TYPES,
  type Product,
  type WarehouseLocation,
  type WarehouseLocationType,
} from '../types/wms';
import { useSettings } from '../contexts/SettingsContext';
import {
  createWarehouseLocation,
  deleteWarehouseLocation,
  updateWarehouseLocation,
} from '../services/wmsService';
import { BarcodeSvg } from '../components/BarcodeSvg';

interface LocationsViewProps {
  locations: WarehouseLocation[];
  products: Product[];
  onToast: (msg: string, kind?: 'ok' | 'err') => void;
}

const TYPE_META: Record<WarehouseLocationType, string> = {
  picking: 'Picking',
  reserve: 'Rezervë',
  packing: 'Paketim',
  receiving: 'Pranim',
  returns: 'Kthime',
};

export function LocationsView({ locations, products, onToast }: LocationsViewProps) {
  const { t } = useSettings();
  const [search, setSearch] = useState('');
  const [zoneFilter, setZoneFilter] = useState('all');
  const [typeFilter, setTypeFilter] = useState<'all' | WarehouseLocationType>('all');
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<WarehouseLocation | null>(null);
  const [labelLoc, setLabelLoc] = useState<WarehouseLocation | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  // Form state
  const [zone, setZone] = useState('ZA');
  const [aisle, setAisle] = useState('K01');
  const [rack, setRack] = useState('R01');
  const [shelf, setShelf] = useState('S01');
  const [bin, setBin] = useState('B01');
  const [type, setType] = useState<WarehouseLocationType>('picking');
  const [capacity, setCapacity] = useState(100);
  const [notes, setNotes] = useState('');
  const [active, setActive] = useState(true);

  const zones = useMemo(() => {
    const s = new Set(locations.map((l) => l.zone).filter(Boolean));
    return Array.from(s).sort();
  }, [locations]);

  const productCountByCode = useMemo(() => {
    const map = new Map<string, number>();
    for (const p of products) {
      const key = p.location.trim().toUpperCase();
      map.set(key, (map.get(key) || 0) + 1);
    }
    return map;
  }, [products]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return locations.filter((l) => {
      if (zoneFilter !== 'all' && l.zone !== zoneFilter) return false;
      if (typeFilter !== 'all' && l.type !== typeFilter) return false;
      if (q) {
        return (
          l.code.toLowerCase().includes(q) ||
          l.zone.toLowerCase().includes(q) ||
          (l.aisle || '').toLowerCase().includes(q) ||
          l.rack.toLowerCase().includes(q) ||
          l.shelf.toLowerCase().includes(q) ||
          l.bin.toLowerCase().includes(q) ||
          (l.notes || '').toLowerCase().includes(q)
        );
      }
      return true;
    });
  }, [locations, search, zoneFilter, typeFilter]);

  const previewCode = formatLocationCode({ zone, aisle, rack, shelf, bin });

  const openCreate = () => {
    setEditing(null);
    setZone('ZA');
    setAisle('K01');
    setRack('R01');
    setShelf('S01');
    setBin('B01');
    setType('picking');
    setCapacity(100);
    setNotes('');
    setActive(true);
    setModalOpen(true);
  };

  const openEdit = (loc: WarehouseLocation) => {
    setEditing(loc);
    setZone(loc.zone);
    setAisle(loc.aisle || '');
    setRack(loc.rack);
    setShelf(loc.shelf);
    setBin(loc.bin);
    setType(loc.type);
    setCapacity(loc.capacity ?? 0);
    setNotes(loc.notes || '');
    setActive(loc.active);
    setModalOpen(true);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!zone.trim() || !rack.trim() || !shelf.trim() || !bin.trim()) {
      onToast(t('loc_err_required'), 'err');
      return;
    }
    setBusy(true);
    try {
      if (editing) {
        await updateWarehouseLocation(editing.id, {
          zone,
          aisle,
          rack,
          shelf,
          bin,
          type,
          capacity,
          notes,
          active,
        });
        onToast(`${t('loc_updated_toast')}: ${previewCode}`);
      } else {
        await createWarehouseLocation({
          zone,
          aisle,
          rack,
          shelf,
          bin,
          type,
          capacity,
          notes,
          active,
        });
        onToast(`${t('loc_created_toast')}: ${previewCode}`);
      }
      setModalOpen(false);
    } catch {
      onToast(t('loc_err_save'), 'err');
    } finally {
      setBusy(false);
    }
  };

  const handleDelete = async (loc: WarehouseLocation) => {
    setBusy(true);
    try {
      await deleteWarehouseLocation(loc.id, loc.code);
      onToast(`${t('loc_deleted_toast')}: ${loc.code}`);
      setConfirmDeleteId(null);
    } catch {
      onToast(t('loc_err_delete'), 'err');
    } finally {
      setBusy(false);
    }
  };

  const assignedBins = locations.filter((l) => (productCountByCode.get(l.code.toUpperCase()) || 0) > 0).length;

  return (
    <div className="space-y-5">
      {/* KPI strip */}
      <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        <div className="rounded-xl border border-slate-200 bg-white px-5 py-4">
          <div className="text-xs font-medium text-slate-500">{t('loc_kpi_total')}</div>
          <div className="mt-1 font-mono text-2xl font-bold text-slate-900 tabular-nums">
            {locations.length}
          </div>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white px-5 py-4">
          <div className="text-xs font-medium text-slate-500">{t('loc_kpi_zones')}</div>
          <div className="mt-1 font-mono text-2xl font-bold text-blue-700 tabular-nums">
            {zones.length}
          </div>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white px-5 py-4">
          <div className="text-xs font-medium text-slate-500">{t('loc_kpi_active')}</div>
          <div className="mt-1 font-mono text-2xl font-bold text-emerald-700 tabular-nums">
            {locations.filter((l) => l.active).length}
          </div>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white px-5 py-4">
          <div className="text-xs font-medium text-slate-500">{t('loc_kpi_occupied')}</div>
          <div className="mt-1 font-mono text-2xl font-bold text-slate-900 tabular-nums">
            {assignedBins}
          </div>
        </div>
      </div>

      {/* Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-1 flex-wrap items-center gap-2.5">
          <div className="relative w-full max-w-xs">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
            <input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder={t('loc_search_ph')}
              className="w-full rounded-lg border border-slate-200 bg-white py-2 pl-9 pr-3 text-sm text-slate-900 placeholder:text-slate-400 focus:border-blue-600 focus:outline-none"
            />
          </div>
          <select
            value={zoneFilter}
            onChange={(e) => setZoneFilter(e.target.value)}
            className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-slate-700 focus:border-blue-600 focus:outline-none"
          >
            <option value="all">{t('loc_all_zones')}</option>
            {zones.map((z) => (
              <option key={z} value={z}>
                {t('loc_zone')}: {z}
              </option>
            ))}
          </select>
          <select
            value={typeFilter}
            onChange={(e) => setTypeFilter(e.target.value as 'all' | WarehouseLocationType)}
            className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-slate-700 focus:border-blue-600 focus:outline-none"
          >
            <option value="all">{t('loc_all_types')}</option>
            {LOCATION_TYPES.map((tp) => (
              <option key={tp} value={tp}>
                {TYPE_META[tp]}
              </option>
            ))}
          </select>
        </div>

        <button
          type="button"
          onClick={openCreate}
          className="inline-flex items-center gap-2 rounded-lg bg-blue-700 px-4 py-2 text-sm font-medium text-white hover:bg-blue-800 whitespace-nowrap"
        >
          <Plus className="h-4 w-4" />
          {t('loc_add')}
        </button>
      </div>

      {/* Locations Table */}
      <div className="overflow-hidden rounded-xl border border-slate-200 bg-white">
        {filtered.length === 0 ? (
          <div className="py-16 text-center px-4">
            <MapPin className="mx-auto h-10 w-10 text-slate-300" />
            <p className="mt-3 text-sm font-medium text-slate-900">{t('loc_empty_title')}</p>
            <p className="mt-1 text-xs text-slate-500">{t('loc_empty_desc')}</p>
            <button
              type="button"
              onClick={openCreate}
              className="mt-4 inline-flex items-center gap-2 rounded-lg bg-blue-700 px-4 py-2 text-xs font-semibold text-white hover:bg-blue-800"
            >
              <Plus className="h-3.5 w-3.5" />
              {t('loc_add')}
            </button>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="border-b border-slate-200 bg-slate-50 text-xs font-medium text-slate-500">
                <tr>
                  <th className="px-5 py-3">{t('loc_col_code')}</th>
                  <th className="px-3 py-3">{t('loc_zone')}</th>
                  <th className="px-3 py-3">{t('loc_aisle')}</th>
                  <th className="px-3 py-3">{t('loc_rack')}</th>
                  <th className="px-3 py-3">{t('loc_shelf')}</th>
                  <th className="px-3 py-3">{t('loc_bin')}</th>
                  <th className="px-3 py-3">{t('loc_type')}</th>
                  <th className="px-3 py-3 text-right">{t('loc_products')}</th>
                  <th className="px-5 py-3 text-right">{t('actions')}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filtered.map((loc) => {
                  const prodCount = productCountByCode.get(loc.code.toUpperCase()) || 0;
                  return (
                    <tr key={loc.id} className="hover:bg-slate-50/70">
                      <td className="px-5 py-3">
                        <div className="font-mono text-xs font-semibold text-slate-900">
                          {loc.code}
                        </div>
                        {loc.notes && (
                          <div className="truncate max-w-[200px] text-[11px] text-slate-500">
                            {loc.notes}
                          </div>
                        )}
                      </td>
                      <td className="px-3 py-3 font-mono text-xs font-medium text-blue-700">
                        {loc.zone}
                      </td>
                      <td className="px-3 py-3 font-mono text-xs text-slate-600">
                        {loc.aisle || '—'}
                      </td>
                      <td className="px-3 py-3 font-mono text-xs text-slate-800">{loc.rack}</td>
                      <td className="px-3 py-3 font-mono text-xs text-slate-800">{loc.shelf}</td>
                      <td className="px-3 py-3 font-mono text-xs font-semibold text-slate-900">
                        {loc.bin}
                      </td>
                      <td className="px-3 py-3 text-xs text-slate-700">{TYPE_META[loc.type]}</td>
                      <td className="px-3 py-3 text-right font-mono text-xs font-semibold tabular-nums text-slate-900">
                        {prodCount}
                      </td>
                      <td className="px-5 py-3">
                        <div className="flex items-center justify-end gap-1">
                          <button
                            type="button"
                            onClick={() => setLabelLoc(loc)}
                            title={t('print')}
                            className="rounded-md p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-900"
                          >
                            <Printer className="h-4 w-4" />
                          </button>
                          <button
                            type="button"
                            onClick={() => openEdit(loc)}
                            title={t('edit')}
                            className="rounded-md p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-900"
                          >
                            <Edit2 className="h-4 w-4" />
                          </button>
                          {confirmDeleteId === loc.id ? (
                            <div className="flex items-center gap-1 ml-1">
                              <button
                                type="button"
                                disabled={busy}
                                onClick={() => handleDelete(loc)}
                                className="rounded-md bg-red-600 px-2 py-1 text-[11px] font-semibold text-white hover:bg-red-700"
                              >
                                {t('delete')}
                              </button>
                              <button
                                type="button"
                                onClick={() => setConfirmDeleteId(null)}
                                className="rounded-md border border-slate-200 px-2 py-1 text-[11px] text-slate-600 hover:bg-slate-50"
                              >
                                {t('cancel')}
                              </button>
                            </div>
                          ) : (
                            <button
                              type="button"
                              onClick={() => setConfirmDeleteId(loc.id)}
                              title={t('delete')}
                              className="rounded-md p-1.5 text-slate-400 hover:bg-red-50 hover:text-red-700"
                            >
                              <Trash2 className="h-4 w-4" />
                            </button>
                          )}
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

      {/* Create/Edit Modal */}
      {modalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/45 p-4 backdrop-blur-[2px]">
          <div className="w-full max-w-lg rounded-xl border border-slate-200 bg-white shadow-xl">
            <div className="flex items-center justify-between border-b border-slate-200 px-6 py-4">
              <h2 className="text-base font-semibold text-slate-900">
                {editing ? t('loc_edit') : t('loc_add')}
              </h2>
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
            <form onSubmit={handleSave} className="space-y-4 px-6 py-5">
              <div className="rounded-lg border border-blue-100 bg-blue-50/70 px-4 py-2.5 flex items-center justify-between">
                <span className="text-xs font-medium text-blue-800">{t('loc_preview_code')}</span>
                <span className="font-mono text-sm font-bold text-blue-900">
                  {previewCode || '—'}
                </span>
              </div>

              <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
                <div>
                  <label className="block text-xs font-medium text-slate-700">{t('loc_zone')} *</label>
                  <input
                    required
                    value={zone}
                    onChange={(e) => setZone(e.target.value)}
                    placeholder="ZA"
                    className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2 font-mono text-sm uppercase focus:border-blue-600 focus:outline-none"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700">{t('loc_aisle')}</label>
                  <input
                    value={aisle}
                    onChange={(e) => setAisle(e.target.value)}
                    placeholder="K01"
                    className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2 font-mono text-sm uppercase focus:border-blue-600 focus:outline-none"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700">{t('loc_rack')} *</label>
                  <input
                    required
                    value={rack}
                    onChange={(e) => setRack(e.target.value)}
                    placeholder="R01"
                    className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2 font-mono text-sm uppercase focus:border-blue-600 focus:outline-none"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700">{t('loc_shelf')} *</label>
                  <input
                    required
                    value={shelf}
                    onChange={(e) => setShelf(e.target.value)}
                    placeholder="S01"
                    className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2 font-mono text-sm uppercase focus:border-blue-600 focus:outline-none"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700">{t('loc_bin')} *</label>
                  <input
                    required
                    value={bin}
                    onChange={(e) => setBin(e.target.value)}
                    placeholder="B01"
                    className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2 font-mono text-sm uppercase focus:border-blue-600 focus:outline-none"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700">{t('loc_capacity')}</label>
                  <input
                    type="number"
                    min="0"
                    value={capacity}
                    onChange={(e) => setCapacity(Number(e.target.value) || 0)}
                    className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2 font-mono text-sm tabular-nums focus:border-blue-600 focus:outline-none"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div>
                  <label className="block text-xs font-medium text-slate-700">{t('loc_type')}</label>
                  <select
                    value={type}
                    onChange={(e) => setType(e.target.value as WarehouseLocationType)}
                    className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm focus:border-blue-600 focus:outline-none"
                  >
                    {LOCATION_TYPES.map((tp) => (
                      <option key={tp} value={tp}>
                        {TYPE_META[tp]}
                      </option>
                    ))}
                  </select>
                </div>
                <div className="flex items-end pb-2">
                  <label className="inline-flex items-center gap-2 text-xs font-medium text-slate-700 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={active}
                      onChange={(e) => setActive(e.target.checked)}
                      className="h-4 w-4 rounded border-slate-300 text-blue-700"
                    />
                    {t('active')}
                  </label>
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700">{t('notes')}</label>
                <input
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  placeholder="p.sh. Produkte të vogla, qasje e shpejtë"
                  className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2 text-sm focus:border-blue-600 focus:outline-none"
                />
              </div>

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

      {/* Printable Location Barcode Modal */}
      {labelLoc && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/45 p-4 backdrop-blur-[2px]">
          <div className="w-full max-w-sm rounded-xl border border-slate-200 bg-white p-6 text-center shadow-xl">
            <div className="print-area">
              <div className="text-xs font-semibold text-slate-500 uppercase tracking-wide">
                PAKETO MK · {TYPE_META[labelLoc.type]}
              </div>
              <div className="mt-1 font-mono text-2xl font-bold text-slate-900">
                {labelLoc.code}
              </div>
              <div className="mt-1 text-xs text-slate-600">
                {t('loc_zone')}: {labelLoc.zone}
                {labelLoc.aisle ? ` · ${t('loc_aisle')}: ${labelLoc.aisle}` : ''}
                {` · ${t('loc_rack')}: ${labelLoc.rack} · ${t('loc_shelf')}: ${labelLoc.shelf} · ${t('loc_bin')}: ${labelLoc.bin}`}
              </div>
              <div className="mt-5 flex justify-center">
                <BarcodeSvg value={labelLoc.code} height={64} />
              </div>
            </div>
            <div className="no-print mt-6 flex justify-center gap-2">
              <button
                type="button"
                onClick={() => setLabelLoc(null)}
                className="rounded-lg border border-slate-200 px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
              >
                {t('close')}
              </button>
              <button
                type="button"
                onClick={() => window.print()}
                className="rounded-lg bg-blue-700 px-4 py-2 text-sm font-medium text-white hover:bg-blue-800"
              >
                {t('print')}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
