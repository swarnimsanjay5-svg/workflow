import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  CalendarRange,
  CheckSquare,
  Edit3,
  ExternalLink,
  Play,
  Plus,
  Square,
  StopCircle,
  XCircle,
} from 'lucide-react';
import { useAuth } from '../../hooks/useAuth.tsx';
import { apiRequest } from '../../lib/supabase.ts';
import {
  formatIstDate,
  formatIstDateTime,
  formatTime12h,
  generateWeeklyClassOccurrences,
  todayIstDate,
} from '../../shared/coachflowRules.ts';
import type { ClassRecord, WeeklyScheduleResult } from '../../shared/types.ts';
import { StatusLabel } from '../shared/StatusLabel.tsx';
import { useToast } from '../shared/ToastProvider.tsx';

interface AssignedBatchOption {
  assignmentId: string;
  batchId: string;
  batchName: string;
  subject: string;
}

interface RosterStudent {
  studentId: string;
  studentCode: string;
  fullName: string;
  status: 'PRESENT' | 'ABSENT';
}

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

export function TeacherClassesView({
  initialStartClassId,
  onClearInitialStart,
}: {
  initialStartClassId?: string | null;
  onClearInitialStart?: () => void;
}) {
  const { accessToken } = useAuth();
  const { showToast } = useToast();
  const [classes, setClasses] = useState<ClassRecord[]>([]);
  const [batches, setBatches] = useState<AssignedBatchOption[]>([]);
  const [loading, setLoading] = useState(true);
  const [feedback, setFeedback] = useState<{ type: 'error' | 'success'; text: string } | null>(
    null,
  );

  // Schedule / Edit / Weekly form mode
  const [formMode, setFormMode] = useState<'NONE' | 'SINGLE' | 'WEEKLY'>('NONE');
  const [editingClass, setEditingClass] = useState<ClassRecord | null>(null);
  const [batchId, setBatchId] = useState('');
  const [subject, setSubject] = useState('');
  const [classDate, setClassDate] = useState(todayIstDate());
  const [startTime, setStartTime] = useState('09:00');
  const [endTime, setEndTime] = useState('10:30');
  const [topic, setTopic] = useState('');
  const [description, setDescription] = useState('');
  const [meetLink, setMeetLink] = useState('');
  const [selectedDays, setSelectedDays] = useState<number[]>([1, 3, 5]);
  const [weeksCount, setWeeksCount] = useState(4);

  // Active Live Class & Attendance Session
  const [liveClass, setLiveClass] = useState<ClassRecord | null>(null);
  const [liveStartIso, setLiveStartIso] = useState<string | null>(null);
  const [roster, setRoster] = useState<RosterStudent[]>([]);
  const [correctionReason, setCorrectionReason] = useState('');

  const loadData = useCallback(async () => {
    setLoading(true);
    const [cRes, bRes] = await Promise.all([
      apiRequest<{ classes: ClassRecord[] }>('/api/teacher/classes', { accessToken }),
      apiRequest<{ batches: AssignedBatchOption[] }>('/api/teacher/batches', { accessToken }),
    ]);
    if (cRes.ok && cRes.data) setClasses(cRes.data.classes);
    if (bRes.ok && bRes.data) setBatches(bRes.data.batches);
    setLoading(false);
  }, [accessToken]);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  const weeklyPreview = useMemo(
    () =>
      generateWeeklyClassOccurrences({
        startDate: classDate,
        weeks: weeksCount,
        daysOfWeek: selectedDays,
      }),
    [classDate, weeksCount, selectedDays],
  );

  const toggleDay = (day: number) => {
    setSelectedDays((prev) =>
      prev.includes(day) ? prev.filter((d) => d !== day) : [...prev, day],
    );
  };

  const handleStartOrOpenClass = useCallback(
    async (cls: ClassRecord) => {
      setFeedback(null);
      const res = await apiRequest<{
        classId: string;
        status: ClassRecord['status'];
        actualStartAt: string;
        roster: Array<{
          studentId: string;
          studentCode: string;
          fullName: string;
          status: 'PRESENT' | 'ABSENT' | null;
        }>;
      }>(`/api/teacher/classes/${cls.id}/start`, {
        method: 'POST',
        accessToken,
      });

      if (!res.ok || !res.data) {
        setFeedback({ type: 'error', text: res.error ?? 'Failed to start class.' });
        showToast({ type: 'error', title: 'Could not start class', message: res.error });
        return;
      }

      setLiveClass({ ...cls, status: res.data.status, actualStartAt: res.data.actualStartAt });
      setLiveStartIso(res.data.actualStartAt);
      setRoster(
        res.data.roster.map((s) => ({
          studentId: s.studentId,
          studentCode: s.studentCode,
          fullName: s.fullName,
          status: s.status ?? 'PRESENT',
        })),
      );
      setCorrectionReason('');
      await loadData();
    },
    [accessToken, loadData, showToast],
  );

  useEffect(() => {
    if (initialStartClassId && classes.length > 0) {
      const target = classes.find((c) => c.id === initialStartClassId);
      if (target) {
        void handleStartOrOpenClass(target);
      }
      onClearInitialStart?.();
    }
  }, [initialStartClassId, classes, handleStartOrOpenClass, onClearInitialStart]);

  const openScheduleForm = (mode: 'SINGLE' | 'WEEKLY') => {
    setEditingClass(null);
    const first = batches[0];
    setBatchId(first?.batchId ?? '');
    setSubject(first?.subject ?? '');
    setClassDate(todayIstDate());
    setStartTime('09:00');
    setEndTime('10:30');
    setTopic('');
    setDescription('');
    setMeetLink('');
    setFormMode((prev) => (prev === mode ? 'NONE' : mode));
  };

  const openEditForm = (cls: ClassRecord) => {
    setEditingClass(cls);
    setBatchId(cls.batchId);
    setSubject(cls.subject);
    setClassDate(cls.classDate);
    setStartTime(cls.startTime.slice(0, 5));
    setEndTime(cls.endTime.slice(0, 5));
    setTopic(cls.topic);
    setDescription(cls.description ?? '');
    setMeetLink(cls.meetLink ?? '');
    setFormMode('SINGLE');
  };

  const handleSaveClass = async (e: React.FormEvent) => {
    e.preventDefault();
    setFeedback(null);

    if (formMode === 'WEEKLY' && !editingClass) {
      if (selectedDays.length === 0) {
        setFeedback({ type: 'error', text: 'Select at least one weekday.' });
        return;
      }
      const res = await apiRequest<WeeklyScheduleResult>('/api/teacher/classes/weekly-batch', {
        method: 'POST',
        accessToken,
        body: JSON.stringify({
          batchId,
          subject,
          startDate: classDate,
          weeks: weeksCount,
          daysOfWeek: selectedDays,
          startTime,
          endTime,
          topic,
          description: description || null,
          meetLink: meetLink || null,
        }),
      });
      if (!res.ok) {
        setFeedback({ type: 'error', text: res.error ?? 'Failed to schedule weekly classes.' });
        showToast({ type: 'error', title: 'Weekly scheduling failed', message: res.error });
        return;
      }
      setFormMode('NONE');
      const msg = res.data?.message ?? 'Weekly classes scheduled.';
      setFeedback({ type: 'success', text: msg });
      showToast({ type: 'success', title: 'Weekly classes scheduled', message: msg });
      await loadData();
      return;
    }

    const res = editingClass
      ? await apiRequest(`/api/teacher/classes/${editingClass.id}`, {
          method: 'PATCH',
          accessToken,
          body: JSON.stringify({
            classDate,
            startTime,
            endTime,
            topic,
            description: description || null,
            meetLink: meetLink || null,
          }),
        })
      : await apiRequest('/api/teacher/classes', {
          method: 'POST',
          accessToken,
          body: JSON.stringify({
            batchId,
            subject,
            classDate,
            startTime,
            endTime,
            topic,
            description: description || null,
            meetLink: meetLink || null,
          }),
        });

    if (!res.ok) {
      setFeedback({ type: 'error', text: res.error ?? 'Failed to save class.' });
      showToast({ type: 'error', title: 'Save failed', message: res.error });
      return;
    }

    setFormMode('NONE');
    const msg = editingClass ? 'Class updated and students notified.' : 'Class scheduled.';
    setFeedback({ type: 'success', text: msg });
    showToast({ type: 'success', title: msg, message: `${subject} · ${classDate}` });
    await loadData();
  };

  const handleCancelClass = async (cls: ClassRecord) => {
    setFeedback(null);
    const res = await apiRequest(`/api/teacher/classes/${cls.id}`, {
      method: 'PATCH',
      accessToken,
      body: JSON.stringify({ status: 'CANCELLED' }),
    });
    if (!res.ok) {
      setFeedback({ type: 'error', text: res.error ?? 'Failed to cancel class.' });
      showToast({ type: 'error', title: 'Cancel failed', message: res.error });
      return;
    }
    setFeedback({
      type: 'success',
      text: 'Class cancelled. Owner and students have been notified.',
    });
    showToast({ type: 'info', title: 'Class cancelled', message: cls.topic });
    await loadData();
  };

  const handleSaveAttendance = async () => {
    if (!liveClass) return;
    setFeedback(null);
    const res = await apiRequest<{ saved: number }>(
      `/api/teacher/classes/${liveClass.id}/attendance`,
      {
        method: 'POST',
        accessToken,
        body: JSON.stringify({
          entries: roster.map((r) => ({ studentId: r.studentId, status: r.status })),
          correctionReason: liveClass.status === 'COMPLETED' ? correctionReason : undefined,
        }),
      },
    );
    if (!res.ok) {
      setFeedback({ type: 'error', text: res.error ?? 'Unable to save attendance.' });
      showToast({ type: 'error', title: 'Attendance save failed', message: res.error });
      return;
    }
    const msg = `Attendance saved for ${res.data?.saved ?? 0} students.`;
    setFeedback({ type: 'success', text: msg });
    showToast({ type: 'success', title: 'Attendance saved', message: msg });
    await loadData();
  };

  const handleEndClass = async () => {
    if (!liveClass) return;
    setFeedback(null);
    const res = await apiRequest<{
      actualDurationMinutes: number;
      actualEndAt: string;
    }>(`/api/teacher/classes/${liveClass.id}/end`, {
      method: 'POST',
      accessToken,
      body: JSON.stringify({
        entries: roster.map((r) => ({ studentId: r.studentId, status: r.status })),
      }),
    });

    if (!res.ok) {
      setFeedback({ type: 'error', text: res.error ?? 'Unable to end class.' });
      showToast({ type: 'error', title: 'Could not end class', message: res.error });
      return;
    }

    const msg = `Class completed (${res.data?.actualDurationMinutes ?? 0} mins) and attendance published.`;
    setFeedback({ type: 'success', text: msg });
    showToast({ type: 'success', title: 'Class ended', message: msg });
    setLiveClass(null);
    await loadData();
  };

  const presentCount = roster.filter((r) => r.status === 'PRESENT').length;
  const absentCount = roster.filter((r) => r.status === 'ABSENT').length;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="text-xl font-bold text-slate-950 dark:text-white">
            Class Scheduling &amp; Live Attendance
          </h2>
          <p className="mt-0.5 text-sm text-slate-600 dark:text-zinc-400">
            Schedule single or weekly recurring classes for your batch, edit schedules, and mark
            IST attendance.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            disabled={batches.length === 0}
            onClick={() => openScheduleForm('WEEKLY')}
            className="inline-flex min-h-[42px] items-center gap-1.5 rounded-lg border border-indigo-200 bg-indigo-50 px-3.5 py-2 text-xs font-semibold text-indigo-800 hover:bg-indigo-100 disabled:opacity-50 dark:border-[#00E599]/40 dark:bg-[#00E599]/10 dark:text-[#00E599] whitespace-nowrap"
          >
            <CalendarRange className="h-4 w-4" />
            <span>Weekly Multi-Class Scheduler</span>
          </button>
          <button
            type="button"
            disabled={batches.length === 0}
            onClick={() => openScheduleForm('SINGLE')}
            className="inline-flex min-h-[42px] items-center gap-1.5 rounded-lg bg-slate-950 px-4 py-2 text-xs font-semibold text-white hover:bg-slate-800 disabled:opacity-50 dark:bg-[#00E599] dark:text-black whitespace-nowrap"
          >
            <Plus className="h-4 w-4" />
            <span>Schedule Class</span>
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

      {/* Live / Attendance Marking Panel */}
      {liveClass && (
        <section className="yagpal-enter rounded-xl border border-indigo-600 bg-white p-5 space-y-5 dark:border-[#00E599] dark:bg-[#070B09] sm:p-6">
          <div className="flex flex-wrap items-start justify-between gap-4 border-b border-slate-100 pb-4 dark:border-zinc-800">
            <div>
              <div className="flex items-center gap-2">
                <StatusLabel status={liveClass.status} />
                <span className="font-mono text-xs text-slate-500 dark:text-zinc-400">
                  Started: {formatIstDateTime(liveStartIso)}
                </span>
              </div>
              <h3 className="mt-1.5 text-lg font-bold text-slate-950 dark:text-white">
                {liveClass.subject}: {liveClass.topic}
              </h3>
              <p className="text-xs text-slate-600 dark:text-zinc-400">{liveClass.batchName}</p>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => setLiveClass(null)}
                className="min-h-[38px] rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-medium text-slate-700 dark:border-zinc-700 dark:text-zinc-300"
              >
                Close Panel
              </button>
              <button
                type="button"
                onClick={() => void handleSaveAttendance()}
                className="min-h-[38px] rounded-lg border border-slate-200 bg-white px-3.5 py-1.5 text-xs font-semibold text-slate-950 hover:bg-slate-50 dark:border-zinc-700 dark:bg-zinc-900 dark:text-white"
              >
                Save Attendance
              </button>
              {liveClass.status !== 'COMPLETED' && (
                <button
                  type="button"
                  onClick={() => void handleEndClass()}
                  className="inline-flex min-h-[38px] items-center gap-1.5 rounded-lg bg-red-600 px-4 py-1.5 text-xs font-semibold text-white hover:bg-red-700 whitespace-nowrap"
                >
                  <StopCircle className="h-4 w-4" />
                  <span>END CLASS</span>
                </button>
              )}
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-4 font-mono text-xs tabular-nums">
              <span className="font-semibold text-emerald-700 dark:text-[#00E599]">
                Present: {presentCount}
              </span>
              <span className="font-semibold text-red-700 dark:text-rose-400">
                Absent: {absentCount}
              </span>
              <span className="text-slate-500 dark:text-zinc-400">
                Total Roster: {roster.length}
              </span>
            </div>
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={() =>
                  setRoster((prev) => prev.map((r) => ({ ...r, status: 'PRESENT' })))
                }
                className="inline-flex min-h-[36px] items-center gap-1 rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-zinc-700 dark:text-zinc-200"
              >
                <CheckSquare className="h-3.5 w-3.5 text-emerald-600 dark:text-[#00E599]" />
                <span>Mark All Present</span>
              </button>
              <button
                type="button"
                onClick={() =>
                  setRoster((prev) => prev.map((r) => ({ ...r, status: 'ABSENT' })))
                }
                className="inline-flex min-h-[36px] items-center gap-1 rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-zinc-700 dark:text-zinc-200"
              >
                <Square className="h-3.5 w-3.5 text-red-600 dark:text-rose-400" />
                <span>Mark All Absent</span>
              </button>
            </div>
          </div>

          {liveClass.status === 'COMPLETED' && (
            <div>
              <label
                htmlFor="att-corr-reason"
                className="block text-xs font-medium text-slate-700 dark:text-zinc-300"
              >
                Correction Reason (required for completed classes)
              </label>
              <input
                id="att-corr-reason"
                value={correctionReason}
                onChange={(e) => setCorrectionReason(e.target.value)}
                placeholder="Reason for updating completed class attendance..."
                className={inputCls}
              />
            </div>
          )}

          {roster.length === 0 ? (
            <p className="text-sm text-slate-500 dark:text-zinc-400">
              No active students enrolled in this batch yet.
            </p>
          ) : (
            <div className="divide-y divide-slate-100 rounded-lg border border-slate-200 dark:divide-zinc-800 dark:border-zinc-800">
              {roster.map((student) => (
                <div
                  key={student.studentId}
                  className="flex flex-wrap items-center justify-between gap-3 px-4 py-3"
                >
                  <div>
                    <p className="text-sm font-medium text-slate-950 dark:text-white">
                      {student.fullName}
                    </p>
                    <p className="font-mono text-xs text-slate-500 dark:text-zinc-400">
                      {student.studentCode}
                    </p>
                  </div>
                  <div className="flex items-center gap-1 rounded-lg bg-slate-100 p-1 dark:bg-[#000000]">
                    <button
                      type="button"
                      onClick={() =>
                        setRoster((prev) =>
                          prev.map((r) =>
                            r.studentId === student.studentId ? { ...r, status: 'PRESENT' } : r,
                          ),
                        )
                      }
                      className={`min-h-[34px] rounded-md px-3 py-1 text-xs font-semibold ${
                        student.status === 'PRESENT'
                          ? 'bg-emerald-600 text-white dark:bg-[#00E599] dark:text-black'
                          : 'text-slate-600 dark:text-zinc-400'
                      }`}
                    >
                      Present
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        setRoster((prev) =>
                          prev.map((r) =>
                            r.studentId === student.studentId ? { ...r, status: 'ABSENT' } : r,
                          ),
                        )
                      }
                      className={`min-h-[34px] rounded-md px-3 py-1 text-xs font-semibold ${
                        student.status === 'ABSENT'
                          ? 'bg-red-600 text-white'
                          : 'text-slate-600 dark:text-zinc-400'
                      }`}
                    >
                      Absent
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>
      )}

      {formMode !== 'NONE' && (
        <form
          onSubmit={handleSaveClass}
          className="yagpal-enter rounded-xl border border-slate-200 bg-white p-5 space-y-4 dark:border-[#182820] dark:bg-[#070B09] sm:p-6"
        >
          <div className="flex items-center justify-between gap-2">
            <h3 className="text-base font-semibold text-slate-950 dark:text-white">
              {editingClass
                ? 'Reschedule / Edit Class'
                : formMode === 'WEEKLY'
                  ? 'Weekly Multi-Class Scheduler (Same Batch)'
                  : 'Schedule New Class'}
            </h3>
            {!editingClass && (
              <span className="font-mono text-xs text-indigo-600 dark:text-[#00E599]">
                {formMode === 'WEEKLY' ? 'Multi-Day Repeat' : 'Single Class'}
              </span>
            )}
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
            {!editingClass && (
              <div>
                <label
                  htmlFor="cls-batch"
                  className="block text-xs font-medium text-slate-700 dark:text-zinc-300"
                >
                  Assigned Batch &amp; Subject
                </label>
                <select
                  id="cls-batch"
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
                htmlFor="cls-date"
                className="block text-xs font-medium text-slate-700 dark:text-zinc-300"
              >
                {formMode === 'WEEKLY' && !editingClass ? 'Week Start Date' : 'Date'}
              </label>
              <input
                id="cls-date"
                type="date"
                required
                value={classDate}
                onChange={(e) => setClassDate(e.target.value)}
                className={inputCls}
              />
            </div>

            {formMode === 'WEEKLY' && !editingClass && (
              <div>
                <label
                  htmlFor="cls-weeks"
                  className="block text-xs font-medium text-slate-700 dark:text-zinc-300"
                >
                  Weeks (1–16)
                </label>
                <input
                  id="cls-weeks"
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

            <div className="grid grid-cols-2 gap-2">
              <div>
                <label
                  htmlFor="cls-start"
                  className="block text-xs font-medium text-slate-700 dark:text-zinc-300"
                >
                  Start (IST)
                </label>
                <input
                  id="cls-start"
                  type="time"
                  required
                  value={startTime}
                  onChange={(e) => setStartTime(e.target.value)}
                  className={inputCls}
                />
              </div>
              <div>
                <label
                  htmlFor="cls-end"
                  className="block text-xs font-medium text-slate-700 dark:text-zinc-300"
                >
                  End (IST)
                </label>
                <input
                  id="cls-end"
                  type="time"
                  required
                  value={endTime}
                  onChange={(e) => setEndTime(e.target.value)}
                  className={inputCls}
                />
              </div>
            </div>
            <div>
              <label
                htmlFor="cls-topic"
                className="block text-xs font-medium text-slate-700 dark:text-zinc-300"
              >
                Class Topic
              </label>
              <input
                id="cls-topic"
                required
                value={topic}
                onChange={(e) => setTopic(e.target.value)}
                placeholder="Electrostatics — Gauss's Law"
                className={inputCls}
              />
            </div>
            <div>
              <label
                htmlFor="cls-meet"
                className="block text-xs font-medium text-slate-700 dark:text-zinc-300"
              >
                Google Meet Link (optional)
              </label>
              <input
                id="cls-meet"
                type="url"
                value={meetLink}
                onChange={(e) => setMeetLink(e.target.value)}
                placeholder="https://meet.google.com/..."
                className={inputCls}
              />
            </div>
            <div>
              <label
                htmlFor="cls-desc"
                className="block text-xs font-medium text-slate-700 dark:text-zinc-300"
              >
                Notes / Description (optional)
              </label>
              <input
                id="cls-desc"
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                className={inputCls}
              />
            </div>
          </div>

          {formMode === 'WEEKLY' && !editingClass && (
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
            </div>
          )}

          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setFormMode('NONE')}
              className="min-h-[40px] rounded-lg border border-slate-200 px-4 py-2 text-xs font-medium text-slate-700 dark:border-zinc-700 dark:text-zinc-300"
            >
              Cancel
            </button>
            <button
              type="submit"
              className="min-h-[40px] rounded-lg bg-indigo-600 px-4 py-2 text-xs font-semibold text-white dark:bg-[#00E599] dark:text-black"
            >
              {editingClass
                ? 'Save Schedule'
                : formMode === 'WEEKLY'
                  ? `Schedule ${weeklyPreview.length} Weekly Classes`
                  : 'Publish Class'}
            </button>
          </div>
        </form>
      )}

      {/* Classes List */}
      {loading ? (
        <div className="rounded-xl border border-slate-200 bg-white p-6 text-sm text-slate-500 dark:border-[#182820] dark:bg-[#070B09] dark:text-zinc-400">
          Loading classes...
        </div>
      ) : classes.length === 0 ? (
        <div className="rounded-xl border border-slate-200 bg-white p-10 text-center text-sm text-slate-500 dark:border-[#182820] dark:bg-[#070B09] dark:text-zinc-400">
          No classes scheduled yet.
        </div>
      ) : (
        <div className="space-y-3">
          {classes.map((cls) => (
            <div
              key={cls.id}
              className="flex flex-wrap items-center justify-between gap-4 rounded-xl border border-slate-200 bg-white p-5 dark:border-[#182820] dark:bg-[#070B09]"
            >
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="text-base font-semibold text-slate-950 dark:text-white">
                    {cls.subject}: {cls.topic}
                  </span>
                  <StatusLabel status={cls.status} />
                </div>
                <p className="mt-1 text-xs text-slate-600 dark:text-zinc-400">
                  {cls.batchName} ·{' '}
                  <span className="font-mono tabular-nums">
                    {formatIstDate(cls.classDate)} · {formatTime12h(cls.startTime)} –{' '}
                    {formatTime12h(cls.endTime)} IST
                  </span>
                  {cls.actualDurationMinutes ? ` · Duration ${cls.actualDurationMinutes}m` : ''}
                </p>
                {cls.status === 'COMPLETED' && (
                  <p className="mt-1 font-mono text-xs text-slate-500 dark:text-zinc-400 tabular-nums">
                    Attendance: {cls.presentCount ?? 0} Present · {cls.absentCount ?? 0} Absent
                  </p>
                )}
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
                    <span>Meet</span>
                  </a>
                )}

                {cls.status !== 'CANCELLED' && (
                  <button
                    type="button"
                    onClick={() => void handleStartOrOpenClass(cls)}
                    className={`inline-flex min-h-[38px] items-center gap-1.5 rounded-lg px-4 py-1.5 text-xs font-semibold whitespace-nowrap ${
                      cls.status === 'COMPLETED'
                        ? 'border border-slate-200 bg-white text-slate-700 hover:bg-slate-50 dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-200'
                        : 'bg-indigo-600 text-white hover:bg-indigo-700 dark:bg-[#00E599] dark:text-black'
                    }`}
                  >
                    <Play className="h-3.5 w-3.5" />
                    <span>
                      {cls.status === 'SCHEDULED'
                        ? 'START CLASS'
                        : cls.status === 'IN_PROGRESS'
                          ? 'Mark Attendance / End'
                          : 'Review / Correct Attendance'}
                    </span>
                  </button>
                )}

                {cls.status === 'SCHEDULED' && (
                  <>
                    <button
                      type="button"
                      onClick={() => openEditForm(cls)}
                      aria-label={`Edit ${cls.topic}`}
                      className="flex h-[38px] w-[38px] items-center justify-center rounded-lg border border-slate-200 text-slate-600 hover:bg-slate-50 dark:border-zinc-700 dark:text-zinc-300 dark:hover:bg-zinc-900"
                    >
                      <Edit3 className="h-3.5 w-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => void handleCancelClass(cls)}
                      aria-label={`Cancel ${cls.topic}`}
                      className="flex h-[38px] w-[38px] items-center justify-center rounded-lg border border-slate-200 text-red-600 hover:bg-red-50 dark:border-zinc-700 dark:text-rose-400 dark:hover:bg-rose-950/30"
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
