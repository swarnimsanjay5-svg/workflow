import { useCallback, useEffect, useState } from 'react';
import { ClipboardEdit, Edit3, FileDown, Plus, Send, XCircle } from 'lucide-react';
import { useAuth } from '../../hooks/useAuth.tsx';
import { apiRequest } from '../../lib/supabase.ts';
import {
  formatIstDate,
  formatTime12h,
  todayIstDate,
  validateTestMarks,
} from '../../shared/coachflowRules.ts';
import type { TestRecord } from '../../shared/types.ts';
import { exportIndividualTestReportPdf } from '../../utils/reportExport.ts';
import { StatusLabel } from '../shared/StatusLabel.tsx';
import { useToast } from '../shared/ToastProvider.tsx';

interface AssignedBatchOption {
  assignmentId: string;
  batchId: string;
  batchName: string;
  subject: string;
}

interface MarksRosterItem {
  studentId: string;
  studentCode: string;
  fullName: string;
  schoolName?: string | null;
  classGrade?: string | null;
  marksObtained: string;
  remarks: string;
  status: 'DRAFT' | 'PUBLISHED';
}

const inputCls =
  'mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-950 focus:border-indigo-600 focus:outline-none dark:border-zinc-700 dark:bg-[#000000] dark:text-white dark:focus:border-[#00E599]';

export function TeacherTestsView() {
  const { accessToken, user } = useAuth();
  const { showToast } = useToast();
  const [tests, setTests] = useState<TestRecord[]>([]);
  const [batches, setBatches] = useState<AssignedBatchOption[]>([]);
  const [loading, setLoading] = useState(true);
  const [feedback, setFeedback] = useState<{ type: 'error' | 'success'; text: string } | null>(
    null,
  );

  // Create / Edit Test form
  const [showForm, setShowForm] = useState(false);
  const [editingTest, setEditingTest] = useState<TestRecord | null>(null);
  const [batchId, setBatchId] = useState('');
  const [subject, setSubject] = useState('');
  const [title, setTitle] = useState('');
  const [testDate, setTestDate] = useState(todayIstDate());
  const [startTime, setStartTime] = useState('10:00');
  const [maxMarks, setMaxMarks] = useState('100');
  const [syllabus, setSyllabus] = useState('');
  const [instructions, setInstructions] = useState('');

  // Marks Entry panel
  const [gradingTest, setGradingTest] = useState<TestRecord | null>(null);
  const [marksRoster, setMarksRoster] = useState<MarksRosterItem[]>([]);

  const loadAll = useCallback(async () => {
    setLoading(true);
    const [tRes, bRes] = await Promise.all([
      apiRequest<{ tests: TestRecord[] }>('/api/teacher/tests', { accessToken }),
      apiRequest<{ batches: AssignedBatchOption[] }>('/api/teacher/batches', { accessToken }),
    ]);
    if (tRes.ok && tRes.data) setTests(tRes.data.tests);
    if (bRes.ok && bRes.data) setBatches(bRes.data.batches);
    setLoading(false);
  }, [accessToken]);

  useEffect(() => {
    void loadAll();
  }, [loadAll]);

  const openCreateForm = () => {
    setEditingTest(null);
    const first = batches[0];
    setBatchId(first?.batchId ?? '');
    setSubject(first?.subject ?? '');
    setTitle('');
    setTestDate(todayIstDate());
    setStartTime('10:00');
    setMaxMarks('100');
    setSyllabus('');
    setInstructions('');
    setShowForm(true);
  };

  const openEditForm = (t: TestRecord) => {
    setEditingTest(t);
    setBatchId(t.batchId);
    setSubject(t.subject);
    setTitle(t.title);
    setTestDate(t.testDate);
    setStartTime(t.startTime.slice(0, 5));
    setMaxMarks(String(t.maxMarks));
    setSyllabus(t.syllabus ?? '');
    setInstructions(t.instructions ?? '');
    setShowForm(true);
  };

  const handleSaveTest = async (e: React.FormEvent) => {
    e.preventDefault();
    setFeedback(null);
    const maxNum = Number(maxMarks);
    if (!Number.isFinite(maxNum) || maxNum <= 0) {
      setFeedback({ type: 'error', text: 'Maximum marks must be greater than zero.' });
      return;
    }

    const res = editingTest
      ? await apiRequest(`/api/teacher/tests/${editingTest.id}`, {
          method: 'PATCH',
          accessToken,
          body: JSON.stringify({
            title,
            testDate,
            startTime,
            maxMarks: maxNum,
            syllabus: syllabus || null,
            instructions: instructions || null,
          }),
        })
      : await apiRequest('/api/teacher/tests', {
          method: 'POST',
          accessToken,
          body: JSON.stringify({
            batchId,
            subject,
            title,
            testDate,
            startTime,
            maxMarks: maxNum,
            syllabus: syllabus || null,
            instructions: instructions || null,
          }),
        });

    if (!res.ok) {
      setFeedback({ type: 'error', text: res.error ?? 'Unable to save test.' });
      showToast({ type: 'error', title: 'Test save failed', message: res.error });
      return;
    }

    setShowForm(false);
    const msg = editingTest
      ? 'Test updated and students notified.'
      : 'Test created and notice published to students.';
    setFeedback({ type: 'success', text: msg });
    showToast({ type: 'success', title: msg, message: title });
    await loadAll();
  };

  const handleCancelTest = async (t: TestRecord) => {
    const res = await apiRequest(`/api/teacher/tests/${t.id}`, {
      method: 'PATCH',
      accessToken,
      body: JSON.stringify({ status: 'CANCELLED' }),
    });
    if (res.ok) {
      setFeedback({ type: 'success', text: `Test "${t.title}" cancelled.` });
      showToast({ type: 'info', title: 'Test cancelled', message: t.title });
      await loadAll();
    }
  };

  const openMarksEntry = async (t: TestRecord) => {
    setFeedback(null);
    const res = await apiRequest<{
      students: Array<{
        studentId: string;
        studentCode: string;
        fullName: string;
        schoolName?: string | null;
        classGrade?: string | null;
        marksObtained: number | null;
        remarks: string;
        status: 'DRAFT' | 'PUBLISHED';
      }>;
    }>(`/api/teacher/tests/${t.id}/results`, { accessToken });

    if (!res.ok || !res.data) {
      setFeedback({ type: 'error', text: res.error ?? 'Unable to open student marks roster.' });
      return;
    }

    setGradingTest(t);
    setMarksRoster(
      res.data.students.map((s) => ({
        studentId: s.studentId,
        studentCode: s.studentCode,
        fullName: s.fullName,
        schoolName: s.schoolName,
        classGrade: s.classGrade,
        marksObtained: s.marksObtained !== null ? String(s.marksObtained) : '',
        remarks: s.remarks ?? '',
        status: s.status,
      })),
    );
  };

  const handleSaveMarks = async (publish: boolean) => {
    if (!gradingTest) return;
    setFeedback(null);

    const payloadResults: Array<{ studentId: string; marksObtained: number; remarks: string }> =
      [];

    for (const row of marksRoster) {
      if (row.marksObtained.trim() === '') {
        if (publish) {
          setFeedback({
            type: 'error',
            text: `Enter marks for ${row.fullName} before publishing results.`,
          });
          return;
        }
        continue;
      }
      const val = Number(row.marksObtained);
      const check = validateTestMarks(val, gradingTest.maxMarks);
      if (!check.valid) {
        setFeedback({ type: 'error', text: `${row.fullName}: ${check.error}` });
        return;
      }
      payloadResults.push({
        studentId: row.studentId,
        marksObtained: val,
        remarks: row.remarks,
      });
    }

    const res = await apiRequest<{ message: string }>(
      `/api/teacher/tests/${gradingTest.id}/results`,
      {
        method: 'POST',
        accessToken,
        body: JSON.stringify({ publish, results: payloadResults }),
      },
    );

    if (!res.ok) {
      setFeedback({ type: 'error', text: res.error ?? 'Failed to save marks.' });
      showToast({ type: 'error', title: 'Marks save failed', message: res.error });
      return;
    }

    const msg = res.data?.message ?? 'Marks saved.';
    setFeedback({ type: 'success', text: msg });
    showToast({
      type: 'success',
      title: publish ? 'Results published' : 'Draft marks saved',
      message: msg,
    });
    if (publish) {
      setGradingTest(null);
    }
    await loadAll();
  };

  const handleExportStudentPdf = (row: MarksRosterItem) => {
    if (!gradingTest || row.marksObtained.trim() === '') return;
    const val = Number(row.marksObtained);
    const check = validateTestMarks(val, gradingTest.maxMarks);
    if (!check.valid) {
      showToast({ type: 'error', title: 'Invalid marks', message: check.error });
      return;
    }

    const numericScores = marksRoster
      .map((item) => Number(item.marksObtained))
      .filter((n, idx) => marksRoster[idx].marksObtained.trim() !== '' && Number.isFinite(n));
    const classAverage =
      numericScores.length > 0
        ? Number((numericScores.reduce((a, b) => a + b, 0) / numericScores.length).toFixed(1))
        : null;

    const percentage =
      gradingTest.maxMarks > 0 ? Number(((val / gradingTest.maxMarks) * 100).toFixed(1)) : 0;

    exportIndividualTestReportPdf({
      instituteName: user?.institute.name ?? 'Work Flow Institute',
      testTitle: gradingTest.title,
      subject: gradingTest.subject,
      batchName: gradingTest.batchName,
      teacherName: user?.fullName ?? gradingTest.teacherName,
      testDate: gradingTest.testDate,
      startTime: gradingTest.startTime,
      maxMarks: gradingTest.maxMarks,
      classAverageMarks: classAverage,
      studentName: row.fullName,
      studentCode: row.studentCode,
      schoolName: row.schoolName,
      classGrade: row.classGrade,
      marksObtained: val,
      percentage,
      resultStatus: row.status,
      remarks: row.remarks,
    });

    showToast({
      type: 'success',
      title: 'Individual PDF downloaded',
      message: `${row.fullName} · ${gradingTest.title}`,
    });
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="text-xl font-bold text-slate-950 dark:text-white">
            Tests, Notices &amp; Individual PDF Reports
          </h2>
          <p className="mt-0.5 text-sm text-slate-600 dark:text-zinc-400">
            Publish test notices, record marks as drafts or final scores, and export individual PDF
            report cards.
          </p>
        </div>
        <button
          type="button"
          disabled={batches.length === 0}
          onClick={openCreateForm}
          className="inline-flex min-h-[42px] items-center gap-1.5 rounded-lg bg-slate-950 px-4 py-2 text-xs font-semibold text-white hover:bg-slate-800 disabled:opacity-50 dark:bg-[#00E599] dark:text-black whitespace-nowrap"
        >
          <Plus className="h-4 w-4" />
          <span>Schedule Test</span>
        </button>
      </div>

      {feedback && (
        <div
          role="status"
          className={`rounded-xl border px-4 py-3 text-sm ${
            feedback.type === 'error'
              ? 'border-red-200 bg-red-50 text-red-800 dark:border-red-500/40 dark:bg-red-950/30 dark:text-red-200'
              : 'border-emerald-200 bg-emerald-50 text-emerald-800 dark:border-[#00E599]/40 dark:bg-[#00E599]/10 dark:text-[#00E599]'
          }`}
        >
          {feedback.text}
        </div>
      )}

      {showForm && (
        <form
          onSubmit={handleSaveTest}
          className="yagpal-enter rounded-xl border border-slate-200 bg-white p-5 space-y-4 dark:border-[#182820] dark:bg-[#070B09] sm:p-6"
        >
          <h3 className="text-base font-semibold text-slate-950 dark:text-white">
            {editingTest ? `Edit Test — ${editingTest.title}` : 'Create & Publish Test Notice'}
          </h3>
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
            {!editingTest && (
              <div>
                <label
                  htmlFor="tst-batch"
                  className="block text-xs font-medium text-slate-700 dark:text-zinc-300"
                >
                  Assigned Batch &amp; Subject
                </label>
                <select
                  id="tst-batch"
                  required
                  value={`${batchId}::${subject}`}
                  onChange={(e) => {
                    const [bId, sub] = e.target.value.split('::');
                    setBatchId(bId || '');
                    setSubject(sub || '');
                  }}
                  className={inputCls}
                >
                  {batches.map((b) => (
                    <option key={b.assignmentId} value={`${b.batchId}::${b.subject}`}>
                      {b.batchName} — {b.subject}
                    </option>
                  ))}
                </select>
              </div>
            )}
            <div>
              <label
                htmlFor="tst-title"
                className="block text-xs font-medium text-slate-700 dark:text-zinc-300"
              >
                Test Name
              </label>
              <input
                id="tst-title"
                required
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="Unit Test 2 — Kinematics"
                className={inputCls}
              />
            </div>
            <div>
              <label
                htmlFor="tst-max"
                className="block text-xs font-medium text-slate-700 dark:text-zinc-300"
              >
                Maximum Marks
              </label>
              <input
                id="tst-max"
                type="number"
                min="1"
                required
                value={maxMarks}
                onChange={(e) => setMaxMarks(e.target.value)}
                className={`${inputCls} font-mono`}
              />
            </div>
            <div>
              <label
                htmlFor="tst-date"
                className="block text-xs font-medium text-slate-700 dark:text-zinc-300"
              >
                Test Date
              </label>
              <input
                id="tst-date"
                type="date"
                required
                value={testDate}
                onChange={(e) => setTestDate(e.target.value)}
                className={inputCls}
              />
            </div>
            <div>
              <label
                htmlFor="tst-time"
                className="block text-xs font-medium text-slate-700 dark:text-zinc-300"
              >
                Starting Time (IST)
              </label>
              <input
                id="tst-time"
                type="time"
                required
                value={startTime}
                onChange={(e) => setStartTime(e.target.value)}
                className={inputCls}
              />
            </div>
            <div>
              <label
                htmlFor="tst-syllabus"
                className="block text-xs font-medium text-slate-700 dark:text-zinc-300"
              >
                Syllabus / Chapters
              </label>
              <input
                id="tst-syllabus"
                value={syllabus}
                onChange={(e) => setSyllabus(e.target.value)}
                placeholder="Chapters 1–3, Motion in a Plane"
                className={inputCls}
              />
            </div>
          </div>
          <div>
            <label
              htmlFor="tst-inst"
              className="block text-xs font-medium text-slate-700 dark:text-zinc-300"
            >
              Teacher Instructions
            </label>
            <input
              id="tst-inst"
              value={instructions}
              onChange={(e) => setInstructions(e.target.value)}
              placeholder="Bring graph paper; no calculators allowed."
              className={inputCls}
            />
          </div>
          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setShowForm(false)}
              className="min-h-[40px] rounded-lg border border-slate-200 px-4 py-2 text-xs font-medium text-slate-700 dark:border-zinc-700 dark:text-zinc-300"
            >
              Cancel
            </button>
            <button
              type="submit"
              className="min-h-[40px] rounded-lg bg-indigo-600 px-4 py-2 text-xs font-semibold text-white dark:bg-[#00E599] dark:text-black"
            >
              {editingTest ? 'Update Test' : 'Publish Test Notice'}
            </button>
          </div>
        </form>
      )}

      {/* Marks Entry & Individual PDF Export Drawer */}
      {gradingTest && (
        <section className="yagpal-enter rounded-xl border border-indigo-600 bg-white p-5 space-y-4 dark:border-[#00E599] dark:bg-[#070B09] sm:p-6">
          <div className="flex flex-wrap items-center justify-between gap-4 border-b border-slate-100 pb-4 dark:border-zinc-800">
            <div>
              <h3 className="text-lg font-bold text-slate-950 dark:text-white">
                Enter Marks &amp; Export PDFs — {gradingTest.title}
              </h3>
              <p className="font-mono text-xs text-slate-600 dark:text-zinc-400">
                {gradingTest.batchName} · {gradingTest.subject} · Max Marks: {gradingTest.maxMarks}
              </p>
            </div>
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={() => setGradingTest(null)}
                className="min-h-[38px] rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-medium text-slate-700 dark:border-zinc-700 dark:text-zinc-300"
              >
                Close
              </button>
              <button
                type="button"
                onClick={() => void handleSaveMarks(false)}
                className="min-h-[38px] rounded-lg border border-slate-200 bg-white px-3.5 py-1.5 text-xs font-semibold text-slate-950 hover:bg-slate-50 dark:border-zinc-700 dark:bg-zinc-900 dark:text-white"
              >
                Save Draft
              </button>
              <button
                type="button"
                onClick={() => void handleSaveMarks(true)}
                className="inline-flex min-h-[38px] items-center gap-1.5 rounded-lg bg-indigo-600 px-4 py-1.5 text-xs font-semibold text-white hover:bg-indigo-700 dark:bg-[#00E599] dark:text-black"
              >
                <Send className="h-3.5 w-3.5" />
                <span>Publish Results</span>
              </button>
            </div>
          </div>

          {marksRoster.length === 0 ? (
            <p className="text-sm text-slate-500 dark:text-zinc-400">
              No students enrolled in this batch.
            </p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead className="border-b border-slate-100 text-xs text-slate-500 dark:border-zinc-800 dark:text-zinc-400">
                  <tr>
                    <th className="py-2 pr-3 font-medium">Student</th>
                    <th className="py-2 px-3 font-medium">Marks (0 – {gradingTest.maxMarks})</th>
                    <th className="py-2 px-3 font-medium">Remarks</th>
                    <th className="py-2 px-3 font-medium">Status</th>
                    <th className="py-2 pl-3 text-right font-medium">Individual PDF</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-zinc-800/80">
                  {marksRoster.map((row) => (
                    <tr key={row.studentId}>
                      <td className="py-2.5 pr-3">
                        <p className="font-medium text-slate-950 dark:text-white">
                          {row.fullName}
                        </p>
                        <p className="font-mono text-xs text-slate-500 dark:text-zinc-400">
                          {row.studentCode}
                          {row.classGrade ? ` · ${row.classGrade}` : ''}
                        </p>
                      </td>
                      <td className="py-2.5 px-3">
                        <input
                          type="number"
                          min="0"
                          max={gradingTest.maxMarks}
                          step="0.5"
                          aria-label={`Marks for ${row.fullName}`}
                          value={row.marksObtained}
                          onChange={(e) =>
                            setMarksRoster((prev) =>
                              prev.map((item) =>
                                item.studentId === row.studentId
                                  ? { ...item, marksObtained: e.target.value }
                                  : item,
                              ),
                            )
                          }
                          className="w-24 rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 font-mono text-sm text-slate-950 dark:border-zinc-700 dark:bg-[#000000] dark:text-white"
                        />
                      </td>
                      <td className="py-2.5 px-3">
                        <input
                          aria-label={`Remarks for ${row.fullName}`}
                          value={row.remarks}
                          onChange={(e) =>
                            setMarksRoster((prev) =>
                              prev.map((item) =>
                                item.studentId === row.studentId
                                  ? { ...item, remarks: e.target.value }
                                  : item,
                              ),
                            )
                          }
                          placeholder="Optional note"
                          className="w-full min-w-[140px] rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-sm text-slate-950 dark:border-zinc-700 dark:bg-[#000000] dark:text-white"
                        />
                      </td>
                      <td className="py-2.5 px-3">
                        <StatusLabel status={row.status} />
                      </td>
                      <td className="py-2.5 pl-3 text-right">
                        <button
                          type="button"
                          disabled={row.marksObtained.trim() === ''}
                          onClick={() => handleExportStudentPdf(row)}
                          className="inline-flex min-h-[34px] items-center gap-1 rounded-lg border border-slate-200 px-2.5 py-1 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-40 dark:border-zinc-700 dark:text-[#00E599] dark:hover:border-[#00E599]/50 whitespace-nowrap"
                        >
                          <FileDown className="h-3.5 w-3.5" />
                          <span>PDF</span>
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>
      )}

      {/* Tests List */}
      {loading ? (
        <div className="rounded-xl border border-slate-200 bg-white p-6 text-sm text-slate-500 dark:border-[#182820] dark:bg-[#070B09] dark:text-zinc-400">
          Loading tests...
        </div>
      ) : tests.length === 0 ? (
        <div className="rounded-xl border border-slate-200 bg-white p-10 text-center text-sm text-slate-500 dark:border-[#182820] dark:bg-[#070B09] dark:text-zinc-400">
          No tests scheduled yet.
        </div>
      ) : (
        <div className="space-y-3">
          {tests.map((t) => (
            <div
              key={t.id}
              className="flex flex-wrap items-center justify-between gap-4 rounded-xl border border-slate-200 bg-white p-5 dark:border-[#182820] dark:bg-[#070B09]"
            >
              <div>
                <div className="flex flex-wrap items-center gap-2">
                  <span className="text-base font-semibold text-slate-950 dark:text-white">
                    {t.title}
                  </span>
                  <StatusLabel status={t.status} />
                  {t.resultsPublished && <StatusLabel status="PUBLISHED" />}
                </div>
                <p className="mt-1 text-xs text-slate-600 dark:text-zinc-400">
                  {t.batchName} · {t.subject} · Max Marks {t.maxMarks} ·{' '}
                  <span className="font-mono">
                    {formatIstDate(t.testDate)} at {formatTime12h(t.startTime)} IST
                  </span>
                </p>
                {t.syllabus && (
                  <p className="mt-1 text-xs text-slate-500 dark:text-zinc-500">
                    Syllabus: {t.syllabus}
                  </p>
                )}
              </div>

              <div className="flex flex-wrap items-center gap-2">
                {t.status !== 'CANCELLED' && (
                  <button
                    type="button"
                    onClick={() => void openMarksEntry(t)}
                    className="inline-flex min-h-[38px] items-center gap-1.5 rounded-lg bg-slate-950 px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-slate-800 dark:bg-[#00E599] dark:text-black whitespace-nowrap"
                  >
                    <ClipboardEdit className="h-3.5 w-3.5" />
                    <span>{t.resultsPublished ? 'Edit Marks / PDF' : 'Enter Marks / PDF'}</span>
                  </button>
                )}
                {t.status === 'UPCOMING' && (
                  <>
                    <button
                      type="button"
                      onClick={() => openEditForm(t)}
                      aria-label={`Edit ${t.title}`}
                      className="flex h-[38px] w-[38px] items-center justify-center rounded-lg border border-slate-200 text-slate-600 hover:bg-slate-50 dark:border-zinc-700 dark:text-zinc-300"
                    >
                      <Edit3 className="h-3.5 w-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => void handleCancelTest(t)}
                      aria-label={`Cancel ${t.title}`}
                      className="flex h-[38px] w-[38px] items-center justify-center rounded-lg border border-slate-200 text-red-600 hover:bg-red-50 dark:border-zinc-700 dark:text-rose-400"
                    >
                      <XCircle className="h-3.5 w-3.5" />
                    </button>
                  </>
                )}
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
