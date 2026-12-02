import { useEffect, useState } from 'react';
import {
  Bus,
  Check,
  CheckCircle2,
  Database,
  ExternalLink,
  Plus,
  QrCode,
  ShieldCheck,
  Smartphone,
  Wallet,
} from 'lucide-react';
import { motion } from 'motion/react';
import { formatKES } from '../lib/validation';
import { getVehicleMedia, NAIROBI_SKYLINE_HERO } from '../lib/vehicleMedia';
import type { ActiveNavSection, Payment, Vehicle } from '../types/matatu';
import { CollectionChart } from './CollectionChart';
import type { BroadcastFarePayload } from './PassengerPayPortal';
import { buildPassengerPayUrl, QrStickerModal } from './QrStickerModal';
import { PaymentStatusLabel } from './StatusLabel';

interface OverviewViewProps {
  ownerId: string;
  vehicles: Vehicle[];
  payments: Payment[];
  selectedDate: string;
  loading: boolean;
  seeding: boolean;
  onSeedFleet: () => Promise<void>;
  onNavigate: (section: ActiveNavSection, vehicleId?: string) => void;
  onQuickUpdatePaymentStatus: (payment: Payment, nextStatus: 'Verified' | 'Flagged') => Promise<void>;
  onDirectPersist: (payload: BroadcastFarePayload) => Promise<void>;
}

const QUICK_FARES = [50, 80, 100, 120, 150];
const QUICK_STAGES = ['Kencom', 'Railways', 'Prestige', 'Junction', 'Roysambu'];

export function OverviewView({
  ownerId,
  vehicles,
  payments,
  selectedDate,
  loading,
  seeding,
  onSeedFleet,
  onNavigate,
  onQuickUpdatePaymentStatus,
  onDirectPersist,
}: OverviewViewProps) {
  const [qrVehicle, setQrVehicle] = useState<Vehicle | null>(null);
  const [payVehicleId, setPayVehicleId] = useState(vehicles[0]?.id || '');
  const [phone, setPhone] = useState('0712345678');
  const [amount, setAmount] = useState('100');
  const [stage, setStage] = useState('Kencom');
  const [submittingPay, setSubmittingPay] = useState(false);
  const [stkSession, setStkSession] = useState<{
    checkoutRequestId: string;
    mode: 'daraja' | 'preview_stk';
    maskedPhone: string;
  } | null>(null);
  const [stkPin, setStkPin] = useState('');
  const [confirmingStk, setConfirmingStk] = useState(false);
  const [payError, setPayError] = useState<string | null>(null);
  const [lastReceipt, setLastReceipt] = useState<string | null>(null);
  const [darajaConfigured, setDarajaConfigured] = useState(false);
  const [bannerError, setBannerError] = useState(false);

  useEffect(() => {
    if (!payVehicleId && vehicles[0]) {
      setPayVehicleId(vehicles[0].id);
    } else if (payVehicleId && !vehicles.some((v) => v.id === payVehicleId) && vehicles[0]) {
      setPayVehicleId(vehicles[0].id);
    }
  }, [vehicles, payVehicleId]);

  useEffect(() => {
    fetch('/api/mpesa/config-status')
      .then((r) => r.json())
      .then((data: { darajaConfigured?: boolean }) => {
        setDarajaConfigured(Boolean(data.darajaConfigured));
      })
      .catch(() => {});
  }, []);

  const selectedVehicle = vehicles.find((v) => v.id === payVehicleId) || vehicles[0];

  useEffect(() => {
    if (!stkSession || stkSession.mode !== 'daraja') return;
    const timer = setInterval(async () => {
      try {
        const res = await fetch(`/api/mpesa/status/${encodeURIComponent(stkSession.checkoutRequestId)}`);
        if (!res.ok) return;
        const data = (await res.json()) as {
          status: 'pending' | 'completed' | 'failed';
          receiptCode?: string;
          failureReason?: string;
        };
        if (data.status === 'completed' && data.receiptCode) {
          setStkSession(null);
          setLastReceipt(data.receiptCode);
        } else if (data.status === 'failed') {
          setStkSession(null);
          setPayError(data.failureReason || 'M-Pesa prompt was cancelled.');
        }
      } catch {
        // Keep polling
      }
    }, 2000);
    return () => clearInterval(timer);
  }, [stkSession]);

  const handlePassengerPay = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedVehicle) return;
    setPayError(null);
    setLastReceipt(null);
    setSubmittingPay(true);

    try {
      const res = await fetch('/api/mpesa/pay', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          ownerId,
          vehicleId: selectedVehicle.id,
          plateNumber: selectedVehicle.plateNumber,
          tripId: '',
          phone,
          amount: Number(amount),
          stage,
          payerRef: '',
          shiftDate: selectedDate,
        }),
      });

      const rawText = await res.text();
      let data: {
        error?: string;
        mode?: 'daraja' | 'preview_stk';
        checkoutRequestId?: string;
        maskedPhone?: string;
      } = {};
      try {
        data = JSON.parse(rawText);
      } catch {
        setPayError(`Server returned HTTP ${res.status}. Please wait a moment and try again.`);
        return;
      }

      if (!res.ok || !data.checkoutRequestId) {
        setPayError(data.error || `Could not process fare payment (HTTP ${res.status}).`);
        return;
      }

      setStkSession({
        checkoutRequestId: data.checkoutRequestId,
        mode: data.mode || 'preview_stk',
        maskedPhone: data.maskedPhone || phone,
      });
    } catch {
      setPayError('Network error sending payment.');
    } finally {
      setSubmittingPay(false);
    }
  };

  const handleConfirmPreviewStk = async (action: 'confirm' | 'cancel') => {
    if (!stkSession) return;
    if (action === 'confirm' && stkPin.trim().length < 4) {
      setPayError('Enter any 4-digit sandbox PIN to confirm.');
      return;
    }
    setPayError(null);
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
        setPayError(data.error || 'Unable to confirm STK Push.');
        return;
      }
      if (data.status === 'failed') {
        setStkSession(null);
        setStkPin('');
        setPayError(data.failureReason || 'Cancelled.');
        return;
      }
      if (data.status === 'completed' && data.event) {
        await onDirectPersist(data.event);
        setLastReceipt(data.receiptCode || data.event.mpesaCode);
        setStkSession(null);
        setStkPin('');
      }
    } catch {
      setPayError('Network error confirming payment.');
    } finally {
      setConfirmingStk(false);
    }
  };

  const shiftPayments = payments.filter((p) => p.shiftDate === selectedDate);
  const farePayments = shiftPayments.filter((p) => p.txType === 'Passenger Fare');
  const expensePayments = shiftPayments.filter(
    (p) => p.txType === 'Operating Expense' || p.txType === 'Crew Allowance'
  );

  const grossFares = farePayments.reduce((sum, p) => sum + p.amount, 0);
  const digitalFares = farePayments
    .filter((p) => p.channel === 'M-Pesa Till' || p.channel === 'M-Pesa Pochi' || p.channel === 'Matatu Card')
    .reduce((sum, p) => sum + p.amount, 0);
  const cashFares = farePayments
    .filter((p) => p.channel === 'Cash')
    .reduce((sum, p) => sum + p.amount, 0);
  const totalExpenses = expensePayments.reduce((sum, p) => sum + p.amount, 0);
  const netCollected = grossFares - totalExpenses;

  if (loading) {
    return (
      <div className="space-y-6">
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
          {[1, 2, 3].map((i) => (
            <div key={i} className="h-24 bg-white border border-slate-200 rounded-xl animate-pulse" />
          ))}
        </div>
        <div className="h-80 bg-white border border-slate-200 rounded-xl animate-pulse" />
      </div>
    );
  }

  if (vehicles.length === 0) {
    return (
      <div className="bg-white border border-slate-200 rounded-xl p-10 text-center max-w-2xl mx-auto my-8">
        <h2 className="text-xl font-bold text-slate-900 mb-2">
          Add your matatu to start receiving passenger fare payments
        </h2>
        <p className="text-sm text-slate-600 mb-8 max-w-lg mx-auto leading-relaxed">
          Register your first matatu with its plate number and M-Pesa Till, or load a sample
          Nairobi fleet to test passenger fare payments reflecting live right away.
        </p>
        <div className="flex flex-wrap items-center justify-center gap-3">
          <button
            type="button"
            onClick={() => onNavigate('fleet')}
            className="inline-flex items-center gap-2 px-4 py-2.5 text-sm font-semibold text-white bg-emerald-700 hover:bg-emerald-800 rounded-lg transition-colors cursor-pointer whitespace-nowrap shrink-0"
          >
            <Plus className="w-4 h-4" />
            <span>Add First Matatu</span>
          </button>
          <button
            type="button"
            onClick={() => void onSeedFleet()}
            disabled={seeding}
            className="inline-flex items-center gap-2 px-4 py-2.5 text-sm font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 disabled:opacity-60 rounded-lg transition-colors cursor-pointer whitespace-nowrap shrink-0"
          >
            <Database className="w-4 h-4" />
            <span>{seeding ? 'Loading Sample Fleet...' : 'Load Sample Nairobi Fleet'}</span>
          </button>
        </div>
      </div>
    );
  }

  const digitalSharePct =
    grossFares > 0 ? Math.round((digitalFares / grossFares) * 100) : 0;
  const activeVehiclesCount = vehicles.filter((v) => v.status === 'Active').length;

  return (
    <div className="space-y-6">
      {/* Nairobi Skyline Operations Banner */}
      <div className="relative rounded-xl overflow-hidden bg-slate-900 border border-slate-200/90 min-h-[140px] flex items-end">
        {!bannerError && (
          <img
            src={NAIROBI_SKYLINE_HERO}
            alt="Nairobi city skyline overlooking green parkland"
            referrerPolicy="no-referrer"
            onError={() => setBannerError(true)}
            className="absolute inset-0 w-full h-full object-cover object-center"
          />
        )}
        <div className="absolute inset-0 bg-gradient-to-r from-slate-950/90 via-slate-950/70 to-slate-950/30" />
        <div className="relative z-10 w-full p-5 sm:px-6 sm:py-5 flex flex-wrap items-center justify-between gap-4">
          <div className="space-y-1 max-w-xl">
            <div className="text-xs font-semibold text-emerald-300">
              Nairobi Matatu Operations · {selectedDate}
            </div>
            <h1
              className="text-lg sm:text-xl font-bold text-white tracking-tight"
              style={{ textWrap: 'balance' }}
            >
              Live Fare Collections &amp; Daily Remittances
            </h1>
            <p className="text-xs text-slate-200 tabular-nums">
              {activeVehiclesCount} active vehicles tracking against M-Pesa Till and Cash targets
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => onNavigate('passenger_pay')}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-emerald-600 hover:bg-emerald-500 rounded-lg transition-colors cursor-pointer whitespace-nowrap shrink-0"
            >
              <Smartphone className="w-3.5 h-3.5" />
              <span>Passenger Pay</span>
            </button>
            <button
              type="button"
              onClick={() => onNavigate('reports')}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-white bg-slate-900/80 border border-white/25 hover:bg-slate-900 rounded-lg transition-colors cursor-pointer whitespace-nowrap shrink-0"
            >
              <span>Daily Report</span>
            </button>
          </div>
        </div>
      </div>

      {/* Top 3-Column Summary Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <div className="bg-white border border-slate-200/90 rounded-xl overflow-hidden">
          <div className="h-1 bg-gradient-to-r from-emerald-500 to-teal-500" />
          <div className="p-5 flex items-start justify-between gap-3">
            <div className="min-w-0">
              <div className="text-xs font-medium text-slate-500 mb-1.5">
                Fares Collected ({selectedDate})
              </div>
              <div className="text-2xl font-bold font-mono tabular-nums text-slate-900 mb-1">
                {formatKES(grossFares)}
              </div>
              <div className="text-xs text-slate-500 tabular-nums">
                {farePayments.length} fares · Net {formatKES(netCollected)}
              </div>
            </div>
            <div className="w-9 h-9 rounded-lg bg-emerald-50 text-emerald-700 flex items-center justify-center shrink-0">
              <Wallet className="w-4 h-4" />
            </div>
          </div>
        </div>

        <div className="bg-white border border-slate-200/90 rounded-xl overflow-hidden">
          <div className="h-1 bg-gradient-to-r from-amber-500 to-orange-500" />
          <div className="p-5 flex items-start justify-between gap-3">
            <div className="min-w-0">
              <div className="text-xs font-medium text-slate-500 mb-1.5">
                M-Pesa vs Cash
              </div>
              <div className="text-2xl font-bold font-mono tabular-nums text-emerald-700 mb-1">
                {formatKES(digitalFares)}
              </div>
              <div className="text-xs text-slate-500 tabular-nums">
                {digitalSharePct}% digital · Cash {formatKES(cashFares)}
              </div>
            </div>
            <div className="w-9 h-9 rounded-lg bg-amber-50 text-amber-700 flex items-center justify-center shrink-0">
              <Smartphone className="w-4 h-4" />
            </div>
          </div>
        </div>

        <div className="bg-white border border-slate-200/90 rounded-xl overflow-hidden">
          <div className="h-1 bg-gradient-to-r from-blue-500 to-indigo-500" />
          <div className="p-5 flex items-start justify-between gap-3">
            <div className="min-w-0">
              <div className="text-xs font-medium text-slate-500 mb-1.5">
                Payment Integration
              </div>
              <div className="text-base font-semibold text-slate-900 mb-1">
                {darajaConfigured ? 'Safaricom Daraja Live' : 'Instant Checkout Active'}
              </div>
              <div className="text-xs text-slate-500 tabular-nums">
                {activeVehiclesCount} active of {vehicles.length} matatus
              </div>
            </div>
            <div className="w-9 h-9 rounded-lg bg-blue-50 text-blue-700 flex items-center justify-center shrink-0">
              <ShieldCheck className="w-4 h-4" />
            </div>
          </div>
        </div>
      </div>

      {/* Collections & Boarding Stage Analytics */}
      <CollectionChart
        vehicles={vehicles}
        payments={payments}
        selectedDate={selectedDate}
      />

      {/* Main Split: Left = Vehicle Totals + Live Incoming Fare Table | Right = Integrated Passenger Pay */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        <div className="lg:col-span-7 space-y-6">
          {/* Per-Matatu Live Totals */}
          <section className="bg-white border border-slate-200/90 rounded-xl overflow-hidden">
            <div className="px-5 py-3.5 border-b border-slate-200 flex items-center justify-between">
              <div>
                <h2 className="text-sm font-semibold text-slate-900">
                  Fleet Totals Today
                </h2>
                <p className="text-xs text-slate-500">
                  Daily target progress per registration plate
                </p>
              </div>
              <button
                type="button"
                onClick={() => onNavigate('fleet')}
                className="text-xs font-medium text-emerald-700 hover:text-emerald-800 cursor-pointer whitespace-nowrap shrink-0"
              >
                Manage Matatus
              </button>
            </div>
            <div className="divide-y divide-slate-100">
              {vehicles.map((v, idx) => {
                const vehFares = farePayments.filter((p) => p.vehicleId === v.id);
                const collected = vehFares.reduce((sum, p) => sum + p.amount, 0);
                const pct = Math.min(
                  100,
                  Math.round((collected / Math.max(1, v.dailyTarget)) * 100)
                );
                const remaining = Math.max(0, v.dailyTarget - collected);
                const isTargeted = selectedVehicle?.id === v.id;
                const media = getVehicleMedia(v, idx);
                const barClass =
                  pct >= 100
                    ? 'bg-gradient-to-r from-emerald-500 to-teal-500'
                    : pct >= 50
                      ? 'bg-emerald-600'
                      : 'bg-amber-500';

                return (
                  <div
                    key={v.id}
                    className={`px-5 py-3.5 flex flex-wrap items-center justify-between gap-4 transition-colors duration-150 ${
                      isTargeted ? 'bg-emerald-50/40' : 'hover:bg-slate-50/70'
                    }`}
                  >
                    <div className="flex items-center gap-3 min-w-0 flex-1">
                      {media ? (
                        <img
                          src={media.src}
                          alt={media.alt}
                          referrerPolicy="no-referrer"
                          className="w-14 h-10 rounded-lg object-cover border border-slate-200 shrink-0 hidden sm:block"
                        />
                      ) : (
                        <div className="w-14 h-10 rounded-lg bg-slate-100 border border-slate-200 hidden sm:flex items-center justify-center text-slate-400 shrink-0">
                          <Bus className="w-4 h-4" />
                        </div>
                      )}
                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 mb-1.5">
                          <span className="font-mono text-sm font-bold text-slate-900">
                            {v.plateNumber}
                          </span>
                          {v.nickname && (
                            <>
                              <span className="text-slate-300" aria-hidden="true">
                                ·
                              </span>
                              <span className="text-xs font-medium text-slate-700 truncate">
                                {v.nickname}
                              </span>
                            </>
                          )}
                          <span className="text-slate-300 hidden sm:inline" aria-hidden="true">
                            ·
                          </span>
                          <span className="text-xs text-slate-500 hidden sm:inline tabular-nums">
                            {vehFares.length} fares · {remaining > 0 ? `${formatKES(remaining)} left` : 'Target reached'}
                          </span>
                        </div>
                        <div className="flex items-center gap-2.5 max-w-sm">
                          <div className="flex-1 h-2 bg-slate-100 rounded-full overflow-hidden">
                            <div
                              className={`h-full transition-all duration-300 ${barClass}`}
                              style={{ width: `${pct}%` }}
                            />
                          </div>
                          <span className="text-xs font-mono font-semibold text-slate-600 tabular-nums w-9 text-right">
                            {pct}%
                          </span>
                        </div>
                      </div>
                    </div>

                    <div className="flex items-center gap-2 shrink-0">
                      <div className="text-right mr-1">
                        <div className="font-mono text-sm font-bold text-slate-900 tabular-nums">
                          {formatKES(collected)}
                        </div>
                        <div className="text-xs text-slate-500 font-mono tabular-nums">
                          of {formatKES(v.dailyTarget)}
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() => setPayVehicleId(v.id)}
                        className={`inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium rounded-md border transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                          isTargeted
                            ? 'bg-emerald-700 text-white border-emerald-700'
                            : 'bg-emerald-50 text-emerald-800 border-emerald-200 hover:bg-emerald-100'
                        }`}
                      >
                        <Smartphone className="w-3.5 h-3.5" />
                        <span>Pay</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => setQrVehicle(v)}
                        title="Show Passenger QR Sticker"
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-slate-700 bg-slate-50 border border-slate-200 hover:bg-slate-100 rounded-md cursor-pointer whitespace-nowrap shrink-0"
                      >
                        <QrCode className="w-3.5 h-3.5" />
                        <span>QR</span>
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          </section>

          {/* Live Incoming Fares Stream */}
          <section className="bg-white border border-slate-200/90 rounded-xl overflow-hidden">
            <div className="px-5 py-3.5 border-b border-slate-200 flex items-center justify-between gap-4">
              <div>
                <h2 className="text-sm font-semibold text-slate-900">
                  Live Incoming Fare Payments
                </h2>
                <p className="text-xs text-slate-500">
                  Updates automatically as soon as a passenger pays
                </p>
              </div>
              <button
                type="button"
                onClick={() => onNavigate('transactions')}
                className="text-xs font-medium text-emerald-700 hover:text-emerald-800 cursor-pointer whitespace-nowrap shrink-0"
              >
                Full Ledger
              </button>
            </div>

            {farePayments.length === 0 ? (
              <div className="p-8 text-center text-xs text-slate-500">
                No passenger fares received yet for {selectedDate}. Use the Passenger Pay
                panel on the right or scan a matatu QR code to test live reflection.
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="border-b border-slate-200 bg-slate-50/90 text-xs font-medium text-slate-500">
                      <th className="py-2.5 px-4">Matatu</th>
                      <th className="py-2.5 px-4">Passenger / Stage</th>
                      <th className="py-2.5 px-4">M-Pesa Code</th>
                      <th className="py-2.5 px-4">Status</th>
                      <th className="py-2.5 px-4 text-right">Fare</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 text-xs">
                    {farePayments.slice(0, 10).map((p) => (
                      <motion.tr
                        key={p.id}
                        initial={{ opacity: 0, y: 4 }}
                        animate={{ opacity: 1, y: 0 }}
                        transition={{ duration: 0.16 }}
                        className="hover:bg-slate-50/80 transition-colors"
                      >
                        <td className="py-2.5 px-4 font-mono font-semibold text-slate-900 whitespace-nowrap">
                          {p.plateNumber}
                        </td>
                        <td className="py-2.5 px-4">
                          <div className="text-slate-900 font-medium">
                            {p.payerRef || 'Passenger'}
                          </div>
                          <div className="text-slate-500">{p.stage}</div>
                        </td>
                        <td className="py-2.5 px-4 font-mono text-slate-600 whitespace-nowrap">
                          {p.mpesaCode || p.channel}
                        </td>
                        <td className="py-2.5 px-4 whitespace-nowrap">
                          <div className="inline-flex items-center gap-2">
                            <PaymentStatusLabel status={p.status} />
                            {p.status !== 'Verified' && (
                              <button
                                type="button"
                                onClick={() => void onQuickUpdatePaymentStatus(p, 'Verified')}
                                title="Verify"
                                className="p-1 text-emerald-700 hover:bg-emerald-50 rounded cursor-pointer"
                              >
                                <Check className="w-3 h-3" />
                              </button>
                            )}
                          </div>
                        </td>
                        <td className="py-2.5 px-4 text-right font-mono font-semibold text-emerald-700 tabular-nums whitespace-nowrap">
                          +{formatKES(p.amount)}
                        </td>
                      </motion.tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>
        </div>

        {/* Right Column: Integrated Passenger Fare Checkout */}
        <div className="lg:col-span-5 bg-white border border-slate-200/90 rounded-xl overflow-hidden">
          <div className="h-1 bg-gradient-to-r from-emerald-600 via-teal-500 to-amber-500" />
          <div className="p-6 space-y-4">
            <div className="flex items-start justify-between gap-3 pb-3 border-b border-slate-100">
              <div className="flex items-center gap-3 min-w-0">
                {selectedVehicle && (() => {
                  const selectedMedia = getVehicleMedia(selectedVehicle);
                  return selectedMedia ? (
                    <img
                      src={selectedMedia.src}
                      alt={selectedMedia.alt}
                      referrerPolicy="no-referrer"
                      className="w-14 h-10 rounded-lg object-cover border border-slate-200 shrink-0"
                    />
                  ) : (
                    <div className="w-14 h-10 rounded-lg bg-slate-100 border border-slate-200 flex items-center justify-center text-slate-400 shrink-0">
                      <Bus className="w-4 h-4" />
                    </div>
                  );
                })()}
                <div className="min-w-0">
                  <div className="text-xs font-semibold text-emerald-700 mb-0.5">
                    Passenger Fare Payment
                  </div>
                  <h2 className="text-base font-semibold text-slate-900 truncate">
                    Pay or Trigger M-Pesa Fare
                  </h2>
                  <p className="text-xs text-slate-500 truncate">
                    Payments reflect instantly in the live feed.
                  </p>
                </div>
              </div>
              {selectedVehicle && (
                <button
                  type="button"
                  onClick={() => setQrVehicle(selectedVehicle)}
                  className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-slate-700 bg-slate-50 border border-slate-200 hover:bg-slate-100 rounded-lg cursor-pointer whitespace-nowrap shrink-0"
                >
                  <QrCode className="w-3.5 h-3.5" />
                  <span>QR</span>
                </button>
              )}
            </div>

          <form onSubmit={(e) => void handlePassengerPay(e)} className="space-y-4">
            <div>
              <label htmlFor="ov-veh" className="block text-xs font-medium text-slate-700 mb-1.5">
                Matatu
              </label>
              <select
                id="ov-veh"
                value={selectedVehicle?.id || ''}
                onChange={(e) => setPayVehicleId(e.target.value)}
                className="w-full h-10 px-3 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-600"
              >
                {vehicles.map((v) => (
                  <option key={v.id} value={v.id}>
                    {v.plateNumber}{v.nickname ? ` — ${v.nickname}` : ''} ({v.mpesaTill || 'No Till'})
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label htmlFor="ov-phone" className="block text-xs font-medium text-slate-700 mb-1.5">
                Passenger Phone (M-Pesa)
              </label>
              <input
                id="ov-phone"
                type="tel"
                required
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                placeholder="0712345678"
                className="w-full h-10 px-3 text-sm font-mono bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-600"
              />
            </div>

            <div>
              <label htmlFor="ov-amount" className="block text-xs font-medium text-slate-700 mb-1.5">
                Fare Amount (KES)
              </label>
              <div className="flex flex-wrap gap-1.5 mb-2">
                {QUICK_FARES.map((f) => (
                  <button
                    key={f}
                    type="button"
                    onClick={() => setAmount(String(f))}
                    className={`px-2.5 py-1 text-xs font-mono font-medium rounded border cursor-pointer ${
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
                id="ov-amount"
                type="number"
                min={1}
                max={500000}
                required
                value={amount}
                onChange={(e) => setAmount(e.target.value)}
                className="w-full h-10 px-3 text-sm font-mono font-semibold tabular-nums bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-600"
              />
            </div>

            <div>
              <label htmlFor="ov-stage" className="block text-xs font-medium text-slate-700 mb-1.5">
                Stage
              </label>
              <div className="flex flex-wrap gap-1 mb-2">
                {QUICK_STAGES.map((s) => (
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
              <input
                id="ov-stage"
                type="text"
                required
                maxLength={48}
                value={stage}
                onChange={(e) => setStage(e.target.value)}
                className="w-full h-9 px-3 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-600"
              />
            </div>

            {payError && (
              <div className="p-3 rounded-lg border border-red-200 bg-red-50 text-xs text-red-700">
                {payError}
              </div>
            )}

            {lastReceipt && (
              <div className="p-3 rounded-lg border border-emerald-200 bg-emerald-50 text-xs text-emerald-800 flex items-center gap-2">
                <CheckCircle2 className="w-4 h-4 shrink-0" />
                <span>
                  Paid &amp; reflected! M-Pesa receipt{' '}
                  <strong className="font-mono">{lastReceipt}</strong>
                </span>
              </div>
            )}

            {stkSession ? (
              <div className="p-4 rounded-xl bg-slate-900 text-white space-y-3">
                <div className="text-xs font-semibold text-emerald-400">
                  M-Pesa STK Push sent to {stkSession.maskedPhone}
                </div>
                {stkSession.mode === 'daraja' ? (
                  <div className="text-xs text-slate-300">
                    Waiting for passenger to enter M-Pesa PIN on their phone...
                  </div>
                ) : (
                  <div className="space-y-2.5">
                    <input
                      type="password"
                      inputMode="numeric"
                      maxLength={4}
                      placeholder="Enter 4-digit PIN"
                      value={stkPin}
                      onChange={(e) => setStkPin(e.target.value.replace(/\D/g, '').slice(0, 4))}
                      className="w-full h-9 px-3 text-center font-mono tracking-widest bg-slate-800 border border-slate-700 rounded text-sm text-white"
                    />
                    <div className="grid grid-cols-2 gap-2">
                      <button
                        type="button"
                        disabled={confirmingStk}
                        onClick={() => void handleConfirmPreviewStk('cancel')}
                        className="h-9 text-xs font-medium text-slate-200 bg-slate-800 hover:bg-slate-700 rounded cursor-pointer"
                      >
                        Cancel
                      </button>
                      <button
                        type="button"
                        disabled={confirmingStk}
                        onClick={() => void handleConfirmPreviewStk('confirm')}
                        className="h-9 text-xs font-semibold text-white bg-emerald-600 hover:bg-emerald-500 rounded cursor-pointer"
                      >
                        {confirmingStk ? 'Paying...' : `Confirm ${formatKES(Number(amount) || 0)}`}
                      </button>
                    </div>
                  </div>
                )}
              </div>
            ) : (
              <button
                type="submit"
                disabled={submittingPay}
                className="w-full h-10 inline-flex items-center justify-center gap-2 text-xs font-semibold text-white bg-emerald-700 hover:bg-emerald-800 disabled:opacity-60 rounded-lg transition-colors cursor-pointer"
              >
                <Smartphone className="w-4 h-4" />
                <span>
                  {submittingPay
                    ? 'Sending STK Push...'
                    : `Send M-Pesa STK Push (${formatKES(Number(amount) || 0)})`}
                </span>
              </button>
            )}
          </form>

          {selectedVehicle && (
            <div className="pt-3 border-t border-slate-100 flex items-center justify-between text-xs">
              <span className="text-slate-500">Passenger phone checkout link:</span>
              <a
                href={buildPassengerPayUrl(selectedVehicle, ownerId, Number(amount) || 100)}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1 font-medium text-emerald-700 hover:text-emerald-800 whitespace-nowrap"
              >
                <span>Open Passenger Link</span>
                <ExternalLink className="w-3.5 h-3.5" />
              </a>
            </div>
          )}
          </div>
        </div>
      </div>

      {qrVehicle && (
        <QrStickerModal
          vehicle={qrVehicle}
          ownerId={ownerId}
          onClose={() => setQrVehicle(null)}
        />
      )}
    </div>
  );
}
