import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  limit,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import {
  boxFeeForClient,
  FIELD_LIMITS,
  formatLocationCode,
  generateEanBarcode,
  generateTrackingNumber,
  isAdminEmail,
  NORTH_MACEDONIA_COURIER_PRESETS,
  type AuditCategory,
  type AuditEntityType,
  type BoxType,
  type ClientBusiness,
  type CourierAuthType,
  type CourierConfig,
  type CourierConnection,
  type CourierCountry,
  type CourierManifest,
  type Invoice,
  type InvoiceStatus,
  type MaterialCategory,
  type MaterialUnit,
  type Order,
  type OrderChannel,
  type OrderItem,
  type OrderStatus,
  type PackagingMaterial,
  type Product,
  type StockMovement,
  type StockMovementType,
  type UserProfile,
  type WarehouseLocationType,
} from '../types/wms';
import { auth, db, handleFirestoreError, OperationType } from '../lib/firebase';

function makeId(prefix: string): string {
  const rand = Math.random().toString(36).slice(2, 10);
  return `${prefix}_${Date.now().toString(36)}_${rand}`;
}

function clampStr(val: string | undefined | null, max: number): string {
  return String(val ?? '').trim().slice(0, max);
}

function clampNum(val: number, min: number, max: number): number {
  const n = Number.isFinite(val) ? val : min;
  return Math.min(max, Math.max(min, Number(n.toFixed(4))));
}

function requireUid(): string {
  const uid = auth.currentUser?.uid;
  if (!uid) throw new Error('Përdoruesi nuk është i kyçur.');
  return uid;
}

// === Activity Audit Trail (Append-only) ===
export interface AuditLogInput {
  category: AuditCategory;
  action: string;
  entityType: AuditEntityType;
  entityId?: string;
  entityLabel?: string;
  summary: string;
  metadata?: string;
}

function buildAuditPayload(input: AuditLogInput) {
  const user = auth.currentUser;
  if (!user || !user.emailVerified) return null;
  const email = clampStr(user.email || 'unknown@paketomk.app', 200);
  const name = clampStr(user.displayName || email.split('@')[0] || 'Staff', 120);
  return {
    ownerId: user.uid,
    actorUid: user.uid,
    actorEmail: email,
    actorName: name,
    category: input.category,
    action: clampStr(input.action, 80),
    entityType: input.entityType,
    entityId: clampStr(input.entityId, 128),
    entityLabel: clampStr(input.entityLabel, 120),
    summary: clampStr(input.summary, 300),
    metadata: clampStr(input.metadata, 400),
    createdAt: serverTimestamp(),
  };
}

function appendAuditToBatch(batch: ReturnType<typeof writeBatch>, input: AuditLogInput): void {
  const payload = buildAuditPayload(input);
  if (!payload) return;
  batch.set(doc(collection(db, 'auditLogs'), makeId('aud')), payload);
}

export async function logAuditEvent(input: AuditLogInput): Promise<void> {
  const payload = buildAuditPayload(input);
  if (!payload) return;
  const id = makeId('aud');
  try {
    await setDoc(doc(db, 'auditLogs', id), payload);
  } catch (err) {
    // Audit logging must not block operational barcode scans
    console.warn('Audit log write skipped:', err);
  }
}

// === User Profile & Business Registration ===
export async function fetchOrInitUserProfile(): Promise<UserProfile | null> {
  const user = auth.currentUser;
  if (!user) return null;
  const ref = doc(db, 'users', user.uid);
  try {
    const snap = await getDoc(ref);
    if (snap.exists()) {
      const existing = snap.data() as UserProfile;
      // Auto-upgrade an existing account if it belongs to a verified superadmin email
      if (user.emailVerified && isAdminEmail(user.email) && existing.role !== 'admin') {
        await updateDoc(ref, {
          role: 'admin',
          approvalStatus: 'approved',
          warehouseName: existing.warehouseName || 'Magazina Qendrore',
          updatedAt: serverTimestamp(),
        });
        return {
          ...existing,
          role: 'admin',
          approvalStatus: 'approved',
          warehouseName: existing.warehouseName || 'Magazina Qendrore',
        };
      }
      return existing;
    }
    // Only bootstrapped verified superadmins automatically receive an admin profile.
    // All other new accounts must register as a business (role: 'client', approvalStatus: 'pending').
    if (user.emailVerified && isAdminEmail(user.email)) {
      const emailStr = user.email || '';
      const adminProfile: Omit<UserProfile, 'createdAt' | 'updatedAt'> = {
        uid: user.uid,
        displayName: clampStr(user.displayName || emailStr.split('@')[0] || 'Admin', 120),
        email: clampStr(emailStr, 200),
        warehouseName: 'Magazina Qendrore',
        role: 'admin',
        approvalStatus: 'approved',
      };
      await setDoc(ref, {
        ...adminProfile,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      return { ...adminProfile, createdAt: null, updatedAt: null };
    }
    return null;
  } catch (err) {
    handleFirestoreError(err, OperationType.GET, `users/${user.uid}`);
  }
}

export interface BusinessRegistrationInput {
  businessName: string;
  contactPerson: string;
  phone: string;
  address?: string;
  channels: OrderChannel[];
  defaultCourier: string;
  notes?: string;
}

export async function registerBusinessProfile(
  input: BusinessRegistrationInput
): Promise<UserProfile> {
  const user = auth.currentUser;
  if (!user) throw new Error('Përdoruesi nuk është i kyçur.');
  const ref = doc(db, 'users', user.uid);
  const channels = input.channels.length > 0 ? input.channels.slice(0, 6) : (['Shopify'] as OrderChannel[]);
  const payload = {
    uid: user.uid,
    displayName: clampStr(input.businessName || input.contactPerson || user.displayName || 'Biznes', 120),
    email: clampStr(user.email || '', 200),
    role: 'client' as const,
    approvalStatus: 'pending' as const,
    businessName: clampStr(input.businessName, 120),
    contactPerson: clampStr(input.contactPerson, 120),
    phone: clampStr(input.phone, 40),
    address: clampStr(input.address, 240),
    channels,
    defaultCourier: clampStr(input.defaultCourier || 'Albanian Courier', 80),
    clientId: '',
    warehouseOwnerId: '',
    notes: clampStr(input.notes, 500),
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };
  try {
    await setDoc(ref, payload);
    return {
      ...payload,
      createdAt: null,
      updatedAt: null,
    };
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `users/${user.uid}`);
  }
}

export interface ApproveBusinessOptions {
  existingClientId?: string;
  basePackFee?: number;
  extraItemFee?: number;
  storageFeePerUnit?: number;
  boxFeeSmall?: number;
  boxFeeMedium?: number;
  boxFeeLarge?: number;
  notes?: string;
}

export async function approveBusinessUser(
  profile: UserProfile,
  options: ApproveBusinessOptions = {}
): Promise<string> {
  const adminUid = requireUid();
  const batch = writeBatch(db);
  let targetClientId = options.existingClientId || '';

  if (targetClientId) {
    batch.update(doc(db, 'clients', targetClientId), {
      businessUid: profile.uid,
      active: true,
      updatedAt: serverTimestamp(),
    });
  } else {
    targetClientId = makeId('cl');
    batch.set(doc(db, 'clients', targetClientId), {
      ownerId: adminUid,
      businessUid: profile.uid,
      name: clampStr(profile.businessName || profile.displayName || 'Biznes', FIELD_LIMITS.name),
      contactPerson: clampStr(profile.contactPerson || profile.displayName || '', FIELD_LIMITS.name),
      email: clampStr(profile.email, FIELD_LIMITS.email),
      phone: clampStr(profile.phone || '', FIELD_LIMITS.phone),
      address: clampStr(profile.address || '', FIELD_LIMITS.address),
      channels:
        profile.channels && profile.channels.length > 0
          ? profile.channels.slice(0, 6)
          : (['Shopify'] as OrderChannel[]),
      defaultCourier: clampStr(profile.defaultCourier || 'Albanian Courier', 80),
      basePackFee: clampNum(options.basePackFee ?? 1.8, 0, 1000),
      extraItemFee: clampNum(options.extraItemFee ?? 0.35, 0, 1000),
      storageFeePerUnit: clampNum(options.storageFeePerUnit ?? 0.08, 0, 500),
      boxFeeSmall: clampNum(options.boxFeeSmall ?? 0.45, 0, 500),
      boxFeeMedium: clampNum(options.boxFeeMedium ?? 0.7, 0, 500),
      boxFeeLarge: clampNum(options.boxFeeLarge ?? 1.15, 0, 500),
      active: true,
      notes: clampStr(options.notes ?? profile.notes ?? '', FIELD_LIMITS.notes),
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  }

  batch.update(doc(db, 'users', profile.uid), {
    approvalStatus: 'approved',
    clientId: targetClientId,
    warehouseOwnerId: adminUid,
    notes: clampStr(options.notes ?? profile.notes ?? '', 500),
    updatedAt: serverTimestamp(),
  });

  appendAuditToBatch(batch, {
    category: 'client',
    action: 'business_approved',
    entityType: 'user',
    entityId: profile.uid,
    entityLabel: profile.businessName || profile.email,
    summary: `Aprovoi biznesin "${profile.businessName || profile.displayName}"`,
    metadata: `clientId: ${targetClientId}`,
  });

  try {
    await batch.commit();
    return targetClientId;
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `users/${profile.uid}`);
  }
}

export async function rejectBusinessUser(profile: UserProfile, notes?: string): Promise<void> {
  requireUid();
  const batch = writeBatch(db);
  if (profile.clientId) {
    batch.update(doc(db, 'clients', profile.clientId), {
      businessUid: '',
      updatedAt: serverTimestamp(),
    });
  }
  batch.update(doc(db, 'users', profile.uid), {
    approvalStatus: 'rejected',
    clientId: '',
    warehouseOwnerId: '',
    notes: clampStr(notes ?? profile.notes ?? '', 500),
    updatedAt: serverTimestamp(),
  });
  appendAuditToBatch(batch, {
    category: 'client',
    action: 'business_rejected',
    entityType: 'user',
    entityId: profile.uid,
    entityLabel: profile.businessName || profile.email,
    summary: `Refuzoi biznesin "${profile.businessName || profile.displayName}"`,
    metadata: notes ? clampStr(notes, 200) : '',
  });
  try {
    await batch.commit();
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `users/${profile.uid}`);
  }
}

export async function createOrderForOwnerWithItems(
  input: CreateOrderInput,
  ownerUid: string
): Promise<string> {
  const orderId = makeId('ord');
  const totalUnits = input.items.reduce((acc, i) => acc + Math.max(1, Math.round(i.quantity)), 0);
  const extraUnits = Math.max(0, totalUnits - 1);
  const basePackFee = input.client.basePackFee;
  const extraItemFee = Number((extraUnits * input.client.extraItemFee).toFixed(2));
  const totalPackFee = Number((basePackFee + extraItemFee).toFixed(2));
  const totalWeightKg = Number(
    input.items
      .reduce((acc, i) => acc + i.product.weightKg * Math.max(1, Math.round(i.quantity)), 0)
      .toFixed(3)
  );
  const itemsSummary = clampStr(
    input.items.map((i) => `${Math.max(1, Math.round(i.quantity))}× ${i.product.name}`).join(', '),
    FIELD_LIMITS.summary
  );

  const batch = writeBatch(db);
  const orderRef = doc(db, 'orders', orderId);
  batch.set(orderRef, {
    ownerId: ownerUid,
    clientId: input.client.id,
    clientName: clampStr(input.client.name, FIELD_LIMITS.name),
    orderNumber: clampStr(input.orderNumber, FIELD_LIMITS.orderNumber),
    externalRef: clampStr(input.externalRef, 80),
    channel: input.channel,
    customerName: clampStr(input.customerName, 140),
    customerPhone: clampStr(input.customerPhone, FIELD_LIMITS.phone),
    customerEmail: clampStr(input.customerEmail, FIELD_LIMITS.email),
    shippingAddress: clampStr(input.shippingAddress, FIELD_LIMITS.address),
    city: clampStr(input.city, FIELD_LIMITS.city),
    courier: clampStr(input.courier || input.client.defaultCourier, 80),
    trackingNumber: '',
    codAmount: clampNum(input.codAmount, 0, 1000000),
    status: 'new' as OrderStatus,
    boxType: '' as BoxType,
    packagingCost: 0,
    basePackFee,
    extraItemFee,
    totalPackFee,
    totalWeightKg,
    itemCount: input.items.length,
    totalUnits,
    itemsSummary,
    notes: clampStr(input.notes, FIELD_LIMITS.notes),
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });

  for (const line of input.items) {
    const qty = Math.max(1, Math.round(line.quantity));
    const itemRef = doc(db, 'orders', orderId, 'items', makeId('itm'));
    batch.set(itemRef, {
      ownerId: ownerUid,
      productId: line.product.id,
      sku: line.product.sku,
      barcode: line.product.barcode,
      name: clampStr(line.product.name, FIELD_LIMITS.productName),
      location: line.product.location,
      quantity: qty,
      pickedQty: 0,
      scannedQty: 0,
      weightKg: line.product.weightKg,
      unitPrice: line.product.unitPrice,
    });
  }

  try {
    await batch.commit();
    return orderId;
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `orders/${orderId}`);
  }
}

// === Clients CRUD ===
export interface ClientInput {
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
}

export async function createClient(input: ClientInput): Promise<string> {
  const uid = requireUid();
  const id = makeId('cl');
  const payload = {
    ownerId: uid,
    name: clampStr(input.name, FIELD_LIMITS.name),
    contactPerson: clampStr(input.contactPerson, FIELD_LIMITS.name),
    email: clampStr(input.email, FIELD_LIMITS.email),
    phone: clampStr(input.phone, FIELD_LIMITS.phone),
    address: clampStr(input.address, FIELD_LIMITS.address),
    channels: input.channels.length > 0 ? input.channels.slice(0, 6) : ['Shopify'],
    defaultCourier: clampStr(input.defaultCourier || 'Albanian Courier', 80),
    basePackFee: clampNum(input.basePackFee, 0, 1000),
    extraItemFee: clampNum(input.extraItemFee, 0, 1000),
    storageFeePerUnit: clampNum(input.storageFeePerUnit, 0, 500),
    boxFeeSmall: clampNum(input.boxFeeSmall, 0, 500),
    boxFeeMedium: clampNum(input.boxFeeMedium, 0, 500),
    boxFeeLarge: clampNum(input.boxFeeLarge, 0, 500),
    active: Boolean(input.active),
    notes: clampStr(input.notes, FIELD_LIMITS.notes),
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };
  try {
    await setDoc(doc(db, 'clients', id), payload);
    void logAuditEvent({
      category: 'client',
      action: 'client_created',
      entityType: 'client',
      entityId: id,
      entityLabel: payload.name,
      summary: `Krijoi klientin "${payload.name}"`,
      metadata: payload.email,
    });
    return id;
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `clients/${id}`);
  }
}

export async function updateClient(id: string, input: ClientInput): Promise<void> {
  requireUid();
  const payload = {
    name: clampStr(input.name, FIELD_LIMITS.name),
    contactPerson: clampStr(input.contactPerson, FIELD_LIMITS.name),
    email: clampStr(input.email, FIELD_LIMITS.email),
    phone: clampStr(input.phone, FIELD_LIMITS.phone),
    address: clampStr(input.address, FIELD_LIMITS.address),
    channels: input.channels.length > 0 ? input.channels.slice(0, 6) : ['Shopify'],
    defaultCourier: clampStr(input.defaultCourier || 'Albanian Courier', 80),
    basePackFee: clampNum(input.basePackFee, 0, 1000),
    extraItemFee: clampNum(input.extraItemFee, 0, 1000),
    storageFeePerUnit: clampNum(input.storageFeePerUnit, 0, 500),
    boxFeeSmall: clampNum(input.boxFeeSmall, 0, 500),
    boxFeeMedium: clampNum(input.boxFeeMedium, 0, 500),
    boxFeeLarge: clampNum(input.boxFeeLarge, 0, 500),
    active: Boolean(input.active),
    notes: clampStr(input.notes, FIELD_LIMITS.notes),
    updatedAt: serverTimestamp(),
  };
  try {
    await updateDoc(doc(db, 'clients', id), payload);
    void logAuditEvent({
      category: 'client',
      action: 'client_updated',
      entityType: 'client',
      entityId: id,
      entityLabel: payload.name,
      summary: `Përditësoi tarifat/të dhënat e klientit "${payload.name}"`,
      metadata: `basePack: €${payload.basePackFee}, courier: ${payload.defaultCourier}`,
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `clients/${id}`);
  }
}

export async function deleteClient(id: string): Promise<void> {
  requireUid();
  try {
    await deleteDoc(doc(db, 'clients', id));
    void logAuditEvent({
      category: 'client',
      action: 'client_deleted',
      entityType: 'client',
      entityId: id,
      entityLabel: id,
      summary: `Fshiu klientin (${id})`,
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, `clients/${id}`);
  }
}

// === Products CRUD & Stock Adjustments ===
export interface ProductInput {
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
}

export async function createProduct(input: ProductInput): Promise<string> {
  const uid = requireUid();
  const id = makeId('pr');
  const stockQty = Math.round(clampNum(input.stockQty, 0, 1000000));
  const batch = writeBatch(db);
  const prodRef = doc(db, 'products', id);

  batch.set(prodRef, {
    ownerId: uid,
    clientId: input.clientId,
    clientName: clampStr(input.clientName, FIELD_LIMITS.name),
    sku: clampStr(input.sku, FIELD_LIMITS.sku).toUpperCase(),
    barcode: clampStr(input.barcode, FIELD_LIMITS.barcode),
    name: clampStr(input.name, FIELD_LIMITS.productName),
    category: clampStr(input.category, 80),
    location: clampStr(input.location, FIELD_LIMITS.location).toUpperCase(),
    stockQty,
    lowStockThreshold: Math.round(clampNum(input.lowStockThreshold, 0, 100000)),
    weightKg: clampNum(input.weightKg, 0, 1000),
    unitPrice: clampNum(input.unitPrice, 0, 1000000),
    active: Boolean(input.active),
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });

  if (stockQty > 0) {
    const movRef = doc(db, 'stockMovements', makeId('mv'));
    batch.set(movRef, {
      ownerId: uid,
      clientId: input.clientId,
      productId: id,
      sku: clampStr(input.sku, FIELD_LIMITS.sku).toUpperCase(),
      productName: clampStr(input.name, FIELD_LIMITS.productName),
      type: 'inbound' as StockMovementType,
      delta: stockQty,
      previousQty: 0,
      newQty: stockQty,
      reason: 'Stok fillestar në regjistrim produkti',
      createdAt: serverTimestamp(),
    });
  }

  appendAuditToBatch(batch, {
    category: 'inventory',
    action: 'product_created',
    entityType: 'product',
    entityId: id,
    entityLabel: clampStr(input.sku, FIELD_LIMITS.sku).toUpperCase(),
    summary: `Regjistroi produktin "${clampStr(input.name, FIELD_LIMITS.productName)}"`,
    metadata: `Stok: ${stockQty} · Rafti: ${clampStr(input.location, FIELD_LIMITS.location).toUpperCase()}`,
  });

  try {
    await batch.commit();
    return id;
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `products/${id}`);
  }
}

export async function updateProduct(
  id: string,
  input: Omit<ProductInput, 'clientId' | 'clientName'>
): Promise<void> {
  requireUid();
  try {
    await updateDoc(doc(db, 'products', id), {
      sku: clampStr(input.sku, FIELD_LIMITS.sku).toUpperCase(),
      barcode: clampStr(input.barcode, FIELD_LIMITS.barcode),
      name: clampStr(input.name, FIELD_LIMITS.productName),
      category: clampStr(input.category, 80),
      location: clampStr(input.location, FIELD_LIMITS.location).toUpperCase(),
      stockQty: Math.round(clampNum(input.stockQty, 0, 1000000)),
      lowStockThreshold: Math.round(clampNum(input.lowStockThreshold, 0, 100000)),
      weightKg: clampNum(input.weightKg, 0, 1000),
      unitPrice: clampNum(input.unitPrice, 0, 1000000),
      active: Boolean(input.active),
      updatedAt: serverTimestamp(),
    });
    void logAuditEvent({
      category: 'inventory',
      action: 'product_updated',
      entityType: 'product',
      entityId: id,
      entityLabel: clampStr(input.sku, FIELD_LIMITS.sku).toUpperCase(),
      summary: `Përditësoi produktin "${clampStr(input.name, FIELD_LIMITS.productName)}"`,
      metadata: `Stok: ${Math.round(clampNum(input.stockQty, 0, 1000000))} · Rafti: ${clampStr(input.location, FIELD_LIMITS.location).toUpperCase()}`,
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `products/${id}`);
  }
}

export async function adjustProductStock(
  product: Product,
  type: StockMovementType,
  quantityDelta: number,
  reason: string
): Promise<void> {
  const uid = requireUid();
  const prev = product.stockQty;
  const newQty = Math.max(0, Math.round(prev + quantityDelta));
  const actualDelta = newQty - prev;

  const batch = writeBatch(db);
  batch.update(doc(db, 'products', product.id), {
    stockQty: newQty,
    updatedAt: serverTimestamp(),
  });
  batch.set(doc(db, 'stockMovements', makeId('mv')), {
    ownerId: uid,
    clientId: product.clientId,
    productId: product.id,
    sku: product.sku,
    productName: product.name,
    type,
    delta: actualDelta,
    previousQty: prev,
    newQty,
    reason: clampStr(reason || 'Rregullim manual stoku', 240),
    createdAt: serverTimestamp(),
  });

  appendAuditToBatch(batch, {
    category: 'inventory',
    action: `stock_${type}`,
    entityType: 'product',
    entityId: product.id,
    entityLabel: product.sku,
    summary: `Lëvizje stoku për "${product.name}" (${actualDelta >= 0 ? `+${actualDelta}` : actualDelta})`,
    metadata: `${prev} → ${newQty} · ${clampStr(reason || type, 120)}`,
  });

  try {
    await batch.commit();
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `products/${product.id}`);
  }
}

export async function deleteProduct(id: string): Promise<void> {
  requireUid();
  try {
    await deleteDoc(doc(db, 'products', id));
    void logAuditEvent({
      category: 'inventory',
      action: 'product_deleted',
      entityType: 'product',
      entityId: id,
      entityLabel: id,
      summary: `Fshiu produktin (${id})`,
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, `products/${id}`);
  }
}

export async function fetchStockMovements(productId?: string): Promise<StockMovement[]> {
  const uid = requireUid();
  const constraints = [where('ownerId', '==', uid), limit(80)];
  if (productId) {
    constraints.push(where('productId', '==', productId));
  }
  try {
    const snap = await getDocs(query(collection(db, 'stockMovements'), ...constraints));
    const list = snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<StockMovement, 'id'>) }));
    return list.sort((a, b) => {
      const ta = a.createdAt?.toMillis?.() ?? 0;
      const tb = b.createdAt?.toMillis?.() ?? 0;
      return tb - ta;
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, 'stockMovements');
  }
}

// === Orders & Line Items ===
export interface CreateOrderItemInput {
  product: Product;
  quantity: number;
}

export interface CreateOrderInput {
  client: ClientBusiness;
  orderNumber: string;
  externalRef?: string;
  channel: OrderChannel;
  customerName: string;
  customerPhone: string;
  customerEmail?: string;
  shippingAddress: string;
  city: string;
  courier: string;
  codAmount: number;
  notes?: string;
  items: CreateOrderItemInput[];
}

export async function createOrderWithItems(input: CreateOrderInput): Promise<string> {
  const uid = requireUid();
  const orderId = makeId('ord');

  const totalUnits = input.items.reduce((acc, i) => acc + Math.max(1, Math.round(i.quantity)), 0);
  const extraUnits = Math.max(0, totalUnits - 1);
  const basePackFee = input.client.basePackFee;
  const extraItemFee = Number((extraUnits * input.client.extraItemFee).toFixed(2));
  const totalPackFee = Number((basePackFee + extraItemFee).toFixed(2));
  const totalWeightKg = Number(
    input.items
      .reduce((acc, i) => acc + i.product.weightKg * Math.max(1, Math.round(i.quantity)), 0)
      .toFixed(3)
  );
  const itemsSummary = clampStr(
    input.items.map((i) => `${Math.max(1, Math.round(i.quantity))}× ${i.product.name}`).join(', '),
    FIELD_LIMITS.summary
  );

  const batch = writeBatch(db);
  const orderRef = doc(db, 'orders', orderId);
  batch.set(orderRef, {
    ownerId: uid,
    clientId: input.client.id,
    clientName: clampStr(input.client.name, FIELD_LIMITS.name),
    orderNumber: clampStr(input.orderNumber, FIELD_LIMITS.orderNumber),
    externalRef: clampStr(input.externalRef, 80),
    channel: input.channel,
    customerName: clampStr(input.customerName, 140),
    customerPhone: clampStr(input.customerPhone, FIELD_LIMITS.phone),
    customerEmail: clampStr(input.customerEmail, FIELD_LIMITS.email),
    shippingAddress: clampStr(input.shippingAddress, FIELD_LIMITS.address),
    city: clampStr(input.city, FIELD_LIMITS.city),
    courier: clampStr(input.courier || input.client.defaultCourier, 80),
    trackingNumber: '',
    codAmount: clampNum(input.codAmount, 0, 1000000),
    status: 'new' as OrderStatus,
    boxType: '' as BoxType,
    packagingCost: 0,
    basePackFee,
    extraItemFee,
    totalPackFee,
    totalWeightKg,
    itemCount: input.items.length,
    totalUnits,
    itemsSummary,
    notes: clampStr(input.notes, FIELD_LIMITS.notes),
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });

  for (const line of input.items) {
    const qty = Math.max(1, Math.round(line.quantity));
    const itemRef = doc(db, 'orders', orderId, 'items', makeId('itm'));
    batch.set(itemRef, {
      ownerId: uid,
      productId: line.product.id,
      sku: line.product.sku,
      barcode: line.product.barcode,
      name: clampStr(line.product.name, FIELD_LIMITS.productName),
      location: line.product.location,
      quantity: qty,
      pickedQty: 0,
      scannedQty: 0,
      weightKg: line.product.weightKg,
      unitPrice: line.product.unitPrice,
    });
  }

  appendAuditToBatch(batch, {
    category: 'status',
    action: 'order_created',
    entityType: 'order',
    entityId: orderId,
    entityLabel: clampStr(input.orderNumber, FIELD_LIMITS.orderNumber),
    summary: `Krijoi porosinë ${clampStr(input.orderNumber, FIELD_LIMITS.orderNumber)} (${input.channel})`,
    metadata: `${input.client.name} · ${totalUnits} copë · ${clampStr(input.city, FIELD_LIMITS.city)}`,
  });

  try {
    await batch.commit();
    return orderId;
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `orders/${orderId}`);
  }
}

export async function fetchOrderItems(orderId: string): Promise<OrderItem[]> {
  requireUid();
  try {
    const snap = await getDocs(query(collection(db, 'orders', orderId, 'items'), limit(100)));
    return snap.docs
      .map((d) => ({ id: d.id, ...(d.data() as Omit<OrderItem, 'id'>) }))
      .sort((a, b) => a.location.localeCompare(b.location));
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, `orders/${orderId}/items`);
  }
}

export async function updateOrderStatus(orderId: string, status: OrderStatus): Promise<void> {
  requireUid();
  const payload: Record<string, unknown> = {
    status,
    updatedAt: serverTimestamp(),
  };
  if (status === 'picking_done') {
    payload.pickedAt = serverTimestamp();
  }
  try {
    await updateDoc(doc(db, 'orders', orderId), payload);
    void logAuditEvent({
      category: 'status',
      action: 'status_updated',
      entityType: 'order',
      entityId: orderId,
      entityLabel: orderId,
      summary: `Ndryshoi statusin e porosisë në "${status}"`,
      metadata: `status → ${status}`,
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `orders/${orderId}`);
  }
}

export async function updateOrderItemPicked(
  orderId: string,
  itemId: string,
  pickedQty: number,
  markOrderPicking: boolean
): Promise<void> {
  requireUid();
  const batch = writeBatch(db);
  batch.update(doc(db, 'orders', orderId, 'items', itemId), {
    pickedQty: Math.max(0, Math.round(pickedQty)),
  });
  if (markOrderPicking) {
    batch.update(doc(db, 'orders', orderId), {
      status: 'picking',
      updatedAt: serverTimestamp(),
    });
    appendAuditToBatch(batch, {
      category: 'status',
      action: 'picking_started',
      entityType: 'order',
      entityId: orderId,
      entityLabel: orderId,
      summary: `Filloi picking për porosinë (${orderId})`,
      metadata: 'new → picking',
    });
  }
  try {
    await batch.commit();
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `orders/${orderId}/items/${itemId}`);
  }
}

export async function completeOrderPicking(
  orderId: string,
  items: OrderItem[]
): Promise<void> {
  requireUid();
  const batch = writeBatch(db);
  for (const item of items) {
    batch.update(doc(db, 'orders', orderId, 'items', item.id), {
      pickedQty: item.quantity,
    });
  }
  batch.update(doc(db, 'orders', orderId), {
    status: 'picking_done',
    pickedAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });
  appendAuditToBatch(batch, {
    category: 'status',
    action: 'order_picked',
    entityType: 'order',
    entityId: orderId,
    entityLabel: orderId,
    summary: `Përfundoi picking për ${items.length} artikuj`,
    metadata: 'status → picking_done',
  });
  try {
    await batch.commit();
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `orders/${orderId}`);
  }
}

export async function confirmOrderPacking(
  order: Order,
  items: OrderItem[],
  productsMap: Map<string, Product>,
  client: ClientBusiness | undefined,
  boxType: Exclude<BoxType, ''>,
  tareKg: number,
  courier: string,
  selectedMaterial?: PackagingMaterial | null
): Promise<{ trackingNumber: string; packagingCost: number }> {
  const uid = requireUid();
  const packagingCost =
    selectedMaterial && selectedMaterial.unitCost > 0
      ? Number(selectedMaterial.unitCost.toFixed(2))
      : boxFeeForClient(client, boxType);
  const trackingNumber = order.trackingNumber || generateTrackingNumber(courier);
  const itemsWeight = items.reduce((s, i) => s + i.weightKg * i.quantity, 0);
  const totalWeightKg = Number((itemsWeight + tareKg).toFixed(3));
  const totalPackFee = Number((order.basePackFee + order.extraItemFee + packagingCost).toFixed(2));

  const batch = writeBatch(db);

  // 1. Update order status + packing data + material info + tracking
  const orderPatch: Record<string, unknown> = {
    status: 'ready_to_ship',
    boxType,
    packagingCost,
    totalPackFee,
    totalWeightKg,
    trackingNumber,
    courier: clampStr(courier || order.courier, 80),
    packedAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };
  if (selectedMaterial) {
    orderPatch.materialId = selectedMaterial.id;
    orderPatch.materialName = clampStr(selectedMaterial.name, FIELD_LIMITS.name);
    orderPatch.materialBarcode = clampStr(
      selectedMaterial.barcode || selectedMaterial.sku || '',
      FIELD_LIMITS.barcode
    );
    // Deduct 1 unit of the scanned packaging material atomically
    if (selectedMaterial.stockQty > 0) {
      batch.update(doc(db, 'materials', selectedMaterial.id), {
        stockQty: Math.max(0, selectedMaterial.stockQty - 1),
        updatedAt: serverTimestamp(),
      });
    }
  }
  batch.update(doc(db, 'orders', order.id), orderPatch);

  // 2. Update scanned quantities, deduct stock atomically, and log movements
  for (const item of items) {
    batch.update(doc(db, 'orders', order.id, 'items', item.id), {
      pickedQty: item.quantity,
      scannedQty: item.quantity,
    });

    const prod = productsMap.get(item.productId);
    if (prod) {
      const prev = prod.stockQty;
      const newQty = Math.max(0, prev - item.quantity);
      batch.update(doc(db, 'products', prod.id), {
        stockQty: newQty,
        updatedAt: serverTimestamp(),
      });
      batch.set(doc(db, 'stockMovements', makeId('mv')), {
        ownerId: uid,
        clientId: order.clientId,
        productId: prod.id,
        sku: prod.sku,
        productName: prod.name,
        type: 'pack_deduct' as StockMovementType,
        delta: newQty - prev,
        previousQty: prev,
        newQty,
        referenceOrderId: order.id,
        reason: `Paketim porosie ${order.orderNumber}`,
        createdAt: serverTimestamp(),
      });
    }
  }

  appendAuditToBatch(batch, {
    category: 'status',
    action: 'order_packed',
    entityType: 'order',
    entityId: order.id,
    entityLabel: order.orderNumber,
    summary: `Paketoi porosinë ${order.orderNumber} (${items.length} artikuj)`,
    metadata: `Gjurmim: ${trackingNumber} · ${selectedMaterial ? selectedMaterial.name : boxType} · ${totalWeightKg} kg`,
  });

  try {
    await batch.commit();
    return { trackingNumber, packagingCost };
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `orders/${order.id}`);
  }
}

export async function deleteOrder(orderId: string): Promise<void> {
  requireUid();
  try {
    await deleteDoc(doc(db, 'orders', orderId));
    void logAuditEvent({
      category: 'status',
      action: 'order_deleted',
      entityType: 'order',
      entityId: orderId,
      entityLabel: orderId,
      summary: `Fshiu porosinë (${orderId})`,
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, `orders/${orderId}`);
  }
}

// === Shipping & Courier Manifests ===
export async function handoverOrdersToCourier(
  orders: Order[],
  courier: string,
  driverName: string,
  notes: string
): Promise<CourierManifest> {
  const uid = requireUid();
  const manifestId = makeId('mnf');
  const manifestNumber = `MAN-${new Date().toISOString().slice(2, 10).replace(/-/g, '')}-${Math.floor(
    100 + Math.random() * 899
  )}`;
  const totalWeightKg = Number(orders.reduce((s, o) => s + o.totalWeightKg, 0).toFixed(3));
  const totalCod = Number(orders.reduce((s, o) => s + o.codAmount, 0).toFixed(2));

  const batch = writeBatch(db);
  batch.set(doc(db, 'manifests', manifestId), {
    ownerId: uid,
    manifestNumber,
    courier: clampStr(courier, 80),
    driverName: clampStr(driverName, 120),
    orderCount: orders.length,
    totalWeightKg,
    totalCod,
    notes: clampStr(notes, 300),
    createdAt: serverTimestamp(),
  });

  for (const ord of orders) {
    batch.update(doc(db, 'orders', ord.id), {
      status: 'shipped',
      manifestId,
      courier: clampStr(courier || ord.courier, 80),
      trackingNumber: ord.trackingNumber || generateTrackingNumber(courier || ord.courier),
      shippedAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  }

  appendAuditToBatch(batch, {
    category: 'shipping',
    action: 'manifest_handover',
    entityType: 'manifest',
    entityId: manifestId,
    entityLabel: manifestNumber,
    summary: `Dorëzoi ${orders.length} pako te ${courier}`,
    metadata: `Shoferi: ${driverName} · ${totalWeightKg} kg · COD: €${totalCod}`,
  });

  try {
    await batch.commit();
    return {
      id: manifestId,
      ownerId: uid,
      manifestNumber,
      courier,
      driverName,
      orderCount: orders.length,
      totalWeightKg,
      totalCod,
      notes,
      createdAt: null,
    };
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `manifests/${manifestId}`);
  }
}

export async function fetchManifests(): Promise<CourierManifest[]> {
  const uid = requireUid();
  try {
    const snap = await getDocs(
      query(collection(db, 'manifests'), where('ownerId', '==', uid), limit(50))
    );
    return snap.docs
      .map((d) => ({ id: d.id, ...(d.data() as Omit<CourierManifest, 'id'>) }))
      .sort((a, b) => (b.createdAt?.toMillis?.() ?? 0) - (a.createdAt?.toMillis?.() ?? 0));
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, 'manifests');
  }
}

// === Invoices ===
export interface CreateInvoiceInput {
  clientId: string;
  clientName: string;
  periodLabel: string;
  orderCount: number;
  extraItemsCount: number;
  storageUnits: number;
  basePackTotal: number;
  extraItemTotal: number;
  packagingTotal: number;
  storageTotal: number;
  vatPercent?: number;
  notes?: string;
}

export async function createInvoice(input: CreateInvoiceInput): Promise<string> {
  const uid = requireUid();
  const id = makeId('inv');
  const subtotal = Number(
    (input.basePackTotal + input.extraItemTotal + input.packagingTotal + input.storageTotal).toFixed(2)
  );
  const vatRate =
    typeof input.vatPercent === 'number' && Number.isFinite(input.vatPercent)
      ? Math.max(0, Math.min(100, input.vatPercent))
      : 20;
  const vatAmount = Number(((subtotal * vatRate) / 100).toFixed(2));
  const totalAmount = Number((subtotal + vatAmount).toFixed(2));
  const invoiceNumber = `FAT-${new Date().getFullYear()}-${Math.floor(1000 + Math.random() * 9000)}`;

  try {
    await setDoc(doc(db, 'invoices', id), {
      ownerId: uid,
      clientId: input.clientId,
      clientName: clampStr(input.clientName, FIELD_LIMITS.name),
      invoiceNumber,
      periodLabel: clampStr(input.periodLabel, 80),
      orderCount: input.orderCount,
      extraItemsCount: input.extraItemsCount,
      storageUnits: input.storageUnits,
      basePackTotal: Number(input.basePackTotal.toFixed(2)),
      extraItemTotal: Number(input.extraItemTotal.toFixed(2)),
      packagingTotal: Number(input.packagingTotal.toFixed(2)),
      storageTotal: Number(input.storageTotal.toFixed(2)),
      subtotal,
      vatAmount,
      totalAmount,
      status: 'draft' as InvoiceStatus,
      notes: clampStr(input.notes, 400),
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    void logAuditEvent({
      category: 'billing',
      action: 'invoice_created',
      entityType: 'invoice',
      entityId: id,
      entityLabel: invoiceNumber,
      summary: `Gjeneroi faturën ${invoiceNumber} për "${input.clientName}"`,
      metadata: `Totali: €${totalAmount} (${input.periodLabel})`,
    });
    return id;
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `invoices/${id}`);
  }
}

export async function updateInvoiceStatus(id: string, status: InvoiceStatus): Promise<void> {
  requireUid();
  try {
    await updateDoc(doc(db, 'invoices', id), {
      status,
      updatedAt: serverTimestamp(),
    });
    void logAuditEvent({
      category: 'billing',
      action: 'invoice_status_updated',
      entityType: 'invoice',
      entityId: id,
      entityLabel: id,
      summary: `Ndryshoi statusin e faturës në "${status}"`,
      metadata: `status → ${status}`,
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `invoices/${id}`);
  }
}

export async function deleteInvoice(id: string): Promise<void> {
  requireUid();
  try {
    await deleteDoc(doc(db, 'invoices', id));
    void logAuditEvent({
      category: 'billing',
      action: 'invoice_deleted',
      entityType: 'invoice',
      entityId: id,
      entityLabel: id,
      summary: `Fshiu faturën (${id})`,
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, `invoices/${id}`);
  }
}

// === Packaging Materials CRUD (Admin-managed) ===
export interface MaterialInput {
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
}

export async function createMaterial(input: MaterialInput): Promise<string> {
  const uid = requireUid();
  const id = makeId('mat');
  const barcode = clampStr(input.barcode, FIELD_LIMITS.barcode) || generateEanBarcode();
  const payload = {
    ownerId: uid,
    name: clampStr(input.name, FIELD_LIMITS.name),
    sku: clampStr(input.sku, FIELD_LIMITS.sku).toUpperCase(),
    barcode,
    category: input.category,
    unit: input.unit,
    dimensions: clampStr(input.dimensions, 60),
    stockQty: Math.round(clampNum(input.stockQty, 0, 1000000)),
    lowStockThreshold: Math.round(clampNum(input.lowStockThreshold, 0, 100000)),
    unitCost: clampNum(input.unitCost, 0, 10000),
    supplier: clampStr(input.supplier, FIELD_LIMITS.name),
    active: Boolean(input.active),
    notes: clampStr(input.notes, FIELD_LIMITS.notes),
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };
  try {
    await setDoc(doc(db, 'materials', id), payload);
    void logAuditEvent({
      category: 'material',
      action: 'material_created',
      entityType: 'material',
      entityId: id,
      entityLabel: payload.barcode,
      summary: `Shtoi materialin "${payload.name}"`,
      metadata: `Stok: ${payload.stockQty} ${payload.unit} · Barkod: ${payload.barcode}`,
    });
    return id;
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `materials/${id}`);
  }
}

export async function updateMaterial(id: string, input: MaterialInput): Promise<void> {
  requireUid();
  const payload = {
    name: clampStr(input.name, FIELD_LIMITS.name),
    sku: clampStr(input.sku, FIELD_LIMITS.sku).toUpperCase(),
    barcode: clampStr(input.barcode, FIELD_LIMITS.barcode),
    category: input.category,
    unit: input.unit,
    dimensions: clampStr(input.dimensions, 60),
    stockQty: Math.round(clampNum(input.stockQty, 0, 1000000)),
    lowStockThreshold: Math.round(clampNum(input.lowStockThreshold, 0, 100000)),
    unitCost: clampNum(input.unitCost, 0, 10000),
    supplier: clampStr(input.supplier, FIELD_LIMITS.name),
    active: Boolean(input.active),
    notes: clampStr(input.notes, FIELD_LIMITS.notes),
    updatedAt: serverTimestamp(),
  };
  try {
    await updateDoc(doc(db, 'materials', id), payload);
    void logAuditEvent({
      category: 'material',
      action: 'material_updated',
      entityType: 'material',
      entityId: id,
      entityLabel: payload.barcode || payload.name,
      summary: `Përditësoi materialin "${payload.name}"`,
      metadata: `Stok: ${payload.stockQty} ${payload.unit}`,
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `materials/${id}`);
  }
}

export async function adjustMaterialStock(
  material: PackagingMaterial,
  mode: 'add' | 'use' | 'set',
  qty: number
): Promise<void> {
  requireUid();
  const cleanQty = Math.max(0, Math.round(Number.isFinite(qty) ? qty : 0));
  const nextQty =
    mode === 'add'
      ? Math.min(1000000, material.stockQty + cleanQty)
      : mode === 'use'
      ? Math.max(0, material.stockQty - cleanQty)
      : Math.min(1000000, cleanQty);
  try {
    await updateDoc(doc(db, 'materials', material.id), {
      stockQty: nextQty,
      updatedAt: serverTimestamp(),
    });
    void logAuditEvent({
      category: 'material',
      action: `material_stock_${mode}`,
      entityType: 'material',
      entityId: material.id,
      entityLabel: material.barcode || material.name,
      summary: `Rregulloi stokun e materialit "${material.name}"`,
      metadata: `${material.stockQty} → ${nextQty} ${material.unit}`,
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `materials/${material.id}`);
  }
}

export async function deleteMaterial(id: string): Promise<void> {
  requireUid();
  try {
    await deleteDoc(doc(db, 'materials', id));
    void logAuditEvent({
      category: 'material',
      action: 'material_deleted',
      entityType: 'material',
      entityId: id,
      entityLabel: id,
      summary: `Fshiu materialin (${id})`,
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, `materials/${id}`);
  }
}

// === Explicit One-Click Sample Data Seeder (Never called on mount!) ===
export async function loadSampleWorkspaceData(): Promise<void> {
  const uid = requireUid();
  const batch = writeBatch(db);

  const clients: (Omit<ClientBusiness, 'id' | 'createdAt' | 'updatedAt'> & { id: string })[] = [
    {
      id: makeId('cl'),
      ownerId: uid,
      name: 'Bukuria Natyrale',
      contactPerson: 'Elira Hoxha',
      email: 'info@bukurianatyrale.al',
      phone: '+355 69 245 8112',
      address: 'Rr. Myslym Shyri, Tiranë',
      channels: ['Shopify', 'Instagram'],
      defaultCourier: 'Albanian Courier',
      basePackFee: 1.8,
      extraItemFee: 0.35,
      storageFeePerUnit: 0.08,
      boxFeeSmall: 0.45,
      boxFeeMedium: 0.7,
      boxFeeLarge: 1.15,
      active: true,
      notes: 'Produkte kozmetike — paketim me letër mbrojtëse.',
    },
    {
      id: makeId('cl'),
      ownerId: uid,
      name: 'Moda Prishtina',
      contactPerson: 'Ardit Krasniqi',
      email: 'porosi@modaprishtina.com',
      phone: '+383 44 512 900',
      address: 'Bulevardi Nënë Tereza, Prishtinë',
      channels: ['WooCommerce', 'Instagram', 'TikTok Shop'],
      defaultCourier: 'Posta Shqiptare',
      basePackFee: 1.6,
      extraItemFee: 0.3,
      storageFeePerUnit: 0.06,
      boxFeeSmall: 0.4,
      boxFeeMedium: 0.65,
      boxFeeLarge: 1.0,
      active: true,
      notes: 'Veshje dhe aksesorë — preferohet zarf ose kuti S/M.',
    },
    {
      id: makeId('cl'),
      ownerId: uid,
      name: 'TeknoShqip',
      contactPerson: 'Blerim Deda',
      email: 'sales@teknoshqip.al',
      phone: '+355 68 890 3421',
      address: 'Rr. e Kavajës, Tiranë',
      channels: ['Shopify', 'WooCommerce'],
      defaultCourier: 'DHL Express',
      basePackFee: 2.2,
      extraItemFee: 0.45,
      storageFeePerUnit: 0.12,
      boxFeeSmall: 0.55,
      boxFeeMedium: 0.85,
      boxFeeLarge: 1.4,
      active: true,
      notes: 'Elektronikë e vogël — kujdes i shtuar në paketim.',
    },
  ];

  for (const c of clients) {
    const { id, ...data } = c;
    batch.set(doc(db, 'clients', id), {
      ...data,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  }

  const prods: (Omit<Product, 'id' | 'createdAt' | 'updatedAt'> & { id: string })[] = [
    {
      id: makeId('pr'),
      ownerId: uid,
      clientId: clients[0].id,
      clientName: clients[0].name,
      sku: 'BN-SER-001',
      barcode: '5301002003011',
      name: 'Serum Vitamina C 30ml',
      category: 'Kozmetikë',
      location: 'A-01-01',
      stockQty: 64,
      lowStockThreshold: 15,
      weightKg: 0.14,
      unitPrice: 24.5,
      active: true,
    },
    {
      id: makeId('pr'),
      ownerId: uid,
      clientId: clients[0].id,
      clientName: clients[0].name,
      sku: 'BN-KRM-002',
      barcode: '5301002003028',
      name: 'Krem Hidratues Fytyre 50ml',
      category: 'Kozmetikë',
      location: 'A-01-02',
      stockQty: 9,
      lowStockThreshold: 12,
      weightKg: 0.18,
      unitPrice: 19.0,
      active: true,
    },
    {
      id: makeId('pr'),
      ownerId: uid,
      clientId: clients[1].id,
      clientName: clients[1].name,
      sku: 'MP-KMZ-M10',
      barcode: '5302004001014',
      name: 'Këmishë Liri e Bardhë (M)',
      category: 'Veshje',
      location: 'B-02-01',
      stockQty: 42,
      lowStockThreshold: 10,
      weightKg: 0.28,
      unitPrice: 38.0,
      active: true,
    },
    {
      id: makeId('pr'),
      ownerId: uid,
      clientId: clients[1].id,
      clientName: clients[1].name,
      sku: 'MP-CNT-014',
      barcode: '5302004001021',
      name: 'Çantë Lëkure Minimaliste',
      category: 'Aksesorë',
      location: 'B-03-04',
      stockQty: 18,
      lowStockThreshold: 6,
      weightKg: 0.48,
      unitPrice: 54.0,
      active: true,
    },
    {
      id: makeId('pr'),
      ownerId: uid,
      clientId: clients[2].id,
      clientName: clients[2].name,
      sku: 'TS-KUF-PRO',
      barcode: '5303006005012',
      name: 'Kufje Wireless Studio Pro',
      category: 'Elektronikë',
      location: 'C-01-03',
      stockQty: 26,
      lowStockThreshold: 8,
      weightKg: 0.34,
      unitPrice: 69.0,
      active: true,
    },
    {
      id: makeId('pr'),
      ownerId: uid,
      clientId: clients[2].id,
      clientName: clients[2].name,
      sku: 'TS-KAR-65W',
      barcode: '5303006005029',
      name: 'Karikues USB-C 65W GaN',
      category: 'Elektronikë',
      location: 'C-01-04',
      stockQty: 6,
      lowStockThreshold: 10,
      weightKg: 0.16,
      unitPrice: 32.0,
      active: true,
    },
  ];

  for (const p of prods) {
    const { id, ...data } = p;
    batch.set(doc(db, 'products', id), {
      ...data,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  }

  const ordDefs = [
    {
      client: clients[0],
      orderNumber: 'SHP-4021',
      channel: 'Shopify' as OrderChannel,
      customerName: 'Gentiana Rama',
      customerPhone: '+355 69 441 2210',
      shippingAddress: 'Rr. Brigada VIII, Pallati 14',
      city: 'Tiranë',
      codAmount: 68.0,
      status: 'new' as OrderStatus,
      lines: [
        { p: prods[0], qty: 2 },
        { p: prods[1], qty: 1 },
      ],
    },
    {
      client: clients[1],
      orderNumber: 'IG-1187',
      channel: 'Instagram' as OrderChannel,
      customerName: 'Erjon Berisha',
      customerPhone: '+383 49 321 778',
      shippingAddress: 'Rr. Agim Ramadani 45',
      city: 'Prishtinë',
      codAmount: 54.0,
      status: 'picking_done' as OrderStatus,
      lines: [{ p: prods[3], qty: 1 }],
    },
    {
      client: clients[2],
      orderNumber: 'WOO-8842',
      channel: 'WooCommerce' as OrderChannel,
      customerName: 'Ledia Çela',
      customerPhone: '+355 67 219 0045',
      shippingAddress: 'Lagjja 4, Rr. Taulantia 22',
      city: 'Durrës',
      codAmount: 101.0,
      status: 'ready_to_ship' as OrderStatus,
      boxType: 'medium' as BoxType,
      trackingNumber: 'DHL89341207',
      lines: [
        { p: prods[4], qty: 1 },
        { p: prods[5], qty: 1 },
      ],
    },
  ];

  for (const od of ordDefs) {
    const orderId = makeId('ord');
    const totalUnits = od.lines.reduce((s, l) => s + l.qty, 0);
    const extraFee = Number((Math.max(0, totalUnits - 1) * od.client.extraItemFee).toFixed(2));
    const packagingCost = od.boxType ? boxFeeForClient(od.client as ClientBusiness, od.boxType) : 0;
    const totalPackFee = Number((od.client.basePackFee + extraFee + packagingCost).toFixed(2));
    const totalWeightKg = Number(
      od.lines.reduce((s, l) => s + l.p.weightKg * l.qty, 0).toFixed(3)
    );

    batch.set(doc(db, 'orders', orderId), {
      ownerId: uid,
      clientId: od.client.id,
      clientName: od.client.name,
      orderNumber: od.orderNumber,
      externalRef: od.orderNumber,
      channel: od.channel,
      customerName: od.customerName,
      customerPhone: od.customerPhone,
      customerEmail: '',
      shippingAddress: od.shippingAddress,
      city: od.city,
      courier: od.client.defaultCourier,
      trackingNumber: od.trackingNumber || '',
      codAmount: od.codAmount,
      status: od.status,
      boxType: od.boxType || '',
      packagingCost,
      basePackFee: od.client.basePackFee,
      extraItemFee: extraFee,
      totalPackFee,
      totalWeightKg,
      itemCount: od.lines.length,
      totalUnits,
      itemsSummary: od.lines.map((l) => `${l.qty}× ${l.p.name}`).join(', '),
      notes: '',
      ...(od.status === 'picking_done' || od.status === 'ready_to_ship'
        ? { pickedAt: serverTimestamp() }
        : {}),
      ...(od.status === 'ready_to_ship' ? { packedAt: serverTimestamp() } : {}),
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });

    for (const l of od.lines) {
      batch.set(doc(db, 'orders', orderId, 'items', makeId('itm')), {
        ownerId: uid,
        productId: l.p.id,
        sku: l.p.sku,
        barcode: l.p.barcode,
        name: l.p.name,
        location: l.p.location,
        quantity: l.qty,
        pickedQty: od.status === 'new' ? 0 : l.qty,
        scannedQty: od.status === 'ready_to_ship' ? l.qty : 0,
        weightKg: l.p.weightKg,
        unitPrice: l.p.unitPrice,
      });
    }
  }

  try {
    await batch.commit();
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, 'sample_seed');
  }
}

export async function generateChannelOrdersBatch(
  client: ClientBusiness,
  channel: OrderChannel,
  products: Product[],
  count: number
): Promise<number> {
  const clientProds = products.filter((p) => p.clientId === client.id && p.active);
  if (clientProds.length === 0) {
    throw new Error('Ky klient nuk ka produkte aktive në magazinë.');
  }

  const names = [
    'Alba Kastrati',
    'Dritan Gashi',
    'Fiona Sulaj',
    'Endri Leka',
    'Mirela Hysa',
    'Krenar Morina',
    'Bora Shehu',
    'Besnik Shala',
  ];
  const cities = ['Tiranë', 'Prishtinë', 'Durrës', 'Shkodër', 'Vlorë', 'Pejë', 'Elbasan', 'Fier'];
  const streets = [
    'Rr. Dëshmorët e Kombit 18',
    'Lagjja Qendër, Pallati 7',
    'Rr. Barrikadave 42',
    'Bulevardi Bill Clinton 11',
    'Rr. Skënderbeu 9',
  ];
  const prefix =
    channel === 'Shopify'
      ? 'SHP'
      : channel === 'WooCommerce'
      ? 'WOO'
      : channel === 'Instagram'
      ? 'IG'
      : channel === 'TikTok Shop'
      ? 'TT'
      : channel === 'Facebook'
      ? 'FB'
      : 'MAN';

  for (let i = 0; i < count; i++) {
    const pickedProd = clientProds[Math.floor(Math.random() * clientProds.length)];
    const qty = Math.random() > 0.6 ? 2 : 1;
    const secondProd =
      clientProds.length > 1 && Math.random() > 0.55
        ? clientProds.find((p) => p.id !== pickedProd.id)
        : undefined;
    const items: CreateOrderItemInput[] = [{ product: pickedProd, quantity: qty }];
    if (secondProd) items.push({ product: secondProd, quantity: 1 });

    const cod = Number(
      items.reduce((sum, line) => sum + line.product.unitPrice * line.quantity, 0).toFixed(2)
    );
    const num = `${prefix}-${Math.floor(1000 + Math.random() * 8999)}`;
    await createOrderWithItems({
      client,
      orderNumber: num,
      externalRef: num,
      channel,
      customerName: names[Math.floor(Math.random() * names.length)],
      customerPhone: `+355 69 ${Math.floor(100 + Math.random() * 899)} ${Math.floor(
        1000 + Math.random() * 8999
      )}`,
      shippingAddress: streets[Math.floor(Math.random() * streets.length)],
      city: cities[Math.floor(Math.random() * cities.length)],
      courier: client.defaultCourier,
      codAmount: cod,
      notes: `Importuar automatikisht nga ${channel}`,
      items,
    });
  }
  return count;
}

// === Structured Warehouse Locations CRUD (Zone / Aisle / Rack / Shelf / Bin) ===
export interface WarehouseLocationInput {
  zone: string;
  aisle?: string;
  rack: string;
  shelf: string;
  bin: string;
  type: WarehouseLocationType;
  capacity?: number;
  notes?: string;
  active: boolean;
}

export async function createWarehouseLocation(input: WarehouseLocationInput): Promise<string> {
  const uid = requireUid();
  const id = makeId('loc');
  const code = formatLocationCode(input);
  const payload = {
    ownerId: uid,
    code,
    zone: clampStr(input.zone, 24).toUpperCase(),
    aisle: clampStr(input.aisle, 24).toUpperCase(),
    rack: clampStr(input.rack, 24).toUpperCase(),
    shelf: clampStr(input.shelf, 24).toUpperCase(),
    bin: clampStr(input.bin, 24).toUpperCase(),
    type: input.type,
    capacity: Math.round(clampNum(input.capacity ?? 0, 0, 1000000)),
    notes: clampStr(input.notes, 300),
    active: Boolean(input.active),
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };
  try {
    await setDoc(doc(db, 'warehouseLocations', id), payload);
    void logAuditEvent({
      category: 'inventory',
      action: 'location_created',
      entityType: 'product',
      entityId: id,
      entityLabel: code,
      summary: `Shtoi lokacionin ${code}`,
      metadata: `Zona: ${payload.zone} · Rafti: ${payload.rack} · Shelf: ${payload.shelf} · Bin: ${payload.bin}`,
    });
    return id;
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `warehouseLocations/${id}`);
  }
}

export async function updateWarehouseLocation(
  id: string,
  input: WarehouseLocationInput
): Promise<void> {
  requireUid();
  const code = formatLocationCode(input);
  const payload = {
    code,
    zone: clampStr(input.zone, 24).toUpperCase(),
    aisle: clampStr(input.aisle, 24).toUpperCase(),
    rack: clampStr(input.rack, 24).toUpperCase(),
    shelf: clampStr(input.shelf, 24).toUpperCase(),
    bin: clampStr(input.bin, 24).toUpperCase(),
    type: input.type,
    capacity: Math.round(clampNum(input.capacity ?? 0, 0, 1000000)),
    notes: clampStr(input.notes, 300),
    active: Boolean(input.active),
    updatedAt: serverTimestamp(),
  };
  try {
    await updateDoc(doc(db, 'warehouseLocations', id), payload);
    void logAuditEvent({
      category: 'inventory',
      action: 'location_updated',
      entityType: 'product',
      entityId: id,
      entityLabel: code,
      summary: `Përditësoi lokacionin ${code}`,
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `warehouseLocations/${id}`);
  }
}

export async function deleteWarehouseLocation(id: string, code?: string): Promise<void> {
  requireUid();
  try {
    await deleteDoc(doc(db, 'warehouseLocations', id));
    void logAuditEvent({
      category: 'inventory',
      action: 'location_deleted',
      entityType: 'product',
      entityId: id,
      entityLabel: code || id,
      summary: `Fshiu lokacionin ${code || id}`,
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, `warehouseLocations/${id}`);
  }
}

// === Dynamic Couriers CRUD ===
export interface CourierInput {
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
}

export async function createCourier(input: CourierInput): Promise<string> {
  const uid = requireUid();
  const id = makeId('cur');
  const payload = {
    ownerId: uid,
    name: clampStr(input.name, 80),
    code: clampStr(input.code, 16).toUpperCase(),
    country: input.country,
    apiBaseUrl: clampStr(input.apiBaseUrl, 300),
    apiCreateOrderPath: clampStr(input.apiCreateOrderPath, 200),
    authType: input.authType,
    authHeaderName: clampStr(input.authHeaderName, 64),
    trackingFieldPath: clampStr(input.trackingFieldPath, 120),
    baseRateEur: clampNum(input.baseRateEur, 0, 1000),
    perExtraKgEur: clampNum(input.perExtraKgEur, 0, 1000),
    minDays: Math.round(clampNum(input.minDays, 0, 60)),
    maxDays: Math.round(clampNum(input.maxDays, 0, 90)),
    active: Boolean(input.active),
    notes: clampStr(input.notes, 400),
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };
  try {
    await setDoc(doc(db, 'couriers', id), payload);
    void logAuditEvent({
      category: 'shipping',
      action: 'courier_created',
      entityType: 'manifest',
      entityId: id,
      entityLabel: payload.name,
      summary: `Shtoi korrierin "${payload.name}" (${payload.country})`,
    });
    return id;
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `couriers/${id}`);
  }
}

export async function updateCourier(id: string, input: CourierInput): Promise<void> {
  requireUid();
  const payload = {
    name: clampStr(input.name, 80),
    code: clampStr(input.code, 16).toUpperCase(),
    country: input.country,
    apiBaseUrl: clampStr(input.apiBaseUrl, 300),
    apiCreateOrderPath: clampStr(input.apiCreateOrderPath, 200),
    authType: input.authType,
    authHeaderName: clampStr(input.authHeaderName, 64),
    trackingFieldPath: clampStr(input.trackingFieldPath, 120),
    baseRateEur: clampNum(input.baseRateEur, 0, 1000),
    perExtraKgEur: clampNum(input.perExtraKgEur, 0, 1000),
    minDays: Math.round(clampNum(input.minDays, 0, 60)),
    maxDays: Math.round(clampNum(input.maxDays, 0, 90)),
    active: Boolean(input.active),
    notes: clampStr(input.notes, 400),
    updatedAt: serverTimestamp(),
  };
  try {
    await updateDoc(doc(db, 'couriers', id), payload);
    void logAuditEvent({
      category: 'shipping',
      action: 'courier_updated',
      entityType: 'manifest',
      entityId: id,
      entityLabel: payload.name,
      summary: `Përditësoi korrierin "${payload.name}"`,
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `couriers/${id}`);
  }
}

export async function deleteCourier(id: string, name?: string): Promise<void> {
  requireUid();
  try {
    await deleteDoc(doc(db, 'couriers', id));
    void logAuditEvent({
      category: 'shipping',
      action: 'courier_deleted',
      entityType: 'manifest',
      entityId: id,
      entityLabel: name || id,
      summary: `Fshiu korrierin "${name || id}"`,
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, `couriers/${id}`);
  }
}

export async function seedMacedoniaCouriers(existingCouriers: CourierConfig[]): Promise<number> {
  const uid = requireUid();
  const existingNames = new Set(existingCouriers.map((c) => c.name.trim().toLowerCase()));
  const batch = writeBatch(db);
  let added = 0;

  for (const preset of NORTH_MACEDONIA_COURIER_PRESETS) {
    if (existingNames.has(preset.name.toLowerCase())) continue;
    const id = makeId('cur');
    batch.set(doc(db, 'couriers', id), {
      ownerId: uid,
      name: preset.name,
      code: preset.code,
      country: preset.country,
      apiBaseUrl: '',
      apiCreateOrderPath: preset.apiCreateOrderPath,
      authType: preset.authType,
      authHeaderName: '',
      trackingFieldPath: preset.trackingFieldPath,
      baseRateEur: preset.baseRateEur,
      perExtraKgEur: preset.perExtraKgEur,
      minDays: preset.minDays,
      maxDays: preset.maxDays,
      active: true,
      notes: preset.notes,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    added++;
  }

  if (added === 0) return 0;

  appendAuditToBatch(batch, {
    category: 'shipping',
    action: 'couriers_seeded_mk',
    entityType: 'manifest',
    entityLabel: 'MK Couriers',
    summary: `Shtoi ${added} korrierë standardë për Maqedoninë e Veriut`,
  });

  try {
    await batch.commit();
    return added;
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, 'couriers');
  }
}

// === Business ↔ Courier API Token Connections ===
export interface CourierConnectionInput {
  id?: string;
  clientId: string;
  clientName: string;
  courierId: string;
  courierName: string;
  apiToken: string;
  accountCode?: string;
  autoSyncOrders: boolean;
  active: boolean;
}

export async function saveCourierConnection(input: CourierConnectionInput): Promise<string> {
  const uid = requireUid();
  const id = input.id || makeId('ccn');
  const token = clampStr(input.apiToken, 500);
  if (!token) throw new Error('API Token është i detyrueshëm.');

  try {
    if (input.id) {
      await updateDoc(doc(db, 'courierConnections', id), {
        clientName: clampStr(input.clientName, FIELD_LIMITS.name),
        courierId: input.courierId,
        courierName: clampStr(input.courierName, 80),
        apiToken: token,
        accountCode: clampStr(input.accountCode, 120),
        autoSyncOrders: Boolean(input.autoSyncOrders),
        active: Boolean(input.active),
        updatedAt: serverTimestamp(),
      });
    } else {
      await setDoc(doc(db, 'courierConnections', id), {
        ownerId: uid,
        clientId: input.clientId,
        clientName: clampStr(input.clientName, FIELD_LIMITS.name),
        courierId: input.courierId,
        courierName: clampStr(input.courierName, 80),
        apiToken: token,
        accountCode: clampStr(input.accountCode, 120),
        autoSyncOrders: Boolean(input.autoSyncOrders),
        active: Boolean(input.active),
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
    // Never write the raw token into audit logs
    void logAuditEvent({
      category: 'shipping',
      action: input.id ? 'courier_connection_updated' : 'courier_connection_created',
      entityType: 'client',
      entityId: input.clientId,
      entityLabel: `${input.clientName} ↔ ${input.courierName}`,
      summary: `Ruajti lidhjen API me kargo "${input.courierName}" për biznesin "${input.clientName}"`,
      metadata: `autoSync: ${input.autoSyncOrders ? 'po' : 'jo'}`,
    });
    return id;
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `courierConnections/${id}`);
  }
}

export async function deleteCourierConnection(
  id: string,
  label?: string
): Promise<void> {
  requireUid();
  try {
    await deleteDoc(doc(db, 'courierConnections', id));
    void logAuditEvent({
      category: 'shipping',
      action: 'courier_connection_deleted',
      entityType: 'client',
      entityId: id,
      entityLabel: label || id,
      summary: `Fshiu lidhjen API me kargo (${label || id})`,
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, `courierConnections/${id}`);
  }
}

// === Courier API Proxy Calls (Auto-register order & match barcode) ===
export async function testCourierConnectionApi(
  courier: CourierConfig,
  apiToken: string
): Promise<{ ok: boolean; status?: number; authRejected?: boolean; error?: string }> {
  const res = await fetch('/api/courier/test', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      apiBaseUrl: courier.apiBaseUrl || '',
      authType: courier.authType,
      authHeaderName: courier.authHeaderName || '',
      apiToken,
    }),
  });
  const data = (await res.json()) as {
    ok: boolean;
    status?: number;
    authRejected?: boolean;
    error?: string;
  };
  return data;
}

export interface SyncOrderResult {
  ok: boolean;
  trackingNumber?: string;
  externalId?: string;
  error?: string;
}

export async function syncOrderWithCourier(
  order: Pick<
    Order,
    | 'id'
    | 'orderNumber'
    | 'externalRef'
    | 'customerName'
    | 'customerPhone'
    | 'customerEmail'
    | 'shippingAddress'
    | 'city'
    | 'totalWeightKg'
    | 'totalUnits'
    | 'itemsSummary'
    | 'codAmount'
    | 'notes'
    | 'trackingNumber'
    | 'courier'
  >,
  courier: CourierConfig,
  connection: CourierConnection
): Promise<SyncOrderResult> {
  requireUid();
  const proposedBarcode =
    order.trackingNumber || generateTrackingNumber(courier.name, courier.code);

  if (!courier.apiBaseUrl?.trim()) {
    const msg = `Korrieri "${courier.name}" nuk ka URL të API-së të konfiguruar.`;
    await updateDoc(doc(db, 'orders', order.id), {
      courierId: courier.id,
      courierSyncStatus: 'failed',
      courierSyncError: clampStr(msg, 300),
      updatedAt: serverTimestamp(),
    });
    return { ok: false, error: msg };
  }

  try {
    const res = await fetch('/api/courier/register', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        courier: {
          name: courier.name,
          code: courier.code,
          country: courier.country,
          apiBaseUrl: courier.apiBaseUrl,
          apiCreateOrderPath: courier.apiCreateOrderPath || '',
          authType: courier.authType,
          authHeaderName: courier.authHeaderName || '',
          trackingFieldPath: courier.trackingFieldPath || '',
        },
        connection: {
          apiToken: connection.apiToken,
          accountCode: connection.accountCode || '',
        },
        order: {
          orderNumber: order.orderNumber,
          externalRef: order.externalRef || order.orderNumber,
          trackingNumber: proposedBarcode,
          customerName: order.customerName,
          customerPhone: order.customerPhone,
          customerEmail: order.customerEmail || '',
          shippingAddress: order.shippingAddress,
          city: order.city,
          totalWeightKg: order.totalWeightKg,
          totalUnits: order.totalUnits,
          itemsSummary: order.itemsSummary,
          codAmount: order.codAmount,
          notes: order.notes || '',
        },
      }),
    });

    const data = (await res.json()) as {
      ok: boolean;
      trackingNumber?: string;
      externalId?: string;
      error?: string;
    };

    if (!res.ok || !data.ok) {
      const errMsg = clampStr(data.error || 'Regjistrimi te kargoja dështoi.', 300);
      await updateDoc(doc(db, 'orders', order.id), {
        courierId: courier.id,
        courier: clampStr(courier.name, 80),
        trackingNumber: proposedBarcode,
        courierSyncStatus: 'failed',
        courierSyncError: errMsg,
        updatedAt: serverTimestamp(),
      });
      void logAuditEvent({
        category: 'shipping',
        action: 'courier_sync_failed',
        entityType: 'order',
        entityId: order.id,
        entityLabel: order.orderNumber,
        summary: `Sinkronizimi me kargo "${courier.name}" dështoi për ${order.orderNumber}`,
        metadata: errMsg,
      });
      return { ok: false, error: errMsg };
    }

    const matchedBarcode = clampStr(data.trackingNumber || proposedBarcode, 80);
    const externalId = clampStr(data.externalId || order.orderNumber, 120);

    const batch = writeBatch(db);
    batch.update(doc(db, 'orders', order.id), {
      courierId: courier.id,
      courier: clampStr(courier.name, 80),
      trackingNumber: matchedBarcode,
      courierExternalId: externalId,
      courierSyncStatus: 'synced',
      courierSyncError: '',
      courierSyncedAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    batch.update(doc(db, 'courierConnections', connection.id), {
      lastSyncedAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    appendAuditToBatch(batch, {
      category: 'shipping',
      action: 'courier_order_synced',
      entityType: 'order',
      entityId: order.id,
      entityLabel: order.orderNumber,
      summary: `Regjistroi porosinë ${order.orderNumber} te kargo "${courier.name}"`,
      metadata: `Barkod i përputhur: ${matchedBarcode} · ID: ${externalId}`,
    });
    await batch.commit();

    return { ok: true, trackingNumber: matchedBarcode, externalId };
  } catch (err) {
    const errMsg = clampStr(
      err instanceof Error ? err.message : 'Nuk u arrit lidhja me serverin e kargos.',
      300
    );
    await updateDoc(doc(db, 'orders', order.id), {
      courierId: courier.id,
      courier: clampStr(courier.name, 80),
      trackingNumber: proposedBarcode,
      courierSyncStatus: 'failed',
      courierSyncError: errMsg,
      updatedAt: serverTimestamp(),
    }).catch(() => {});
    return { ok: false, error: errMsg };
  }
}

export async function autoSyncOrderIfConnected(
  orderId: string,
  orderInput: CreateOrderInput,
  couriers: CourierConfig[],
  connections: CourierConnection[]
): Promise<SyncOrderResult | null> {
  const courierName = (orderInput.courier || orderInput.client.defaultCourier || '').trim();
  const courier = couriers.find(
    (c) => c.active && c.name.toLowerCase() === courierName.toLowerCase()
  );
  if (!courier || !courier.apiBaseUrl?.trim()) return null;

  const conn = connections.find(
    (cn) =>
      cn.active &&
      cn.autoSyncOrders &&
      cn.clientId === orderInput.client.id &&
      cn.courierId === courier.id
  );
  if (!conn) return null;

  const totalUnits = orderInput.items.reduce((acc, i) => acc + Math.max(1, Math.round(i.quantity)), 0);
  const totalWeightKg = Number(
    orderInput.items
      .reduce((acc, i) => acc + i.product.weightKg * Math.max(1, Math.round(i.quantity)), 0)
      .toFixed(3)
  );
  const itemsSummary = clampStr(
    orderInput.items.map((i) => `${Math.max(1, Math.round(i.quantity))}× ${i.product.name}`).join(', '),
    FIELD_LIMITS.summary
  );

  return syncOrderWithCourier(
    {
      id: orderId,
      orderNumber: orderInput.orderNumber,
      externalRef: orderInput.externalRef || orderInput.orderNumber,
      customerName: orderInput.customerName,
      customerPhone: orderInput.customerPhone,
      customerEmail: orderInput.customerEmail,
      shippingAddress: orderInput.shippingAddress,
      city: orderInput.city,
      totalWeightKg,
      totalUnits,
      itemsSummary,
      codAmount: orderInput.codAmount,
      notes: orderInput.notes,
      trackingNumber: '',
      courier: courier.name,
    },
    courier,
    conn
  );
}
