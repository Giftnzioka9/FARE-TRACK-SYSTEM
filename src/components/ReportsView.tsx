import { useEffect, useMemo, useState } from 'react';
import {
  Building2,
  Bus,
  CalendarDays,
  Check,
  CheckCircle2,
  Copy,
  Download,
  Printer,
  Share2,
  Smartphone,
  TrendingUp,
  Wallet,
} from 'lucide-react';
import { formatKES } from '../lib/validation';
import { getVehicleMedia, NAIROBI_CBD_BANNER } from '../lib/vehicleMedia';
import type { Payment, Trip, UserProfile, Vehicle } from '../types/matatu';

interface ReportsViewProps {
  vehicles: Vehicle[];
  trips: Trip[];
  payments: Payment[];
  selectedDate: string;
  profile: UserProfile | null;
  onUpdateProfile: (updates: { displayName: string; saccoName: string }) => Promise<void>;
}

type ReportPeriod = 'daily' | 'weekly' | 'monthly';

function parseLocalDate(dateStr: string): Date {
  const parts = dateStr.split('-').map(Number);
  if (parts.length === 3 && parts.every((n) => Number.isFinite(n))) {
    return new Date(parts[0], parts[1] - 1, parts[2], 12, 0, 0);
  }
  return new Date();
}

function toIsoDate(d: Date): string {
  const yyyy = d.getFullYear();
  const mm = String(d.getMonth() + 1).padStart(2, '0');
  const dd = String(d.getDate()).padStart(2, '0');
  return `${yyyy}-${mm}-${dd}`;
}

function getPastDates(anchorDate: string, days: number): string[] {
  const base = parseLocalDate(anchorDate);
  const out: string[] = [];
  for (let i = days - 1; i >= 0; i--) {
    const d = new Date(base);
    d.setDate(base.getDate() - i);
    out.push(toIsoDate(d));
  }
  return out;
}

function getWeekDates(anchorDate: string): string[] {
  const base = parseLocalDate(anchorDate);
  // Monday = 0 ... Sunday = 6
  const mondayOffset = (base.getDay() + 6) % 7;
  const monday = new Date(base);
  monday.setDate(base.getDate() - mondayOffset);
  const out: string[] = [];
  for (let i = 0; i < 7; i++) {
    const d = new Date(monday);
    d.setDate(monday.getDate() + i);
    out.push(toIsoDate(d));
  }
  return out;
}

function getMonthInfo(anchorDate: string) {
  const base = parseLocalDate(anchorDate);
  const year = base.getFullYear();
  const monthIdx = base.getMonth();
  const monthPrefix = `${year}-${String(monthIdx + 1).padStart(2, '0')}`;
  const daysInMonth = new Date(year, monthIdx + 1, 0).getDate();
  const monthLabel = base.toLocaleDateString('en-KE', {
    month: 'long',
    year: 'numeric',
  });
  return { year, monthIdx, monthPrefix, daysInMonth, monthLabel };
}

function shortDayLabel(dateStr: string): string {
  const d = parseLocalDate(dateStr);
  return d.toLocaleDateString('en-KE', { weekday: 'short', day: 'numeric' });
}

function shortDateRange(start: string, end: string): string {
  const s = parseLocalDate(start).toLocaleDateString('en-KE', {
    day: 'numeric',
    month: 'short',
  });
  const e = parseLocalDate(end).toLocaleDateString('en-KE', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  });
  return `${s} – ${e}`;
}

function isDigitalChannel(channel: Payment['channel']): boolean {
  return (
    channel === 'M-Pesa Till' ||
    channel === 'M-Pesa Pochi' ||
    channel === 'Matatu Card'
  );
}

export function ReportsView({
  vehicles,
  trips,
  payments,
  selectedDate,
  profile,
  onUpdateProfile,
}: ReportsViewProps) {
  const [period, setPeriod] = useState<ReportPeriod>('daily');
  const [copiedSummary, setCopiedSummary] = useState(false);
  const [displayName, setDisplayName] = useState(profile?.displayName || '');
  const [saccoName, setSaccoName] = useState(profile?.saccoName || '');
  const [savingProfile, setSavingProfile] = useState(false);
  const [profileSaved, setProfileSaved] = useState(false);
  const [profileError, setProfileError] = useState<string | null>(null);

  useEffect(() => {
    if (profile) {
      setDisplayName(profile.displayName);
      setSaccoName(profile.saccoName);
    }
  }, [profile]);

  const weekDates = useMemo(() => getWeekDates(selectedDate), [selectedDate]);
  const monthInfo = useMemo(() => getMonthInfo(selectedDate), [selectedDate]);

  const periodMeta = useMemo(() => {
    if (period === 'weekly') {
      return {
        title: 'Weekly SACCO Report',
        rangeLabel: shortDateRange(weekDates[0], weekDates[6]),
        targetDays: 7,
        fileTag: `weekly_${weekDates[0]}_to_${weekDates[6]}`,
      };
    }
    if (period === 'monthly') {
      return {
        title: 'Monthly SACCO Report',
        rangeLabel: monthInfo.monthLabel,
        targetDays: monthInfo.daysInMonth,
        fileTag: `monthly_${monthInfo.monthPrefix}`,
      };
    }
    return {
      title: 'Daily Shift Report',
      rangeLabel: selectedDate,
      targetDays: 1,
      fileTag: `daily_${selectedDate}`,
    };
  }, [period, selectedDate, weekDates, monthInfo]);

  const matchesPeriod = (shiftDate: string): boolean => {
    if (period === 'daily') return shiftDate === selectedDate;
    if (period === 'weekly') return shiftDate >= weekDates[0] && shiftDate <= weekDates[6];
    return shiftDate.startsWith(monthInfo.monthPrefix);
  };

  const periodPayments = useMemo(
    () => payments.filter((p) => matchesPeriod(p.shiftDate)),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [payments, period, selectedDate, weekDates, monthInfo.monthPrefix]
  );

  const periodTrips = useMemo(
    () => trips.filter((t) => matchesPeriod(t.shiftDate)),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [trips, period, selectedDate, weekDates, monthInfo.monthPrefix]
  );

  const vehicleScorecards = useMemo(() => {
    return vehicles.map((v) => {
      const vp = periodPayments.filter((p) => p.vehicleId === v.id);
      const fares = vp.filter((p) => p.txType === 'Passenger Fare');
      const mpesa = fares
        .filter((p) => isDigitalChannel(p.channel))
        .reduce((s, p) => s + p.amount, 0);
      const cash = fares
        .filter((p) => p.channel === 'Cash')
        .reduce((s, p) => s + p.amount, 0);
      const gross = mpesa + cash;
      const expenses = vp
        .filter((p) => p.txType === 'Operating Expense' || p.txType === 'Crew Allowance')
        .reduce((s, p) => s + p.amount, 0);
      const remitted = vp
        .filter((p) => p.txType === 'Target Remittance')
        .reduce((s, p) => s + p.amount, 0);
      const net = gross - expenses;
      const periodTarget = v.dailyTarget * periodMeta.targetDays;
      const pct = Math.round((net / Math.max(1, periodTarget)) * 100);
      const vTrips = periodTrips.filter((t) => t.vehicleId === v.id).length;
      const activeDays = new Set(vp.map((p) => p.shiftDate)).size;

      return {
        vehicle: v,
        fareCount: fares.length,
        tripCount: vTrips,
        activeDays,
        mpesa,
        cash,
        gross,
        expenses,
        remitted,
        net,
        periodTarget,
        pct,
      };
    });
  }, [vehicles, periodPayments, periodTrips, periodMeta.targetDays]);

  const totals = useMemo(() => {
    return vehicleScorecards.reduce(
      (acc, row) => ({
        gross: acc.gross + row.gross,
        mpesa: acc.mpesa + row.mpesa,
        cash: acc.cash + row.cash,
        expenses: acc.expenses + row.expenses,
        remitted: acc.remitted + row.remitted,
        net: acc.net + row.net,
        target: acc.target + row.periodTarget,
        fares: acc.fares + row.fareCount,
        trips: acc.trips + row.tripCount,
      }),
      {
        gross: 0,
        mpesa: 0,
        cash: 0,
        expenses: 0,
        remitted: 0,
        net: 0,
        target: 0,
        fares: 0,
        trips: 0,
      }
    );
  }, [vehicleScorecards]);

  const chartSeries = useMemo(() => {
    if (period === 'monthly') {
      const ranges: { label: string; startDay: number; endDay: number }[] = [
        { label: 'Wk 1 (1–7)', startDay: 1, endDay: 7 },
        { label: 'Wk 2 (8–14)', startDay: 8, endDay: 14 },
        { label: 'Wk 3 (15–21)', startDay: 15, endDay: 21 },
        { label: 'Wk 4 (22–28)', startDay: 22, endDay: 28 },
      ];
      if (monthInfo.daysInMonth > 28) {
        ranges.push({
          label: `Wk 5 (29–${monthInfo.daysInMonth})`,
          startDay: 29,
          endDay: monthInfo.daysInMonth,
        });
      }
      const selectedDayNum = parseLocalDate(selectedDate).getDate();
      return ranges.map((wk) => {
        const wkFares = periodPayments.filter((p) => {
          if (p.txType !== 'Passenger Fare') return false;
          const dayNum = Number(p.shiftDate.slice(8, 10));
          return dayNum >= wk.startDay && dayNum <= wk.endDay;
        });
        const mpesa = wkFares
          .filter((p) => isDigitalChannel(p.channel))
          .reduce((s, p) => s + p.amount, 0);
        const cash = wkFares
          .filter((p) => p.channel === 'Cash')
          .reduce((s, p) => s + p.amount, 0);
        return {
          key: wk.label,
          label: wk.label,
          mpesa,
          cash,
          total: mpesa + cash,
          isHighlighted: selectedDayNum >= wk.startDay && selectedDayNum <= wk.endDay,
        };
      });
    }

    const dates =
      period === 'weekly' ? weekDates : getPastDates(selectedDate, 7);

    return dates.map((date) => {
      const dayFares = payments.filter(
        (p) => p.shiftDate === date && p.txType === 'Passenger Fare'
      );
      const mpesa = dayFares
        .filter((p) => isDigitalChannel(p.channel))
        .reduce((s, p) => s + p.amount, 0);
      const cash = dayFares
        .filter((p) => p.channel === 'Cash')
        .reduce((s, p) => s + p.amount, 0);
      return {
        key: date,
        label: shortDayLabel(date),
        mpesa,
        cash,
        total: mpesa + cash,
        isHighlighted: date === selectedDate,
      };
    });
  }, [period, payments, periodPayments, selectedDate, weekDates, monthInfo.daysInMonth]);

  const maxChartValue = Math.max(1000, ...chartSeries.map((d) => d.total));
  const digitalSharePct =
    totals.gross > 0 ? Math.round((totals.mpesa / totals.gross) * 100) : 0;

  const buildWhatsAppSummary = () => {
    const header = `*${profile?.saccoName || 'NauliLedger'} — ${periodMeta.title} (${periodMeta.rangeLabel})*`;
    const overview = `Gross Fares: ${formatKES(totals.gross)} (M-Pesa ${formatKES(totals.mpesa)} | Cash ${formatKES(totals.cash)})\nExpenses: ${formatKES(totals.expenses)}\nNet Balance: ${formatKES(totals.net)} / Target ${formatKES(totals.target)}`;
    const lines = vehicleScorecards.map(
      (r) =>
        `• ${r.vehicle.plateNumber} (${r.vehicle.nickname}): Net ${formatKES(r.net)} (${r.pct}% of ${formatKES(r.periodTarget)})`
    );
    return [header, '', overview, '', ...lines].join('\n');
  };

  const handleCopySummary = async () => {
    try {
      await navigator.clipboard.writeText(buildWhatsAppSummary());
      setCopiedSummary(true);
      setTimeout(() => setCopiedSummary(false), 2500);
    } catch {
      // Clipboard blocked
    }
  };

  const handleExportReportCsv = () => {
    const headers = [
      'Period',
      'Range',
      'PlateNumber',
      'VehicleName',
      'ActiveDays',
      'FaresCount',
      'TripsCount',
      'MPesaKES',
      'CashKES',
      'GrossFaresKES',
      'ExpensesKES',
      'NetBalanceKES',
      'PeriodTargetKES',
      'TargetPercent',
    ];
    const escape = (val: string | number) => `"${String(val ?? '').replace(/"/g, '""')}"`;
    const rows = vehicleScorecards.map((r) =>
      [
        period,
        periodMeta.rangeLabel,
        r.vehicle.plateNumber,
        r.vehicle.nickname,
        r.activeDays,
        r.fareCount,
        r.tripCount,
        r.mpesa,
        r.cash,
        r.gross,
        r.expenses,
        r.net,
        r.periodTarget,
        `${r.pct}%`,
      ]
        .map(escape)
        .join(',')
    );
    const csv = [headers.join(','), ...rows].join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.setAttribute('download', `nauliledger_${periodMeta.fileTag}.csv`);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  };

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    setProfileError(null);
    setProfileSaved(false);
    const trimmedName = displayName.trim().slice(0, 80);
    const trimmedSacco = saccoName.trim().slice(0, 80);
    if (trimmedName.length < 2 || trimmedSacco.length < 2) {
      setProfileError('Operator name and SACCO name must be at least 2 characters.');
      return;
    }

    setSavingProfile(true);
    try {
      await onUpdateProfile({ displayName: trimmedName, saccoName: trimmedSacco });
      setProfileSaved(true);
      setTimeout(() => setProfileSaved(false), 3000);
    } catch (err) {
      setProfileError(err instanceof Error ? err.message : 'Unable to save SACCO profile.');
    } finally {
      setSavingProfile(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* Executive Nairobi Skyline Header */}
      <div className="relative rounded-xl overflow-hidden bg-slate-900 border border-slate-200/90 min-h-[112px] flex items-end print:hidden">
        <img
          src={NAIROBI_CBD_BANNER}
          alt="Aerial panorama of Nairobi central business district skyline"
          referrerPolicy="no-referrer"
          className="absolute inset-0 w-full h-full object-cover object-[center_35%]"
        />
        <div className="absolute inset-0 bg-gradient-to-r from-slate-950/90 via-slate-950/70 to-slate-950/30" />
        <div className="relative z-10 w-full px-5 py-4 sm:px-6 flex flex-wrap items-center justify-between gap-4">
          <div>
            <div className="text-xs font-semibold text-emerald-300">
              {profile?.saccoName || 'NauliLedger'} · Financial Summary
            </div>
            <h2 className="text-lg sm:text-xl font-bold text-white tracking-tight">
              {periodMeta.title} · {periodMeta.rangeLabel}
            </h2>
            <p className="text-xs text-slate-200">
              Fares, M-Pesa share, expense deductions, and target attainment across your fleet
            </p>
          </div>
          <div className="text-right hidden sm:block">
            <div className="text-[11px] text-slate-300">Net Fleet Balance</div>
            <div className="text-lg font-bold font-mono text-emerald-300 tabular-nums">
              {formatKES(totals.net)}
            </div>
          </div>
        </div>
      </div>

      {/* Top Action Header + Period Switcher */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="hidden print:block">
          <h2 className="text-lg font-semibold text-slate-900">
            {periodMeta.title} · {periodMeta.rangeLabel}
          </h2>
          <p className="text-xs text-slate-500">
            Fares, M-Pesa share, expense deductions, and target attainment across your fleet
          </p>
        </div>
        <div className="print:hidden text-xs font-medium text-slate-600">
          Switch period or export formatted reports for SACCO management
        </div>

        <div className="flex flex-wrap items-center gap-2 print:hidden">
          <div className="flex items-center gap-1 p-1 bg-slate-200/80 rounded-lg">
            {(
              [
                { id: 'daily', label: 'Daily' },
                { id: 'weekly', label: 'Weekly' },
                { id: 'monthly', label: 'Monthly' },
              ] as const
            ).map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setPeriod(tab.id)}
                className={`px-3 py-1.5 text-xs font-semibold rounded-md transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                  period === tab.id
                    ? 'bg-white text-slate-900 shadow-sm'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>

          <button
            type="button"
            onClick={() => void handleCopySummary()}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-emerald-800 bg-emerald-50 border border-emerald-200 hover:bg-emerald-100 rounded-lg transition-colors cursor-pointer whitespace-nowrap shrink-0"
          >
            {copiedSummary ? <Check className="w-3.5 h-3.5" /> : <Share2 className="w-3.5 h-3.5" />}
            <span>{copiedSummary ? 'WhatsApp Copied' : 'WhatsApp Digest'}</span>
          </button>

          <button
            type="button"
            onClick={handleExportReportCsv}
            disabled={vehicleScorecards.length === 0}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 disabled:opacity-50 rounded-lg transition-colors cursor-pointer whitespace-nowrap shrink-0"
          >
            <Download className="w-3.5 h-3.5" />
            <span>CSV</span>
          </button>

          <button
            type="button"
            onClick={() => window.print()}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-lg transition-colors cursor-pointer whitespace-nowrap shrink-0"
          >
            <Printer className="w-3.5 h-3.5" />
            <span>Print</span>
          </button>
        </div>
      </div>

      {/* Period Summary KPI Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <div className="bg-white border border-slate-200/90 rounded-xl overflow-hidden">
          <div className="h-1 bg-gradient-to-r from-emerald-500 to-teal-500" />
          <div className="p-5 flex items-start justify-between gap-3">
            <div className="min-w-0">
              <div className="text-xs font-medium text-slate-500 mb-1">
                Gross Fares ({period === 'daily' ? 'Shift' : period === 'weekly' ? 'Week' : 'Month'})
              </div>
              <div className="text-2xl font-bold font-mono tabular-nums text-slate-900 mb-1">
                {formatKES(totals.gross)}
              </div>
              <div className="text-xs text-slate-500 tabular-nums">
                {totals.fares} fares · {totals.trips} trips logged
              </div>
            </div>
            <div className="w-9 h-9 rounded-lg bg-emerald-50 text-emerald-700 flex items-center justify-center shrink-0">
              <CalendarDays className="w-4 h-4" />
            </div>
          </div>
        </div>

        <div className="bg-white border border-slate-200/90 rounded-xl overflow-hidden">
          <div className="h-1 bg-gradient-to-r from-amber-500 to-orange-500" />
          <div className="p-5 flex items-start justify-between gap-3">
            <div className="min-w-0">
              <div className="text-xs font-medium text-slate-500 mb-1">
                M-Pesa Digital vs Cash
              </div>
              <div className="text-2xl font-bold font-mono tabular-nums text-emerald-700 mb-1">
                {formatKES(totals.mpesa)}
              </div>
              <div className="text-xs text-slate-500 tabular-nums">
                {digitalSharePct}% digital · Cash {formatKES(totals.cash)}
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
              <div className="text-xs font-medium text-slate-500 mb-1">
                Net Owner Balance
              </div>
              <div className="text-2xl font-bold font-mono tabular-nums text-slate-900 mb-1">
                {formatKES(totals.net)}
              </div>
              <div className="text-xs text-slate-500 tabular-nums">
                Expenses -{formatKES(totals.expenses)} · Target {formatKES(totals.target)}
              </div>
            </div>
            <div className="w-9 h-9 rounded-lg bg-blue-50 text-blue-700 flex items-center justify-center shrink-0">
              <Wallet className="w-4 h-4" />
            </div>
          </div>
        </div>
      </div>

      {/* Period Revenue Chart + SACCO Profile */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        <div className="lg:col-span-7 bg-white border border-slate-200/90 rounded-xl overflow-hidden">
          <div className="h-1 bg-gradient-to-r from-emerald-500 via-teal-500 to-blue-500" />
          <div className="p-5">
            <div className="flex flex-wrap items-center justify-between gap-2 mb-5">
              <div className="flex items-center gap-2.5">
                <div className="w-8 h-8 rounded-lg bg-emerald-50 text-emerald-700 flex items-center justify-center shrink-0">
                  <TrendingUp className="w-4 h-4" />
                </div>
                <div>
                  <h3 className="text-sm font-semibold text-slate-900">
                    {period === 'monthly'
                      ? `Weekly Breakdown — ${monthInfo.monthLabel}`
                      : period === 'weekly'
                        ? `Week Day-by-Day (${periodMeta.rangeLabel})`
                        : '7-Day Fare Collection Trend'}
                  </h3>
                  <p className="text-xs text-slate-500">
                    M-Pesa Digital vs Cash fare collections
                  </p>
                </div>
              </div>
              <div className="flex items-center gap-3 text-xs text-slate-600">
                <span className="inline-flex items-center gap-1.5">
                  <span className="w-2.5 h-2.5 rounded-sm bg-emerald-600 inline-block" />
                  <span>M-Pesa</span>
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <span className="w-2.5 h-2.5 rounded-sm bg-amber-500 inline-block" />
                  <span>Cash</span>
                </span>
              </div>
            </div>

            <div
              className={`grid gap-2 items-end h-44 pt-4 ${
                chartSeries.length === 4
                  ? 'grid-cols-4'
                  : chartSeries.length === 5
                    ? 'grid-cols-5'
                    : 'grid-cols-7'
              }`}
            >
              {chartSeries.map((bar) => {
                const mpesaH = Math.round((bar.mpesa / maxChartValue) * 100);
                const cashH = Math.round((bar.cash / maxChartValue) * 100);
                return (
                  <div
                    key={bar.key}
                    className="flex flex-col items-center justify-end h-full gap-1.5 min-w-0"
                  >
                    <span className="text-[10px] font-mono text-slate-500 tabular-nums truncate max-w-full">
                      {bar.total > 0 ? `${Math.round(bar.total / 100) / 10}k` : '0'}
                    </span>
                    <div
                      className={`w-full max-w-[44px] flex-1 bg-slate-100 rounded-lg overflow-hidden flex flex-col justify-end p-0.5 ${
                        bar.isHighlighted ? 'ring-2 ring-emerald-600 ring-offset-1' : ''
                      }`}
                    >
                      {bar.cash > 0 && (
                        <div
                          title={`Cash ${formatKES(bar.cash)}`}
                          className="w-full bg-amber-500 rounded-t-sm transition-all duration-300"
                          style={{ height: `${Math.max(4, cashH)}%` }}
                        />
                      )}
                      {bar.mpesa > 0 && (
                        <div
                          title={`M-Pesa ${formatKES(bar.mpesa)}`}
                          className="w-full bg-emerald-600 rounded-b-sm transition-all duration-300"
                          style={{ height: `${Math.max(4, mpesaH)}%` }}
                        />
                      )}
                    </div>
                    <span
                      className={`text-[11px] truncate max-w-full ${
                        bar.isHighlighted ? 'font-bold text-emerald-700' : 'text-slate-500'
                      }`}
                    >
                      {bar.label}
                    </span>
                  </div>
                );
              })}
            </div>
          </div>
        </div>

        {/* SACCO Profile & Branding Card */}
        <form
          onSubmit={(e) => void handleSaveProfile(e)}
          className="lg:col-span-5 bg-white border border-slate-200/90 rounded-xl overflow-hidden print:hidden"
        >
          <div className="h-1 bg-gradient-to-r from-amber-500 to-orange-500" />
          <div className="p-5 space-y-4">
            <div className="flex items-center gap-2.5 pb-3 border-b border-slate-100">
              <div className="w-8 h-8 rounded-lg bg-amber-50 text-amber-700 flex items-center justify-center shrink-0">
                <Building2 className="w-4 h-4" />
              </div>
              <div>
                <h3 className="text-sm font-semibold text-slate-900">
                  SACCO &amp; Operator Profile
                </h3>
                <p className="text-xs text-slate-500">
                  Appears on reports, sidebar, and WhatsApp summaries
                </p>
              </div>
            </div>

            <div>
              <label htmlFor="rep-sacco" className="block text-xs font-medium text-slate-700 mb-1">
                SACCO / Fleet Name
              </label>
              <input
                id="rep-sacco"
                type="text"
                required
                maxLength={80}
                value={saccoName}
                onChange={(e) => setSaccoName(e.target.value)}
                placeholder="e.g. Nairobi Metro SACCO"
                className="w-full h-9 px-3 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-600"
              />
            </div>

            <div>
              <label htmlFor="rep-name" className="block text-xs font-medium text-slate-700 mb-1">
                Operator Display Name
              </label>
              <input
                id="rep-name"
                type="text"
                required
                maxLength={80}
                value={displayName}
                onChange={(e) => setDisplayName(e.target.value)}
                placeholder="Fleet Owner / Manager"
                className="w-full h-9 px-3 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-600"
              />
            </div>

            {profileError && (
              <div className="p-2.5 rounded-lg border border-red-200 bg-red-50 text-xs text-red-700">
                {profileError}
              </div>
            )}

            {profileSaved && (
              <div className="p-2.5 rounded-lg border border-emerald-200 bg-emerald-50 text-xs text-emerald-800 flex items-center gap-2">
                <CheckCircle2 className="w-4 h-4 shrink-0" />
                <span>SACCO profile updated!</span>
              </div>
            )}

            <div className="flex items-center justify-end">
              <button
                type="submit"
                disabled={savingProfile}
                className="px-4 py-2 text-xs font-semibold text-white bg-slate-900 hover:bg-slate-800 disabled:opacity-60 rounded-lg transition-colors cursor-pointer whitespace-nowrap shrink-0"
              >
                {savingProfile ? 'Saving...' : 'Save SACCO Profile'}
              </button>
            </div>
          </div>
        </form>
      </div>

      {/* Per-Matatu Period Profit & Target Scorecard */}
      <section className="bg-white border border-slate-200/90 rounded-xl overflow-hidden">
        <div className="px-5 py-3.5 border-b border-slate-200 flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-lg bg-blue-50 text-blue-700 flex items-center justify-center shrink-0">
              <Wallet className="w-4 h-4" />
            </div>
            <div>
              <h3 className="text-sm font-semibold text-slate-900">
                Per-Matatu Scorecard ({periodMeta.rangeLabel})
              </h3>
              <p className="text-xs text-slate-500">
                Net remittance balance against {periodMeta.targetDays}-day fleet target
              </p>
            </div>
          </div>
          <div className="text-xs text-slate-600 font-mono tabular-nums flex items-center gap-3">
            <span>Gross {formatKES(totals.gross)}</span>
            <span className="text-slate-300">·</span>
            <span className="text-emerald-700 font-semibold">Net {formatKES(totals.net)}</span>
          </div>
        </div>

        {vehicleScorecards.length === 0 ? (
          <div className="p-8 text-center text-xs text-slate-500">
            Register matatus in Fleet &amp; QR to generate scorecards.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50/90 text-xs font-medium text-slate-500">
                  <th className="py-2.5 px-4">Matatu</th>
                  {period !== 'daily' && (
                    <th className="py-2.5 px-4 text-right">Active Days</th>
                  )}
                  <th className="py-2.5 px-4 text-right">Fares / Trips</th>
                  <th className="py-2.5 px-4 text-right">M-Pesa</th>
                  <th className="py-2.5 px-4 text-right">Cash</th>
                  <th className="py-2.5 px-4 text-right">Expenses</th>
                  <th className="py-2.5 px-4 text-right">Net Balance</th>
                  <th className="py-2.5 px-4 text-right">Target %</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-xs">
                {vehicleScorecards.map((row, idx) => {
                  const media = getVehicleMedia(row.vehicle, idx);
                  return (
                  <tr key={row.vehicle.id} className="hover:bg-slate-50/80 transition-colors">
                    <td className="py-3 px-4 whitespace-nowrap">
                      <div className="flex items-center gap-2.5">
                        {media ? (
                          <img
                            src={media.src}
                            alt={media.alt}
                            referrerPolicy="no-referrer"
                            className="w-11 h-8 rounded object-cover border border-slate-200 shrink-0 hidden sm:block"
                          />
                        ) : (
                          <div className="w-11 h-8 rounded bg-slate-100 border border-slate-200 hidden sm:flex items-center justify-center text-slate-400 shrink-0">
                            <Bus className="w-3.5 h-3.5" />
                          </div>
                        )}
                        <div>
                          <div className="font-mono font-semibold text-slate-900">
                            {row.vehicle.plateNumber}
                          </div>
                          <div className="text-slate-500">{row.vehicle.nickname || '—'}</div>
                        </div>
                      </div>
                    </td>
                    {period !== 'daily' && (
                      <td className="py-3 px-4 text-right font-mono text-slate-700 tabular-nums whitespace-nowrap">
                        {row.activeDays} / {periodMeta.targetDays}
                      </td>
                    )}
                    <td className="py-3 px-4 text-right font-mono text-slate-700 tabular-nums whitespace-nowrap">
                      {row.fareCount} / {row.tripCount}
                    </td>
                    <td className="py-3 px-4 text-right font-mono text-emerald-700 tabular-nums whitespace-nowrap">
                      {formatKES(row.mpesa)}
                    </td>
                    <td className="py-3 px-4 text-right font-mono text-amber-700 tabular-nums whitespace-nowrap">
                      {formatKES(row.cash)}
                    </td>
                    <td className="py-3 px-4 text-right font-mono text-red-700 tabular-nums whitespace-nowrap">
                      {row.expenses > 0 ? `-${formatKES(row.expenses)}` : formatKES(0)}
                    </td>
                    <td className="py-3 px-4 text-right font-mono font-bold text-slate-900 tabular-nums whitespace-nowrap">
                      {formatKES(row.net)}
                    </td>
                    <td className="py-3 px-4 text-right font-mono font-semibold tabular-nums whitespace-nowrap">
                      <span
                        className={
                          row.pct >= 100
                            ? 'text-emerald-700'
                            : row.pct >= 50
                              ? 'text-slate-900'
                              : 'text-amber-700'
                        }
                      >
                        {row.pct}%
                      </span>
                    </td>
                  </tr>
                  );
                })}
              </tbody>
              <tfoot>
                <tr className="border-t-2 border-slate-200 bg-slate-50 text-xs font-semibold">
                  <td className="py-3 px-4 text-slate-900">Fleet Total</td>
                  {period !== 'daily' && (
                    <td className="py-3 px-4 text-right font-mono text-slate-600 tabular-nums">
                      {periodMeta.targetDays}d
                    </td>
                  )}
                  <td className="py-3 px-4 text-right font-mono text-slate-600 tabular-nums">
                    {totals.fares} / {totals.trips}
                  </td>
                  <td className="py-3 px-4 text-right font-mono text-emerald-700 tabular-nums">
                    {formatKES(totals.mpesa)}
                  </td>
                  <td className="py-3 px-4 text-right font-mono text-amber-700 tabular-nums">
                    {formatKES(totals.cash)}
                  </td>
                  <td className="py-3 px-4 text-right font-mono text-red-700 tabular-nums">
                    {totals.expenses > 0 ? `-${formatKES(totals.expenses)}` : formatKES(0)}
                  </td>
                  <td className="py-3 px-4 text-right font-mono text-slate-900 tabular-nums">
                    {formatKES(totals.net)}
                  </td>
                  <td className="py-3 px-4 text-right font-mono text-slate-900 tabular-nums">
                    {Math.round((totals.net / Math.max(1, totals.target)) * 100)}%
                  </td>
                </tr>
              </tfoot>
            </table>
          </div>
        )}
      </section>

      {/* Quick WhatsApp Preview */}
      <div className="bg-white border border-slate-200/90 rounded-xl p-5 space-y-3 print:hidden">
        <div className="flex items-center justify-between gap-2">
          <div>
            <h3 className="text-sm font-semibold text-slate-900">
              Ready-to-Send SACCO WhatsApp Digest
            </h3>
            <p className="text-xs text-slate-500">
              Share {period} vehicle totals directly with vehicle owners or drivers
            </p>
          </div>
          <button
            type="button"
            onClick={() => void handleCopySummary()}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-slate-50 border border-slate-200 hover:bg-slate-100 rounded-lg cursor-pointer whitespace-nowrap shrink-0"
          >
            {copiedSummary ? <Check className="w-3.5 h-3.5 text-emerald-700" /> : <Copy className="w-3.5 h-3.5" />}
            <span>{copiedSummary ? 'Copied' : 'Copy Text'}</span>
          </button>
        </div>
        <pre className="p-3.5 rounded-lg bg-slate-950 text-emerald-200 font-mono text-xs whitespace-pre-wrap leading-relaxed">
          {buildWhatsAppSummary()}
        </pre>
      </div>
    </div>
  );
}
