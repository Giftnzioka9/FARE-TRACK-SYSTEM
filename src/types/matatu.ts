import type { Timestamp } from 'firebase/firestore';

export type VehicleStatus = 'Active' | 'In Garage' | 'Off Duty';
export type TripDirection = 'Inbound to CBD' | 'Outbound' | 'Full Round';
export type TripStatus = 'In Progress' | 'Completed' | 'Settled';
export type PaymentTxType =
  | 'Passenger Fare'
  | 'Target Remittance'
  | 'Operating Expense'
  | 'Crew Allowance';
export type PaymentChannel = 'M-Pesa Till' | 'M-Pesa Pochi' | 'Cash' | 'Matatu Card';
export type PaymentStatus = 'Verified' | 'Pending' | 'Flagged';

export interface UserProfile {
  uid: string;
  displayName: string;
  email: string;
  saccoName: string;
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export interface Vehicle {
  id: string;
  ownerId: string;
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
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export interface Trip {
  id: string;
  ownerId: string;
  vehicleId: string;
  plateNumber: string;
  routeName: string;
  direction: TripDirection;
  shiftDate: string;
  departureTime: string;
  baseFare: number;
  passengerCount: number;
  status: TripStatus;
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export interface Payment {
  id: string;
  ownerId: string;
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
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export type ActiveNavSection =
  | 'overview'
  | 'passenger_pay'
  | 'collect'
  | 'transactions'
  | 'fleet'
  | 'reports';
