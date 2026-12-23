import { ALL_COURIERS } from '../types/wms';

export type DestinationZone = 'local' | 'national' | 'balkans' | 'eu' | 'world';

export interface ZoneDefinition {
  id: DestinationZone;
  labelKey: 'zone_local' | 'zone_national' | 'zone_balkans' | 'zone_eu' | 'zone_world';
  baseMultiplier: number;
  weightMultiplier: number;
  etaOffsetDays: number;
}

export const DESTINATION_ZONES: ZoneDefinition[] = [
  { id: 'local', labelKey: 'zone_local', baseMultiplier: 1.0, weightMultiplier: 1.0, etaOffsetDays: 0 },
  { id: 'national', labelKey: 'zone_national', baseMultiplier: 1.25, weightMultiplier: 1.2, etaOffsetDays: 1 },
  { id: 'balkans', labelKey: 'zone_balkans', baseMultiplier: 2.35, weightMultiplier: 2.1, etaOffsetDays: 2 },
  { id: 'eu', labelKey: 'zone_eu', baseMultiplier: 4.5, weightMultiplier: 3.4, etaOffsetDays: 4 },
  { id: 'world', labelKey: 'zone_world', baseMultiplier: 7.2, weightMultiplier: 5.0, etaOffsetDays: 7 },
];

interface CourierTariff {
  courier: string;
  baseEur: number; // Base fee for first includedKg in local zone
  includedKg: number;
  perExtraKgEur: number; // Additional cost per kg above includedKg in local zone
  minDays: number;
  maxDays: number;
  /** Optional zone availability multiplier tweak for realism */
  internationalDiscount?: number;
}

export const COURIER_TARIFFS: CourierTariff[] = [
  {
    courier: 'Korrier Lokal',
    baseEur: 2.0,
    includedKg: 1.0,
    perExtraKgEur: 0.45,
    minDays: 1,
    maxDays: 1,
  },
  {
    courier: 'Albanian Courier',
    baseEur: 2.5,
    includedKg: 1.0,
    perExtraKgEur: 0.55,
    minDays: 1,
    maxDays: 2,
  },
  {
    courier: 'Posta Shqiptare',
    baseEur: 1.9,
    includedKg: 1.0,
    perExtraKgEur: 0.4,
    minDays: 2,
    maxDays: 3,
  },
  {
    courier: 'DHL Express',
    baseEur: 6.5,
    includedKg: 0.5,
    perExtraKgEur: 1.2,
    minDays: 1,
    maxDays: 2,
    internationalDiscount: 0.82,
  },
  {
    courier: 'FedEx',
    baseEur: 5.9,
    includedKg: 0.5,
    perExtraKgEur: 1.1,
    minDays: 1,
    maxDays: 2,
    internationalDiscount: 0.85,
  },
];

export interface CourierRateEstimate {
  courier: string;
  zone: DestinationZone;
  weightKg: number;
  includedKg: number;
  extraWeightKg: number;
  baseFeeEur: number;
  extraWeightFeeEur: number;
  totalEur: number;
  etaMinDays: number;
  etaMaxDays: number;
}

function getZone(zoneId: DestinationZone): ZoneDefinition {
  return DESTINATION_ZONES.find((z) => z.id === zoneId) || DESTINATION_ZONES[0];
}

function getTariff(courier: string): CourierTariff {
  return (
    COURIER_TARIFFS.find((t) => t.courier === courier) || {
      courier,
      baseEur: 2.8,
      includedKg: 1.0,
      perExtraKgEur: 0.6,
      minDays: 1,
      maxDays: 2,
    }
  );
}

export function calculateCourierRate(
  courier: string,
  weightKg: number,
  zoneId: DestinationZone
): CourierRateEstimate {
  const safeWeight = Number.isFinite(weightKg) && weightKg > 0 ? weightKg : 0.1;
  const zone = getZone(zoneId);
  const tariff = getTariff(courier);

  const isInternational = zoneId === 'eu' || zoneId === 'world';
  const intlFactor = isInternational && tariff.internationalDiscount ? tariff.internationalDiscount : 1;

  const baseFeeEur = Number((tariff.baseEur * zone.baseMultiplier * intlFactor).toFixed(2));
  const extraWeightKg = Math.max(0, Number((safeWeight - tariff.includedKg).toFixed(2)));
  const extraWeightFeeEur = Number(
    (extraWeightKg * tariff.perExtraKgEur * zone.weightMultiplier * intlFactor).toFixed(2)
  );
  const totalEur = Number((baseFeeEur + extraWeightFeeEur).toFixed(2));

  return {
    courier: tariff.courier,
    zone: zoneId,
    weightKg: safeWeight,
    includedKg: tariff.includedKg,
    extraWeightKg,
    baseFeeEur,
    extraWeightFeeEur,
    totalEur,
    etaMinDays: tariff.minDays + zone.etaOffsetDays,
    etaMaxDays: tariff.maxDays + zone.etaOffsetDays,
  };
}

export function compareCourierRates(
  weightKg: number,
  zoneId: DestinationZone,
  extraCouriers: string[] = []
): CourierRateEstimate[] {
  const names = Array.from(new Set([...ALL_COURIERS, ...extraCouriers]));
  return names
    .map((c) => calculateCourierRate(c, weightKg, zoneId))
    .sort((a, b) => a.totalEur - b.totalEur);
}

const LOCAL_CITIES = ['tirane', 'tiranë', 'tirana', 'shkup', 'skopje', 'tetove', 'tetovë', 'tetovo'];
const BALKAN_CITIES = [
  'prishtine',
  'prishtinë',
  'pristina',
  'prizren',
  'peje',
  'pejë',
  'gjakove',
  'gjakovë',
  'ferizaj',
  'gjilan',
  'podgorice',
  'podgoricë',
  'podgorica',
  'ulqin',
  'beograd',
  'belgrade',
  'selanik',
  'thessaloniki',
  'sofie',
  'sofia',
  'ohrid',
  'ohër',
  'bitola',
  'manastir',
];
const EU_CITIES = [
  'berlin',
  'munich',
  'münchen',
  'vienna',
  'vienë',
  'wien',
  'rome',
  'roma',
  'milan',
  'milano',
  'paris',
  'london',
  'zurich',
  'geneva',
  'basel',
  'amsterdam',
  'brussels',
  'madrid',
  'barcelona',
  'stockholm',
];

export function inferZoneFromCity(city?: string | null): DestinationZone {
  if (!city) return 'national';
  const normalized = city.trim().toLowerCase();
  if (!normalized) return 'national';
  if (LOCAL_CITIES.some((c) => normalized.includes(c))) return 'local';
  if (BALKAN_CITIES.some((c) => normalized.includes(c))) return 'balkans';
  if (EU_CITIES.some((c) => normalized.includes(c))) return 'eu';
  return 'national';
}
