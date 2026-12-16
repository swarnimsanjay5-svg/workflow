import { useCallback, useEffect, useMemo, useState } from 'react';
import { BookOpen, ClipboardCheck, FileSpreadsheet } from 'lucide-react';
import { useAuth } from '../../hooks/useAuth.tsx';
import { apiRequest } from '../../lib/supabase.ts';
import { formatIstDate, formatTime12h } from '../../shared/coachflowRules.ts';
import type { AttendanceStatus, ClassStatus, TestStatus } from '../../shared/types.ts';
import { StatusLabel } from '../shared/StatusLabel.tsx';

interface AttendanceBucket {
  totalEligibleClasses: number;
  presentClasses: number;
  absentClasses: number;
  percentage: number;
}

interface StudentAttendanceResponse {
  overall: AttendanceBucket;
  bySubject: Array<AttendanceBucket & { subject: string }>;
  byMonth: Array<AttendanceBucket & { month: string }>;
  records: Array<{
    id: string;
    batchName: string;
    subject: string;
    topic: string;
    teacherName: string;
    classDate: string;
    startTime: string;
    endTime: string;
    classStatus: ClassStatus;
    status: AttendanceStatus;
  }>;
}

interface StudentTestNotice {
  id: string;
  title: string;
  subject: string;
  batchName: string;
  teacherName: string;
  testDate: string;
  startTime: string;
  maxMarks: number;
  syllabus: string | null;
  instructions: string | null;
  status: TestStatus;
  resultsPublished: boolean;
}

interface StudentPublishedResult {
  id: string;
  testId: string;
  title: string;
  subject: string;
  batchName: string;
  testDate: string;
  marksObtained: number;
  maxMarks: number;
  percentage: number;
  remarks: string | null;
}

function formatMonthLabel(monthKey: string): string {
  if (!monthKey || monthKey.length < 7) return monthKey || '—';
  const [y, m] = monthKey.split('-').map(Number);
  if (!y || !m) return monthKey;
  const date = new Date(Date.UTC(y, m - 1, 1));
  return new Intl.DateTimeFormat('en-IN', {
    month: 'short',
    year: 'numeric',
    timeZone: 'UTC',
  }).format(date);
}

export function StudentAttendanceView() {
  const { accessToken } = useAuth();
  const [data, setData] = useState<StudentAttendanceResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [subjectFilter, setSubjectFilter] = useState('ALL');

  const loadAttendance = useCallback(async () => {
    setLoading(true);
    setError(null);
    const res = await apiRequest<StudentAttendanceResponse>('/api/student/attendance', {
      accessToken,
    });
    if (!res.ok || !res.data) {
      setError(res.error ?? 'Failed to load attendance analytics.');
    } else {
      setData(res.data);
    }
    setLoading(false);
  }, [accessToken]);

  useEffect(() => {
    void loadAttendance();
  }, [loadAttendance]);

  const subjectOptions = useMemo(() => {
    if (!data) return [];
    return data.bySubject.map((s) => s.subject);
  }, [data]);

  const filteredRecords = useMemo(() => {
    if (!data) return [];
    if (subjectFilter === 'ALL') return data.records;
    return data.records.filter((r) => r.subject === subjectFilter);
  }, [data, subjectFilter]);

  if (loading) {
    return (
      <div className="rounded-xl border border-slate-200 bg-white p-6 text-sm text-slate-500 dark:border-[#182820] dark:bg-[#070B09] dark:text-zinc-400">
        Loading attendance analytics...
      </div>
    );
  }

  if (error || !data) {
    return (
      <div className="rounded-xl border border-red-200 bg-red-50 p-6 text-sm text-red-800 dark:border-red-500/40 dark:bg-red-950/30 dark:text-red-200">
        {error ?? 'Failed to load attendance.'}
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div>
        <h2 className="text-xl font-bold text-slate-950 dark:text-white">Attendance Analytics</h2>
        <p className="mt-0.5 text-sm text-slate-600 dark:text-zinc-400">
          Subject-wise breakdown, monthly history, and individual class log. Cancelled classes are
          automatically excluded from your attendance percentage.
        </p>
      </div>

      {/* Overall KPI Strip */}
      <section className="grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-4">
        <div className="rounded-xl border border-slate-200 bg-white p-4 dark:border-[#182820] dark:bg-[#070B09] sm:p-5">
          <p className="text-xs font-medium text-slate-500 dark:text-zinc-400">Overall Attendance</p>
          <p className="mt-2 font-mono text-2xl sm:text-3xl font-bold text-indigo-600 dark:text-[#00E599] tabular-nums">
            {data.overall.totalEligibleClasses > 0 ? `${data.overall.percentage}%` : '—'}
          </p>
          <p className="mt-1 text-xs text-slate-500 dark:text-zinc-400">Cancelled excluded</p>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white p-4 dark:border-[#182820] dark:bg-[#070B09] sm:p-5">
          <p className="text-xs font-medium text-slate-500 dark:text-zinc-400">Eligible Classes</p>
          <p className="mt-2 font-mono text-2xl font-bold text-slate-950 dark:text-white tabular-nums">
            {data.overall.totalEligibleClasses}
          </p>
          <p className="mt-1 text-xs text-slate-500 dark:text-zinc-400">Total held / marked</p>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white p-4 dark:border-[#182820] dark:bg-[#070B09] sm:p-5">
          <p className="text-xs font-medium text-slate-500 dark:text-zinc-400">Classes Attended</p>
          <p className="mt-2 font-mono text-2xl font-bold text-emerald-700 dark:text-[#00E599] tabular-nums">
            {data.overall.presentClasses}
          </p>
          <p className="mt-1 text-xs text-slate-500 dark:text-zinc-400">Marked Present</p>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white p-4 dark:border-[#182820] dark:bg-[#070B09] sm:p-5">
          <p className="text-xs font-medium text-slate-500 dark:text-zinc-400">Classes Missed</p>
          <p className="mt-2 font-mono text-2xl font-bold text-red-700 dark:text-rose-400 tabular-nums">
            {data.overall.absentClasses}
          </p>
          <p className="mt-1 text-xs text-slate-500 dark:text-zinc-400">Marked Absent</p>
        </div>
      </section>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        {/* Subject-wise Breakdown */}
        <section className="rounded-xl border border-slate-200 bg-white dark:border-[#182820] dark:bg-[#070B09] overflow-hidden">
          <div className="flex items-center gap-2 border-b border-slate-100 px-5 py-4 dark:border-zinc-800 sm:px-6">
            <BookOpen className="h-4 w-4 text-indigo-600 dark:text-[#00E599]" />
            <h3 className="text-base font-semibold text-slate-950 dark:text-white">
              Subject-Wise Breakdown
            </h3>
          </div>
          {data.bySubject.length === 0 ? (
            <p className="px-6 py-8 text-center text-sm text-slate-500 dark:text-zinc-400">
              No subject attendance recorded yet.
            </p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead className="border-b border-slate-100 text-xs font-medium text-slate-500 dark:border-zinc-800 dark:text-zinc-400">
                  <tr>
                    <th className="px-5 py-3 sm:px-6">Subject</th>
                    <th className="px-4 py-3 text-right">Present</th>
                    <th className="px-4 py-3 text-right">Absent</th>
                    <th className="px-5 py-3 text-right sm:px-6">Rate</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-zinc-800/80">
                  {data.bySubject.map((row) => (
                    <tr key={row.subject}>
                      <td className="px-5 py-3.5 font-medium text-slate-950 dark:text-white sm:px-6">
                        {row.subject}
                      </td>
                      <td className="px-4 py-3.5 text-right font-mono text-emerald-700 dark:text-[#00E599] tabular-nums">
                        {row.presentClasses}
                      </td>
                      <td className="px-4 py-3.5 text-right font-mono text-red-700 dark:text-rose-400 tabular-nums">
                        {row.absentClasses}
                      </td>
                      <td className="px-5 py-3.5 text-right font-mono font-semibold text-slate-950 dark:text-white tabular-nums sm:px-6">
                        {row.totalEligibleClasses > 0 ? `${row.percentage}%` : '—'}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>

        {/* Monthly History */}
        <section className="rounded-xl border border-slate-200 bg-white dark:border-[#182820] dark:bg-[#070B09] overflow-hidden">
          <div className="flex items-center gap-2 border-b border-slate-100 px-5 py-4 dark:border-zinc-800 sm:px-6">
            <ClipboardCheck className="h-4 w-4 text-indigo-600 dark:text-[#00E599]" />
            <h3 className="text-base font-semibold text-slate-950 dark:text-white">
              Monthly Attendance History
            </h3>
          </div>
          {data.byMonth.length === 0 ? (
            <p className="px-6 py-8 text-center text-sm text-slate-500 dark:text-zinc-400">
              Monthly attendance data will appear after classes are conducted.
            </p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead className="border-b border-slate-100 text-xs font-medium text-slate-500 dark:border-zinc-800 dark:text-zinc-400">
                  <tr>
                    <th className="px-5 py-3 sm:px-6">Month</th>
                    <th className="px-4 py-3 text-right">Eligible</th>
                    <th className="px-4 py-3 text-right">Present</th>
                    <th className="px-5 py-3 text-right sm:px-6">Rate</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-zinc-800/80">
                  {data.byMonth.map((row) => (
                    <tr key={row.month}>
                      <td className="px-5 py-3.5 font-medium text-slate-950 dark:text-white sm:px-6">
                        {formatMonthLabel(row.month)}
                      </td>
                      <td className="px-4 py-3.5 text-right font-mono text-slate-600 dark:text-zinc-300 tabular-nums">
                        {row.totalEligibleClasses}
                      </td>
                      <td className="px-4 py-3.5 text-right font-mono text-emerald-700 dark:text-[#00E599] tabular-nums">
                        {row.presentClasses}
                      </td>
                      <td className="px-5 py-3.5 text-right font-mono font-semibold text-slate-950 dark:text-white tabular-nums sm:px-6">
                        {row.totalEligibleClasses > 0 ? `${row.percentage}%` : '—'}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>
      </div>

      {/* Individual Class Log */}
      <section className="rounded-xl border border-slate-200 bg-white dark:border-[#182820] dark:bg-[#070B09] overflow-hidden">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 px-5 py-4 dark:border-zinc-800 sm:px-6">
          <h3 className="text-base font-semibold text-slate-950 dark:text-white">
            Class Attendance Log
          </h3>
          {subjectOptions.length > 0 && (
            <select
              aria-label="Filter attendance log by subject"
              value={subjectFilter}
              onChange={(e) => setSubjectFilter(e.target.value)}
              className="min-h-[40px] rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-200"
            >
              <option value="ALL">All Subjects</option>
              {subjectOptions.map((sub) => (
                <option key={sub} value={sub}>
                  {sub}
                </option>
              ))}
            </select>
          )}
        </div>

        {filteredRecords.length === 0 ? (
          <p className="px-6 py-10 text-center text-sm text-slate-500 dark:text-zinc-400">
            No attendance records match this filter.
          </p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[640px] text-left text-sm">
              <thead className="border-b border-slate-100 text-xs font-medium text-slate-500 dark:border-zinc-800 dark:text-zinc-400">
                <tr>
                  <th className="px-5 py-3 sm:px-6">Date &amp; Time</th>
                  <th className="px-4 py-3">Subject &amp; Topic</th>
                  <th className="px-4 py-3">Teacher</th>
                  <th className="px-4 py-3">Class Status</th>
                  <th className="px-5 py-3 text-right sm:px-6">Attendance</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-zinc-800/80">
                {filteredRecords.map((rec) => (
                  <tr key={rec.id}>
                    <td className="px-5 py-3.5 font-mono text-xs text-slate-700 dark:text-zinc-300 whitespace-nowrap tabular-nums sm:px-6">
                      {formatIstDate(rec.classDate)} · {formatTime12h(rec.startTime)}
                    </td>
                    <td className="px-4 py-3.5">
                      <p className="font-medium text-slate-950 dark:text-white">{rec.subject}</p>
                      <p className="text-xs text-slate-500 dark:text-zinc-400">{rec.topic}</p>
                    </td>
                    <td className="px-4 py-3.5 text-xs text-slate-600 dark:text-zinc-300">
                      {rec.teacherName}
                    </td>
                    <td className="px-4 py-3.5">
                      <StatusLabel status={rec.classStatus} />
                    </td>
                    <td className="px-5 py-3.5 text-right sm:px-6">
                      {rec.classStatus === 'CANCELLED' ? (
                        <span className="text-xs text-slate-400 dark:text-zinc-500">Excluded</span>
                      ) : (
                        <StatusLabel status={rec.status} />
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}

export function StudentTestsView() {
  const { accessToken } = useAuth();
  const [notices, setNotices] = useState<StudentTestNotice[]>([]);
  const [results, setResults] = useState<StudentPublishedResult[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [noticeFilter, setNoticeFilter] = useState<'ALL' | 'UPCOMING' | 'COMPLETED' | 'CANCELLED'>(
    'ALL',
  );

  const loadTests = useCallback(async () => {
    setLoading(true);
    setError(null);
    const res = await apiRequest<{
      notices: StudentTestNotice[];
      publishedResults: StudentPublishedResult[];
    }>('/api/student/tests', { accessToken });

    if (!res.ok || !res.data) {
      setError(res.error ?? 'Failed to load test notices and results.');
    } else {
      setNotices(res.data.notices);
      setResults(res.data.publishedResults);
    }
    setLoading(false);
  }, [accessToken]);

  useEffect(() => {
    void loadTests();
  }, [loadTests]);

  const filteredNotices = useMemo(() => {
    if (noticeFilter === 'ALL') return notices;
    return notices.filter((n) => n.status === noticeFilter);
  }, [notices, noticeFilter]);

  if (loading) {
    return (
      <div className="rounded-xl border border-slate-200 bg-white p-6 text-sm text-slate-500 dark:border-[#182820] dark:bg-[#070B09] dark:text-zinc-400">
        Loading test notices and published results...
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

  return (
    <div className="space-y-8">
      {/* Published Test Notices */}
      <section className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <h2 className="text-xl font-bold text-slate-950 dark:text-white">
              Test Notices &amp; Syllabus
            </h2>
            <p className="mt-0.5 text-sm text-slate-600 dark:text-zinc-400">
              Official exam schedules, syllabus topics, and teacher instructions for your batch.
            </p>
          </div>
          <div className="flex flex-wrap gap-1 rounded-xl border border-slate-200 bg-white p-1 dark:border-[#182820] dark:bg-[#070B09]">
            {(['ALL', 'UPCOMING', 'COMPLETED', 'CANCELLED'] as const).map((status) => (
              <button
                key={status}
                type="button"
                onClick={() => setNoticeFilter(status)}
                className={`min-h-[38px] rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap ${
                  noticeFilter === status
                    ? 'bg-slate-950 text-white dark:bg-[#00E599] dark:text-black'
                    : 'text-slate-600 hover:bg-slate-100 dark:text-zinc-300 dark:hover:bg-zinc-900'
                }`}
              >
                {status === 'ALL'
                  ? 'All Notices'
                  : status.charAt(0) + status.slice(1).toLowerCase()}
              </button>
            ))}
          </div>
        </div>

        {filteredNotices.length === 0 ? (
          <div className="rounded-xl border border-slate-200 bg-white p-10 text-center text-sm text-slate-500 dark:border-[#182820] dark:bg-[#070B09] dark:text-zinc-400">
            No test notices available for this filter.
          </div>
        ) : (
          <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
            {filteredNotices.map((notice) => (
              <article
                key={notice.id}
                className="flex flex-col justify-between space-y-4 rounded-xl border border-slate-200 bg-white p-5 dark:border-[#182820] dark:bg-[#070B09]"
              >
                <div className="space-y-2">
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div>
                      <p className="text-xs font-semibold text-indigo-600 dark:text-[#00E599]">
                        {notice.subject} · {notice.batchName}
                      </p>
                      <h3 className="mt-0.5 text-base font-bold text-slate-950 dark:text-white">
                        {notice.title}
                      </h3>
                    </div>
                    <StatusLabel status={notice.status} />
                  </div>

                  <p className="font-mono text-xs text-slate-600 dark:text-zinc-300 tabular-nums">
                    {formatIstDate(notice.testDate)} · {formatTime12h(notice.startTime)} IST · Max{' '}
                    {notice.maxMarks} Marks
                  </p>

                  {notice.syllabus && (
                    <div className="rounded-lg border border-slate-200 bg-slate-50 p-3 text-xs text-slate-700 dark:border-zinc-800 dark:bg-zinc-900/70 dark:text-zinc-300">
                      <span className="font-semibold text-slate-950 dark:text-white">
                        Syllabus:{' '}
                      </span>
                      {notice.syllabus}
                    </div>
                  )}

                  {notice.instructions && (
                    <p className="text-xs text-slate-600 dark:text-zinc-300">
                      <span className="font-semibold text-slate-800 dark:text-white">
                        Instructions:{' '}
                      </span>
                      {notice.instructions}
                    </p>
                  )}
                </div>

                <div className="flex items-center justify-between border-t border-slate-100 pt-3 text-xs text-slate-500 dark:border-zinc-800 dark:text-zinc-400">
                  <span>By {notice.teacherName}</span>
                  <span>
                    {notice.resultsPublished ? 'Results Published Below' : 'Results Pending'}
                  </span>
                </div>
              </article>
            ))}
          </div>
        )}
      </section>

      {/* Published Test Results Only */}
      <section className="rounded-xl border border-slate-200 bg-white dark:border-[#182820] dark:bg-[#070B09] overflow-hidden">
        <div className="flex items-center gap-2 border-b border-slate-100 px-5 py-4 dark:border-zinc-800 sm:px-6">
          <FileSpreadsheet className="h-4 w-4 text-indigo-600 dark:text-[#00E599]" />
          <div>
            <h3 className="text-base font-semibold text-slate-950 dark:text-white">
              Published Test Results
            </h3>
            <p className="text-xs text-slate-500 dark:text-zinc-400">
              Only results officially published by your teacher appear here.
            </p>
          </div>
        </div>

        {results.length === 0 ? (
          <p className="px-6 py-10 text-center text-sm text-slate-500 dark:text-zinc-400">
            No published results available yet.
          </p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[640px] text-left text-sm">
              <thead className="border-b border-slate-100 text-xs font-medium text-slate-500 dark:border-zinc-800 dark:text-zinc-400">
                <tr>
                  <th className="px-5 py-3 sm:px-6">Test</th>
                  <th className="px-4 py-3">Subject &amp; Batch</th>
                  <th className="px-4 py-3">Date</th>
                  <th className="px-4 py-3 text-right">Marks</th>
                  <th className="px-4 py-3 text-right">Score %</th>
                  <th className="px-5 py-3 sm:px-6">Remarks</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-zinc-800/80">
                {results.map((r) => (
                  <tr key={r.id}>
                    <td className="px-5 py-3.5 font-semibold text-slate-950 dark:text-white sm:px-6">
                      {r.title}
                    </td>
                    <td className="px-4 py-3.5 text-xs text-slate-600 dark:text-zinc-300">
                      {r.subject} · {r.batchName}
                    </td>
                    <td className="px-4 py-3.5 font-mono text-xs text-slate-600 dark:text-zinc-400 whitespace-nowrap tabular-nums">
                      {formatIstDate(r.testDate)}
                    </td>
                    <td className="px-4 py-3.5 text-right font-mono font-semibold text-slate-950 dark:text-white tabular-nums">
                      {r.marksObtained} / {r.maxMarks}
                    </td>
                    <td className="px-4 py-3.5 text-right font-mono font-bold text-indigo-600 dark:text-[#00E599] tabular-nums">
                      {r.percentage}%
                    </td>
                    <td className="px-5 py-3.5 text-xs text-slate-600 dark:text-zinc-300 sm:px-6">
                      {r.remarks || '—'}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}
