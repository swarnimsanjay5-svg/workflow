import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  ArrowRight,
  Bell,
  CalendarClock,
  CheckCircle2,
  ExternalLink,
  FileSpreadsheet,
  IndianRupee,
  ShieldCheck,
} from 'lucide-react';
import { useAuth } from '../../hooks/useAuth.tsx';
import { apiRequest } from '../../lib/supabase.ts';
import {
  formatInr,
  formatIstDate,
  formatIstDateTime,
  formatTime12h,
  todayIstDate,
} from '../../shared/coachflowRules.ts';
import type { ClassStatus, TestStatus } from '../../shared/types.ts';
import { StatusLabel } from '../shared/StatusLabel.tsx';

interface StudentDashboardData {
  student: {
    id: string;
    studentCode: string;
    fullName: string;
    activeBatches: Array<{
      id: string;
      name: string;
      courseOrClass: string;
      timing: string;
    }>;
  };
  attendance: {
    totalEligibleClasses: number;
    presentClasses: number;
    absentClasses: number;
    percentage: number;
  };
  pendingFeeAmount: number;
  upcomingClasses: Array<{
    id: string;
    subject: string;
    topic: string;
    classDate: string;
    startTime: string;
    endTime: string;
    meetLink: string | null;
    status: ClassStatus;
    batchName: string;
    teacherName: string;
  }>;
  upcomingTests: Array<{
    id: string;
    title: string;
    subject: string;
    testDate: string;
    startTime: string;
    maxMarks: number;
    syllabus: string | null;
    instructions: string | null;
    status: TestStatus;
    batchName: string;
  }>;
  latestResults: Array<{
    testId: string;
    title: string;
    subject: string;
    testDate: string;
    marksObtained: number;
    maxMarks: number;
    percentage: number;
  }>;
  notifications: Array<{
    id: string;
    title: string;
    message: string;
    type: string;
    isRead: boolean;
    createdAt: string;
  }>;
}

interface StudentClassRow {
  id: string;
  batchId: string;
  batchName: string;
  teacherName: string;
  subject: string;
  classDate: string;
  startTime: string;
  endTime: string;
  topic: string;
  description: string | null;
  meetLink: string | null;
  status: ClassStatus;
}

export function StudentDashboardView({
  onNavigateTab,
}: {
  onNavigateTab: (tabId: string) => void;
}) {
  const { accessToken, user } = useAuth();
  const [data, setData] = useState<StudentDashboardData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const loadDashboard = useCallback(async () => {
    setLoading(true);
    setError(null);
    const res = await apiRequest<StudentDashboardData>('/api/student/dashboard', {
      accessToken,
    });
    if (!res.ok || !res.data) {
      setError(res.error ?? 'Failed to load student dashboard.');
    } else {
      setData(res.data);
    }
    setLoading(false);
  }, [accessToken]);

  useEffect(() => {
    void loadDashboard();
  }, [loadDashboard]);

  if (loading) {
    return (
      <div className="space-y-4">
        <div className="h-28 rounded-xl border border-slate-200 bg-white dark:border-[#182820] dark:bg-[#070B09] animate-pulse" />
        <div className="grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-4">
          {Array.from({ length: 4 }).map((_, idx) => (
            <div
              key={idx}
              className="h-28 rounded-xl border border-slate-200 bg-white dark:border-[#182820] dark:bg-[#070B09] animate-pulse"
            />
          ))}
        </div>
      </div>
    );
  }

  if (error || !data) {
    return (
      <div className="rounded-xl border border-red-200 bg-red-50 p-6 text-sm text-red-800 dark:border-red-500/40 dark:bg-red-950/30 dark:text-red-200">
        {error ?? 'Unable to load student dashboard.'}
      </div>
    );
  }

  const batchSummary =
    data.student.activeBatches.length > 0
      ? data.student.activeBatches.map((b) => `${b.name} (${b.timing})`).join(' · ')
      : 'No active batch assigned';

  return (
    <div className="space-y-6">
      {/* Header Banner */}
      <section className="rounded-xl border border-slate-200 bg-white p-5 dark:border-[#182820] dark:bg-[#070B09] sm:p-6">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
          <div className="min-w-0">
            <p className="text-xs font-semibold uppercase tracking-wider text-indigo-600 dark:text-[#00E599]">
              Student Session · Read-Only Academic &amp; Fee View
            </p>
            <h2 className="mt-1 text-2xl font-bold tracking-tight text-slate-950 dark:text-white">
              Welcome, {data.student.fullName}
            </h2>
            <p className="mt-1 text-sm text-slate-600 dark:text-zinc-400">
              {user?.institute.name} · Student ID{' '}
              <span className="font-mono text-slate-900 dark:text-[#00E599] tabular-nums">
                {data.student.studentCode}
              </span>{' '}
              · {batchSummary}
            </p>
          </div>
          <div className="flex items-center gap-2 text-xs font-semibold text-emerald-700 dark:text-[#00E599] shrink-0">
            <ShieldCheck className="h-4 w-4 shrink-0" />
            <span>Personal Records Verified</span>
          </div>
        </div>
      </section>

      {/* KPI Cards */}
      <section className="grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-4">
        <button
          type="button"
          onClick={() => onNavigateTab('attendance')}
          className="min-h-[44px] rounded-xl border border-slate-200 bg-white p-4 text-left transition-all hover:border-indigo-400 dark:border-[#182820] dark:bg-[#070B09] dark:hover:border-[#00E599]/60 sm:p-5"
        >
          <p className="text-xs font-medium text-slate-500 dark:text-zinc-400">Overall Attendance</p>
          <p className="mt-2 font-mono text-2xl font-bold text-slate-950 dark:text-[#00E599] tabular-nums">
            {data.attendance.totalEligibleClasses > 0 ? `${data.attendance.percentage}%` : '—'}
          </p>
          <p className="mt-1 text-xs text-slate-500 dark:text-zinc-400 tabular-nums">
            {data.attendance.presentClasses} / {data.attendance.totalEligibleClasses} classes
          </p>
        </button>

        <button
          type="button"
          onClick={() => onNavigateTab('classes')}
          className="min-h-[44px] rounded-xl border border-slate-200 bg-white p-4 text-left transition-all hover:border-indigo-400 dark:border-[#182820] dark:bg-[#070B09] dark:hover:border-[#00E599]/60 sm:p-5"
        >
          <p className="text-xs font-medium text-slate-500 dark:text-zinc-400">Upcoming Classes</p>
          <p className="mt-2 font-mono text-2xl font-bold text-slate-950 dark:text-[#00E599] tabular-nums">
            {data.upcomingClasses.length}
          </p>
          <p className="mt-1 text-xs text-slate-500 dark:text-zinc-400">Scheduled sessions</p>
        </button>

        <button
          type="button"
          onClick={() => onNavigateTab('tests')}
          className="min-h-[44px] rounded-xl border border-slate-200 bg-white p-4 text-left transition-all hover:border-indigo-400 dark:border-[#182820] dark:bg-[#070B09] dark:hover:border-[#00E599]/60 sm:p-5"
        >
          <p className="text-xs font-medium text-slate-500 dark:text-zinc-400">Upcoming Tests</p>
          <p className="mt-2 font-mono text-2xl font-bold text-slate-950 dark:text-[#00E599] tabular-nums">
            {data.upcomingTests.length}
          </p>
          <p className="mt-1 text-xs text-slate-500 dark:text-zinc-400">Batch notices</p>
        </button>

        <button
          type="button"
          onClick={() => onNavigateTab('fees')}
          className="min-h-[44px] rounded-xl border border-slate-200 bg-white p-4 text-left transition-all hover:border-indigo-400 dark:border-[#182820] dark:bg-[#070B09] dark:hover:border-[#00E599]/60 sm:p-5"
        >
          <p className="text-xs font-medium text-slate-500 dark:text-zinc-400">Pending Fee Balance</p>
          <p
            className={`mt-2 font-mono text-xl sm:text-2xl font-bold tabular-nums ${
              data.pendingFeeAmount > 0
                ? 'text-amber-700 dark:text-amber-300'
                : 'text-emerald-700 dark:text-[#00E599]'
            }`}
          >
            {formatInr(data.pendingFeeAmount)}
          </p>
          <p className="mt-1 text-xs text-slate-500 dark:text-zinc-400">
            {data.pendingFeeAmount > 0 ? 'Check due dates' : 'All dues cleared'}
          </p>
        </button>
      </section>

      {/* Main Two-Column Grid */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        {/* Upcoming Classes */}
        <section className="rounded-xl border border-slate-200 bg-white dark:border-[#182820] dark:bg-[#070B09]">
          <div className="flex items-center justify-between border-b border-slate-100 px-5 py-4 dark:border-zinc-800 sm:px-6">
            <div className="flex items-center gap-2">
              <CalendarClock className="h-4 w-4 text-indigo-600 dark:text-[#00E599]" />
              <h3 className="text-base font-semibold text-slate-950 dark:text-white">
                Upcoming Classes
              </h3>
            </div>
            <button
              type="button"
              onClick={() => onNavigateTab('classes')}
              className="inline-flex min-h-[36px] items-center gap-1 text-xs font-semibold text-indigo-600 hover:underline dark:text-[#00E599]"
            >
              <span>Full Schedule</span>
              <ArrowRight className="h-3.5 w-3.5" />
            </button>
          </div>

          {data.upcomingClasses.length === 0 ? (
            <p className="px-6 py-10 text-center text-sm text-slate-500 dark:text-zinc-400">
              No upcoming classes scheduled right now.
            </p>
          ) : (
            <ul className="divide-y divide-slate-100 dark:divide-zinc-800/80">
              {data.upcomingClasses.map((cls) => (
                <li
                  key={cls.id}
                  className="flex flex-wrap items-center justify-between gap-3 px-5 py-4 sm:px-6"
                >
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-sm font-semibold text-slate-950 dark:text-white">
                        {cls.subject}: {cls.topic}
                      </span>
                      <StatusLabel status={cls.status} />
                    </div>
                    <p className="mt-1 text-xs text-slate-600 dark:text-zinc-400">
                      {cls.batchName} · {cls.teacherName} ·{' '}
                      <span className="font-mono tabular-nums">
                        {formatIstDate(cls.classDate)} · {formatTime12h(cls.startTime)} –{' '}
                        {formatTime12h(cls.endTime)} IST
                      </span>
                    </p>
                  </div>
                  {cls.meetLink && (
                    <a
                      href={cls.meetLink}
                      target="_blank"
                      rel="noreferrer"
                      className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg bg-slate-950 px-3.5 py-2 text-xs font-semibold text-white transition-colors hover:bg-slate-800 dark:bg-[#00E599] dark:text-black dark:hover:bg-[#1FF5AD] whitespace-nowrap"
                    >
                      <ExternalLink className="h-3.5 w-3.5" />
                      <span>Join Google Meet</span>
                    </a>
                  )}
                </li>
              ))}
            </ul>
          )}
        </section>

        {/* Upcoming Test Notices */}
        <section className="rounded-xl border border-slate-200 bg-white dark:border-[#182820] dark:bg-[#070B09]">
          <div className="flex items-center justify-between border-b border-slate-100 px-5 py-4 dark:border-zinc-800 sm:px-6">
            <div className="flex items-center gap-2">
              <FileSpreadsheet className="h-4 w-4 text-indigo-600 dark:text-[#00E599]" />
              <h3 className="text-base font-semibold text-slate-950 dark:text-white">
                Upcoming Test Notices
              </h3>
            </div>
            <button
              type="button"
              onClick={() => onNavigateTab('tests')}
              className="inline-flex min-h-[36px] items-center gap-1 text-xs font-semibold text-indigo-600 hover:underline dark:text-[#00E599]"
            >
              <span>Notices &amp; Results</span>
              <ArrowRight className="h-3.5 w-3.5" />
            </button>
          </div>

          {data.upcomingTests.length === 0 ? (
            <p className="px-6 py-10 text-center text-sm text-slate-500 dark:text-zinc-400">
              No upcoming test notices published yet.
            </p>
          ) : (
            <ul className="divide-y divide-slate-100 dark:divide-zinc-800/80">
              {data.upcomingTests.map((t) => (
                <li key={t.id} className="space-y-1.5 px-5 py-4 sm:px-6">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="text-sm font-semibold text-slate-950 dark:text-white">
                      {t.title}
                    </span>
                    <StatusLabel status={t.status} />
                  </div>
                  <p className="text-xs text-slate-600 dark:text-zinc-400">
                    {t.subject} · {t.batchName} ·{' '}
                    <span className="font-mono tabular-nums">
                      {formatIstDate(t.testDate)} at {formatTime12h(t.startTime)} IST · Max{' '}
                      {t.maxMarks} marks
                    </span>
                  </p>
                  {t.syllabus && (
                    <p className="text-xs text-slate-600 dark:text-zinc-300">
                      <span className="font-semibold text-slate-800 dark:text-white">
                        Syllabus:
                      </span>{' '}
                      {t.syllabus}
                    </p>
                  )}
                </li>
              ))}
            </ul>
          )}
        </section>

        {/* Latest Published Results */}
        <section className="rounded-xl border border-slate-200 bg-white dark:border-[#182820] dark:bg-[#070B09]">
          <div className="flex items-center justify-between border-b border-slate-100 px-5 py-4 dark:border-zinc-800 sm:px-6">
            <div className="flex items-center gap-2">
              <CheckCircle2 className="h-4 w-4 text-emerald-700 dark:text-[#00E599]" />
              <h3 className="text-base font-semibold text-slate-950 dark:text-white">
                Latest Published Results
              </h3>
            </div>
            <button
              type="button"
              onClick={() => onNavigateTab('tests')}
              className="inline-flex min-h-[36px] items-center gap-1 text-xs font-semibold text-indigo-600 hover:underline dark:text-[#00E599]"
            >
              <span>All Results</span>
              <ArrowRight className="h-3.5 w-3.5" />
            </button>
          </div>

          {data.latestResults.length === 0 ? (
            <p className="px-6 py-10 text-center text-sm text-slate-500 dark:text-zinc-400">
              No published test results available yet.
            </p>
          ) : (
            <ul className="divide-y divide-slate-100 dark:divide-zinc-800/80">
              {data.latestResults.map((r) => (
                <li
                  key={r.testId}
                  className="flex items-center justify-between gap-4 px-5 py-4 sm:px-6"
                >
                  <div className="min-w-0">
                    <p className="truncate text-sm font-semibold text-slate-950 dark:text-white">
                      {r.title}
                    </p>
                    <p className="mt-0.5 text-xs text-slate-500 dark:text-zinc-400">
                      {r.subject} ·{' '}
                      <span className="font-mono tabular-nums">{formatIstDate(r.testDate)}</span>
                    </p>
                  </div>
                  <div className="text-right shrink-0">
                    <p className="font-mono text-sm font-bold text-slate-950 dark:text-white tabular-nums">
                      {r.marksObtained} / {r.maxMarks}
                    </p>
                    <p className="font-mono text-xs font-semibold text-indigo-600 dark:text-[#00E599] tabular-nums">
                      {r.percentage}%
                    </p>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </section>

        {/* Recent Notifications */}
        <section className="rounded-xl border border-slate-200 bg-white dark:border-[#182820] dark:bg-[#070B09]">
          <div className="flex items-center justify-between border-b border-slate-100 px-5 py-4 dark:border-zinc-800 sm:px-6">
            <div className="flex items-center gap-2">
              <Bell className="h-4 w-4 text-indigo-600 dark:text-[#00E599]" />
              <h3 className="text-base font-semibold text-slate-950 dark:text-white">
                Recent Notifications
              </h3>
            </div>
            <button
              type="button"
              onClick={() => onNavigateTab('notifications')}
              className="inline-flex min-h-[36px] items-center gap-1 text-xs font-semibold text-indigo-600 hover:underline dark:text-[#00E599]"
            >
              <span>Inbox</span>
              <ArrowRight className="h-3.5 w-3.5" />
            </button>
          </div>

          {data.notifications.length === 0 ? (
            <p className="px-6 py-10 text-center text-sm text-slate-500 dark:text-zinc-400">
              No notifications yet.
            </p>
          ) : (
            <ul className="divide-y divide-slate-100 dark:divide-zinc-800/80">
              {data.notifications.map((n) => (
                <li
                  key={n.id}
                  className={`px-5 py-3.5 sm:px-6 ${
                    n.isRead
                      ? 'bg-white dark:bg-[#070B09]'
                      : 'bg-indigo-50/45 dark:bg-[#00E599]/10'
                  }`}
                >
                  <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                    <span className="font-semibold text-slate-950 dark:text-white">
                      {n.title}
                    </span>
                    <span className="font-mono text-slate-400 dark:text-zinc-500 tabular-nums">
                      {formatIstDateTime(n.createdAt)}
                    </span>
                  </div>
                  <p className="mt-1 text-xs text-slate-600 dark:text-zinc-300">{n.message}</p>
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>

      {data.pendingFeeAmount > 0 && (
        <section className="flex flex-wrap items-center justify-between gap-4 rounded-xl border border-amber-200 bg-amber-50/75 px-5 py-4 dark:border-amber-500/35 dark:bg-amber-950/25 sm:px-6">
          <div className="flex items-center gap-3">
            <IndianRupee className="h-5 w-5 text-amber-700 dark:text-amber-300 shrink-0" />
            <div>
              <p className="text-sm font-semibold text-amber-950 dark:text-amber-100">
                Outstanding Fee Balance: {formatInr(data.pendingFeeAmount)}
              </p>
              <p className="text-xs text-amber-800 dark:text-amber-200/80">
                Review installment breakdowns, due dates, and payment history in Fees &amp;
                Payments.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => onNavigateTab('fees')}
            className="min-h-[40px] rounded-lg border border-amber-300 bg-white px-3.5 py-2 text-xs font-semibold text-amber-900 hover:bg-amber-50 dark:border-amber-500/40 dark:bg-zinc-900 dark:text-amber-200 dark:hover:bg-zinc-800 whitespace-nowrap"
          >
            View Fee Statement
          </button>
        </section>
      )}
    </div>
  );
}

export function StudentClassesView() {
  const { accessToken } = useAuth();
  const [classes, setClasses] = useState<StudentClassRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [filter, setFilter] = useState<'UPCOMING' | 'ALL' | 'COMPLETED' | 'CANCELLED'>('UPCOMING');

  const loadClasses = useCallback(async () => {
    setLoading(true);
    setError(null);
    const res = await apiRequest<{ classes: StudentClassRow[] }>('/api/student/classes', {
      accessToken,
    });
    if (!res.ok || !res.data) {
      setError(res.error ?? 'Failed to load classes.');
    } else {
      setClasses(res.data.classes);
    }
    setLoading(false);
  }, [accessToken]);

  useEffect(() => {
    void loadClasses();
  }, [loadClasses]);

  const today = todayIstDate();

  const filtered = useMemo(() => {
    if (filter === 'UPCOMING') {
      return classes.filter(
        (c) => (c.status === 'SCHEDULED' || c.status === 'IN_PROGRESS') && c.classDate >= today,
      );
    }
    if (filter === 'COMPLETED') {
      return classes.filter((c) => c.status === 'COMPLETED').reverse();
    }
    if (filter === 'CANCELLED') {
      return classes.filter((c) => c.status === 'CANCELLED').reverse();
    }
    return classes;
  }, [classes, filter, today]);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="text-xl font-bold text-slate-950 dark:text-white">
            Class Schedule &amp; Live Links
          </h2>
          <p className="mt-0.5 text-sm text-slate-600 dark:text-zinc-400">
            View upcoming and past sessions for your enrolled batch with direct Google Meet access.
          </p>
        </div>

        <div className="flex flex-wrap gap-1 rounded-xl border border-slate-200 bg-white p-1 dark:border-[#182820] dark:bg-[#070B09]">
          {(
            [
              { id: 'UPCOMING', label: 'Upcoming' },
              { id: 'ALL', label: 'All' },
              { id: 'COMPLETED', label: 'Completed' },
              { id: 'CANCELLED', label: 'Cancelled' },
            ] as const
          ).map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setFilter(tab.id)}
              className={`min-h-[38px] rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap ${
                filter === tab.id
                  ? 'bg-slate-950 text-white dark:bg-[#00E599] dark:text-black'
                  : 'text-slate-600 hover:bg-slate-100 dark:text-zinc-300 dark:hover:bg-zinc-900'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>
      </div>

      {loading ? (
        <div className="rounded-xl border border-slate-200 bg-white p-6 text-sm text-slate-500 dark:border-[#182820] dark:bg-[#070B09] dark:text-zinc-400">
          Loading class schedule...
        </div>
      ) : error ? (
        <div className="rounded-xl border border-red-200 bg-red-50 p-6 text-sm text-red-800 dark:border-red-500/40 dark:bg-red-950/30 dark:text-red-200">
          {error}
        </div>
      ) : filtered.length === 0 ? (
        <div className="rounded-xl border border-slate-200 bg-white p-10 text-center text-sm text-slate-500 dark:border-[#182820] dark:bg-[#070B09] dark:text-zinc-400">
          No {filter.toLowerCase()} classes found for your batch.
        </div>
      ) : (
        <div className="space-y-3">
          {filtered.map((cls) => (
            <article
              key={cls.id}
              className="flex flex-wrap items-center justify-between gap-4 rounded-xl border border-slate-200 bg-white p-5 dark:border-[#182820] dark:bg-[#070B09]"
            >
              <div className="min-w-0 space-y-1">
                <div className="flex flex-wrap items-center gap-2">
                  <h3 className="text-base font-semibold text-slate-950 dark:text-white">
                    {cls.subject}: {cls.topic}
                  </h3>
                  <StatusLabel status={cls.status} />
                </div>
                <p className="text-xs text-slate-600 dark:text-zinc-400">
                  {cls.batchName} · Teacher: {cls.teacherName} ·{' '}
                  <span className="font-mono tabular-nums">
                    {formatIstDate(cls.classDate)} · {formatTime12h(cls.startTime)} –{' '}
                    {formatTime12h(cls.endTime)} IST
                  </span>
                </p>
                {cls.description && (
                  <p className="text-xs text-slate-500 dark:text-zinc-400">{cls.description}</p>
                )}
              </div>

              <div className="shrink-0">
                {cls.meetLink && cls.status !== 'CANCELLED' ? (
                  <a
                    href={cls.meetLink}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex min-h-[42px] items-center gap-1.5 rounded-lg bg-slate-950 px-4 py-2 text-xs font-semibold text-white hover:bg-slate-800 dark:bg-[#00E599] dark:text-black dark:hover:bg-[#1FF5AD] whitespace-nowrap"
                  >
                    <ExternalLink className="h-3.5 w-3.5" />
                    <span>Join Google Meet</span>
                  </a>
                ) : (
                  <span className="text-xs text-slate-400 dark:text-zinc-500">
                    {cls.status === 'CANCELLED' ? 'Session cancelled' : 'No Meet link added'}
                  </span>
                )}
              </div>
            </article>
          ))}
        </div>
      )}
    </div>
  );
}
