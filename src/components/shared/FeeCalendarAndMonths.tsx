import { useMemo, useState } from 'react';
import {
  Calendar as CalendarIcon,
  Check,
  ChevronLeft,
  ChevronRight,
  Edit3,
  Wallet,
} from 'lucide-react';
import {
  currentIstMonth,
  formatBillingPeriodLabel,
  formatInr,
  formatIstDate,
  inferBillingMonth,
  shiftYearMonth,
  todayIstDate,
} from '../../shared/coachflowRules.ts';
import type { FeeStatus, FeeType, PaymentMethod } from '../../shared/types.ts';
import { StatusLabel } from './StatusLabel.tsx';

export interface CalendarFeeItem {
  id: string;
  studentName?: string;
  studentCode?: string;
  batchName?: string | null;
  billingMonth?: string;
  billingPeriod: string;
  feeType: FeeType;
  totalAmount: number;
  amountPaid: number;
  remainingBalance: number;
  dueDate: string;
  status: FeeStatus;
  notes?: string | null;
  payments: Array<{
    id: string;
    amount: number;
    paymentDate: string;
    paymentMethod: PaymentMethod;
    referenceNote: string | null;
  }>;
}

export function SeparateMonthsBar({
  fees,
  selectedMonth,
  onSelectMonth,
}: {
  fees: CalendarFeeItem[];
  selectedMonth: string; // 'ALL' or 'YYYY-MM'
  onSelectMonth: (month: string) => void;
}) {
  const availableMonths = useMemo(() => {
    const set = new Set<string>([currentIstMonth()]);
    for (const f of fees) {
      set.add(f.billingMonth || inferBillingMonth(f.billingPeriod, f.dueDate));
    }
    return Array.from(set).sort((a, b) => b.localeCompare(a));
  }, [fees]);

  const scopedFees = useMemo(() => {
    if (selectedMonth === 'ALL') return fees;
    return fees.filter(
      (f) => (f.billingMonth || inferBillingMonth(f.billingPeriod, f.dueDate)) === selectedMonth,
    );
  }, [fees, selectedMonth]);

  const totals = useMemo(() => {
    let billed = 0;
    let paid = 0;
    let pending = 0;
    let overdue = 0;
    for (const f of scopedFees) {
      billed += f.totalAmount;
      paid += f.amountPaid;
      if (f.remainingBalance > 0) {
        if (f.status === 'OVERDUE') overdue += f.remainingBalance;
        else pending += f.remainingBalance;
      }
    }
    return { billed, paid, pending, overdue };
  }, [scopedFees]);

  return (
    <section className="rounded-xl border border-slate-200 bg-white p-4 space-y-4 dark:border-[#182820] dark:bg-[#070B09] sm:p-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h3 className="text-sm font-semibold text-slate-950 dark:text-white">
            Separate Months View
          </h3>
          <p className="text-xs text-slate-500 dark:text-zinc-400">
            Select a specific month to inspect invoices and monthly collection totals.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <label
            htmlFor="fee-month-jump"
            className="text-xs font-medium text-slate-600 dark:text-zinc-400 whitespace-nowrap"
          >
            Jump to Month:
          </label>
          <input
            id="fee-month-jump"
            type="month"
            value={selectedMonth === 'ALL' ? '' : selectedMonth}
            onChange={(e) => onSelectMonth(e.target.value || 'ALL')}
            className="min-h-[38px] rounded-lg border border-slate-300 bg-white px-2.5 py-1 text-xs font-mono text-slate-950 focus:border-indigo-600 focus:outline-none dark:border-zinc-700 dark:bg-[#000000] dark:text-white dark:focus:border-[#00E599]"
          />
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-1.5">
        <button
          type="button"
          onClick={() => onSelectMonth('ALL')}
          className={`min-h-[36px] rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap ${
            selectedMonth === 'ALL'
              ? 'bg-slate-950 text-white dark:bg-[#00E599] dark:text-black'
              : 'border border-slate-200 bg-slate-50 text-slate-700 hover:bg-slate-100 dark:border-zinc-800 dark:bg-[#000000] dark:text-zinc-300 dark:hover:border-zinc-700'
          }`}
        >
          All Months ({fees.length})
        </button>
        {availableMonths.map((m) => {
          const count = fees.filter(
            (f) => (f.billingMonth || inferBillingMonth(f.billingPeriod, f.dueDate)) === m,
          ).length;
          const active = selectedMonth === m;
          return (
            <button
              key={m}
              type="button"
              onClick={() => onSelectMonth(m)}
              className={`min-h-[36px] rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap ${
                active
                  ? 'bg-indigo-600 text-white dark:bg-[#00E599] dark:text-black'
                  : 'border border-slate-200 bg-white text-slate-700 hover:bg-slate-50 dark:border-zinc-800 dark:bg-[#000000] dark:text-zinc-300 dark:hover:border-[#00E599]/40'
              }`}
            >
              {formatBillingPeriodLabel(m)} ({count})
            </button>
          );
        })}
      </div>

      <div className="grid grid-cols-2 gap-3 border-t border-slate-100 pt-3.5 dark:border-zinc-800 sm:grid-cols-4">
        <div>
          <p className="text-[11px] font-medium text-slate-500 dark:text-zinc-400">
            {selectedMonth === 'ALL' ? 'Total Billed' : `${formatBillingPeriodLabel(selectedMonth)} Billed`}
          </p>
          <p className="mt-0.5 font-mono text-base font-bold text-slate-950 dark:text-white tabular-nums">
            {formatInr(totals.billed)}
          </p>
        </div>
        <div>
          <p className="text-[11px] font-medium text-slate-500 dark:text-zinc-400">Collected</p>
          <p className="mt-0.5 font-mono text-base font-bold text-emerald-700 dark:text-[#00E599] tabular-nums">
            {formatInr(totals.paid)}
          </p>
        </div>
        <div>
          <p className="text-[11px] font-medium text-slate-500 dark:text-zinc-400">Pending Due</p>
          <p className="mt-0.5 font-mono text-base font-bold text-amber-700 dark:text-amber-300 tabular-nums">
            {formatInr(totals.pending)}
          </p>
        </div>
        <div>
          <p className="text-[11px] font-medium text-slate-500 dark:text-zinc-400">Overdue</p>
          <p className="mt-0.5 font-mono text-base font-bold text-red-700 dark:text-rose-400 tabular-nums">
            {formatInr(totals.overdue)}
          </p>
        </div>
      </div>
    </section>
  );
}

export function FeeCalendarView<T extends CalendarFeeItem>({
  fees,
  showStudentName = true,
  onRecordPayment,
  onEditFee,
  onMarkPaid,
}: {
  fees: T[];
  showStudentName?: boolean;
  onRecordPayment?: (fee: T) => void;
  onEditFee?: (fee: T) => void;
  onMarkPaid?: (fee: T) => void;
}) {
  const today = todayIstDate();
  const [calendarMonth, setCalendarMonth] = useState(currentIstMonth());
  const [selectedDate, setSelectedDate] = useState(today);

  const year = Number(calendarMonth.slice(0, 4));
  const monthIndex = Number(calendarMonth.slice(5, 7)) - 1;
  const firstWeekday = new Date(Date.UTC(year, monthIndex, 1)).getUTCDay();
  const daysInMonth = new Date(Date.UTC(year, monthIndex + 1, 0)).getUTCDate();

  const dueByDate = useMemo(() => {
    const map = new Map<string, T[]>();
    for (const f of fees) {
      const list = map.get(f.dueDate) ?? [];
      list.push(f);
      map.set(f.dueDate, list);
    }
    return map;
  }, [fees]);

  const paymentsByDate = useMemo(() => {
    const map = new Map<
      string,
      Array<{
        paymentId: string;
        feeId: string;
        studentName?: string;
        billingPeriod: string;
        amount: number;
        method: PaymentMethod;
      }>
    >();
    for (const f of fees) {
      for (const p of f.payments) {
        const dKey = String(p.paymentDate).slice(0, 10);
        const list = map.get(dKey) ?? [];
        list.push({
          paymentId: p.id,
          feeId: f.id,
          studentName: f.studentName,
          billingPeriod: f.billingPeriod,
          amount: p.amount,
          method: p.paymentMethod,
        });
        map.set(dKey, list);
      }
    }
    return map;
  }, [fees]);

  const cells: Array<{ date: string | null; dayNum: number | null }> = [];
  for (let i = 0; i < firstWeekday; i++) {
    cells.push({ date: null, dayNum: null });
  }
  for (let d = 1; d <= daysInMonth; d++) {
    const iso = `${calendarMonth}-${String(d).padStart(2, '0')}`;
    cells.push({ date: iso, dayNum: d });
  }
  while (cells.length % 7 !== 0) {
    cells.push({ date: null, dayNum: null });
  }

  const monthDueFees = fees.filter((f) => f.dueDate.startsWith(calendarMonth));
  const monthPaymentsTotal = Array.from(paymentsByDate.entries())
    .filter(([date]) => date.startsWith(calendarMonth))
    .reduce((acc, [, list]) => acc + list.reduce((s, p) => s + p.amount, 0), 0);

  const selectedDayDue = dueByDate.get(selectedDate) ?? [];
  const selectedDayPayments = paymentsByDate.get(selectedDate) ?? [];

  return (
    <div className="space-y-5">
      {/* Calendar Header & Month Switcher */}
      <section className="rounded-xl border border-slate-200 bg-white p-4 dark:border-[#182820] dark:bg-[#070B09] sm:p-5">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 pb-4 dark:border-zinc-800">
          <div className="flex items-center gap-2.5">
            <CalendarIcon className="h-5 w-5 text-indigo-600 dark:text-[#00E599]" />
            <div>
              <h3 className="text-base font-bold text-slate-950 dark:text-white">
                {formatBillingPeriodLabel(calendarMonth)} Fee Calendar
              </h3>
              <p className="font-mono text-xs text-slate-500 dark:text-zinc-400 tabular-nums">
                {monthDueFees.length} due date(s) · {formatInr(monthPaymentsTotal)} collected this month
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => setCalendarMonth((m) => shiftYearMonth(m, -1))}
              aria-label="Previous calendar month"
              className="flex h-10 w-10 items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-700 hover:bg-slate-50 dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-200 dark:hover:border-[#00E599]/50"
            >
              <ChevronLeft className="h-4 w-4" />
            </button>
            <input
              type="month"
              aria-label="Choose calendar month"
              value={calendarMonth}
              onChange={(e) => {
                if (e.target.value) setCalendarMonth(e.target.value);
              }}
              className="min-h-[40px] rounded-lg border border-slate-300 bg-white px-2.5 py-1 font-mono text-xs text-slate-950 focus:border-indigo-600 focus:outline-none dark:border-zinc-700 dark:bg-[#000000] dark:text-white dark:focus:border-[#00E599]"
            />
            <button
              type="button"
              onClick={() => setCalendarMonth((m) => shiftYearMonth(m, 1))}
              aria-label="Next calendar month"
              className="flex h-10 w-10 items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-700 hover:bg-slate-50 dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-200 dark:hover:border-[#00E599]/50"
            >
              <ChevronRight className="h-4 w-4" />
            </button>
            <button
              type="button"
              onClick={() => {
                setCalendarMonth(currentIstMonth());
                setSelectedDate(today);
              }}
              className="min-h-[40px] rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 dark:border-zinc-700 dark:bg-zinc-900 dark:text-[#00E599]"
            >
              Today
            </button>
          </div>
        </div>

        {/* Legend */}
        <div className="mt-3 flex flex-wrap items-center gap-4 text-[11px] text-slate-600 dark:text-zinc-400">
          <span className="inline-flex items-center gap-1.5">
            <span className="h-2.5 w-2.5 rounded-sm bg-rose-500" /> Overdue Due Date
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="h-2.5 w-2.5 rounded-sm bg-amber-500" /> Pending / Partial Due
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="h-2.5 w-2.5 rounded-sm bg-emerald-500 dark:bg-[#00E599]" /> Paid Due Date / Payment Received
          </span>
        </div>

        {/* Calendar Grid */}
        <div className="mt-4 overflow-x-auto">
          <div className="min-w-[540px]">
            <div className="grid grid-cols-7 gap-1 text-center text-[11px] font-semibold uppercase tracking-wider text-slate-500 dark:text-zinc-400">
              {['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].map((d) => (
                <div key={d} className="py-2">
                  {d}
                </div>
              ))}
            </div>

            <div className="grid grid-cols-7 gap-1.5">
              {cells.map((cell, idx) => {
                if (!cell.date || !cell.dayNum) {
                  return (
                    <div
                      key={`empty-${idx}`}
                      className="min-h-[78px] rounded-lg bg-slate-50/50 dark:bg-[#050606]"
                    />
                  );
                }
                const dayDue = dueByDate.get(cell.date) ?? [];
                const dayPays = paymentsByDate.get(cell.date) ?? [];
                const isToday = cell.date === today;
                const isSelected = cell.date === selectedDate;
                const overdueCount = dayDue.filter((d) => d.status === 'OVERDUE').length;
                const pendingCount = dayDue.filter(
                  (d) => d.status === 'PENDING' || d.status === 'PARTIALLY_PAID',
                ).length;
                const paidDueCount = dayDue.filter((d) => d.status === 'PAID').length;
                const paidDaySum = dayPays.reduce((sum, p) => sum + p.amount, 0);

                return (
                  <button
                    key={cell.date}
                    type="button"
                    onClick={() => setSelectedDate(cell.date!)}
                    className={`min-h-[78px] rounded-lg border p-2 text-left transition-all flex flex-col justify-between ${
                      isSelected
                        ? 'border-indigo-600 bg-indigo-50/70 ring-1 ring-indigo-600/30 dark:border-[#00E599] dark:bg-[#00E599]/10 dark:ring-[#00E599]/40'
                        : isToday
                          ? 'border-slate-400 bg-slate-50 dark:border-zinc-600 dark:bg-zinc-900/60'
                          : 'border-slate-200 bg-white hover:border-slate-300 dark:border-zinc-800 dark:bg-[#000000] dark:hover:border-zinc-700'
                    }`}
                  >
                    <div className="flex items-center justify-between">
                      <span
                        className={`font-mono text-xs font-semibold tabular-nums ${
                          isSelected || isToday
                            ? 'text-indigo-700 dark:text-[#00E599]'
                            : 'text-slate-700 dark:text-zinc-300'
                        }`}
                      >
                        {cell.dayNum}
                      </span>
                      {isToday && (
                        <span className="font-mono text-[10px] font-semibold text-indigo-600 dark:text-[#00E599]">
                          Today
                        </span>
                      )}
                    </div>

                    <div className="mt-1 space-y-0.5 text-[10px] font-mono tabular-nums">
                      {overdueCount > 0 && (
                        <div className="truncate rounded px-1 py-0.5 bg-rose-100 text-rose-800 dark:bg-rose-500/20 dark:text-rose-300">
                          {overdueCount} Overdue
                        </div>
                      )}
                      {pendingCount > 0 && (
                        <div className="truncate rounded px-1 py-0.5 bg-amber-100 text-amber-800 dark:bg-amber-500/20 dark:text-amber-300">
                          {pendingCount} Due
                        </div>
                      )}
                      {paidDueCount > 0 && (
                        <div className="truncate rounded px-1 py-0.5 bg-emerald-100 text-emerald-800 dark:bg-emerald-500/20 dark:text-[#00E599]">
                          {paidDueCount} Settled
                        </div>
                      )}
                      {paidDaySum > 0 && (
                        <div className="truncate rounded px-1 py-0.5 bg-cyan-50 text-cyan-800 dark:bg-[#00E599]/15 dark:text-[#00E599]">
                          +{formatInr(paidDaySum)}
                        </div>
                      )}
                    </div>
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      </section>

      {/* Selected Calendar Day Drawer */}
      <section className="rounded-xl border border-slate-200 bg-white p-5 space-y-4 dark:border-[#182820] dark:bg-[#070B09]">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-3 dark:border-zinc-800">
          <h4 className="text-sm font-bold text-slate-950 dark:text-white">
            Fee Activity for {formatIstDate(selectedDate)}
          </h4>
          <span className="font-mono text-xs text-slate-500 dark:text-zinc-400 tabular-nums">
            {selectedDayDue.length} due · {selectedDayPayments.length} payment(s)
          </span>
        </div>

        {selectedDayDue.length === 0 && selectedDayPayments.length === 0 ? (
          <p className="text-xs text-slate-500 dark:text-zinc-400">
            No fee due dates or payment transactions scheduled on {formatIstDate(selectedDate)}.
          </p>
        ) : (
          <div className="space-y-3">
            {selectedDayDue.map((f) => (
              <div
                key={`due-${f.id}`}
                className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-slate-200 bg-slate-50/70 p-3.5 dark:border-zinc-800 dark:bg-[#000000]"
              >
                <div className="space-y-1">
                  <div className="flex flex-wrap items-center gap-2">
                    {showStudentName && f.studentName && (
                      <span className="text-sm font-semibold text-slate-950 dark:text-white">
                        {f.studentName}
                      </span>
                    )}
                    <span className="text-xs font-medium text-slate-600 dark:text-zinc-300">
                      {f.billingPeriod}
                    </span>
                    <StatusLabel status={f.status} />
                  </div>
                  <p className="font-mono text-xs text-slate-500 dark:text-zinc-400 tabular-nums">
                    Total {formatInr(f.totalAmount)} · Paid {formatInr(f.amountPaid)} · Balance{' '}
                    {formatInr(f.remainingBalance)}
                    {f.batchName ? ` · ${f.batchName}` : ''}
                  </p>
                </div>

                {(onEditFee || onRecordPayment || onMarkPaid) && (
                  <div className="flex flex-wrap items-center gap-2">
                    {onEditFee && (
                      <button
                        type="button"
                        onClick={() => onEditFee(f)}
                        className="inline-flex min-h-[36px] items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-200"
                      >
                        <Edit3 className="h-3 w-3" />
                        <span>Update</span>
                      </button>
                    )}
                    {onRecordPayment && f.remainingBalance > 0 && (
                      <button
                        type="button"
                        onClick={() => onRecordPayment(f)}
                        className="inline-flex min-h-[36px] items-center gap-1 rounded-lg bg-slate-950 px-2.5 py-1 text-xs font-semibold text-white dark:bg-[#00E599] dark:text-black"
                      >
                        <Wallet className="h-3 w-3" />
                        <span>Pay</span>
                      </button>
                    )}
                    {onMarkPaid && f.remainingBalance > 0 && (
                      <button
                        type="button"
                        onClick={() => onMarkPaid(f)}
                        className="inline-flex min-h-[36px] items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-xs font-medium text-slate-700 dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-200"
                      >
                        <Check className="h-3 w-3" />
                        <span>Mark Paid</span>
                      </button>
                    )}
                  </div>
                )}
              </div>
            ))}

            {selectedDayPayments.map((p) => (
              <div
                key={`pay-${p.paymentId}`}
                className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-emerald-200/80 bg-emerald-50/50 px-3.5 py-2.5 text-xs dark:border-[#00E599]/30 dark:bg-[#00E599]/5"
              >
                <div>
                  <span className="font-semibold text-emerald-800 dark:text-[#00E599]">
                    Payment Received
                  </span>{' '}
                  {showStudentName && p.studentName ? `· ${p.studentName}` : ''} · {p.billingPeriod} ·{' '}
                  {p.method}
                </div>
                <span className="font-mono font-bold text-emerald-700 dark:text-[#00E599] tabular-nums">
                  +{formatInr(p.amount)}
                </span>
              </div>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
