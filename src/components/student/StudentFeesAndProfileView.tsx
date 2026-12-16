import { useCallback, useEffect, useState } from 'react';
import {
  AlertTriangle,
  Building2,
  CalendarDays,
  IndianRupee,
  KeyRound,
  Receipt,
  Wallet,
} from 'lucide-react';
import { useAuth } from '../../hooks/useAuth.tsx';
import { apiRequest } from '../../lib/supabase.ts';
import { validatePasswordChange } from '../../shared/authValidation.ts';
import { formatInr, formatIstDate, inferBillingMonth } from '../../shared/coachflowRules.ts';
import type { FeeStatus, FeeType, PaymentMethod } from '../../shared/types.ts';
import { FeeCalendarView, SeparateMonthsBar } from '../shared/FeeCalendarAndMonths.tsx';
import { StatusLabel } from '../shared/StatusLabel.tsx';
import { useToast } from '../shared/ToastProvider.tsx';

interface StudentFeeRecord {
  id: string;
  billingMonth?: string;
  billingPeriod: string;
  batchName: string | null;
  feeType: FeeType;
  totalAmount: number;
  amountPaid: number;
  remainingBalance: number;
  dueDate: string;
  status: FeeStatus;
  payments: Array<{
    id: string;
    amount: number;
    paymentDate: string;
    paymentMethod: PaymentMethod;
    referenceNote: string | null;
  }>;
}

interface StudentFeeReminder {
  feeId: string;
  billingPeriod: string;
  remainingBalance: number;
  dueDate: string;
  urgency: 'OVERDUE' | 'DUE_SOON';
}

interface StudentProfileResponse {
  student: {
    id: string;
    studentCode: string;
    fullName: string;
    phone: string;
    parentName: string;
    parentPhone: string;
    email: string | null;
    schoolName: string | null;
    classGrade: string | null;
    admissionDate: string;
    activeBatches: Array<{
      id: string;
      name: string;
      courseOrClass: string;
      timing: string;
    }>;
    institute: {
      id: string;
      name: string;
      slug: string;
      timezone: string;
      phone?: string | null;
      email?: string | null;
      address?: string | null;
    };
  };
}

export function StudentFeesView() {
  const { accessToken } = useAuth();
  const [records, setRecords] = useState<StudentFeeRecord[]>([]);
  const [reminders, setReminders] = useState<StudentFeeReminder[]>([]);
  const [selectedMonth, setSelectedMonth] = useState<string>('ALL');
  const [viewMode, setViewMode] = useState<'LIST' | 'CALENDAR'>('LIST');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const loadFees = useCallback(async () => {
    setLoading(true);
    setError(null);
    const res = await apiRequest<{
      records: StudentFeeRecord[];
      reminders: StudentFeeReminder[];
    }>('/api/student/fees', { accessToken });

    if (!res.ok || !res.data) {
      setError(res.error ?? 'Failed to load fee statement.');
    } else {
      setRecords(res.data.records);
      setReminders(res.data.reminders);
    }
    setLoading(false);
  }, [accessToken]);

  useEffect(() => {
    void loadFees();
  }, [loadFees]);

  const totalBilled = records.reduce((s, r) => s + r.totalAmount, 0);
  const totalPaid = records.reduce((s, r) => s + r.amountPaid, 0);
  const totalBalance = records.reduce((s, r) => s + r.remainingBalance, 0);

  if (loading) {
    return (
      <div className="rounded-xl border border-slate-200 bg-white p-6 text-sm text-slate-500 dark:border-[#182820] dark:bg-[#070B09] dark:text-zinc-400">
        Loading fee records...
      </div>
    );
  }

  if (error) {
    return (
      <div className="rounded-xl border border-red-200 bg-red-50 p-6 text-sm text-red-800 dark:border-red-500/40 dark:bg-red-950/30 dark:text-red-200">
        {error}
      </div>
    );
  }

  const visibleRecords =
    selectedMonth === 'ALL'
      ? records
      : records.filter(
          (r) => (r.billingMonth || inferBillingMonth(r.billingPeriod, r.dueDate)) === selectedMonth,
        );

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="text-xl font-bold text-slate-950 dark:text-white">
            Monthly Cycles &amp; Fee History
          </h2>
          <p className="mt-0.5 text-sm text-slate-600 dark:text-zinc-400">
            Read-only fee ledger synced directly with institute owner records. Contact the institute
            desk for receipts or payment updates.
          </p>
        </div>

        <div className="flex items-center gap-1 rounded-xl bg-slate-100 p-1 dark:bg-[#070B09] dark:border dark:border-zinc-800">
          <button
            type="button"
            onClick={() => setViewMode('LIST')}
            className={`inline-flex min-h-[38px] items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap ${
              viewMode === 'LIST'
                ? 'bg-white text-slate-950 shadow-sm dark:bg-[#00E599] dark:text-black'
                : 'text-slate-600 hover:text-slate-950 dark:text-zinc-400 dark:hover:text-white'
            }`}
          >
            <Wallet className="h-3.5 w-3.5" />
            <span>Separate Months</span>
          </button>
          <button
            type="button"
            onClick={() => setViewMode('CALENDAR')}
            className={`inline-flex min-h-[38px] items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap ${
              viewMode === 'CALENDAR'
                ? 'bg-white text-slate-950 shadow-sm dark:bg-[#00E599] dark:text-black'
                : 'text-slate-600 hover:text-slate-950 dark:text-zinc-400 dark:hover:text-white'
            }`}
          >
            <CalendarDays className="h-3.5 w-3.5" />
            <span>Fee Calendar</span>
          </button>
        </div>
      </div>

      {/* Overdue & Due Soon Reminders */}
      {reminders.length > 0 && (
        <div className="space-y-2.5">
          {reminders.map((rem) => (
            <div
              key={rem.feeId}
              role="status"
              className={`flex flex-wrap items-center justify-between gap-3 rounded-xl border px-5 py-3.5 text-sm ${
                rem.urgency === 'OVERDUE'
                  ? 'border-red-200 bg-red-50 text-red-900 dark:border-red-500/40 dark:bg-red-950/30 dark:text-red-200'
                  : 'border-amber-200 bg-amber-50 text-amber-900 dark:border-amber-500/40 dark:bg-amber-950/30 dark:text-amber-200'
              }`}
            >
              <div className="flex items-center gap-2.5">
                <AlertTriangle className="h-4 w-4 shrink-0" />
                <span>
                  <span className="font-semibold">
                    {rem.urgency === 'OVERDUE' ? 'Overdue Fee:' : 'Payment Due Soon:'}
                  </span>{' '}
                  {rem.billingPeriod} · Due{' '}
                  <span className="font-mono tabular-nums">{formatIstDate(rem.dueDate)}</span>
                </span>
              </div>
              <span className="font-mono font-bold tabular-nums">
                {formatInr(rem.remainingBalance)} remaining
              </span>
            </div>
          ))}
        </div>
      )}

      {/* Summary Cards */}
      <section className="grid grid-cols-1 gap-4 sm:grid-cols-3">
        <div className="rounded-xl border border-slate-200 bg-white p-5 dark:border-[#182820] dark:bg-[#070B09]">
          <p className="text-xs font-medium text-slate-500 dark:text-zinc-400">Total Billed</p>
          <p className="mt-2 font-mono text-2xl font-bold text-slate-950 dark:text-white tabular-nums">
            {formatInr(totalBilled)}
          </p>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white p-5 dark:border-[#182820] dark:bg-[#070B09]">
          <p className="text-xs font-medium text-slate-500 dark:text-zinc-400">Total Paid</p>
          <p className="mt-2 font-mono text-2xl font-bold text-emerald-700 dark:text-[#00E599] tabular-nums">
            {formatInr(totalPaid)}
          </p>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white p-5 dark:border-[#182820] dark:bg-[#070B09]">
          <p className="text-xs font-medium text-slate-500 dark:text-zinc-400">Pending Balance</p>
          <p
            className={`mt-2 font-mono text-2xl font-bold tabular-nums ${
              totalBalance > 0
                ? 'text-amber-700 dark:text-amber-300'
                : 'text-emerald-700 dark:text-[#00E599]'
            }`}
          >
            {formatInr(totalBalance)}
          </p>
        </div>
      </section>

      {viewMode === 'CALENDAR' ? (
        <FeeCalendarView fees={records} showStudentName={false} />
      ) : (
        <>
          <SeparateMonthsBar
            fees={records}
            selectedMonth={selectedMonth}
            onSelectMonth={setSelectedMonth}
          />

          {/* Itemized Fee Records & Payments */}
          {visibleRecords.length === 0 ? (
            <div className="flex flex-col items-center justify-center rounded-xl border border-slate-200 bg-white px-6 py-12 text-center dark:border-[#182820] dark:bg-[#070B09]">
              <IndianRupee className="h-8 w-8 text-slate-300 dark:text-zinc-600" />
              <p className="mt-3 text-sm font-medium text-slate-700 dark:text-zinc-200">
                No fee records for this selection
              </p>
              <p className="mt-1 text-xs text-slate-500 dark:text-zinc-400">
                Fee invoices assigned by your institute owner will appear here.
              </p>
            </div>
          ) : (
            <div className="space-y-4">
              {visibleRecords.map((fee) => (
                <article
                  key={fee.id}
                  className="overflow-hidden rounded-xl border border-slate-200 bg-white dark:border-[#182820] dark:bg-[#070B09]"
                >
                  <div className="flex flex-wrap items-center justify-between gap-4 border-b border-slate-100 px-5 py-4 dark:border-zinc-800 sm:px-6">
                    <div>
                      <div className="flex flex-wrap items-center gap-2">
                        <h3 className="text-base font-semibold text-slate-950 dark:text-white">
                          {fee.billingPeriod}
                        </h3>
                        <StatusLabel status={fee.status} />
                      </div>
                      <p className="mt-0.5 text-xs text-slate-500 dark:text-zinc-400">
                        {fee.feeType}
                        {fee.batchName ? ` · ${fee.batchName}` : ''} · Due{' '}
                        <span className="font-mono tabular-nums">{formatIstDate(fee.dueDate)}</span>
                      </p>
                    </div>

                    <div className="flex flex-wrap gap-6 text-right font-mono text-xs tabular-nums">
                      <div>
                        <p className="font-sans text-slate-500 dark:text-zinc-400">Total Fee</p>
                        <p className="mt-0.5 text-sm font-semibold text-slate-950 dark:text-white">
                          {formatInr(fee.totalAmount)}
                        </p>
                      </div>
                      <div>
                        <p className="font-sans text-slate-500 dark:text-zinc-400">Paid</p>
                        <p className="mt-0.5 text-sm font-semibold text-emerald-700 dark:text-[#00E599]">
                          {formatInr(fee.amountPaid)}
                        </p>
                      </div>
                      <div>
                        <p className="font-sans text-slate-500 dark:text-zinc-400">Balance</p>
                        <p className="mt-0.5 text-sm font-bold text-slate-950 dark:text-white">
                          {formatInr(fee.remainingBalance)}
                        </p>
                      </div>
                    </div>
                  </div>

                  <div className="bg-slate-50/70 px-5 py-3.5 dark:bg-zinc-900/50 sm:px-6">
                    <div className="flex items-center gap-1.5 text-xs font-semibold text-slate-700 dark:text-zinc-200">
                      <Receipt className="h-3.5 w-3.5 text-indigo-600 dark:text-[#00E599]" />
                      <span>Payment History ({fee.payments.length})</span>
                    </div>
                    {fee.payments.length === 0 ? (
                      <p className="mt-2 text-xs text-slate-500 dark:text-zinc-400">
                        No payments recorded yet.
                      </p>
                    ) : (
                      <div className="mt-2 overflow-x-auto">
                        <table className="w-full min-w-[440px] text-left text-xs">
                          <thead className="border-b border-slate-200 text-slate-500 dark:border-zinc-800 dark:text-zinc-400">
                            <tr>
                              <th className="py-2 pr-4">Date</th>
                              <th className="py-2 pr-4">Method</th>
                              <th className="py-2 pr-4">Reference</th>
                              <th className="py-2 text-right">Amount</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-slate-200/70 dark:divide-zinc-800/80">
                            {fee.payments.map((p) => (
                              <tr key={p.id}>
                                <td className="py-2 pr-4 font-mono text-slate-700 dark:text-zinc-300 whitespace-nowrap tabular-nums">
                                  {formatIstDate(p.paymentDate)}
                                </td>
                                <td className="py-2 pr-4 text-slate-700 dark:text-zinc-300">
                                  {p.paymentMethod}
                                </td>
                                <td className="py-2 pr-4 text-slate-500 dark:text-zinc-400">
                                  {p.referenceNote || '—'}
                                </td>
                                <td className="py-2 text-right font-mono font-semibold text-emerald-700 dark:text-[#00E599] tabular-nums">
                                  {formatInr(p.amount)}
                                </td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    )}
                  </div>
                </article>
              ))}
            </div>
          )}
        </>
      )}
    </div>
  );
}

export function StudentProfileView() {
  const { accessToken, changePassword } = useAuth();
  const { showToast } = useToast();
  const [profile, setProfile] = useState<StudentProfileResponse['student'] | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [savingPw, setSavingPw] = useState(false);
  const [pwFeedback, setPwFeedback] = useState<{ type: 'error' | 'success'; text: string } | null>(
    null,
  );

  const loadProfile = useCallback(async () => {
    setLoading(true);
    setError(null);
    const res = await apiRequest<StudentProfileResponse>('/api/student/profile', { accessToken });
    if (!res.ok || !res.data) {
      setError(res.error ?? 'Failed to load profile.');
    } else {
      setProfile(res.data.student);
    }
    setLoading(false);
  }, [accessToken]);

  useEffect(() => {
    void loadProfile();
  }, [loadProfile]);

  const handlePasswordSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setPwFeedback(null);

    if (!currentPassword) {
      setPwFeedback({ type: 'error', text: 'Current password is required.' });
      return;
    }
    const validation = validatePasswordChange(newPassword, confirmPassword);
    if (!validation.valid) {
      setPwFeedback({ type: 'error', text: validation.error ?? 'Invalid new password.' });
      return;
    }

    setSavingPw(true);
    const result = await changePassword(currentPassword, newPassword);
    setSavingPw(false);

    if (!result.ok) {
      const msg = result.error ?? 'Password update failed.';
      setPwFeedback({ type: 'error', text: msg });
      showToast({ type: 'error', title: 'Password update failed', message: msg });
      return;
    }

    setCurrentPassword('');
    setNewPassword('');
    setConfirmPassword('');
    setPwFeedback({ type: 'success', text: 'Your password has been updated securely.' });
    showToast({
      type: 'success',
      title: 'Password updated',
      message: 'Your Work Flow student password has been changed securely.',
    });
  };

  if (loading) {
    return (
      <div className="rounded-xl border border-slate-200 bg-white p-6 text-sm text-slate-500 dark:border-[#182820] dark:bg-[#070B09] dark:text-zinc-400">
        Loading student profile...
      </div>
    );
  }

  if (error || !profile) {
    return (
      <div className="rounded-xl border border-red-200 bg-red-50 p-6 text-sm text-red-800 dark:border-red-500/40 dark:bg-red-950/30 dark:text-red-200">
        {error ?? 'Student profile not found.'}
      </div>
    );
  }

  return (
    <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
      {/* Profile Details */}
      <section className="space-y-6 rounded-xl border border-slate-200 bg-white p-5 dark:border-[#182820] dark:bg-[#070B09] sm:p-6 lg:col-span-2">
        <div className="border-b border-slate-100 pb-4 dark:border-zinc-800">
          <h2 className="text-lg font-bold text-slate-950 dark:text-white">Student Profile</h2>
          <p className="mt-0.5 text-xs text-slate-500 dark:text-zinc-400">
            Student enrollment, school, and guardian details managed by {profile.institute.name}.
          </p>
        </div>

        <dl className="grid grid-cols-1 gap-5 sm:grid-cols-2">
          <div>
            <dt className="text-xs font-medium text-slate-500 dark:text-zinc-400">Full Name</dt>
            <dd className="mt-1 text-sm font-semibold text-slate-950 dark:text-white">
              {profile.fullName}
            </dd>
          </div>
          <div>
            <dt className="text-xs font-medium text-slate-500 dark:text-zinc-400">Student ID</dt>
            <dd className="mt-1 font-mono text-sm font-semibold text-indigo-600 dark:text-[#00E599] tabular-nums">
              {profile.studentCode}
            </dd>
          </div>
          <div>
            <dt className="text-xs font-medium text-slate-500 dark:text-zinc-400">School</dt>
            <dd className="mt-1 text-sm text-slate-950 dark:text-white">
              {profile.schoolName || 'Not provided'}
            </dd>
          </div>
          <div>
            <dt className="text-xs font-medium text-slate-500 dark:text-zinc-400">Class / Grade</dt>
            <dd className="mt-1 text-sm text-slate-950 dark:text-white">
              {profile.classGrade || 'Not provided'}
            </dd>
          </div>
          <div>
            <dt className="text-xs font-medium text-slate-500 dark:text-zinc-400">Student Phone</dt>
            <dd className="mt-1 font-mono text-sm text-slate-950 dark:text-white tabular-nums">
              {profile.phone}
            </dd>
          </div>
          <div>
            <dt className="text-xs font-medium text-slate-500 dark:text-zinc-400">Email</dt>
            <dd className="mt-1 text-sm text-slate-950 dark:text-white">
              {profile.email || 'Not provided'}
            </dd>
          </div>
          <div>
            <dt className="text-xs font-medium text-slate-500 dark:text-zinc-400">
              Parent / Guardian Name
            </dt>
            <dd className="mt-1 text-sm font-medium text-slate-950 dark:text-white">
              {profile.parentName}
            </dd>
          </div>
          <div>
            <dt className="text-xs font-medium text-slate-500 dark:text-zinc-400">
              Parent / Guardian Phone
            </dt>
            <dd className="mt-1 font-mono text-sm text-slate-950 dark:text-white tabular-nums">
              {profile.parentPhone}
            </dd>
          </div>
          <div>
            <dt className="text-xs font-medium text-slate-500 dark:text-zinc-400">Admission Date</dt>
            <dd className="mt-1 font-mono text-sm text-slate-950 dark:text-white tabular-nums">
              {formatIstDate(profile.admissionDate)}
            </dd>
          </div>
          <div>
            <dt className="text-xs font-medium text-slate-500 dark:text-zinc-400">
              Enrolled Batch(es)
            </dt>
            <dd className="mt-1 text-sm text-slate-950 dark:text-white">
              {profile.activeBatches.length > 0
                ? profile.activeBatches
                    .map((b) => `${b.name} (${b.courseOrClass} · ${b.timing})`)
                    .join(', ')
                : 'Unassigned'}
            </dd>
          </div>
        </dl>

        <div className="border-t border-slate-100 pt-5 dark:border-zinc-800">
          <div className="flex items-center gap-2 text-xs font-semibold text-slate-700 dark:text-zinc-200">
            <Building2 className="h-4 w-4 text-indigo-600 dark:text-[#00E599]" />
            <span>Institute Contact</span>
          </div>
          <p className="mt-2 text-xs text-slate-600 dark:text-zinc-400">
            {profile.institute.name} · Timezone {profile.institute.timezone}
            {profile.institute.phone ? ` · ${profile.institute.phone}` : ''}
            {profile.institute.email ? ` · ${profile.institute.email}` : ''}
          </p>
        </div>
      </section>

      {/* Secure Password Update Card */}
      <section className="rounded-xl border border-slate-200 bg-white p-5 dark:border-[#182820] dark:bg-[#070B09] sm:p-6">
        <div className="flex items-center gap-2 border-b border-slate-100 pb-4 dark:border-zinc-800">
          <KeyRound className="h-4 w-4 text-indigo-600 dark:text-[#00E599]" />
          <h3 className="text-base font-semibold text-slate-950 dark:text-white">
            Change Password
          </h3>
        </div>

        <form onSubmit={handlePasswordSubmit} className="mt-4 space-y-4">
          <div>
            <label
              htmlFor="sp-curr-pw"
              className="block text-xs font-medium text-slate-700 dark:text-zinc-300"
            >
              Current Password
            </label>
            <input
              id="sp-curr-pw"
              type="password"
              value={currentPassword}
              onChange={(e) => setCurrentPassword(e.target.value)}
              autoComplete="current-password"
              className="mt-1 min-h-[42px] w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-950 dark:border-zinc-700 dark:bg-zinc-900 dark:text-white"
            />
          </div>
          <div>
            <label
              htmlFor="sp-new-pw"
              className="block text-xs font-medium text-slate-700 dark:text-zinc-300"
            >
              New Password
            </label>
            <input
              id="sp-new-pw"
              type="password"
              value={newPassword}
              onChange={(e) => setNewPassword(e.target.value)}
              autoComplete="new-password"
              className="mt-1 min-h-[42px] w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-950 dark:border-zinc-700 dark:bg-zinc-900 dark:text-white"
            />
          </div>
          <div>
            <label
              htmlFor="sp-conf-pw"
              className="block text-xs font-medium text-slate-700 dark:text-zinc-300"
            >
              Confirm New Password
            </label>
            <input
              id="sp-conf-pw"
              type="password"
              value={confirmPassword}
              onChange={(e) => setConfirmPassword(e.target.value)}
              autoComplete="new-password"
              className="mt-1 min-h-[42px] w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-950 dark:border-zinc-700 dark:bg-zinc-900 dark:text-white"
            />
          </div>

          {pwFeedback && (
            <div
              role="alert"
              className={`rounded-lg border px-3 py-2 text-xs ${
                pwFeedback.type === 'error'
                  ? 'border-red-200 bg-red-50 text-red-800 dark:border-red-500/40 dark:bg-red-950/30 dark:text-red-200'
                  : 'border-emerald-200 bg-emerald-50 text-emerald-800 dark:border-[#00E599]/40 dark:bg-[#00E599]/10 dark:text-[#00E599]'
              }`}
            >
              {pwFeedback.text}
            </div>
          )}

          <button
            type="submit"
            disabled={savingPw}
            className="min-h-[44px] w-full rounded-lg bg-slate-950 px-4 py-2.5 text-xs font-semibold text-white hover:bg-slate-800 disabled:opacity-60 dark:bg-[#00E599] dark:text-black dark:hover:bg-[#1FF5AD]"
          >
            {savingPw ? 'Updating Password...' : 'Update Password'}
          </button>
        </form>
      </section>
    </div>
  );
}
