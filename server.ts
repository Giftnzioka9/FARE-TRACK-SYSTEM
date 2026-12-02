import 'dotenv/config';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import express, { type NextFunction, type Request, type Response } from 'express';
import { getApp, getApps, initializeApp } from 'firebase-admin/app';
import { getAuth } from 'firebase-admin/auth';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PORT = Number(process.env.PORT) || 3000;

interface FirebaseAppletConfig {
  projectId: string;
}

function loadProjectId(): string {
  try {
    const raw = fs.readFileSync(path.resolve(__dirname, 'firebase-applet-config.json'), 'utf-8');
    const parsed = JSON.parse(raw) as FirebaseAppletConfig;
    return parsed.projectId || '';
  } catch {
    return '';
  }
}

const projectId = loadProjectId();
const adminApp = getApps().length
  ? getApp()
  : initializeApp(projectId ? { projectId } : undefined);
const adminAuth = getAuth(adminApp);

interface PublicVehicleDirectoryEntry {
  id: string;
  ownerId: string;
  plateNumber: string;
  nickname: string;
  routeName: string;
  mpesaTill: string;
  defaultFare: number;
  photoUrl?: string;
}

interface PendingStkRequest {
  checkoutRequestId: string;
  mode: 'daraja' | 'preview_stk';
  ownerId: string;
  vehicleId: string;
  plateNumber: string;
  tripId: string;
  amount: number;
  maskedPhone: string;
  stage: string;
  payerRef: string;
  shiftDate: string;
  createdAtMs: number;
  status: 'pending' | 'completed' | 'failed';
  receiptCode?: string;
  failureReason?: string;
}

interface IncomingFareEvent {
  id: string;
  ownerId: string;
  vehicleId: string;
  plateNumber: string;
  tripId: string;
  amount: number;
  mpesaCode: string;
  payerRef: string;
  stage: string;
  shiftDate: string;
  channel: 'M-Pesa Till' | 'M-Pesa Pochi' | 'Cash';
  status: 'Verified' | 'Pending';
  notes: string;
  receivedAtIso: string;
}

// Public non-PII matatu directory keyed by ownerId -> vehicle list
const publicFleetByOwner = new Map<string, PublicVehicleDirectoryEntry[]>();
const pendingStkRequests = new Map<string, PendingStkRequest>();
const incomingFareEvents: IncomingFareEvent[] = [];

const ID_PATTERN = /^[a-zA-Z0-9_\-]+$/;
const PLATE_PATTERN = /^[A-Z0-9 ]+$/;
const DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/;

function cleanEnvVal(raw: string | undefined): string {
  return (raw || '').trim().replace(/^["']|["']$/g, '').trim();
}

function getMpesaConsumerSecret(): string {
  return cleanEnvVal(process.env.MPESA_CONSUMER_SECRET || process.env.MPESA_CONSUMER_SEC);
}

function getMpesaTransactionType(): string {
  return cleanEnvVal(process.env.MPESA_TRANSACTION_TYPE || process.env.MPESA_TRANSACTION_T);
}

function getMpesaCallbackToken(): string {
  return cleanEnvVal(process.env.MPESA_CALLBACK_TOKEN || process.env.MPESA_CALLBACK_TOKE);
}

const OPERATOR_EMAIL = cleanEnvVal(
  process.env.OPERATOR_EMAIL || 'nziokagift016@gmail.com'
).toLowerCase();

function getMissingDarajaKeys(): string[] {
  const missing: string[] = [];
  if (!process.env.MPESA_CONSUMER_KEY || !String(process.env.MPESA_CONSUMER_KEY).trim()) {
    missing.push('MPESA_CONSUMER_KEY');
  }
  if (!getMpesaConsumerSecret()) {
    missing.push('MPESA_CONSUMER_SECRET');
  }
  if (!process.env.MPESA_SHORTCODE || !String(process.env.MPESA_SHORTCODE).trim()) {
    missing.push('MPESA_SHORTCODE');
  }
  if (!process.env.MPESA_PASSKEY || !String(process.env.MPESA_PASSKEY).trim()) {
    missing.push('MPESA_PASSKEY');
  }
  return missing;
}

function isDarajaConfigured(): boolean {
  return getMissingDarajaKeys().length === 0;
}

function resolveBaseUrl(req: Request): string {
  const envUrl = (process.env.APP_URL || '').trim();
  if (envUrl && envUrl !== 'MY_APP_URL' && /^https?:\/\//i.test(envUrl)) {
    return envUrl.replace(/\/+$/, '');
  }
  const forwardedHost = req.get('x-forwarded-host') || req.get('host') || '';
  const proto = req.get('x-forwarded-proto') || req.protocol || 'https';
  if (forwardedHost) {
    return `${proto}://${forwardedHost}`.replace(/\/+$/, '');
  }
  return '';
}

function getDarajaBaseUrl(): string {
  return cleanEnvVal(process.env.MPESA_ENV).toLowerCase() === 'production'
    ? 'https://api.safaricom.co.ke'
    : 'https://sandbox.safaricom.co.ke';
}

function normalizeKenyanPhone(raw: string): string | null {
  const digits = raw.replace(/\D/g, '');
  if (/^254[17]\d{8}$/.test(digits)) return digits;
  if (/^0[17]\d{8}$/.test(digits)) return `254${digits.slice(1)}`;
  if (/^[17]\d{8}$/.test(digits)) return `254${digits}`;
  return null;
}

function maskPhone(normalized254: string): string {
  const local = `0${normalized254.slice(3)}`;
  return `${local.slice(0, 4)}***${local.slice(7)}`;
}

function generateReceiptCode(): string {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let suffix = '';
  const bytes = crypto.randomBytes(7);
  for (let i = 0; i < 7; i += 1) {
    suffix += chars[bytes[i] % chars.length];
  }
  return `UJL${suffix}`;
}

function formatDarajaTimestamp(date = new Date()): string {
  const pad = (n: number) => String(n).padStart(2, '0');
  return (
    String(date.getFullYear()) +
    pad(date.getMonth() + 1) +
    pad(date.getDate()) +
    pad(date.getHours()) +
    pad(date.getMinutes()) +
    pad(date.getSeconds())
  );
}

function getTodayDateString(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

async function fetchDarajaToken(): Promise<string> {
  const key = cleanEnvVal(process.env.MPESA_CONSUMER_KEY);
  const secret = getMpesaConsumerSecret();
  const basic = Buffer.from(`${key}:${secret}`).toString('base64');
  const res = await fetch(
    `${getDarajaBaseUrl()}/oauth/v1/generate?grant_type=client_credentials`,
    {
      headers: { Authorization: `Basic ${basic}` },
    }
  );
  if (!res.ok) {
    const errText = await res.text().catch(() => '');
    throw new Error(`Daraja auth failed (${res.status}). Check MPESA_CONSUMER_KEY, MPESA_CONSUMER_SECRET, and MPESA_ENV. ${errText.slice(0, 120)}`);
  }
  const data = (await res.json()) as { access_token?: string };
  if (!data.access_token) {
    throw new Error('Daraja auth response did not include access_token');
  }
  return data.access_token;
}

interface AuthedRequest extends Request {
  uid?: string;
}

async function requireFirebaseUser(
  req: AuthedRequest,
  res: Response,
  next: NextFunction
): Promise<void> {
  const header = req.headers.authorization || '';
  const token = header.startsWith('Bearer ') ? header.slice(7).trim() : '';
  if (!token) {
    res.status(401).json({ error: 'Missing Authorization Bearer token.' });
    return;
  }
  try {
    const decoded = await adminAuth.verifyIdToken(token);
    const email = (decoded.email || '').trim().toLowerCase();
    if (!decoded.email_verified || !email || email !== OPERATOR_EMAIL) {
      res.status(403).json({ error: 'Only the authorized fleet operator account is permitted.' });
      return;
    }
    req.uid = decoded.uid;
    next();
  } catch {
    res.status(401).json({ error: 'Invalid or expired Firebase ID token.' });
  }
}

async function startServer() {
  const app = express();
  app.use(express.json({ limit: '2mb' }));

  // Check whether an entered email matches the authorized operator email
  app.post('/api/auth/verify-operator-email', (req: Request, res: Response) => {
    const body = req.body as { email?: unknown };
    const email =
      typeof body?.email === 'string'
        ? body.email.trim().toLowerCase().slice(0, 120)
        : '';
    res.json({
      authorized: Boolean(email) && email === OPERATOR_EMAIL,
    });
  });

  // Public integration config status (never returns secrets)
  app.get('/api/mpesa/config-status', (req: Request, res: Response) => {
    const baseUrl = resolveBaseUrl(req);
    const missingKeys = getMissingDarajaKeys();
    res.json({
      darajaConfigured: missingKeys.length === 0,
      missingKeys,
      env: process.env.MPESA_ENV === 'production' ? 'production' : 'sandbox',
      callbackUrl: baseUrl ? `${baseUrl}/api/mpesa/callback` : '/api/mpesa/callback',
    });
  });

  // Authenticated operator publishes non-PII vehicle list for the public Passenger Dashboard
  app.post(
    '/api/mpesa/sync-vehicles',
    requireFirebaseUser,
    (req: AuthedRequest, res: Response) => {
      const uid = req.uid!;
      const body = req.body as { vehicles?: unknown };
      if (!Array.isArray(body.vehicles)) {
        res.status(400).json({ error: 'vehicles array required.' });
        return;
      }

      const photoPattern = /^(|none|preset:[a-z0-9\-]+|data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/=]+|https:\/\/.+)$/;
      const sanitized: PublicVehicleDirectoryEntry[] = [];
      for (const item of body.vehicles.slice(0, 100)) {
        if (!item || typeof item !== 'object') continue;
        const v = item as Record<string, unknown>;
        const id = typeof v.id === 'string' ? v.id.trim() : '';
        const plateNumber =
          typeof v.plateNumber === 'string'
            ? v.plateNumber.toUpperCase().replace(/[^A-Z0-9 ]/g, '').trim().slice(0, 16)
            : '';
        const nickname = typeof v.nickname === 'string' ? v.nickname.trim().slice(0, 48) : '';
        const routeName = typeof v.routeName === 'string' ? v.routeName.trim().slice(0, 64) : '';
        const mpesaTill = typeof v.mpesaTill === 'string' ? v.mpesaTill.trim().slice(0, 24) : '';
        const status = typeof v.status === 'string' ? v.status : 'Active';
        const rawPhoto = typeof v.photoUrl === 'string' ? v.photoUrl.trim() : '';
        const photoUrl =
          rawPhoto.length <= 48000 && photoPattern.test(rawPhoto) ? rawPhoto : '';

        if (!ID_PATTERN.test(id) || plateNumber.length < 4 || status !== 'Active') {
          continue;
        }
        sanitized.push({
          id,
          ownerId: uid,
          plateNumber,
          nickname,
          routeName,
          mpesaTill,
          defaultFare: 100,
          photoUrl,
        });
      }

      publicFleetByOwner.set(uid, sanitized);
      res.json({ synced: sanitized.length });
    }
  );

  // Public non-PII active matatus available for passengers to select & pay
  app.get('/api/mpesa/public-vehicles', (_req: Request, res: Response) => {
    const all: PublicVehicleDirectoryEntry[] = [];
    for (const list of publicFleetByOwner.values()) {
      all.push(...list);
    }
    res.json({ vehicles: all });
  });

  // Initiate STK Push to passenger phone (real Safaricom Daraja if configured, or interactive STK Push prompt in preview)
  app.post('/api/mpesa/pay', async (req: Request, res: Response) => {
    const body = req.body as Record<string, unknown>;
    const ownerId = typeof body.ownerId === 'string' ? body.ownerId.trim() : '';
    const vehicleId = typeof body.vehicleId === 'string' ? body.vehicleId.trim() : '';
    const plateNumber =
      typeof body.plateNumber === 'string'
        ? body.plateNumber.toUpperCase().replace(/[^A-Z0-9 ]/g, '').trim()
        : '';
    const tripId = typeof body.tripId === 'string' ? body.tripId.trim() : '';
    const stage =
      typeof body.stage === 'string' && body.stage.trim().length > 0
        ? body.stage.trim().slice(0, 48)
        : 'Passenger Boarding';
    const rawPhone = typeof body.phone === 'string' ? body.phone.trim() : '';
    const amount = Math.round(Number(body.amount));
    const shiftDate =
      typeof body.shiftDate === 'string' && DATE_PATTERN.test(body.shiftDate)
        ? body.shiftDate
        : getTodayDateString();
    const payerName =
      typeof body.payerRef === 'string' ? body.payerRef.trim().slice(0, 20) : '';

    if (!ID_PATTERN.test(ownerId) || ownerId.length > 128) {
      res.status(400).json({ error: 'Invalid matatu operator reference.' });
      return;
    }
    if (!ID_PATTERN.test(vehicleId) || vehicleId.length > 128) {
      res.status(400).json({ error: 'Invalid vehicle reference.' });
      return;
    }
    if (plateNumber.length < 4 || plateNumber.length > 16 || !PLATE_PATTERN.test(plateNumber)) {
      res.status(400).json({ error: 'Invalid vehicle plate number.' });
      return;
    }
    if (tripId !== '' && (!ID_PATTERN.test(tripId) || tripId.length > 128)) {
      res.status(400).json({ error: 'Invalid trip reference.' });
      return;
    }
    if (!Number.isFinite(amount) || amount < 1 || amount > 500000) {
      res.status(400).json({ error: 'Fare amount must be between KES 1 and KES 500,000.' });
      return;
    }

    const normalizedPhone = normalizeKenyanPhone(rawPhone);
    if (!normalizedPhone) {
      res.status(400).json({ error: 'Enter a valid Kenyan mobile number (e.g., 0712345678).' });
      return;
    }
    const masked = maskPhone(normalizedPhone);
    const payerRef = payerName ? `${masked} (${payerName})`.slice(0, 40) : masked;

    if (isDarajaConfigured()) {
      try {
        const token = await fetchDarajaToken();
        const shortcode = cleanEnvVal(process.env.MPESA_SHORTCODE);
        const partyB = cleanEnvVal(process.env.MPESA_PARTY_B) || shortcode;
        const passkey = cleanEnvVal(process.env.MPESA_PASSKEY);
        const isProd = cleanEnvVal(process.env.MPESA_ENV).toLowerCase() === 'production';
        const configuredTxType = getMpesaTransactionType();
        const transactionType =
          configuredTxType === 'CustomerBuyGoodsOnline' || configuredTxType === 'CustomerPayBillOnline'
            ? configuredTxType
            : shortcode === '174379' || !isProd
              ? 'CustomerPayBillOnline'
              : 'CustomerBuyGoodsOnline';

        const timestamp = formatDarajaTimestamp();
        const password = Buffer.from(`${shortcode}${passkey}${timestamp}`).toString('base64');
        const baseUrl = resolveBaseUrl(req);
        const cbToken = getMpesaCallbackToken();
        const callbackUrl = cbToken
          ? `${baseUrl}/api/mpesa/callback?token=${encodeURIComponent(cbToken)}`
          : `${baseUrl}/api/mpesa/callback`;

        const stkRes = await fetch(`${getDarajaBaseUrl()}/mpesa/stkpush/v1/processrequest`, {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${token}`,
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({
            BusinessShortCode: shortcode,
            Password: password,
            Timestamp: timestamp,
            TransactionType: transactionType,
            Amount: amount,
            PartyA: normalizedPhone,
            PartyB: partyB,
            PhoneNumber: normalizedPhone,
            CallBackURL: callbackUrl,
            AccountReference: plateNumber.replace(/\s+/g, '').slice(0, 12),
            TransactionDesc: `Fare ${plateNumber}`.slice(0, 13),
          }),
        });

        const rawText = await stkRes.text();
        let stkData: {
          CheckoutRequestID?: string;
          ResponseCode?: string;
          CustomerMessage?: string;
          errorMessage?: string;
          errorCode?: string;
        } = {};
        try {
          stkData = JSON.parse(rawText);
        } catch {
          stkData = { errorMessage: rawText.slice(0, 180) };
        }

        if (!stkRes.ok || stkData.ResponseCode !== '0' || !stkData.CheckoutRequestID) {
          const rawErr = stkData.errorMessage || 'M-Pesa STK Push request was rejected by Safaricom.';
          const hint =
            rawErr.toLowerCase().includes('wrong credentials')
              ? `Safaricom returned "Wrong credentials" for STK Push. In Sandbox (${isProd ? 'production' : 'sandbox'}), ensure MPESA_SHORTCODE (use 174379 for Daraja Sandbox) and MPESA_PASSKEY match your Daraja Sandbox Lipa na M-Pesa test credentials.`
              : rawErr;
          res.status(502).json({ error: hint });
          return;
        }

        const record: PendingStkRequest = {
          checkoutRequestId: stkData.CheckoutRequestID,
          mode: 'daraja',
          ownerId,
          vehicleId,
          plateNumber,
          tripId,
          amount,
          maskedPhone: masked,
          stage,
          payerRef,
          shiftDate,
          createdAtMs: Date.now(),
          status: 'pending',
        };
        pendingStkRequests.set(stkData.CheckoutRequestID, record);

        res.json({
          mode: 'daraja',
          status: 'pending',
          checkoutRequestId: stkData.CheckoutRequestID,
          maskedPhone: masked,
          message: stkData.CustomerMessage || 'Check your phone to enter your M-Pesa PIN.',
        });
        return;
      } catch (err) {
        res.status(502).json({
          error: err instanceof Error ? err.message : 'Unable to reach Safaricom Daraja API.',
        });
        return;
      }
    }

    // Preview STK Push Flow (when Daraja keys are not yet configured in Secrets)
    const checkoutRequestId = `ws_CO_${Date.now()}_${crypto.randomBytes(4).toString('hex')}`;
    const previewRecord: PendingStkRequest = {
      checkoutRequestId,
      mode: 'preview_stk',
      ownerId,
      vehicleId,
      plateNumber,
      tripId,
      amount,
      maskedPhone: masked,
      stage,
      payerRef,
      shiftDate,
      createdAtMs: Date.now(),
      status: 'pending',
    };
    pendingStkRequests.set(checkoutRequestId, previewRecord);

    res.json({
      mode: 'preview_stk',
      status: 'pending',
      checkoutRequestId,
      maskedPhone: masked,
      message: `M-Pesa STK Push sent to ${masked}. Confirm final payment on your phone prompt.`,
    });
  });

  // Preview STK Push confirmation endpoint (disabled when live Daraja keys are active)
  app.post('/api/mpesa/confirm-stk', (req: Request, res: Response) => {
    if (isDarajaConfigured()) {
      res.status(403).json({
        error: 'Manual STK confirmation is disabled while live Safaricom Daraja is active.',
      });
      return;
    }

    const body = req.body as { checkoutRequestId?: unknown; action?: unknown };
    const checkoutId =
      typeof body.checkoutRequestId === 'string' ? body.checkoutRequestId.trim() : '';
    const action = body.action === 'cancel' ? 'cancel' : 'confirm';

    if (!ID_PATTERN.test(checkoutId) || !pendingStkRequests.has(checkoutId)) {
      res.status(404).json({ error: 'STK Push session not found or expired.' });
      return;
    }

    const pending = pendingStkRequests.get(checkoutId)!;
    if (pending.mode !== 'preview_stk' || pending.status !== 'pending') {
      res.status(400).json({ error: 'STK Push session is no longer pending.' });
      return;
    }

    if (action === 'cancel') {
      pending.status = 'failed';
      pending.failureReason = 'Request cancelled by passenger on phone prompt.';
      res.json({ status: 'failed', failureReason: pending.failureReason });
      return;
    }

    const receiptCode = generateReceiptCode();
    pending.status = 'completed';
    pending.receiptCode = receiptCode;

    const event: IncomingFareEvent = {
      id: `pay_${Date.now()}_${crypto.randomBytes(3).toString('hex')}`,
      ownerId: pending.ownerId,
      vehicleId: pending.vehicleId,
      plateNumber: pending.plateNumber,
      tripId: pending.tripId,
      amount: pending.amount,
      mpesaCode: receiptCode,
      payerRef: pending.payerRef,
      stage: pending.stage,
      shiftDate: pending.shiftDate,
      channel: 'M-Pesa Till',
      status: 'Verified',
      notes: `Passenger STK Push completed (${pending.maskedPhone})`,
      receivedAtIso: new Date().toISOString(),
    };

    incomingFareEvents.push(event);
    if (incomingFareEvents.length > 500) {
      incomingFareEvents.splice(0, incomingFareEvents.length - 500);
    }

    res.json({
      status: 'completed',
      receiptCode,
      event,
      message: `M-Pesa payment ${receiptCode} confirmed and reflected to matatu system.`,
    });
  });

  // Safaricom Daraja STK Callback Webhook
  app.post('/api/mpesa/callback', (req: Request, res: Response) => {
    const expectedToken = getMpesaCallbackToken();
    if (expectedToken && req.query.token !== expectedToken) {
      res.status(403).json({ ResultCode: 1, ResultDesc: 'Unauthorized callback' });
      return;
    }

    const body = req.body as {
      Body?: {
        stkCallback?: {
          CheckoutRequestID?: string;
          ResultCode?: number;
          ResultDesc?: string;
          CallbackMetadata?: {
            Item?: Array<{ Name?: string; Value?: string | number }>;
          };
        };
      };
    };

    const callback = body?.Body?.stkCallback;
    const checkoutId = callback?.CheckoutRequestID;
    if (!checkoutId || !pendingStkRequests.has(checkoutId)) {
      res.json({ ResultCode: 0, ResultDesc: 'Accepted' });
      return;
    }

    const pending = pendingStkRequests.get(checkoutId)!;
    if (callback.ResultCode === 0) {
      const items = callback.CallbackMetadata?.Item || [];
      const receiptItem = items.find((i) => i.Name === 'MpesaReceiptNumber');
      const amountItem = items.find((i) => i.Name === 'Amount');
      const mpesaCode = String(receiptItem?.Value || generateReceiptCode())
        .toUpperCase()
        .replace(/[^A-Z0-9\-]/g, '')
        .slice(0, 20);
      const confirmedAmount = Number(amountItem?.Value || pending.amount);

      pending.status = 'completed';
      pending.receiptCode = mpesaCode;

      incomingFareEvents.push({
        id: `pay_${Date.now()}_${crypto.randomBytes(3).toString('hex')}`,
        ownerId: pending.ownerId,
        vehicleId: pending.vehicleId,
        plateNumber: pending.plateNumber,
        tripId: pending.tripId,
        amount: Number.isFinite(confirmedAmount) && confirmedAmount > 0 ? confirmedAmount : pending.amount,
        mpesaCode,
        payerRef: pending.payerRef,
        stage: pending.stage,
        shiftDate: pending.shiftDate,
        channel: 'M-Pesa Till',
        status: 'Verified',
        notes: `Live M-Pesa STK Push confirmed (${pending.maskedPhone})`,
        receivedAtIso: new Date().toISOString(),
      });
    } else {
      pending.status = 'failed';
      pending.failureReason = callback.ResultDesc || 'Payment cancelled by passenger.';
    }

    res.json({ ResultCode: 0, ResultDesc: 'Accepted' });
  });

  // Passenger checkout polls its own CheckoutRequestID status
  app.get('/api/mpesa/status/:checkoutRequestId', (req: Request, res: Response) => {
    const id = String(req.params.checkoutRequestId || '');
    const pending = pendingStkRequests.get(id);
    if (!pending) {
      res.status(404).json({ error: 'Payment session not found.' });
      return;
    }
    res.json({
      status: pending.status,
      receiptCode: pending.receiptCode || null,
      failureReason: pending.failureReason || null,
    });
  });

  // Authenticated operator fetches pending incoming passenger fare events scoped to their UID
  app.get(
    '/api/mpesa/pending-events',
    requireFirebaseUser,
    (req: AuthedRequest, res: Response) => {
      const events = incomingFareEvents.filter((e) => e.ownerId === req.uid);
      res.json({ events });
    }
  );

  // Authenticated operator acknowledges events once saved to Firestore
  app.post(
    '/api/mpesa/ack',
    requireFirebaseUser,
    (req: AuthedRequest, res: Response) => {
      const body = req.body as { eventIds?: unknown };
      const ids = Array.isArray(body.eventIds)
        ? body.eventIds.filter((x): x is string => typeof x === 'string')
        : [];
      const idSet = new Set(ids);
      for (let i = incomingFareEvents.length - 1; i >= 0; i -= 1) {
        if (incomingFareEvents[i].ownerId === req.uid && idSet.has(incomingFareEvents[i].id)) {
          incomingFareEvents.splice(i, 1);
        }
      }
      res.json({ ok: true });
    }
  );

  // Vite dev middleware or production static assets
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
    app.get('*', (_req: Request, res: Response) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`NauliLedger server listening on http://0.0.0.0:${PORT}`);
  });
}

void startServer();
