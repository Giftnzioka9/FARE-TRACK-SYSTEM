import { Armchair } from 'lucide-react';

interface SeatMapPickerProps {
  selectedSeat: string;
  onSelectSeat: (seatLabel: string) => void;
  occupiedSeats?: string[];
  capacity?: number;
}

const MATATU_14_ROWS: (number | null)[][] = [
  [null, 1, 2], // Front row next to driver
  [3, 4, 5],
  [6, 7, 8],
  [9, 10, 11],
  [12, 13, 14],
];

function formatSeatLabel(num: number): string {
  return `Seat ${String(num).padStart(2, '0')}`;
}

export function SeatMapPicker({
  selectedSeat,
  onSelectSeat,
  occupiedSeats = [],
  capacity = 14,
}: SeatMapPickerProps) {
  const occupiedNumbers = new Set(
    occupiedSeats
      .map((ref) => {
        const match = ref.match(/\b(\d{1,2})\b/);
        return match ? Number(match[1]) : null;
      })
      .filter((n): n is number => n !== null && n >= 1 && n <= 67)
  );

  const extraSeats =
    capacity > 14
      ? Array.from({ length: Math.min(capacity - 14, 19) }, (_, i) => i + 15)
      : [];

  return (
    <div className="space-y-2.5">
      <div className="flex items-center justify-between gap-2">
        <span className="text-xs font-medium text-slate-700">
          Tap Your Seat (Optional)
        </span>
        <div className="flex items-center gap-3 text-[11px] text-slate-500">
          <span className="inline-flex items-center gap-1">
            <span className="w-2.5 h-2.5 rounded-sm bg-emerald-600 inline-block" />
            <span>Selected</span>
          </span>
          {occupiedNumbers.size > 0 && (
            <span className="inline-flex items-center gap-1">
              <span className="w-2.5 h-2.5 rounded-sm bg-amber-200 border border-amber-400 inline-block" />
              <span>Paid</span>
            </span>
          )}
          {selectedSeat && (
            <button
              type="button"
              onClick={() => onSelectSeat('')}
              className="text-slate-600 hover:text-slate-900 underline cursor-pointer"
            >
              Clear
            </button>
          )}
        </div>
      </div>

      <div className="bg-slate-50 border border-slate-200 rounded-xl p-3 space-y-2">
        <div className="text-[11px] font-medium text-slate-400 flex items-center justify-between px-1 pb-1 border-b border-slate-200/80">
          <span>Front Cabin</span>
          <span>Window / Aisle</span>
        </div>

        <div className="space-y-1.5">
          {MATATU_14_ROWS.map((row, rIdx) => (
            <div key={rIdx} className="grid grid-cols-3 gap-1.5">
              {row.map((seatNum, cIdx) => {
                if (seatNum === null) {
                  return (
                    <div
                      key={`drv-${rIdx}-${cIdx}`}
                      className="h-9 rounded-lg bg-slate-200/70 border border-slate-300/80 flex items-center justify-center gap-1 text-[11px] font-medium text-slate-600 select-none"
                    >
                      <Armchair className="w-3.5 h-3.5 text-slate-500" />
                      <span>Driver</span>
                    </div>
                  );
                }

                const label = formatSeatLabel(seatNum);
                const isSelected =
                  selectedSeat.toLowerCase() === label.toLowerCase() ||
                  selectedSeat.trim() === String(seatNum);
                const isPaid = occupiedNumbers.has(seatNum);

                return (
                  <button
                    key={seatNum}
                    type="button"
                    onClick={() => onSelectSeat(isSelected ? '' : label)}
                    className={`h-9 rounded-lg font-mono text-xs font-semibold tabular-nums border transition-colors duration-150 cursor-pointer flex items-center justify-center ${
                      isSelected
                        ? 'bg-emerald-700 text-white border-emerald-700'
                        : isPaid
                          ? 'bg-amber-50 text-amber-800 border-amber-300 hover:bg-amber-100'
                          : 'bg-white text-slate-700 border-slate-200 hover:border-emerald-400 hover:bg-emerald-50/50'
                    }`}
                  >
                    {String(seatNum).padStart(2, '0')}
                  </button>
                );
              })}
            </div>
          ))}
        </div>

        {extraSeats.length > 0 && (
          <div className="pt-1.5 border-t border-slate-200/80">
            <div className="grid grid-cols-5 gap-1.5">
              {extraSeats.map((seatNum) => {
                const label = formatSeatLabel(seatNum);
                const isSelected =
                  selectedSeat.toLowerCase() === label.toLowerCase() ||
                  selectedSeat.trim() === String(seatNum);
                return (
                  <button
                    key={seatNum}
                    type="button"
                    onClick={() => onSelectSeat(isSelected ? '' : label)}
                    className={`h-8 rounded-md font-mono text-xs font-semibold tabular-nums border transition-colors cursor-pointer ${
                      isSelected
                        ? 'bg-emerald-700 text-white border-emerald-700'
                        : 'bg-white text-slate-700 border-slate-200 hover:border-emerald-400'
                    }`}
                  >
                    {seatNum}
                  </button>
                );
              })}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
