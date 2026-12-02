import { useMemo, useState } from 'react';
import {
  ArrowDownRight,
  ArrowUpRight,
  Banknote,
  Check,
  Download,
  Flag,
  Pencil,
  Plus,
  Search,
  Trash2,
  X,
} from 'lucide-react';
import {
  formatKES,
  PAYMENT_CHANNELS,
  PAYMENT_STATUSES,
  sanitizeMpesaCode,
} from '../lib/validation';
import type {
  ActiveNavSection,
  Payment,
  PaymentStatus,
  Vehicle,
} from '../types/matatu';
import { PaymentStatusLabel } from './StatusLabel';

interface TransactionsViewProps {
  vehicles: Vehicle[];
  payments: Payment[];
  selectedDate: string;
  onUpdatePayment: (
    payment: Payment,
    updates: { status: PaymentStatus; mpesaCode: string; notes: string }
  ) => Promise<void>;
  onDeletePayment: (paymentId: string) => Promise<void>;
  onNavigate: (section: ActiveNavSection) => void;
}

export function TransactionsView({
  vehicles,
  payments,
  selectedDate,
  onUpdatePayment,
  onDeletePayment,
  onNavigate,
}: TransactionsViewProps) {
  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<'All' | PaymentStatus>('All');
  const [channelFilter, setChannelFilter] = useState<string>('All');
  const [vehicleFilter, setVehicleFilter] = useState<string>('All');
  const [dateScope, setDateScope] = useState<'selected' | 'all'>('selected');
  const [editingPayment, setEditingPayment] = useState<Payment | null>(null);
  const [editStatus, setEditStatus] = useState<PaymentStatus>('Pending');
  const [editCode, setEditCode] = useState('');
  const [editNotes, setEditNotes] = useState('');
  const [savingEdit, setSavingEdit] = useState(false);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

  const filtered = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return payments.filter((p) => {
      if (dateScope === 'selected' && p.shiftDate !== selectedDate) return false;
      if (statusFilter !== 'All' && p.status !== statusFilter) return false;
      if (channelFilter !== 'All' && p.channel !== channelFilter) return false;
      if (vehicleFilter !== 'All' && p.vehicleId !== vehicleFilter) return false;
      if (q) {
        const hay = `${p.plateNumber} ${p.mpesaCode} ${p.stage} ${p.payerRef} ${p.notes} ${p.txType}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [payments, dateScope, selectedDate, statusFilter, channelFilter, vehicleFilter, searchQuery]);

  const totalFares = filtered
    .filter((p) => p.txType === 'Passenger Fare')
    .reduce((sum, p) => sum + p.amount, 0);
  const totalExpenses = filtered
    .filter((p) => p.txType === 'Operating Expense' || p.txType === 'Crew Allowance')
    .reduce((sum, p) => sum + p.amount, 0);
  const totalRemittances = filtered
    .filter((p) => p.txType === 'Target Remittance')
    .reduce((sum, p) => sum + p.amount, 0);

  const openEdit = (p: Payment) => {
    setEditingPayment(p);
    setEditStatus(p.status);
    setEditCode(p.mpesaCode);
    setEditNotes(p.notes);
  };

  const handleSaveEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingPayment) return;
    setSavingEdit(true);
    try {
      await onUpdatePayment(editingPayment, {
        status: editStatus,
        mpesaCode: sanitizeMpesaCode(editCode),
        notes: editNotes.trim().slice(0, 160),
      });
      setEditingPayment(null);
    } finally {
      setSavingEdit(false);
    }
  };

  const handleExportCsv = () => {
    const headers = [
      'ShiftDate',
      'PlateNumber',
      'TransactionType',
      'Channel',
      'AmountKES',
      'MpesaCode',
      'PayerRef',
      'Stage',
      'Status',
      'Notes',
    ];
    const escape = (val: string | number) => {
      const str = String(val ?? '');
      return `"${str.replace(/"/g, '""')}"`;
    };
    const rows = filtered.map((p) =>
      [
        p.shiftDate,
        p.plateNumber,
        p.txType,
        p.channel,
        p.amount,
        p.mpesaCode,
        p.payerRef,
        p.stage,
        p.status,
        p.notes,
      ]
        .map(escape)
        .join(',')
    );
    const csvContent = [headers.join(','), ...rows].join('\n');
    const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.setAttribute(
      'download',
      `nauliledger_${dateScope === 'selected' ? selectedDate : 'all_dates'}.csv`
    );
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  };

  return (
    <div className="space-y-5">
      {/* Summary Totals Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <div className="bg-white border border-slate-200/90 rounded-xl overflow-hidden">
          <div className="h-1 bg-gradient-to-r from-emerald-500 to-teal-500" />
          <div className="p-4 flex items-center justify-between gap-3">
            <div>
              <div className="text-xs font-medium text-slate-500">Filtered Passenger Fares</div>
              <div className="text-xl font-bold font-mono tabular-nums text-emerald-700 mt-0.5">
                {formatKES(totalFares)}
              </div>
            </div>
            <div className="w-8 h-8 rounded-lg bg-emerald-50 text-emerald-700 flex items-center justify-center shrink-0">
              <ArrowUpRight className="w-4 h-4" />
            </div>
          </div>
        </div>

        <div className="bg-white border border-slate-200/90 rounded-xl overflow-hidden">
          <div className="h-1 bg-gradient-to-r from-amber-500 to-orange-500" />
          <div className="p-4 flex items-center justify-between gap-3">
            <div>
              <div className="text-xs font-medium text-slate-500">Expenses &amp; Allowances</div>
              <div className="text-xl font-bold font-mono tabular-nums text-slate-900 mt-0.5">
                {formatKES(totalExpenses)}
              </div>
            </div>
            <div className="w-8 h-8 rounded-lg bg-amber-50 text-amber-700 flex items-center justify-center shrink-0">
              <ArrowDownRight className="w-4 h-4" />
            </div>
          </div>
        </div>

        <div className="bg-white border border-slate-200/90 rounded-xl overflow-hidden">
          <div className="h-1 bg-gradient-to-r from-blue-500 to-indigo-500" />
          <div className="p-4 flex items-center justify-between gap-3">
            <div>
              <div className="text-xs font-medium text-slate-500">Target Remittances</div>
              <div className="text-xl font-bold font-mono tabular-nums text-slate-900 mt-0.5">
                {formatKES(totalRemittances)}
              </div>
            </div>
            <div className="w-8 h-8 rounded-lg bg-blue-50 text-blue-700 flex items-center justify-center shrink-0">
              <Banknote className="w-4 h-4" />
            </div>
          </div>
        </div>
      </div>

      {/* Filter & Export Bar */}
      <div className="bg-white border border-slate-200/90 rounded-xl p-4 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="relative flex-1 min-w-[220px] max-w-md">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search plate, M-Pesa code, stage, or payer..."
              className="w-full h-9 pl-9 pr-3 text-sm bg-slate-50 border border-slate-200 rounded-lg focus:bg-white focus:outline-none focus:ring-2 focus:ring-emerald-600"
            />
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg">
              {(['All', ...PAYMENT_STATUSES] as const).map((st) => (
                <button
                  key={st}
                  type="button"
                  onClick={() => setStatusFilter(st)}
                  className={`px-3 py-1 text-xs font-medium rounded-md transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                    statusFilter === st
                      ? 'bg-white text-slate-900 shadow-sm'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {st}
                </button>
              ))}
            </div>

            <button
              type="button"
              onClick={handleExportCsv}
              disabled={filtered.length === 0}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 disabled:opacity-50 rounded-lg transition-colors cursor-pointer whitespace-nowrap shrink-0"
            >
              <Download className="w-3.5 h-3.5" />
              <span>Export CSV</span>
            </button>
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3 pt-3 border-t border-slate-100">
          <div className="flex flex-wrap items-center gap-2.5">
            <select
              aria-label="Filter by vehicle"
              value={vehicleFilter}
              onChange={(e) => setVehicleFilter(e.target.value)}
              className="h-8 px-2.5 text-xs bg-white border border-slate-200 rounded-md focus:outline-none focus:ring-2 focus:ring-emerald-600"
            >
              <option value="All">All Vehicles</option>
              {vehicles.map((v) => (
                <option key={v.id} value={v.id}>
                  {v.plateNumber} — {v.nickname}
                </option>
              ))}
            </select>

            <select
              aria-label="Filter by payment channel"
              value={channelFilter}
              onChange={(e) => setChannelFilter(e.target.value)}
              className="h-8 px-2.5 text-xs bg-white border border-slate-200 rounded-md focus:outline-none focus:ring-2 focus:ring-emerald-600"
            >
              <option value="All">All Channels</option>
              {PAYMENT_CHANNELS.map((ch) => (
                <option key={ch} value={ch}>
                  {ch}
                </option>
              ))}
            </select>

            <div className="flex items-center gap-1 p-0.5 bg-slate-100 rounded-md">
              <button
                type="button"
                onClick={() => setDateScope('selected')}
                className={`px-2.5 py-1 text-xs font-medium rounded transition-colors cursor-pointer whitespace-nowrap ${
                  dateScope === 'selected'
                    ? 'bg-white text-slate-900 shadow-sm'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {selectedDate}
              </button>
              <button
                type="button"
                onClick={() => setDateScope('all')}
                className={`px-2.5 py-1 text-xs font-medium rounded transition-colors cursor-pointer whitespace-nowrap ${
                  dateScope === 'all'
                    ? 'bg-white text-slate-900 shadow-sm'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                All Dates
              </button>
            </div>
          </div>

          <div className="text-xs text-slate-600 tabular-nums flex flex-wrap items-center gap-2">
            <span>{filtered.length} entries</span>
            <span aria-hidden="true">·</span>
            <span>Fares {formatKES(totalFares)}</span>
            <span aria-hidden="true">·</span>
            <span>Expenses {formatKES(totalExpenses)}</span>
            <span aria-hidden="true">·</span>
            <span>Remitted {formatKES(totalRemittances)}</span>
          </div>
        </div>
      </div>

      {/* Ledger Table */}
      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        {filtered.length === 0 ? (
          <div className="p-10 text-center">
            <p className="text-sm text-slate-600 mb-4">
              No payment records match the active filters.
            </p>
            <button
              type="button"
              onClick={() => onNavigate('collect')}
              className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold text-white bg-emerald-700 hover:bg-emerald-800 rounded-lg cursor-pointer whitespace-nowrap shrink-0"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>Record Payment</span>
            </button>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50 text-xs font-medium text-slate-500">
                  <th className="py-2.5 px-4">Date &amp; Plate</th>
                  <th className="py-2.5 px-4">Type &amp; Stage</th>
                  <th className="py-2.5 px-4">Channel &amp; Receipt</th>
                  <th className="py-2.5 px-4">Payer / Notes</th>
                  <th className="py-2.5 px-4">Status</th>
                  <th className="py-2.5 px-4 text-right">Amount</th>
                  <th className="py-2.5 px-4 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-xs">
                {filtered.map((p) => {
                  const isDeduction =
                    p.txType === 'Operating Expense' || p.txType === 'Crew Allowance';
                  return (
                    <tr key={p.id} className="hover:bg-slate-50/80 transition-colors">
                      <td className="py-2.5 px-4 whitespace-nowrap">
                        <div className="font-mono font-semibold text-slate-900">
                          {p.plateNumber}
                        </div>
                        <div className="font-mono text-slate-500 tabular-nums">
                          {p.shiftDate}
                        </div>
                      </td>
                      <td className="py-2.5 px-4">
                        <div className="font-medium text-slate-900">{p.txType}</div>
                        <div className="text-slate-500">{p.stage}</div>
                      </td>
                      <td className="py-2.5 px-4 whitespace-nowrap">
                        <div className="text-slate-800">{p.channel}</div>
                        <div className="font-mono text-slate-500">
                          {p.mpesaCode || '—'}
                        </div>
                      </td>
                      <td className="py-2.5 px-4 max-w-[240px]">
                        <div className="text-slate-800 truncate">{p.payerRef || '—'}</div>
                        {p.notes && (
                          <div className="text-slate-500 truncate">{p.notes}</div>
                        )}
                      </td>
                      <td className="py-2.5 px-4 whitespace-nowrap">
                        <PaymentStatusLabel status={p.status} />
                      </td>
                      <td
                        className={`py-2.5 px-4 text-right font-mono font-semibold tabular-nums whitespace-nowrap ${
                          isDeduction ? 'text-red-700' : 'text-slate-900'
                        }`}
                      >
                        {isDeduction ? `-${formatKES(p.amount)}` : formatKES(p.amount)}
                      </td>
                      <td className="py-2.5 px-4 text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-1">
                          {p.status !== 'Verified' && (
                            <>
                              <button
                                type="button"
                                title="Verify"
                                onClick={() =>
                                  void onUpdatePayment(p, {
                                    status: 'Verified',
                                    mpesaCode: p.mpesaCode,
                                    notes: p.notes,
                                  })
                                }
                                className="p-1.5 text-emerald-700 hover:bg-emerald-50 rounded cursor-pointer"
                              >
                                <Check className="w-3.5 h-3.5" />
                              </button>
                              {p.status !== 'Flagged' && (
                                <button
                                  type="button"
                                  title="Flag discrepancy"
                                  onClick={() =>
                                    void onUpdatePayment(p, {
                                      status: 'Flagged',
                                      mpesaCode: p.mpesaCode,
                                      notes: p.notes,
                                    })
                                  }
                                  className="p-1.5 text-amber-700 hover:bg-amber-50 rounded cursor-pointer"
                                >
                                  <Flag className="w-3.5 h-3.5" />
                                </button>
                              )}
                              <button
                                type="button"
                                title="Edit receipt / notes"
                                onClick={() => openEdit(p)}
                                className="p-1.5 text-slate-600 hover:bg-slate-100 rounded cursor-pointer"
                              >
                                <Pencil className="w-3.5 h-3.5" />
                              </button>
                            </>
                          )}
                          {confirmDeleteId === p.id ? (
                            <div className="inline-flex items-center gap-1 ml-1">
                              <button
                                type="button"
                                onClick={() => {
                                  void onDeletePayment(p.id);
                                  setConfirmDeleteId(null);
                                }}
                                className="px-2 py-1 text-xs font-medium text-white bg-red-600 hover:bg-red-700 rounded cursor-pointer"
                              >
                                Delete
                              </button>
                              <button
                                type="button"
                                onClick={() => setConfirmDeleteId(null)}
                                className="px-2 py-1 text-xs text-slate-600 hover:bg-slate-100 rounded cursor-pointer"
                              >
                                Cancel
                              </button>
                            </div>
                          ) : (
                            <button
                              type="button"
                              title="Remove entry"
                              onClick={() => setConfirmDeleteId(p.id)}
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
        )}
      </div>

      {/* Reconcile / Edit Pending or Flagged Modal */}
      {editingPayment && (
        <div className="fixed inset-0 z-50 bg-slate-950/50 flex items-center justify-center p-4">
          <form
            onSubmit={(e) => void handleSaveEdit(e)}
            className="bg-white border border-slate-200 rounded-xl w-full max-w-md p-6 space-y-4"
          >
            <div className="flex items-center justify-between pb-3 border-b border-slate-100">
              <div>
                <h3 className="text-base font-semibold text-slate-900">
                  Reconcile Payment Entry
                </h3>
                <p className="text-xs text-slate-500 font-mono">
                  {editingPayment.plateNumber} · {formatKES(editingPayment.amount)}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setEditingPayment(null)}
                className="p-1 text-slate-400 hover:text-slate-700 rounded cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1.5">
                Status
              </label>
              <select
                value={editStatus}
                onChange={(e) => setEditStatus(e.target.value as PaymentStatus)}
                className="w-full h-10 px-3 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-600"
              >
                {PAYMENT_STATUSES.map((s) => (
                  <option key={s} value={s}>
                    {s}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1.5">
                M-Pesa Receipt Code
              </label>
              <input
                type="text"
                maxLength={20}
                value={editCode}
                onChange={(e) => setEditCode(sanitizeMpesaCode(e.target.value))}
                className="w-full h-10 px-3 text-sm font-mono uppercase bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-600"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1.5">
                Reconciliation Notes
              </label>
              <textarea
                rows={3}
                maxLength={160}
                value={editNotes}
                onChange={(e) => setEditNotes(e.target.value)}
                className="w-full p-3 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-600"
              />
            </div>

            <div className="flex items-center justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setEditingPayment(null)}
                className="px-4 py-2 text-xs font-medium text-slate-700 hover:bg-slate-100 rounded-lg cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={savingEdit}
                className="px-4 py-2 text-xs font-semibold text-white bg-emerald-700 hover:bg-emerald-800 disabled:opacity-60 rounded-lg cursor-pointer"
              >
                {savingEdit ? 'Saving...' : 'Save Changes'}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
