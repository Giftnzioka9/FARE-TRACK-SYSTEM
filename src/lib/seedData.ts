import { doc, serverTimestamp, writeBatch } from 'firebase/firestore';
import { db, handleFirestoreError, OperationType } from './firebase';
import { createSafeDocId, getTodayDateString, sanitizePlateNumber } from './validation';
import type { VehicleStatus } from '../types/matatu';

export interface SeedVehiclePreset {
  plateNumber: string;
  nickname: string;
  routeName: string;
  capacity: number;
  driverName: string;
  conductorName: string;
  dailyTarget: number;
  mpesaTill: string;
  status: VehicleStatus;
}

export const FEATURED_BUS_PRESETS: SeedVehiclePreset[] = [
  {
    plateNumber: 'KDN 604E',
    nickname: 'Nairobi City Electric',
    routeName: 'Route 23 - Expressway to CBD',
    capacity: 33,
    driverName: 'Daniel Mutiso',
    conductorName: 'Grace Wambui',
    dailyTarget: 14000,
    mpesaTill: 'Till 584924',
    status: 'Active',
  },
  {
    plateNumber: 'KDP 218H',
    nickname: 'Safari Sunset Coach',
    routeName: 'Route 102 - CBD to Kikuyu',
    capacity: 45,
    driverName: 'George Kariuki',
    conductorName: 'Mercy Achieng',
    dailyTarget: 16000,
    mpesaTill: 'Till 584925',
    status: 'Active',
  },
  {
    plateNumber: 'KDN 889T',
    nickname: 'Metro Green Electric',
    routeName: 'Route 19C - Kencom to Komarock',
    capacity: 33,
    driverName: 'Hassan Abdi',
    conductorName: 'Rose Njeri',
    dailyTarget: 13500,
    mpesaTill: 'Till 584926',
    status: 'Active',
  },
];

export async function seedFeaturedBuses(
  ownerId: string,
  existingPlates: string[]
): Promise<number> {
  const existingSet = new Set(existingPlates.map((p) => sanitizePlateNumber(p)));
  const missing = FEATURED_BUS_PRESETS.filter(
    (preset) => !existingSet.has(sanitizePlateNumber(preset.plateNumber))
  );

  if (missing.length === 0) {
    return 0;
  }

  const today = getTodayDateString();
  const batch = writeBatch(db);

  for (const v of missing) {
    const vehicleId = createSafeDocId('veh');
    batch.set(doc(db, 'vehicles', vehicleId), {
      ownerId,
      plateNumber: v.plateNumber,
      nickname: v.nickname,
      routeName: v.routeName,
      capacity: v.capacity,
      driverName: v.driverName,
      conductorName: v.conductorName,
      dailyTarget: v.dailyTarget,
      mpesaTill: v.mpesaTill,
      status: v.status,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });

    const tripId = createSafeDocId('trip');
    batch.set(doc(db, 'trips', tripId), {
      ownerId,
      vehicleId,
      plateNumber: v.plateNumber,
      routeName: v.routeName,
      direction: 'Inbound to CBD',
      shiftDate: today,
      departureTime: '07:30',
      baseFare: 120,
      passengerCount: 18,
      status: 'In Progress',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  }

  try {
    await batch.commit();
    return missing.length;
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, 'vehicles/trips');
    return 0;
  }
}

export async function seedSampleFleet(ownerId: string): Promise<void> {
  const today = getTodayDateString();
  const batch = writeBatch(db);

  const vehicles: (SeedVehiclePreset & { id: string })[] = [
    {
      id: createSafeDocId('veh'),
      plateNumber: 'KDM 482Q',
      nickname: 'Ngong Express',
      routeName: 'Route 111 - CBD to Ngong',
      capacity: 14,
      driverName: 'Samuel Kamau',
      conductorName: 'Brian Otieno',
      dailyTarget: 6500,
      mpesaTill: 'Till 584920',
      status: 'Active',
    },
    {
      id: createSafeDocId('veh'),
      plateNumber: 'KDL 915M',
      nickname: 'Thika Super Metro',
      routeName: 'Route 237 - CBD to Thika',
      capacity: 33,
      driverName: 'Peter Mwangi',
      conductorName: 'Dennis Kiprop',
      dailyTarget: 12000,
      mpesaTill: 'Till 584921',
      status: 'Active',
    },
    {
      id: createSafeDocId('veh'),
      plateNumber: 'KDJ 308X',
      nickname: 'Rongai Shuttle',
      routeName: 'Route 125 - Railways to Rongai',
      capacity: 33,
      driverName: 'Joseph Njoroge',
      conductorName: 'Kevin Mutua',
      dailyTarget: 11500,
      mpesaTill: 'Till 584922',
      status: 'Active',
    },
    {
      id: createSafeDocId('veh'),
      plateNumber: 'KDK 774P',
      nickname: 'Kasarani Link',
      routeName: 'Route 44 - Kencom to Kasarani',
      capacity: 14,
      driverName: 'David Ochieng',
      conductorName: 'Faith Wanjiku',
      dailyTarget: 6000,
      mpesaTill: 'Till 584923',
      status: 'In Garage',
    },
    ...FEATURED_BUS_PRESETS.map((preset) => ({
      id: createSafeDocId('veh'),
      ...preset,
    })),
  ];

  for (const v of vehicles) {
    batch.set(doc(db, 'vehicles', v.id), {
      ownerId,
      plateNumber: v.plateNumber,
      nickname: v.nickname,
      routeName: v.routeName,
      capacity: v.capacity,
      driverName: v.driverName,
      conductorName: v.conductorName,
      dailyTarget: v.dailyTarget,
      mpesaTill: v.mpesaTill,
      status: v.status,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  }

  const trips = [
    {
      id: createSafeDocId('trip'),
      vehicle: vehicles[0],
      direction: 'Inbound to CBD',
      departureTime: '06:15',
      baseFare: 100,
      passengerCount: 14,
      status: 'Completed',
    },
    {
      id: createSafeDocId('trip'),
      vehicle: vehicles[0],
      direction: 'Outbound',
      departureTime: '08:05',
      baseFare: 100,
      passengerCount: 12,
      status: 'In Progress',
    },
    {
      id: createSafeDocId('trip'),
      vehicle: vehicles[1],
      direction: 'Inbound to CBD',
      departureTime: '06:30',
      baseFare: 120,
      passengerCount: 33,
      status: 'Settled',
    },
    {
      id: createSafeDocId('trip'),
      vehicle: vehicles[2],
      direction: 'Inbound to CBD',
      departureTime: '07:10',
      baseFare: 100,
      passengerCount: 29,
      status: 'In Progress',
    },
    {
      id: createSafeDocId('trip'),
      vehicle: vehicles[4],
      direction: 'Inbound to CBD',
      departureTime: '07:25',
      baseFare: 120,
      passengerCount: 27,
      status: 'In Progress',
    },
    {
      id: createSafeDocId('trip'),
      vehicle: vehicles[5],
      direction: 'Outbound',
      departureTime: '08:15',
      baseFare: 150,
      passengerCount: 31,
      status: 'In Progress',
    },
  ];

  for (const t of trips) {
    batch.set(doc(db, 'trips', t.id), {
      ownerId,
      vehicleId: t.vehicle.id,
      plateNumber: t.vehicle.plateNumber,
      routeName: t.vehicle.routeName,
      direction: t.direction,
      shiftDate: today,
      departureTime: t.departureTime,
      baseFare: t.baseFare,
      passengerCount: t.passengerCount,
      status: t.status,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  }

  const payments = [
    {
      vehicle: vehicles[0],
      tripId: trips[0].id,
      txType: 'Passenger Fare',
      channel: 'M-Pesa Till',
      amount: 900,
      mpesaCode: 'UJL8X92K4P',
      payerRef: '9 seats batch',
      stage: 'Prestige',
      status: 'Verified',
      notes: 'Morning CBD inbound batch confirmed on till',
    },
    {
      vehicle: vehicles[0],
      tripId: trips[0].id,
      txType: 'Passenger Fare',
      channel: 'Cash',
      amount: 500,
      mpesaCode: '',
      payerRef: '5 cash fares',
      stage: 'Kencom',
      status: 'Verified',
      notes: 'Cash collected at Kencom drop-off',
    },
    {
      vehicle: vehicles[0],
      tripId: trips[1].id,
      txType: 'Passenger Fare',
      channel: 'M-Pesa Till',
      amount: 100,
      mpesaCode: 'UJL9M41T8R',
      payerRef: '0712***890',
      stage: 'Junction',
      status: 'Pending',
      notes: 'Awaiting SMS confirmation on conductor phone',
    },
    {
      vehicle: vehicles[0],
      tripId: '',
      txType: 'Operating Expense',
      channel: 'Cash',
      amount: 1500,
      mpesaCode: '',
      payerRef: 'Shell Ngong Rd',
      stage: 'Prestige',
      status: 'Verified',
      notes: 'Morning diesel top-up',
    },
    {
      vehicle: vehicles[1],
      tripId: trips[2].id,
      txType: 'Passenger Fare',
      channel: 'M-Pesa Till',
      amount: 2760,
      mpesaCode: 'UJL7Q22N9W',
      payerRef: '23 seats digital',
      stage: 'Roysambu',
      status: 'Verified',
      notes: '23 passengers via SACCO Till 584921',
    },
    {
      vehicle: vehicles[1],
      tripId: trips[2].id,
      txType: 'Passenger Fare',
      channel: 'Cash',
      amount: 1200,
      mpesaCode: '',
      payerRef: '10 cash fares',
      stage: 'CBD Archives',
      status: 'Verified',
      notes: 'Cash tallied by conductor Dennis',
    },
    {
      vehicle: vehicles[1],
      tripId: '',
      txType: 'Operating Expense',
      channel: 'M-Pesa Pochi',
      amount: 3200,
      mpesaCode: 'UJL8D55P1C',
      payerRef: 'Total Energies Thika',
      stage: 'Roysambu',
      status: 'Verified',
      notes: 'Full shift fuel',
    },
    {
      vehicle: vehicles[1],
      tripId: '',
      txType: 'Target Remittance',
      channel: 'M-Pesa Till',
      amount: 6000,
      mpesaCode: 'UJL9B12H6V',
      payerRef: 'Mid-day owner sweep',
      stage: 'CBD Archives',
      status: 'Verified',
      notes: 'First half remittance sent to owner',
    },
    {
      vehicle: vehicles[2],
      tripId: trips[3].id,
      txType: 'Passenger Fare',
      channel: 'M-Pesa Till',
      amount: 1800,
      mpesaCode: 'UJL9F74K3M',
      payerRef: '18 seats till',
      stage: 'Galleria',
      status: 'Pending',
      notes: 'Pending SACCO portal reconciliation',
    },
    {
      vehicle: vehicles[2],
      tripId: trips[3].id,
      txType: 'Passenger Fare',
      channel: 'M-Pesa Pochi',
      amount: 300,
      mpesaCode: 'UJL9Z01B2N',
      payerRef: '0724***311',
      stage: 'Bomas',
      status: 'Flagged',
      notes: 'Duplicate reference reported by passenger',
    },
    {
      vehicle: vehicles[2],
      tripId: trips[3].id,
      txType: 'Passenger Fare',
      channel: 'Cash',
      amount: 800,
      mpesaCode: '',
      payerRef: '8 cash fares',
      stage: 'Railways',
      status: 'Verified',
      notes: 'Stage cash boarding',
    },
    {
      vehicle: vehicles[2],
      tripId: '',
      txType: 'Crew Allowance',
      channel: 'Cash',
      amount: 600,
      mpesaCode: '',
      payerRef: 'Driver & Conductor lunch',
      stage: 'Railways',
      status: 'Verified',
      notes: 'Standard morning shift allowance',
    },
    {
      vehicle: vehicles[4],
      tripId: trips[4].id,
      txType: 'Passenger Fare',
      channel: 'M-Pesa Till',
      amount: 3240,
      mpesaCode: 'UJL9E44C8X',
      payerRef: '27 electric fares',
      stage: 'Kencom',
      status: 'Verified',
      notes: 'Expressway electric coach digital batch',
    },
    {
      vehicle: vehicles[5],
      tripId: trips[5].id,
      txType: 'Passenger Fare',
      channel: 'M-Pesa Till',
      amount: 4650,
      mpesaCode: 'UJL9H81P2Q',
      payerRef: '31 coach seats',
      stage: 'Railways',
      status: 'Verified',
      notes: 'Kikuyu express morning run',
    },
    {
      vehicle: vehicles[6],
      tripId: '',
      txType: 'Passenger Fare',
      channel: 'M-Pesa Till',
      amount: 2100,
      mpesaCode: 'UJL9K19W5Z',
      payerRef: '21 CBD fares',
      stage: 'Kencom',
      status: 'Verified',
      notes: 'Metro Green CBD shuttle fares',
    },
  ];

  for (const p of payments) {
    const id = createSafeDocId('pay');
    batch.set(doc(db, 'payments', id), {
      ownerId,
      vehicleId: p.vehicle.id,
      plateNumber: p.vehicle.plateNumber,
      tripId: p.tripId,
      txType: p.txType,
      channel: p.channel,
      amount: p.amount,
      mpesaCode: p.mpesaCode,
      payerRef: p.payerRef,
      stage: p.stage,
      shiftDate: today,
      status: p.status,
      notes: p.notes,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  }

  try {
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, 'vehicles/trips/payments');
  }
}
