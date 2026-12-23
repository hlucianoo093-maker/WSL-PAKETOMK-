import { useMemo, useState } from 'react';
import {
  CheckCircle2,
  Download,
  FilePlus2,
  Loader2,
  Printer,
  ReceiptText,
  Trash2,
  X,
} from 'lucide-react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Legend,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import {
  formatDateOnly,
  type ClientBusiness,
  type Invoice,
  type InvoiceStatus,
  type Order,
  type Product,
} from '../types/wms';
import { useSettings } from '../contexts/SettingsContext';
import {
  createInvoice,
  deleteInvoice,
  updateInvoiceStatus,
} from '../services/wmsService';
import { downloadCsv } from '../lib/csv';

interface BillingViewProps {
  clients: ClientBusiness[];
  products: Product[];
  orders: Order[];
  invoices: Invoice[];
  activeClientId: string;
  onToast: (msg: string, kind?: 'ok' | 'err') => void;
}

interface BillingRow {
  client: ClientBusiness;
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
}

export function BillingView({
  clients,
  products,
  orders,
  invoices,
  activeClientId,
  onToast,
}: BillingViewProps) {
  const {
    t,
    lang,
    currency,
    exchangeRate,
    vatPercent,
    warehouseName,
    companyAddress,
    companyTaxId,
    currencySymbol,
    formatMoney,
    convertAmount,
    invoiceStatusLabel,
  } = useSettings();
  const [period, setPeriod] = useState<'current_month' | 'last_month' | 'all'>('all');
  const [busyClientId, setBusyClientId] = useState<string | null>(null);
  const [previewInvoice, setPreviewInvoice] = useState<Invoice | null>(null);

  const periodLabel = useMemo(() => {
    const now = new Date();
    const fmt = new Intl.DateTimeFormat(lang === 'mk' ? 'mk-MK' : 'sq-AL', {
      month: 'long',
      year: 'numeric',
    });
    if (period === 'current_month') return fmt.format(now);
    if (period === 'last_month') {
      const prev = new Date(now.getFullYear(), now.getMonth() - 1, 1);
      return fmt.format(prev);
    }
    return t('bill_period_all');
  }, [period, lang, t]);

  const rows: BillingRow[] = useMemo(() => {
    const now = new Date();
    const curMonth = now.getMonth();
    const curYear = now.getFullYear();
    const prevDate = new Date(curYear, curMonth - 1, 1);

    return clients
      .filter((c) => activeClientId === 'all' || c.id === activeClientId)
      .map((client) => {
        const billableOrders = orders.filter((o) => {
          if (o.clientId !== client.id) return false;
          if (!['packed', 'ready_to_ship', 'shipped'].includes(o.status)) return false;
          if (period === 'all') return true;
          const d = (o.packedAt || o.createdAt)?.toDate?.();
          if (!d) return period === 'current_month';
          if (period === 'current_month') {
            return d.getMonth() === curMonth && d.getFullYear() === curYear;
          }
          return d.getMonth() === prevDate.getMonth() && d.getFullYear() === prevDate.getFullYear();
        });

        const orderCount = billableOrders.length;
        const extraItemsCount = billableOrders.reduce(
          (sum, o) => sum + Math.max(0, o.totalUnits - 1),
          0
        );
        const basePackTotal = Number(
          billableOrders.reduce((sum, o) => sum + o.basePackFee, 0).toFixed(2)
        );
        const extraItemTotal = Number(
          billableOrders.reduce((sum, o) => sum + o.extraItemFee, 0).toFixed(2)
        );
        const packagingTotal = Number(
          billableOrders.reduce((sum, o) => sum + o.packagingCost, 0).toFixed(2)
        );

        const storageUnits = products
          .filter((p) => p.clientId === client.id && p.active)
          .reduce((sum, p) => sum + p.stockQty, 0);
        const storageTotal = Number((storageUnits * client.storageFeePerUnit).toFixed(2));

        const subtotal = Number(
          (basePackTotal + extraItemTotal + packagingTotal + storageTotal).toFixed(2)
        );
        const vatAmount = Number(((subtotal * vatPercent) / 100).toFixed(2));
        const totalAmount = Number((subtotal + vatAmount).toFixed(2));

        return {
          client,
          orderCount,
          extraItemsCount,
          storageUnits,
          basePackTotal,
          extraItemTotal,
          packagingTotal,
          storageTotal,
          subtotal,
          vatAmount,
          totalAmount,
        };
      });
  }, [clients, products, orders, activeClientId, period, vatPercent]);

  const totals = useMemo(() => {
    return rows.reduce(
      (acc, r) => ({
        orders: acc.orders + r.orderCount,
        pack: acc.pack + r.basePackTotal + r.extraItemTotal,
        materials: acc.materials + r.packagingTotal,
        storage: acc.storage + r.storageTotal,
        grandTotal: acc.grandTotal + r.totalAmount,
      }),
      { orders: 0, pack: 0, materials: 0, storage: 0, grandTotal: 0 }
    );
  }, [rows]);

  const chartData = useMemo(
    () =>
      rows.map((r) => ({
        klienti: r.client.name.length > 14 ? `${r.client.name.slice(0, 14)}…` : r.client.name,
        paketim: Number(convertAmount(r.basePackTotal + r.extraItemTotal).toFixed(2)),
        ambalazh: Number(convertAmount(r.packagingTotal).toFixed(2)),
        magazinim: Number(convertAmount(r.storageTotal).toFixed(2)),
      })),
    [rows, convertAmount]
  );

  const visibleInvoices = useMemo(
    () => invoices.filter((inv) => activeClientId === 'all' || inv.clientId === activeClientId),
    [invoices, activeClientId]
  );

  const handleExportCsv = () => {
    const fmtCsvNum = (eur: number) =>
      currency === 'MKD' ? String(Math.round(eur * exchangeRate)) : eur.toFixed(2);
    downloadCsv(
      `raporti-faturimit-${currency.toLowerCase()}-${new Date().toISOString().slice(0, 10)}.csv`,
      [
        t('client'),
        'Periudha',
        t('bill_packed_orders'),
        'Artikuj Shtese',
        t('units'),
        `Paketim Baze (${currency})`,
        `Artikuj Shtese (${currency})`,
        `Ambalazh (${currency})`,
        `Magazinim (${currency})`,
        `${t('subtotal')} (${currency})`,
        `${t('vat')} ${vatPercent}% (${currency})`,
        `${t('total')} (${currency})`,
      ],
      rows.map((r) => [
        r.client.name,
        periodLabel,
        r.orderCount,
        r.extraItemsCount,
        r.storageUnits,
        fmtCsvNum(r.basePackTotal),
        fmtCsvNum(r.extraItemTotal),
        fmtCsvNum(r.packagingTotal),
        fmtCsvNum(r.storageTotal),
        fmtCsvNum(r.subtotal),
        fmtCsvNum(r.vatAmount),
        fmtCsvNum(r.totalAmount),
      ])
    );
    onToast(lang === 'mk' ? 'CSV извештајот е преземен.' : 'Raporti CSV u shkarkua.');
  };

  const handleCreateInvoice = async (row: BillingRow) => {
    setBusyClientId(row.client.id);
    try {
      await createInvoice({
        clientId: row.client.id,
        clientName: row.client.name,
        periodLabel,
        orderCount: row.orderCount,
        extraItemsCount: row.extraItemsCount,
        storageUnits: row.storageUnits,
        basePackTotal: row.basePackTotal,
        extraItemTotal: row.extraItemTotal,
        packagingTotal: row.packagingTotal,
        storageTotal: row.storageTotal,
        vatPercent,
        notes: t('bill_invoice_note'),
      });
      onToast(
        lang === 'mk'
          ? `Фактурата за ${row.client.name} е зачувана.`
          : `Fatura për ${row.client.name} u ruajt.`
      );
    } catch {
      onToast(lang === 'mk' ? 'Фактурата не беше креирана.' : 'Nuk u krijua fatura.', 'err');
    } finally {
      setBusyClientId(null);
    }
  };

  const handleStatusChange = async (inv: Invoice, status: InvoiceStatus) => {
    try {
      await updateInvoiceStatus(inv.id, status);
      onToast(`Statusi i faturës ${inv.invoiceNumber} u përditësua.`);
    } catch {
      onToast('Ndryshimi i statusit dështoi.', 'err');
    }
  };

  const handleDeleteInvoice = async (inv: Invoice) => {
    try {
      await deleteInvoice(inv.id);
      onToast(`Fatura ${inv.invoiceNumber} u fshi.`);
    } catch {
      onToast('Fshirja e faturës dështoi.', 'err');
    }
  };

  return (
    <div className="space-y-6">
      {/* Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="inline-flex rounded-lg bg-slate-100 p-1">
          <button
            type="button"
            onClick={() => setPeriod('all')}
            className={`rounded-md px-3.5 py-1.5 text-xs font-medium whitespace-nowrap ${
              period === 'all' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            {t('bill_period_all')}
          </button>
          <button
            type="button"
            onClick={() => setPeriod('current_month')}
            className={`rounded-md px-3.5 py-1.5 text-xs font-medium whitespace-nowrap ${
              period === 'current_month'
                ? 'bg-white text-slate-900 shadow-sm'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            {t('bill_period_cur')}
          </button>
          <button
            type="button"
            onClick={() => setPeriod('last_month')}
            className={`rounded-md px-3.5 py-1.5 text-xs font-medium whitespace-nowrap ${
              period === 'last_month'
                ? 'bg-white text-slate-900 shadow-sm'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            {t('bill_period_prev')}
          </button>
        </div>

        <button
          type="button"
          onClick={handleExportCsv}
          className="inline-flex items-center gap-2 rounded-lg border border-slate-200 bg-white px-4 py-2 text-sm font-medium text-slate-800 hover:bg-slate-50 whitespace-nowrap"
        >
          <Download className="h-4 w-4" />
          {t('bill_export_csv')} ({currency})
        </button>
      </div>

      {/* Summary KPIs */}
      <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        <div className="rounded-xl border border-slate-200 bg-white p-5">
          <div className="text-xs font-medium text-slate-500">{t('bill_packed_orders')}</div>
          <div className="mt-2 font-mono text-2xl font-semibold text-slate-900 tabular-nums">
            {totals.orders}
          </div>
          <div className="mt-1 text-xs text-slate-500">{periodLabel}</div>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white p-5">
          <div className="text-xs font-medium text-slate-500">{t('bill_packing_service')}</div>
          <div className="mt-2 font-mono text-2xl font-semibold text-slate-900 tabular-nums">
            {formatMoney(totals.pack)}
          </div>
          <div className="mt-1 text-xs text-slate-500">
            {currency === 'MKD' ? `1 EUR = ${exchangeRate} ден` : 'EUR'}
          </div>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white p-5">
          <div className="text-xs font-medium text-slate-500">{t('bill_materials_storage')}</div>
          <div className="mt-2 font-mono text-2xl font-semibold text-slate-900 tabular-nums">
            {formatMoney(totals.materials + totals.storage)}
          </div>
          <div className="mt-1 text-xs text-slate-500">
            {formatMoney(totals.materials)} + {formatMoney(totals.storage)}
          </div>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white p-5">
          <div className="text-xs font-medium text-slate-500">
            {t('bill_total_vat')} ({vatPercent}%)
          </div>
          <div className="mt-2 font-mono text-2xl font-semibold text-blue-700 tabular-nums">
            {formatMoney(totals.grandTotal)}
          </div>
          <div className="mt-1 text-xs text-slate-500">{rows.length} {t('dash_active_clients')}</div>
        </div>
      </div>

      {/* Breakdown Table */}
      <div className="overflow-hidden rounded-xl border border-slate-200 bg-white">
        <div className="border-b border-slate-200 px-6 py-4">
          <h2 className="text-sm font-semibold text-slate-900">
            {t('bill_breakdown_title')}
          </h2>
          <p className="text-xs text-slate-500">
            {t('bill_breakdown_sub')}
          </p>
        </div>
        {rows.length === 0 ? (
          <div className="py-12 text-center text-sm text-slate-500">
            {t('bill_empty_clients')}
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="border-b border-slate-200 bg-slate-50 text-xs font-medium text-slate-500">
                <tr>
                  <th className="px-5 py-3">{t('client')}</th>
                  <th className="px-3 py-3 text-right">{t('cli_orders')}</th>
                  <th className="px-3 py-3 text-right">{t('bill_extra_items')}</th>
                  <th className="px-3 py-3 text-right">{t('bill_stock_units')}</th>
                  <th className="px-3 py-3 text-right">{t('bill_col_packing')}</th>
                  <th className="px-3 py-3 text-right">{t('bill_col_materials')}</th>
                  <th className="px-3 py-3 text-right">{t('bill_col_storage')}</th>
                  <th className="px-3 py-3 text-right">{t('vat')} {vatPercent}%</th>
                  <th className="px-3 py-3 text-right">{t('total')}</th>
                  <th className="px-5 py-3 text-right">{t('bill_col_invoice')}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {rows.map((r) => (
                  <tr key={r.client.id} className="hover:bg-slate-50/70">
                    <td className="px-5 py-3 font-medium text-slate-900">{r.client.name}</td>
                    <td className="px-3 py-3 text-right font-mono text-xs tabular-nums">
                      {r.orderCount}
                    </td>
                    <td className="px-3 py-3 text-right font-mono text-xs tabular-nums">
                      {r.extraItemsCount}
                    </td>
                    <td className="px-3 py-3 text-right font-mono text-xs tabular-nums">
                      {r.storageUnits}
                    </td>
                    <td className="px-3 py-3 text-right font-mono text-xs tabular-nums">
                      {formatMoney(r.basePackTotal + r.extraItemTotal)}
                    </td>
                    <td className="px-3 py-3 text-right font-mono text-xs tabular-nums">
                      {formatMoney(r.packagingTotal)}
                    </td>
                    <td className="px-3 py-3 text-right font-mono text-xs tabular-nums">
                      {formatMoney(r.storageTotal)}
                    </td>
                    <td className="px-3 py-3 text-right font-mono text-xs text-slate-600 tabular-nums">
                      {formatMoney(r.vatAmount)}
                    </td>
                    <td className="px-3 py-3 text-right font-mono text-xs font-semibold text-slate-900 tabular-nums">
                      {formatMoney(r.totalAmount)}
                    </td>
                    <td className="px-5 py-3 text-right">
                      <button
                        type="button"
                        disabled={busyClientId === r.client.id}
                        onClick={() => handleCreateInvoice(r)}
                        className="inline-flex items-center gap-1.5 rounded-lg bg-slate-900 px-3 py-1.5 text-xs font-medium text-white hover:bg-slate-800 disabled:opacity-50 whitespace-nowrap"
                      >
                        {busyClientId === r.client.id ? (
                          <Loader2 className="h-3.5 w-3.5 animate-spin" />
                        ) : (
                          <FilePlus2 className="h-3.5 w-3.5" />
                        )}
                        {t('bill_create_invoice')}
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Revenue Composition Chart */}
      {chartData.length > 0 && (
        <div className="rounded-xl border border-slate-200 bg-white p-6">
          <h2 className="mb-4 text-sm font-semibold text-slate-900">
            {t('bill_chart_title')} ({currencySymbol})
          </h2>
          <div className="h-64 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={chartData} margin={{ top: 8, right: 8, left: -12, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#e2e8f0" />
                <XAxis dataKey="klienti" tick={{ fill: '#64748b', fontSize: 12 }} axisLine={false} tickLine={false} />
                <YAxis tick={{ fill: '#64748b', fontSize: 12 }} axisLine={false} tickLine={false} />
                <Tooltip
                  formatter={(v) => `${Number(v ?? 0).toLocaleString()} ${currencySymbol}`}
                  contentStyle={{ borderRadius: '8px', border: '1px solid #e2e8f0', fontSize: '12px' }}
                />
                <Legend wrapperStyle={{ fontSize: '12px' }} />
                <Bar dataKey="paketim" name={t('bill_series_pack')} stackId="a" fill="#1d4ed8" maxBarSize={50} />
                <Bar dataKey="ambalazh" name={t('bill_series_materials')} stackId="a" fill="#475569" maxBarSize={50} />
                <Bar dataKey="magazinim" name={t('bill_series_storage')} stackId="a" fill="#94a3b8" radius={[6, 6, 0, 0]} maxBarSize={50} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>
      )}

      {/* Saved Invoices */}
      <div className="overflow-hidden rounded-xl border border-slate-200 bg-white">
        <div className="border-b border-slate-200 px-6 py-4">
          <h2 className="text-sm font-semibold text-slate-900">{t('bill_saved_invoices')}</h2>
        </div>
        {visibleInvoices.length === 0 ? (
          <div className="py-12 text-center">
            <ReceiptText className="mx-auto h-9 w-9 text-slate-400" />
            <p className="mt-2 text-sm text-slate-600">{t('bill_empty_invoices')}</p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="border-b border-slate-200 bg-slate-50 text-xs font-medium text-slate-500">
                <tr>
                  <th className="px-5 py-3">{t('bill_col_inv_no')}</th>
                  <th className="px-4 py-3">{t('client')}</th>
                  <th className="px-4 py-3">{t('bill_period')}</th>
                  <th className="px-4 py-3 text-right">{t('cli_orders')}</th>
                  <th className="px-4 py-3 text-right">{t('total')}</th>
                  <th className="px-4 py-3">{t('status')}</th>
                  <th className="px-5 py-3 text-right">{t('actions')}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {visibleInvoices.map((inv) => {
                  const statusColor =
                    inv.status === 'paid'
                      ? 'text-emerald-700'
                      : inv.status === 'sent'
                      ? 'text-blue-700'
                      : 'text-slate-600';
                  return (
                    <tr key={inv.id} className="hover:bg-slate-50/70">
                      <td className="px-5 py-3 font-mono text-xs font-semibold text-slate-900 tabular-nums">
                        {inv.invoiceNumber}
                      </td>
                      <td className="px-4 py-3 text-xs font-medium text-slate-900">
                        {inv.clientName}
                      </td>
                      <td className="px-4 py-3 text-xs text-slate-600">{inv.periodLabel}</td>
                      <td className="px-4 py-3 text-right font-mono text-xs tabular-nums">
                        {inv.orderCount}
                      </td>
                      <td className="px-4 py-3 text-right font-mono text-xs font-semibold text-slate-900 tabular-nums">
                        {formatMoney(inv.totalAmount)}
                      </td>
                      <td className={`px-4 py-3 text-xs font-semibold ${statusColor}`}>
                        {invoiceStatusLabel(inv.status)}
                      </td>
                      <td className="px-5 py-3">
                        <div className="flex items-center justify-end gap-2">
                          <button
                            type="button"
                            onClick={() => setPreviewInvoice(inv)}
                            className="inline-flex items-center gap-1 rounded-md border border-slate-200 px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-50 whitespace-nowrap"
                          >
                            <Printer className="h-3.5 w-3.5" />
                            {t('print')}
                          </button>
                          {inv.status === 'draft' && (
                            <>
                              <button
                                type="button"
                                onClick={() => handleStatusChange(inv, 'sent')}
                                className="rounded-md bg-blue-50 px-2.5 py-1 text-xs font-medium text-blue-700 hover:bg-blue-100 whitespace-nowrap"
                              >
                                {t('bill_send')}
                              </button>
                              <button
                                type="button"
                                onClick={() => handleDeleteInvoice(inv)}
                                className="rounded-md p-1.5 text-slate-400 hover:bg-red-50 hover:text-red-700"
                                aria-label={t('delete')}
                              >
                                <Trash2 className="h-3.5 w-3.5" />
                              </button>
                            </>
                          )}
                          {inv.status === 'sent' && (
                            <button
                              type="button"
                              onClick={() => handleStatusChange(inv, 'paid')}
                              className="inline-flex items-center gap-1 rounded-md bg-emerald-50 px-2.5 py-1 text-xs font-medium text-emerald-700 hover:bg-emerald-100 whitespace-nowrap"
                            >
                              <CheckCircle2 className="h-3.5 w-3.5" />
                              {t('bill_mark_paid')}
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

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
                  <div className="text-xl font-bold tracking-tight">{warehouseName}</div>
                  {companyAddress && (
                    <div className="mt-1 text-xs text-slate-600">{companyAddress}</div>
                  )}
                  {companyTaxId && (
                    <div className="mt-0.5 font-mono text-xs text-slate-600">
                      {t('set_tax_id')}: {companyTaxId}
                    </div>
                  )}
                </div>
                <div className="text-right">
                  <div className="font-mono text-sm font-bold">{previewInvoice.invoiceNumber}</div>
                  <div className="mt-1 text-xs text-slate-600">
                    {t('date')}: {formatDateOnly(previewInvoice.createdAt)}
                  </div>
                  <div className="text-xs text-slate-600">
                    {t('status')}: {invoiceStatusLabel(previewInvoice.status)}
                  </div>
                </div>
              </div>

              <div className="mt-6 flex justify-between text-sm">
                <div>
                  <div className="text-xs font-semibold text-slate-500 uppercase">{t('bill_billed_to')}</div>
                  <div className="mt-1 text-base font-semibold">{previewInvoice.clientName}</div>
                </div>
                <div className="text-right">
                  <div className="text-xs font-semibold text-slate-500 uppercase">{t('bill_period')}</div>
                  <div className="mt-1 font-medium">{previewInvoice.periodLabel}</div>
                </div>
              </div>

              <table className="mt-8 w-full text-left text-sm">
                <thead>
                  <tr className="border-b border-slate-300 text-xs font-semibold text-slate-600">
                    <th className="py-2">{t('bill_service_desc')}</th>
                    <th className="py-2 text-right">{t('bill_qty')}</th>
                    <th className="py-2 text-right">{t('bill_amount')}</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200">
                  <tr>
                    <td className="py-3">{t('bill_line_base_pack')}</td>
                    <td className="py-3 text-right font-mono tabular-nums">{previewInvoice.orderCount} {t('orders_word')}</td>
                    <td className="py-3 text-right font-mono tabular-nums">{formatMoney(previewInvoice.basePackTotal)}</td>
                  </tr>
                  <tr>
                    <td className="py-3">{t('bill_line_extra_items')}</td>
                    <td className="py-3 text-right font-mono tabular-nums">{previewInvoice.extraItemsCount} {t('bill_items_word')}</td>
                    <td className="py-3 text-right font-mono tabular-nums">{formatMoney(previewInvoice.extraItemTotal)}</td>
                  </tr>
                  <tr>
                    <td className="py-3">{t('bill_line_materials')}</td>
                    <td className="py-3 text-right font-mono tabular-nums">{previewInvoice.orderCount} {t('bill_packs_word')}</td>
                    <td className="py-3 text-right font-mono tabular-nums">{formatMoney(previewInvoice.packagingTotal)}</td>
                  </tr>
                  <tr>
                    <td className="py-3">{t('bill_line_storage')}</td>
                    <td className="py-3 text-right font-mono tabular-nums">{previewInvoice.storageUnits} {t('units')}</td>
                    <td className="py-3 text-right font-mono tabular-nums">{formatMoney(previewInvoice.storageTotal)}</td>
                  </tr>
                </tbody>
              </table>

              <div className="ml-auto mt-6 w-64 space-y-2 border-t border-slate-300 pt-4 text-sm">
                <div className="flex justify-between text-slate-600">
                  <span>{t('subtotal')}</span>
                  <span className="font-mono tabular-nums">{formatMoney(previewInvoice.subtotal)}</span>
                </div>
                <div className="flex justify-between text-slate-600">
                  <span>
                    {t('vat')} (
                    {previewInvoice.subtotal > 0
                      ? Math.round((previewInvoice.vatAmount / previewInvoice.subtotal) * 100)
                      : vatPercent}
                    %)
                  </span>
                  <span className="font-mono tabular-nums">{formatMoney(previewInvoice.vatAmount)}</span>
                </div>
                <div className="flex justify-between border-t border-slate-900 pt-2 text-base font-bold">
                  <span>{t('total')}</span>
                  <span className="font-mono tabular-nums">{formatMoney(previewInvoice.totalAmount)}</span>
                </div>
              </div>
            </div>
            <div className="no-print flex justify-end gap-2 border-t border-slate-200 px-6 py-4">
              <button
                type="button"
                onClick={() => setPreviewInvoice(null)}
                className="rounded-lg border border-slate-200 px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
              >
                {t('close')}
              </button>
              <button
                type="button"
                onClick={() => window.print()}
                className="inline-flex items-center gap-2 rounded-lg bg-blue-700 px-4 py-2 text-sm font-medium text-white hover:bg-blue-800 whitespace-nowrap"
              >
                <Printer className="h-4 w-4" />
                {t('bill_print_invoice')}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
