import { useCallback, useEffect, useState } from 'react';
import { Edit3, FileBarChart2, Plus, Search, Trash2, UserCheck, UserX } from 'lucide-react';
import { useAuth } from '../../hooks/useAuth.tsx';
import { apiRequest } from '../../lib/supabase.ts';
import { formatIstDate, todayIstDate } from '../../shared/coachflowRules.ts';
import type { BatchSummary, StudentRecord, TeacherRecord } from '../../shared/types.ts';
import { StatusLabel } from '../shared/StatusLabel.tsx';
import { useToast } from '../shared/ToastProvider.tsx';

const inputCls =
  'mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-950 focus:border-indigo-600 focus:outline-none dark:border-zinc-700 dark:bg-[#000000] dark:text-white dark:focus:border-[#00E599]';

export function OwnerStudentsView({
  onOpenStudentReport,
}: {
  onOpenStudentReport?: (studentId: string) => void;
}) {
  const { accessToken } = useAuth();
  const { showToast } = useToast();
  const [students, setStudents] = useState<StudentRecord[]>([]);
  const [batches, setBatches] = useState<BatchSummary[]>([]);
  const [search, setSearch] = useState('');
  const [loading, setLoading] = useState(true);
  const [feedback, setFeedback] = useState<{ type: 'error' | 'success'; text: string } | null>(
    null,
  );
  const [showForm, setShowForm] = useState(false);
  const [editing, setEditing] = useState<StudentRecord | null>(null);
  const [confirmDeleteStudent, setConfirmDeleteStudent] = useState<StudentRecord | null>(null);
  const [deletingStudent, setDeletingStudent] = useState(false);

  const [fullName, setFullName] = useState('');
  const [studentCode, setStudentCode] = useState('');
  const [phone, setPhone] = useState('');
  const [parentName, setParentName] = useState('');
  const [parentPhone, setParentPhone] = useState('');
  const [email, setEmail] = useState('');
  const [schoolName, setSchoolName] = useState('');
  const [classGrade, setClassGrade] = useState('');
  const [admissionDate, setAdmissionDate] = useState(todayIstDate());
  const [selectedBatchIds, setSelectedBatchIds] = useState<string[]>([]);
  const [password, setPassword] = useState('');

  const loadData = useCallback(async () => {
    setLoading(true);
    const [sRes, bRes] = await Promise.all([
      apiRequest<{ students: StudentRecord[] }>('/api/owner/students', { accessToken }),
      apiRequest<{ batches: BatchSummary[] }>('/api/owner/batches', { accessToken }),
    ]);
    if (sRes.ok && sRes.data) setStudents(sRes.data.students);
    if (bRes.ok && bRes.data) setBatches(bRes.data.batches);
    setLoading(false);
  }, [accessToken]);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  const toggleBatchSelection = (id: string) => {
    setSelectedBatchIds((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id],
    );
  };

  const openCreate = () => {
    setEditing(null);
    setFullName('');
    setStudentCode('');
    setPhone('');
    setParentName('');
    setParentPhone('');
    setEmail('');
    setSchoolName('');
    setClassGrade('');
    setAdmissionDate(todayIstDate());
    setSelectedBatchIds([]);
    setPassword('');
    setShowForm(true);
  };

  const openEdit = (s: StudentRecord) => {
    setEditing(s);
    setFullName(s.fullName);
    setStudentCode(s.studentCode);
    setPhone(s.phone);
    setParentName(s.parentName);
    setParentPhone(s.parentPhone);
    setEmail(s.email ?? '');
    setSchoolName(s.schoolName ?? '');
    setClassGrade(s.classGrade ?? '');
    setAdmissionDate(s.admissionDate);
    setSelectedBatchIds(
      s.activeBatchIds && s.activeBatchIds.length > 0
        ? s.activeBatchIds
        : s.activeBatchId
          ? [s.activeBatchId]
          : [],
    );
    setPassword('');
    setShowForm(true);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setFeedback(null);

    if (editing) {
      const res = await apiRequest(`/api/owner/students/${editing.id}`, {
        method: 'PATCH',
        accessToken,
        body: JSON.stringify({
          fullName,
          phone,
          parentName,
          parentPhone,
          email,
          schoolName,
          classGrade,
          admissionDate,
          batchIds: selectedBatchIds,
        }),
      });
      if (!res.ok) {
        setFeedback({ type: 'error', text: res.error ?? 'Failed to update student.' });
        showToast({ type: 'error', title: 'Update failed', message: res.error });
        return;
      }
      setFeedback({ type: 'success', text: `Updated ${fullName}.` });
      showToast({ type: 'success', title: 'Student updated', message: fullName });
    } else {
      const res = await apiRequest<{ loginId: string }>('/api/owner/students', {
        method: 'POST',
        accessToken,
        body: JSON.stringify({
          fullName,
          studentCode: studentCode || undefined,
          phone,
          parentName,
          parentPhone,
          email,
          schoolName,
          classGrade,
          admissionDate,
          batchIds: selectedBatchIds,
          password,
        }),
      });
      if (!res.ok) {
        setFeedback({ type: 'error', text: res.error ?? 'Failed to create student.' });
        showToast({ type: 'error', title: 'Could not register student', message: res.error });
        return;
      }
      setFeedback({
        type: 'success',
        text: `Student created. Assigned Student Login ID: ${res.data?.loginId}`,
      });
      showToast({
        type: 'success',
        title: 'Student registered',
        message: `Assigned ID: ${res.data?.loginId}`,
      });
    }

    setShowForm(false);
    await loadData();
  };

  const toggleActive = async (s: StudentRecord) => {
    const res = await apiRequest(`/api/owner/students/${s.id}`, {
      method: 'PATCH',
      accessToken,
      body: JSON.stringify({ isActive: !s.isActive }),
    });
    if (res.ok) {
      const nextText = `${s.fullName} marked ${!s.isActive ? 'Active' : 'Inactive'}.`;
      setFeedback({ type: 'success', text: nextText });
      showToast({ type: 'success', title: 'Status updated', message: nextText });
      await loadData();
    }
  };

  const handleDeleteStudent = async () => {
    if (!confirmDeleteStudent) return;
    setDeletingStudent(true);
    setFeedback(null);
    const res = await apiRequest<{ message?: string }>(
      `/api/owner/students/${confirmDeleteStudent.id}`,
      { method: 'DELETE', accessToken },
    );
    setDeletingStudent(false);
    if (!res.ok) {
      setFeedback({ type: 'error', text: res.error ?? 'Failed to delete student.' });
      showToast({ type: 'error', title: 'Delete failed', message: res.error });
      return;
    }
    const msg = res.data?.message ?? `${confirmDeleteStudent.fullName} deleted.`;
    setConfirmDeleteStudent(null);
    setFeedback({ type: 'success', text: msg });
    showToast({ type: 'success', title: 'Student removed', message: msg });
    await loadData();
  };

  const filtered = students.filter((s) => {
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

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="text-xl font-bold text-slate-950 dark:text-white">Student Directory</h2>
          <p className="mt-0.5 text-sm text-slate-600 dark:text-zinc-400">
            Manage students with school, class, parent contacts, and assigned login IDs.
          </p>
        </div>
        <button
          type="button"
          onClick={openCreate}
          className="inline-flex min-h-[44px] items-center gap-2 rounded-lg bg-slate-950 px-4 py-2 text-xs font-semibold text-white hover:bg-slate-800 dark:bg-[#00E599] dark:text-black dark:hover:bg-[#1FF5AD] whitespace-nowrap"
        >
          <Plus className="h-4 w-4" />
          <span>Add Student</span>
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
          onSubmit={handleSubmit}
          className="yagpal-enter rounded-xl border border-slate-200 bg-white p-5 space-y-4 dark:border-[#182820] dark:bg-[#070B09] sm:p-6"
        >
          <h3 className="text-base font-semibold text-slate-950 dark:text-white">
            {editing ? `Edit ${editing.fullName}` : 'Register New Student'}
          </h3>
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
            <div>
              <label
                htmlFor="stu-name"
                className="block text-xs font-medium text-slate-700 dark:text-zinc-300"
              >
                Full Name
              </label>
              <input
                id="stu-name"
                required
                value={fullName}
                onChange={(e) => setFullName(e.target.value)}
                className={inputCls}
              />
            </div>
            {!editing && (
              <div>
                <label
                  htmlFor="stu-code"
                  className="block text-xs font-medium text-slate-700 dark:text-zinc-300"
                >
                  Student ID (blank = auto)
                </label>
                <input
                  id="stu-code"
                  value={studentCode}
                  onChange={(e) => setStudentCode(e.target.value)}
                  placeholder="STU-2026-001"
                  className={`${inputCls} font-mono`}
                />
              </div>
            )}
            <div>
              <label
                htmlFor="stu-school"
                className="block text-xs font-medium text-slate-700 dark:text-zinc-300"
              >
                School Name
              </label>
              <input
                id="stu-school"
                value={schoolName}
                onChange={(e) => setSchoolName(e.target.value)}
                placeholder="Delhi Public School"
                className={inputCls}
              />
            </div>
            <div>
              <label
                htmlFor="stu-class"
                className="block text-xs font-medium text-slate-700 dark:text-zinc-300"
              >
                Class / Grade
              </label>
              <input
                id="stu-class"
                value={classGrade}
                onChange={(e) => setClassGrade(e.target.value)}
                placeholder="Class 12 · Science"
                className={inputCls}
              />
            </div>
            <div>
              <label
                htmlFor="stu-phone"
                className="block text-xs font-medium text-slate-700 dark:text-zinc-300"
              >
                Student Phone
              </label>
              <input
                id="stu-phone"
                required
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                className={inputCls}
              />
            </div>
            <div>
              <label
                htmlFor="stu-parent"
                className="block text-xs font-medium text-slate-700 dark:text-zinc-300"
              >
                Parent / Guardian Name
              </label>
              <input
                id="stu-parent"
                required
                value={parentName}
                onChange={(e) => setParentName(e.target.value)}
                className={inputCls}
              />
            </div>
            <div>
              <label
                htmlFor="stu-parent-phone"
                className="block text-xs font-medium text-slate-700 dark:text-zinc-300"
              >
                Parent / Guardian Phone
              </label>
              <input
                id="stu-parent-phone"
                required
                value={parentPhone}
                onChange={(e) => setParentPhone(e.target.value)}
                className={inputCls}
              />
            </div>
            <div>
              <label
                htmlFor="stu-email"
                className="block text-xs font-medium text-slate-700 dark:text-zinc-300"
              >
                Email (optional)
              </label>
              <input
                id="stu-email"
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                className={inputCls}
              />
            </div>
            <div>
              <label
                htmlFor="stu-admission"
                className="block text-xs font-medium text-slate-700 dark:text-zinc-300"
              >
                Admission Date
              </label>
              <input
                id="stu-admission"
                type="date"
                required
                value={admissionDate}
                onChange={(e) => setAdmissionDate(e.target.value)}
                className={inputCls}
              />
            </div>
            {!editing && (
              <div>
                <label
                  htmlFor="stu-pass"
                  className="block text-xs font-medium text-slate-700 dark:text-zinc-300"
                >
                  Login Password
                </label>
                <input
                  id="stu-pass"
                  type="password"
                  required
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="Minimum 6 characters"
                  className={inputCls}
                />
              </div>
            )}
          </div>

          <div className="border-t border-slate-100 pt-4 dark:border-zinc-800">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-xs font-semibold text-slate-700 dark:text-zinc-200">
                Enrolled Batches (Select Multiple)
              </span>
              <div className="flex items-center gap-3 text-xs">
                <span className="font-mono text-indigo-600 dark:text-[#00E599]">
                  {selectedBatchIds.length} selected
                </span>
                {selectedBatchIds.length > 0 && (
                  <button
                    type="button"
                    onClick={() => setSelectedBatchIds([])}
                    className="font-medium text-slate-500 underline hover:text-slate-800 dark:text-zinc-400 dark:hover:text-white"
                  >
                    Clear all
                  </button>
                )}
              </div>
            </div>
            {batches.filter((b) => b.status === 'ACTIVE').length === 0 ? (
              <p className="mt-2 text-xs text-slate-500 dark:text-zinc-400">
                No active batches created yet.
              </p>
            ) : (
              <div className="mt-2.5 grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-3">
                {batches
                  .filter((b) => b.status === 'ACTIVE')
                  .map((b) => {
                    const checked = selectedBatchIds.includes(b.id);
                    return (
                      <label
                        key={b.id}
                        className={`flex min-h-[44px] cursor-pointer items-center gap-2.5 rounded-lg border px-3 py-2 text-xs transition-colors ${
                          checked
                            ? 'border-indigo-600 bg-indigo-50/70 text-slate-950 dark:border-[#00E599] dark:bg-[#00E599]/10 dark:text-white'
                            : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50 dark:border-zinc-800 dark:bg-[#000000] dark:text-zinc-300 dark:hover:border-zinc-700'
                        }`}
                      >
                        <input
                          type="checkbox"
                          checked={checked}
                          onChange={() => toggleBatchSelection(b.id)}
                          className="h-4 w-4 rounded border-slate-300 text-indigo-600 focus:ring-indigo-500 dark:border-zinc-600 dark:bg-zinc-900 dark:text-[#00E599]"
                        />
                        <span className="min-w-0 flex-1">
                          <span className="block truncate font-semibold">{b.name}</span>
                          <span className="block truncate text-[11px] text-slate-500 dark:text-zinc-400">
                            {b.courseOrClass} · {b.timing}
                          </span>
                        </span>
                      </label>
                    );
                  })}
              </div>
            )}
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={() => setShowForm(false)}
              className="min-h-[40px] rounded-lg border border-slate-200 px-4 py-2 text-xs font-medium text-slate-700 dark:border-zinc-700 dark:text-zinc-300"
            >
              Cancel
            </button>
            <button
              type="submit"
              className="min-h-[40px] rounded-lg bg-indigo-600 px-4 py-2 text-xs font-semibold text-white hover:bg-indigo-700 dark:bg-[#00E599] dark:text-black dark:hover:bg-[#1FF5AD]"
            >
              {editing ? 'Save Changes' : 'Create Student'}
            </button>
          </div>
        </form>
      )}

      <div className="rounded-xl border border-slate-200 bg-white dark:border-[#182820] dark:bg-[#070B09]">
        <div className="border-b border-slate-100 px-4 py-3.5 dark:border-zinc-800 sm:px-5">
          <div className="relative max-w-md">
            <Search className="pointer-events-none absolute top-3 left-3 h-4 w-4 text-slate-400 dark:text-zinc-500" />
            <input
              type="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search by name, ID, school, class, or batch..."
              className="min-h-[40px] w-full rounded-lg border border-slate-200 bg-white py-2 pr-3 pl-9 text-sm text-slate-950 focus:border-indigo-600 focus:outline-none dark:border-zinc-700 dark:bg-[#000000] dark:text-white dark:focus:border-[#00E599]"
            />
          </div>
        </div>

        {loading ? (
          <div className="p-6 text-sm text-slate-500 dark:text-zinc-400">Loading students...</div>
        ) : filtered.length === 0 ? (
          <div className="p-10 text-center text-sm text-slate-500 dark:text-zinc-400">
            No matching students found.
          </div>
        ) : (
          <>
            {/* Mobile Card List */}
            <div className="divide-y divide-slate-100 dark:divide-zinc-800/80 md:hidden">
              {filtered.map((s) => (
                <div key={s.id} className="p-4 space-y-2.5">
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <p className="font-semibold text-slate-950 dark:text-white">{s.fullName}</p>
                      <p className="font-mono text-xs text-slate-500 dark:text-[#00E599]">
                        {s.studentCode} · {s.activeBatchName || 'Unassigned'}
                      </p>
                    </div>
                    <StatusLabel status={s.isActive ? 'ACTIVE' : 'INACTIVE'} />
                  </div>
                  <div className="text-xs text-slate-600 dark:text-zinc-300 space-y-0.5">
                    <p>
                      School: {s.schoolName || '—'} · Class: {s.classGrade || '—'}
                    </p>
                    <p>
                      Parent: {s.parentName} ({s.parentPhone})
                    </p>
                  </div>
                  <div className="flex flex-wrap items-center gap-2 pt-1">
                    {onOpenStudentReport && (
                      <button
                        type="button"
                        onClick={() => onOpenStudentReport(s.id)}
                        className="inline-flex min-h-[38px] items-center gap-1.5 rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-semibold text-indigo-700 dark:border-zinc-700 dark:text-[#00E599]"
                      >
                        <FileBarChart2 className="h-3.5 w-3.5" />
                        <span>Parent Report</span>
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => openEdit(s)}
                      className="inline-flex min-h-[38px] items-center gap-1.5 rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-medium text-slate-700 dark:border-zinc-700 dark:text-zinc-200"
                    >
                      <Edit3 className="h-3.5 w-3.5" />
                      <span>Edit</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => void toggleActive(s)}
                      className="inline-flex min-h-[38px] items-center gap-1.5 rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-medium text-slate-700 dark:border-zinc-700 dark:text-zinc-200"
                    >
                      {s.isActive ? 'Deactivate' : 'Activate'}
                    </button>
                    <button
                      type="button"
                      onClick={() => setConfirmDeleteStudent(s)}
                      aria-label={`Delete ${s.fullName}`}
                      className="inline-flex min-h-[38px] items-center gap-1.5 rounded-lg border border-red-200 px-3 py-1.5 text-xs font-medium text-red-700 hover:bg-red-50 dark:border-red-500/30 dark:text-rose-400 dark:hover:bg-red-950/30"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                      <span>Delete</span>
                    </button>
                  </div>
                </div>
              ))}
            </div>

            {/* Desktop Table */}
            <div className="hidden md:block overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead className="border-b border-slate-100 bg-slate-50/60 text-xs text-slate-500 dark:border-zinc-800 dark:bg-[#050807] dark:text-zinc-400">
                  <tr>
                    <th className="px-5 py-3 font-medium">Student ID</th>
                    <th className="px-4 py-3 font-medium">Name</th>
                    <th className="px-4 py-3 font-medium">School &amp; Class</th>
                    <th className="px-4 py-3 font-medium">Batch</th>
                    <th className="px-4 py-3 font-medium">Parent / Contact</th>
                    <th className="px-4 py-3 font-medium">Admitted</th>
                    <th className="px-4 py-3 font-medium">Status</th>
                    <th className="px-5 py-3 text-right font-medium">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-zinc-800/80">
                  {filtered.map((s) => (
                    <tr key={s.id} className="hover:bg-slate-50/70 dark:hover:bg-zinc-900/40">
                      <td className="px-5 py-3 font-mono text-xs font-medium text-slate-950 dark:text-[#00E599] whitespace-nowrap">
                        {s.studentCode}
                      </td>
                      <td className="px-4 py-3">
                        <p className="font-medium text-slate-950 dark:text-white">{s.fullName}</p>
                        <p className="text-xs text-slate-500 dark:text-zinc-400">{s.phone}</p>
                      </td>
                      <td className="px-4 py-3 text-xs">
                        <p className="font-medium text-slate-900 dark:text-zinc-200">
                          {s.schoolName || '—'}
                        </p>
                        <p className="text-slate-500 dark:text-zinc-400">{s.classGrade || '—'}</p>
                      </td>
                      <td className="px-4 py-3 text-xs text-slate-700 dark:text-zinc-300">
                        {s.activeBatchName || 'Unassigned'}
                      </td>
                      <td className="px-4 py-3 text-xs text-slate-600 dark:text-zinc-300">
                        {s.parentName} · {s.parentPhone}
                      </td>
                      <td className="px-4 py-3 font-mono text-xs text-slate-600 dark:text-zinc-400 tabular-nums whitespace-nowrap">
                        {formatIstDate(s.admissionDate)}
                      </td>
                      <td className="px-4 py-3">
                        <StatusLabel status={s.isActive ? 'ACTIVE' : 'INACTIVE'} />
                      </td>
                      <td className="px-5 py-3 text-right whitespace-nowrap space-x-1.5">
                        {onOpenStudentReport && (
                          <button
                            type="button"
                            onClick={() => onOpenStudentReport(s.id)}
                            aria-label={`View overall report for ${s.fullName}`}
                            title="Overall Parent Report"
                            className="inline-flex items-center gap-1 rounded-md px-2 py-1 text-xs font-semibold text-indigo-700 hover:bg-indigo-50 dark:text-[#00E599] dark:hover:bg-[#00E599]/10"
                          >
                            <FileBarChart2 className="h-3.5 w-3.5" />
                            <span>Report</span>
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => openEdit(s)}
                          aria-label={`Edit ${s.fullName}`}
                          className="rounded p-1.5 text-slate-500 hover:bg-slate-100 hover:text-slate-900 dark:text-zinc-400 dark:hover:bg-zinc-800 dark:hover:text-white"
                        >
                          <Edit3 className="h-3.5 w-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => void toggleActive(s)}
                          aria-label={`${s.isActive ? 'Deactivate' : 'Activate'} ${s.fullName}`}
                          className="rounded p-1.5 text-slate-500 hover:bg-slate-100 hover:text-slate-900 dark:text-zinc-400 dark:hover:bg-zinc-800"
                        >
                          {s.isActive ? (
                            <UserX className="h-3.5 w-3.5 text-amber-600 dark:text-amber-300" />
                          ) : (
                            <UserCheck className="h-3.5 w-3.5 text-emerald-600 dark:text-[#00E599]" />
                          )}
                        </button>
                        <button
                          type="button"
                          onClick={() => setConfirmDeleteStudent(s)}
                          aria-label={`Delete ${s.fullName}`}
                          title="Delete Student"
                          className="rounded p-1.5 text-red-600 hover:bg-red-50 dark:text-rose-400 dark:hover:bg-red-950/30"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </>
        )}
      </div>

      {confirmDeleteStudent && (
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4 backdrop-blur-xs"
        >
          <div className="yagpal-toast w-full max-w-md rounded-xl border border-slate-200 bg-white p-6 space-y-4 shadow-2xl dark:border-[#182820] dark:bg-[#070B09]">
            <h3 className="text-lg font-semibold text-slate-950 dark:text-white">
              Delete Student — {confirmDeleteStudent.fullName}?
            </h3>
            <p className="text-xs leading-relaxed text-slate-600 dark:text-zinc-300">
              This will permanently remove{' '}
              <span className="font-mono font-semibold text-slate-900 dark:text-[#00E599]">
                {confirmDeleteStudent.studentCode}
              </span>{' '}
              along with their batch enrollments, monthly fee cycles, fee records, attendance, and
              login account. If you only want to pause access, click Cancel and use Deactivate instead.
            </p>
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                disabled={deletingStudent}
                onClick={() => setConfirmDeleteStudent(null)}
                className="min-h-[40px] rounded-lg border border-slate-200 px-4 py-2 text-xs font-medium text-slate-700 dark:border-zinc-700 dark:text-zinc-300"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={deletingStudent}
                onClick={() => void handleDeleteStudent()}
                className="min-h-[40px] rounded-lg bg-red-600 px-4 py-2 text-xs font-semibold text-white hover:bg-red-700 disabled:opacity-60"
              >
                {deletingStudent ? 'Deleting...' : 'Delete Permanently'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

export function OwnerTeachersView() {
  const { accessToken } = useAuth();
  const { showToast } = useToast();
  const [teachers, setTeachers] = useState<TeacherRecord[]>([]);
  const [search, setSearch] = useState('');
  const [loading, setLoading] = useState(true);
  const [feedback, setFeedback] = useState<{ type: 'error' | 'success'; text: string } | null>(
    null,
  );
  const [showForm, setShowForm] = useState(false);
  const [editing, setEditing] = useState<TeacherRecord | null>(null);
  const [confirmDeleteTeacher, setConfirmDeleteTeacher] = useState<TeacherRecord | null>(null);
  const [deletingTeacher, setDeletingTeacher] = useState(false);

  const [fullName, setFullName] = useState('');
  const [teacherCode, setTeacherCode] = useState('');
  const [phone, setPhone] = useState('');
  const [email, setEmail] = useState('');
  const [subjectsText, setSubjectsText] = useState('');
  const [password, setPassword] = useState('');

  const loadTeachers = useCallback(async () => {
    setLoading(true);
    const res = await apiRequest<{ teachers: TeacherRecord[] }>('/api/owner/teachers', {
      accessToken,
    });
    if (res.ok && res.data) setTeachers(res.data.teachers);
    setLoading(false);
  }, [accessToken]);

  useEffect(() => {
    void loadTeachers();
  }, [loadTeachers]);

  const openCreate = () => {
    setEditing(null);
    setFullName('');
    setTeacherCode('');
    setPhone('');
    setEmail('');
    setSubjectsText('');
    setPassword('');
    setShowForm(true);
  };

  const openEdit = (t: TeacherRecord) => {
    setEditing(t);
    setFullName(t.fullName);
    setTeacherCode(t.teacherCode);
    setPhone(t.phone);
    setEmail(t.email ?? '');
    setSubjectsText(t.subjects.join(', '));
    setPassword('');
    setShowForm(true);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setFeedback(null);
    const subjects = subjectsText
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean);

    if (editing) {
      const res = await apiRequest(`/api/owner/teachers/${editing.id}`, {
        method: 'PATCH',
        accessToken,
        body: JSON.stringify({ fullName, phone, email, subjects }),
      });
      if (!res.ok) {
        setFeedback({ type: 'error', text: res.error ?? 'Failed to update teacher.' });
        showToast({ type: 'error', title: 'Update failed', message: res.error });
        return;
      }
      setFeedback({ type: 'success', text: `Updated ${fullName}.` });
      showToast({ type: 'success', title: 'Teacher updated', message: fullName });
    } else {
      const res = await apiRequest<{ loginId: string }>('/api/owner/teachers', {
        method: 'POST',
        accessToken,
        body: JSON.stringify({
          fullName,
          teacherCode: teacherCode || undefined,
          phone,
          email,
          subjects,
          password,
        }),
      });
      if (!res.ok) {
        setFeedback({ type: 'error', text: res.error ?? 'Failed to add teacher.' });
        showToast({ type: 'error', title: 'Could not add teacher', message: res.error });
        return;
      }
      setFeedback({
        type: 'success',
        text: `Teacher created. Assigned Teacher ID: ${res.data?.loginId}`,
      });
      showToast({
        type: 'success',
        title: 'Teacher created',
        message: `Assigned ID: ${res.data?.loginId}`,
      });
    }

    setShowForm(false);
    await loadTeachers();
  };

  const toggleActive = async (t: TeacherRecord) => {
    const res = await apiRequest(`/api/owner/teachers/${t.id}`, {
      method: 'PATCH',
      accessToken,
      body: JSON.stringify({ isActive: !t.isActive }),
    });
    if (res.ok) {
      const msg = `${t.fullName} marked ${!t.isActive ? 'Active' : 'Inactive'}.`;
      setFeedback({ type: 'success', text: msg });
      showToast({ type: 'success', title: 'Status updated', message: msg });
      await loadTeachers();
    }
  };

  const handleDeleteTeacher = async () => {
    if (!confirmDeleteTeacher) return;
    setDeletingTeacher(true);
    setFeedback(null);
    const res = await apiRequest<{ message?: string }>(
      `/api/owner/teachers/${confirmDeleteTeacher.id}`,
      { method: 'DELETE', accessToken },
    );
    setDeletingTeacher(false);
    if (!res.ok) {
      setFeedback({ type: 'error', text: res.error ?? 'Failed to remove teacher.' });
      showToast({ type: 'error', title: 'Delete failed', message: res.error });
      return;
    }
    const msg = res.data?.message ?? `${confirmDeleteTeacher.fullName} removed.`;
    setConfirmDeleteTeacher(null);
    setFeedback({ type: 'success', text: msg });
    showToast({ type: 'success', title: 'Faculty updated', message: msg });
    await loadTeachers();
  };

  const filtered = teachers.filter((t) => {
    const q = search.trim().toLowerCase();
    if (!q) return true;
    return (
      t.fullName.toLowerCase().includes(q) ||
      t.teacherCode.toLowerCase().includes(q) ||
      t.subjects.join(' ').toLowerCase().includes(q)
    );
  });

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="text-xl font-bold text-slate-950 dark:text-white">Faculty Directory</h2>
          <p className="mt-0.5 text-sm text-slate-600 dark:text-zinc-400">
            Create teacher credentials, manage subjects taught, and track batch assignments.
          </p>
        </div>
        <button
          type="button"
          onClick={openCreate}
          className="inline-flex min-h-[44px] items-center gap-2 rounded-lg bg-slate-950 px-4 py-2 text-xs font-semibold text-white hover:bg-slate-800 dark:bg-[#00E599] dark:text-black dark:hover:bg-[#1FF5AD] whitespace-nowrap"
        >
          <Plus className="h-4 w-4" />
          <span>Add Teacher</span>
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
          onSubmit={handleSubmit}
          className="yagpal-enter rounded-xl border border-slate-200 bg-white p-5 space-y-4 dark:border-[#182820] dark:bg-[#070B09] sm:p-6"
        >
          <h3 className="text-base font-semibold text-slate-950 dark:text-white">
            {editing ? `Edit ${editing.fullName}` : 'Add New Teacher'}
          </h3>
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
            <div>
              <label
                htmlFor="tch-name"
                className="block text-xs font-medium text-slate-700 dark:text-zinc-300"
              >
                Full Name
              </label>
              <input
                id="tch-name"
                required
                value={fullName}
                onChange={(e) => setFullName(e.target.value)}
                className={inputCls}
              />
            </div>
            {!editing && (
              <div>
                <label
                  htmlFor="tch-code"
                  className="block text-xs font-medium text-slate-700 dark:text-zinc-300"
                >
                  Teacher ID (blank = auto)
                </label>
                <input
                  id="tch-code"
                  value={teacherCode}
                  onChange={(e) => setTeacherCode(e.target.value)}
                  placeholder="TCH-001"
                  className={`${inputCls} font-mono`}
                />
              </div>
            )}
            <div>
              <label
                htmlFor="tch-phone"
                className="block text-xs font-medium text-slate-700 dark:text-zinc-300"
              >
                Phone Number
              </label>
              <input
                id="tch-phone"
                required
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                className={inputCls}
              />
            </div>
            <div>
              <label
                htmlFor="tch-email"
                className="block text-xs font-medium text-slate-700 dark:text-zinc-300"
              >
                Email (optional)
              </label>
              <input
                id="tch-email"
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                className={inputCls}
              />
            </div>
            <div>
              <label
                htmlFor="tch-subjects"
                className="block text-xs font-medium text-slate-700 dark:text-zinc-300"
              >
                Subjects Taught (comma-separated)
              </label>
              <input
                id="tch-subjects"
                value={subjectsText}
                onChange={(e) => setSubjectsText(e.target.value)}
                placeholder="Physics, Mechanics"
                className={inputCls}
              />
            </div>
            {!editing && (
              <div>
                <label
                  htmlFor="tch-pass"
                  className="block text-xs font-medium text-slate-700 dark:text-zinc-300"
                >
                  Login Password
                </label>
                <input
                  id="tch-pass"
                  type="password"
                  required
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="Minimum 6 characters"
                  className={inputCls}
                />
              </div>
            )}
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={() => setShowForm(false)}
              className="min-h-[40px] rounded-lg border border-slate-200 px-4 py-2 text-xs font-medium text-slate-700 dark:border-zinc-700 dark:text-zinc-300"
            >
              Cancel
            </button>
            <button
              type="submit"
              className="min-h-[40px] rounded-lg bg-indigo-600 px-4 py-2 text-xs font-semibold text-white hover:bg-indigo-700 dark:bg-[#00E599] dark:text-black dark:hover:bg-[#1FF5AD]"
            >
              {editing ? 'Save Changes' : 'Create Teacher'}
            </button>
          </div>
        </form>
      )}

      <div className="rounded-xl border border-slate-200 bg-white dark:border-[#182820] dark:bg-[#070B09]">
        <div className="border-b border-slate-100 px-4 py-3.5 dark:border-zinc-800 sm:px-5">
          <div className="relative max-w-md">
            <Search className="pointer-events-none absolute top-3 left-3 h-4 w-4 text-slate-400 dark:text-zinc-500" />
            <input
              type="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search by teacher name, ID, or subject..."
              className="min-h-[40px] w-full rounded-lg border border-slate-200 bg-white py-2 pr-3 pl-9 text-sm text-slate-950 focus:border-indigo-600 focus:outline-none dark:border-zinc-700 dark:bg-[#000000] dark:text-white dark:focus:border-[#00E599]"
            />
          </div>
        </div>

        {loading ? (
          <div className="p-6 text-sm text-slate-500 dark:text-zinc-400">Loading faculty...</div>
        ) : filtered.length === 0 ? (
          <div className="p-10 text-center text-sm text-slate-500 dark:text-zinc-400">
            No matching teachers found.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="border-b border-slate-100 bg-slate-50/60 text-xs text-slate-500 dark:border-zinc-800 dark:bg-[#050807] dark:text-zinc-400">
                <tr>
                  <th className="px-5 py-3 font-medium">Teacher ID</th>
                  <th className="px-4 py-3 font-medium">Name &amp; Contact</th>
                  <th className="px-4 py-3 font-medium">Subjects</th>
                  <th className="px-4 py-3 font-medium">Assigned Batches</th>
                  <th className="px-4 py-3 font-medium">Status</th>
                  <th className="px-5 py-3 text-right font-medium">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-zinc-800/80">
                {filtered.map((t) => (
                  <tr key={t.id} className="hover:bg-slate-50/70 dark:hover:bg-zinc-900/40">
                    <td className="px-5 py-3 font-mono text-xs font-medium text-slate-950 dark:text-[#00E599] whitespace-nowrap">
                      {t.teacherCode}
                    </td>
                    <td className="px-4 py-3">
                      <p className="font-medium text-slate-950 dark:text-white">{t.fullName}</p>
                      <p className="text-xs text-slate-500 dark:text-zinc-400">{t.phone}</p>
                    </td>
                    <td className="px-4 py-3 text-xs text-slate-700 dark:text-zinc-300">
                      {t.subjects.length > 0 ? t.subjects.join(' · ') : '—'}
                    </td>
                    <td className="px-4 py-3 text-xs text-slate-600 dark:text-zinc-400">
                      {t.assignedBatches.length > 0
                        ? t.assignedBatches.map((b) => `${b.batchName} (${b.subject})`).join(', ')
                        : 'No batches assigned'}
                    </td>
                    <td className="px-4 py-3">
                      <StatusLabel status={t.isActive ? 'ACTIVE' : 'INACTIVE'} />
                    </td>
                    <td className="px-5 py-3 text-right whitespace-nowrap space-x-2">
                      <button
                        type="button"
                        onClick={() => openEdit(t)}
                        aria-label={`Edit ${t.fullName}`}
                        className="rounded p-1.5 text-slate-500 hover:bg-slate-100 hover:text-slate-900 dark:text-zinc-400 dark:hover:bg-zinc-800 dark:hover:text-white"
                      >
                        <Edit3 className="h-3.5 w-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => void toggleActive(t)}
                        aria-label={`${t.isActive ? 'Deactivate' : 'Activate'} ${t.fullName}`}
                        className="rounded p-1.5 text-slate-500 hover:bg-slate-100 hover:text-slate-900 dark:text-zinc-400 dark:hover:bg-zinc-800"
                      >
                        {t.isActive ? (
                          <UserX className="h-3.5 w-3.5 text-amber-600 dark:text-amber-300" />
                        ) : (
                          <UserCheck className="h-3.5 w-3.5 text-emerald-600 dark:text-[#00E599]" />
                        )}
                      </button>
                      <button
                        type="button"
                        onClick={() => setConfirmDeleteTeacher(t)}
                        aria-label={`Delete ${t.fullName}`}
                        title="Delete Teacher"
                        className="rounded p-1.5 text-red-600 hover:bg-red-50 dark:text-rose-400 dark:hover:bg-red-950/30"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {confirmDeleteTeacher && (
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4 backdrop-blur-xs"
        >
          <div className="yagpal-toast w-full max-w-md rounded-xl border border-slate-200 bg-white p-6 space-y-4 shadow-2xl dark:border-[#182820] dark:bg-[#070B09]">
            <h3 className="text-lg font-semibold text-slate-950 dark:text-white">
              Remove Teacher — {confirmDeleteTeacher.fullName}?
            </h3>
            <p className="text-xs leading-relaxed text-slate-600 dark:text-zinc-300">
              Removes{' '}
              <span className="font-mono font-semibold text-slate-900 dark:text-[#00E599]">
                {confirmDeleteTeacher.teacherCode}
              </span>{' '}
              and their batch assignments. If this teacher already has scheduled classes or tests, the
              account will be safely deactivated to keep academic records intact.
            </p>
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                disabled={deletingTeacher}
                onClick={() => setConfirmDeleteTeacher(null)}
                className="min-h-[40px] rounded-lg border border-slate-200 px-4 py-2 text-xs font-medium text-slate-700 dark:border-zinc-700 dark:text-zinc-300"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={deletingTeacher}
                onClick={() => void handleDeleteTeacher()}
                className="min-h-[40px] rounded-lg bg-red-600 px-4 py-2 text-xs font-semibold text-white hover:bg-red-700 disabled:opacity-60"
              >
                {deletingTeacher ? 'Removing...' : 'Confirm Remove'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
