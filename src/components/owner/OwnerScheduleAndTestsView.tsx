import { useCallback, useEffect, useMemo, useState } from 'react';
import { CalendarPlus, CalendarRange, Edit3, FileDown, XCircle } from 'lucide-react';
import { useAuth } from '../../hooks/useAuth.tsx';
import { apiRequest } from '../../lib/supabase.ts';
import {
  formatIstDate,
  formatIstDateTime,
  formatTime12h,
  generateWeeklyClassOccurrences,
  todayIstDate,
} from '../../shared/coachflowRules.ts';
import type {
  AuditLogItem,
  BatchSummary,
  ClassRecord,
  TeacherRecord,
  TestRecord,
  TestResultRow,
  WeeklyScheduleResult,
} from '../../shared/types.ts';
import { exportIndividualTestReportPdf } from '../../utils/reportExport.ts';
import { StatusLabel } from '../shared/StatusLabel.tsx';
import { useToast } from '../shared/ToastProvider.tsx';

const inputCls =
  'mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-950 focus:border-indigo-600 focus:outline-none dark:border-zinc-700 dark:bg-[#000000] dark:text-white dark:focus:border-[#00E599]';

const WEEKDAYS = [
  { day: 1, label: 'Mon' },
  { day: 2, label: 'Tue' },
  { day: 3, label: 'Wed' },
  { day: 4, label: 'Thu' },
  { day: 5, label: 'Fri' },
  { day: 6, label: 'Sat' },
  { day: 0, label: 'Sun' },
] as const;

export function OwnerScheduleView() {
  const { accessToken } = useAuth();
  const { showToast } = useToast();
  const [classes, setClasses] = useState<ClassRecord[]>([]);
  const [tests, setTests] = useState<TestRecord[]>([]);
  const [assignments, setAssignments] = useState<
    Array<{ id: string; subject: string; batchName: string; teacherName: string; teacherCode: string }>
  >([]);
  const [batches, setBatches] = useState<BatchSummary[]>([]);
  const [teachers, setTeachers] = useState<TeacherRecord[]>([]);
  const [statusFilter, setStatusFilter] = useState<'ALL' | 'SCHEDULED' | 'COMPLETED' | 'CANCELLED'>(
    'ALL',
  );
  const [loading, setLoading] = useState(true);
  const [feedback, setFeedback] = useState<{ type: 'error' | 'success'; text: string } | null>(
    null,
  );

  // Schedule mode: none | single | weekly
  const [schedulePanel, setSchedulePanel] = useState<'NONE' | 'SINGLE' | 'WEEKLY'>('NONE');

  // Shared single / weekly form state
  const [formBatchId, setFormBatchId] = useState('');
  const [formTeacherId, setFormTeacherId] = useState('');
  const [formSubject, setFormSubject] = useState('');
  const [formDate, setFormDate] = useState(todayIstDate());
  const [formStartTime, setFormStartTime] = useState('16:00');
  const [formEndTime, setFormEndTime] = useState('17:30');
  const [formTopic, setFormTopic] = useState('');
  const [formDescription, setFormDescription] = useState('');
  const [formMeetLink, setFormMeetLink] = useState('');

  // Weekly Multi-Class extra state
  const [selectedDays, setSelectedDays] = useState<number[]>([1, 3, 5]);
  const [weeksCount, setWeeksCount] = useState(4);
  const [submittingSchedule, setSubmittingSchedule] = useState(false);

  // Edit Class Modal
  const [editingClass, setEditingClass] = useState<ClassRecord | null>(null);
  const [editTeacherId, setEditTeacherId] = useState('');
  const [editSubject, setEditSubject] = useState('');
  const [editDate, setEditDate] = useState('');
  const [editStartTime, setEditStartTime] = useState('');
  const [editEndTime, setEditEndTime] = useState('');
  const [editTopic, setEditTopic] = useState('');
  const [editMeetLink, setEditMeetLink] = useState('');

  const loadSchedule = useCallback(async () => {
    setLoading(true);
    const [schedRes, batchRes, tchRes] = await Promise.all([
      apiRequest<{
        classes: ClassRecord[];
        tests: TestRecord[];
        assignments: typeof assignments;
      }>('/api/owner/schedule', { accessToken }),
      apiRequest<{ batches: BatchSummary[] }>('/api/owner/batches', { accessToken }),
      apiRequest<{ teachers: TeacherRecord[] }>('/api/owner/teachers', { accessToken }),
    ]);

    if (schedRes.ok && schedRes.data) {
      setClasses(schedRes.data.classes);
      setTests(schedRes.data.tests);
      setAssignments(schedRes.data.assignments);
    }
    if (batchRes.ok && batchRes.data) {
      const activeBatches = batchRes.data.batches.filter((b) => b.status === 'ACTIVE');
      setBatches(activeBatches);
      setFormBatchId((prev) => prev || activeBatches[0]?.id || '');
    }
    if (tchRes.ok && tchRes.data) {
      const activeTeachers = tchRes.data.teachers.filter((t) => t.isActive);
      setTeachers(activeTeachers);
      setFormTeacherId((prev) => prev || activeTeachers[0]?.id || '');
    }
    setLoading(false);
  }, [accessToken]);

  useEffect(() => {
    void loadSchedule();
  }, [loadSchedule]);

  const weeklyPreview = useMemo(
    () =>
      generateWeeklyClassOccurrences({
        startDate: formDate,
        weeks: weeksCount,
        daysOfWeek: selectedDays,
      }),
    [formDate, weeksCount, selectedDays],
  );

  const toggleDay = (day: number) => {
    setSelectedDays((prev) =>
      prev.includes(day) ? prev.filter((d) => d !== day) : [...prev, day],
    );
  };

  const handleCreateSingle = async (e: React.FormEvent) => {
    e.preventDefault();
    setFeedback(null);
    setSubmittingSchedule(true);
    const res = await apiRequest('/api/owner/classes', {
      method: 'POST',
      accessToken,
      body: JSON.stringify({
        batchId: formBatchId,
        teacherId: formTeacherId,
        subject: formSubject.trim(),
        classDate: formDate,
        startTime: formStartTime,
        endTime: formEndTime,
        topic: formTopic.trim(),
        description: formDescription.trim() || null,
        meetLink: formMeetLink.trim() || null,
      }),
    });
    setSubmittingSchedule(false);

    if (!res.ok) {
      setFeedback({ type: 'error', text: res.error ?? 'Failed to schedule class.' });
      showToast({ type: 'error', title: 'Scheduling failed', message: res.error });
      return;
    }

    setSchedulePanel('NONE');
    setFormTopic('');
    setFormDescription('');
    setFeedback({ type: 'success', text: 'Class scheduled and students notified.' });
    showToast({ type: 'success', title: 'Class scheduled', message: `${formSubject} · ${formDate}` });
    await loadSchedule();
  };

  const handleCreateWeekly = async (e: React.FormEvent) => {
    e.preventDefault();
    setFeedback(null);
    if (selectedDays.length === 0) {
      setFeedback({ type: 'error', text: 'Select at least one weekday.' });
      return;
    }

    setSubmittingSchedule(true);
    const res = await apiRequest<WeeklyScheduleResult>('/api/owner/classes/weekly-batch', {
      method: 'POST',
      accessToken,
      body: JSON.stringify({
        batchId: formBatchId,
        teacherId: formTeacherId,
        subject: formSubject.trim(),
        startDate: formDate,
        weeks: weeksCount,
        daysOfWeek: selectedDays,
        startTime: formStartTime,
        endTime: formEndTime,
        topic: formTopic.trim(),
        description: formDescription.trim() || null,
        meetLink: formMeetLink.trim() || null,
      }),
    });
    setSubmittingSchedule(false);

    if (!res.ok) {
      setFeedback({ type: 'error', text: res.error ?? 'Weekly scheduling failed.' });
      showToast({ type: 'error', title: 'Weekly scheduling failed', message: res.error });
      return;
    }

    setSchedulePanel('NONE');
    setFormTopic('');
    setFormDescription('');
    const msg = res.data?.message ?? `Scheduled ${res.data?.createdCount ?? 0} classes.`;
    setFeedback({ type: 'success', text: msg });
    showToast({ type: 'success', title: 'Weekly classes scheduled', message: msg });
    await loadSchedule();
  };

  const openEditClass = (c: ClassRecord) => {
    setEditingClass(c);
    setEditTeacherId(c.teacherId);
    setEditSubject(c.subject);
    setEditDate(c.classDate);
    setEditStartTime(c.startTime.slice(0, 5));
    setEditEndTime(c.endTime.slice(0, 5));
    setEditTopic(c.topic);
    setEditMeetLink(c.meetLink ?? '');
  };

  const handleSaveEditClass = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingClass) return;
    setFeedback(null);

    const res = await apiRequest(`/api/owner/classes/${editingClass.id}`, {
      method: 'PATCH',
      accessToken,
      body: JSON.stringify({
        teacherId: editTeacherId,
        subject: editSubject.trim(),
        classDate: editDate,
        startTime: editStartTime,
        endTime: editEndTime,
        topic: editTopic.trim(),
        meetLink: editMeetLink.trim() || null,
      }),
    });

    if (!res.ok) {
      setFeedback({ type: 'error', text: res.error ?? 'Failed to update class.' });
      showToast({ type: 'error', title: 'Update failed', message: res.error });
      return;
    }

    setEditingClass(null);
    setFeedback({ type: 'success', text: 'Class updated and participants notified.' });
    showToast({ type: 'success', title: 'Class updated', message: editTopic });
    await loadSchedule();
  };

  const handleCancelClass = async (c: ClassRecord) => {
    setFeedback(null);
    const res = await apiRequest(`/api/owner/classes/${c.id}`, {
      method: 'PATCH',
      accessToken,
      body: JSON.stringify({ status: 'CANCELLED' }),
    });
    if (!res.ok) {
      setFeedback({ type: 'error', text: res.error ?? 'Failed to cancel class.' });
      showToast({ type: 'error', title: 'Cancel failed', message: res.error });
      return;
    }
    setFeedback({ type: 'success', text: 'Class cancelled (excluded from attendance denominator).' });
    showToast({ type: 'info', title: 'Class cancelled', message: `${c.subject} · ${c.classDate}` });
    await loadSchedule();
  };

  const filteredClasses = classes.filter((c) =>
    statusFilter === 'ALL' ? true : c.status === statusFilter,
  );

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="text-xl font-bold text-slate-950 dark:text-white">
            Institute Schedule &amp; Weekly Planner
          </h2>
          <p className="mt-0.5 text-sm text-slate-600 dark:text-zinc-400">
            Schedule single sessions or multiple classes per week for the same batch, and edit or
            cancel anytime.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={() =>
              setSchedulePanel((prev) => (prev === 'WEEKLY' ? 'NONE' : 'WEEKLY'))
            }
            className="inline-flex min-h-[42px] items-center gap-1.5 rounded-lg border border-indigo-200 bg-indigo-50 px-3.5 py-2 text-xs font-semibold text-indigo-800 hover:bg-indigo-100 dark:border-[#00E599]/40 dark:bg-[#00E599]/10 dark:text-[#00E599] dark:hover:bg-[#00E599]/20 whitespace-nowrap"
          >
            <CalendarRange className="h-4 w-4" />
            <span>Weekly Multi-Class Scheduler</span>
          </button>
          <button
            type="button"
            onClick={() =>
              setSchedulePanel((prev) => (prev === 'SINGLE' ? 'NONE' : 'SINGLE'))
            }
            className="inline-flex min-h-[42px] items-center gap-1.5 rounded-lg bg-slate-950 px-3.5 py-2 text-xs font-semibold text-white hover:bg-slate-800 dark:bg-[#00E599] dark:text-black dark:hover:bg-[#1FF5AD] whitespace-nowrap"
          >
            <CalendarPlus className="h-4 w-4" />
            <span>Schedule Single Class</span>
          </button>
        </div>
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

      {schedulePanel !== 'NONE' && (
        <form
          onSubmit={schedulePanel === 'WEEKLY' ? handleCreateWeekly : handleCreateSingle}
          className="yagpal-enter rounded-xl border border-slate-200 bg-white p-5 space-y-4 dark:border-[#182820] dark:bg-[#070B09] sm:p-6"
        >
          <div className="flex items-center justify-between gap-2">
            <h3 className="text-base font-semibold text-slate-950 dark:text-white">
              {schedulePanel === 'WEEKLY'
                ? 'Weekly Multi-Class Scheduler (Same Batch)'
                : 'Schedule Single Class'}
            </h3>
            <span className="font-mono text-xs text-indigo-600 dark:text-[#00E599]">
              {schedulePanel === 'WEEKLY' ? 'Multi-Day Repeat' : 'Single Session'}
            </span>
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
            <div>
              <label
                htmlFor="own-sched-batch"
                className="block text-xs font-medium text-slate-700 dark:text-zinc-300"
              >
                Batch / Class
              </label>
              <select
                id="own-sched-batch"
                required
                value={formBatchId}
                onChange={(e) => setFormBatchId(e.target.value)}
                className={inputCls}
              >
                <option value="">Select batch...</option>
                {batches.map((b) => (
                  <option key={b.id} value={b.id}>
                    {b.name} ({b.courseOrClass})
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label
                htmlFor="own-sched-teacher"
                className="block text-xs font-medium text-slate-700 dark:text-zinc-300"
              >
                Teacher
              </label>
              <select
                id="own-sched-teacher"
                required
                value={formTeacherId}
                onChange={(e) => setFormTeacherId(e.target.value)}
                className={inputCls}
              >
                <option value="">Select teacher...</option>
                {teachers.map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.fullName} ({t.teacherCode})
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label
                htmlFor="own-sched-subject"
                className="block text-xs font-medium text-slate-700 dark:text-zinc-300"
              >
                Subject
              </label>
              <input
                id="own-sched-subject"
                required
                value={formSubject}
                onChange={(e) => setFormSubject(e.target.value)}
                placeholder="Physics"
                className={inputCls}
              />
            </div>

            <div>
              <label
                htmlFor="own-sched-date"
                className="block text-xs font-medium text-slate-700 dark:text-zinc-300"
              >
                {schedulePanel === 'WEEKLY' ? 'Week Start Date' : 'Class Date'}
              </label>
              <input
                id="own-sched-date"
                type="date"
                required
                value={formDate}
                onChange={(e) => setFormDate(e.target.value)}
                className={inputCls}
              />
            </div>

            {schedulePanel === 'WEEKLY' && (
              <div>
                <label
                  htmlFor="own-sched-weeks"
                  className="block text-xs font-medium text-slate-700 dark:text-zinc-300"
                >
                  Number of Weeks (1–16)
                </label>
                <input
                  id="own-sched-weeks"
                  type="number"
                  min={1}
                  max={16}
                  required
                  value={weeksCount}
                  onChange={(e) => setWeeksCount(Math.max(1, Math.min(16, Number(e.target.value) || 1)))}
                  className={`${inputCls} font-mono`}
                />
              </div>
            )}

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label
                  htmlFor="own-sched-start"
                  className="block text-xs font-medium text-slate-700 dark:text-zinc-300"
                >
                  Start (IST)
                </label>
                <input
                  id="own-sched-start"
                  type="time"
                  required
                  value={formStartTime}
                  onChange={(e) => setFormStartTime(e.target.value)}
                  className={inputCls}
                />
              </div>
              <div>
                <label
                  htmlFor="own-sched-end"
                  className="block text-xs font-medium text-slate-700 dark:text-zinc-300"
                >
                  End (IST)
                </label>
                <input
                  id="own-sched-end"
                  type="time"
                  required
                  value={formEndTime}
                  onChange={(e) => setFormEndTime(e.target.value)}
                  className={inputCls}
                />
              </div>
            </div>

            <div>
              <label
                htmlFor="own-sched-topic"
                className="block text-xs font-medium text-slate-700 dark:text-zinc-300"
              >
                Topic / Chapter
              </label>
              <input
                id="own-sched-topic"
                required
                value={formTopic}
                onChange={(e) => setFormTopic(e.target.value)}
                placeholder="Electrostatics & Gauss Law"
                className={inputCls}
              />
            </div>

            <div className="sm:col-span-2">
              <label
                htmlFor="own-sched-meet"
                className="block text-xs font-medium text-slate-700 dark:text-zinc-300"
              >
                Google Meet / Video Link (optional)
              </label>
              <input
                id="own-sched-meet"
                type="url"
                value={formMeetLink}
                onChange={(e) => setFormMeetLink(e.target.value)}
                placeholder="https://meet.google.com/..."
                className={inputCls}
              />
            </div>
          </div>

          {schedulePanel === 'WEEKLY' && (
            <div className="rounded-lg border border-slate-200 bg-slate-50 p-4 space-y-3 dark:border-zinc-800 dark:bg-[#000000]">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-xs font-semibold text-slate-800 dark:text-zinc-200">
                  Select Class Days in a Week
                </span>
                <span className="font-mono text-xs text-indigo-700 dark:text-[#00E599] tabular-nums">
                  {weeklyPreview.length} class session(s) will be scheduled
                </span>
              </div>
              <div className="flex flex-wrap gap-2">
                {WEEKDAYS.map((w) => {
                  const active = selectedDays.includes(w.day);
                  return (
                    <button
                      key={w.day}
                      type="button"
                      onClick={() => toggleDay(w.day)}
                      className={`min-h-[38px] min-w-[52px] rounded-lg border px-3 py-1.5 text-xs font-semibold transition-all ${
                        active
                          ? 'border-indigo-600 bg-indigo-600 text-white dark:border-[#00E599] dark:bg-[#00E599] dark:text-black'
                          : 'border-slate-300 bg-white text-slate-700 hover:bg-slate-100 dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-300'
                      }`}
                    >
                      {w.label}
                    </button>
                  );
                })}
              </div>
              {weeklyPreview.length > 0 && (
                <p className="font-mono text-xs text-slate-600 dark:text-zinc-400">
                  Dates: {weeklyPreview.slice(0, 6).map((d) => formatIstDate(d.classDate)).join(', ')}
                  {weeklyPreview.length > 6 ? ` ... (+${weeklyPreview.length - 6} more)` : ''}
                </p>
              )}
            </div>
          )}

          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setSchedulePanel('NONE')}
              className="min-h-[40px] rounded-lg border border-slate-200 px-4 py-2 text-xs font-medium text-slate-700 dark:border-zinc-700 dark:text-zinc-300"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={submittingSchedule}
              className="min-h-[40px] rounded-lg bg-indigo-600 px-4 py-2 text-xs font-semibold text-white hover:bg-indigo-700 disabled:opacity-50 dark:bg-[#00E599] dark:text-black"
            >
              {submittingSchedule
                ? 'Scheduling...'
                : schedulePanel === 'WEEKLY'
                  ? `Schedule ${weeklyPreview.length} Weekly Classes`
                  : 'Save Class'}
            </button>
          </div>
        </form>
      )}

      <div className="flex flex-wrap gap-1 rounded-xl bg-slate-100 p-1 w-fit dark:bg-[#070B09] dark:border dark:border-zinc-800">
        {(['ALL', 'SCHEDULED', 'COMPLETED', 'CANCELLED'] as const).map((st) => (
          <button
            key={st}
            type="button"
            onClick={() => setStatusFilter(st)}
            className={`min-h-[36px] rounded-lg px-3 py-1.5 text-xs font-semibold ${
              statusFilter === st
                ? 'bg-white text-slate-950 shadow-sm dark:bg-[#00E599] dark:text-black'
                : 'text-slate-600 dark:text-zinc-400'
            }`}
          >
            {st === 'ALL' ? 'All Classes' : st.charAt(0) + st.slice(1).toLowerCase()}
          </button>
        ))}
      </div>

      {loading ? (
        <div className="rounded-xl border border-slate-200 bg-white p-6 text-sm text-slate-500 dark:border-[#182820] dark:bg-[#070B09] dark:text-zinc-400">
          Loading institute schedule...
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
          <div className="lg:col-span-8 rounded-xl border border-slate-200 bg-white dark:border-[#182820] dark:bg-[#070B09]">
            <div className="border-b border-slate-100 px-5 py-3.5 dark:border-zinc-800">
              <h3 className="text-sm font-semibold text-slate-950 dark:text-white">
                Class Calendar ({filteredClasses.length})
              </h3>
            </div>
            {filteredClasses.length === 0 ? (
              <div className="p-8 text-center text-sm text-slate-500 dark:text-zinc-400">
                No classes found.
              </div>
            ) : (
              <>
                {/* Mobile Class Cards */}
                <div className="divide-y divide-slate-100 dark:divide-zinc-800/80 md:hidden">
                  {filteredClasses.map((c) => (
                    <div key={c.id} className="p-4 space-y-2">
                      <div className="flex items-start justify-between gap-2">
                        <div>
                          <p className="font-semibold text-slate-950 dark:text-white">
                            {c.subject}: {c.topic}
                          </p>
                          <p className="text-xs text-slate-500 dark:text-zinc-400">
                            {c.batchName} · {c.teacherName}
                          </p>
                        </div>
                        <StatusLabel status={c.status} />
                      </div>
                      <p className="font-mono text-xs text-slate-600 dark:text-[#00E599] tabular-nums">
                        {formatIstDate(c.classDate)} · {formatTime12h(c.startTime)} –{' '}
                        {formatTime12h(c.endTime)}
                      </p>
                      {c.status === 'SCHEDULED' && (
                        <div className="flex flex-wrap gap-2 pt-1">
                          <button
                            type="button"
                            onClick={() => openEditClass(c)}
                            className="inline-flex min-h-[36px] items-center gap-1 rounded-lg border border-slate-200 px-3 py-1 text-xs font-medium text-slate-700 dark:border-zinc-700 dark:text-zinc-200"
                          >
                            <Edit3 className="h-3.5 w-3.5" />
                            <span>Edit</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => void handleCancelClass(c)}
                            className="inline-flex min-h-[36px] items-center gap-1 rounded-lg border border-red-200 px-3 py-1 text-xs font-medium text-red-700 dark:border-rose-500/40 dark:text-rose-400"
                          >
                            <XCircle className="h-3.5 w-3.5" />
                            <span>Cancel</span>
                          </button>
                        </div>
                      )}
                    </div>
                  ))}
                </div>

                {/* Desktop Table */}
                <div className="hidden md:block overflow-x-auto">
                  <table className="w-full text-left text-sm">
                    <thead className="border-b border-slate-100 bg-slate-50/60 text-xs text-slate-500 dark:border-zinc-800 dark:bg-[#050807] dark:text-zinc-400">
                      <tr>
                        <th className="px-4 py-2.5 font-medium">Date &amp; IST Time</th>
                        <th className="px-4 py-2.5 font-medium">Batch &amp; Subject</th>
                        <th className="px-4 py-2.5 font-medium">Teacher</th>
                        <th className="px-4 py-2.5 font-medium">Status</th>
                        <th className="px-4 py-2.5 text-right font-medium">Actions</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 dark:divide-zinc-800/80">
                      {filteredClasses.map((c) => (
                        <tr key={c.id} className="hover:bg-slate-50/60 dark:hover:bg-zinc-900/40">
                          <td className="px-4 py-3 font-mono text-xs text-slate-600 dark:text-zinc-300 tabular-nums whitespace-nowrap">
                            <div>{formatIstDate(c.classDate)}</div>
                            <div className="text-slate-400 dark:text-zinc-500">
                              {formatTime12h(c.startTime)} – {formatTime12h(c.endTime)}
                            </div>
                          </td>
                          <td className="px-4 py-3">
                            <p className="font-medium text-slate-950 dark:text-white">
                              {c.subject}: {c.topic}
                            </p>
                            <p className="text-xs text-slate-500 dark:text-zinc-400">
                              {c.batchName}
                            </p>
                          </td>
                          <td className="px-4 py-3 text-xs text-slate-700 dark:text-zinc-300">
                            {c.teacherName}
                          </td>
                          <td className="px-4 py-3">
                            <StatusLabel status={c.status} />
                          </td>
                          <td className="px-4 py-3 text-right whitespace-nowrap space-x-2">
                            {c.status === 'SCHEDULED' ? (
                              <>
                                <button
                                  type="button"
                                  onClick={() => openEditClass(c)}
                                  className="inline-flex items-center gap-1 text-xs font-medium text-indigo-700 hover:underline dark:text-[#00E599]"
                                >
                                  <Edit3 className="h-3.5 w-3.5" />
                                  <span>Edit</span>
                                </button>
                                <button
                                  type="button"
                                  onClick={() => void handleCancelClass(c)}
                                  className="inline-flex items-center gap-1 text-xs font-medium text-red-700 hover:underline dark:text-rose-400"
                                >
                                  <XCircle className="h-3.5 w-3.5" />
                                  <span>Cancel</span>
                                </button>
                              </>
                            ) : (
                              <span className="text-xs text-slate-400 dark:text-zinc-600">—</span>
                            )}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </>
            )}
          </div>

          <div className="lg:col-span-4 space-y-6">
            <section className="rounded-xl border border-slate-200 bg-white p-5 dark:border-[#182820] dark:bg-[#070B09]">
              <h3 className="text-sm font-semibold text-slate-950 dark:text-white">
                Scheduled Tests
              </h3>
              {tests.length === 0 ? (
                <p className="mt-3 text-xs text-slate-500 dark:text-zinc-400">
                  No tests scheduled yet.
                </p>
              ) : (
                <ul className="mt-3 divide-y divide-slate-100 dark:divide-zinc-800/80">
                  {tests.slice(0, 6).map((t) => (
                    <li key={t.id} className="py-2.5">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-xs font-semibold text-slate-950 dark:text-white">
                          {t.title}
                        </span>
                        <StatusLabel status={t.status} />
                      </div>
                      <p className="mt-0.5 text-xs text-slate-600 dark:text-zinc-400">
                        {t.batchName} · {t.subject}
                      </p>
                      <p className="mt-0.5 font-mono text-[11px] text-slate-400 dark:text-zinc-500">
                        {formatIstDate(t.testDate)} · {formatTime12h(t.startTime)}
                      </p>
                    </li>
                  ))}
                </ul>
              )}
            </section>

            <section className="rounded-xl border border-slate-200 bg-white p-5 dark:border-[#182820] dark:bg-[#070B09]">
              <h3 className="text-sm font-semibold text-slate-950 dark:text-white">
                Teacher Assignments
              </h3>
              {assignments.length === 0 ? (
                <p className="mt-3 text-xs text-slate-500 dark:text-zinc-400">
                  No active assignments yet.
                </p>
              ) : (
                <ul className="mt-3 divide-y divide-slate-100 text-xs dark:divide-zinc-800/80">
                  {assignments.map((a) => (
                    <li key={a.id} className="py-2">
                      <span className="font-semibold text-slate-950 dark:text-white">
                        {a.teacherName}
                      </span>
                      <span className="text-slate-500 dark:text-zinc-400">
                        {' '}
                        · {a.subject} ({a.batchName})
                      </span>
                    </li>
                  ))}
                </ul>
              )}
            </section>
          </div>
        </div>
      )}

      {/* Edit Class Modal */}
      {editingClass && (
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 backdrop-blur-xs"
        >
          <form
            onSubmit={handleSaveEditClass}
            className="yagpal-toast w-full max-w-lg rounded-xl border border-slate-200 bg-white p-6 space-y-4 shadow-2xl dark:border-[#182820] dark:bg-[#070B09]"
          >
            <h3 className="text-lg font-semibold text-slate-950 dark:text-white">
              Edit Scheduled Class — {editingClass.batchName}
            </h3>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-zinc-300">
                  Teacher
                </label>
                <select
                  required
                  value={editTeacherId}
                  onChange={(e) => setEditTeacherId(e.target.value)}
                  className={inputCls}
                >
                  {teachers.map((t) => (
                    <option key={t.id} value={t.id}>
                      {t.fullName}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-zinc-300">
                  Subject
                </label>
                <input
                  required
                  value={editSubject}
                  onChange={(e) => setEditSubject(e.target.value)}
                  className={inputCls}
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-zinc-300">
                  Class Date
                </label>
                <input
                  type="date"
                  required
                  value={editDate}
                  onChange={(e) => setEditDate(e.target.value)}
                  className={inputCls}
                />
              </div>
              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-zinc-300">
                    Start
                  </label>
                  <input
                    type="time"
                    required
                    value={editStartTime}
                    onChange={(e) => setEditStartTime(e.target.value)}
                    className={inputCls}
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-zinc-300">
                    End
                  </label>
                  <input
                    type="time"
                    required
                    value={editEndTime}
                    onChange={(e) => setEditEndTime(e.target.value)}
                    className={inputCls}
                  />
                </div>
              </div>
              <div className="sm:col-span-2">
                <label className="block text-xs font-medium text-slate-700 dark:text-zinc-300">
                  Topic
                </label>
                <input
                  required
                  value={editTopic}
                  onChange={(e) => setEditTopic(e.target.value)}
                  className={inputCls}
                />
              </div>
              <div className="sm:col-span-2">
                <label className="block text-xs font-medium text-slate-700 dark:text-zinc-300">
                  Meet Link (optional)
                </label>
                <input
                  type="url"
                  value={editMeetLink}
                  onChange={(e) => setEditMeetLink(e.target.value)}
                  className={inputCls}
                />
              </div>
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setEditingClass(null)}
                className="min-h-[40px] rounded-lg border border-slate-200 px-4 py-2 text-xs font-medium text-slate-700 dark:border-zinc-700 dark:text-zinc-300"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="min-h-[40px] rounded-lg bg-slate-950 px-4 py-2 text-xs font-semibold text-white dark:bg-[#00E599] dark:text-black"
              >
                Save Changes
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}

export function OwnerTestsView() {
  const { accessToken, user } = useAuth();
  const { showToast } = useToast();
  const [tests, setTests] = useState<
    Array<
      TestRecord & {
        resultsCount: number;
        averageMarks: number | null;
        results: TestResultRow[];
      }
    >
  >([]);
  const [selectedTestId, setSelectedTestId] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const load = async () => {
      setLoading(true);
      const res = await apiRequest<{ tests: typeof tests }>('/api/owner/tests', { accessToken });
      if (res.ok && res.data) {
        setTests(res.data.tests);
        if (res.data.tests[0]) setSelectedTestId(res.data.tests[0].id);
      }
      setLoading(false);
    };
    void load();
  }, [accessToken]);

  const selected = tests.find((t) => t.id === selectedTestId);

  const handleDownloadIndividualPdf = (r: TestResultRow) => {
    if (!selected) return;
    exportIndividualTestReportPdf({
      instituteName: user?.institute.name ?? 'Work Flow Institute',
      testTitle: selected.title,
      subject: selected.subject,
      batchName: selected.batchName,
      teacherName: selected.teacherName,
      testDate: selected.testDate,
      startTime: selected.startTime,
      maxMarks: selected.maxMarks,
      classAverageMarks: selected.averageMarks,
      studentName: r.studentName,
      studentCode: r.studentCode,
      schoolName: r.schoolName,
      classGrade: r.classGrade,
      marksObtained: r.marksObtained,
      percentage: r.percentage,
      resultStatus: r.status,
      remarks: r.remarks,
    });
    showToast({
      type: 'success',
      title: 'Test report PDF downloaded',
      message: `${r.studentName} · ${selected.title}`,
    });
  };

  return (
    <div className="space-y-6">
      <div>
        <h2 className="text-xl font-bold text-slate-950 dark:text-white">
          Tests &amp; Performance Reports
        </h2>
        <p className="mt-0.5 text-sm text-slate-600 dark:text-zinc-400">
          Review all batch-wise tests, student scores, class averages, and export individual PDF
          test reports.
        </p>
      </div>

      {loading ? (
        <div className="rounded-xl border border-slate-200 bg-white p-6 text-sm text-slate-500 dark:border-[#182820] dark:bg-[#070B09] dark:text-zinc-400">
          Loading tests...
        </div>
      ) : tests.length === 0 ? (
        <div className="rounded-xl border border-slate-200 bg-white p-10 text-center text-sm text-slate-500 dark:border-[#182820] dark:bg-[#070B09] dark:text-zinc-400">
          No tests scheduled by teachers yet.
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
          <div className="lg:col-span-5 space-y-3">
            {tests.map((t) => (
              <button
                key={t.id}
                type="button"
                onClick={() => setSelectedTestId(t.id)}
                className={`w-full text-left rounded-xl border bg-white p-4 transition-all dark:bg-[#070B09] ${
                  selectedTestId === t.id
                    ? 'border-indigo-600 ring-1 ring-indigo-600 dark:border-[#00E599] dark:ring-[#00E599]'
                    : 'border-slate-200 dark:border-zinc-800'
                }`}
              >
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <p className="text-sm font-semibold text-slate-950 dark:text-white">
                      {t.title}
                    </p>
                    <p className="mt-0.5 text-xs text-slate-600 dark:text-zinc-400">
                      {t.batchName} · {t.subject} · By {t.teacherName}
                    </p>
                  </div>
                  <StatusLabel status={t.status} />
                </div>
                <div className="mt-2.5 flex items-center justify-between font-mono text-xs text-slate-500 dark:text-zinc-400 tabular-nums">
                  <span>{formatIstDate(t.testDate)}</span>
                  <span className="dark:text-[#00E599]">
                    Avg: {t.averageMarks !== null ? `${t.averageMarks}/${t.maxMarks}` : 'Pending'}
                  </span>
                </div>
              </button>
            ))}
          </div>

          <div className="lg:col-span-7 rounded-xl border border-slate-200 bg-white p-5 dark:border-[#182820] dark:bg-[#070B09] sm:p-6">
            {selected ? (
              <div className="space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 pb-4 dark:border-zinc-800">
                  <div>
                    <h3 className="text-base font-semibold text-slate-950 dark:text-white">
                      {selected.title}
                    </h3>
                    <p className="text-xs text-slate-600 dark:text-zinc-400">
                      {selected.batchName} · {selected.subject} · Max Marks: {selected.maxMarks}
                    </p>
                  </div>
                  <StatusLabel status={selected.resultsPublished ? 'PUBLISHED' : 'DRAFT'} />
                </div>

                {selected.results.length === 0 ? (
                  <p className="text-sm text-slate-500 dark:text-zinc-400">
                    No marks entered for this test yet.
                  </p>
                ) : (
                  <div className="overflow-x-auto">
                    <table className="w-full text-left text-sm">
                      <thead className="border-b border-slate-100 text-xs text-slate-500 dark:border-zinc-800 dark:text-zinc-400">
                        <tr>
                          <th className="py-2 pr-3 font-medium">Student</th>
                          <th className="py-2 px-3 font-medium">Marks</th>
                          <th className="py-2 px-3 font-medium">%</th>
                          <th className="py-2 px-3 font-medium">Status</th>
                          <th className="py-2 pl-3 text-right font-medium">PDF Report</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100 dark:divide-zinc-800/80">
                        {selected.results.map((r) => (
                          <tr key={r.id}>
                            <td className="py-2.5 pr-3">
                              <p className="font-medium text-slate-950 dark:text-white">
                                {r.studentName}
                              </p>
                              <p className="font-mono text-xs text-slate-500 dark:text-zinc-400">
                                {r.studentCode}
                                {r.classGrade ? ` · ${r.classGrade}` : ''}
                              </p>
                            </td>
                            <td className="py-2.5 px-3 font-mono text-xs tabular-nums text-slate-900 dark:text-white">
                              {r.marksObtained}/{r.maxMarks}
                            </td>
                            <td className="py-2.5 px-3 font-mono text-xs tabular-nums text-indigo-700 dark:text-[#00E599]">
                              {r.percentage}%
                            </td>
                            <td className="py-2.5 px-3">
                              <StatusLabel status={r.status} />
                            </td>
                            <td className="py-2.5 pl-3 text-right">
                              <button
                                type="button"
                                onClick={() => handleDownloadIndividualPdf(r)}
                                className="inline-flex min-h-[34px] items-center gap-1 rounded-lg border border-slate-200 px-2.5 py-1 text-xs font-semibold text-slate-700 hover:bg-slate-50 dark:border-zinc-700 dark:text-[#00E599] dark:hover:border-[#00E599]/50 whitespace-nowrap"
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
              </div>
            ) : null}
          </div>
        </div>
      )}
    </div>
  );
}

export function OwnerAuditLogsPanel() {
  const { accessToken } = useAuth();
  const [logs, setLogs] = useState<AuditLogItem[]>([]);
  const [loading, setLoading] = useState(true);

  const loadLogs = useCallback(async () => {
    setLoading(true);
    const res = await apiRequest<{ logs: AuditLogItem[] }>('/api/owner/audit-logs', {
      accessToken,
    });
    if (res.ok && res.data) setLogs(res.data.logs);
    setLoading(false);
  }, [accessToken]);

  useEffect(() => {
    void loadLogs();
  }, [loadLogs]);

  return (
    <section className="rounded-xl border border-slate-200 bg-white dark:border-[#182820] dark:bg-[#070B09]">
      <div className="border-b border-slate-100 px-5 py-4 dark:border-zinc-800 sm:px-6">
        <h3 className="text-base font-semibold text-slate-950 dark:text-white">
          Security &amp; Change Audit Trail
        </h3>
        <p className="text-xs text-slate-500 dark:text-zinc-400">
          Immutable log of payments, attendance corrections, student moves, schedules, and account
          actions.
        </p>
      </div>
      {loading ? (
        <div className="p-6 text-sm text-slate-500 dark:text-zinc-400">Loading audit logs...</div>
      ) : logs.length === 0 ? (
        <div className="p-6 text-sm text-slate-500 dark:text-zinc-400">No audit entries yet.</div>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-slate-100 bg-slate-50/60 text-slate-500 dark:border-zinc-800 dark:bg-[#050807] dark:text-zinc-400">
              <tr>
                <th className="px-5 py-2.5 font-medium">Timestamp (IST)</th>
                <th className="px-5 py-2.5 font-medium">Actor</th>
                <th className="px-5 py-2.5 font-medium">Action</th>
                <th className="px-5 py-2.5 font-medium">Reason / Details</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-zinc-800/80">
              {logs.map((l) => (
                <tr key={l.id}>
                  <td className="px-5 py-2.5 font-mono text-slate-500 dark:text-zinc-400 whitespace-nowrap">
                    {formatIstDateTime(l.createdAt)}
                  </td>
                  <td className="px-5 py-2.5 font-medium text-slate-950 dark:text-white">
                    {l.actorName} ({l.actorRole})
                  </td>
                  <td className="px-5 py-2.5 font-mono text-slate-700 dark:text-[#00E599]">
                    {l.action}
                  </td>
                  <td className="px-5 py-2.5 text-slate-600 dark:text-zinc-300">
                    {l.reason || l.entityType}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}
