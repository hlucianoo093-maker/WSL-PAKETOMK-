import { useMemo, useState } from 'react';
import { CloudDownload, Loader2, Plus, Trash2, X } from 'lucide-react';
import {
  ALL_CHANNELS,
  ALL_COURIERS,
  type ClientBusiness,
  type CourierConfig,
  type CourierConnection,
  type OrderChannel,
  type Product,
} from '../types/wms';
import { useSettings } from '../contexts/SettingsContext';
import {
  autoSyncOrderIfConnected,
  createOrderWithItems,
  generateChannelOrdersBatch,
} from '../services/wmsService';

interface ImportOrderModalProps {
  clients: ClientBusiness[];
  products: Product[];
  couriers?: CourierConfig[];
  connections?: CourierConnection[];
  defaultClientId?: string;
  onClose: () => void;
  onToast: (msg: string, kind?: 'ok' | 'err') => void;
}

export function ImportOrderModal({
  clients,
  products,
  couriers = [],
  connections = [],
  defaultClientId,
  onClose,
  onToast,
}: ImportOrderModalProps) {
  const { formatMoney } = useSettings();
  const [tab, setTab] = useState<'channel' | 'manual'>('channel');
  const [clientId, setClientId] = useState<string>(
    defaultClientId && defaultClientId !== 'all' ? defaultClientId : clients[0]?.id || ''
  );
  const [channel, setChannel] = useState<OrderChannel>('Shopify');
  const [syncCount, setSyncCount] = useState<number>(2);
  const [jsonPayload, setJsonPayload] = useState('');
  const [busy, setBusy] = useState(false);

  // Manual order state
  const selectedClient = useMemo(
    () => clients.find((c) => c.id === clientId),
    [clients, clientId]
  );
  const clientProducts = useMemo(
    () => products.filter((p) => p.clientId === clientId && p.active),
    [products, clientId]
  );

  const courierOptions = useMemo(() => {
    const activeNames = couriers.filter((c) => c.active).map((c) => c.name);
    const merged = activeNames.length > 0 ? activeNames : ALL_COURIERS;
    if (selectedClient?.defaultCourier && !merged.includes(selectedClient.defaultCourier)) {
      return [selectedClient.defaultCourier, ...merged];
    }
    return merged;
  }, [couriers, selectedClient]);

  const [orderNumber, setOrderNumber] = useState(
    `ORD-${Math.floor(1000 + Math.random() * 8999)}`
  );
  const [customerName, setCustomerName] = useState('');
  const [customerPhone, setCustomerPhone] = useState('');
  const [shippingAddress, setShippingAddress] = useState('');
  const [city, setCity] = useState('Shkup');
  const [courier, setCourier] = useState(selectedClient?.defaultCourier || courierOptions[0]);
  const [codAmount, setCodAmount] = useState('');
  const [notes, setNotes] = useState('');
  const [lines, setLines] = useState<{ productId: string; quantity: number }[]>([]);

  const handleAddLine = () => {
    const first = clientProducts[0];
    if (!first) return;
    setLines((prev) => [...prev, { productId: first.id, quantity: 1 }]);
  };

  const handleRemoveLine = (idx: number) => {
    setLines((prev) => prev.filter((_, i) => i !== idx));
  };

  const computedCod = useMemo(() => {
    return lines.reduce((sum, l) => {
      const p = clientProducts.find((cp) => cp.id === l.productId);
      return sum + (p ? p.unitPrice * l.quantity : 0);
    }, 0);
  }, [lines, clientProducts]);

  const handleChannelSync = async () => {
    if (!selectedClient) {
      onToast('Zgjidhni një klient të vlefshëm.', 'err');
      return;
    }
    setBusy(true);
    try {
      if (jsonPayload.trim()) {
        // Parse custom JSON order payload (Shopify/WooCommerce webhook format or simplified array)
        const parsed = JSON.parse(jsonPayload);
        const list = Array.isArray(parsed) ? parsed : [parsed];
        let created = 0;
        for (const raw of list) {
          const ordNum = String(
            raw.order_number || raw.name || raw.number || `${channel.slice(0, 3).toUpperCase()}-${Math.floor(1000 + Math.random() * 8999)}`
          );
          const custName = raw.customerName
            ? String(raw.customerName)
            : raw.customer?.first_name
            ? `${raw.customer?.first_name || ''} ${raw.customer?.last_name || ''}`.trim()
            : raw.billing?.first_name
            ? `${raw.billing?.first_name || ''} ${raw.billing?.last_name || ''}`.trim()
            : 'Klient Online';
          const custPhone = String(raw.customerPhone || raw.shipping_address?.phone || raw.billing?.phone || '');
          const addr = String(raw.shippingAddress || raw.shipping_address?.address1 || raw.shipping?.address_1 || 'Adresa nga platforma');
          const cty = String(raw.city || raw.shipping_address?.city || raw.shipping?.city || 'Tiranë');
          const matchedItems: { product: Product; quantity: number }[] = [];
          const rawItems = Array.isArray(raw.items || raw.line_items) ? raw.items || raw.line_items : [];
          for (const ri of rawItems) {
            const skuMatch = clientProducts.find(
              (p) => p.sku.toLowerCase() === String(ri.sku || '').toLowerCase()
            );
            const fallback = skuMatch || clientProducts[0];
            if (fallback) {
              matchedItems.push({ product: fallback, quantity: Math.max(1, Number(ri.quantity || 1)) });
            }
          }
          if (matchedItems.length === 0 && clientProducts[0]) {
            matchedItems.push({ product: clientProducts[0], quantity: 1 });
          }
          if (matchedItems.length === 0) {
            throw new Error('Klienti nuk ka produkte për të lidhur porosinë.');
          }
          const cod = Number(raw.codAmount || raw.total_price || raw.total || 0);
          const orderInput = {
            client: selectedClient,
            orderNumber: ordNum,
            externalRef: String(raw.id || ordNum),
            channel,
            customerName: custName || 'Klient Online',
            customerPhone: custPhone,
            shippingAddress: addr,
            city: cty,
            courier: selectedClient.defaultCourier,
            codAmount: cod,
            notes: `Importuar me JSON nga ${channel}`,
            items: matchedItems,
          };
          const createdId = await createOrderWithItems(orderInput);
          await autoSyncOrderIfConnected(createdId, orderInput, couriers, connections);
          created++;
        }
        onToast(`U importuan ${created} porosi nga ${channel}.`);
        onClose();
      } else {
        const count = await generateChannelOrdersBatch(
          selectedClient,
          channel,
          products,
          Math.max(1, Math.min(5, syncCount))
        );
        onToast(`U sinkronizuan ${count} porosi të reja nga ${channel}.`);
        onClose();
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Importi dështoi.';
      onToast(msg, 'err');
    } finally {
      setBusy(false);
    }
  };

  const handleManualCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedClient) {
      onToast('Zgjidhni një klient.', 'err');
      return;
    }
    if (!customerName.trim() || !shippingAddress.trim() || !city.trim()) {
      onToast('Plotësoni emrin, adresën dhe qytetin e marrësit.', 'err');
      return;
    }
    const validItems = lines
      .map((l) => {
        const p = clientProducts.find((cp) => cp.id === l.productId);
        return p ? { product: p, quantity: Math.max(1, l.quantity) } : null;
      })
      .filter((x): x is { product: Product; quantity: number } => Boolean(x));

    if (validItems.length === 0) {
      onToast('Shtoni të paktën një produkt në porosi.', 'err');
      return;
    }

    setBusy(true);
    try {
      const orderInput = {
        client: selectedClient,
        orderNumber: orderNumber.trim() || `MAN-${Math.floor(1000 + Math.random() * 8999)}`,
        channel,
        customerName: customerName.trim(),
        customerPhone: customerPhone.trim(),
        shippingAddress: shippingAddress.trim(),
        city: city.trim(),
        courier,
        codAmount: codAmount !== '' ? Number(codAmount) : Number(computedCod.toFixed(2)),
        notes: notes.trim(),
        items: validItems,
      };
      const orderId = await createOrderWithItems(orderInput);
      const syncRes = await autoSyncOrderIfConnected(orderId, orderInput, couriers, connections);
      if (syncRes?.ok) {
        onToast(
          `Porosia ${orderInput.orderNumber} u regjistrua & sinkronizua te ${courier} (${syncRes.trackingNumber}).`
        );
      } else if (syncRes && !syncRes.ok) {
        onToast(
          `Porosia ${orderInput.orderNumber} u ruajt, por sinkronizimi me kargo dështoi: ${syncRes.error}`,
          'err'
        );
      } else {
        onToast(`Porosia ${orderInput.orderNumber} u regjistrua.`);
      }
      onClose();
    } catch {
      onToast('Nuk u arrit krijimi i porosisë.', 'err');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/45 p-4 backdrop-blur-[2px]">
      <div className="flex max-h-[90vh] w-full max-w-2xl flex-col rounded-xl border border-slate-200 bg-white shadow-xl">
        <div className="flex items-center justify-between border-b border-slate-200 px-6 py-4">
          <div>
            <h2 className="text-base font-semibold text-slate-900">Pranimi &amp; Importi i Porosive</h2>
            <p className="text-xs text-slate-500">
              Importoni nga platformat e-commerce ose regjistroni porosi manuale
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100 hover:text-slate-900"
            aria-label="Mbyll"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="border-b border-slate-200 px-6 pt-3">
          <div className="inline-flex rounded-lg bg-slate-100 p-1">
            <button
              type="button"
              onClick={() => setTab('channel')}
              className={`rounded-md px-4 py-1.5 text-xs font-medium transition-colors whitespace-nowrap ${
                tab === 'channel'
                  ? 'bg-white text-slate-900 shadow-sm'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Sinkronizim Automatik / JSON
            </button>
            <button
              type="button"
              onClick={() => setTab('manual')}
              className={`rounded-md px-4 py-1.5 text-xs font-medium transition-colors whitespace-nowrap ${
                tab === 'manual'
                  ? 'bg-white text-slate-900 shadow-sm'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Porosi Manuale
            </button>
          </div>
          <div className="h-3" />
        </div>

        <div className="flex-1 overflow-y-auto px-6 py-5">
          {clients.length === 0 ? (
            <div className="py-8 text-center text-sm text-slate-600">
              Krijoni fillimisht të paktën një klient dhe një produkt përpara se të importoni porosi.
            </div>
          ) : tab === 'channel' ? (
            <div className="space-y-4">
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <div>
                  <label className="block text-xs font-medium text-slate-700">Klienti (Dyqani)</label>
                  <select
                    value={clientId}
                    onChange={(e) => setClientId(e.target.value)}
                    className="mt-1.5 w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 focus:border-blue-600 focus:outline-none"
                  >
                    {clients.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.name}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700">Platforma burim</label>
                  <select
                    value={channel}
                    onChange={(e) => setChannel(e.target.value as OrderChannel)}
                    className="mt-1.5 w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 focus:border-blue-600 focus:outline-none"
                  >
                    {ALL_CHANNELS.filter((c) => c !== 'Manuale').map((ch) => (
                      <option key={ch} value={ch}>
                        {ch}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700">
                  Numri i porosive për simulim sinkronizimi (1–5)
                </label>
                <input
                  type="number"
                  min={1}
                  max={5}
                  value={syncCount}
                  onChange={(e) => setSyncCount(Number(e.target.value) || 1)}
                  className="mt-1.5 w-32 rounded-lg border border-slate-200 px-3 py-2 font-mono text-sm text-slate-900 tabular-nums focus:border-blue-600 focus:outline-none"
                />
                <p className="mt-1 text-xs text-slate-500">
                  Përdor produktet reale të klientit ({clientProducts.length} produkte aktive në stok).
                </p>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700">
                  Ose ngjisni payload JSON nga Shopify / WooCommerce (opsionale)
                </label>
                <textarea
                  rows={5}
                  value={jsonPayload}
                  onChange={(e) => setJsonPayload(e.target.value)}
                  placeholder={`{\n  "order_number": "SHP-9041",\n  "customerName": "Ana Leka",\n  "shippingAddress": "Rr. Kavajës 14",\n  "city": "Tiranë",\n  "codAmount": 49.00,\n  "items": [{ "sku": "${clientProducts[0]?.sku || 'SKU-001'}", "quantity": 1 }]\n}`}
                  className="mt-1.5 w-full rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 font-mono text-xs text-slate-800 focus:border-blue-600 focus:bg-white focus:outline-none"
                />
              </div>

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={onClose}
                  className="rounded-lg border border-slate-200 px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
                >
                  Anulo
                </button>
                <button
                  type="button"
                  disabled={busy || clientProducts.length === 0}
                  onClick={handleChannelSync}
                  className="inline-flex items-center gap-2 rounded-lg bg-blue-700 px-4 py-2 text-sm font-medium text-white hover:bg-blue-800 disabled:opacity-50 whitespace-nowrap"
                >
                  {busy ? (
                    <Loader2 className="h-4 w-4 animate-spin" />
                  ) : (
                    <CloudDownload className="h-4 w-4" />
                  )}
                  Importo Porositë
                </button>
              </div>
            </div>
          ) : (
            <form onSubmit={handleManualCreate} className="space-y-4">
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
                <div>
                  <label className="block text-xs font-medium text-slate-700">Klienti</label>
                  <select
                    value={clientId}
                    onChange={(e) => {
                      setClientId(e.target.value);
                      setLines([]);
                      const found = clients.find((c) => c.id === e.target.value);
                      if (found) setCourier(found.defaultCourier);
                    }}
                    className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm focus:border-blue-600 focus:outline-none"
                  >
                    {clients.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.name}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700">Kanali</label>
                  <select
                    value={channel}
                    onChange={(e) => setChannel(e.target.value as OrderChannel)}
                    className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm focus:border-blue-600 focus:outline-none"
                  >
                    {ALL_CHANNELS.map((ch) => (
                      <option key={ch} value={ch}>
                        {ch}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700">Nr. Porosisë</label>
                  <input
                    required
                    value={orderNumber}
                    onChange={(e) => setOrderNumber(e.target.value)}
                    className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2 font-mono text-sm focus:border-blue-600 focus:outline-none"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <div>
                  <label className="block text-xs font-medium text-slate-700">Emri i Marrësit *</label>
                  <input
                    required
                    value={customerName}
                    onChange={(e) => setCustomerName(e.target.value)}
                    placeholder="p.sh. Gentiana Rama"
                    className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2 text-sm focus:border-blue-600 focus:outline-none"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700">Telefoni</label>
                  <input
                    value={customerPhone}
                    onChange={(e) => setCustomerPhone(e.target.value)}
                    placeholder="+355 69 ..."
                    className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2 font-mono text-sm focus:border-blue-600 focus:outline-none"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
                <div className="sm:col-span-2">
                  <label className="block text-xs font-medium text-slate-700">Adresa *</label>
                  <input
                    required
                    value={shippingAddress}
                    onChange={(e) => setShippingAddress(e.target.value)}
                    placeholder="Rruga, pallati, apartamenti"
                    className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2 text-sm focus:border-blue-600 focus:outline-none"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700">Qyteti *</label>
                  <input
                    required
                    value={city}
                    onChange={(e) => setCity(e.target.value)}
                    className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2 text-sm focus:border-blue-600 focus:outline-none"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <div>
                  <label className="block text-xs font-medium text-slate-700">Korrieri</label>
                  <select
                    value={courier}
                    onChange={(e) => setCourier(e.target.value)}
                    className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm focus:border-blue-600 focus:outline-none"
                  >
                    {courierOptions.map((cr) => (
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
                    className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2 font-mono text-sm tabular-nums focus:border-blue-600 focus:outline-none"
                  />
                </div>
              </div>

              {/* Line Items */}
              <div className="rounded-lg border border-slate-200 p-4">
                <div className="mb-3 flex items-center justify-between">
                  <span className="text-xs font-semibold text-slate-700">Artikujt e porosisë</span>
                  <button
                    type="button"
                    disabled={clientProducts.length === 0}
                    onClick={handleAddLine}
                    className="inline-flex items-center gap-1 rounded-md border border-slate-200 px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-40 whitespace-nowrap"
                  >
                    <Plus className="h-3.5 w-3.5" />
                    Shto produkt
                  </button>
                </div>
                {clientProducts.length === 0 ? (
                  <p className="text-xs text-amber-700">
                    Ky klient nuk ka produkte aktive në magazinë.
                  </p>
                ) : lines.length === 0 ? (
                  <p className="text-xs text-slate-500">Klikoni “Shto produkt” për të zgjedhur artikujt.</p>
                ) : (
                  <div className="space-y-2">
                    {lines.map((line, idx) => {
                      const prod = clientProducts.find((p) => p.id === line.productId);
                      return (
                        <div key={idx} className="flex items-center gap-2">
                          <select
                            value={line.productId}
                            onChange={(e) =>
                              setLines((prev) =>
                                prev.map((it, i) =>
                                  i === idx ? { ...it, productId: e.target.value } : it
                                )
                              )
                            }
                            className="flex-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-sm focus:border-blue-600 focus:outline-none"
                          >
                            {clientProducts.map((p) => (
                              <option key={p.id} value={p.id}>
                                {p.name} ({p.sku}) — Stok: {p.stockQty}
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
                                  i === idx
                                    ? { ...it, quantity: Math.max(1, Number(e.target.value) || 1) }
                                    : it
                                )
                              )
                            }
                            className="w-20 rounded-lg border border-slate-200 px-2.5 py-1.5 font-mono text-sm tabular-nums focus:border-blue-600 focus:outline-none"
                          />
                          {prod && prod.stockQty < line.quantity && (
                            <span className="text-xs font-medium text-red-600 whitespace-nowrap">
                              Stok i pamjaftueshëm
                            </span>
                          )}
                          <button
                            type="button"
                            onClick={() => handleRemoveLine(idx)}
                            className="rounded-md p-1.5 text-slate-400 hover:bg-red-50 hover:text-red-600"
                            aria-label="Hiq artikullin"
                          >
                            <Trash2 className="h-4 w-4" />
                          </button>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700">Shënime (opsionale)</label>
                <input
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  placeholder="p.sh. Thirrni klientin 30 min para dorëzimit"
                  className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2 text-sm focus:border-blue-600 focus:outline-none"
                />
              </div>

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={onClose}
                  className="rounded-lg border border-slate-200 px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
                >
                  Anulo
                </button>
                <button
                  type="submit"
                  disabled={busy}
                  className="inline-flex items-center gap-2 rounded-lg bg-blue-700 px-4 py-2 text-sm font-medium text-white hover:bg-blue-800 disabled:opacity-50 whitespace-nowrap"
                >
                  {busy && <Loader2 className="h-4 w-4 animate-spin" />}
                  Regjistro Porosinë
                </button>
              </div>
            </form>
          )}
        </div>
      </div>
    </div>
  );
}
