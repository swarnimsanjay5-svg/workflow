import { useCallback, useEffect, useState } from 'react';
import { RefreshCw } from 'lucide-react';
import { useAuth } from '../../hooks/useAuth.tsx';
import { apiRequest } from '../../lib/supabase.ts';
import {
  formatInr,
  formatIstDate,
  formatIstDateTime,
  formatTime12h,
} from '../../shared/coachflowRules.ts';
import { StatusLabel } from '../shared/StatusLabel.tsx';

interface DashboardPayload {
  kpis: {
    totalStudents: number;
    totalTeachers: number;
    activeBatches: number;
    todaysClassesCount: number;
    todayAttendance: { present: number; total: number; percentage: number };
    feesCollectedThisMonth: number;
    pendingFees: number;
    overdueFees: number;
    upcomingTestsCount: number;
  };
  todaysClasses: Array<{
    id: string;
    subject: string;
    topic: string;
    classDate: string;
    startTime: string;
    endTime: string;
    status: string;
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
    batchName: string;
  }>;
  recentActivities: Array<{
    id: string;
    action: string;
    entityType: string;
    actorName: string;
    reason: string | null;
    createdAt: string;
  }>;
  monthlyTrend: Array<{
    month: string;
    collected: number;
    attendancePct: number;
  }>;
}

export function OwnerDashboardView({
  onNavigateTab,
}: {
  onNavigateTab: (tab: string) => void;
}) {
  const { accessToken, user } = useAuth();
  const [data, setData] = useState<DashboardPayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const loadDashboard = useCallback(async () => {
    setLoading(true);
    setError(null);
    const res = await apiRequest<DashboardPayload>('/api/owner/dashboard', { accessToken });
    if (!res.ok || !res.data) {
      setError(res.error ?? 'Failed to load dashboard metrics.');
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
      <div className="space-y-6">
        <div className="grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-4">
          {Array.from({ length: 8 }).map((_, idx) => (
            <div
              key={idx}
              className="h-28 rounded-xl border border-slate-200 bg-white p-5 dark:border-[#182820] dark:bg-[#070B09] animate-pulse"
            />
          ))}
        </div>
      </div>
    );
  }

  if (error || !data) {
    return (
      <div className="rounded-xl border border-red-200 bg-red-50 p-6 text-sm text-red-800 dark:border-red-500/40 dark:bg-red-950/30 dark:text-red-200">
        {error ?? 'Unable to load owner dashboard.'}
      </div>
    );
  }

  const { kpis } = data;
  const maxCollected = Math.max(1, ...data.monthlyTrend.map((m) => m.collected));

  return (
    <div className="space-y-6">
      <section className="flex flex-wrap items-center justify-between gap-4 rounded-xl border border-slate-200 bg-white px-5 py-4 yagpal-card-elevated sm:px-6 sm:py-5">
        <div>
          <p className="text-xs font-semibold uppercase tracking-wider text-indigo-600 dark:text-[#00E599]">
            {user?.institute.name} · Owner Administration
          </p>
          <h2 className="mt-1 text-xl font-bold text-slate-950 dark:text-white">
            Institute Operations Overview
          </h2>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => onNavigateTab('fees')}
            className="min-h-[40px] rounded-lg bg-slate-950 px-3.5 py-2 text-xs font-semibold text-white transition-all hover:bg-slate-800 dark:bg-gradient-to-r dark:from-[#00E599] dark:to-[#10F5A8] dark:text-[#02120B] dark:shadow-[0_4px_14px_rgba(0,229,153,0.28)] whitespace-nowrap"
          >
            Monthly Cycles
          </button>
          <button
            type="button"
            onClick={() => onNavigateTab('batches')}
            className="min-h-[40px] rounded-lg border border-slate-200 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 transition-colors hover:bg-slate-50 dark:border-[#1D2D25] dark:bg-[#0B1410] dark:text-zinc-200 dark:hover:border-[#00E599]/40 whitespace-nowrap"
          >
            Manage Batches
          </button>
          <button
            type="button"
            onClick={() => onNavigateTab('reports')}
            className="min-h-[40px] rounded-lg border border-slate-200 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 transition-colors hover:bg-slate-50 dark:border-[#1D2D25] dark:bg-[#0B1410] dark:text-zinc-200 dark:hover:border-[#00E599]/40 whitespace-nowrap"
          >
            Parent Reports
          </button>
          <button
            type="button"
            onClick={() => void loadDashboard()}
            aria-label="Refresh dashboard"
            className="flex min-h-[40px] min-w-[40px] items-center justify-center rounded-lg border border-slate-200 bg-white p-2 text-slate-600 hover:bg-slate-50 dark:border-[#1D2D25] dark:bg-[#0B1410] dark:text-zinc-300 dark:hover:text-[#00E599]"
          >
            <RefreshCw className="h-4 w-4" />
          </button>
        </div>
      </section>

      {/* 8 Core KPI Cards */}
      <section className="grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-4">
        <div className="rounded-xl border border-slate-200 bg-white p-4 transition-colors dark:border-[#182820] dark:bg-[#070B09] dark:hover:border-[#00E599]/35 sm:p-5">
          <p className="text-xs font-medium text-slate-500 dark:text-zinc-400">Active Students</p>
          <p className="mt-2 font-mono text-2xl font-bold text-slate-950 dark:text-white tabular-nums">
            {kpis.totalStudents}
          </p>
          <p className="mt-1 text-xs text-slate-500 dark:text-zinc-400">
            Across {kpis.activeBatches} batches
          </p>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-4 transition-colors dark:border-[#182820] dark:bg-[#070B09] dark:hover:border-[#00E599]/35 sm:p-5">
          <p className="text-xs font-medium text-slate-500 dark:text-zinc-400">Active Teachers</p>
          <p className="mt-2 font-mono text-2xl font-bold text-slate-950 dark:text-white tabular-nums">
            {kpis.totalTeachers}
          </p>
          <p className="mt-1 text-xs text-slate-500 dark:text-zinc-400">Assigned to subjects</p>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-4 transition-colors dark:border-[#182820] dark:bg-[#070B09] dark:hover:border-[#00E599]/35 sm:p-5">
          <p className="text-xs font-medium text-slate-500 dark:text-zinc-400">Today&apos;s Classes</p>
          <p className="mt-2 font-mono text-2xl font-bold text-slate-950 dark:text-[#00E599] tabular-nums">
            {kpis.todaysClassesCount}
          </p>
          <p className="mt-1 text-xs text-slate-500 dark:text-zinc-400">Scheduled in IST</p>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-4 transition-colors dark:border-[#182820] dark:bg-[#070B09] dark:hover:border-[#00E599]/35 sm:p-5">
          <p className="text-xs font-medium text-slate-500 dark:text-zinc-400">Today Attendance</p>
          <p className="mt-2 font-mono text-2xl font-bold text-slate-950 dark:text-[#00E599] tabular-nums">
            {kpis.todayAttendance.percentage}%
          </p>
          <p className="mt-1 font-mono text-xs text-slate-500 dark:text-zinc-400 tabular-nums">
            {kpis.todayAttendance.present}/{kpis.todayAttendance.total} present
          </p>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-4 transition-colors dark:border-[#182820] dark:bg-[#070B09] dark:hover:border-[#00E599]/35 sm:p-5">
          <p className="text-xs font-medium text-slate-500 dark:text-zinc-400">Collected (This Month)</p>
          <p className="mt-2 font-mono text-xl sm:text-2xl font-bold text-emerald-700 dark:text-[#00E599] tabular-nums">
            {formatInr(kpis.feesCollectedThisMonth)}
          </p>
          <p className="mt-1 text-xs text-slate-500 dark:text-zinc-400">Verified cycle payments</p>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-4 transition-colors dark:border-[#182820] dark:bg-[#070B09] dark:hover:border-[#00E599]/35 sm:p-5">
          <p className="text-xs font-medium text-slate-500 dark:text-zinc-400">Pending Dues</p>
          <p className="mt-2 font-mono text-xl sm:text-2xl font-bold text-amber-700 dark:text-amber-300 tabular-nums">
            {formatInr(kpis.pendingFees)}
          </p>
          <p className="mt-1 text-xs text-slate-500 dark:text-zinc-400">Due or upcoming</p>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-4 transition-colors dark:border-[#182820] dark:bg-[#070B09] dark:hover:border-[#00E599]/35 sm:p-5">
          <p className="text-xs font-medium text-slate-500 dark:text-zinc-400">Overdue Dues</p>
          <p className="mt-2 font-mono text-xl sm:text-2xl font-bold text-red-700 dark:text-rose-400 tabular-nums">
            {formatInr(kpis.overdueFees)}
          </p>
          <p className="mt-1 text-xs text-slate-500 dark:text-zinc-400">Past due date</p>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-4 transition-colors dark:border-[#182820] dark:bg-[#070B09] dark:hover:border-[#00E599]/35 sm:p-5">
          <p className="text-xs font-medium text-slate-500 dark:text-zinc-400">Upcoming Tests</p>
          <p className="mt-2 font-mono text-2xl font-bold text-slate-950 dark:text-[#00E599] tabular-nums">
            {kpis.upcomingTestsCount}
          </p>
          <p className="mt-1 text-xs text-slate-500 dark:text-zinc-400">Across all batches</p>
        </div>
      </section>

      {/* Analytics Charts */}
      <section className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        <div className="rounded-xl border border-slate-200 bg-white p-5 dark:border-[#182820] dark:bg-[#070B09] sm:p-6">
          <div className="flex items-center justify-between">
            <h3 className="text-base font-semibold text-slate-950 dark:text-white">
              Monthly Fee Collections
            </h3>
            <span className="text-xs text-slate-500 dark:text-zinc-400">Last 6 months</span>
          </div>
          <div className="mt-6 flex h-44 items-end gap-2 sm:gap-4 border-b border-slate-100 pb-2 dark:border-zinc-800">
            {data.monthlyTrend.map((m) => {
              const heightPct = Math.max(6, Math.round((m.collected / maxCollected) * 100));
              return (
                <div
                  key={m.month}
                  className="flex h-full flex-1 flex-col items-center justify-end gap-2"
                >
                  <span className="font-mono text-[10px] sm:text-[11px] text-slate-600 dark:text-zinc-300 tabular-nums">
                    {formatInr(m.collected)}
                  </span>
                  <div
                    className="w-full max-w-[44px] rounded-t-md bg-indigo-600 transition-all dark:bg-[#00E599]"
                    style={{ height: `${heightPct}%` }}
                  />
                </div>
              );
            })}
          </div>
          <div className="mt-2 flex items-center gap-2 sm:gap-4">
            {data.monthlyTrend.map((m) => (
              <span
                key={m.month}
                className="flex-1 text-center font-mono text-[11px] text-slate-500 dark:text-zinc-400 tabular-nums"
              >
                {m.month}
              </span>
            ))}
          </div>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-5 dark:border-[#182820] dark:bg-[#070B09] sm:p-6">
          <div className="flex items-center justify-between">
            <h3 className="text-base font-semibold text-slate-950 dark:text-white">
              Monthly Attendance Rate
            </h3>
            <span className="text-xs text-slate-500 dark:text-zinc-400">Cancelled excluded</span>
          </div>
          <div className="mt-6 flex h-44 items-end gap-2 sm:gap-4 border-b border-slate-100 pb-2 dark:border-zinc-800">
            {data.monthlyTrend.map((m) => {
              const heightPct = Math.max(6, m.attendancePct);
              return (
                <div
                  key={m.month}
                  className="flex h-full flex-1 flex-col items-center justify-end gap-2"
                >
                  <span className="font-mono text-[10px] sm:text-[11px] text-slate-600 dark:text-zinc-300 tabular-nums">
                    {m.attendancePct}%
                  </span>
                  <div
                    className="w-full max-w-[44px] rounded-t-md bg-slate-950 transition-all dark:bg-[#00E599]"
                    style={{ height: `${heightPct}%` }}
                  />
                </div>
              );
            })}
          </div>
          <div className="mt-2 flex items-center gap-2 sm:gap-4">
            {data.monthlyTrend.map((m) => (
              <span
                key={m.month}
                className="flex-1 text-center font-mono text-[11px] text-slate-500 dark:text-zinc-400 tabular-nums"
              >
                {m.month}
              </span>
            ))}
          </div>
        </div>
      </section>

      {/* Today's Classes, Upcoming Tests, Recent Activities */}
      <section className="grid grid-cols-1 gap-6 lg:grid-cols-3">
        <div className="rounded-xl border border-slate-200 bg-white p-5 dark:border-[#182820] dark:bg-[#070B09] sm:p-6">
          <h3 className="text-base font-semibold text-slate-950 dark:text-white">
            Today&apos;s Classes
          </h3>
          {data.todaysClasses.length === 0 ? (
            <p className="mt-4 text-sm text-slate-500 dark:text-zinc-400">
              No classes scheduled for today.
            </p>
          ) : (
            <ul className="mt-4 divide-y divide-slate-100 dark:divide-zinc-800/80">
              {data.todaysClasses.map((c) => (
                <li key={c.id} className="py-3 first:pt-0 last:pb-0">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-sm font-semibold text-slate-950 dark:text-white">
                      {c.subject}
                    </span>
                    <StatusLabel status={c.status} />
                  </div>
                  <p className="mt-1 text-xs text-slate-600 dark:text-zinc-400">
                    {c.batchName} · {c.teacherName}
                  </p>
                  <p className="mt-0.5 font-mono text-xs text-slate-500 dark:text-zinc-500 tabular-nums">
                    {formatTime12h(c.startTime)} – {formatTime12h(c.endTime)}
                  </p>
                </li>
              ))}
            </ul>
          )}
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-5 dark:border-[#182820] dark:bg-[#070B09] sm:p-6">
          <h3 className="text-base font-semibold text-slate-950 dark:text-white">
            Upcoming Tests
          </h3>
          {data.upcomingTests.length === 0 ? (
            <p className="mt-4 text-sm text-slate-500 dark:text-zinc-400">
              No upcoming tests scheduled.
            </p>
          ) : (
            <ul className="mt-4 divide-y divide-slate-100 dark:divide-zinc-800/80">
              {data.upcomingTests.map((t) => (
                <li key={t.id} className="py-3 first:pt-0 last:pb-0">
                  <p className="text-sm font-semibold text-slate-950 dark:text-white">{t.title}</p>
                  <p className="mt-0.5 text-xs text-slate-600 dark:text-zinc-400">
                    {t.subject} · {t.batchName} · {t.maxMarks} marks
                  </p>
                  <p className="mt-0.5 font-mono text-xs text-slate-500 dark:text-zinc-500 tabular-nums">
                    {formatIstDate(t.testDate)} at {formatTime12h(t.startTime)}
                  </p>
                </li>
              ))}
            </ul>
          )}
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-5 dark:border-[#182820] dark:bg-[#070B09] sm:p-6">
          <h3 className="text-base font-semibold text-slate-950 dark:text-white">
            Recent Activities
          </h3>
          {data.recentActivities.length === 0 ? (
            <p className="mt-4 text-sm text-slate-500 dark:text-zinc-400">
              No activity recorded yet.
            </p>
          ) : (
            <ul className="mt-4 divide-y divide-slate-100 dark:divide-zinc-800/80">
              {data.recentActivities.map((act) => (
                <li key={act.id} className="py-3 first:pt-0 last:pb-0">
                  <p className="text-xs font-semibold text-slate-950 dark:text-white">
                    {act.action.replace(/_/g, ' ')}
                  </p>
                  <p className="mt-0.5 text-xs text-slate-600 dark:text-zinc-400">
                    By {act.actorName}
                    {act.reason ? ` · ${act.reason}` : ''}
                  </p>
                  <p className="mt-0.5 font-mono text-[11px] text-slate-400 dark:text-zinc-500 tabular-nums">
                    {formatIstDateTime(act.createdAt)}
                  </p>
                </li>
              ))}
            </ul>
          )}
        </div>
      </section>
    </div>
  );
}
