import { formatKES } from '../lib/validation';
import type { Payment, Vehicle } from '../types/matatu';

interface CollectionChartProps {
  vehicles: Vehicle[];
  payments: Payment[];
  selectedDate: string;
}

export function CollectionChart({
  vehicles,
  payments,
  selectedDate,
}: CollectionChartProps) {
  const shiftFares = payments.filter(
    (p) => p.shiftDate === selectedDate && p.txType === 'Passenger Fare'
  );

  // Per-vehicle M-Pesa vs Cash breakdown
  const vehicleBars = vehicles.map((v) => {
    const vFares = shiftFares.filter((p) => p.vehicleId === v.id);
    const mpesa = vFares
      .filter(
        (p) =>
          p.channel === 'M-Pesa Till' ||
          p.channel === 'M-Pesa Pochi' ||
          p.channel === 'Matatu Card'
      )
      .reduce((s, p) => s + p.amount, 0);
    const cash = vFares
      .filter((p) => p.channel === 'Cash')
      .reduce((s, p) => s + p.amount, 0);
    return {
      plate: v.plateNumber,
      nickname: v.nickname,
      mpesa,
      cash,
      total: mpesa + cash,
      target: v.dailyTarget,
    };
  });

  const maxBar = Math.max(
    1000,
    ...vehicleBars.map((b) => Math.max(b.total, b.target))
  );

  // Top stages today
  const stageTotals = new Map<string, { amount: number; count: number }>();
  for (const p of shiftFares) {
    const key = p.stage || 'Other';
    const prev = stageTotals.get(key) || { amount: 0, count: 0 };
    stageTotals.set(key, { amount: prev.amount + p.amount, count: prev.count + 1 });
  }
  const topStages = Array.from(stageTotals.entries())
    .map(([stage, stats]) => ({ stage, ...stats }))
    .sort((a, b) => b.amount - a.amount)
    .slice(0, 5);
  const maxStage = Math.max(100, ...topStages.map((s) => s.amount));

  return (
    <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
      {/* Vehicle M-Pesa vs Cash Comparison */}
      <div className="bg-white border border-slate-200 rounded-xl p-5">
        <div className="flex items-center justify-between gap-2 mb-4">
          <div>
            <h3 className="text-sm font-semibold text-slate-900">
              Collections by Matatu
            </h3>
            <p className="text-xs text-slate-500">
              M-Pesa Digital vs Cash against daily target
            </p>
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

        {vehicleBars.length === 0 ? (
          <div className="py-8 text-center text-xs text-slate-400">
            Add matatus to compare collections
          </div>
        ) : (
          <div className="space-y-3.5">
            {vehicleBars.map((b) => {
              const mpesaPct = Math.round((b.mpesa / maxBar) * 100);
              const cashPct = Math.round((b.cash / maxBar) * 100);
              const targetPct = Math.min(100, Math.round((b.target / maxBar) * 100));
              return (
                <div key={b.plate} className="space-y-1">
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-mono font-semibold text-slate-900">
                      {b.plate}{' '}
                      <span className="font-sans font-normal text-slate-500">
                        · {b.nickname}
                      </span>
                    </span>
                    <span className="font-mono font-semibold text-slate-900 tabular-nums">
                      {formatKES(b.total)}
                    </span>
                  </div>
                  <div className="relative h-3 bg-slate-100 rounded-full overflow-hidden">
                    <div className="h-full flex">
                      <div
                        className="h-full bg-emerald-600 transition-all duration-300"
                        style={{ width: `${mpesaPct}%` }}
                      />
                      <div
                        className="h-full bg-amber-500 transition-all duration-300"
                        style={{ width: `${cashPct}%` }}
                      />
                    </div>
                    <div
                      title={`Daily target ${formatKES(b.target)}`}
                      className="absolute top-0 bottom-0 w-0.5 bg-slate-900/50"
                      style={{ left: `${targetPct}%` }}
                    />
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Top Boarding Stages */}
      <div className="bg-white border border-slate-200 rounded-xl p-5">
        <div className="mb-4">
          <h3 className="text-sm font-semibold text-slate-900">
            Top Boarding Stages Today
          </h3>
          <p className="text-xs text-slate-500">
            Highest-earning pickup stages on {selectedDate}
          </p>
        </div>

        {topStages.length === 0 ? (
          <div className="py-8 text-center text-xs text-slate-400">
            Stage insights appear as passenger fares are logged
          </div>
        ) : (
          <div className="space-y-3.5">
            {topStages.map((item) => {
              const widthPct = Math.max(6, Math.round((item.amount / maxStage) * 100));
              return (
                <div key={item.stage} className="space-y-1">
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-medium text-slate-800">
                      {item.stage}{' '}
                      <span className="text-slate-400 tabular-nums">
                        · {item.count} {item.count === 1 ? 'fare' : 'fares'}
                      </span>
                    </span>
                    <span className="font-mono font-semibold text-slate-900 tabular-nums">
                      {formatKES(item.amount)}
                    </span>
                  </div>
                  <div className="h-2.5 bg-slate-100 rounded-full overflow-hidden">
                    <div
                      className="h-full bg-gradient-to-r from-teal-600 to-emerald-500 rounded-full transition-all duration-300"
                      style={{ width: `${widthPct}%` }}
                    />
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}
