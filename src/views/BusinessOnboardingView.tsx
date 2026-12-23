import { useState } from 'react';
import { sendEmailVerification, signOut, type User } from 'firebase/auth';
import {
  Box,
  Building2,
  Clock,
  Loader2,
  LogOut,
  MailCheck,
  RefreshCw,
  ShieldX,
} from 'lucide-react';
import { auth } from '../lib/firebase';
import { useSettings } from '../contexts/SettingsContext';
import {
  ALL_CHANNELS,
  ALL_COURIERS,
  isAdminEmail,
  type OrderChannel,
  type UserProfile,
} from '../types/wms';
import { registerBusinessProfile } from '../services/wmsService';

interface BusinessOnboardingProps {
  user: User;
  profile: UserProfile | null;
  onProfileCreated: (profile: UserProfile) => void;
  onRefresh: () => Promise<void>;
}

export function BusinessOnboardingView({
  user,
  profile,
  onProfileCreated,
  onRefresh,
}: BusinessOnboardingProps) {
  const { t, lang, setLang } = useSettings();
  const [businessName, setBusinessName] = useState(user.displayName || '');
  const [contactPerson, setContactPerson] = useState(user.displayName || '');
  const [phone, setPhone] = useState('');
  const [address, setAddress] = useState('');
  const [channels, setChannels] = useState<OrderChannel[]>(['Shopify']);
  const [defaultCourier, setDefaultCourier] = useState(ALL_COURIERS[0]);
  const [notes, setNotes] = useState('');
  const [busy, setBusy] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [verifyMsg, setVerifyMsg] = useState('');
  const [error, setError] = useState('');

  const toggleChannel = (ch: OrderChannel) => {
    setChannels((prev) => {
      const exists = prev.includes(ch);
      if (exists && prev.length === 1) return prev;
      return exists ? prev.filter((x) => x !== ch) : [...prev, ch].slice(0, 6);
    });
  };

  const handleSubmitProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    if (!businessName.trim() || !contactPerson.trim() || !phone.trim()) {
      setError(t('auth_err_fields'));
      return;
    }
    setBusy(true);
    try {
      const created = await registerBusinessProfile({
        businessName: businessName.trim(),
        contactPerson: contactPerson.trim(),
        phone: phone.trim(),
        address: address.trim(),
        channels,
        defaultCourier,
        notes: notes.trim(),
      });
      onProfileCreated(created);
    } catch {
      setError(
        lang === 'mk'
          ? 'Не успеа зачувувањето на барањето. Обидете се повторно.'
          : 'Ruajtja e kërkesës dështoi. Provoni përsëri.'
      );
    } finally {
      setBusy(false);
    }
  };

  const handleRefresh = async () => {
    setRefreshing(true);
    try {
      await user.reload();
      await onRefresh();
    } finally {
      setRefreshing(false);
    }
  };

  const handleResendVerification = async () => {
    setVerifyMsg('');
    try {
      await sendEmailVerification(user);
      setVerifyMsg(
        lang === 'mk'
          ? 'Линкот за верификација е испратен повторно.'
          : 'Linku i verifikimit u dërgua përsëri.'
      );
    } catch {
      setVerifyMsg(
        lang === 'mk'
          ? 'Почекајте малку пред повторно да испратите.'
          : 'Ju lutem prisni pak para se ta ridërgoni.'
      );
    }
  };

  return (
    <div className="flex min-h-screen flex-col bg-slate-50">
      <header className="flex h-16 items-center justify-between border-b border-slate-200 bg-white px-6">
        <div className="flex items-center gap-2.5">
          <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-blue-700 text-white">
            <Box className="h-4.5 w-4.5" />
          </div>
          <span className="text-base font-bold tracking-tight text-slate-900">PAKETO MK</span>
        </div>
        <div className="flex items-center gap-3">
          <div className="inline-flex rounded-lg bg-slate-100 p-0.5 text-xs font-semibold">
            <button
              type="button"
              onClick={() => setLang('sq')}
              className={`rounded-md px-2.5 py-1 ${
                lang === 'sq' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-500'
              }`}
            >
              SQ
            </button>
            <button
              type="button"
              onClick={() => setLang('mk')}
              className={`rounded-md px-2.5 py-1 ${
                lang === 'mk' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-500'
              }`}
            >
              MK
            </button>
          </div>
          <button
            type="button"
            onClick={() => signOut(auth)}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 whitespace-nowrap"
          >
            <LogOut className="h-3.5 w-3.5" />
            {t('logout')}
          </button>
        </div>
      </header>

      <main className="flex flex-1 items-center justify-center p-4 sm:p-8">
        {isAdminEmail(user.email) && !user.emailVerified ? (
          <div className="w-full max-w-md rounded-xl border border-slate-200 bg-white p-8 shadow-sm">
            <div className="flex items-start gap-3">
              <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-lg bg-amber-50 text-amber-700">
                <MailCheck className="h-5 w-5" />
              </div>
              <div>
                <h1 className="text-lg font-semibold text-slate-900">
                  {t('verify_banner_title')}
                </h1>
                <p className="mt-1 text-xs text-slate-500">{user.email}</p>
              </div>
            </div>
            <p className="mt-4 text-sm leading-relaxed text-slate-600">
              {lang === 'mk'
                ? 'За да го активирате пристапот како Superadmin и да ги одобрувате бизнисите, прво потврдете ја вашата е-пошта преку линкот што го испративме.'
                : 'Për të aktivizuar qasjen si Superadmin dhe për të aprovuar bizneset, ju lutem verifikoni fillimisht email-in tuaj përmes linkut që ju dërguam.'}
            </p>
            <div className="mt-6 flex flex-wrap gap-2">
              <button
                type="button"
                onClick={handleResendVerification}
                className="inline-flex items-center gap-2 rounded-lg bg-blue-700 px-4 py-2 text-xs font-semibold text-white hover:bg-blue-800 whitespace-nowrap"
              >
                <MailCheck className="h-4 w-4" />
                {t('verify_resend_btn')}
              </button>
              <button
                type="button"
                onClick={handleRefresh}
                disabled={refreshing}
                className="inline-flex items-center gap-2 rounded-lg border border-slate-200 bg-white px-4 py-2 text-xs font-semibold text-slate-900 hover:bg-slate-50 disabled:opacity-60 whitespace-nowrap"
              >
                <RefreshCw className={`h-4 w-4 ${refreshing ? 'animate-spin' : ''}`} />
                {t('verify_check_btn')}
              </button>
            </div>
            {verifyMsg && (
              <p className="mt-3 text-xs font-medium text-emerald-700">{verifyMsg}</p>
            )}
          </div>
        ) : !profile ? (
          /* New account completing business registration */
          <div className="w-full max-w-xl rounded-xl border border-slate-200 bg-white p-6 shadow-sm sm:p-8">
            <div className="flex items-center gap-3">
              <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-blue-50 text-blue-700">
                <Building2 className="h-5 w-5" />
              </div>
              <div>
                <h1 className="text-lg font-semibold text-slate-900">{t('auth_complete_title')}</h1>
                <p className="text-xs text-slate-500">{user.email}</p>
              </div>
            </div>
            <p className="mt-3 text-sm text-slate-600">{t('auth_complete_desc')}</p>

            <form onSubmit={handleSubmitProfile} className="mt-6 space-y-4">
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <div>
                  <label className="block text-xs font-medium text-slate-700">
                    {t('auth_business_name')} *
                  </label>
                  <input
                    required
                    value={businessName}
                    onChange={(e) => setBusinessName(e.target.value)}
                    placeholder="p.sh. Bukuria Natyrale"
                    className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2 text-sm focus:border-blue-600 focus:outline-none"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700">
                    {t('auth_contact_person')} *
                  </label>
                  <input
                    required
                    value={contactPerson}
                    onChange={(e) => setContactPerson(e.target.value)}
                    className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2 text-sm focus:border-blue-600 focus:outline-none"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700">
                    {t('auth_phone_label')} *
                  </label>
                  <input
                    required
                    value={phone}
                    onChange={(e) => setPhone(e.target.value)}
                    placeholder="+389 70 ..."
                    className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2 font-mono text-sm focus:border-blue-600 focus:outline-none"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700">
                    {t('auth_courier_label')}
                  </label>
                  <select
                    value={defaultCourier}
                    onChange={(e) => setDefaultCourier(e.target.value)}
                    className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm focus:border-blue-600 focus:outline-none"
                  >
                    {ALL_COURIERS.map((c) => (
                      <option key={c} value={c}>
                        {c}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700">
                  {t('auth_address_label')}
                </label>
                <input
                  value={address}
                  onChange={(e) => setAddress(e.target.value)}
                  className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2 text-sm focus:border-blue-600 focus:outline-none"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700">
                  {t('auth_channels_label')}
                </label>
                <div className="mt-1.5 flex flex-wrap gap-2">
                  {ALL_CHANNELS.filter((c) => c !== 'Manuale').map((ch) => {
                    const active = channels.includes(ch);
                    return (
                      <button
                        key={ch}
                        type="button"
                        onClick={() => toggleChannel(ch)}
                        className={`rounded-md border px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap ${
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

              <div>
                <label className="block text-xs font-medium text-slate-700">{t('notes')}</label>
                <input
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2 text-sm focus:border-blue-600 focus:outline-none"
                />
              </div>

              {error && <p className="text-xs text-red-700">{error}</p>}

              <button
                type="submit"
                disabled={busy}
                className="flex h-11 w-full items-center justify-center gap-2 rounded-lg bg-blue-700 px-5 text-sm font-semibold text-white hover:bg-blue-800 disabled:opacity-60"
              >
                {busy && <Loader2 className="h-4 w-4 animate-spin" />}
                {t('auth_complete_submit')}
              </button>
            </form>
          </div>
        ) : profile.approvalStatus === 'rejected' ? (
          <div className="w-full max-w-md rounded-xl border border-slate-200 bg-white p-8 text-center shadow-sm">
            <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-red-50 text-red-700">
              <ShieldX className="h-6 w-6" />
            </div>
            <h1 className="mt-4 text-lg font-semibold text-slate-900">{t('rej_title')}</h1>
            <p className="mt-2 text-sm text-slate-600">{t('rej_desc')}</p>
            {profile.notes && (
              <p className="mt-3 rounded-lg bg-slate-50 px-3 py-2 text-xs text-slate-700">
                {profile.notes}
              </p>
            )}
            <button
              type="button"
              onClick={() => signOut(auth)}
              className="mt-6 inline-flex items-center gap-2 rounded-lg border border-slate-200 px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
            >
              <LogOut className="h-4 w-4" />
              {t('logout')}
            </button>
          </div>
        ) : (
          /* Pending approval state */
          <div className="w-full max-w-lg rounded-xl border border-slate-200 bg-white p-8 shadow-sm">
            <div className="flex items-start gap-4">
              <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-lg bg-amber-50 text-amber-700">
                <Clock className="h-5 w-5" />
              </div>
              <div>
                <h1 className="text-lg font-semibold text-slate-900">{t('pend_title')}</h1>
                <p className="mt-1.5 text-sm leading-relaxed text-slate-600">{t('pend_desc')}</p>
              </div>
            </div>

            {!user.emailVerified && (
              <div className="mt-5 rounded-lg border border-amber-200 bg-amber-50 p-4">
                <div className="flex items-start gap-2.5">
                  <MailCheck className="mt-0.5 h-4 w-4 shrink-0 text-amber-700" />
                  <div className="text-xs text-amber-900">
                    <div className="font-semibold">{t('verify_banner_title')}</div>
                    <p className="mt-0.5">{t('verify_banner_desc')}</p>
                    <div className="mt-2.5 flex flex-wrap gap-2">
                      <button
                        type="button"
                        onClick={handleResendVerification}
                        className="rounded-md bg-amber-700 px-3 py-1.5 text-xs font-medium text-white hover:bg-amber-800"
                      >
                        {t('verify_resend_btn')}
                      </button>
                      <button
                        type="button"
                        onClick={handleRefresh}
                        className="rounded-md border border-amber-300 bg-white px-3 py-1.5 text-xs font-medium text-amber-900 hover:bg-amber-100"
                      >
                        {t('verify_check_btn')}
                      </button>
                    </div>
                    {verifyMsg && <p className="mt-2 font-medium">{verifyMsg}</p>}
                  </div>
                </div>
              </div>
            )}

            <dl className="mt-6 grid grid-cols-2 gap-3 rounded-lg border border-slate-200 bg-slate-50 p-4 text-xs">
              <div>
                <dt className="text-slate-500">{t('pend_status_label')}</dt>
                <dd className="mt-0.5 font-semibold text-amber-700">{t('pend_status_value')}</dd>
              </div>
              <div>
                <dt className="text-slate-500">{t('auth_business_name')}</dt>
                <dd className="mt-0.5 font-semibold text-slate-900">
                  {profile.businessName || profile.displayName}
                </dd>
              </div>
              <div>
                <dt className="text-slate-500">{t('auth_contact_person')}</dt>
                <dd className="mt-0.5 text-slate-900">{profile.contactPerson || '—'}</dd>
              </div>
              <div>
                <dt className="text-slate-500">{t('auth_phone_label')}</dt>
                <dd className="mt-0.5 font-mono text-slate-900">{profile.phone || '—'}</dd>
              </div>
              <div className="col-span-2">
                <dt className="text-slate-500">{t('auth_channels_label')}</dt>
                <dd className="mt-0.5 text-slate-900">
                  {profile.channels?.join(' · ') || '—'} · {profile.defaultCourier || '—'}
                </dd>
              </div>
            </dl>

            <div className="mt-6 flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={handleRefresh}
                disabled={refreshing}
                className="inline-flex items-center gap-2 rounded-lg bg-slate-900 px-4 py-2 text-sm font-medium text-white hover:bg-slate-800 disabled:opacity-60 whitespace-nowrap"
              >
                <RefreshCw className={`h-4 w-4 ${refreshing ? 'animate-spin' : ''}`} />
                {t('pend_refresh_btn')}
              </button>
            </div>
          </div>
        )}
      </main>
    </div>
  );
}
