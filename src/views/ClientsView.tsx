import { useState } from 'react';
import { Building2, CheckCircle2, Clock, Edit2, Loader2, Plus, ShieldX, Trash2, X } from 'lucide-react';
import {
  ALL_CHANNELS,
  ALL_COURIERS,
  type AppCurrency,
  type ClientBusiness,
  type Order,
  type OrderChannel,
  type Product,
  type UserProfile,
} from '../types/wms';
import { useSettings } from '../contexts/SettingsContext';
import {
  approveBusinessUser,
  createClient,
  deleteClient,
  rejectBusinessUser,
  updateClient,
  type ClientInput,
} from '../services/wmsService';

interface ClientsViewProps {
  clients: ClientBusiness[];
  products: Product[];
  orders: Order[];
  isAdmin?: boolean;
  registeredUsers?: UserProfile[];
  onFilterClient: (clientId: string) => void;
  onToast: (msg: string, kind?: 'ok' | 'err') => void;
}

const EMPTY_FORM: ClientInput = {
  name: '',
  contactPerson: '',
  email: '',
  phone: '',
  address: '',
  channels: ['Shopify'],
  defaultCourier: ALL_COURIERS[0],
  basePackFee: 1.8,
  extraItemFee: 0.35,
  storageFeePerUnit: 0.08,
  boxFeeSmall: 0.45,
  boxFeeMedium: 0.7,
  boxFeeLarge: 1.15,
  active: true,
  notes: '',
};

export function ClientsView({
  clients,
  products,
  orders,
  isAdmin = false,
  registeredUsers = [],
  onFilterClient,
  onToast,
}: ClientsViewProps) {
  const { t, formatMoney, lang, currency, exchangeRate } = useSettings();
  const safeRate = Number.isFinite(exchangeRate) && exchangeRate > 0 ? exchangeRate : 61.5;

  const [section, setSection] = useState<'clients' | 'requests'>('clients');
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<ClientBusiness | null>(null);
  const [form, setForm] = useState<ClientInput>(EMPTY_FORM);
  const [rateCurrency, setRateCurrency] = useState<AppCurrency>(currency);
  const [busy, setBusy] = useState(false);

  // Approval state
  const [approvingUser, setApprovingUser] = useState<UserProfile | null>(null);
  const [linkClientId, setLinkClientId] = useState<string>('new');
  const [approveRateCurrency, setApproveRateCurrency] = useState<AppCurrency>(currency);
  const [approveRates, setApproveRates] = useState({
    basePackFee: 1.8,
    extraItemFee: 0.35,
    storageFeePerUnit: 0.08,
    boxFeeSmall: 0.45,
    boxFeeMedium: 0.7,
    boxFeeLarge: 1.15,
  });
  const [approveBusy, setApproveBusy] = useState(false);

  const eurToDisplay = (eur: number, target: AppCurrency): number => {
    const n = Number.isFinite(eur) ? eur : 0;
    if (target === 'MKD') {
      return Number((n * safeRate).toFixed(2));
    }
    return Number(n.toFixed(2));
  };

  const displayToEur = (val: number, source: AppCurrency): number => {
    const n = Number.isFinite(val) ? Math.max(0, val) : 0;
    if (source === 'MKD') {
      return Number((n / safeRate).toFixed(4));
    }
    return Number(n.toFixed(4));
  };

  const formatConvertedHint = (eur: number, current: AppCurrency): string => {
    if (current === 'MKD') {
      return `≈ ${eur.toFixed(2)} €`;
    }
    return `≈ ${Math.round(eur * safeRate)} ден`;
  };

  const clientAccounts = registeredUsers.filter((u) => u.role === 'client');
  const pendingCount = clientAccounts.filter((u) => u.approvalStatus === 'pending').length;

  const handleConfirmApprove = async () => {
    if (!approvingUser) return;
    setApproveBusy(true);
    try {
      await approveBusinessUser(approvingUser, {
        existingClientId: linkClientId === 'new' ? undefined : linkClientId,
        ...approveRates,
      });
      onToast(t('adm_reg_approved_toast'));
      setApprovingUser(null);
    } catch {
      onToast(lang === 'mk' ? 'Одобрувањето не успеа.' : 'Aprovimi dështoi.', 'err');
    } finally {
      setApproveBusy(false);
    }
  };

  const handleReject = async (u: UserProfile) => {
    try {
      await rejectBusinessUser(u);
      onToast(t('adm_reg_rejected_toast'));
    } catch {
      onToast(lang === 'mk' ? 'Одбивањето не успеа.' : 'Refuzimi dështoi.', 'err');
    }
  };

  const openCreate = () => {
    setEditing(null);
    setForm(EMPTY_FORM);
    setRateCurrency(currency);
    setModalOpen(true);
  };

  const openEdit = (c: ClientBusiness) => {
    setEditing(c);
    setForm({
      name: c.name,
      contactPerson: c.contactPerson || '',
      email: c.email,
      phone: c.phone,
      address: c.address || '',
      channels: c.channels,
      defaultCourier: c.defaultCourier,
      basePackFee: c.basePackFee,
      extraItemFee: c.extraItemFee,
      storageFeePerUnit: c.storageFeePerUnit,
      boxFeeSmall: c.boxFeeSmall,
      boxFeeMedium: c.boxFeeMedium,
      boxFeeLarge: c.boxFeeLarge,
      active: c.active,
      notes: c.notes || '',
    });
    setRateCurrency(currency);
    setModalOpen(true);
  };

  const toggleChannel = (ch: OrderChannel) => {
    setForm((prev) => {
      const exists = prev.channels.includes(ch);
      if (exists && prev.channels.length === 1) return prev;
      return {
        ...prev,
        channels: exists
          ? prev.channels.filter((x) => x !== ch)
          : [...prev.channels, ch].slice(0, 6),
      };
    });
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!form.name.trim() || !form.email.trim()) {
      onToast(
        lang === 'mk'
          ? 'Името на бизнисот и е-поштата се задолжителни.'
          : 'Emri i biznesit dhe email-i janë të detyrueshëm.',
        'err'
      );
      return;
    }
    setBusy(true);
    try {
      if (editing) {
        await updateClient(editing.id, form);
        onToast(`"${form.name}" ✓`);
      } else {
        await createClient(form);
        onToast(`"${form.name}" ✓`);
      }
      setModalOpen(false);
    } catch {
      onToast(lang === 'mk' ? 'Зачувувањето не успеа.' : 'Ruajtja e klientit dështoi.', 'err');
    } finally {
      setBusy(false);
    }
  };

  const handleDelete = async (c: ClientBusiness) => {
    const hasRecords =
      products.some((p) => p.clientId === c.id) || orders.some((o) => o.clientId === c.id);
    if (hasRecords) {
      onToast(
        lang === 'mk'
          ? 'Прво избришете ги производите/нарачките или деактивирајте го клиентот.'
          : 'Fshini fillimisht produktet/porositë ose çaktivizoni klientin.',
        'err'
      );
      return;
    }
    try {
      await deleteClient(c.id);
      onToast(`"${c.name}" ✓`);
    } catch {
      onToast(lang === 'mk' ? 'Бришењето не успеа.' : 'Fshirja e klientit dështoi.', 'err');
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="text-lg font-semibold text-slate-900">{t('cli_heading')}</h2>
          <p className="text-sm text-slate-500">{t('cli_subheading')}</p>
        </div>
        <div className="flex flex-wrap items-center gap-2.5">
          {isAdmin && (
            <div className="inline-flex rounded-lg bg-slate-100 p-1 text-xs font-medium">
              <button
                type="button"
                onClick={() => setSection('clients')}
                className={`rounded-md px-3 py-1.5 whitespace-nowrap ${
                  section === 'clients' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600'
                }`}
              >
                {t('adm_reg_tab_all')} ({clients.length})
              </button>
              <button
                type="button"
                onClick={() => setSection('requests')}
                className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 whitespace-nowrap ${
                  section === 'requests' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600'
                }`}
              >
                {t('adm_reg_tab_requests')}
                {pendingCount > 0 && (
                  <span className="font-mono font-semibold text-amber-700 tabular-nums">
                    ({pendingCount})
                  </span>
                )}
              </button>
            </div>
          )}
          <button
            type="button"
            onClick={openCreate}
            className="inline-flex items-center gap-2 rounded-lg bg-blue-700 px-4 py-2 text-sm font-medium text-white hover:bg-blue-800 whitespace-nowrap"
          >
            <Plus className="h-4 w-4" />
            {t('cli_add')}
          </button>
        </div>
      </div>

      {isAdmin && section === 'requests' ? (
        <div className="overflow-hidden rounded-xl border border-slate-200 bg-white">
          <div className="border-b border-slate-200 px-6 py-4">
            <h3 className="text-sm font-semibold text-slate-900">{t('adm_reg_title')}</h3>
          </div>
          {clientAccounts.length === 0 ? (
            <div className="py-12 text-center text-sm text-slate-500">
              {lang === 'mk'
                ? 'Сè уште нема регистрирани бизнис сметки.'
                : 'Ende nuk ka regjistrime nga bizneset.'}
            </div>
          ) : (
            <div className="divide-y divide-slate-100">
              {clientAccounts.map((u) => {
                const st = u.approvalStatus || 'pending';
                const linkedClient = clients.find((c) => c.id === u.clientId);
                return (
                  <div
                    key={u.uid}
                    className="flex flex-wrap items-center justify-between gap-4 px-6 py-4"
                  >
                    <div className="min-w-0">
                      <div className="flex items-center gap-2.5">
                        <span className="text-sm font-semibold text-slate-900">
                          {u.businessName || u.displayName}
                        </span>
                        <span
                          className={`inline-flex items-center gap-1 text-xs font-semibold ${
                            st === 'approved'
                              ? 'text-emerald-700'
                              : st === 'rejected'
                              ? 'text-red-700'
                              : 'text-amber-700'
                          }`}
                        >
                          {st === 'approved' ? (
                            <CheckCircle2 className="h-3.5 w-3.5" />
                          ) : st === 'rejected' ? (
                            <ShieldX className="h-3.5 w-3.5" />
                          ) : (
                            <Clock className="h-3.5 w-3.5" />
                          )}
                          {st === 'approved'
                            ? t('active')
                            : st === 'rejected'
                            ? t('adm_reg_reject')
                            : t('pend_status_value')}
                        </span>
                      </div>
                      <div className="mt-1 text-xs text-slate-600">
                        {u.contactPerson || '—'} · {u.email} ·{' '}
                        <span className="font-mono">{u.phone || '—'}</span>
                      </div>
                      <div className="mt-0.5 text-[11px] text-slate-500">
                        {(u.channels || []).join(' · ')} · {u.defaultCourier || '—'}
                        {linkedClient && ` · → ${linkedClient.name}`}
                      </div>
                    </div>
                    <div className="flex items-center gap-2">
                      {st !== 'approved' && (
                        <button
                          type="button"
                          onClick={() => {
                            const emailMatch = clients.find(
                              (c) => c.email.toLowerCase() === u.email.toLowerCase()
                            );
                            setLinkClientId(emailMatch ? emailMatch.id : 'new');
                            setApproveRateCurrency(currency);
                            setApprovingUser(u);
                          }}
                          className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-700 px-3 py-1.5 text-xs font-medium text-white hover:bg-emerald-800 whitespace-nowrap"
                        >
                          <CheckCircle2 className="h-3.5 w-3.5" />
                          {t('adm_reg_approve')}
                        </button>
                      )}
                      {st !== 'rejected' && (
                        <button
                          type="button"
                          onClick={() => handleReject(u)}
                          className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-medium text-red-700 hover:bg-red-50 whitespace-nowrap"
                        >
                          <ShieldX className="h-3.5 w-3.5" />
                          {t('adm_reg_reject')}
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      ) : clients.length === 0 ? (
        <div className="rounded-xl border border-dashed border-slate-300 bg-white py-16 text-center">
          <Building2 className="mx-auto h-10 w-10 text-slate-400" />
          <p className="mt-3 text-sm font-medium text-slate-900">{t('cli_empty_title')}</p>
          <p className="mt-1 text-xs text-slate-500">{t('cli_empty_desc')}</p>
          <button
            type="button"
            onClick={openCreate}
            className="mt-5 inline-flex items-center gap-2 rounded-lg bg-blue-700 px-4 py-2 text-sm font-medium text-white hover:bg-blue-800 whitespace-nowrap"
          >
            <Plus className="h-4 w-4" />
            {t('cli_add_first')}
          </button>
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-5 md:grid-cols-2 xl:grid-cols-3">
          {clients.map((c) => {
            const cProducts = products.filter((p) => p.clientId === c.id);
            const cUnits = cProducts.reduce((s, p) => s + p.stockQty, 0);
            const cOrders = orders.filter((o) => o.clientId === c.id && o.status !== 'cancelled');
            const cFees = cOrders
              .filter((o) => ['packed', 'ready_to_ship', 'shipped'].includes(o.status))
              .reduce((s, o) => s + o.totalPackFee, 0);

            return (
              <div
                key={c.id}
                className="flex flex-col rounded-xl border border-slate-200 bg-white p-5"
              >
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <h3 className="text-base font-semibold text-slate-900">{c.name}</h3>
                    <div className="mt-0.5 text-xs text-slate-500">
                      {c.contactPerson || '—'} · {c.active ? t('active') : t('inactive')}
                    </div>
                  </div>
                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      onClick={() => openEdit(c)}
                      className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-900"
                      aria-label={t('edit')}
                    >
                      <Edit2 className="h-4 w-4" />
                    </button>
                    <button
                      type="button"
                      onClick={() => handleDelete(c)}
                      className="rounded-lg p-1.5 text-slate-400 hover:bg-red-50 hover:text-red-700"
                      aria-label={t('delete')}
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  </div>
                </div>

                <div className="mt-3 text-xs text-slate-600 space-y-0.5">
                  <div>{c.email}</div>
                  <div className="font-mono tabular-nums">{c.phone || '—'}</div>
                  <div>{t('channel')}: {c.channels.join(' · ')}</div>
                  <div>{t('courier')}: {c.defaultCourier}</div>
                </div>

                <div className="mt-4 grid grid-cols-3 divide-x divide-slate-100 border-y border-slate-100 py-3 text-center">
                  <div>
                    <div className="text-[11px] text-slate-500">{t('cli_products')}</div>
                    <div className="mt-0.5 font-mono text-sm font-semibold text-slate-900 tabular-nums">
                      {cProducts.length} ({cUnits})
                    </div>
                  </div>
                  <div>
                    <div className="text-[11px] text-slate-500">{t('cli_orders')}</div>
                    <div className="mt-0.5 font-mono text-sm font-semibold text-slate-900 tabular-nums">
                      {cOrders.length}
                    </div>
                  </div>
                  <div>
                    <div className="text-[11px] text-slate-500">{t('cli_service')}</div>
                    <div className="mt-0.5 font-mono text-sm font-semibold text-slate-900 tabular-nums">
                      {formatMoney(cFees)}
                    </div>
                  </div>
                </div>

                <div className="mt-3 flex items-center justify-between text-xs text-slate-500">
                  <span className="font-mono tabular-nums">
                    {formatMoney(c.basePackFee)} · +{formatMoney(c.extraItemFee)}/art
                  </span>
                  <button
                    type="button"
                    onClick={() => onFilterClient(c.id)}
                    className="font-medium text-blue-700 hover:text-blue-900 whitespace-nowrap"
                  >
                    {t('cli_filter_account')}
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Client Create/Edit Modal */}
      {modalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/45 p-4 backdrop-blur-[2px]">
          <div className="flex max-h-[90vh] w-full max-w-2xl flex-col rounded-xl border border-slate-200 bg-white shadow-xl">
            <div className="flex items-center justify-between border-b border-slate-200 px-6 py-4">
              <h2 className="text-base font-semibold text-slate-900">
                {editing ? 'Ndrysho Klientin' : 'Regjistro Klient të Ri'}
              </h2>
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100"
                aria-label="Mbyll"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <form onSubmit={handleSubmit} className="flex-1 overflow-y-auto px-6 py-5 space-y-4">
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <div>
                  <label className="block text-xs font-medium text-slate-700">Emri i Biznesit *</label>
                  <input
                    required
                    value={form.name}
                    onChange={(e) => setForm({ ...form, name: e.target.value })}
                    placeholder="p.sh. Bukuria Natyrale"
                    className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2 text-sm focus:border-blue-600 focus:outline-none"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700">Personi Kontaktues</label>
                  <input
                    value={form.contactPerson}
                    onChange={(e) => setForm({ ...form, contactPerson: e.target.value })}
                    className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2 text-sm focus:border-blue-600 focus:outline-none"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700">Email *</label>
                  <input
                    required
                    type="email"
                    value={form.email}
                    onChange={(e) => setForm({ ...form, email: e.target.value })}
                    className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2 text-sm focus:border-blue-600 focus:outline-none"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700">Telefoni</label>
                  <input
                    value={form.phone}
                    onChange={(e) => setForm({ ...form, phone: e.target.value })}
                    className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2 font-mono text-sm focus:border-blue-600 focus:outline-none"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <div>
                  <label className="block text-xs font-medium text-slate-700">Adresa</label>
                  <input
                    value={form.address}
                    onChange={(e) => setForm({ ...form, address: e.target.value })}
                    className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2 text-sm focus:border-blue-600 focus:outline-none"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700">Korrieri i preferuar</label>
                  <select
                    value={form.defaultCourier}
                    onChange={(e) => setForm({ ...form, defaultCourier: e.target.value })}
                    className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm focus:border-blue-600 focus:outline-none"
                  >
                    {ALL_COURIERS.map((cr) => (
                      <option key={cr} value={cr}>
                        {cr}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700">
                  Kanalet e lidhura online
                </label>
                <div className="mt-1.5 flex flex-wrap gap-2">
                  {ALL_CHANNELS.map((ch) => {
                    const active = form.channels.includes(ch);
                    return (
                      <button
                        key={ch}
                        type="button"
                        onClick={() => toggleChannel(ch)}
                        className={`rounded-lg border px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap ${
                          active
                            ? 'border-blue-700 bg-blue-700 text-white'
                            : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                        }`}
                      >
                        {ch}
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Billing Rates */}
              <div className="rounded-lg border border-slate-200 bg-slate-50 p-4">
                <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h3 className="text-xs font-semibold text-slate-800">
                      {lang === 'mk'
                        ? 'Тарифи за пакување и складирање'
                        : 'Tarifat e Shërbimit të Paketimit & Magazinimit'}
                    </h3>
                    <p className="text-[11px] text-slate-500">
                      1 EUR = {safeRate} ден
                    </p>
                  </div>
                  <div className="inline-flex rounded-lg bg-slate-200/70 p-0.5 text-[11px] font-semibold">
                    <button
                      type="button"
                      onClick={() => setRateCurrency('EUR')}
                      className={`rounded-md px-2.5 py-1 transition-colors ${
                        rateCurrency === 'EUR'
                          ? 'bg-white text-slate-900 shadow-sm'
                          : 'text-slate-600 hover:text-slate-900'
                      }`}
                    >
                      EUR (€)
                    </button>
                    <button
                      type="button"
                      onClick={() => setRateCurrency('MKD')}
                      className={`rounded-md px-2.5 py-1 transition-colors ${
                        rateCurrency === 'MKD'
                          ? 'bg-white text-slate-900 shadow-sm'
                          : 'text-slate-600 hover:text-slate-900'
                      }`}
                    >
                      MKD (ден)
                    </button>
                  </div>
                </div>
                <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
                  <div>
                    <label className="block text-[11px] font-medium text-slate-600">
                      {lang === 'mk' ? 'Основно пакување' : 'Paketim bazë / porosi'} (
                      {rateCurrency === 'MKD' ? 'ден' : '€'})
                    </label>
                    <input
                      type="number"
                      step={rateCurrency === 'MKD' ? '1' : '0.05'}
                      min="0"
                      value={eurToDisplay(form.basePackFee, rateCurrency)}
                      onChange={(e) =>
                        setForm({
                          ...form,
                          basePackFee: displayToEur(Number(e.target.value), rateCurrency),
                        })
                      }
                      className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 font-mono text-sm tabular-nums focus:border-blue-600 focus:outline-none"
                    />
                    <div className="mt-0.5 font-mono text-[10px] text-slate-400 tabular-nums">
                      {formatConvertedHint(form.basePackFee, rateCurrency)}
                    </div>
                  </div>
                  <div>
                    <label className="block text-[11px] font-medium text-slate-600">
                      {lang === 'mk' ? 'Дополнителен артикл' : 'Artikull shtesë'} (
                      {rateCurrency === 'MKD' ? 'ден' : '€'})
                    </label>
                    <input
                      type="number"
                      step={rateCurrency === 'MKD' ? '1' : '0.05'}
                      min="0"
                      value={eurToDisplay(form.extraItemFee, rateCurrency)}
                      onChange={(e) =>
                        setForm({
                          ...form,
                          extraItemFee: displayToEur(Number(e.target.value), rateCurrency),
                        })
                      }
                      className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 font-mono text-sm tabular-nums focus:border-blue-600 focus:outline-none"
                    />
                    <div className="mt-0.5 font-mono text-[10px] text-slate-400 tabular-nums">
                      {formatConvertedHint(form.extraItemFee, rateCurrency)}
                    </div>
                  </div>
                  <div>
                    <label className="block text-[11px] font-medium text-slate-600">
                      {lang === 'mk' ? 'Складирање / ед. / мес.' : 'Magazinim / njësi / muaj'} (
                      {rateCurrency === 'MKD' ? 'ден' : '€'})
                    </label>
                    <input
                      type="number"
                      step={rateCurrency === 'MKD' ? '0.5' : '0.01'}
                      min="0"
                      value={eurToDisplay(form.storageFeePerUnit, rateCurrency)}
                      onChange={(e) =>
                        setForm({
                          ...form,
                          storageFeePerUnit: displayToEur(Number(e.target.value), rateCurrency),
                        })
                      }
                      className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 font-mono text-sm tabular-nums focus:border-blue-600 focus:outline-none"
                    />
                    <div className="mt-0.5 font-mono text-[10px] text-slate-400 tabular-nums">
                      {formatConvertedHint(form.storageFeePerUnit, rateCurrency)}
                    </div>
                  </div>
                  <div>
                    <label className="block text-[11px] font-medium text-slate-600">
                      {lang === 'mk' ? 'Кутија S' : 'Kuti S'} (
                      {rateCurrency === 'MKD' ? 'ден' : '€'})
                    </label>
                    <input
                      type="number"
                      step={rateCurrency === 'MKD' ? '1' : '0.05'}
                      min="0"
                      value={eurToDisplay(form.boxFeeSmall, rateCurrency)}
                      onChange={(e) =>
                        setForm({
                          ...form,
                          boxFeeSmall: displayToEur(Number(e.target.value), rateCurrency),
                        })
                      }
                      className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 font-mono text-sm tabular-nums focus:border-blue-600 focus:outline-none"
                    />
                    <div className="mt-0.5 font-mono text-[10px] text-slate-400 tabular-nums">
                      {formatConvertedHint(form.boxFeeSmall, rateCurrency)}
                    </div>
                  </div>
                  <div>
                    <label className="block text-[11px] font-medium text-slate-600">
                      {lang === 'mk' ? 'Кутија M' : 'Kuti M'} (
                      {rateCurrency === 'MKD' ? 'ден' : '€'})
                    </label>
                    <input
                      type="number"
                      step={rateCurrency === 'MKD' ? '1' : '0.05'}
                      min="0"
                      value={eurToDisplay(form.boxFeeMedium, rateCurrency)}
                      onChange={(e) =>
                        setForm({
                          ...form,
                          boxFeeMedium: displayToEur(Number(e.target.value), rateCurrency),
                        })
                      }
                      className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 font-mono text-sm tabular-nums focus:border-blue-600 focus:outline-none"
                    />
                    <div className="mt-0.5 font-mono text-[10px] text-slate-400 tabular-nums">
                      {formatConvertedHint(form.boxFeeMedium, rateCurrency)}
                    </div>
                  </div>
                  <div>
                    <label className="block text-[11px] font-medium text-slate-600">
                      {lang === 'mk' ? 'Кутија L' : 'Kuti L'} (
                      {rateCurrency === 'MKD' ? 'ден' : '€'})
                    </label>
                    <input
                      type="number"
                      step={rateCurrency === 'MKD' ? '1' : '0.05'}
                      min="0"
                      value={eurToDisplay(form.boxFeeLarge, rateCurrency)}
                      onChange={(e) =>
                        setForm({
                          ...form,
                          boxFeeLarge: displayToEur(Number(e.target.value), rateCurrency),
                        })
                      }
                      className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 font-mono text-sm tabular-nums focus:border-blue-600 focus:outline-none"
                    />
                    <div className="mt-0.5 font-mono text-[10px] text-slate-400 tabular-nums">
                      {formatConvertedHint(form.boxFeeLarge, rateCurrency)}
                    </div>
                  </div>
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700">Shënime paketimi</label>
                <input
                  value={form.notes}
                  onChange={(e) => setForm({ ...form, notes: e.target.value })}
                  className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2 text-sm focus:border-blue-600 focus:outline-none"
                />
              </div>

              <label className="inline-flex items-center gap-2 text-sm text-slate-700">
                <input
                  type="checkbox"
                  checked={form.active}
                  onChange={(e) => setForm({ ...form, active: e.target.checked })}
                  className="h-4 w-4 rounded border-slate-300 text-blue-700 focus:ring-blue-600"
                />
                Llogari aktive
              </label>

              <div className="flex justify-end gap-2 border-t border-slate-200 pt-4">
                <button
                  type="button"
                  onClick={() => setModalOpen(false)}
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
                  {editing ? 'Ruaj Ndryshimet' : 'Regjistro Klientin'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Approve Business Modal */}
      {approvingUser && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/45 p-4 backdrop-blur-[2px]">
          <div className="w-full max-w-lg rounded-xl border border-slate-200 bg-white shadow-xl">
            <div className="flex items-center justify-between border-b border-slate-200 px-6 py-4">
              <h2 className="text-base font-semibold text-slate-900">{t('adm_reg_approve')}</h2>
              <button
                type="button"
                onClick={() => setApprovingUser(null)}
                className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
            <div className="px-6 py-5 space-y-4">
              <div className="rounded-lg bg-slate-50 p-3 text-xs">
                <div className="font-semibold text-slate-900">
                  {approvingUser.businessName || approvingUser.displayName}
                </div>
                <div className="mt-0.5 text-slate-600">{approvingUser.email}</div>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700">
                  {t('adm_reg_link_mode')}
                </label>
                <select
                  value={linkClientId}
                  onChange={(e) => setLinkClientId(e.target.value)}
                  className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm"
                >
                  <option value="new">{t('adm_reg_create_new')}</option>
                  {clients.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name} ({c.email})
                    </option>
                  ))}
                </select>
              </div>

              {linkClientId === 'new' && (
                <div className="rounded-lg border border-slate-200 bg-slate-50 p-3.5 space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="text-[11px] font-semibold text-slate-700">
                      {lang === 'mk' ? 'Тарифи за пакување' : 'Tarifat e paketimit'} · 1 EUR ={' '}
                      {safeRate} ден
                    </span>
                    <div className="inline-flex rounded-lg bg-slate-200/70 p-0.5 text-[11px] font-semibold">
                      <button
                        type="button"
                        onClick={() => setApproveRateCurrency('EUR')}
                        className={`rounded-md px-2 py-0.5 transition-colors ${
                          approveRateCurrency === 'EUR'
                            ? 'bg-white text-slate-900 shadow-sm'
                            : 'text-slate-600 hover:text-slate-900'
                        }`}
                      >
                        EUR (€)
                      </button>
                      <button
                        type="button"
                        onClick={() => setApproveRateCurrency('MKD')}
                        className={`rounded-md px-2 py-0.5 transition-colors ${
                          approveRateCurrency === 'MKD'
                            ? 'bg-white text-slate-900 shadow-sm'
                            : 'text-slate-600 hover:text-slate-900'
                        }`}
                      >
                        MKD (ден)
                      </button>
                    </div>
                  </div>

                  <div className="grid grid-cols-3 gap-2.5">
                    <div>
                      <label className="block text-[11px] text-slate-600">
                        {t('cp_base_fee')} ({approveRateCurrency === 'MKD' ? 'ден' : '€'})
                      </label>
                      <input
                        type="number"
                        step={approveRateCurrency === 'MKD' ? '1' : '0.05'}
                        min="0"
                        value={eurToDisplay(approveRates.basePackFee, approveRateCurrency)}
                        onChange={(e) =>
                          setApproveRates({
                            ...approveRates,
                            basePackFee: displayToEur(Number(e.target.value), approveRateCurrency),
                          })
                        }
                        className="mt-1 w-full rounded-md border border-slate-200 bg-white px-2 py-1 font-mono text-sm tabular-nums"
                      />
                      <div className="mt-0.5 font-mono text-[10px] text-slate-400 tabular-nums">
                        {formatConvertedHint(approveRates.basePackFee, approveRateCurrency)}
                      </div>
                    </div>
                    <div>
                      <label className="block text-[11px] text-slate-600">
                        {t('cp_extra_fee')} ({approveRateCurrency === 'MKD' ? 'ден' : '€'})
                      </label>
                      <input
                        type="number"
                        step={approveRateCurrency === 'MKD' ? '1' : '0.05'}
                        min="0"
                        value={eurToDisplay(approveRates.extraItemFee, approveRateCurrency)}
                        onChange={(e) =>
                          setApproveRates({
                            ...approveRates,
                            extraItemFee: displayToEur(Number(e.target.value), approveRateCurrency),
                          })
                        }
                        className="mt-1 w-full rounded-md border border-slate-200 bg-white px-2 py-1 font-mono text-sm tabular-nums"
                      />
                      <div className="mt-0.5 font-mono text-[10px] text-slate-400 tabular-nums">
                        {formatConvertedHint(approveRates.extraItemFee, approveRateCurrency)}
                      </div>
                    </div>
                    <div>
                      <label className="block text-[11px] text-slate-600">
                        {t('cp_storage_fee')} ({approveRateCurrency === 'MKD' ? 'ден' : '€'})
                      </label>
                      <input
                        type="number"
                        step={approveRateCurrency === 'MKD' ? '0.5' : '0.01'}
                        min="0"
                        value={eurToDisplay(approveRates.storageFeePerUnit, approveRateCurrency)}
                        onChange={(e) =>
                          setApproveRates({
                            ...approveRates,
                            storageFeePerUnit: displayToEur(
                              Number(e.target.value),
                              approveRateCurrency
                            ),
                          })
                        }
                        className="mt-1 w-full rounded-md border border-slate-200 bg-white px-2 py-1 font-mono text-sm tabular-nums"
                      />
                      <div className="mt-0.5 font-mono text-[10px] text-slate-400 tabular-nums">
                        {formatConvertedHint(approveRates.storageFeePerUnit, approveRateCurrency)}
                      </div>
                    </div>
                    <div>
                      <label className="block text-[11px] text-slate-600">
                        {lang === 'mk' ? 'Кутија S' : 'Kuti S'} (
                        {approveRateCurrency === 'MKD' ? 'ден' : '€'})
                      </label>
                      <input
                        type="number"
                        step={approveRateCurrency === 'MKD' ? '1' : '0.05'}
                        min="0"
                        value={eurToDisplay(approveRates.boxFeeSmall, approveRateCurrency)}
                        onChange={(e) =>
                          setApproveRates({
                            ...approveRates,
                            boxFeeSmall: displayToEur(Number(e.target.value), approveRateCurrency),
                          })
                        }
                        className="mt-1 w-full rounded-md border border-slate-200 bg-white px-2 py-1 font-mono text-sm tabular-nums"
                      />
                      <div className="mt-0.5 font-mono text-[10px] text-slate-400 tabular-nums">
                        {formatConvertedHint(approveRates.boxFeeSmall, approveRateCurrency)}
                      </div>
                    </div>
                    <div>
                      <label className="block text-[11px] text-slate-600">
                        {lang === 'mk' ? 'Кутија M' : 'Kuti M'} (
                        {approveRateCurrency === 'MKD' ? 'ден' : '€'})
                      </label>
                      <input
                        type="number"
                        step={approveRateCurrency === 'MKD' ? '1' : '0.05'}
                        min="0"
                        value={eurToDisplay(approveRates.boxFeeMedium, approveRateCurrency)}
                        onChange={(e) =>
                          setApproveRates({
                            ...approveRates,
                            boxFeeMedium: displayToEur(Number(e.target.value), approveRateCurrency),
                          })
                        }
                        className="mt-1 w-full rounded-md border border-slate-200 bg-white px-2 py-1 font-mono text-sm tabular-nums"
                      />
                      <div className="mt-0.5 font-mono text-[10px] text-slate-400 tabular-nums">
                        {formatConvertedHint(approveRates.boxFeeMedium, approveRateCurrency)}
                      </div>
                    </div>
                    <div>
                      <label className="block text-[11px] text-slate-600">
                        {lang === 'mk' ? 'Кутија L' : 'Kuti L'} (
                        {approveRateCurrency === 'MKD' ? 'ден' : '€'})
                      </label>
                      <input
                        type="number"
                        step={approveRateCurrency === 'MKD' ? '1' : '0.05'}
                        min="0"
                        value={eurToDisplay(approveRates.boxFeeLarge, approveRateCurrency)}
                        onChange={(e) =>
                          setApproveRates({
                            ...approveRates,
                            boxFeeLarge: displayToEur(Number(e.target.value), approveRateCurrency),
                          })
                        }
                        className="mt-1 w-full rounded-md border border-slate-200 bg-white px-2 py-1 font-mono text-sm tabular-nums"
                      />
                      <div className="mt-0.5 font-mono text-[10px] text-slate-400 tabular-nums">
                        {formatConvertedHint(approveRates.boxFeeLarge, approveRateCurrency)}
                      </div>
                    </div>
                  </div>
                </div>
              )}

              <div className="flex justify-end gap-2 border-t border-slate-200 pt-4">
                <button
                  type="button"
                  onClick={() => setApprovingUser(null)}
                  className="rounded-lg border border-slate-200 px-4 py-2 text-sm font-medium text-slate-700"
                >
                  {t('cancel')}
                </button>
                <button
                  type="button"
                  disabled={approveBusy}
                  onClick={handleConfirmApprove}
                  className="inline-flex items-center gap-2 rounded-lg bg-emerald-700 px-4 py-2 text-sm font-medium text-white hover:bg-emerald-800 disabled:opacity-60"
                >
                  {approveBusy && <Loader2 className="h-4 w-4 animate-spin" />}
                  {t('adm_reg_approve')}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
