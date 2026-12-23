import 'dotenv/config';
import express, { type Request, type Response } from 'express';
import dns from 'node:dns/promises';
import net from 'node:net';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT) || 3000;
const REQUEST_TIMEOUT_MS = 10_000;
const BLOCKED_KEYS = new Set(['__proto__', 'constructor', 'prototype']);

function isPrivateIpv4(ip: string): boolean {
  const parts = ip.split('.').map(Number);
  if (parts.length !== 4 || parts.some((n) => Number.isNaN(n) || n < 0 || n > 255)) {
    return true;
  }
  const [a, b] = parts;
  if (a === 0 || a === 10 || a === 127) return true;
  if (a === 169 && b === 254) return true;
  if (a === 172 && b >= 16 && b <= 31) return true;
  if (a === 192 && b === 168) return true;
  if (a === 100 && b >= 64 && b <= 127) return true;
  if (a >= 224) return true;
  return false;
}

function isPrivateIp(ip: string): boolean {
  const family = net.isIP(ip);
  if (family === 4) return isPrivateIpv4(ip);
  if (family === 6) {
    const normalized = ip.toLowerCase();
    if (normalized === '::1' || normalized === '::') return true;
    if (normalized.startsWith('fc') || normalized.startsWith('fd')) return true;
    if (normalized.startsWith('fe80:')) return true;
    if (normalized.startsWith('::ffff:')) {
      return isPrivateIpv4(normalized.slice('::ffff:'.length));
    }
    return false;
  }
  return true;
}

async function validateCourierUrl(rawBase: string, rawPath = ''): Promise<URL> {
  const base = String(rawBase || '').trim();
  if (!base) {
    throw new Error('URL e API-së së korrierit mungon.');
  }
  let target: URL;
  try {
    const normalizedPath = String(rawPath || '').trim();
    if (normalizedPath) {
      const joined = base.replace(/\/+$/, '') + '/' + normalizedPath.replace(/^\/+/, '');
      target = new URL(joined);
    } else {
      target = new URL(base);
    }
  } catch {
    throw new Error('URL e korrierit nuk është e vlefshme.');
  }

  if (target.protocol !== 'https:' && target.protocol !== 'http:') {
    throw new Error('Lejohen vetëm adresat http:// ose https://.');
  }

  if (target.username || target.password) {
    throw new Error('URL nuk duhet të përmbajë kredenciale.');
  }

  const host = target.hostname.toLowerCase();
  if (
    host === 'localhost' ||
    host.endsWith('.localhost') ||
    host.endsWith('.local') ||
    host.endsWith('.internal')
  ) {
    throw new Error('Adresa lokale ose private nuk lejohen.');
  }

  if (net.isIP(host)) {
    if (isPrivateIp(host)) {
      throw new Error('IP private ose lokale nuk lejohen.');
    }
  } else {
    try {
      const resolved = await dns.lookup(host, { all: true });
      if (!resolved.length || resolved.some((r) => isPrivateIp(r.address))) {
        throw new Error('Serveri i korrierit tregon drejt një rrjeti privat.');
      }
    } catch (err) {
      if (err instanceof Error && err.message.includes('privat')) {
        throw err;
      }
      throw new Error('Nuk u arrit të verifikohet domeni i korrierit (DNS).');
    }
  }

  return target;
}

function buildAuthHeaders(
  authType: unknown,
  token: unknown,
  headerName: unknown
): Record<string, string> {
  const cleanToken = String(token || '').trim();
  const type = String(authType || 'bearer');
  if (type === 'none' || !cleanToken) return {};
  if (cleanToken.length > 500 || /[\r\n]/.test(cleanToken)) {
    throw new Error('Token-i API nuk është i vlefshëm.');
  }
  if (type === 'bearer') {
    return { Authorization: `Bearer ${cleanToken}` };
  }
  if (type === 'api_key_header') {
    return { 'X-API-Key': cleanToken };
  }
  const cleanHeader = String(headerName || '').trim();
  if (!cleanHeader || !/^[a-zA-Z0-9-]+$/.test(cleanHeader) || cleanHeader.length > 64) {
    throw new Error('Emri i header-it të autorizimit nuk është i vlefshëm.');
  }
  return { [cleanHeader]: cleanToken };
}

function readNestedField(obj: unknown, pathStr: string): string | null {
  if (!obj || typeof obj !== 'object' || !pathStr) return null;
  const parts = pathStr
    .split('.')
    .map((p) => p.trim())
    .filter(Boolean);
  let cur: unknown = obj;
  for (const part of parts) {
    if (BLOCKED_KEYS.has(part)) return null;
    if (cur && typeof cur === 'object' && part in (cur as Record<string, unknown>)) {
      cur = (cur as Record<string, unknown>)[part];
    } else {
      return null;
    }
  }
  if (typeof cur === 'string' || typeof cur === 'number') {
    const val = String(cur).trim();
    return val ? val.slice(0, 120) : null;
  }
  return null;
}

function extractTrackingAndExternalId(
  payload: unknown,
  configuredPath?: string
): { trackingNumber: string | null; externalId: string | null } {
  const candidates = [
    configuredPath || '',
    'trackingNumber',
    'tracking_number',
    'barcode',
    'awb',
    'waybill',
    'shipment_code',
    'data.trackingNumber',
    'data.tracking_number',
    'data.barcode',
    'data.awb',
    'shipment.trackingNumber',
    'shipment.barcode',
    'result.tracking_number',
    'result.barcode',
  ].filter(Boolean);

  let trackingNumber: string | null = null;
  for (const c of candidates) {
    const v = readNestedField(payload, c);
    if (v) {
      trackingNumber = v;
      break;
    }
  }

  const idCandidates = ['id', 'externalId', 'external_id', 'shipment_id', 'data.id', 'data.shipment_id'];
  let externalId: string | null = null;
  for (const c of idCandidates) {
    const v = readNestedField(payload, c);
    if (v) {
      externalId = v;
      break;
    }
  }

  return { trackingNumber, externalId };
}

function clampString(val: unknown, maxLen: number): string {
  return String(val ?? '').trim().slice(0, maxLen);
}

function safeNumber(val: unknown, fallback = 0): number {
  const n = Number(val);
  return Number.isFinite(n) && n >= 0 ? Number(n.toFixed(3)) : fallback;
}

async function startServer() {
  const app = express();
  app.disable('x-powered-by');
  app.use(express.json({ limit: '100kb' }));

  app.post('/api/courier/test', async (req: Request, res: Response) => {
    try {
      const { apiBaseUrl, authType, authHeaderName, apiToken } = req.body || {};
      const targetUrl = await validateCourierUrl(String(apiBaseUrl || ''));
      const authHeaders = buildAuthHeaders(authType, apiToken, authHeaderName);

      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);
      try {
        const upstream = await fetch(targetUrl.toString(), {
          method: 'HEAD',
          headers: {
            Accept: 'application/json',
            ...authHeaders,
          },
          redirect: 'manual',
          signal: controller.signal,
        });
        const reachable = upstream.status < 500 && upstream.status !== 401 && upstream.status !== 403;
        res.json({
          ok: reachable || upstream.status === 405 || upstream.status === 404,
          status: upstream.status,
          authRejected: upstream.status === 401 || upstream.status === 403,
        });
      } finally {
        clearTimeout(timer);
      }
    } catch (err) {
      const message =
        err instanceof Error && err.name === 'AbortError'
          ? 'Koha e lidhjes me korrierin skadoi.'
          : err instanceof Error
          ? err.message
          : 'Testi i lidhjes dështoi.';
      res.status(400).json({ ok: false, error: message });
    }
  });

  app.post('/api/courier/register', async (req: Request, res: Response) => {
    try {
      const body = req.body || {};
      const courier = body.courier || {};
      const connection = body.connection || {};
      const order = body.order || {};

      const orderNumber = clampString(order.orderNumber, 64);
      const proposedBarcode = clampString(order.trackingNumber, 80);
      if (!orderNumber) {
        res.status(400).json({ ok: false, error: 'Numri i porosisë mungon.' });
        return;
      }

      const targetUrl = await validateCourierUrl(
        String(courier.apiBaseUrl || ''),
        String(courier.apiCreateOrderPath || '')
      );
      const authHeaders = buildAuthHeaders(
        courier.authType,
        connection.apiToken,
        courier.authHeaderName
      );

      const outboundPayload = {
        source: 'PAKETO_MK',
        accountCode: clampString(connection.accountCode, 120) || undefined,
        orderNumber,
        externalReference: clampString(order.externalRef || orderNumber, 80),
        barcode: proposedBarcode || orderNumber,
        trackingNumber: proposedBarcode || orderNumber,
        recipient: {
          name: clampString(order.customerName, 140),
          phone: clampString(order.customerPhone, 40),
          email: clampString(order.customerEmail, 200) || undefined,
          address: clampString(order.shippingAddress, 240),
          city: clampString(order.city, 80),
          country: clampString(courier.country || 'MK', 10),
        },
        package: {
          weightKg: safeNumber(order.totalWeightKg, 0.5),
          itemCount: Math.max(1, Math.round(safeNumber(order.totalUnits, 1))),
          description: clampString(order.itemsSummary, 300),
          codAmount: safeNumber(order.codAmount, 0),
          currency: 'EUR',
          notes: clampString(order.notes, 500) || undefined,
        },
      };

      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);
      let upstream: globalThis.Response;
      try {
        upstream = await fetch(targetUrl.toString(), {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Accept: 'application/json',
            ...authHeaders,
          },
          body: JSON.stringify(outboundPayload),
          redirect: 'manual',
          signal: controller.signal,
        });
      } finally {
        clearTimeout(timer);
      }

      const rawText = await upstream.text();
      let parsed: unknown = null;
      try {
        parsed = rawText ? JSON.parse(rawText) : null;
      } catch {
        parsed = null;
      }

      if (!upstream.ok) {
        res.status(502).json({
          ok: false,
          status: upstream.status,
          error: `Kargoja ktheu gabim HTTP ${upstream.status}. Kontrolloni token-in dhe URL-në e API-së.`,
        });
        return;
      }

      const extracted = extractTrackingAndExternalId(
        parsed,
        clampString(courier.trackingFieldPath, 120)
      );

      res.json({
        ok: true,
        status: upstream.status,
        trackingNumber: extracted.trackingNumber || proposedBarcode || orderNumber,
        externalId: extracted.externalId || orderNumber,
        barcodeMatched: Boolean(extracted.trackingNumber),
      });
    } catch (err) {
      const message =
        err instanceof Error && err.name === 'AbortError'
          ? 'Koha e pritjes nga API e kargos skadoi.'
          : err instanceof Error
          ? err.message
          : 'Regjistrimi te kargoja dështoi.';
      res.status(400).json({ ok: false, error: message });
    }
  });

  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(__dirname, 'dist');
    app.use(express.static(distPath));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`PAKETO MK server running on http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
