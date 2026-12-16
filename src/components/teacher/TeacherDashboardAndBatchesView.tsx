import { useCallback, useEffect, useState } from 'react';
import { ExternalLink, FileBarChart2, Play } from 'lucide-react';
import { useAuth } from '../../hooks/useAuth.tsx';
import { apiRequest } from '../../lib/supabase.ts';
import {
  formatIstDate,
  formatIstDateTime,
  formatTime12h,
} from '../../shared/coachflowRules.ts';
import type { ClassRecord, TestRecord } from '../../shared/types.ts';
import { StatusLabel } from '../shared/StatusLabel.tsx';

interface TeacherDashboardData {
  assignedBatches: Array<{
    assignmentId: string;
    batchId: string;
    batchName: string;
    courseOrClass: string;
    timing: string;
    subject: string;
  }>;
  todaysClasses: ClassRecord[];
  upcomingClasses: ClassRecord[];
  recentlyCompleted: ClassRecord[];
  upcomingTests: TestRecord[];
  recentPerformance: Array<{
    testTitle: string;
    subject: string;
    averagePct: number;
    evaluatedCount: number;
  }>;
}

export function TeacherDashboardView({
  onStartClassFromDashboard,
  onNavigateTab,
}: {
  onStartClassFromDashboard: (classItem: ClassRecord) => void;
  onNavigateTab: (tab: string) => void;
}) {
  const { accessToken, user } = useAuth();
  const [data, setData] = useState<TeacherDashboardData | null>(null);
  const [loading, setLoading] = useState(true);

  const loadDashboard = useCallback(async () => {
    setLoading(true);
    const res = await apiRequest<TeacherDashboardData>('/api/teacher/dashboard', { accessToken });
    if (res.ok && res.data) setData(res.data);
    setLoading(false);
  }, [accessToken]);

  useEffect(() => {
    void loadDashboard();
  }, [loadDashboard]);

  if (loading) {
    return (
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4 sm:gap-4">
        {Array.from({ length: 4 }).map((_, idx) => (
          <div
            key={idx}
            className="h-28 rounded-xl border border-slate-200 bg-white dark:border-[#182820] dark:bg-[#070B09] animate-pulse"
          />
        ))}
      </div>
    );
  }

  if (!data) {
    return (
      <div className="rounded-xl border border-red-200 bg-red-50 p-6 text-sm text-red-800 dark:border-red-500/40 dark:bg-red-950/30 dark:text-red-200">
        Unable to load teacher dashboard.
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <section className="flex flex-wrap items-center justify-between gap-4 rounded-xl border border-slate-200 bg-white px-5 py-4 dark:border-[#182820] dark:bg-[#070B09] sm:px-6 sm:py-5">
        <div>
          <p className="text-xs font-semibold uppercase tracking-wider text-indigo-600 dark:text-[#00E599]">
            {user?.institute.name} · Faculty Portal
          </p>
          <h2 className="mt-1 text-xl font-bold text-slate-950 dark:text-white">
            Welcome, {user?.fullName}
          </h2>
        </div>
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={() => onNavigateTab('classes')}
            className="min-h-[40px] rounded-lg bg-slate-950 px-4 py-2 text-xs font-semibold text-white hover:bg-slate-800 dark:bg-[#00E599] dark:text-black dark:hover:bg-[#1FF5AD] whitespace-nowrap"
          >
            Schedule Class
          </button>
          <button
            type="button"
            onClick={() => onNavigateTab('reports')}
            className="min-h-[40px] rounded-lg border border-slate-200 bg-white px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-200 whitespace-nowrap"
          >
            Parent Reports
          </button>
        </div>
      </section>

      {/* Summary Metrics */}
      <section className="grid grid-cols-2 gap-3 sm:grid-cols-4 sm:gap-4">
        <div className="rounded-xl border border-slate-200 bg-white p-4 dark:border-[#182820] dark:bg-[#070B09] sm:p-5">
          <p className="text-xs font-medium text-slate-500 dark:text-zinc-400">Today&apos;s Classes</p>
          <p className="mt-2 font-mono text-2xl font-bold text-slate-950 dark:text-[#00E599] tabular-nums">
            {data.todaysClasses.length}
          </p>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white p-4 dark:border-[#182820] dark:bg-[#070B09] sm:p-5">
          <p className="text-xs font-medium text-slate-500 dark:text-zinc-400">Upcoming Classes</p>
          <p className="mt-2 font-mono text-2xl font-bold text-slate-950 dark:text-[#00E599] tabular-nums">
            {data.upcomingClasses.length}
          </p>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white p-4 dark:border-[#182820] dark:bg-[#070B09] sm:p-5">
          <p className="text-xs font-medium text-slate-500 dark:text-zinc-400">Assigned Batches</p>
          <p className="mt-2 font-mono text-2xl font-bold text-slate-950 dark:text-white tabular-nums">
            {data.assignedBatches.length}
          </p>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white p-4 dark:border-[#182820] dark:bg-[#070B09] sm:p-5">
          <p className="text-xs font-medium text-slate-500 dark:text-zinc-400">Upcoming Tests</p>
          <p className="mt-2 font-mono text-2xl font-bold text-slate-950 dark:text-[#00E599] tabular-nums">
            {data.upcomingTests.length}
          </p>
        </div>
      </section>

      {/* Today's Classes with Start Class */}
      <section className="rounded-xl border border-slate-200 bg-white p-5 dark:border-[#182820] dark:bg-[#070B09] sm:p-6">
        <h3 className="text-base font-semibold text-slate-950 dark:text-white">
          Today&apos;s Classes
        </h3>
        {data.todaysClasses.length === 0 ? (
          <p className="mt-3 text-sm text-slate-500 dark:text-zinc-400">
            No classes scheduled for today. Go to Classes &amp; Attendance to add a session.
          </p>
        ) : (
          <div className="mt-4 space-y-3">
            {data.todaysClasses.map((cls) => (
              <div
                key={cls.id}
                className="flex flex-wrap items-center justify-between gap-4 rounded-xl border border-slate-200 p-4 dark:border-zinc-800 dark:bg-[#050807]"
              >
                <div>
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-sm font-semibold text-slate-950 dark:text-white">
                      {cls.subject} — {cls.topic}
                    </span>
                    <StatusLabel status={cls.status} />
                  </div>
                  <p className="mt-1 text-xs text-slate-600 dark:text-zinc-400">
                    {cls.batchName} ·{' '}
                    <span className="font-mono tabular-nums">
                      {formatTime12h(cls.startTime)} – {formatTime12h(cls.endTime)}
                    </span>
                  </p>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  {cls.meetLink && (
                    <a
                      href={cls.meetLink}
                      target="_blank"
                      rel="noreferrer"
                      className="inline-flex min-h-[38px] items-center gap-1 rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-zinc-700 dark:text-zinc-200"
                    >
                      <ExternalLink className="h-3.5 w-3.5" />
                      <span>Join Meet</span>
                    </a>
                  )}
                  {(cls.status === 'SCHEDULED' || cls.status === 'IN_PROGRESS') && (
                    <button
                      type="button"
                      onClick={() => onStartClassFromDashboard(cls)}
                      className="inline-flex min-h-[38px] items-center gap-1.5 rounded-lg bg-indigo-600 px-4 py-1.5 text-xs font-semibold text-white hover:bg-indigo-700 dark:bg-[#00E599] dark:text-black whitespace-nowrap"
                    >
                      <Play className="h-3.5 w-3.5" />
                      <span>{cls.status === 'IN_PROGRESS' ? 'Resume Class' : 'START CLASS'}</span>
                    </button>
                  )}
                </div>
              </div>
            ))}
          </div>
        )}
      </section>

      <section className="grid grid-cols-1 gap-6 lg:grid-cols-3">
        <div className="rounded-xl border border-slate-200 bg-white p-5 dark:border-[#182820] dark:bg-[#070B09] sm:p-6">
          <h3 className="text-base font-semibold text-slate-950 dark:text-white">
            Recently Completed
          </h3>
          {data.recentlyCompleted.length === 0 ? (
            <p className="mt-3 text-sm text-slate-500 dark:text-zinc-400">
              No completed classes yet.
            </p>
          ) : (
            <ul className="mt-4 divide-y divide-slate-100 text-xs dark:divide-zinc-800/80">
              {data.recentlyCompleted.map((c) => (
                <li key={c.id} className="py-2.5">
                  <p className="font-semibold text-slate-950 dark:text-white">
                    {c.subject}: {c.topic}
                  </p>
                  <p className="mt-0.5 text-slate-500 dark:text-zinc-400">
                    {c.batchName} · {c.actualDurationMinutes ?? 0} mins ·{' '}
                    {formatIstDateTime(c.actualEndAt)}
                  </p>
                </li>
              ))}
            </ul>
          )}
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-5 dark:border-[#182820] dark:bg-[#070B09] sm:p-6">
          <h3 className="text-base font-semibold text-slate-950 dark:text-white">Upcoming Tests</h3>
          {data.upcomingTests.length === 0 ? (
            <p className="mt-3 text-sm text-slate-500 dark:text-zinc-400">
              No upcoming tests scheduled.
            </p>
          ) : (
            <ul className="mt-4 divide-y divide-slate-100 text-xs dark:divide-zinc-800/80">
              {data.upcomingTests.map((t) => (
                <li key={t.id} className="py-2.5">
                  <p className="font-semibold text-slate-950 dark:text-white">{t.title}</p>
                  <p className="mt-0.5 text-slate-600 dark:text-zinc-400">
                    {t.batchName} · {t.subject} ({t.maxMarks} marks)
                  </p>
                  <p className="mt-0.5 font-mono text-slate-400 dark:text-zinc-500">
                    {formatIstDate(t.testDate)} · {formatTime12h(t.startTime)}
                  </p>
                </li>
              ))}
            </ul>
          )}
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-5 dark:border-[#182820] dark:bg-[#070B09] sm:p-6">
          <h3 className="text-base font-semibold text-slate-950 dark:text-white">
            Recent Student Performance
          </h3>
          {data.recentPerformance.length === 0 ? (
            <p className="mt-3 text-sm text-slate-500 dark:text-zinc-400">
              Publish test results to view averages.
            </p>
          ) : (
            <ul className="mt-4 divide-y divide-slate-100 text-xs dark:divide-zinc-800/80">
              {data.recentPerformance.map((p, idx) => (
                <li key={idx} className="flex items-center justify-between gap-3 py-2.5">
                  <div>
                    <p className="font-semibold text-slate-950 dark:text-white">{p.testTitle}</p>
                    <p className="text-slate-500 dark:text-zinc-400">
                      {p.subject} · {p.evaluatedCount} students
                    </p>
                  </div>
                  <span className="font-mono font-bold text-indigo-700 dark:text-[#00E599] tabular-nums">
                    {p.averagePct}%
                  </span>
                </li>
              ))}
            </ul>
          )}
        </div>
      </section>
    </div>
  );
}

export function TeacherBatchesView({
  onOpenStudentReport,
}: {
  onOpenStudentReport?: (studentId: string) => void;
}) {
  const { accessToken } = useAuth();
  const [batches, setBatches] = useState<
    Array<{
      assignmentId: string;
      batchId: string;
      batchName: string;
      courseOrClass: string;
      timing: string;
      subject: string;
      students: Array<{
        id: string;
        studentCode: string;
        fullName: string;
        schoolName?: string | null;
        classGrade?: string | null;
      }>;
    }>
  >([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const load = async () => {
      setLoading(true);
      const res = await apiRequest<{ batches: typeof batches }>('/api/teacher/batches', {
        accessToken,
      });
      if (res.ok && res.data) setBatches(res.data.batches);
      setLoading(false);
    };
    void load();
  }, [accessToken]);

  return (
    <div className="space-y-6">
      <div>
        <h2 className="text-xl font-bold text-slate-950 dark:text-white">Assigned Batches</h2>
        <p className="mt-0.5 text-sm text-slate-600 dark:text-zinc-400">
          Batches, student rosters, school &amp; class details, and quick access to overall parent
          reports.
        </p>
      </div>

      {loading ? (
        <div className="rounded-xl border border-slate-200 bg-white p-6 text-sm text-slate-500 dark:border-[#182820] dark:bg-[#070B09] dark:text-zinc-400">
          Loading assigned batches...
        </div>
      ) : batches.length === 0 ? (
        <div className="rounded-xl border border-slate-200 bg-white p-10 text-center text-sm text-slate-500 dark:border-[#182820] dark:bg-[#070B09] dark:text-zinc-400">
          You have not been assigned to any batches yet.
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
          {batches.map((b) => (
            <div
              key={b.assignmentId}
              className="rounded-xl border border-slate-200 bg-white p-5 dark:border-[#182820] dark:bg-[#070B09] sm:p-6"
            >
              <div className="flex items-start justify-between gap-2 border-b border-slate-100 pb-4 dark:border-zinc-800">
                <div>
                  <h3 className="text-base font-semibold text-slate-950 dark:text-white">
                    {b.batchName}
                  </h3>
                  <p className="mt-0.5 text-xs text-slate-600 dark:text-zinc-400">
                    Subject:{' '}
                    <span className="font-semibold text-indigo-700 dark:text-[#00E599]">
                      {b.subject}
                    </span>{' '}
                    · {b.courseOrClass}
                  </p>
                  <p className="mt-0.5 text-xs text-slate-500 dark:text-zinc-500">{b.timing}</p>
                </div>
                <span className="font-mono text-xs text-slate-600 dark:text-zinc-300 tabular-nums">
                  {b.students.length} students
                </span>
              </div>
              {b.students.length === 0 ? (
                <p className="mt-4 text-xs text-slate-500 dark:text-zinc-400">
                  No students enrolled yet.
                </p>
              ) : (
                <ul className="mt-3 max-h-64 divide-y divide-slate-100 overflow-y-auto text-xs dark:divide-zinc-800/80">
                  {b.students.map((s) => (
                    <li key={s.id} className="flex items-center justify-between gap-3 py-2.5">
                      <div className="min-w-0">
                        <p className="font-medium text-slate-950 dark:text-white">{s.fullName}</p>
                        <p className="font-mono text-slate-500 dark:text-zinc-400">
                          {s.studentCode}
                          {s.schoolName ? ` · ${s.schoolName}` : ''}
                          {s.classGrade ? ` · ${s.classGrade}` : ''}
                        </p>
                      </div>
                      {onOpenStudentReport && (
                        <button
                          type="button"
                          onClick={() => onOpenStudentReport(s.id)}
                          className="inline-flex shrink-0 items-center gap-1 rounded-md border border-slate-200 px-2.5 py-1 text-xs font-semibold text-indigo-700 hover:bg-indigo-50 dark:border-zinc-700 dark:text-[#00E599] dark:hover:bg-[#00E599]/10"
                        >
                          <FileBarChart2 className="h-3.5 w-3.5" />
                          <span>Report</span>
                        </button>
                      )}
                    </li>
                  ))}
                </ul>
              )}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
