import { useEffect, useState } from 'react';
import {
  Bus,
  CheckCircle2,
  ExternalLink,
  Lock,
  Printer,
  QrCode,
  Receipt,
  Smartphone,
} from 'lucide-react';
import { motion } from 'motion/react';
import { collection, onSnapshot, query, where } from 'firebase/firestore';
import { db } from '../lib/firebase';
import { formatKES, getTodayDateString } from '../lib/validation';
import { getVehicleMedia, NAIROBI_CBD_BANNER } from '../lib/vehicleMedia';
import type { Vehicle } from '../types/matatu';
import { buildPassengerPayUrl, QrStickerModal } from './QrStickerModal';
import { SeatMapPicker } from './SeatMapPicker';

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
  photoUrl?: string;
}

interface PassengerReceipt {
  code: string;
  amount: number;
  plateNumber: string;
  stage: string;
  seat: string;
  phone: string;
  time: string;
}

interface PassengerPayPortalProps {
  // Standalone QR target or full public passenger dashboard mode
  standaloneTarget?: PassengerTarget;
  standaloneMode?: boolean;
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

  // Load non-PII active matatus from Firestore /public_fleet and server directory
  useEffect(() => {
    if (!isPublicPassengerView || standaloneTarget) return;
    let active = true;
    setLoadingPublic(true);

    let firestoreList: PassengerTarget[] = [];
    let apiList: PassengerTarget[] = [];

    const mergeLists = () => {
      if (!active) return;
      const byId = new Map<string, PassengerTarget>();
      for (const item of apiList) {
        const vid = item.vehicleId || (item as unknown as { id: string }).id;
        if (vid) byId.set(vid, { ...item, vehicleId: vid });
      }
      for (const item of firestoreList) {
        const vid = item.vehicleId || (item as unknown as { id: string }).id;
        if (vid) byId.set(vid, { ...item, vehicleId: vid });
      }
      const merged = Array.from(byId.values()).sort((a, b) =>
        a.plateNumber.localeCompare(b.plateNumber)
      );
      setPublicVehicles(merged);
      if (!selectedVehicleId && merged[0]) {
        setSelectedVehicleId(merged[0].vehicleId);
      }
    };

    const unsub = onSnapshot(
      query(collection(db, 'public_fleet'), where('status', '==', 'Active')),
      (snap) => {
        firestoreList = snap.docs.map((d) => {
          const data = d.data() as PassengerTarget;
          return {
            ...data,
            vehicleId: data.vehicleId || d.id,
          };
        });
        mergeLists();
        if (active) setLoadingPublic(false);
      },
      () => {
        if (active) setLoadingPublic(false);
      }
    );

    fetch('/api/mpesa/public-vehicles')
      .then((r) => r.json())
      .then((data: { vehicles?: PassengerTarget[] }) => {
        apiList = Array.isArray(data.vehicles) ? data.vehicles : [];
        mergeLists();
      })
      .catch(() => {})
      .finally(() => {
        if (active) setLoadingPublic(false);
      });

    return () => {
      active = false;
      unsub();
    };
  }, [isPublicPassengerView, standaloneTarget]);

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
        photoUrl: v.photoUrl,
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
      seat: seatNote.trim(),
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
            Active matatus are not listed right now. Please check back shortly or scan a
            matatu&apos;s QR sticker directly to pay your fare.
          </p>
        </div>
      );
    }

    const currentStep = receipt ? 3 : stkSession ? 2 : 1;
    const steps = [
      { num: 1, label: 'Trip & Fare' },
      { num: 2, label: 'M-Pesa PIN' },
      { num: 3, label: 'Paid Ticket' },
    ];

    return (
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Left: Passenger Fare & STK Push Checkout */}
        <div className="lg:col-span-7 bg-white border border-slate-200/90 rounded-xl overflow-hidden">
          <div className="h-1 bg-gradient-to-r from-emerald-600 via-teal-500 to-amber-500" />
          <div className="p-6 space-y-5">
            {/* 3-Step Progress Strip */}
            <div className="grid grid-cols-3 gap-2 pb-4 border-b border-slate-100">
              {steps.map((step) => {
                const done = currentStep > step.num;
                const active = currentStep === step.num;
                return (
                  <div key={step.num} className="flex items-center gap-2 min-w-0">
                    <span
                      className={`w-6 h-6 rounded-full text-xs font-mono font-bold flex items-center justify-center shrink-0 transition-colors duration-150 ${
                        done
                          ? 'bg-emerald-600 text-white'
                          : active
                            ? 'bg-slate-900 text-white'
                            : 'bg-slate-100 text-slate-400'
                      }`}
                    >
                      {done ? '✓' : step.num}
                    </span>
                    <span
                      className={`text-xs truncate ${
                        active || done ? 'font-semibold text-slate-900' : 'text-slate-400'
                      }`}
                    >
                      {step.label}
                    </span>
                  </div>
                );
              })}
            </div>

            <div className="pb-4 border-b border-slate-100 flex items-start justify-between gap-4">
              <div className="flex items-center gap-3.5 min-w-0">
                {(() => {
                  const targetMedia = getVehicleMedia(target);
                  return targetMedia ? (
                    <img
                      src={targetMedia.src}
                      alt={targetMedia.alt}
                      referrerPolicy="no-referrer"
                      className="w-16 h-12 rounded-lg object-cover border border-slate-200 shrink-0"
                    />
                  ) : (
                    <div className="w-16 h-12 rounded-lg bg-slate-100 border border-slate-200 flex items-center justify-center text-slate-400 shrink-0">
                      <Bus className="w-5 h-5" />
                    </div>
                  );
                })()}
                <div className="min-w-0">
                  <div className="text-xs font-semibold text-emerald-700 mb-0.5">
                    Passenger Fare Checkout · M-Pesa STK Push
                  </div>
                  <h2 className="text-xl font-bold font-mono text-slate-900">
                    {target.plateNumber}
                  </h2>
                  <p className="text-xs text-slate-500 mt-0.5 truncate">
                    {[target.nickname, target.routeName, target.mpesaTill]
                      .filter(Boolean)
                      .join(' · ')}
                  </p>
                </div>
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

            {availableTargets.length > 1 && !standaloneTarget && !receipt && !stkSession && (
              <div>
                <div className="text-xs font-medium text-slate-700 mb-2">
                  Tap Your Matatu
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  {availableTargets.map((v, idx) => {
                    const selected = v.vehicleId === target.vehicleId;
                    const media = getVehicleMedia(v, idx);
                    return (
                      <button
                        key={v.vehicleId}
                        type="button"
                        onClick={() => {
                          setSelectedVehicleId(v.vehicleId);
                          setReceipt(null);
                          setStkSession(null);
                        }}
                        className={`text-left p-2.5 rounded-lg border transition-colors duration-150 cursor-pointer flex items-center gap-3 ${
                          selected
                            ? 'border-emerald-600 bg-emerald-50/70 ring-1 ring-emerald-600'
                            : 'border-slate-200 bg-slate-50/50 hover:bg-slate-50 hover:border-slate-300'
                        }`}
                      >
                        {media ? (
                          <img
                            src={media.src}
                            alt={media.alt}
                            referrerPolicy="no-referrer"
                            className="w-14 h-10 rounded-md object-cover border border-slate-200 shrink-0"
                          />
                        ) : (
                          <div className="w-14 h-10 rounded-md bg-slate-100 border border-slate-200 flex items-center justify-center text-slate-400 shrink-0">
                            <Bus className="w-4 h-4" />
                          </div>
                        )}
                        <div className="min-w-0 flex-1">
                          <div className="flex items-center justify-between gap-2 mb-0.5">
                            <span className="font-mono text-sm font-bold text-slate-900">
                              {v.plateNumber}
                            </span>
                            {v.mpesaTill && (
                              <span className="font-mono text-[11px] text-slate-500 truncate">
                                {v.mpesaTill}
                              </span>
                            )}
                          </div>
                          <div className="text-xs text-slate-600 truncate">
                            {[v.nickname, v.routeName].filter(Boolean).join(' · ') || 'Matatu'}
                          </div>
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>
            )}

            {receipt ? (
              <motion.div
                initial={{ opacity: 0, y: 6 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: 0.18 }}
                className="rounded-xl bg-emerald-50/70 border border-emerald-200 overflow-hidden"
              >
                <div className="p-6 text-center space-y-2">
                  <CheckCircle2 className="w-10 h-10 text-emerald-700 mx-auto" />
                  <div className="text-xs font-semibold text-emerald-800">
                    Digital Matatu Fare Ticket
                  </div>
                  <div className="font-mono text-3xl font-bold text-slate-900 tabular-nums">
                    {formatKES(receipt.amount)}
                  </div>
                  <div className="text-xs text-slate-600">
                    Confirmed &amp; reflected live on operator dashboard
                  </div>
                </div>

                <div className="border-t border-dashed border-emerald-300 px-6 py-4 bg-white/80 grid grid-cols-2 gap-y-2.5 gap-x-4 text-xs">
                  <div>
                    <div className="text-slate-500">M-Pesa Receipt</div>
                    <div className="font-mono font-bold text-slate-900">{receipt.code}</div>
                  </div>
                  <div className="text-right">
                    <div className="text-slate-500">Matatu Plate</div>
                    <div className="font-mono font-bold text-slate-900">{receipt.plateNumber}</div>
                  </div>
                  <div>
                    <div className="text-slate-500">Boarding Stage &amp; Seat</div>
                    <div className="font-medium text-slate-900">
                      {receipt.stage}
                      {receipt.seat ? ` · ${receipt.seat}` : ''}
                    </div>
                  </div>
                  <div className="text-right">
                    <div className="text-slate-500">Paid At</div>
                    <div className="font-mono text-slate-900 tabular-nums">
                      {receipt.time} · {receipt.phone}
                    </div>
                  </div>
                </div>

                <div className="px-6 py-4 bg-emerald-50/40 border-t border-emerald-200/70 flex flex-wrap items-center justify-center gap-2.5 print:hidden">
                  <button
                    type="button"
                    onClick={() => window.print()}
                    className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-lg cursor-pointer whitespace-nowrap shrink-0"
                  >
                    <Printer className="w-3.5 h-3.5" />
                    <span>Print / Save Ticket</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setReceipt(null)}
                    className="inline-flex items-center justify-center px-4 py-2 text-xs font-semibold text-white bg-emerald-700 hover:bg-emerald-800 rounded-lg cursor-pointer whitespace-nowrap shrink-0"
                  >
                    Pay Another Fare
                  </button>
                </div>
              </motion.div>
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

              <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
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
                  <div className="flex flex-wrap gap-1 mb-4">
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

                  <label htmlFor="pp-seat" className="block text-xs font-medium text-slate-700 mb-1.5">
                    Selected Seat / Note
                  </label>
                  <input
                    id="pp-seat"
                    type="text"
                    maxLength={20}
                    placeholder="Tap cabin seat or type"
                    value={seatNote}
                    onChange={(e) => setSeatNote(e.target.value)}
                    className="w-full h-10 px-3 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-600"
                  />
                </div>

                <SeatMapPicker
                  selectedSeat={seatNote}
                  onSelectSeat={setSeatNote}
                  occupiedSeats={sessionReceipts
                    .filter((r) => r.plateNumber === target.plateNumber && r.seat)
                    .map((r) => r.seat)}
                  capacity={activeOperatorVehicle?.capacity || 14}
                />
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
                        {r.stage}
                        {r.seat ? ` · ${r.seat}` : ''} · {r.time}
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
      <div className="min-h-screen bg-[#F4F7F9]">
        <header className="h-16 bg-slate-950 border-b border-slate-800 px-4 sm:px-8 flex items-center justify-between">
          <div className="flex items-center gap-3">
            <div className="w-8 h-8 rounded-lg bg-gradient-to-br from-emerald-500 to-teal-600 flex items-center justify-center text-white shrink-0">
              <Bus className="w-4 h-4" />
            </div>
            <span className="text-lg font-bold tracking-tight text-white">
              NauliLedger
            </span>
            <span className="text-slate-600 hidden sm:inline" aria-hidden="true">
              ·
            </span>
            <span className="text-xs font-medium text-emerald-400 hidden sm:inline">
              Passenger Fare Dashboard
            </span>
          </div>
        </header>
        <main className="max-w-5xl mx-auto p-4 sm:p-8 space-y-6">
          <div className="relative rounded-xl overflow-hidden bg-slate-900 border border-slate-200/90 min-h-[112px] flex items-end print:hidden">
            <img
              src={NAIROBI_CBD_BANNER}
              alt="Aerial view of Nairobi central business district skyline"
              referrerPolicy="no-referrer"
              className="absolute inset-0 w-full h-full object-cover object-[center_35%]"
            />
            <div className="absolute inset-0 bg-gradient-to-r from-slate-950/90 via-slate-950/65 to-slate-950/25" />
            <div className="relative z-10 px-5 py-4 sm:px-6 text-white">
              <div className="text-xs font-semibold text-emerald-300 mb-0.5">
                Nairobi Commuter M-Pesa Checkout
              </div>
              <h1 className="text-lg sm:text-xl font-bold tracking-tight">
                Select Your Matatu &amp; Pay Fare Instantly
              </h1>
            </div>
          </div>
          {mainContent()}
        </main>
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
