import { useCallback, useEffect, useState } from 'react';
import { Download, FileBarChart2, Search } from 'lucide-react';
import { useAuth } from '../../hooks/useAuth.tsx';
import { apiRequest } from '../../lib/supabase.ts';
import {
  computeAcademicStanding,
  formatInr,
  formatIstDate,
} from '../../shared/coachflowRules.ts';
import type { OverallStudentReport } from '../../shared/types.ts';
import { exportOverallParentReportPdf } from '../../utils/reportExport.ts';
import { StatusLabel } from './StatusLabel.tsx';
import { useToast } from './ToastProvider.tsx';

interface StudentPickerItem {
  id: string;
  studentCode: string;
  fullName: string;
  schoolName?: string | null;
  classGrade?: string | null;
  activeBatchName?: string | null;
}

export function OverallStudentReportView({
  role,
  initialStudentId,
}: {
  role: 'OWNER' | 'TEACHER';
  initialStudentId?: string | null;
}) {
  const { accessToken } = useAuth();
  const { showToast } = useToast();

  const apiBase = role === 'OWNER' ? '/api/owner' : '/api/teacher';

  const [students, setStudents] = useState<StudentPickerItem[]>([]);
  const [search, setSearch] = useState('');
  const [selectedStudentId, setSelectedStudentId] = useState(initialStudentId ?? '');
  const [report, setReport] = useState<OverallStudentReport | null>(null);
  const [loadingList, setLoadingList] = useState(true);
  const [loadingReport, setLoadingReport] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const loadStudents = useCallback(async () => {
    setLoadingList(true);
    const res = await apiRequest<{ students: StudentPickerItem[] }>(`${apiBase}/students`, {
      accessToken,
    });
    if (res.ok && res.data) {
      setStudents(res.data.students);
      setSelectedStudentId((prev) => {
        if (initialStudentId && res.data!.students.some((s) => s.id === initialStudentId)) {
          return initialStudentId;
        }
        if (prev && res.data!.students.some((s) => s.id === prev)) return prev;
        return res.data!.students[0]?.id ?? '';
      });
    } else {
      setError(res.error ?? 'Failed to load student list.');
    }
    setLoadingList(false);
  }, [accessToken, apiBase, initialStudentId]);

  useEffect(() => {
    void loadStudents();
  }, [loadStudents]);

  useEffect(() => {
    if (initialStudentId) {
      setSelectedStudentId(initialStudentId);
    }
  }, [initialStudentId]);

  const loadReport = useCallback(
    async (studentId: string) => {
      if (!studentId) {
        setReport(null);
        return;
      }
      setLoadingReport(true);
      setError(null);
      const res = await apiRequest<
        OverallStudentReport | { report: OverallStudentReport }
      >(`${apiBase}/students/${studentId}/overall-report`, { accessToken });

      if (!res.ok || !res.data) {
        setError(res.error ?? 'Could not load student report.');
        setReport(null);
      } else {
        const raw = res.data;
        const unwrapped =
          raw && typeof raw === 'object' && 'report' in raw ? raw.report : raw;
        if (!unwrapped || !unwrapped.institute || !unwrapped.student) {
          setError('Student report payload was incomplete. Please try reloading.');
          setReport(null);
        } else {
          setReport({
            ...unwrapped,
            student: {
              ...unwrapped.student,
              batches: Array.isArray(unwrapped.student.batches) ? unwrapped.student.batches : [],
            },
            subjectSummaries: Array.isArray(unwrapped.subjectSummaries)
              ? unwrapped.subjectSummaries
              : [],
            testDetails: Array.isArray(unwrapped.testDetails) ? unwrapped.testDetails : [],
            feeSummary: unwrapped.feeSummary ?? null,
          });
        }
      }
      setLoadingReport(false);
    },
    [accessToken, apiBase],
  );

  useEffect(() => {
    if (selectedStudentId) {
      void loadReport(selectedStudentId);
    }
  }, [selectedStudentId, loadReport]);

  const filteredStudents = students.filter((s) => {
    const q = search.trim().toLowerCase();
    if (!q) return true;
    return (
      s.fullName.toLowerCase().includes(q) ||
      s.studentCode.toLowerCase().includes(q) ||
      (s.schoolName ?? '').toLowerCase().includes(q) ||
      (s.classGrade ?? '').toLowerCase().includes(q) ||
      (s.activeBatchName ?? '').toLowerCase().includes(q)
    );
  });

  const handleDownloadPdf = () => {
    if (!report) return;
    exportOverallParentReportPdf(report);
    showToast({
      type: 'success',
      title: 'Parent report PDF downloaded',
      message: `${report.student.fullName} (${report.student.studentCode})`,
    });
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="text-xl font-bold text-slate-950 dark:text-white">
            Overall Student Report (Parent Report)
          </h2>
          <p className="mt-0.5 text-sm text-slate-600 dark:text-zinc-400">
            Comprehensive all-subject attendance, test averages, and detailed assessment progress
            ready to share with parents.
          </p>
        </div>

        <button
          type="button"
          disabled={!report || loadingReport}
          onClick={handleDownloadPdf}
          className="inline-flex min-h-[44px] items-center gap-2 rounded-lg bg-slate-950 px-4 py-2 text-xs font-semibold text-white transition-all hover:bg-slate-800 disabled:opacity-50 dark:bg-[#00E599] dark:text-black dark:hover:bg-[#1FF5AD] dark:shadow-[0_0_18px_rgba(0,229,153,0.2)] whitespace-nowrap"
        >
          <Download className="h-4 w-4" />
          <span>Download Parent Report PDF</span>
        </button>
      </div>

      {/* Student Selector Bar */}
      <section className="rounded-xl border border-slate-200 bg-white p-4 dark:border-[#182820] dark:bg-[#070B09] sm:p-5">
        <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
          <div className="relative">
            <Search className="pointer-events-none absolute top-3 left-3 h-4 w-4 text-slate-400 dark:text-zinc-500" />
            <input
              type="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search student by name, ID, school, or class..."
              className="min-h-[42px] w-full rounded-lg border border-slate-200 bg-white py-2 pr-3 pl-9 text-sm text-slate-950 placeholder:text-slate-400 focus:border-indigo-600 focus:outline-none dark:border-zinc-700 dark:bg-[#000000] dark:text-white dark:placeholder:text-zinc-500 dark:focus:border-[#00E599]"
            />
          </div>

          <select
            aria-label="Select student for overall report"
            value={selectedStudentId}
            onChange={(e) => setSelectedStudentId(e.target.value)}
            disabled={loadingList}
            className="min-h-[42px] w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-950 focus:border-indigo-600 focus:outline-none dark:border-zinc-700 dark:bg-[#000000] dark:text-white dark:focus:border-[#00E599]"
          >
            {filteredStudents.length === 0 ? (
              <option value="">No matching students</option>
            ) : (
              filteredStudents.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.fullName} ({s.studentCode})
                  {s.classGrade ? ` · ${s.classGrade}` : ''}
                  {s.activeBatchName ? ` · ${s.activeBatchName}` : ''}
                </option>
              ))
            )}
          </select>
        </div>
      </section>

      {error && (
        <div
          role="alert"
          className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800 dark:border-red-500/40 dark:bg-red-950/30 dark:text-red-200"
        >
          {error}
        </div>
      )}

      {loadingList || loadingReport ? (
        <div className="space-y-4">
          <div className="h-36 rounded-xl border border-slate-200 bg-white dark:border-[#182820] dark:bg-[#070B09] animate-pulse" />
          <div className="h-56 rounded-xl border border-slate-200 bg-white dark:border-[#182820] dark:bg-[#070B09] animate-pulse" />
        </div>
      ) : !report ? (
        <div className="rounded-xl border border-slate-200 bg-white p-10 text-center dark:border-[#182820] dark:bg-[#070B09]">
          <FileBarChart2 className="mx-auto h-9 w-9 text-slate-300 dark:text-zinc-700" />
          <p className="mt-3 text-sm font-medium text-slate-700 dark:text-zinc-200">
            Select a student to view their full parent progress report.
          </p>
        </div>
      ) : (
        <div className="space-y-6 yagpal-enter">
          {/* Student & Parent Header Card */}
          <section className="rounded-xl border border-slate-200 bg-white p-5 dark:border-[#182820] dark:bg-[#070B09] sm:p-6">
            <div className="flex flex-wrap items-start justify-between gap-4 border-b border-slate-100 pb-4 dark:border-zinc-800">
              <div>
                <p className="text-xs font-semibold uppercase tracking-wider text-indigo-600 dark:text-[#00E599]">
                  {report.institute.name} · Parent Academic Summary
                </p>
                <h3 className="mt-1 text-xl font-bold text-slate-950 dark:text-white">
                  {report.student.fullName}
                </h3>
                <p className="mt-1 font-mono text-xs text-slate-500 dark:text-zinc-400 tabular-nums">
                  {report.student.studentCode} · Admitted {formatIstDate(report.student.admissionDate)}
                </p>
              </div>
              <div className="text-left sm:text-right">
                <StatusLabel status={report.student.isActive ? 'ACTIVE' : 'INACTIVE'} />
                <p className="mt-1.5 text-xs font-semibold text-slate-700 dark:text-[#6EE7B7]">
                  {report.academicOverall.testsEvaluated > 0
                    ? computeAcademicStanding(report.academicOverall.overallPercentage)
                    : 'Awaiting Evaluations'}
                </p>
              </div>
            </div>

            <dl className="mt-4 grid grid-cols-1 gap-4 text-sm sm:grid-cols-2 lg:grid-cols-4">
              <div>
                <dt className="text-xs text-slate-500 dark:text-zinc-400">School</dt>
                <dd className="mt-0.5 font-medium text-slate-950 dark:text-white">
                  {report.student.schoolName || 'Not specified'}
                </dd>
              </div>
              <div>
                <dt className="text-xs text-slate-500 dark:text-zinc-400">Class / Grade</dt>
                <dd className="mt-0.5 font-medium text-slate-950 dark:text-white">
                  {report.student.classGrade || 'Not specified'}
                </dd>
              </div>
              <div>
                <dt className="text-xs text-slate-500 dark:text-zinc-400">Parent / Guardian</dt>
                <dd className="mt-0.5 font-medium text-slate-950 dark:text-white">
                  {report.student.parentName} ·{' '}
                  <span className="font-mono text-xs text-slate-600 dark:text-zinc-300">
                    {report.student.parentPhone}
                  </span>
                </dd>
              </div>
              <div>
                <dt className="text-xs text-slate-500 dark:text-zinc-400">Enrolled Batches</dt>
                <dd className="mt-0.5 font-medium text-slate-950 dark:text-white">
                  {report.student.batches.length > 0
                    ? report.student.batches.map((b) => b.name).join(', ')
                    : 'Unassigned'}
                </dd>
              </div>
            </dl>
          </section>

          {/* Overall KPI Strip */}
          <section className="grid grid-cols-2 gap-3 sm:grid-cols-4 sm:gap-4">
            <div className="rounded-xl border border-slate-200 bg-white p-4 dark:border-[#182820] dark:bg-[#070B09]">
              <p className="text-xs text-slate-500 dark:text-zinc-400">Overall Attendance</p>
              <p className="mt-1.5 font-mono text-2xl font-bold text-slate-950 dark:text-[#00E599] tabular-nums">
                {report.attendanceOverall.totalEligibleClasses > 0
                  ? `${report.attendanceOverall.percentage}%`
                  : '—'}
              </p>
              <p className="mt-0.5 font-mono text-xs text-slate-500 dark:text-zinc-400 tabular-nums">
                {report.attendanceOverall.presentClasses}/{report.attendanceOverall.totalEligibleClasses}{' '}
                classes
              </p>
            </div>

            <div className="rounded-xl border border-slate-200 bg-white p-4 dark:border-[#182820] dark:bg-[#070B09]">
              <p className="text-xs text-slate-500 dark:text-zinc-400">Overall Score Avg</p>
              <p className="mt-1.5 font-mono text-2xl font-bold text-indigo-700 dark:text-[#00E599] tabular-nums">
                {report.academicOverall.testsEvaluated > 0
                  ? `${report.academicOverall.overallPercentage}%`
                  : '—'}
              </p>
              <p className="mt-0.5 font-mono text-xs text-slate-500 dark:text-zinc-400 tabular-nums">
                {report.academicOverall.totalMaxMarks > 0
                  ? `${report.academicOverall.totalMarksObtained}/${report.academicOverall.totalMaxMarks} total`
                  : 'No scores yet'}
              </p>
            </div>

            <div className="rounded-xl border border-slate-200 bg-white p-4 dark:border-[#182820] dark:bg-[#070B09]">
              <p className="text-xs text-slate-500 dark:text-zinc-400">Tests Evaluated</p>
              <p className="mt-1.5 font-mono text-2xl font-bold text-slate-950 dark:text-white tabular-nums">
                {report.academicOverall.testsEvaluated}
              </p>
              <p className="mt-0.5 font-mono text-xs text-slate-500 dark:text-zinc-400 tabular-nums">
                {report.academicOverall.publishedTestsCount} published
              </p>
            </div>

            <div className="rounded-xl border border-slate-200 bg-white p-4 dark:border-[#182820] dark:bg-[#070B09]">
              <p className="text-xs text-slate-500 dark:text-zinc-400">Best / Lowest %</p>
              <p className="mt-1.5 font-mono text-2xl font-bold text-slate-950 dark:text-white tabular-nums">
                {report.academicOverall.highestPercentage !== null
                  ? `${report.academicOverall.highestPercentage}%`
                  : '—'}
              </p>
              <p className="mt-0.5 font-mono text-xs text-slate-500 dark:text-zinc-400 tabular-nums">
                Lowest:{' '}
                {report.academicOverall.lowestPercentage !== null
                  ? `${report.academicOverall.lowestPercentage}%`
                  : '—'}
              </p>
            </div>
          </section>

          {/* Subject-Wise All-Subjects Summary */}
          <section className="rounded-xl border border-slate-200 bg-white dark:border-[#182820] dark:bg-[#070B09]">
            <div className="border-b border-slate-100 px-5 py-4 dark:border-zinc-800">
              <h4 className="text-base font-semibold text-slate-950 dark:text-white">
                Subject-Wise Attendance &amp; Academic Performance
              </h4>
              <p className="mt-0.5 text-xs text-slate-500 dark:text-zinc-400">
                Combined attendance and test metrics across all enrolled subjects.
              </p>
            </div>

            {report.subjectSummaries.length === 0 ? (
              <div className="p-8 text-center text-sm text-slate-500 dark:text-zinc-400">
                No subject classes or test records recorded for this student yet.
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-sm">
                  <thead className="border-b border-slate-100 bg-slate-50/70 text-xs text-slate-500 dark:border-zinc-800 dark:bg-[#050807] dark:text-zinc-400">
                    <tr>
                      <th className="px-5 py-3 font-medium">Subject</th>
                      <th className="px-4 py-3 font-medium">Attendance</th>
                      <th className="px-4 py-3 font-medium">Att. Rate</th>
                      <th className="px-4 py-3 font-medium">Tests</th>
                      <th className="px-4 py-3 font-medium">Marks Total</th>
                      <th className="px-4 py-3 font-medium">Avg %</th>
                      <th className="px-5 py-3 font-medium">Highest %</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-zinc-800/80">
                    {report.subjectSummaries.map((sub) => (
                      <tr key={sub.subject} className="hover:bg-slate-50/60 dark:hover:bg-zinc-900/40">
                        <td className="px-5 py-3 font-semibold text-slate-950 dark:text-white">
                          {sub.subject}
                        </td>
                        <td className="px-4 py-3 font-mono text-xs text-slate-600 dark:text-zinc-300 tabular-nums">
                          {sub.eligibleClasses > 0
                            ? `${sub.presentClasses}/${sub.eligibleClasses}`
                            : '—'}
                        </td>
                        <td className="px-4 py-3 font-mono text-xs font-semibold text-slate-900 dark:text-[#00E599] tabular-nums">
                          {sub.eligibleClasses > 0 ? `${sub.attendancePercentage}%` : '—'}
                        </td>
                        <td className="px-4 py-3 font-mono text-xs text-slate-600 dark:text-zinc-300 tabular-nums">
                          {sub.testsCount}
                        </td>
                        <td className="px-4 py-3 font-mono text-xs text-slate-600 dark:text-zinc-300 tabular-nums">
                          {sub.totalMaxMarks > 0
                            ? `${sub.totalMarksObtained}/${sub.totalMaxMarks}`
                            : '—'}
                        </td>
                        <td className="px-4 py-3 font-mono text-xs font-semibold text-indigo-700 dark:text-[#00E599] tabular-nums">
                          {sub.averagePercentage !== null ? `${sub.averagePercentage}%` : '—'}
                        </td>
                        <td className="px-5 py-3 font-mono text-xs text-slate-700 dark:text-zinc-200 tabular-nums">
                          {sub.highestPercentage !== null ? `${sub.highestPercentage}%` : '—'}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>

          {/* Detailed Test-by-Test History */}
          <section className="rounded-xl border border-slate-200 bg-white dark:border-[#182820] dark:bg-[#070B09]">
            <div className="border-b border-slate-100 px-5 py-4 dark:border-zinc-800">
              <h4 className="text-base font-semibold text-slate-950 dark:text-white">
                Detailed Test Breakdown
              </h4>
              <p className="mt-0.5 text-xs text-slate-500 dark:text-zinc-400">
                Complete test-by-test scores and faculty remarks.
              </p>
            </div>

            {report.testDetails.length === 0 ? (
              <div className="p-8 text-center text-sm text-slate-500 dark:text-zinc-400">
                No test evaluations recorded yet.
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-sm">
                  <thead className="border-b border-slate-100 bg-slate-50/70 text-xs text-slate-500 dark:border-zinc-800 dark:bg-[#050807] dark:text-zinc-400">
                    <tr>
                      <th className="px-5 py-3 font-medium">Date</th>
                      <th className="px-4 py-3 font-medium">Test &amp; Batch</th>
                      <th className="px-4 py-3 font-medium">Subject</th>
                      <th className="px-4 py-3 font-medium">Score</th>
                      <th className="px-4 py-3 font-medium">Status</th>
                      <th className="px-5 py-3 font-medium">Remarks</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-zinc-800/80">
                    {report.testDetails.map((t) => (
                      <tr key={t.id} className="hover:bg-slate-50/60 dark:hover:bg-zinc-900/40">
                        <td className="px-5 py-3 font-mono text-xs text-slate-600 dark:text-zinc-400 tabular-nums whitespace-nowrap">
                          {formatIstDate(t.testDate)}
                        </td>
                        <td className="px-4 py-3">
                          <p className="font-medium text-slate-950 dark:text-white">{t.title}</p>
                          <p className="text-xs text-slate-500 dark:text-zinc-400">
                            {t.batchName} · {t.teacherName}
                          </p>
                        </td>
                        <td className="px-4 py-3 text-xs text-slate-700 dark:text-zinc-300">
                          {t.subject}
                        </td>
                        <td className="px-4 py-3 font-mono text-xs font-semibold text-slate-950 dark:text-[#00E599] tabular-nums whitespace-nowrap">
                          {t.marksObtained}/{t.maxMarks} ({t.percentage}%)
                        </td>
                        <td className="px-4 py-3">
                          <StatusLabel status={t.status} />
                        </td>
                        <td className="px-5 py-3 text-xs text-slate-600 dark:text-zinc-300">
                          {t.remarks || '—'}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>

          {/* Owner-only Fee Summary (strictly omitted for Teachers) */}
          {report.feeSummary !== null && (
            <section className="rounded-xl border border-slate-200 bg-white p-5 dark:border-[#182820] dark:bg-[#070B09] sm:p-6">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h4 className="text-base font-semibold text-slate-950 dark:text-white">
                  Fee Account Summary (Owner Only)
                </h4>
                <span className="font-mono text-xs text-slate-500 dark:text-zinc-400">
                  Excluded from Teacher Portal
                </span>
              </div>
              <div className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-4">
                <div>
                  <p className="text-xs text-slate-500 dark:text-zinc-400">Total Billed</p>
                  <p className="mt-1 font-mono text-lg font-bold text-slate-950 dark:text-white tabular-nums">
                    {formatInr(report.feeSummary.totalBilled)}
                  </p>
                </div>
                <div>
                  <p className="text-xs text-slate-500 dark:text-zinc-400">Total Paid</p>
                  <p className="mt-1 font-mono text-lg font-bold text-emerald-700 dark:text-[#00E599] tabular-nums">
                    {formatInr(report.feeSummary.totalPaid)}
                  </p>
                </div>
                <div>
                  <p className="text-xs text-slate-500 dark:text-zinc-400">Remaining Balance</p>
                  <p className="mt-1 font-mono text-lg font-bold text-amber-700 dark:text-amber-300 tabular-nums">
                    {formatInr(report.feeSummary.remainingBalance)}
                  </p>
                </div>
                <div>
                  <p className="text-xs text-slate-500 dark:text-zinc-400">Overdue Records</p>
                  <p className="mt-1 font-mono text-lg font-bold text-red-700 dark:text-rose-400 tabular-nums">
                    {report.feeSummary.overdueCount}
                  </p>
                </div>
              </div>
            </section>
          )}
        </div>
      )}
    </div>
  );
}
