import { useEffect, useMemo, useState } from 'react';
import { sendEmailVerification, signOut, type User } from 'firebase/auth';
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
  Inbox,
  LayoutDashboard,
  Loader2,
  LogOut,
  MailCheck,
  Menu,
  Plus,
  Printer,
  ReceiptText,
  Trash2,
  X,
} from 'lucide-react';
import { auth, db, handleFirestoreError, OperationType } from '../lib/firebase';
import { useSettings } from '../contexts/SettingsContext';
import {
  ALL_CHANNELS,
  ALL_COURIERS,
  formatDateOnly,
  formatDateShort,
  ORDER_STATUS_META,
  type ClientBusiness,
  type Invoice,
  type Order,
  type OrderChannel,
  type Product,
  type UserProfile,
} from '../types/wms';
import { createOrderForOwnerWithItems } from '../services/wmsService';

interface ClientPortalViewProps {
  user: User;
  profile: UserProfile;
}

type PortalTab = 'overview' | 'orders' | 'products' | 'invoices' | 'profile';

export function ClientPortalView({ user, profile }: ClientPortalViewProps) {
  const {
    t,
    lang,
    setLang,
    currency,
    setCurrency,
    exchangeRate,
    formatMoney,
    orderStatusLabel,
    invoiceStatusLabel,
  } = useSettings();

  const [tab, setTab] = useState<PortalTab>('overview');
  const [mobileNavOpen, setMobileNavOpen] = useState(false);
  const [clientDoc, setClientDoc] = useState<ClientBusiness | null>(null);
  const [products, setProducts] = useState<Product[]>([]);
  const [orders, setOrders] = useState<Order[]>([]);
  const [invoices, setInvoices] = useState<Invoice[]>([]);
  const [loading, setLoading] = useState(true);
  const [toast, setToast] = useState<{ msg: string; kind: 'ok' | 'err' } | null>(null);
  const [previewInvoice, setPreviewInvoice] = useState<Invoice | null>(null);

  // New Order Modal
  const [newOrderOpen, setNewOrderOpen] = useState(false);
  const [orderNumber, setOrderNumber] = useState(`BIZ-${Math.floor(1000 + Math.random() * 8999)}`);
  const [channel, setChannel] = useState<OrderChannel>('Shopify');
  const [customerName, setCustomerName] = useState('');
  const [customerPhone, setCustomerPhone] = useState('');
  const [shippingAddress, setShippingAddress] = useState('');
  const [city, setCity] = useState('');
  const [courier, setCourier] = useState(ALL_COURIERS[0]);
  const [codAmount, setCodAmount] = useState('');
  const [notes, setNotes] = useState('');
  const [lines, setLines] = useState<{ productId: string; quantity: number }[]>([]);
  const [busyOrder, setBusyOrder] = useState(false);

  const showToast = (msg: string, kind: 'ok' | 'err' = 'ok') => {
    setToast({ msg, kind });
    window.setTimeout(() => {
      setToast((prev) => (prev?.msg === msg ? null : prev));
    }, 3600);
  };

  const clientId = profile.clientId || '';
  const warehouseOwnerId = profile.warehouseOwnerId || '';

  useEffect(() => {
    if (!clientId) return;
    let mounted = true;

    const unsubClient = onSnapshot(
      doc(db, 'clients', clientId),
      (snap) => {
        if (snap.exists()) {
          const data = { id: snap.id, ...(snap.data() as Omit<ClientBusiness, 'id'>) };
          setClientDoc(data);
          setCourier(data.defaultCourier || ALL_COURIERS[0]);
          if (data.channels?.length) setChannel(data.channels[0]);
        }
        if (mounted) setLoading(false);
      },
      (err) => handleFirestoreError(err, OperationType.GET, `clients/${clientId}`)
    );

    const unsubProducts = onSnapshot(
      query(collection(db, 'products'), where('clientId', '==', clientId), limit(250)),
      (snap) => {
        setProducts(
          snap.docs
            .map((d) => ({ id: d.id, ...(d.data() as Omit<Product, 'id'>) }))
            .sort((a, b) => a.name.localeCompare(b.name))
        );
      },
      (err) => handleFirestoreError(err, OperationType.LIST, 'products')
    );

    const unsubOrders = onSnapshot(
      query(collection(db, 'orders'), where('clientId', '==', clientId), limit(200)),
      (snap) => {
        setOrders(
          snap.docs
            .map((d) => ({ id: d.id, ...(d.data() as Omit<Order, 'id'>) }))
            .sort((a, b) => (b.createdAt?.toMillis?.() ?? 0) - (a.createdAt?.toMillis?.() ?? 0))
        );
      },
      (err) => handleFirestoreError(err, OperationType.LIST, 'orders')
    );

    const unsubInvoices = onSnapshot(
      query(collection(db, 'invoices'), where('clientId', '==', clientId), limit(100)),
      (snap) => {
        setInvoices(
          snap.docs
            .map((d) => ({ id: d.id, ...(d.data() as Omit<Invoice, 'id'>) }))
            .sort((a, b) => (b.createdAt?.toMillis?.() ?? 0) - (a.createdAt?.toMillis?.() ?? 0))
        );
      },
      (err) => handleFirestoreError(err, OperationType.LIST, 'invoices')
    );

    return () => {
      mounted = false;
      unsubClient();
      unsubProducts();
      unsubOrders();
      unsubInvoices();
    };
  }, [clientId]);

  const activeProducts = useMemo(() => products.filter((p) => p.active), [products]);
  const totalStockUnits = useMemo(
    () => activeProducts.reduce((sum, p) => sum + p.stockQty, 0),
    [activeProducts]
  );
  const processingCount = useMemo(
    () =>
      orders.filter((o) => ['new', 'picking', 'picking_done', 'packed', 'ready_to_ship'].includes(o.status))
        .length,
    [orders]
  );
  const shippedCount = useMemo(() => orders.filter((o) => o.status === 'shipped').length, [orders]);
  const totalInvoiced = useMemo(
    () => invoices.reduce((sum, inv) => sum + inv.totalAmount, 0),
    [invoices]
  );

  const computedCod = useMemo(
    () =>
      lines.reduce((sum, l) => {
        const p = activeProducts.find((cp) => cp.id === l.productId);
        return sum + (p ? p.unitPrice * l.quantity : 0);
      }, 0),
    [lines, activeProducts]
  );

  const handleOpenNewOrder = () => {
    if (!user.emailVerified) {
      showToast(t('cp_verify_first'), 'err');
      return;
    }
    setOrderNumber(`BIZ-${Math.floor(1000 + Math.random() * 8999)}`);
    setLines(activeProducts[0] ? [{ productId: activeProducts[0].id, quantity: 1 }] : []);
    setNewOrderOpen(true);
  };

  const handleCreateOrder = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!clientDoc || !warehouseOwnerId) return;
    const validItems = lines
      .map((l) => {
        const p = activeProducts.find((cp) => cp.id === l.productId);
        return p ? { product: p, quantity: Math.max(1, l.quantity) } : null;
      })
      .filter((x): x is { product: Product; quantity: number } => Boolean(x));

    if (!customerName.trim() || !shippingAddress.trim() || !city.trim() || validItems.length === 0) {
      showToast(
        lang === 'mk'
          ? 'Пополнете ги сите задолжителни полиња и додајте производ.'
          : 'Plotësoni fushat e detyrueshme dhe shtoni të paktën një produkt.',
        'err'
      );
      return;
    }

    setBusyOrder(true);
    try {
      await createOrderForOwnerWithItems(
        {
          client: clientDoc,
          orderNumber: orderNumber.trim() || `BIZ-${Math.floor(1000 + Math.random() * 8999)}`,
          channel,
          customerName: customerName.trim(),
          customerPhone: customerPhone.trim(),
          shippingAddress: shippingAddress.trim(),
          city: city.trim(),
          courier,
          codAmount: codAmount !== '' ? Number(codAmount) : Number(computedCod.toFixed(2)),
          notes: notes.trim(),
          items: validItems,
        },
        warehouseOwnerId
      );
      showToast(t('cp_order_created'));
      setNewOrderOpen(false);
      setCustomerName('');
      setCustomerPhone('');
      setShippingAddress('');
      setCity('');
      setCodAmount('');
      setNotes('');
      setLines([]);
    } catch {
      showToast(
        lang === 'mk'
          ? 'Нарачката не беше испратена.'
          : 'Porosia nuk u arrit të dërgohej.',
        'err'
      );
    } finally {
      setBusyOrder(false);
    }
  };

  const handleResendVerification = async () => {
    try {
      await sendEmailVerification(user);
      showToast(
        lang === 'mk'
          ? 'Линкот за верификација е испратен повторно.'
          : 'Linku i verifikimit u dërgua përsëri.'
      );
    } catch {
      showToast(
        lang === 'mk' ? 'Почекајте малку пред повторно.' : 'Prisni pak para se ta ridërgoni.',
        'err'
      );
    }
  };

  const navItems: {
    id: PortalTab;
    label: string;
    icon: React.ComponentType<{ className?: string }>;
  }[] = [
    { id: 'overview', label: t('cp_nav_overview'), icon: LayoutDashboard },
    { id: 'orders', label: t('cp_nav_orders'), icon: Inbox },
    { id: 'products', label: t('cp_nav_products'), icon: Boxes },
    { id: 'invoices', label: t('cp_nav_invoices'), icon: ReceiptText },
    { id: 'profile', label: t('cp_nav_profile'), icon: Building2 },
  ];

  const sidebar = (
    <div className="flex h-full flex-col bg-white">
      <div className="flex h-16 items-center justify-between border-b border-slate-200 px-5">
        <div className="flex items-center gap-2.5">
          <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-blue-700 text-white">
            <Box className="h-4.5 w-4.5" />
          </div>
          <div>
            <div className="text-sm font-bold tracking-tight text-slate-900 leading-none">
              PAKETO MK
            </div>
            <div className="mt-0.5 text-[10px] font-medium text-blue-700">{t('cp_badge')}</div>
          </div>
        </div>
        <button
          type="button"
          onClick={() => setMobileNavOpen(false)}
          className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100 lg:hidden"
        >
          <X className="h-5 w-5" />
        </button>
      </div>

      <nav className="flex-1 space-y-1 px-3 py-4">
        {navItems.map((item) => {
          const Icon = item.icon;
          const active = tab === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => {
                setTab(item.id);
                setMobileNavOpen(false);
              }}
              className={`flex w-full items-center gap-3 rounded-lg px-3 py-2.5 text-sm font-medium transition-colors whitespace-nowrap ${
                active
                  ? 'bg-blue-50 text-blue-800'
                  : 'text-slate-600 hover:bg-slate-50 hover:text-slate-900'
              }`}
            >
              <Icon className={`h-4 w-4 shrink-0 ${active ? 'text-blue-700' : 'text-slate-400'}`} />
              <span>{item.label}</span>
            </button>
          );
        })}
      </nav>

      <div className="border-t border-slate-200 p-4 space-y-3">
        <div className="grid grid-cols-2 gap-1.5">
          <div className="grid grid-cols-2 rounded-lg bg-slate-100 p-0.5 text-[11px] font-semibold">
            <button
              type="button"
              onClick={() => setLang('sq')}
              className={`rounded-md py-1 ${lang === 'sq' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-500'}`}
            >
              SQ
            </button>
            <button
              type="button"
              onClick={() => setLang('mk')}
              className={`rounded-md py-1 ${lang === 'mk' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-500'}`}
            >
              MK
            </button>
          </div>
          <div className="grid grid-cols-2 rounded-lg bg-slate-100 p-0.5 text-[11px] font-semibold">
            <button
              type="button"
              onClick={() => setCurrency('EUR')}
              className={`rounded-md py-1 ${currency === 'EUR' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-500'}`}
            >
              EUR
            </button>
            <button
              type="button"
              onClick={() => setCurrency('MKD')}
              className={`rounded-md py-1 ${currency === 'MKD' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-500'}`}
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
        <div className="border-t border-slate-100 pt-2 text-xs">
          <div className="truncate font-semibold text-slate-900">
            {clientDoc?.name || profile.businessName || profile.displayName}
          </div>
          <div className="truncate text-slate-500">{user.email}</div>
        </div>
        <button
          type="button"
          onClick={() => signOut(auth)}
          className="flex w-full items-center justify-center gap-2 rounded-lg border border-slate-200 px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50"
        >
          <LogOut className="h-3.5 w-3.5" />
          {t('logout')}
        </button>
      </div>
    </div>
  );

  return (
    <div className="flex min-h-screen bg-slate-50 text-slate-900">
      <aside className="no-print hidden w-60 shrink-0 border-r border-slate-200 lg:block">
        <div className="sticky top-0 h-screen">{sidebar}</div>
      </aside>

      {mobileNavOpen && (
        <div className="no-print fixed inset-0 z-50 flex lg:hidden">
          <div className="fixed inset-0 bg-slate-900/40" onClick={() => setMobileNavOpen(false)} />
          <aside className="relative z-10 h-full w-64 border-r border-slate-200 bg-white shadow-xl">
            {sidebar}
          </aside>
        </div>
      )}

      <div className="flex min-w-0 flex-1 flex-col">
        <header className="no-print sticky top-0 z-30 flex h-16 items-center justify-between gap-4 border-b border-slate-200 bg-white px-4 sm:px-6 lg:px-8">
          <div className="flex min-w-0 items-center gap-3">
            <button
              type="button"
              onClick={() => setMobileNavOpen(true)}
              className="rounded-lg p-2 text-slate-600 hover:bg-slate-100 lg:hidden"
            >
              <Menu className="h-5 w-5" />
            </button>
            <h1 className="truncate text-base font-semibold text-slate-900 sm:text-lg">
              {clientDoc?.name || profile.businessName || t('cp_badge')}
            </h1>
          </div>
          <button
            type="button"
            onClick={handleOpenNewOrder}
            className="inline-flex items-center gap-2 rounded-lg bg-blue-700 px-3.5 py-2 text-xs font-semibold text-white hover:bg-blue-800 whitespace-nowrap"
          >
            <Plus className="h-4 w-4" />
            {t('cp_new_order')}
          </button>
        </header>

        <main className="mx-auto w-full max-w-[1320px] flex-1 px-4 py-6 sm:px-6 lg:px-8 space-y-6">
          {!user.emailVerified && (
            <div className="no-print flex flex-wrap items-center justify-between gap-3 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-xs text-amber-900">
              <div className="flex items-center gap-2.5">
                <MailCheck className="h-4 w-4 shrink-0 text-amber-700" />
                <span>
                  <strong>{t('verify_banner_title')}:</strong> {t('verify_banner_desc')}
                </span>
              </div>
              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={handleResendVerification}
                  className="rounded-md bg-amber-700 px-3 py-1.5 font-medium text-white hover:bg-amber-800"
                >
                  {t('verify_resend_btn')}
                </button>
                <button
                  type="button"
                  onClick={() => user.reload().then(() => window.location.reload())}
                  className="rounded-md border border-amber-300 bg-white px-3 py-1.5 font-medium text-amber-900 hover:bg-amber-100"
                >
                  {t('verify_check_btn')}
                </button>
              </div>
            </div>
          )}

          {loading ? (
            <div className="flex items-center justify-center py-20 text-sm text-slate-500">
              <Loader2 className="mr-2 h-5 w-5 animate-spin text-blue-700" />
              {t('loading_warehouse')}
            </div>
          ) : tab === 'overview' ? (
            <>
              <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
                <div className="rounded-xl border border-slate-200 bg-white p-5">
                  <div className="text-xs font-medium text-slate-500">{t('cp_kpi_orders')}</div>
                  <div className="mt-2 font-mono text-2xl font-semibold text-slate-900 tabular-nums">
                    {orders.length}
                  </div>
                  <div className="mt-1 text-xs text-slate-500">
                    {processingCount} {t('cp_kpi_processing').toLowerCase()}
                  </div>
                </div>
                <div className="rounded-xl border border-slate-200 bg-white p-5">
                  <div className="text-xs font-medium text-slate-500">{t('cp_kpi_shipped')}</div>
                  <div className="mt-2 font-mono text-2xl font-semibold text-emerald-700 tabular-nums">
                    {shippedCount}
                  </div>
                </div>
                <div className="rounded-xl border border-slate-200 bg-white p-5">
                  <div className="text-xs font-medium text-slate-500">{t('cp_kpi_stock')}</div>
                  <div className="mt-2 font-mono text-2xl font-semibold text-slate-900 tabular-nums">
                    {totalStockUnits}
                  </div>
                  <div className="mt-1 text-xs text-slate-500">
                    {activeProducts.length} {t('cli_products').toLowerCase()}
                  </div>
                </div>
                <div className="rounded-xl border border-slate-200 bg-white p-5">
                  <div className="text-xs font-medium text-slate-500">{t('cp_kpi_invoices')}</div>
                  <div className="mt-2 font-mono text-2xl font-semibold text-blue-700 tabular-nums">
                    {formatMoney(totalInvoiced)}
                  </div>
                  <div className="mt-1 text-xs text-slate-500">{invoices.length}</div>
                </div>
              </div>

              <div className="overflow-hidden rounded-xl border border-slate-200 bg-white">
                <div className="flex items-center justify-between border-b border-slate-200 px-5 py-4">
                  <h2 className="text-sm font-semibold text-slate-900">{t('cp_nav_orders')}</h2>
                  <button
                    type="button"
                    onClick={() => setTab('orders')}
                    className="text-xs font-medium text-blue-700 hover:text-blue-900"
                  >
                    {t('dash_view_all')}
                  </button>
                </div>
                {orders.length === 0 ? (
                  <div className="py-10 text-center text-sm text-slate-500">{t('cp_no_orders')}</div>
                ) : (
                  <div className="overflow-x-auto">
                    <table className="w-full text-left text-sm">
                      <thead className="border-b border-slate-200 bg-slate-50 text-xs font-medium text-slate-500">
                        <tr>
                          <th className="px-5 py-3">{t('ord_col_order')}</th>
                          <th className="px-4 py-3">{t('ord_col_recipient')}</th>
                          <th className="px-4 py-3">{t('ord_col_items')}</th>
                          <th className="px-4 py-3">{t('status')}</th>
                          <th className="px-5 py-3 text-right">{t('ord_col_service')}</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {orders.slice(0, 6).map((o) => {
                          const meta = ORDER_STATUS_META[o.status];
                          return (
                            <tr key={o.id}>
                              <td className="px-5 py-3">
                                <div className="font-mono text-xs font-semibold text-slate-900">
                                  {o.orderNumber}
                                </div>
                                <div className="text-[11px] text-slate-500">
                                  {o.channel} · {formatDateShort(o.createdAt)}
                                </div>
                              </td>
                              <td className="px-4 py-3 text-xs">
                                <div className="font-medium text-slate-900">{o.customerName}</div>
                                <div className="text-slate-500">{o.city}</div>
                              </td>
                              <td className="px-4 py-3 text-xs text-slate-600 max-w-xs truncate">
                                {o.itemsSummary}
                              </td>
                              <td className={`px-4 py-3 text-xs font-semibold ${meta.textClass}`}>
                                {orderStatusLabel(o.status)}
                              </td>
                              <td className="px-5 py-3 text-right font-mono text-xs tabular-nums">
                                {formatMoney(o.totalPackFee)}
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
            </>
          ) : tab === 'orders' ? (
            <div className="overflow-hidden rounded-xl border border-slate-200 bg-white">
              <div className="flex items-center justify-between border-b border-slate-200 px-5 py-4">
                <h2 className="text-sm font-semibold text-slate-900">{t('cp_nav_orders')}</h2>
                <button
                  type="button"
                  onClick={handleOpenNewOrder}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-blue-700 px-3 py-1.5 text-xs font-medium text-white hover:bg-blue-800"
                >
                  <Plus className="h-3.5 w-3.5" />
                  {t('cp_new_order')}
                </button>
              </div>
              {orders.length === 0 ? (
                <div className="py-12 text-center text-sm text-slate-500">{t('cp_no_orders')}</div>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-sm">
                    <thead className="border-b border-slate-200 bg-slate-50 text-xs font-medium text-slate-500">
                      <tr>
                        <th className="px-5 py-3">{t('ord_col_order')}</th>
                        <th className="px-4 py-3">{t('ord_col_recipient')}</th>
                        <th className="px-4 py-3">{t('ord_col_items')}</th>
                        <th className="px-4 py-3">{t('courier')}</th>
                        <th className="px-4 py-3">{t('status')}</th>
                        <th className="px-5 py-3 text-right">COD</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {orders.map((o) => {
                        const meta = ORDER_STATUS_META[o.status];
                        return (
                          <tr key={o.id} className="hover:bg-slate-50/70">
                            <td className="px-5 py-3">
                              <div className="font-mono text-xs font-semibold text-slate-900">
                                {o.orderNumber}
                              </div>
                              <div className="text-[11px] text-slate-500">
                                {formatDateShort(o.createdAt)}
                              </div>
                            </td>
                            <td className="px-4 py-3 text-xs">
                              <div className="font-medium text-slate-900">{o.customerName}</div>
                              <div className="text-slate-500">
                                {o.shippingAddress}, {o.city}
                              </div>
                            </td>
                            <td className="px-4 py-3 text-xs text-slate-700 max-w-xs truncate">
                              {o.itemsSummary}
                            </td>
                            <td className="px-4 py-3 text-xs">
                              <div>{o.courier}</div>
                              {o.trackingNumber && (
                                <div className="font-mono text-[11px] text-blue-700">
                                  {o.trackingNumber}
                                </div>
                              )}
                            </td>
                            <td className={`px-4 py-3 text-xs font-semibold ${meta.textClass}`}>
                              {orderStatusLabel(o.status)}
                            </td>
                            <td className="px-5 py-3 text-right font-mono text-xs tabular-nums">
                              {formatMoney(o.codAmount)}
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          ) : tab === 'products' ? (
            <div className="overflow-hidden rounded-xl border border-slate-200 bg-white">
              <div className="border-b border-slate-200 px-5 py-4">
                <h2 className="text-sm font-semibold text-slate-900">{t('cp_nav_products')}</h2>
              </div>
              {products.length === 0 ? (
                <div className="py-12 text-center text-sm text-slate-500">{t('cp_no_products')}</div>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-sm">
                    <thead className="border-b border-slate-200 bg-slate-50 text-xs font-medium text-slate-500">
                      <tr>
                        <th className="px-5 py-3">{t('inv_col_product')}</th>
                        <th className="px-4 py-3">SKU</th>
                        <th className="px-4 py-3">{t('inv_col_shelf')}</th>
                        <th className="px-4 py-3 text-right">{t('inv_col_price')}</th>
                        <th className="px-5 py-3 text-right">{t('inv_col_stock')}</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {products.map((p) => {
                        const isLow = p.stockQty <= p.lowStockThreshold;
                        return (
                          <tr key={p.id}>
                            <td className="px-5 py-3">
                              <div className="font-medium text-slate-900">{p.name}</div>
                              <div className="text-[11px] text-slate-500">{p.category}</div>
                            </td>
                            <td className="px-4 py-3 font-mono text-xs text-slate-700">{p.sku}</td>
                            <td className="px-4 py-3 font-mono text-xs text-slate-600">
                              {p.location}
                            </td>
                            <td className="px-4 py-3 text-right font-mono text-xs tabular-nums">
                              {formatMoney(p.unitPrice)}
                            </td>
                            <td
                              className={`px-5 py-3 text-right font-mono text-xs font-semibold tabular-nums ${
                                p.stockQty === 0
                                  ? 'text-red-700'
                                  : isLow
                                  ? 'text-amber-700'
                                  : 'text-emerald-700'
                              }`}
                            >
                              {p.stockQty} {t('pcs')}
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          ) : tab === 'invoices' ? (
            <div className="overflow-hidden rounded-xl border border-slate-200 bg-white">
              <div className="border-b border-slate-200 px-5 py-4">
                <h2 className="text-sm font-semibold text-slate-900">{t('cp_nav_invoices')}</h2>
              </div>
              {invoices.length === 0 ? (
                <div className="py-12 text-center text-sm text-slate-500">{t('cp_no_invoices')}</div>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-sm">
                    <thead className="border-b border-slate-200 bg-slate-50 text-xs font-medium text-slate-500">
                      <tr>
                        <th className="px-5 py-3">{t('bill_col_inv_no')}</th>
                        <th className="px-4 py-3">{t('bill_period')}</th>
                        <th className="px-4 py-3 text-right">{t('cli_orders')}</th>
                        <th className="px-4 py-3 text-right">{t('total')}</th>
                        <th className="px-4 py-3">{t('status')}</th>
                        <th className="px-5 py-3 text-right">{t('print')}</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {invoices.map((inv) => (
                        <tr key={inv.id}>
                          <td className="px-5 py-3 font-mono text-xs font-semibold text-slate-900">
                            {inv.invoiceNumber}
                          </td>
                          <td className="px-4 py-3 text-xs text-slate-600">{inv.periodLabel}</td>
                          <td className="px-4 py-3 text-right font-mono text-xs tabular-nums">
                            {inv.orderCount}
                          </td>
                          <td className="px-4 py-3 text-right font-mono text-xs font-semibold tabular-nums">
                            {formatMoney(inv.totalAmount)}
                          </td>
                          <td className="px-4 py-3 text-xs font-semibold text-slate-700">
                            {invoiceStatusLabel(inv.status)}
                          </td>
                          <td className="px-5 py-3 text-right">
                            <button
                              type="button"
                              onClick={() => setPreviewInvoice(inv)}
                              className="inline-flex items-center gap-1 rounded-md border border-slate-200 px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-50"
                            >
                              <Printer className="h-3.5 w-3.5" />
                              {t('print')}
                            </button>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          ) : (
            <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
              <div className="rounded-xl border border-slate-200 bg-white p-6 space-y-3 text-sm">
                <h2 className="text-base font-semibold text-slate-900">{t('cp_nav_profile')}</h2>
                <div className="grid grid-cols-2 gap-3 text-xs pt-2">
                  <div>
                    <div className="text-slate-500">{t('auth_business_name')}</div>
                    <div className="mt-0.5 font-semibold text-slate-900">
                      {clientDoc?.name || profile.businessName}
                    </div>
                  </div>
                  <div>
                    <div className="text-slate-500">{t('auth_contact_person')}</div>
                    <div className="mt-0.5 font-medium text-slate-900">
                      {clientDoc?.contactPerson || profile.contactPerson || '—'}
                    </div>
                  </div>
                  <div>
                    <div className="text-slate-500">{t('auth_email_label')}</div>
                    <div className="mt-0.5 text-slate-900">{clientDoc?.email || user.email}</div>
                  </div>
                  <div>
                    <div className="text-slate-500">{t('auth_phone_label')}</div>
                    <div className="mt-0.5 font-mono text-slate-900">
                      {clientDoc?.phone || profile.phone || '—'}
                    </div>
                  </div>
                  <div className="col-span-2">
                    <div className="text-slate-500">{t('auth_channels_label')}</div>
                    <div className="mt-0.5 text-slate-900">
                      {(clientDoc?.channels || profile.channels || []).join(' · ')}
                    </div>
                  </div>
                  <div className="col-span-2">
                    <div className="text-slate-500">{t('auth_courier_label')}</div>
                    <div className="mt-0.5 text-slate-900">
                      {clientDoc?.defaultCourier || profile.defaultCourier}
                    </div>
                  </div>
                </div>
              </div>

              {clientDoc && (
                <div className="rounded-xl border border-slate-200 bg-white p-6">
                  <h2 className="text-base font-semibold text-slate-900">{t('cp_rates_title')}</h2>
                  <div className="mt-4 space-y-2.5 text-sm">
                    <div className="flex justify-between border-b border-slate-100 pb-2">
                      <span className="text-slate-600">{t('cp_base_fee')}</span>
                      <span className="font-mono font-semibold tabular-nums">
                        {formatMoney(clientDoc.basePackFee)}
                      </span>
                    </div>
                    <div className="flex justify-between border-b border-slate-100 pb-2">
                      <span className="text-slate-600">{t('cp_extra_fee')}</span>
                      <span className="font-mono font-semibold tabular-nums">
                        {formatMoney(clientDoc.extraItemFee)}
                      </span>
                    </div>
                    <div className="flex justify-between border-b border-slate-100 pb-2">
                      <span className="text-slate-600">{t('cp_storage_fee')}</span>
                      <span className="font-mono font-semibold tabular-nums">
                        {formatMoney(clientDoc.storageFeePerUnit)}
                      </span>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-slate-600">Kuti S / M / L</span>
                      <span className="font-mono text-xs font-semibold tabular-nums">
                        {formatMoney(clientDoc.boxFeeSmall)} / {formatMoney(clientDoc.boxFeeMedium)} /{' '}
                        {formatMoney(clientDoc.boxFeeLarge)}
                      </span>
                    </div>
                  </div>
                </div>
              )}
            </div>
          )}
        </main>
      </div>

      {/* New Order Modal */}
      {newOrderOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/45 p-4 backdrop-blur-[2px]">
          <div className="flex max-h-[90vh] w-full max-w-xl flex-col rounded-xl border border-slate-200 bg-white shadow-xl">
            <div className="flex items-center justify-between border-b border-slate-200 px-6 py-4">
              <h2 className="text-base font-semibold text-slate-900">{t('cp_new_order')}</h2>
              <button
                type="button"
                onClick={() => setNewOrderOpen(false)}
                className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
            <form onSubmit={handleCreateOrder} className="flex-1 overflow-y-auto px-6 py-5 space-y-4">
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div>
                  <label className="block text-xs font-medium text-slate-700">{t('ord_col_order')}</label>
                  <input
                    required
                    value={orderNumber}
                    onChange={(e) => setOrderNumber(e.target.value)}
                    className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2 font-mono text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700">{t('channel')}</label>
                  <select
                    value={channel}
                    onChange={(e) => setChannel(e.target.value as OrderChannel)}
                    className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm"
                  >
                    {ALL_CHANNELS.map((ch) => (
                      <option key={ch} value={ch}>
                        {ch}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700">{t('recipient')} *</label>
                  <input
                    required
                    value={customerName}
                    onChange={(e) => setCustomerName(e.target.value)}
                    className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700">{t('auth_phone_label')}</label>
                  <input
                    value={customerPhone}
                    onChange={(e) => setCustomerPhone(e.target.value)}
                    className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2 font-mono text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700">{t('auth_address_label')} *</label>
                  <input
                    required
                    value={shippingAddress}
                    onChange={(e) => setShippingAddress(e.target.value)}
                    className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700">{t('city')} *</label>
                  <input
                    required
                    value={city}
                    onChange={(e) => setCity(e.target.value)}
                    className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700">{t('courier')}</label>
                  <select
                    value={courier}
                    onChange={(e) => setCourier(e.target.value)}
                    className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm"
                  >
                    {ALL_COURIERS.map((cr) => (
                      <option key={cr} value={cr}>
                        {cr}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700">
                    COD (EUR) — {formatMoney(computedCod)}
                  </label>
                  <input
                    type="number"
                    step="0.01"
                    min="0"
                    value={codAmount}
                    onChange={(e) => setCodAmount(e.target.value)}
                    placeholder={computedCod.toFixed(2)}
                    className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2 font-mono text-sm"
                  />
                </div>
              </div>

              <div className="rounded-lg border border-slate-200 p-4">
                <div className="mb-2 flex items-center justify-between">
                  <span className="text-xs font-semibold text-slate-700">{t('ord_col_items')}</span>
                  <button
                    type="button"
                    disabled={activeProducts.length === 0}
                    onClick={() =>
                      activeProducts[0] &&
                      setLines((prev) => [...prev, { productId: activeProducts[0].id, quantity: 1 }])
                    }
                    className="inline-flex items-center gap-1 rounded-md border border-slate-200 px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-40"
                  >
                    <Plus className="h-3.5 w-3.5" />
                    {t('inv_add_product')}
                  </button>
                </div>
                {activeProducts.length === 0 ? (
                  <p className="text-xs text-amber-700">{t('cp_no_products')}</p>
                ) : (
                  <div className="space-y-2">
                    {lines.map((line, idx) => (
                      <div key={idx} className="flex items-center gap-2">
                        <select
                          value={line.productId}
                          onChange={(e) =>
                            setLines((prev) =>
                              prev.map((it, i) => (i === idx ? { ...it, productId: e.target.value } : it))
                            )
                          }
                          className="flex-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-sm"
                        >
                          {activeProducts.map((p) => (
                            <option key={p.id} value={p.id}>
                              {p.name} ({p.sku}) — {p.stockQty} {t('pcs')}
                            </option>
                          ))}
                        </select>
                        <input
                          type="number"
                          min={1}
                          max={999}
                          value={line.quantity}
                          onChange={(e) =>
                            setLines((prev) =>
                              prev.map((it, i) =>
                                i === idx ? { ...it, quantity: Math.max(1, Number(e.target.value) || 1) } : it
                              )
                            )
                          }
                          className="w-20 rounded-lg border border-slate-200 px-2.5 py-1.5 font-mono text-sm"
                        />
                        <button
                          type="button"
                          onClick={() => setLines((prev) => prev.filter((_, i) => i !== idx))}
                          className="rounded-md p-1.5 text-slate-400 hover:bg-red-50 hover:text-red-600"
                        >
                          <Trash2 className="h-4 w-4" />
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700">{t('notes')}</label>
                <input
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2 text-sm"
                />
              </div>

              <div className="flex justify-end gap-2 border-t border-slate-200 pt-4">
                <button
                  type="button"
                  onClick={() => setNewOrderOpen(false)}
                  className="rounded-lg border border-slate-200 px-4 py-2 text-sm font-medium text-slate-700"
                >
                  {t('cancel')}
                </button>
                <button
                  type="submit"
                  disabled={busyOrder || activeProducts.length === 0}
                  className="inline-flex items-center gap-2 rounded-lg bg-blue-700 px-4 py-2 text-sm font-medium text-white hover:bg-blue-800 disabled:opacity-50"
                >
                  {busyOrder && <Loader2 className="h-4 w-4 animate-spin" />}
                  {t('cp_new_order')}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Printable Invoice Modal */}
      {previewInvoice && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4 backdrop-blur-[2px]">
          <div className="flex max-h-[90vh] w-full max-w-2xl flex-col rounded-xl border border-slate-200 bg-white shadow-xl">
            <div className="no-print flex items-center justify-between border-b border-slate-200 px-6 py-4">
              <h2 className="text-base font-semibold text-slate-900">{t('bill_invoice_preview')}</h2>
              <button
                type="button"
                onClick={() => setPreviewInvoice(null)}
                className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
            <div className="print-area flex-1 overflow-y-auto p-8 text-slate-900">
              <div className="flex items-start justify-between border-b-2 border-slate-900 pb-6">
                <div>
                  <div className="text-xl font-bold">PAKETO MK</div>
                  <div className="mt-1 text-xs text-slate-600">{previewInvoice.clientName}</div>
                </div>
                <div className="text-right">
                  <div className="font-mono text-sm font-bold">{previewInvoice.invoiceNumber}</div>
                  <div className="text-xs text-slate-600">
                    {t('date')}: {formatDateOnly(previewInvoice.createdAt)}
                  </div>
                </div>
              </div>
              <table className="mt-6 w-full text-left text-sm">
                <thead>
                  <tr className="border-b border-slate-300 text-xs font-semibold text-slate-600">
                    <th className="py-2">{t('bill_service_desc')}</th>
                    <th className="py-2 text-right">{t('bill_qty')}</th>
                    <th className="py-2 text-right">{t('bill_amount')}</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200">
                  <tr>
                    <td className="py-2.5">{t('bill_line_base_pack')}</td>
                    <td className="py-2.5 text-right font-mono">{previewInvoice.orderCount}</td>
                    <td className="py-2.5 text-right font-mono">{formatMoney(previewInvoice.basePackTotal)}</td>
                  </tr>
                  <tr>
                    <td className="py-2.5">{t('bill_line_extra_items')}</td>
                    <td className="py-2.5 text-right font-mono">{previewInvoice.extraItemsCount}</td>
                    <td className="py-2.5 text-right font-mono">{formatMoney(previewInvoice.extraItemTotal)}</td>
                  </tr>
                  <tr>
                    <td className="py-2.5">{t('bill_line_materials')}</td>
                    <td className="py-2.5 text-right font-mono">{previewInvoice.orderCount}</td>
                    <td className="py-2.5 text-right font-mono">{formatMoney(previewInvoice.packagingTotal)}</td>
                  </tr>
                  <tr>
                    <td className="py-2.5">{t('bill_line_storage')}</td>
                    <td className="py-2.5 text-right font-mono">{previewInvoice.storageUnits}</td>
                    <td className="py-2.5 text-right font-mono">{formatMoney(previewInvoice.storageTotal)}</td>
                  </tr>
                </tbody>
              </table>
              <div className="ml-auto mt-6 w-64 space-y-1.5 border-t border-slate-300 pt-3 text-sm">
                <div className="flex justify-between text-slate-600">
                  <span>{t('subtotal')}</span>
                  <span className="font-mono">{formatMoney(previewInvoice.subtotal)}</span>
                </div>
                <div className="flex justify-between text-slate-600">
                  <span>{t('vat')}</span>
                  <span className="font-mono">{formatMoney(previewInvoice.vatAmount)}</span>
                </div>
                <div className="flex justify-between border-t border-slate-900 pt-2 font-bold">
                  <span>{t('total')}</span>
                  <span className="font-mono">{formatMoney(previewInvoice.totalAmount)}</span>
                </div>
              </div>
            </div>
            <div className="no-print flex justify-end gap-2 border-t border-slate-200 px-6 py-4">
              <button
                type="button"
                onClick={() => setPreviewInvoice(null)}
                className="rounded-lg border border-slate-200 px-4 py-2 text-sm font-medium text-slate-700"
              >
                {t('close')}
              </button>
              <button
                type="button"
                onClick={() => window.print()}
                className="inline-flex items-center gap-2 rounded-lg bg-blue-700 px-4 py-2 text-sm font-medium text-white hover:bg-blue-800"
              >
                <Printer className="h-4 w-4" />
                {t('bill_print_invoice')}
              </button>
            </div>
          </div>
        </div>
      )}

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
