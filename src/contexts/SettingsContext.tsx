import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { TRANSLATIONS, type AppLang, type TranslationKey } from '../i18n/translations';
import {
  setActiveCurrencyConfig,
  type AppCurrency,
  type BoxType,
  type InvoiceStatus,
  type OrderStatus,
  type StockMovementType,
} from '../types/wms';

export const DEFAULT_EUR_TO_MKD_RATE = 61.5;

const STORAGE_KEY = 'pakoflow_settings_v1';

interface StoredSettings {
  lang: AppLang;
  currency: AppCurrency;
  exchangeRate: number;
  vatPercent: number;
  warehouseName: string;
  companyAddress: string;
  companyTaxId: string;
  scanSoundDefault: boolean;
}

const DEFAULTS: StoredSettings = {
  lang: 'sq',
  currency: 'EUR',
  exchangeRate: DEFAULT_EUR_TO_MKD_RATE,
  vatPercent: 20,
  warehouseName: 'PAKETO MK Magazina',
  companyAddress: '',
  companyTaxId: '',
  scanSoundDefault: true,
};

function loadInitialSettings(): StoredSettings {
  if (typeof window === 'undefined') return DEFAULTS;
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return DEFAULTS;
    const parsed = JSON.parse(raw) as Partial<StoredSettings>;
    return {
      lang: parsed.lang === 'mk' ? 'mk' : 'sq',
      currency: parsed.currency === 'MKD' ? 'MKD' : 'EUR',
      exchangeRate:
        typeof parsed.exchangeRate === 'number' && parsed.exchangeRate > 0
          ? parsed.exchangeRate
          : DEFAULT_EUR_TO_MKD_RATE,
      vatPercent:
        typeof parsed.vatPercent === 'number' && parsed.vatPercent >= 0 && parsed.vatPercent <= 50
          ? parsed.vatPercent
          : 20,
      warehouseName:
        typeof parsed.warehouseName === 'string' &&
        parsed.warehouseName.trim() &&
        parsed.warehouseName.trim() !== 'PakoFlow Magazina'
          ? parsed.warehouseName
          : DEFAULTS.warehouseName,
      companyAddress: typeof parsed.companyAddress === 'string' ? parsed.companyAddress : '',
      companyTaxId: typeof parsed.companyTaxId === 'string' ? parsed.companyTaxId : '',
      scanSoundDefault:
        typeof parsed.scanSoundDefault === 'boolean' ? parsed.scanSoundDefault : true,
    };
  } catch {
    return DEFAULTS;
  }
}

interface SettingsContextValue extends StoredSettings {
  setLang: (lang: AppLang) => void;
  setCurrency: (currency: AppCurrency) => void;
  setExchangeRate: (rate: number) => void;
  setVatPercent: (vat: number) => void;
  updateSettings: (patch: Partial<StoredSettings>) => void;
  t: (key: TranslationKey) => string;
  formatMoney: (eurAmount: number) => string;
  convertAmount: (eurAmount: number) => number;
  orderStatusLabel: (status: OrderStatus) => string;
  invoiceStatusLabel: (status: InvoiceStatus) => string;
  stockMovementLabel: (type: StockMovementType) => string;
  boxLabel: (box: BoxType) => string;
  currencySymbol: string;
}

const SettingsContext = createContext<SettingsContextValue | null>(null);

export function SettingsProvider({ children }: { children: React.ReactNode }) {
  const [settings, setSettings] = useState<StoredSettings>(() => {
    const init = loadInitialSettings();
    setActiveCurrencyConfig(init.currency, init.exchangeRate);
    return init;
  });

  useEffect(() => {
    setActiveCurrencyConfig(settings.currency, settings.exchangeRate);
    try {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(settings));
    } catch {
      // ignore storage quota errors
    }
    document.documentElement.lang = settings.lang;
  }, [settings]);

  const updateSettings = useCallback((patch: Partial<StoredSettings>) => {
    setSettings((prev) => ({ ...prev, ...patch }));
  }, []);

  const setLang = useCallback((lang: AppLang) => updateSettings({ lang }), [updateSettings]);
  const setCurrency = useCallback(
    (currency: AppCurrency) => updateSettings({ currency }),
    [updateSettings]
  );
  const setExchangeRate = useCallback(
    (rate: number) => {
      if (Number.isFinite(rate) && rate > 0) {
        updateSettings({ exchangeRate: Number(rate.toFixed(4)) });
      }
    },
    [updateSettings]
  );
  const setVatPercent = useCallback(
    (vat: number) => {
      if (Number.isFinite(vat) && vat >= 0 && vat <= 50) {
        updateSettings({ vatPercent: Number(vat.toFixed(2)) });
      }
    },
    [updateSettings]
  );

  const t = useCallback(
    (key: TranslationKey): string => TRANSLATIONS[settings.lang][key] || TRANSLATIONS.sq[key],
    [settings.lang]
  );

  const convertAmount = useCallback(
    (eurAmount: number): number => {
      const safe = Number.isFinite(eurAmount) ? eurAmount : 0;
      return settings.currency === 'MKD' ? safe * settings.exchangeRate : safe;
    },
    [settings.currency, settings.exchangeRate]
  );

  const formatMoney = useCallback(
    (eurAmount: number): string => {
      const safe = Number.isFinite(eurAmount) ? eurAmount : 0;
      if (settings.currency === 'MKD') {
        const converted = safe * settings.exchangeRate;
        return `${new Intl.NumberFormat(settings.lang === 'mk' ? 'mk-MK' : 'sq-AL', {
          minimumFractionDigits: 0,
          maximumFractionDigits: 0,
        }).format(Math.round(converted))} ден`;
      }
      return new Intl.NumberFormat(settings.lang === 'mk' ? 'mk-MK' : 'sq-AL', {
        style: 'currency',
        currency: 'EUR',
        minimumFractionDigits: 2,
        maximumFractionDigits: 2,
      }).format(safe);
    },
    [settings.currency, settings.exchangeRate, settings.lang]
  );

  const orderStatusLabel = useCallback(
    (status: OrderStatus) => t(`st_${status}` as TranslationKey),
    [t]
  );

  const invoiceStatusLabel = useCallback(
    (status: InvoiceStatus) => t(`inv_${status}` as TranslationKey),
    [t]
  );

  const stockMovementLabel = useCallback(
    (type: StockMovementType) => t(`mov_${type}` as TranslationKey),
    [t]
  );

  const boxLabel = useCallback(
    (box: BoxType) => {
      if (!box) return '—';
      return t(`box_${box}` as TranslationKey);
    },
    [t]
  );

  const value = useMemo<SettingsContextValue>(
    () => ({
      ...settings,
      setLang,
      setCurrency,
      setExchangeRate,
      setVatPercent,
      updateSettings,
      t,
      formatMoney,
      convertAmount,
      orderStatusLabel,
      invoiceStatusLabel,
      stockMovementLabel,
      boxLabel,
      currencySymbol: settings.currency === 'MKD' ? 'ден' : '€',
    }),
    [
      settings,
      setLang,
      setCurrency,
      setExchangeRate,
      setVatPercent,
      updateSettings,
      t,
      formatMoney,
      convertAmount,
      orderStatusLabel,
      invoiceStatusLabel,
      stockMovementLabel,
      boxLabel,
    ]
  );

  return <SettingsContext.Provider value={value}>{children}</SettingsContext.Provider>;
}

export function useSettings(): SettingsContextValue {
  const ctx = useContext(SettingsContext);
  if (!ctx) throw new Error('useSettings must be used inside SettingsProvider');
  return ctx;
}
