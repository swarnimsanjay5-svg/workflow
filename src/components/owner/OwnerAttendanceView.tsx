import { useCallback, useEffect, useState } from 'react';
import { Download, Edit3, FileText } from 'lucide-react';
import { useAuth } from '../../hooks/useAuth.tsx';
import { apiRequest } from '../../lib/supabase.ts';
import {
  formatIstDate,
  formatTime12h,
  todayIstDate,
} from '../../shared/coachflowRules.ts';
import type {
  AttendanceRow,
  BatchSummary,
  StudentRecord,
  TeacherRecord,
} from '../../shared/types.ts';
import { exportAttendanceToExcel, exportAttendanceToPdf } from '../../utils/attendanceExport.ts';
import { StatusLabel } from '../shared/StatusLabel.tsx';
import { useToast } from '../shared/ToastProvider.tsx';

const inputCls =
  'rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-950 focus:border-indigo-600 focus:outline-none dark:border-zinc-700 dark:bg-[#000000] dark:text-white dark:focus:border-[#00E599]';

export function OwnerAttendanceView() {
  const { accessToken, user } = useAuth();
  const { showToast } = useToast();
  const [records, setRecords] = useState<AttendanceRow[]>([]);
  const [summary, setSummary] = useState({
    totalEligibleClasses: 0,
    presentClasses: 0,
    absentClasses: 0,
    percentage: 0,
  });
  const [batches, setBatches] = useState<BatchSummary[]>([]);
  const [students, setStudents] = useState<StudentRecord[]>([]);
  const [teachers, setTeachers] = useState<TeacherRecord[]>([]);

  const [batchId, setBatchId] = useState('');
  const [studentId, setStudentId] = useState('');
  const [teacherId, setTeacherId] = useState('');
  const [subject, setSubject] = useState('');
  const [dateFilter, setDateFilter] = useState('');
  const [monthFilter, setMonthFilter] = useState('');
  const [startDate, setStartDate] = useState('');
  const [endDate, setEndDate] = useState('');
  const [loading, setLoading] = useState(true);
  const [feedback, setFeedback] = useState<string | null>(null);

  const [correctingRow, setCorrectingRow] = useState<AttendanceRow | null>(null);
  const [newStatus, setNewStatus] = useState<'PRESENT' | 'ABSENT'>('PRESENT');
  const [correctionReason, setCorrectionReason] = useState('');

  const loadFilters = useCallback(async () => {
    const [bRes, sRes, tRes] = await Promise.all([
      apiRequest<{ batches: BatchSummary[] }>('/api/owner/batches', { accessToken }),
      apiRequest<{ students: StudentRecord[] }>('/api/owner/students', { accessToken }),
      apiRequest<{ teachers: TeacherRecord[] }>('/api/owner/teachers', { accessToken }),
    ]);
    if (bRes.ok && bRes.data) setBatches(bRes.data.batches);
    if (sRes.ok && sRes.data) setStudents(sRes.data.students);
    if (tRes.ok && tRes.data) setTeachers(tRes.data.teachers);
  }, [accessToken]);

  const loadAttendance = useCallback(async () => {
    setLoading(true);
    const params = new URLSearchParams();
    if (batchId) params.set('batchId', batchId);
    if (studentId) params.set('studentId', studentId);
    if (teacherId) params.set('teacherId', teacherId);
    if (subject.trim()) params.set('subject', subject.trim());
    if (dateFilter) params.set('date', dateFilter);
    if (monthFilter) params.set('month', monthFilter);
    if (startDate) params.set('startDate', startDate);
    if (endDate) params.set('endDate', endDate);

    const res = await apiRequest<{
      records: AttendanceRow[];
      summary: typeof summary;
    }>(`/api/owner/attendance?${params.toString()}`, { accessToken });

    if (res.ok && res.data) {
      setRecords(res.data.records);
      setSummary(res.data.summary);
    }
    setLoading(false);
  }, [
    accessToken,
    batchId,
    studentId,
    teacherId,
    subject,
    dateFilter,
    monthFilter,
    startDate,
    endDate,
  ]);

  useEffect(() => {
    void loadFilters();
  }, [loadFilters]);

  useEffect(() => {
    void loadAttendance();
  }, [loadAttendance]);

  const applyAdmissionToCurrentPreset = () => {
    const selected = students.find((s) => s.id === studentId);
    if (!selected) {
      setFeedback('Select a student first to use the Admission-to-Current preset.');
      return;
    }
    setDateFilter('');
    setMonthFilter('');
    setStartDate(selected.admissionDate);
    setEndDate(todayIstDate());
    setFeedback(null);
  };

  const buildFilterSummary = (): string => {
    const parts: string[] = [];
    if (studentId) {
      const s = students.find((x) => x.id === studentId);
      parts.push(`Student: ${s ? `${s.fullName} (${s.studentCode})` : studentId}`);
    }
    if (batchId) {
      const b = batches.find((x) => x.id === batchId);
      parts.push(`Batch: ${b?.name ?? batchId}`);
    }
    if (monthFilter) parts.push(`Month: ${monthFilter}`);
    if (dateFilter) parts.push(`Date: ${dateFilter}`);
    if (startDate || endDate) parts.push(`Range: ${startDate || 'Start'} to ${endDate || 'Today'}`);
    return parts.length > 0 ? parts.join(' | ') : 'All Institute Attendance Records';
  };

  const handleCorrectSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!correctingRow) return;
    const res = await apiRequest(`/api/owner/attendance/${correctingRow.id}`, {
      method: 'PATCH',
      accessToken,
      body: JSON.stringify({ status: newStatus, reason: correctionReason }),
    });
    if (res.ok) {
      setCorrectingRow(null);
      setCorrectionReason('');
      setFeedback('Attendance corrected and logged in audit history.');
      showToast({ type: 'success', title: 'Attendance corrected' });
      await loadAttendance();
    } else {
      showToast({ type: 'error', title: 'Correction failed', message: res.error });
    }
  };

  const exportMeta = {
    instituteName: user?.institute.name ?? 'Work Flow Institute',
    filterSummary: buildFilterSummary(),
    totalEligible: summary.totalEligibleClasses,
    presentCount: summary.presentClasses,
    absentCount: summary.absentClasses,
    attendancePercentage: summary.percentage,
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="text-xl font-bold text-slate-950 dark:text-white">
            Attendance &amp; Exports
          </h2>
          <p className="mt-0.5 text-sm text-slate-600 dark:text-zinc-400">
            Filter by student, batch, subject, teacher, month, or date range and export to Excel or
            PDF.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            disabled={records.length === 0}
            onClick={() => {
              exportAttendanceToExcel(records, exportMeta);
              showToast({ type: 'success', title: 'Attendance Excel downloaded' });
            }}
            className="inline-flex min-h-[42px] items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50 dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-200 whitespace-nowrap"
          >
            <Download className="h-3.5 w-3.5" />
            <span>Export Excel (.xlsx)</span>
          </button>
          <button
            type="button"
            disabled={records.length === 0}
            onClick={() => {
              exportAttendanceToPdf(records, exportMeta);
              showToast({ type: 'success', title: 'Attendance PDF downloaded' });
            }}
            className="inline-flex min-h-[42px] items-center gap-1.5 rounded-lg bg-slate-950 px-3.5 py-2 text-xs font-semibold text-white hover:bg-slate-800 disabled:opacity-50 dark:bg-[#00E599] dark:text-black whitespace-nowrap"
          >
            <FileText className="h-3.5 w-3.5" />
            <span>Export PDF</span>
          </button>
        </div>
      </div>

      {feedback && (
        <div
          role="status"
          className="rounded-xl border border-indigo-200 bg-indigo-50 px-4 py-3 text-sm text-indigo-900 dark:border-[#00E599]/40 dark:bg-[#00E599]/10 dark:text-[#00E599]"
        >
          {feedback}
        </div>
      )}

      {/* Filter Grid */}
      <section className="rounded-xl border border-slate-200 bg-white p-5 space-y-4 dark:border-[#182820] dark:bg-[#070B09]">
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <select
            aria-label="Filter by batch"
            value={batchId}
            onChange={(e) => setBatchId(e.target.value)}
            className={inputCls}
          >
            <option value="">All Batches</option>
            {batches.map((b) => (
              <option key={b.id} value={b.id}>
                {b.name}
              </option>
            ))}
          </select>

          <select
            aria-label="Filter by student"
            value={studentId}
            onChange={(e) => setStudentId(e.target.value)}
            className={inputCls}
          >
            <option value="">All Students</option>
            {students.map((s) => (
              <option key={s.id} value={s.id}>
                {s.fullName} ({s.studentCode})
              </option>
            ))}
          </select>

          <select
            aria-label="Filter by teacher"
            value={teacherId}
            onChange={(e) => setTeacherId(e.target.value)}
            className={inputCls}
          >
            <option value="">All Teachers</option>
            {teachers.map((t) => (
              <option key={t.id} value={t.id}>
                {t.fullName}
              </option>
            ))}
          </select>

          <input
            aria-label="Filter by subject"
            value={subject}
            onChange={(e) => setSubject(e.target.value)}
            placeholder="Subject (exact match)"
            className={inputCls}
          />

          <input
            type="date"
            aria-label="Filter by specific date"
            value={dateFilter}
            onChange={(e) => setDateFilter(e.target.value)}
            className={inputCls}
          />

          <input
            type="month"
            aria-label="Filter by month"
            value={monthFilter}
            onChange={(e) => setMonthFilter(e.target.value)}
            className={inputCls}
          />

          <input
            type="date"
            aria-label="Custom start date"
            value={startDate}
            onChange={(e) => setStartDate(e.target.value)}
            className={inputCls}
          />

          <input
            type="date"
            aria-label="Custom end date"
            value={endDate}
            onChange={(e) => setEndDate(e.target.value)}
            className={inputCls}
          />
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-100 pt-3 dark:border-zinc-800">
          <div className="flex flex-wrap items-center gap-4 font-mono text-xs tabular-nums text-slate-700 dark:text-zinc-300">
            <span>Eligible: {summary.totalEligibleClasses}</span>
            <span className="text-emerald-700 dark:text-[#00E599]">
              Present: {summary.presentClasses}
            </span>
            <span className="text-red-700 dark:text-rose-400">Absent: {summary.absentClasses}</span>
            <span className="font-bold text-slate-950 dark:text-white">
              Rate: {summary.percentage}%
            </span>
          </div>
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={applyAdmissionToCurrentPreset}
              className="min-h-[36px] rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-zinc-700 dark:text-zinc-200 dark:hover:bg-zinc-900"
            >
              Admission Date → Today
            </button>
            <button
              type="button"
              onClick={() => {
                setBatchId('');
                setStudentId('');
                setTeacherId('');
                setSubject('');
                setDateFilter('');
                setMonthFilter('');
                setStartDate('');
                setEndDate('');
              }}
              className="min-h-[36px] rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-zinc-700 dark:text-zinc-200 dark:hover:bg-zinc-900"
            >
              Reset Filters
            </button>
          </div>
        </div>
      </section>

      {/* Attendance Table */}
      <div className="rounded-xl border border-slate-200 bg-white overflow-x-auto dark:border-[#182820] dark:bg-[#070B09]">
        {loading ? (
          <div className="p-6 text-sm text-slate-500 dark:text-zinc-400">
            Loading attendance records...
          </div>
        ) : records.length === 0 ? (
          <div className="p-10 text-center text-sm text-slate-500 dark:text-zinc-400">
            No attendance records match your selected filters.
          </div>
        ) : (
          <table className="w-full text-left text-sm">
            <thead className="border-b border-slate-100 bg-slate-50/60 text-xs text-slate-500 dark:border-zinc-800 dark:bg-[#050807] dark:text-zinc-400">
              <tr>
                <th className="px-5 py-3 font-medium">Date &amp; Time</th>
                <th className="px-5 py-3 font-medium">Student</th>
                <th className="px-5 py-3 font-medium">Batch &amp; Subject</th>
                <th className="px-5 py-3 font-medium">Teacher</th>
                <th className="px-5 py-3 font-medium">Attendance</th>
                <th className="px-5 py-3 text-right font-medium">Correction</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-zinc-800/80">
              {records.map((r) => (
                <tr key={r.id} className="hover:bg-slate-50/60 dark:hover:bg-zinc-900/40">
                  <td className="px-5 py-3 font-mono text-xs text-slate-600 dark:text-zinc-300 tabular-nums whitespace-nowrap">
                    <div>{formatIstDate(r.classDate)}</div>
                    <div className="text-slate-400 dark:text-zinc-500">
                      {formatTime12h(r.startTime)} – {formatTime12h(r.endTime)}
                    </div>
                  </td>
                  <td className="px-5 py-3">
                    <p className="font-medium text-slate-950 dark:text-white">{r.studentName}</p>
                    <p className="font-mono text-xs text-slate-500 dark:text-[#00E599]">
                      {r.studentCode}
                    </p>
                  </td>
                  <td className="px-5 py-3 text-xs text-slate-700 dark:text-zinc-300">
                    <p className="font-medium">{r.batchName}</p>
                    <p className="text-slate-500 dark:text-zinc-400">{r.subject}</p>
                  </td>
                  <td className="px-5 py-3 text-xs text-slate-700 dark:text-zinc-300">
                    {r.teacherName}
                  </td>
                  <td className="px-5 py-3">
                    <StatusLabel status={r.status} />
                  </td>
                  <td className="px-5 py-3 text-right">
                    <button
                      type="button"
                      onClick={() => {
                        setCorrectingRow(r);
                        setNewStatus(r.status === 'PRESENT' ? 'ABSENT' : 'PRESENT');
                        setCorrectionReason('');
                      }}
                      className="inline-flex items-center gap-1 text-xs font-medium text-indigo-700 hover:underline dark:text-[#00E599]"
                    >
                      <Edit3 className="h-3 w-3" />
                      <span>Correct</span>
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>

      {correctingRow && (
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 backdrop-blur-xs"
        >
          <form
            onSubmit={handleCorrectSubmit}
            className="yagpal-toast w-full max-w-md rounded-xl border border-slate-200 bg-white p-6 space-y-4 shadow-2xl dark:border-[#182820] dark:bg-[#070B09]"
          >
            <h3 className="text-lg font-semibold text-slate-950 dark:text-white">
              Correct Attendance — {correctingRow.studentName}
            </h3>
            <p className="text-xs text-slate-600 dark:text-zinc-400">
              {correctingRow.subject} · {formatIstDate(correctingRow.classDate)}
            </p>
            <div>
              <label
                htmlFor="att-status-edit"
                className="block text-xs font-medium text-slate-700 dark:text-zinc-300"
              >
                New Status
              </label>
              <select
                id="att-status-edit"
                value={newStatus}
                onChange={(e) => setNewStatus(e.target.value as 'PRESENT' | 'ABSENT')}
                className={`mt-1 w-full ${inputCls}`}
              >
                <option value="PRESENT">Present</option>
                <option value="ABSENT">Absent</option>
              </select>
            </div>
            <div>
              <label
                htmlFor="att-reason"
                className="block text-xs font-medium text-slate-700 dark:text-zinc-300"
              >
                Audit Reason (required)
              </label>
              <input
                id="att-reason"
                required
                value={correctionReason}
                onChange={(e) => setCorrectionReason(e.target.value)}
                placeholder="Medical note / Late entry verification..."
                className={`mt-1 w-full ${inputCls}`}
              />
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setCorrectingRow(null)}
                className="min-h-[40px] rounded-lg border border-slate-200 px-4 py-2 text-xs font-medium text-slate-700 dark:border-zinc-700 dark:text-zinc-300"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="min-h-[40px] rounded-lg bg-slate-950 px-4 py-2 text-xs font-semibold text-white dark:bg-[#00E599] dark:text-black"
              >
                Save Correction
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
