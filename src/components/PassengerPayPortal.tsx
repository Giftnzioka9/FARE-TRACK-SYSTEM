import { useEffect, useState } from 'react';
import {
  ArrowLeft,
  Bus,
  CheckCircle2,
  ExternalLink,
  Lock,
  QrCode,
  Receipt,
  Smartphone,
} from 'lucide-react';
import { formatKES, getTodayDateString } from '../lib/validation';
import type { Vehicle } from '../types/matatu';
import { buildPassengerPayUrl, QrStickerModal } from './QrStickerModal';

export interface BroadcastFarePayload {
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
}

export interface PassengerTarget {
  ownerId: string;
  vehicleId: string;
  plateNumber: string;
  nickname: string;
  routeName: string;
  mpesaTill: string;
  defaultFare: number;
}

interface PassengerReceipt {
  code: string;
  amount: number;
  plateNumber: string;
  stage: string;
  phone: string;
  time: string;
}

interface PassengerPayPortalProps {
  // Standalone QR target or full public passenger dashboard mode
  standaloneTarget?: PassengerTarget;
  standaloneMode?: boolean;
  onExitStandalone?: () => void;
  // Inside signed-in operator workspace
  vehicles?: Vehicle[];
  ownerId?: string;
  selectedDate?: string;
  onDirectPersist?: (payload: BroadcastFarePayload) => Promise<void>;
}

const FARE_OPTIONS = [50, 80, 100, 120, 150, 200];
const STAGE_OPTIONS = ['Kencom', 'Railways', 'Prestige', 'Junction', 'Roysambu', 'Ngong'];

export function PassengerPayPortal({
  standaloneTarget,
  standaloneMode = false,
  onExitStandalone,
  vehicles = [],
  ownerId = '',
  selectedDate = getTodayDateString(),
  onDirectPersist,
}: PassengerPayPortalProps) {
  const [publicVehicles, setPublicVehicles] = useState<PassengerTarget[]>([]);
  const [loadingPublic, setLoadingPublic] = useState(standaloneMode && !standaloneTarget);

  const [selectedVehicleId, setSelectedVehicleId] = useState(
    standaloneTarget?.vehicleId || vehicles[0]?.id || ''
  );
  const [phone, setPhone] = useState('0712345678');
  const [amount, setAmount] = useState(String(standaloneTarget?.defaultFare || 100));
  const [stage, setStage] = useState('Kencom');
  const [seatNote, setSeatNote] = useState('');

  const [submitting, setSubmitting] = useState(false);
  const [stkSession, setStkSession] = useState<{
    checkoutRequestId: string;
    mode: 'daraja' | 'preview_stk';
    maskedPhone: string;
    message: string;
  } | null>(null);
  const [stkPin, setStkPin] = useState('');
  const [confirmingStk, setConfirmingStk] = useState(false);

  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [receipt, setReceipt] = useState<PassengerReceipt | null>(null);
  const [sessionReceipts, setSessionReceipts] = useState<PassengerReceipt[]>([]);
  const [darajaStatus, setDarajaStatus] = useState<{
    darajaConfigured: boolean;
    missingKeys?: string[];
    env: string;
    callbackUrl: string;
  } | null>(null);
  const [qrModalVehicle, setQrModalVehicle] = useState<Vehicle | null>(null);

  const isPublicPassengerView = Boolean(standaloneTarget) || standaloneMode;

  useEffect(() => {
    fetch('/api/mpesa/config-status')
      .then((r) => r.json())
      .then((data) => setDarajaStatus(data))
      .catch(() => {});
  }, []);

  // Load non-PII active matatus when opened as public Passenger Dashboard
  useEffect(() => {
    if (!isPublicPassengerView) return;
    let active = true;
    setLoadingPublic(true);
    fetch('/api/mpesa/public-vehicles')
      .then((r) => r.json())
      .then((data: { vehicles?: PassengerTarget[] }) => {
        if (!active) return;
        const list = Array.isArray(data.vehicles) ? data.vehicles : [];
        setPublicVehicles(list);
        if (!standaloneTarget && !selectedVehicleId && list[0]) {
          setSelectedVehicleId(list[0].vehicleId || (list[0] as unknown as { id: string }).id);
        }
      })
      .catch(() => {})
      .finally(() => {
        if (active) setLoadingPublic(false);
      });
    return () => {
      active = false;
    };
  }, [isPublicPassengerView, standaloneTarget, selectedVehicleId]);

  useEffect(() => {
    if (!isPublicPassengerView && !selectedVehicleId && vehicles[0]) {
      setSelectedVehicleId(vehicles[0].id);
    }
  }, [isPublicPassengerView, vehicles, selectedVehicleId]);

  const availableTargets: PassengerTarget[] = isPublicPassengerView
    ? publicVehicles.map((pv) => ({
        ...pv,
        vehicleId: pv.vehicleId || (pv as unknown as { id: string }).id,
      }))
    : vehicles.map((v) => ({
        ownerId,
        vehicleId: v.id,
        plateNumber: v.plateNumber,
        nickname: v.nickname,
        routeName: v.routeName,
        mpesaTill: v.mpesaTill,
        defaultFare: 100,
      }));

  const target: PassengerTarget | null = standaloneTarget
    ? standaloneTarget
    : availableTargets.find((t) => t.vehicleId === selectedVehicleId) ||
      availableTargets[0] ||
      null;

  const activeOperatorVehicle = vehicles.find((v) => v.id === target?.vehicleId) || null;

  const completeReceipt = async (
    code: string,
    paidAmount: number,
    plateNumber: string,
    maskedPhone: string,
    event?: BroadcastFarePayload
  ) => {
    if (event) {
      try {
        const bc = new BroadcastChannel('nauliledger_fares');
        bc.postMessage(event);
        bc.close();
      } catch {
        // BroadcastChannel optional
      }
      if (onDirectPersist) {
        await onDirectPersist(event);
      }
    }

    const now = new Date();
    const timeStr = `${String(now.getHours()).padStart(2, '0')}:${String(
      now.getMinutes()
    ).padStart(2, '0')}`;
    const rec: PassengerReceipt = {
      code,
      amount: paidAmount,
      plateNumber,
      stage,
      phone: maskedPhone,
      time: timeStr,
    };
    setReceipt(rec);
    setSessionReceipts((prev) => [rec, ...prev]);
    setStkSession(null);
    setStkPin('');
  };

  // Poll Daraja STK status when waiting for real Safaricom PIN entry
  useEffect(() => {
    if (!stkSession || stkSession.mode !== 'daraja' || !target) return;
    const timer = setInterval(async () => {
      try {
        const res = await fetch(
          `/api/mpesa/status/${encodeURIComponent(stkSession.checkoutRequestId)}`
        );
        if (!res.ok) return;
        const data = (await res.json()) as {
          status: 'pending' | 'completed' | 'failed';
          receiptCode?: string;
          failureReason?: string;
        };
        if (data.status === 'completed' && data.receiptCode) {
          await completeReceipt(
            data.receiptCode,
            Number(amount),
            target.plateNumber,
            stkSession.maskedPhone
          );
        } else if (data.status === 'failed') {
          setStkSession(null);
          setErrorMsg(data.failureReason || 'M-Pesa payment was cancelled.');
        }
      } catch {
        // Keep polling
      }
    }, 2000);
    return () => clearInterval(timer);
  }, [stkSession, target, amount]);

  const handleSendStkPush = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!target) return;
    setErrorMsg(null);
    setReceipt(null);
    setSubmitting(true);

    try {
      const res = await fetch('/api/mpesa/pay', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          ownerId: target.ownerId,
          vehicleId: target.vehicleId,
          plateNumber: target.plateNumber,
          tripId: '',
          phone,
          amount: Number(amount),
          stage,
          payerRef: seatNote,
          shiftDate: selectedDate,
        }),
      });

      const rawText = await res.text();
      let data: {
        error?: string;
        mode?: 'daraja' | 'preview_stk';
        checkoutRequestId?: string;
        maskedPhone?: string;
        message?: string;
      } = {};
      try {
        data = JSON.parse(rawText);
      } catch {
        setErrorMsg(`Server returned HTTP ${res.status}. Please wait a moment and try again.`);
        return;
      }

      if (!res.ok || !data.checkoutRequestId) {
        setErrorMsg(data.error || `Could not initiate M-Pesa STK Push (HTTP ${res.status}).`);
        return;
      }

      setStkSession({
        checkoutRequestId: data.checkoutRequestId,
        mode: data.mode || 'preview_stk',
        maskedPhone: data.maskedPhone || phone,
        message: data.message || 'Check your phone for the M-Pesa PIN prompt.',
      });
    } catch {
      setErrorMsg('Network error sending M-Pesa STK Push.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleConfirmPreviewStk = async (action: 'confirm' | 'cancel') => {
    if (!stkSession || !target) return;
    if (action === 'confirm' && stkPin.trim().length < 4) {
      setErrorMsg('Enter any 4-digit sandbox PIN on the phone prompt to confirm.');
      return;
    }

    setErrorMsg(null);
    setConfirmingStk(true);
    try {
      const res = await fetch('/api/mpesa/confirm-stk', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          checkoutRequestId: stkSession.checkoutRequestId,
          action,
        }),
      });

      const data = (await res.json()) as {
        error?: string;
        status?: string;
        receiptCode?: string;
        failureReason?: string;
        event?: BroadcastFarePayload;
      };

      if (!res.ok) {
        setErrorMsg(data.error || 'Unable to confirm STK payment.');
        return;
      }

      if (data.status === 'failed') {
        setStkSession(null);
        setStkPin('');
        setErrorMsg(data.failureReason || 'Payment cancelled.');
        return;
      }

      if (data.status === 'completed' && data.receiptCode) {
        await completeReceipt(
          data.receiptCode,
          data.event?.amount || Number(amount),
          target.plateNumber,
          stkSession.maskedPhone,
          data.event
        );
      }
    } catch {
      setErrorMsg('Network error confirming payment.');
    } finally {
      setConfirmingStk(false);
    }
  };

  const mainContent = () => {
    if (loadingPublic) {
      return (
        <div className="bg-white border border-slate-200 rounded-xl p-10 text-center">
          <div className="text-sm text-slate-600">Loading active matatus...</div>
        </div>
      );
    }

    if (!target) {
      return (
        <div className="bg-white border border-slate-200 rounded-xl p-8 text-center space-y-4">
          <Bus className="w-8 h-8 text-slate-400 mx-auto" />
          <h2 className="text-lg font-semibold text-slate-900">
            No active matatus available yet
          </h2>
          <p className="text-xs text-slate-600 max-w-md mx-auto leading-relaxed">
            The fleet operator needs to sign in and register or load active matatus first,
            or you can scan a matatu&apos;s QR sticker directly.
          </p>
          {onExitStandalone && (
            <button
              type="button"
              onClick={onExitStandalone}
              className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold text-white bg-emerald-700 hover:bg-emerald-800 rounded-lg cursor-pointer"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              <span>Back to Operator Sign-In</span>
            </button>
          )}
        </div>
      );
    }

    return (
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Left: Passenger Fare & STK Push Checkout */}
        <div className="lg:col-span-7 bg-white border border-slate-200 rounded-xl p-6 space-y-5">
          <div className="pb-4 border-b border-slate-100 flex items-start justify-between gap-4">
            <div>
              <div className="text-xs font-medium text-emerald-700 mb-1">
                Passenger Fare Checkout · M-Pesa STK Push
              </div>
              <h2 className="text-xl font-bold font-mono text-slate-900">
                {target.plateNumber}
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">
                {target.nickname} · {target.routeName}
                {target.mpesaTill ? ` · ${target.mpesaTill}` : ''}
              </p>
            </div>

            {!isPublicPassengerView && activeOperatorVehicle && (
              <button
                type="button"
                onClick={() => setQrModalVehicle(activeOperatorVehicle)}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-slate-50 border border-slate-200 hover:bg-slate-100 rounded-lg cursor-pointer whitespace-nowrap shrink-0"
              >
                <QrCode className="w-3.5 h-3.5" />
                <span>QR Sticker</span>
              </button>
            )}
          </div>

          {availableTargets.length > 1 && !standaloneTarget && (
            <div>
              <label htmlFor="pp-veh" className="block text-xs font-medium text-slate-700 mb-1.5">
                Choose Your Matatu
              </label>
              <select
                id="pp-veh"
                value={target.vehicleId}
                onChange={(e) => {
                  setSelectedVehicleId(e.target.value);
                  setReceipt(null);
                  setStkSession(null);
                }}
                className="w-full h-10 px-3 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-600"
              >
                {availableTargets.map((v) => (
                  <option key={v.vehicleId} value={v.vehicleId}>
                    {v.plateNumber} — {v.nickname} ({v.routeName})
                  </option>
                ))}
              </select>
            </div>
          )}

          {receipt ? (
            <div className="p-6 rounded-xl border border-emerald-200 bg-emerald-50 text-center space-y-3">
              <CheckCircle2 className="w-10 h-10 text-emerald-700 mx-auto" />
              <div className="text-base font-bold text-slate-900">
                Payment Complete &amp; Reflected
              </div>
              <div className="font-mono text-2xl font-bold text-emerald-800 tabular-nums">
                {formatKES(receipt.amount)}
              </div>
              <p className="text-xs text-slate-700 leading-relaxed">
                M-Pesa Receipt <strong className="font-mono">{receipt.code}</strong> confirmed
                from <strong>{receipt.phone}</strong> for{' '}
                <strong className="font-mono">{receipt.plateNumber}</strong> ({receipt.stage}).
              </p>
              <button
                type="button"
                onClick={() => setReceipt(null)}
                className="mt-2 inline-flex items-center justify-center px-4 py-2 text-xs font-semibold text-white bg-emerald-700 hover:bg-emerald-800 rounded-lg cursor-pointer"
              >
                Pay Another Fare
              </button>
            </div>
          ) : stkSession ? (
            <div className="border border-slate-300 rounded-xl overflow-hidden bg-slate-900 text-white">
              <div className="px-5 py-3.5 bg-slate-950 border-b border-slate-800 flex items-center justify-between">
                <div className="flex items-center gap-2 text-xs font-semibold text-emerald-400">
                  <Smartphone className="w-4 h-4" />
                  <span>M-Pesa STK Push Sent to {stkSession.maskedPhone}</span>
                </div>
                <Lock className="w-3.5 h-3.5 text-slate-400" />
              </div>

              <div className="p-6 space-y-4">
                <div className="space-y-1">
                  <div className="text-xs text-slate-400">Lipa na M-Pesa Request</div>
                  <div className="text-sm font-medium text-slate-100 leading-relaxed">
                    Pay <span className="font-mono font-bold text-white">{formatKES(Number(amount))}</span>{' '}
                    to <span className="font-mono font-bold text-white">{target.plateNumber}</span>{' '}
                    ({target.mpesaTill || 'Matatu Till'})?
                  </div>
                </div>

                {stkSession.mode === 'daraja' ? (
                  <div className="p-4 rounded-lg bg-slate-800 border border-slate-700 text-xs text-slate-200 space-y-2">
                    <p>{stkSession.message}</p>
                    <p className="text-slate-400">
                      Waiting for Safaricom M-Pesa confirmation from your handset...
                    </p>
                    <button
                      type="button"
                      onClick={() => setStkSession(null)}
                      className="text-xs font-medium text-slate-300 underline cursor-pointer pt-1"
                    >
                      Cancel
                    </button>
                  </div>
                ) : (
                  <div className="space-y-4">
                    <div>
                      <label htmlFor="stk-pin" className="block text-xs text-slate-300 mb-1.5">
                        Enter M-Pesa PIN on Phone Prompt (Preview Mode)
                      </label>
                      <input
                        id="stk-pin"
                        type="password"
                        inputMode="numeric"
                        maxLength={4}
                        placeholder="••••"
                        value={stkPin}
                        onChange={(e) => setStkPin(e.target.value.replace(/\D/g, '').slice(0, 4))}
                        className="w-full h-11 px-4 text-center text-lg font-mono tracking-[0.5em] bg-slate-800 border border-slate-700 text-white rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-500"
                      />
                      <p className="text-xs text-slate-400 mt-1.5">
                        Preview STK prompt: enter any 4 digits (e.g. 1234) to complete the final
                        payment and watch it reflect on the matatu system.
                      </p>
                    </div>

                    {errorMsg && (
                      <div className="p-2.5 rounded-lg bg-red-950/60 border border-red-700 text-xs text-red-200">
                        {errorMsg}
                      </div>
                    )}

                    <div className="grid grid-cols-2 gap-3">
                      <button
                        type="button"
                        disabled={confirmingStk}
                        onClick={() => void handleConfirmPreviewStk('cancel')}
                        className="h-10 text-xs font-medium text-slate-200 bg-slate-800 hover:bg-slate-700 rounded-lg cursor-pointer"
                      >
                        Cancel
                      </button>
                      <button
                        type="button"
                        disabled={confirmingStk}
                        onClick={() => void handleConfirmPreviewStk('confirm')}
                        className="h-10 text-xs font-semibold text-white bg-emerald-600 hover:bg-emerald-500 disabled:opacity-60 rounded-lg cursor-pointer"
                      >
                        {confirmingStk ? 'Confirming...' : `Confirm ${formatKES(Number(amount))}`}
                      </button>
                    </div>
                  </div>
                )}
              </div>
            </div>
          ) : (
            <form onSubmit={(e) => void handleSendStkPush(e)} className="space-y-4">
              <div>
                <label htmlFor="pp-phone" className="block text-xs font-medium text-slate-700 mb-1.5">
                  Your M-Pesa Phone Number
                </label>
                <input
                  id="pp-phone"
                  type="tel"
                  required
                  placeholder="0712345678"
                  value={phone}
                  onChange={(e) => setPhone(e.target.value)}
                  className="w-full h-11 px-3.5 text-sm font-mono bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-600"
                />
              </div>

              <div>
                <label htmlFor="pp-amount" className="block text-xs font-medium text-slate-700 mb-1.5">
                  Fare Amount (KES)
                </label>
                <div className="flex flex-wrap gap-1.5 mb-2">
                  {FARE_OPTIONS.map((f) => (
                    <button
                      key={f}
                      type="button"
                      onClick={() => setAmount(String(f))}
                      className={`px-3 py-1.5 text-xs font-mono font-medium rounded-md border transition-colors cursor-pointer ${
                        Number(amount) === f
                          ? 'border-emerald-700 bg-emerald-50 text-emerald-800'
                          : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                      }`}
                    >
                      {f}
                    </button>
                  ))}
                </div>
                <input
                  id="pp-amount"
                  type="number"
                  min={1}
                  max={500000}
                  required
                  value={amount}
                  onChange={(e) => setAmount(e.target.value)}
                  className="w-full h-11 px-3.5 text-base font-mono font-semibold tabular-nums bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-600"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label htmlFor="pp-stage" className="block text-xs font-medium text-slate-700 mb-1.5">
                    Stage / Stop
                  </label>
                  <input
                    id="pp-stage"
                    type="text"
                    required
                    maxLength={48}
                    value={stage}
                    onChange={(e) => setStage(e.target.value)}
                    className="w-full h-10 px-3 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-600 mb-2"
                  />
                  <div className="flex flex-wrap gap-1">
                    {STAGE_OPTIONS.map((s) => (
                      <button
                        key={s}
                        type="button"
                        onClick={() => setStage(s)}
                        className={`px-2 py-0.5 text-xs rounded border cursor-pointer ${
                          stage === s
                            ? 'border-slate-800 bg-slate-900 text-white'
                            : 'border-slate-200 bg-slate-50 text-slate-600 hover:bg-slate-100'
                        }`}
                      >
                        {s}
                      </button>
                    ))}
                  </div>
                </div>

                <div>
                  <label htmlFor="pp-seat" className="block text-xs font-medium text-slate-700 mb-1.5">
                    Seat Number (Optional)
                  </label>
                  <input
                    id="pp-seat"
                    type="text"
                    maxLength={20}
                    placeholder="e.g. Seat 04"
                    value={seatNote}
                    onChange={(e) => setSeatNote(e.target.value)}
                    className="w-full h-10 px-3 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-600"
                  />
                </div>
              </div>

              {errorMsg && (
                <div className="p-3 rounded-lg border border-red-200 bg-red-50 text-xs text-red-700">
                  {errorMsg}
                </div>
              )}

              <button
                type="submit"
                disabled={submitting}
                className="w-full h-11 inline-flex items-center justify-center gap-2 text-sm font-semibold text-white bg-emerald-700 hover:bg-emerald-800 disabled:opacity-60 rounded-lg transition-colors cursor-pointer"
              >
                <Smartphone className="w-4 h-4" />
                <span>
                  {submitting
                    ? 'Sending STK Push...'
                    : `Send M-Pesa STK Push (${formatKES(Number(amount) || 0)})`}
                </span>
              </button>
            </form>
          )}
        </div>

        {/* Right: Passenger Receipts & Integration Guide */}
        <div className="lg:col-span-5 space-y-4">
          <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
            <div className="px-5 py-3.5 border-b border-slate-200 flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Receipt className="w-4 h-4 text-emerald-700" />
                <h3 className="text-sm font-semibold text-slate-900">
                  Your Paid Fare Receipts
                </h3>
              </div>
              <span className="text-xs text-slate-500 tabular-nums">
                {sessionReceipts.length} paid
              </span>
            </div>

            {sessionReceipts.length === 0 ? (
              <div className="p-6 text-center text-xs text-slate-500">
                Completed STK Push payments appear here with your M-Pesa receipt code.
              </div>
            ) : (
              <div className="divide-y divide-slate-100">
                {sessionReceipts.map((r) => (
                  <div
                    key={r.code}
                    className="px-5 py-3 flex items-center justify-between gap-3 text-xs"
                  >
                    <div>
                      <div className="font-mono font-semibold text-slate-900">
                        {r.plateNumber} · {r.code}
                      </div>
                      <div className="text-slate-500">
                        {r.stage} · {r.time}
                      </div>
                    </div>
                    <div className="font-mono font-semibold text-emerald-700 tabular-nums">
                      {formatKES(r.amount)}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-3">
            <h3 className="text-sm font-semibold text-slate-900">
              How Passenger STK Push Works
            </h3>
            <ol className="space-y-2 text-xs text-slate-600 leading-relaxed list-decimal pl-4">
              <li>Enter your Safaricom number, stage, and fare amount.</li>
              <li>
                Tap <strong>Send M-Pesa STK Push</strong> to receive the PIN prompt on your
                phone.
              </li>
              <li>
                Enter your M-Pesa PIN to complete the final payment — the receipt reflects
                immediately on the matatu operator&apos;s Live Dashboard.
              </li>
            </ol>

            {darajaStatus && (
              <div className="pt-2 border-t border-slate-100 space-y-2 text-xs text-slate-500">
                <div>
                  Mode:{' '}
                  <strong className="text-slate-800">
                    {darajaStatus.darajaConfigured
                      ? `Safaricom Daraja Live (${darajaStatus.env})`
                      : 'Interactive Preview STK Prompt'}
                  </strong>
                </div>
                {!isPublicPassengerView &&
                  !darajaStatus.darajaConfigured &&
                  Array.isArray(darajaStatus.missingKeys) &&
                  darajaStatus.missingKeys.length > 0 && (
                    <div className="p-2.5 bg-slate-50 border border-slate-200 rounded-lg space-y-1">
                      <div className="font-medium text-slate-800">
                        Secrets needed for live phone STK Push:
                      </div>
                      <div className="font-mono text-slate-600 break-words">
                        {darajaStatus.missingKeys.join(', ')}
                      </div>
                    </div>
                  )}
              </div>
            )}

            {!isPublicPassengerView && activeOperatorVehicle && (
              <div className="pt-2 border-t border-slate-100 flex items-center justify-between">
                <span className="text-xs text-slate-500">Public passenger link:</span>
                <a
                  href={buildPassengerPayUrl(activeOperatorVehicle, ownerId, Number(amount) || 100)}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1 text-xs font-semibold text-emerald-700 hover:text-emerald-800"
                >
                  <span>Open in New Tab</span>
                  <ExternalLink className="w-3.5 h-3.5" />
                </a>
              </div>
            )}
          </div>
        </div>
      </div>
    );
  };

  if (isPublicPassengerView) {
    return (
      <div className="min-h-screen bg-slate-50">
        <header className="h-16 bg-white border-b border-slate-200 px-4 sm:px-8 flex items-center justify-between">
          <div className="flex items-center gap-3">
            <span className="text-lg font-bold tracking-tight text-slate-900">
              NauliLedger
            </span>
            <span className="text-slate-300" aria-hidden="true">
              ·
            </span>
            <span className="text-xs font-medium text-emerald-700">
              Passenger Fare Dashboard
            </span>
          </div>
          {onExitStandalone && (
            <button
              type="button"
              onClick={onExitStandalone}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-lg cursor-pointer whitespace-nowrap"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              <span>Operator Login</span>
            </button>
          )}
        </header>
        <main className="max-w-5xl mx-auto p-4 sm:p-8">{mainContent()}</main>
      </div>
    );
  }

  return (
    <>
      {mainContent()}
      {qrModalVehicle && (
        <QrStickerModal
          vehicle={qrModalVehicle}
          ownerId={ownerId}
          onClose={() => setQrModalVehicle(null)}
        />
      )}
    </>
  );
}
