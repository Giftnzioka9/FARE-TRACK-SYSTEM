import { useState } from 'react';
import { ArrowRight, Bus, Smartphone } from 'lucide-react';

interface SignInScreenProps {
  onSignIn: () => Promise<void>;
  onOpenPassengerDashboard: () => void;
  signingIn: boolean;
  authError: string | null;
}

export function SignInScreen({
  onSignIn,
  onOpenPassengerDashboard,
  signingIn,
  authError,
}: SignInScreenProps) {
  const [imageError, setImageError] = useState(false);

  return (
    <div className="min-h-screen bg-slate-50 flex flex-col lg:grid lg:grid-cols-12">
      <div className="lg:col-span-7 flex flex-col justify-between p-8 sm:p-12 lg:p-16 bg-white border-b lg:border-b-0 lg:border-r border-slate-200">
        <div className="flex items-center justify-between">
          <span className="text-xl font-bold tracking-tight text-slate-900 whitespace-nowrap">
            NauliLedger
          </span>
          <span className="text-xs font-medium text-slate-500 whitespace-nowrap">
            SACCO &amp; Fleet Operations
          </span>
        </div>

        <div className="my-12 lg:my-0 max-w-xl">
          <p className="text-xs font-medium text-emerald-700 mb-3">
            Matatu Fare &amp; Remittance Ledger
          </p>
          <h1
            className="text-3xl sm:text-4xl font-bold tracking-tight text-slate-900 mb-5 leading-tight"
            style={{ textWrap: 'balance' }}
          >
            Track every fare, M-Pesa till receipt, and daily vehicle target in one ledger.
          </h1>
          <p className="text-base text-slate-600 leading-relaxed mb-8">
            Built for Kenyan matatu owners, SACCO managers, and passengers. Passengers pay
            via M-Pesa STK Push on the Passenger Dashboard, and every payment reflects live
            on the operator dashboard.
          </p>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-6 py-6 border-y border-slate-200 mb-8">
            <div>
              <div className="text-sm font-semibold text-slate-900 mb-1">
                Passenger STK Push
              </div>
              <p className="text-xs text-slate-600 leading-relaxed">
                Passengers select their matatu and confirm M-Pesa payment on their phone.
              </p>
            </div>
            <div>
              <div className="text-sm font-semibold text-slate-900 mb-1">
                Daily Target Tracking
              </div>
              <p className="text-xs text-slate-600 leading-relaxed">
                Monitor net owner remittance per registration plate in real time.
              </p>
            </div>
            <div>
              <div className="text-sm font-semibold text-slate-900 mb-1">
                Trip Settlement
              </div>
              <p className="text-xs text-slate-600 leading-relaxed">
                Log inbound and outbound runs with passenger tallies and CSV export.
              </p>
            </div>
          </div>

          {authError && (
            <div className="mb-5 p-3.5 rounded-lg border border-red-200 bg-red-50 text-xs text-red-700">
              {authError}
            </div>
          )}

          <div className="flex flex-wrap items-center gap-3">
            <button
              type="button"
              onClick={() => void onSignIn()}
              disabled={signingIn}
              className="inline-flex items-center gap-2.5 px-5 py-3 text-sm font-semibold text-white bg-emerald-700 hover:bg-emerald-800 disabled:opacity-60 rounded-lg transition-colors cursor-pointer whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-emerald-700"
            >
              <span>{signingIn ? 'Signing in...' : 'Operator Sign in with Google'}</span>
              <ArrowRight className="w-4 h-4 shrink-0" />
            </button>
            <button
              type="button"
              onClick={onOpenPassengerDashboard}
              className="inline-flex items-center gap-2 px-4 py-3 text-sm font-medium text-slate-800 bg-white border border-slate-300 hover:bg-slate-50 rounded-lg transition-colors cursor-pointer whitespace-nowrap shrink-0"
            >
              <Smartphone className="w-4 h-4 shrink-0 text-emerald-700" />
              <span>Passenger Fare Dashboard</span>
            </button>
          </div>
        </div>

        <div className="text-xs text-slate-500 flex items-center gap-2">
          <span>KES currency ledger</span>
          <span aria-hidden="true">·</span>
          <span>M-Pesa Till &amp; Cash reconciliation</span>
          <span aria-hidden="true">·</span>
          <span>CSV accounting export</span>
        </div>
      </div>

      <div className="lg:col-span-5 relative min-h-[320px] lg:min-h-screen bg-slate-900 overflow-hidden">
        {!imageError ? (
          <img
            src="/src/assets/images/matatu_transit_dawn_1796214180420.jpg"
            alt="Kenyan matatu commuter buses lined up at a sunlit Nairobi transit terminal"
            referrerPolicy="no-referrer"
            onError={() => setImageError(true)}
            className="w-full h-full object-cover object-center lg:h-full"
          />
        ) : (
          <div className="w-full h-full bg-gradient-to-br from-slate-800 via-slate-900 to-emerald-950 flex flex-col items-center justify-center p-8 text-slate-300">
            <Bus className="w-12 h-12 mb-3 text-emerald-400" />
            <p className="text-sm font-medium text-white">NauliLedger Transit Console</p>
          </div>
        )}
        <div className="absolute inset-0 bg-gradient-to-t from-slate-950/85 via-slate-950/25 to-transparent" />
        <div className="absolute bottom-0 left-0 right-0 p-8 sm:p-10 text-white">
          <p className="text-xs font-medium text-emerald-300 mb-1.5">
            Nairobi Commuter Corridor
          </p>
          <p className="text-base font-medium leading-snug max-w-md text-slate-100">
            Replace loose tally sheets with real-time fare capture, crew accountability,
            and clean end-of-day SACCO settlements.
          </p>
        </div>
      </div>
    </div>
  );
}
