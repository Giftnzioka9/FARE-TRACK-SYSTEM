import { useRef, useState } from 'react';
import {
  Bus,
  Camera,
  Check,
  CheckCircle2,
  Lock,
  Minus,
  Pencil,
  Plus,
  QrCode,
  Trash2,
  X,
} from 'lucide-react';
import { QrStickerModal } from './QrStickerModal';
import { FEATURED_BUS_PRESETS } from '../lib/seedData';
import {
  compressVehiclePhoto,
  FEATURED_SHOWCASE_IMAGES,
  getVehicleMedia,
  VEHICLE_PHOTO_PRESETS,
} from '../lib/vehicleMedia';
import {
  formatKES,
  getCurrentTimeString,
  sanitizeMpesaTill,
  sanitizePlateNumber,
  TRIP_DIRECTIONS,
  validateTripInput,
  validateVehicleInput,
  VEHICLE_STATUSES,
  type TripInput,
  type VehicleInput,
} from '../lib/validation';
import type {
  Payment,
  Trip,
  TripDirection,
  TripStatus,
  Vehicle,
  VehicleStatus,
} from '../types/matatu';
import { TripStatusLabel, VehicleStatusLabel } from './StatusLabel';

interface FleetTripsViewProps {
  ownerId: string;
  vehicles: Vehicle[];
  trips: Trip[];
  payments: Payment[];
  selectedDate: string;
  addingFeaturedBuses?: boolean;
  onAddFeaturedBuses?: () => Promise<void>;
  onCreateVehicle: (input: VehicleInput) => Promise<void>;
  onUpdateVehicle: (vehicle: Vehicle, input: VehicleInput) => Promise<void>;
  onQuickUpdateVehicleStatus: (vehicle: Vehicle, status: VehicleStatus) => Promise<void>;
  onQuickUpdateVehicleTill?: (vehicle: Vehicle, mpesaTill: string) => Promise<void>;
  onDeleteVehicle: (vehicleId: string) => Promise<void>;
  onCreateTrip: (input: TripInput) => Promise<void>;
  onUpdateTrip: (
    trip: Trip,
    updates: { passengerCount?: number; status?: TripStatus }
  ) => Promise<void>;
  onDeleteTrip: (tripId: string) => Promise<void>;
}

export function FleetTripsView({
  ownerId,
  vehicles,
  trips,
  payments,
  selectedDate,
  addingFeaturedBuses = false,
  onAddFeaturedBuses,
  onCreateVehicle,
  onUpdateVehicle,
  onQuickUpdateVehicleStatus,
  onQuickUpdateVehicleTill,
  onDeleteVehicle,
  onCreateTrip,
  onUpdateTrip,
  onDeleteTrip,
}: FleetTripsViewProps) {
  const [qrVehicle, setQrVehicle] = useState<Vehicle | null>(null);
  // Vehicle modal state
  const [vehicleModalOpen, setVehicleModalOpen] = useState(false);
  const [editingVehicle, setEditingVehicle] = useState<Vehicle | null>(null);
  const [plateNumber, setPlateNumber] = useState('');
  const [nickname, setNickname] = useState('');
  const [routeName, setRouteName] = useState('');
  const [capacity, setCapacity] = useState('14');
  const [driverName, setDriverName] = useState('');
  const [conductorName, setConductorName] = useState('');
  const [dailyTarget, setDailyTarget] = useState('6500');
  const [mpesaTill, setMpesaTill] = useState('');
  const [vehicleStatus, setVehicleStatus] = useState<VehicleStatus>('Active');
  const [photoUrl, setPhotoUrl] = useState('');
  const [uploadingPhoto, setUploadingPhoto] = useState(false);
  const [vehicleError, setVehicleError] = useState<string | null>(null);
  const [savingVehicle, setSavingVehicle] = useState(false);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [editingTillId, setEditingTillId] = useState<string | null>(null);
  const [inlineTillValue, setInlineTillValue] = useState('');
  const [savingTill, setSavingTill] = useState(false);

  // Trip modal state
  const [tripModalOpen, setTripModalOpen] = useState(false);
  const [tripVehicleId, setTripVehicleId] = useState(vehicles[0]?.id || '');
  const [tripDirection, setTripDirection] = useState<TripDirection>('Inbound to CBD');
  const [departureTime, setDepartureTime] = useState(getCurrentTimeString());
  const [baseFare, setBaseFare] = useState('100');
  const [passengerCount, setPassengerCount] = useState('0');
  const [tripError, setTripError] = useState<string | null>(null);
  const [savingTrip, setSavingTrip] = useState(false);

  const [confirmDeleteVehicleId, setConfirmDeleteVehicleId] = useState<string | null>(null);

  const openAddVehicle = () => {
    setEditingVehicle(null);
    setPlateNumber('');
    setNickname('');
    setRouteName('');
    setCapacity('14');
    setDriverName('');
    setConductorName('');
    setDailyTarget('6500');
    setMpesaTill('');
    setVehicleStatus('Active');
    setPhotoUrl('');
    setVehicleError(null);
    setVehicleModalOpen(true);
  };

  const openEditVehicle = (v: Vehicle) => {
    setEditingVehicle(v);
    setPlateNumber(v.plateNumber);
    setNickname(v.nickname);
    setRouteName(v.routeName);
    setCapacity(String(v.capacity));
    setDriverName(v.driverName);
    setConductorName(v.conductorName);
    setDailyTarget(String(v.dailyTarget));
    setMpesaTill(v.mpesaTill);
    setVehicleStatus(v.status);
    setPhotoUrl(v.photoUrl || '');
    setVehicleError(null);
    setVehicleModalOpen(true);
  };

  const handlePhotoFileSelected = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    setVehicleError(null);
    setUploadingPhoto(true);
    try {
      const compressed = await compressVehiclePhoto(file);
      setPhotoUrl(compressed);
    } catch (err) {
      setVehicleError(
        err instanceof Error ? err.message : 'Unable to process the selected picture.'
      );
    } finally {
      setUploadingPhoto(false);
    }
  };

  const handleSaveInlineTill = async (v: Vehicle) => {
    if (!onQuickUpdateVehicleTill) return;
    setSavingTill(true);
    try {
      await onQuickUpdateVehicleTill(v, inlineTillValue);
      setEditingTillId(null);
    } finally {
      setSavingTill(false);
    }
  };

  const handleSaveVehicle = async (e: React.FormEvent) => {
    e.preventDefault();
    setVehicleError(null);
    const result = validateVehicleInput({
      plateNumber,
      nickname,
      routeName,
      capacity: Number(capacity),
      driverName,
      conductorName,
      dailyTarget: Number(dailyTarget),
      mpesaTill,
      status: vehicleStatus,
      photoUrl,
    });
    if (!result.valid || !result.sanitized) {
      setVehicleError(result.error || 'Invalid vehicle details.');
      return;
    }

    setSavingVehicle(true);
    try {
      if (editingVehicle) {
        await onUpdateVehicle(editingVehicle, result.sanitized);
      } else {
        await onCreateVehicle(result.sanitized);
      }
      setVehicleModalOpen(false);
    } catch (err) {
      setVehicleError(err instanceof Error ? err.message : 'Failed to save vehicle.');
    } finally {
      setSavingVehicle(false);
    }
  };

  const openAddTrip = () => {
    setTripVehicleId(vehicles[0]?.id || '');
    setTripDirection('Inbound to CBD');
    setDepartureTime(getCurrentTimeString());
    setBaseFare('100');
    setPassengerCount('0');
    setTripError(null);
    setTripModalOpen(true);
  };

  const handleSaveTrip = async (e: React.FormEvent) => {
    e.preventDefault();
    setTripError(null);
    const vehicle = vehicles.find((v) => v.id === tripVehicleId);
    if (!vehicle) {
      setTripError('Please select a registered vehicle.');
      return;
    }

    const result = validateTripInput({
      vehicleId: vehicle.id,
      plateNumber: vehicle.plateNumber,
      routeName: vehicle.routeName,
      direction: tripDirection,
      shiftDate: selectedDate,
      departureTime,
      baseFare: Number(baseFare),
      passengerCount: Number(passengerCount),
      status: 'In Progress',
    });

    if (!result.valid || !result.sanitized) {
      setTripError(result.error || 'Invalid trip details.');
      return;
    }

    setSavingTrip(true);
    try {
      await onCreateTrip(result.sanitized);
      setTripModalOpen(false);
    } catch (err) {
      setTripError(err instanceof Error ? err.message : 'Failed to start trip.');
    } finally {
      setSavingTrip(false);
    }
  };

  const shiftTrips = trips.filter((t) => t.shiftDate === selectedDate);
  const activeCount = vehicles.filter((v) => v.status === 'Active').length;
  const totalFleetTarget = vehicles.reduce((sum, v) => sum + v.dailyTarget, 0);
  const existingPlatesSet = new Set(vehicles.map((v) => sanitizePlateNumber(v.plateNumber)));
  const missingFeaturedCount = FEATURED_BUS_PRESETS.filter(
    (p) => !existingPlatesSet.has(sanitizePlateNumber(p.plateNumber))
  ).length;

  return (
    <div className="space-y-8">
      {/* Section 1: Matatu Fleet Registry */}
      <section className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <h2 className="text-lg font-semibold text-slate-900">Matatu Fleet Registry</h2>
            <p className="text-xs text-slate-500 tabular-nums">
              {vehicles.length} registered ({activeCount} active) · Combined daily target{' '}
              <span className="font-mono font-semibold text-slate-700">
                {formatKES(totalFleetTarget)}
              </span>
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2 shrink-0">
            {onAddFeaturedBuses && missingFeaturedCount > 0 && (
              <button
                type="button"
                disabled={addingFeaturedBuses}
                onClick={() => void onAddFeaturedBuses()}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-emerald-800 bg-emerald-50 border border-emerald-200 hover:bg-emerald-100 disabled:opacity-60 rounded-lg transition-colors cursor-pointer whitespace-nowrap shrink-0"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>
                  {addingFeaturedBuses
                    ? 'Adding Buses...'
                    : `Add ${missingFeaturedCount} Featured Buses`}
                </span>
              </button>
            )}
            <button
              type="button"
              onClick={openAddVehicle}
              className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold text-white bg-emerald-700 hover:bg-emerald-800 rounded-lg transition-colors cursor-pointer whitespace-nowrap shrink-0"
            >
              <Plus className="w-4 h-4" />
              <span>Add Matatu</span>
            </button>
          </div>
        </div>

        {/* Visual Showcase of Featured Nairobi Fleet Buses */}
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
          {FEATURED_SHOWCASE_IMAGES.map((bus) => {
            const isRegistered = existingPlatesSet.has(sanitizePlateNumber(bus.plateNumber));
            const preset = FEATURED_BUS_PRESETS.find((p) => p.plateNumber === bus.plateNumber);
            return (
              <div
                key={bus.plateNumber}
                className="bg-white border border-slate-200/90 rounded-xl overflow-hidden flex flex-col"
              >
                <div className="aspect-video bg-slate-900 overflow-hidden relative">
                  <img
                    src={bus.src}
                    alt={bus.alt}
                    referrerPolicy="no-referrer"
                    className="w-full h-full object-cover object-center"
                  />
                  <div className="absolute inset-0 bg-gradient-to-t from-slate-950/70 via-transparent to-transparent" />
                  <div className="absolute bottom-2.5 left-3 right-3 flex items-end justify-between gap-2 text-white">
                    <span className="font-mono text-xs font-bold tracking-wide">
                      {bus.plateNumber}
                    </span>
                    <span className="text-[11px] font-medium text-emerald-300">
                      {isRegistered ? 'In Fleet' : 'Ready to Add'}
                    </span>
                  </div>
                </div>
                <div className="p-3.5 flex items-center justify-between gap-3">
                  <div className="min-w-0">
                    <div className="text-xs font-semibold text-slate-900 truncate">
                      {bus.title}
                    </div>
                    <div className="text-[11px] text-slate-500 truncate">{bus.route}</div>
                  </div>
                  {preset && !isRegistered && (
                    <button
                      type="button"
                      onClick={() => void onCreateVehicle(preset)}
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 text-[11px] font-semibold text-white bg-emerald-700 hover:bg-emerald-800 rounded-md cursor-pointer whitespace-nowrap shrink-0"
                    >
                      <Plus className="w-3 h-3" />
                      <span>Add</span>
                    </button>
                  )}
                  {isRegistered && (
                    <span className="text-[11px] font-semibold text-emerald-700 whitespace-nowrap shrink-0">
                      Active
                    </span>
                  )}
                </div>
              </div>
            );
          })}
        </div>

        {vehicles.length === 0 ? (
          <div className="bg-white border border-slate-200/90 rounded-xl p-8 text-center">
            <p className="text-sm text-slate-600 mb-4">No matatus registered yet.</p>
            <button
              type="button"
              onClick={openAddVehicle}
              className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold text-white bg-emerald-700 hover:bg-emerald-800 rounded-lg cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>Register First Matatu</span>
            </button>
          </div>
        ) : (
          <div className="bg-white border border-slate-200/90 rounded-xl overflow-hidden">
            <div className="h-1 bg-gradient-to-r from-emerald-500 via-teal-500 to-blue-500" />
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-slate-200 bg-slate-50/90 text-xs font-medium text-slate-500">
                    <th className="py-2.5 px-4">Plate &amp; Vehicle</th>
                    <th className="py-2.5 px-4">Route</th>
                    <th className="py-2.5 px-4">Driver &amp; Conductor</th>
                    <th className="py-2.5 px-4">M-Pesa Till</th>
                    <th className="py-2.5 px-4 text-right">Daily Target</th>
                    <th className="py-2.5 px-4">Status</th>
                    <th className="py-2.5 px-4 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 text-xs">
                  {vehicles.map((v, idx) => {
                    const media = getVehicleMedia(v, idx);
                    const isEditingTill = editingTillId === v.id;
                    return (
                    <tr key={v.id} className="hover:bg-slate-50/80 transition-colors">
                      <td className="py-3 px-4 whitespace-nowrap">
                        <div className="flex items-center gap-3">
                          {media ? (
                            <img
                              src={media.src}
                              alt={media.alt}
                              referrerPolicy="no-referrer"
                              className="w-14 h-10 rounded-lg object-cover border border-slate-200 shrink-0"
                            />
                          ) : (
                            <div
                              title="No photo"
                              className="w-14 h-10 rounded-lg bg-slate-100 border border-slate-200 flex items-center justify-center text-slate-400 shrink-0"
                            >
                              <Bus className="w-4 h-4" />
                            </div>
                          )}
                          <div>
                            <div className="font-mono font-semibold text-slate-900">
                              {v.plateNumber}
                            </div>
                            <div className="text-slate-500">
                              {v.nickname ? `${v.nickname} · ` : ''}
                              {v.capacity}-seater
                            </div>
                          </div>
                        </div>
                      </td>
                      <td className="py-3 px-4 text-slate-800">{v.routeName || '—'}</td>
                      <td className="py-3 px-4">
                        <div className="text-slate-800">{v.driverName || '—'}</div>
                        <div className="text-slate-500">{v.conductorName || '—'}</div>
                      </td>
                      <td className="py-3 px-4 font-mono text-slate-700 whitespace-nowrap">
                        {isEditingTill ? (
                          <div className="inline-flex items-center gap-1">
                            <input
                              type="text"
                              autoFocus
                              maxLength={24}
                              placeholder="Till 584920"
                              value={inlineTillValue}
                              onChange={(e) => setInlineTillValue(e.target.value)}
                              onKeyDown={(e) => {
                                if (e.key === 'Enter') {
                                  e.preventDefault();
                                  void handleSaveInlineTill(v);
                                } else if (e.key === 'Escape') {
                                  setEditingTillId(null);
                                }
                              }}
                              className="w-28 h-7 px-2 text-xs font-mono bg-white border border-emerald-500 rounded focus:outline-none focus:ring-1 focus:ring-emerald-600"
                            />
                            <button
                              type="button"
                              disabled={savingTill}
                              onClick={() => void handleSaveInlineTill(v)}
                              title="Save Till Number"
                              className="p-1 text-white bg-emerald-700 hover:bg-emerald-800 rounded cursor-pointer"
                            >
                              <Check className="w-3 h-3" />
                            </button>
                            <button
                              type="button"
                              onClick={() => setEditingTillId(null)}
                              title="Cancel"
                              className="p-1 text-slate-500 hover:bg-slate-100 rounded cursor-pointer"
                            >
                              <X className="w-3 h-3" />
                            </button>
                          </div>
                        ) : (
                          <button
                            type="button"
                            onClick={() => {
                              setEditingTillId(v.id);
                              setInlineTillValue(v.mpesaTill || '');
                            }}
                            title="Edit M-Pesa Till / Paybill"
                            className="inline-flex items-center gap-1.5 px-2 py-1 -ml-2 rounded hover:bg-slate-100 text-left cursor-pointer group"
                          >
                            <span>{v.mpesaTill || 'Add Till'}</span>
                            <Pencil className="w-3 h-3 text-slate-400 group-hover:text-emerald-700" />
                          </button>
                        )}
                      </td>
                      <td className="py-3 px-4 text-right font-mono font-semibold text-slate-900 tabular-nums whitespace-nowrap">
                        {formatKES(v.dailyTarget)}
                      </td>
                      <td className="py-3 px-4 whitespace-nowrap">
                        <div className="flex items-center gap-2">
                          <VehicleStatusLabel status={v.status} />
                          <select
                            aria-label={`Change status for ${v.plateNumber}`}
                            value={v.status}
                            onChange={(e) =>
                              void onQuickUpdateVehicleStatus(v, e.target.value as VehicleStatus)
                            }
                            className="h-7 px-1.5 text-[11px] bg-slate-50 border border-slate-200 rounded text-slate-600 hover:bg-white focus:outline-none focus:ring-1 focus:ring-emerald-600 cursor-pointer"
                          >
                            {VEHICLE_STATUSES.map((st) => (
                              <option key={st} value={st}>
                                {st}
                              </option>
                            ))}
                          </select>
                        </div>
                      </td>
                      <td className="py-3 px-4 text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() => setQrVehicle(v)}
                            title="Passenger QR Sticker"
                            className="inline-flex items-center gap-1 px-2 py-1 text-xs font-medium text-emerald-700 bg-emerald-50 hover:bg-emerald-100 rounded cursor-pointer"
                          >
                            <QrCode className="w-3.5 h-3.5" />
                            <span>QR</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => openEditVehicle(v)}
                            title="Edit matatu details, photo, text, and till"
                            className="inline-flex items-center gap-1 px-2 py-1 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded cursor-pointer"
                          >
                            <Pencil className="w-3 h-3" />
                            <span>Edit</span>
                          </button>
                          {confirmDeleteVehicleId === v.id ? (
                            <div className="inline-flex items-center gap-1 ml-1">
                              <button
                                type="button"
                                onClick={() => {
                                  void onDeleteVehicle(v.id);
                                  setConfirmDeleteVehicleId(null);
                                }}
                                className="px-2 py-1 text-xs font-medium text-white bg-red-600 hover:bg-red-700 rounded cursor-pointer"
                              >
                                Delete
                              </button>
                              <button
                                type="button"
                                onClick={() => setConfirmDeleteVehicleId(null)}
                                className="px-2 py-1 text-xs text-slate-600 hover:bg-slate-100 rounded cursor-pointer"
                              >
                                Cancel
                              </button>
                            </div>
                          ) : (
                            <button
                              type="button"
                              onClick={() => setConfirmDeleteVehicleId(v.id)}
                              title="Delete matatu"
                              className="p-1.5 text-slate-400 hover:text-red-700 hover:bg-red-50 rounded cursor-pointer"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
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
          </div>
        )}
      </section>

      {/* Section 2: Route Trips & Settlement */}
      <section className="space-y-4 pt-4 border-t border-slate-200">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <h2 className="text-lg font-semibold text-slate-900">
              Route Trips &amp; Shift Settlement ({selectedDate})
            </h2>
            <p className="text-xs text-slate-500">
              Compare expected passenger fare revenue against logged M-Pesa and cash receipts per trip
            </p>
          </div>
          <button
            type="button"
            disabled={vehicles.length === 0}
            onClick={openAddTrip}
            className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold text-slate-800 bg-white border border-slate-300 hover:bg-slate-50 disabled:opacity-50 rounded-lg transition-colors cursor-pointer whitespace-nowrap shrink-0"
          >
            <Plus className="w-4 h-4" />
            <span>Start Trip</span>
          </button>
        </div>

        {shiftTrips.length === 0 ? (
          <div className="bg-white border border-slate-200 rounded-xl p-8 text-center">
            <p className="text-sm text-slate-600">
              No route trips started for {selectedDate} yet.
            </p>
          </div>
        ) : (
          <div className="bg-white border border-slate-200/90 rounded-xl overflow-hidden">
            <div className="h-1 bg-gradient-to-r from-amber-500 to-emerald-500" />
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-slate-200 bg-slate-50/90 text-xs font-medium text-slate-500">
                    <th className="py-2.5 px-4">Departure &amp; Plate</th>
                    <th className="py-2.5 px-4">Route &amp; Direction</th>
                    <th className="py-2.5 px-4">Passengers</th>
                    <th className="py-2.5 px-4 text-right">Expected Fare</th>
                    <th className="py-2.5 px-4 text-right">Logged Receipts</th>
                    <th className="py-2.5 px-4">Status</th>
                    <th className="py-2.5 px-4 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 text-xs">
                  {shiftTrips.map((trip) => {
                    const linkedCollected = payments
                      .filter((p) => p.tripId === trip.id && p.txType === 'Passenger Fare')
                      .reduce((sum, p) => sum + p.amount, 0);
                    const expectedFare = trip.passengerCount * trip.baseFare;
                    const isSettled = trip.status === 'Settled';

                    return (
                      <tr key={trip.id} className="hover:bg-slate-50/80 transition-colors">
                        <td className="py-3 px-4 whitespace-nowrap">
                          <div className="font-mono font-semibold text-slate-900">
                            {trip.plateNumber}
                          </div>
                          <div className="font-mono text-slate-500 tabular-nums">
                            {trip.departureTime} · {formatKES(trip.baseFare)} fare
                          </div>
                        </td>
                        <td className="py-3 px-4">
                          <div className="font-medium text-slate-900">{trip.direction}</div>
                          <div className="text-slate-500">{trip.routeName}</div>
                        </td>
                        <td className="py-3 px-4 whitespace-nowrap">
                          <div className="inline-flex items-center gap-2">
                            {!isSettled && (
                              <button
                                type="button"
                                disabled={trip.passengerCount <= 0}
                                onClick={() =>
                                  void onUpdateTrip(trip, {
                                    passengerCount: Math.max(0, trip.passengerCount - 1),
                                  })
                                }
                                className="p-1 border border-slate-200 rounded hover:bg-slate-100 disabled:opacity-40 cursor-pointer"
                                title="Decrease passenger count"
                              >
                                <Minus className="w-3 h-3" />
                              </button>
                            )}
                            <span className="font-mono font-semibold text-slate-900 tabular-nums w-6 text-center">
                              {trip.passengerCount}
                            </span>
                            {!isSettled && (
                              <button
                                type="button"
                                disabled={trip.passengerCount >= 120}
                                onClick={() =>
                                  void onUpdateTrip(trip, {
                                    passengerCount: Math.min(120, trip.passengerCount + 1),
                                  })
                                }
                                className="p-1 border border-slate-200 rounded hover:bg-slate-100 disabled:opacity-40 cursor-pointer"
                                title="Increase passenger count"
                              >
                                <Plus className="w-3 h-3" />
                              </button>
                            )}
                          </div>
                        </td>
                        <td className="py-3 px-4 text-right font-mono text-slate-700 tabular-nums whitespace-nowrap">
                          {formatKES(expectedFare)}
                        </td>
                        <td className="py-3 px-4 text-right font-mono font-semibold text-slate-900 tabular-nums whitespace-nowrap">
                          {formatKES(linkedCollected)}
                        </td>
                        <td className="py-3 px-4 whitespace-nowrap">
                          <TripStatusLabel status={trip.status} />
                        </td>
                        <td className="py-3 px-4 text-right whitespace-nowrap">
                          <div className="inline-flex items-center gap-1.5">
                            {trip.status === 'In Progress' && (
                              <button
                                type="button"
                                onClick={() =>
                                  void onUpdateTrip(trip, { status: 'Completed' })
                                }
                                className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium text-emerald-700 bg-emerald-50 hover:bg-emerald-100 rounded cursor-pointer"
                              >
                                <CheckCircle2 className="w-3 h-3" />
                                <span>Complete</span>
                              </button>
                            )}
                            {trip.status === 'Completed' && (
                              <button
                                type="button"
                                onClick={() =>
                                  void onUpdateTrip(trip, { status: 'Settled' })
                                }
                                className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded cursor-pointer"
                              >
                                <Lock className="w-3 h-3" />
                                <span>Settle</span>
                              </button>
                            )}
                            {trip.status === 'Settled' && (
                              <span className="text-slate-400">Locked</span>
                            )}
                            <button
                              type="button"
                              title="Delete trip"
                              onClick={() => void onDeleteTrip(trip.id)}
                              className="p-1.5 text-slate-400 hover:text-red-700 hover:bg-red-50 rounded cursor-pointer"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        )}
      </section>

      {/* Add / Edit Matatu Modal */}
      {vehicleModalOpen && (
        <div className="fixed inset-0 z-50 bg-slate-950/50 flex items-center justify-center p-4">
          <form
            onSubmit={(e) => void handleSaveVehicle(e)}
            className="bg-white border border-slate-200 rounded-xl w-full max-w-lg p-6 space-y-4 max-h-[90vh] overflow-y-auto"
          >
            <div className="flex items-center justify-between pb-3 border-b border-slate-100">
              <h3 className="text-base font-semibold text-slate-900">
                {editingVehicle ? `Edit ${editingVehicle.plateNumber}` : 'Register Matatu Vehicle'}
              </h3>
              <button
                type="button"
                onClick={() => setVehicleModalOpen(false)}
                className="p-1 text-slate-400 hover:text-slate-700 rounded cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {/* Matatu Picture Upload, Remove Photo & Preset Picker */}
            {(() => {
              const modalPreview = getVehicleMedia({
                plateNumber,
                nickname,
                routeName,
                capacity: Number(capacity) || 14,
                photoUrl,
              });
              return (
                <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200/90 space-y-3">
                  <div className="flex flex-wrap items-center gap-4">
                    {modalPreview ? (
                      <img
                        src={modalPreview.src}
                        alt={nickname || plateNumber || 'Matatu vehicle preview'}
                        referrerPolicy="no-referrer"
                        className="w-24 h-16 rounded-lg object-cover border border-slate-200 bg-slate-900 shrink-0"
                      />
                    ) : (
                      <div className="w-24 h-16 rounded-lg bg-white border border-dashed border-slate-300 flex flex-col items-center justify-center text-slate-400 shrink-0">
                        <Bus className="w-5 h-5 mb-0.5" />
                        <span className="text-[10px]">No photo</span>
                      </div>
                    )}
                    <div className="flex-1 min-w-[180px] space-y-2">
                      <div>
                        <div className="text-xs font-semibold text-slate-900">Matatu Picture</div>
                        <div className="text-[11px] text-slate-500">
                          {photoUrl === 'none'
                            ? 'Photo removed — upload a photo or pick a preset below'
                            : 'Upload a photo of this matatu, pick a preset, or remove photo'}
                        </div>
                      </div>
                      <div className="flex flex-wrap items-center gap-2">
                        <input
                          ref={fileInputRef}
                          type="file"
                          accept="image/*"
                          onChange={(e) => void handlePhotoFileSelected(e)}
                          className="hidden"
                        />
                        <button
                          type="button"
                          disabled={uploadingPhoto}
                          onClick={() => fileInputRef.current?.click()}
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-white bg-slate-900 hover:bg-slate-800 disabled:opacity-60 rounded-lg cursor-pointer whitespace-nowrap shrink-0"
                        >
                          <Camera className="w-3.5 h-3.5" />
                          <span>
                            {uploadingPhoto
                              ? 'Processing...'
                              : modalPreview
                                ? 'Change Picture'
                                : 'Add Picture'}
                          </span>
                        </button>
                        {modalPreview && (
                          <button
                            type="button"
                            onClick={() => setPhotoUrl('none')}
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-red-700 bg-white border border-red-200 hover:bg-red-50 rounded-lg cursor-pointer whitespace-nowrap shrink-0"
                          >
                            <Trash2 className="w-3 h-3" />
                            <span>Remove Photo</span>
                          </button>
                        )}
                      </div>
                    </div>
                  </div>

                  <div className="grid grid-cols-4 gap-2 pt-2 border-t border-slate-200/80">
                    {VEHICLE_PHOTO_PRESETS.map((preset) => {
                      const active = photoUrl === preset.key;
                      return (
                        <button
                          key={preset.key}
                          type="button"
                          onClick={() => setPhotoUrl(preset.key)}
                          className={`group text-left rounded-lg overflow-hidden border transition-colors cursor-pointer ${
                            active
                              ? 'border-emerald-600 ring-1 ring-emerald-600 bg-emerald-50/40'
                              : 'border-slate-200 bg-white hover:border-slate-300'
                          }`}
                        >
                          <div className="aspect-video bg-slate-900 overflow-hidden">
                            <img
                              src={preset.src}
                              alt={preset.alt}
                              referrerPolicy="no-referrer"
                              className="w-full h-full object-cover object-center"
                            />
                          </div>
                          <div className="px-1.5 py-1 text-[10px] font-medium text-slate-700 truncate">
                            {preset.label}
                          </div>
                        </button>
                      );
                    })}
                  </div>
                </div>
              );
            })()}

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1.5">
                  Plate Number
                </label>
                <input
                  type="text"
                  required
                  maxLength={16}
                  placeholder="KDM 482Q"
                  value={plateNumber}
                  onChange={(e) => setPlateNumber(sanitizePlateNumber(e.target.value))}
                  className="w-full h-10 px-3 text-sm font-mono uppercase bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-600"
                />
              </div>

              <div>
                <div className="flex items-center justify-between mb-1.5">
                  <label className="block text-xs font-medium text-slate-700">
                    Vehicle Name / Nickname
                  </label>
                  {nickname && (
                    <button
                      type="button"
                      onClick={() => setNickname('')}
                      className="text-[11px] text-slate-400 hover:text-red-600 cursor-pointer"
                    >
                      Clear
                    </button>
                  )}
                </div>
                <input
                  type="text"
                  maxLength={48}
                  placeholder="Optional (e.g. Ngong Express)"
                  value={nickname}
                  onChange={(e) => setNickname(e.target.value)}
                  className="w-full h-10 px-3 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-600"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
              <div className="sm:col-span-2">
                <div className="flex items-center justify-between mb-1.5">
                  <label className="block text-xs font-medium text-slate-700">
                    Route Assignment
                  </label>
                  {routeName && (
                    <button
                      type="button"
                      onClick={() => setRouteName('')}
                      className="text-[11px] text-slate-400 hover:text-red-600 cursor-pointer"
                    >
                      Clear
                    </button>
                  )}
                </div>
                <input
                  type="text"
                  maxLength={64}
                  placeholder="Optional (e.g. Route 111 - CBD to Ngong)"
                  value={routeName}
                  onChange={(e) => setRouteName(e.target.value)}
                  className="w-full h-10 px-3 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-600"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1.5">
                  Seats
                </label>
                <input
                  type="number"
                  required
                  min={7}
                  max={67}
                  value={capacity}
                  onChange={(e) => setCapacity(e.target.value)}
                  className="w-full h-10 px-3 text-sm font-mono bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-600"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <div className="flex items-center justify-between mb-1.5">
                  <label className="block text-xs font-medium text-slate-700">
                    Driver Name
                  </label>
                  {driverName && (
                    <button
                      type="button"
                      onClick={() => setDriverName('')}
                      className="text-[11px] text-slate-400 hover:text-red-600 cursor-pointer"
                    >
                      Clear
                    </button>
                  )}
                </div>
                <input
                  type="text"
                  maxLength={48}
                  placeholder="Optional"
                  value={driverName}
                  onChange={(e) => setDriverName(e.target.value)}
                  className="w-full h-10 px-3 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-600"
                />
              </div>
              <div>
                <div className="flex items-center justify-between mb-1.5">
                  <label className="block text-xs font-medium text-slate-700">
                    Conductor Name
                  </label>
                  {conductorName && (
                    <button
                      type="button"
                      onClick={() => setConductorName('')}
                      className="text-[11px] text-slate-400 hover:text-red-600 cursor-pointer"
                    >
                      Clear
                    </button>
                  )}
                </div>
                <input
                  type="text"
                  maxLength={48}
                  placeholder="Optional"
                  value={conductorName}
                  onChange={(e) => setConductorName(e.target.value)}
                  className="w-full h-10 px-3 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-600"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1.5">
                  Daily Target (KES)
                </label>
                <input
                  type="number"
                  required
                  min={500}
                  max={100000}
                  value={dailyTarget}
                  onChange={(e) => setDailyTarget(e.target.value)}
                  className="w-full h-10 px-3 text-sm font-mono bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-600"
                />
              </div>
              <div>
                <div className="flex items-center justify-between mb-1.5">
                  <label className="block text-xs font-medium text-slate-700">
                    M-Pesa Till / Paybill
                  </label>
                  {mpesaTill && (
                    <button
                      type="button"
                      onClick={() => setMpesaTill('')}
                      className="text-[11px] text-slate-400 hover:text-red-600 cursor-pointer"
                    >
                      Clear
                    </button>
                  )}
                </div>
                <input
                  type="text"
                  maxLength={24}
                  placeholder="Till 584920"
                  value={mpesaTill}
                  onChange={(e) => setMpesaTill(sanitizeMpesaTill(e.target.value))}
                  className="w-full h-10 px-3 text-sm font-mono bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-600"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1.5">
                  Status
                </label>
                <select
                  value={vehicleStatus}
                  onChange={(e) => setVehicleStatus(e.target.value as VehicleStatus)}
                  className="w-full h-10 px-3 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-600"
                >
                  {VEHICLE_STATUSES.map((st) => (
                    <option key={st} value={st}>
                      {st}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            {vehicleError && (
              <div className="p-3 rounded-lg border border-red-200 bg-red-50 text-xs text-red-700">
                {vehicleError}
              </div>
            )}

            <div className="flex items-center justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setVehicleModalOpen(false)}
                className="px-4 py-2 text-xs font-medium text-slate-700 hover:bg-slate-100 rounded-lg cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={savingVehicle}
                className="px-4 py-2 text-xs font-semibold text-white bg-emerald-700 hover:bg-emerald-800 disabled:opacity-60 rounded-lg cursor-pointer"
              >
                {savingVehicle
                  ? 'Saving...'
                  : editingVehicle
                    ? 'Save Vehicle'
                    : 'Register Matatu'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Start Trip Modal */}
      {tripModalOpen && (
        <div className="fixed inset-0 z-50 bg-slate-950/50 flex items-center justify-center p-4">
          <form
            onSubmit={(e) => void handleSaveTrip(e)}
            className="bg-white border border-slate-200 rounded-xl w-full max-w-md p-6 space-y-4"
          >
            <div className="flex items-center justify-between pb-3 border-b border-slate-100">
              <h3 className="text-base font-semibold text-slate-900">
                Start New Route Trip ({selectedDate})
              </h3>
              <button
                type="button"
                onClick={() => setTripModalOpen(false)}
                className="p-1 text-slate-400 hover:text-slate-700 rounded cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1.5">
                Vehicle
              </label>
              <select
                value={tripVehicleId}
                onChange={(e) => setTripVehicleId(e.target.value)}
                className="w-full h-10 px-3 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-600"
              >
                {vehicles.map((v) => (
                  <option key={v.id} value={v.id}>
                    {v.plateNumber} — {v.nickname}
                  </option>
                ))}
              </select>
            </div>

            <div className="grid grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1.5">
                  Direction
                </label>
                <select
                  value={tripDirection}
                  onChange={(e) => setTripDirection(e.target.value as TripDirection)}
                  className="w-full h-10 px-3 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-600"
                >
                  {TRIP_DIRECTIONS.map((dir) => (
                    <option key={dir} value={dir}>
                      {dir}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1.5">
                  Departure Time
                </label>
                <input
                  type="time"
                  required
                  value={departureTime}
                  onChange={(e) => setDepartureTime(e.target.value)}
                  className="w-full h-10 px-3 text-sm font-mono bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-600"
                />
              </div>
            </div>

            <div className="grid grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1.5">
                  Standard Fare (KES)
                </label>
                <input
                  type="number"
                  required
                  min={10}
                  max={5000}
                  value={baseFare}
                  onChange={(e) => setBaseFare(e.target.value)}
                  className="w-full h-10 px-3 text-sm font-mono bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-600"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1.5">
                  Initial Passengers
                </label>
                <input
                  type="number"
                  required
                  min={0}
                  max={120}
                  value={passengerCount}
                  onChange={(e) => setPassengerCount(e.target.value)}
                  className="w-full h-10 px-3 text-sm font-mono bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-600"
                />
              </div>
            </div>

            {tripError && (
              <div className="p-3 rounded-lg border border-red-200 bg-red-50 text-xs text-red-700">
                {tripError}
              </div>
            )}

            <div className="flex items-center justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setTripModalOpen(false)}
                className="px-4 py-2 text-xs font-medium text-slate-700 hover:bg-slate-100 rounded-lg cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={savingTrip}
                className="px-4 py-2 text-xs font-semibold text-white bg-emerald-700 hover:bg-emerald-800 disabled:opacity-60 rounded-lg cursor-pointer"
              >
                {savingTrip ? 'Starting...' : 'Start Trip'}
              </button>
            </div>
          </form>
        </div>
      )}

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
