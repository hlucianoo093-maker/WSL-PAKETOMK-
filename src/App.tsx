import { useCallback, useEffect, useMemo, useState } from 'react';
import { onAuthStateChanged, signOut, type User } from 'firebase/auth';
import {
  collection,
  doc,
  limit,
  onSnapshot,
  query,
  where,
} from 'firebase/firestore';
import {
  Box,
  Boxes,
  Building2,
  ClipboardList,
  CloudDownload,
  Inbox,
  Layers,
  LayoutDashboard,
  Loader2,
  LogOut,
  MapPin,
  Menu,
  Network,
  ReceiptText,
  ScanBarcode,
  ScrollText,
  Settings,
  Truck,
  X,
} from 'lucide-react';
import {
  auth,
  db,
  handleFirestoreError,
  OperationType,
  testConnection,
} from './lib/firebase';
import {
  isAdminEmail,
  type AuditLog,
  type ClientBusiness,
  type CourierConfig,
  type CourierConnection,
  type Invoice,
  type Order,
  type PackagingMaterial,
  type Product,
  type UserProfile,
  type WarehouseLocation,
  type WmsView,
} from './types/wms';
import { fetchOrInitUserProfile } from './services/wmsService';
import { useSettings } from './contexts/SettingsContext';
import type { TranslationKey } from './i18n/translations';
import { ErrorBoundary } from './components/ErrorBoundary';
import { AuthGate } from './components/AuthGate';
import { ImportOrderModal } from './components/ImportOrderModal';
import { OrderDetailDrawer } from './components/OrderDetailDrawer';
import { ShippingLabelModal } from './components/ShippingLabelModal';
import { DashboardView } from './views/DashboardView';
import { OrdersView } from './views/OrdersView';
import { ClientsView } from './views/ClientsView';
import { InventoryView } from './views/InventoryView';
import { LocationsView } from './views/LocationsView';
import { MaterialsView } from './views/MaterialsView';
import { PickingView } from './views/PickingView';
import { PackingView } from './views/PackingView';
import { ShippingView } from './views/ShippingView';
import { CouriersView } from './views/CouriersView';
import { BillingView } from './views/BillingView';
import { AuditLogView } from './views/AuditLogView';
import { SettingsView } from './views/SettingsView';
import { BusinessOnboardingView } from './views/BusinessOnboardingView';
import { ClientPortalView } from './views/ClientPortalView';

const NAV_ITEMS: {
  id: WmsView;
  labelKey: TranslationKey;
  titleKey: TranslationKey;
  icon: React.ComponentType<{ className?: string }>;
}[] = [
  { id: 'dashboard', labelKey: 'nav_dashboard', titleKey: 'title_dashboard', icon: LayoutDashboard },
  { id: 'orders', labelKey: 'nav_orders', titleKey: 'title_orders', icon: Inbox },
  { id: 'clients', labelKey: 'nav_clients', titleKey: 'title_clients', icon: Building2 },
  { id: 'inventory', labelKey: 'nav_inventory', titleKey: 'title_inventory', icon: Boxes },
  { id: 'locations', labelKey: 'nav_locations', titleKey: 'title_locations', icon: MapPin },
  { id: 'materials', labelKey: 'nav_materials', titleKey: 'title_materials', icon: Layers },
  { id: 'picking', labelKey: 'nav_picking', titleKey: 'title_picking', icon: ClipboardList },
  { id: 'packing', labelKey: 'nav_packing', titleKey: 'title_packing', icon: ScanBarcode },
  { id: 'shipping', labelKey: 'nav_shipping', titleKey: 'title_shipping', icon: Truck },
  { id: 'couriers', labelKey: 'nav_couriers', titleKey: 'title_couriers', icon: Network },
  { id: 'billing', labelKey: 'nav_billing', titleKey: 'title_billing', icon: ReceiptText },
  { id: 'audit', labelKey: 'nav_audit', titleKey: 'title_audit', icon: ScrollText },
  { id: 'settings', labelKey: 'nav_settings', titleKey: 'title_settings', icon: Settings },
];

function WmsWorkspace() {
  const { t, lang, setLang, currency, setCurrency, exchangeRate } = useSettings();
  const [authReady, setAuthReady] = useState(false);
  const [user, setUser] = useState<User | null>(null);
  const [profile, setProfile] = useState<UserProfile | null>(null);
  const [profileLoading, setProfileLoading] = useState(false);
  const [registeredUsers, setRegisteredUsers] = useState<UserProfile[]>([]);
  const [view, setView] = useState<WmsView>('dashboard');
  const [mobileNavOpen, setMobileNavOpen] = useState(false);
  const [activeClientId, setActiveClientId] = useState<string>('all');

  // Firestore real-time state
  const [clients, setClients] = useState<ClientBusiness[]>([]);
  const [products, setProducts] = useState<Product[]>([]);
  const [orders, setOrders] = useState<Order[]>([]);
  const [invoices, setInvoices] = useState<Invoice[]>([]);
  const [materials, setMaterials] = useState<PackagingMaterial[]>([]);
  const [auditLogs, setAuditLogs] = useState<AuditLog[]>([]);
  const [warehouseLocations, setWarehouseLocations] = useState<WarehouseLocation[]>([]);
  const [couriers, setCouriers] = useState<CourierConfig[]>([]);
  const [courierConnections, setCourierConnections] = useState<CourierConnection[]>([]);
  const [dataLoaded, setDataLoaded] = useState(false);

  // Overlays
  const [importOpen, setImportOpen] = useState(false);
  const [selectedOrder, setSelectedOrder] = useState<Order | null>(null);
  const [labelOrder, setLabelOrder] = useState<Order | null>(null);
  const [targetPickOrderId, setTargetPickOrderId] = useState<string | null>(null);
  const [targetPackOrderId, setTargetPackOrderId] = useState<string | null>(null);

  // Toast
  const [toast, setToast] = useState<{ msg: string; kind: 'ok' | 'err' } | null>(null);

  const showToast = useCallback((msg: string, kind: 'ok' | 'err' = 'ok') => {
    setToast({ msg, kind });
    window.setTimeout(() => {
      setToast((prev) => (prev?.msg === msg ? null : prev));
    }, 3600);
  }, []);

  const refreshProfile = useCallback(async () => {
    if (!auth.currentUser) return;
    const p = await fetchOrInitUserProfile().catch(() => null);
    setProfile(p);
  }, []);

  useEffect(() => {
    testConnection();
    const unsub = onAuthStateChanged(auth, async (nextUser) => {
      setUser(nextUser);
      setAuthReady(true);
      if (nextUser) {
        setProfileLoading(true);
        try {
          const nextProfile = await fetchOrInitUserProfile();
          setProfile(nextProfile);
        } catch {
          setProfile(null);
        } finally {
          setProfileLoading(false);
        }
      } else {
        setProfile(null);
        setProfileLoading(false);
        setRegisteredUsers([]);
        setClients([]);
        setProducts([]);
        setOrders([]);
        setInvoices([]);
        setMaterials([]);
        setAuditLogs([]);
        setWarehouseLocations([]);
        setCouriers([]);
        setCourierConnections([]);
        setDataLoaded(false);
      }
    });
    return unsub;
  }, []);

  const uid = user?.uid;
  const isStaff = profile?.role === 'admin' || profile?.role === 'operator';
  const isAdmin =
    Boolean(user?.emailVerified) &&
    isAdminEmail(user?.email) &&
    profile?.role === 'admin';

  // Live listener on current user's profile so approval takes effect instantly without reload
  useEffect(() => {
    if (!authReady || !uid) return;
    return onSnapshot(
      doc(db, 'users', uid),
      (snap) => {
        if (snap.exists()) {
          setProfile(snap.data() as UserProfile);
        }
      },
      () => {}
    );
  }, [authReady, uid]);

  // Admin live subscription to registered business accounts
  useEffect(() => {
    if (!authReady || !uid || !isAdmin) return;
    return onSnapshot(
      query(collection(db, 'users'), limit(150)),
      (snap) => {
        const list = snap.docs
          .map((d) => d.data() as UserProfile)
          .sort((a, b) => (b.createdAt?.toMillis?.() ?? 0) - (a.createdAt?.toMillis?.() ?? 0));
        setRegisteredUsers(list);
      },
      (err) => handleFirestoreError(err, OperationType.LIST, 'users')
    );
  }, [authReady, uid, isAdmin]);

  useEffect(() => {
    if (!authReady || !uid || !isStaff) return;
    let mounted = true;
    let loadedCount = 0;
    const markOne = () => {
      loadedCount += 1;
      if (mounted && loadedCount >= 3) setDataLoaded(true);
    };

    const clientsQuery = isAdmin
      ? query(collection(db, 'clients'), limit(150))
      : query(collection(db, 'clients'), where('ownerId', '==', uid), limit(100));

    const productsQuery = isAdmin
      ? query(collection(db, 'products'), limit(350))
      : query(collection(db, 'products'), where('ownerId', '==', uid), limit(250));

    const ordersQuery = isAdmin
      ? query(collection(db, 'orders'), limit(300))
      : query(collection(db, 'orders'), where('ownerId', '==', uid), limit(200));

    const invoicesQuery = isAdmin
      ? query(collection(db, 'invoices'), limit(150))
      : query(collection(db, 'invoices'), where('ownerId', '==', uid), limit(100));

    const materialsQuery = isAdmin
      ? query(collection(db, 'materials'), limit(150))
      : query(collection(db, 'materials'), where('ownerId', '==', uid), limit(100));

    const auditQuery = isAdmin
      ? query(collection(db, 'auditLogs'), limit(200))
      : query(collection(db, 'auditLogs'), where('ownerId', '==', uid), limit(150));

    const locationsQuery = isAdmin
      ? query(collection(db, 'warehouseLocations'), limit(300))
      : query(collection(db, 'warehouseLocations'), where('ownerId', '==', uid), limit(250));

    const couriersQuery = isAdmin
      ? query(collection(db, 'couriers'), limit(100))
      : query(collection(db, 'couriers'), where('ownerId', '==', uid), limit(80));

    const connectionsQuery = isAdmin
      ? query(collection(db, 'courierConnections'), limit(150))
      : query(collection(db, 'courierConnections'), where('ownerId', '==', uid), limit(100));

    const unsubClients = onSnapshot(
      clientsQuery,
      (snap) => {
        const list = snap.docs
          .map((d) => ({ id: d.id, ...(d.data() as Omit<ClientBusiness, 'id'>) }))
          .sort((a, b) => a.name.localeCompare(b.name));
        setClients(list);
        markOne();
      },
      (err) => handleFirestoreError(err, OperationType.LIST, 'clients')
    );

    const unsubProducts = onSnapshot(
      productsQuery,
      (snap) => {
        const list = snap.docs
          .map((d) => ({ id: d.id, ...(d.data() as Omit<Product, 'id'>) }))
          .sort((a, b) => a.location.localeCompare(b.location));
        setProducts(list);
        markOne();
      },
      (err) => handleFirestoreError(err, OperationType.LIST, 'products')
    );

    const unsubOrders = onSnapshot(
      ordersQuery,
      (snap) => {
        const list = snap.docs
          .map((d) => ({ id: d.id, ...(d.data() as Omit<Order, 'id'>) }))
          .sort((a, b) => (b.createdAt?.toMillis?.() ?? 0) - (a.createdAt?.toMillis?.() ?? 0));
        setOrders(list);
        setSelectedOrder((prev) => (prev ? list.find((x) => x.id === prev.id) || null : null));
        markOne();
      },
      (err) => handleFirestoreError(err, OperationType.LIST, 'orders')
    );

    const unsubInvoices = onSnapshot(
      invoicesQuery,
      (snap) => {
        const list = snap.docs
          .map((d) => ({ id: d.id, ...(d.data() as Omit<Invoice, 'id'>) }))
          .sort((a, b) => (b.createdAt?.toMillis?.() ?? 0) - (a.createdAt?.toMillis?.() ?? 0));
        setInvoices(list);
      },
      (err) => handleFirestoreError(err, OperationType.LIST, 'invoices')
    );

    const unsubMaterials = onSnapshot(
      materialsQuery,
      (snap) => {
        const list = snap.docs
          .map((d) => ({ id: d.id, ...(d.data() as Omit<PackagingMaterial, 'id'>) }))
          .sort((a, b) => a.name.localeCompare(b.name));
        setMaterials(list);
      },
      (err) => handleFirestoreError(err, OperationType.LIST, 'materials')
    );

    const unsubAudit = onSnapshot(
      auditQuery,
      (snap) => {
        const list = snap.docs
          .map((d) => ({ id: d.id, ...(d.data() as Omit<AuditLog, 'id'>) }))
          .sort((a, b) => (b.createdAt?.toMillis?.() ?? 0) - (a.createdAt?.toMillis?.() ?? 0));
        setAuditLogs(list);
      },
      (err) => handleFirestoreError(err, OperationType.LIST, 'auditLogs')
    );

    const unsubLocations = onSnapshot(
      locationsQuery,
      (snap) => {
        const list = snap.docs
          .map((d) => ({ id: d.id, ...(d.data() as Omit<WarehouseLocation, 'id'>) }))
          .sort((a, b) => a.code.localeCompare(b.code));
        setWarehouseLocations(list);
      },
      (err) => handleFirestoreError(err, OperationType.LIST, 'warehouseLocations')
    );

    const unsubCouriers = onSnapshot(
      couriersQuery,
      (snap) => {
        const list = snap.docs
          .map((d) => ({ id: d.id, ...(d.data() as Omit<CourierConfig, 'id'>) }))
          .sort((a, b) => a.name.localeCompare(b.name));
        setCouriers(list);
      },
      (err) => handleFirestoreError(err, OperationType.LIST, 'couriers')
    );

    const unsubConnections = onSnapshot(
      connectionsQuery,
      (snap) => {
        const list = snap.docs
          .map((d) => ({ id: d.id, ...(d.data() as Omit<CourierConnection, 'id'>) }))
          .sort((a, b) => a.clientName.localeCompare(b.clientName));
        setCourierConnections(list);
      },
      (err) => handleFirestoreError(err, OperationType.LIST, 'courierConnections')
    );

    return () => {
      mounted = false;
      unsubClients();
      unsubProducts();
      unsubOrders();
      unsubInvoices();
      unsubMaterials();
      unsubAudit();
      unsubLocations();
      unsubCouriers();
      unsubConnections();
    };
  }, [authReady, uid, isStaff, isAdmin]);

  const badgeCounts = useMemo(() => {
    const scope = (o: Order) => activeClientId === 'all' || o.clientId === activeClientId;
    return {
      clients: registeredUsers.filter((u) => u.role === 'client' && u.approvalStatus === 'pending')
        .length,
      materials: materials.filter((m) => m.stockQty <= m.lowStockThreshold).length,
      picking: orders.filter((o) => scope(o) && (o.status === 'new' || o.status === 'picking'))
        .length,
      packing: orders.filter((o) => scope(o) && o.status === 'picking_done').length,
      shipping: orders.filter(
        (o) => scope(o) && (o.status === 'packed' || o.status === 'ready_to_ship')
      ).length,
    };
  }, [orders, activeClientId, registeredUsers, materials]);

  const activeNav = NAV_ITEMS.find((n) => n.id === view) || NAV_ITEMS[0];

  const handleGoPicking = (orderId: string) => {
    setSelectedOrder(null);
    setTargetPickOrderId(orderId);
    setView('picking');
  };

  const handleGoPacking = (orderId: string) => {
    setSelectedOrder(null);
    setTargetPackOrderId(orderId);
    setView('packing');
  };

  const handleSelectNav = (id: WmsView) => {
    setView(id);
    setMobileNavOpen(false);
  };

  if (!authReady || (user && profileLoading)) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-slate-50">
        <Loader2 className="h-6 w-6 animate-spin text-blue-700" />
      </div>
    );
  }

  if (!user) {
    return <AuthGate />;
  }

  // New user without profile OR unverified superadmin OR unapproved/rejected business client -> Onboarding / Pending / Verify screen
  if (
    !profile ||
    (isAdminEmail(user.email) && !user.emailVerified) ||
    (profile.role === 'client' && profile.approvalStatus !== 'approved')
  ) {
    return (
      <BusinessOnboardingView
        user={user}
        profile={profile}
        onProfileCreated={(created) => setProfile(created)}
        onRefresh={refreshProfile}
      />
    );
  }

  // Approved business client -> Dedicated isolated Business Portal
  if (profile.role === 'client') {
    return <ClientPortalView user={user} profile={profile} />;
  }

  const sidebarContent = (
    <div className="flex h-full flex-col bg-white">
      {/* Brand */}
      <div className="flex h-16 items-center justify-between border-b border-slate-200 px-5">
        <button
          type="button"
          onClick={() => handleSelectNav('dashboard')}
          className="flex items-center gap-2.5 text-left"
        >
          <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-blue-700 text-white">
            <Box className="h-4.5 w-4.5" />
          </div>
          <span className="text-base font-bold tracking-tight text-slate-900 whitespace-nowrap">
            PAKETO MK
          </span>
        </button>
        <button
          type="button"
          onClick={() => setMobileNavOpen(false)}
          className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100 lg:hidden"
          aria-label={t('close')}
        >
          <X className="h-5 w-5" />
        </button>
      </div>

      {/* Navigation */}
      <nav className="flex-1 overflow-y-auto px-3 py-4 space-y-1">
        {NAV_ITEMS.map((item) => {
          const Icon = item.icon;
          const active = view === item.id;
          const count =
            item.id === 'clients'
              ? badgeCounts.clients
              : item.id === 'materials'
              ? badgeCounts.materials
              : item.id === 'picking'
              ? badgeCounts.picking
              : item.id === 'packing'
              ? badgeCounts.packing
              : item.id === 'shipping'
              ? badgeCounts.shipping
              : 0;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => handleSelectNav(item.id)}
              className={`flex w-full items-center justify-between rounded-lg px-3 py-2.5 text-sm font-medium transition-colors whitespace-nowrap ${
                active
                  ? 'bg-blue-50 text-blue-800'
                  : 'text-slate-600 hover:bg-slate-50 hover:text-slate-900'
              }`}
            >
              <span className="flex items-center gap-3 min-w-0">
                <Icon className={`h-4 w-4 shrink-0 ${active ? 'text-blue-700' : 'text-slate-400'}`} />
                <span className="truncate">{t(item.labelKey)}</span>
              </span>
              {count > 0 && (
                <span className="font-mono text-xs font-semibold text-blue-700 tabular-nums shrink-0 ml-2">
                  {count}
                </span>
              )}
            </button>
          );
        })}
      </nav>

      {/* Quick Locale & Currency Switch + Account Footer */}
      <div className="border-t border-slate-200 p-4 space-y-3">
        <div className="grid grid-cols-2 gap-1.5">
          <div className="grid grid-cols-2 rounded-lg bg-slate-100 p-0.5 text-[11px] font-semibold">
            <button
              type="button"
              onClick={() => setLang('sq')}
              className={`rounded-md py-1 transition-colors ${
                lang === 'sq' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-500 hover:text-slate-900'
              }`}
            >
              SQ
            </button>
            <button
              type="button"
              onClick={() => setLang('mk')}
              className={`rounded-md py-1 transition-colors ${
                lang === 'mk' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-500 hover:text-slate-900'
              }`}
            >
              MK
            </button>
          </div>
          <div className="grid grid-cols-2 rounded-lg bg-slate-100 p-0.5 text-[11px] font-semibold">
            <button
              type="button"
              onClick={() => setCurrency('EUR')}
              className={`rounded-md py-1 transition-colors ${
                currency === 'EUR' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-500 hover:text-slate-900'
              }`}
            >
              EUR
            </button>
            <button
              type="button"
              onClick={() => setCurrency('MKD')}
              className={`rounded-md py-1 transition-colors ${
                currency === 'MKD' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-500 hover:text-slate-900'
              }`}
            >
              MKD
            </button>
          </div>
        </div>
        {currency === 'MKD' && (
          <div className="text-center font-mono text-[10px] text-slate-500 tabular-nums">
            1 EUR = {exchangeRate} ден
          </div>
        )}

        <div className="truncate text-xs pt-1 border-t border-slate-100">
          <div className="truncate font-semibold text-slate-900">
            {user.displayName || 'Operator'}
          </div>
          <div className="truncate text-slate-500">{user.email}</div>
        </div>
        <button
          type="button"
          onClick={() => signOut(auth)}
          className="flex w-full items-center justify-center gap-2 rounded-lg border border-slate-200 px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 whitespace-nowrap"
        >
          <LogOut className="h-3.5 w-3.5" />
          {t('logout')}
        </button>
      </div>
    </div>
  );

  return (
    <div className="flex min-h-screen bg-slate-50 text-slate-900">
      {/* Desktop Sidebar */}
      <aside className="no-print hidden w-60 shrink-0 border-r border-slate-200 lg:block">
        <div className="sticky top-0 h-screen">{sidebarContent}</div>
      </aside>

      {/* Mobile Drawer */}
      {mobileNavOpen && (
        <div className="no-print fixed inset-0 z-50 flex lg:hidden">
          <div
            className="fixed inset-0 bg-slate-900/40"
            onClick={() => setMobileNavOpen(false)}
          />
          <aside className="relative z-10 h-full w-64 border-r border-slate-200 bg-white shadow-xl">
            {sidebarContent}
          </aside>
        </div>
      )}

      {/* Main Viewport */}
      <div className="flex min-w-0 flex-1 flex-col">
        {/* Clean Contextual Top Bar */}
        <header className="no-print sticky top-0 z-30 flex h-16 items-center justify-between gap-4 border-b border-slate-200 bg-white px-4 sm:px-6 lg:px-8">
          <div className="flex min-w-0 items-center gap-3">
            <button
              type="button"
              onClick={() => setMobileNavOpen(true)}
              className="rounded-lg p-2 text-slate-600 hover:bg-slate-100 lg:hidden"
              aria-label="Menu"
            >
              <Menu className="h-5 w-5" />
            </button>
            <h1 className="truncate text-base font-semibold text-slate-900 sm:text-lg">
              {t(activeNav.titleKey)}
            </h1>
          </div>

          <div className="flex shrink-0 items-center gap-2.5">
            {clients.length > 0 && view !== 'settings' && view !== 'audit' && (
              <select
                value={activeClientId}
                onChange={(e) => setActiveClientId(e.target.value)}
                aria-label={t('all_clients')}
                className="hidden rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs font-medium text-slate-700 focus:border-blue-600 focus:bg-white focus:outline-none sm:block"
              >
                <option value="all">
                  {t('all_clients')} ({clients.length})
                </option>
                {clients.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </select>
            )}
            <button
              type="button"
              onClick={() => setImportOpen(true)}
              className="inline-flex items-center gap-2 rounded-lg bg-blue-700 px-3.5 py-2 text-xs font-semibold text-white transition-colors hover:bg-blue-800 whitespace-nowrap shrink-0 sm:px-4"
            >
              <CloudDownload className="h-4 w-4" />
              <span className="hidden sm:inline">{t('import_order_btn')}</span>
            </button>
          </div>
        </header>

        {/* Active View Content */}
        <main className="mx-auto w-full max-w-[1400px] flex-1 px-4 py-6 sm:px-6 lg:px-8">
          {!dataLoaded ? (
            <div className="flex items-center justify-center py-24 text-sm text-slate-500">
              <Loader2 className="mr-2 h-5 w-5 animate-spin text-blue-700" />
              {t('loading_warehouse')}
            </div>
          ) : view === 'dashboard' ? (
            <DashboardView
              clients={clients}
              products={products}
              orders={orders}
              onNavigate={setView}
              onOpenOrder={setSelectedOrder}
              onOpenImport={() => setImportOpen(true)}
              onToast={showToast}
            />
          ) : view === 'orders' ? (
            <OrdersView
              orders={orders}
              activeClientId={activeClientId}
              onOpenImport={() => setImportOpen(true)}
              onOpenOrder={setSelectedOrder}
              onOpenLabel={setLabelOrder}
              onToast={showToast}
            />
          ) : view === 'clients' ? (
            <ClientsView
              clients={clients}
              products={products}
              orders={orders}
              isAdmin={isAdmin}
              registeredUsers={registeredUsers}
              onFilterClient={(id) => {
                setActiveClientId(id);
                setView('orders');
              }}
              onToast={showToast}
            />
          ) : view === 'inventory' ? (
            <InventoryView
              clients={clients}
              products={products}
              warehouseLocations={warehouseLocations}
              activeClientId={activeClientId}
              onToast={showToast}
            />
          ) : view === 'locations' ? (
            <LocationsView
              locations={warehouseLocations}
              products={products}
              onToast={showToast}
            />
          ) : view === 'materials' ? (
            <MaterialsView materials={materials} isAdmin={isAdmin} onToast={showToast} />
          ) : view === 'picking' ? (
            <PickingView
              orders={orders}
              activeClientId={activeClientId}
              initialOrderId={targetPickOrderId}
              onClearInitialOrder={() => setTargetPickOrderId(null)}
              onGoPacking={handleGoPacking}
              onToast={showToast}
            />
          ) : view === 'packing' ? (
            <PackingView
              clients={clients}
              products={products}
              orders={orders}
              materials={materials}
              activeClientId={activeClientId}
              initialOrderId={targetPackOrderId}
              onClearInitialOrder={() => setTargetPackOrderId(null)}
              onOpenLabel={setLabelOrder}
              onToast={showToast}
            />
          ) : view === 'shipping' ? (
            <ShippingView
              orders={orders}
              activeClientId={activeClientId}
              onOpenLabel={setLabelOrder}
              onToast={showToast}
            />
          ) : view === 'couriers' ? (
            <CouriersView
              couriers={couriers}
              connections={courierConnections}
              clients={clients}
              onToast={showToast}
            />
          ) : view === 'billing' ? (
            <BillingView
              clients={clients}
              products={products}
              orders={orders}
              invoices={invoices}
              activeClientId={activeClientId}
              onToast={showToast}
            />
          ) : view === 'audit' ? (
            <AuditLogView
              logs={auditLogs}
              orders={orders}
              onOpenOrder={setSelectedOrder}
              onToast={showToast}
            />
          ) : (
            <SettingsView onToast={showToast} />
          )}
        </main>
      </div>

      {/* Overlays */}
      {importOpen && (
        <ImportOrderModal
          clients={clients}
          products={products}
          couriers={couriers}
          connections={courierConnections}
          defaultClientId={activeClientId}
          onClose={() => setImportOpen(false)}
          onToast={showToast}
        />
      )}

      {selectedOrder && (
        <OrderDetailDrawer
          order={selectedOrder}
          couriers={couriers}
          connections={courierConnections}
          onClose={() => setSelectedOrder(null)}
          onGoPicking={handleGoPicking}
          onGoPacking={handleGoPacking}
          onOpenLabel={(o) => setLabelOrder(o)}
          onToast={showToast}
        />
      )}

      {labelOrder && (
        <ShippingLabelModal order={labelOrder} onClose={() => setLabelOrder(null)} />
      )}

      {/* Toast Feedback */}
      {toast && (
        <div
          role="status"
          className={`no-print fixed bottom-5 right-5 z-50 rounded-lg px-4 py-3 text-sm font-medium text-white shadow-lg ${
            toast.kind === 'err' ? 'bg-red-700' : 'bg-slate-900'
          }`}
        >
          {toast.msg}
        </div>
      )}
    </div>
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <WmsWorkspace />
    </ErrorBoundary>
  );
}
