import { useEffect, useState } from 'react';
import { ArrowRight, Bus, CheckCircle2, Mail, ShieldCheck, Smartphone, TrendingUp } from 'lucide-react';
import { FEATURED_SHOWCASE_IMAGES, NAIROBI_SKYLINE_HERO } from '../lib/vehicleMedia';

interface SignInScreenProps {
  onSignIn: (operatorEmail?: string) => Promise<void>;
  onOpenPassengerDashboard: () => void;
  signingIn: boolean;
  authError: string | null;
}

const BASIC_EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export function SignInScreen({
  onSignIn,
  onOpenPassengerDashboard,
  signingIn,
  authError,
}: SignInScreenProps) {
  const [imageError, setImageError] = useState(false);
  const [emailInput, setEmailInput] = useState('');
  const [checkingEmail, setCheckingEmail] = useState(false);
  const [verifiedEmail, setVerifiedEmail] = useState<string | null>(null);
  const [emailRejected, setEmailRejected] = useState(false);

  const checkOperatorEmail = async (rawEmail: string, showRejectionMessage: boolean) => {
    const trimmed = rawEmail.trim().toLowerCase();
    if (!BASIC_EMAIL_PATTERN.test(trimmed)) {
      setVerifiedEmail(null);
      if (showRejectionMessage) {
        setEmailRejected(true);
      }
      return;
    }

    setCheckingEmail(true);
    try {
      const res = await fetch('/api/auth/verify-operator-email', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: trimmed }),
      });
      const data = (await res.json()) as { authorized?: boolean };
      if (res.ok && data.authorized) {
        setVerifiedEmail(trimmed);
        setEmailRejected(false);
      } else {
        setVerifiedEmail(null);
        if (showRejectionMessage) {
          setEmailRejected(true);
        }
      }
    } catch {
      setVerifiedEmail(null);
      if (showRejectionMessage) {
        setEmailRejected(true);
      }
    } finally {
      setCheckingEmail(false);
    }
  };

  useEffect(() => {
    const trimmed = emailInput.trim().toLowerCase();
    setVerifiedEmail(null);
    setEmailRejected(false);
    if (!BASIC_EMAIL_PATTERN.test(trimmed)) return;

    const timer = setTimeout(() => {
      void checkOperatorEmail(trimmed, false);
    }, 250);
    return () => clearTimeout(timer);
  }, [emailInput]);

  const handleVerifySubmit = (e: React.FormEvent) => {
    e.preventDefault();
    void checkOperatorEmail(emailInput, true);
  };

  return (
    <div className="min-h-screen bg-[#F4F7F9] flex flex-col lg:grid lg:grid-cols-12">
      <div className="lg:col-span-7 flex flex-col justify-between bg-white border-b lg:border-b-0 lg:border-r border-slate-200 relative">
        <div className="h-1 w-full bg-gradient-to-r from-emerald-600 via-teal-500 to-amber-500" />
        <div className="flex-1 flex flex-col justify-between p-8 sm:p-12 lg:p-16">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2.5">
              <div className="w-8 h-8 rounded-lg bg-gradient-to-br from-emerald-500 to-teal-600 flex items-center justify-center text-white shrink-0">
                <Bus className="w-4 h-4" />
              </div>
              <span className="text-xl font-bold tracking-tight text-slate-900 whitespace-nowrap">
                NauliLedger
              </span>
            </div>
            <span className="text-xs font-medium text-slate-500 whitespace-nowrap">
              SACCO &amp; Fleet Operations
            </span>
          </div>

          <div className="my-12 lg:my-0 max-w-xl">
            <p className="text-xs font-semibold text-emerald-700 mb-3">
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
                <div className="w-8 h-8 rounded-lg bg-emerald-50 text-emerald-700 flex items-center justify-center mb-2.5">
                  <Smartphone className="w-4 h-4" />
                </div>
                <div className="text-sm font-semibold text-slate-900 mb-1">
                  Passenger STK Push
                </div>
                <p className="text-xs text-slate-600 leading-relaxed">
                  Passengers select their matatu and confirm M-Pesa payment on their phone.
                </p>
              </div>
              <div>
                <div className="w-8 h-8 rounded-lg bg-amber-50 text-amber-700 flex items-center justify-center mb-2.5">
                  <TrendingUp className="w-4 h-4" />
                </div>
                <div className="text-sm font-semibold text-slate-900 mb-1">
                  Daily Target Tracking
                </div>
                <p className="text-xs text-slate-600 leading-relaxed">
                  Monitor net owner remittance per registration plate in real time.
                </p>
              </div>
              <div>
                <div className="w-8 h-8 rounded-lg bg-blue-50 text-blue-700 flex items-center justify-center mb-2.5">
                  <CheckCircle2 className="w-4 h-4" />
                </div>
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

            <div className="space-y-4">
              <div className="p-4 rounded-xl bg-slate-50 border border-slate-200/90 space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <label
                    htmlFor="operator-email-gate"
                    className="text-xs font-semibold text-slate-800 flex items-center gap-1.5"
                  >
                    <Mail className="w-3.5 h-3.5 text-emerald-700" />
                    <span>Operator Access (Authorized Email Only)</span>
                  </label>
                  {verifiedEmail && (
                    <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-emerald-700">
                      <ShieldCheck className="w-3.5 h-3.5" />
                      <span>Operator verified</span>
                    </span>
                  )}
                </div>

                <form onSubmit={handleVerifySubmit} className="flex flex-col sm:flex-row gap-2">
                  <input
                    id="operator-email-gate"
                    type="email"
                    autoComplete="email"
                    value={emailInput}
                    onChange={(e) => setEmailInput(e.target.value)}
                    placeholder="Enter operator email address"
                    className="flex-1 h-10 px-3 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-600"
                  />
                  {!verifiedEmail && (
                    <button
                      type="submit"
                      disabled={checkingEmail || !emailInput.trim()}
                      className="h-10 px-4 text-xs font-semibold text-slate-800 bg-white border border-slate-300 hover:bg-slate-100 disabled:opacity-50 rounded-lg transition-colors cursor-pointer whitespace-nowrap shrink-0"
                    >
                      {checkingEmail ? 'Checking...' : 'Verify Email'}
                    </button>
                  )}
                </form>

                {emailRejected && !verifiedEmail && (
                  <p className="text-xs text-slate-600">
                    Operator login is restricted to the authorized fleet operator email. Passengers can pay fares below without signing in.
                  </p>
                )}

                {verifiedEmail && (
                  <button
                    type="button"
                    onClick={() => void onSignIn(verifiedEmail)}
                    disabled={signingIn}
                    className="w-full sm:w-auto inline-flex items-center justify-center gap-2.5 px-5 py-2.5 text-sm font-semibold text-white bg-emerald-700 hover:bg-emerald-800 disabled:opacity-60 rounded-lg transition-colors duration-150 cursor-pointer whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-emerald-700"
                  >
                    <span>{signingIn ? 'Signing in...' : `Sign in as Operator (${verifiedEmail})`}</span>
                    <ArrowRight className="w-4 h-4 shrink-0" />
                  </button>
                )}
              </div>

              <div className="flex flex-wrap items-center gap-3">
                <button
                  type="button"
                  onClick={onOpenPassengerDashboard}
                  className="inline-flex items-center gap-2 px-4 py-3 text-sm font-semibold text-emerald-800 bg-emerald-50 border border-emerald-200 hover:bg-emerald-100 rounded-lg transition-colors duration-150 cursor-pointer whitespace-nowrap shrink-0"
                >
                  <Smartphone className="w-4 h-4 shrink-0 text-emerald-700" />
                  <span>Open Passenger Fare Dashboard</span>
                </button>
              </div>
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
      </div>

      <div className="lg:col-span-5 relative min-h-[380px] lg:min-h-screen bg-slate-900 overflow-hidden">
        {!imageError ? (
          <img
            src={NAIROBI_SKYLINE_HERO}
            alt="Nairobi city skyline overlooking lush Uhuru Park greenery under a clear blue sky"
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
        <div className="absolute inset-0 bg-gradient-to-t from-slate-950/92 via-slate-950/35 to-transparent" />
        <div className="absolute bottom-0 left-0 right-0 p-6 sm:p-8 text-white space-y-4">
          <div className="grid grid-cols-3 gap-2.5">
            {FEATURED_SHOWCASE_IMAGES.map((bus) => (
              <div
                key={bus.plateNumber}
                className="rounded-lg overflow-hidden border border-white/20 bg-slate-950/70 backdrop-blur-sm"
              >
                <div className="aspect-video overflow-hidden bg-slate-900">
                  <img
                    src={bus.src}
                    alt={bus.alt}
                    referrerPolicy="no-referrer"
                    className="w-full h-full object-cover object-center"
                  />
                </div>
                <div className="px-2 py-1.5">
                  <div className="font-mono text-[10px] font-bold text-emerald-300 truncate">
                    {bus.plateNumber}
                  </div>
                  <div className="text-[10px] text-slate-200 truncate">{bus.title}</div>
                </div>
              </div>
            ))}
          </div>
          <div>
            <p className="text-xs font-medium text-emerald-300 mb-1">
              Nairobi Commuter Corridor
            </p>
            <p className="text-sm sm:text-base font-medium leading-snug max-w-md text-slate-100">
              Replace loose tally sheets with real-time fare capture, crew accountability,
              and clean end-of-day SACCO settlements.
            </p>
          </div>
        </div>
      </div>
    </div>
  );
}
