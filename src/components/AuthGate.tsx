import { useState } from 'react';
import {
  createUserWithEmailAndPassword,
  sendEmailVerification,
  sendPasswordResetEmail,
  signInWithEmailAndPassword,
  updateProfile,
} from 'firebase/auth';
import {
  ArrowLeft,
  Box,
  CheckCircle2,
  Loader2,
  PackageCheck,
  ReceiptText,
  ScanBarcode,
} from 'lucide-react';
import { auth } from '../lib/firebase';
import { useSettings } from '../contexts/SettingsContext';
import { ALL_CHANNELS, ALL_COURIERS, type OrderChannel } from '../types/wms';
import { registerBusinessProfile } from '../services/wmsService';

const HERO_IMG = '/src/assets/images/wms_warehouse_hero_1798031859161.jpg';

export function AuthGate() {
  const { t, lang, setLang } = useSettings();
  const [mode, setMode] = useState<'login' | 'register' | 'reset'>('login');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [imgFailed, setImgFailed] = useState(false);

  // Login fields
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');

  // Business registration fields
  const [businessName, setBusinessName] = useState('');
  const [contactPerson, setContactPerson] = useState('');
  const [phone, setPhone] = useState('');
  const [address, setAddress] = useState('');
  const [channels, setChannels] = useState<OrderChannel[]>(['Shopify']);
  const [defaultCourier, setDefaultCourier] = useState(ALL_COURIERS[0]);
  const [confirmPassword, setConfirmPassword] = useState('');

  const mapAuthError = (err: unknown): string => {
    const code =
      typeof err === 'object' && err !== null && 'code' in err
        ? String((err as { code: unknown }).code)
        : '';
    const msg = err instanceof Error ? err.message : String(err);

    if (
      code === 'auth/invalid-credential' ||
      code === 'auth/wrong-password' ||
      code === 'auth/user-not-found' ||
      msg.includes('invalid-credential')
    ) {
      return t('auth_err_invalid_cred');
    }
    if (code === 'auth/email-already-in-use' || msg.includes('email-already-in-use')) {
      return t('auth_err_email_in_use');
    }
    if (code === 'auth/weak-password' || msg.includes('weak-password')) {
      return t('auth_err_weak_pass');
    }
    if (code === 'auth/invalid-email' || msg.includes('invalid-email')) {
      return t('auth_err_invalid_email');
    }
    if (code === 'auth/too-many-requests' || msg.includes('too-many-requests')) {
      return t('auth_err_too_many');
    }
    if (code === 'auth/operation-not-allowed' || msg.includes('operation-not-allowed')) {
      return t('auth_err_provider_disabled');
    }
    return lang === 'mk'
      ? 'Операцијата не успеа. Обидете се повторно.'
      : 'Veprimi nuk u arrit. Ju lutem provoni përsëri.';
  };

  const toggleChannel = (ch: OrderChannel) => {
    setChannels((prev) => {
      const exists = prev.includes(ch);
      if (exists && prev.length === 1) return prev;
      return exists ? prev.filter((x) => x !== ch) : [...prev, ch].slice(0, 6);
    });
  };

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setNotice('');
    setLoading(true);
    try {
      await signInWithEmailAndPassword(auth, email.trim(), password);
    } catch (err) {
      setError(mapAuthError(err));
      setLoading(false);
    }
  };

  const handleResetPassword = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setNotice('');
    const trimmed = email.trim();
    if (!trimmed) {
      setError(t('auth_err_invalid_email'));
      return;
    }
    setLoading(true);
    try {
      await sendPasswordResetEmail(auth, trimmed);
      setNotice(t('auth_reset_sent'));
    } catch (err) {
      const code =
        typeof err === 'object' && err !== null && 'code' in err
          ? String((err as { code: unknown }).code)
          : '';
      // Avoid disclosing whether an email exists on user-not-found
      if (code === 'auth/user-not-found') {
        setNotice(t('auth_reset_sent'));
      } else {
        setError(mapAuthError(err));
      }
    } finally {
      setLoading(false);
    }
  };

  const handleRegister = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');

    if (!businessName.trim() || !contactPerson.trim() || !phone.trim()) {
      setError(t('auth_err_fields'));
      return;
    }
    if (password.length < 6) {
      setError(t('auth_err_weak_pass'));
      return;
    }
    if (password !== confirmPassword) {
      setError(t('auth_err_pass_mismatch'));
      return;
    }

    setLoading(true);
    try {
      const cred = await createUserWithEmailAndPassword(auth, email.trim(), password);
      await updateProfile(cred.user, { displayName: businessName.trim() }).catch(() => {});
      await registerBusinessProfile({
        businessName: businessName.trim(),
        contactPerson: contactPerson.trim(),
        phone: phone.trim(),
        address: address.trim(),
        channels,
        defaultCourier,
      });
      await sendEmailVerification(cred.user).catch(() => {});
    } catch (err) {
      setError(mapAuthError(err));
      setLoading(false);
    }
  };

  return (
    <div className="grid min-h-screen grid-cols-1 bg-white lg:grid-cols-12">
      <div className="flex flex-col justify-between px-6 py-8 sm:px-10 lg:col-span-6 lg:px-12 lg:py-10 xl:col-span-5">
        {/* Top bar */}
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-blue-700 text-white">
              <Box className="h-5 w-5" />
            </div>
            <span className="text-lg font-bold tracking-tight text-slate-900 whitespace-nowrap">
              PAKETO MK
            </span>
          </div>
          <div className="inline-flex rounded-lg bg-slate-100 p-0.5 text-xs font-semibold">
            <button
              type="button"
              onClick={() => setLang('sq')}
              className={`rounded-md px-2.5 py-1 transition-colors ${
                lang === 'sq' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-500 hover:text-slate-900'
              }`}
            >
              SQ
            </button>
            <button
              type="button"
              onClick={() => setLang('mk')}
              className={`rounded-md px-2.5 py-1 transition-colors ${
                lang === 'mk' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-500 hover:text-slate-900'
              }`}
            >
              MK
            </button>
          </div>
        </div>

        {/* Auth Card */}
        <div className="my-8 mx-auto w-full max-w-md">
          <h1
            className="text-2xl font-bold tracking-tight text-slate-900 sm:text-3xl"
            style={{ textWrap: 'balance' }}
          >
            {t('auth_headline')}
          </h1>

          {/* Mode Tabs */}
          {mode !== 'reset' && (
            <div className="mt-6 grid grid-cols-2 rounded-lg bg-slate-100 p-1 text-sm font-medium">
              <button
                type="button"
                onClick={() => {
                  setMode('login');
                  setError('');
                  setNotice('');
                }}
                className={`rounded-md py-2 transition-colors whitespace-nowrap ${
                  mode === 'login'
                    ? 'bg-white text-slate-900 shadow-sm'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {t('auth_tab_login')}
              </button>
              <button
                type="button"
                onClick={() => {
                  setMode('register');
                  setError('');
                  setNotice('');
                }}
                className={`rounded-md py-2 transition-colors whitespace-nowrap ${
                  mode === 'register'
                    ? 'bg-white text-slate-900 shadow-sm'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {t('auth_tab_register')}
              </button>
            </div>
          )}

          {mode === 'reset' ? (
            <form onSubmit={handleResetPassword} className="mt-6 space-y-4">
              <div>
                <h2 className="text-base font-semibold text-slate-900">{t('auth_reset_title')}</h2>
                <p className="mt-1 text-xs leading-relaxed text-slate-600">{t('auth_reset_desc')}</p>
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700">
                  {t('auth_email_label')}
                </label>
                <input
                  type="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="emri@biznesi.com"
                  className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-3.5 py-2.5 text-sm text-slate-900 focus:border-blue-600 focus:outline-none"
                />
              </div>
              <button
                type="submit"
                disabled={loading}
                className="flex h-11 w-full items-center justify-center gap-2 rounded-lg bg-blue-700 px-5 text-sm font-semibold text-white transition-colors hover:bg-blue-800 disabled:opacity-60 whitespace-nowrap"
              >
                {loading && <Loader2 className="h-4 w-4 animate-spin" />}
                {t('auth_reset_btn')}
              </button>
              <button
                type="button"
                onClick={() => {
                  setMode('login');
                  setError('');
                  setNotice('');
                }}
                className="flex w-full items-center justify-center gap-1.5 py-2 text-xs font-medium text-slate-600 hover:text-slate-900"
              >
                <ArrowLeft className="h-3.5 w-3.5" />
                {t('auth_reset_back')}
              </button>
            </form>
          ) : mode === 'login' ? (
            <form onSubmit={handleLogin} className="mt-5 space-y-4">
              <div>
                <label className="block text-xs font-medium text-slate-700">
                  {t('auth_email_label')}
                </label>
                <input
                  type="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="emri@biznesi.com"
                  className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-3.5 py-2.5 text-sm text-slate-900 focus:border-blue-600 focus:outline-none"
                />
              </div>
              <div>
                <div className="flex items-center justify-between gap-2">
                  <label className="block text-xs font-medium text-slate-700">
                    {t('auth_password_label')}
                  </label>
                  <button
                    type="button"
                    onClick={() => {
                      setMode('reset');
                      setError('');
                      setNotice('');
                    }}
                    className="text-xs font-medium text-blue-700 hover:text-blue-900 whitespace-nowrap"
                  >
                    {t('auth_forgot_link')}
                  </button>
                </div>
                <input
                  type="password"
                  required
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="••••••••"
                  className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-3.5 py-2.5 text-sm text-slate-900 focus:border-blue-600 focus:outline-none"
                />
              </div>

              <button
                type="submit"
                disabled={loading}
                className="flex h-11 w-full items-center justify-center gap-2 rounded-lg bg-blue-700 px-5 text-sm font-semibold text-white transition-colors hover:bg-blue-800 disabled:opacity-60 whitespace-nowrap"
              >
                {loading && <Loader2 className="h-4 w-4 animate-spin" />}
                {t('auth_login_btn')}
              </button>
            </form>
          ) : (
            <form onSubmit={handleRegister} className="mt-5 space-y-3.5">
              <p className="rounded-lg border border-blue-100 bg-blue-50 px-3 py-2 text-xs text-blue-900">
                {t('auth_reg_notice')}
              </p>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div>
                  <label className="block text-xs font-medium text-slate-700">
                    {t('auth_business_name')} *
                  </label>
                  <input
                    required
                    value={businessName}
                    onChange={(e) => setBusinessName(e.target.value)}
                    placeholder="p.sh. Moda Online"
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
              </div>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div>
                  <label className="block text-xs font-medium text-slate-700">
                    {t('auth_email_label')} *
                  </label>
                  <input
                    type="email"
                    required
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="info@biznesi.com"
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
              </div>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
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
                  {t('auth_channels_label')}
                </label>
                <div className="mt-1.5 flex flex-wrap gap-1.5">
                  {ALL_CHANNELS.filter((c) => c !== 'Manuale').map((ch) => {
                    const active = channels.includes(ch);
                    return (
                      <button
                        key={ch}
                        type="button"
                        onClick={() => toggleChannel(ch)}
                        className={`rounded-md border px-2.5 py-1 text-xs font-medium transition-colors whitespace-nowrap ${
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

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div>
                  <label className="block text-xs font-medium text-slate-700">
                    {t('auth_password_label')} *
                  </label>
                  <input
                    type="password"
                    required
                    minLength={6}
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="••••••"
                    className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2 text-sm focus:border-blue-600 focus:outline-none"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700">
                    {t('auth_password_confirm_label')} *
                  </label>
                  <input
                    type="password"
                    required
                    minLength={6}
                    value={confirmPassword}
                    onChange={(e) => setConfirmPassword(e.target.value)}
                    placeholder="••••••"
                    className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2 text-sm focus:border-blue-600 focus:outline-none"
                  />
                </div>
              </div>

              <button
                type="submit"
                disabled={loading}
                className="flex h-11 w-full items-center justify-center gap-2 rounded-lg bg-blue-700 px-5 text-sm font-semibold text-white transition-colors hover:bg-blue-800 disabled:opacity-60 whitespace-nowrap"
              >
                {loading && <Loader2 className="h-4 w-4 animate-spin" />}
                {t('auth_register_btn')}
              </button>
            </form>
          )}

          {notice && (
            <div
              role="status"
              className="mt-3 rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2.5 text-xs text-emerald-800 leading-relaxed"
            >
              {notice}
            </div>
          )}

          {error && (
            <div
              role="alert"
              className="mt-3 rounded-lg border border-red-200 bg-red-50 px-3 py-2.5 text-xs text-red-800 leading-relaxed"
            >
              {error}
            </div>
          )}

          <p className="mt-5 text-xs text-slate-500">{t('auth_privacy')}</p>

          {mode === 'login' && (
            <div className="mt-6 space-y-2 border-t border-slate-200 pt-5 text-xs text-slate-600">
              <div className="flex items-center gap-2.5">
                <CheckCircle2 className="h-3.5 w-3.5 shrink-0 text-blue-700" />
                <span>{t('auth_feat_1')}</span>
              </div>
              <div className="flex items-center gap-2.5">
                <ScanBarcode className="h-3.5 w-3.5 shrink-0 text-blue-700" />
                <span>{t('auth_feat_2')}</span>
              </div>
              <div className="flex items-center gap-2.5">
                <PackageCheck className="h-3.5 w-3.5 shrink-0 text-blue-700" />
                <span>{t('auth_feat_3')}</span>
              </div>
              <div className="flex items-center gap-2.5">
                <ReceiptText className="h-3.5 w-3.5 shrink-0 text-blue-700" />
                <span>{t('auth_feat_4')}</span>
              </div>
            </div>
          )}
        </div>

        <p className="text-xs text-slate-400">PAKETO MK · Fulfillment &amp; Packing</p>
      </div>

      {/* Hero Panel */}
      <div className="relative hidden min-h-[420px] bg-slate-900 lg:col-span-6 lg:block xl:col-span-7">
        {!imgFailed ? (
          <img
            src={HERO_IMG}
            alt="PAKETO MK Warehouse"
            referrerPolicy="no-referrer"
            onError={() => setImgFailed(true)}
            className="h-full w-full object-cover"
          />
        ) : (
          <div className="flex h-full w-full items-center justify-center bg-gradient-to-br from-slate-800 to-slate-950 p-12 text-white">
            <Box className="h-24 w-24 text-blue-400/50" />
          </div>
        )}
        <div className="absolute inset-0 bg-gradient-to-t from-slate-950/75 via-slate-950/15 to-transparent" />
        <div className="absolute bottom-10 left-10 right-10 max-w-lg text-white">
          <p className="text-sm font-medium text-blue-200">{t('auth_hero_kicker')}</p>
          <p className="mt-2 text-2xl font-semibold leading-snug">{t('auth_hero_quote')}</p>
        </div>
      </div>
    </div>
  );
}
