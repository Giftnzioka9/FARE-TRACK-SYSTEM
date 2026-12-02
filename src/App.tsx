import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  onAuthStateChanged,
  signInWithPopup,
  signOut,
  type User,
} from 'firebase/auth';
import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  onSnapshot,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
} from 'firebase/firestore';
import {
  BarChart3,
  Bus,
  CheckCircle2,
  LayoutDashboard,
  ListChecks,
  LogOut,
  Menu,
  Plus,
  Smartphone,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import { ErrorBoundary } from './components/ErrorBoundary';
import { FleetTripsView } from './components/FleetTripsView';
import { OverviewView } from './components/OverviewView';
import {
  PassengerPayPortal,
  type BroadcastFarePayload,
} from './components/PassengerPayPortal';
import { QuickCollectView } from './components/QuickCollectView';
import { ReportsView } from './components/ReportsView';
import { SignInScreen } from './components/SignInScreen';
import { TransactionsView } from './components/TransactionsView';
import {
  auth,
  db,
  googleProvider,
  handleFirestoreError,
  OperationType,
} from './lib/firebase';
import { seedFeaturedBuses, seedSampleFleet } from './lib/seedData';
import { playFareChime } from './lib/sound';
import {
  BLUEPRINT_LIMITS,
  createSafeDocId,
  formatKES,
  getTodayDateString,
  sanitizeMpesaCode,
  sanitizeMpesaTill,
  sanitizePlateNumber,
  type PaymentInput,
  type TripInput,
  type VehicleInput,
} from './lib/validation';
import type {
  ActiveNavSection,
  Payment,
  PaymentStatus,
  Trip,
  TripStatus,
  UserProfile,
  Vehicle,
  VehicleStatus,
} from './types/matatu';

const NAV_ITEMS: { id: ActiveNavSection; label: string; icon: typeof LayoutDashboard }[] = [
  { id: 'overview', label: 'Live Dashboard', icon: LayoutDashboard },
  { id: 'passenger_pay', label: 'Passenger Pay', icon: Smartphone },
  { id: 'transactions', label: 'Transactions', icon: ListChecks },
  { id: 'fleet', label: 'Fleet & QR', icon: Bus },
  { id: 'reports', label: 'Reports', icon: BarChart3 },
];

function parseStandaloneTarget() {
  const params = new URLSearchParams(window.location.search);
  if (params.get('pay') !== '1') return null;
  const ownerId = (params.get('o') || '').trim();
  const vehicleId = (params.get('v') || '').trim();
  const plateNumber = sanitizePlateNumber(params.get('p') || '');
  if (
    !BLUEPRINT_LIMITS.idPattern.test(ownerId) ||
    !BLUEPRINT_LIMITS.idPattern.test(vehicleId) ||
    plateNumber.length < 4
  ) {
    return null;
  }
  return {
    ownerId,
    vehicleId,
    plateNumber,
    nickname: (params.get('n') || 'Matatu').slice(0, 48),
    routeName: (params.get('r') || 'Commuter Route').slice(0, 64),
    mpesaTill: (params.get('t') || '').slice(0, 24),
    defaultFare: Math.max(10, Math.min(5000, Number(params.get('f')) || 100)),
  };
}

function isPassengerModeUrl(): boolean {
  const params = new URLSearchParams(window.location.search);
  return params.get('mode') === 'passenger';
}

function WorkspaceApp() {
  const standaloneTarget = useMemo(() => parseStandaloneTarget(), []);
  const [standalonePassengerMode, setStandalonePassengerMode] = useState<boolean>(() =>
    isPassengerModeUrl()
  );

  const [user, setUser] = useState<User | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [signingIn, setSigningIn] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);

  const [profile, setProfile] = useState<UserProfile | null>(null);
  const [vehicles, setVehicles] = useState<Vehicle[]>([]);
  const [trips, setTrips] = useState<Trip[]>([]);
  const [payments, setPayments] = useState<Payment[]>([]);
  const [dataLoading, setDataLoading] = useState(true);
  const [seeding, setSeeding] = useState(false);
  const [addingFeaturedBuses, setAddingFeaturedBuses] = useState(false);

  const [activeSection, setActiveSection] = useState<ActiveNavSection>('overview');
  const [collectVehicleId, setCollectVehicleId] = useState<string | undefined>(undefined);
  const [selectedDate, setSelectedDate] = useState(getTodayDateString());
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [liveToast, setLiveToast] = useState<string | null>(null);
  const [soundEnabled, setSoundEnabled] = useState(true);

  const processedFareIdsRef = useRef<Set<string>>(new Set());
  const soundEnabledRef = useRef(soundEnabled);
  useEffect(() => {
    soundEnabledRef.current = soundEnabled;
  }, [soundEnabled]);

  // 1. Auth state listener (restricted to verified authorized operator email)
  useEffect(() => {
    if (standaloneTarget) return;
    let active = true;
    const unsub = onAuthStateChanged(auth, async (firebaseUser) => {
      if (!firebaseUser) {
        if (active) {
          setUser(null);
          setAuthReady(true);
        }
        return;
      }

      try {
        const res = await fetch('/api/auth/verify-operator-email', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ email: firebaseUser.email || '' }),
        });
        const data = (await res.json()) as { authorized?: boolean };
        if (!firebaseUser.emailVerified || !res.ok || !data.authorized) {
          await signOut(auth);
          if (active) {
            setUser(null);
            setAuthError('Access denied: Only the authorized operator email can sign in.');
            setAuthReady(true);
          }
          return;
        }
      } catch {
        await signOut(auth);
        if (active) {
          setUser(null);
          setAuthError('Unable to verify operator authorization.');
          setAuthReady(true);
        }
        return;
      }

      if (active) {
        setUser(firebaseUser);
        setAuthReady(true);
      }
    });
    return () => {
      active = false;
      unsub();
    };
  }, [standaloneTarget]);

  // 2. Ensure private operator profile exists on sign-in
  useEffect(() => {
    if (!authReady || !user) {
      setProfile(null);
      return;
    }

    const profilePath = `users/${user.uid}/private/profile`;
    const profileRef = doc(db, 'users', user.uid, 'private', 'profile');

    const syncProfile = async () => {
      try {
        const snap = await getDoc(profileRef);
        if (snap.exists()) {
          setProfile(snap.data() as UserProfile);
        } else {
          const newProfile = {
            uid: user.uid,
            displayName: (user.displayName || 'Fleet Operator').slice(0, 80),
            email: (user.email || '').slice(0, 120),
            saccoName: 'Nairobi Metro SACCO',
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          };
          await setDoc(profileRef, newProfile);
          setProfile({
            uid: newProfile.uid,
            displayName: newProfile.displayName,
            email: newProfile.email,
            saccoName: newProfile.saccoName,
          });
        }
      } catch (err) {
        handleFirestoreError(err, OperationType.WRITE, profilePath);
      }
    };

    void syncProfile();
  }, [authReady, user]);

  // 3. Real-time Firestore listeners (strictly gated on authReady && user)
  useEffect(() => {
    if (!authReady || !user) {
      setVehicles([]);
      setTrips([]);
      setPayments([]);
      setDataLoading(false);
      return;
    }

    setDataLoading(true);
    let vehiclesLoaded = false;
    let tripsLoaded = false;
    let paymentsLoaded = false;

    const markReady = () => {
      if (vehiclesLoaded && tripsLoaded && paymentsLoaded) {
        setDataLoading(false);
      }
    };

    const unsubVehicles = onSnapshot(
      query(collection(db, 'vehicles'), where('ownerId', '==', user.uid)),
      (snap) => {
        const list: Vehicle[] = snap.docs.map((d) => ({
          id: d.id,
          ...(d.data() as Omit<Vehicle, 'id'>),
        }));
        list.sort((a, b) => a.plateNumber.localeCompare(b.plateNumber));
        setVehicles(list);
        vehiclesLoaded = true;
        markReady();
      },
      (err) => handleFirestoreError(err, OperationType.LIST, 'vehicles')
    );

    const unsubTrips = onSnapshot(
      query(collection(db, 'trips'), where('ownerId', '==', user.uid)),
      (snap) => {
        const list: Trip[] = snap.docs.map((d) => ({
          id: d.id,
          ...(d.data() as Omit<Trip, 'id'>),
        }));
        list.sort((a, b) => {
          const dateCmp = b.shiftDate.localeCompare(a.shiftDate);
          if (dateCmp !== 0) return dateCmp;
          return b.departureTime.localeCompare(a.departureTime);
        });
        setTrips(list);
        tripsLoaded = true;
        markReady();
      },
      (err) => handleFirestoreError(err, OperationType.LIST, 'trips')
    );

    const unsubPayments = onSnapshot(
      query(collection(db, 'payments'), where('ownerId', '==', user.uid)),
      (snap) => {
        const list: Payment[] = snap.docs.map((d) => ({
          id: d.id,
          ...(d.data() as Omit<Payment, 'id'>),
        }));
        list.forEach((p) => processedFareIdsRef.current.add(p.id));
        list.sort((a, b) => {
          const aSec = a.createdAt?.seconds ?? Date.now() / 1000;
          const bSec = b.createdAt?.seconds ?? Date.now() / 1000;
          return bSec - aSec;
        });
        setPayments(list);
        paymentsLoaded = true;
        markReady();
      },
      (err) => handleFirestoreError(err, OperationType.LIST, 'payments')
    );

    return () => {
      unsubVehicles();
      unsubTrips();
      unsubPayments();
    };
  }, [authReady, user]);

  // 3b. Publish non-PII active vehicle directory for public Passenger Dashboard (server cache + Firestore /public_fleet)
  useEffect(() => {
    if (!authReady || !user || dataLoading) return;
    const syncDirectory = async () => {
      try {
        const idToken = await user.getIdToken();
        await fetch('/api/mpesa/sync-vehicles', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${idToken}`,
          },
          body: JSON.stringify({ vehicles }),
        });
      } catch {
        // Ignore transient sync failures
      }

      await Promise.all(
        vehicles.map(async (v) => {
          const publicRef = doc(db, 'public_fleet', v.id);
          try {
            if (v.status === 'Active') {
              await setDoc(publicRef, {
                ownerId: user.uid,
                vehicleId: v.id,
                plateNumber: sanitizePlateNumber(v.plateNumber),
                nickname: (v.nickname || '').slice(0, 48),
                routeName: (v.routeName || '').slice(0, 64),
                mpesaTill: sanitizeMpesaTill(v.mpesaTill || ''),
                defaultFare: 100,
                photoUrl: (v.photoUrl || '').slice(0, 48000),
                status: 'Active',
                updatedAt: serverTimestamp(),
              });
            } else {
              await deleteDoc(publicRef);
            }
          } catch {
            // Ignore transient public directory sync errors
          }
        })
      );
    };
    void syncDirectory();
  }, [authReady, user, vehicles, dataLoading]);

  // 4. Persist incoming passenger fare payment into Firestore & show live arrival toast
  const ingestIncomingFare = useCallback(
    async (event: BroadcastFarePayload) => {
      if (!user || event.ownerId !== user.uid) return;
      const safeId = BLUEPRINT_LIMITS.idPattern.test(event.id)
        ? event.id.slice(0, 128)
        : createSafeDocId('pay');

      if (processedFareIdsRef.current.has(safeId)) return;
      processedFareIdsRef.current.add(safeId);

      const path = `payments/${safeId}`;
      try {
        await setDoc(doc(db, 'payments', safeId), {
          ownerId: user.uid,
          vehicleId: event.vehicleId,
          plateNumber: sanitizePlateNumber(event.plateNumber),
          tripId: event.tripId || '',
          txType: 'Passenger Fare',
          channel: event.channel || 'M-Pesa Till',
          amount: Math.max(1, Math.min(500000, Number(event.amount))),
          mpesaCode: sanitizeMpesaCode(event.mpesaCode),
          payerRef: (event.payerRef || '').slice(0, 40),
          stage: (event.stage || 'Passenger QR').slice(0, 48),
          shiftDate: BLUEPRINT_LIMITS.datePattern.test(event.shiftDate)
            ? event.shiftDate
            : getTodayDateString(),
          status: event.status === 'Pending' ? 'Pending' : 'Verified',
          notes: (event.notes || 'Passenger M-Pesa fare').slice(0, 160),
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });

        setLiveToast(
          `Fare received: ${formatKES(event.amount)} for ${event.plateNumber} (${event.mpesaCode})`
        );
        if (soundEnabledRef.current) {
          playFareChime();
        }
        setTimeout(() => {
          setLiveToast((curr) =>
            curr && curr.includes(event.mpesaCode) ? null : curr
          );
        }, 6000);

        const idToken = await user.getIdToken();
        await fetch('/api/mpesa/ack', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${idToken}`,
          },
          body: JSON.stringify({ eventIds: [event.id] }),
        });
      } catch (err) {
        processedFareIdsRef.current.delete(safeId);
        handleFirestoreError(err, OperationType.CREATE, path);
      }
    },
    [user]
  );

  // 5. Listen to cross-tab BroadcastChannel + server incoming passenger fares
  useEffect(() => {
    if (!authReady || !user) return;

    let bc: BroadcastChannel | null = null;
    try {
      bc = new BroadcastChannel('nauliledger_fares');
      bc.onmessage = (msg: MessageEvent<BroadcastFarePayload>) => {
        if (msg.data) {
          void ingestIncomingFare(msg.data);
        }
      };
    } catch {
      // BroadcastChannel unavailable
    }

    const pollServerEvents = async () => {
      try {
        const idToken = await user.getIdToken();
        const res = await fetch('/api/mpesa/pending-events', {
          headers: { Authorization: `Bearer ${idToken}` },
        });
        if (!res.ok) return;
        const data = (await res.json()) as { events?: BroadcastFarePayload[] };
        if (Array.isArray(data.events)) {
          for (const ev of data.events) {
            await ingestIncomingFare(ev);
          }
        }
      } catch {
        // Ignore transient network errors during poll
      }
    };

    void pollServerEvents();
    const interval = setInterval(() => {
      void pollServerEvents();
    }, 2500);

    return () => {
      clearInterval(interval);
      if (bc) bc.close();
    };
  }, [authReady, user, ingestIncomingFare]);

  if (standaloneTarget) {
    return <PassengerPayPortal standaloneTarget={standaloneTarget} />;
  }

  if (standalonePassengerMode && !user) {
    return <PassengerPayPortal standaloneMode />;
  }

  const handleSignIn = async (operatorEmail?: string) => {
    setAuthError(null);
    setSigningIn(true);
    try {
      if (operatorEmail) {
        googleProvider.setCustomParameters({
          login_hint: operatorEmail,
          prompt: 'select_account',
        });
      }
      const result = await signInWithPopup(auth, googleProvider);
      const res = await fetch('/api/auth/verify-operator-email', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: result.user.email || '' }),
      });
      const data = (await res.json()) as { authorized?: boolean };
      if (!result.user.emailVerified || !res.ok || !data.authorized) {
        await signOut(auth);
        setUser(null);
        setAuthError('Access denied: Only the authorized operator email can sign in.');
      }
    } catch (err) {
      setAuthError(
        err instanceof Error ? err.message : 'Unable to sign in with Google.'
      );
    } finally {
      setSigningIn(false);
    }
  };

  const handleSignOut = async () => {
    await signOut(auth);
  };

  const handleNavigate = (section: ActiveNavSection, vehicleId?: string) => {
    setActiveSection(section);
    if (vehicleId) {
      setCollectVehicleId(vehicleId);
    }
    setMobileMenuOpen(false);
  };

  const handleSeedFleet = async () => {
    if (!user) return;
    setSeeding(true);
    try {
      await seedSampleFleet(user.uid);
    } finally {
      setSeeding(false);
    }
  };

  const handleAddFeaturedBuses = async () => {
    if (!user) return;
    setAddingFeaturedBuses(true);
    try {
      const added = await seedFeaturedBuses(
        user.uid,
        vehicles.map((v) => v.plateNumber)
      );
      if (added > 0) {
        setLiveToast(`Added ${added} new electric & express buses to your matatu fleet!`);
        setTimeout(() => setLiveToast(null), 5000);
      }
    } finally {
      setAddingFeaturedBuses(false);
    }
  };

  // Firestore CRUD handlers with handleFirestoreError
  const handleCreateVehicle = async (input: VehicleInput) => {
    if (!user) return;
    const id = createSafeDocId('veh');
    const path = `vehicles/${id}`;
    try {
      await setDoc(doc(db, 'vehicles', id), {
        ownerId: user.uid,
        plateNumber: input.plateNumber,
        nickname: input.nickname,
        routeName: input.routeName,
        capacity: input.capacity,
        driverName: input.driverName,
        conductorName: input.conductorName,
        dailyTarget: input.dailyTarget,
        mpesaTill: input.mpesaTill,
        status: input.status,
        photoUrl: input.photoUrl || '',
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, path);
    }
  };

  const handleUpdateVehicle = async (vehicle: Vehicle, input: VehicleInput) => {
    if (!user) return;
    const path = `vehicles/${vehicle.id}`;
    try {
      await updateDoc(doc(db, 'vehicles', vehicle.id), {
        plateNumber: input.plateNumber,
        nickname: input.nickname,
        routeName: input.routeName,
        capacity: input.capacity,
        driverName: input.driverName,
        conductorName: input.conductorName,
        dailyTarget: input.dailyTarget,
        mpesaTill: input.mpesaTill,
        status: input.status,
        photoUrl: input.photoUrl || '',
        updatedAt: serverTimestamp(),
      });
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, path);
    }
  };

  const handleQuickUpdateVehicleStatus = async (vehicle: Vehicle, status: VehicleStatus) => {
    if (!user) return;
    const path = `vehicles/${vehicle.id}`;
    try {
      await updateDoc(doc(db, 'vehicles', vehicle.id), {
        status,
        updatedAt: serverTimestamp(),
      });
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, path);
    }
  };

  const handleQuickUpdateVehicleTill = async (vehicle: Vehicle, rawTill: string) => {
    if (!user) return;
    const mpesaTill = sanitizeMpesaTill(rawTill);
    const path = `vehicles/${vehicle.id}`;
    try {
      await updateDoc(doc(db, 'vehicles', vehicle.id), {
        mpesaTill,
        updatedAt: serverTimestamp(),
      });
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, path);
    }
  };

  const handleUpdateProfile = async (updates: { displayName: string; saccoName: string }) => {
    if (!user) return;
    const path = `users/${user.uid}/private/profile`;
    try {
      await updateDoc(doc(db, 'users', user.uid, 'private', 'profile'), {
        displayName: updates.displayName,
        saccoName: updates.saccoName,
        updatedAt: serverTimestamp(),
      });
      setProfile((prev) =>
        prev
          ? { ...prev, displayName: updates.displayName, saccoName: updates.saccoName }
          : {
              uid: user.uid,
              displayName: updates.displayName,
              email: user.email || '',
              saccoName: updates.saccoName,
            }
      );
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, path);
    }
  };

  const handleDeleteVehicle = async (vehicleId: string) => {
    if (!user) return;
    const path = `vehicles/${vehicleId}`;
    try {
      await deleteDoc(doc(db, 'public_fleet', vehicleId)).catch(() => {});
      await deleteDoc(doc(db, 'vehicles', vehicleId));
    } catch (err) {
      handleFirestoreError(err, OperationType.DELETE, path);
    }
  };

  const handleCreateTrip = async (input: TripInput) => {
    if (!user) return;
    const id = createSafeDocId('trip');
    const path = `trips/${id}`;
    try {
      await setDoc(doc(db, 'trips', id), {
        ownerId: user.uid,
        vehicleId: input.vehicleId,
        plateNumber: input.plateNumber,
        routeName: input.routeName,
        direction: input.direction,
        shiftDate: input.shiftDate,
        departureTime: input.departureTime,
        baseFare: input.baseFare,
        passengerCount: input.passengerCount,
        status: input.status,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, path);
    }
  };

  const handleUpdateTrip = async (
    trip: Trip,
    updates: { passengerCount?: number; status?: TripStatus }
  ) => {
    if (!user) return;
    const path = `trips/${trip.id}`;
    const payload: Record<string, unknown> = { updatedAt: serverTimestamp() };
    if (typeof updates.passengerCount === 'number') {
      payload.passengerCount = updates.passengerCount;
    }
    if (updates.status) {
      payload.status = updates.status;
    }
    try {
      await updateDoc(doc(db, 'trips', trip.id), payload);
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, path);
    }
  };

  const handleDeleteTrip = async (tripId: string) => {
    if (!user) return;
    const path = `trips/${tripId}`;
    try {
      await deleteDoc(doc(db, 'trips', tripId));
    } catch (err) {
      handleFirestoreError(err, OperationType.DELETE, path);
    }
  };

  const handleCreatePayment = async (input: PaymentInput) => {
    if (!user) return;
    const id = createSafeDocId('pay');
    const path = `payments/${id}`;
    try {
      await setDoc(doc(db, 'payments', id), {
        ownerId: user.uid,
        vehicleId: input.vehicleId,
        plateNumber: input.plateNumber,
        tripId: input.tripId,
        txType: input.txType,
        channel: input.channel,
        amount: input.amount,
        mpesaCode: input.mpesaCode,
        payerRef: input.payerRef,
        stage: input.stage,
        shiftDate: input.shiftDate,
        status: input.status,
        notes: input.notes,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, path);
    }
  };

  const handleUpdatePayment = async (
    payment: Payment,
    updates: { status: PaymentStatus; mpesaCode: string; notes: string }
  ) => {
    if (!user) return;
    const path = `payments/${payment.id}`;
    try {
      await updateDoc(doc(db, 'payments', payment.id), {
        status: updates.status,
        mpesaCode: updates.mpesaCode,
        notes: updates.notes,
        updatedAt: serverTimestamp(),
      });
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, path);
    }
  };

  const handleQuickUpdatePaymentStatus = async (
    payment: Payment,
    nextStatus: 'Verified' | 'Flagged'
  ) => {
    if (!user) return;
    const path = `payments/${payment.id}`;
    try {
      await updateDoc(doc(db, 'payments', payment.id), {
        status: nextStatus,
        updatedAt: serverTimestamp(),
      });
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, path);
    }
  };

  const handleDeletePayment = async (paymentId: string) => {
    if (!user) return;
    const path = `payments/${paymentId}`;
    try {
      await deleteDoc(doc(db, 'payments', paymentId));
    } catch (err) {
      handleFirestoreError(err, OperationType.DELETE, path);
    }
  };

  if (!authReady) {
    return (
      <div className="min-h-screen bg-slate-50 flex items-center justify-center">
        <div className="text-sm font-medium text-slate-600">Loading workspace...</div>
      </div>
    );
  }

  if (!user) {
    return (
      <SignInScreen
        onSignIn={handleSignIn}
        onOpenPassengerDashboard={() => setStandalonePassengerMode(true)}
        signingIn={signingIn}
        authError={authError}
      />
    );
  }

  const currentNavLabel =
    activeSection === 'collect'
      ? 'Log Cash / Expense'
      : NAV_ITEMS.find((item) => item.id === activeSection)?.label || 'Live Dashboard';

  const operatorInitials = (profile?.displayName || user.displayName || 'FO')
    .split(/\s+/)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase() || '')
    .join('');

  return (
    <div className="min-h-screen bg-[#F4F7F9] flex">
      {/* Desktop Sidebar (240px) */}
      <aside className="hidden lg:flex lg:w-60 lg:flex-col bg-slate-950 text-slate-100 border-r border-slate-800 shrink-0">
        <div className="h-16 px-5 flex items-center gap-3 border-b border-slate-800/90">
          <div className="w-8 h-8 rounded-lg bg-gradient-to-br from-emerald-500 to-teal-600 flex items-center justify-center text-white shrink-0">
            <Bus className="w-4 h-4" />
          </div>
          <span className="text-lg font-bold tracking-tight text-white whitespace-nowrap">
            NauliLedger
          </span>
        </div>

        <nav className="flex-1 px-3 py-5 space-y-1">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const active = activeSection === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => handleNavigate(item.id)}
                className={`w-full flex items-center gap-3 px-3 py-2.5 text-sm font-medium rounded-lg transition-colors duration-150 cursor-pointer whitespace-nowrap ${
                  active
                    ? 'bg-emerald-500/15 text-emerald-300 font-semibold'
                    : 'text-slate-400 hover:bg-slate-900 hover:text-slate-100'
                }`}
              >
                <Icon
                  className={`w-4 h-4 shrink-0 ${
                    active ? 'text-emerald-400' : 'text-slate-500'
                  }`}
                />
                <span>{item.label}</span>
              </button>
            );
          })}
        </nav>

        <div className="p-4 border-t border-slate-800/90 space-y-3">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-8 h-8 rounded-lg bg-slate-800 text-emerald-300 font-semibold text-xs flex items-center justify-center shrink-0">
              {operatorInitials || 'NL'}
            </div>
            <div className="min-w-0">
              <div className="text-xs font-semibold text-white truncate">
                {profile?.displayName || user.displayName || 'Fleet Operator'}
              </div>
              <div className="text-xs text-slate-400 truncate">
                {profile?.saccoName || 'Matatu Operations'}
              </div>
            </div>
          </div>
          <button
            type="button"
            onClick={() => void handleSignOut()}
            className="w-full flex items-center gap-2 px-3 py-2 text-xs font-medium text-slate-400 hover:text-white hover:bg-slate-900 rounded-lg transition-colors duration-150 cursor-pointer whitespace-nowrap"
          >
            <LogOut className="w-3.5 h-3.5 shrink-0" />
            <span>Sign out</span>
          </button>
        </div>
      </aside>

      {/* Mobile Drawer */}
      {mobileMenuOpen && (
        <div className="fixed inset-0 z-40 lg:hidden flex">
          <div
            className="fixed inset-0 bg-slate-950/60"
            onClick={() => setMobileMenuOpen(false)}
          />
          <aside className="relative w-64 bg-slate-950 text-slate-100 h-full flex flex-col border-r border-slate-800 z-10">
            <div className="h-16 px-5 flex items-center justify-between border-b border-slate-800">
              <div className="flex items-center gap-2.5">
                <div className="w-7 h-7 rounded-lg bg-gradient-to-br from-emerald-500 to-teal-600 flex items-center justify-center text-white shrink-0">
                  <Bus className="w-3.5 h-3.5" />
                </div>
                <span className="text-lg font-bold tracking-tight text-white">
                  NauliLedger
                </span>
              </div>
              <button
                type="button"
                onClick={() => setMobileMenuOpen(false)}
                className="p-1.5 text-slate-400 hover:text-white rounded cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <nav className="flex-1 px-3 py-4 space-y-1">
              {NAV_ITEMS.map((item) => {
                const Icon = item.icon;
                const active = activeSection === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => handleNavigate(item.id)}
                    className={`w-full flex items-center gap-3 px-3 py-2.5 text-sm font-medium rounded-lg transition-colors cursor-pointer ${
                      active
                        ? 'bg-emerald-500/15 text-emerald-300 font-semibold'
                        : 'text-slate-400 hover:bg-slate-900 hover:text-slate-100'
                    }`}
                  >
                    <Icon
                      className={`w-4 h-4 shrink-0 ${
                        active ? 'text-emerald-400' : 'text-slate-500'
                      }`}
                    />
                    <span>{item.label}</span>
                  </button>
                );
              })}
            </nav>
            <div className="p-4 border-t border-slate-800">
              <button
                type="button"
                onClick={() => void handleSignOut()}
                className="w-full flex items-center gap-2 px-3 py-2 text-xs font-medium text-slate-400 hover:text-white hover:bg-slate-900 rounded-lg cursor-pointer"
              >
                <LogOut className="w-3.5 h-3.5" />
                <span>Sign out</span>
              </button>
            </div>
          </aside>
        </div>
      )}

      {/* Main Content Area */}
      <div className="flex-1 flex flex-col min-w-0">
        <header className="h-16 bg-white/95 backdrop-blur-sm border-b border-slate-200/90 px-4 sm:px-6 lg:px-8 flex items-center justify-between gap-4 shrink-0 sticky top-0 z-20">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              aria-label="Open navigation menu"
              className="lg:hidden p-2 text-slate-600 hover:text-slate-900 rounded-lg cursor-pointer"
            >
              <Menu className="w-5 h-5" />
            </button>
            <div className="flex items-center gap-2 text-sm truncate">
              <span className="text-slate-500 hidden sm:inline">Workspace</span>
              <span className="text-slate-300 hidden sm:inline">/</span>
              <span className="font-semibold text-slate-900 truncate">
                {currentNavLabel}
              </span>
            </div>
          </div>

          <div className="flex items-center gap-2.5 shrink-0">
            <button
              type="button"
              onClick={() => setSoundEnabled((prev) => !prev)}
              aria-label={soundEnabled ? 'Mute fare chime' : 'Enable fare chime'}
              title={soundEnabled ? 'Sound chime on for incoming fares' : 'Sound chime muted'}
              className={`inline-flex items-center gap-1.5 h-9 px-2.5 text-xs font-medium rounded-lg border transition-colors duration-150 cursor-pointer whitespace-nowrap shrink-0 ${
                soundEnabled
                  ? 'bg-emerald-50 border-emerald-200 text-emerald-800 hover:bg-emerald-100'
                  : 'bg-slate-50 border-slate-200 text-slate-500 hover:bg-slate-100'
              }`}
            >
              {soundEnabled ? (
                <Volume2 className="w-3.5 h-3.5 shrink-0" />
              ) : (
                <VolumeX className="w-3.5 h-3.5 shrink-0" />
              )}
              <span className="hidden sm:inline">{soundEnabled ? 'Chime On' : 'Muted'}</span>
            </button>
            <input
              type="date"
              aria-label="Shift Date"
              value={selectedDate}
              onChange={(e) => {
                if (e.target.value) setSelectedDate(e.target.value);
              }}
              className="h-9 px-2.5 text-xs font-mono bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-600"
            />
            {activeSection !== 'collect' && (
              <button
                type="button"
                onClick={() => handleNavigate('collect')}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-emerald-700 hover:bg-emerald-800 rounded-lg transition-colors duration-150 cursor-pointer whitespace-nowrap shrink-0"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>Log Cash / Expense</span>
              </button>
            )}
          </div>
        </header>

        <AnimatePresence>
          {liveToast && (
            <motion.div
              initial={{ opacity: 0, y: -8 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -8 }}
              transition={{ duration: 0.18 }}
              className="bg-gradient-to-r from-emerald-700 to-teal-700 text-white px-4 sm:px-6 lg:px-8 py-2.5 text-xs font-medium flex items-center justify-between gap-4"
            >
              <div className="flex items-center gap-2">
                <CheckCircle2 className="w-4 h-4 shrink-0" />
                <span>{liveToast}</span>
              </div>
              <button
                type="button"
                onClick={() => setLiveToast(null)}
                className="p-1 hover:bg-emerald-800 rounded cursor-pointer"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </motion.div>
          )}
        </AnimatePresence>

        <main className="flex-1 p-4 sm:p-6 lg:p-8 max-w-[1280px] w-full mx-auto">
          {activeSection === 'overview' && (
            <OverviewView
              ownerId={user.uid}
              vehicles={vehicles}
              payments={payments}
              selectedDate={selectedDate}
              loading={dataLoading}
              seeding={seeding}
              onSeedFleet={handleSeedFleet}
              onNavigate={handleNavigate}
              onQuickUpdatePaymentStatus={handleQuickUpdatePaymentStatus}
              onDirectPersist={ingestIncomingFare}
            />
          )}

          {activeSection === 'passenger_pay' && (
            <PassengerPayPortal
              vehicles={vehicles}
              ownerId={user.uid}
              selectedDate={selectedDate}
              onDirectPersist={ingestIncomingFare}
            />
          )}

          {activeSection === 'collect' && (
            <QuickCollectView
              vehicles={vehicles}
              trips={trips}
              payments={payments}
              selectedDate={selectedDate}
              initialVehicleId={collectVehicleId}
              onCreatePayment={handleCreatePayment}
              onQuickUpdatePaymentStatus={handleQuickUpdatePaymentStatus}
              onNavigate={handleNavigate}
            />
          )}

          {activeSection === 'transactions' && (
            <TransactionsView
              vehicles={vehicles}
              payments={payments}
              selectedDate={selectedDate}
              onUpdatePayment={handleUpdatePayment}
              onDeletePayment={handleDeletePayment}
              onNavigate={handleNavigate}
            />
          )}

          {activeSection === 'fleet' && (
            <FleetTripsView
              ownerId={user.uid}
              vehicles={vehicles}
              trips={trips}
              payments={payments}
              selectedDate={selectedDate}
              addingFeaturedBuses={addingFeaturedBuses}
              onAddFeaturedBuses={handleAddFeaturedBuses}
              onCreateVehicle={handleCreateVehicle}
              onUpdateVehicle={handleUpdateVehicle}
              onQuickUpdateVehicleStatus={handleQuickUpdateVehicleStatus}
              onQuickUpdateVehicleTill={handleQuickUpdateVehicleTill}
              onDeleteVehicle={handleDeleteVehicle}
              onCreateTrip={handleCreateTrip}
              onUpdateTrip={handleUpdateTrip}
              onDeleteTrip={handleDeleteTrip}
            />
          )}

          {activeSection === 'reports' && (
            <ReportsView
              vehicles={vehicles}
              trips={trips}
              payments={payments}
              selectedDate={selectedDate}
              profile={profile}
              onUpdateProfile={handleUpdateProfile}
            />
          )}
        </main>
      </div>
    </div>
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <WorkspaceApp />
    </ErrorBoundary>
  );
}
