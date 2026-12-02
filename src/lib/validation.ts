import type {
  PaymentChannel,
  PaymentStatus,
  PaymentTxType,
  TripDirection,
  TripStatus,
  VehicleStatus,
} from '../types/matatu';

export const BLUEPRINT_LIMITS = {
  idPattern: /^[a-zA-Z0-9_\-]+$/,
  platePattern: /^[A-Z0-9 ]+$/,
  mpesaTillPattern: /^[A-Za-z0-9\- ]*$/,
  mpesaCodePattern: /^[A-Z0-9\-]*$/,
  photoUrlPattern: /^(|none|preset:[a-z0-9\-]+|data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/=]+|https:\/\/.+)$/,
  datePattern: /^\d{4}-\d{2}-\d{2}$/,
  timePattern: /^\d{2}:\d{2}$/,
  maxIdLength: 128,
  plateMin: 4,
  plateMax: 16,
  nicknameMin: 0,
  nicknameMax: 48,
  routeMin: 0,
  routeMax: 64,
  crewMin: 0,
  crewMax: 48,
  capacityMin: 7,
  capacityMax: 67,
  targetMin: 500,
  targetMax: 100000,
  mpesaTillMax: 24,
  photoUrlMax: 48000,
  baseFareMin: 10,
  baseFareMax: 5000,
  passengerMin: 0,
  passengerMax: 120,
  amountMin: 1,
  amountMax: 500000,
  mpesaCodeMax: 20,
  payerRefMax: 40,
  stageMin: 1,
  stageMax: 48,
  notesMax: 160,
  displayNameMax: 80,
  saccoNameMax: 80,
} as const;

export const VEHICLE_STATUSES: VehicleStatus[] = ['Active', 'In Garage', 'Off Duty'];
export const TRIP_DIRECTIONS: TripDirection[] = ['Inbound to CBD', 'Outbound', 'Full Round'];
export const TRIP_STATUSES: TripStatus[] = ['In Progress', 'Completed', 'Settled'];
export const PAYMENT_TX_TYPES: PaymentTxType[] = [
  'Passenger Fare',
  'Target Remittance',
  'Operating Expense',
  'Crew Allowance',
];
export const PAYMENT_CHANNELS: PaymentChannel[] = [
  'M-Pesa Till',
  'M-Pesa Pochi',
  'Cash',
  'Matatu Card',
];
export const PAYMENT_STATUSES: PaymentStatus[] = ['Verified', 'Pending', 'Flagged'];

export function createSafeDocId(prefix: string): string {
  const cleanPrefix = prefix.replace(/[^a-zA-Z0-9_]/g, '').slice(0, 12) || 'doc';
  const rand = Math.random().toString(36).slice(2, 8);
  return `${cleanPrefix}_${Date.now()}_${rand}`;
}

export function getTodayDateString(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function getCurrentTimeString(): string {
  const now = new Date();
  const h = String(now.getHours()).padStart(2, '0');
  const m = String(now.getMinutes()).padStart(2, '0');
  return `${h}:${m}`;
}

export function sanitizePlateNumber(raw: string): string {
  return raw
    .toUpperCase()
    .replace(/[^A-Z0-9 ]/g, '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, BLUEPRINT_LIMITS.plateMax);
}

export function sanitizeMpesaCode(raw: string): string {
  return raw
    .toUpperCase()
    .replace(/[^A-Z0-9\-]/g, '')
    .trim()
    .slice(0, BLUEPRINT_LIMITS.mpesaCodeMax);
}

export function sanitizeMpesaTill(raw: string): string {
  return raw
    .replace(/[^A-Za-z0-9\- ]/g, '')
    .trim()
    .slice(0, BLUEPRINT_LIMITS.mpesaTillMax);
}

export interface VehicleInput {
  plateNumber: string;
  nickname: string;
  routeName: string;
  capacity: number;
  driverName: string;
  conductorName: string;
  dailyTarget: number;
  mpesaTill: string;
  status: VehicleStatus;
  photoUrl?: string;
}

export function validateVehicleInput(input: VehicleInput): {
  valid: boolean;
  error?: string;
  sanitized?: VehicleInput;
} {
  const plateNumber = sanitizePlateNumber(input.plateNumber);
  const nickname = input.nickname.trim().slice(0, BLUEPRINT_LIMITS.nicknameMax);
  const routeName = input.routeName.trim().slice(0, BLUEPRINT_LIMITS.routeMax);
  const driverName = input.driverName.trim().slice(0, BLUEPRINT_LIMITS.crewMax);
  const conductorName = input.conductorName.trim().slice(0, BLUEPRINT_LIMITS.crewMax);
  const mpesaTill = sanitizeMpesaTill(input.mpesaTill);
  const photoUrl = (input.photoUrl || '').trim();
  const capacity = Math.round(Number(input.capacity));
  const dailyTarget = Number(input.dailyTarget);

  if (
    plateNumber.length < BLUEPRINT_LIMITS.plateMin ||
    !BLUEPRINT_LIMITS.platePattern.test(plateNumber)
  ) {
    return { valid: false, error: 'Plate number must be 4–16 uppercase letters/digits (e.g., KDM 482Q).' };
  }
  if (!Number.isInteger(capacity) || capacity < BLUEPRINT_LIMITS.capacityMin || capacity > BLUEPRINT_LIMITS.capacityMax) {
    return { valid: false, error: 'Seat capacity must be between 7 and 67.' };
  }
  if (!Number.isFinite(dailyTarget) || dailyTarget < BLUEPRINT_LIMITS.targetMin || dailyTarget > BLUEPRINT_LIMITS.targetMax) {
    return { valid: false, error: 'Daily target must be between KES 500 and KES 100,000.' };
  }
  if (!VEHICLE_STATUSES.includes(input.status)) {
    return { valid: false, error: 'Invalid vehicle status.' };
  }
  if (
    photoUrl.length > BLUEPRINT_LIMITS.photoUrlMax ||
    !BLUEPRINT_LIMITS.photoUrlPattern.test(photoUrl)
  ) {
    return {
      valid: false,
      error: 'Vehicle photo could not be processed. Please choose a smaller image.',
    };
  }

  return {
    valid: true,
    sanitized: {
      plateNumber,
      nickname,
      routeName,
      capacity,
      driverName,
      conductorName,
      dailyTarget,
      mpesaTill,
      status: input.status,
      photoUrl,
    },
  };
}

export interface TripInput {
  vehicleId: string;
  plateNumber: string;
  routeName: string;
  direction: TripDirection;
  shiftDate: string;
  departureTime: string;
  baseFare: number;
  passengerCount: number;
  status: TripStatus;
}

export function validateTripInput(input: TripInput): {
  valid: boolean;
  error?: string;
  sanitized?: TripInput;
} {
  const plateNumber = sanitizePlateNumber(input.plateNumber);
  const routeName = input.routeName.trim().slice(0, BLUEPRINT_LIMITS.routeMax);
  const baseFare = Number(input.baseFare);
  const passengerCount = Math.round(Number(input.passengerCount));

  if (!BLUEPRINT_LIMITS.idPattern.test(input.vehicleId)) {
    return { valid: false, error: 'Please select a valid vehicle.' };
  }
  if (!BLUEPRINT_LIMITS.datePattern.test(input.shiftDate)) {
    return { valid: false, error: 'Invalid shift date format.' };
  }
  if (!BLUEPRINT_LIMITS.timePattern.test(input.departureTime)) {
    return { valid: false, error: 'Departure time must be HH:MM.' };
  }
  if (!Number.isFinite(baseFare) || baseFare < BLUEPRINT_LIMITS.baseFareMin || baseFare > BLUEPRINT_LIMITS.baseFareMax) {
    return { valid: false, error: 'Base fare must be between KES 10 and KES 5,000.' };
  }
  if (!Number.isInteger(passengerCount) || passengerCount < BLUEPRINT_LIMITS.passengerMin || passengerCount > BLUEPRINT_LIMITS.passengerMax) {
    return { valid: false, error: 'Passenger count must be between 0 and 120.' };
  }
  if (!TRIP_DIRECTIONS.includes(input.direction)) {
    return { valid: false, error: 'Invalid trip direction.' };
  }
  if (!TRIP_STATUSES.includes(input.status)) {
    return { valid: false, error: 'Invalid trip status.' };
  }

  return {
    valid: true,
    sanitized: {
      vehicleId: input.vehicleId,
      plateNumber,
      routeName,
      direction: input.direction,
      shiftDate: input.shiftDate,
      departureTime: input.departureTime,
      baseFare,
      passengerCount,
      status: input.status,
    },
  };
}

export interface PaymentInput {
  vehicleId: string;
  plateNumber: string;
  tripId: string;
  txType: PaymentTxType;
  channel: PaymentChannel;
  amount: number;
  mpesaCode: string;
  payerRef: string;
  stage: string;
  shiftDate: string;
  status: PaymentStatus;
  notes: string;
}

export function validatePaymentInput(input: PaymentInput): {
  valid: boolean;
  error?: string;
  sanitized?: PaymentInput;
} {
  const plateNumber = sanitizePlateNumber(input.plateNumber);
  const tripId = input.tripId.trim();
  const amount = Number(input.amount);
  const mpesaCode = sanitizeMpesaCode(input.mpesaCode);
  const payerRef = input.payerRef.trim().slice(0, BLUEPRINT_LIMITS.payerRefMax);
  const stage = input.stage.trim().slice(0, BLUEPRINT_LIMITS.stageMax);
  const notes = input.notes.trim().slice(0, BLUEPRINT_LIMITS.notesMax);

  if (!BLUEPRINT_LIMITS.idPattern.test(input.vehicleId)) {
    return { valid: false, error: 'Please select a valid vehicle.' };
  }
  if (tripId !== '' && !BLUEPRINT_LIMITS.idPattern.test(tripId)) {
    return { valid: false, error: 'Invalid trip reference.' };
  }
  if (!PAYMENT_TX_TYPES.includes(input.txType)) {
    return { valid: false, error: 'Invalid transaction type.' };
  }
  if (!PAYMENT_CHANNELS.includes(input.channel)) {
    return { valid: false, error: 'Invalid payment channel.' };
  }
  if (!Number.isFinite(amount) || amount < BLUEPRINT_LIMITS.amountMin || amount > BLUEPRINT_LIMITS.amountMax) {
    return { valid: false, error: 'Amount must be between KES 1 and KES 500,000.' };
  }
  if ((input.channel === 'M-Pesa Till' || input.channel === 'M-Pesa Pochi') && mpesaCode.length > 0 && mpesaCode.length < 6) {
    return { valid: false, error: 'M-Pesa receipt code should be at least 6 characters.' };
  }
  if (stage.length < BLUEPRINT_LIMITS.stageMin) {
    return { valid: false, error: 'Please enter the stage or stop name.' };
  }
  if (!BLUEPRINT_LIMITS.datePattern.test(input.shiftDate)) {
    return { valid: false, error: 'Shift date must be YYYY-MM-DD.' };
  }
  if (!PAYMENT_STATUSES.includes(input.status)) {
    return { valid: false, error: 'Invalid payment status.' };
  }

  return {
    valid: true,
    sanitized: {
      vehicleId: input.vehicleId,
      plateNumber,
      tripId,
      txType: input.txType,
      channel: input.channel,
      amount,
      mpesaCode,
      payerRef,
      stage,
      shiftDate: input.shiftDate,
      status: input.status,
      notes,
    },
  };
}

export function formatKES(amount: number): string {
  return `KES ${Math.round(amount).toLocaleString('en-KE')}`;
}
