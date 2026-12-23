import type { Timestamp } from 'firebase/firestore';

export type OrderChannel =
  | 'Shopify'
  | 'WooCommerce'
  | 'Instagram'
  | 'Facebook'
  | 'TikTok Shop'
  | 'Manuale';

export type OrderStatus =
  | 'new'
  | 'picking'
  | 'picking_done'
  | 'packed'
  | 'ready_to_ship'
  | 'shipped'
  | 'cancelled';

export type BoxType = 'envelope' | 'small' | 'medium' | 'large' | '';

export type StockMovementType = 'inbound' | 'pack_deduct' | 'adjustment' | 'damage';

export type InvoiceStatus = 'draft' | 'sent' | 'paid';

export type AppCurrency = 'EUR' | 'MKD';

export type WmsView =
  | 'dashboard'
  | 'orders'
  | 'clients'
  | 'inventory'
  | 'locations'
  | 'materials'
  | 'picking'
  | 'packing'
  | 'shipping'
  | 'couriers'
  | 'billing'
  | 'audit'
  | 'settings';

export const ALL_CHANNELS: OrderChannel[] = [
  'Shopify',
  'WooCommerce',
  'Instagram',
  'Facebook',
  'TikTok Shop',
  'Manuale',
];

export const ALL_COURIERS = [
  'Cargo Express MK',
  'In Posta MK',
  'Eko Logistik',
  'Brza Prata',
  'Makedonska Pošta',
  'Balkan Express',
  'Euro Express',
  'Albanian Courier',
  'Posta Shqiptare',
  'DHL Express',
  'FedEx',
  'Korrier Lokal',
];

export const ORDER_STATUS_META: Record<
  OrderStatus,
  { label: string; colorClass: string; textClass: string }
> = {
  new: {
    label: 'E re',
    colorClass: 'bg-blue-600',
    textClass: 'text-blue-700',
  },
  picking: {
    label: 'Në picking',
    colorClass: 'bg-amber-500',
    textClass: 'text-amber-700',
  },
  picking_done: {
    label: 'Gati për paketim',
    colorClass: 'bg-indigo-600',
    textClass: 'text-indigo-700',
  },
  packed: {
    label: 'Paketuar',
    colorClass: 'bg-violet-600',
    textClass: 'text-violet-700',
  },
  ready_to_ship: {
    label: 'Gati për korrier',
    colorClass: 'bg-cyan-600',
    textClass: 'text-cyan-700',
  },
  shipped: {
    label: 'Dërguar',
    colorClass: 'bg-emerald-600',
    textClass: 'text-emerald-700',
  },
  cancelled: {
    label: 'Anuluar',
    colorClass: 'bg-red-600',
    textClass: 'text-red-700',
  },
};

export const INVOICE_STATUS_META: Record<InvoiceStatus, { label: string; textClass: string }> = {
  draft: { label: 'Draft', textClass: 'text-slate-600' },
  sent: { label: 'Dërguar', textClass: 'text-blue-700' },
  paid: { label: 'Paguar', textClass: 'text-emerald-700' },
};

export const BOX_OPTIONS: {
  value: Exclude<BoxType, ''>;
  label: string;
  dimensions: string;
  tareKg: number;
}[] = [
  { value: 'envelope', label: 'Zarf me flluska', dimensions: '25×18 cm', tareKg: 0.04 },
  { value: 'small', label: 'Kuti e vogël (S)', dimensions: '20×15×10 cm', tareKg: 0.12 },
  { value: 'medium', label: 'Kuti e mesme (M)', dimensions: '30×22×15 cm', tareKg: 0.24 },
  { value: 'large', label: 'Kuti e madhe (L)', dimensions: '45×35×25 cm', tareKg: 0.42 },
];

export const STOCK_MOVEMENT_LABELS: Record<StockMovementType, string> = {
  inbound: 'Pranim malli',
  pack_deduct: 'Zbritje paketimi',
  adjustment: 'Korrigjim',
  damage: 'Dëmtim / Humbje',
};

export const FIELD_LIMITS = {
  name: 120,
  productName: 160,
  email: 200,
  phone: 40,
  address: 240,
  city: 80,
  sku: 64,
  barcode: 64,
  location: 40,
  notes: 500,
  orderNumber: 64,
  summary: 300,
};

export const ADMIN_EMAILS = ['hlucianoo093@gmail.com', 'hamidlusjani51@gmail.com'] as const;
export const ADMIN_EMAIL = ADMIN_EMAILS[0];

export function isAdminEmail(email?: string | null): boolean {
  if (!email) return false;
  const normalized = email.trim().toLowerCase();
  return ADMIN_EMAILS.some((e) => e.toLowerCase() === normalized);
}

export type UserRole = 'client' | 'operator' | 'admin';
export type ApprovalStatus = 'pending' | 'approved' | 'rejected';

export interface UserProfile {
  uid: string;
  displayName: string;
  email: string;
  warehouseName?: string;
  role: UserRole;
  approvalStatus?: ApprovalStatus;
  businessName?: string;
  contactPerson?: string;
  phone?: string;
  address?: string;
  channels?: OrderChannel[];
  defaultCourier?: string;
  clientId?: string;
  warehouseOwnerId?: string;
  notes?: string;
  createdAt?: Timestamp | null;
  updatedAt?: Timestamp | null;
}

export interface ClientBusiness {
  id: string;
  ownerId: string;
  businessUid?: string;
  name: string;
  contactPerson?: string;
  email: string;
  phone: string;
  address?: string;
  channels: OrderChannel[];
  defaultCourier: string;
  basePackFee: number;
  extraItemFee: number;
  storageFeePerUnit: number;
  boxFeeSmall: number;
  boxFeeMedium: number;
  boxFeeLarge: number;
  active: boolean;
  notes?: string;
  createdAt?: Timestamp | null;
  updatedAt?: Timestamp | null;
}

export interface Product {
  id: string;
  ownerId: string;
  clientId: string;
  clientName: string;
  sku: string;
  barcode: string;
  name: string;
  category: string;
  location: string;
  stockQty: number;
  lowStockThreshold: number;
  weightKg: number;
  unitPrice: number;
  active: boolean;
  createdAt?: Timestamp | null;
  updatedAt?: Timestamp | null;
}

export interface OrderItem {
  id: string;
  ownerId: string;
  productId: string;
  sku: string;
  barcode: string;
  name: string;
  location: string;
  quantity: number;
  pickedQty: number;
  scannedQty: number;
  weightKg: number;
  unitPrice: number;
}

export interface Order {
  id: string;
  ownerId: string;
  clientId: string;
  clientName: string;
  orderNumber: string;
  externalRef?: string;
  channel: OrderChannel;
  customerName: string;
  customerPhone: string;
  customerEmail?: string;
  shippingAddress: string;
  city: string;
  courier: string;
  courierId?: string;
  courierExternalId?: string;
  courierSyncStatus?: CourierSyncStatus;
  courierSyncError?: string;
  courierSyncedAt?: Timestamp | null;
  trackingNumber: string;
  codAmount: number;
  status: OrderStatus;
  boxType: BoxType;
  materialId?: string;
  materialName?: string;
  materialBarcode?: string;
  packagingCost: number;
  basePackFee: number;
  extraItemFee: number;
  totalPackFee: number;
  totalWeightKg: number;
  itemCount: number;
  totalUnits: number;
  itemsSummary: string;
  manifestId?: string;
  notes?: string;
  pickedAt?: Timestamp | null;
  packedAt?: Timestamp | null;
  shippedAt?: Timestamp | null;
  createdAt?: Timestamp | null;
  updatedAt?: Timestamp | null;
}

export interface StockMovement {
  id: string;
  ownerId: string;
  clientId: string;
  productId: string;
  sku: string;
  productName: string;
  type: StockMovementType;
  delta: number;
  previousQty: number;
  newQty: number;
  referenceOrderId?: string;
  reason: string;
  createdAt?: Timestamp | null;
}

export interface CourierManifest {
  id: string;
  ownerId: string;
  manifestNumber: string;
  courier: string;
  driverName: string;
  orderCount: number;
  totalWeightKg: number;
  totalCod: number;
  notes?: string;
  createdAt?: Timestamp | null;
}

export interface Invoice {
  id: string;
  ownerId: string;
  clientId: string;
  clientName: string;
  invoiceNumber: string;
  periodLabel: string;
  orderCount: number;
  extraItemsCount: number;
  storageUnits: number;
  basePackTotal: number;
  extraItemTotal: number;
  packagingTotal: number;
  storageTotal: number;
  subtotal: number;
  vatAmount: number;
  totalAmount: number;
  status: InvoiceStatus;
  notes?: string;
  createdAt?: Timestamp | null;
  updatedAt?: Timestamp | null;
}

export type MaterialCategory = 'box' | 'envelope' | 'tape' | 'wrap' | 'label' | 'other';
export type MaterialUnit = 'pcs' | 'roll' | 'meter' | 'pack' | 'kg';

export const MATERIAL_CATEGORIES: MaterialCategory[] = [
  'box',
  'envelope',
  'tape',
  'wrap',
  'label',
  'other',
];

export const MATERIAL_UNITS: MaterialUnit[] = ['pcs', 'roll', 'meter', 'pack', 'kg'];

export interface PackagingMaterial {
  id: string;
  ownerId: string;
  name: string;
  sku?: string;
  barcode?: string;
  category: MaterialCategory;
  unit: MaterialUnit;
  dimensions?: string;
  stockQty: number;
  lowStockThreshold: number;
  unitCost: number;
  supplier?: string;
  active: boolean;
  notes?: string;
  createdAt?: Timestamp | null;
  updatedAt?: Timestamp | null;
}

export type AuditCategory =
  | 'scan'
  | 'status'
  | 'inventory'
  | 'material'
  | 'client'
  | 'shipping'
  | 'billing'
  | 'system';

export type AuditEntityType =
  | 'order'
  | 'product'
  | 'material'
  | 'client'
  | 'invoice'
  | 'manifest'
  | 'user';

export const AUDIT_CATEGORIES: AuditCategory[] = [
  'scan',
  'status',
  'inventory',
  'material',
  'shipping',
  'client',
  'billing',
  'system',
];

export interface AuditLog {
  id: string;
  ownerId: string;
  actorUid: string;
  actorEmail: string;
  actorName: string;
  category: AuditCategory;
  action: string;
  entityType: AuditEntityType;
  entityId?: string;
  entityLabel?: string;
  summary: string;
  metadata?: string;
  createdAt?: Timestamp | null;
}

// === Structured Warehouse Locations (Zone / Aisle / Rack / Shelf / Bin) ===
export type WarehouseLocationType =
  | 'picking'
  | 'reserve'
  | 'packing'
  | 'receiving'
  | 'returns';

export const LOCATION_TYPES: WarehouseLocationType[] = [
  'picking',
  'reserve',
  'packing',
  'receiving',
  'returns',
];

export interface WarehouseLocation {
  id: string;
  ownerId: string;
  code: string;
  zone: string;
  aisle?: string;
  rack: string;
  shelf: string;
  bin: string;
  type: WarehouseLocationType;
  capacity?: number;
  notes?: string;
  active: boolean;
  createdAt?: Timestamp | null;
  updatedAt?: Timestamp | null;
}

export function formatLocationCode(parts: {
  zone: string;
  aisle?: string;
  rack: string;
  shelf: string;
  bin: string;
}): string {
  const seg = (s: string) => s.trim().toUpperCase().replace(/\s+/g, '');
  const list = [seg(parts.zone)];
  if (parts.aisle && parts.aisle.trim()) list.push(seg(parts.aisle));
  if (parts.rack.trim()) list.push(seg(parts.rack));
  if (parts.shelf.trim()) list.push(seg(parts.shelf));
  if (parts.bin.trim()) list.push(seg(parts.bin));
  return list.filter(Boolean).join('-').slice(0, 40);
}

// === Dynamic Couriers & API Integration ===
export type CourierCountry = 'MK' | 'AL' | 'XK' | 'INTL';
export type CourierAuthType = 'bearer' | 'api_key_header' | 'custom_header' | 'none';
export type CourierSyncStatus = 'none' | 'pending' | 'synced' | 'failed';

export interface CourierConfig {
  id: string;
  ownerId: string;
  name: string;
  code: string;
  country: CourierCountry;
  apiBaseUrl?: string;
  apiCreateOrderPath?: string;
  authType: CourierAuthType;
  authHeaderName?: string;
  trackingFieldPath?: string;
  baseRateEur: number;
  perExtraKgEur: number;
  minDays: number;
  maxDays: number;
  active: boolean;
  notes?: string;
  createdAt?: Timestamp | null;
  updatedAt?: Timestamp | null;
}

export interface CourierConnection {
  id: string;
  ownerId: string;
  clientId: string;
  clientName: string;
  courierId: string;
  courierName: string;
  apiToken: string;
  accountCode?: string;
  autoSyncOrders: boolean;
  active: boolean;
  lastSyncedAt?: Timestamp | null;
  createdAt?: Timestamp | null;
  updatedAt?: Timestamp | null;
}

export const NORTH_MACEDONIA_COURIER_PRESETS: Array<{
  name: string;
  code: string;
  country: CourierCountry;
  authType: CourierAuthType;
  apiCreateOrderPath: string;
  trackingFieldPath: string;
  baseRateEur: number;
  perExtraKgEur: number;
  minDays: number;
  maxDays: number;
  notes: string;
}> = [
  {
    name: 'Cargo Express MK',
    code: 'CEMK',
    country: 'MK',
    authType: 'bearer',
    apiCreateOrderPath: '/api/v1/shipments',
    trackingFieldPath: 'trackingNumber',
    baseRateEur: 2.5,
    perExtraKgEur: 0.45,
    minDays: 1,
    maxDays: 2,
    notes: 'Korrier kombëtar në Maqedoninë e Veriut (Shkup, Tetovë, Gostivar, Kumanovë, Manastir).',
  },
  {
    name: 'In Posta MK',
    code: 'IPMK',
    country: 'MK',
    authType: 'bearer',
    apiCreateOrderPath: '/api/v1/orders',
    trackingFieldPath: 'barcode',
    baseRateEur: 2.4,
    perExtraKgEur: 0.4,
    minDays: 1,
    maxDays: 2,
    notes: 'Dërgesa të shpejta dhe COD në të gjithë Maqedoninë e Veriut.',
  },
  {
    name: 'Eko Logistik',
    code: 'EKO',
    country: 'MK',
    authType: 'api_key_header',
    apiCreateOrderPath: '/api/shipments/create',
    trackingFieldPath: 'data.barcode',
    baseRateEur: 2.6,
    perExtraKgEur: 0.5,
    minDays: 1,
    maxDays: 3,
    notes: 'Shërbim kargo me dorëzim derë më derë në Maqedoninë e Veriut.',
  },
  {
    name: 'Brza Prata',
    code: 'BP',
    country: 'MK',
    authType: 'bearer',
    apiCreateOrderPath: '/v1/parcels',
    trackingFieldPath: 'tracking_number',
    baseRateEur: 2.3,
    perExtraKgEur: 0.45,
    minDays: 1,
    maxDays: 2,
    notes: 'Rrjet kombëtar i dërgesave ekspres në RMV.',
  },
  {
    name: 'Makedonska Pošta',
    code: 'MKP',
    country: 'MK',
    authType: 'api_key_header',
    apiCreateOrderPath: '/api/parcels',
    trackingFieldPath: 'barcode',
    baseRateEur: 2.1,
    perExtraKgEur: 0.35,
    minDays: 2,
    maxDays: 4,
    notes: 'Posta shtetërore e Maqedonisë së Veriut.',
  },
  {
    name: 'Balkan Express',
    code: 'BKEX',
    country: 'MK',
    authType: 'bearer',
    apiCreateOrderPath: '/api/v1/shipments',
    trackingFieldPath: 'awb',
    baseRateEur: 3.1,
    perExtraKgEur: 0.6,
    minDays: 1,
    maxDays: 3,
    notes: 'Shpërndarje në Maqedoninë e Veriut, Kosovë dhe Shqipëri.',
  },
  {
    name: 'Euro Express',
    code: 'EUEX',
    country: 'MK',
    authType: 'bearer',
    apiCreateOrderPath: '/api/v1/orders',
    trackingFieldPath: 'trackingNumber',
    baseRateEur: 2.9,
    perExtraKgEur: 0.55,
    minDays: 1,
    maxDays: 3,
    notes: 'Dërgesa rajonale dhe në të gjithë RMV-në.',
  },
  {
    name: 'DHL Express',
    code: 'DHL',
    country: 'INTL',
    authType: 'api_key_header',
    apiCreateOrderPath: '/shipments',
    trackingFieldPath: 'shipmentTrackingNumber',
    baseRateEur: 9.5,
    perExtraKgEur: 2.8,
    minDays: 1,
    maxDays: 3,
    notes: 'Dërgesa ndërkombëtare ekspres.',
  },
];

export function maskApiToken(token?: string | null): string {
  const clean = String(token || '').trim();
  if (!clean) return '—';
  if (clean.length <= 6) return '••••••';
  return `••••••${clean.slice(-4)}`;
}

let activeCurrency: AppCurrency = 'EUR';
let activeEurToMkd = 61.5;

export function setActiveCurrencyConfig(currency: AppCurrency, eurToMkdRate: number): void {
  activeCurrency = currency;
  activeEurToMkd = Number.isFinite(eurToMkdRate) && eurToMkdRate > 0 ? eurToMkdRate : 61.5;
}

export function formatCurrency(value: number): string {
  const safe = Number.isFinite(value) ? value : 0;
  if (activeCurrency === 'MKD') {
    const den = Math.round(safe * activeEurToMkd);
    return `${new Intl.NumberFormat('mk-MK', {
      minimumFractionDigits: 0,
      maximumFractionDigits: 0,
    }).format(den)} ден`;
  }
  return new Intl.NumberFormat('sq-AL', {
    style: 'currency',
    currency: 'EUR',
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(safe);
}

export function formatDateShort(ts?: Timestamp | null): string {
  if (!ts) return '—';
  const d = ts.toDate ? ts.toDate() : new Date(ts as unknown as string);
  if (Number.isNaN(d.getTime())) return '—';
  return new Intl.DateTimeFormat('sq-AL', {
    day: '2-digit',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit',
  }).format(d);
}

export function formatDateOnly(ts?: Timestamp | null): string {
  if (!ts) return '—';
  const d = ts.toDate ? ts.toDate() : new Date(ts as unknown as string);
  if (Number.isNaN(d.getTime())) return '—';
  return new Intl.DateTimeFormat('sq-AL', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
  }).format(d);
}

export function formatDateTimeSec(ts?: Timestamp | null, locale = 'sq-AL'): string {
  if (!ts) return '—';
  const d = ts.toDate ? ts.toDate() : new Date(ts as unknown as string);
  if (Number.isNaN(d.getTime())) return '—';
  return new Intl.DateTimeFormat(locale, {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  }).format(d);
}

export function boxFeeForClient(client: ClientBusiness | undefined, boxType: BoxType): number {
  if (!client || !boxType) return 0;
  switch (boxType) {
    case 'envelope':
      return Number((client.boxFeeSmall * 0.6).toFixed(2));
    case 'small':
      return client.boxFeeSmall;
    case 'medium':
      return client.boxFeeMedium;
    case 'large':
      return client.boxFeeLarge;
    default:
      return 0;
  }
}

export function sanitizeCsvCell(value: string | number | null | undefined): string {
  const s = String(value ?? '');
  const escaped = s.replace(/"/g, '""');
  return `"${escaped}"`;
}

export function generateTrackingNumber(courier: string, customCode?: string): string {
  if (customCode && customCode.trim()) {
    const clean = customCode.trim().toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 6);
    const digits = Math.floor(10000000 + Math.random() * 89999999);
    return `${clean}${digits}`;
  }
  const prefixMap: Record<string, string> = {
    'Cargo Express MK': 'CEMK',
    'In Posta MK': 'IPMK',
    'Eko Logistik': 'EKO',
    'Brza Prata': 'BP',
    'Makedonska Pošta': 'MKP',
    'Balkan Express': 'BKEX',
    'Euro Express': 'EUEX',
    'Albanian Courier': 'AC',
    'Posta Shqiptare': 'PS',
    'DHL Express': 'DHL',
    FedEx: 'FDX',
    'Korrier Lokal': 'KL',
  };
  const prefix = prefixMap[courier] || 'PMK';
  const digits = Math.floor(10000000 + Math.random() * 89999999);
  return `${prefix}${digits}`;
}

export function generateEanBarcode(): string {
  const base = '530' + Math.floor(100000000 + Math.random() * 899999999).toString();
  let sum = 0;
  for (let i = 0; i < 12; i++) {
    sum += Number(base[i]) * (i % 2 === 0 ? 1 : 3);
  }
  const check = (10 - (sum % 10)) % 10;
  return base + String(check);
}
