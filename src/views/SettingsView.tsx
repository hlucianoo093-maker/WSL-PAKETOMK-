import { useState } from 'react';
import { ArrowRightLeft, Globe, Loader2, RotateCcw, Save, Volume2, Warehouse } from 'lucide-react';
import { doc, serverTimestamp, updateDoc } from 'firebase/firestore';
import { DEFAULT_EUR_TO_MKD_RATE, useSettings } from '../contexts/SettingsContext';
import { auth, db } from '../lib/firebase';

interface SettingsViewProps {
  onToast: (msg: string, kind?: 'ok' | 'err') => void;
}

export function SettingsView({ onToast }: SettingsViewProps) {
  const settings = useSettings();
  const { t, lang, currency, exchangeRate, vatPercent } = settings;

  const [rateDraft, setRateDraft] = useState(String(exchangeRate));
  const [vatDraft, setVatDraft] = useState(String(vatPercent));
  const [warehouseDraft, setWarehouseDraft] = useState(settings.warehouseName);
  const [addressDraft, setAddressDraft] = useState(settings.companyAddress);
  const [taxIdDraft, setTaxIdDraft] = useState(settings.companyTaxId);
  const [soundDraft, setSoundDraft] = useState(settings.scanSoundDefault);
  const [sampleEur, setSampleEur] = useState('10');
  const [saving, setSaving] = useState(false);

  const numericRate = Number(rateDraft) > 0 ? Number(rateDraft) : DEFAULT_EUR_TO_MKD_RATE;
  const numericSample = Number(sampleEur) >= 0 ? Number(sampleEur) : 0;

  const handleResetRate = () => {
    setRateDraft(String(DEFAULT_EUR_TO_MKD_RATE));
    settings.setExchangeRate(DEFAULT_EUR_TO_MKD_RATE);
  };

  const handleSaveAll = async (e: React.FormEvent) => {
    e.preventDefault();
    const parsedRate = Number(rateDraft);
    const parsedVat = Number(vatDraft);
    if (!Number.isFinite(parsedRate) || parsedRate <= 0) {
      onToast(
        lang === 'mk'
          ? 'Курсот мора да биде позитивен број.'
          : 'Kursi i këmbimit duhet të jetë numër pozitiv.',
        'err'
      );
      return;
    }
    if (!Number.isFinite(parsedVat) || parsedVat < 0 || parsedVat > 50) {
      onToast(
        lang === 'mk'
          ? 'Стапката на ДДВ мора да биде помеѓу 0% и 50%.'
          : 'TVSH duhet të jetë ndërmjet 0% dhe 50%.',
        'err'
      );
      return;
    }

    setSaving(true);
    try {
      settings.updateSettings({
        exchangeRate: Number(parsedRate.toFixed(4)),
        vatPercent: Number(parsedVat.toFixed(2)),
        warehouseName: warehouseDraft.trim() || 'PAKETO MK Magazina',
        companyAddress: addressDraft.trim(),
        companyTaxId: taxIdDraft.trim(),
        scanSoundDefault: soundDraft,
      });

      const uid = auth.currentUser?.uid;
      if (uid && warehouseDraft.trim()) {
        await updateDoc(doc(db, 'users', uid), {
          warehouseName: warehouseDraft.trim().slice(0, 120),
          updatedAt: serverTimestamp(),
        }).catch(() => {});
      }

      onToast(t('set_saved_toast'));
    } finally {
      setSaving(false);
    }
  };

  return (
    <form onSubmit={handleSaveAll} className="mx-auto max-w-4xl space-y-6">
      <p className="text-sm text-slate-600">{t('set_intro')}</p>

      {/* Language */}
      <section className="rounded-xl border border-slate-200 bg-white p-6">
        <div className="flex items-start gap-3">
          <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-slate-100 text-slate-700">
            <Globe className="h-4.5 w-4.5" />
          </div>
          <div className="flex-1">
            <h2 className="text-sm font-semibold text-slate-900">{t('set_lang_title')}</h2>
            <p className="mt-0.5 text-xs text-slate-500">{t('set_lang_desc')}</p>

            <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2">
              <button
                type="button"
                onClick={() => settings.setLang('sq')}
                className={`flex items-center justify-between rounded-lg border px-4 py-3 text-left transition-colors ${
                  lang === 'sq'
                    ? 'border-blue-700 bg-blue-50 text-blue-950'
                    : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                }`}
              >
                <div>
                  <div className="text-sm font-semibold">Shqip</div>
                  <div className="text-xs text-slate-500">Albanian (SQ)</div>
                </div>
                <span className="font-mono text-xs font-semibold text-blue-700">
                  {lang === 'sq' ? '✓' : 'SQ'}
                </span>
              </button>

              <button
                type="button"
                onClick={() => settings.setLang('mk')}
                className={`flex items-center justify-between rounded-lg border px-4 py-3 text-left transition-colors ${
                  lang === 'mk'
                    ? 'border-blue-700 bg-blue-50 text-blue-950'
                    : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                }`}
              >
                <div>
                  <div className="text-sm font-semibold">Македонски</div>
                  <div className="text-xs text-slate-500">Macedonian (MK)</div>
                </div>
                <span className="font-mono text-xs font-semibold text-blue-700">
                  {lang === 'mk' ? '✓' : 'MK'}
                </span>
              </button>
            </div>
          </div>
        </div>
      </section>

      {/* Currency & Exchange Rate */}
      <section className="rounded-xl border border-slate-200 bg-white p-6">
        <div className="flex items-start gap-3">
          <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-slate-100 text-slate-700">
            <ArrowRightLeft className="h-4.5 w-4.5" />
          </div>
          <div className="flex-1 space-y-5">
            <div>
              <h2 className="text-sm font-semibold text-slate-900">{t('set_currency_title')}</h2>
              <p className="mt-0.5 text-xs text-slate-500">{t('set_currency_desc')}</p>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700">
                {t('set_currency_label')}
              </label>
              <div className="mt-2 grid grid-cols-1 gap-3 sm:grid-cols-2">
                <button
                  type="button"
                  onClick={() => settings.setCurrency('EUR')}
                  className={`flex items-center justify-between rounded-lg border px-4 py-3 text-left transition-colors ${
                    currency === 'EUR'
                      ? 'border-blue-700 bg-blue-50 text-blue-950'
                      : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                  }`}
                >
                  <div>
                    <div className="text-sm font-semibold">Euro (EUR)</div>
                    <div className="font-mono text-xs text-slate-500">€ 1.80 · € 100.00</div>
                  </div>
                  <span className="font-mono text-sm font-semibold text-blue-700">€</span>
                </button>

                <button
                  type="button"
                  onClick={() => settings.setCurrency('MKD')}
                  className={`flex items-center justify-between rounded-lg border px-4 py-3 text-left transition-colors ${
                    currency === 'MKD'
                      ? 'border-blue-700 bg-blue-50 text-blue-950'
                      : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                  }`}
                >
                  <div>
                    <div className="text-sm font-semibold">Denar (MKD)</div>
                    <div className="font-mono text-xs text-slate-500">
                      {Math.round(1.8 * numericRate)} ден · {Math.round(100 * numericRate)} ден
                    </div>
                  </div>
                  <span className="font-mono text-sm font-semibold text-blue-700">ден</span>
                </button>
              </div>
            </div>

            <div className="grid grid-cols-1 gap-4 border-t border-slate-100 pt-4 sm:grid-cols-2">
              <div>
                <label className="block text-xs font-medium text-slate-700">
                  {t('set_rate_label')}
                </label>
                <div className="mt-1.5 flex gap-2">
                  <input
                    type="number"
                    step="0.01"
                    min="0.01"
                    value={rateDraft}
                    onChange={(e) => {
                      setRateDraft(e.target.value);
                      const v = Number(e.target.value);
                      if (Number.isFinite(v) && v > 0) settings.setExchangeRate(v);
                    }}
                    className="flex-1 rounded-lg border border-slate-200 px-3 py-2 font-mono text-sm text-slate-900 tabular-nums focus:border-blue-600 focus:outline-none"
                  />
                  <button
                    type="button"
                    onClick={handleResetRate}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 whitespace-nowrap"
                  >
                    <RotateCcw className="h-3.5 w-3.5" />
                    {t('set_rate_reset')}
                  </button>
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700">
                  {t('set_preview_label')}
                </label>
                <div className="mt-1.5 flex items-center gap-2 rounded-lg border border-slate-200 bg-slate-50 px-3 py-1.5">
                  <input
                    type="number"
                    min="0"
                    step="0.5"
                    value={sampleEur}
                    onChange={(e) => setSampleEur(e.target.value)}
                    className="w-20 rounded border border-slate-200 bg-white px-2 py-1 font-mono text-sm tabular-nums focus:border-blue-600 focus:outline-none"
                  />
                  <span className="font-mono text-xs text-slate-500">EUR =</span>
                  <span className="font-mono text-sm font-semibold text-slate-900 tabular-nums">
                    {Math.round(numericSample * numericRate).toLocaleString('mk-MK')} ден
                  </span>
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Warehouse & Invoice Profile */}
      <section className="rounded-xl border border-slate-200 bg-white p-6">
        <div className="flex items-start gap-3">
          <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-slate-100 text-slate-700">
            <Warehouse className="h-4.5 w-4.5" />
          </div>
          <div className="flex-1 space-y-4">
            <div>
              <h2 className="text-sm font-semibold text-slate-900">{t('set_warehouse_title')}</h2>
              <p className="mt-0.5 text-xs text-slate-500">{t('set_warehouse_desc')}</p>
            </div>
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div>
                <label className="block text-xs font-medium text-slate-700">
                  {t('set_warehouse_name')}
                </label>
                <input
                  value={warehouseDraft}
                  onChange={(e) => setWarehouseDraft(e.target.value)}
                  className="mt-1.5 w-full rounded-lg border border-slate-200 px-3 py-2 text-sm focus:border-blue-600 focus:outline-none"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700">
                  {t('set_warehouse_address')}
                </label>
                <input
                  value={addressDraft}
                  onChange={(e) => setAddressDraft(e.target.value)}
                  placeholder={lang === 'mk' ? 'Ул. ... Скопје / Тетово' : 'Rr. ... Tiranë / Prishtinë'}
                  className="mt-1.5 w-full rounded-lg border border-slate-200 px-3 py-2 text-sm focus:border-blue-600 focus:outline-none"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700">
                  {t('set_tax_id')}
                </label>
                <input
                  value={taxIdDraft}
                  onChange={(e) => setTaxIdDraft(e.target.value)}
                  className="mt-1.5 w-full rounded-lg border border-slate-200 px-3 py-2 font-mono text-sm focus:border-blue-600 focus:outline-none"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700">
                  {t('set_vat_label')}
                </label>
                <input
                  type="number"
                  min="0"
                  max="50"
                  step="1"
                  value={vatDraft}
                  onChange={(e) => setVatDraft(e.target.value)}
                  className="mt-1.5 w-32 rounded-lg border border-slate-200 px-3 py-2 font-mono text-sm tabular-nums focus:border-blue-600 focus:outline-none"
                />
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Operational Preferences */}
      <section className="rounded-xl border border-slate-200 bg-white p-6">
        <div className="flex items-start gap-3">
          <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-slate-100 text-slate-700">
            <Volume2 className="h-4.5 w-4.5" />
          </div>
          <div className="flex-1">
            <h2 className="text-sm font-semibold text-slate-900">{t('set_ops_title')}</h2>
            <label className="mt-3 flex cursor-pointer items-start gap-3">
              <input
                type="checkbox"
                checked={soundDraft}
                onChange={(e) => setSoundDraft(e.target.checked)}
                className="mt-0.5 h-4 w-4 rounded border-slate-300 text-blue-700 focus:ring-blue-600"
              />
              <span>
                <span className="block text-sm font-medium text-slate-900">
                  {t('set_sound_label')}
                </span>
                <span className="block text-xs text-slate-500">{t('set_sound_desc')}</span>
              </span>
            </label>
          </div>
        </div>
      </section>

      {/* Save Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-xs text-slate-500">{t('set_saved_note')}</p>
        <button
          type="submit"
          disabled={saving}
          className="inline-flex items-center gap-2 rounded-lg bg-blue-700 px-5 py-2.5 text-sm font-semibold text-white hover:bg-blue-800 disabled:opacity-60 whitespace-nowrap"
        >
          {saving ? <Loader2 className="h-4 w-4 animate-spin" /> : <Save className="h-4 w-4" />}
          {t('set_save_btn')}
        </button>
      </div>
    </form>
  );
}
