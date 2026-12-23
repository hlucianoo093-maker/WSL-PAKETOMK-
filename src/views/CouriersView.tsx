import { useState } from 'react';
import {
  CheckCircle2,
  Edit2,
  Eye,
  EyeOff,
  KeyRound,
  Link2,
  Loader2,
  Plus,
  Sparkles,
  Trash2,
  Truck,
  X,
} from 'lucide-react';
import {
  formatDateShort,
  maskApiToken,
  type ClientBusiness,
  type CourierAuthType,
  type CourierConfig,
  type CourierConnection,
  type CourierCountry,
} from '../types/wms';
import { useSettings } from '../contexts/SettingsContext';
import {
  createCourier,
  deleteCourier,
  deleteCourierConnection,
  saveCourierConnection,
  seedMacedoniaCouriers,
  testCourierConnectionApi,
  updateCourier,
} from '../services/wmsService';

interface CouriersViewProps {
  couriers: CourierConfig[];
  connections: CourierConnection[];
  clients: ClientBusiness[];
  onToast: (msg: string, kind?: 'ok' | 'err') => void;
}

const COUNTRY_LABEL: Record<CourierCountry, string> = {
  MK: 'Maqedoni e Veriut',
  AL: 'Shqipëri',
  XK: 'Kosovë',
  INTL: 'Ndërkombëtare',
};

const AUTH_LABEL: Record<CourierAuthType, string> = {
  bearer: 'Bearer Token',
  api_key_header: 'X-API-Key Header',
  custom_header: 'Header i Personalizuar',
  none: 'Pa autorizim',
};

export function CouriersView({
  couriers,
  connections,
  clients,
  onToast,
}: CouriersViewProps) {
  const { t, formatMoney } = useSettings();
  const [tab, setTab] = useState<'couriers' | 'connections'>('couriers');

  // Courier modal
  const [courierModal, setCourierModal] = useState(false);
  const [editingCourier, setEditingCourier] = useState<CourierConfig | null>(null);
  const [cName, setCName] = useState('');
  const [cCode, setCCode] = useState('');
  const [cCountry, setCCountry] = useState<CourierCountry>('MK');
  const [cApiBaseUrl, setCApiBaseUrl] = useState('');
  const [cApiPath, setCApiPath] = useState('/api/v1/shipments');
  const [cAuthType, setCAuthType] = useState<CourierAuthType>('bearer');
  const [cAuthHeaderName, setCAuthHeaderName] = useState('');
  const [cTrackingPath, setCTrackingPath] = useState('trackingNumber');
  const [cBaseRate, setCBaseRate] = useState(2.5);
  const [cExtraKgRate, setCExtraKgRate] = useState(0.45);
  const [cMinDays, setCMinDays] = useState(1);
  const [cMaxDays, setCMaxDays] = useState(2);
  const [cNotes, setCNotes] = useState('');
  const [cActive, setCActive] = useState(true);
  const [confirmDeleteCourierId, setConfirmDeleteCourierId] = useState<string | null>(null);

  // Connection modal
  const [connModal, setConnModal] = useState(false);
  const [editingConn, setEditingConn] = useState<CourierConnection | null>(null);
  const [cnClientId, setCnClientId] = useState('');
  const [cnCourierId, setCnCourierId] = useState('');
  const [cnToken, setCnToken] = useState('');
  const [cnAccountCode, setCnAccountCode] = useState('');
  const [cnAutoSync, setCnAutoSync] = useState(true);
  const [cnActive, setCnActive] = useState(true);
  const [showToken, setShowToken] = useState(false);
  const [testingConnId, setTestingConnId] = useState<string | null>(null);
  const [confirmDeleteConnId, setConfirmDeleteConnId] = useState<string | null>(null);

  const [busy, setBusy] = useState(false);

  const openCreateCourier = () => {
    setEditingCourier(null);
    setCName('');
    setCCode('');
    setCCountry('MK');
    setCApiBaseUrl('');
    setCApiPath('/api/v1/shipments');
    setCAuthType('bearer');
    setCAuthHeaderName('');
    setCTrackingPath('trackingNumber');
    setCBaseRate(2.5);
    setCExtraKgRate(0.45);
    setCMinDays(1);
    setCMaxDays(2);
    setCNotes('');
    setCActive(true);
    setCourierModal(true);
  };

  const openEditCourier = (c: CourierConfig) => {
    setEditingCourier(c);
    setCName(c.name);
    setCCode(c.code);
    setCCountry(c.country);
    setCApiBaseUrl(c.apiBaseUrl || '');
    setCApiPath(c.apiCreateOrderPath || '');
    setCAuthType(c.authType);
    setCAuthHeaderName(c.authHeaderName || '');
    setCTrackingPath(c.trackingFieldPath || '');
    setCBaseRate(c.baseRateEur);
    setCExtraKgRate(c.perExtraKgEur);
    setCMinDays(c.minDays);
    setCMaxDays(c.maxDays);
    setCNotes(c.notes || '');
    setCActive(c.active);
    setCourierModal(true);
  };

  const handleSaveCourier = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!cName.trim() || !cCode.trim()) return;
    setBusy(true);
    try {
      const payload = {
        name: cName.trim(),
        code: cCode.trim().toUpperCase(),
        country: cCountry,
        apiBaseUrl: cApiBaseUrl.trim(),
        apiCreateOrderPath: cApiPath.trim(),
        authType: cAuthType,
        authHeaderName: cAuthHeaderName.trim(),
        trackingFieldPath: cTrackingPath.trim(),
        baseRateEur: cBaseRate,
        perExtraKgEur: cExtraKgRate,
        minDays: cMinDays,
        maxDays: cMaxDays,
        active: cActive,
        notes: cNotes.trim(),
      };
      if (editingCourier) {
        await updateCourier(editingCourier.id, payload);
        onToast(`${t('cur_updated_toast')}: ${payload.name}`);
      } else {
        await createCourier(payload);
        onToast(`${t('cur_created_toast')}: ${payload.name}`);
      }
      setCourierModal(false);
    } catch {
      onToast(t('cur_err_save'), 'err');
    } finally {
      setBusy(false);
    }
  };

  const handleDeleteCourier = async (c: CourierConfig) => {
    setBusy(true);
    try {
      await deleteCourier(c.id, c.name);
      onToast(`${t('cur_deleted_toast')}: ${c.name}`);
      setConfirmDeleteCourierId(null);
    } catch {
      onToast(t('cur_err_delete'), 'err');
    } finally {
      setBusy(false);
    }
  };

  const handleSeedMk = async () => {
    setBusy(true);
    try {
      const count = await seedMacedoniaCouriers(couriers);
      if (count === 0) {
        onToast(t('cur_seed_none'));
      } else {
        onToast(`${t('cur_seed_added')}: ${count}`);
      }
    } catch {
      onToast(t('cur_err_save'), 'err');
    } finally {
      setBusy(false);
    }
  };

  const openCreateConn = () => {
    setEditingConn(null);
    setCnClientId(clients[0]?.id || '');
    setCnCourierId(couriers[0]?.id || '');
    setCnToken('');
    setCnAccountCode('');
    setCnAutoSync(true);
    setCnActive(true);
    setShowToken(false);
    setConnModal(true);
  };

  const openEditConn = (cn: CourierConnection) => {
    setEditingConn(cn);
    setCnClientId(cn.clientId);
    setCnCourierId(cn.courierId);
    setCnToken(cn.apiToken);
    setCnAccountCode(cn.accountCode || '');
    setCnAutoSync(cn.autoSyncOrders);
    setCnActive(cn.active);
    setShowToken(false);
    setConnModal(true);
  };

  const handleSaveConn = async (e: React.FormEvent) => {
    e.preventDefault();
    const client = clients.find((c) => c.id === cnClientId);
    const courier = couriers.find((c) => c.id === cnCourierId);
    if (!client || !courier || !cnToken.trim()) {
      onToast(t('cur_conn_err_required'), 'err');
      return;
    }
    setBusy(true);
    try {
      await saveCourierConnection({
        id: editingConn?.id,
        clientId: client.id,
        clientName: client.name,
        courierId: courier.id,
        courierName: courier.name,
        apiToken: cnToken.trim(),
        accountCode: cnAccountCode.trim(),
        autoSyncOrders: cnAutoSync,
        active: cnActive,
      });
      onToast(`${t('cur_conn_saved')}: ${client.name} ↔ ${courier.name}`);
      setConnModal(false);
    } catch {
      onToast(t('cur_err_save'), 'err');
    } finally {
      setBusy(false);
    }
  };

  const handleDeleteConn = async (cn: CourierConnection) => {
    setBusy(true);
    try {
      await deleteCourierConnection(cn.id, `${cn.clientName} ↔ ${cn.courierName}`);
      onToast(t('cur_conn_deleted'));
      setConfirmDeleteConnId(null);
    } catch {
      onToast(t('cur_err_delete'), 'err');
    } finally {
      setBusy(false);
    }
  };

  const handleTestConn = async (cn: CourierConnection) => {
    const courier = couriers.find((c) => c.id === cn.courierId);
    if (!courier || !courier.apiBaseUrl?.trim()) {
      onToast(t('cur_no_api_url'), 'err');
      return;
    }
    setTestingConnId(cn.id);
    try {
      const res = await testCourierConnectionApi(courier, cn.apiToken);
      if (res.authRejected) {
        onToast(t('cur_test_auth_err'), 'err');
      } else if (res.ok) {
        onToast(`${t('cur_test_ok')} (${courier.name})`);
      } else {
        onToast(res.error || t('cur_test_fail'), 'err');
      }
    } catch {
      onToast(t('cur_test_fail'), 'err');
    } finally {
      setTestingConnId(null);
    }
  };

  return (
    <div className="space-y-5">
      {/* Tabs & Actions */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="inline-flex rounded-lg bg-slate-100 p-1">
          <button
            type="button"
            onClick={() => setTab('couriers')}
            className={`rounded-md px-3.5 py-1.5 text-xs font-medium whitespace-nowrap ${
              tab === 'couriers'
                ? 'bg-white text-slate-900 shadow-sm'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            {t('cur_tab_couriers')} ({couriers.length})
          </button>
          <button
            type="button"
            onClick={() => setTab('connections')}
            className={`rounded-md px-3.5 py-1.5 text-xs font-medium whitespace-nowrap ${
              tab === 'connections'
                ? 'bg-white text-slate-900 shadow-sm'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            {t('cur_tab_connections')} ({connections.length})
          </button>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {tab === 'couriers' ? (
            <>
              <button
                type="button"
                disabled={busy}
                onClick={handleSeedMk}
                className="inline-flex items-center gap-2 rounded-lg border border-blue-200 bg-blue-50 px-3.5 py-2 text-xs font-semibold text-blue-800 hover:bg-blue-100 disabled:opacity-60 whitespace-nowrap"
              >
                <Sparkles className="h-3.5 w-3.5" />
                {t('cur_seed_mk')}
              </button>
              <button
                type="button"
                onClick={openCreateCourier}
                className="inline-flex items-center gap-2 rounded-lg bg-blue-700 px-4 py-2 text-sm font-medium text-white hover:bg-blue-800 whitespace-nowrap"
              >
                <Plus className="h-4 w-4" />
                {t('cur_add')}
              </button>
            </>
          ) : (
            <button
              type="button"
              disabled={clients.length === 0 || couriers.length === 0}
              onClick={openCreateConn}
              className="inline-flex items-center gap-2 rounded-lg bg-blue-700 px-4 py-2 text-sm font-medium text-white hover:bg-blue-800 disabled:opacity-50 whitespace-nowrap"
            >
              <KeyRound className="h-4 w-4" />
              {t('cur_conn_add')}
            </button>
          )}
        </div>
      </div>

      {tab === 'couriers' ? (
        <div className="overflow-hidden rounded-xl border border-slate-200 bg-white">
          {couriers.length === 0 ? (
            <div className="py-16 text-center px-4">
              <Truck className="mx-auto h-10 w-10 text-slate-300" />
              <p className="mt-3 text-sm font-medium text-slate-900">{t('cur_empty_title')}</p>
              <p className="mt-1 text-xs text-slate-500">{t('cur_empty_desc')}</p>
              <div className="mt-4 flex flex-wrap justify-center gap-2">
                <button
                  type="button"
                  disabled={busy}
                  onClick={handleSeedMk}
                  className="inline-flex items-center gap-2 rounded-lg border border-blue-200 bg-blue-50 px-4 py-2 text-xs font-semibold text-blue-800 hover:bg-blue-100"
                >
                  <Sparkles className="h-3.5 w-3.5" />
                  {t('cur_seed_mk')}
                </button>
                <button
                  type="button"
                  onClick={openCreateCourier}
                  className="inline-flex items-center gap-2 rounded-lg bg-blue-700 px-4 py-2 text-xs font-semibold text-white hover:bg-blue-800"
                >
                  <Plus className="h-3.5 w-3.5" />
                  {t('cur_add')}
                </button>
              </div>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead className="border-b border-slate-200 bg-slate-50 text-xs font-medium text-slate-500">
                  <tr>
                    <th className="px-5 py-3">{t('courier')}</th>
                    <th className="px-3 py-3">{t('cur_country')}</th>
                    <th className="px-3 py-3">API</th>
                    <th className="px-3 py-3 text-right">{t('cur_rate_base')}</th>
                    <th className="px-3 py-3 text-right">ETA</th>
                    <th className="px-3 py-3">{t('status')}</th>
                    <th className="px-5 py-3 text-right">{t('actions')}</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {couriers.map((c) => (
                    <tr key={c.id} className="hover:bg-slate-50/70">
                      <td className="px-5 py-3">
                        <div className="font-semibold text-slate-900">{c.name}</div>
                        <div className="font-mono text-[11px] text-slate-500">
                          {t('cur_prefix')}: {c.code}
                        </div>
                      </td>
                      <td className="px-3 py-3 text-xs text-slate-700">
                        {COUNTRY_LABEL[c.country]}
                      </td>
                      <td className="px-3 py-3 text-xs">
                        {c.apiBaseUrl ? (
                          <div>
                            <div className="font-mono text-[11px] text-emerald-700 truncate max-w-[240px]">
                              {c.apiBaseUrl}
                            </div>
                            <div className="text-[11px] text-slate-500">
                              {AUTH_LABEL[c.authType]} · {c.trackingFieldPath || 'trackingNumber'}
                            </div>
                          </div>
                        ) : (
                          <span className="text-slate-400">{t('cur_api_not_set')}</span>
                        )}
                      </td>
                      <td className="px-3 py-3 text-right font-mono text-xs tabular-nums">
                        <div className="font-semibold text-slate-900">
                          {formatMoney(c.baseRateEur)}
                        </div>
                        <div className="text-[11px] text-slate-500">
                          +{formatMoney(c.perExtraKgEur)}/kg
                        </div>
                      </td>
                      <td className="px-3 py-3 text-right font-mono text-xs text-slate-600 tabular-nums">
                        {c.minDays}–{c.maxDays} d
                      </td>
                      <td className="px-3 py-3 text-xs">
                        <span
                          className={`font-medium ${
                            c.active ? 'text-emerald-700' : 'text-slate-400'
                          }`}
                        >
                          {c.active ? t('active') : t('inactive')}
                        </span>
                      </td>
                      <td className="px-5 py-3">
                        <div className="flex items-center justify-end gap-1">
                          <button
                            type="button"
                            onClick={() => openEditCourier(c)}
                            title={t('edit')}
                            className="rounded-md p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-900"
                          >
                            <Edit2 className="h-4 w-4" />
                          </button>
                          {confirmDeleteCourierId === c.id ? (
                            <div className="flex items-center gap-1 ml-1">
                              <button
                                type="button"
                                disabled={busy}
                                onClick={() => handleDeleteCourier(c)}
                                className="rounded-md bg-red-600 px-2 py-1 text-[11px] font-semibold text-white hover:bg-red-700"
                              >
                                {t('delete')}
                              </button>
                              <button
                                type="button"
                                onClick={() => setConfirmDeleteCourierId(null)}
                                className="rounded-md border border-slate-200 px-2 py-1 text-[11px] text-slate-600 hover:bg-slate-50"
                              >
                                {t('cancel')}
                              </button>
                            </div>
                          ) : (
                            <button
                              type="button"
                              onClick={() => setConfirmDeleteCourierId(c.id)}
                              title={t('delete')}
                              className="rounded-md p-1.5 text-slate-400 hover:bg-red-50 hover:text-red-700"
                            >
                              <Trash2 className="h-4 w-4" />
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      ) : (
        <div className="space-y-4">
          <div className="rounded-xl border border-blue-100 bg-blue-50/70 px-5 py-3.5 text-xs text-blue-900">
            <span className="font-semibold">{t('cur_conn_info_title')}: </span>
            {t('cur_conn_info_desc')}
          </div>

          <div className="overflow-hidden rounded-xl border border-slate-200 bg-white">
            {connections.length === 0 ? (
              <div className="py-16 text-center px-4">
                <Link2 className="mx-auto h-10 w-10 text-slate-300" />
                <p className="mt-3 text-sm font-medium text-slate-900">
                  {t('cur_conn_empty_title')}
                </p>
                <p className="mt-1 text-xs text-slate-500">{t('cur_conn_empty_desc')}</p>
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-sm">
                  <thead className="border-b border-slate-200 bg-slate-50 text-xs font-medium text-slate-500">
                    <tr>
                      <th className="px-5 py-3">{t('client')}</th>
                      <th className="px-3 py-3">{t('courier')}</th>
                      <th className="px-3 py-3">Token API</th>
                      <th className="px-3 py-3">Auto-Sync</th>
                      <th className="px-3 py-3">{t('cur_last_sync')}</th>
                      <th className="px-5 py-3 text-right">{t('actions')}</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {connections.map((cn) => (
                      <tr key={cn.id} className="hover:bg-slate-50/70">
                        <td className="px-5 py-3">
                          <div className="font-medium text-slate-900">{cn.clientName}</div>
                          {cn.accountCode && (
                            <div className="font-mono text-[11px] text-slate-500">
                              ID: {cn.accountCode}
                            </div>
                          )}
                        </td>
                        <td className="px-3 py-3 text-xs font-medium text-slate-800">
                          {cn.courierName}
                        </td>
                        <td className="px-3 py-3 font-mono text-xs text-slate-600">
                          {maskApiToken(cn.apiToken)}
                        </td>
                        <td className="px-3 py-3 text-xs">
                          {cn.autoSyncOrders && cn.active ? (
                            <span className="inline-flex items-center gap-1 font-medium text-emerald-700">
                              <CheckCircle2 className="h-3.5 w-3.5" />
                              {t('active')}
                            </span>
                          ) : (
                            <span className="text-slate-400">{t('inactive')}</span>
                          )}
                        </td>
                        <td className="px-3 py-3 font-mono text-xs text-slate-500 tabular-nums">
                          {formatDateShort(cn.lastSyncedAt)}
                        </td>
                        <td className="px-5 py-3">
                          <div className="flex items-center justify-end gap-1.5">
                            <button
                              type="button"
                              disabled={testingConnId === cn.id}
                              onClick={() => handleTestConn(cn)}
                              className="inline-flex items-center gap-1 rounded-md border border-slate-200 px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50 whitespace-nowrap"
                            >
                              {testingConnId === cn.id && (
                                <Loader2 className="h-3 w-3 animate-spin" />
                              )}
                              {t('cur_test_btn')}
                            </button>
                            <button
                              type="button"
                              onClick={() => openEditConn(cn)}
                              title={t('edit')}
                              className="rounded-md p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-900"
                            >
                              <Edit2 className="h-4 w-4" />
                            </button>
                            {confirmDeleteConnId === cn.id ? (
                              <div className="flex items-center gap-1">
                                <button
                                  type="button"
                                  disabled={busy}
                                  onClick={() => handleDeleteConn(cn)}
                                  className="rounded-md bg-red-600 px-2 py-1 text-[11px] font-semibold text-white hover:bg-red-700"
                                >
                                  {t('delete')}
                                </button>
                                <button
                                  type="button"
                                  onClick={() => setConfirmDeleteConnId(null)}
                                  className="rounded-md border border-slate-200 px-2 py-1 text-[11px] text-slate-600 hover:bg-slate-50"
                                >
                                  {t('cancel')}
                                </button>
                              </div>
                            ) : (
                              <button
                                type="button"
                                onClick={() => setConfirmDeleteConnId(cn.id)}
                                title={t('delete')}
                                className="rounded-md p-1.5 text-slate-400 hover:bg-red-50 hover:text-red-700"
                              >
                                <Trash2 className="h-4 w-4" />
                              </button>
                            )}
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      )}

      {/* Courier Create / Edit Modal */}
      {courierModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/45 p-4 backdrop-blur-[2px]">
          <div className="flex max-h-[90vh] w-full max-w-xl flex-col rounded-xl border border-slate-200 bg-white shadow-xl">
            <div className="flex items-center justify-between border-b border-slate-200 px-6 py-4">
              <h2 className="text-base font-semibold text-slate-900">
                {editingCourier ? t('cur_edit') : t('cur_add')}
              </h2>
              <button
                type="button"
                onClick={() => setCourierModal(false)}
                className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
            <form onSubmit={handleSaveCourier} className="flex-1 overflow-y-auto space-y-4 px-6 py-5">
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
                <div className="sm:col-span-2">
                  <label className="block text-xs font-medium text-slate-700">
                    {t('cur_name')} *
                  </label>
                  <input
                    required
                    value={cName}
                    onChange={(e) => setCName(e.target.value)}
                    placeholder="p.sh. Cargo Express MK"
                    className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2 text-sm focus:border-blue-600 focus:outline-none"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700">
                    {t('cur_prefix')} *
                  </label>
                  <input
                    required
                    value={cCode}
                    onChange={(e) => setCCode(e.target.value)}
                    placeholder="CEMK"
                    className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2 font-mono text-sm uppercase focus:border-blue-600 focus:outline-none"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
                <div>
                  <label className="block text-xs font-medium text-slate-700">
                    {t('cur_country')}
                  </label>
                  <select
                    value={cCountry}
                    onChange={(e) => setCCountry(e.target.value as CourierCountry)}
                    className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm focus:border-blue-600 focus:outline-none"
                  >
                    <option value="MK">Maqedoni e Veriut</option>
                    <option value="AL">Shqipëri</option>
                    <option value="XK">Kosovë</option>
                    <option value="INTL">Ndërkombëtare</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700">
                    {t('cur_rate_base')} (€)
                  </label>
                  <input
                    type="number"
                    step="0.01"
                    min="0"
                    value={cBaseRate}
                    onChange={(e) => setCBaseRate(Number(e.target.value) || 0)}
                    className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2 font-mono text-sm tabular-nums focus:border-blue-600 focus:outline-none"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700">
                    +/kg (€)
                  </label>
                  <input
                    type="number"
                    step="0.01"
                    min="0"
                    value={cExtraKgRate}
                    onChange={(e) => setCExtraKgRate(Number(e.target.value) || 0)}
                    className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2 font-mono text-sm tabular-nums focus:border-blue-600 focus:outline-none"
                  />
                </div>
              </div>

              <div className="border-t border-slate-200 pt-4 space-y-3">
                <div className="text-xs font-semibold text-slate-800">{t('cur_api_section')}</div>
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                  <div className="sm:col-span-2">
                    <label className="block text-xs font-medium text-slate-700">
                      API Base URL
                    </label>
                    <input
                      type="url"
                      value={cApiBaseUrl}
                      onChange={(e) => setCApiBaseUrl(e.target.value)}
                      placeholder="https://api.kargo-shembull.mk"
                      className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2 font-mono text-xs focus:border-blue-600 focus:outline-none"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-700">
                      Endpoint Path
                    </label>
                    <input
                      value={cApiPath}
                      onChange={(e) => setCApiPath(e.target.value)}
                      placeholder="/api/v1/shipments"
                      className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2 font-mono text-xs focus:border-blue-600 focus:outline-none"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <div>
                    <label className="block text-xs font-medium text-slate-700">
                      {t('cur_auth_type')}
                    </label>
                    <select
                      value={cAuthType}
                      onChange={(e) => setCAuthType(e.target.value as CourierAuthType)}
                      className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm focus:border-blue-600 focus:outline-none"
                    >
                      <option value="bearer">Bearer Token (Authorization)</option>
                      <option value="api_key_header">X-API-Key Header</option>
                      <option value="custom_header">Header i Personalizuar</option>
                      <option value="none">Pa autorizim</option>
                    </select>
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-700">
                      {t('cur_tracking_field')}
                    </label>
                    <input
                      value={cTrackingPath}
                      onChange={(e) => setCTrackingPath(e.target.value)}
                      placeholder="data.barcode"
                      className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2 font-mono text-xs focus:border-blue-600 focus:outline-none"
                    />
                  </div>
                </div>

                {cAuthType === 'custom_header' && (
                  <div>
                    <label className="block text-xs font-medium text-slate-700">
                      Header Name
                    </label>
                    <input
                      value={cAuthHeaderName}
                      onChange={(e) => setCAuthHeaderName(e.target.value)}
                      placeholder="X-Cargo-Token"
                      className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2 font-mono text-xs focus:border-blue-600 focus:outline-none"
                    />
                  </div>
                )}
              </div>

              <div className="grid grid-cols-3 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-700">Min ditë</label>
                  <input
                    type="number"
                    min="0"
                    value={cMinDays}
                    onChange={(e) => setCMinDays(Number(e.target.value) || 0)}
                    className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2 font-mono text-sm tabular-nums focus:border-blue-600 focus:outline-none"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700">Max ditë</label>
                  <input
                    type="number"
                    min="0"
                    value={cMaxDays}
                    onChange={(e) => setCMaxDays(Number(e.target.value) || 0)}
                    className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2 font-mono text-sm tabular-nums focus:border-blue-600 focus:outline-none"
                  />
                </div>
                <div className="flex items-end pb-2">
                  <label className="inline-flex items-center gap-2 text-xs font-medium text-slate-700 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={cActive}
                      onChange={(e) => setCActive(e.target.checked)}
                      className="h-4 w-4 rounded border-slate-300 text-blue-700"
                    />
                    {t('active')}
                  </label>
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700">{t('notes')}</label>
                <input
                  value={cNotes}
                  onChange={(e) => setCNotes(e.target.value)}
                  className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2 text-sm focus:border-blue-600 focus:outline-none"
                />
              </div>

              <div className="flex justify-end gap-2 border-t border-slate-200 pt-4">
                <button
                  type="button"
                  onClick={() => setCourierModal(false)}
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

      {/* Business ↔ Courier Token Connection Modal */}
      {connModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/45 p-4 backdrop-blur-[2px]">
          <div className="w-full max-w-md rounded-xl border border-slate-200 bg-white shadow-xl">
            <div className="flex items-center justify-between border-b border-slate-200 px-6 py-4">
              <h2 className="text-base font-semibold text-slate-900">
                {editingConn ? t('cur_conn_edit') : t('cur_conn_add')}
              </h2>
              <button
                type="button"
                onClick={() => setConnModal(false)}
                className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
            <form onSubmit={handleSaveConn} className="space-y-4 px-6 py-5">
              <div>
                <label className="block text-xs font-medium text-slate-700">{t('client')} *</label>
                <select
                  value={cnClientId}
                  disabled={Boolean(editingConn)}
                  onChange={(e) => setCnClientId(e.target.value)}
                  className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm disabled:bg-slate-50 focus:border-blue-600 focus:outline-none"
                >
                  {clients.map((cl) => (
                    <option key={cl.id} value={cl.id}>
                      {cl.name}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700">{t('courier')} *</label>
                <select
                  value={cnCourierId}
                  onChange={(e) => setCnCourierId(e.target.value)}
                  className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm focus:border-blue-600 focus:outline-none"
                >
                  {couriers.map((cr) => (
                    <option key={cr.id} value={cr.id}>
                      {cr.name} ({COUNTRY_LABEL[cr.country]})
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700">
                  API Token ({t('courier')}) *
                </label>
                <div className="relative mt-1">
                  <input
                    required
                    type={showToken ? 'text' : 'password'}
                    autoComplete="off"
                    value={cnToken}
                    onChange={(e) => setCnToken(e.target.value)}
                    placeholder="Vendos token-in nga paneli i kargos..."
                    className="w-full rounded-lg border border-slate-200 py-2 pl-3 pr-10 font-mono text-xs focus:border-blue-600 focus:outline-none"
                  />
                  <button
                    type="button"
                    onClick={() => setShowToken((v) => !v)}
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700"
                    aria-label="Shfaq token"
                  >
                    {showToken ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                  </button>
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700">
                  {t('cur_account_code')}
                </label>
                <input
                  value={cnAccountCode}
                  onChange={(e) => setCnAccountCode(e.target.value)}
                  placeholder="p.sh. MK-BIZ-001 (opsionale)"
                  className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2 font-mono text-xs focus:border-blue-600 focus:outline-none"
                />
              </div>

              <div className="space-y-2 pt-1">
                <label className="flex items-center gap-2 text-xs font-medium text-slate-700 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={cnAutoSync}
                    onChange={(e) => setCnAutoSync(e.target.checked)}
                    className="h-4 w-4 rounded border-slate-300 text-blue-700"
                  />
                  {t('cur_auto_sync_label')}
                </label>
                <label className="flex items-center gap-2 text-xs font-medium text-slate-700 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={cnActive}
                    onChange={(e) => setCnActive(e.target.checked)}
                    className="h-4 w-4 rounded border-slate-300 text-blue-700"
                  />
                  {t('active')}
                </label>
              </div>

              <div className="flex justify-end gap-2 border-t border-slate-200 pt-4">
                <button
                  type="button"
                  onClick={() => setConnModal(false)}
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
    </div>
  );
}
