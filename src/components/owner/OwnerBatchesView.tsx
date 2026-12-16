import { useCallback, useEffect, useState } from 'react';
import { Archive, ArrowRightLeft, Edit3, Plus, Trash2, UserPlus, Users } from 'lucide-react';
import { useAuth } from '../../hooks/useAuth.tsx';
import { apiRequest } from '../../lib/supabase.ts';
import type { BatchSummary, StudentRecord, TeacherRecord } from '../../shared/types.ts';
import { StatusLabel } from '../shared/StatusLabel.tsx';
import { useToast } from '../shared/ToastProvider.tsx';

interface BatchDetailData {
  batch: {
    id: string;
    name: string;
    courseOrClass: string;
    description: string | null;
    timing: string;
    status: 'ACTIVE' | 'ARCHIVED';
  };
  students: Array<{
    enrollmentId: string;
    id: string;
    studentCode: string;
    fullName: string;
    phone: string;
    parentName: string;
    parentPhone: string;
    schoolName?: string | null;
    classGrade?: string | null;
  }>;
  teachers: Array<{
    assignmentId: string;
    subject: string;
    teacherId: string;
    teacherCode: string;
    fullName: string;
    phone: string;
  }>;
}

const inputCls =
  'rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-950 focus:border-indigo-600 focus:outline-none dark:border-zinc-700 dark:bg-[#000000] dark:text-white dark:focus:border-[#00E599]';

export function OwnerBatchesView() {
  const { accessToken } = useAuth();
  const { showToast } = useToast();
  const [batches, setBatches] = useState<BatchSummary[]>([]);
  const [allStudents, setAllStudents] = useState<StudentRecord[]>([]);
  const [allTeachers, setAllTeachers] = useState<TeacherRecord[]>([]);
  const [selectedBatchId, setSelectedBatchId] = useState<string | null>(null);
  const [detail, setDetail] = useState<BatchDetailData | null>(null);
  const [loading, setLoading] = useState(true);
  const [feedback, setFeedback] = useState<{ type: 'error' | 'success'; text: string } | null>(
    null,
  );

  // Batch Create / Edit form
  const [showBatchForm, setShowBatchForm] = useState(false);
  const [editingBatchId, setEditingBatchId] = useState<string | null>(null);
  const [batchName, setBatchName] = useState('');
  const [courseOrClass, setCourseOrClass] = useState('');
  const [timing, setTiming] = useState('');
  const [description, setDescription] = useState('');

  // Add Student to Batch (OPTION A: Existing, OPTION B: New)
  const [studentOption, setStudentOption] = useState<'EXISTING' | 'NEW'>('EXISTING');
  const [pickedStudentIds, setPickedStudentIds] = useState<string[]>([]);
  const [newStuName, setNewStuName] = useState('');
  const [newStuCode, setNewStuCode] = useState('');
  const [newStuPhone, setNewStuPhone] = useState('');
  const [newParentName, setNewParentName] = useState('');
  const [newParentPhone, setNewParentPhone] = useState('');
  const [newStuSchool, setNewStuSchool] = useState('');
  const [newStuClass, setNewStuClass] = useState('');
  const [newStuEmail, setNewStuEmail] = useState('');
  const [newStuPassword, setNewStuPassword] = useState('');

  // Assign Teacher to Batch (OPTION A: Existing, OPTION B: New)
  const [teacherOption, setTeacherOption] = useState<'EXISTING' | 'NEW'>('EXISTING');
  const [pickedTeacherId, setPickedTeacherId] = useState('');
  const [teacherSubject, setTeacherSubject] = useState('');
  const [newTchName, setNewTchName] = useState('');
  const [newTchPhone, setNewTchPhone] = useState('');
  const [newTchPassword, setNewTchPassword] = useState('');

  // Move Student Modal state
  const [movingStudent, setMovingStudent] = useState<{ id: string; fullName: string } | null>(null);
  const [targetMoveBatchId, setTargetMoveBatchId] = useState('');

  const loadAll = useCallback(async () => {
    setLoading(true);
    const [bRes, sRes, tRes] = await Promise.all([
      apiRequest<{ batches: BatchSummary[] }>('/api/owner/batches', { accessToken }),
      apiRequest<{ students: StudentRecord[] }>('/api/owner/students', { accessToken }),
      apiRequest<{ teachers: TeacherRecord[] }>('/api/owner/teachers', { accessToken }),
    ]);

    if (bRes.ok && bRes.data) {
      setBatches(bRes.data.batches);
      if (!selectedBatchId && bRes.data.batches[0]) {
        setSelectedBatchId(bRes.data.batches[0].id);
      }
    }
    if (sRes.ok && sRes.data) setAllStudents(sRes.data.students);
    if (tRes.ok && tRes.data) setAllTeachers(tRes.data.teachers);
    setLoading(false);
  }, [accessToken, selectedBatchId]);

  const loadBatchDetail = useCallback(
    async (batchId: string) => {
      const res = await apiRequest<BatchDetailData>(`/api/owner/batches/${batchId}`, {
        accessToken,
      });
      if (res.ok && res.data) {
        setDetail(res.data);
      }
    },
    [accessToken],
  );

  useEffect(() => {
    void loadAll();
  }, [loadAll]);

  useEffect(() => {
    if (selectedBatchId) {
      void loadBatchDetail(selectedBatchId);
    } else {
      setDetail(null);
    }
  }, [selectedBatchId, loadBatchDetail]);

  const openCreateBatch = () => {
    setEditingBatchId(null);
    setBatchName('');
    setCourseOrClass('');
    setTiming('');
    setDescription('');
    setShowBatchForm(true);
  };

  const openEditBatch = (batch: BatchSummary) => {
    setEditingBatchId(batch.id);
    setBatchName(batch.name);
    setCourseOrClass(batch.courseOrClass);
    setTiming(batch.timing);
    setDescription(batch.description ?? '');
    setShowBatchForm(true);
  };

  const handleSaveBatch = async (event: React.FormEvent) => {
    event.preventDefault();
    setFeedback(null);
    const payload = {
      name: batchName.trim(),
      courseOrClass: courseOrClass.trim(),
      timing: timing.trim(),
      description: description.trim() || null,
    };

    const res = editingBatchId
      ? await apiRequest<{ batch: { id: string } }>(`/api/owner/batches/${editingBatchId}`, {
          method: 'PATCH',
          accessToken,
          body: JSON.stringify(payload),
        })
      : await apiRequest<{ batch: { id: string } }>('/api/owner/batches', {
          method: 'POST',
          accessToken,
          body: JSON.stringify(payload),
        });

    if (!res.ok) {
      setFeedback({ type: 'error', text: res.error ?? 'Unable to save batch.' });
      showToast({ type: 'error', title: 'Unable to save batch', message: res.error });
      return;
    }

    setShowBatchForm(false);
    const msg = editingBatchId ? 'Batch updated.' : 'New batch created.';
    setFeedback({ type: 'success', text: msg });
    showToast({ type: 'success', title: msg, message: payload.name });
    if (res.data?.batch?.id) {
      setSelectedBatchId(res.data.batch.id);
    }
    await loadAll();
    if (selectedBatchId) await loadBatchDetail(selectedBatchId);
  };

  const handleArchiveOrDelete = async (batch: BatchSummary) => {
    setFeedback(null);
    const res = await apiRequest<{ message: string }>(`/api/owner/batches/${batch.id}`, {
      method: 'DELETE',
      accessToken,
    });
    if (!res.ok) {
      setFeedback({ type: 'error', text: res.error ?? 'Action failed.' });
      showToast({ type: 'error', title: 'Action failed', message: res.error });
      return;
    }
    const msg = res.data?.message ?? 'Batch updated.';
    setFeedback({ type: 'success', text: msg });
    showToast({ type: 'success', title: 'Batch updated', message: msg });
    if (selectedBatchId === batch.id) {
      setSelectedBatchId(null);
    }
    await loadAll();
  };

  const handleAddStudentToBatch = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!selectedBatchId) return;
    setFeedback(null);

    if (studentOption === 'EXISTING') {
      const res = await apiRequest<{ message: string }>(
        `/api/owner/batches/${selectedBatchId}/students`,
        {
          method: 'POST',
          accessToken,
          body: JSON.stringify({ mode: 'EXISTING', studentIds: pickedStudentIds }),
        },
      );
      if (!res.ok) {
        setFeedback({ type: 'error', text: res.error ?? 'Failed to add students.' });
        showToast({ type: 'error', title: 'Enrollment failed', message: res.error });
        return;
      }
      setPickedStudentIds([]);
      const msg = res.data?.message ?? 'Students added to batch.';
      setFeedback({ type: 'success', text: msg });
      showToast({ type: 'success', title: 'Students enrolled', message: msg });
    } else {
      const res = await apiRequest<{ loginId: string }>(
        `/api/owner/batches/${selectedBatchId}/students`,
        {
          method: 'POST',
          accessToken,
          body: JSON.stringify({
            fullName: newStuName,
            studentCode: newStuCode || undefined,
            phone: newStuPhone,
            parentName: newParentName,
            parentPhone: newParentPhone,
            schoolName: newStuSchool || undefined,
            classGrade: newStuClass || undefined,
            email: newStuEmail || '',
            password: newStuPassword,
          }),
        },
      );
      if (!res.ok) {
        setFeedback({ type: 'error', text: res.error ?? 'Failed to create student.' });
        showToast({ type: 'error', title: 'Registration failed', message: res.error });
        return;
      }
      setNewStuName('');
      setNewStuCode('');
      setNewStuPhone('');
      setNewParentName('');
      setNewParentPhone('');
      setNewStuSchool('');
      setNewStuClass('');
      setNewStuEmail('');
      setNewStuPassword('');
      const msg = `Student created and assigned. Login ID: ${res.data?.loginId}`;
      setFeedback({ type: 'success', text: msg });
      showToast({ type: 'success', title: 'Student enrolled', message: msg });
    }

    await loadAll();
    await loadBatchDetail(selectedBatchId);
  };

  const handleAssignTeacher = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!selectedBatchId) return;
    setFeedback(null);

    const payload =
      teacherOption === 'EXISTING'
        ? { mode: 'EXISTING', teacherId: pickedTeacherId, subject: teacherSubject }
        : {
            mode: 'NEW',
            fullName: newTchName,
            phone: newTchPhone,
            subject: teacherSubject,
            password: newTchPassword || undefined,
          };

    const res = await apiRequest<{
      message: string;
      generatedCredentials?: { loginId: string } | null;
    }>(`/api/owner/batches/${selectedBatchId}/teachers`, {
      method: 'POST',
      accessToken,
      body: JSON.stringify(payload),
    });

    if (!res.ok) {
      setFeedback({ type: 'error', text: res.error ?? 'Failed to assign teacher.' });
      showToast({ type: 'error', title: 'Assignment failed', message: res.error });
      return;
    }

    setTeacherSubject('');
    setNewTchName('');
    setNewTchPhone('');
    setNewTchPassword('');
    const credMsg = res.data?.generatedCredentials
      ? ` (Teacher ID: ${res.data.generatedCredentials.loginId})`
      : '';
    const msg = `${res.data?.message ?? 'Teacher assigned.'}${credMsg}`;
    setFeedback({ type: 'success', text: msg });
    showToast({ type: 'success', title: 'Teacher assigned', message: msg });
    await loadAll();
    await loadBatchDetail(selectedBatchId);
  };

  const handleRemoveTeacherAssignment = async (assignmentId: string) => {
    if (!selectedBatchId) return;
    const res = await apiRequest(`/api/owner/batches/${selectedBatchId}/teachers/${assignmentId}`, {
      method: 'DELETE',
      accessToken,
    });
    if (res.ok) {
      showToast({ type: 'info', title: 'Teacher removed from batch' });
    }
    await loadAll();
    await loadBatchDetail(selectedBatchId);
  };

  const handleMoveStudent = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!movingStudent || !targetMoveBatchId) return;
    setFeedback(null);

    const res = await apiRequest<{ message: string }>(
      `/api/owner/students/${movingStudent.id}/move-batch`,
      {
        method: 'POST',
        accessToken,
        body: JSON.stringify({ targetBatchId: targetMoveBatchId }),
      },
    );

    if (!res.ok) {
      setFeedback({ type: 'error', text: res.error ?? 'Unable to move student.' });
      showToast({ type: 'error', title: 'Move failed', message: res.error });
      return;
    }

    setMovingStudent(null);
    setTargetMoveBatchId('');
    const msg = res.data?.message ?? 'Student moved.';
    setFeedback({ type: 'success', text: msg });
    showToast({ type: 'success', title: 'Student moved', message: msg });
    await loadAll();
    if (selectedBatchId) await loadBatchDetail(selectedBatchId);
  };

  const activeEnrolledIds = new Set(detail?.students.map((s) => s.id) ?? []);
  const availableStudents = allStudents.filter((s) => s.isActive && !activeEnrolledIds.has(s.id));

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="text-xl font-bold text-slate-950 dark:text-white">Batch Management</h2>
          <p className="mt-0.5 text-sm text-slate-600 dark:text-zinc-400">
            Create batches, enroll students, move cohorts cleanly, and assign subject faculty.
          </p>
        </div>
        <button
          type="button"
          onClick={openCreateBatch}
          className="inline-flex min-h-[44px] items-center gap-2 rounded-lg bg-slate-950 px-4 py-2 text-xs font-semibold text-white hover:bg-slate-800 dark:bg-[#00E599] dark:text-black dark:hover:bg-[#1FF5AD] whitespace-nowrap"
        >
          <Plus className="h-4 w-4" />
          <span>New Batch</span>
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

      {showBatchForm && (
        <form
          onSubmit={handleSaveBatch}
          className="yagpal-enter rounded-xl border border-slate-200 bg-white p-5 space-y-4 dark:border-[#182820] dark:bg-[#070B09] sm:p-6"
        >
          <h3 className="text-base font-semibold text-slate-950 dark:text-white">
            {editingBatchId ? 'Edit Batch' : 'Create New Batch'}
          </h3>
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
            <div>
              <label
                htmlFor="batch-name"
                className="block text-xs font-medium text-slate-700 dark:text-zinc-300"
              >
                Batch Name
              </label>
              <input
                id="batch-name"
                required
                value={batchName}
                onChange={(e) => setBatchName(e.target.value)}
                placeholder="JEE 2027 Morning A"
                className={`mt-1 w-full ${inputCls}`}
              />
            </div>
            <div>
              <label
                htmlFor="batch-course"
                className="block text-xs font-medium text-slate-700 dark:text-zinc-300"
              >
                Class or Course
              </label>
              <input
                id="batch-course"
                required
                value={courseOrClass}
                onChange={(e) => setCourseOrClass(e.target.value)}
                placeholder="Class 12 · Physics & Maths"
                className={`mt-1 w-full ${inputCls}`}
              />
            </div>
            <div>
              <label
                htmlFor="batch-timing"
                className="block text-xs font-medium text-slate-700 dark:text-zinc-300"
              >
                Batch Timing
              </label>
              <input
                id="batch-timing"
                required
                value={timing}
                onChange={(e) => setTiming(e.target.value)}
                placeholder="Mon–Sat · 07:00 AM – 09:30 AM IST"
                className={`mt-1 w-full ${inputCls}`}
              />
            </div>
          </div>
          <div>
            <label
              htmlFor="batch-desc"
              className="block text-xs font-medium text-slate-700 dark:text-zinc-300"
            >
              Description (optional)
            </label>
            <input
              id="batch-desc"
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Target JEE Main & Advanced syllabus batch"
              className={`mt-1 w-full ${inputCls}`}
            />
          </div>
          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setShowBatchForm(false)}
              className="min-h-[40px] rounded-lg border border-slate-200 px-4 py-2 text-xs font-medium text-slate-700 dark:border-zinc-700 dark:text-zinc-300"
            >
              Cancel
            </button>
            <button
              type="submit"
              className="min-h-[40px] rounded-lg bg-indigo-600 px-4 py-2 text-xs font-semibold text-white hover:bg-indigo-700 dark:bg-[#00E599] dark:text-black dark:hover:bg-[#1FF5AD]"
            >
              {editingBatchId ? 'Save Changes' : 'Create Batch'}
            </button>
          </div>
        </form>
      )}

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        {/* Batch Directory */}
        <div className="lg:col-span-4 space-y-3">
          {loading ? (
            <div className="h-40 rounded-xl border border-slate-200 bg-white dark:border-[#182820] dark:bg-[#070B09] animate-pulse" />
          ) : batches.length === 0 ? (
            <div className="rounded-xl border border-slate-200 bg-white p-6 text-center dark:border-[#182820] dark:bg-[#070B09]">
              <p className="text-sm font-medium text-slate-700 dark:text-zinc-200">
                No batches created yet
              </p>
              <p className="mt-1 text-xs text-slate-500 dark:text-zinc-400">
                Click New Batch to organize your classes.
              </p>
            </div>
          ) : (
            batches.map((b) => {
              const selected = b.id === selectedBatchId;
              return (
                <div
                  key={b.id}
                  className={`rounded-xl border bg-white p-4 transition-all dark:bg-[#070B09] ${
                    selected
                      ? 'border-indigo-600 ring-1 ring-indigo-600 dark:border-[#00E599] dark:ring-[#00E599]'
                      : 'border-slate-200 dark:border-zinc-800'
                  }`}
                >
                  <div className="flex items-start justify-between gap-2">
                    <button
                      type="button"
                      onClick={() => setSelectedBatchId(b.id)}
                      className="min-w-0 flex-1 text-left"
                    >
                      <p className="truncate text-sm font-semibold text-slate-950 dark:text-white">
                        {b.name}
                      </p>
                      <p className="mt-0.5 truncate text-xs text-slate-600 dark:text-zinc-400">
                        {b.courseOrClass}
                      </p>
                      <p className="mt-1 text-xs text-slate-500 dark:text-zinc-500">{b.timing}</p>
                    </button>
                    <StatusLabel status={b.status} />
                  </div>
                  <div className="mt-3 flex items-center justify-between border-t border-slate-100 pt-3 text-xs text-slate-500 dark:border-zinc-800 dark:text-zinc-400">
                    <span className="font-mono tabular-nums">
                      {b.studentCount} students · {b.teacherCount} teachers
                    </span>
                    <div className="flex items-center gap-1">
                      <button
                        type="button"
                        onClick={() => openEditBatch(b)}
                        aria-label={`Edit ${b.name}`}
                        className="rounded p-1.5 text-slate-500 hover:bg-slate-100 hover:text-slate-900 dark:text-zinc-400 dark:hover:bg-zinc-800 dark:hover:text-white"
                      >
                        <Edit3 className="h-3.5 w-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => void handleArchiveOrDelete(b)}
                        aria-label={`Archive or delete ${b.name}`}
                        className="rounded p-1.5 text-slate-500 hover:bg-red-50 hover:text-red-700 dark:text-zinc-400 dark:hover:bg-rose-950/40 dark:hover:text-rose-400"
                      >
                        {b.status === 'ACTIVE' ? (
                          <Archive className="h-3.5 w-3.5" />
                        ) : (
                          <Trash2 className="h-3.5 w-3.5" />
                        )}
                      </button>
                    </div>
                  </div>
                </div>
              );
            })
          )}
        </div>

        {/* Selected Batch Roster & Assignments */}
        <div className="lg:col-span-8 space-y-6">
          {!detail ? (
            <div className="rounded-xl border border-slate-200 bg-white p-10 text-center text-sm text-slate-500 dark:border-[#182820] dark:bg-[#070B09] dark:text-zinc-400">
              Select a batch to manage enrolled students and assigned teachers.
            </div>
          ) : (
            <>
              {/* Assigned Teachers Section */}
              <section className="rounded-xl border border-slate-200 bg-white p-5 space-y-5 dark:border-[#182820] dark:bg-[#070B09] sm:p-6">
                <div>
                  <h3 className="text-base font-semibold text-slate-950 dark:text-white">
                    Assigned Teachers — {detail.batch.name}
                  </h3>
                  <p className="text-xs text-slate-500 dark:text-zinc-400">
                    Assign multiple teachers per batch with specific subjects.
                  </p>
                </div>

                {detail.teachers.length > 0 ? (
                  <div className="overflow-x-auto">
                    <table className="w-full text-left text-sm">
                      <thead className="border-b border-slate-100 text-xs text-slate-500 dark:border-zinc-800 dark:text-zinc-400">
                        <tr>
                          <th className="py-2 pr-3 font-medium">Teacher</th>
                          <th className="py-2 px-3 font-medium">ID</th>
                          <th className="py-2 px-3 font-medium">Subject</th>
                          <th className="py-2 pl-3 text-right font-medium">Action</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100 dark:divide-zinc-800/80">
                        {detail.teachers.map((t) => (
                          <tr key={t.assignmentId}>
                            <td className="py-2.5 pr-3 font-medium text-slate-950 dark:text-white">
                              {t.fullName}
                            </td>
                            <td className="py-2.5 px-3 font-mono text-xs text-slate-600 dark:text-[#00E599]">
                              {t.teacherCode}
                            </td>
                            <td className="py-2.5 px-3 text-slate-700 dark:text-zinc-300">
                              {t.subject}
                            </td>
                            <td className="py-2.5 pl-3 text-right">
                              <button
                                type="button"
                                onClick={() => void handleRemoveTeacherAssignment(t.assignmentId)}
                                className="text-xs font-medium text-red-700 hover:underline dark:text-rose-400"
                              >
                                Remove
                              </button>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                ) : (
                  <p className="text-sm text-slate-500 dark:text-zinc-400">
                    No teachers assigned to this batch yet.
                  </p>
                )}

                <form
                  onSubmit={handleAssignTeacher}
                  className="border-t border-slate-100 pt-4 space-y-3 dark:border-zinc-800"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="text-xs font-semibold text-slate-950 dark:text-white">
                      Assign Teacher
                    </span>
                    <div className="flex rounded-lg bg-slate-100 p-0.5 text-xs dark:bg-[#000000] dark:border dark:border-zinc-800">
                      <button
                        type="button"
                        onClick={() => setTeacherOption('EXISTING')}
                        className={`rounded-md px-3 py-1 font-medium ${
                          teacherOption === 'EXISTING'
                            ? 'bg-white text-slate-950 shadow-sm dark:bg-[#00E599] dark:text-black'
                            : 'text-slate-600 dark:text-zinc-400'
                        }`}
                      >
                        Existing Teacher
                      </button>
                      <button
                        type="button"
                        onClick={() => setTeacherOption('NEW')}
                        className={`rounded-md px-3 py-1 font-medium ${
                          teacherOption === 'NEW'
                            ? 'bg-white text-slate-950 shadow-sm dark:bg-[#00E599] dark:text-black'
                            : 'text-slate-600 dark:text-zinc-400'
                        }`}
                      >
                        New Teacher
                      </button>
                    </div>
                  </div>

                  {teacherOption === 'EXISTING' ? (
                    <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                      <select
                        required
                        aria-label="Select existing teacher"
                        value={pickedTeacherId}
                        onChange={(e) => setPickedTeacherId(e.target.value)}
                        className={inputCls}
                      >
                        <option value="">Choose teacher...</option>
                        {allTeachers
                          .filter((t) => t.isActive)
                          .map((t) => (
                            <option key={t.id} value={t.id}>
                              {t.fullName} ({t.teacherCode})
                            </option>
                          ))}
                      </select>
                      <input
                        required
                        value={teacherSubject}
                        onChange={(e) => setTeacherSubject(e.target.value)}
                        placeholder="Subject taught (e.g. Physics)"
                        className={inputCls}
                      />
                      <button
                        type="submit"
                        className="inline-flex min-h-[40px] items-center justify-center gap-1.5 rounded-lg bg-slate-950 px-4 py-2 text-xs font-semibold text-white hover:bg-slate-800 dark:bg-[#00E599] dark:text-black dark:hover:bg-[#1FF5AD] whitespace-nowrap"
                      >
                        <Users className="h-3.5 w-3.5" />
                        <span>Assign Teacher</span>
                      </button>
                    </div>
                  ) : (
                    <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                      <input
                        required
                        value={newTchName}
                        onChange={(e) => setNewTchName(e.target.value)}
                        placeholder="Teacher full name"
                        className={inputCls}
                      />
                      <input
                        required
                        value={newTchPhone}
                        onChange={(e) => setNewTchPhone(e.target.value)}
                        placeholder="Phone number"
                        className={inputCls}
                      />
                      <input
                        required
                        value={teacherSubject}
                        onChange={(e) => setTeacherSubject(e.target.value)}
                        placeholder="Subject taught in this batch"
                        className={inputCls}
                      />
                      <div className="flex gap-2">
                        <input
                          type="password"
                          value={newTchPassword}
                          onChange={(e) => setNewTchPassword(e.target.value)}
                          placeholder="Password (default Yagpal@123)"
                          className={`flex-1 ${inputCls}`}
                        />
                        <button
                          type="submit"
                          className="min-h-[40px] rounded-lg bg-indigo-600 px-4 py-2 text-xs font-semibold text-white hover:bg-indigo-700 dark:bg-[#00E599] dark:text-black whitespace-nowrap"
                        >
                          Create &amp; Assign
                        </button>
                      </div>
                    </div>
                  )}
                </form>
              </section>

              {/* Enrolled Students Section */}
              <section className="rounded-xl border border-slate-200 bg-white p-5 space-y-5 dark:border-[#182820] dark:bg-[#070B09] sm:p-6">
                <div>
                  <h3 className="text-base font-semibold text-slate-950 dark:text-white">
                    Enrolled Students ({detail.students.length})
                  </h3>
                  <p className="text-xs text-slate-500 dark:text-zinc-400">
                    Enroll existing students or register new ones. Moving preserves full academic
                    and fee history.
                  </p>
                </div>

                {detail.students.length > 0 ? (
                  <div className="overflow-x-auto">
                    <table className="w-full text-left text-sm">
                      <thead className="border-b border-slate-100 text-xs text-slate-500 dark:border-zinc-800 dark:text-zinc-400">
                        <tr>
                          <th className="py-2 pr-3 font-medium">Student</th>
                          <th className="py-2 px-3 font-medium">ID</th>
                          <th className="py-2 px-3 font-medium">School &amp; Class</th>
                          <th className="py-2 px-3 font-medium">Guardian</th>
                          <th className="py-2 pl-3 text-right font-medium">Action</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100 dark:divide-zinc-800/80">
                        {detail.students.map((s) => (
                          <tr key={s.id}>
                            <td className="py-2.5 pr-3 font-medium text-slate-950 dark:text-white">
                              {s.fullName}
                            </td>
                            <td className="py-2.5 px-3 font-mono text-xs text-slate-600 dark:text-[#00E599]">
                              {s.studentCode}
                            </td>
                            <td className="py-2.5 px-3 text-xs text-slate-600 dark:text-zinc-300">
                              {[s.schoolName, s.classGrade].filter(Boolean).join(' · ') || '—'}
                            </td>
                            <td className="py-2.5 px-3 text-xs text-slate-600 dark:text-zinc-400">
                              {s.parentName} · {s.parentPhone}
                            </td>
                            <td className="py-2.5 pl-3 text-right">
                              <button
                                type="button"
                                onClick={() => setMovingStudent({ id: s.id, fullName: s.fullName })}
                                className="inline-flex items-center gap-1 text-xs font-medium text-indigo-700 hover:underline dark:text-[#00E599] whitespace-nowrap"
                              >
                                <ArrowRightLeft className="h-3 w-3" />
                                <span>Move Batch</span>
                              </button>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                ) : (
                  <p className="text-sm text-slate-500 dark:text-zinc-400">
                    No students enrolled in this batch yet.
                  </p>
                )}

                <form
                  onSubmit={handleAddStudentToBatch}
                  className="border-t border-slate-100 pt-4 space-y-3 dark:border-zinc-800"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="text-xs font-semibold text-slate-950 dark:text-white">
                      Add Students
                    </span>
                    <div className="flex rounded-lg bg-slate-100 p-0.5 text-xs dark:bg-[#000000] dark:border dark:border-zinc-800">
                      <button
                        type="button"
                        onClick={() => setStudentOption('EXISTING')}
                        className={`rounded-md px-3 py-1 font-medium ${
                          studentOption === 'EXISTING'
                            ? 'bg-white text-slate-950 shadow-sm dark:bg-[#00E599] dark:text-black'
                            : 'text-slate-600 dark:text-zinc-400'
                        }`}
                      >
                        Existing Students
                      </button>
                      <button
                        type="button"
                        onClick={() => setStudentOption('NEW')}
                        className={`rounded-md px-3 py-1 font-medium ${
                          studentOption === 'NEW'
                            ? 'bg-white text-slate-950 shadow-sm dark:bg-[#00E599] dark:text-black'
                            : 'text-slate-600 dark:text-zinc-400'
                        }`}
                      >
                        New Student
                      </button>
                    </div>
                  </div>

                  {studentOption === 'EXISTING' ? (
                    <div className="space-y-3">
                      {availableStudents.length === 0 ? (
                        <p className="text-xs text-slate-500 dark:text-zinc-400">
                          All active students are already in this batch. Switch to New Student to
                          register and enroll.
                        </p>
                      ) : (
                        <>
                          <div className="max-h-40 overflow-y-auto rounded-lg border border-slate-200 divide-y divide-slate-100 dark:border-zinc-800 dark:divide-zinc-800/80">
                            {availableStudents.map((s) => {
                              const checked = pickedStudentIds.includes(s.id);
                              return (
                                <label
                                  key={s.id}
                                  className="flex items-center justify-between gap-3 px-3 py-2 text-sm cursor-pointer hover:bg-slate-50 dark:hover:bg-zinc-900/50"
                                >
                                  <span className="flex items-center gap-2.5">
                                    <input
                                      type="checkbox"
                                      checked={checked}
                                      onChange={(e) => {
                                        if (e.target.checked) {
                                          setPickedStudentIds((prev) => [...prev, s.id]);
                                        } else {
                                          setPickedStudentIds((prev) =>
                                            prev.filter((id) => id !== s.id),
                                          );
                                        }
                                      }}
                                    />
                                    <span className="font-medium text-slate-950 dark:text-white">
                                      {s.fullName}
                                    </span>
                                  </span>
                                  <span className="font-mono text-xs text-slate-500 dark:text-zinc-400">
                                    {s.studentCode}
                                  </span>
                                </label>
                              );
                            })}
                          </div>
                          <button
                            type="submit"
                            disabled={pickedStudentIds.length === 0}
                            className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg bg-slate-950 px-4 py-2 text-xs font-semibold text-white hover:bg-slate-800 disabled:opacity-50 dark:bg-[#00E599] dark:text-black"
                          >
                            <UserPlus className="h-3.5 w-3.5" />
                            <span>Add Selected ({pickedStudentIds.length})</span>
                          </button>
                        </>
                      )}
                    </div>
                  ) : (
                    <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                      <input
                        required
                        value={newStuName}
                        onChange={(e) => setNewStuName(e.target.value)}
                        placeholder="Student full name"
                        className={inputCls}
                      />
                      <input
                        value={newStuCode}
                        onChange={(e) => setNewStuCode(e.target.value)}
                        placeholder="Student ID (blank = auto)"
                        className={`${inputCls} font-mono`}
                      />
                      <input
                        value={newStuSchool}
                        onChange={(e) => setNewStuSchool(e.target.value)}
                        placeholder="School name"
                        className={inputCls}
                      />
                      <input
                        value={newStuClass}
                        onChange={(e) => setNewStuClass(e.target.value)}
                        placeholder="Class / Grade (e.g. Class 12)"
                        className={inputCls}
                      />
                      <input
                        required
                        value={newStuPhone}
                        onChange={(e) => setNewStuPhone(e.target.value)}
                        placeholder="Student phone"
                        className={inputCls}
                      />
                      <input
                        required
                        value={newParentName}
                        onChange={(e) => setNewParentName(e.target.value)}
                        placeholder="Parent/Guardian name"
                        className={inputCls}
                      />
                      <input
                        required
                        value={newParentPhone}
                        onChange={(e) => setNewParentPhone(e.target.value)}
                        placeholder="Parent/Guardian phone"
                        className={inputCls}
                      />
                      <input
                        type="email"
                        value={newStuEmail}
                        onChange={(e) => setNewStuEmail(e.target.value)}
                        placeholder="Email (optional)"
                        className={inputCls}
                      />
                      <input
                        required
                        type="password"
                        value={newStuPassword}
                        onChange={(e) => setNewStuPassword(e.target.value)}
                        placeholder="Login password (6+ chars)"
                        className={inputCls}
                      />
                      <button
                        type="submit"
                        className="min-h-[40px] rounded-lg bg-indigo-600 px-4 py-2 text-xs font-semibold text-white hover:bg-indigo-700 dark:bg-[#00E599] dark:text-black"
                      >
                        Create &amp; Enroll Student
                      </button>
                    </div>
                  )}
                </form>
              </section>
            </>
          )}
        </div>
      </div>

      {/* Move Student Modal */}
      {movingStudent && (
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 backdrop-blur-xs"
        >
          <form
            onSubmit={handleMoveStudent}
            className="yagpal-toast w-full max-w-md rounded-xl border border-slate-200 bg-white p-6 space-y-4 shadow-2xl dark:border-[#182820] dark:bg-[#070B09]"
          >
            <h3 className="text-lg font-semibold text-slate-950 dark:text-white">
              Move {movingStudent.fullName}
            </h3>
            <p className="text-xs text-slate-600 dark:text-zinc-400">
              Previous attendance, fee records, and test results remain safely linked to this
              student.
            </p>
            <div>
              <label
                htmlFor="move-target-batch"
                className="block text-xs font-medium text-slate-700 dark:text-zinc-300"
              >
                Destination Batch
              </label>
              <select
                id="move-target-batch"
                required
                value={targetMoveBatchId}
                onChange={(e) => setTargetMoveBatchId(e.target.value)}
                className={`mt-1.5 w-full ${inputCls}`}
              >
                <option value="">Select destination batch...</option>
                {batches
                  .filter((b) => b.status === 'ACTIVE' && b.id !== selectedBatchId)
                  .map((b) => (
                    <option key={b.id} value={b.id}>
                      {b.name} ({b.courseOrClass})
                    </option>
                  ))}
              </select>
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setMovingStudent(null)}
                className="min-h-[40px] rounded-lg border border-slate-200 px-4 py-2 text-xs font-medium text-slate-700 dark:border-zinc-700 dark:text-zinc-300"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="min-h-[40px] rounded-lg bg-slate-950 px-4 py-2 text-xs font-semibold text-white dark:bg-[#00E599] dark:text-black"
              >
                Confirm Move
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
