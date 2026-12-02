import { useEffect, useState } from 'react';
import { Armchair, Check, CheckCircle2, Plus } from 'lucide-react';
import {
  formatKES,
  PAYMENT_CHANNELS,
  PAYMENT_STATUSES,
  PAYMENT_TX_TYPES,
  sanitizeMpesaCode,
  validatePaymentInput,
  type PaymentInput,
} from '../lib/validation';
import type {
  ActiveNavSection,
  Payment,
  PaymentChannel,
  PaymentStatus,
  PaymentTxType,
  Trip,
  Vehicle,
} from '../types/matatu';
import { SeatMapPicker } from './SeatMapPicker';
import { PaymentStatusLabel } from './StatusLabel';

interface QuickCollectViewProps {
  vehicles: Vehicle[];
  trips: Trip[];
  payments: Payment[];
  selectedDate: string;
  initialVehicleId?: string;
  onCreatePayment: (input: PaymentInput) => Promise<void>;
  onQuickUpdatePaymentStatus: (payment: Payment, nextStatus: 'Verified' | 'Flagged') => Promise<void>;
  onNavigate: (section: ActiveNavSection) => void;
}

const FARE_PRESETS = [50, 80, 100, 120, 150, 200, 500, 1000];
const STAGE_PRESETS = ['Kencom', 'Railways', 'Archives', 'Prestige', 'Junction', 'Roysambu', 'Ngong'];

export function QuickCollectView({
  vehicles,
  trips,
  payments,
  selectedDate,
  initialVehicleId,
  onCreatePayment,
  onQuickUpdatePaymentStatus,
  onNavigate,
}: QuickCollectViewProps) {
  const [vehicleId, setVehicleId] = useState(initialVehicleId || vehicles[0]?.id || '');
  const [tripId, setTripId] = useState('');
  const [txType, setTxType] = useState<PaymentTxType>('Passenger Fare');
  const [channel, setChannel] = useState<PaymentChannel>('M-Pesa Till');
  const [amount, setAmount] = useState('100');
  const [mpesaCode, setMpesaCode] = useState('');
  const [payerRef, setPayerRef] = useState('');
  const [stage, setStage] = useState('Kencom');
  const [status, setStatus] = useState<PaymentStatus>('Verified');
  const [notes, setNotes] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [showSeatMap, setShowSeatMap] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);

  useEffect(() => {
    if (initialVehicleId && vehicles.some((v) => v.id === initialVehicleId)) {
      setVehicleId(initialVehicleId);
    } else if (!vehicleId && vehicles[0]) {
      setVehicleId(vehicles[0].id);
    }
  }, [initialVehicleId, vehicles, vehicleId]);

  const selectedVehicle = vehicles.find((v) => v.id === vehicleId) || vehicles[0];
  const vehicleTrips = trips.filter(
    (t) => t.vehicleId === selectedVehicle?.id && t.shiftDate === selectedDate
  );

  useEffect(() => {
    if (tripId && !vehicleTrips.some((t) => t.id === tripId)) {
      setTripId('');
    }
  }, [vehicleTrips, tripId]);

  const isDigital =
    channel === 'M-Pesa Till' || channel === 'M-Pesa Pochi' || channel === 'Matatu Card';

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedVehicle) return;
    setErrorMsg(null);
    setSuccessMsg(null);

    const validation = validatePaymentInput({
      vehicleId: selectedVehicle.id,
      plateNumber: selectedVehicle.plateNumber,
      tripId: txType === 'Passenger Fare' ? tripId : '',
      txType,
      channel,
      amount: Number(amount),
      mpesaCode: isDigital ? mpesaCode : '',
      payerRef,
      stage,
      shiftDate: selectedDate,
      status,
      notes,
    });

    if (!validation.valid || !validation.sanitized) {
      setErrorMsg(validation.error || 'Please check payment details.');
      return;
    }

    setSubmitting(true);
    try {
      await onCreatePayment(validation.sanitized);
      setSuccessMsg(
        `Saved ${formatKES(validation.sanitized.amount)} (${validation.sanitized.channel}) for ${selectedVehicle.plateNumber}.`
      );
      setMpesaCode('');
      setPayerRef('');
      setNotes('');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to save payment.');
    } finally {
      setSubmitting(false);
    }
  };

  if (vehicles.length === 0) {
    return (
      <div className="bg-white border border-slate-200 rounded-xl p-10 text-center max-w-xl mx-auto my-8">
        <h2 className="text-lg font-semibold text-slate-900 mb-2">
          Register a matatu before logging fares
        </h2>
        <p className="text-sm text-slate-600 mb-6">
          Add at least one vehicle to your fleet so payments and M-Pesa Till receipts are
          linked to the right plate number.
        </p>
        <button
          type="button"
          onClick={() => onNavigate('fleet')}
          className="inline-flex items-center gap-2 px-4 py-2 text-sm font-semibold text-white bg-emerald-700 hover:bg-emerald-800 rounded-lg cursor-pointer whitespace-nowrap shrink-0"
        >
          <Plus className="w-4 h-4" />
          <span>Go to Fleet &amp; Trips</span>
        </button>
      </div>
    );
  }

  const vehicleShiftPayments = payments.filter(
    (p) => p.vehicleId === selectedVehicle?.id && p.shiftDate === selectedDate
  );
  const shiftFares = vehicleShiftPayments
    .filter((p) => p.txType === 'Passenger Fare')
    .reduce((sum, p) => sum + p.amount, 0);
  const shiftMpesa = vehicleShiftPayments
    .filter(
      (p) =>
        p.txType === 'Passenger Fare' &&
        (p.channel === 'M-Pesa Till' || p.channel === 'M-Pesa Pochi' || p.channel === 'Matatu Card')
    )
    .reduce((sum, p) => sum + p.amount, 0);
  const shiftExpenses = vehicleShiftPayments
    .filter((p) => p.txType === 'Operating Expense' || p.txType === 'Crew Allowance')
    .reduce((sum, p) => sum + p.amount, 0);
  const shiftNet = Math.max(0, shiftFares - shiftExpenses);
  const targetPct = selectedVehicle
    ? Math.min(100, Math.round((shiftNet / Math.max(1, selectedVehicle.dailyTarget)) * 100))
    : 0;

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
      {/* Left: Fast Fare & Expense Capture Form */}
      <form
        onSubmit={(e) => void handleSubmit(e)}
        className="lg:col-span-7 bg-white border border-slate-200/90 rounded-xl overflow-hidden"
      >
        <div className="h-1 bg-gradient-to-r from-emerald-600 via-teal-500 to-amber-500" />
        <div className="p-6 space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-2 pb-4 border-b border-slate-100">
            <div>
              <h2 className="text-lg font-semibold text-slate-900">Quick Payment Capture</h2>
              <p className="text-xs text-slate-500">
                Record passenger fares, M-Pesa Till receipts, fuel, or daily remittances for{' '}
                {selectedDate}
              </p>
            </div>
            {selectedVehicle?.mpesaTill && (
              <span className="font-mono text-xs font-semibold text-emerald-800">
                {selectedVehicle.mpesaTill}
              </span>
            )}
          </div>

          {/* Transaction Type */}
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-2">
              Transaction Type
            </label>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-1.5 p-1 bg-slate-100 rounded-lg">
              {PAYMENT_TX_TYPES.map((type) => {
                const isSelected = txType === type;
                const activeTone =
                  type === 'Passenger Fare'
                    ? 'bg-emerald-700 text-white'
                    : type === 'Target Remittance'
                      ? 'bg-blue-700 text-white'
                      : 'bg-amber-600 text-white';
                return (
                  <button
                    key={type}
                    type="button"
                    onClick={() => setTxType(type)}
                    className={`px-2.5 py-2 text-xs font-medium rounded-md transition-colors cursor-pointer whitespace-nowrap truncate ${
                      isSelected
                        ? `${activeTone} shadow-sm`
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    {type}
                  </button>
                );
              })}
            </div>
          </div>

        {/* Vehicle & Optional Trip */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label htmlFor="qc-vehicle" className="block text-xs font-medium text-slate-700 mb-1.5">
              Matatu Vehicle
            </label>
            <select
              id="qc-vehicle"
              value={selectedVehicle?.id || ''}
              onChange={(e) => setVehicleId(e.target.value)}
              className="w-full h-10 px-3 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-600"
            >
              {vehicles.map((v) => (
                <option key={v.id} value={v.id}>
                  {v.plateNumber} — {v.nickname}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label htmlFor="qc-trip" className="block text-xs font-medium text-slate-700 mb-1.5">
              Linked Trip (Optional)
            </label>
            <select
              id="qc-trip"
              value={tripId}
              disabled={txType !== 'Passenger Fare'}
              onChange={(e) => setTripId(e.target.value)}
              className="w-full h-10 px-3 text-sm bg-white border border-slate-300 rounded-lg disabled:bg-slate-50 disabled:text-slate-400 focus:outline-none focus:ring-2 focus:ring-emerald-600"
            >
              <option value="">General Shift (No Trip Linked)</option>
              {vehicleTrips.map((t) => (
                <option key={t.id} value={t.id}>
                  {t.departureTime} · {t.direction} ({t.status})
                </option>
              ))}
            </select>
          </div>
        </div>

        {/* Amount + Quick Presets */}
        <div>
          <label htmlFor="qc-amount" className="block text-xs font-medium text-slate-700 mb-1.5">
            Amount (KES)
          </label>
          <div className="flex flex-wrap gap-1.5 mb-2.5">
            {FARE_PRESETS.map((preset) => (
              <button
                key={preset}
                type="button"
                onClick={() => setAmount(String(preset))}
                className={`px-3 py-1.5 text-xs font-mono font-medium rounded-md border transition-colors cursor-pointer whitespace-nowrap ${
                  Number(amount) === preset
                    ? 'border-emerald-700 bg-emerald-50 text-emerald-800'
                    : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                }`}
              >
                {preset}
              </button>
            ))}
          </div>
          <input
            id="qc-amount"
            type="number"
            min={1}
            max={500000}
            required
            value={amount}
            onChange={(e) => setAmount(e.target.value)}
            className="w-full h-11 px-3.5 text-base font-mono font-semibold tabular-nums bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-600"
          />
        </div>

        {/* Payment Channel */}
        <div>
          <label className="block text-xs font-medium text-slate-700 mb-2">
            Payment Channel
          </label>
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-1.5 p-1 bg-slate-100 rounded-lg">
            {PAYMENT_CHANNELS.map((ch) => (
              <button
                key={ch}
                type="button"
                onClick={() => {
                  setChannel(ch);
                  if (ch === 'Cash') setStatus('Verified');
                }}
                className={`px-2.5 py-2 text-xs font-medium rounded-md transition-colors cursor-pointer whitespace-nowrap truncate ${
                  channel === ch
                    ? 'bg-white text-slate-900 shadow-sm'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {ch}
              </button>
            ))}
          </div>
        </div>

        {/* M-Pesa Code & Payer Ref */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label htmlFor="qc-code" className="block text-xs font-medium text-slate-700 mb-1.5">
              {isDigital ? 'M-Pesa / Card Receipt Code' : 'Receipt Code (N/A for Cash)'}
            </label>
            <input
              id="qc-code"
              type="text"
              maxLength={20}
              disabled={!isDigital}
              placeholder={isDigital ? 'e.g. UJL9K22M8P' : 'Cash payment'}
              value={isDigital ? mpesaCode : ''}
              onChange={(e) => setMpesaCode(sanitizeMpesaCode(e.target.value))}
              className="w-full h-10 px-3 text-sm font-mono uppercase bg-white border border-slate-300 rounded-lg disabled:bg-slate-50 disabled:text-slate-400 focus:outline-none focus:ring-2 focus:ring-emerald-600"
            />
          </div>

          <div>
            <div className="flex items-center justify-between gap-2 mb-1.5">
              <label htmlFor="qc-payer" className="block text-xs font-medium text-slate-700">
                Seat / Phone / Payee Reference
              </label>
              {txType === 'Passenger Fare' && (
                <button
                  type="button"
                  onClick={() => setShowSeatMap((prev) => !prev)}
                  className="inline-flex items-center gap-1 text-xs font-medium text-emerald-700 hover:text-emerald-800 cursor-pointer"
                >
                  <Armchair className="w-3.5 h-3.5" />
                  <span>{showSeatMap ? 'Hide Seat Map' : 'Pick Seat'}</span>
                </button>
              )}
            </div>
            <input
              id="qc-payer"
              type="text"
              maxLength={40}
              placeholder="e.g. Seat 04, 0712***890, Shell Fuel"
              value={payerRef}
              onChange={(e) => setPayerRef(e.target.value)}
              className="w-full h-10 px-3 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-600"
            />
          </div>
        </div>

        {txType === 'Passenger Fare' && showSeatMap && (
          <SeatMapPicker
            selectedSeat={payerRef}
            onSelectSeat={(seat) => setPayerRef(seat)}
            occupiedSeats={vehicleShiftPayments
              .filter((p) => p.txType === 'Passenger Fare' && p.payerRef)
              .map((p) => p.payerRef)}
            capacity={selectedVehicle?.capacity || 14}
          />
        )}

        {/* Stage / Stop + Reconciliation Status */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label htmlFor="qc-stage" className="block text-xs font-medium text-slate-700 mb-1.5">
              Stage / Stop
            </label>
            <input
              id="qc-stage"
              type="text"
              required
              maxLength={48}
              value={stage}
              onChange={(e) => setStage(e.target.value)}
              className="w-full h-10 px-3 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-600 mb-2"
            />
            <div className="flex flex-wrap gap-1.5">
              {STAGE_PRESETS.map((s) => (
                <button
                  key={s}
                  type="button"
                  onClick={() => setStage(s)}
                  className={`px-2 py-1 text-xs rounded border transition-colors cursor-pointer ${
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
            <label htmlFor="qc-status" className="block text-xs font-medium text-slate-700 mb-1.5">
              Reconciliation Status
            </label>
            <select
              id="qc-status"
              value={status}
              onChange={(e) => setStatus(e.target.value as PaymentStatus)}
              className="w-full h-10 px-3 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-600 mb-2"
            >
              {PAYMENT_STATUSES.map((st) => (
                <option key={st} value={st}>
                  {st}
                </option>
              ))}
            </select>
            <p className="text-xs text-slate-500">
              Mark Pending if awaiting SMS till confirmation; Verified locks the amount.
            </p>
          </div>
        </div>

        {/* Notes */}
        <div>
          <label htmlFor="qc-notes" className="block text-xs font-medium text-slate-700 mb-1.5">
            Notes (Optional)
          </label>
          <input
            id="qc-notes"
            type="text"
            maxLength={160}
            placeholder="Shift remark, diesel receipt note, or discrepancy detail"
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
            className="w-full h-10 px-3 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-600"
          />
        </div>

        {errorMsg && (
          <div className="p-3 rounded-lg border border-red-200 bg-red-50 text-xs text-red-700">
            {errorMsg}
          </div>
        )}

        {successMsg && (
          <div className="p-3 rounded-lg border border-emerald-200 bg-emerald-50 text-xs text-emerald-800 flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4 shrink-0" />
            <span>{successMsg}</span>
          </div>
        )}

          <div className="pt-2 flex items-center justify-end gap-3">
            <button
              type="submit"
              disabled={submitting}
              className="inline-flex items-center gap-2 px-5 py-2.5 text-sm font-semibold text-white bg-emerald-700 hover:bg-emerald-800 disabled:opacity-60 rounded-lg transition-colors cursor-pointer whitespace-nowrap shrink-0"
            >
              <Plus className="w-4 h-4" />
              <span>{submitting ? 'Saving...' : `Record ${txType}`}</span>
            </button>
          </div>
        </div>
      </form>

      {/* Right: Live Selected Vehicle Shift Summary */}
      <div className="lg:col-span-5 space-y-4">
        <div className="bg-white border border-slate-200/90 rounded-xl overflow-hidden">
          <div className="h-1 bg-gradient-to-r from-emerald-500 to-teal-500" />
          <div className="p-6">
            <div className="flex items-center justify-between gap-2 mb-4">
              <div>
                <div className="font-mono text-base font-bold text-slate-900">
                  {selectedVehicle?.plateNumber}
                </div>
                <div className="text-xs text-slate-500">
                  {selectedVehicle?.nickname} · {selectedVehicle?.routeName}
                </div>
              </div>
              <span className="font-mono text-sm font-semibold text-emerald-700 tabular-nums">
                {targetPct}% target
              </span>
            </div>

            <div className="w-full h-2.5 bg-slate-100 rounded-full overflow-hidden mb-5">
              <div
                className="h-full bg-gradient-to-r from-emerald-500 to-teal-500 transition-all duration-300"
                style={{ width: `${targetPct}%` }}
              />
            </div>

          <div className="grid grid-cols-3 gap-3 pt-4 border-t border-slate-100">
            <div>
              <div className="text-xs text-slate-500 mb-1">Gross Fares</div>
              <div className="font-mono text-sm font-semibold text-slate-900 tabular-nums">
                {formatKES(shiftFares)}
              </div>
            </div>
            <div>
              <div className="text-xs text-slate-500 mb-1">M-Pesa Digital</div>
              <div className="font-mono text-sm font-semibold text-slate-900 tabular-nums">
                {formatKES(shiftMpesa)}
              </div>
            </div>
            <div>
              <div className="text-xs text-slate-500 mb-1">Net Balance</div>
              <div className="font-mono text-sm font-semibold text-emerald-700 tabular-nums">
                {formatKES(shiftNet)}
              </div>
            </div>
          </div>
          </div>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="px-5 py-3.5 border-b border-slate-200 flex items-center justify-between">
            <h3 className="text-sm font-semibold text-slate-900">
              Latest for {selectedVehicle?.plateNumber}
            </h3>
            <span className="text-xs text-slate-500 tabular-nums">
              {vehicleShiftPayments.length} logs today
            </span>
          </div>

          {vehicleShiftPayments.length === 0 ? (
            <div className="p-6 text-center text-xs text-slate-500">
              No payments recorded yet for {selectedVehicle?.plateNumber} on {selectedDate}.
            </div>
          ) : (
            <div className="divide-y divide-slate-100">
              {vehicleShiftPayments.slice(0, 6).map((p) => (
                <div
                  key={p.id}
                  className="px-5 py-3 flex items-center justify-between gap-3 text-xs"
                >
                  <div className="min-w-0">
                    <div className="font-medium text-slate-900 truncate">
                      {p.txType} · {p.stage}
                    </div>
                    <div className="text-slate-500 font-mono truncate">
                      {p.channel} {p.mpesaCode ? `· ${p.mpesaCode}` : ''}
                    </div>
                  </div>
                  <div className="flex items-center gap-3 shrink-0">
                    <PaymentStatusLabel status={p.status} />
                    <span className="font-mono font-semibold text-slate-900 tabular-nums">
                      {formatKES(p.amount)}
                    </span>
                    {p.status !== 'Verified' && (
                      <button
                        type="button"
                        onClick={() => void onQuickUpdatePaymentStatus(p, 'Verified')}
                        title="Verify payment"
                        className="p-1 text-emerald-700 hover:bg-emerald-50 rounded cursor-pointer"
                      >
                        <Check className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
